import { DEFAULT_RULES } from './constants'
import type {
  ClassStats,
  Exam,
  ExamSubject,
  RulesConfig,
  ScoreStatus,
  Student,
  StudentMetrics,
  SubjectClassStats,
  SubjectMetric,
  TrendPoint,
  WorkbenchState
} from './types'
import { mean, round } from './utils'

type StateLike = Pick<WorkbenchState, 'classes' | 'students' | 'subjects' | 'exams' | 'examSubjects' | 'scores' | 'rules'>

export interface ScoreCell {
  status: ScoreStatus
  score: number | null
  note: string | null
}

export function getExamSubjects(state: StateLike, examId: string): (ExamSubject & { subjectName: string; shortName: string })[] {
  const subjectMap = new Map(state.subjects.map((s) => [s.id, s]))
  return state.examSubjects
    .filter((es) => es.examId === examId)
    .slice()
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map((es) => {
      const subject = subjectMap.get(es.subjectId)
      return {
        ...es,
        subjectName: subject?.name ?? '未知科目',
        shortName: subject?.shortName ?? '?'
      }
    })
}

export function getScoreMap(state: StateLike, examId: string): Map<string, ScoreCell> {
  const map = new Map<string, ScoreCell>()
  for (const s of state.scores) {
    if (s.examId !== examId) continue
    map.set(`${s.studentId}|${s.subjectId}`, { status: s.status, score: s.score, note: s.note })
  }
  return map
}

export function getStudentScoreCell(
  state: StateLike,
  examId: string,
  subjectId: string,
  studentId: string
): ScoreCell {
  const found = state.scores.find((s) => s.examId === examId && s.subjectId === subjectId && s.studentId === studentId)
  if (!found) return { status: 'missing', score: null, note: null }
  return { status: found.status, score: found.score, note: found.note }
}

export function computeClassStats(
  state: StateLike,
  examId: string,
  rulesOverride?: Partial<RulesConfig>
): ClassStats {
  const exam = state.exams.find((e) => e.id === examId)
  if (!exam) throw new Error('考试不存在')
  const rules = { ...DEFAULT_RULES, ...state.rules, ...rulesOverride }
  const examSubjects = getExamSubjects(state, examId)
  const classStudents = state.students.filter((s) => s.classId === exam.classId)
  const scoreMap = getScoreMap(state, examId)

  const subjects: SubjectClassStats[] = examSubjects.map((es) => {
    const values: number[] = []
    for (const st of classStudents) {
      const cell = scoreMap.get(`${st.id}|${es.subjectId}`)
      if (cell && cell.status === 'normal' && cell.score != null && Number.isFinite(cell.score)) {
        values.push(cell.score)
      }
    }
    const avgScore = mean(values)
    const avgRate = avgScore == null || es.fullScore <= 0 ? null : avgScore / es.fullScore
    const passLine = es.fullScore * rules.passRate
    const excellentLine = es.fullScore * rules.excellentRate
    return {
      subjectId: es.subjectId,
      subjectName: es.subjectName,
      shortName: es.shortName,
      fullScore: es.fullScore,
      validCount: values.length,
      totalCount: classStudents.length,
      avgScore: avgScore == null ? null : round(avgScore, 2),
      avgRate,
      maxScore: values.length ? Math.max(...values) : null,
      minScore: values.length ? Math.min(...values) : null,
      passRate: values.length ? values.filter((v) => v >= passLine - 1e-9).length / values.length : null,
      excellentRate: values.length ? values.filter((v) => v >= excellentLine - 1e-9).length / values.length : null
    }
  })

  let completeCount = 0
  const completeRates: number[] = []
  for (const st of classStudents) {
    if (!examSubjects.length) break
    let allNormal = true
    let sum = 0
    let full = 0
    for (const es of examSubjects) {
      const cell = scoreMap.get(`${st.id}|${es.subjectId}`)
      if (!cell || cell.status !== 'normal' || cell.score == null || !Number.isFinite(cell.score)) {
        allNormal = false
        break
      }
      sum += cell.score
      full += es.fullScore
    }
    if (allNormal && full > 0) {
      completeCount++
      completeRates.push(sum / full)
    }
  }

  return {
    examId,
    classId: exam.classId,
    totalStudents: classStudents.length,
    completeCount,
    incompleteCount: classStudents.length - completeCount,
    avgTotalRate: mean(completeRates),
    passThreshold: rules.passRate,
    excellentThreshold: rules.excellentRate,
    subjects
  }
}

function sortExamsAsc(exams: Exam[]): Exam[] {
  return exams.slice().sort((a, b) => {
    const da = a.examDate || ''
    const db = b.examDate || ''
    if (da !== db) return da < db ? -1 : 1
    return a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : 0
  })
}

export function getPreviousExams(state: StateLike, exam: Exam): Exam[] {
  const asc = sortExamsAsc(state.exams.filter((e) => e.classId === exam.classId && !e.isArchived))
  const idx = asc.findIndex((e) => e.id === exam.id)
  if (idx < 0) return []
  return asc.slice(0, idx)
}

interface PairTrend {
  currentRate: number | null
  prevRate: number | null
  prevComplete: boolean
  commonOnly: boolean
  commonNames: string[]
}

/**
 * 计算当前考试与某次历史考试的可比得分率：
 * - 科目集合一致：比较完整总分得分率（要求该次所有科目正常）；
 * - 科目集合不一致：只比较共同科目中两次均为正常的科目，并在报告中注明。
 */
function compareWithExam(
  state: StateLike,
  studentId: string,
  currentExamId: string,
  currentSubjects: { subjectId: string; fullScore: number }[],
  prevExam: Exam
): PairTrend {
  const prevSubjects = getExamSubjects(state, prevExam.id)
  const currentMap = getScoreMap(state, currentExamId)
  const prevMap = getScoreMap(state, prevExam.id)
  const nameMap = new Map(state.subjects.map((s) => [s.id, s.name]))

  if (!prevSubjects.length || !currentSubjects.length) {
    return { currentRate: null, prevRate: null, prevComplete: false, commonOnly: false, commonNames: [] }
  }

  const sameSet =
    prevSubjects.length === currentSubjects.length &&
    prevSubjects.every((ps) => currentSubjects.some((cs) => cs.subjectId === ps.subjectId))

  const prevComplete = prevSubjects.every((ps) => {
    const c = prevMap.get(`${studentId}|${ps.subjectId}`)
    return !!c && c.status === 'normal' && c.score != null
  })

  if (sameSet) {
    let curSum = 0
    let curFull = 0
    let prevSum = 0
    let prevFull = 0
    let curComplete = true
    let prevAllNormal = true
    for (const ps of prevSubjects) {
      const cur = currentMap.get(`${studentId}|${ps.subjectId}`)
      const prev = prevMap.get(`${studentId}|${ps.subjectId}`)
      const cs = currentSubjects.find((x) => x.subjectId === ps.subjectId)
      if (cur && cur.status === 'normal' && cur.score != null) {
        curSum += cur.score
        curFull += cs?.fullScore ?? ps.fullScore
      } else {
        curComplete = false
      }
      if (prev && prev.status === 'normal' && prev.score != null) {
        prevSum += prev.score
        prevFull += ps.fullScore
      } else {
        prevAllNormal = false
      }
    }
    return {
      currentRate: curComplete && curFull > 0 ? curSum / curFull : null,
      prevRate: prevAllNormal && prevFull > 0 ? prevSum / prevFull : null,
      prevComplete,
      commonOnly: false,
      commonNames: []
    }
  }

  // 科目集合不同：只比较共同科目
  let curSum = 0
  let curFull = 0
  let prevSum = 0
  let prevFull = 0
  const commonNames: string[] = []
  for (const cs of currentSubjects) {
    const ps = prevSubjects.find((x) => x.subjectId === cs.subjectId)
    if (!ps) continue
    const cur = currentMap.get(`${studentId}|${cs.subjectId}`)
    const prev = prevMap.get(`${studentId}|${cs.subjectId}`)
    if (!cur || cur.status !== 'normal' || cur.score == null) continue
    if (!prev || prev.status !== 'normal' || prev.score == null) continue
    curSum += cur.score
    curFull += cs.fullScore
    prevSum += prev.score
    prevFull += ps.fullScore
    commonNames.push(nameMap.get(cs.subjectId) ?? '科目')
  }
  return {
    currentRate: curFull > 0 ? curSum / curFull : null,
    prevRate: prevFull > 0 ? prevSum / prevFull : null,
    prevComplete,
    commonOnly: true,
    commonNames
  }
}

export function computeStudentMetrics(
  state: StateLike,
  examId: string,
  studentId: string,
  rulesOverride?: Partial<RulesConfig>
): StudentMetrics {
  const exam = state.exams.find((e) => e.id === examId)
  if (!exam) throw new Error('考试不存在')
  const student = state.students.find((s) => s.id === studentId)
  if (!student) throw new Error('学生不存在')
  const rules = { ...DEFAULT_RULES, ...state.rules, ...rulesOverride }
  const classStats = computeClassStats(state, examId, rules)
  const examSubjects = getExamSubjects(state, examId)
  const scoreMap = getScoreMap(state, examId)
  const classStudents = state.students.filter((s) => s.classId === exam.classId)

  const rawSubjects = examSubjects.map((es) => {
    const cell = scoreMap.get(`${studentId}|${es.subjectId}`) ?? { status: 'missing' as ScoreStatus, score: null, note: null }
    const normal = cell.status === 'normal' && cell.score != null && Number.isFinite(cell.score)
    const rate = normal && es.fullScore > 0 ? (cell.score as number) / es.fullScore : null
    const stat = classStats.subjects.find((s) => s.subjectId === es.subjectId)
    return { es, cell, normal, rate, stat }
  })

  const normalRaw = rawSubjects.filter((r) => r.normal && r.rate != null)
  const missingSubjects = rawSubjects
    .filter((r) => !r.normal)
    .map((r) => ({ subjectId: r.es.subjectId, name: r.es.subjectName, status: r.cell.status }))

  const totalScore = normalRaw.reduce((acc, r) => acc + (r.cell.score as number), 0)
  const totalFull = normalRaw.reduce((acc, r) => acc + r.es.fullScore, 0)
  const totalRate = totalFull > 0 ? totalScore / totalFull : null
  const complete = examSubjects.length > 0 && normalRaw.length === examSubjects.length
  const personalAvgRate = mean(normalRaw.map((r) => r.rate as number))

  const prevExams = getPreviousExams(state, exam)
  const prevExam = prevExams.length ? prevExams[prevExams.length - 1] : null

  const subjects: SubjectMetric[] = rawSubjects.map((r) => {
    const diffClass = r.rate != null && r.stat?.avgRate != null ? (r.rate - r.stat.avgRate) * 100 : null
    const diffPersonal = r.rate != null && personalAvgRate != null ? (r.rate - personalAvgRate) * 100 : null

    let prevRate: number | null = null
    let prevExamForSubject: Exam | null = null
    for (let i = prevExams.length - 1; i >= 0; i--) {
      const pe = prevExams[i]
      const pes = state.examSubjects.find((x) => x.examId === pe.id && x.subjectId === r.es.subjectId)
      if (!pes) continue
      const cell = state.scores.find(
        (s) => s.examId === pe.id && s.subjectId === r.es.subjectId && s.studentId === studentId
      )
      if (cell && cell.status === 'normal' && cell.score != null && pes.fullScore > 0) {
        prevRate = cell.score / pes.fullScore
        prevExamForSubject = pe
        break
      }
    }
    const deltaPrev = r.rate != null && prevRate != null && prevExamForSubject ? (r.rate - prevRate) * 100 : null

    return {
      subjectId: r.es.subjectId,
      name: r.es.subjectName,
      shortName: r.es.shortName,
      fullScore: r.es.fullScore,
      status: r.cell.status,
      score: r.normal ? r.cell.score : null,
      rate: r.rate,
      classAvgScore: r.stat?.avgScore ?? null,
      classAvgRate: r.stat?.avgRate ?? null,
      diffClass,
      diffPersonal,
      deltaPrev,
      prevRate,
      isStrength: diffPersonal != null && diffPersonal >= rules.strengthThreshold,
      isWeak: diffPersonal != null && diffPersonal <= -rules.strengthThreshold
    }
  })

  const strongCandidates = subjects
    .filter((s) => s.isStrength)
    .sort((a, b) => (b.diffPersonal ?? 0) - (a.diffPersonal ?? 0))
  const weakCandidates = subjects
    .filter((s) => s.isWeak)
    .sort((a, b) => (a.diffPersonal ?? 0) - (b.diffPersonal ?? 0))
  const strong = strongCandidates[0] ?? null
  const weak = weakCandidates[0] ?? null

  // 班级位次与百分位：仅完整总分参与排名
  const completeRates: number[] = []
  for (const st of classStudents) {
    if (!examSubjects.length) break
    let allNormal = true
    let sum = 0
    let full = 0
    for (const es of examSubjects) {
      const cell = scoreMap.get(`${st.id}|${es.subjectId}`)
      if (!cell || cell.status !== 'normal' || cell.score == null) {
        allNormal = false
        break
      }
      sum += cell.score
      full += es.fullScore
    }
    if (allNormal && full > 0) completeRates.push(sum / full)
  }
  let rank: number | null = null
  let percentile: number | null = null
  const rankTotal = completeRates.length
  if (complete && totalRate != null && rankTotal > 0) {
    rank = 1 + completeRates.filter((r) => r > totalRate + 1e-9).length
    if (rankTotal > 1) {
      const lower = completeRates.filter((r) => r < totalRate - 1e-9).length
      percentile = (lower / (rankTotal - 1)) * 100
    }
  }

  // 趋势：近三次考试（最多两次历史 + 当前）
  const referenceSubjects = examSubjects.map((es) => ({ subjectId: es.subjectId, fullScore: es.fullScore }))
  const recentExams = [...prevExams.slice(-2), exam]
  let prevRate: number | null = null
  let prevCommonOnly = false
  let prevCommonNames: string[] = []
  let prevComparableCurrentRate: number | null = null

  if (prevExam) {
    const pair = compareWithExam(state, studentId, examId, referenceSubjects, prevExam)
    prevRate = pair.prevRate
    prevComparableCurrentRate = pair.currentRate
    prevCommonOnly = pair.commonOnly
    prevCommonNames = pair.commonNames
  }

  const trend: TrendPoint[] = recentExams.map((e) => {
    if (e.id === exam.id) {
      return {
        examId: e.id,
        label: e.name,
        examDate: e.examDate,
        rate: complete ? totalRate : null,
        complete,
        commonOnly: false
      }
    }
    const pair = compareWithExam(state, studentId, examId, referenceSubjects, e)
    return {
      examId: e.id,
      label: e.name,
      examDate: e.examDate,
      rate: pair.prevRate,
      complete: pair.prevComplete,
      commonOnly: pair.commonOnly,
      note:
        pair.commonOnly && pair.commonNames.length
          ? `仅比较共同科目：${pair.commonNames.join('、')}`
          : undefined
    }
  })

  const totalDelta =
    complete && prevExam && prevComparableCurrentRate != null && prevRate != null
      ? (prevComparableCurrentRate - prevRate) * 100
      : null

  let trendNote = ''
  if (!complete) {
    trendNote = '本次成绩数据不完整，暂不计算总分趋势；建议补录或核实缺考 / 未录入科目后再评估。'
  } else if (!prevExam) {
    trendNote = '暂无历史考试记录，暂不形成趋势判断。'
  } else if (prevCommonOnly) {
    trendNote = `两次考试科目不一致，仅比较共同科目${prevCommonNames.length ? `（${prevCommonNames.join('、')}）` : ''}。`
  } else {
    trendNote = '与上一次考试比较总分得分率。'
  }

  const classAvgRate = classStats.avgTotalRate
  const classDiff = complete && classAvgRate != null && totalRate != null ? (totalRate - classAvgRate) * 100 : null

  return {
    examId,
    classId: exam.classId,
    studentId,
    studentNo: student.studentNo,
    studentName: student.name,
    subjects,
    normalCount: normalRaw.length,
    totalSubjectCount: examSubjects.length,
    missingSubjects,
    complete,
    totalScore: round(totalScore, 2),
    totalFull,
    totalRate,
    personalAvgRate,
    classAvgRate,
    classDiff,
    rank,
    rankTotal,
    percentile,
    prevRate,
    totalDelta,
    trend,
    trendNote,
    strong,
    weak,
    dataCompleteness: `${normalRaw.length}/${examSubjects.length}`
  }
}

export function computeAllStudentMetrics(
  state: StateLike,
  examId: string,
  rulesOverride?: Partial<RulesConfig>
): StudentMetrics[] {
  const exam = state.exams.find((e) => e.id === examId)
  if (!exam) throw new Error('考试不存在')
  return state.students
    .filter((s) => s.classId === exam.classId)
    .map((s) => computeStudentMetrics(state, examId, s.id, rulesOverride))
}

export function getStudentLabel(student: Pick<Student, 'name' | 'studentNo'>): string {
  return `${student.name}（${student.studentNo}）`
}
