import type {
  ImportCell,
  ImportIssue,
  ImportMapping,
  ImportValidateInput,
  ImportValidationResult,
  ImportValidationRow,
  ScoreStatus,
  WorkbenchState
} from './types'

type StateLike = Pick<WorkbenchState, 'students' | 'subjects' | 'exams' | 'examSubjects' | 'scores'>

/** 将全角数字/符号转为半角，便于处理中文输入法输入。 */
export function normalizeNumericText(text: string): string {
  return text
    .replace(/[０-９]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0))
    .replace(/．/g, '.')
    .replace(/－/g, '-')
    .replace(/＋/g, '+')
}

export function parseDelimitedText(input: string): string[][] {
  const cleaned = String(input ?? '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/^\uFEFF/, '')
    .trim()
  if (!cleaned) return []
  const firstLine = cleaned.split('\n')[0]
  const delimiter = firstLine.includes('\t') ? '\t' : firstLine.includes(',') ? ',' : '\t'
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let inQuotes = false
  for (let i = 0; i < cleaned.length; i++) {
    const ch = cleaned[i]
    if (inQuotes) {
      if (ch === '"') {
        if (cleaned[i + 1] === '"') {
          cell += '"'
          i++
        } else {
          inQuotes = false
        }
      } else {
        cell += ch
      }
    } else if (ch === '"') {
      inQuotes = true
    } else if (ch === delimiter) {
      row.push(cell)
      cell = ''
    } else if (ch === '\n') {
      row.push(cell)
      rows.push(row)
      row = []
      cell = ''
    } else {
      cell += ch
    }
  }
  row.push(cell)
  rows.push(row)
  return rows.filter((r) => r.some((c) => String(c).trim() !== ''))
}

/** 解析从 Excel 复制的 HTML 表格（不依赖 DOM，主进程与浏览器均可用）。 */
export function parseHtmlTable(html: string): string[][] {
  const rows: string[][] = []
  const trRegex = /<tr[^>]*>([\s\S]*?)<\/tr>/gi
  let trMatch: RegExpExecArray | null
  while ((trMatch = trRegex.exec(html))) {
    const cells: string[] = []
    const cellRegex = /<(?:td|th)[^>]*>([\s\S]*?)<\/(?:td|th)>/gi
    let cellMatch: RegExpExecArray | null
    while ((cellMatch = cellRegex.exec(trMatch[1]))) {
      const text = cellMatch[1]
        .replace(/<br\s*\/?>/gi, ' ')
        .replace(/<[^>]+>/g, '')
        .replace(/&nbsp;/gi, ' ')
        .replace(/&amp;/gi, '&')
        .replace(/&lt;/gi, '<')
        .replace(/&gt;/gi, '>')
        .replace(/&quot;/gi, '"')
        .replace(/&#39;/gi, "'")
        .replace(/\u00a0/g, ' ')
        .trim()
      cells.push(text)
    }
    if (cells.length) rows.push(cells)
  }
  return rows.filter((r) => r.some((c) => c.trim() !== ''))
}

export function parseClipboardTable(text: string): string[][] {
  const raw = String(text ?? '')
  if (/<table[\s>]/i.test(raw) || /<tr[\s>]/i.test(raw)) {
    const htmlRows = parseHtmlTable(raw)
    if (htmlRows.length) return htmlRows
  }
  return parseDelimitedText(raw)
}

function normHeader(value: string): string {
  return String(value ?? '')
    .replace(/\s+/g, '')
    .replace(/[()（）[\]【】:：]/g, '')
    .toLowerCase()
}

export function detectMapping(
  headers: string[],
  examSubjects: { subjectId: string; subjectName: string; shortName: string }[]
): ImportMapping {
  const normalized = headers.map(normHeader)
  const used = new Set<number>()
  const pick = (test: (h: string, raw: string) => boolean): number | null => {
    for (let i = 0; i < normalized.length; i++) {
      if (used.has(i)) continue
      if (test(normalized[i], headers[i])) return i
    }
    return null
  }

  const no =
    pick((h, raw) => /学号|编号|考号|学籍号/.test(h) && !/姓名|名字/.test(raw)) ??
    pick((h) => /^no$|^id$|^number$/i.test(h))
  if (no != null) used.add(no)
  const name = pick((h, raw) => /姓名|名字/.test(h) && !/学号/.test(raw)) ?? pick((h) => /^name$/.test(h))
  if (name != null) used.add(name)

  const subjects: Record<string, number | null> = {}
  for (const es of examSubjects) {
    const targetName = normHeader(es.subjectName)
    const targetShort = normHeader(es.shortName)
    let idx = pick((h) => h === targetName || (targetShort.length > 0 && h === targetShort))
    if (idx == null) idx = pick((h) => targetName.length > 0 && h.includes(targetName))
    if (idx != null) used.add(idx)
    subjects[es.subjectId] = idx
  }

  const ignored: number[] = []
  for (let i = 0; i < headers.length; i++) {
    if (!used.has(i)) ignored.push(i)
  }
  return { no, name, subjects, ignored }
}

export function parseScoreCell(raw: string | number | null | undefined, fullScore: number): ImportCell {
  if (raw == null) return { status: 'missing', score: null, error: null }
  const text = normalizeNumericText(String(raw).trim())
  if (text === '' || /^[-—–/]+$/.test(text)) return { status: 'missing', score: null, error: null }
  if (/^(缺考|请假|病假|旷考|absent)/i.test(text)) return { status: 'absent', score: null, error: null }
  if (/^(免考|exempt)/i.test(text)) return { status: 'exempt', score: null, error: null }
  if (!Number.isFinite(fullScore) || fullScore <= 0) {
    return { status: 'error', score: null, error: '满分必须大于 0' }
  }
  const num = Number(text)
  if (!Number.isFinite(num)) return { status: 'error', score: null, error: `“${text}”不是有效分数` }
  if (num < 0 || num > fullScore + 1e-9) {
    return { status: 'error', score: null, error: `${num} 超出 0–${fullScore} 范围` }
  }
  return { status: 'normal', score: Math.round(num * 100) / 100, error: null }
}

export function validateImportData(state: StateLike, input: ImportValidateInput): ImportValidationResult {
  const exam = state.exams.find((e) => e.id === input.examId)
  if (!exam) throw new Error('考试不存在')
  const examSubjects = state.examSubjects
    .filter((es) => es.examId === input.examId)
    .slice()
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map((es) => {
      const subject = state.subjects.find((s) => s.id === es.subjectId)
      return { ...es, subjectName: subject?.name ?? '未知科目' }
    })

  const classStudents = state.students.filter((s) => s.classId === input.classId)
  const studentByNo = new Map(classStudents.map((s) => [s.studentNo.trim(), s]))
  const existingScoreKeys = new Set(
    state.scores.filter((s) => s.examId === input.examId).map((s) => `${s.studentId}|${s.subjectId}`)
  )

  const headerIndex = Math.max(0, Math.min(input.headerRow, input.rows.length - 1))
  const dataRows = input.rows.slice(headerIndex + 1)
  const seenNos = new Map<string, number>()
  const rows: ImportValidationRow[] = []
  const newNos = new Set<string>()

  dataRows.forEach((rawRow, dataIdx) => {
    const rowNo = headerIndex + 2 + dataIdx
    const getCell = (idx: number | null | undefined): string =>
      idx == null || idx < 0 ? '' : String(rawRow[idx] ?? '').trim()
    const no = getCell(input.mapping.no)
    const name = getCell(input.mapping.name)

    // 完全空白的数据行直接忽略
    const mappedSubjectValues = examSubjects.map((es) => getCell(input.mapping.subjects[es.subjectId]))
    if (!no && !name && mappedSubjectValues.every((v) => v === '')) return

    const errors: string[] = []
    const warnings: string[] = []
    if (!no) errors.push('缺少学号')
    if (!name) errors.push('缺少姓名')

    if (no) {
      if (seenNos.has(no)) errors.push(`学号 ${no} 与第 ${seenNos.get(no)} 行重复`)
      else seenNos.set(no, rowNo)
    }

    const existing = no ? studentByNo.get(no) : undefined
    if (existing && name && existing.name.trim() !== name) {
      errors.push(`学号 ${no} 在名单中对应“${existing.name}”，与导入姓名“${name}”不一致`)
    }
    if (existing && existing.status === 'inactive') {
      warnings.push('该学生在名单中已停用，导入成绩不会自动恢复为在读')
    }
    const isNew = !!no && !existing
    const isExisting = !!existing

    const cells: Record<string, ImportCell> = {}
    examSubjects.forEach((es, i) => {
      const full = input.fullScores[es.subjectId] ?? es.fullScore
      const rawValue = mappedSubjectValues[i]
      const parsed = parseScoreCell(rawValue, full)
      cells[es.subjectId] = parsed
      if (parsed.error) {
        errors.push(`${es.subjectName}：${parsed.error}`)
      }
    })

    const willUpdate =
      !!existing &&
      examSubjects.some((es) => {
        const cell = cells[es.subjectId]
        return existingScoreKeys.has(`${existing.id}|${es.subjectId}`) && cell.status !== 'error'
      })

    if (isNew && !errors.length) newNos.add(no)

    rows.push({
      rowIndex: dataIdx,
      rowNo,
      no,
      name,
      isNew,
      isExisting,
      cells,
      errors,
      warnings,
      willUpdate
    })
  })

  const issues: ImportIssue[] = rows
    .filter((r) => r.errors.length)
    .map((r) => ({ rowNo: r.rowNo, name: r.name, messages: r.errors }))

  const errorRows = issues.length
  const validRows = rows.length - errorRows
  let updateCount = 0
  let absentCount = 0
  let exemptCount = 0
  let missingCount = 0
  for (const r of rows) {
    if (r.willUpdate && !r.errors.length) updateCount++
    for (const es of examSubjects) {
      const cell = r.cells[es.subjectId]
      if (cell?.status === 'absent') absentCount++
      else if (cell?.status === 'exempt') exemptCount++
      else if (cell?.status === 'missing') missingCount++
    }
  }

  return {
    rows,
    total: rows.length,
    errorRows,
    validRows,
    newStudents: newNos.size,
    existingStudents: rows.filter((r) => r.isExisting).length,
    updateCount,
    absentCount,
    exemptCount,
    missingCount,
    issues
  }
}

export function statusLabel(status: ScoreStatus | 'error'): string {
  return { normal: '正常', absent: '缺考', exempt: '免考', missing: '未录入', error: '错误' }[status] ?? status
}
