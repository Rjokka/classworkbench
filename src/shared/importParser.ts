import * as XLSX from 'xlsx'
import { MAX_IMPORT_BYTES } from './constants'
import { parseClipboardTable, parseDelimitedText } from './importValidation'
import type { ParsedSheet, ParsedWorkbook } from './types'

function decodeText(bytes: Uint8Array): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    try {
      return new TextDecoder('gb18030').decode(bytes)
    } catch {
      return new TextDecoder('utf-8').decode(bytes)
    }
  }
}

function normalizeSheetRows(rawRows: unknown[][]): string[][] {
  const rows: string[][] = []
  for (const raw of rawRows) {
    if (!Array.isArray(raw)) continue
    const row = raw.map((cell) => {
      if (cell == null) return ''
      if (typeof cell === 'number') return Number.isFinite(cell) ? String(cell) : ''
      return String(cell).replace(/\u00a0/g, ' ').trim()
    })
    while (row.length && row[row.length - 1] === '') row.pop()
    if (row.some((c) => c !== '')) rows.push(row)
    if (rows.length > 3000) break
  }
  return rows
}

export function parseWorkbookBytes(fileName: string, bytes: Uint8Array): ParsedWorkbook {
  if (!bytes || !bytes.length) throw new Error('文件内容为空')
  if (bytes.length > MAX_IMPORT_BYTES) {
    throw new Error(`文件过大（上限 ${Math.round(MAX_IMPORT_BYTES / 1024 / 1024)} MB）；请拆分后导入`)
  }
  const safeName = String(fileName || '未命名文件').split(/[\\/]/).pop() || '未命名文件'
  const lower = safeName.toLowerCase()

  if (lower.endsWith('.csv') || lower.endsWith('.tsv') || lower.endsWith('.txt')) {
    const text = decodeText(bytes)
    const rows = parseDelimitedText(text)
    if (!rows.length) throw new Error('文件中没有可读取的表格数据')
    return {
      fileName: safeName,
      sourceType: 'csv',
      sheets: [{ name: '数据', rows }]
    }
  }

  if (lower.endsWith('.xls')) {
    throw new Error('.xls 格式暂不支持（P1）；请在 Excel 中另存为 .xlsx 或 .csv 后再导入')
  }

  let workbook: XLSX.WorkBook
  try {
    workbook = XLSX.read(bytes, { type: 'array', raw: false, cellDates: false, dense: false })
  } catch (err) {
    throw new Error(`无法解析该文件：${(err as Error).message}。请确认是有效的 .xlsx 或 .csv 文件`)
  }
  const sheets: ParsedSheet[] = []
  for (const name of workbook.SheetNames) {
    const ws = workbook.Sheets[name]
    if (!ws) continue
    const rawRows = XLSX.utils.sheet_to_json(ws, {
      header: 1,
      raw: false,
      defval: '',
      blankrows: false
    }) as unknown[][]
    const rows = normalizeSheetRows(rawRows)
    if (rows.length) sheets.push({ name, rows })
  }
  if (!sheets.length) throw new Error('工作簿中没有可读取的数据工作表')
  return {
    fileName: safeName,
    sourceType: lower.endsWith('.xlsx') || lower.endsWith('.xlsm') ? 'xlsx' : 'csv',
    sheets
  }
}

export function parseClipboardWorkbook(text: string): ParsedWorkbook {
  const cleaned = String(text ?? '').trim()
  if (!cleaned) throw new Error('粘贴内容为空，请先在 Excel 中复制含标题的成绩区域')
  const rows = parseClipboardTable(cleaned)
  if (!rows.length) throw new Error('未识别到表格数据，请检查粘贴内容')
  if (rows.length > 3000) throw new Error('粘贴内容行数过多（上限 3000 行）')
  return {
    fileName: '从 Excel 粘贴',
    sourceType: 'clipboard',
    sheets: [{ name: '剪贴板', rows: normalizeSheetRows(rows) }]
  }
}
