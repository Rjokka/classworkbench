import { useState } from 'react'
import { STAGES } from '@shared/constants'
import type { ClassRoom } from '@shared/types'
import { formatDate } from '@shared/utils'
import { useApp, type ModalOptions } from '../state'
import { IconCheck, IconEdit, IconPlus, IconTrash, IconUsers } from './Icons'

export function openClassManager(showModal: (options: ModalOptions) => void) {
  showModal({
    title: '班级管理',
    subtitle: '创建、切换、编辑或归档班级；删除采用二次确认。',
    size: 'lg',
    body: (close) => <ClassManager close={close} />
  })
}

export function ClassManager({ close }: { close: () => void }) {
  const app = useApp()
  const { state, api, refresh, toast, confirmAction, currentClassId, setCurrentClassId } = app
  const [editing, setEditing] = useState<ClassRoom | null>(null)
  const [name, setName] = useState('')
  const [stage, setStage] = useState<string>('高中')
  const [schoolYear, setSchoolYear] = useState('2026-2027')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const resetForm = () => {
    setEditing(null)
    setName('')
    setStage('高中')
    setSchoolYear('2026-2027')
    setError('')
  }

  const startEdit = (cls: ClassRoom) => {
    setEditing(cls)
    setName(cls.name)
    setStage(cls.stage || '高中')
    setSchoolYear(cls.schoolYear)
    setError('')
  }

  const save = async () => {
    setError('')
    if (!name.trim()) {
      setError('请填写班级名称')
      return
    }
    if (!schoolYear.trim()) {
      setError('请填写学年')
      return
    }
    setSaving(true)
    try {
      if (editing) {
        await api.updateClass(editing.id, { name: name.trim(), stage, schoolYear: schoolYear.trim() })
        toast('班级信息已更新', 'success')
      } else {
        const created = await api.createClass({ name: name.trim(), stage, schoolYear: schoolYear.trim() })
        await refresh()
        setCurrentClassId(created.id)
        toast(`已创建班级 ${created.name}`, 'success')
      }
      await refresh()
      resetForm()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setSaving(false)
    }
  }

  const handleArchive = async (cls: ClassRoom) => {
    const ok = await confirmAction({
      title: cls.status === 'active' ? '归档班级' : '恢复班级',
      message:
        cls.status === 'active'
          ? `归档后“${cls.name}”不会出现在默认切换中，历史数据仍保留。确认归档？`
          : `恢复“${cls.name}”为在读班级？`,
      confirmText: cls.status === 'active' ? '归档' : '恢复'
    })
    if (!ok) return
    try {
      if (cls.status === 'active') await api.archiveClass(cls.id)
      else await api.unarchiveClass(cls.id)
      await refresh()
      toast(cls.status === 'active' ? '班级已归档' : '班级已恢复', 'success')
    } catch (err) {
      toast(err instanceof Error ? err.message : String(err), 'error')
    }
  }

  const handleDelete = async (cls: ClassRoom) => {
    const students = state.students.filter((s) => s.classId === cls.id).length
    const exams = state.exams.filter((e) => e.classId === cls.id).length
    const reports = state.reports.filter((r) => r.classId === cls.id).length
    const plans = state.seatingPlans.filter((p) => p.classId === cls.id).length
    const ok = await confirmAction({
      title: '永久删除班级',
      danger: true,
      confirmText: '确认永久删除',
      message: (
        <div>
          <p>
            将永久删除班级“<b>{cls.name}</b>”及其关联数据，且不可恢复：
          </p>
          <ul className="confirm-list">
            <li>学生 {students} 人</li>
            <li>考试 {exams} 场（含成绩）</li>
            <li>学习报告 {reports} 份</li>
            <li>座位方案 {plans} 个</li>
          </ul>
          <p className="muted">如只是暂时不用，建议使用“归档”。</p>
        </div>
      )
    })
    if (!ok) return
    try {
      await api.deleteClass(cls.id)
      await refresh()
      toast('班级已永久删除', 'success')
    } catch (err) {
      toast(err instanceof Error ? err.message : String(err), 'error')
    }
  }

  return (
    <div className="class-manager">
      <div className="form-card">
        <div className="form-card-head">
          <h4>{editing ? `编辑班级 · ${editing.name}` : '新建班级'}</h4>
          {editing && (
            <button className="link-btn" type="button" onClick={resetForm}>
              取消编辑
            </button>
          )}
        </div>
        <div className="form-grid form-grid-3">
          <label className="field">
            <span>班级名称</span>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="如：高一(3)班"
              maxLength={40}
            />
          </label>
          <label className="field">
            <span>学段 / 年级</span>
            <select value={stage} onChange={(e) => setStage(e.target.value)}>
              {STAGES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>学年</span>
            <input
              value={schoolYear}
              onChange={(e) => setSchoolYear(e.target.value)}
              placeholder="如：2026-2027"
              maxLength={20}
            />
          </label>
        </div>
        {error && <div className="inline-error">{error}</div>}
        <div className="form-actions">
          <button className="btn btn-primary" type="button" onClick={save} disabled={saving}>
            {editing ? <IconCheck size={16} /> : <IconPlus size={16} />}
            <span>{saving ? '保存中…' : editing ? '保存修改' : '创建班级'}</span>
          </button>
        </div>
      </div>

      <div className="class-list">
        {state.classes.length === 0 && (
          <div className="empty-inline">
            <IconUsers size={20} />
            <span>还没有班级，先在上方创建一个吧。</span>
          </div>
        )}
        {state.classes.map((cls) => {
          const studentCount = state.students.filter((s) => s.classId === cls.id).length
          const examCount = state.exams.filter((e) => e.classId === cls.id).length
          return (
            <div key={cls.id} className={`class-row ${cls.status === 'archived' ? 'archived' : ''}`}>
              <div className="class-row-main">
                <div className="class-row-title">
                  <b>{cls.name}</b>
                  {cls.id === currentClassId && <span className="tag green">当前</span>}
                  {cls.status === 'archived' && <span className="tag gray">已归档</span>}
                </div>
                <div className="class-row-meta">
                  <span>{cls.schoolYear} 学年</span>
                  <span>{cls.stage}</span>
                  <span>{studentCount} 名学生</span>
                  <span>{examCount} 场考试</span>
                  <span>创建于 {formatDate(cls.createdAt)}</span>
                </div>
              </div>
              <div className="class-row-actions">
                {cls.status === 'active' && cls.id !== currentClassId && (
                  <button
                    className="btn btn-sm"
                    type="button"
                    onClick={() => {
                      setCurrentClassId(cls.id)
                      close()
                    }}
                  >
                    切换
                  </button>
                )}
                <button className="icon-btn" type="button" title="编辑" onClick={() => startEdit(cls)}>
                  <IconEdit size={16} />
                </button>
                <button className="btn btn-sm" type="button" onClick={() => handleArchive(cls)}>
                  {cls.status === 'active' ? '归档' : '恢复'}
                </button>
                <button className="icon-btn danger" type="button" title="永久删除" onClick={() => handleDelete(cls)}>
                  <IconTrash size={16} />
                </button>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
