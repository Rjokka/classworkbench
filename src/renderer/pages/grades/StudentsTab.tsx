import { useMemo, useState } from 'react'
import type { Gender, Student } from '@shared/types'
import {
  IconCheck,
  IconEdit,
  IconImage,
  IconPlus,
  IconSearch,
  IconTalk,
  IconTrash,
  IconUpload,
  IconUsers
} from '../../components/Icons'
import { RosterImportModal } from './RosterImportModal'
import { StudentImageImportModal } from './StudentImageImportModal'
import { useApp } from '../../state'

const GENDER_LABEL: Record<string, string> = { male: '男', female: '女', other: '其他', unknown: '未说明' }

export function StudentsTab() {
  const { state, api, refresh, toast, currentClassId, currentClass, confirmAction, showModal } = useApp()
  const [keyword, setKeyword] = useState('')

  const students = useMemo(() => {
    if (!currentClassId) return []
    return state.students
      .filter((s) => s.classId === currentClassId)
      .slice()
      .sort((a, b) => a.studentNo.localeCompare(b.studentNo, 'zh-CN', { numeric: true }))
  }, [state.students, currentClassId])

  const filtered = useMemo(() => {
    const k = keyword.trim().toLowerCase()
    if (!k) return students
    return students.filter((s) => s.name.toLowerCase().includes(k) || s.studentNo.toLowerCase().includes(k))
  }, [students, keyword])

  const openForm = (student?: Student) => {
    showModal({
      title: student ? `编辑学生 · ${student.name}` : '新增学生',
      subtitle: '填写学号、姓名、性别与排座标记；不采集电话、住址或家庭信息。',
      size: 'sm',
      body: (close) => <StudentForm student={student} close={close} />
    })
  }

  const openRosterImport = () => {
    showModal({
      title: '导入花名册',
      subtitle: '支持 Excel / CSV；自动识别姓名、学号等列，预览、修改与去重后再加入。',
      size: 'xl',
      body: (close) => <RosterImportModal close={close} />
    })
  }

  const openImageImport = () => {
    showModal({
      title: '图片导入花名册',
      subtitle: '拍照或上传截图；图片只在本机识别，结果可逐条修改、去重后再加入。',
      size: 'xl',
      body: (close) => <StudentImageImportModal close={close} />
    })
  }

  const toggleTalkative = async (st: Student) => {
    try {
      await api.updateStudent(st.id, { isTalkative: !st.isTalkative })
      await refresh()
      toast(!st.isTalkative ? `已将 ${st.name} 标记为爱讲话` : `已取消 ${st.name} 的爱讲话标记`, 'success')
    } catch (err) {
      toast(err instanceof Error ? err.message : String(err), 'error')
    }
  }

  const toggleStatus = async (st: Student) => {
    const next = st.status === 'active' ? 'inactive' : 'active'
    try {
      await api.setStudentStatus(st.id, next)
      await refresh()
      toast(next === 'inactive' ? `已停用 ${st.name}` : `已恢复 ${st.name}`, 'success')
    } catch (err) {
      toast(err instanceof Error ? err.message : String(err), 'error')
    }
  }

  const remove = async (st: Student) => {
    const scores = state.scores.filter((s) => s.studentId === st.id).length
    const reports = state.reports.filter((r) => r.studentId === st.id).length
    const seated = state.seats.some((s) => s.studentId === st.id)
    const ok = await confirmAction({
      title: '永久删除学生',
      danger: true,
      confirmText: '确认永久删除',
      message: (
        <div>
          <p>
            将永久删除学生“<b>{st.name}（{st.studentNo}）</b>”，且不可恢复：
          </p>
          <ul className="confirm-list">
            <li>成绩记录 {scores} 条</li>
            <li>学习报告 {reports} 份</li>
            <li>座位：{seated ? '保留座位，仅清空该生入座信息' : '当前未入座'}</li>
          </ul>
          <p className="muted">如只是转出或休学，建议使用“停用”。</p>
        </div>
      )
    })
    if (!ok) return
    try {
      await api.deleteStudent(st.id)
      await refresh()
      toast('学生已删除', 'success')
    } catch (err) {
      toast(err instanceof Error ? err.message : String(err), 'error')
    }
  }

  if (!currentClass) {
    return <div className="empty-card"><h3>请先选择或创建班级</h3></div>
  }

  return (
    <div className="students-tab">
      <div className="panel">
        <div className="panel-head">
          <div>
            <h3>学生名单 · {currentClass.name}</h3>
            <p>共 {students.length} 人（在读 {students.filter((s) => s.status === 'active').length} 人）；成绩导入时遇到新学号会自动创建学生。</p>
          </div>
          <div className="action-group">
            <div className="search-box">
              <IconSearch size={15} />
              <input value={keyword} onChange={(e) => setKeyword(e.target.value)} placeholder="搜索姓名或学号" />
            </div>
            <button className="btn btn-sm" type="button" onClick={openRosterImport}>
              <IconUpload size={15} />
              <span>导入花名册</span>
            </button>
            <button className="btn btn-sm" type="button" onClick={openImageImport}>
              <IconImage size={15} />
              <span>图片导入</span>
            </button>
            <button className="btn btn-primary btn-sm" type="button" onClick={() => openForm()}>
              <IconPlus size={15} />
              <span>新增学生</span>
            </button>
          </div>
        </div>

        {students.length === 0 ? (
          <div className="empty-inline">
            <IconUsers size={20} />
            <span>还没有学生。可手动新增、导入花名册或图片，或在成绩导入时自动创建。</span>
          </div>
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>学号</th>
                  <th>姓名</th>
                  <th>性别（可选）</th>
                  <th>状态</th>
                  <th>排座标记</th>
                  <th className="num">成绩记录</th>
                  <th className="num">已生成报告</th>
                  <th>操作</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((st) => {
                  const scoreCount = state.scores.filter((s) => s.studentId === st.id).length
                  const reportCount = state.reports.filter((r) => r.studentId === st.id).length
                  return (
                    <tr key={st.id} className={st.status === 'inactive' ? 'row-inactive' : ''}>
                      <td className="student-no">{st.studentNo}</td>
                      <td>
                        <b>{st.name}</b>
                      </td>
                      <td>{st.gender ? GENDER_LABEL[st.gender] ?? '—' : '—'}</td>
                      <td>
                        <span className={`tag ${st.status === 'active' ? 'green' : 'gray'}`}>
                          {st.status === 'active' ? '在读' : '停用'}
                        </span>
                      </td>
                      <td>
                        <button
                          type="button"
                          className={`talk-toggle inline ${st.isTalkative ? 'active' : ''}`}
                          aria-pressed={st.isTalkative}
                          onClick={() => void toggleTalkative(st)}
                        >
                          <IconTalk size={13} />
                          <span>{st.isTalkative ? '爱讲话' : '普通'}</span>
                        </button>
                      </td>
                      <td className="num">{scoreCount}</td>
                      <td className="num">{reportCount}</td>
                      <td>
                        <div className="row-actions">
                          <button className="btn btn-xs" type="button" onClick={() => openForm(st)}>
                            <IconEdit size={13} /> 编辑
                          </button>
                          <button className="btn btn-xs" type="button" onClick={() => toggleStatus(st)}>
                            {st.status === 'active' ? '停用' : '恢复'}
                          </button>
                          <button className="icon-btn danger sm" type="button" title="永久删除" onClick={() => remove(st)}>
                            <IconTrash size={14} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  )
                })}
                {filtered.length === 0 && (
                  <tr>
                    <td colSpan={8} className="empty-cell">
                      没有匹配“{keyword}”的学生
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}

function StudentForm({ student, close }: { student?: Student; close: () => void }) {
  const { api, refresh, toast, currentClassId } = useApp()
  const [studentNo, setStudentNo] = useState(student?.studentNo ?? '')
  const [name, setName] = useState(student?.name ?? '')
  const [gender, setGender] = useState<string>(student?.gender ?? '')
  const [isTalkative, setIsTalkative] = useState(!!student?.isTalkative)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  const save = async () => {
    setError('')
    if (!studentNo.trim()) {
      setError('请填写学号')
      return
    }
    if (!name.trim()) {
      setError('请填写姓名')
      return
    }
    setSaving(true)
    try {
      if (student) {
        await api.updateStudent(student.id, {
          studentNo: studentNo.trim(),
          name: name.trim(),
          gender: (gender || null) as Gender | null,
          isTalkative
        })
        toast('学生信息已更新', 'success')
      } else {
        if (!currentClassId) throw new Error('请先选择班级')
        await api.createStudent(currentClassId, {
          studentNo: studentNo.trim(),
          name: name.trim(),
          gender: (gender || null) as Gender | null,
          isTalkative
        })
        toast('学生已添加', 'success')
      }
      await refresh()
      close()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="student-form">
      <div className="form-grid form-grid-2">
        <label className="field">
          <span>学号（班内唯一）</span>
          <input value={studentNo} onChange={(e) => setStudentNo(e.target.value)} placeholder="如：31" autoFocus />
        </label>
        <label className="field">
          <span>姓名</span>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="学生姓名" />
        </label>
        <label className="field">
          <span>性别（可选，不填亦可）</span>
          <select value={gender} onChange={(e) => setGender(e.target.value)}>
            <option value="">不填写</option>
            <option value="male">男</option>
            <option value="female">女</option>
            <option value="other">其他</option>
            <option value="unknown">未说明</option>
          </select>
        </label>
        <label className="checkbox-label talkative-check">
          <input type="checkbox" checked={isTalkative} onChange={(e) => setIsTalkative(e.target.checked)} />
          <span>爱讲话：排座时尽量与其他被标记学生分开</span>
        </label>
      </div>
      {error && <div className="inline-error">{error}</div>}
      <div className="modal-actions">
        <button className="btn" type="button" onClick={close}>
          取消
        </button>
        <button className="btn btn-primary" type="button" onClick={save} disabled={saving}>
          <IconCheck size={16} />
          <span>{saving ? '保存中…' : '保存'}</span>
        </button>
      </div>
    </div>
  )
}
