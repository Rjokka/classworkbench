import { app, BrowserWindow, dialog } from 'electron'
import { promises as fs } from 'node:fs'
import { join } from 'node:path'
import type { WorkbenchCore } from '../../shared/core'
import {
  buildReportExportFileName,
  buildReportPrintHTML,
  buildSeatingExportFileName,
  buildSeatingPrintHTML
} from '../../shared/printTemplates'
import type { ExportResult } from '../../shared/types'
import { todayIso } from '../../shared/utils'
import type { AppPaths } from '../paths'
import type { SanitizedLogger } from '../logger'

export class ExportService {
  private core: WorkbenchCore
  private paths: AppPaths
  private logger: SanitizedLogger
  private getMainWindow: () => BrowserWindow | null

  constructor(
    core: WorkbenchCore,
    paths: AppPaths,
    logger: SanitizedLogger,
    getMainWindow: () => BrowserWindow | null
  ) {
    this.core = core
    this.paths = paths
    this.logger = logger
    this.getMainWindow = getMainWindow
  }

  private async chooseSavePath(defaultFileName: string, filterName: string, ext: string): Promise<string | null> {
    const win = this.getMainWindow()
    const defaultDir = app.getPath('documents')
    const options: Electron.SaveDialogOptions = {
      title: '选择保存位置',
      defaultPath: join(defaultDir, defaultFileName),
      filters: [{ name: filterName, extensions: [ext] }]
    }
    const result = win ? await dialog.showSaveDialog(win, options) : await dialog.showSaveDialog(options)
    if (result.canceled || !result.filePath) return null
    return result.filePath
  }

  async printHtmlToPdf(
    html: string,
    defaultFileName: string,
    landscape: boolean
  ): Promise<ExportResult> {
    const savePath = await this.chooseSavePath(defaultFileName, 'PDF 文档', 'pdf')
    if (!savePath) return { saved: false, canceled: true }
    const tempPath = join(this.paths.tempDir, `print-${Date.now()}-${Math.random().toString(36).slice(2)}.html`)
    let printWin: BrowserWindow | null = null
    try {
      await fs.mkdir(this.paths.tempDir, { recursive: true })
      await fs.writeFile(tempPath, html, 'utf8')
      printWin = new BrowserWindow({
        show: false,
        width: 1100,
        height: 800,
        webPreferences: {
          sandbox: true,
          contextIsolation: true,
          nodeIntegration: false,
          webSecurity: true
        }
      })
      const loaded = new Promise<void>((resolve, reject) => {
        if (!printWin) return reject(new Error('打印窗口创建失败'))
        printWin.webContents.once('did-finish-load', () => resolve())
        printWin.webContents.once('did-fail-load', (_e, code, desc) => reject(new Error(`打印页加载失败：${desc} (${code})`)))
      })
      await printWin.loadFile(tempPath)
      await loaded
      await printWin.webContents
        .executeJavaScript(
          `Promise.all(Array.from(document.images).map(img => img.complete ? Promise.resolve() : new Promise(r => { img.onload = r; img.onerror = r; }))).then(() => document.fonts && document.fonts.ready ? document.fonts.ready.then(() => true) : true)`
        )
        .catch(() => true)
      const pdf = await printWin.webContents.printToPDF({
        landscape,
        pageSize: 'A4',
        printBackground: true,
        preferCSSPageSize: true,
        displayHeaderFooter: false
      })
      await fs.writeFile(savePath, pdf)
      this.logger.info('export', `PDF 已保存（${landscape ? 'A4 横向' : 'A4 纵向'}，${pdf.length} bytes）`)
      return { saved: true, path: savePath }
    } catch (err) {
      this.logger.error('export', 'PDF 导出失败', (err as Error).name)
      throw new Error(`导出 PDF 失败：${(err as Error).message}`)
    } finally {
      if (printWin && !printWin.isDestroyed()) printWin.close()
      await fs.unlink(tempPath).catch(() => undefined)
    }
  }

  async exportReportPdf(reportId: string): Promise<ExportResult> {
    const detail = this.core.getReport(reportId)
    const html = buildReportPrintHTML(detail)
    const dateText = todayIso()
    const fileName = buildReportExportFileName(detail.classRoom.name, detail.exam.name, dateText)
    return this.printHtmlToPdf(html, fileName, false)
  }

  async exportSeatingPng(dataUrl: string, defaultFileName: string): Promise<ExportResult> {
    const match = /^data:image\/png;base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl ?? ''))
    if (!match) throw new Error('无效的 PNG 图像数据')
    const buffer = Buffer.from(match[1], 'base64')
    if (buffer.length > 30 * 1024 * 1024) throw new Error('图像数据过大')
    const savePath = await this.chooseSavePath(defaultFileName, 'PNG 图片', 'png')
    if (!savePath) return { saved: false, canceled: true }
    await fs.writeFile(savePath, buffer)
    this.logger.info('export', `座位表 PNG 已保存（${buffer.length} bytes）`)
    return { saved: true, path: savePath }
  }

  async exportSeatingPdf(input: { planId: string; imageDataUrl: string | null; dateText: string }): Promise<ExportResult> {
    const detail = this.core.getPlanDetail(input.planId)
    const classRoom = this.core.getState().classes.find((c) => c.id === detail.plan.classId)
    if (!classRoom) throw new Error('班级不存在')
    const examId = this.core.getState().config.defaultExamId
    const exam = examId ? this.core.getState().exams.find((e) => e.id === examId && e.classId === classRoom.id) ?? null : null
    const dateText = input.dateText || todayIso()
    const html = buildSeatingPrintHTML({
      classRoom,
      exam,
      plan: detail.plan,
      seats: detail.seats,
      students: detail.students,
      imageDataUrl: input.imageDataUrl && input.imageDataUrl.startsWith('data:image/') ? input.imageDataUrl : null,
      dateText
    })
    const fileName = buildSeatingExportFileName(classRoom.name, detail.plan.name, dateText, 'pdf')
    return this.printHtmlToPdf(html, fileName, true)
  }

  defaultSeatingPngName(planId: string): string {
    const detail = this.core.getPlanDetail(planId)
    const classRoom = this.core.getState().classes.find((c) => c.id === detail.plan.classId)
    return buildSeatingExportFileName(classRoom?.name ?? '班级', detail.plan.name, todayIso(), 'png')
  }
}
