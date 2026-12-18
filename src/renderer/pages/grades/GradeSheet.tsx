import { useEffect, useMemo, useState } from 'react'
import { computeStudentMetrics, getExamSubjects } from '@shared/metrics'
import type { GradeSheet, ScoreStatus } from '@shared/types'
import { pct, pp } from '@shared/utils'
import { IconAlert, IconArrow, IconCheck, IconEdit, IconFile, IconX } from '../../components/Icons'
import { useApp } from '../../state'

type SortKey = 'no' | 'name' | 'total' | string

const STATUS_OPTIONS: { value: ScoreStatus; label: string }[] = [
  { value: 'normal', label: '正常' },
  { value: 'absent', label: '缺考' },
  { value: 'exempt', label: '免考' },
  { value: 'missing', label: '未录入' }
]

export function GradeSheetTab() {
  const { state, api, refresh, toast, currentExam, setPage, setGradesTab, setFocusStudentId, showModal } = useApp()
  const [sheet, setSheet] = useState<GradeSheet | null>(null)
  const [loading, setLoading] = useState(false)
  const [sortKey, setSortKey] = useState<SortKey>('no')
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc')
  const [editing, setEditing] = useState<{ studentId: string; subjectId: string } | null>(null)
  const [editStatus, setEditStatus] = useState<ScoreStatus>('normal')
  const [editScore, setEditScore] = useState('')
  const [savingCell, setSavingCell] = useState(false)

  useEffect(() => {
    if (!currentExam) {
      setSheet(null)
      return
    }
    let mounted = true
    setLoading(true)
    api
      .getGradeSheet(currentExam.id)
      .then((res) => {
        if (mounted) setSheet(res)
      })
      .catch((err) => {
        if (mounted) toast(err instanceof Error ? err.message : String(err), 'error')
      })
      .finally(() => {
        if (mounted) setLoading(false)
      })
    return () => {
      mounted = false
    }
  }, [currentExam, state, api, toast])

  const metricsMap = useMemo(() => {
    if (!currentExam) return new Map()
    const map = new Map<string, ReturnType<typeof computeStudentMetrics>>()
    for (const st of state.students.filter((s) => s.classId === currentExam.classId)) {
      try {
        map.set(st.id, computeStudentMetrics(state, currentExam.id, st.id))
      } catch {
        /* ignore */
      }
    }
    return map
  }, [state, currentExam])

  const sortedStudents = useMemo(() => {
    if (!sheet) return []
    const list = sheet.students.slice()
    const dir = sortDir === 'asc' ? 1 : -1
    list.sort((a, b) => {
      if (sortKey === 'no') return a.studentNo.localeCompare(b.studentNo, 'zh-CN', { numeric: true }) * dir
      if (sortKey === 'name') return a.name.localeCompare(b.name, 'zh-CN') * dir
      if (sortKey === 'total') {
        const ra = metricsMap.get(a.id)?.totalRate ?? -1
        const rb = metricsMap.get(b.id)?.totalRate ?? -1
        return (ra - rb) * dir
      }
      const cellA = sheet.scores[a.id]?.[sortKey]
      const cellB = sheet.scores[b.id]?.[sortKey]
      const va = cellA?.status === 'normal' && cellA.score != null ? cellA.score : -1
      const vb = cellB?.status === 'normal' && cellB.score != null ? cellB.score : -1
      return (va - vb) * dir
    })
    return list
  }, [sheet, sortKey, sortDir, metricsMap])

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'))
    else {
      setSortKey(key)
      setSortDir(key === 'total' ? 'desc' : 'asc')
    }
  }

  const sortMark = (key: SortKey) => (sortKey === key ? (sortDir === 'asc' ? ' ↑' : ' ↓') : '')

  if (!currentExam) {
    return (
      <div className="empty-card">
        <span className="icon-tile mint">
          <IconFile size={22} />
        </span>
        <h3>先创建一场考试</h3>
        <p>考试包含名称、日期与考试科目（各科满分）。创建后即可导入成绩并查看统计。</p>
        <button
          className="btn btn-primary"
          type="button"
          onClick={() =>
            showModal({
              title: '新建考试',
              subtitle: '配置考试名称、日期、科目与各科满分。',
              size: 'lg',
              body: (close) => <ExamFormModalLazy close={close} />
            })
          }
        >
          新建考试
        </button>
      </div>
    )
  }

  if (loading && !sheet) {
    return <div className="panel loading-panel">正在读取成绩表…</div>
  }
  if (!sheet) return null

  const examSubjects = getExamSubjects(state, currentExam.id)
  const hasAnyScore = sheet.students.some((st) =>
    examSubjects.some((es) => sheet.scores[st.id]?.[es.subjectId]?.status === 'normal')
  )

  const startEdit = (studentId: string, subjectId: string) => {
    const cell = sheet.scores[studentId]?.[subjectId]
    setEditing({ studentId, subjectId })
    setEditStatus(cell?.status ?? 'missing')
    setEditScore(cell?.score != null ? String(cell.score) : '')
  }

  const saveCell = async () => {
    if (!editing) return
    const es = sheet.subjects.find((s) => s.subjectId === editing.subjectId)
    if (!es) return
    let score: number | null = null
    if (editStatus === 'normal') {
      const num = Number(editScore)
      if (editScore.trim() === '' || !Number.isFinite(num)) {
        toast('请输入有效分数', 'error')
        return
      }
      if (num < 0 || num > es.fullScore) {
        toast(`分数需在 0–${es.fullScore} 之间`, 'error')
        return
      }
      score = num
    }
    setSavingCell(true)
    try {
      await api.updateScoreCell(currentExam.id, editing.subjectId, editing.studentId, {
        status: editStatus,
        score
      })
      await refresh()
      setEditing(null)
      toast('成绩已更新', 'success')
    } catch (err) {
      toast(err instanceof Error ? err.message : String(err), 'error')
    } finally {
      setSavingCell(false)
    }
  }

  return (
    <div className="grade-sheet">
      {!hasAnyScore && (
        <div className="notice info">
          <IconAlert size={16} />
          <div>
            <b>本次考试尚未录入成绩</b>
            <p>可以通过成绩导入向导导入 .xlsx / .csv / 粘贴的成绩，或直接在下方表格中点击单元格录入。</p>
          </div>
          <button
            className="btn btn-sm btn-primary"
            type="button"
            onClick={() => setGradesTab('import')}
          >
            去导入成绩 <IconArrow size={14} />
          </button>
        </div>
      )}

      <div className="stat-cards">
        <div className="stat-card">
          <span>班级平均总分得分率</span>
          <b>{pct(sheet.stats.avgTotalRate)}</b>
          <small>仅完整总分学生参与（{sheet.stats.completeCount} 人）</small>
        </div>
        <div className="stat-card">
          <span>数据完整性</span>
          <b>
            {sheet.stats.completeCount}
            <small className="inline-small"> / {sheet.stats.totalStudents}</small>
          </b>
          <small>{sheet.stats.incompleteCount ? `${sheet.stats.incompleteCount} 人不完整，不参与排名与趋势` : '全班数据完整'}</small>
        </div>
        <div className="stat-card">
          <span>考试科目</span>
          <b>{sheet.subjects.length}</b>
          <small>{sheet.subjects.map((s) => `${s.subjectName} ${s.fullScore}`).join(' · ') || '尚未配置科目'}</small>
        </div>
        <div className="stat-card">
          <span>有效成绩</span>
          <b>{sheet.stats.subjects.reduce((acc, s) => acc + s.validCount, 0)}</b>
          <small>缺考 / 免考 / 未录入不计入统计</small>
        </div>
      </div>

      <div className="panel">
        <div className="panel-head">
          <div>
            <h3>学科统计</h3>
            <p>及格线 {Math.round(sheet.stats.passThreshold * 100)}% · 优秀线 {Math.round(sheet.stats.excellentThreshold * 100)}% · 分母为正常成绩人数</p>
          </div>
        </div>
        <div className="table-wrap">
          <table className="data-table compact">
            <thead>
              <tr>
                <th>科目</th>
                <th className="num">满分</th>
                <th className="num">有效人数</th>
                <th className="num">平均分</th>
                <th className="num">最高 / 最低</th>
                <th className="num">平均得分率</th>
                <th className="num">及格率</th>
                <th className="num">优秀率</th>
              </tr>
            </thead>
            <tbody>
              {sheet.stats.subjects.map((s) => (
                <tr key={s.subjectId}>
                  <td>
                    <b>{s.subjectName}</b>
                  </td>
                  <td className="num">{s.fullScore}</td>
                  <td className="num">
                    {s.validCount} / {s.totalCount}
                  </td>
                  <td className="num">{s.avgScore != null ? s.avgScore.toFixed(1) : '—'}</td>
                  <td className="num">
                    {s.maxScore != null ? `${s.maxScore} / ${s.minScore}` : '—'}
                  </td>
                  <td className="num">{pct(s.avgRate)}</td>
                  <td className="num">{pct(s.passRate)}</td>
                  <td className="num">{pct(s.excellentRate)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="panel">
        <div className="panel-head">
          <div>
            <h3>成绩表</h3>
            <p>点击任意成绩格可修正分数或状态；缺考 / 免考 / 未录入不计入平均与排名。</p>
          </div>
          <div className="action-group">
            <button className="btn btn-sm" type="button" onClick={() => setGradesTab('students')}>
              学生名单
            </button>
            <button className="btn btn-sm btn-primary" type="button" onClick={() => setGradesTab('import')}>
              导入成绩
            </button>
          </div>
        </div>
        {sortedStudents.length === 0 ? (
          <div className="empty-inline">
            <IconAlert size={20} />
            <span>本班还没有学生。请先在“学生名单”中添加，或通过成绩导入自动创建。</span>
            <button className="btn btn-sm" type="button" onClick={() => setGradesTab('students')}>
              去添加学生
            </button>
          </div>
        ) : (
          <div className="table-wrap">
            <table className="data-table grade-table">
              <thead>
                <tr>
                  <th className="sticky-col">
                    <button className="th-btn" type="button" onClick={() => toggleSort('no')}>
                      学号{sortMark('no')}
                    </button>
                  </th>
                  <th>
                    <button className="th-btn" type="button" onClick={() => toggleSort('name')}>
                      姓名{sortMark('name')}
                    </button>
                  </th>
                  {examSubjects.map((es) => (
                    <th key={es.subjectId} className="num">
                      <button className="th-btn" type="button" onClick={() => toggleSort(es.subjectId)}>
                        {es.subjectName}
                        <small> / {es.fullScore}</small>
                        {sortMark(es.subjectId)}
                      </button>
                    </th>
                  ))}
                  <th className="num">
                    <button className="th-btn" type="button" onClick={() => toggleSort('total')}>
                      总分得分率{sortMark('total')}
                    </button>
                  </th>
                  <th>完整性</th>
                  <th>操作</th>
                </tr>
              </thead>
              <tbody>
                {sortedStudents.map((st) => {
                  const m = metricsMap.get(st.id)
                  const isEditingRow = editing?.studentId === st.id
                  return (
                    <tr key={st.id} className={`${st.status === 'inactive' ? 'row-inactive' : ''} ${m && !m.complete ? 'row-incomplete' : ''}`}>
                      <td className="sticky-col student-no">{st.studentNo}</td>
                      <td>
                        <b>{st.name}</b>
                        {st.status === 'inactive' && <span className="tag gray" style={{ marginLeft: 6 }}>停用</span>}
                      </td>
                      {examSubjects.map((es) => {
                        const cell = sheet.scores[st.id]?.[es.subjectId] ?? { status: 'missing', score: null, note: null }
                        const isEditing = isEditingRow && editing?.subjectId === es.subjectId
                        if (isEditing) {
                          return (
                            <td key={es.subjectId} className="cell-editing">
                              <div className="cell-editor">
                                <select
                                  value={editStatus}
                                  onChange={(e) => {
                                    const v = e.target.value as ScoreStatus
                                    setEditStatus(v)
                                    if (v !== 'normal') setEditScore('')
                                  }}
                                  aria-label="成绩状态"
                                >
                                  {STATUS_OPTIONS.map((o) => (
                                    <option key={o.value} value={o.value}>
                                      {o.label}
                                    </option>
                                  ))}
                                </select>
                                <input
                                  type="number"
                                  min={0}
                                  max={es.fullScore}
                                  step="0.5"
                                  value={editScore}
                                  disabled={editStatus !== 'normal'}
                                  placeholder={editStatus === 'normal' ? '分数' : ''}
                                  onChange={(e) => setEditScore(e.target.value)}
                                  onKeyDown={(e) => {
                                    if (e.nativeEvent.isComposing) return
                                    if (e.key === 'Enter') {
                                      e.preventDefault()
                                      void saveCell()
                                    } else if (e.key === 'Escape') {
                                      setEditing(null)
                                    }
                                  }}
                                  autoFocus
                                  aria-label={`${st.name} ${es.subjectName} 分数`}
                                />
                                <button className="cell-btn ok" type="button" onClick={saveCell} disabled={savingCell} title="保存">
                                  <IconCheck size={13} />
                                </button>
                                <button className="cell-btn" type="button" onClick={() => setEditing(null)} title="取消">
                                  <IconX size={13} />
                                </button>
                              </div>
                            </td>
                          )
                        }
                        const rate = cell.status === 'normal' && cell.score != null && es.fullScore > 0 ? cell.score / es.fullScore : null
                        return (
                          <td
                            key={es.subjectId}
                            className="num editable-cell"
                            title="点击修正"
                            onClick={() => startEdit(st.id, es.subjectId)}
                          >
                            {cell.status === 'normal' && cell.score != null ? (
                              <span className="score-cell">
                                <b>{cell.score}</b>
                                <small>{pct(rate, 0)}</small>
                              </span>
                            ) : (
                              <span className={`tag ${cell.status === 'absent' ? 'gold' : cell.status === 'exempt' ? 'blue' : 'gray'}`}>
                                {{ absent: '缺考', exempt: '免考', missing: '未录入' }[cell.status as 'absent' | 'exempt' | 'missing']}
                              </span>
                            )}
                            <span className="edit-hint">
                              <IconEdit size={11} />
                            </span>
                          </td>
                        )
                      })}
                      <td className="num">
                        {m ? (
                          <span className="total-cell">
                            <b>{pct(m.totalRate)}</b>
                            {m.complete ? (
                              m.totalDelta != null ? (
                                <small className={m.totalDelta >= 0 ? 'up' : 'down'}>较上次 {pp(m.totalDelta)}</small>
                              ) : (
                                <small>暂无对比</small>
                              )
                            ) : (
                              <small>非全科</small>
                            )}
                          </span>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td>
                        {m ? (
                          <span className={`tag ${m.complete ? 'green' : 'gold'}`}>
                            {m.complete ? '完整' : `${m.normalCount}/${m.totalSubjectCount}`}
                          </span>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td>
                        <button
                          className="btn btn-xs"
                          type="button"
                          onClick={() => {
                            setFocusStudentId(st.id)
                            setPage('reports')
                          }}
                        >
                          报告
                        </button>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}

// 避免循环引用：在文件末尾导入弹层组件
import { ExamFormModal } from './ExamFormModal'
function ExamFormModalLazy({ close }: { close: () => void }) {
  return <ExamFormModal close={close} />
}
