import { useEffect, useMemo, useState } from 'react'
import { EXAM_TYPES } from '@shared/constants'
import type { Exam } from '@shared/types'
import { todayIso } from '@shared/utils'
import { IconCheck, IconPlus, IconTrash } from '../../components/Icons'
import { useApp } from '../../state'

export function ExamFormModal({
  exam,
  close
}: {
  exam?: Exam | null
  close: () => void
}) {
  const { state, api, refresh, toast, currentClassId, setCurrentExamId, confirmAction } = useApp()
  const isEdit = !!exam
  const [name, setName] = useState(exam?.name ?? '')
  const [examType, setExamType] = useState(exam?.examType ?? '月考')
  const [examDate, setExamDate] = useState(exam?.examDate || todayIso())
  const [term, setTerm] = useState(exam?.term || '2026-2027-1')
  const [selected, setSelected] = useState<Record<string, { checked: boolean; fullScore: string }>>({})
  const [newSubject, setNewSubject] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const classId = exam?.classId ?? currentClassId
  const subjects = useMemo(() => state.subjects.slice().sort((a, b) => a.sortOrder - b.sortOrder), [state.subjects])

  useEffect(() => {
    const map: Record<string, { checked: boolean; fullScore: string }> = {}
    const existing = exam ? state.examSubjects.filter((es) => es.examId === exam.id) : []
    if (existing.length) {
      for (const es of existing) {
        map[es.subjectId] = { checked: true, fullScore: String(es.fullScore) }
      }
      for (const s of subjects) {
        if (!map[s.id]) map[s.id] = { checked: false, fullScore: s.name === '语文' || s.name === '数学' || s.name === '英语' ? '150' : '100' }
      }
    } else {
      const defaults: Record<string, string> = { 语文: '150', 数学: '150', 英语: '150', 物理: '100', 化学: '100' }
      for (const s of subjects) {
        map[s.id] = { checked: s.name in defaults, fullScore: defaults[s.name] ?? '100' }
      }
    }
    setSelected(map)
  }, [exam?.id, subjects.length])

  const toggle = (subjectId: string) => {
    setSelected((prev) => ({
      ...prev,
      [subjectId]: {
        checked: !prev[subjectId]?.checked,
        fullScore: prev[subjectId]?.fullScore ?? '100'
      }
    }))
  }

  const setFull = (subjectId: string, value: string) => {
    setSelected((prev) => ({
      ...prev,
      [subjectId]: { checked: prev[subjectId]?.checked ?? true, fullScore: value }
    }))
  }

  const addSubject = async () => {
    const trimmed = newSubject.trim()
    if (!trimmed) return
    try {
      const sub = await api.createSubject(trimmed)
      await refresh()
      setSelected((prev) => ({ ...prev, [sub.id]: { checked: true, fullScore: '100' } }))
      setNewSubject('')
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  const save = async () => {
    setError('')
    if (!classId) {
      setError('请先创建班级')
      return
    }
    if (!name.trim()) {
      setError('请填写考试名称')
      return
    }
    if (!examDate) {
      setError('请选择考试日期')
      return
    }
    const chosen = Object.entries(selected)
      .filter(([, v]) => v.checked)
      .map(([subjectId, v]) => ({ subjectId, fullScore: Number(v.fullScore) }))
    if (!chosen.length) {
      setError('请至少选择一门考试科目')
      return
    }
    if (chosen.some((s) => !Number.isFinite(s.fullScore) || s.fullScore <= 0)) {
      setError('科目满分必须大于 0')
      return
    }
    setSaving(true)
    try {
      let saved: Exam
      if (exam) {
        saved = await api.updateExam(exam.id, { name: name.trim(), examType, examDate, term: term.trim() })
        await api.setExamSubjects(exam.id, chosen)
      } else {
        saved = await api.createExam(classId, {
          name: name.trim(),
          examType,
          examDate,
          term: term.trim(),
          subjects: chosen
        })
      }
      await refresh()
      setCurrentExamId(saved.id)
      toast(isEdit ? '考试设置已保存' : `已创建考试“${saved.name}”`, 'success')
      close()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setSaving(false)
    }
  }

  const archive = async () => {
    if (!exam) return
    const ok = await confirmAction({
      title: '归档考试',
      message: `归档“${exam.name}”后不再出现在默认考试选择中，成绩与报告仍保留。确认归档？`,
      confirmText: '归档'
    })
    if (!ok) return
    try {
      await api.archiveExam(exam.id)
      await refresh()
      toast('考试已归档', 'success')
      close()
    } catch (err) {
      toast(err instanceof Error ? err.message : String(err), 'error')
    }
  }

  const remove = async () => {
    if (!exam) return
    const scoreCount = state.scores.filter((s) => s.examId === exam.id).length
    const reportCount = state.reports.filter((r) => r.examId === exam.id).length
    const ok = await confirmAction({
      title: '永久删除考试',
      danger: true,
      confirmText: '确认永久删除',
      message: (
        <div>
          <p>
            将永久删除考试“<b>{exam.name}</b>”及其成绩与报告，且不可恢复：
          </p>
          <ul className="confirm-list">
            <li>成绩记录 {scoreCount} 条</li>
            <li>学习报告 {reportCount} 份</li>
          </ul>
        </div>
      )
    })
    if (!ok) return
    try {
      await api.deleteExam(exam.id)
      await refresh()
      toast('考试已删除', 'success')
      close()
    } catch (err) {
      toast(err instanceof Error ? err.message : String(err), 'error')
    }
  }

  return (
    <div className="exam-form">
      <div className="form-grid form-grid-4">
        <label className="field field-wide">
          <span>考试名称</span>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="如：第二次月考" maxLength={40} />
        </label>
        <label className="field">
          <span>类型</span>
          <select value={examType} onChange={(e) => setExamType(e.target.value)}>
            {EXAM_TYPES.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>考试日期</span>
          <input type="date" value={examDate} onChange={(e) => setExamDate(e.target.value)} />
        </label>
        <label className="field">
          <span>学期</span>
          <input value={term} onChange={(e) => setTerm(e.target.value)} placeholder="如：2026-2027-1" />
        </label>
      </div>

      <div className="subject-config">
        <div className="subject-config-head">
          <div>
            <h4>考试科目与满分</h4>
            <p className="muted">勾选本次考试科目并填写满分；修改满分若低于已有成绩会被阻止并提示。</p>
          </div>
          <div className="inline-add">
            <input
              value={newSubject}
              onChange={(e) => setNewSubject(e.target.value)}
              placeholder="添加科目，如：信息技术"
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                  e.preventDefault()
                  void addSubject()
                }
              }}
            />
            <button className="btn btn-sm" type="button" onClick={addSubject} disabled={!newSubject.trim()}>
              <IconPlus size={14} />
              <span>添加</span>
            </button>
          </div>
        </div>
        <div className="subject-grid">
          {subjects.map((s) => {
            const item = selected[s.id] ?? { checked: false, fullScore: '100' }
            return (
              <div key={s.id} className={`subject-item ${item.checked ? 'checked' : ''}`}>
                <label className="checkbox-label">
                  <input type="checkbox" checked={item.checked} onChange={() => toggle(s.id)} />
                  <span>{s.name}</span>
                </label>
                <div className="fullscore-input">
                  <span className="muted">满分</span>
                  <input
                    type="number"
                    min={1}
                    step="1"
                    value={item.fullScore}
                    disabled={!item.checked}
                    onChange={(e) => setFull(s.id, e.target.value)}
                    aria-label={`${s.name}满分`}
                  />
                </div>
              </div>
            )
          })}
        </div>
      </div>

      {error && <div className="inline-error">{error}</div>}

      <div className="modal-actions modal-actions-split">
        <div>
          {exam && (
            <>
              <button className="btn btn-sm" type="button" onClick={archive}>
                归档考试
              </button>
              <button className="btn btn-sm btn-danger-ghost" type="button" onClick={remove}>
                <IconTrash size={14} />
                <span>永久删除</span>
              </button>
            </>
          )}
        </div>
        <div className="action-group">
          <button className="btn" type="button" onClick={close}>
            取消
          </button>
          <button className="btn btn-primary" type="button" onClick={save} disabled={saving}>
            <IconCheck size={16} />
            <span>{saving ? '保存中…' : isEdit ? '保存考试设置' : '创建考试'}</span>
          </button>
        </div>
      </div>
    </div>
  )
}
