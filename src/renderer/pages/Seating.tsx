import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { MAX_ROWS_COLS } from '@shared/constants'
import {
  assignStudentToSeat,
  getUnassignedStudents,
  moveOrSwapSeats,
  normalizeLayout,
  randomFillSeats,
  removeSeatAssignment,
  toggleDisabledSeat,
  toggleLockSeat
} from '@shared/seating'
import type { Seat, SeatingLayout, SeatingPlanDetail } from '@shared/types'
import { deepClone, parseSeatKey, seatCode, seatKey, todayIso } from '@shared/utils'
import {
  IconAlert,
  IconCheck,
  IconCopy,
  IconCube,
  IconDownload,
  IconEdit,
  IconGrid,
  IconLock,
  IconLockMini,
  IconPlus,
  IconRedo,
  IconSearch,
  IconSettings,
  IconTrash,
  IconUndo,
  IconUnlock,
  IconUsers,
  IconX
} from '../components/Icons'
import { render2DSeatCanvas } from '../lib/seat2d'
import { ClassroomScene, detectWebGL2 } from '../three/ClassroomScene'
import { useApp } from '../state'

type ViewMode = '3d' | 'top' | '2d'

interface Snapshot {
  rows: number
  cols: number
  layout: SeatingLayout
  seats: Seat[]
}

function snapshotOf(detail: SeatingPlanDetail): Snapshot {
  return {
    rows: detail.plan.rows,
    cols: detail.plan.cols,
    layout: deepClone(detail.plan.layout),
    seats: deepClone(detail.seats)
  }
}

function layoutEqual(a: SeatingLayout, b: SeatingLayout): boolean {
  return (
    a.podium === b.podium &&
    a.aisles.join(',') === b.aisles.join(',') &&
    a.disabled.slice().sort().join(',') === b.disabled.slice().sort().join(',')
  )
}

export function SeatingPage() {
  const app = useApp()
  const {
    state,
    api,
    refresh,
    toast,
    currentClass,
    showModal,
    confirmAction
  } = app

  const plans = useMemo(() => {
    if (!currentClass) return []
    return state.seatingPlans
      .filter((p) => p.classId === currentClass.id)
      .slice()
      .sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1))
  }, [state.seatingPlans, currentClass])

  const [planId, setPlanId] = useState<string | null>(null)
  const [detail, setDetail] = useState<SeatingPlanDetail | null>(null)
  const [webglAvailable, setWebglAvailable] = useState<boolean>(() => detectWebGL2())
  const [view, setView] = useState<ViewMode>(() => (detectWebGL2() ? '3d' : '2d'))
  const [webglError, setWebglError] = useState('')
  const [selectedSeatId, setSelectedSeatId] = useState<string | null>(null)
  const [selectedStudentId, setSelectedStudentId] = useState<string | null>(null)
  const [keyword, setKeyword] = useState('')
  const [undoStack, setUndoStack] = useState<Snapshot[]>([])
  const [redoStack, setRedoStack] = useState<Snapshot[]>([])
  const [busy, setBusy] = useState(false)

  const canvasContainerRef = useRef<HTMLDivElement | null>(null)
  const sceneRef = useRef<ClassroomScene | null>(null)
  const handlersRef = useRef<{ click: (seatId: string) => void; swap: (a: string, b: string) => void; assign: (sid: string, seatId: string) => void }>({
    click: () => undefined,
    swap: () => undefined,
    assign: () => undefined
  })

  useEffect(() => {
    if (!currentClass) {
      setPlanId(null)
      return
    }
    setPlanId((prev) => {
      if (prev && plans.some((p) => p.id === prev)) return prev
      const active = plans.find((p) => p.isActive) ?? plans[0]
      return active?.id ?? null
    })
  }, [currentClass, plans])

  const loadDetail = useCallback(
    async (clearHistory: boolean) => {
      if (!planId) {
        setDetail(null)
        return
      }
      try {
        const d = await api.getPlanDetail(planId)
        setDetail(d)
        if (clearHistory) {
          setUndoStack([])
          setRedoStack([])
          setSelectedSeatId(null)
          setSelectedStudentId(null)
        } else {
          setSelectedSeatId((prev) => (prev && d.seats.some((s) => s.id === prev) ? prev : null))
        }
      } catch (err) {
        toast(err instanceof Error ? err.message : String(err), 'error')
        setDetail(null)
      }
    },
    [api, planId, toast]
  )

  useEffect(() => {
    void loadDetail(true)
  }, [planId])

  useEffect(() => {
    void loadDetail(false)
  }, [state])

  // 初始化 / 更新 3D 场景
  useEffect(() => {
    if (!webglAvailable || view === '2d') {
      return
    }
    const container = canvasContainerRef.current
    if (!container) return
    if (!sceneRef.current) {
      try {
        sceneRef.current = new ClassroomScene(container, {
          onSeatClick: (seatId) => handlersRef.current.click(seatId),
          onSwap: (a, b) => handlersRef.current.swap(a, b),
          onAssignStudent: (sid, seatId) => handlersRef.current.assign(sid, seatId)
        })
      } catch (err) {
        setWebglAvailable(false)
        setWebglError(err instanceof Error ? err.message : String(err))
        setView('2d')
        return
      }
    }
    sceneRef.current.resize()
    if (detail) {
      sceneRef.current.updateData(detail.plan, detail.seats, detail.students)
      sceneRef.current.setSelected(selectedSeatId)
      sceneRef.current.setView(view === 'top' ? 'top' : 'oblique')
    }
  }, [webglAvailable, view, detail])

  useEffect(() => {
    sceneRef.current?.setSelected(selectedSeatId)
  }, [selectedSeatId])

  useEffect(() => {
    return () => {
      sceneRef.current?.dispose()
      sceneRef.current = null
    }
  }, [])

  const pushUndo = useCallback(() => {
    if (!detail) return
    setUndoStack((stack) => [...stack.slice(-49), snapshotOf(detail)])
    setRedoStack([])
  }, [detail])

  const applySeats = useCallback(
    async (nextSeats: Seat[]) => {
      if (!detail) return
      setBusy(true)
      try {
        const updated = await api.saveSeats(detail.plan.id, nextSeats)
        setDetail(updated)
        await refresh()
      } catch (err) {
        toast(err instanceof Error ? err.message : String(err), 'error')
      } finally {
        setBusy(false)
      }
    },
    [api, detail, refresh, toast]
  )

  const mutateSeats = useCallback(
    (fn: (seats: Seat[]) => Seat[]) => {
      if (!detail || busy) return
      try {
        const next = fn(detail.seats)
        pushUndo()
        void applySeats(next)
      } catch (err) {
        toast(err instanceof Error ? err.message : String(err), 'error')
      }
    },
    [detail, busy, pushUndo, applySeats, toast]
  )

  const handleSeatClick = useCallback(
    (seatId: string) => {
      if (!detail || busy) return
      if (selectedStudentId) {
        const sid = selectedStudentId
        mutateSeats((seats) => assignStudentToSeat(seats, sid, seatId))
        setSelectedStudentId(null)
        setSelectedSeatId(seatId)
        return
      }
      if (!selectedSeatId) {
        setSelectedSeatId(seatId)
        return
      }
      if (selectedSeatId === seatId) {
        setSelectedSeatId(null)
        return
      }
      const src = selectedSeatId
      mutateSeats((seats) => moveOrSwapSeats(seats, src, seatId))
      setSelectedSeatId(seatId)
    },
    [detail, busy, selectedStudentId, selectedSeatId, mutateSeats]
  )

  const handleSwap = useCallback(
    (srcSeatId: string, dstSeatId: string) => {
      mutateSeats((seats) => moveOrSwapSeats(seats, srcSeatId, dstSeatId))
      setSelectedSeatId(dstSeatId)
    },
    [mutateSeats]
  )

  const handleAssign = useCallback(
    (studentId: string, seatId: string) => {
      mutateSeats((seats) => assignStudentToSeat(seats, studentId, seatId))
      setSelectedSeatId(seatId)
      setSelectedStudentId(null)
    },
    [mutateSeats]
  )

  useEffect(() => {
    handlersRef.current = { click: handleSeatClick, swap: handleSwap, assign: handleAssign }
  }, [handleSeatClick, handleSwap, handleAssign])

  const restoreSnapshot = async (snap: Snapshot) => {
    if (!detail) return
    setBusy(true)
    try {
      const layoutChanged =
        detail.plan.rows !== snap.rows ||
        detail.plan.cols !== snap.cols ||
        !layoutEqual(detail.plan.layout, snap.layout)
      if (layoutChanged) {
        await api.updateLayout(detail.plan.id, { rows: snap.rows, cols: snap.cols, layout: snap.layout })
      }
      const updated = await api.saveSeats(detail.plan.id, snap.seats)
      setDetail(updated)
      setSelectedSeatId(null)
      await refresh()
    } catch (err) {
      toast(err instanceof Error ? err.message : String(err), 'error')
    } finally {
      setBusy(false)
    }
  }

  const undo = async () => {
    if (!detail || !undoStack.length || busy) return
    const prev = undoStack[undoStack.length - 1]
    const current = snapshotOf(detail)
    setUndoStack((s) => s.slice(0, -1))
    setRedoStack((s) => [...s.slice(-49), current])
    await restoreSnapshot(prev)
  }

  const redo = async () => {
    if (!detail || !redoStack.length || busy) return
    const next = redoStack[redoStack.length - 1]
    const current = snapshotOf(detail)
    setRedoStack((s) => s.slice(0, -1))
    setUndoStack((s) => [...s.slice(-49), current])
    await restoreSnapshot(next)
  }

  const randomFill = () => {
    if (!detail) return
    const unassigned = getUnassignedStudents(detail.seats, detail.students)
    if (!unassigned.length) {
      toast('没有未入座的在读学生', 'info')
      return
    }
    const empty = detail.seats.filter((s) => !s.isDisabled && !s.isLocked && !s.studentId)
    if (!empty.length) {
      toast('没有可用的空座位（已锁定或不可用的座位不会参与随机填充）', 'info')
      return
    }
    mutateSeats((seats) => randomFillSeats(seats, unassigned))
  }

  const selectedSeat = detail?.seats.find((s) => s.id === selectedSeatId) ?? null
  const selectedSeatStudent = selectedSeat?.studentId ? detail?.students.find((s) => s.id === selectedSeat.studentId) ?? null : null
  const selectedStudent = selectedStudentId ? detail?.students.find((s) => s.id === selectedStudentId) ?? null : null

  const openLayoutModal = () => {
    if (!detail) return
    showModal({
      title: `布局设置 · ${detail.plan.name}`,
      subtitle: '调整排数、列数、过道与不可用座位；超出新范围的学生会回到未入座，可撤销。',
      size: 'lg',
      body: (close) => (
        <LayoutForm
          detail={detail}
          close={close}
          onSave={async (rows, cols, layout) => {
            pushUndo()
            setBusy(true)
            try {
              const updated = await api.updateLayout(detail.plan.id, { rows, cols, layout })
              setDetail(updated)
              setSelectedSeatId(null)
              await refresh()
              toast('布局已更新', 'success')
              close()
            } catch (err) {
              toast(err instanceof Error ? err.message : String(err), 'error')
            } finally {
              setBusy(false)
            }
          }}
        />
      )
    })
  }

  const openNewPlanModal = () => {
    if (!currentClass) return
    showModal({
      title: '新建座位方案',
      subtitle: '例如“考试座位”“小组座位”；每个班级可保留多个方案。',
      size: 'sm',
      body: (close) => (
        <PlanCreateForm
          defaultName="考试座位"
          close={close}
          onSave={async (name, rows, cols) => {
            try {
              const created = await api.createPlan(currentClass.id, {
                name,
                rows,
                cols,
                layout: { aisles: cols > 4 ? [Math.floor(cols / 2)] : [], disabled: [], podium: 'front' }
              })
              await refresh()
              setPlanId(created.plan.id)
              setSelectedSeatId(null)
              toast(`已创建方案“${created.plan.name}”`, 'success')
              close()
            } catch (err) {
              toast(err instanceof Error ? err.message : String(err), 'error')
            }
          }}
        />
      )
    })
  }

  const openCopyPlan = () => {
    if (!detail) return
    showModal({
      title: '复制座位方案',
      subtitle: `将复制“${detail.plan.name}”的布局、入座与锁定状态。`,
      size: 'sm',
      body: (close) => (
        <PlanNameForm
          label="新方案名称"
          initial={`${detail.plan.name} - 副本`}
          close={close}
          onSave={async (name) => {
            try {
              const created = await api.copyPlan(detail.plan.id, name)
              await refresh()
              setPlanId(created.plan.id)
              toast('方案已复制', 'success')
              close()
            } catch (err) {
              toast(err instanceof Error ? err.message : String(err), 'error')
            }
          }}
        />
      )
    })
  }

  const openRenamePlan = () => {
    if (!detail) return
    showModal({
      title: '重命名方案',
      size: 'sm',
      body: (close) => (
        <PlanNameForm
          label="方案名称"
          initial={detail.plan.name}
          close={close}
          onSave={async (name) => {
            try {
              await api.renamePlan(detail.plan.id, name)
              await refresh()
              toast('方案已重命名', 'success')
              close()
            } catch (err) {
              toast(err instanceof Error ? err.message : String(err), 'error')
            }
          }}
        />
      )
    })
  }

  const removePlan = async () => {
    if (!detail) return
    const ok = await confirmAction({
      title: '删除座位方案',
      danger: true,
      confirmText: '确认删除',
      message: `将删除方案“${detail.plan.name}”及其座位安排（不影响学生名单与成绩）。确认删除？`
    })
    if (!ok) return
    try {
      await api.deletePlan(detail.plan.id)
      await refresh()
      const remaining = plans.filter((p) => p.id !== detail.plan.id)
      setPlanId(remaining.find((p) => p.isActive)?.id ?? remaining[0]?.id ?? null)
      toast('方案已删除', 'success')
    } catch (err) {
      toast(err instanceof Error ? err.message : String(err), 'error')
    }
  }

  const setActive = async (id: string) => {
    try {
      await api.setActivePlan(id)
      await refresh()
      toast('已设为当前方案', 'success')
    } catch (err) {
      toast(err instanceof Error ? err.message : String(err), 'error')
    }
  }

  const exportPng = async () => {
    if (!detail) return
    const ok = await confirmAction({
      title: '导出座位表 PNG · 敏感信息提示',
      confirmText: '继续导出',
      message: (
        <div>
          <p>导出的高清 PNG 将包含学生姓名与座位安排等个人信息。</p>
          <ul className="confirm-list">
            <li>保存位置由你选择；应用不保留副本、不上传。</li>
            <li>文件名不含学生姓名，请妥善保管导出文件。</li>
            {(!webglAvailable || view === '2d') && <li>当前将使用 2D 平面高清图导出。</li>}
          </ul>
        </div>
      )
    })
    if (!ok) return
    try {
      const dateText = todayIso()
      let dataUrl: string
      if (view === '2d' || !webglAvailable || !sceneRef.current) {
        dataUrl = render2DSeatCanvas({
          plan: detail.plan,
          seats: detail.seats,
          students: detail.students,
          title: `${currentClass?.name ?? ''} · 座位表`,
          subtitle: `${detail.plan.name} · ${detail.plan.rows} 排 × ${detail.plan.cols} 列`,
          dateText
        })
      } else {
        dataUrl = sceneRef.current.exportPng(2400, 1500)
      }
      const res = await api.exportSeatingPng({ planId: detail.plan.id, dataUrl, dateText })
      if (res.canceled) toast('已取消导出', 'info')
      else if (res.path && res.path !== '浏览器打印对话框') toast(`PNG 已导出：${res.path}`, 'success')
      else toast('PNG 已开始下载', 'success')
    } catch (err) {
      toast(err instanceof Error ? err.message : String(err), 'error')
    }
  }

  const exportPdf = async () => {
    if (!detail) return
    const ok = await confirmAction({
      title: '导出座位表 PDF · 敏感信息提示',
      confirmText: '继续导出',
      message: (
        <div>
          <p>导出的 A4 横向 PDF 将包含学生姓名、3D 快照与 2D 座位网格。</p>
          <ul className="confirm-list">
            <li>文件包含班级、方案、日期、讲台标识与未入座人数。</li>
            <li>保存位置由你选择；应用不保留副本、不上传；请妥善保管。</li>
            {(!webglAvailable || !sceneRef.current) && <li>WebGL 不可用，将导出 2D 座位网格版 PDF。</li>}
          </ul>
        </div>
      )
    })
    if (!ok) return
    try {
      const imageDataUrl =
        webglAvailable && sceneRef.current ? sceneRef.current.exportPng(2400, 1500) : null
      const res = await api.exportSeatingPdf({ planId: detail.plan.id, imageDataUrl, dateText: todayIso() })
      if (res.canceled) toast('已取消导出', 'info')
      else toast(res.path && res.path !== '浏览器打印对话框' ? `PDF 已保存：${res.path}` : '已打开打印窗口，请选择“另存为 PDF”', 'success')
    } catch (err) {
      toast(err instanceof Error ? err.message : String(err), 'error')
    }
  }

  if (!currentClass) {
    return (
      <div className="page-seating">
        <div className="empty-card">
          <h3>请先创建班级</h3>
          <p>座位方案属于班级。</p>
        </div>
      </div>
    )
  }

  const seatedCount = detail ? detail.seats.filter((s) => s.studentId).length : 0
  const activeStudents = detail ? detail.students.filter((s) => s.status === 'active') : []
  const unassigned = detail ? getUnassignedStudents(detail.seats, detail.students) : []
  const filteredStudents = detail
    ? detail.students.filter((s) => {
        const k = keyword.trim().toLowerCase()
        return !k || s.name.toLowerCase().includes(k) || s.studentNo.toLowerCase().includes(k)
      })
    : []
  const seatByStudent = new Map<string, Seat>()
  if (detail) for (const s of detail.seats) if (s.studentId) seatByStudent.set(s.studentId, s)
  const aisles = detail ? new Set(detail.plan.layout.aisles ?? []) : new Set<number>()
  const seatMap = detail ? new Map(detail.seats.map((s) => [seatKey(s.rowNo, s.colNo), s])) : new Map()

  return (
    <div className="page-seating">
      <div className="page-head seating-head">
        <div>
          <div className="eyebrow">3D 座位编排 · {currentClass.name}</div>
          <h2>把教室，排成看得见的样子</h2>
          <p>拖拽入座、交换、锁定与随机填充；3D 与 2D 实时同步。座位只显示姓名，不按成绩或性别着色。</p>
        </div>
        <div className="page-actions">
          <button className="btn btn-sm" type="button" onClick={openNewPlanModal}>
            <IconPlus size={14} />
            <span>新建方案</span>
          </button>
        </div>
      </div>

      {plans.length > 0 && (
        <div className="plan-bar">
          {plans.map((p) => (
            <button
              key={p.id}
              type="button"
              className={`plan-chip ${p.id === planId ? 'active' : ''}`}
              onClick={() => {
                setPlanId(p.id)
                setSelectedSeatId(null)
                setSelectedStudentId(null)
              }}
            >
              <span className="plan-chip-name">{p.name}</span>
              {p.isActive && <span className="tag green xs">当前</span>}
              <small>
                {p.rows}×{p.cols}
              </small>
            </button>
          ))}
          {detail && (
            <div className="plan-actions">
              {!detail.plan.isActive && (
                <button className="link-btn" type="button" onClick={() => void setActive(detail.plan.id)}>
                  设为当前
                </button>
              )}
              <button className="icon-btn sm" type="button" title="重命名" onClick={openRenamePlan}>
                <IconEdit size={15} />
              </button>
              <button className="icon-btn sm" type="button" title="复制方案" onClick={openCopyPlan}>
                <IconCopy size={15} />
              </button>
              <button className="icon-btn sm danger" type="button" title="删除方案" onClick={() => void removePlan()}>
                <IconTrash size={15} />
              </button>
            </div>
          )}
        </div>
      )}

      {!detail ? (
        <div className="empty-card">
          <span className="icon-tile sky">
            <IconCube size={22} />
          </span>
          <h3>{plans.length === 0 ? '还没有座位方案' : '正在读取座位方案…'}</h3>
          <p>创建一个座位方案后，即可在 3D 教室中编排座位并导出 PNG / PDF。</p>
          {plans.length === 0 && (
            <button className="btn btn-primary" type="button" onClick={openNewPlanModal}>
              <IconPlus size={16} />
              <span>新建座位方案</span>
            </button>
          )}
        </div>
      ) : (
        <>
          {(!webglAvailable || webglError) && (
            <div className="notice warn">
              <IconAlert size={16} />
              <div>
                <b>WebGL2 不可用，已自动切换到 2D 平面</b>
                <p>
                  {webglError || '当前环境未能初始化 WebGL2。'} 编排与 2D 平面 PDF / PNG 导出仍可用；3D 导出已禁用。
                </p>
              </div>
            </div>
          )}

          <div className="seating-layout">
            <aside className="roster-panel">
              <div className="roster-head">
                <div className="roster-title">
                  <IconUsers size={16} />
                  <b>学生名单</b>
                  <span className="tag gray xs">{activeStudents.length} 人</span>
                </div>
                <div className="search-box sm">
                  <IconSearch size={14} />
                  <input value={keyword} onChange={(e) => setKeyword(e.target.value)} placeholder="搜索姓名 / 学号" />
                </div>
              </div>
              {selectedStudent && (
                <div className="selected-student-banner">
                  <span>
                    已选 <b>{selectedStudent.name}</b>，点击座位入座 / 交换
                  </span>
                  <button className="icon-btn sm" type="button" onClick={() => setSelectedStudentId(null)} title="取消选择">
                    <IconX size={14} />
                  </button>
                </div>
              )}
              <div className="roster-scroll">
                <div className="roster-section-title">
                  未入座 <span>{unassigned.length}</span>
                </div>
                {unassigned.filter((s) => filteredStudents.some((f) => f.id === s.id)).map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    draggable
                    onDragStart={(e) => {
                      e.dataTransfer.setData('text/student-id', s.id)
                      e.dataTransfer.effectAllowed = 'move'
                    }}
                    className={`roster-item unassigned ${selectedStudentId === s.id ? 'selected' : ''}`}
                    onClick={() => {
                      setSelectedStudentId(selectedStudentId === s.id ? null : s.id)
                      setSelectedSeatId(null)
                    }}
                  >
                    <span className="student-avatar sm">{s.name.slice(0, 1)}</span>
                    <span className="roster-item-main">
                      <b>{s.name}</b>
                      <small>{s.studentNo}</small>
                    </span>
                    <span className="drag-hint">拖拽</span>
                  </button>
                ))}
                {unassigned.filter((s) => filteredStudents.some((f) => f.id === s.id)).length === 0 && (
                  <div className="roster-empty">没有未入座学生</div>
                )}

                <div className="roster-section-title" style={{ marginTop: 10 }}>
                  已入座 <span>{seatedCount}</span>
                </div>
                {filteredStudents
                  .filter((s) => seatByStudent.has(s.id))
                  .map((s) => {
                    const seat = seatByStudent.get(s.id)!
                    return (
                      <button
                        key={s.id}
                        type="button"
                        draggable
                        onDragStart={(e) => {
                          e.dataTransfer.setData('text/student-id', s.id)
                          e.dataTransfer.effectAllowed = 'move'
                        }}
                        className={`roster-item seated ${selectedStudentId === s.id ? 'selected' : ''} ${seat.isLocked ? 'locked' : ''}`}
                        onClick={() => {
                          setSelectedStudentId(selectedStudentId === s.id ? null : s.id)
                          setSelectedSeatId(seat.id)
                        }}
                      >
                        <span className="student-avatar sm">{s.name.slice(0, 1)}</span>
                        <span className="roster-item-main">
                          <b>{s.name}</b>
                          <small>
                            {s.studentNo} · {seat.seatCode}
                          </small>
                        </span>
                        {seat.isLocked && (
                          <span className="lock-flag" title="已锁定">
                            <IconLockMini size={13} />
                          </span>
                        )}
                      </button>
                    )
                  })}
                {filteredStudents.length === 0 && <div className="roster-empty">没有匹配的学生</div>}
              </div>
            </aside>

            <section className="seating-stage">
              <div className="stage-toolbar">
                <div className="view-switch">
                  <button
                    type="button"
                    className={view === '3d' ? 'active' : ''}
                    disabled={!webglAvailable}
                    onClick={() => setView('3d')}
                  >
                    <IconCube size={14} /> 3D 斜视
                  </button>
                  <button
                    type="button"
                    className={view === 'top' ? 'active' : ''}
                    disabled={!webglAvailable}
                    onClick={() => setView('top')}
                  >
                    俯视
                  </button>
                  <button type="button" className={view === '2d' ? 'active' : ''} onClick={() => setView('2d')}>
                    <IconGrid size={14} /> 2D 平面
                  </button>
                </div>
                <div className="stage-actions">
                  {view !== '2d' && webglAvailable && (
                    <button className="btn btn-xs" type="button" onClick={() => sceneRef.current?.setView('reset')}>
                      重置视角
                    </button>
                  )}
                  <button className="btn btn-xs" type="button" onClick={randomFill} disabled={busy}>
                    随机填充未分配
                  </button>
                  <button className="icon-btn sm" type="button" title="撤销" onClick={() => void undo()} disabled={!undoStack.length || busy}>
                    <IconUndo size={15} />
                  </button>
                  <button className="icon-btn sm" type="button" title="重做" onClick={() => void redo()} disabled={!redoStack.length || busy}>
                    <IconRedo size={15} />
                  </button>
                  <button className="btn btn-xs" type="button" onClick={openLayoutModal}>
                    <IconSettings size={13} /> 布局
                  </button>
                  <button className="btn btn-xs" type="button" onClick={() => void exportPng()}>
                    <IconDownload size={13} /> PNG
                  </button>
                  <button className="btn btn-xs btn-primary" type="button" onClick={() => void exportPdf()}>
                    <IconDownload size={13} /> PDF
                  </button>
                </div>
              </div>

              <div className="stage-body">
                <div
                  className="three-wrap"
                  style={{ display: view === '2d' ? 'none' : 'block' }}
                  ref={canvasContainerRef}
                />
                {view !== '2d' && webglAvailable && (
                  <div className="stage-hint">
                    拖动空白处旋转 · 滚轮缩放 · 右键平移 · 拖动学生到座位 / 点击两座交换
                  </div>
                )}

                {view === '2d' && (
                  <div className="grid2d-wrap">
                    <div className="podium-bar">讲 台 · 前 方</div>
                    <div className="grid2d-scroll">
                      <div
                        className="grid2d"
                        style={{ minWidth: Math.max(520, detail.plan.cols * 64 + (detail.plan.layout.aisles?.length ?? 0) * 18 + 56) }}
                      >
                        <div className="grid2d-header">
                          <span className="grid2d-rowlabel" />
                          {Array.from({ length: detail.plan.cols }, (_, i) => i + 1).flatMap((c) => {
                            const items = [
                              <span key={`h-${c}`} className="grid2d-colhead">
                                {c} 列
                              </span>
                            ]
                            if (aisles.has(c) && c < detail.plan.cols) {
                              items.push(<span key={`h-aisle-${c}`} className="grid2d-aisle" />)
                            }
                            return items
                          })}
                        </div>
                        {Array.from({ length: detail.plan.rows }, (_, i) => i + 1).map((r) => (
                          <div key={r} className="grid2d-row">
                            <span className="grid2d-rowlabel">第 {r} 排</span>
                            {Array.from({ length: detail.plan.cols }, (_, i) => i + 1).flatMap((c) => {
                              const seat = seatMap.get(seatKey(r, c))
                              const student = seat?.studentId ? detail.students.find((s) => s.id === seat.studentId) : null
                              const cellKey = `c-${r}-${c}`
                              const items: ReactNode[] = []
                              if (!seat) {
                                items.push(<span key={cellKey} className="grid2d-cell disabled" />)
                              } else {
                                const isSelected = seat.id === selectedSeatId
                                const isTarget = !!selectedStudentId || (!!selectedSeatId && selectedSeatId !== seat.id)
                                items.push(
                                  <button
                                    key={cellKey}
                                    type="button"
                                    draggable={!!student && !seat.isDisabled}
                                    onDragStart={(e) => {
                                      if (student) {
                                        e.dataTransfer.setData('text/seat-id', seat.id)
                                        e.dataTransfer.effectAllowed = 'move'
                                      }
                                    }}
                                    onDragOver={(e) => {
                                      if (!seat.isDisabled) e.preventDefault()
                                    }}
                                    onDrop={(e) => {
                                      e.preventDefault()
                                      const sid = e.dataTransfer.getData('text/student-id')
                                      const seatId = e.dataTransfer.getData('text/seat-id')
                                      if (sid) handleAssign(sid, seat.id)
                                      else if (seatId && seatId !== seat.id) handleSwap(seatId, seat.id)
                                    }}
                                    onClick={() => handleSeatClick(seat.id)}
                                    className={`grid2d-cell ${seat.isDisabled ? 'disabled' : ''} ${student ? 'occupied' : 'empty'} ${seat.isLocked ? 'locked' : ''} ${isSelected ? 'selected' : ''} ${isTarget && !seat.isDisabled ? 'targetable' : ''}`}
                                    title={`${seat.seatCode}${student ? ` · ${student.name}` : seat.isDisabled ? ' · 不可用' : ' · 空位'}`}
                                  >
                                    {seat.isDisabled ? (
                                      <span className="cell-muted">不可用</span>
                                    ) : student ? (
                                      <>
                                        <span className="cell-name">{student.name}</span>
                                        {seat.isLocked && <IconLockMini size={11} className="cell-lock" />}
                                      </>
                                    ) : (
                                      <span className="cell-muted">空位</span>
                                    )}
                                  </button>
                                )
                              }
                              if (aisles.has(c) && c < detail.plan.cols) {
                                items.push(<span key={`aisle-${r}-${c}`} className="grid2d-aisle" />)
                              }
                              return items
                            })}
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </section>

            <aside className="detail-panel">
              <div className="detail-card">
                <h4>方案统计</h4>
                <div className="plan-stats">
                  <div>
                    <b>{seatedCount}</b>
                    <span>已入座</span>
                  </div>
                  <div>
                    <b>{unassigned.length}</b>
                    <span>未入座</span>
                  </div>
                  <div>
                    <b>{detail.seats.filter((s) => !s.isDisabled && !s.studentId).length}</b>
                    <span>空位</span>
                  </div>
                  <div>
                    <b>{detail.seats.filter((s) => s.isLocked).length}</b>
                    <span>已锁定</span>
                  </div>
                  <div>
                    <b>{detail.seats.filter((s) => s.isDisabled).length}</b>
                    <span>不可用</span>
                  </div>
                  <div>
                    <b>{detail.seats.length}</b>
                    <span>座位总数</span>
                  </div>
                </div>
              </div>

              <div className="detail-card">
                <h4>当前选中</h4>
                {selectedSeat ? (
                  <div className="seat-detail">
                    <div className="seat-detail-head">
                      <span className="seat-code-badge">{selectedSeat.seatCode}</span>
                      {selectedSeat.isDisabled && <span className="tag gray xs">不可用</span>}
                      {selectedSeat.isLocked && <span className="tag gold xs">已锁定</span>}
                      {!selectedSeat.isDisabled && !selectedSeat.studentId && <span className="tag gray xs">空位</span>}
                    </div>
                    {selectedSeatStudent ? (
                      <div className="seat-student">
                        <span className="student-avatar">{selectedSeatStudent.name.slice(0, 1)}</span>
                        <div>
                          <b>{selectedSeatStudent.name}</b>
                          <small>学号 {selectedSeatStudent.studentNo}</small>
                        </div>
                      </div>
                    ) : (
                      <p className="muted small">{selectedSeat.isDisabled ? '该座位已设为不可用，不能安排学生。' : '该座位当前没有学生。'}</p>
                    )}
                    {selectedSeatStudent && (
                      <div className="evidence-chips" style={{ marginTop: 6 }}>
                        <span className="evidence-chip">成绩与排名不显示</span>
                      </div>
                    )}
                    <div className="seat-actions">
                      {!selectedSeat.isDisabled && (
                        <button
                          className="btn btn-sm"
                          type="button"
                          disabled={busy}
                          onClick={() => mutateSeats((seats) => toggleLockSeat(seats, selectedSeat.id))}
                        >
                          {selectedSeat.isLocked ? <IconUnlock size={14} /> : <IconLock size={14} />}
                          <span>{selectedSeat.isLocked ? '解锁' : '锁定座位'}</span>
                        </button>
                      )}
                      {selectedSeatStudent && (
                        <button
                          className="btn btn-sm"
                          type="button"
                          disabled={busy}
                          onClick={() => mutateSeats((seats) => removeSeatAssignment(seats, selectedSeat.id))}
                        >
                          移出座位
                        </button>
                      )}
                      {selectedSeatStudent && !selectedSeat.isLocked && (
                        <button
                          className="btn btn-sm"
                          type="button"
                          disabled={busy}
                          onClick={() => {
                            setSelectedStudentId(selectedSeatStudent.id)
                            setSelectedSeatId(null)
                          }}
                        >
                          选中学生改派
                        </button>
                      )}
                      <button
                        className="btn btn-sm btn-danger-ghost"
                        type="button"
                        disabled={busy}
                        onClick={() => mutateSeats((seats) => toggleDisabledSeat(seats, selectedSeat.id))}
                      >
                        {selectedSeat.isDisabled ? '恢复可用' : '设为不可用'}
                      </button>
                    </div>
                  </div>
                ) : (
                  <p className="muted small">
                    {selectedStudent
                      ? `已选中学生 ${selectedStudent.name}：点击任意空位入座，或点击已入座座位进行交换。`
                      : '点击 3D / 2D 中的座位查看详情；或先选择左侧学生再点击座位。'}
                  </p>
                )}
              </div>

              <div className="detail-card">
                <h4>操作提示</h4>
                <ul className="tips-list">
                  <li>从左侧名单拖学生到座位，或先选学生再点座位。</li>
                  <li>拖动已入座学生到另一座位即交换；也可点击两个座位交换。</li>
                  <li>锁定座位后，随机填充与交换都会保护它。</li>
                  <li>随机填充只安排未入座学生到未锁定空位；不按成绩排座。</li>
                  <li>WebGL2 不可用时自动切换到 2D 平面，仍可编排与导出 2D 座位表。</li>
                </ul>
              </div>
            </aside>
          </div>
        </>
      )}
    </div>
  )
}

function PlanCreateForm({
  defaultName,
  close,
  onSave
}: {
  defaultName: string
  close: () => void
  onSave: (name: string, rows: number, cols: number) => void | Promise<void>
}) {
  const [name, setName] = useState(defaultName)
  const [rows, setRows] = useState('6')
  const [cols, setCols] = useState('8')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  const submit = async () => {
    setError('')
    if (!name.trim()) {
      setError('请填写方案名称')
      return
    }
    const r = Number(rows)
    const c = Number(cols)
    if (!Number.isInteger(r) || !Number.isInteger(c) || r < 1 || c < 1 || r > MAX_ROWS_COLS || c > MAX_ROWS_COLS) {
      setError(`排数与列数需为 1–${MAX_ROWS_COLS} 的整数`)
      return
    }
    if (r * c > 100) {
      setError('座位总数不能超过 100')
      return
    }
    setSaving(true)
    try {
      await onSave(name.trim(), r, c)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="plan-form">
      <div className="form-grid form-grid-3">
        <label className="field">
          <span>方案名称</span>
          <input value={name} onChange={(e) => setName(e.target.value)} autoFocus maxLength={30} />
        </label>
        <label className="field">
          <span>排数（1–15）</span>
          <input type="number" min={1} max={15} value={rows} onChange={(e) => setRows(e.target.value)} />
        </label>
        <label className="field">
          <span>列数（1–15）</span>
          <input type="number" min={1} max={15} value={cols} onChange={(e) => setCols(e.target.value)} />
        </label>
      </div>
      {error && <div className="inline-error">{error}</div>}
      <div className="modal-actions">
        <button className="btn" type="button" onClick={close}>
          取消
        </button>
        <button className="btn btn-primary" type="button" onClick={submit} disabled={saving}>
          <IconCheck size={16} />
          <span>{saving ? '创建中…' : '创建方案'}</span>
        </button>
      </div>
    </div>
  )
}

function PlanNameForm({
  label,
  initial,
  close,
  onSave
}: {
  label: string
  initial: string
  close: () => void
  onSave: (name: string) => void | Promise<void>
}) {
  const [name, setName] = useState(initial)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const submit = async () => {
    if (!name.trim()) {
      setError('请填写方案名称')
      return
    }
    setSaving(true)
    try {
      await onSave(name.trim())
    } finally {
      setSaving(false)
    }
  }
  return (
    <div className="plan-form">
      <label className="field">
        <span>{label}</span>
        <input value={name} onChange={(e) => setName(e.target.value)} autoFocus maxLength={30} />
      </label>
      {error && <div className="inline-error">{error}</div>}
      <div className="modal-actions">
        <button className="btn" type="button" onClick={close}>
          取消
        </button>
        <button className="btn btn-primary" type="button" onClick={submit} disabled={saving}>
          <IconCheck size={16} />
          <span>{saving ? '保存中…' : '保存'}</span>
        </button>
      </div>
    </div>
  )
}

function LayoutForm({
  detail,
  close,
  onSave
}: {
  detail: SeatingPlanDetail
  close: () => void
  onSave: (rows: number, cols: number, layout: SeatingLayout) => void | Promise<void>
}) {
  const [rows, setRows] = useState(String(detail.plan.rows))
  const [cols, setCols] = useState(String(detail.plan.cols))
  const [aisles, setAisles] = useState<number[]>(detail.plan.layout.aisles ?? [])
  const [disabled, setDisabled] = useState<string[]>(detail.plan.layout.disabled ?? [])
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  const rNum = Math.max(1, Math.min(MAX_ROWS_COLS, Number(rows) || 1))
  const cNum = Math.max(1, Math.min(MAX_ROWS_COLS, Number(cols) || 1))

  const toggleAisle = (col: number) => {
    setAisles((prev) => (prev.includes(col) ? prev.filter((x) => x !== col) : [...prev, col].sort((a, b) => a - b)))
  }

  const toggleDisabled = (row: number, col: number) => {
    const key = seatKey(row, col)
    setDisabled((prev) => (prev.includes(key) ? prev.filter((x) => x !== key) : [...prev, key]))
  }

  const submit = async () => {
    setError('')
    const r = Number(rows)
    const c = Number(cols)
    if (!Number.isInteger(r) || !Number.isInteger(c) || r < 1 || c < 1 || r > MAX_ROWS_COLS || c > MAX_ROWS_COLS) {
      setError(`排数与列数需为 1–${MAX_ROWS_COLS} 的整数`)
      return
    }
    if (r * c > 100) {
      setError('座位总数不能超过 100')
      return
    }
    const layout: SeatingLayout = normalizeLayout(r, c, {
      aisles: aisles.filter((a) => a >= 1 && a < c),
      disabled: disabled.filter((k) => {
        const pos = parseSeatKey(k)
        return pos && pos.row <= r && pos.col <= c
      }),
      podium: 'front'
    })
    setSaving(true)
    try {
      await onSave(r, c, layout)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="layout-form">
      <div className="form-grid form-grid-2">
        <label className="field">
          <span>排数（1–15）</span>
          <input type="number" min={1} max={15} value={rows} onChange={(e) => setRows(e.target.value)} />
        </label>
        <label className="field">
          <span>列数（1–15）</span>
          <input type="number" min={1} max={15} value={cols} onChange={(e) => setCols(e.target.value)} />
        </label>
      </div>
      <p className="hint-line">
        共 {rNum * cNum} 个座位（上限 100）· 排号从讲台向后数，列号从教室左侧向右数；讲台方向固定为前方。
      </p>

      <div className="layout-section">
        <h4>过道位置</h4>
        <p className="muted small">选择在某一列之后留出过道（例如选择第 4 列表示第 4 列与第 5 列之间）。</p>
        <div className="aisle-options">
          {Array.from({ length: Math.max(0, cNum - 1) }, (_, i) => i + 1).map((c) => (
            <label key={c} className={`check-chip ${aisles.includes(c) ? 'checked' : ''}`}>
              <input type="checkbox" checked={aisles.includes(c)} onChange={() => toggleAisle(c)} />
              <span>第 {c} 列后</span>
            </label>
          ))}
          {cNum <= 1 && <span className="muted small">只有 1 列时没有过道位置</span>}
        </div>
      </div>

      <div className="layout-section">
        <h4>不可用座位</h4>
        <p className="muted small">点击下方座位切换“不可用”；设为不可用时，座位上的学生会回到未入座。</p>
        <div className="layout-seat-grid" style={{ gridTemplateColumns: `repeat(${cNum}, minmax(0, 1fr))` }}>
          {Array.from({ length: rNum }, (_, ri) => ri + 1).flatMap((r) =>
            Array.from({ length: cNum }, (_, ci) => ci + 1).map((c) => {
              const key = seatKey(r, c)
              const isDisabled = disabled.includes(key)
              return (
                <button
                  key={key}
                  type="button"
                  className={`layout-seat-btn ${isDisabled ? 'disabled' : ''}`}
                  onClick={() => toggleDisabled(r, c)}
                  title={seatCode(r, c)}
                >
                  {r}-{c}
                </button>
              )
            })
          )}
        </div>
      </div>

      {error && <div className="inline-error">{error}</div>}
      <div className="modal-actions">
        <button className="btn" type="button" onClick={close}>
          取消
        </button>
        <button className="btn btn-primary" type="button" onClick={submit} disabled={saving}>
          <IconCheck size={16} />
          <span>{saving ? '保存中…' : '保存布局'}</span>
        </button>
      </div>
    </div>
  )
}
