import { useMemo, useRef, useState } from 'react'
import { TEMPLATES } from '@shared/constants'
import type { TemplateKey } from '@shared/types'
import { newId } from '@shared/utils'
import { IconAlert, IconCheck, IconInfo, IconSparkles } from '../../components/Icons'
import { useApp } from '../../state'

type TaskStatus = 'waiting' | 'running' | 'done' | 'error' | 'skipped'
interface Task {
  studentId: string
  name: string
  studentNo: string
  status: TaskStatus
  message?: string
}

export function BatchGenerateModal({
  close,
  onDone
}: {
  close: () => void
  onDone: () => void | Promise<void>
}) {
  const { state, api, refresh, toast, currentExam, setPage, setSettingsTab } = useApp()
  const students = useMemo(() => {
    if (!currentExam) return []
    return state.students
      .filter((s) => s.classId === currentExam.classId)
      .slice()
      .sort((a, b) => a.studentNo.localeCompare(b.studentNo, 'zh-CN', { numeric: true }))
  }, [state.students, currentExam])

  const [selected, setSelected] = useState<Set<string>>(
    () => new Set(students.filter((s) => s.status === 'active').map((s) => s.id))
  )
  const [templateKey, setTemplateKey] = useState<TemplateKey>(state.defaultTemplateKey || 'subject_teacher')
  const [mode, setMode] = useState<'data' | 'ai'>('data')
  const defaultModel = state.models.find((m) => m.isDefault) ?? state.models[0] ?? null
  const [modelId, setModelId] = useState(defaultModel?.id ?? '')
  const [tasks, setTasks] = useState<Task[]>([])
  const [running, setRunning] = useState(false)
  const [finished, setFinished] = useState(false)
  const [cancelRequested, setCancelRequested] = useState(false)
  const cancelledRef = useRef(false)
  const activeRequestRef = useRef<string | null>(null)

  const model = state.models.find((m) => m.id === modelId) ?? null

  const toggle = (id: string) => {
    if (running) return
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const allSelected = selected.size === students.length && students.length > 0

  const updateTask = (studentId: string, patch: Partial<Task>) => {
    setTasks((list) => list.map((t) => (t.studentId === studentId ? { ...t, ...patch } : t)))
  }

  const runAIQueue = async (ids: string[]) => {
    if (!currentExam || !model) return
    const classId = currentExam.classId
    const examId = currentExam.id
    // 先确保所选学生都有数据版草稿
    await api.generateDataReports({ classId, examId, studentIds: ids, templateKey })
    await refresh()
    const reportList = await api.listReports(examId)
    const reportByStudent = new Map(reportList.map((r) => [r.studentId, r]))

    for (const sid of ids) {
      if (cancelledRef.current) {
        updateTask(sid, { status: 'skipped', message: '已取消' })
        continue
      }
      const student = students.find((s) => s.id === sid)
      const rep = reportByStudent.get(sid)
      if (rep?.status === 'confirmed') {
        updateTask(sid, { status: 'skipped', message: '报告已确认锁定，跳过' })
        continue
      }
      if (!rep) {
        updateTask(sid, { status: 'error', message: '未能创建报告草稿' })
        continue
      }
      updateTask(sid, { status: 'running', message: '正在请求模型…' })
      const rid = newId('ai')
      activeRequestRef.current = rid
      try {
        await api.generateAIReport({
          reportId: rep.id,
          modelId: model.id,
          anonymize: model.anonymize,
          requestId: rid
        })
        activeRequestRef.current = null
        if (cancelledRef.current) {
          updateTask(sid, { status: 'done', message: undefined })
        } else {
          updateTask(sid, { status: 'done', message: undefined })
        }
      } catch (err) {
        activeRequestRef.current = null
        const msg = err instanceof Error ? err.message : String(err)
        if (cancelledRef.current || msg.includes('已取消')) {
          updateTask(sid, { status: 'skipped', message: '已取消' })
        } else {
          updateTask(sid, {
            status: 'error',
            message: `${student?.name ?? ''}：${msg}`
          })
        }
      }
    }
  }

  const start = async () => {
    if (!currentExam) return
    const ids = students.filter((s) => selected.has(s.id)).map((s) => s.id)
    if (!ids.length) {
      toast('请至少选择一名学生', 'error')
      return
    }
    if (mode === 'ai' && !model) {
      toast('请先配置 AI 模型，或选择“数据版”生成', 'error')
      return
    }
    const initial: Task[] = students
      .filter((s) => selected.has(s.id))
      .map((s) => ({ studentId: s.id, name: s.name, studentNo: s.studentNo, status: 'waiting' }))
    setTasks(initial)
    setFinished(false)
    setCancelRequested(false)
    cancelledRef.current = false
    setRunning(true)
    try {
      if (mode === 'data') {
        await api.generateDataReports({
          classId: currentExam.classId,
          examId: currentExam.id,
          studentIds: ids,
          templateKey
        })
        await refresh()
        setTasks((list) => list.map((t) => ({ ...t, status: 'done' as TaskStatus })))
        toast(`已生成 ${ids.length} 份数据版报告草稿`, 'success')
      } else {
        await runAIQueue(ids)
        await refresh()
        toast('批量生成任务已结束，请查看结果', 'info')
      }
      await onDone()
    } catch (err) {
      toast(err instanceof Error ? err.message : String(err), 'error')
      await onDone()
    } finally {
      setRunning(false)
      setFinished(true)
    }
  }

  const retryFailed = async () => {
    const failedIds = tasks.filter((t) => t.status === 'error').map((t) => t.studentId)
    if (!failedIds.length) return
    setTasks((list) => list.map((t) => (t.status === 'error' ? { ...t, status: 'waiting', message: undefined } : t)))
    setFinished(false)
    setCancelRequested(false)
    cancelledRef.current = false
    setRunning(true)
    try {
      await runAIQueue(failedIds)
      await refresh()
      await onDone()
    } catch (err) {
      toast(err instanceof Error ? err.message : String(err), 'error')
    } finally {
      setRunning(false)
      setFinished(true)
    }
  }

  const cancel = () => {
    cancelledRef.current = true
    setCancelRequested(true)
    if (activeRequestRef.current) {
      void api.cancelAI(activeRequestRef.current).catch(() => undefined)
      activeRequestRef.current = null
    }
  }

  const doneCount = tasks.filter((t) => t.status === 'done').length
  const errorCount = tasks.filter((t) => t.status === 'error').length
  const skippedCount = tasks.filter((t) => t.status === 'skipped').length
  const processed = tasks.filter((t) => t.status === 'done' || t.status === 'error' || t.status === 'skipped').length

  return (
    <div className="batch-modal">
      <div className="form-grid form-grid-3">
        <label className="field">
          <span>报告模板</span>
          <select value={templateKey} onChange={(e) => setTemplateKey(e.target.value as TemplateKey)} disabled={running}>
            {TEMPLATES.map((t) => (
              <option key={t.key} value={t.key}>
                {t.name}
              </option>
            ))}
          </select>
        </label>
        <div className="field">
          <span>报告类型</span>
          <div className="segmented">
            <button
              type="button"
              className={mode === 'data' ? 'active' : ''}
              onClick={() => setMode('data')}
              disabled={running}
            >
              数据版（本地）
            </button>
            <button
              type="button"
              className={mode === 'ai' ? 'active' : ''}
              onClick={() => setMode('ai')}
              disabled={running}
            >
              AI 版（模型补充）
            </button>
          </div>
        </div>
        {mode === 'ai' && (
          <label className="field">
            <span>模型服务</span>
            <select value={modelId} onChange={(e) => setModelId(e.target.value)} disabled={running}>
              {state.models.length === 0 && <option value="">尚未配置模型</option>}
              {state.models.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name} · {m.model}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>

      {mode === 'ai' && state.models.length === 0 && (
        <div className="notice warn">
          <IconAlert size={16} />
          <div>
            <b>尚未配置 AI 模型</b>
            <p>可以先使用“数据版”批量生成草稿；需要 AI 成因分析时再到设置中配置本地 Ollama 或 OpenAI 兼容服务。</p>
            <button
              className="btn btn-sm"
              type="button"
              onClick={() => {
                close()
                setSettingsTab('models')
                setPage('settings')
              }}
            >
              去设置模型
            </button>
          </div>
        </div>
      )}

      {mode === 'ai' && model && (
        <div className="notice info compact">
          <IconInfo size={15} />
          <span>
            将逐份串行请求模型（{model.type === 'ollama' ? '本地 Ollama' : 'OpenAI 兼容'} · {model.model}），
            {model.anonymize ? '默认匿名化：姓名、学号、班级与学校名会替换为代号。' : '该模型已关闭匿名化（设置中二次确认过）。'}
            失败不影响已完成报告，可重试失败项。
          </span>
        </div>
      )}

      {!running && !finished && (
        <div className="student-picker">
          <div className="student-picker-head">
            <b>选择学生（{selected.size} / {students.length}）</b>
            <div className="action-group">
              <button
                className="link-btn"
                type="button"
                onClick={() => setSelected(new Set(students.map((s) => s.id)))}
              >
                全选
              </button>
              <button className="link-btn" type="button" onClick={() => setSelected(new Set())}>
                清空
              </button>
            </div>
          </div>
          <div className="student-picker-grid">
            {students.map((s) => (
              <label key={s.id} className={`student-check ${selected.has(s.id) ? 'checked' : ''}`}>
                <input type="checkbox" checked={selected.has(s.id)} onChange={() => toggle(s.id)} />
                <span className="student-check-name">{s.name}</span>
                <span className="student-check-no">{s.studentNo}</span>
                {s.status === 'inactive' && <span className="tag gray">停用</span>}
              </label>
            ))}
            {students.length === 0 && <div className="empty-inline">本班还没有学生。</div>}
          </div>
          <div className="student-picker-foot">
            <label className="checkbox-label">
              <input
                type="checkbox"
                checked={allSelected}
                onChange={() => setSelected(allSelected ? new Set() : new Set(students.map((s) => s.id)))}
              />
              <span>全选当前班级学生</span>
            </label>
          </div>
        </div>
      )}

      {tasks.length > 0 && (
        <div className="batch-progress">
          <div className="progress-head">
            <div>
              <b>
                {running
                  ? cancelRequested
                    ? '正在取消，等待当前请求结束…'
                    : `正在生成 ${processed} / ${tasks.length}`
                  : `生成完成：成功 ${doneCount} · 失败 ${errorCount}${skippedCount ? ` · 跳过 ${skippedCount}` : ''}`}
              </b>
              <span className="muted small">已确认的报告不会被覆盖</span>
            </div>
            <div className="progress-bar">
              <span style={{ width: `${tasks.length ? (processed / tasks.length) * 100 : 0}%` }} />
            </div>
          </div>
          <div className="task-list">
            {tasks.map((t) => (
              <div key={t.studentId} className={`task-row task-${t.status}`}>
                <span className="task-name">
                  {t.name} <small>{t.studentNo}</small>
                </span>
                <span className="task-status">
                  {t.status === 'waiting' && '等待'}
                  {t.status === 'running' && (
                    <>
                      <span className="spinner sm" /> 生成中…
                    </>
                  )}
                  {t.status === 'done' && (
                    <>
                      <IconCheck size={14} /> 完成
                    </>
                  )}
                  {t.status === 'error' && (
                    <>
                      <IconAlert size={14} /> 失败
                    </>
                  )}
                  {t.status === 'skipped' && (t.message || '已跳过')}
                </span>
                {t.status === 'error' && t.message && <span className="task-error">{t.message}</span>}
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="modal-actions">
        {running ? (
          <button className="btn btn-danger-ghost" type="button" onClick={cancel} disabled={cancelRequested}>
            {cancelRequested ? '正在取消…' : '取消剩余任务'}
          </button>
        ) : (
          <button className="btn" type="button" onClick={close}>
            {finished ? '关闭' : '取消'}
          </button>
        )}
        {finished && errorCount > 0 && !running && (
          <button className="btn" type="button" onClick={retryFailed}>
            重试失败项（{errorCount}）
          </button>
        )}
        {!finished && (
          <button
            className="btn btn-primary"
            type="button"
            onClick={start}
            disabled={running || selected.size === 0 || (mode === 'ai' && !model)}
          >
            <IconSparkles size={16} />
            <span>
              {running ? '生成中…' : mode === 'ai' ? `生成 AI 版（${selected.size} 份）` : `生成数据版（${selected.size} 份）`}
            </span>
          </button>
        )}
      </div>
    </div>
  )
}
