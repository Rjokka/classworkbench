import { useMemo } from 'react'
import { computeClassStats } from '@shared/metrics'
import { pct } from '@shared/utils'
import { openClassManager } from '../components/ClassManager'
import {
  IconArrow,
  IconBook,
  IconCalendar,
  IconCheck,
  IconFile,
  IconLeaf,
  IconLock,
  IconPlus,
  IconSeat,
  IconShield,
  IconSparkles,
  IconUpload
} from '../components/Icons'
import { useApp } from '../state'

export function HomePage() {
  const app = useApp()
  const {
    state,
    security,
    currentClass,
    currentExam,
    setPage,
    setGradesTab,
    setFocusStudentId,
    showModal,
    refresh,
    toast
  } = app

  const classStudents = useMemo(
    () => (currentClass ? state.students.filter((s) => s.classId === currentClass.id) : []),
    [state.students, currentClass]
  )
  const activeStudents = classStudents.filter((s) => s.status === 'active')
  const classExams = useMemo(
    () => (currentClass ? state.exams.filter((e) => e.classId === currentClass.id && !e.isArchived).sort((a, b) => (a.examDate < b.examDate ? 1 : -1)) : []),
    [state.exams, currentClass]
  )

  const examStats = useMemo(() => {
    if (!currentExam) return null
    try {
      return computeClassStats(state, currentExam.id)
    } catch {
      return null
    }
  }, [state, currentExam])

  const scoreCount = currentExam ? state.scores.filter((s) => s.examId === currentExam.id && s.status === 'normal').length : 0
  const expectedScores = currentExam
    ? state.examSubjects.filter((es) => es.examId === currentExam.id).length * activeStudents.length
    : 0
  const imported = scoreCount > 0
  const examReports = currentExam ? state.reports.filter((r) => r.examId === currentExam.id) : []
  const confirmedReports = examReports.filter((r) => r.status === 'confirmed').length
  const draftReports = examReports.length - confirmedReports

  const activePlan = currentClass ? state.seatingPlans.find((p) => p.classId === currentClass.id && p.isActive) ?? state.seatingPlans.find((p) => p.classId === currentClass.id) : null
  const planSeats = activePlan ? state.seats.filter((s) => s.planId === activePlan.id) : []
  const seatedCount = planSeats.filter((s) => s.studentId).length
  const unseatedCount = Math.max(0, activeStudents.length - seatedCount)

  const goImport = () => {
    setGradesTab('import')
    setPage('grades')
  }
  const goReports = () => setPage('reports')
  const goSeating = () => setPage('seating')

  const loadSample = async () => {
    try {
      await app.api.loadSampleData()
      await refresh()
      toast('已载入虚构示例数据，可开始体验三条主线', 'success')
    } catch (err) {
      toast(err instanceof Error ? err.message : String(err), 'error')
    }
  }

  if (!currentClass) {
    return (
      <div className="page-home">
        <section className="hero-card hero-empty">
          <div className="hero-copy">
            <span className="soft-tag">
              <IconLeaf size={14} /> 从一间教室开始
            </span>
            <h1>
              先把班级建起来，
              <br />
              再让考后工作变轻。
            </h1>
            <p>创建班级后即可导入成绩、生成学情报告，并在 3D 教室里编排座位。学生数据只保存在本机。</p>
            <div className="hero-actions">
              <button className="btn btn-primary btn-lg" type="button" onClick={() => openClassManager(showModal)}>
                <IconPlus size={17} />
                <span>创建班级</span>
              </button>
              {security.isWeb && (
                <button className="btn btn-lg" type="button" onClick={loadSample}>
                  <IconSparkles size={17} />
                  <span>载入示例数据（虚构）</span>
                </button>
              )}
            </div>
          </div>
          <div className="hero-art" aria-hidden="true">
            <div className="art-board">
              <div className="art-line long" />
              <div className="art-line" />
              <div className="art-bars">
                <span style={{ height: '42%' }} />
                <span style={{ height: '68%' }} />
                <span style={{ height: '54%' }} />
                <span style={{ height: '82%' }} />
              </div>
            </div>
            <div className="art-note">
              <IconLeaf size={16} />
              <span>本地优先 · AI 可选</span>
            </div>
          </div>
        </section>
      </div>
    )
  }

  return (
    <div className="page-home">
      <section className="hero-card">
        <div className="hero-copy">
          <span className="soft-tag">
            <IconLeaf size={14} /> {currentClass.schoolYear} 学年 · {currentClass.stage} · {currentClass.name}
          </span>
          <h1>
            把考后工作，
            <br />
            <em>收进一张工作台。</em>
          </h1>
          <p>成绩导入、每个学生的学情报告、3D 座位编排——三条主线在同一间本地优先的教室里完成。数据留在本机，AI 只做辅助。</p>
          <div className="hero-actions">
            <button className="btn btn-primary btn-lg" type="button" onClick={goImport}>
              <IconUpload size={17} />
              <span>{imported ? '继续导入 / 查看成绩' : '从导入成绩开始'}</span>
              <IconArrow size={16} />
            </button>
            <button className="btn btn-lg" type="button" onClick={goReports}>
              <IconFile size={17} />
              <span>查看学情报告</span>
            </button>
            <button className="btn btn-ghost btn-lg" type="button" onClick={goSeating}>
              <IconSeat size={17} />
              <span>打开 3D 教室</span>
            </button>
          </div>
          <div className="hero-meta">
            <span>
              <IconShield size={14} /> 本地加密 · 云端匿名化
            </span>
            <span>
              <IconCheck size={14} /> 原始导入文件不保留
            </span>
            <span>
              <IconCheck size={14} /> 默认无遥测
            </span>
          </div>
        </div>
        <div className="hero-art" aria-hidden="true">
          <div className="art-board">
            <div className="art-board-head">
              <span className="art-dot" />
              <span className="art-dot" />
              <span className="art-dot" />
              <span className="art-title">{currentExam?.name ?? '考后工作台'}</span>
            </div>
            <div className="art-grid">
              <div className="art-seat" />
              <div className="art-seat filled" />
              <div className="art-seat" />
              <div className="art-seat filled" />
              <div className="art-seat filled" />
              <div className="art-seat" />
              <div className="art-seat" />
              <div className="art-seat filled" />
            </div>
            <div className="art-bars">
              <span style={{ height: '42%' }} />
              <span style={{ height: '68%' }} />
              <span style={{ height: '54%' }} />
              <span style={{ height: '82%' }} />
            </div>
          </div>
          <div className="art-note">
            <IconLeaf size={16} />
            <span>先把事实摆清楚，再谈原因</span>
          </div>
        </div>
      </section>

      <section className="journey-cards">
        <article className="journey-card">
          <div className="journey-card-top">
            <span className="icon-tile mint">
              <IconUpload size={19} />
            </span>
            <span className="journey-num">01</span>
          </div>
          <h3>成绩导入</h3>
          <p>把 Excel、CSV 或从表格复制的成绩变成结构化数据；自动校验缺考、免考、未录入与越界分数，可撤销。</p>
          <div className="chip-row">
            <span className="chip">xlsx / csv / 粘贴</span>
            <span className="chip">自动校验</span>
            <span className="chip">可撤销</span>
          </div>
          <div className="journey-card-foot">
            <span className={`status-dot ${imported ? 'ok' : 'warn'}`}>
              {imported ? `已录入 ${scoreCount} 条成绩` : expectedScores ? '待导入成绩' : '尚未配置考试科目'}
            </span>
            <button className="btn btn-sm" type="button" onClick={goImport}>
              {imported ? '查看成绩' : '开始导入'} <IconArrow size={14} />
            </button>
          </div>
        </article>

        <article className="journey-card">
          <div className="journey-card-top">
            <span className="icon-tile peach">
              <IconFile size={19} />
            </span>
            <span className="journey-num">02</span>
          </div>
          <h3>学情报告</h3>
          <p>先给可核对的数据事实与趋势，再由 AI 补充有依据的成因假设；支持数据版与 AI 版，教师确认后锁定并导出 PDF。</p>
          <div className="chip-row">
            <span className="chip">数据版</span>
            <span className="chip accent">AI 成因假设</span>
            <span className="chip">PDF 导出</span>
          </div>
          <div className="journey-card-foot">
            <span className={`status-dot ${examReports.length ? 'ok' : imported ? '' : 'warn'}`}>
              {examReports.length
                ? `已生成 ${examReports.length} 份 · 已确认 ${confirmedReports}${draftReports ? ` · 草稿 ${draftReports}` : ''}`
                : imported
                  ? `可生成 ${activeStudents.length} 份报告`
                  : '等待导入成绩'}
            </span>
            <button className="btn btn-sm" type="button" onClick={goReports}>
              进入报告 <IconArrow size={14} />
            </button>
          </div>
        </article>

        <article className="journey-card">
          <div className="journey-card-top">
            <span className="icon-tile sky">
              <IconSeat size={19} />
            </span>
            <span className="journey-num">03</span>
          </div>
          <h3>3D 座位编排</h3>
          <p>在 3D 教室里拖拽入座、交换、锁定与随机填充；支持俯视与 2D 平面切换，导出高清 PNG 与 A4 横向 PDF。</p>
          <div className="chip-row">
            <span className="chip">3D 教室</span>
            <span className="chip">拖拽交换</span>
            <span className="chip">PNG / PDF</span>
          </div>
          <div className="journey-card-foot">
            <span className={`status-dot ${unseatedCount === 0 && activeStudents.length > 0 ? 'ok' : ''}`}>
              {activeStudents.length ? `${seatedCount} / ${activeStudents.length} 已入座` : '尚无在读学生'}
            </span>
            <button className="btn btn-sm" type="button" onClick={goSeating}>
              打开 3D 教室 <IconArrow size={14} />
            </button>
          </div>
        </article>
      </section>

      <section className="home-grid">
        <div className="panel">
          <div className="panel-head">
            <div>
              <h3>最近考试</h3>
              <p>{currentClass.name} · 共 {classExams.length} 场</p>
            </div>
            <button className="link-btn" type="button" onClick={() => { setGradesTab('sheet'); setPage('grades') }}>
              全部成绩 <IconArrow size={14} />
            </button>
          </div>
          {classExams.length === 0 ? (
            <div className="empty-inline">
              <IconCalendar size={20} />
              <span>还没有考试。前往成绩中心创建考试并配置科目。</span>
            </div>
          ) : (
            <div className="exam-list">
              {classExams.slice(0, 4).map((exam) => {
                const isCurrent = exam.id === currentExam?.id
                const stats = (() => {
                  try {
                    return computeClassStats(state, exam.id)
                  } catch {
                    return null
                  }
                })()
                const count = state.scores.filter((s) => s.examId === exam.id && s.status === 'normal').length
                return (
                  <button
                    key={exam.id}
                    type="button"
                    className={`exam-row ${isCurrent ? 'current' : ''}`}
                    onClick={() => {
                      setFocusStudentId(null)
                      setGradesTab('sheet')
                      setPage('grades')
                    }}
                  >
                    <span className="exam-date">
                      <b>{exam.examDate?.slice(5) || '—'}</b>
                      <small>{exam.examDate?.slice(0, 4) || ''}</small>
                    </span>
                    <span className="exam-main">
                      <b>{exam.name}</b>
                      <small>
                        {exam.examType} · {state.examSubjects.filter((es) => es.examId === exam.id).length} 科 · {count ? `${count} 条成绩` : '尚无成绩'}
                      </small>
                    </span>
                    <span className="exam-metrics">
                      {stats && count > 0 ? (
                        <>
                          <b>{pct(stats.avgTotalRate)}</b>
                          <small>班级平均得分率</small>
                        </>
                      ) : (
                        <small className="muted">待导入</small>
                      )}
                    </span>
                    {isCurrent && <span className="tag green">当前</span>}
                  </button>
                )
              })}
            </div>
          )}
        </div>

        <div className="panel side-panel">
          <div className="panel-head">
            <div>
              <h3>班级概览</h3>
              <p>{currentClass.name}</p>
            </div>
            <button className="icon-btn" type="button" title="管理班级" onClick={() => openClassManager(showModal)}>
              <IconBook size={17} />
            </button>
          </div>
          <div className="overview-grid">
            <div className="overview-item">
              <span>在读学生</span>
              <b>{activeStudents.length}</b>
              <small>共 {classStudents.length} 人</small>
            </div>
            <div className="overview-item">
              <span>当前考试</span>
              <b className="small">{currentExam?.name ?? '未选择'}</b>
              <small>{currentExam?.examDate || '—'}</small>
            </div>
            <div className="overview-item">
              <span>座位方案</span>
              <b className="small">{activePlan?.name ?? '未创建'}</b>
              <small>{activePlan ? `${activePlan.rows} 排 × ${activePlan.cols} 列` : '—'}</small>
            </div>
            <div className="overview-item">
              <span>班级平均得分率</span>
              <b>{pct(examStats?.avgTotalRate)}</b>
              <small>{examStats ? `${examStats.completeCount} 人完整` : '暂无数据'}</small>
            </div>
          </div>
          <div className="tip-card">
            <span className="tip-icon">
              <IconLock size={16} />
            </span>
            <div>
              <b>数据与安全</b>
              <p>{security.note || '本地加密存储，云端模型默认匿名化；导出前提示敏感信息。'}</p>
              <button
                className="link-btn"
                type="button"
                onClick={() => {
                  setPage('settings')
                }}
              >
                查看数据与安全设置 <IconArrow size={13} />
              </button>
            </div>
          </div>
        </div>
      </section>
    </div>
  )
}
