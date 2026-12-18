import { DEFAULT_RULES, getTemplate } from './constants'
import { computeClassStats, computeStudentMetrics } from './metrics'
import type {
  AIHypothesisResult,
  AIRequestPayload,
  AIStructuredResult,
  Exam,
  MetricsSnapshot,
  ReportContent,
  ReportSectionKey,
  RulesConfig,
  StudentMetrics,
  TemplateKey,
  WorkbenchState
} from './types'
import { newId, pct, pp, round } from './utils'

type StateLike = Pick<
  WorkbenchState,
  'classes' | 'students' | 'subjects' | 'exams' | 'examSubjects' | 'scores' | 'rules' | 'config'
>

export const AI_DISCLAIMER =
  '以上内容由 AI 基于学业数据与教师备注生成，属于可验证的推测，需教师核实后使用；不构成医学、心理或家庭背景判断。'

function statusText(status: string): string {
  return { absent: '缺考', exempt: '免考', missing: '未录入' }[status] ?? '未录入'
}

export function buildSuggestedSteps(m: StudentMetrics): string[] {
  const steps: string[] = []
  if (m.weak) {
    steps.push(`与${m.weak.name}老师确认近两周作业完成与错题订正情况`)
    steps.push(`为${m.weak.name}安排一次 20 分钟的小范围查漏，优先处理最近两周的错题`)
    steps.push(`两周后用同类小测复盘${m.weak.name}的变化`)
  } else if (m.strong) {
    steps.push(`保持${m.strong.name}的阅读与练习节奏，整理可复用的学习方法`)
    steps.push('把优势学科的学习方法迁移到其他学科，关注整体稳定性')
  } else if (m.totalRate != null) {
    steps.push('保持当前各科投入节奏，关注下一次考试的整体稳定性')
    steps.push('结合课堂观察与作业反馈，补充 1–2 条可执行的小目标')
  }
  if (!m.complete) {
    const names = m.missingSubjects.map((s) => `${s.name}${statusText(s.status)}`).join('、')
    steps.push(`补录或核实${names}后再做完整评估`)
  }
  if (m.prevRate == null && m.complete) {
    steps.push('观察 2–3 周课堂与作业表现，下一次考试后复盘趋势')
  }
  return steps.slice(0, 4)
}

export function buildMetricsSnapshot(
  state: StateLike,
  examId: string,
  studentId: string,
  rulesOverride?: Partial<RulesConfig>
): MetricsSnapshot {
  const exam = state.exams.find((e) => e.id === examId)
  if (!exam) throw new Error('考试不存在')
  const classRoom = state.classes.find((c) => c.id === exam.classId)
  if (!classRoom) throw new Error('班级不存在')
  const student = state.students.find((s) => s.id === studentId)
  if (!student) throw new Error('学生不存在')
  const rules = { ...DEFAULT_RULES, ...state.rules, ...rulesOverride }
  const classStats = computeClassStats(state, examId, rules)
  const studentMetrics = computeStudentMetrics(state, examId, studentId, rules)
  return {
    generatedAt: new Date().toISOString(),
    examId: exam.id,
    examName: exam.name,
    examDate: exam.examDate,
    classId: classRoom.id,
    className: classRoom.name,
    studentId: student.id,
    studentName: student.name,
    studentNo: student.studentNo,
    rules: { ...rules },
    classStats,
    student: studentMetrics
  }
}

function buildOverallBody(m: StudentMetrics, templateKey: TemplateKey): string {
  const parts: string[] = []
  if (!m.complete) {
    const labels = m.missingSubjects.map((s) => `${s.name}${statusText(s.status)}`).join('、')
    parts.push(
      `本次共有 ${m.missingSubjects.length} 科未纳入完整总分（${labels}），总分不完整，不参与总分排名；以下仅基于已录入科目分析。`
    )
  }
  if (m.totalRate != null) {
    let s = `本次${m.complete ? '总分' : '已录入科目'}得分率为 ${pct(m.totalRate)}`
    if (m.complete && m.classAvgRate != null && m.classDiff != null) {
      s += `，班级平均为 ${pct(m.classAvgRate)}，${m.classDiff >= 0 ? '高' : '低'}于班级平均 ${Math.abs(m.classDiff).toFixed(1)} 个百分点`
    }
    if (m.complete && m.totalDelta != null && m.prevRate != null) {
      s += `；较上次考试（${pct(m.prevRate)}）${m.totalDelta >= 0 ? '提升' : '下降'} ${Math.abs(m.totalDelta).toFixed(1)} 个百分点`
    }
    s += '。'
    parts.push(s)
  } else {
    parts.push('本次暂无可用于计算得分率的正常成绩，请先补录成绩后再查看整体表现。')
  }
  if (m.complete && m.prevRate == null) {
    parts.push('这是该生在本工作台的首次完整考试记录，暂无历史对比，建议下一次考试后一起看趋势。')
  }
  if (templateKey === 'head_teacher') {
    parts.push('建议结合班级整体节奏与近期课堂状态综合判断，不因单次成绩给学生贴标签。')
  }
  return parts.join('')
}

function buildSubjectsBody(m: StudentMetrics, templateKey: TemplateKey): string {
  const parts: string[] = []
  if (!m.complete && m.missingSubjects.length) {
    parts.push(`${m.missingSubjects.map((s) => s.name).join('、')}本次未纳入统计，不对这些科目作推断。`)
  }
  const bits: string[] = []
  if (m.strong) {
    const s = m.strong
    let text = `${s.name}得分率 ${pct(s.rate)}`
    if (s.diffClass != null) text += `，${s.diffClass >= 0 ? '高' : '低'}于班级平均 ${Math.abs(s.diffClass).toFixed(1)} 个百分点`
    if (s.diffPersonal != null) text += `，高于个人平均 ${s.diffPersonal.toFixed(1)} 个百分点`
    text += '，是本次相对优势学科'
    bits.push(text)
  }
  if (m.weak) {
    const w = m.weak
    let text = `${w.name}得分率 ${pct(w.rate)}`
    if (w.diffClass != null) text += `，${w.diffClass >= 0 ? '高' : '低'}于班级平均 ${Math.abs(w.diffClass).toFixed(1)} 个百分点`
    if (w.diffPersonal != null) text += `，低于个人平均 ${Math.abs(w.diffPersonal).toFixed(1)} 个百分点`
    text += '，是本次相对薄弱学科'
    if (w.deltaPrev != null) {
      text += `，较上次${w.deltaPrev < 0 ? '下降' : '提升'} ${Math.abs(w.deltaPrev).toFixed(1)} 个百分点`
    }
    bits.push(text)
  }
  if (bits.length) {
    parts.push(`${bits.join('；')}。`)
  } else if (m.normalCount > 0) {
    parts.push('各科得分率与个人平均的差距均在设定阈值以内，发展较为均衡，暂未出现明显的相对强弱科。')
  }
  if (templateKey === 'head_teacher' && m.normalCount > 0) {
    parts.push('学科之间的差异仅作教学参考，可结合课堂表现与作业反馈进一步核实。')
  }
  return parts.join('')
}

function buildTrendBody(m: StudentMetrics): string {
  if (!m.complete) {
    return '本次成绩数据不完整，暂不计算总分趋势；建议补录或核实缺考 / 未录入科目后再评估。'
  }
  if (m.prevRate == null) {
    return '暂无历史考试记录，暂不形成趋势判断。'
  }
  let s = `总分得分率由上次的 ${pct(m.prevRate)} 变为 ${pct(m.totalRate)}（${pp(m.totalDelta)}）。`
  if (m.weak && m.weak.deltaPrev != null) {
    s += `其中${m.weak.name}较上次${m.weak.deltaPrev < 0 ? '下降' : '提升'} ${Math.abs(m.weak.deltaPrev).toFixed(1)} 个百分点，是本次变化较明显的学科。`
  } else if (m.strong && m.strong.deltaPrev != null) {
    s += `其中${m.strong.name}较上次${m.strong.deltaPrev < 0 ? '下降' : '提升'} ${Math.abs(m.strong.deltaPrev).toFixed(1)} 个百分点。`
  }
  if (m.trendNote.includes('共同科目')) {
    s += m.trendNote
  }
  return s
}

export function buildDataReportContent(
  metrics: MetricsSnapshot,
  templateKey: TemplateKey,
  existingTeacherNote = ''
): ReportContent {
  const m = metrics.student
  const suggested = buildSuggestedSteps(m)
  const teacherBody =
    existingTeacherNote.trim() ||
    (suggested.length ? `下一步建议（草稿，可修改）：\n${suggested.map((s, i) => `${i + 1}. ${s}。`).join('\n')}` : '')

  const evidenceOverall = ['总分得分率', `数据完整性 ${m.dataCompleteness}`]
  if (m.complete && m.classAvgRate != null) evidenceOverall.push('班级平均得分率')
  if (m.prevRate != null) evidenceOverall.push('上次考试得分率')
  if (m.complete && metrics.rules.showRank && m.rank != null) evidenceOverall.push(`班级位次 ${m.rank}/${m.rankTotal}`)

  const evidenceSubjects = m.subjects
    .filter((s) => s.rate != null)
    .map((s) => `${s.name} ${pct(s.rate)}（班级平均 ${pct(s.classAvgRate)}）`)

  const evidenceTrend = m.trend
    .filter((t) => t.rate != null)
    .map((t) => `${t.label} ${pct(t.rate)}`)

  return {
    sections: {
      overall: {
        body: buildOverallBody(m, templateKey),
        evidence: evidenceOverall,
        aiGenerated: false
      },
      subjects: {
        body: buildSubjectsBody(m, templateKey),
        evidence: evidenceSubjects,
        aiGenerated: false
      },
      trend: {
        body: buildTrendBody(m),
        evidence: evidenceTrend.length ? evidenceTrend : ['暂无历史考试对比'],
        aiGenerated: false
      },
      causes: {
        body: '当前为数据版报告，尚未调用模型补充成因分析。可点击“用 AI 补充成因分析”，或由教师结合课堂观察填写。',
        hypotheses: [],
        disclaimer: 'AI 补充的成因仅为基于学业数据与教师备注的可验证假设，不构成诊断，需教师核实。',
        aiGenerated: false
      },
      teacher: {
        body: teacherBody,
        aiNextSteps: [],
        aiGenerated: false
      }
    },
    teacherNote: existingTeacherNote
  }
}

export function buildRulesSnapshotText(rules: RulesConfig, rulesMarkdown: string): string {
  const lines = [
    rulesMarkdown.trim(),
    '',
    '---',
    `规则启停：${rules.enabled ? '启用' : '停用'}`,
    `及格阈值：${round(rules.passRate * 100, 1)}%`,
    `优秀阈值：${round(rules.excellentRate * 100, 1)}%`,
    `相对优势 / 薄弱阈值：${rules.strengthThreshold} 个百分点`,
    `报告中显示班级位次（仅内部）：${rules.showRank ? '开启' : '关闭'}`,
    `语气：${{ concise: '简洁', warm: '温和', formal: '正式' }[rules.tone] ?? rules.tone}`,
    `禁用表述：${rules.forbiddenPhrases.join('、')}`,
    `自定义要求：${rules.customInstructions.trim() || '无'}`
  ]
  return lines.join('\n')
}

/* ----------------------------- AI 提示词 ----------------------------- */

function buildAnonymizedDataSummary(metrics: MetricsSnapshot, templateKey: TemplateKey): string {
  const m = metrics.student
  return JSON.stringify(
    {
      studentCode: 'S01',
      classCode: '班级A',
      exam: metrics.examName,
      examDate: metrics.examDate,
      template: getTemplate(templateKey).name,
      totalRate: m.totalRate != null ? `${pct(m.totalRate)}` : null,
      complete: m.complete,
      dataCompleteness: m.dataCompleteness,
      missingSubjects: m.missingSubjects.map((s) => ({ subject: s.name, status: statusText(s.status) })),
      classAvgRate: m.classAvgRate != null ? pct(m.classAvgRate) : null,
      classDiffPp: m.classDiff != null ? round(m.classDiff, 1) : null,
      previousTotalRate: m.prevRate != null ? pct(m.prevRate) : null,
      totalDeltaPp: m.totalDelta != null ? round(m.totalDelta, 1) : null,
      trend: m.trend.map((t) => ({
        exam: t.label,
        date: t.examDate,
        totalRate: t.rate != null ? pct(t.rate) : null,
        complete: t.complete,
        commonOnly: t.commonOnly,
        note: t.note ?? null
      })),
      trendNote: m.trendNote,
      subjects: m.subjects.map((s) => ({
        subject: s.name,
        status: statusText(s.status),
        score: s.score,
        fullScore: s.fullScore,
        rate: s.rate != null ? pct(s.rate) : null,
        classAvgRate: s.classAvgRate != null ? pct(s.classAvgRate) : null,
        diffClassPp: s.diffClass != null ? round(s.diffClass, 1) : null,
        diffPersonalPp: s.diffPersonal != null ? round(s.diffPersonal, 1) : null,
        deltaPrevPp: s.deltaPrev != null ? round(s.deltaPrev, 1) : null,
        relative: s.isStrength ? '相对优势' : s.isWeak ? '相对薄弱' : '均衡'
      })),
      classStats: metrics.classStats.subjects.map((s) => ({
        subject: s.subjectName,
        validCount: s.validCount,
        avgScore: s.avgScore,
        avgRate: s.avgRate != null ? pct(s.avgRate) : null,
        passRate: s.passRate != null ? pct(s.passRate) : null,
        excellentRate: s.excellentRate != null ? pct(s.excellentRate) : null
      }))
    },
    null,
    2
  )
}

function systemPrompt(rules: RulesConfig): string {
  return [
    '你是一名谨慎的中小学教师教学分析助手。',
    '你的任务：仅基于给定的学业数据与教师备注，生成学习报告的叙述与 2–3 条可验证的成因假设，并给出可执行的下一步建议。',
    '硬性边界：',
    '1. 只使用提供的数据，不得编造、篡改任何分数、满分、得分率、班级平均或趋势数字。',
    '2. 不做医学、心理、学习障碍诊断；不推测家庭背景、经济状况、亲子关系、父母职业等敏感因素；不自动给学生贴标签。',
    '3. 使用“可能与……有关”“建议先核实……”等假设性表述，避免确定性归因；每条假设在报告中会标注“AI 推测，需教师核实”。',
    '4. 每条成因假设必须附带至少 1 条来自数据或教师备注的证据，evidence 字段为字符串数组。',
    '5. 数据不完整（缺考 / 免考 / 未录入）时，不对缺失科目做原因推断。',
    '6. 不得输出以下禁用表述：' + rules.forbiddenPhrases.join('、') + '。',
    rules.enabled
      ? '7. 语气：' + ({ concise: '简洁直接', warm: '温和客观', formal: '正式规范' }[rules.tone] ?? '温和客观') + '。'
      : '7. 全局自定义规则已停用，请使用温和、客观、简洁的默认表达。',
    rules.enabled && rules.customInstructions.trim() ? '8. 教师自定义规则：' + rules.customInstructions.trim() : '',
    '输出格式：只输出一个 JSON 对象，不要包含 Markdown 代码块以外的解释文字。JSON 字段如下：',
    '{"overallNarrative":"总体表现补充叙述（2-3句，基于数据事实）","subjectNarrative":"学科表现补充叙述（2-3句）","trendNarrative":"趋势变化补充叙述（1-2句；无历史则说明暂无对比）","hypotheses":[{"title":"假设标题","body":"假设内容与建议核实方向","evidence":["证据1","证据2"]}],"nextSteps":["可执行的下一步建议1","建议2","建议3"]}'
  ]
    .filter(Boolean)
    .join('\n')
}

export function buildAIRequestPayload(
  metrics: MetricsSnapshot,
  templateKey: TemplateKey,
  teacherNote: string,
  rules: RulesConfig
): AIRequestPayload {
  const template = getTemplate(templateKey)
  const data = buildAnonymizedDataSummary(metrics, templateKey)
  const user = [
    `报告模板：${template.name}（${template.description}）`,
    `模板语气提示：${template.toneHint}`,
    `分析规则摘要：及格 ${round(rules.passRate * 100, 1)}% / 优秀 ${round(rules.excellentRate * 100, 1)}% / 相对强弱阈值 ${rules.strengthThreshold}pp / 显示位次：${rules.showRank ? '开启' : '关闭'}`,
    '',
    '【已核对的数据事实（请勿修改数字）】',
    data,
    '',
    '【教师备注（自由文本，可能包含需匿名化的姓名）】',
    teacherNote.trim() || '（空）',
    '',
    '请生成 JSON：'
  ].join('\n')
  return {
    messages: [
      { role: 'system', content: systemPrompt(rules) },
      { role: 'user', content: user }
    ],
    temperature: 0.3,
    maxTokens: 1400
  }
}

export function buildSectionRewritePayload(
  metrics: MetricsSnapshot,
  templateKey: TemplateKey,
  teacherNote: string,
  rules: RulesConfig,
  sectionKey: ReportSectionKey,
  existingText: string
): AIRequestPayload {
  const base = buildAIRequestPayload(metrics, templateKey, teacherNote, rules)
  const focus: Record<ReportSectionKey, string> = {
    overall: '只重写 overallNarrative（总体表现补充叙述），其余字段可留空。',
    subjects: '只重写 subjectNarrative（学科表现补充叙述），其余字段可留空。',
    trend: '只重写 trendNarrative（趋势变化补充叙述），其余字段可留空。',
    causes: '只重写 hypotheses（2–3 条可验证的成因假设），其余字段可留空。',
    teacher: '只重写 nextSteps（2–4 条可执行的下一步建议），其余字段可留空。'
  }
  const userAddon = `\n\n【本次仅重写单个分节】\n${focus[sectionKey]}\n原内容（可参考但需重新组织）：\n${existingText.slice(0, 1200) || '（无）'}`
  const messages = base.messages.map((m, i) =>
    i === base.messages.length - 1 ? { ...m, content: m.content + userAddon } : m
  )
  return { ...base, messages }
}

export function parseAIResponse(text: string): AIStructuredResult {
  const raw = String(text ?? '').trim()
  if (!raw) throw new Error('模型返回为空，请重试')
  let jsonText = raw
  const fence = raw.match(/```(?:json)?\s*([\s\S]*?)```/i)
  if (fence) jsonText = fence[1].trim()
  if (!jsonText.startsWith('{')) {
    const start = jsonText.indexOf('{')
    const end = jsonText.lastIndexOf('}')
    if (start >= 0 && end > start) jsonText = jsonText.slice(start, end + 1)
  }
  let parsed: any
  try {
    parsed = JSON.parse(jsonText)
  } catch {
    throw new Error('模型返回格式无法解析为 JSON，请重试')
  }
  if (!parsed || typeof parsed !== 'object') throw new Error('模型返回格式不正确，请重试')

  const cleanStr = (v: any, max = 2000): string | undefined => {
    if (typeof v !== 'string') return undefined
    const s = v.trim()
    return s ? s.slice(0, max) : undefined
  }
  const result: AIStructuredResult = {
    overallNarrative: cleanStr(parsed.overallNarrative ?? parsed.overall),
    subjectNarrative: cleanStr(parsed.subjectNarrative ?? parsed.subjects),
    trendNarrative: cleanStr(parsed.trendNarrative ?? parsed.trend)
  }
  if (Array.isArray(parsed.hypotheses)) {
    const hypotheses: AIHypothesisResult[] = []
    for (const item of parsed.hypotheses.slice(0, 4)) {
      if (!item || typeof item !== 'object') continue
      const title = cleanStr(item.title, 80)
      const body = cleanStr(item.body ?? item.text ?? item.content, 1200)
      if (!title || !body) continue
      const evidence = Array.isArray(item.evidence)
        ? item.evidence.map((e: any) => String(e).trim()).filter(Boolean).slice(0, 6)
        : typeof item.evidence === 'string' && item.evidence.trim()
          ? [item.evidence.trim()]
          : []
      hypotheses.push({ title, body, evidence: evidence.length ? evidence : ['成绩数据与教师备注'] })
    }
    result.hypotheses = hypotheses.slice(0, 3)
  }
  if (Array.isArray(parsed.nextSteps)) {
    result.nextSteps = parsed.nextSteps
      .map((s: any) => String(s).trim())
      .filter(Boolean)
      .slice(0, 5)
  }
  if (
    !result.overallNarrative &&
    !result.subjectNarrative &&
    !result.trendNarrative &&
    !(result.hypotheses && result.hypotheses.length) &&
    !(result.nextSteps && result.nextSteps.length)
  ) {
    throw new Error('模型未返回有效的报告内容，请重试')
  }
  return result
}

export function collectAITexts(result: AIStructuredResult): string[] {
  const texts: string[] = []
  if (result.overallNarrative) texts.push(result.overallNarrative)
  if (result.subjectNarrative) texts.push(result.subjectNarrative)
  if (result.trendNarrative) texts.push(result.trendNarrative)
  for (const h of result.hypotheses ?? []) texts.push(h.title, h.body)
  for (const s of result.nextSteps ?? []) texts.push(s)
  return texts
}

export function findForbiddenPhrases(result: AIStructuredResult, rules: RulesConfig): string[] {
  const all = collectAITexts(result).join('\n')
  return rules.forbiddenPhrases.filter((p) => p && all.includes(p))
}

export function applyAIResultToContent(
  content: ReportContent,
  result: AIStructuredResult,
  sectionKey?: ReportSectionKey
): ReportContent {
  const next: ReportContent = JSON.parse(JSON.stringify(content))
  const apply = (key: ReportSectionKey) => sectionKey == null || sectionKey === key

  if (apply('overall') && result.overallNarrative) {
    next.sections.overall.aiNarrative = result.overallNarrative
    next.sections.overall.aiGenerated = true
  }
  if (apply('subjects') && result.subjectNarrative) {
    next.sections.subjects.aiNarrative = result.subjectNarrative
    next.sections.subjects.aiGenerated = true
  }
  if (apply('trend') && result.trendNarrative) {
    next.sections.trend.aiNarrative = result.trendNarrative
    next.sections.trend.aiGenerated = true
  }
  if (apply('causes') && result.hypotheses && result.hypotheses.length) {
    next.sections.causes.hypotheses = result.hypotheses.map((h) => ({
      id: newId('hyp'),
      title: h.title,
      body: h.body,
      evidence: h.evidence,
      aiGenerated: true
    }))
    next.sections.causes.body = '以下为 AI 基于学业数据与教师备注提出的可验证假设，需教师核实后使用。'
    next.sections.causes.aiGenerated = true
  }
  if (apply('teacher') && result.nextSteps && result.nextSteps.length) {
    next.sections.teacher.aiNextSteps = result.nextSteps
    next.sections.teacher.aiGenerated = true
  }
  return next
}

export function getAnonymizedDataPreview(
  metrics: MetricsSnapshot,
  templateKey: TemplateKey,
  teacherNote: string
): string {
  return [
    '【将发送给模型的数据预览】',
    buildAnonymizedDataSummary(metrics, templateKey),
    '',
    '【教师备注】',
    teacherNote.trim() || '（空）'
  ].join('\n')
}

export function buildReportFileName(classRoomName: string, examName: string, dateText: string): string {
  const clean = (s: string) => s.replace(/[\\/:*?"<>|]/g, '_').replace(/\s+/g, ' ').trim()
  return `学情报告_${clean(classRoomName)}_${clean(examName)}_${dateText}.pdf`
}

export function getExamById(state: Pick<WorkbenchState, 'exams'>, examId: string): Exam {
  const exam = state.exams.find((e) => e.id === examId)
  if (!exam) throw new Error('考试不存在')
  return exam
}
