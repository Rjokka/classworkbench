import { openClassManager } from '../components/ClassManager'
import { IconCalendar, IconCheck, IconPlus, IconSettings } from '../components/Icons'
import { useApp, type GradesTab } from '../state'
import { useSlidingHighlight } from '../animations/useSlidingHighlight'
import { BatchesTab } from './grades/BatchesTab'
import { ExamFormModal } from './grades/ExamFormModal'
import { GradeSheetTab } from './grades/GradeSheet'
import { ImportWizard } from './grades/ImportWizard'
import { StudentsTab } from './grades/StudentsTab'

const TABS: { key: GradesTab; label: string }[] = [
  { key: 'sheet', label: '成绩表' },
  { key: 'import', label: '成绩导入' },
  { key: 'students', label: '学生名单' },
  { key: 'batches', label: '导入记录' }
]

export function GradesPage() {
  const app = useApp()
  const { state, currentClass, currentExam, currentExamId, setCurrentExamId, gradesTab, setGradesTab, showModal } = app
  const tabHighlight = useSlidingHighlight<HTMLDivElement>(
    { itemSelector: '.tab-btn', activeSelector: '.tab-btn.active' },
    [gradesTab, currentClass?.id]
  )

  if (!currentClass) {
    return (
      <div className="page-grades">
        <div className="empty-card">
          <span className="icon-tile mint">
            <IconCalendar size={22} />
          </span>
          <h3>先创建班级</h3>
          <p>创建班级后即可导入成绩。</p>
          <button className="btn btn-primary" type="button" onClick={() => openClassManager(showModal)}>
            创建班级
          </button>
        </div>
      </div>
    )
  }

  const exams = state.exams
    .filter((e) => e.classId === currentClass.id && !e.isArchived)
    .slice()
    .sort((a, b) => (a.examDate < b.examDate ? 1 : -1))
  const scoreCount = currentExam
    ? state.scores.filter((s) => s.examId === currentExam.id && s.status === 'normal').length
    : 0

  const openNewExam = () => {
    showModal({
      title: '新建考试',
      size: 'lg',
      body: (close) => <ExamFormModal close={close} />
    })
  }

  const openEditExam = () => {
    if (!currentExam) return
    showModal({
      title: `考试设置 · ${currentExam.name}`,
      size: 'lg',
      body: (close) => <ExamFormModal exam={currentExam} close={close} />
    })
  }

  return (
    <div className="page-grades">
      <div className="page-head">
        <div>
          <div className="eyebrow">成绩中心 · {currentClass.name}</div>
          <h2>成绩中心</h2>
        </div>
        <div className="page-actions">
          {scoreCount > 0 ? (
            <span className="tag green">
              <IconCheck size={13} /> 当前已有 {scoreCount} 条成绩
            </span>
          ) : (
            <span className="tag gold">尚未导入成绩</span>
          )}
          <div className="exam-select-wrap">
            <label className="inline-field">
              <span>当前考试</span>
              <select
                value={currentExamId ?? ''}
                onChange={(e) => setCurrentExamId(e.target.value || null)}
                aria-label="当前考试"
              >
                {exams.length === 0 && <option value="">尚未创建考试</option>}
                {exams.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.name}（{e.examDate || '未填日期'}）
                  </option>
                ))}
              </select>
            </label>
            {currentExam && (
              <button className="icon-btn" type="button" title="考试设置" onClick={openEditExam}>
                <IconSettings size={16} />
              </button>
            )}
            <button className="btn btn-sm btn-primary" type="button" onClick={openNewExam}>
              <IconPlus size={14} />
              <span>新建考试</span>
            </button>
          </div>
        </div>
      </div>

      <div
        className="tab-bar"
        ref={tabHighlight.containerRef}
        onPointerMove={tabHighlight.onPointerMove}
        onPointerLeave={tabHighlight.onPointerLeave}
        onPointerCancel={tabHighlight.onPointerCancel}
        onFocus={tabHighlight.onFocus}
        onBlur={tabHighlight.onBlur}
      >
        <span ref={tabHighlight.gliderRef} className="tab-glider" aria-hidden="true" />
        {TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            className={`tab-btn ${gradesTab === t.key ? 'active' : ''}`}
            onClick={() => setGradesTab(t.key)}
          >
            {t.label}
            {t.key === 'students' && (
              <span className="tab-count">{state.students.filter((s) => s.classId === currentClass.id).length}</span>
            )}
          </button>
        ))}
      </div>

      {gradesTab === 'sheet' && <GradeSheetTab />}
      {gradesTab === 'import' && <ImportWizard />}
      {gradesTab === 'students' && <StudentsTab />}
      {gradesTab === 'batches' && <BatchesTab />}
    </div>
  )
}
