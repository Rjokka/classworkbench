import { describe, expect, it } from 'vitest'
import {
  autoAssignStudentNos,
  detectRosterMapping,
  evaluateRosterRows,
  extractRosterRows,
  parseRosterOcrText
} from '../../src/shared/roster'

describe('花名册导入与图片识别解析', () => {
  it('识别表头中的姓名、学号、性别列并提取数据行', () => {
    const rows = [
      ['高一(3)班花名册'],
      ['学号', '姓名', '性别', '备注'],
      ['01', '张三', '男', ''],
      ['02', '李四', '女', '走读'],
      ['', '', '', ''],
      ['03', '王五', '', '']
    ]
    const mapping = detectRosterMapping(rows)
    expect(mapping).toEqual({ headerRow: 1, name: 1, studentNo: 0, gender: 2 })
    const draft = extractRosterRows(rows, mapping)
    expect(draft).toHaveLength(3)
    expect(draft[0]).toMatchObject({ studentNo: '01', name: '张三', gender: 'male' })
    expect(draft[1]).toMatchObject({ studentNo: '02', name: '李四', gender: 'female' })
    expect(draft[2]).toMatchObject({ studentNo: '03', name: '王五', gender: null })
  })

  it('无表头时按列内容猜测姓名列与学号列', () => {
    const rows = [
      ['01', '张三'],
      ['02', '李四'],
      ['03', '王五']
    ]
    const mapping = detectRosterMapping(rows)
    expect(mapping.headerRow).toBe(-1)
    expect(mapping.name).toBe(1)
    expect(mapping.studentNo).toBe(0)
    const draft = extractRosterRows(rows, mapping)
    expect(draft.map((r) => r.name)).toEqual(['张三', '李四', '王五'])
  })

  it('去重并自动补号：已有学号/姓名、表内重复、缺学号', () => {
    const existing = [
      { id: 'stu_1', studentNo: '01', name: '张三' },
      { id: 'stu_2', studentNo: '02', name: '李四' }
    ]
    const draft = [
      { rowIndex: 1, rowNo: 2, studentNo: '01', name: '张三', gender: null },
      { rowIndex: 2, rowNo: 3, studentNo: '03', name: '王五', gender: null },
      { rowIndex: 3, rowNo: 4, studentNo: '03', name: '赵六', gender: null },
      { rowIndex: 4, rowNo: 5, studentNo: '', name: '孙七', gender: null },
      { rowIndex: 5, rowNo: 6, studentNo: '', name: '', gender: null }
    ]
    const result = evaluateRosterRows(draft, existing)
    expect(result.rows[0]).toMatchObject({ status: 'duplicate', willImport: false })
    expect(result.rows[1]).toMatchObject({ status: 'new', willImport: true })
    expect(result.rows[2]).toMatchObject({ status: 'duplicate', willImport: false })
    expect(result.rows[3]).toMatchObject({ status: 'new', studentNo: '04', willImport: true })
    expect(result.rows[4]).toMatchObject({ status: 'invalid', willImport: false })
    expect(result.newCount).toBe(2)
    expect(result.duplicateCount).toBe(2)
    expect(result.invalidCount).toBe(1)
  })

  it('自动补号避开已有学号并保持位数', () => {
    const rows = [
      { rowIndex: 0, rowNo: 1, studentNo: '', name: '张三', gender: null },
      { rowIndex: 1, rowNo: 2, studentNo: '', name: '李四', gender: null }
    ]
    const assigned = autoAssignStudentNos(rows, [{ studentNo: '009' }, { studentNo: '010' }])
    expect(assigned.map((r) => r.studentNo)).toEqual(['011', '012'])
    expect(assigned.every((r) => r.autoNo)).toBe(true)
  })

  it('解析 Tesseract 中文识别文本为姓名行，支持学号与性别', () => {
    const text = `高一(3)班学生花名册
学号 姓名 性别
洱号 姓名 性别
01 张三 男
2、李四 女
王五
010王五
`
    const rows = parseRosterOcrText(text)
    expect(rows.map((r) => r.name)).toEqual(['张三', '李四', '王五', '王五'])
    expect(rows[0]).toMatchObject({ studentNo: '01', gender: 'male' })
    expect(rows[1]).toMatchObject({ studentNo: '2', gender: 'female' })
    expect(rows[2]).toMatchObject({ studentNo: '', name: '王五' })
    expect(rows[3]).toMatchObject({ studentNo: '010', name: '王五' })
  })
})
