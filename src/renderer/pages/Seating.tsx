import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent as ReactMouseEvent, type ReactNode } from 'react'
import { MAX_ROWS_COLS } from '@shared/constants'
import {
  assignStudentToSeat,
  getUnassignedStudents,
  normalizeLayout,
  randomAssignSeats,
  removeSeatAssignment,
  swapStudentsSeats,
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
  IconRefresh,
  IconSearch,
  IconSettings,
  IconTalk,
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
  const handlersRef = useRef<{ click: (seatId: string) => void }>({
    click: () => undefined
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
          setSelectedStudentId((prev) => (prev && d.students.some((s) => s.id === prev) ? prev : null))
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
          onSeatClick: (seatId) => handlersRef.current.click(seatId)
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
    async (nextSeats: Seat[], successMessage?: string) => {
      if (!detail) return
      setBusy(true)
      try {
        const updated = await api.saveSeats(detail.plan.id, nextSeats)
        setDetail(updated)
        await refresh()
        if (successMessage) toast(successMessage, 'success')
      } catch (err) {
        toast(err instanceof Error ? err.message : String(err), 'error')
      } finally {
        setBusy(false)
      }
    },
    [api, detail, refresh, toast]
  )

  const mutateSeats = useCallback(
    (fn: (seats: Seat[]) => Seat[], successMessage?: string) => {
      if (!detail || busy) return
      try {
        const next = fn(detail.seats)
        if (next === detail.seats) return
        pushUndo()
        void applySeats(next, successMessage)
      } catch (err) {
        toast(err instanceof Error ? err.message : String(err), 'error')
      }
    },
    [detail, busy, pushUndo, applySeats, toast]
  )

  const handleSeatClick = useCallback(
    (seatId: string) => {
      if (!detail || busy) return
      const seat = detail.seats.find((s) => s.id === seatId)
      if (!seat) return
      const occupantId = seat.studentId

      if (selectedStudentId) {
        if (occupantId === selectedStudentId) {
          setSelectedStudentId(null)
          setSelectedSeatId(seat.id)
          return
        }
        if (occupantId) {
          const first = selectedStudentId
          setSelectedStudentId(null)
          setSelectedSeatId(seat.id)
          mutateSeats((seats) => swapStudentsSeats(seats, first, occupantId), '已交换座位')
          return
        }
        if (seat.isDisabled) {
          toast('不可用座位不能安排学生', 'info')
          return
        }
        if (seat.isLocked) {
          toast('该座位已锁定，请先解锁', 'info')
          return
        }
        const sid = selectedStudentId
        setSelectedStudentId(null)
        setSelectedSeatId(seat.id)
        mutateSeats((seats) => assignStudentToSeat(seats, sid, seat.id), '已安排入座')
        return
      }

      if (occupantId) {
        setSelectedStudentId(occupantId)
        setSelectedSeatId(seat.id)
        return
      }
      setSelectedSeatId((prev) => (prev === seat.id ? null : seat.id))
    },
    [detail, busy, selectedStudentId, mutateSeats, toast]
  )

  const handleStudentSelect = useCallback(
    (studentId: string) => {
      if (!detail || busy) return
      const seat = detail.seats.find((s) => s.studentId === studentId) ?? null
      if (!selectedStudentId) {
        setSelectedStudentId(studentId)
        setSelectedSeatId(seat?.id ?? null)
        return
      }
      if (selectedStudentId === studentId) {
        setSelectedStudentId(null)
        setSelectedSeatId(seat?.id ?? null)
        return
      }
      const first = selectedStudentId
      setSelectedStudentId(null)
      setSelectedSeatId(seat?.id ?? null)
      mutateSeats((seats) => swapStudentsSeats(seats, first, studentId), '已交换座位')
    },
    [detail, busy, selectedStudentId, mutateSeats]
  )

  const toggleTalkative = useCallback(
    async (studentId: string) => {
      const st = detail?.students.find((s) => s.id === studentId)
      if (!st || busy) return
      setBusy(true)
      try {
        await api.updateStudent(studentId, { isTalkative: !st.isTalkative })
        await refresh()
        toast(!st.isTalkative ? `已将 ${st.name} 标记为爱讲话` : `已取消 ${st.name} 的爱讲话标记`, 'success')
      } catch (err) {
        toast(err instanceof Error ? err.message : String(err), 'error')
      } finally {
        setBusy(false)
      }
    },
    [api, busy, detail, refresh, toast]
  )

  useEffect(() => {
    handlersRef.current = { click: handleSeatClick }
  }, [handleSeatClick])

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

  const randomAssign = () => {
    if (!detail || busy) return
    const activeStudents = detail.students.filter((s) => s.status === 'active')
    if (!activeStudents.length) {
      toast('还没有可分配的在读学生', 'info')
      return
    }
    const available = detail.seats.filter((s) => !s.isDisabled && !s.isLocked)
    if (!available.length) {
      toast('没有可用座位（已锁定或不可用的座位不参与随机分配）', 'info')
      return
    }
    setSelectedStudentId(null)
    setSelectedSeatId(null)
    mutateSeats(
      (seats) => randomAssignSeats(seats, detail.students, { aisles: detail.plan.layout.aisles }),
      `已随机分配 ${Math.min(activeStudents.length, available.length)} 名学生`
    )
  }

  const selectedSeat = detail?.seats.find((s) => s.id === selectedSeatId) ?? null
  const selectedSeatStudent = selectedSeat?.studentId ? detail?.students.find((s) => s.id === selectedSeat.studentId) ?? null : null
  const selectedStudent = selectedStudentId ? detail?.students.find((s) => s.id === selectedStudentId) ?? null : null
  const selectedStudentSeat = selectedStudentId ? detail?.seats.find((s) => s.studentId === selectedStudentId) ?? null : null

  const clearSelection = useCallback(() => {
    setSelectedStudentId(null)
    setSelectedSeatId(null)
  }, [])

  const handleContextMenu = useCallback(
    (e: ReactMouseEvent<HTMLDivElement>) => {
      e.preventDefault()
      clearSelection()
    },
    [clearSelection]
  )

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
      <div className="page-seating" onContextMenu={(e) => e.preventDefault()}>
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
  const talkativeCount = activeStudents.filter((s) => s.isTalkative).length

  return (
    <div className="page-seating" onContextMenu={handleContextMenu}>
      <div className="page-head seating-head">
        <div>
          <div className="eyebrow">{currentClass.name} · 座位编排</div>
          <h2>座位编排</h2>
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
          <p>创建方案后即可编排座位。</p>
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
                <b>当前环境不支持 3D 加速，已切换到 2D 平面</b>
                <p>座位编排与 2D 导出仍可正常使用。</p>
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
                  {talkativeCount > 0 && <span className="tag orange xs">爱讲话 {talkativeCount}</span>}
                </div>
                <div className="search-box sm">
                  <IconSearch size={14} />
                  <input value={keyword} onChange={(e) => setKeyword(e.target.value)} placeholder="搜索学生" />
                </div>
              </div>
              <div className="roster-tip">点击学生选中，再点另一名学生交换座位；点喇叭可标记爱讲话。</div>
              {selectedStudent && (
                <div className="selected-student-banner">
                  <span>
                    已选 <b>{selectedStudent.name}</b>
                    {selectedStudentSeat ? ` · ${selectedStudentSeat.seatCode}` : ' · 未入座'}
                  </span>
                  <button
                    className="icon-btn sm"
                    type="button"
                    onClick={() => setSelectedStudentId(null)}
                    title="取消选择"
                    aria-label="取消选择"
                  >
                    <IconX size={14} />
                  </button>
                </div>
              )}
              <div className="roster-scroll">
                <div className="roster-section-title">
                  未入座 <span>{unassigned.length}</span>
                </div>
                {unassigned.filter((s) => filteredStudents.some((f) => f.id === s.id)).map((s) => (
                  <div
                    key={s.id}
                    role="button"
                    tabIndex={0}
                    className={`roster-item unassigned ${selectedStudentId === s.id ? 'selected' : ''} ${s.isTalkative ? 'talkative' : ''}`}
                    onClick={() => handleStudentSelect(s.id)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault()
                        handleStudentSelect(s.id)
                      }
                    }}
                  >
                    <span className="student-avatar sm">{s.name.slice(0, 1)}</span>
                    <span className="roster-item-main">
                      <span className="roster-name-line">
                        <b>{s.name}</b>
                        {s.isTalkative && <span className="talk-flag">爱讲话</span>}
                      </span>
                      <small>{s.studentNo} · 未入座</small>
                    </span>
                    <button
                      type="button"
                      className={`talk-toggle ${s.isTalkative ? 'active' : ''}`}
                      title={s.isTalkative ? '取消爱讲话标记' : '标记为爱讲话'}
                      aria-label={s.isTalkative ? '取消爱讲话标记' : '标记为爱讲话'}
                      aria-pressed={s.isTalkative}
                      disabled={busy}
                      onClick={(e) => {
                        e.stopPropagation()
                        void toggleTalkative(s.id)
                      }}
                    >
                      <IconTalk size={13} />
                    </button>
                  </div>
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
                      <div
                        key={s.id}
                        role="button"
                        tabIndex={0}
                        className={`roster-item seated ${selectedStudentId === s.id ? 'selected' : ''} ${seat.isLocked ? 'locked' : ''} ${s.isTalkative ? 'talkative' : ''}`}
                        onClick={() => handleStudentSelect(s.id)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault()
                            handleStudentSelect(s.id)
                          }
                        }}
                      >
                        <span className="student-avatar sm">{s.name.slice(0, 1)}</span>
                        <span className="roster-item-main">
                          <span className="roster-name-line">
                            <b>{s.name}</b>
                            {s.isTalkative && <span className="talk-flag">爱讲话</span>}
                          </span>
                          <small>
                            {s.studentNo} · {seat.seatCode}
                          </small>
                        </span>
                        {seat.isLocked && (
                          <span className="lock-flag" title="已锁定">
                            <IconLockMini size={13} />
                          </span>
                        )}
                        <button
                          type="button"
                          className={`talk-toggle ${s.isTalkative ? 'active' : ''}`}
                          title={s.isTalkative ? '取消爱讲话标记' : '标记为爱讲话'}
                          aria-label={s.isTalkative ? '取消爱讲话标记' : '标记为爱讲话'}
                          aria-pressed={s.isTalkative}
                          disabled={busy}
                          onClick={(e) => {
                            e.stopPropagation()
                            void toggleTalkative(s.id)
                          }}
                        >
                          <IconTalk size={13} />
                        </button>
                      </div>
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
                    <IconCube size={14} /> 3D 视角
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
                  <button className="btn btn-xs btn-primary" type="button" onClick={randomAssign} disabled={busy}>
                    <IconRefresh size={13} /> 一键随机分配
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
                    <IconDownload size={13} /> 导出图片
                  </button>
                  <button className="btn btn-xs" type="button" onClick={() => void exportPdf()}>
                    <IconDownload size={13} /> 导出 PDF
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
                    点击学生选中，再点另一名学生交换 · 拖动空白处旋转 · 滚轮缩放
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
                                const isStudentSelected = !!student && student.id === selectedStudentId
                                const isTarget = !!selectedStudentId && !seat.isDisabled && !isStudentSelected
                                items.push(
                                  <button
                                    key={cellKey}
                                    type="button"
                                    onClick={() => handleSeatClick(seat.id)}
                                    className={`grid2d-cell ${seat.isDisabled ? 'disabled' : ''} ${student ? 'occupied' : 'empty'} ${seat.isLocked ? 'locked' : ''} ${isSelected ? 'selected' : ''} ${isStudentSelected ? 'student-selected' : ''} ${isTarget ? 'targetable' : ''}`}
                                    title={`${seat.seatCode}${student ? ` · ${student.name}` : seat.isDisabled ? ' · 不可用' : ' · 空位'}`}
                                  >
                                    {seat.isDisabled ? (
                                      <span className="cell-muted">不可用</span>
                                    ) : student ? (
                                      <>
                                        <span className="cell-name">{student.name}</span>
                                        {student.isTalkative && <IconTalk size={11} className="cell-talk" />}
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
                {talkativeCount > 0 && (
                  <div className="plan-note">爱讲话学生 {talkativeCount} 人，随机分配时会尽量分开。</div>
                )}
              </div>

              <div className="detail-card">
                <h4>当前选中</h4>
                {selectedStudent ? (
                  <div className="seat-detail">
                    <div className="seat-student">
                      <span className="student-avatar">{selectedStudent.name.slice(0, 1)}</span>
                      <div>
                        <b>{selectedStudent.name}</b>
                        <small>
                          学号 {selectedStudent.studentNo} · {selectedStudentSeat ? selectedStudentSeat.seatCode : '未入座'}
                        </small>
                      </div>
                      {selectedStudent.isTalkative && <span className="talk-tag">爱讲话</span>}
                    </div>
                    <p className="detail-hint">再点另一名学生即可交换座位；点空位可入座。</p>
                    <div className="seat-actions">
                      <button
                        className="btn btn-sm"
                        type="button"
                        disabled={busy}
                        onClick={() => setSelectedStudentId(null)}
                      >
                        取消选择
                      </button>
                      {selectedStudentSeat && !selectedStudentSeat.isDisabled && (
                        <button
                          className="btn btn-sm"
                          type="button"
                          disabled={busy}
                          onClick={() => mutateSeats((seats) => toggleLockSeat(seats, selectedStudentSeat.id))}
                        >
                          {selectedStudentSeat.isLocked ? <IconUnlock size={14} /> : <IconLock size={14} />}
                          <span>{selectedStudentSeat.isLocked ? '解锁' : '锁定座位'}</span>
                        </button>
                      )}
                      {selectedStudentSeat && (
                        <button
                          className="btn btn-sm"
                          type="button"
                          disabled={busy}
                          onClick={() => mutateSeats((seats) => removeSeatAssignment(seats, selectedStudentSeat.id))}
                        >
                          移出座位
                        </button>
                      )}
                      {selectedStudentSeat && (
                        <button
                          className="btn btn-sm btn-danger-ghost"
                          type="button"
                          disabled={busy}
                          onClick={() => mutateSeats((seats) => toggleDisabledSeat(seats, selectedStudentSeat.id))}
                        >
                          设为不可用
                        </button>
                      )}
                    </div>
                  </div>
                ) : selectedSeat ? (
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
                        {selectedSeatStudent.isTalkative && <span className="talk-tag">爱讲话</span>}
                      </div>
                    ) : (
                      <p className="detail-hint">{selectedSeat.isDisabled ? '该座位已设为不可用。' : '该座位当前没有学生。'}</p>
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
                  <p className="detail-hint">点击学生选中，再点另一名学生交换座位。</p>
                )}
              </div>

              <div className="detail-card">
                <h4>操作提示</h4>
                <ul className="tips-list">
                  <li>点击学生选中，再点另一名学生交换座位。</li>
                  <li>选中学生后点空位可入座；锁定座位不参与交换。</li>
                  <li>右键可取消选中；点喇叭标记爱讲话，随机分配时会尽量分开。</li>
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
      <p className="hint-line">共 {rNum * cNum} 个座位（上限 100）</p>

      <div className="layout-section">
        <h4>过道位置</h4>
        
        <div className="aisle-options">
          {Array.from({ length: Math.max(0, cNum - 1) }, (_, i) => i + 1).map((c) => (
            <label key={c} className={`check-chip ${aisles.includes(c) ? 'checked' : ''}`}>
              <input type="checkbox" checked={aisles.includes(c)} onChange={() => toggleAisle(c)} />
              <span>第 {c} 列后</span>
            </label>
          ))}
        </div>
      </div>

      <div className="layout-section">
        <h4>不可用座位</h4>
        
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
