import { MAX_ROWS_COLS, MAX_SEATS } from './constants'
import type { Seat, SeatingLayout, SeatingPlan, Student } from './types'
import { newId, nowIso, parseSeatKey, seatCode, seatKey } from './utils'

export function normalizeLayout(rows: number, cols: number, layout: SeatingLayout): SeatingLayout {
  if (!Number.isInteger(rows) || !Number.isInteger(cols) || rows < 1 || cols < 1) {
    throw new Error('排数与列数必须为大于 0 的整数')
  }
  if (rows > MAX_ROWS_COLS || cols > MAX_ROWS_COLS) {
    throw new Error(`排数与列数不能超过 ${MAX_ROWS_COLS}`)
  }
  if (rows * cols > MAX_SEATS) {
    throw new Error(`座位总数不能超过 ${MAX_SEATS}（当前 ${rows * cols}）`)
  }
  const aisles = Array.from(
    new Set(
      (layout.aisles ?? [])
        .map(Number)
        .filter((n) => Number.isInteger(n) && n >= 1 && n < cols)
    )
  ).sort((a, b) => a - b)
  const disabled: string[] = []
  for (const key of layout.disabled ?? []) {
    const pos = parseSeatKey(key)
    if (!pos) continue
    if (pos.row >= 1 && pos.row <= rows && pos.col >= 1 && pos.col <= cols) {
      disabled.push(seatKey(pos.row, pos.col))
    }
  }
  return {
    aisles,
    disabled: Array.from(new Set(disabled)).sort(),
    podium: 'front'
  }
}

export function makeSeats(
  planId: string,
  rows: number,
  cols: number,
  layout: SeatingLayout,
  existingSeats: Seat[] = []
): Seat[] {
  const normalized = normalizeLayout(rows, cols, layout)
  const disabledSet = new Set(normalized.disabled)
  const existingByPos = new Map(existingSeats.map((s) => [seatKey(s.rowNo, s.colNo), s]))
  const usedStudents = new Set<string>()
  const seats: Seat[] = []
  const ts = nowIso()
  for (let r = 1; r <= rows; r++) {
    for (let c = 1; c <= cols; c++) {
      const key = seatKey(r, c)
      const old = existingByPos.get(key)
      const isDisabled = disabledSet.has(key)
      let studentId: string | null = old?.studentId ?? null
      if (isDisabled) studentId = null
      if (studentId && usedStudents.has(studentId)) studentId = null
      if (studentId) usedStudents.add(studentId)
      seats.push({
        id: old?.id ?? newId('seat'),
        planId,
        rowNo: r,
        colNo: c,
        seatCode: seatCode(r, c),
        isDisabled,
        studentId,
        isLocked: isDisabled ? false : (old?.isLocked ?? false),
        updatedAt: ts
      })
    }
  }
  return seats
}

export function validateSeats(plan: SeatingPlan, seats: Seat[], classStudents: Student[]): void {
  if (seats.length !== plan.rows * plan.cols) {
    throw new Error('座位数量与布局不一致，请刷新后重试')
  }
  const studentIds = new Set(classStudents.map((s) => s.id))
  const seenPos = new Set<string>()
  const seenStudents = new Set<string>()
  for (const s of seats) {
    if (s.rowNo < 1 || s.rowNo > plan.rows || s.colNo < 1 || s.colNo > plan.cols) {
      throw new Error('存在超出布局范围的座位')
    }
    const key = seatKey(s.rowNo, s.colNo)
    if (seenPos.has(key)) throw new Error('存在重复的座位位置')
    seenPos.add(key)
    if (s.isDisabled && s.studentId) {
      throw new Error('不可用座位不能安排学生')
    }
    if (s.studentId) {
      if (!studentIds.has(s.studentId)) throw new Error('座位包含不属于本班的学生')
      if (seenStudents.has(s.studentId)) throw new Error('同一名学生在方案中只能有一个座位')
      seenStudents.add(s.studentId)
    }
  }
}

export function getUnassignedStudents(seats: Seat[], students: Student[]): Student[] {
  const seated = new Set(seats.map((s) => s.studentId).filter(Boolean) as string[])
  return students.filter((s) => s.status === 'active' && !seated.has(s.id))
}

export function toggleLockSeat(seats: Seat[], seatId: string): Seat[] {
  return seats.map((s) => {
    if (s.id !== seatId) return s
    if (s.isDisabled) throw new Error('不可用座位不能锁定')
    return { ...s, isLocked: !s.isLocked, updatedAt: nowIso() }
  })
}

export function toggleDisabledSeat(seats: Seat[], seatId: string): Seat[] {
  return seats.map((s) => {
    if (s.id !== seatId) return s
    if (!s.isDisabled && s.studentId) {
      // 设为不可用时移出学生
      return { ...s, isDisabled: true, studentId: null, isLocked: false, updatedAt: nowIso() }
    }
    return {
      ...s,
      isDisabled: !s.isDisabled,
      studentId: null,
      isLocked: !s.isDisabled ? s.isLocked : false,
      updatedAt: nowIso()
    }
  })
}

export function removeSeatAssignment(seats: Seat[], seatId: string): Seat[] {
  return seats.map((s) => {
    if (s.id !== seatId) return s
    if (s.isLocked) throw new Error('该座位已锁定，请先解锁')
    return { ...s, studentId: null, updatedAt: nowIso() }
  })
}

export function moveOrSwapSeats(seats: Seat[], srcSeatId: string, dstSeatId: string): Seat[] {
  if (srcSeatId === dstSeatId) return seats
  const src = seats.find((s) => s.id === srcSeatId)
  const dst = seats.find((s) => s.id === dstSeatId)
  if (!src || !dst) throw new Error('座位不存在')
  if (src.isDisabled || dst.isDisabled) throw new Error('不可用座位不能参与交换')
  if (src.isLocked || dst.isLocked) throw new Error('已锁定的座位不能移动或交换，请先解锁')
  if (!src.studentId && !dst.studentId) return seats
  const ts = nowIso()
  return seats.map((s) => {
    if (s.id === srcSeatId) return { ...s, studentId: dst.studentId, updatedAt: ts }
    if (s.id === dstSeatId) return { ...s, studentId: src.studentId, updatedAt: ts }
    return s
  })
}

export function assignStudentToSeat(seats: Seat[], studentId: string, targetSeatId: string): Seat[] {
  const target = seats.find((s) => s.id === targetSeatId)
  if (!target) throw new Error('座位不存在')
  if (target.isDisabled) throw new Error('不可用座位不能安排学生')
  const current = seats.find((s) => s.studentId === studentId)
  if (current) {
    if (current.id === targetSeatId) return seats
    return moveOrSwapSeats(seats, current.id, targetSeatId)
  }
  if (target.isLocked) throw new Error('该座位已锁定，请先解锁')
  const ts = nowIso()
  return seats.map((s) => {
    if (s.id === targetSeatId) return { ...s, studentId, updatedAt: ts }
    return s
  })
}

export function randomFillSeats(
  seats: Seat[],
  unassigned: Student[],
  rng: () => number = Math.random
): Seat[] {
  const pool = unassigned.slice()
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    ;[pool[i], pool[j]] = [pool[j], pool[i]]
  }
  const emptySeatIds = seats
    .filter((s) => !s.isDisabled && !s.isLocked && !s.studentId)
    .sort((a, b) => a.rowNo - b.rowNo || a.colNo - b.colNo)
    .map((s) => s.id)
  const assignMap = new Map<string, string>()
  const n = Math.min(pool.length, emptySeatIds.length)
  for (let i = 0; i < n; i++) assignMap.set(emptySeatIds[i], pool[i].id)
  const ts = nowIso()
  return seats.map((s) =>
    assignMap.has(s.id) ? { ...s, studentId: assignMap.get(s.id) as string, updatedAt: ts } : s
  )
}

export function seatsGrid(seats: Seat[], rows: number, cols: number): (Seat | null)[][] {
  const grid: (Seat | null)[][] = Array.from({ length: rows }, () => Array.from({ length: cols }, () => null))
  for (const s of seats) {
    if (s.rowNo >= 1 && s.rowNo <= rows && s.colNo >= 1 && s.colNo <= cols) {
      grid[s.rowNo - 1][s.colNo - 1] = s
    }
  }
  return grid
}
