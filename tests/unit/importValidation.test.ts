import { describe, expect, it } from 'vitest'
import {
  detectMapping,
  parseClipboardTable,
  parseDelimitedText,
  parseScoreCell,
  validateImportData
} from '../../src/shared/importValidation'
import { buildSampleState } from '../../src/shared/sampleData'
import { getExamSubjects } from '../../src/shared/metrics'

describe('成绩导入校验（AC-05）', () => {
  const state = buildSampleState()
  const examSubjects = getExamSubjects(state, 'exam_3')

  it('分数格解析：未录入 / 缺考 / 免考 / 正常 / 越界 / 非数字', () => {
    expect(parseScoreCell('', 150)).toMatchObject({ status: 'missing', score: null, error: null })
    expect(parseScoreCell('   ', 150)).toMatchObject({ status: 'missing' })
    expect(parseScoreCell('缺考', 150)).toMatchObject({ status: 'absent', score: null })
    expect(parseScoreCell('请假', 150)).toMatchObject({ status: 'absent' })
    expect(parseScoreCell('病假', 150)).toMatchObject({ status: 'absent' })
    expect(parseScoreCell('免考', 150)).toMatchObject({ status: 'exempt', score: null })
    expect(parseScoreCell('0', 100)).toMatchObject({ status: 'normal', score: 0 })
    expect(parseScoreCell('100', 100)).toMatchObject({ status: 'normal', score: 100 })
    expect(parseScoreCell('１０８．５', 150)).toMatchObject({ status: 'normal', score: 108.5 })
    expect(parseScoreCell('151', 150)).toMatchObject({ status: 'error' })
    expect(parseScoreCell('-1', 100)).toMatchObject({ status: 'error' })
    expect(parseScoreCell('abc', 100)).toMatchObject({ status: 'error' })
  })

  it('自动识别学号 / 姓名 / 科目列，并忽略总分、排名、班级列', () => {
    const headers = ['班级', '学号', '姓名', '语文', '数学', '英语', '物理', '化学', '总分', '排名']
    const mapping = detectMapping(headers, examSubjects)
    expect(mapping.no).toBe(1)
    expect(mapping.name).toBe(2)
    expect(mapping.subjects.sub_cn).toBe(3)
    expect(mapping.subjects.sub_math).toBe(4)
    expect(mapping.subjects.sub_en).toBe(5)
    expect(mapping.subjects.sub_phy).toBe(6)
    expect(mapping.subjects.sub_chem).toBe(7)
    expect(mapping.ignored).toEqual([0, 8, 9])
  })

  it('逐行校验：重复学号、姓名冲突、新学生、已有成绩将更新、错误计数', () => {
    const rows = [
      ['学号', '姓名', '语文', '数学', '英语', '物理', '化学', '总分'],
      ['01', '张明远', '110', '90', '120', '缺考', '80', '400'], // 已有成绩 -> 更新
      ['02', '李思琪', '100', '80', '90', '70', '免考', '340'],
      ['03', '王浩宇', '188', '80', '90', '70', '80', '508'], // 越界错误
      ['04', '错误姓名', '100', '80', '90', '70', '80', '420'], // 学号姓名冲突
      ['04', '赵雨桐', '100', '80', '90', '70', '80', '420'], // 与第 5 行重复学号
      ['31', '沈知行', '112', '126', '118', '82', '88', '526'], // 新学生
      ['', '', '', '', '', '', '', '']
    ]
    const mapping = detectMapping(rows[0], examSubjects)
    const fullScores = Object.fromEntries(examSubjects.map((es) => [es.subjectId, es.fullScore]))
    const result = validateImportData(state, {
      classId: 'cls_sample',
      examId: 'exam_3',
      rows,
      headerRow: 0,
      mapping,
      fullScores
    })
    expect(result.total).toBe(6)
    expect(result.errorRows).toBe(3)
    expect(result.validRows).toBe(3)
    expect(result.newStudents).toBe(1)
    expect(result.updateCount).toBe(2) // 01、02 已有成绩
    expect(result.issues.map((i) => i.rowNo)).toEqual([4, 5, 6])
    const row03 = result.rows.find((r) => r.no === '03')!
    expect(row03.errors.join('')).toContain('超出')
    const rowNew = result.rows.find((r) => r.no === '31')!
    expect(rowNew.isNew).toBe(true)
    expect(rowNew.errors).toHaveLength(0)
    // 缺考 / 免考计数
    expect(result.absentCount).toBe(1)
    expect(result.exemptCount).toBe(1)
  })

  it('空值不当作 0，标记为未录入', () => {
    const rows = [
      ['学号', '姓名', '语文', '数学', '英语', '物理', '化学'],
      ['01', '张明远', '', '90', '120', '80', '80']
    ]
    const mapping = detectMapping(rows[0], examSubjects)
    const fullScores = Object.fromEntries(examSubjects.map((es) => [es.subjectId, es.fullScore]))
    const result = validateImportData(state, {
      classId: 'cls_sample',
      examId: 'exam_3',
      rows,
      headerRow: 0,
      mapping,
      fullScores
    })
    expect(result.rows[0].cells.sub_cn.status).toBe('missing')
    expect(result.missingCount).toBe(1)
    expect(result.rows[0].cells.sub_cn.score).toBeNull()
  })

  it('解析 CSV 引号、制表符与 Excel HTML 粘贴', () => {
    expect(parseDelimitedText('"学号","姓名"\n"01","张,三"')).toEqual([
      ['学号', '姓名'],
      ['01', '张,三']
    ])
    expect(parseDelimitedText('学号\t姓名\n01\t张三')).toEqual([
      ['学号', '姓名'],
      ['01', '张三']
    ])
    const html = '<table><tr><th>学号</th><th>姓名</th></tr><tr><td>01</td><td>张三</td></tr></table>'
    expect(parseClipboardTable(html)).toEqual([
      ['学号', '姓名'],
      ['01', '张三']
    ])
  })
})
