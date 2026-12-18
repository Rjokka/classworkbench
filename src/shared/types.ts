/**
 * ClassWorkbench 共享类型定义。
 * 主进程、渲染进程与在线体验版共用同一套数据结构与口径。
 */

export type Id = string
export type ISODate = string

export type Gender = 'male' | 'female' | 'other' | 'unknown'
export type ClassStatus = 'active' | 'archived'
export type StudentStatus = 'active' | 'inactive'
export type ScoreStatus = 'normal' | 'absent' | 'exempt' | 'missing'
export type ImportSourceType = 'xlsx' | 'csv' | 'clipboard' | 'sample'
export type TemplateKey = 'subject_teacher' | 'head_teacher'
export type ReportMode = 'data_only' | 'ai'
export type ReportStatus = 'draft' | 'confirmed'
export type ModelType = 'openai' | 'ollama'
export type ReportSectionKey = 'overall' | 'subjects' | 'trend' | 'causes' | 'teacher'
export type Tone = 'concise' | 'warm' | 'formal'

export interface ClassRoom {
  id: Id
  name: string
  stage: string
  schoolYear: string
  status: ClassStatus
  createdAt: ISODate
  updatedAt: ISODate
}

export interface Student {
  id: Id
  classId: Id
  studentNo: string
  name: string
  gender: Gender | null
  status: StudentStatus
  /** 爱讲话标记：随机分配座位时尽量与其他被标记学生拉开距离。 */
  isTalkative: boolean
  createdAt: ISODate
  updatedAt: ISODate
}

export interface Subject {
  id: Id
  name: string
  shortName: string
  sortOrder: number
  createdAt: ISODate
}

export interface Exam {
  id: Id
  classId: Id
  name: string
  examType: string
  examDate: string
  term: string
  isArchived: boolean
  createdAt: ISODate
  updatedAt: ISODate
}

export interface ExamSubject {
  id: Id
  examId: Id
  subjectId: Id
  fullScore: number
  sortOrder: number
}

export interface Score {
  id: Id
  examId: Id
  subjectId: Id
  studentId: Id
  score: number | null
  status: ScoreStatus
  note: string | null
  updatedAt: ISODate
}

export interface ImportBatch {
  id: Id
  classId: Id
  examId: Id
  sourceType: ImportSourceType
  fileName: string
  mappingJson: string
  summaryJson: string
  undoSnapshotJson: string
  status: 'committed' | 'undone'
  createdAt: ISODate
}

export interface SeatingLayout {
  /** 过道位置：在指定列号之后留出过道，例如 [4] 表示第 4 列与第 5 列之间。 */
  aisles: number[]
  /** 不可用座位，键为 "row-col"（如 "6-8"）。 */
  disabled: string[]
  /** 讲台方向，MVP 固定为前方。 */
  podium: 'front'
}

export interface SeatingPlan {
  id: Id
  classId: Id
  name: string
  rows: number
  cols: number
  layout: SeatingLayout
  isActive: boolean
  createdAt: ISODate
  updatedAt: ISODate
}

export interface Seat {
  id: Id
  planId: Id
  rowNo: number
  colNo: number
  seatCode: string
  isDisabled: boolean
  studentId: Id | null
  isLocked: boolean
  updatedAt: ISODate
}

export interface ModelConfig {
  id: Id
  name: string
  type: ModelType
  baseUrl: string
  model: string
  contextLimit: number
  /** 云端模型是否开启匿名化；默认 true，关闭需二次确认。 */
  anonymize: boolean
  isDefault: boolean
  hasApiKey: boolean
  createdAt: ISODate
  updatedAt: ISODate
}

export interface RulesConfig {
  enabled: boolean
  /** 及格阈值（占满分比例），默认 0.6。 */
  passRate: number
  /** 优秀阈值（占满分比例），默认 0.85。 */
  excellentRate: number
  /** 相对优势 / 薄弱阈值（百分点），默认 10。 */
  strengthThreshold: number
  /** 是否在报告中显示班级位次（仅内部，默认关闭）。 */
  showRank: boolean
  tone: Tone
  forbiddenPhrases: string[]
  customInstructions: string
}

export interface WindowBounds {
  width: number
  height: number
  x?: number
  y?: number
}

export interface AppConfig {
  schemaVersion: number
  onboardingCompleted: boolean
  defaultClassId: Id | null
  defaultExamId: Id | null
  schoolName: string
  windowBounds?: WindowBounds
  lastPage?: string
  /** 手动检查更新的 GitHub 仓库（工作名，正式地址 TBD）。 */
  releaseRepo: string
}

export interface WorkbenchState {
  schemaVersion: number
  config: AppConfig
  classes: ClassRoom[]
  students: Student[]
  subjects: Subject[]
  exams: Exam[]
  examSubjects: ExamSubject[]
  scores: Score[]
  importBatches: ImportBatch[]
  seatingPlans: SeatingPlan[]
  seats: Seat[]
  reports: Report[]
  models: ModelConfig[]
  rules: RulesConfig
  rulesMarkdown: string
  defaultTemplateKey: TemplateKey
}

/* ----------------------------- 统计与学情指标 ----------------------------- */

export interface SubjectClassStats {
  subjectId: Id
  subjectName: string
  shortName: string
  fullScore: number
  validCount: number
  totalCount: number
  avgScore: number | null
  avgRate: number | null
  maxScore: number | null
  minScore: number | null
  passRate: number | null
  excellentRate: number | null
}

export interface ClassStats {
  examId: Id
  classId: Id
  totalStudents: number
  completeCount: number
  incompleteCount: number
  avgTotalRate: number | null
  passThreshold: number
  excellentThreshold: number
  subjects: SubjectClassStats[]
}

export interface SubjectMetric {
  subjectId: Id
  name: string
  shortName: string
  fullScore: number
  status: ScoreStatus
  score: number | null
  rate: number | null
  classAvgScore: number | null
  classAvgRate: number | null
  /** 与班级平均得分率之差（百分点）。 */
  diffClass: number | null
  /** 与个人平均得分率之差（百分点）。 */
  diffPersonal: number | null
  /** 与上一次可比考试得分率之差（百分点）。 */
  deltaPrev: number | null
  prevRate: number | null
  isStrength: boolean
  isWeak: boolean
}

export interface TrendPoint {
  examId: Id
  label: string
  examDate: string
  rate: number | null
  complete: boolean
  commonOnly: boolean
  note?: string
}

export interface StudentMetrics {
  examId: Id
  classId: Id
  studentId: Id
  studentNo: string
  studentName: string
  subjects: SubjectMetric[]
  normalCount: number
  totalSubjectCount: number
  missingSubjects: { subjectId: Id; name: string; status: ScoreStatus }[]
  complete: boolean
  totalScore: number
  totalFull: number
  totalRate: number | null
  personalAvgRate: number | null
  classAvgRate: number | null
  classDiff: number | null
  rank: number | null
  rankTotal: number | null
  percentile: number | null
  prevRate: number | null
  totalDelta: number | null
  trend: TrendPoint[]
  trendNote: string
  strong: SubjectMetric | null
  weak: SubjectMetric | null
  dataCompleteness: string
}

export interface MetricsSnapshot {
  generatedAt: ISODate
  examId: Id
  examName: string
  examDate: string
  classId: Id
  className: string
  studentId: Id
  studentName: string
  studentNo: string
  rules: RulesConfig
  classStats: ClassStats
  student: StudentMetrics
}

/* ----------------------------- 报告 ----------------------------- */

export interface TemplateSnapshot {
  key: TemplateKey
  name: string
  audience: string
  description: string
  showRankDefault: boolean
  toneHint: string
  sections: { key: ReportSectionKey; title: string; hint: string }[]
}

export interface ReportHypothesis {
  id: string
  title: string
  body: string
  evidence: string[]
  aiGenerated: boolean
}

export interface NarrativeSection {
  body: string
  evidence: string[]
  aiGenerated: boolean
  aiNarrative?: string
  editedByTeacher?: boolean
}

export interface CausesSection {
  body: string
  hypotheses: ReportHypothesis[]
  disclaimer: string
  aiGenerated: boolean
  editedByTeacher?: boolean
}

export interface TeacherSection {
  body: string
  aiNextSteps: string[]
  aiGenerated: boolean
  editedByTeacher?: boolean
}

export interface ReportContent {
  sections: {
    overall: NarrativeSection
    subjects: NarrativeSection
    trend: NarrativeSection
    causes: CausesSection
    teacher: TeacherSection
  }
  teacherNote: string
  aiWarnings?: string[]
}

export interface ModelInfo {
  providerType: ModelType | 'none'
  modelName: string
  anonymized: boolean
  generatedAt: ISODate
}

export interface Report {
  id: Id
  classId: Id
  examId: Id
  studentId: Id
  templateKey: TemplateKey
  templateSnapshotJson: string
  rulesSnapshotText: string
  metricsSnapshotJson: string
  contentJson: string
  mode: ReportMode
  status: ReportStatus
  modelInfoJson: string
  createdAt: ISODate
  updatedAt: ISODate
  confirmedAt: ISODate | null
}

/* ----------------------------- 导入 ----------------------------- */

export interface ParsedSheet {
  name: string
  rows: string[][]
}

export interface ParsedWorkbook {
  fileName: string
  sourceType: ImportSourceType
  sheets: ParsedSheet[]
}

export interface ImportMapping {
  no: number | null
  name: number | null
  /** subjectId -> 列索引；null 表示未映射。 */
  subjects: Record<string, number | null>
  ignored: number[]
}

export interface ImportCell {
  status: ScoreStatus | 'error'
  score: number | null
  error: string | null
}

export interface ImportValidationRow {
  rowIndex: number
  rowNo: number
  no: string
  name: string
  isNew: boolean
  isExisting: boolean
  cells: Record<string, ImportCell>
  errors: string[]
  warnings: string[]
  willUpdate: boolean
}

export interface ImportIssue {
  rowNo: number
  name: string
  messages: string[]
}

export interface ImportValidationResult {
  rows: ImportValidationRow[]
  total: number
  errorRows: number
  validRows: number
  newStudents: number
  existingStudents: number
  updateCount: number
  absentCount: number
  exemptCount: number
  missingCount: number
  issues: ImportIssue[]
}

export interface ImportValidateInput {
  classId: Id
  examId: Id
  rows: string[][]
  headerRow: number
  mapping: ImportMapping
  fullScores: Record<string, number>
}

export interface ImportCommitInput extends ImportValidateInput {
  sourceType: ImportSourceType
  fileName: string
  ignoreErrors: boolean
  confirmNewStudents: boolean
}

export interface ImportSummary {
  totalRows: number
  importedRows: number
  skippedRows: number
  newStudents: number
  updatedScores: number
  newScores: number
  absentCount: number
  exemptCount: number
  missingCount: number
  errorList: ImportIssue[]
}

export interface ImportCommitResult {
  batchId: Id
  summary: ImportSummary
}

export interface ImportBatchView {
  id: Id
  examId: Id
  examName: string
  sourceType: ImportSourceType
  fileName: string
  status: 'committed' | 'undone'
  createdAt: ISODate
  summary: ImportSummary | null
  canUndo: boolean
}

/* ----------------------------- 成绩表 ----------------------------- */

export interface ExamSubjectView extends ExamSubject {
  subjectName: string
  shortName: string
}

export interface GradeSheet {
  exam: Exam
  classRoom: ClassRoom
  subjects: ExamSubjectView[]
  students: Student[]
  scores: Record<string, Record<string, { status: ScoreStatus; score: number | null; note: string | null }>>
  stats: ClassStats
}

/* ----------------------------- 座位 ----------------------------- */

export interface SeatingPlanDetail {
  plan: SeatingPlan
  seats: Seat[]
  students: Student[]
  unassignedStudentIds: Id[]
}

/* ----------------------------- 模型 / 设置 ----------------------------- */

export interface SecurityInfo {
  dataDir: string
  encryptionEnabled: boolean
  platform: 'win32' | 'linux' | 'darwin' | 'web'
  isWeb: boolean
  appVersion: string
  logPath?: string
  backupDir?: string
  note?: string
}

export interface ModelSaveInput {
  id?: Id
  name: string
  type: ModelType
  baseUrl: string
  model: string
  contextLimit: number
  anonymize: boolean
  apiKey?: string
  isDefault?: boolean
}

export interface ModelTestInput {
  id?: Id
  config?: Partial<Pick<ModelConfig, 'type' | 'baseUrl' | 'model'>>
  apiKey?: string
}

export interface ModelTestResult {
  ok: boolean
  message: string
  models?: string[]
  errorCode?: string
}

export interface UpdateCheckResult {
  currentVersion: string
  latestVersion: string | null
  hasUpdate: boolean
  releaseUrl: string
  notes?: string
  error?: string
}

export interface ExportResult {
  saved: boolean
  path?: string
  canceled?: boolean
}

export interface BootstrapData {
  state: WorkbenchState
  security: SecurityInfo
  warnings: string[]
}

export interface ReportListItem {
  id: Id
  studentId: Id
  studentName: string
  studentNo: string
  templateKey: TemplateKey
  mode: ReportMode
  status: ReportStatus
  totalRate: number | null
  complete: boolean
  updatedAt: ISODate
  confirmedAt: ISODate | null
}

export interface ReportDetail {
  report: Report
  content: ReportContent
  metrics: MetricsSnapshot
  template: TemplateSnapshot
  student: Student
  classRoom: ClassRoom
  exam: Exam
  modelInfo: ModelInfo
}

/* ----------------------------- 模型请求 ----------------------------- */

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant'
  content: string
}

export interface AIRequestPayload {
  messages: ChatMessage[]
  temperature: number
  maxTokens: number
}

export interface AIHypothesisResult {
  title: string
  body: string
  evidence: string[]
}

export interface AIStructuredResult {
  overallNarrative?: string
  subjectNarrative?: string
  trendNarrative?: string
  hypotheses?: AIHypothesisResult[]
  nextSteps?: string[]
}

export interface AIRequestPlan {
  request: AIRequestPayload
  anonymized: boolean
  /** 仅内存中使用的还原映射：代号 -> 原文。 */
  restoreMap: Record<string, string>
  meta: {
    providerType: ModelType
    modelName: string
    reportId: Id
    anonymized: boolean
    section?: ReportSectionKey
  }
}

/* ----------------------------- 应用 API ----------------------------- */

export interface WorkbenchApi {
  mode: 'electron' | 'web'
  getBootstrap(): Promise<BootstrapData>
  createClass(input: { name: string; stage: string; schoolYear: string }): Promise<ClassRoom>
  updateClass(id: Id, patch: Partial<Pick<ClassRoom, 'name' | 'stage' | 'schoolYear'>>): Promise<ClassRoom>
  archiveClass(id: Id): Promise<void>
  unarchiveClass(id: Id): Promise<void>
  deleteClass(id: Id): Promise<void>
  setDefaultClass(id: Id): Promise<void>
  createStudent(
    classId: Id,
    input: { studentNo: string; name: string; gender?: Gender | null; isTalkative?: boolean }
  ): Promise<Student>
  updateStudent(
    id: Id,
    patch: Partial<Pick<Student, 'studentNo' | 'name' | 'gender' | 'isTalkative'>>
  ): Promise<Student>
  setStudentStatus(id: Id, status: StudentStatus): Promise<Student>
  deleteStudent(id: Id): Promise<void>
  createSubject(name: string): Promise<Subject>
  createExam(
    classId: Id,
    input: {
      name: string
      examType: string
      examDate: string
      term: string
      subjects: { subjectId: Id; fullScore: number }[]
    }
  ): Promise<Exam>
  updateExam(id: Id, patch: Partial<Pick<Exam, 'name' | 'examType' | 'examDate' | 'term'>>): Promise<Exam>
  setExamSubjects(examId: Id, subjects: { subjectId: Id; fullScore: number }[]): Promise<void>
  archiveExam(id: Id): Promise<void>
  deleteExam(id: Id): Promise<void>
  setDefaultExam(id: Id): Promise<void>
  updateScoreCell(
    examId: Id,
    subjectId: Id,
    studentId: Id,
    input: { status: ScoreStatus; score: number | null; note?: string | null }
  ): Promise<void>
  getGradeSheet(examId: Id): Promise<GradeSheet>
  parseImportFile(fileName: string, bytes: Uint8Array): Promise<ParsedWorkbook>
  parseClipboard(text: string): Promise<ParsedWorkbook>
  validateImport(input: ImportValidateInput): Promise<ImportValidationResult>
  commitImport(input: ImportCommitInput): Promise<ImportCommitResult>
  undoImport(batchId: Id): Promise<ImportSummary>
  listImportBatches(classId: Id): Promise<ImportBatchView[]>
  listReports(examId: Id): Promise<ReportListItem[]>
  getReport(reportId: Id): Promise<ReportDetail>
  generateDataReports(input: {
    classId: Id
    examId: Id
    studentIds: Id[]
    templateKey: TemplateKey
  }): Promise<ReportDetail[]>
  generateAIReport(input: {
    reportId: Id
    modelId: Id
    anonymize: boolean
    confirmedNoAnonymize?: boolean
    requestId?: string
  }): Promise<ReportDetail>
  rewriteReportSection(input: {
    reportId: Id
    sectionKey: ReportSectionKey
    modelId: Id
    anonymize: boolean
    confirmedNoAnonymize?: boolean
    requestId?: string
  }): Promise<ReportDetail>
  cancelAI(requestId: string): Promise<void>
  updateReport(reportId: Id, input: { content?: ReportContent; templateKey?: TemplateKey }): Promise<ReportDetail>
  confirmReport(reportId: Id): Promise<ReportDetail>
  unlockReport(reportId: Id): Promise<ReportDetail>
  deleteReport(reportId: Id): Promise<void>
  getAnonymizedPreview(reportId: Id, anonymize: boolean): Promise<string>
  exportReportPdf(reportId: Id): Promise<ExportResult>
  saveModel(input: ModelSaveInput): Promise<ModelConfig>
  deleteModel(id: Id): Promise<void>
  setDefaultModel(id: Id): Promise<void>
  testModel(input: ModelTestInput): Promise<ModelTestResult>
  listOllamaModels(baseUrl: string): Promise<{ ok: boolean; models: string[]; error?: string }>
  saveRules(input: { rules: RulesConfig; rulesMarkdown: string }): Promise<{ warning?: string }>
  resetRules(): Promise<void>
  createPlan(
    classId: Id,
    input: { name: string; rows: number; cols: number; layout: SeatingLayout }
  ): Promise<SeatingPlanDetail>
  copyPlan(planId: Id, name: string): Promise<SeatingPlanDetail>
  renamePlan(planId: Id, name: string): Promise<void>
  deletePlan(planId: Id): Promise<void>
  setActivePlan(planId: Id): Promise<void>
  updateLayout(
    planId: Id,
    input: { rows: number; cols: number; layout: SeatingLayout }
  ): Promise<SeatingPlanDetail>
  saveSeats(planId: Id, seats: Seat[]): Promise<SeatingPlanDetail>
  getPlanDetail(planId: Id): Promise<SeatingPlanDetail>
  exportSeatingPng(input: { planId: Id; dataUrl: string; dateText: string }): Promise<ExportResult>
  exportSeatingPdf(input: {
    planId: Id
    imageDataUrl: string | null
    dateText: string
  }): Promise<ExportResult>
  getSecurityInfo(): Promise<SecurityInfo>
  openDataDir(): Promise<void>
  clearCache(): Promise<void>
  clearAllData(): Promise<void>
  completeOnboarding(input: {
    createClass?: { name: string; stage: string; schoolYear: string }
    model?: ModelSaveInput
  }): Promise<void>
  checkUpdate(): Promise<UpdateCheckResult>
  openExternal(url: string): Promise<void>
  loadSampleData(): Promise<{ classId: Id; examId: Id }>
  logEvent(module: string, message: string): Promise<void>
}
