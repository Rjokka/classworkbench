import { app, BrowserWindow, dialog, ipcMain, safeStorage, shell } from 'electron'
import { readdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { APP_VERSION, MAX_IMPORT_BYTES } from '../shared/constants'
import { WorkbenchCore } from '../shared/core'
import { callChatCompletion, checkGitHubLatestRelease, listOllamaModels, testModelConnection } from '../shared/modelClient'
import type { ExportResult, ModelTestInput, SecurityInfo, UpdateCheckResult } from '../shared/types'
import { createDevFileProtector, createSafeStorageProtector, FileKeyStore, type KeyProtector } from './crypto/keyStore'
import { WorkbenchDatabase } from './db/database'
import { SanitizedLogger, sanitizeLogMessage } from './logger'
import { assertWritable, ensureDirectories, resolveAppPaths, type AppPaths } from './paths'
import { ExportService } from './services/exportService'
import { parseClipboardWorkbook, parseWorkbookBytes } from './services/importService'

let mainWindow: BrowserWindow | null = null
let core: WorkbenchCore
let database: WorkbenchDatabase
let keyStore: FileKeyStore
let paths: AppPaths
let logger: SanitizedLogger
let exportService: ExportService

function getDataRoot(): string {
  return join(app.getPath('appData'), 'ClassWorkbench')
}

function showBlockingError(title: string, message: string): boolean {
  const choice = dialog.showMessageBoxSync({
    type: 'error',
    title,
    message: title,
    detail: message,
    buttons: ['重试', '退出'],
    defaultId: 0,
    cancelId: 1,
    noLink: true
  })
  return choice === 0
}

function createProtector(p: AppPaths): KeyProtector {
  if (safeStorage.isEncryptionAvailable()) {
    return createSafeStorageProtector(safeStorage)
  }
  if (process.platform !== 'win32' && !app.isPackaged) {
    // 仅用于非 Windows 开发环境，Windows 生产构建不会走到这里
    logger?.warn('crypto', '开发环境 safeStorage 不可用，使用仅限开发的本地密钥保护器')
    return createDevFileProtector(join(p.secretsDir, 'dev.key'))
  }
  throw new Error(
    'Windows 凭据保护（DPAPI / safeStorage）不可用，已阻止打开数据库。请以正常 Windows 用户登录后重试；应用不会降级为明文存储，也不会自动删除原文件。'
  )
}

function bootstrap(): boolean {
  const root = getDataRoot()
  paths = resolveAppPaths(root)
  logger = new SanitizedLogger(paths.logPath)
  try {
    assertWritable(paths)
  } catch (err) {
    return showBlockingError(
      '数据目录不可写',
      `无法写入数据目录：\n${paths.root}\n\n原因：${(err as Error).message}\n\n请检查目录权限或磁盘空间后重试。应用不会自动提权或修改权限。`
    )
  }
  ensureDirectories(paths)
  try {
    const protector = createProtector(paths)
    keyStore = new FileKeyStore(protector, paths.dbKeyPath, paths.credentialsPath)
    const keyHex = keyStore.getOrCreateDbKey()
    database = new WorkbenchDatabase(paths, keyHex)
    database.open()
    const state = database.loadState()
    core = new WorkbenchCore(state)
    for (const m of core.getState().models) {
      m.hasApiKey = !!keyStore.getApiKey(m.id)
    }
    exportService = new ExportService(core, paths, logger, () => mainWindow)
    logger.info('startup', `应用启动完成，平台 ${process.platform}，数据表已加载`)
    return true
  } catch (err) {
    logger.error('startup', '启动失败', (err as Error).name)
    return showBlockingError(
      '无法安全打开本地数据',
      `${(err as Error).message}\n\n数据目录：${paths.root}\n\n应用不会降级为明文存储，也不会自动重建空库或删除原文件。`
    )
  }
}

function persist(): void {
  database.saveState(core.getState())
}

function securityInfo(): SecurityInfo {
  return {
    dataDir: paths.root,
    encryptionEnabled: true,
    platform: process.platform as SecurityInfo['platform'],
    isWeb: false,
    appVersion: APP_VERSION,
    logPath: paths.logPath,
    backupDir: paths.backupsDir,
    note:
      process.platform === 'win32'
        ? '数据库使用 SQLCipher 页级加密，密钥由 Windows DPAPI（safeStorage）保护并绑定当前 Windows 账户。'
        : '开发环境使用 SQLCipher 页级加密；Windows 正式版由 DPAPI（safeStorage）保护密钥。'
  }
}

function toUint8Array(value: unknown): Uint8Array {
  if (value instanceof Uint8Array) return value
  if (value instanceof ArrayBuffer) return new Uint8Array(value)
  if (ArrayBuffer.isView(value)) return new Uint8Array(value.buffer, value.byteOffset, value.byteLength)
  if (Array.isArray(value)) return Uint8Array.from(value as number[])
  throw new Error('无效的文件内容')
}

function assertObject(value: unknown, label = '参数'): Record<string, any> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error(`${label}格式不正确`)
  return value as Record<string, any>
}

function assertString(value: unknown, label: string): string {
  if (typeof value !== 'string') throw new Error(`${label}格式不正确`)
  return value
}

const activeAIRequests = new Map<string, AbortController>()

async function handleGenerateAI(
  input: {
    reportId: string
    modelId: string
    anonymize: boolean
    confirmedNoAnonymize?: boolean
    requestId?: string
  },
  sectionKey?: any
) {
  const { reportId, modelId, anonymize, confirmedNoAnonymize, requestId } = assertObject(
    input,
    'AI 请求参数'
  ) as any
  assertString(reportId, '报告 ID')
  assertString(modelId, '模型 ID')
  if (typeof anonymize !== 'boolean') throw new Error('匿名化参数不正确')
  const model = core.getState().models.find((m) => m.id === modelId)
  if (!model) throw new Error('模型服务不存在，请先在设置中配置模型')
  if (model.type === 'openai' && model.anonymize && !anonymize && !confirmedNoAnonymize) {
    throw new Error('云端匿名化处于开启状态；如需关闭，请先完成二次确认。')
  }
  const apiKey = keyStore.getApiKey(modelId)
  if (model.type === 'openai' && !apiKey) {
    throw new Error('请先在“设置 → AI 助手”填写智谱 GLM API Key。')
  }
  const plan = core.prepareAIRequest(reportId, modelId, anonymize, sectionKey)
  const controller = new AbortController()
  const rid = typeof requestId === 'string' && requestId ? requestId.slice(0, 80) : null
  if (rid) activeAIRequests.set(rid, controller)
  let text: string
  try {
    text = await callChatCompletion(model, apiKey, plan.request, {
      timeoutMs: 120000,
      signal: controller.signal
    })
  } catch (err: any) {
    if (controller.signal.aborted) {
      logger.info('model', 'AI 请求已由用户取消')
      throw new Error('已取消 AI 生成')
    }
    logger.error('model', `AI 请求失败（${model.type}）`, err?.code || err?.name || 'unknown')
    throw err
  } finally {
    if (rid) activeAIRequests.delete(rid)
  }
  const detail = core.applyAIResult(reportId, text, plan.meta, plan.restoreMap, sectionKey)
  persist()
  logger.info('model', `AI 报告生成完成（匿名化=${anonymize ? '是' : '否'}）`)
  return detail
}

function buildHandlers(): Record<string, (...args: any[]) => any> {
  return {
    getBootstrap: () => ({
      state: core.getState(),
      security: securityInfo(),
      warnings: []
    }),
    createClass: (input: any) => {
      const cls = core.createClass(assertObject(input, '班级信息') as any)
      persist()
      return cls
    },
    updateClass: (id: string, patch: any) => {
      const cls = core.updateClass(assertString(id, '班级 ID'), assertObject(patch, '班级信息'))
      persist()
      return cls
    },
    archiveClass: (id: string) => {
      core.archiveClass(assertString(id, '班级 ID'))
      persist()
    },
    unarchiveClass: (id: string) => {
      core.unarchiveClass(assertString(id, '班级 ID'))
      persist()
    },
    deleteClass: (id: string) => {
      core.deleteClass(assertString(id, '班级 ID'))
      persist()
    },
    setDefaultClass: (id: string) => {
      core.setDefaultClass(assertString(id, '班级 ID'))
      persist()
    },
    createStudent: (classId: string, input: any) => {
      const st = core.createStudent(assertString(classId, '班级 ID'), assertObject(input, '学生信息') as any)
      persist()
      return st
    },
    updateStudent: (id: string, patch: any) => {
      const st = core.updateStudent(assertString(id, '学生 ID'), assertObject(patch, '学生信息'))
      persist()
      return st
    },
    setStudentStatus: (id: string, status: any) => {
      const st = core.setStudentStatus(assertString(id, '学生 ID'), status)
      persist()
      return st
    },
    deleteStudent: (id: string) => {
      core.deleteStudent(assertString(id, '学生 ID'))
      persist()
    },
    createSubject: (name: string) => {
      const sub = core.createSubject(assertString(name, '科目名称'))
      persist()
      return sub
    },
    createExam: (classId: string, input: any) => {
      const exam = core.createExam(assertString(classId, '班级 ID'), assertObject(input, '考试信息') as any)
      persist()
      return exam
    },
    updateExam: (id: string, patch: any) => {
      const exam = core.updateExam(assertString(id, '考试 ID'), assertObject(patch, '考试信息'))
      persist()
      return exam
    },
    setExamSubjects: (examId: string, subjects: any) => {
      if (!Array.isArray(subjects)) throw new Error('科目列表格式不正确')
      core.setExamSubjects(assertString(examId, '考试 ID'), subjects)
      persist()
    },
    archiveExam: (id: string) => {
      core.archiveExam(assertString(id, '考试 ID'))
      persist()
    },
    deleteExam: (id: string) => {
      core.deleteExam(assertString(id, '考试 ID'))
      persist()
    },
    setDefaultExam: (id: string) => {
      core.setDefaultExam(assertString(id, '考试 ID'))
      persist()
    },
    updateScoreCell: (examId: string, subjectId: string, studentId: string, input: any) => {
      core.updateScoreCell(
        assertString(examId, '考试 ID'),
        assertString(subjectId, '科目 ID'),
        assertString(studentId, '学生 ID'),
        assertObject(input, '成绩信息') as any
      )
      persist()
    },
    getGradeSheet: (examId: string) => core.getGradeSheet(assertString(examId, '考试 ID')),
    parseImportFile: (fileName: string, bytes: unknown) => {
      const data = toUint8Array(bytes)
      if (data.length > MAX_IMPORT_BYTES) throw new Error('文件过大，无法导入')
      return parseWorkbookBytes(assertString(fileName, '文件名'), data)
    },
    parseClipboard: (text: string) => parseClipboardWorkbook(assertString(text, '剪贴板内容')),
    validateImport: (input: any) => core.validateImport(assertObject(input, '导入校验参数') as any),
    commitImport: (input: any) => {
      const res = core.commitImport(assertObject(input, '导入参数') as any)
      persist()
      logger.info('import', `成绩导入已提交：批次 ${res.batchId.slice(0, 8)}，行数 ${res.summary.importedRows}`)
      return res
    },
    undoImport: (batchId: string) => {
      const summary = core.undoImport(assertString(batchId, '批次 ID'))
      persist()
      logger.info('import', '导入批次已撤销')
      return summary
    },
    listImportBatches: (classId: string) => core.listImportBatches(assertString(classId, '班级 ID')),
    listReports: (examId: string) => core.listReports(assertString(examId, '考试 ID')),
    getReport: (reportId: string) => core.getReport(assertString(reportId, '报告 ID')),
    generateDataReports: (input: any) => {
      const data = assertObject(input, '生成参数')
      const list = core.generateDataReports(data as any)
      persist()
      return list
    },
    generateAIReport: (input: any) => handleGenerateAI(input),
    rewriteReportSection: (input: any) => {
      const data = assertObject(input, '重写参数')
      const sectionKey = data.sectionKey
      if (!['overall', 'subjects', 'trend', 'causes', 'teacher'].includes(sectionKey)) {
        throw new Error('无效的报告分节')
      }
      return handleGenerateAI(
        {
          reportId: data.reportId,
          modelId: data.modelId,
          anonymize: data.anonymize,
          confirmedNoAnonymize: data.confirmedNoAnonymize,
          requestId: data.requestId
        },
        sectionKey
      )
    },
    cancelAI: (requestId: string) => {
      const rid = assertString(requestId, '请求 ID')
      activeAIRequests.get(rid)?.abort()
    },
    updateReport: (reportId: string, input: any) => {
      const detail = core.updateReport(assertString(reportId, '报告 ID'), assertObject(input, '报告内容'))
      persist()
      return detail
    },
    confirmReport: (reportId: string) => {
      const detail = core.confirmReport(assertString(reportId, '报告 ID'))
      persist()
      return detail
    },
    unlockReport: (reportId: string) => {
      const detail = core.unlockReport(assertString(reportId, '报告 ID'))
      persist()
      return detail
    },
    deleteReport: (reportId: string) => {
      core.deleteReport(assertString(reportId, '报告 ID'))
      persist()
    },
    getAnonymizedPreview: (reportId: string, anonymize: boolean) =>
      core.getAnonymizedPreview(assertString(reportId, '报告 ID'), !!anonymize),
    exportReportPdf: (reportId: string) => exportService.exportReportPdf(assertString(reportId, '报告 ID')),
    saveModel: (input: any) => {
      const data = assertObject(input, '模型配置')
      const existing = data.id ? core.getState().models.find((m) => m.id === data.id) : undefined
      let hasKey = existing?.hasApiKey ?? false
      if (data.apiKey !== undefined) hasKey = !!String(data.apiKey).trim()
      const config = core.saveModelConfig(data as any, hasKey)
      if (data.apiKey !== undefined) {
        keyStore.setApiKey(config.id, String(data.apiKey).trim())
      }
      persist()
      return config
    },
    deleteModel: (id: string) => {
      const modelId = assertString(id, '模型 ID')
      core.deleteModel(modelId)
      keyStore.deleteApiKey(modelId)
      persist()
    },
    setDefaultModel: (id: string) => {
      core.setDefaultModel(assertString(id, '模型 ID'))
      persist()
    },
    testModel: async (input: ModelTestInput) => {
      const data = assertObject(input, '测试参数') as ModelTestInput
      const existing = data.id ? core.getState().models.find((m) => m.id === data.id) : undefined
      const runtime = {
        type: (data.config?.type ?? existing?.type ?? 'ollama') as 'openai' | 'ollama',
        baseUrl: data.config?.baseUrl ?? existing?.baseUrl ?? 'http://127.0.0.1:11434',
        model: data.config?.model ?? existing?.model ?? ''
      }
      const apiKey = data.apiKey !== undefined ? data.apiKey : existing ? keyStore.getApiKey(existing.id) : undefined
      return testModelConnection(runtime, apiKey)
    },
    listOllamaModels: (baseUrl: string) => listOllamaModels(assertString(baseUrl, '地址')),
    saveRules: (input: any) => {
      const data = assertObject(input, '规则参数')
      core.saveRules(data.rules, data.rulesMarkdown ?? '')
      persist()
      return {}
    },
    resetRules: () => {
      core.resetRules()
      persist()
    },
    createPlan: (classId: string, input: any) => {
      const detail = core.createPlan(assertString(classId, '班级 ID'), assertObject(input, '方案信息') as any)
      persist()
      return detail
    },
    copyPlan: (planId: string, name: string) => {
      const detail = core.copyPlan(assertString(planId, '方案 ID'), assertString(name, '方案名称'))
      persist()
      return detail
    },
    renamePlan: (planId: string, name: string) => {
      core.renamePlan(assertString(planId, '方案 ID'), assertString(name, '方案名称'))
      persist()
    },
    deletePlan: (planId: string) => {
      core.deletePlan(assertString(planId, '方案 ID'))
      persist()
    },
    setActivePlan: (planId: string) => {
      core.setActivePlan(assertString(planId, '方案 ID'))
      persist()
    },
    updateLayout: (planId: string, input: any) => {
      const detail = core.updateLayout(assertString(planId, '方案 ID'), assertObject(input, '布局信息') as any)
      persist()
      return detail
    },
    saveSeats: (planId: string, seats: any) => {
      if (!Array.isArray(seats)) throw new Error('座位数据格式不正确')
      const detail = core.saveSeats(assertString(planId, '方案 ID'), seats)
      persist()
      return detail
    },
    getPlanDetail: (planId: string) => core.getPlanDetail(assertString(planId, '方案 ID')),
    exportSeatingPng: (input: any) => {
      const data = assertObject(input, '导出参数')
      const fileName = exportService.defaultSeatingPngName(assertString(data.planId, '方案 ID'))
      return exportService.exportSeatingPng(String(data.dataUrl ?? ''), fileName)
    },
    exportSeatingPdf: (input: any) => {
      const data = assertObject(input, '导出参数')
      return exportService.exportSeatingPdf({
        planId: assertString(data.planId, '方案 ID'),
        imageDataUrl: typeof data.imageDataUrl === 'string' ? data.imageDataUrl : null,
        dateText: String(data.dateText ?? '')
      })
    },
    getSecurityInfo: () => securityInfo(),
    openDataDir: async () => {
      await shell.openPath(paths.root)
    },
    clearCache: () => {
      for (const dir of [paths.cacheDir, paths.tempDir]) {
        try {
          for (const name of readdirSync(dir)) {
            rmSync(join(dir, name), { recursive: true, force: true })
          }
        } catch {
          /* ignore */
        }
      }
      logger.info('data', '缓存与临时文件已清理')
    },
    completeOnboarding: (input: any) => {
      const data = assertObject(input, '首次设置参数')
      if (data.createClass) core.createClass(assertObject(data.createClass, '班级信息') as any)
      if (data.model) {
        const modelInput = assertObject(data.model, '模型配置')
        const existing = modelInput.id ? core.getState().models.find((m) => m.id === modelInput.id) : undefined
        let hasKey = existing?.hasApiKey ?? false
        if (modelInput.apiKey !== undefined) hasKey = !!String(modelInput.apiKey).trim()
        const config = core.saveModelConfig(modelInput as any, hasKey)
        if (modelInput.apiKey !== undefined) keyStore.setApiKey(config.id, String(modelInput.apiKey).trim())
      }
      core.updateConfig({ onboardingCompleted: true })
      persist()
    },
    clearAllData: () => {
      core.resetAllData()
      keyStore.clearAllCredentials()
      persist()
      logger.info('data', '用户已清空全部数据')
    },
    checkUpdate: (): Promise<UpdateCheckResult> =>
      checkGitHubLatestRelease(core.getState().config.releaseRepo || '', APP_VERSION),
    openExternal: async (url: string) => {
      const u = assertString(url, '链接')
      if (!/^https?:\/\//i.test(u)) throw new Error('只允许打开 http/https 链接')
      await shell.openExternal(u)
    },
    loadSampleData: () => {
      const res = core.loadSampleData()
      persist()
      return res
    },
    logEvent: (module: string, message: string) => {
      logger.info(sanitizeLogMessage(module).slice(0, 40), sanitizeLogMessage(message))
    }
  }
}

function registerIpc(): void {
  const handlers = buildHandlers()
  ipcMain.handle('cw:invoke', async (_event, method: unknown, args: unknown) => {
    if (typeof method !== 'string' || !(method in handlers)) {
      throw new Error('未知操作')
    }
    const list = Array.isArray(args) ? args : []
    return handlers[method](...list)
  })
}

function saveWindowBounds(): void {
  if (!mainWindow || mainWindow.isDestroyed() || !core) return
  try {
    const bounds = mainWindow.getBounds()
    core.updateConfig({
      windowBounds: { width: bounds.width, height: bounds.height, x: bounds.x, y: bounds.y }
    })
    persist()
  } catch {
    /* ignore */
  }
}

function createMainWindow(): void {
  const saved = core.getState().config.windowBounds
  mainWindow = new BrowserWindow({
    width: Math.max(1024, saved?.width ?? 1280),
    height: Math.max(680, saved?.height ?? 840),
    x: saved?.x,
    y: saved?.y,
    minWidth: 1024,
    minHeight: 680,
    show: false,
    backgroundColor: '#f5f8fd',
    icon: app.isPackaged ? join(process.resourcesPath, 'icon.png') : join(__dirname, '../../resources/icon.png'),
    title: 'ClassWorkbench · 教师工作台',
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      webSecurity: true,
      spellcheck: false
    }
  })

  mainWindow.once('ready-to-show', () => mainWindow?.show())
  mainWindow.on('close', saveWindowBounds)
  mainWindow.on('closed', () => {
    mainWindow = null
  })

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) shell.openExternal(url)
    return { action: 'deny' }
  })
  mainWindow.webContents.on('will-navigate', (event, url) => {
    const devUrl = process.env['ELECTRON_RENDERER_URL']
    if (devUrl && url.startsWith(devUrl)) return
    if (url.startsWith('file://')) return
    event.preventDefault()
    if (/^https?:\/\//i.test(url)) shell.openExternal(url)
  })

  const devUrl = process.env['ELECTRON_RENDERER_URL']
  if (devUrl) {
    mainWindow.loadURL(devUrl)
  } else {
    mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

const gotLock = app.requestSingleInstanceLock()
if (!gotLock) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore()
      mainWindow.focus()
    }
  })

  app.whenReady().then(() => {
    app.setAppUserModelId('com.example.classworkbench')
    if (!bootstrap()) {
      app.quit()
      return
    }
    registerIpc()
    createMainWindow()
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createMainWindow()
    })
  })

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit()
  })

  app.on('before-quit', () => {
    try {
      if (database) database.close()
    } catch {
      /* ignore */
    }
  })
}

export type { ExportResult }
