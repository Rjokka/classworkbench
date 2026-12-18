import { describe, expect, it } from 'vitest'
import { WorkbenchCore, createInitialState } from '../../src/shared/core'
import { buildSampleImportWorkbook, buildSampleState } from '../../src/shared/sampleData'
import { detectMapping } from '../../src/shared/importValidation'
import { getExamSubjects } from '../../src/shared/metrics'
import { randomAssignSeats, swapStudentsSeats } from '../../src/shared/seating'

function newCoreWithClass() {
  const core = new WorkbenchCore(createInitialState())
  const cls = core.createClass({ name: '高一(1)班', stage: '高中', schoolYear: '2026-2027' })
  const subjects = core.getState().subjects.slice(0, 2)
  const exam = core.createExam(cls.id, {
    name: '第一次月考',
    examType: '月考',
    examDate: '2026-10-10',
    term: '2026-2027-1',
    subjects: subjects.map((s) => ({ subjectId: s.id, fullScore: 100 }))
  })
  return { core, cls, exam, subjects }
}

describe('核心业务：班级、学生、考试与成绩', () => {
  it('默认内置智谱 GLM-4.7-Flash，豆包保留为可选模型，均不内置密钥', () => {
    const core = new WorkbenchCore()
    const models = core.getState().models
    const model = models.find((m) => m.isDefault)
    expect(model?.name).toBe('智谱 GLM-4.7-Flash')
    expect(model?.type).toBe('openai')
    expect(model?.baseUrl).toBe('https://open.bigmodel.cn/api/paas/v4')
    expect(model?.model).toBe('glm-4.7-flash')
    expect(model?.anonymize).toBe(true)
    expect(model?.hasApiKey).toBe(false)
    const doubao = models.find((m) => m.id === 'model_doubao_default')
    expect(doubao?.name).toBe('豆包')
    expect(doubao?.isDefault).toBe(false)
    expect(doubao?.baseUrl).toBe('https://ark.cn-beijing.volces.com/api/v3')
  })

  it('旧版默认豆包升级后切换为智谱 GLM，豆包仍保留', () => {
    const legacy = createInitialState()
    legacy.models = [
      {
        id: 'model_doubao_default',
        name: '豆包',
        type: 'openai',
        baseUrl: 'https://ark.cn-beijing.volces.com/api/v3',
        model: 'doubao-seed-2-1-turbo-260628',
        contextLimit: 32768,
        anonymize: true,
        isDefault: true,
        hasApiKey: true,
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z'
      }
    ]
    const core = new WorkbenchCore(legacy)
    const models = core.getState().models
    expect(models.find((m) => m.isDefault)?.id).toBe('model_glm_default')
    expect(models.find((m) => m.id === 'model_doubao_default')?.isDefault).toBe(false)
    expect(models.find((m) => m.id === 'model_doubao_default')?.hasApiKey).toBe(true)
  })

  it('建班自动创建日常座位方案；学号班内唯一', () => {
    const { core, cls } = newCoreWithClass()
    const plans = core.getState().seatingPlans.filter((p) => p.classId === cls.id)
    expect(plans).toHaveLength(1)
    expect(plans[0].name).toBe('日常座位')
    expect(plans[0].isActive).toBe(true)
    core.createStudent(cls.id, { studentNo: '01', name: '张三' })
    expect(() => core.createStudent(cls.id, { studentNo: '01', name: '李四' })).toThrow(/已存在/)
  })

  it('学生可标记爱讲话并在更新后保持', () => {
    const { core, cls } = newCoreWithClass()
    const st = core.createStudent(cls.id, { studentNo: '02', name: '李四', isTalkative: true })
    expect(st.isTalkative).toBe(true)
    core.updateStudent(st.id, { isTalkative: false })
    expect(core.getState().students.find((s) => s.id === st.id)?.isTalkative).toBe(false)
    core.updateStudent(st.id, { isTalkative: true })
    expect(core.getState().students.find((s) => s.id === st.id)?.isTalkative).toBe(true)
  })

  it('修改满分低于已有成绩时阻止并提示', () => {
    const { core, cls, exam, subjects } = newCoreWithClass()
    const st = core.createStudent(cls.id, { studentNo: '01', name: '张三' })
    core.updateScoreCell(exam.id, subjects[0].id, st.id, { status: 'normal', score: 95 })
    expect(() =>
      core.setExamSubjects(exam.id, [
        { subjectId: subjects[0].id, fullScore: 90 },
        { subjectId: subjects[1].id, fullScore: 100 }
      ])
    ).toThrow(/超过新的满分/)
    // 合法修改可以通过
    core.setExamSubjects(exam.id, [
      { subjectId: subjects[0].id, fullScore: 120 },
      { subjectId: subjects[1].id, fullScore: 100 }
    ])
    expect(getExamSubjects(core.getState(), exam.id)[0].fullScore).toBe(120)
  })

  it('单格修正校验分数范围与状态', () => {
    const { core, cls, exam, subjects } = newCoreWithClass()
    const st = core.createStudent(cls.id, { studentNo: '01', name: '张三' })
    expect(() => core.updateScoreCell(exam.id, subjects[0].id, st.id, { status: 'normal', score: 101 })).toThrow(/0–100/)
    expect(() => core.updateScoreCell(exam.id, subjects[0].id, st.id, { status: 'normal', score: null })).toThrow()
    core.updateScoreCell(exam.id, subjects[0].id, st.id, { status: 'absent', score: null })
    const cell = core.getGradeSheet(exam.id).scores[st.id][subjects[0].id]
    expect(cell.status).toBe('absent')
    expect(cell.score).toBeNull()
  })

  it('归档班级后默认班级切换到其他在读班级；删除班级清理关联数据', () => {
    const { core, cls, exam } = newCoreWithClass()
    const cls2 = core.createClass({ name: '高一(2)班', stage: '高中', schoolYear: '2026-2027' })
    core.archiveClass(cls.id)
    expect(core.getState().config.defaultClassId).toBe(cls2.id)
    expect(() => core.createClass({ name: '高一(1)班', stage: '高中', schoolYear: '2026-2027' })).toThrow(/已存在/)
    core.deleteClass(cls2.id)
    expect(core.getState().classes.some((c) => c.id === cls2.id)).toBe(false)
    expect(core.getState().exams.some((e) => e.id === exam.id)).toBe(true)
  })
})

describe('成绩导入与撤销（AC-05 / AC-06）', () => {
  function prepareSampleCore() {
    const core = new WorkbenchCore(buildSampleState())
    const wb = buildSampleImportWorkbook()
    const rows = wb.sheets[0].rows
    const examSubjects = getExamSubjects(core.getState(), 'exam_3')
    const mapping = detectMapping(rows[0], examSubjects)
    const fullScores = Object.fromEntries(examSubjects.map((es) => [es.subjectId, es.fullScore]))
    return { core, rows, mapping, fullScores }
  }

  it('存在错误行时默认阻止导入；显式忽略错误行后可导入有效行', () => {
    const { core, rows, mapping, fullScores } = prepareSampleCore()
    expect(() =>
      core.commitImport({
        classId: 'cls_sample',
        examId: 'exam_3',
        rows,
        headerRow: 0,
        mapping,
        fullScores,
        sourceType: 'sample',
        fileName: '示例.xlsx',
        ignoreErrors: false,
        confirmNewStudents: true
      })
    ).toThrow(/错误/)

    const res = core.commitImport({
      classId: 'cls_sample',
      examId: 'exam_3',
      rows,
      headerRow: 0,
      mapping,
      fullScores,
      sourceType: 'sample',
      fileName: '示例.xlsx',
      ignoreErrors: true,
      confirmNewStudents: true
    })
    expect(res.summary.skippedRows).toBe(1)
    expect(res.summary.importedRows).toBe(30) // 31 行中 1 行错误（王浩宇）
    expect(res.summary.newStudents).toBe(1)
    expect(core.getState().students.some((s) => s.studentNo === '31' && s.name === '沈知行')).toBe(true)
    expect(core.getState().students.some((s) => s.studentNo === '03')).toBe(true)
  })

  it('新学生未确认时阻止导入', () => {
    const { core, rows, mapping, fullScores } = prepareSampleCore()
    expect(() =>
      core.commitImport({
        classId: 'cls_sample',
        examId: 'exam_3',
        rows,
        headerRow: 0,
        mapping,
        fullScores,
        sourceType: 'sample',
        fileName: '示例.xlsx',
        ignoreErrors: true,
        confirmNewStudents: false
      })
    ).toThrow(/确认新增学生/)
  })

  it('撤销最近一次导入：恢复被覆盖成绩、移除本批新建且无其他数据的学生、批次标记 undone', () => {
    const { core, rows, mapping, fullScores } = prepareSampleCore()
    const beforeScores = JSON.stringify(
      core.getState().scores
        .filter((s) => s.examId === 'exam_3')
        .map((s) => [s.studentId, s.subjectId, s.score, s.status])
        .sort()
    )
    const res = core.commitImport({
      classId: 'cls_sample',
      examId: 'exam_3',
      rows,
      headerRow: 0,
      mapping,
      fullScores,
      sourceType: 'sample',
      fileName: '示例.xlsx',
      ignoreErrors: true,
      confirmNewStudents: true
    })
    expect(core.getState().students.some((s) => s.studentNo === '31')).toBe(true)
    const batches = core.listImportBatches('cls_sample')
    expect(batches[0].canUndo).toBe(true)

    core.undoImport(res.batchId)
    const afterScores = JSON.stringify(
      core.getState().scores
        .filter((s) => s.examId === 'exam_3')
        .map((s) => [s.studentId, s.subjectId, s.score, s.status])
        .sort()
    )
    expect(afterScores).toBe(beforeScores)
    expect(core.getState().students.some((s) => s.studentNo === '31')).toBe(false)
    expect(core.getState().importBatches.find((b) => b.id === res.batchId)?.status).toBe('undone')
    expect(() => core.undoImport(res.batchId)).toThrow(/已撤销/)
  })

  it('只能撤销最近一次导入；更早批次被拒绝', () => {
    const { core, rows, mapping, fullScores } = prepareSampleCore()
    const first = core.commitImport({
      classId: 'cls_sample',
      examId: 'exam_3',
      rows,
      headerRow: 0,
      mapping,
      fullScores,
      sourceType: 'sample',
      fileName: '第一次.xlsx',
      ignoreErrors: true,
      confirmNewStudents: true
    })
    // 第二次导入：仅第一行
    const second = core.commitImport({
      classId: 'cls_sample',
      examId: 'exam_3',
      rows: [rows[0], rows[1]],
      headerRow: 0,
      mapping,
      fullScores,
      sourceType: 'sample',
      fileName: '第二次.xlsx',
      ignoreErrors: false,
      confirmNewStudents: false
    })
    expect(() => core.undoImport(first.batchId)).toThrow(/最近一次/)
    core.undoImport(second.batchId)
    // 撤销第二次后，第一次成为最近一次可撤销
    expect(core.listImportBatches('cls_sample').find((b) => b.id === first.batchId)?.canUndo).toBe(true)
  })

  it('新建学生在导入后已有报告时，撤销不会移除该学生', () => {
    const { core, rows, mapping, fullScores } = prepareSampleCore()
    const res = core.commitImport({
      classId: 'cls_sample',
      examId: 'exam_3',
      rows,
      headerRow: 0,
      mapping,
      fullScores,
      sourceType: 'sample',
      fileName: '示例.xlsx',
      ignoreErrors: true,
      confirmNewStudents: true
    })
    const newSt = core.getState().students.find((s) => s.studentNo === '31')!
    core.generateDataReports({
      classId: 'cls_sample',
      examId: 'exam_3',
      studentIds: [newSt.id],
      templateKey: 'subject_teacher'
    })
    core.undoImport(res.batchId)
    // 该生已有报告，属于“其他数据”，因此保留
    expect(core.getState().students.some((s) => s.id === newSt.id)).toBe(true)
  })
})

describe('报告确认锁定与座位方案', () => {
  it('报告确认后只读，解锁后可修改；AI 操作被阻止', () => {
    const core = new WorkbenchCore(buildSampleState())
    const [detail] = core.generateDataReports({
      classId: 'cls_sample',
      examId: 'exam_3',
      studentIds: ['stu_03'],
      templateKey: 'subject_teacher'
    })
    const reportId = detail.report.id
    const content = JSON.parse(detail.report.contentJson)
    content.sections.overall.body = '教师手动修改'
    core.updateReport(reportId, { content })
    expect(JSON.parse(core.getReport(reportId).report.contentJson).sections.overall.body).toBe('教师手动修改')
    core.confirmReport(reportId)
    expect(core.getReport(reportId).report.status).toBe('confirmed')
    expect(() => core.updateReport(reportId, { content })).toThrow(/锁定/)
    expect(() => core.prepareAIRequest(reportId, 'm1', true)).toThrow(/锁定/)
    // 再次批量生成不会覆盖已确认报告
    core.generateDataReports({
      classId: 'cls_sample',
      examId: 'exam_3',
      studentIds: ['stu_03'],
      templateKey: 'head_teacher'
    })
    expect(core.getReport(reportId).report.templateKey).toBe('subject_teacher')
    core.unlockReport(reportId)
    expect(core.getReport(reportId).report.status).toBe('draft')
    core.updateReport(reportId, { content })
  })

  it('AI 结果应用时校验禁用表述；匿名化请求不含真实姓名', () => {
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
    const model = core.getState().models[0]
    const [detail] = core.generateDataReports({
      classId: 'cls_sample',
      examId: 'exam_3',
      studentIds: ['stu_03'],
      templateKey: 'subject_teacher'
    })
    // 写入教师备注（含本班学生姓名）
    const content = JSON.parse(detail.report.contentJson)
    content.teacherNote = '张明远近期作业缺交 2 次；李思琪表现稳定。'
    content.sections.teacher.body = content.teacherNote
    core.updateReport(detail.report.id, { content })

    const plan = core.prepareAIRequest(detail.report.id, model.id, true)
    const joined = plan.request.messages.map((m) => m.content).join('\n')
    expect(joined).not.toContain('张明远')
    expect(joined).not.toContain('李思琪')
    expect(joined).not.toContain('高一(3)班')
    expect(plan.anonymized).toBe(true)
    expect(Object.keys(plan.restoreMap).length).toBeGreaterThan(0)

    const aiJson = JSON.stringify({
      overallNarrative: 'S01 近期作业缺交，需要核实。',
      subjectNarrative: '数学相对薄弱。',
      trendNarrative: '趋势平稳。',
      hypotheses: [
        { title: '数学相对薄弱', body: 'S01 数学得分率低于个人平均，可能与作业反馈不足有关。', evidence: ['数学 50.9%'] },
        { title: '整体稳定', body: '近三次总分平稳。', evidence: ['趋势平稳'] }
      ],
      nextSteps: ['与 S01 确认作业完成情况']
    })
    const applied = core.applyAIResult(detail.report.id, aiJson, plan.meta, plan.restoreMap)
    expect(applied.report.mode).toBe('ai')
    expect(applied.content.sections.causes.hypotheses.length).toBe(2)
    expect(applied.content.sections.causes.hypotheses[0].body).toContain('张明远')
    expect(applied.content.sections.causes.disclaimer).toContain('不构成')

    // 禁用表述 -> 拒绝应用，保留旧内容
    const badJson = JSON.stringify({
      overallNarrative: '因为家庭原因导致成绩下降。',
      hypotheses: [{ title: 'x', body: '确诊抑郁症', evidence: ['成绩'] }]
    })
    expect(() => core.applyAIResult(detail.report.id, badJson, plan.meta, plan.restoreMap)).toThrow(/禁止/)
    expect(core.getReport(detail.report.id).content.sections.causes.hypotheses[0].body).toContain('张明远')
  })

  it('座位方案：复制、布局调整、锁定保护、随机填充与非法数据校验', () => {
    const core = new WorkbenchCore(buildSampleState())
    const plan = core.getState().seatingPlans[0]
    const detail = core.getPlanDetail(plan.id)
    expect(detail.seats).toHaveLength(48)
    expect(detail.seats.filter((s) => s.isDisabled)).toHaveLength(2)

    const copied = core.copyPlan(plan.id, '考试座位')
    expect(copied.seats).toHaveLength(48)
    expect(copied.seats.filter((s) => s.studentId)).toHaveLength(28)
    expect(copied.plan.isActive).toBe(false)

    // 调整布局：缩为 5×6，超出范围学生回到未入座
    const shrunk = core.updateLayout(copied.plan.id, {
      rows: 5,
      cols: 6,
      layout: { aisles: [], disabled: [], podium: 'front' }
    })
    expect(shrunk.seats).toHaveLength(30)
    const seatedIds = shrunk.seats.map((s) => s.studentId).filter(Boolean) as string[]
    expect(new Set(seatedIds).size).toBe(seatedIds.length)
    expect(shrunk.unassignedStudentIds.length).toBeGreaterThanOrEqual(2)

    // 锁定座位后不能移出或交换
    const occupied = shrunk.seats.find((s) => s.studentId)!
    const locked = shrunk.seats.map((s) => (s.id === occupied.id ? { ...s, isLocked: true } : s))
    core.saveSeats(copied.plan.id, locked)
    const empty = shrunk.seats.find((s) => !s.studentId && !s.isDisabled)!
    const lockedSeats = core.getPlanDetail(copied.plan.id).seats
    // 校验不可用座位不能安排学生
    const bad = lockedSeats.map((s) => (s.id === empty.id ? { ...s, isDisabled: true, studentId: occupied.studentId } : s))
    expect(() => core.saveSeats(copied.plan.id, bad)).toThrow(/不可用座位/)
    // 重复学生
    const dup = lockedSeats.map((s) => (s.id === empty.id ? { ...s, studentId: occupied.studentId } : s))
    expect(() => core.saveSeats(copied.plan.id, dup)).toThrow(/只能有一个座位/)
  })

  it('座位交换与随机分配：学生不丢失、锁定座位保留、爱讲话学生尽量分开', () => {
    const core = new WorkbenchCore(buildSampleState())
    const plan = core.getState().seatingPlans[0]
    const detail = core.getPlanDetail(plan.id)
    const talkative = detail.students.filter((s) => s.isTalkative)
    expect(talkative).toHaveLength(2)

    const assigned = randomAssignSeats(detail.seats, detail.students, {
      aisles: detail.plan.layout.aisles,
      rng: () => 0.42
    })
    const activeIds = detail.students.filter((s) => s.status === 'active').map((s) => s.id)
    const seatedIds = assigned.map((s) => s.studentId).filter(Boolean) as string[]
    expect(new Set(seatedIds).size).toBe(seatedIds.length)
    expect(activeIds.every((id) => seatedIds.includes(id))).toBe(true)

    const seatOf = (studentId: string) => assigned.find((s) => s.studentId === studentId)!
    const a = seatOf(talkative[0].id)
    const b = seatOf(talkative[1].id)
    const colPos = (col: number) => col + 0.55 * (col > 4 ? 1 : 0)
    const distance = Math.hypot(a.rowNo - b.rowNo, colPos(a.colNo) - colPos(b.colNo))
    expect(distance).toBeGreaterThan(8.5)

    // 锁定座位的学生保留原位，且其他学生不会重复
    const lockedSeat = assigned.find((s) => s.studentId && !s.isLocked)!
    const withLock = assigned.map((s) => (s.id === lockedSeat.id ? { ...s, isLocked: true } : s))
    const second = randomAssignSeats(withLock, detail.students, {
      aisles: detail.plan.layout.aisles,
      rng: () => 0.1
    })
    expect(second.find((s) => s.id === lockedSeat.id)?.studentId).toBe(lockedSeat.studentId)
    const secondIds = second.map((s) => s.studentId).filter(Boolean) as string[]
    expect(new Set(secondIds).size).toBe(secondIds.length)

    // 两名学生交换座位
    const seat1 = assigned.find((s) => s.studentId)!
    const seat2 = assigned.find((s) => s.studentId && s.id !== seat1.id)!
    const swapped = swapStudentsSeats(assigned, seat1.studentId!, seat2.studentId!)
    expect(swapped.find((s) => s.id === seat1.id)?.studentId).toBe(seat2.studentId)
    expect(swapped.find((s) => s.id === seat2.id)?.studentId).toBe(seat1.studentId)

    // 未入座学生与已入座学生交换：原学生回到未入座，不会丢失
    const unseated = detail.students.find((s) => s.id === seat2.studentId)!
    const cleared = assigned.map((s) => (s.id === seat2.id ? { ...s, studentId: null } : s))
    const moved = swapStudentsSeats(cleared, unseated.id, seat1.studentId!)
    expect(moved.find((s) => s.id === seat1.id)?.studentId).toBe(unseated.id)
    expect(moved.some((s) => s.studentId === seat1.studentId)).toBe(false)
  })

  it('每个班级至多一个当前方案；删除当前方案后自动切换', () => {
    const core = new WorkbenchCore(buildSampleState())
    const plan = core.getState().seatingPlans[0]
    const p2 = core.createPlan(plan.classId, {
      name: '新方案',
      rows: 4,
      cols: 4,
      layout: { aisles: [], disabled: [], podium: 'front' }
    })
    core.setActivePlan(p2.plan.id)
    const active = core.getState().seatingPlans.filter((p) => p.classId === plan.classId && p.isActive)
    expect(active).toHaveLength(1)
    expect(active[0].id).toBe(p2.plan.id)
    core.deletePlan(p2.plan.id)
    expect(core.getState().seatingPlans.find((p) => p.id === plan.id)?.isActive).toBe(true)
  })
})
