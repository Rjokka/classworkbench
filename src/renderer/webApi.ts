import { APP_VERSION } from '@shared/constants'
import { WorkbenchCore } from '@shared/core'
import { parseClipboardWorkbook, parseWorkbookBytes } from '@shared/importParser'
import { callChatCompletion, checkGitHubLatestRelease, listOllamaModels, testModelConnection } from '@shared/modelClient'
import {
  buildReportPrintHTML,
  buildSeatingExportFileName,
  buildSeatingPrintHTML
} from '@shared/printTemplates'
import type {
  ExportResult,
  ModelSaveInput,
  ModelTestInput,
  SecurityInfo,
  UpdateCheckResult,
  WorkbenchApi
} from '@shared/types'
import { todayIso } from '@shared/utils'

const STORAGE_KEY = 'classworkbench.web.state.v1'
const KEY_STORAGE = 'classworkbench.web.keys.v1'

function loadKeysFromSession(): Map<string, string> {
  const map = new Map<string, string>()
  try {
    const raw = sessionStorage.getItem(KEY_STORAGE)
    if (raw) {
      const parsed = JSON.parse(raw)
      if (parsed && typeof parsed === 'object') {
        for (const [k, v] of Object.entries(parsed)) {
          if (typeof v === 'string' && v) map.set(k, v)
        }
      }
    }
  } catch {
    /* ignore */
  }
  return map
}

function saveKeysToSession(map: Map<string, string>): void {
  try {
    if (map.size === 0) sessionStorage.removeItem(KEY_STORAGE)
    else sessionStorage.setItem(KEY_STORAGE, JSON.stringify(Object.fromEntries(map)))
  } catch {
    /* ignore */
  }
}

function loadStateFromStorage(): { state: unknown; warning?: string } {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return { state: null }
    return { state: JSON.parse(raw) }
  } catch {
    return { state: null, warning: '本地浏览器数据读取失败，已使用空工作台；原数据未被自动删除。' }
  }
}

function printHtmlInNewWindow(html: string, title: string): void {
  const win = window.open('', '_blank', 'width=1000,height=1200')
  if (!win) throw new Error('浏览器阻止了打印窗口，请允许弹出窗口后重试')
  win.document.open()
  win.document.write(html)
  win.document.close()
  win.document.title = title
  setTimeout(() => {
    try {
      win.focus()
      win.print()
    } catch {
      /* ignore */
    }
  }, 350)
}

export function createWebApi(): WorkbenchApi {
  const initial = loadStateFromStorage()
  const core = new WorkbenchCore(initial.state as any)
  const warnings: string[] = initial.warning ? [initial.warning] : []
  /** 在线体验版只在当前标签页会话中保存 API Key，不写入 localStorage、不进入仓库。 */
  const apiKeys = loadKeysFromSession()
  const activeControllers = new Map<string, AbortController>()

  function syncKeyFlags(): void {
    for (const m of core.getState().models) {
      m.hasApiKey = apiKeys.has(m.id)
    }
  }

  function persist(): void {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(core.getState()))
    } catch (err) {
      throw new Error(`浏览器本地存储写入失败：${(err as Error).message}。请清理浏览器存储空间后重试。`)
    }
  }

  function security(): SecurityInfo {
    return {
      dataDir: '浏览器本地存储（localStorage · 在线体验版）',
      encryptionEnabled: false,
      platform: 'web',
      isWeb: true,
      appVersion: APP_VERSION,
      note:
        '在线体验版仅用于演示与试用，数据保存在当前浏览器、未做本地数据库加密，请不要录入真实学生信息。正式版为 Windows 桌面应用，使用 SQLCipher + DPAPI 本地加密。'
    }
  }

  async function handleAI(
    input: {
      reportId: string
      modelId: string
      anonymize: boolean
      confirmedNoAnonymize?: boolean
      requestId?: string
    },
    sectionKey?: any
  ) {
    const model = core.getState().models.find((m) => m.id === input.modelId)
    if (!model) throw new Error('模型服务不存在，请先在设置中配置模型')
    if (model.type === 'openai' && model.anonymize && !input.anonymize && !input.confirmedNoAnonymize) {
      throw new Error('云端匿名化处于开启状态；如需关闭，请先完成二次确认。')
    }
    const apiKey = apiKeys.get(model.id)
    if (model.type === 'openai' && !apiKey) {
      throw new Error('请先在“设置 → AI 助手”填写智谱 GLM API Key。')
    }
    const plan = core.prepareAIRequest(input.reportId, input.modelId, input.anonymize, sectionKey)
    const controller = new AbortController()
    if (input.requestId) activeControllers.set(input.requestId, controller)
    try {
      const text = await callChatCompletion(model, apiKey, plan.request, {
        timeoutMs: 120000,
        signal: controller.signal
      })
      const detail = core.applyAIResult(input.reportId, text, plan.meta, plan.restoreMap, sectionKey)
      persist()
      return detail
    } catch (err) {
      if (controller.signal.aborted) throw new Error('已取消 AI 生成')
      throw err
    } finally {
      if (input.requestId) activeControllers.delete(input.requestId)
    }
  }

  const api: WorkbenchApi = {
    mode: 'web',
    async getBootstrap() {
      syncKeyFlags()
      return { state: core.getState(), security: security(), warnings: [...warnings] }
    },
    async createClass(input) {
      const res = core.createClass(input)
      persist()
      return res
    },
    async updateClass(id, patch) {
      const res = core.updateClass(id, patch)
      persist()
      return res
    },
    async archiveClass(id) {
      core.archiveClass(id)
      persist()
    },
    async unarchiveClass(id) {
      core.unarchiveClass(id)
      persist()
    },
    async deleteClass(id) {
      core.deleteClass(id)
      persist()
    },
    async setDefaultClass(id) {
      core.setDefaultClass(id)
      persist()
    },
    async createStudent(classId, input) {
      const res = core.createStudent(classId, input)
      persist()
      return res
    },
    async updateStudent(id, patch) {
      const res = core.updateStudent(id, patch)
      persist()
      return res
    },
    async setStudentStatus(id, status) {
      const res = core.setStudentStatus(id, status)
      persist()
      return res
    },
    async deleteStudent(id) {
      core.deleteStudent(id)
      persist()
    },
    async createSubject(name) {
      const res = core.createSubject(name)
      persist()
      return res
    },
    async createExam(classId, input) {
      const res = core.createExam(classId, input)
      persist()
      return res
    },
    async updateExam(id, patch) {
      const res = core.updateExam(id, patch)
      persist()
      return res
    },
    async setExamSubjects(examId, subjects) {
      core.setExamSubjects(examId, subjects)
      persist()
    },
    async archiveExam(id) {
      core.archiveExam(id)
      persist()
    },
    async deleteExam(id) {
      core.deleteExam(id)
      persist()
    },
    async setDefaultExam(id) {
      core.setDefaultExam(id)
      persist()
    },
    async updateScoreCell(examId, subjectId, studentId, input) {
      core.updateScoreCell(examId, subjectId, studentId, input)
      persist()
    },
    async getGradeSheet(examId) {
      return core.getGradeSheet(examId)
    },
    async parseImportFile(fileName, bytes) {
      return parseWorkbookBytes(fileName, bytes)
    },
    async parseClipboard(text) {
      return parseClipboardWorkbook(text)
    },
    async validateImport(input) {
      return core.validateImport(input)
    },
    async commitImport(input) {
      const res = core.commitImport(input)
      persist()
      return res
    },
    async undoImport(batchId) {
      const res = core.undoImport(batchId)
      persist()
      return res
    },
    async listImportBatches(classId) {
      return core.listImportBatches(classId)
    },
    async listReports(examId) {
      return core.listReports(examId)
    },
    async getReport(reportId) {
      return core.getReport(reportId)
    },
    async generateDataReports(input) {
      const res = core.generateDataReports(input)
      persist()
      return res
    },
    async generateAIReport(input) {
      return handleAI(input)
    },
    async rewriteReportSection(input) {
      return handleAI(input, input.sectionKey)
    },
    async cancelAI(requestId) {
      activeControllers.get(requestId)?.abort()
    },
    async updateReport(reportId, input) {
      const res = core.updateReport(reportId, input)
      persist()
      return res
    },
    async confirmReport(reportId) {
      const res = core.confirmReport(reportId)
      persist()
      return res
    },
    async unlockReport(reportId) {
      const res = core.unlockReport(reportId)
      persist()
      return res
    },
    async deleteReport(reportId) {
      core.deleteReport(reportId)
      persist()
    },
    async getAnonymizedPreview(reportId, anonymize) {
      return core.getAnonymizedPreview(reportId, anonymize)
    },
    async exportReportPdf(reportId) {
      const detail = core.getReport(reportId)
      const html = buildReportPrintHTML(detail)
      printHtmlInNewWindow(html, '学习报告')
      return { saved: true, path: '浏览器打印对话框' }
    },
    async saveModel(input: ModelSaveInput) {
      const existing = input.id ? core.getState().models.find((m) => m.id === input.id) : undefined
      let hasKey = existing?.hasApiKey ?? false
      if (input.apiKey !== undefined) hasKey = !!String(input.apiKey).trim()
      const config = core.saveModelConfig(input, hasKey)
      if (input.apiKey !== undefined) {
        const key = String(input.apiKey).trim()
        if (key) apiKeys.set(config.id, key)
        else apiKeys.delete(config.id)
        saveKeysToSession(apiKeys)
      }
      syncKeyFlags()
      persist()
      return config
    },
    async deleteModel(id) {
      core.deleteModel(id)
      apiKeys.delete(id)
      saveKeysToSession(apiKeys)
      syncKeyFlags()
      persist()
    },
    async setDefaultModel(id) {
      core.setDefaultModel(id)
      persist()
    },
    async testModel(input: ModelTestInput) {
      const existing = input.id ? core.getState().models.find((m) => m.id === input.id) : undefined
      const runtime = {
        type: (input.config?.type ?? existing?.type ?? 'ollama') as 'openai' | 'ollama',
        baseUrl: input.config?.baseUrl ?? existing?.baseUrl ?? 'http://127.0.0.1:11434',
        model: input.config?.model ?? existing?.model ?? ''
      }
      const apiKey = input.apiKey !== undefined ? input.apiKey : existing ? apiKeys.get(existing.id) : undefined
      return testModelConnection(runtime, apiKey)
    },
    async listOllamaModels(baseUrl) {
      return listOllamaModels(baseUrl)
    },
    async saveRules(input) {
      core.saveRules(input.rules, input.rulesMarkdown)
      persist()
      return {}
    },
    async resetRules() {
      core.resetRules()
      persist()
    },
    async createPlan(classId, input) {
      const res = core.createPlan(classId, input)
      persist()
      return res
    },
    async copyPlan(planId, name) {
      const res = core.copyPlan(planId, name)
      persist()
      return res
    },
    async renamePlan(planId, name) {
      core.renamePlan(planId, name)
      persist()
    },
    async deletePlan(planId) {
      core.deletePlan(planId)
      persist()
    },
    async setActivePlan(planId) {
      core.setActivePlan(planId)
      persist()
    },
    async updateLayout(planId, input) {
      const res = core.updateLayout(planId, input)
      persist()
      return res
    },
    async saveSeats(planId, seats) {
      const res = core.saveSeats(planId, seats)
      persist()
      return res
    },
    async getPlanDetail(planId) {
      return core.getPlanDetail(planId)
    },
    async exportSeatingPng(input): Promise<ExportResult> {
      const detail = core.getPlanDetail(input.planId)
      const classRoom = core.getState().classes.find((c) => c.id === detail.plan.classId)
      const fileName = buildSeatingExportFileName(
        classRoom?.name ?? '班级',
        detail.plan.name,
        input.dateText || todayIso(),
        'png'
      )
      const a = document.createElement('a')
      a.href = input.dataUrl
      a.download = fileName
      document.body.appendChild(a)
      a.click()
      a.remove()
      return { saved: true, path: fileName }
    },
    async exportSeatingPdf(input): Promise<ExportResult> {
      const detail = core.getPlanDetail(input.planId)
      const classRoom = core.getState().classes.find((c) => c.id === detail.plan.classId)
      if (!classRoom) throw new Error('班级不存在')
      const examId = core.getState().config.defaultExamId
      const exam = examId
        ? core.getState().exams.find((e) => e.id === examId && e.classId === classRoom.id) ?? null
        : null
      const html = buildSeatingPrintHTML({
        classRoom,
        exam,
        plan: detail.plan,
        seats: detail.seats,
        students: detail.students,
        imageDataUrl: input.imageDataUrl,
        dateText: input.dateText || todayIso()
      })
      printHtmlInNewWindow(html, '座位表')
      return { saved: true, path: '浏览器打印对话框' }
    },
    async getSecurityInfo() {
      return security()
    },
    async openDataDir() {
      // 在线体验版无本地目录可打开
    },
    async clearCache() {
      // 在线体验版无独立缓存目录
    },
    async completeOnboarding(input) {
      if (input.createClass) core.createClass(input.createClass)
      if (input.model) {
        const existing = input.model.id ? core.getState().models.find((m) => m.id === input.model!.id) : undefined
        let hasKey = existing?.hasApiKey ?? false
        if (input.model.apiKey !== undefined) hasKey = !!String(input.model.apiKey).trim()
        const config = core.saveModelConfig(input.model, hasKey)
        if (input.model.apiKey !== undefined) {
          const key = String(input.model.apiKey).trim()
          if (key) apiKeys.set(config.id, key)
          else apiKeys.delete(config.id)
          saveKeysToSession(apiKeys)
        }
        syncKeyFlags()
      }
      core.updateConfig({ onboardingCompleted: true })
      persist()
    },
    async clearAllData() {
      core.resetAllData()
      apiKeys.clear()
      saveKeysToSession(apiKeys)
      syncKeyFlags()
      persist()
    },
    async checkUpdate(): Promise<UpdateCheckResult> {
      return checkGitHubLatestRelease(core.getState().config.releaseRepo || '', APP_VERSION)
    },
    async openExternal(url: string) {
      if (!/^https?:\/\//i.test(url)) throw new Error('只允许打开 http/https 链接')
      window.open(url, '_blank', 'noopener,noreferrer')
    },
    async loadSampleData() {
      const res = core.loadSampleData()
      persist()
      return res
    },
    async logEvent() {
      // 在线体验版不做本地日志落盘
    }
  }

  return api
}
