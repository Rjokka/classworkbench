import { describe, expect, it } from 'vitest'
import { buildSampleState } from '../../src/shared/sampleData'
import {
  computeClassStats,
  computeStudentMetrics,
  getExamSubjects
} from '../../src/shared/metrics'
import type { WorkbenchState } from '../../src/shared/types'

function makeTinyState(partial?: Partial<WorkbenchState>): WorkbenchState {
  const base = buildSampleState()
  return {
    ...base,
    students: base.students.slice(0, 4),
    scores: base.scores.filter((s) => base.students.slice(0, 4).some((st) => st.id === s.studentId)),
    ...partial
  }
}

describe('统计口径（AC-07 / AC-08）', () => {
  const state = buildSampleState()

  it('缺考 / 免考 / 未录入不计入平均分、得分率、及格率与优秀率', () => {
    const stats = computeClassStats(state, 'exam_3')
    const phy = stats.subjects.find((s) => s.subjectName === '物理')!
    const chem = stats.subjects.find((s) => s.subjectName === '化学')!
    expect(phy.validCount).toBe(29)
    expect(chem.validCount).toBe(29)
    expect(stats.completeCount).toBe(28)
    expect(stats.incompleteCount).toBe(2)

    // 独立计算物理平均分与及格率
    const phyScores = state.scores
      .filter((s) => s.examId === 'exam_3' && s.subjectId === 'sub_phy' && s.status === 'normal' && s.score != null)
      .map((s) => s.score as number)
    const avg = phyScores.reduce((a, b) => a + b, 0) / phyScores.length
    expect(Math.abs((phy.avgScore ?? 0) - avg)).toBeLessThan(0.01)
    expect(phy.validCount).toBe(phyScores.length)
    const pass = phyScores.filter((v) => v >= 60).length / phyScores.length
    const excellent = phyScores.filter((v) => v >= 85).length / phyScores.length
    expect(Math.abs((phy.passRate ?? 0) - pass)).toBeLessThan(0.0001)
    expect(Math.abs((phy.excellentRate ?? 0) - excellent)).toBeLessThan(0.0001)
    expect(phy.maxScore).toBe(Math.max(...phyScores))
    expect(phy.minScore).toBe(Math.min(...phyScores))
  })

  it('总分不完整学生：计算已录入科目得分率，但不参与排名与总分趋势', () => {
    const m = computeStudentMetrics(state, 'exam_3', 'stu_01') // 物理缺考
    expect(m.complete).toBe(false)
    expect(m.missingSubjects.map((s) => s.name)).toEqual(['物理'])
    expect(m.normalCount).toBe(4)
    expect(m.totalRate).not.toBeNull()
    expect(m.rank).toBeNull()
    expect(m.percentile).toBeNull()
    expect(m.trendNote).toContain('不完整')
    expect(m.trend[m.trend.length - 1].rate).toBeNull()
    // 已录入科目得分率 = 正常科目得分和 / 正常科目满分和
    const normal = m.subjects.filter((s) => s.status === 'normal')
    const expected = normal.reduce((a, s) => a + (s.score ?? 0), 0) / normal.reduce((a, s) => a + s.fullScore, 0)
    expect(Math.abs((m.totalRate ?? 0) - expected)).toBeLessThan(1e-9)
  })

  it('完整学生的总分得分率、班级平均差、位次与百分位可核对', () => {
    const complete = state.students
      .map((s) => computeStudentMetrics(state, 'exam_3', s.id))
      .filter((m) => m.complete)
    expect(complete).toHaveLength(28)

    const sorted = complete.slice().sort((a, b) => (b.totalRate ?? 0) - (a.totalRate ?? 0))
    const top = sorted[0]
    expect(top.rank).toBe(1)
    // 百分位 = 低于该生得分率的人数 / (有效人数 - 1) * 100%，最高分对应 100
    expect(top.percentile).toBe(100)

    const target = complete[5]
    const expectedRank = 1 + complete.filter((m) => (m.totalRate ?? 0) > (target.totalRate ?? 0) + 1e-9).length
    const lower = complete.filter((m) => (m.totalRate ?? 0) < (target.totalRate ?? 0) - 1e-9).length
    expect(target.rank).toBe(expectedRank)
    expect(Math.abs((target.percentile ?? 0) - (lower / (complete.length - 1)) * 100)).toBeLessThan(1e-6)

    const avgTotal = complete.reduce((a, m) => a + (m.totalRate ?? 0), 0) / complete.length
    expect(Math.abs((target.classAvgRate ?? 0) - avgTotal)).toBeLessThan(1e-9)
    expect(Math.abs((target.classDiff ?? 0) - ((target.totalRate ?? 0) - avgTotal) * 100)).toBeLessThan(1e-6)
  })

  it('相对优势 / 薄弱按与个人平均的差值及阈值判断', () => {
    const m = computeStudentMetrics(state, 'exam_3', 'stu_03')
    const threshold = state.rules.strengthThreshold
    for (const s of m.subjects) {
      if (s.diffPersonal == null) continue
      expect(s.isStrength).toBe(s.diffPersonal >= threshold)
      expect(s.isWeak).toBe(s.diffPersonal <= -threshold)
    }
    const relaxed = computeStudentMetrics(state, 'exam_3', 'stu_03', { strengthThreshold: 3 })
    const count3 = m.subjects.filter((s) => s.isStrength || s.isWeak).length
    const countRelaxed = relaxed.subjects.filter((s) => s.isStrength || s.isWeak).length
    expect(countRelaxed).toBeGreaterThanOrEqual(count3)
  })

  it('并列名次同名次，百分位按低于该生得分率人数计算', () => {
    const tiny = makeTinyState()
    // 构造 4 人同分，另 1 人不同：用已有 4 名学生，全部设为 100 分满分 100
    const sts = tiny.students
    const examId = 'exam_tie'
    tiny.exams.push({
      id: examId,
      classId: tiny.classes[0].id,
      name: '并列测试',
      examType: '随堂',
      examDate: '2026-12-20',
      term: '2026-2027-1',
      isArchived: false,
      createdAt: '2026-12-20T00:00:00.000Z',
      updatedAt: '2026-12-20T00:00:00.000Z'
    })
    tiny.examSubjects.push({ id: 'es_tie', examId, subjectId: 'sub_cn', fullScore: 100, sortOrder: 1 })
    tiny.scores = tiny.scores.filter((s) => s.examId !== examId)
    const scores = [90, 80, 80, 70]
    sts.forEach((st, i) => {
      tiny.scores.push({
        id: `sc_tie_${i}`,
        examId,
        subjectId: 'sub_cn',
        studentId: st.id,
        score: scores[i],
        status: 'normal',
        note: null,
        updatedAt: '2026-12-20T00:00:00.000Z'
      })
    })
    const m0 = computeStudentMetrics(tiny, examId, sts[0].id)
    const m1 = computeStudentMetrics(tiny, examId, sts[1].id)
    const m2 = computeStudentMetrics(tiny, examId, sts[2].id)
    const m3 = computeStudentMetrics(tiny, examId, sts[3].id)
    expect(m0.rank).toBe(1)
    expect(m1.rank).toBe(2)
    expect(m2.rank).toBe(2)
    expect(m3.rank).toBe(4)
    // 70 分：低于它的人数 0；90 分：低于它的人数 3
    expect(m3.percentile).toBe(0)
    expect(Math.abs((m0.percentile ?? 0) - 100)).toBeLessThan(1e-9)
    // 80 分：低于它的人数 1 / (4-1) * 100
    expect(Math.abs((m1.percentile ?? 0) - (1 / 3) * 100)).toBeLessThan(1e-6)
  })

  it('首次考试暂无对比；两次考试科目不一致时只比较共同科目并注明', () => {
    const first = computeStudentMetrics(state, 'exam_1', 'stu_03')
    expect(first.prevRate).toBeNull()
    expect(first.trendNote).toContain('暂无历史考试')
    expect(first.trend).toHaveLength(1)

    // 构造一次只含语文、数学的新考试，与旧考试比较共同科目
    const custom = buildSampleState()
    const examId = 'exam_common'
    custom.exams.push({
      id: examId,
      classId: custom.classes[0].id,
      name: '语文数学联考',
      examType: '月考',
      examDate: '2026-12-18',
      term: '2026-2027-1',
      isArchived: false,
      createdAt: '2026-12-18T00:00:00.000Z',
      updatedAt: '2026-12-18T00:00:00.000Z'
    })
    custom.examSubjects.push(
      { id: 'es_common_cn', examId, subjectId: 'sub_cn', fullScore: 150, sortOrder: 1 },
      { id: 'es_common_math', examId, subjectId: 'sub_math', fullScore: 150, sortOrder: 2 }
    )
    custom.scores = custom.scores.filter((s) => s.examId !== examId)
    for (const st of custom.students) {
      custom.scores.push(
        { id: `c_cn_${st.id}`, examId, subjectId: 'sub_cn', studentId: st.id, score: 120, status: 'normal', note: null, updatedAt: '2026-12-18T00:00:00.000Z' },
        { id: `c_ma_${st.id}`, examId, subjectId: 'sub_math', studentId: st.id, score: 110, status: 'normal', note: null, updatedAt: '2026-12-18T00:00:00.000Z' }
      )
    }
    const m = computeStudentMetrics(custom, examId, 'stu_03')
    expect(m.complete).toBe(true)
    expect(m.trendNote).toContain('共同科目')
    // 当前得分率 (120+110)/300；上次共同科目得分率来自 exam_3 的语文、数学
    const prevCn = custom.scores.find((s) => s.examId === 'exam_3' && s.subjectId === 'sub_cn' && s.studentId === 'stu_03')!
    const prevMa = custom.scores.find((s) => s.examId === 'exam_3' && s.subjectId === 'sub_math' && s.studentId === 'stu_03')!
    const prevCommon = ((prevCn.score as number) + (prevMa.score as number)) / 300
    expect(Math.abs((m.prevRate ?? 0) - prevCommon)).toBeLessThan(1e-9)
    expect(Math.abs((m.totalDelta ?? 0) - (230 / 300 - prevCommon) * 100)).toBeLessThan(1e-6)
  })

  it('单科成绩率为分数 / 满分，班级平均差以百分点表示', () => {
    const m = computeStudentMetrics(state, 'exam_3', 'stu_03')
    const stats = computeClassStats(state, 'exam_3')
    for (const s of m.subjects) {
      if (s.status !== 'normal') continue
      expect(Math.abs((s.rate ?? 0) - (s.score as number) / s.fullScore)).toBeLessThan(1e-9)
      const stat = stats.subjects.find((x) => x.subjectId === s.subjectId)!
      expect(Math.abs((s.diffClass ?? 0) - ((s.rate as number) - (stat.avgRate as number)) * 100)).toBeLessThan(1e-6)
    }
    expect(getExamSubjects(state, 'exam_3')).toHaveLength(5)
  })
})
