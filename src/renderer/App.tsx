import { useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { createTimeline, type Timeline } from 'animejs'
import { IconBook, IconCalendar, IconFile, IconHelp, IconHome, IconSeat, IconSettings, IconUpload } from './components/Icons'
import { openClassManager } from './components/ClassManager'
import { BrandLockup } from './components/Logo'
import { ThemePicker } from './components/ThemePicker'
import { Onboarding } from './pages/Onboarding'
import { HomePage } from './pages/Home'
import { GradesPage } from './pages/Grades'
import { ReportsPage } from './pages/Reports'
import { SeatingPage } from './pages/Seating'
import { SettingsPage } from './pages/Settings'
import { useApp, type PageKey } from './state'
import { prefersReducedMotion } from './animations/motion'
import { useScrollReveal } from './animations/useScrollReveal'
import { useSlidingHighlight } from './animations/useSlidingHighlight'

const PAGE_TITLES: Record<PageKey, string> = {
  home: '工作台',
  grades: '成绩中心',
  reports: '学情报告',
  seating: '座位编排',
  settings: '设置'
}

const NAV: { key: PageKey; label: string; icon: typeof IconHome }[] = [
  { key: 'home', label: '工作台首页', icon: IconHome },
  { key: 'grades', label: '成绩中心', icon: IconUpload },
  { key: 'reports', label: '学情报告', icon: IconFile },
  { key: 'seating', label: '座位编排', icon: IconSeat },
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
    currentClass,
    currentClassId,
    setCurrentClassId,
    currentExamId,
    setCurrentExamId,
    showModal,
    showIntro
  } = app

  const prevPageRef = useRef<PageKey>(page)
  const direction =
    NAV.findIndex((i) => i.key === page) >= NAV.findIndex((i) => i.key === prevPageRef.current) ? 'next' : 'prev'
  useEffect(() => {
    prevPageRef.current = page
  }, [page])

  const classExams = useMemo(() => {
    if (!currentClass) return []
    return state.exams
      .filter((e) => e.classId === currentClass.id && !e.isArchived)
      .slice()
      .sort((a, b) => (a.examDate < b.examDate ? 1 : -1))
  }, [state.exams, currentClass])

  const reportCount = useMemo(
    () => (currentExamId ? state.reports.filter((r) => r.examId === currentExamId).length : 0),
    [state.reports, currentExamId]
  )

  const classStudents = currentClass ? state.students.filter((s) => s.classId === currentClass.id) : []
  const activePlans = currentClass ? state.seatingPlans.filter((p) => p.classId === currentClass.id) : []

  const onboardingDone = state.config.onboardingCompleted
  const contentRef = useRef<HTMLElement | null>(null)
  const stageRef = useRef<HTMLDivElement | null>(null)
  const titleRef = useRef<HTMLSpanElement | null>(null)
  const pageTlRef = useRef<Timeline | null>(null)

  const navHighlight = useSlidingHighlight<HTMLElement>(
    { itemSelector: '.nav-item', activeSelector: '.nav-item.active' },
    [page, reportCount, activePlans.length, onboardingDone]
  )
  const journeyHighlight = useSlidingHighlight<HTMLDivElement>(
    { itemSelector: '.journey-step', activeSelector: '.journey-step.active' },
    [page, onboardingDone]
  )

  useScrollReveal(contentRef, [page, onboardingDone])

  useLayoutEffect(() => {
    if (!onboardingDone) return
    const stage = stageRef.current
    if (!stage) return
    pageTlRef.current?.cancel()
    if (prefersReducedMotion()) return

    const dir = direction === 'next' ? 1 : -1
    const tl = createTimeline({ autoplay: false, defaults: { ease: 'outQuart' } })
    tl.add(stage, { opacity: [0, 1], x: [18 * dir, 0], duration: 380 }, 0)
    if (titleRef.current) {
      tl.add(titleRef.current, { opacity: [0, 1], y: [6, 0], duration: 300 }, 40)
    }
    tl.play()
    pageTlRef.current = tl
    return () => {
      tl.cancel()
    }
  }, [page, onboardingDone, direction])

  if (!onboardingDone) {
    return <Onboarding />
  }

  const goImport = () => {
    setGradesTab('import')
    setPage('grades')
  }

  return (
    <div className="app">
      <aside className="sidebar">
        <div className="brand">
          <BrandLockup compact />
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
            <div className="class-card-top">
              <span className="class-card-name">创建班级</span>
              <span className="class-card-count">+</span>
            </div>
          )}
        </button>

        <nav
          className="nav"
          aria-label="主导航"
          ref={navHighlight.containerRef}
          onPointerMove={navHighlight.onPointerMove}
          onPointerLeave={navHighlight.onPointerLeave}
          onPointerCancel={navHighlight.onPointerCancel}
          onFocus={navHighlight.onFocus}
          onBlur={navHighlight.onBlur}
        >
          <span ref={navHighlight.gliderRef} className="nav-glider" aria-hidden="true" />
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
          <button type="button" className="help-entry" onClick={() => showIntro(true)}>
            <IconHelp size={15} />
            <span>使用帮助</span>
          </button>
          <div className="sidebar-version">
            <span>v{security.appVersion}</span>
            <span>{security.isWeb ? '在线版' : '桌面端'}</span>
          </div>
        </div>
      </aside>

      <div className="main">
        <header className="topbar">
          <div className="topbar-left">
            <span className="topbar-title" key={page} ref={titleRef}>
              {PAGE_TITLES[page]}
            </span>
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
            <label className="topbar-select">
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
            <ThemePicker />
          </div>
        </header>

        <div
          className="journey"
          ref={journeyHighlight.containerRef}
          onPointerMove={journeyHighlight.onPointerMove}
          onPointerLeave={journeyHighlight.onPointerLeave}
          onPointerCancel={journeyHighlight.onPointerCancel}
          onFocus={journeyHighlight.onFocus}
          onBlur={journeyHighlight.onBlur}
        >
          <span ref={journeyHighlight.gliderRef} className="journey-glider" aria-hidden="true" />
          <button type="button" className={`journey-step ${page === 'grades' ? 'active' : ''}`} onClick={goImport}>
            <span className="journey-num">01</span>
            <span>成绩导入</span>
          </button>
          <span className="journey-line" />
          <button type="button" className={`journey-step ${page === 'reports' ? 'active' : ''}`} onClick={() => setPage('reports')}>
            <span className="journey-num">02</span>
            <span>学情报告</span>
          </button>
          <span className="journey-line" />
          <button type="button" className={`journey-step ${page === 'seating' ? 'active' : ''}`} onClick={() => setPage('seating')}>
            <span className="journey-num">03</span>
            <span>座位编排</span>
          </button>
        </div>

        <main className="content" id="content" ref={contentRef}>
          {warnings.length > 0 && <div className="notice warn compact">{warnings.join('；')}</div>}
          <div className={`page-stage stage-${direction}`} key={page} ref={stageRef}>
            {page === 'home' && <HomePage />}
            {page === 'grades' && <GradesPage />}
            {page === 'reports' && <ReportsPage />}
            {page === 'seating' && <SeatingPage />}
            {page === 'settings' && <SettingsPage />}
          </div>
        </main>
      </div>
    </div>
  )
}
