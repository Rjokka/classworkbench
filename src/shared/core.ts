import {
  DEFAULT_LAYOUT,
  DEFAULT_RULES,
  DEFAULT_RULES_MARKDOWN,
  DEFAULT_SUBJECTS,
  DOUBAO_DEFAULT_MODEL,
  DOUBAO_DEFAULT_MODEL_ID,
  ZHIPU_DEFAULT_MODEL,
  ZHIPU_DEFAULT_MODEL_ID,
  SCHEMA_VERSION,
  TEMPLATES,
  WORKING_RELEASE_REPO,
  getTemplate
} from './constants'
import { createAnonymizer, AnonymizationError } from './anonymizer'
import { detectMapping, validateImportData } from './importValidation'
import { computeClassStats, computeStudentMetrics, getExamSubjects } from './metrics'
import {
  AI_DISCLAIMER,
  applyAIResultToContent,
  buildAIRequestPayload,
  buildDataReportContent,
  buildMetricsSnapshot,
  buildRulesSnapshotText,
  buildSectionRewritePayload,
  findForbiddenPhrases,
  getAnonymizedDataPreview,
  parseAIResponse
} from './reportContent'
import { buildSampleState } from './sampleData'
import { makeSeats, normalizeLayout, randomAssignSeats, validateSeats } from './seating'
import type {
  AIRequestPlan,
  AIStructuredResult,
  AppConfig,
  BootstrapData,
  ClassRoom,
  Exam,
  Gender,
  GradeSheet,
  ImportBatch,
  ImportBatchView,
  ImportCommitInput,
  ImportCommitResult,
  ImportMapping,
  ImportSummary,
  ImportValidateInput,
  ImportValidationResult,
  ModelConfig,
  ModelInfo,
  ModelSaveInput,
  Report,
  ReportContent,
  ReportDetail,
  ReportListItem,
  ReportSectionKey,
  RulesConfig,
  Seat,
  SeatingLayout,
  SeatingPlan,
  SeatingPlanDetail,
  SecurityInfo,
  Student,
  StudentMetrics,
  StudentStatus,
  Subject,
  TemplateKey,
  WorkbenchState
} from './types'
import { deepClone, newId, nowIso, safeJsonParse, seatCode } from './utils'

export interface UndoSnapshot {
  scores: { examId: string; subjectId: string; studentId: string; previous: { score: number | null; status: string; note: string | null } | null }[]
  createdStudentIds: string[]
}

function makeZhipuDefaultModel(ts: string): ModelConfig {
  return {
    ...ZHIPU_DEFAULT_MODEL,
    hasApiKey: false,
    isDefault: true,
    createdAt: ts,
    updatedAt: ts
  }
}

function makeDoubaoModel(ts: string): ModelConfig {
  return {
    ...DOUBAO_DEFAULT_MODEL,
    hasApiKey: false,
    isDefault: false,
    createdAt: ts,
    updatedAt: ts
  }
}

function ensureDefaultModels(state: WorkbenchState, ts: string): void {
  const previousDefault = state.models.find((m) => m.isDefault)
  let zhipu = state.models.find((m) => m.id === ZHIPU_DEFAULT_MODEL_ID)
  if (!zhipu) {
    zhipu = makeZhipuDefaultModel(ts)
    state.models.unshift(zhipu)
  }
  let doubao = state.models.find((m) => m.id === DOUBAO_DEFAULT_MODEL_ID)
  if (!doubao) {
    doubao = makeDoubaoModel(ts)
    state.models.push(doubao)
  }
  // 旧版默认模型为豆包或没有默认模型时，升级后切换为智谱 GLM-4.7-Flash；自定义默认模型保持不变
  const keepPrevious =
    !!previousDefault &&
    previousDefault.id !== DOUBAO_DEFAULT_MODEL_ID &&
    previousDefault.id !== ZHIPU_DEFAULT_MODEL_ID
  const targetId = keepPrevious ? previousDefault!.id : ZHIPU_DEFAULT_MODEL_ID
  for (const m of state.models) m.isDefault = m.id === targetId
}

export function createInitialState(): WorkbenchState {
  const ts = nowIso()
  return {
    schemaVersion: SCHEMA_VERSION,
    config: {
      schemaVersion: SCHEMA_VERSION,
      onboardingCompleted: false,
      defaultClassId: null,
      defaultExamId: null,
      schoolName: '',
      releaseRepo: WORKING_RELEASE_REPO
    },
    classes: [],
    students: [],
    subjects: DEFAULT_SUBJECTS.map((s, i) => ({
      id: `sub_${i + 1}`,
      name: s.name,
      shortName: s.shortName,
      sortOrder: s.sortOrder,
      createdAt: ts
    })),
    exams: [],
    examSubjects: [],
    scores: [],
    importBatches: [],
    seatingPlans: [],
    seats: [],
    reports: [],
    models: [makeZhipuDefaultModel(ts), makeDoubaoModel(ts)],
    rules: { ...DEFAULT_RULES, forbiddenPhrases: [...DEFAULT_RULES.forbiddenPhrases] },
    rulesMarkdown: DEFAULT_RULES_MARKDOWN,
    defaultTemplateKey: 'subject_teacher'
  }
}

export function normalizeState(raw: Partial<WorkbenchState> | null | undefined): WorkbenchState {
  const base = createInitialState()
  if (!raw || typeof raw !== 'object') return base
  const state: WorkbenchState = {
    ...base,
    ...raw,
    config: { ...base.config, ...(raw.config ?? {}), schemaVersion: SCHEMA_VERSION },
    rules: {
      ...base.rules,
      ...(raw.rules ?? {}),
      forbiddenPhrases: raw.rules?.forbiddenPhrases ?? base.rules.forbiddenPhrases
    },
    subjects: raw.subjects?.length ? raw.subjects : base.subjects,
    classes: raw.classes ?? [],
    students: (raw.students ?? []).map((s) => ({ ...s, isTalkative: !!s.isTalkative })),
    exams: raw.exams ?? [],
    examSubjects: raw.examSubjects ?? [],
    scores: raw.scores ?? [],
    importBatches: raw.importBatches ?? [],
    seatingPlans: raw.seatingPlans ?? [],
    seats: raw.seats ?? [],
    reports: raw.reports ?? [],
    models: raw.models ?? [],
    rulesMarkdown: raw.rulesMarkdown ?? base.rulesMarkdown,
    defaultTemplateKey: raw.defaultTemplateKey ?? 'subject_teacher',
    schemaVersion: SCHEMA_VERSION
  }
  state.config.schemaVersion = SCHEMA_VERSION
  state.config.releaseRepo = state.config.releaseRepo || WORKING_RELEASE_REPO
  ensureDefaultModels(state, base.models[0]?.createdAt ?? nowIso())
  return state
}

export class WorkbenchCore {
  state: WorkbenchState

  constructor(state?: WorkbenchState) {
    this.state = state ? normalizeState(state) : createInitialState()
  }

  getState(): WorkbenchState {
    return this.state
  }

  replaceState(state: WorkbenchState): void {
    this.state = normalizeState(state)
  }

  /* ----------------------------- 配置 / 班级 ----------------------------- */

  updateConfig(patch: Partial<AppConfig>): void {
    this.state.config = { ...this.state.config, ...patch }
  }

  createClass(input: { name: string; stage: string; schoolYear: string }): ClassRoom {
    const name = String(input.name ?? '').trim()
    const stage = String(input.stage ?? '').trim()
    const schoolYear = String(input.schoolYear ?? '').trim()
    if (!name) throw new Error('请填写班级名称')
    if (!schoolYear) throw new Error('请填写学年')
    if (this.state.classes.some((c) => c.schoolYear === schoolYear && c.name === name)) {
      throw new Error(`已存在同名的班级：${schoolYear} 学年 ${name}`)
    }
    const ts = nowIso()
    const classRoom: ClassRoom = {
      id: newId('cls'),
      name,
      stage: stage || '高中',
      schoolYear,
      status: 'active',
      createdAt: ts,
      updatedAt: ts
    }
    this.state.classes.push(classRoom)
    if (!this.state.config.defaultClassId) this.state.config.defaultClassId = classRoom.id
    // 自动创建一个“日常座位”方案，方便直接进入座位编排
    if (!this.state.seatingPlans.some((p) => p.classId === classRoom.id)) {
      const plan: SeatingPlan = {
        id: newId('plan'),
        classId: classRoom.id,
        name: '日常座位',
        rows: 6,
        cols: 8,
        layout: { ...DEFAULT_LAYOUT, aisles: [...DEFAULT_LAYOUT.aisles], disabled: [...DEFAULT_LAYOUT.disabled] },
        isActive: true,
        createdAt: ts,
        updatedAt: ts
      }
      this.state.seatingPlans.push(plan)
      this.state.seats.push(...makeSeats(plan.id, plan.rows, plan.cols, plan.layout))
    }
    return classRoom
  }

  updateClass(id: string, patch: Partial<Pick<ClassRoom, 'name' | 'stage' | 'schoolYear'>>): ClassRoom {
    const cls = this.requireClass(id)
    const name = patch.name != null ? String(patch.name).trim() : cls.name
    const stage = patch.stage != null ? String(patch.stage).trim() : cls.stage
    const schoolYear = patch.schoolYear != null ? String(patch.schoolYear).trim() : cls.schoolYear
    if (!name) throw new Error('班级名称不能为空')
    if (!schoolYear) throw new Error('学年不能为空')
    if (this.state.classes.some((c) => c.id !== id && c.schoolYear === schoolYear && c.name === name)) {
      throw new Error(`已存在同名的班级：${schoolYear} 学年 ${name}`)
    }
    Object.assign(cls, { name, stage, schoolYear, updatedAt: nowIso() })
    return cls
  }

  archiveClass(id: string): void {
    const cls = this.requireClass(id)
    cls.status = 'archived'
    cls.updatedAt = nowIso()
    if (this.state.config.defaultClassId === id) {
      const next = this.state.classes.find((c) => c.status === 'active') ?? null
      this.state.config.defaultClassId = next?.id ?? null
      if (this.state.config.defaultExamId) {
        const ex = this.state.exams.find((e) => e.id === this.state.config.defaultExamId)
        if (!ex || ex.classId !== next?.id) this.state.config.defaultExamId = null
      }
    }
  }

  unarchiveClass(id: string): void {
    const cls = this.requireClass(id)
    if (this.state.classes.some((c) => c.id !== id && c.schoolYear === cls.schoolYear && c.name === cls.name)) {
      throw new Error('已存在同名班级，无法恢复归档')
    }
    cls.status = 'active'
    cls.updatedAt = nowIso()
    if (!this.state.config.defaultClassId) this.state.config.defaultClassId = id
  }

  deleteClass(id: string): void {
    this.requireClass(id)
    const examIds = new Set(this.state.exams.filter((e) => e.classId === id).map((e) => e.id))
    const planIds = new Set(this.state.seatingPlans.filter((p) => p.classId === id).map((p) => p.id))
    this.state.students = this.state.students.filter((s) => s.classId !== id)
    this.state.exams = this.state.exams.filter((e) => e.classId !== id)
    this.state.examSubjects = this.state.examSubjects.filter((es) => !examIds.has(es.examId))
    this.state.scores = this.state.scores.filter((s) => !examIds.has(s.examId))
    this.state.importBatches = this.state.importBatches.filter((b) => b.classId !== id)
    this.state.seatingPlans = this.state.seatingPlans.filter((p) => p.classId !== id)
    this.state.seats = this.state.seats.filter((s) => !planIds.has(s.planId))
    this.state.reports = this.state.reports.filter((r) => r.classId !== id)
    this.state.classes = this.state.classes.filter((c) => c.id !== id)
    if (this.state.config.defaultClassId === id) {
      this.state.config.defaultClassId = this.state.classes.find((c) => c.status === 'active')?.id ?? null
    }
    if (this.state.config.defaultExamId && examIds.has(this.state.config.defaultExamId)) {
      this.state.config.defaultExamId = null
    }
  }

  setDefaultClass(id: string): void {
    this.requireClass(id)
    this.state.config.defaultClassId = id
  }

  /* ----------------------------- 学生 ----------------------------- */

  createStudent(
    classId: string,
    input: { studentNo: string; name: string; gender?: Gender | null; isTalkative?: boolean }
  ): Student {
    this.requireClass(classId)
    const studentNo = String(input.studentNo ?? '').trim()
    const name = String(input.name ?? '').trim()
    if (!studentNo) throw new Error('请填写学号')
    if (!name) throw new Error('请填写姓名')
    if (this.state.students.some((s) => s.classId === classId && s.studentNo === studentNo)) {
      throw new Error(`学号 ${studentNo} 在本班已存在`)
    }
    const ts = nowIso()
    const student: Student = {
      id: newId('stu'),
      classId,
      studentNo,
      name,
      gender: input.gender ?? null,
      status: 'active',
      isTalkative: !!input.isTalkative,
      createdAt: ts,
      updatedAt: ts
    }
    this.state.students.push(student)
    return student
  }

  updateStudent(
    id: string,
    patch: Partial<Pick<Student, 'studentNo' | 'name' | 'gender' | 'isTalkative'>>
  ): Student {
    const st = this.requireStudent(id)
    const studentNo = patch.studentNo != null ? String(patch.studentNo).trim() : st.studentNo
    const name = patch.name != null ? String(patch.name).trim() : st.name
    if (!studentNo) throw new Error('学号不能为空')
    if (!name) throw new Error('姓名不能为空')
    if (this.state.students.some((s) => s.classId === st.classId && s.id !== id && s.studentNo === studentNo)) {
      throw new Error(`学号 ${studentNo} 在本班已存在`)
    }
    Object.assign(st, {
      studentNo,
      name,
      gender: patch.gender !== undefined ? patch.gender : st.gender,
      isTalkative: patch.isTalkative !== undefined ? !!patch.isTalkative : st.isTalkative,
      updatedAt: nowIso()
    })
    return st
  }

  setStudentStatus(id: string, status: StudentStatus): Student {
    const st = this.requireStudent(id)
    st.status = status
    st.updatedAt = nowIso()
    return st
  }

  deleteStudent(id: string): void {
    this.requireStudent(id)
    this.state.students = this.state.students.filter((s) => s.id !== id)
    this.state.scores = this.state.scores.filter((s) => s.studentId !== id)
    this.state.reports = this.state.reports.filter((r) => r.studentId !== id)
    for (const seat of this.state.seats) {
      if (seat.studentId === id) seat.studentId = null
    }
  }

  /* ----------------------------- 科目 / 考试 ----------------------------- */

  createSubject(name: string): Subject {
    const trimmed = String(name ?? '').trim()
    if (!trimmed) throw new Error('请填写科目名称')
    const existing = this.state.subjects.find((s) => s.name === trimmed)
    if (existing) return existing
    const ts = nowIso()
    const subject: Subject = {
      id: newId('sub'),
      name: trimmed,
      shortName: trimmed.slice(0, 1),
      sortOrder: Math.max(0, ...this.state.subjects.map((s) => s.sortOrder)) + 1,
      createdAt: ts
    }
    this.state.subjects.push(subject)
    return subject
  }

  createExam(
    classId: string,
    input: {
      name: string
      examType: string
      examDate: string
      term: string
      subjects: { subjectId: string; fullScore: number }[]
    }
  ): Exam {
    this.requireClass(classId)
    const name = String(input.name ?? '').trim()
    if (!name) throw new Error('请填写考试名称')
    if (!input.subjects?.length) throw new Error('请至少配置一门考试科目')
    const seen = new Set<string>()
    for (const s of input.subjects) {
      if (!this.state.subjects.some((sub) => sub.id === s.subjectId)) throw new Error('包含未知科目')
      if (seen.has(s.subjectId)) throw new Error('考试科目不能重复')
      seen.add(s.subjectId)
      if (!Number.isFinite(s.fullScore) || s.fullScore <= 0) throw new Error('科目满分必须大于 0')
    }
    const ts = nowIso()
    const exam: Exam = {
      id: newId('exam'),
      classId,
      name,
      examType: input.examType || '月考',
      examDate: input.examDate || ts.slice(0, 10),
      term: input.term || '',
      isArchived: false,
      createdAt: ts,
      updatedAt: ts
    }
    this.state.exams.push(exam)
    input.subjects.forEach((s, i) => {
      this.state.examSubjects.push({
        id: newId('es'),
        examId: exam.id,
        subjectId: s.subjectId,
        fullScore: s.fullScore,
        sortOrder: i + 1
      })
    })
    if (!this.state.config.defaultExamId || this.state.config.defaultClassId === classId) {
      this.state.config.defaultExamId = exam.id
    }
    return exam
  }

  updateExam(id: string, patch: Partial<Pick<Exam, 'name' | 'examType' | 'examDate' | 'term'>>): Exam {
    const exam = this.requireExam(id)
    if (patch.name != null) {
      const name = String(patch.name).trim()
      if (!name) throw new Error('考试名称不能为空')
      exam.name = name
    }
    if (patch.examType != null) exam.examType = patch.examType
    if (patch.examDate != null) exam.examDate = patch.examDate
    if (patch.term != null) exam.term = patch.term
    exam.updatedAt = nowIso()
    return exam
  }

  setExamSubjects(examId: string, subjects: { subjectId: string; fullScore: number }[]): void {
    const exam = this.requireExam(examId)
    if (!subjects?.length) throw new Error('考试至少需要保留一门科目')
    const seen = new Set<string>()
    for (const s of subjects) {
      if (!this.state.subjects.some((sub) => sub.id === s.subjectId)) throw new Error('包含未知科目')
      if (seen.has(s.subjectId)) throw new Error('考试科目不能重复')
      seen.add(s.subjectId)
      if (!Number.isFinite(s.fullScore) || s.fullScore <= 0) throw new Error('科目满分必须大于 0')
    }
    const existing = this.state.examSubjects.filter((es) => es.examId === examId)
    // 先校验移除与降分
    for (const old of existing) {
      const next = subjects.find((s) => s.subjectId === old.subjectId)
      if (!next) {
        const hasScores = this.state.scores.some((s) => s.examId === examId && s.subjectId === old.subjectId)
        if (hasScores) {
          const subjName = this.state.subjects.find((s) => s.id === old.subjectId)?.name ?? '该科目'
          throw new Error(`“${subjName}”已有成绩，不能直接移除；请先清理该科成绩`)
        }
      } else if (next.fullScore < old.fullScore) {
        const over = this.state.scores.filter(
          (s) =>
            s.examId === examId &&
            s.subjectId === old.subjectId &&
            s.status === 'normal' &&
            s.score != null &&
            s.score > next.fullScore + 1e-9
        )
        if (over.length) {
          const subjName = this.state.subjects.find((s) => s.id === old.subjectId)?.name ?? '该科目'
          throw new Error(`“${subjName}”已有 ${over.length} 条成绩超过新的满分 ${next.fullScore}，请先修正成绩`)
        }
      }
    }
    // 应用变更
    this.state.examSubjects = this.state.examSubjects.filter((es) => {
      if (es.examId !== examId) return true
      return subjects.some((s) => s.subjectId === es.subjectId)
    })
    subjects.forEach((s, idx) => {
      const row = this.state.examSubjects.find((es) => es.examId === examId && es.subjectId === s.subjectId)
      if (row) {
        row.fullScore = s.fullScore
        row.sortOrder = idx + 1
      } else {
        this.state.examSubjects.push({
          id: newId('es'),
          examId,
          subjectId: s.subjectId,
          fullScore: s.fullScore,
          sortOrder: idx + 1
        })
      }
    })
    exam.updatedAt = nowIso()
  }

  archiveExam(id: string): void {
    const exam = this.requireExam(id)
    exam.isArchived = true
    exam.updatedAt = nowIso()
    if (this.state.config.defaultExamId === id) {
      const next = this.state.exams
        .filter((e) => e.classId === exam.classId && !e.isArchived)
        .sort((a, b) => (a.examDate < b.examDate ? 1 : -1))[0]
      this.state.config.defaultExamId = next?.id ?? null
    }
  }

  deleteExam(id: string): void {
    const exam = this.requireExam(id)
    this.state.exams = this.state.exams.filter((e) => e.id !== id)
    this.state.examSubjects = this.state.examSubjects.filter((es) => es.examId !== id)
    this.state.scores = this.state.scores.filter((s) => s.examId !== id)
    this.state.importBatches = this.state.importBatches.filter((b) => b.examId !== id)
    this.state.reports = this.state.reports.filter((r) => r.examId !== id)
    if (this.state.config.defaultExamId === id) {
      const next = this.state.exams
        .filter((e) => e.classId === exam.classId && !e.isArchived)
        .sort((a, b) => (a.examDate < b.examDate ? 1 : -1))[0]
      this.state.config.defaultExamId = next?.id ?? null
    }
  }

  setDefaultExam(id: string): void {
    const exam = this.requireExam(id)
    this.state.config.defaultExamId = exam.id
  }

  /* ----------------------------- 成绩 ----------------------------- */

  updateScoreCell(
    examId: string,
    subjectId: string,
    studentId: string,
    input: { status: string; score: number | null; note?: string | null }
  ): void {
    const exam = this.requireExam(examId)
    const student = this.requireStudent(studentId)
    if (student.classId !== exam.classId) throw new Error('学生不属于该考试所在班级')
    const es = this.state.examSubjects.find((x) => x.examId === examId && x.subjectId === subjectId)
    if (!es) throw new Error('该科目不在本次考试中')
    const status = input.status
    if (!['normal', 'absent', 'exempt', 'missing'].includes(status)) throw new Error('无效的成绩状态')
    let score: number | null = null
    if (status === 'normal') {
      if (input.score == null || !Number.isFinite(input.score)) throw new Error('请输入有效分数')
      if (input.score < 0 || input.score > es.fullScore + 1e-9) {
        throw new Error(`分数需在 0–${es.fullScore} 之间`)
      }
      score = Math.round(input.score * 100) / 100
    }
    const existing = this.state.scores.find(
      (s) => s.examId === examId && s.subjectId === subjectId && s.studentId === studentId
    )
    const ts = nowIso()
    if (existing) {
      existing.status = status as any
      existing.score = score
      existing.note = input.note ?? null
      existing.updatedAt = ts
    } else {
      this.state.scores.push({
        id: newId('sc'),
        examId,
        subjectId,
        studentId,
        score,
        status: status as any,
        note: input.note ?? null,
        updatedAt: ts
      })
    }
  }

  getGradeSheet(examId: string): GradeSheet {
    const exam = this.requireExam(examId)
    const classRoom = this.requireClass(exam.classId)
    const subjects = getExamSubjects(this.state, examId)
    const students = this.state.students
      .filter((s) => s.classId === exam.classId)
      .slice()
      .sort((a, b) => a.studentNo.localeCompare(b.studentNo, 'zh-CN', { numeric: true }))
    const scores: GradeSheet['scores'] = {}
    for (const st of students) scores[st.id] = {}
    for (const sc of this.state.scores) {
      if (sc.examId !== examId) continue
      if (!scores[sc.studentId]) scores[sc.studentId] = {}
      scores[sc.studentId][sc.subjectId] = { status: sc.status, score: sc.score, note: sc.note }
    }
    const stats = computeClassStats(this.state, examId)
    return { exam, classRoom, subjects, students, scores, stats }
  }

  /* ----------------------------- 导入 ----------------------------- */

  detectImportMapping(headers: string[], examId: string): ImportMapping {
    const examSubjects = getExamSubjects(this.state, examId)
    return detectMapping(headers, examSubjects)
  }

  validateImport(input: ImportValidateInput): ImportValidationResult {
    return validateImportData(this.state, input)
  }

  commitImport(input: ImportCommitInput): ImportCommitResult {
    const exam = this.requireExam(input.examId)
    this.requireClass(input.classId)
    if (exam.classId !== input.classId) throw new Error('考试与班级不匹配')
    const examSubjects = getExamSubjects(this.state, input.examId)
    if (!examSubjects.length) throw new Error('本次考试尚未配置科目')

    // 1) 校验满分调整是否合法
    for (const es of examSubjects) {
      const newFull = input.fullScores[es.subjectId] ?? es.fullScore
      if (!Number.isFinite(newFull) || newFull <= 0) throw new Error(`“${es.subjectName}”满分必须大于 0`)
      if (newFull < es.fullScore) {
        const over = this.state.scores.filter(
          (s) =>
            s.examId === input.examId &&
            s.subjectId === es.subjectId &&
            s.status === 'normal' &&
            s.score != null &&
            s.score > newFull + 1e-9
        )
        if (over.length) {
          throw new Error(`“${es.subjectName}”已有 ${over.length} 条成绩超过新的满分 ${newFull}，请先修正成绩`)
        }
      }
    }

    // 2) 预览校验
    const validation = validateImportData(this.state, input)
    if (validation.errorRows > 0 && !input.ignoreErrors) {
      throw new Error(`仍有 ${validation.errorRows} 行错误需要修正，或显式勾选“忽略错误行，仅导入其余有效行”`)
    }
    if (validation.newStudents > 0 && !input.confirmNewStudents) {
      throw new Error(`本次将新增 ${validation.newStudents} 名学生，请先确认新增学生`)
    }

    // 3) 应用满分调整
    for (const es of examSubjects) {
      const newFull = input.fullScores[es.subjectId] ?? es.fullScore
      es.fullScore = newFull
    }

    const rowsToImport = validation.rows.filter((r) => (input.ignoreErrors ? r.errors.length === 0 : true))
    const ts = nowIso()
    const undo: UndoSnapshot = { scores: [], createdStudentIds: [] }
    const snapshotted = new Set<string>()
    const existingScoreIndex = new Map<string, { id: string; score: number | null; status: string; note: string | null }>()
    for (const sc of this.state.scores) {
      if (sc.examId !== input.examId) continue
      existingScoreIndex.set(`${sc.studentId}|${sc.subjectId}`, {
        id: sc.id,
        score: sc.score,
        status: sc.status,
        note: sc.note
      })
    }

    let newStudents = 0
    let importedRows = 0
    let updatedScores = 0
    let newScores = 0
    let absentCount = 0
    let exemptCount = 0
    let missingCount = 0

    for (const row of rowsToImport) {
      let student = this.state.students.find((s) => s.classId === input.classId && s.studentNo === row.no)
      if (!student) {
        student = {
          id: newId('stu'),
          classId: input.classId,
          studentNo: row.no,
          name: row.name,
          gender: null,
          status: 'active',
          isTalkative: false,
          createdAt: ts,
          updatedAt: ts
        }
        this.state.students.push(student)
        undo.createdStudentIds.push(student.id)
        newStudents++
      }

      for (const es of examSubjects) {
        const cell = row.cells[es.subjectId]
        if (!cell || cell.status === 'error') continue
        const key = `${student.id}|${es.subjectId}`
        if (!snapshotted.has(key)) {
          snapshotted.add(key)
          const prev = existingScoreIndex.get(key)
          undo.scores.push({
            examId: input.examId,
            subjectId: es.subjectId,
            studentId: student.id,
            previous: prev ? { score: prev.score, status: prev.status, note: prev.note } : null
          })
        }
        const prev = existingScoreIndex.get(key)
        const status = cell.status
        const score = status === 'normal' ? cell.score : null
        if (prev) {
          const target = this.state.scores.find((s) => s.id === prev.id)
          if (target) {
            target.status = status
            target.score = score
            target.note = null
            target.updatedAt = ts
          }
          updatedScores++
        } else {
          const created = {
            id: newId('sc'),
            examId: input.examId,
            subjectId: es.subjectId,
            studentId: student.id,
            score,
            status,
            note: null,
            updatedAt: ts
          }
          this.state.scores.push(created)
          existingScoreIndex.set(key, { ...created })
          newScores++
        }
        if (status === 'absent') absentCount++
        else if (status === 'exempt') exemptCount++
        else if (status === 'missing') missingCount++
      }
      importedRows++
    }

    const summary: ImportSummary = {
      totalRows: validation.total,
      importedRows,
      skippedRows: input.ignoreErrors ? validation.errorRows : 0,
      newStudents,
      updatedScores,
      newScores,
      absentCount,
      exemptCount,
      missingCount,
      errorList: validation.issues
    }

    const batch: ImportBatch = {
      id: newId('imp'),
      classId: input.classId,
      examId: input.examId,
      sourceType: input.sourceType,
      fileName: input.fileName || '未命名成绩表',
      mappingJson: JSON.stringify({ headerRow: input.headerRow, mapping: input.mapping, fullScores: input.fullScores }),
      summaryJson: JSON.stringify(summary),
      undoSnapshotJson: JSON.stringify(undo),
      status: 'committed',
      createdAt: ts
    }
    this.state.importBatches.push(batch)
    return { batchId: batch.id, summary }
  }

  listImportBatches(classId: string): ImportBatchView[] {
    const batches = this.state.importBatches
      .filter((b) => b.classId === classId)
      .slice()
      .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))
    return batches.map((b) => {
      const latestForExam = batches.find((x) => x.examId === b.examId && x.status === 'committed')
      const exam = this.state.exams.find((e) => e.id === b.examId)
      return {
        id: b.id,
        examId: b.examId,
        examName: exam?.name ?? '已删除考试',
        sourceType: b.sourceType,
        fileName: b.fileName,
        status: b.status,
        createdAt: b.createdAt,
        summary: safeJsonParse<ImportSummary | null>(b.summaryJson, null),
        canUndo: b.status === 'committed' && latestForExam?.id === b.id
      }
    })
  }

  undoImport(batchId: string): ImportSummary {
    const batch = this.state.importBatches.find((b) => b.id === batchId)
    if (!batch) throw new Error('导入批次不存在')
    if (batch.status !== 'committed') throw new Error('该导入批次已撤销')
    const latest = this.state.importBatches
      .filter((b) => b.examId === batch.examId && b.classId === batch.classId && b.status === 'committed')
      .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))[0]
    if (!latest || latest.id !== batch.id) throw new Error('只能撤销最近一次导入')

    const undo = safeJsonParse<UndoSnapshot>(batch.undoSnapshotJson, { scores: [], createdStudentIds: [] })
    const ts = nowIso()
    for (const entry of undo.scores) {
      const idx = this.state.scores.findIndex(
        (s) =>
          s.examId === entry.examId && s.subjectId === entry.subjectId && s.studentId === entry.studentId
      )
      if (entry.previous) {
        if (idx >= 0) {
          this.state.scores[idx] = {
            ...this.state.scores[idx],
            score: entry.previous.score,
            status: entry.previous.status as any,
            note: entry.previous.note,
            updatedAt: ts
          }
        } else {
          this.state.scores.push({
            id: newId('sc'),
            examId: entry.examId,
            subjectId: entry.subjectId,
            studentId: entry.studentId,
            score: entry.previous.score,
            status: entry.previous.status as any,
            note: entry.previous.note,
            updatedAt: ts
          })
        }
      } else if (idx >= 0) {
        this.state.scores.splice(idx, 1)
      }
    }

    for (const sid of undo.createdStudentIds) {
      const hasScores = this.state.scores.some((s) => s.studentId === sid)
      const hasReports = this.state.reports.some((r) => r.studentId === sid)
      const hasSeat = this.state.seats.some((s) => s.studentId === sid)
      if (!hasScores && !hasReports && !hasSeat) {
        this.state.students = this.state.students.filter((s) => s.id !== sid)
      }
    }

    batch.status = 'undone'
    return safeJsonParse<ImportSummary>(batch.summaryJson, {
      totalRows: 0,
      importedRows: 0,
      skippedRows: 0,
      newStudents: 0,
      updatedScores: 0,
      newScores: 0,
      absentCount: 0,
      exemptCount: 0,
      missingCount: 0,
      errorList: []
    })
  }

  /* ----------------------------- 报告 ----------------------------- */

  toReportDetail(report: Report): ReportDetail {
    const content = safeJsonParse<ReportContent>(report.contentJson, {} as ReportContent)
    const metrics = safeJsonParse<ReportDetail['metrics']>(report.metricsSnapshotJson, {} as ReportDetail['metrics'])
    const template = safeJsonParse<ReportDetail['template']>(report.templateSnapshotJson, getTemplate(report.templateKey))
    const modelInfo = safeJsonParse<ModelInfo>(report.modelInfoJson, {
      providerType: 'none',
      modelName: '本地计算',
      anonymized: false,
      generatedAt: report.createdAt
    })
    const student = this.state.students.find((s) => s.id === report.studentId)
    const classRoom = this.state.classes.find((c) => c.id === report.classId)
    const exam = this.state.exams.find((e) => e.id === report.examId)
    if (!student || !classRoom || !exam) throw new Error('报告关联的学生、班级或考试已不存在')
    return { report, content, metrics, template, student, classRoom, exam, modelInfo }
  }

  getReport(reportId: string): ReportDetail {
    const report = this.state.reports.find((r) => r.id === reportId)
    if (!report) throw new Error('报告不存在')
    return this.toReportDetail(report)
  }

  listReports(examId: string): ReportListItem[] {
    const exam = this.requireExam(examId)
    const reports = this.state.reports.filter((r) => r.examId === examId)
    return reports
      .map((r) => {
        const metrics = safeJsonParse<ReportDetail['metrics'] | null>(r.metricsSnapshotJson, null)
        const student = this.state.students.find((s) => s.id === r.studentId)
        return {
          id: r.id,
          studentId: r.studentId,
          studentName: student?.name ?? metrics?.studentName ?? '未知学生',
          studentNo: student?.studentNo ?? metrics?.studentNo ?? '',
          templateKey: r.templateKey,
          mode: r.mode,
          status: r.status,
          totalRate: metrics?.student?.totalRate ?? null,
          complete: metrics?.student?.complete ?? false,
          updatedAt: r.updatedAt,
          confirmedAt: r.confirmedAt
        }
      })
      .sort((a, b) => {
        const examStudents = this.state.students.filter((s) => s.classId === exam.classId)
        const ia = examStudents.findIndex((s) => s.id === a.studentId)
        const ib = examStudents.findIndex((s) => s.id === b.studentId)
        return ia - ib
      })
  }

  generateDataReports(input: {
    classId: string
    examId: string
    studentIds: string[]
    templateKey: TemplateKey
  }): ReportDetail[] {
    const exam = this.requireExam(input.examId)
    if (exam.classId !== input.classId) throw new Error('考试与班级不匹配')
    const template = getTemplate(input.templateKey)
    const rulesSnapshotText = buildRulesSnapshotText(this.state.rules, this.state.rulesMarkdown)
    const ts = nowIso()
    const results: ReportDetail[] = []

    for (const studentId of input.studentIds) {
      const student = this.requireStudent(studentId)
      if (student.classId !== input.classId) throw new Error('学生不属于当前班级')
      const existing = this.state.reports.find((r) => r.examId === input.examId && r.studentId === studentId)
      if (existing && existing.status === 'confirmed') {
        // 已确认的报告不自动覆盖
        results.push(this.toReportDetail(existing))
        continue
      }
      let preservedNote = ''
      if (existing) {
        const oldContent = safeJsonParse<ReportContent | null>(existing.contentJson, null)
        if (oldContent) {
          if (oldContent.teacherNote && oldContent.teacherNote.trim()) preservedNote = oldContent.teacherNote
          else if (oldContent.sections?.teacher?.editedByTeacher && oldContent.sections.teacher.body) {
            preservedNote = oldContent.sections.teacher.body
          }
        }
      }
      const metrics = buildMetricsSnapshot(this.state, input.examId, studentId)
      const content = buildDataReportContent(metrics, input.templateKey, preservedNote)
      const modelInfo: ModelInfo = {
        providerType: 'none',
        modelName: '本地计算',
        anonymized: false,
        generatedAt: ts
      }
      if (existing) {
        existing.templateKey = input.templateKey
        existing.templateSnapshotJson = JSON.stringify(template)
        existing.rulesSnapshotText = rulesSnapshotText
        existing.metricsSnapshotJson = JSON.stringify(metrics)
        existing.contentJson = JSON.stringify(content)
        existing.mode = 'data_only'
        existing.status = 'draft'
        existing.modelInfoJson = JSON.stringify(modelInfo)
        existing.updatedAt = ts
        existing.confirmedAt = null
        results.push(this.toReportDetail(existing))
      } else {
        const report: Report = {
          id: newId('rep'),
          classId: input.classId,
          examId: input.examId,
          studentId,
          templateKey: input.templateKey,
          templateSnapshotJson: JSON.stringify(template),
          rulesSnapshotText,
          metricsSnapshotJson: JSON.stringify(metrics),
          contentJson: JSON.stringify(content),
          mode: 'data_only',
          status: 'draft',
          modelInfoJson: JSON.stringify(modelInfo),
          createdAt: ts,
          updatedAt: ts,
          confirmedAt: null
        }
        this.state.reports.push(report)
        results.push(this.toReportDetail(report))
      }
    }
    return results
  }

  prepareAIRequest(
    reportId: string,
    modelId: string,
    anonymize: boolean,
    sectionKey?: ReportSectionKey
  ): AIRequestPlan {
    const detail = this.getReport(reportId)
    if (detail.report.status === 'confirmed') throw new Error('报告已确认锁定，请先解锁后再使用 AI 补充')
    const model = this.state.models.find((m) => m.id === modelId)
    if (!model) throw new Error('模型服务不存在，请先在设置中配置模型')
    const metrics = detail.metrics
    const rules = metrics.rules ?? this.state.rules
    const teacherNote = detail.content.teacherNote || detail.content.sections?.teacher?.body || ''
    let payload
    if (sectionKey) {
      let existingText = ''
      if (sectionKey === 'overall') existingText = detail.content.sections.overall.aiNarrative || detail.content.sections.overall.body
      else if (sectionKey === 'subjects') existingText = detail.content.sections.subjects.aiNarrative || detail.content.sections.subjects.body
      else if (sectionKey === 'trend') existingText = detail.content.sections.trend.aiNarrative || detail.content.sections.trend.body
      else if (sectionKey === 'causes') {
        existingText = detail.content.sections.causes.hypotheses
          .map((h) => `${h.title}：${h.body}`)
          .join('\n')
      } else if (sectionKey === 'teacher') {
        existingText = [
          ...(detail.content.sections.teacher.aiNextSteps ?? []),
          detail.content.sections.teacher.body
        ]
          .filter(Boolean)
          .join('\n')
      }
      payload = buildSectionRewritePayload(metrics, detail.report.templateKey, teacherNote, rules, sectionKey, existingText)
    } else {
      payload = buildAIRequestPayload(metrics, detail.report.templateKey, teacherNote, rules)
    }

    let request = payload
    let restoreMap: Record<string, string> = {}
    if (anonymize) {
      const classStudents = this.state.students.filter((s) => s.classId === detail.report.classId)
      const anonymizer = createAnonymizer({
        students: classStudents.map((s) => ({ name: s.name, studentNo: s.studentNo })),
        className: detail.classRoom.name,
        schoolName: this.state.config.schoolName
      })
      const merged: Record<string, string> = {}
      const messages = payload.messages.map((m) => {
        const res = anonymizer.anonymize(m.content)
        Object.assign(merged, res.restoreMap)
        return { ...m, content: res.text }
      })
      // 再次校验合并后的全部消息，确保任何一条都不含真实姓名
      const joined = messages.map((m) => m.content).join('\n')
      anonymizer.verify(joined)
      request = { ...payload, messages }
      restoreMap = merged
    }

    return {
      request,
      anonymized: anonymize,
      restoreMap,
      meta: {
        providerType: model.type,
        modelName: model.model,
        reportId,
        anonymized: anonymize,
        section: sectionKey
      }
    }
  }

  applyAIResult(
    reportId: string,
    rawText: string,
    meta: AIRequestPlan['meta'],
    restoreMap: Record<string, string>,
    sectionKey?: ReportSectionKey
  ): ReportDetail {
    const report = this.state.reports.find((r) => r.id === reportId)
    if (!report) throw new Error('报告不存在')
    if (report.status === 'confirmed') throw new Error('报告已确认锁定，请先解锁后再使用 AI 补充')
    const detail = this.toReportDetail(report)
    const rules = detail.metrics.rules ?? this.state.rules

    let result: AIStructuredResult = parseAIResponse(rawText)
    result = restoreStructuredResult(result, restoreMap)

    const forbidden = findForbiddenPhrases(result, rules)
    if (forbidden.length) {
      throw new Error('AI 返回内容包含规则禁止的表述（如诊断或家庭背景推测），已中止应用；请重试或调整规则。')
    }

    if (sectionKey) {
      const hasTarget =
        (sectionKey === 'overall' && result.overallNarrative) ||
        (sectionKey === 'subjects' && result.subjectNarrative) ||
        (sectionKey === 'trend' && result.trendNarrative) ||
        (sectionKey === 'causes' && result.hypotheses && result.hypotheses.length > 0) ||
        (sectionKey === 'teacher' && result.nextSteps && result.nextSteps.length > 0)
      if (!hasTarget) throw new Error('模型未返回该分节的有效内容，请重试')
    } else if (!result.hypotheses || result.hypotheses.length === 0) {
      throw new Error('模型未返回有效的成因假设，请重试')
    }

    const nextContent = applyAIResultToContent(detail.content, result, sectionKey)
    nextContent.sections.causes.disclaimer = AI_DISCLAIMER
    nextContent.sections.causes.body = '以下为 AI 基于学业数据与教师备注提出的可验证假设，需教师核实后使用。'
    const ts = nowIso()
    const modelInfo: ModelInfo = {
      providerType: meta.providerType,
      modelName: meta.modelName,
      anonymized: meta.anonymized,
      generatedAt: ts
    }
    report.contentJson = JSON.stringify(nextContent)
    report.mode = 'ai'
    report.modelInfoJson = JSON.stringify(modelInfo)
    report.updatedAt = ts
    return this.toReportDetail(report)
  }

  updateReport(reportId: string, input: { content?: ReportContent; templateKey?: TemplateKey }): ReportDetail {
    const report = this.state.reports.find((r) => r.id === reportId)
    if (!report) throw new Error('报告不存在')
    if (report.status === 'confirmed') throw new Error('报告已确认锁定，请先解锁修改')
    if (input.content) {
      const content = deepClone(input.content)
      if (!content.teacherNote && content.sections?.teacher?.body) {
        content.teacherNote = content.sections.teacher.body
      }
      report.contentJson = JSON.stringify(content)
    }
    if (input.templateKey) {
      const template = getTemplate(input.templateKey)
      report.templateKey = input.templateKey
      report.templateSnapshotJson = JSON.stringify(template)
    }
    report.updatedAt = nowIso()
    return this.toReportDetail(report)
  }

  confirmReport(reportId: string): ReportDetail {
    const report = this.state.reports.find((r) => r.id === reportId)
    if (!report) throw new Error('报告不存在')
    if (report.status !== 'confirmed') {
      report.status = 'confirmed'
      report.confirmedAt = nowIso()
      report.updatedAt = nowIso()
    }
    return this.toReportDetail(report)
  }

  unlockReport(reportId: string): ReportDetail {
    const report = this.state.reports.find((r) => r.id === reportId)
    if (!report) throw new Error('报告不存在')
    report.status = 'draft'
    report.confirmedAt = null
    report.updatedAt = nowIso()
    return this.toReportDetail(report)
  }

  deleteReport(reportId: string): void {
    this.state.reports = this.state.reports.filter((r) => r.id !== reportId)
  }

  getAnonymizedPreview(reportId: string, anonymize: boolean): string {
    const detail = this.getReport(reportId)
    const teacherNote = detail.content.teacherNote || detail.content.sections?.teacher?.body || ''
    const preview = getAnonymizedDataPreview(detail.metrics, detail.report.templateKey, teacherNote)
    if (!anonymize) return preview
    const classStudents = this.state.students.filter((s) => s.classId === detail.report.classId)
    const anonymizer = createAnonymizer({
      students: classStudents.map((s) => ({ name: s.name, studentNo: s.studentNo })),
      className: detail.classRoom.name,
      schoolName: this.state.config.schoolName
    })
    return anonymizer.anonymize(preview).text
  }

  /* ----------------------------- 模型配置 ----------------------------- */

  saveModelConfig(input: ModelSaveInput, hasApiKey: boolean): ModelConfig {
    const name = String(input.name ?? '').trim()
    const baseUrl = String(input.baseUrl ?? '').trim().replace(/\/+$/, '')
    const model = String(input.model ?? '').trim()
    if (!name) throw new Error('请填写模型服务名称')
    if (!model) throw new Error('请填写模型名称')
    if (!/^https?:\/\//i.test(baseUrl)) throw new Error('Base URL 需以 http:// 或 https:// 开头')
    if (!Number.isFinite(input.contextLimit) || input.contextLimit < 512 || input.contextLimit > 2_000_000) {
      throw new Error('上下文上限需在 512–2000000 之间')
    }
    if (input.type !== 'openai' && input.type !== 'ollama') throw new Error('不支持的模型服务类型')
    const ts = nowIso()
    let config: ModelConfig
    const existing = input.id ? this.state.models.find((m) => m.id === input.id) : undefined
    if (existing) {
      existing.name = name
      existing.type = input.type
      existing.baseUrl = baseUrl
      existing.model = model
      existing.contextLimit = input.contextLimit
      existing.anonymize = input.anonymize
      existing.hasApiKey = hasApiKey
      existing.updatedAt = ts
      config = existing
    } else {
      config = {
        id:
          input.id === ZHIPU_DEFAULT_MODEL_ID || input.id === DOUBAO_DEFAULT_MODEL_ID ? input.id : newId('model'),
        name,
        type: input.type,
        baseUrl,
        model,
        contextLimit: input.contextLimit,
        anonymize: input.anonymize,
        isDefault: false,
        hasApiKey,
        createdAt: ts,
        updatedAt: ts
      }
      this.state.models.push(config)
    }
    if (input.isDefault || this.state.models.length === 1 || !this.state.models.some((m) => m.isDefault)) {
      this.setDefaultModel(config.id)
    }
    return config
  }

  deleteModel(id: string): void {
    const model = this.state.models.find((m) => m.id === id)
    if (!model) return
    this.state.models = this.state.models.filter((m) => m.id !== id)
    if (this.state.models.length === 0) {
      this.state.models.push(makeZhipuDefaultModel(nowIso()))
      return
    }
    if (model.isDefault) {
      this.setDefaultModel(this.state.models[0].id)
    }
  }

  setDefaultModel(id: string): void {
    if (!this.state.models.some((m) => m.id === id)) throw new Error('模型服务不存在')
    for (const m of this.state.models) {
      m.isDefault = m.id === id
      m.updatedAt = nowIso()
    }
  }

  /* ----------------------------- 规则 ----------------------------- */

  saveRules(rules: RulesConfig, rulesMarkdown: string): void {
    if (!Number.isFinite(rules.passRate) || rules.passRate <= 0 || rules.passRate >= 1) throw new Error('及格阈值需在 0–100% 之间')
    if (!Number.isFinite(rules.excellentRate) || rules.excellentRate <= 0 || rules.excellentRate > 1) throw new Error('优秀阈值需在 0–100% 之间')
    if (rules.passRate > rules.excellentRate) throw new Error('及格阈值不能高于优秀阈值')
    if (!Number.isFinite(rules.strengthThreshold) || rules.strengthThreshold < 1 || rules.strengthThreshold > 50) {
      throw new Error('相对强弱阈值需在 1–50 个百分点之间')
    }
    if (!['concise', 'warm', 'formal'].includes(rules.tone)) throw new Error('无效的语气设置')
    this.state.rules = {
      ...rules,
      forbiddenPhrases: (rules.forbiddenPhrases ?? []).map((p) => String(p).trim()).filter(Boolean)
    }
    this.state.rulesMarkdown = String(rulesMarkdown ?? '')
  }

  resetRules(): void {
    this.state.rules = { ...DEFAULT_RULES, forbiddenPhrases: [...DEFAULT_RULES.forbiddenPhrases] }
    this.state.rulesMarkdown = DEFAULT_RULES_MARKDOWN
  }

  getTemplates() {
    return TEMPLATES
  }

  /* ----------------------------- 座位 ----------------------------- */

  createPlan(
    classId: string,
    input: { name: string; rows: number; cols: number; layout: SeatingLayout }
  ): SeatingPlanDetail {
    this.requireClass(classId)
    const name = String(input.name ?? '').trim()
    if (!name) throw new Error('请填写方案名称')
    const layout = normalizeLayout(input.rows, input.cols, input.layout)
    const ts = nowIso()
    const hasActive = this.state.seatingPlans.some((p) => p.classId === classId && p.isActive)
    const plan: SeatingPlan = {
      id: newId('plan'),
      classId,
      name,
      rows: input.rows,
      cols: input.cols,
      layout,
      isActive: !hasActive,
      createdAt: ts,
      updatedAt: ts
    }
    this.state.seatingPlans.push(plan)
    this.state.seats.push(...makeSeats(plan.id, plan.rows, plan.cols, plan.layout))
    return this.getPlanDetail(plan.id)
  }

  copyPlan(planId: string, name: string): SeatingPlanDetail {
    const source = this.requirePlan(planId)
    const trimmed = String(name ?? '').trim()
    if (!trimmed) throw new Error('请填写新方案名称')
    const ts = nowIso()
    const plan: SeatingPlan = {
      id: newId('plan'),
      classId: source.classId,
      name: trimmed,
      rows: source.rows,
      cols: source.cols,
      layout: { ...source.layout, aisles: [...source.layout.aisles], disabled: [...source.layout.disabled] },
      isActive: false,
      createdAt: ts,
      updatedAt: ts
    }
    this.state.seatingPlans.push(plan)
    const sourceSeats = this.state.seats.filter((s) => s.planId === planId)
    const copied = makeSeats(plan.id, plan.rows, plan.cols, plan.layout, sourceSeats).map((s) => ({
      ...s,
      id: newId('seat')
    }))
    this.state.seats.push(...copied)
    return this.getPlanDetail(plan.id)
  }

  renamePlan(planId: string, name: string): void {
    const plan = this.requirePlan(planId)
    const trimmed = String(name ?? '').trim()
    if (!trimmed) throw new Error('方案名称不能为空')
    plan.name = trimmed
    plan.updatedAt = nowIso()
  }

  deletePlan(planId: string): void {
    const plan = this.requirePlan(planId)
    this.state.seatingPlans = this.state.seatingPlans.filter((p) => p.id !== planId)
    this.state.seats = this.state.seats.filter((s) => s.planId !== planId)
    if (plan.isActive) {
      const next = this.state.seatingPlans.find((p) => p.classId === plan.classId)
      if (next) next.isActive = true
    }
  }

  setActivePlan(planId: string): void {
    const plan = this.requirePlan(planId)
    for (const p of this.state.seatingPlans) {
      if (p.classId === plan.classId) p.isActive = p.id === planId
    }
  }

  updateLayout(planId: string, input: { rows: number; cols: number; layout: SeatingLayout }): SeatingPlanDetail {
    const plan = this.requirePlan(planId)
    const layout = normalizeLayout(input.rows, input.cols, input.layout)
    const existing = this.state.seats.filter((s) => s.planId === planId)
    const nextSeats = makeSeats(plan.id, input.rows, input.cols, layout, existing)
    plan.rows = input.rows
    plan.cols = input.cols
    plan.layout = layout
    plan.updatedAt = nowIso()
    this.state.seats = [...this.state.seats.filter((s) => s.planId !== planId), ...nextSeats]
    return this.getPlanDetail(planId)
  }

  saveSeats(planId: string, seats: Seat[]): SeatingPlanDetail {
    const plan = this.requirePlan(planId)
    const classStudents = this.state.students.filter((s) => s.classId === plan.classId)
    validateSeats(plan, seats, classStudents)
    const ts = nowIso()
    const normalized = seats.map((s) => ({
      ...s,
      planId,
      seatCode: seatCode(s.rowNo, s.colNo),
      updatedAt: ts
    }))
    this.state.seats = [...this.state.seats.filter((s) => s.planId !== planId), ...normalized]
    plan.updatedAt = ts
    return this.getPlanDetail(planId)
  }

  randomFillPlan(planId: string): SeatingPlanDetail {
    const detail = this.getPlanDetail(planId)
    const nextSeats = randomAssignSeats(detail.seats, detail.students, {
      aisles: detail.plan.layout.aisles
    })
    return this.saveSeats(planId, nextSeats)
  }

  getPlanDetail(planId: string): SeatingPlanDetail {
    const plan = this.requirePlan(planId)
    const seats = this.state.seats
      .filter((s) => s.planId === planId)
      .slice()
      .sort((a, b) => a.rowNo - b.rowNo || a.colNo - b.colNo)
    const students = this.state.students
      .filter((s) => s.classId === plan.classId)
      .slice()
      .sort((a, b) => a.studentNo.localeCompare(b.studentNo, 'zh-CN', { numeric: true }))
    const seated = new Set(seats.map((s) => s.studentId).filter(Boolean) as string[])
    const unassignedStudentIds = students.filter((s) => s.status === 'active' && !seated.has(s.id)).map((s) => s.id)
    return { plan, seats, students, unassignedStudentIds }
  }

  /* ----------------------------- 其他 ----------------------------- */

  loadSampleData(): { classId: string; examId: string } {
    if (this.state.classes.length > 0) {
      throw new Error('当前工作台已有班级数据，示例数据仅可在空工作台载入')
    }
    this.state = normalizeState(buildSampleState())
    return { classId: 'cls_sample', examId: 'exam_3' }
  }

  resetAllData(): void {
    this.state = createInitialState()
  }

  getStudentMetrics(examId: string, studentId: string): StudentMetrics {
    return computeStudentMetrics(this.state, examId, studentId)
  }

  /* ----------------------------- 内部查找 ----------------------------- */

  private requireClass(id: string): ClassRoom {
    const cls = this.state.classes.find((c) => c.id === id)
    if (!cls) throw new Error('班级不存在')
    return cls
  }

  private requireStudent(id: string): Student {
    const st = this.state.students.find((s) => s.id === id)
    if (!st) throw new Error('学生不存在')
    return st
  }

  private requireExam(id: string): Exam {
    const exam = this.state.exams.find((e) => e.id === id)
    if (!exam) throw new Error('考试不存在')
    return exam
  }

  private requirePlan(id: string): SeatingPlan {
    const plan = this.state.seatingPlans.find((p) => p.id === id)
    if (!plan) throw new Error('座位方案不存在')
    return plan
  }
}

function restoreText(text: string, restoreMap: Record<string, string>): string {
  let out = text
  const entries = Object.entries(restoreMap).sort((a, b) => b[0].length - a[0].length)
  for (const [code, original] of entries) {
    out = out.split(code).join(original)
  }
  return out
}

export function restoreStructuredResult(
  result: AIStructuredResult,
  restoreMap: Record<string, string>
): AIStructuredResult {
  if (!restoreMap || !Object.keys(restoreMap).length) return result
  return {
    overallNarrative: result.overallNarrative ? restoreText(result.overallNarrative, restoreMap) : undefined,
    subjectNarrative: result.subjectNarrative ? restoreText(result.subjectNarrative, restoreMap) : undefined,
    trendNarrative: result.trendNarrative ? restoreText(result.trendNarrative, restoreMap) : undefined,
    hypotheses: result.hypotheses?.map((h) => ({
      title: restoreText(h.title, restoreMap),
      body: restoreText(h.body, restoreMap),
      evidence: h.evidence.map((e) => restoreText(e, restoreMap))
    })),
    nextSteps: result.nextSteps?.map((s) => restoreText(s, restoreMap))
  }
}

export function buildBootstrap(state: WorkbenchState, security: SecurityInfo, warnings: string[]): BootstrapData {
  return { state, security, warnings }
}

export { AnonymizationError }
