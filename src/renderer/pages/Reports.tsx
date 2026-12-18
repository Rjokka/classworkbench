import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { TEMPLATES, getTemplate } from '@shared/constants'
import { computeStudentMetrics } from '@shared/metrics'
import type {
  ReportContent,
  ReportDetail,
  ReportListItem,
  ReportSectionKey,
  StudentMetrics,
  TemplateKey
} from '@shared/types'
import { deepClone, pct, pp } from '@shared/utils'
import {
  IconAlert,
  IconArrow,
  IconCheck,
  IconDownload,
  IconFile,
  IconLock,
  IconRefresh,
  IconSave,
  IconSearch,
  IconSparkles,
  IconTrash,
  IconUnlock
} from '../components/Icons'
import { useApp } from '../state'
import { AIModal } from './reports/AIModal'
import { BatchGenerateModal } from './reports/BatchGenerateModal'

const SECTION_TITLES: { key: ReportSectionKey; num: string; title: string; hint: string }[] = [
  { key: 'overall', num: '01', title: '总体表现', hint: '数据事实：总分得分率、班级平均对比与数据完整性' },
  { key: 'subjects', num: '02', title: '学科表现', hint: '各科得分率、班级平均与相对强弱' },
  { key: 'trend', num: '03', title: '趋势变化', hint: '近三次考试的总分得分率变化' },
  { key: 'causes', num: '04', title: '可能原因', hint: 'AI 推测，需教师核实，每条附数据依据' },
  { key: 'teacher', num: '05', title: '教师观察与下一步', hint: '教师填写课堂观察与行动建议' }
]

export function ReportsPage() {
  const app = useApp()
  const {
    state,
    api,
    refresh,
    toast,
    currentClass,
    currentExam,
    focusStudentId,
    setFocusStudentId,
    setPage,
    setGradesTab,
    showModal,
    confirmAction,
    security
  } = app

  const [keyword, setKeyword] = useState('')
  const [selectedStudentId, setSelectedStudentId] = useState<string | null>(null)
  const [reportList, setReportList] = useState<ReportListItem[]>([])
  const [detail, setDetail] = useState<ReportDetail | null>(null)
  const [draft, setDraft] = useState<ReportContent | null>(null)
  const [dirty, setDirty] = useState(false)
  const [saving, setSaving] = useState(false)
  const [templateChoice, setTemplateChoice] = useState<TemplateKey>(state.defaultTemplateKey || 'subject_teacher')
  const [loadingDetail, setLoadingDetail] = useState(false)

  const students = useMemo(() => {
    if (!currentExam) return []
    return state.students
      .filter((s) => s.classId === currentExam.classId)
      .slice()
      .sort((a, b) => a.studentNo.localeCompare(b.studentNo, 'zh-CN', { numeric: true }))
  }, [state.students, currentExam])

  const metricsMap = useMemo(() => {
    if (!currentExam) return new Map<string, StudentMetrics>()
    const map = new Map<string, StudentMetrics>()
    for (const st of students) {
      try {
        map.set(st.id, computeStudentMetrics(state, currentExam.id, st.id))
      } catch {
        /* ignore */
      }
    }
    return map
  }, [state, currentExam, students])

  const hasScores = useMemo(
    () => (currentExam ? state.scores.some((s) => s.examId === currentExam.id && s.status === 'normal') : false),
    [state.scores, currentExam]
  )

  useEffect(() => {
    setSelectedStudentId((prev) => {
      if (prev && students.some((s) => s.id === prev)) return prev
      if (focusStudentId && students.some((s) => s.id === focusStudentId)) return focusStudentId
      return students[0]?.id ?? null
    })
  }, [students, focusStudentId, currentExam?.id])

  const loadList = useCallback(async () => {
    if (!currentExam) {
      setReportList([])
      return
    }
    try {
      const list = await api.listReports(currentExam.id)
      setReportList(list)
    } catch (err) {
      toast(err instanceof Error ? err.message : String(err), 'error')
    }
  }, [api, currentExam, toast])

  useEffect(() => {
    void loadList()
  }, [loadList, state])

  const selectedItem = useMemo(
    () => reportList.find((r) => r.studentId === selectedStudentId) ?? null,
    [reportList, selectedStudentId]
  )

  const loadDetail = useCallback(async () => {
    if (!selectedItem) {
      setDetail(null)
      setDraft(null)
      setDirty(false)
      return
    }
    setLoadingDetail(true)
    try {
      const d = await api.getReport(selectedItem.id)
      setDetail(d)
      setDraft(deepClone(d.content))
      setDirty(false)
      setTemplateChoice(d.report.templateKey)
    } catch (err) {
      toast(err instanceof Error ? err.message : String(err), 'error')
      setDetail(null)
    } finally {
      setLoadingDetail(false)
    }
  }, [api, selectedItem, toast])

  useEffect(() => {
    // 切换学生时先清空上一份报告，避免短暂显示错位
    setDetail(null)
    setDraft(null)
    setDirty(false)
    void loadDetail()
  }, [selectedStudentId])

  useEffect(() => {
    void loadDetail()
  }, [selectedItem?.id, selectedItem?.updatedAt])

  useEffect(() => {
    if (!detail) setTemplateChoice(state.defaultTemplateKey || 'subject_teacher')
  }, [detail, state.defaultTemplateKey])

  const selectedStudent = students.find((s) => s.id === selectedStudentId) ?? null
  const selectedMetrics = selectedStudentId ? metricsMap.get(selectedStudentId) ?? null : null
  const locked = detail?.report.status === 'confirmed'

  const filteredStudents = useMemo(() => {
    const k = keyword.trim().toLowerCase()
    if (!k) return students
    return students.filter((s) => s.name.toLowerCase().includes(k) || s.studentNo.toLowerCase().includes(k))
  }, [students, keyword])

  const updateDraft = (mutator: (c: ReportContent) => void) => {
    setDraft((prev) => {
      if (!prev) return prev
      const next = deepClone(prev)
      mutator(next)
      return next
    })
    setDirty(true)
  }

  const saveDraft = useCallback(
    async (silent = false): Promise<ReportDetail | null> => {
      if (!detail || !draft) return detail
      if (detail.report.status === 'confirmed') return detail
      setSaving(true)
      try {
        const content = deepClone(draft)
        content.teacherNote = content.sections.teacher.body
        const updated = await api.updateReport(detail.report.id, { content })
        await refresh()
        setDetail(updated)
        setDraft(deepClone(updated.content))
        setDirty(false)
        if (!silent) toast('草稿已保存', 'success')
        return updated
      } catch (err) {
        toast(err instanceof Error ? err.message : String(err), 'error')
        return null
      } finally {
        setSaving(false)
      }
    },
    [api, detail, draft, refresh, toast]
  )

  const generateOne = async (templateKey: TemplateKey = templateChoice) => {
    if (!currentExam || !selectedStudentId) return
    try {
      const list = await api.generateDataReports({
        classId: currentExam.classId,
        examId: currentExam.id,
        studentIds: [selectedStudentId],
        templateKey
      })
      await refresh()
      await loadList()
      if (list[0]) {
        const d = await api.getReport(list[0].report.id)
        setDetail(d)
        setDraft(deepClone(d.content))
        setDirty(false)
        setTemplateChoice(d.report.templateKey)
      }
      toast('已生成数据版报告草稿', 'success')
    } catch (err) {
      toast(err instanceof Error ? err.message : String(err), 'error')
    }
  }

  const changeTemplate = async (nextKey: TemplateKey) => {
    setTemplateChoice(nextKey)
    if (!detail) return
    if (detail.report.status === 'confirmed') {
      toast('报告已确认锁定，请先解锁后再切换模板', 'error')
      return
    }
    if (detail.report.templateKey === nextKey) return
    const tpl = getTemplate(nextKey)
    const ok = await confirmAction({
      title: '切换报告模板',
      message: `将按“${tpl.name}”重新生成本份报告的数据版内容，并保留教师备注。当前未保存的编辑会先保存。确认切换？`,
      confirmText: '切换并重新生成'
    })
    if (!ok) {
      setTemplateChoice(detail.report.templateKey)
      return
    }
    if (dirty) await saveDraft(true)
    await generateOne(nextKey)
  }

  const openBatch = () => {
    showModal({
      title: '批量生成学习报告',
      subtitle: '选择学生、模板与报告类型；可取消剩余任务，失败项可重试，已确认报告不会被覆盖。',
      size: 'xl',
      body: (close) => (
        <BatchGenerateModal
          close={close}
          onDone={async () => {
            await loadList()
            await loadDetail()
          }}
        />
      )
    })
  }

  const openAI = async (sectionKey?: ReportSectionKey) => {
    if (!currentExam || !selectedStudentId) return
    let targetDetail = detail
    if (targetDetail && targetDetail.report.status === 'confirmed') {
      toast('报告已确认锁定，请先解锁后再使用 AI 补充', 'error')
      return
    }
    if (targetDetail && dirty) {
      const saved = await saveDraft(true)
      if (!saved) return
      targetDetail = saved
    }
    if (!targetDetail) {
      await generateOne(templateChoice)
      const list = await api.listReports(currentExam.id)
      const item = list.find((r) => r.studentId === selectedStudentId)
      if (!item) {
        toast('请先生成数据版报告草稿', 'error')
        return
      }
      targetDetail = await api.getReport(item.id)
      setDetail(targetDetail)
      setDraft(deepClone(targetDetail.content))
      setDirty(false)
    }
    const reportId = targetDetail.report.id
    showModal({
      title: sectionKey ? `重写本节 · ${SECTION_TITLES.find((s) => s.key === sectionKey)?.title}` : '用 AI 补充成因分析',
      subtitle: 'AI 只给出可验证假设，需教师核实；失败不会修改已有内容。',
      size: 'lg',
      body: (close) => (
        <AIModal
          reportId={reportId}
          sectionKey={sectionKey}
          close={close}
          onDone={async () => {
            await loadList()
            await loadDetail()
          }}
        />
      )
    })
  }

  const confirmLock = async () => {
    if (!detail) return
    if (dirty) {
      const saved = await saveDraft(true)
      if (!saved) return
    }
    const ok = await confirmAction({
      title: '确认并锁定报告',
      message: (
        <div>
          <p>
            确认后，<b>{selectedStudent?.name}</b> 的报告将标记为“已确认”并锁定为只读。
          </p>
          <p className="muted">仍可随时点击“解锁修改”恢复草稿状态；导出 PDF 时会显示“已确认”。</p>
        </div>
      ),
      confirmText: '确认并锁定'
    })
    if (!ok) return
    try {
      const updated = await api.confirmReport(detail.report.id)
      await refresh()
      setDetail(updated)
      setDraft(deepClone(updated.content))
      setDirty(false)
      await loadList()
      toast('报告已确认并锁定', 'success')
    } catch (err) {
      toast(err instanceof Error ? err.message : String(err), 'error')
    }
  }

  const unlock = async () => {
    if (!detail) return
    try {
      const updated = await api.unlockReport(detail.report.id)
      await refresh()
      setDetail(updated)
      setDraft(deepClone(updated.content))
      await loadList()
      toast('已解锁，可继续修改', 'info')
    } catch (err) {
      toast(err instanceof Error ? err.message : String(err), 'error')
    }
  }

  const exportPdf = async () => {
    if (!detail) return
    if (dirty) {
      const saved = await saveDraft(true)
      if (!saved) return
    }
    const ok = await confirmAction({
      title: '导出 PDF · 敏感信息提示',
      confirmText: '继续导出',
      message: (
        <div>
          <p>导出的 PDF 将包含学生姓名、学号、成绩与教师观察等敏感信息。</p>
          <ul className="confirm-list">
            <li>文件保存到你在系统对话框中选择的位置，应用不保留副本、不上传。</li>
            <li>文件名不含学生姓名；请妥善保管导出文件。</li>
            <li>报告为教学辅助材料，AI 内容为推测，需教师核实。</li>
          </ul>
        </div>
      )
    })
    if (!ok) return
    try {
      const res = await api.exportReportPdf(detail.report.id)
      if (res.canceled) {
        toast('已取消导出', 'info')
      } else {
        toast(res.path && res.path !== '浏览器打印对话框' ? `PDF 已保存：${res.path}` : '已打开打印窗口，请选择“另存为 PDF”', 'success')
      }
    } catch (err) {
      toast(err instanceof Error ? err.message : String(err), 'error')
    }
  }

  if (!currentClass) {
    return (
      <div className="page-reports">
        <div className="empty-card">
          <h3>请先创建班级</h3>
          <p>学习报告属于班级中的学生与考试。</p>
        </div>
      </div>
    )
  }

  if (!currentExam) {
    return (
      <div className="page-reports">
        <div className="empty-card">
          <span className="icon-tile peach">
            <IconFile size={22} />
          </span>
          <h3>先创建考试并导入成绩</h3>
          <p>学习报告基于考试数据生成：先配置考试科目，再导入成绩。</p>
          <button
            className="btn btn-primary"
            type="button"
            onClick={() => {
              setGradesTab('sheet')
              setPage('grades')
            }}
          >
            去成绩中心 <IconArrow size={15} />
          </button>
        </div>
      </div>
    )
  }

  if (!hasScores || students.length === 0) {
    return (
      <div className="page-reports">
        <div className="empty-card">
          <span className="icon-tile peach">
            <IconFile size={22} />
          </span>
          <h3>{students.length === 0 ? '班级还没有学生' : '还没有可生成报告的考试成绩'}</h3>
          <p>
            {students.length === 0
              ? '请先在成绩中心添加学生或通过成绩导入自动创建。'
              : '导入成绩后，可一键为全班生成数据版报告，再按需用 AI 补充成因分析。'}
          </p>
          <div className="action-group">
            <button
              className="btn btn-primary"
              type="button"
              onClick={() => {
                setGradesTab('import')
                setPage('grades')
              }}
            >
              去导入成绩 <IconArrow size={15} />
            </button>
            {security.isWeb && (
              <button
                className="btn"
                type="button"
                onClick={async () => {
                  try {
                    await api.loadSampleData()
                    await refresh()
                    toast('已载入虚构示例数据', 'success')
                  } catch (err) {
                    toast(err instanceof Error ? err.message : String(err), 'error')
                  }
                }}
              >
                载入示例数据（虚构）
              </button>
            )}
          </div>
        </div>
      </div>
    )
  }

  const m = detail?.metrics.student ?? selectedMetrics
  const showRank = detail?.metrics.rules.showRank && m?.rank != null

  return (
    <div className="page-reports">
      <div className="page-head">
        <div>
          <div className="eyebrow">学情报告 · {currentClass.name} / {currentExam.name}</div>
          <h2>先看数据，再谈原因</h2>
          <p>数据事实由本地计算，AI 只补充可验证的成因假设；每份报告都需要教师审阅、修改、确认。</p>
        </div>
        <div className="page-actions">
          <button className="btn btn-primary" type="button" onClick={openBatch}>
            <IconSparkles size={16} />
            <span>批量生成报告</span>
          </button>
        </div>
      </div>

      <div className="report-layout">
        <aside className="student-list-panel">
          <div className="student-list-head">
            <div className="search-box">
              <IconSearch size={15} />
              <input value={keyword} onChange={(e) => setKeyword(e.target.value)} placeholder="搜索学生" />
            </div>
            <span className="small muted">
              共 {students.length} 人 · 已生成 {reportList.length} 份
            </span>
          </div>
          <div className="student-list">
            {filteredStudents.map((st) => {
              const mm = metricsMap.get(st.id)
              const rep = reportList.find((r) => r.studentId === st.id)
              return (
                <button
                  key={st.id}
                  type="button"
                  className={`student-item ${st.id === selectedStudentId ? 'active' : ''}`}
                  onClick={() => {
                    setSelectedStudentId(st.id)
                    setFocusStudentId(st.id)
                  }}
                >
                  <span className="student-avatar">{st.name.slice(0, 1)}</span>
                  <span className="student-item-main">
                    <span className="student-item-name">
                      {st.name}
                      <small>{st.studentNo}</small>
                      {rep?.status === 'confirmed' && <span className="dot-badge ok" title="已确认" />}
                    </span>
                    <span className="student-item-meta">
                      <span>总分 {pct(mm?.totalRate)}</span>
                      {mm?.complete && mm.totalDelta != null ? (
                        <span className={mm.totalDelta >= 0 ? 'up' : 'down'}>{pp(mm.totalDelta)}</span>
                      ) : (
                        <span>{mm?.complete ? '暂无对比' : '不完整'}</span>
                      )}
                    </span>
                  </span>
                  <span className="student-item-right">
                    {rep ? (
                      <span className={`tag ${rep.mode === 'ai' ? 'blue' : 'gray'} xs`}>{rep.mode === 'ai' ? 'AI' : '数据'}</span>
                    ) : (
                      <span className="tag gray xs">未生成</span>
                    )}
                    {mm && !mm.complete && <span className="tag gold xs">{mm.normalCount}/{mm.totalSubjectCount}</span>}
                  </span>
                </button>
              )
            })}
            {filteredStudents.length === 0 && <div className="empty-inline">没有匹配的学生</div>}
          </div>
        </aside>

        <main className="report-main">
          {!selectedStudent ? (
            <div className="empty-card">
              <h3>选择左侧学生查看报告</h3>
            </div>
          ) : (
            <>
              <div className="report-toolbar panel">
                <div className="report-toolbar-left">
                  <div className="report-student-head">
                    <span className="student-avatar lg">{selectedStudent.name.slice(0, 1)}</span>
                    <div>
                      <h3>
                        {selectedStudent.name} <small>学号 {selectedStudent.studentNo}</small>
                      </h3>
                      <div className="report-badges">
                        {detail ? (
                          <>
                            <span className={`tag ${detail.report.status === 'confirmed' ? 'green' : 'gray'}`}>
                              {detail.report.status === 'confirmed' ? (
                                <>
                                  <IconLock size={12} /> 已确认
                                </>
                              ) : (
                                '草稿'
                              )}
                            </span>
                            <span className={`tag ${detail.report.mode === 'ai' ? 'blue' : 'gray'}`}>
                              {detail.report.mode === 'ai' ? 'AI 辅助版' : '数据版'}
                            </span>
                            {detail.modelInfo.providerType !== 'none' && (
                              <span className="muted small">
                                {detail.modelInfo.modelName} · {detail.modelInfo.anonymized ? '已匿名化' : '未匿名化'}
                              </span>
                            )}
                          </>
                        ) : (
                          <span className="tag gold">尚未生成报告</span>
                        )}
                      </div>
                    </div>
                  </div>
                  <label className="inline-field template-select">
                    <span>模板</span>
                    <select
                      value={detail?.report.templateKey ?? templateChoice}
                      onChange={(e) => void changeTemplate(e.target.value as TemplateKey)}
                      disabled={locked}
                    >
                      {TEMPLATES.map((t) => (
                        <option key={t.key} value={t.key}>
                          {t.name}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                <div className="report-toolbar-actions">
                  {!detail ? (
                    <button className="btn btn-primary" type="button" onClick={() => void generateOne(templateChoice)}>
                      <IconSparkles size={16} />
                      <span>生成数据版报告</span>
                    </button>
                  ) : (
                    <>
                      {!locked && (
                        <button className="btn" type="button" onClick={() => void saveDraft(false)} disabled={!dirty || saving}>
                          <IconSave size={15} />
                          <span>{saving ? '保存中…' : dirty ? '保存草稿' : '已保存'}</span>
                        </button>
                      )}
                      {!locked ? (
                        <button className="btn" type="button" onClick={() => void openAI()}>
                          <IconSparkles size={15} />
                          <span>{detail.report.mode === 'ai' ? '重新补充 AI 分析' : '用 AI 补充成因分析'}</span>
                        </button>
                      ) : (
                        <button className="btn" type="button" onClick={() => void unlock()}>
                          <IconUnlock size={15} />
                          <span>解锁修改</span>
                        </button>
                      )}
                      {!locked && (
                        <button className="btn btn-primary" type="button" onClick={() => void confirmLock()}>
                          <IconCheck size={15} />
                          <span>确认并锁定</span>
                        </button>
                      )}
                      <button className="btn" type="button" onClick={() => void exportPdf()}>
                        <IconDownload size={15} />
                        <span>导出 PDF</span>
                      </button>
                    </>
                  )}
                </div>
              </div>

              {loadingDetail && !detail && <div className="panel loading-panel">正在读取报告…</div>}

              {detail && draft && m && (
                <>
                  {!m.complete && (
                    <div className="notice warn">
                      <IconAlert size={16} />
                      <div>
                        <b>数据不完整：{m.missingSubjects.map((x) => `${x.name}${x.status === 'absent' ? '缺考' : x.status === 'exempt' ? '免考' : '未录入'}`).join('、')}</b>
                        <p>缺考 / 免考 / 未录入不参与平均分、得分率与排名；本次不计算总分趋势，AI 也不会对缺失科目做推断。</p>
                      </div>
                    </div>
                  )}
                  {locked && (
                    <div className="notice info compact">
                      <IconLock size={15} />
                      <span>报告已确认并锁定为只读；如需修改或重新生成，请点击“解锁修改”。</span>
                    </div>
                  )}

                  <div className="metric-grid report-metrics">
                    <div className="metric-card">
                      <span>总分得分率</span>
                      <b>{pct(m.totalRate)}</b>
                      <small>{m.complete ? `${m.normalCount}/${m.totalSubjectCount} 科完整` : '非全科，仅参考已录入科目'}</small>
                    </div>
                    <div className="metric-card">
                      <span>班级平均</span>
                      <b>{pct(m.classAvgRate)}</b>
                      <small>{m.classDiff != null ? `较班级平均 ${pp(m.classDiff)}` : '仅完整总分参与'}</small>
                    </div>
                    <div className="metric-card">
                      <span>较上次考试</span>
                      <b>{m.totalDelta != null ? pp(m.totalDelta) : '—'}</b>
                      <small>{m.prevRate != null ? `上次 ${pct(m.prevRate)}` : '暂无对比'}</small>
                    </div>
                    <div className="metric-card">
                      <span>{showRank ? '班级位次（仅内部）' : '数据完整性'}</span>
                      <b>{showRank ? `${m.rank}/${m.rankTotal}` : m.dataCompleteness}</b>
                      <small>
                        {showRank
                          ? m.percentile != null
                            ? `百分位 ${m.percentile.toFixed(0)}%`
                            : '有效人数不足 2 人'
                          : m.complete
                            ? '全部科目正常录入'
                            : `缺失：${m.missingSubjects.map((x) => x.name).join('、')}`}
                      </small>
                    </div>
                  </div>

                  <div className="report-summary-chips">
                    {m.strong && (
                      <span className="summary-chip strong">
                        相对优势：{m.strong.name} {pct(m.strong.rate)}（较个人均 {pp(m.strong.diffPersonal)}）
                      </span>
                    )}
                    {m.weak && (
                      <span className="summary-chip weak">
                        相对薄弱：{m.weak.name} {pct(m.weak.rate)}（较个人均 {pp(m.weak.diffPersonal)}）
                      </span>
                    )}
                    {!m.strong && !m.weak && m.normalCount > 0 && (
                      <span className="summary-chip balanced">各科差距在阈值内，发展较均衡</span>
                    )}
                    <span className="summary-chip">模板：{detail.template.name}</span>
                  </div>

                  {/* 01 总体表现 */}
                  <ReportSection
                    num="01"
                    title="总体表现"
                    hint={SECTION_TITLES[0].hint}
                    aiBadge={draft.sections.overall.aiGenerated}
                    locked={locked}
                    onRewrite={() => void openAI('overall')}
                  >
                    {locked ? (
                      <p className="section-text">{draft.sections.overall.body}</p>
                    ) : (
                      <textarea
                        className="section-textarea"
                        value={draft.sections.overall.body}
                        rows={3}
                        onChange={(e) => updateDraft((c) => { c.sections.overall.body = e.target.value; c.sections.overall.editedByTeacher = true })}
                        aria-label="总体表现正文"
                      />
                    )}
                    {draft.sections.overall.aiNarrative && (
                      <div className="ai-narrative">
                        <div className="ai-narrative-head">
                          <IconSparkles size={14} /> AI 补充叙述（需教师核实）
                        </div>
                        {locked ? (
                          <p>{draft.sections.overall.aiNarrative}</p>
                        ) : (
                          <textarea
                            value={draft.sections.overall.aiNarrative}
                            rows={2}
                            onChange={(e) => updateDraft((c) => { c.sections.overall.aiNarrative = e.target.value })}
                            aria-label="AI 补充叙述"
                          />
                        )}
                      </div>
                    )}
                    <EvidenceChips items={draft.sections.overall.evidence} />
                  </ReportSection>

                  {/* 02 学科表现 */}
                  <ReportSection
                    num="02"
                    title="学科表现"
                    hint={SECTION_TITLES[1].hint}
                    aiBadge={draft.sections.subjects.aiGenerated}
                    locked={locked}
                    onRewrite={() => void openAI('subjects')}
                  >
                    <div className="subject-bars">
                      {m.subjects.map((s) => (
                        <div key={s.subjectId} className={`subject-bar-row ${s.status !== 'normal' ? 'missing' : ''}`}>
                          <div className="subject-bar-label">
                            <b>{s.name}</b>
                            <small>{s.status === 'normal' ? `${s.score} / ${s.fullScore}` : { absent: '缺考', exempt: '免考', missing: '未录入' }[s.status]}</small>
                          </div>
                          <div className="subject-bar-track">
                            <div className="subject-bar-fill" style={{ width: `${Math.max(0, Math.min(100, (s.rate ?? 0) * 100))}%` }} />
                            {s.classAvgRate != null && (
                              <span className="class-avg-marker" style={{ left: `${Math.min(100, s.classAvgRate * 100)}%` }} title={`班级平均 ${pct(s.classAvgRate)}`} />
                            )}
                          </div>
                          <div className="subject-bar-value">
                            <b>{pct(s.rate)}</b>
                            {s.isStrength && <span className="tag green xs">相对优势</span>}
                            {s.isWeak && <span className="tag orange xs">相对薄弱</span>}
                            {s.diffClass != null && <small>较班级 {pp(s.diffClass)}</small>}
                          </div>
                        </div>
                      ))}
                      <div className="bar-legend">
                        <span><i className="legend-fill" /> 个人得分率</span>
                        <span><i className="legend-marker" /> 班级平均</span>
                      </div>
                    </div>
                    {locked ? (
                      <p className="section-text">{draft.sections.subjects.body}</p>
                    ) : (
                      <textarea
                        className="section-textarea"
                        value={draft.sections.subjects.body}
                        rows={3}
                        onChange={(e) => updateDraft((c) => { c.sections.subjects.body = e.target.value; c.sections.subjects.editedByTeacher = true })}
                        aria-label="学科表现正文"
                      />
                    )}
                    {draft.sections.subjects.aiNarrative && (
                      <div className="ai-narrative">
                        <div className="ai-narrative-head">
                          <IconSparkles size={14} /> AI 补充叙述（需教师核实）
                        </div>
                        {locked ? (
                          <p>{draft.sections.subjects.aiNarrative}</p>
                        ) : (
                          <textarea
                            value={draft.sections.subjects.aiNarrative}
                            rows={2}
                            onChange={(e) => updateDraft((c) => { c.sections.subjects.aiNarrative = e.target.value })}
                            aria-label="学科表现 AI 补充"
                          />
                        )}
                      </div>
                    )}
                    <EvidenceChips items={draft.sections.subjects.evidence} />
                  </ReportSection>

                  {/* 03 趋势变化 */}
                  <ReportSection
                    num="03"
                    title="趋势变化"
                    hint={SECTION_TITLES[2].hint}
                    aiBadge={draft.sections.trend.aiGenerated}
                    locked={locked}
                    onRewrite={() => void openAI('trend')}
                  >
                    <TrendChart trend={m.trend} note={m.trendNote} />
                    {locked ? (
                      <p className="section-text">{draft.sections.trend.body}</p>
                    ) : (
                      <textarea
                        className="section-textarea"
                        value={draft.sections.trend.body}
                        rows={2}
                        onChange={(e) => updateDraft((c) => { c.sections.trend.body = e.target.value; c.sections.trend.editedByTeacher = true })}
                        aria-label="趋势变化正文"
                      />
                    )}
                    {draft.sections.trend.aiNarrative && (
                      <div className="ai-narrative">
                        <div className="ai-narrative-head">
                          <IconSparkles size={14} /> AI 补充叙述（需教师核实）
                        </div>
                        {locked ? (
                          <p>{draft.sections.trend.aiNarrative}</p>
                        ) : (
                          <textarea
                            value={draft.sections.trend.aiNarrative}
                            rows={2}
                            onChange={(e) => updateDraft((c) => { c.sections.trend.aiNarrative = e.target.value })}
                            aria-label="趋势变化 AI 补充"
                          />
                        )}
                      </div>
                    )}
                    <EvidenceChips items={draft.sections.trend.evidence} />
                  </ReportSection>

                  {/* 04 可能原因 */}
                  <ReportSection
                    num="04"
                    title="可能原因"
                    hint={SECTION_TITLES[3].hint}
                    aiBadge={draft.sections.causes.aiGenerated}
                    aiDisclaimer
                    locked={locked}
                    onRewrite={() => void openAI('causes')}
                  >
                    {draft.sections.causes.hypotheses.length === 0 ? (
                      <div className="causes-empty">
                        <p>{draft.sections.causes.body}</p>
                        {!locked && (
                          <button className="btn btn-sm btn-primary" type="button" onClick={() => void openAI('causes')}>
                            <IconSparkles size={15} />
                            <span>用 AI 补充成因分析</span>
                          </button>
                        )}
                      </div>
                    ) : (
                      <div className="hypothesis-list">
                        {draft.sections.causes.hypotheses.map((h, idx) => (
                          <div key={h.id} className="hypothesis-card">
                            <div className="hypothesis-head">
                              <span className="hypothesis-num">{idx + 1}</span>
                              {locked ? (
                                <b>{h.title}</b>
                              ) : (
                                <input
                                  className="hypothesis-title-input"
                                  value={h.title}
                                  onChange={(e) => updateDraft((c) => { c.sections.causes.hypotheses[idx].title = e.target.value })}
                                  aria-label="假设标题"
                                />
                              )}
                              <span className="tag orange xs">AI 推测，需教师核实</span>
                              {!locked && (
                                <button
                                  className="icon-btn danger sm"
                                  type="button"
                                  title="删除此假设"
                                  onClick={() => updateDraft((c) => { c.sections.causes.hypotheses.splice(idx, 1) })}
                                >
                                  <IconTrash size={14} />
                                </button>
                              )}
                            </div>
                            {locked ? (
                              <p>{h.body}</p>
                            ) : (
                              <textarea
                                value={h.body}
                                rows={2}
                                onChange={(e) => updateDraft((c) => { c.sections.causes.hypotheses[idx].body = e.target.value })}
                                aria-label="假设内容"
                              />
                            )}
                            <EvidenceChips items={h.evidence} prefix="依据" />
                          </div>
                        ))}
                      </div>
                    )}
                    <div className="disclaimer-line">
                      <IconAlert size={14} />
                      <span>{draft.sections.causes.disclaimer}</span>
                    </div>
                  </ReportSection>

                  {/* 05 教师观察与下一步 */}
                  <ReportSection
                    num="05"
                    title="教师观察与下一步"
                    hint={SECTION_TITLES[4].hint}
                    aiBadge={draft.sections.teacher.aiGenerated}
                    locked={locked}
                    onRewrite={() => void openAI('teacher')}
                  >
                    {locked ? (
                      <p className="section-text pre-line">{draft.sections.teacher.body || '教师尚未填写观察与下一步。'}</p>
                    ) : (
                      <textarea
                        className="section-textarea"
                        value={draft.sections.teacher.body}
                        rows={4}
                        placeholder="填写课堂观察、作业情况与下一步计划；请勿填写与教学无关的敏感信息。"
                        onChange={(e) => updateDraft((c) => { c.sections.teacher.body = e.target.value; c.sections.teacher.editedByTeacher = true })}
                        aria-label="教师观察与下一步"
                      />
                    )}
                    {draft.sections.teacher.aiNextSteps.length > 0 && (
                      <div className="ai-next-steps">
                        <div className="ai-narrative-head">
                          <IconSparkles size={14} /> AI 建议的下一步（需教师核实）
                        </div>
                        <ol>
                          {draft.sections.teacher.aiNextSteps.map((step, idx) => (
                            <li key={idx}>
                              <span>{step}</span>
                              {!locked && (
                                <button
                                  className="icon-btn danger sm"
                                  type="button"
                                  title="删除此建议"
                                  onClick={() => updateDraft((c) => { c.sections.teacher.aiNextSteps.splice(idx, 1) })}
                                >
                                  <IconTrash size={13} />
                                </button>
                              )}
                            </li>
                          ))}
                        </ol>
                      </div>
                    )}
                  </ReportSection>

                  <div className="report-foot-actions">
                    {!locked ? (
                      <>
                        <button className="btn" type="button" onClick={() => void saveDraft(false)} disabled={!dirty || saving}>
                          <IconSave size={15} />
                          <span>{saving ? '保存中…' : '保存草稿'}</span>
                        </button>
                        <button className="btn btn-primary" type="button" onClick={() => void confirmLock()}>
                          <IconCheck size={15} />
                          <span>确认并锁定</span>
                        </button>
                      </>
                    ) : (
                      <button className="btn" type="button" onClick={() => void unlock()}>
                        <IconUnlock size={15} />
                        <span>解锁修改</span>
                      </button>
                    )}
                    <button className="btn" type="button" onClick={() => void exportPdf()}>
                      <IconDownload size={15} />
                      <span>导出 PDF</span>
                    </button>
                  </div>
                </>
              )}

              {!detail && !loadingDetail && selectedStudent && (
                <div className="panel report-placeholder">
                  <span className="icon-tile peach">
                    <IconFile size={22} />
                  </span>
                  <h3>{selectedStudent.name} 的报告尚未生成</h3>
                  <p>
                    先生成数据版报告（本地计算，不调用模型）；之后可用 AI 补充可验证的成因假设，或由你直接填写观察与建议。
                  </p>
                  {selectedMetrics && (
                    <div className="placeholder-metrics">
                      <span>总分得分率 {pct(selectedMetrics.totalRate)}</span>
                      <span>班级平均 {pct(selectedMetrics.classAvgRate)}</span>
                      <span>数据完整性 {selectedMetrics.dataCompleteness}</span>
                      {selectedMetrics.strong && <span>相对优势：{selectedMetrics.strong.name}</span>}
                      {selectedMetrics.weak && <span>相对薄弱：{selectedMetrics.weak.name}</span>}
                    </div>
                  )}
                  <div className="action-group">
                    <button className="btn btn-primary btn-lg" type="button" onClick={() => void generateOne(templateChoice)}>
                      <IconSparkles size={17} />
                      <span>生成数据版报告</span>
                    </button>
                    <button className="btn btn-lg" type="button" onClick={openBatch}>
                      批量生成
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </main>
      </div>
    </div>
  )
}

function ReportSection({
  num,
  title,
  hint,
  aiBadge,
  aiDisclaimer,
  locked,
  onRewrite,
  children
}: {
  num: string
  title: string
  hint: string
  aiBadge?: boolean
  aiDisclaimer?: boolean
  locked: boolean
  onRewrite?: () => void
  children: ReactNode
}) {
  return (
    <section className="report-section">
      <div className="report-section-head">
        <div className="report-section-title">
          <span className="section-num">{num}</span>
          <div>
            <h4>
              {title}
              {aiDisclaimer && <span className="tag orange xs" style={{ marginLeft: 8 }}>AI 推测，需教师核实</span>}
              {aiBadge && !aiDisclaimer && <span className="tag blue xs" style={{ marginLeft: 8 }}>含 AI 补充</span>}
            </h4>
            <p>{hint}</p>
          </div>
        </div>
        {!locked && onRewrite && (
          <button className="btn btn-xs" type="button" onClick={onRewrite}>
            <IconRefresh size={13} />
            <span>重新生成本节</span>
          </button>
        )}
      </div>
      <div className="report-section-body">{children}</div>
    </section>
  )
}

function EvidenceChips({ items, prefix = '依据' }: { items: string[]; prefix?: string }) {
  if (!items?.length) return null
  return (
    <div className="evidence-chips">
      {items.map((e, i) => (
        <span key={`${e}-${i}`} className="evidence-chip">
          {prefix}：{e}
        </span>
      ))}
    </div>
  )
}

function TrendChart({ trend, note }: { trend: StudentMetrics['trend']; note: string }) {
  const width = 560
  const height = 170
  const padX = 52
  const padTop = 18
  const padBottom = 34
  const plotW = width - padX * 2
  const plotH = height - padTop - padBottom
  const points = trend.map((t, i) => {
    const x = trend.length === 1 ? width / 2 : padX + (plotW * i) / (trend.length - 1)
    const rate = t.rate != null ? Math.max(0, Math.min(1, t.rate)) : null
    const y = rate != null ? padTop + plotH * (1 - rate) : null
    return { ...t, x, y, rate }
  })
  const linePoints = points.filter((p) => p.y != null).map((p) => `${p.x},${p.y}`).join(' ')
  return (
    <div className="trend-chart">
      <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label="近三次考试总分得分率趋势">
        {[0, 0.25, 0.5, 0.75, 1].map((g) => {
          const y = padTop + plotH * (1 - g)
          return (
            <g key={g}>
              <line x1={padX} x2={width - padX} y1={y} y2={y} stroke="#e4ece2" strokeWidth="1" strokeDasharray={g === 0 ? undefined : '3 4'} />
              <text x={padX - 8} y={y + 4} textAnchor="end" fontSize="10" fill="#8b9891">
                {Math.round(g * 100)}%
              </text>
            </g>
          )
        })}
        {linePoints && <polyline points={linePoints} fill="none" stroke="#2f7a62" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />}
        {points.map((p) => (
          <g key={p.examId}>
            {p.y != null ? (
              <>
                <circle cx={p.x} cy={p.y} r="5" fill="#ffffff" stroke="#2f7a62" strokeWidth="2.5" />
                <text x={p.x} y={(p.y ?? 0) - 10} textAnchor="middle" fontSize="11" fontWeight="700" fill="#235a48">
                  {pct(p.rate)}
                </text>
              </>
            ) : (
              <text x={p.x} y={padTop + plotH - 8} textAnchor="middle" fontSize="10" fill="#b08a45">
                不可比
              </text>
            )}
            <text x={p.x} y={height - 14} textAnchor="middle" fontSize="11" fill="#52635b">
              {p.label}
            </text>
            <text x={p.x} y={height - 2} textAnchor="middle" fontSize="9.5" fill="#94a19a">
              {p.examDate || ''}
            </text>
          </g>
        ))}
      </svg>
      <p className="trend-note">{note}</p>
    </div>
  )
}
