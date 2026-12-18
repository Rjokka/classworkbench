import { describe, expect, it } from 'vitest'
import { WorkbenchCore } from '../../src/shared/core'
import { buildSampleState } from '../../src/shared/sampleData'
import {
  buildReportExportFileName,
  buildReportPrintHTML,
  buildSeatingExportFileName,
  buildSeatingPrintHTML,
  escapeHtml
} from '../../src/shared/printTemplates'

describe('导出打印页（AC-13 / AC-15）', () => {
  it('报告打印页包含学生姓名、班级、状态、AI 标识与依据，且不截断内容', () => {
    const core = new WorkbenchCore(buildSampleState())
    core.saveModelConfig(
      {
        name: 'mock',
        type: 'openai',
        baseUrl: 'http://127.0.0.1:11434/v1',
        model: 'mock-model',
        contextLimit: 8192,
        anonymize: true
      },
      true
    )
    const [detail] = core.generateDataReports({
      classId: 'cls_sample',
      examId: 'exam_3',
      studentIds: ['stu_03'],
      templateKey: 'subject_teacher'
    })
    const plan = core.prepareAIRequest(detail.report.id, core.getState().models[0].id, true)
    const aiJson = JSON.stringify({
      overallNarrative: '整体表现平稳。',
      subjectNarrative: '数学相对薄弱。',
      trendNarrative: '趋势平稳。',
      hypotheses: [
        { title: '数学：相对薄弱', body: '可能与近期作业反馈不足有关，建议先核实。', evidence: ['数学 50.9%', '个人平均对比'] }
      ],
      nextSteps: ['核对近两周作业', '两周后小测复盘']
    })
    core.applyAIResult(detail.report.id, aiJson, plan.meta, plan.restoreMap)
    core.confirmReport(detail.report.id)
    const finalDetail = core.getReport(detail.report.id)
    const html = buildReportPrintHTML(finalDetail)
    expect(html).toContain('学习报告')
    expect(html).toContain('高一(3)班')
    expect(html).toContain('第二次月考')
    expect(html).toContain('王浩宇')
    expect(html).toContain('已确认')
    expect(html).toContain('AI 辅助版')
    expect(html).toContain('AI 推测，需教师核实')
    expect(html).toContain('可能与近期作业反馈不足有关')
    expect(html).toContain('依据：数学 50.9%')
    expect(html).toContain('不构成')
    expect(html).toContain('@page { size: A4 portrait')
    expect(html).not.toContain('undefined')
  })

  it('座位表打印页为 A4 横向，含 3D 快照、2D 网格、讲台、班级、方案、日期与未入座人数', () => {
    const core = new WorkbenchCore(buildSampleState())
    const plan = core.getState().seatingPlans[0]
    const detail = core.getPlanDetail(plan.id)
    const classRoom = core.getState().classes[0]
    const html = buildSeatingPrintHTML({
      classRoom,
      exam: core.getState().exams.find((e) => e.id === 'exam_3') ?? null,
      plan: detail.plan,
      seats: detail.seats,
      students: detail.students,
      imageDataUrl: 'data:image/png;base64,AAAA',
      dateText: '2026-12-18'
    })
    expect(html).toContain('@page { size: A4 landscape')
    expect(html).toContain('高一(3)班 · 座位表')
    expect(html).toContain('日常座位')
    expect(html).toContain('2026-12-18')
    expect(html).toContain('讲 台 · 前 方')
    expect(html).toContain('张明远')
    expect(html).toContain('未入座')
    expect(html).toContain('data:image/png;base64,AAAA')
    expect(html).toContain('不可用')
    // 无 3D 图时仍输出 2D 网格
    const html2 = buildSeatingPrintHTML({
      classRoom,
      plan: detail.plan,
      seats: detail.seats,
      students: detail.students,
      imageDataUrl: null,
      dateText: '2026-12-18'
    })
    expect(html2).toContain('grid-wrap full')
    expect(html2).toContain('张明远')
  })

  it('导出文件名不含学生姓名，且 HTML 转义防止注入', () => {
    expect(buildReportExportFileName('高一(3)班', '第二次月考', '2026-12-18')).toBe(
      '学情报告_高一(3)班_第二次月考_2026-12-18.pdf'
    )
    expect(buildReportExportFileName('高一(3)班', '第二次月考', '2026-12-18')).not.toContain('王浩宇')
    expect(buildSeatingExportFileName('高一(3)班', '日常座位', '2026-12-18', 'png')).toBe(
      '座位表_高一(3)班_日常座位_2026-12-18.png'
    )
    expect(escapeHtml('<script>alert("x")</script>')).toBe('&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;')
  })
})
