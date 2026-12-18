import { useMemo } from 'react'
import {
  IconBook,
  IconCalendar,
  IconFile,
  IconHome,
  IconLock,
  IconLogo,
  IconSeat,
  IconSettings,
  IconShield,
  IconUpload
} from './components/Icons'
import { openClassManager } from './components/ClassManager'
import { Onboarding } from './pages/Onboarding'
import { HomePage } from './pages/Home'
import { GradesPage } from './pages/Grades'
import { ReportsPage } from './pages/Reports'
import { SeatingPage } from './pages/Seating'
import { SettingsPage } from './pages/Settings'
import { useApp, type PageKey } from './state'

const PAGE_META: Record<PageKey, { title: string; sub: string }> = {
  home: { title: '工作台首页', sub: '把考后工作，收进一张工作台' },
  grades: { title: '成绩中心', sub: '导入成绩、查看统计与单格修正' },
  reports: { title: '学情报告', sub: '先看数据，再谈原因' },
  seating: { title: '3D 座位编排', sub: '拖拽、交换、锁定与导出' },
  settings: { title: '设置', sub: '模型、规则与数据边界' }
}

const NAV: { key: PageKey; label: string; icon: typeof IconHome }[] = [
  { key: 'home', label: '工作台首页', icon: IconHome },
  { key: 'grades', label: '成绩中心', icon: IconUpload },
  { key: 'reports', label: '学情报告', icon: IconFile },
  { key: 'seating', label: '3D 座位编排', icon: IconSeat },
  { key: 'settings', label: '设置', icon: IconSettings }
]

export default function App() {
  const app = useApp()
  const {
    state,
    security,
    warnings,
    page,
    setPage,
    setGradesTab,
    setSettingsTab,
    currentClass,
    currentClassId,
    setCurrentClassId,
    currentExam,
    currentExamId,
    setCurrentExamId,
    showModal
  } = app

  const classExams = useMemo(() => {
    if (!currentClass) return []
    return state.exams
      .filter((e) => e.classId === currentClass.id && !e.isArchived)
      .slice()
      .sort((a, b) => (a.examDate < b.examDate ? 1 : -1))
  }, [state.exams, currentClass])

  const reportCount = useMemo(
    () => (currentExam ? state.reports.filter((r) => r.examId === currentExam.id).length : 0),
    [state.reports, currentExam]
  )

  if (!state.config.onboardingCompleted) {
    return <Onboarding />
  }

  const meta = PAGE_META[page]
  const classStudents = currentClass ? state.students.filter((s) => s.classId === currentClass.id) : []
  const activePlans = currentClass ? state.seatingPlans.filter((p) => p.classId === currentClass.id) : []

  const goImport = () => {
    setGradesTab('import')
    setPage('grades')
  }

  return (
    <div className="app">
      <aside className="sidebar">
        <div className="brand">
          <span className="brand-mark">
            <IconLogo size={24} />
          </span>
          <div className="brand-text">
            <div className="brand-name">ClassWorkbench</div>
            <div className="brand-sub">教师工作台</div>
          </div>
        </div>

        <button
          type="button"
          className={`class-card ${currentClass ? '' : 'empty'}`}
          onClick={() => openClassManager(showModal)}
          title="切换 / 管理班级"
        >
          {currentClass ? (
            <>
              <div className="class-card-top">
                <span className="class-card-name">{currentClass.name}</span>
                <span className="class-card-count">{classStudents.length} 人</span>
              </div>
              <div className="class-card-meta">
                <span>{currentClass.schoolYear} 学年</span>
                <span>{currentClass.stage}</span>
              </div>
            </>
          ) : (
            <>
              <div className="class-card-top">
                <span className="class-card-name">创建班级</span>
                <span className="class-card-count">+</span>
              </div>
              <div className="class-card-meta">
                <span>还没有班级，点击开始</span>
              </div>
            </>
          )}
        </button>

        <nav className="nav" aria-label="主导航">
          <div className="nav-label">工作区</div>
          {NAV.map((item) => {
            const Icon = item.icon
            return (
              <button
                key={item.key}
                type="button"
                className={`nav-item ${page === item.key ? 'active' : ''}`}
                onClick={() => setPage(item.key)}
              >
                <Icon size={17} />
                <span>{item.label}</span>
                {item.key === 'reports' && reportCount > 0 && <span className="nav-badge">{reportCount}</span>}
                {item.key === 'seating' && activePlans.length > 0 && <span className="nav-badge">{activePlans.length}</span>}
              </button>
            )
          })}
        </nav>

        <div className="sidebar-foot">
          <button
            type="button"
            className="security-mini"
            onClick={() => {
              setSettingsTab('security')
              setPage('settings')
            }}
          >
            <span className="security-mini-icon">
              <IconShield size={17} />
            </span>
            <span>
              <b>本地加密 · 云端匿名化</b>
              <small>{security.isWeb ? '在线体验版数据仅保存在当前浏览器' : '学生数据仅保存在本机，导出由你掌控'}</small>
            </span>
          </button>
          <div className="sidebar-version">
            <span>v{security.appVersion}</span>
            <span>{security.isWeb ? '在线体验版' : '桌面端'}</span>
          </div>
        </div>
      </aside>

      <div className="main">
        <header className="topbar">
          <div className="topbar-left">
            <span className="topbar-title">{meta.title}</span>
            <span className="topbar-sep" />
            <span className="topbar-sub">{meta.sub}</span>
          </div>
          <div className="topbar-right">
            <label className="topbar-select">
              <IconBook size={14} />
              <select
                value={currentClassId ?? ''}
                onChange={(e) => setCurrentClassId(e.target.value || null)}
                aria-label="切换班级"
              >
                {state.classes.length === 0 && <option value="">未创建班级</option>}
                {state.classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                    {c.status === 'archived' ? '（已归档）' : ''}
                  </option>
                ))}
              </select>
            </label>
            <label className="topbar-select accent">
              <IconCalendar size={14} />
              <select
                value={currentExamId ?? ''}
                onChange={(e) => setCurrentExamId(e.target.value || null)}
                aria-label="切换考试"
              >
                {classExams.length === 0 && <option value="">尚未创建考试</option>}
                {classExams.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.name}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              className="btn-security"
              onClick={() => {
                setSettingsTab('security')
                setPage('settings')
              }}
            >
              <IconLock size={15} />
              <span>数据与安全</span>
            </button>
          </div>
        </header>

        <div className="journey">
          <button
            type="button"
            className={`journey-step ${page === 'grades' ? 'active' : ''}`}
            onClick={goImport}
          >
            <span className="journey-num">01</span>
            <span>成绩导入</span>
          </button>
          <span className="journey-line" />
          <button
            type="button"
            className={`journey-step ${page === 'reports' ? 'active' : ''}`}
            onClick={() => setPage('reports')}
          >
            <span className="journey-num">02</span>
            <span>学情报告</span>
          </button>
          <span className="journey-line" />
          <button
            type="button"
            className={`journey-step ${page === 'seating' ? 'active' : ''}`}
            onClick={() => setPage('seating')}
          >
            <span className="journey-num">03</span>
            <span>3D 座位编排</span>
          </button>
          <span className="journey-note">
            {security.isWeb ? '在线体验版 · 示例数据均为虚构' : '本地优先 · 数据不出本机'}
          </span>
        </div>

        <main className="content" id="content">
          {warnings.length > 0 && (
            <div className="notice warn" style={{ marginBottom: 14 }}>
              <span>{warnings.join('；')}</span>
            </div>
          )}
          {page === 'home' && <HomePage />}
          {page === 'grades' && <GradesPage />}
          {page === 'reports' && <ReportsPage />}
          {page === 'seating' && <SeatingPage />}
          {page === 'settings' && <SettingsPage />}
        </main>
      </div>
    </div>
  )
}
