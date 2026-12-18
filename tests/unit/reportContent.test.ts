import { describe, expect, it } from 'vitest'
import {
  applyAIResultToContent,
  buildAIRequestPayload,
  buildDataReportContent,
  buildMetricsSnapshot,
  buildRulesSnapshotText,
  findForbiddenPhrases,
  parseAIResponse
} from '../../src/shared/reportContent'
import { buildSampleState } from '../../src/shared/sampleData'
import { WorkbenchCore } from '../../src/shared/core'

describe('报告数据版与 AI 内容规则（AC-09 / AC-10 / AC-12）', () => {
  const state = buildSampleState()

  it('数据版报告包含指标、学科表现、数据完整性与教师备注区，不依赖模型', () => {
    const metrics = buildMetricsSnapshot(state, 'exam_3', 'stu_03')
    const content = buildDataReportContent(metrics, 'subject_teacher')
    expect(content.sections.overall.body).toContain('总分')
    expect(content.sections.subjects.body.length).toBeGreaterThan(10)
    expect(content.sections.trend.body).toContain('总分得分率')
    expect(content.sections.causes.hypotheses).toHaveLength(0)
    expect(content.sections.causes.disclaimer).toContain('不构成诊断')
    expect(content.sections.teacher.body).toContain('下一步建议')
    expect(content.sections.overall.evidence.length).toBeGreaterThan(0)
  })

  it('不完整数据在总体表现中明确标注，且趋势不推断', () => {
    const metrics = buildMetricsSnapshot(state, 'exam_3', 'stu_01')
    const content = buildDataReportContent(metrics, 'head_teacher')
    expect(content.sections.overall.body).toContain('不完整')
    expect(content.sections.overall.body).toContain('物理缺考')
    expect(content.sections.trend.body).toContain('不完整')
    expect(content.sections.trend.body).not.toContain('由上次的')
  })

  it('AI 提示词包含边界、禁用表述与数据事实；规则停用后不附加自定义要求', () => {
    const metrics = buildMetricsSnapshot(state, 'exam_3', 'stu_03')
    const payload = buildAIRequestPayload(metrics, 'subject_teacher', '张明远近期作业缺交 2 次', state.rules)
    const system = payload.messages[0].content
    expect(system).toContain('不做医学、心理、学习障碍诊断')
    expect(system).toContain('不推测家庭背景')
    expect(system).toContain('AI 推测')
    expect(system).toContain('因为家庭原因')
    expect(system).toContain('JSON')
    const user = payload.messages[1].content
    expect(user).toContain('张明远近期作业缺交 2 次')
    expect(user).toContain('总分得分率')
    expect(user).toContain('已核对的数据事实')

    const disabled = buildAIRequestPayload(
      metrics,
      'subject_teacher',
      '',
      { ...state.rules, enabled: false, customInstructions: '必须写三条家长沟通话术' }
    )
    expect(disabled.messages[0].content).not.toContain('必须写三条家长沟通话术')
    expect(disabled.messages[0].content).toContain('已停用')
  })

  it('解析 AI JSON（含代码围栏）并校验禁用表述', () => {
    const raw = `\`\`\`json
    {
      "overallNarrative": "本次总分得分率较上次有所提升，可能与复习节奏稳定有关。",
      "subjectNarrative": "数学相对薄弱，建议先核对近两周作业。",
      "trendNarrative": "近三次考试总体平稳。",
      "hypotheses": [
        {"title": "数学相对薄弱", "body": "可能与近期作业反馈不足有关，建议先核实。", "evidence": ["数学 50.9%", "较上次 -3.0pp"]},
        {"title": "整体回升", "body": "可能与复习节奏调整有关。", "evidence": ["总分 +2.1pp"]}
      ],
      "nextSteps": ["核对近两周数学作业完成情况", "两周后用同类小测复盘"]
    }
    \`\`\``
    const result = parseAIResponse(raw)
    expect(result.hypotheses).toHaveLength(2)
    expect(result.hypotheses?.[0].evidence.length).toBe(2)
    expect(result.nextSteps).toHaveLength(2)
    expect(findForbiddenPhrases(result, state.rules)).toEqual([])
  })

  it('禁用表述命中时会被检测出来；应用 AI 结果后带 AI 标识与免责声明', () => {
    const forbidden = parseAIResponse(
      JSON.stringify({
        overallNarrative: '因为家庭原因导致成绩下降。',
        hypotheses: [{ title: 'x', body: '确诊抑郁症', evidence: ['成绩'] }]
      })
    )
    expect(findForbiddenPhrases(forbidden, state.rules).length).toBeGreaterThan(0)

    const metrics = buildMetricsSnapshot(state, 'exam_3', 'stu_03')
    const base = buildDataReportContent(metrics, 'subject_teacher')
    const ai = parseAIResponse(
      JSON.stringify({
        overallNarrative: '整体表现稳中有升。',
        subjectNarrative: '数学相对薄弱。',
        trendNarrative: '近三次平稳。',
        hypotheses: [{ title: '数学：相对薄弱', body: '可能与作业反馈不足有关，建议先核实。', evidence: ['数学 50.9%'] }],
        nextSteps: ['核对作业', '小测复盘']
      })
    )
    const next = applyAIResultToContent(base, ai)
    expect(next.sections.overall.aiGenerated).toBe(true)
    expect(next.sections.overall.aiNarrative).toContain('稳中有升')
    expect(next.sections.causes.hypotheses).toHaveLength(1)
    expect(next.sections.causes.hypotheses[0].aiGenerated).toBe(true)
    expect(next.sections.teacher.aiNextSteps).toHaveLength(2)
  })

  it('规则快照包含阈值、禁用表述与启停状态', () => {
    const text = buildRulesSnapshotText(state.rules, state.rulesMarkdown)
    expect(text).toContain('及格阈值：60%')
    expect(text).toContain('优秀阈值：85%')
    expect(text).toContain('相对优势 / 薄弱阈值：10 个百分点')
    expect(text).toContain('显示班级位次（仅内部）：关闭')
  })

  it('修改规则不回溯改变已生成报告的快照与内容', () => {
    const core = new WorkbenchCore(buildSampleState())
    const [detail] = core.generateDataReports({
      classId: 'cls_sample',
      examId: 'exam_3',
      studentIds: ['stu_03'],
      templateKey: 'subject_teacher'
    })
    const originalRulesSnapshot = detail.report.rulesSnapshotText
    const originalMetrics = detail.report.metricsSnapshotJson
    core.saveRules({ ...core.getState().rules, passRate: 0.7, excellentRate: 0.9, showRank: true }, '新的规则文本')
    const after = core.getReport(detail.report.id)
    expect(after.report.rulesSnapshotText).toBe(originalRulesSnapshot)
    expect(after.report.metricsSnapshotJson).toBe(originalMetrics)
    expect(after.report.rulesSnapshotText).not.toContain('及格阈值：70%')
    // 下一次生成使用新规则
    const [next] = core.generateDataReports({
      classId: 'cls_sample',
      examId: 'exam_3',
      studentIds: ['stu_04'],
      templateKey: 'subject_teacher'
    })
    expect(next.report.rulesSnapshotText).toContain('及格阈值：70%')
    expect(next.metrics.rules.showRank).toBe(true)
  })
})
