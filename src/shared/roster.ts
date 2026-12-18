import { normalizeNumericText } from './importValidation'
import type { Gender, Student } from './types'

export interface RosterMapping {
  /** -1 表示未检测到表头，数据从第一行开始。 */
  headerRow: number
  name: number | null
  studentNo: number | null
  gender: number | null
}

export interface RosterDraftRow {
  /** 原始行索引（从 0 开始）。 */
  rowIndex: number
  /** 原始文件行号（从 1 开始）。 */
  rowNo: number
  studentNo: string
  name: string
  gender: Gender | null
  autoNo?: boolean
}

export type RosterRowStatus = 'new' | 'duplicate' | 'invalid'

export interface RosterPreviewRow extends RosterDraftRow {
  status: RosterRowStatus
  message: string
  willImport: boolean
}

export interface RosterEvaluation {
  rows: RosterPreviewRow[]
  newCount: number
  duplicateCount: number
  invalidCount: number
}

const NAME_HEADER = /^(姓名|名字|学生姓名|学生名字|学生|name)$/i
const NO_HEADER = /^(学号|编号|考号|学籍号|序号|编号学号|no|id|number)$/i
const GENDER_HEADER = /^(性别|gender|sex)$/i

function normHeader(value: string): string {
  return String(value ?? '')
    .replace(/\s+/g, '')
    .replace(/[()（）[\]【】:：]/g, '')
    .toLowerCase()
}

function cellText(value: unknown): string {
  if (value == null) return ''
  return String(value)
    .replace(/\u00a0/g, ' ')
    .replace(/^['"]+|['"]+$/g, '')
    .trim()
}

export function normalizeStudentNo(value: unknown): string {
  let text = normalizeNumericText(cellText(value))
  text = text.replace(/\s+/g, '')
  // Excel 数值单元格可能被格式化为 1.0 / 01.00
  text = text.replace(/^(\d+)\.0+$/, '$1')
  return text
}

export function normalizeStudentName(value: unknown): string {
  return cellText(value)
    .replace(/^[•·\-—–_]+/, '')
    .replace(/\s+/g, ' ')
    .trim()
}

export function parseRosterGender(value: unknown): Gender | null {
  const text = cellText(value).toLowerCase()
  if (!text) return null
  if (/^(男|male|m|男生)$/.test(text)) return 'male'
  if (/^(女|female|f|女生)$/.test(text)) return 'female'
  if (/^(其他|other)$/.test(text)) return 'other'
  if (/^(未说明|未知|unknown)$/.test(text)) return 'unknown'
  return null
}

function looksLikeName(value: string): boolean {
  const text = normalizeStudentName(value)
  if (!text || text.length > 30) return false
  return /^[\u4e00-\u9fa5·]{2,10}$/.test(text)
}

function looksLikeNo(value: string): boolean {
  const text = normalizeStudentNo(value)
  return /^[A-Za-z]?\d{1,15}$/.test(text) || /^[A-Za-z0-9_-]{1,20}$/.test(text)
}

export function detectRosterColumns(headerCells: string[]): Pick<RosterMapping, 'name' | 'studentNo' | 'gender'> {
  const headers = (headerCells ?? []).map((c) => normHeader(c))
  const name = headers.findIndex((h) => NAME_HEADER.test(h))
  const studentNo = headers.findIndex((h) => NO_HEADER.test(h) && !NAME_HEADER.test(h))
  const gender = headers.findIndex((h) => GENDER_HEADER.test(h))
  return {
    name: name >= 0 ? name : null,
    studentNo: studentNo >= 0 ? studentNo : null,
    gender: gender >= 0 ? gender : null
  }
}

/** 自动识别花名册表头与姓名/学号/性别列；无表头时按列内容猜测。 */
export function detectRosterMapping(rows: string[][]): RosterMapping {
  const maxScan = Math.min(rows.length, 8)
  for (let r = 0; r < maxScan; r++) {
    const headers = (rows[r] ?? []).map((c) => normHeader(c))
    if (!headers.some(Boolean)) continue
    const cols = detectRosterColumns(rows[r] ?? [])
    if (cols.name != null || (cols.studentNo != null && headers.some((h) => /姓名|名字/.test(h)))) {
      return { headerRow: r, ...cols }
    }
  }

  // 无表头：根据前 20 行的列内容猜测
  const sample = rows.slice(0, 20)
  const colCount = Math.max(0, ...sample.map((r) => r.length))
  const nameCounts = Array.from({ length: colCount }, () => 0)
  const noCounts = Array.from({ length: colCount }, () => 0)
  for (const row of sample) {
    for (let c = 0; c < colCount; c++) {
      const value = row[c] ?? ''
      if (looksLikeName(value)) nameCounts[c] += 1
      else if (looksLikeNo(value)) noCounts[c] += 1
    }
  }
  let name = -1
  let nameBest = 0
  for (let c = 0; c < colCount; c++) {
    if (nameCounts[c] > nameBest) {
      nameBest = nameCounts[c]
      name = c
    }
  }
  let no = -1
  let noBest = 0
  for (let c = 0; c < colCount; c++) {
    if (c === name) continue
    if (noCounts[c] > noBest) {
      noBest = noCounts[c]
      no = c
    }
  }
  return {
    headerRow: -1,
    name: name >= 0 ? name : null,
    studentNo: no >= 0 ? no : null,
    gender: null
  }
}

export function extractRosterRows(rows: string[][], mapping: RosterMapping): RosterDraftRow[] {
  const start = mapping.headerRow >= 0 ? mapping.headerRow + 1 : 0
  const result: RosterDraftRow[] = []
  for (let i = start; i < rows.length; i++) {
    const row = rows[i] ?? []
    const name = mapping.name != null ? normalizeStudentName(row[mapping.name]) : ''
    const studentNo = mapping.studentNo != null ? normalizeStudentNo(row[mapping.studentNo]) : ''
    const gender = mapping.gender != null ? parseRosterGender(row[mapping.gender]) : null
    if (!name && !studentNo && !gender) continue
    result.push({
      rowIndex: i,
      rowNo: i + 1,
      studentNo,
      name,
      gender
    })
  }
  return result
}

/** 为没有学号的行按现有最大数字顺序补号，避免与现有学号冲突。 */
export function autoAssignStudentNos(rows: RosterDraftRow[], existingStudents: Pick<Student, 'studentNo'>[]): RosterDraftRow[] {
  const used = new Set<string>()
  const numericValues: number[] = []
  const numericStrings: string[] = []
  for (const st of existingStudents) {
    const no = normalizeStudentNo(st.studentNo)
    if (no) {
      used.add(no)
      if (/^\d+$/.test(no)) {
        numericValues.push(Number(no))
        numericStrings.push(no)
      }
    }
  }
  for (const row of rows) {
    if (row.studentNo) {
      used.add(row.studentNo)
      if (/^\d+$/.test(row.studentNo)) {
        numericValues.push(Number(row.studentNo))
        numericStrings.push(row.studentNo)
      }
    }
  }
  const maxNumeric = numericValues.length ? Math.max(...numericValues) : 0
  const width = Math.max(2, ...numericStrings.map((s) => s.length))
  let next = maxNumeric + 1
  return rows.map((row) => {
    if (row.studentNo || !row.name) return { ...row, autoNo: false }
    let candidate = String(next).padStart(width, '0')
    while (used.has(candidate)) {
      next += 1
      candidate = String(next).padStart(width, '0')
    }
    used.add(candidate)
    next += 1
    return { ...row, studentNo: candidate, autoNo: true }
  })
}

export function evaluateRosterRows(
  rows: RosterDraftRow[],
  existingStudents: Pick<Student, 'id' | 'studentNo' | 'name'>[],
  options: { autoNumber?: boolean } = {}
): RosterEvaluation {
  const autoNumber = options.autoNumber !== false
  const prepared = autoNumber ? autoAssignStudentNos(rows, existingStudents) : rows
  const existingByNo = new Map<string, Pick<Student, 'id' | 'studentNo' | 'name'>>()
  const existingByName = new Map<string, Pick<Student, 'id' | 'studentNo' | 'name'>>()
  for (const st of existingStudents) {
    const no = normalizeStudentNo(st.studentNo)
    if (no) existingByNo.set(no, st)
    const name = normalizeStudentName(st.name)
    if (name) existingByName.set(name, st)
  }
  const seenNo = new Map<string, number>()
  const seenName = new Map<string, number>()

  const preview: RosterPreviewRow[] = prepared.map((row) => {
    const no = normalizeStudentNo(row.studentNo)
    const name = normalizeStudentName(row.name)
    const base = { ...row, studentNo: no, name }

    if (!name) {
      return { ...base, status: 'invalid', message: '缺少姓名', willImport: false }
    }
    if (name.length > 30) {
      return { ...base, status: 'invalid', message: '姓名过长', willImport: false }
    }
    if (!no) {
      return { ...base, status: 'invalid', message: '缺少学号', willImport: false }
    }
    if (no.length > 30) {
      return { ...base, status: 'invalid', message: '学号过长', willImport: false }
    }

    const existingNo = existingByNo.get(no)
    if (existingNo) {
      return {
        ...base,
        status: 'duplicate',
        message: `学号已存在：${existingNo.name}`,
        willImport: false
      }
    }
    const existingName = existingByName.get(name)
    if (existingName) {
      return {
        ...base,
        status: 'duplicate',
        message: `姓名已存在（学号 ${existingName.studentNo}）`,
        willImport: false
      }
    }
    if (seenNo.has(no)) {
      return {
        ...base,
        status: 'duplicate',
        message: `与本表第 ${seenNo.get(no)} 行学号重复`,
        willImport: false
      }
    }
    if (seenName.has(name)) {
      return {
        ...base,
        status: 'duplicate',
        message: `与本表第 ${seenName.get(name)} 行姓名重复`,
        willImport: false
      }
    }

    seenNo.set(no, row.rowNo)
    seenName.set(name, row.rowNo)
    return {
      ...base,
      status: 'new',
      message: row.autoNo ? '自动补号，可加入' : '可加入',
      willImport: true
    }
  })

  const newCount = preview.filter((r) => r.status === 'new').length
  const duplicateCount = preview.filter((r) => r.status === 'duplicate').length
  const invalidCount = preview.filter((r) => r.status === 'invalid').length
  return { rows: preview, newCount, duplicateCount, invalidCount }
}

const OCR_STOPWORDS = new Set([
  '姓名',
  '名字',
  '学号',
  '洱号',
  '序号',
  '性别',
  '班级',
  '学生',
  '名单',
  '花名册',
  '备注',
  '合计',
  '人数',
  '男',
  '女',
  '年级',
  '学校',
  '中学',
  '小学',
  '老师',
  '班主任',
  '家长',
  '电话',
  '初中',
  '高中'
])

function isHeaderLine(line: string): boolean {
  const compact = line.replace(/\s+/g, '')
  if (!compact) return true
  if (/^(姓名|名字|学号|洱号|序号|性别|班级|花名册|学生名单|名单)/.test(compact)) return true
  if (/(花名册|学生名单|名单)/.test(compact)) return true
  const headerHits = compact.match(/(姓名|名字|学号|洱号|序号|性别|性別|班级|花名册|名单)/g)?.length ?? 0
  if (headerHits >= 2) return true
  if (/(姓名|学号|序号|性别)/.test(compact) && !/[\u4e00-\u9fa5·]{2,}/.test(compact.replace(/(姓名|学号|序号|性别|班级|学生|名单|花名册)/g, ''))) {
    return true
  }
  return false
}

function pickOcrName(line: string, studentNo: string): string {
  const withoutNo = studentNo ? line.replace(studentNo, ' ') : line
  const candidates = withoutNo.match(/[\u4e00-\u9fa5·]{2,10}/g) ?? []
  for (const raw of candidates) {
    const token = raw.replace(/^·+|·+$/g, '')
    if (!token || OCR_STOPWORDS.has(token)) continue
    if (token.length >= 2 && token.length <= 4) return token
  }
  for (const raw of candidates) {
    const token = raw.replace(/^·+|·+$/g, '')
    if (!token || OCR_STOPWORDS.has(token)) continue
    if (token.length <= 10) return token.slice(0, 4)
  }
  return ''
}

/** 将 Tesseract 中文识别文本解析为花名册草稿行；识别不准时由界面逐条修改。 */
export function parseRosterOcrText(text: string): RosterDraftRow[] {
  const lines = String(text ?? '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
  const rows: RosterDraftRow[] = []
  let index = 0
  for (const rawLine of lines) {
    let line = normalizeNumericText(rawLine)
      .replace(/\u00a0/g, ' ')
      .replace(/^[•·\-—–_]+/, '')
      .replace(/\s+/g, ' ')
      .trim()
    if (!line || isHeaderLine(line)) continue
    const compact = line.replace(/\s+/g, '')
    if (!/[\u4e00-\u9fa5]/.test(compact)) continue

    let studentNo = ''
    const combined = compact.match(/^([A-Za-z]?\d{1,15})[.\-、:：]?([\u4e00-\u9fa5·]{2,10})/)
    if (combined) {
      studentNo = combined[1]
      line = line.replace(combined[1], ' ')
    } else {
      const tokens = line.split(/[\s,，;；|｜]+/).filter(Boolean)
      const noToken = tokens.find((t) => /^[A-Za-z]?\d{1,15}$/.test(t))
      if (noToken) {
        studentNo = noToken
        line = line.replace(noToken, ' ')
      }
    }
    const name = pickOcrName(line, studentNo)
    if (!name) continue
    const tokens = rawLine.split(/[\s,，;；|｜]+/).filter(Boolean)
    const gender: Gender | null = tokens.includes('男')
      ? 'male'
      : tokens.includes('女')
        ? 'female'
        : null
    rows.push({
      rowIndex: index,
      rowNo: index + 1,
      studentNo: normalizeStudentNo(studentNo),
      name,
      gender
    })
    index += 1
  }
  return rows
}
