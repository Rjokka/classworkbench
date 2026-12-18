import { DEFAULT_RULES, DEFAULT_RULES_MARKDOWN, DEFAULT_SUBJECTS, SCHEMA_VERSION, WORKING_RELEASE_REPO } from './constants'
import { makeSeats } from './seating'
import type { Exam, ExamSubject, ParsedWorkbook, Score, SeatingPlan, Student, Subject, WorkbenchState } from './types'
import { round, seatKey } from './utils'

/** 合成示例数据：全部为虚构姓名与虚构成绩，仅用于演示与测试。 */
export const SAMPLE_STUDENT_NAMES = [
  '张明远', '李思琪', '王浩宇', '赵雨桐', '陈子涵', '刘一诺', '周梓萱', '吴俊杰', '徐嘉怡', '孙铭泽',
  '马欣悦', '朱天佑', '胡诗涵', '郭子轩', '何雨欣', '高宇航', '林晓彤', '罗子墨', '郑雅琪', '梁博文',
  '谢可欣', '宋佳明', '唐语嫣', '许景行', '邓紫涵', '冯奕辰', '韩若曦', '曹睿哲', '彭思远', '曾梦瑶'
]
export const SAMPLE_NEW_STUDENT = { studentNo: '31', name: '沈知行' }

function mulberry32(seed: number): () => number {
  let a = seed
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export const SAMPLE_SUBJECT_SPECS = [
  { id: 'sub_cn', name: '语文', shortName: '语', fullScore: 150, bias: 0.03 },
  { id: 'sub_math', name: '数学', shortName: '数', fullScore: 150, bias: -0.05 },
  { id: 'sub_en', name: '英语', shortName: '英', fullScore: 150, bias: 0.04 },
  { id: 'sub_phy', name: '物理', shortName: '物', fullScore: 100, bias: -0.02 },
  { id: 'sub_chem', name: '化学', shortName: '化', fullScore: 100, bias: 0.0 }
]

export function buildSampleState(): WorkbenchState {
  const ts = '2026-12-16T08:00:00.000Z'
  const classId = 'cls_sample'
  const subjects: Subject[] = DEFAULT_SUBJECTS.map((s, i) => ({
    id: SAMPLE_SUBJECT_SPECS[i]?.id ?? `sub_${i + 1}`,
    name: s.name,
    shortName: s.shortName,
    sortOrder: s.sortOrder,
    createdAt: ts
  }))

  const students: Student[] = SAMPLE_STUDENT_NAMES.map((name, i) => ({
    id: `stu_${String(i + 1).padStart(2, '0')}`,
    classId,
    studentNo: String(i + 1).padStart(2, '0'),
    name,
    gender: i % 2 === 0 ? 'male' : 'female',
    status: 'active',
    isTalkative: i === 4 || i === 21,
    createdAt: ts,
    updatedAt: ts
  }))

  const examDefs = [
    { id: 'exam_1', name: '第一次月考', examType: '月考', examDate: '2026-09-25', term: '2026-2027-1', shift: -0.025 },
    { id: 'exam_2', name: '期中考试', examType: '期中', examDate: '2026-11-06', term: '2026-2027-1', shift: 0.0 },
    { id: 'exam_3', name: '第二次月考', examType: '月考', examDate: '2026-12-16', term: '2026-2027-1', shift: 0.02 }
  ]

  const exams: Exam[] = examDefs.map((e) => ({
    id: e.id,
    classId,
    name: e.name,
    examType: e.examType,
    examDate: e.examDate,
    term: e.term,
    isArchived: false,
    createdAt: `${e.examDate}T08:00:00.000Z`,
    updatedAt: ts
  }))

  const examSubjects: ExamSubject[] = []
  examDefs.forEach((e) => {
    SAMPLE_SUBJECT_SPECS.forEach((s, i) => {
      examSubjects.push({
        id: `es_${e.id}_${s.id}`,
        examId: e.id,
        subjectId: s.id,
        fullScore: s.fullScore,
        sortOrder: i + 1
      })
    })
  })

  const rng = mulberry32(20261216)
  const ability = new Map<string, number>()
  students.forEach((st, i) => {
    ability.set(st.id, 0.58 + (i / (students.length - 1)) * 0.34 + (rng() - 0.5) * 0.06)
  })

  const scores: Score[] = []
  examDefs.forEach((e) => {
    SAMPLE_SUBJECT_SPECS.forEach((sub) => {
      students.forEach((st) => {
        const base = ability.get(st.id) ?? 0.7
        let rate = base + sub.bias + e.shift + (rng() - 0.5) * 0.09
        rate = Math.max(0.28, Math.min(0.98, rate))
        let status: Score['status'] = 'normal'
        let score: number | null = round(rate * sub.fullScore, 1)
        if (e.id === 'exam_3' && st.studentNo === '01' && sub.id === 'sub_phy') {
          status = 'absent'
          score = null
        }
        if (e.id === 'exam_3' && st.studentNo === '02' && sub.id === 'sub_chem') {
          status = 'missing'
          score = null
        }
        scores.push({
          id: `sc_${e.id}_${st.id}_${sub.id}`,
          examId: e.id,
          subjectId: sub.id,
          studentId: st.id,
          score,
          status,
          note: null,
          updatedAt: ts
        })
      })
    })
  })

  const plan: SeatingPlan = {
    id: 'plan_daily',
    classId,
    name: '日常座位',
    rows: 6,
    cols: 8,
    layout: { aisles: [4], disabled: ['6-8', '6-7'], podium: 'front' },
    isActive: true,
    createdAt: ts,
    updatedAt: ts
  }
  const seats = makeSeats(plan.id, plan.rows, plan.cols, plan.layout)
  // 前 28 名学生按排入座，留 2 人未入座用于演示
  let studentCursor = 0
  const sortedSeats = seats.slice().sort((a, b) => a.rowNo - b.rowNo || a.colNo - b.colNo)
  for (const seat of sortedSeats) {
    if (seat.isDisabled) continue
    if (studentCursor >= 28) break
    seat.studentId = students[studentCursor].id
    studentCursor++
  }

  return {
    schemaVersion: SCHEMA_VERSION,
    config: {
      schemaVersion: SCHEMA_VERSION,
      onboardingCompleted: true,
      defaultClassId: classId,
      defaultExamId: 'exam_3',
      schoolName: '示例中学（虚构）',
      releaseRepo: WORKING_RELEASE_REPO
    },
    classes: [
      {
        id: classId,
        name: '高一(3)班',
        stage: '高中',
        schoolYear: '2026-2027',
        status: 'active',
        createdAt: ts,
        updatedAt: ts
      }
    ],
    students,
    subjects,
    exams,
    examSubjects,
    scores,
    importBatches: [],
    seatingPlans: [plan],
    seats,
    reports: [],
    models: [],
    rules: { ...DEFAULT_RULES },
    rulesMarkdown: DEFAULT_RULES_MARKDOWN,
    defaultTemplateKey: 'subject_teacher'
  }
}

export function buildSampleImportWorkbook(): ParsedWorkbook {
  const state = buildSampleState()
  const headers = ['学号', '姓名', '语文', '数学', '英语', '物理', '化学', '班级', '总分', '排名']
  const examId = 'exam_3'
  const scoreLookup = new Map(state.scores.filter((s) => s.examId === examId).map((s) => [`${s.studentId}|${s.subjectId}`, s]))
  const rows: string[][] = [headers]
  state.students.forEach((st) => {
    const values = SAMPLE_SUBJECT_SPECS.map((sub) => {
      const cell = scoreLookup.get(`${st.id}|${sub.id}`)
      if (!cell) return ''
      if (cell.status === 'absent') return '缺考'
      if (cell.status === 'missing') return ''
      return cell.score == null ? '' : String(cell.score)
    })
    // 演示用：第 3 行（王浩宇）语文越界，触发校验错误
    if (st.studentNo === '03') values[0] = '188'
    const total = SAMPLE_SUBJECT_SPECS.reduce((acc, sub, i) => {
      const n = Number(values[i])
      return acc + (Number.isFinite(n) ? n : 0)
    }, 0)
    rows.push([st.studentNo, st.name, ...values, '高一(3)班', String(total), '—'])
  })
  // 新学生沈知行
  rows.push(['31', SAMPLE_NEW_STUDENT.name, '112', '126', '118', '82', '88', '高一(3)班', '526', '—'])
  return {
    fileName: '第二次月考_成绩（示例）.xlsx',
    sourceType: 'sample',
    sheets: [{ name: 'Sheet1', rows }]
  }
}

export function sampleSeatSummary(): string {
  return `6 排 × 8 列 · 过道 ${seatKey(1, 4)} 后 · 2 个不可用座位`
}
