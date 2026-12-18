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

/** 交换两名学生的座位；其中一方未入座时，等价于把座位让给对方。 */
export function swapStudentsSeats(seats: Seat[], studentA: string, studentB: string): Seat[] {
  if (!studentA || !studentB || studentA === studentB) return seats
  const seatA = seats.find((s) => s.studentId === studentA)
  const seatB = seats.find((s) => s.studentId === studentB)
  if (!seatA && !seatB) return seats
  if (seatA?.isLocked || seatB?.isLocked) throw new Error('已锁定的座位不能交换，请先解锁')
  if ((seatA && seatA.isDisabled) || (seatB && seatB.isDisabled)) throw new Error('不可用座位不能参与交换')
  const ts = nowIso()
  return seats.map((s) => {
    if (seatA && s.id === seatA.id) return { ...s, studentId: studentB, updatedAt: ts }
    if (seatB && s.id === seatB.id) return { ...s, studentId: studentA, updatedAt: ts }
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
  if (target.studentId) {
    // 目标座位已有学生时直接交换，避免覆盖导致学生丢失
    return swapStudentsSeats(seats, studentId, target.studentId)
  }
  if (target.isLocked) throw new Error('该座位已锁定，请先解锁')
  const ts = nowIso()
  return seats.map((s) => {
    if (s.id === targetSeatId) return { ...s, studentId, updatedAt: ts }
    return s
  })
}

function shuffle<T>(list: T[], rng: () => number): T[] {
  const arr = list.slice()
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    ;[arr[i], arr[j]] = [arr[j], arr[i]]
  }
  return arr
}

function seatDistance(a: Seat, b: Seat, aisles: number[]): number {
  const colPos = (col: number) => col + 0.55 * aisles.filter((x) => x < col).length
  return Math.hypot(a.rowNo - b.rowNo, colPos(a.colNo) - colPos(b.colNo))
}

export interface RandomAssignOptions {
  rng?: () => number
  aisles?: number[]
}

function pickTalkativeSeats(
  available: Seat[],
  count: number,
  fixed: Seat[],
  aisles: number[],
  rng: () => number
): Seat[] {
  if (count <= 0 || available.length === 0) return []
  const target = Math.min(count, available.length)
  const minDistTo = (seat: Seat, chosen: Seat[]) => {
    if (chosen.length === 0) return Number.POSITIVE_INFINITY
    return Math.min(...chosen.map((c) => seatDistance(seat, c, aisles)))
  }
  const scoreChosen = (chosen: Seat[]) => {
    let min = Number.POSITIVE_INFINITY
    let sum = 0
    for (let i = 0; i < chosen.length; i++) {
      for (let j = i + 1; j < chosen.length; j++) {
        const d = seatDistance(chosen[i], chosen[j], aisles)
        if (d < min) min = d
        sum += d
      }
    }
    return { min: chosen.length < 2 ? 0 : min, sum }
  }

  // 两名爱讲话学生：直接找距离最远的一对座位（含已锁定座位约束）。
  if (target === 2) {
    let best: Seat[] = []
    let bestMin = -1
    let bestSum = -1
    const shuffled = shuffle(available, rng)
    for (let i = 0; i < shuffled.length; i++) {
      for (let j = i + 1; j < shuffled.length; j++) {
        const chosen = [...fixed, shuffled[i], shuffled[j]]
        const score = scoreChosen(chosen)
        if (score.min > bestMin || (score.min === bestMin && score.sum > bestSum)) {
          bestMin = score.min
          bestSum = score.sum
          best = [shuffled[i], shuffled[j]]
        }
      }
    }
    return best
  }

  // 三名及以上：多次随机起点贪心，保留最小间距最大的方案。
  let best: Seat[] = []
  let bestScore = { min: -1, sum: -1 }
  const attempts = Math.min(Math.max(12, available.length), 40)
  for (let attempt = 0; attempt < attempts; attempt++) {
    const chosen = [...fixed]
    const remaining = shuffle(available, rng)
    if (remaining.length === 0) break
    const first = remaining.splice(attempt % remaining.length, 1)[0]
    chosen.push(first)
    while (chosen.length < fixed.length + target && remaining.length > 0) {
      let bestIdx = 0
      let bestDist = -1
      for (let i = 0; i < remaining.length; i++) {
        const d = minDistTo(remaining[i], chosen)
        if (d > bestDist) {
          bestDist = d
          bestIdx = i
        }
      }
      chosen.push(remaining.splice(bestIdx, 1)[0])
    }
    const picked = chosen.slice(fixed.length)
    const score = scoreChosen(chosen)
    if (score.min > bestScore.min || (score.min === bestScore.min && score.sum > bestScore.sum)) {
      bestScore = score
      best = picked
    }
  }
  return best
}

/**
 * 一键随机分配：所有在读学生随机安排到可用座位，保留已锁定座位；
 * 被标记为“爱讲话”的学生优先拉开彼此间距。
 */
export function randomAssignSeats(
  seats: Seat[],
  students: Student[],
  options: RandomAssignOptions = {}
): Seat[] {
  const rng = options.rng ?? Math.random
  const aisles = Array.from(
    new Set((options.aisles ?? []).filter((a) => Number.isInteger(a) && a >= 1))
  ).sort((a, b) => a - b)

  const active = students.filter((s) => s.status === 'active')
  const studentById = new Map(active.map((s) => [s.id, s]))
  const lockedOccupied = seats.filter((s) => s.isLocked && !s.isDisabled && s.studentId)
  const lockedStudentIds = new Set(lockedOccupied.map((s) => s.studentId as string))
  const pool = shuffle(
    active.filter((s) => !lockedStudentIds.has(s.id)),
    rng
  )
  const availableSeats = shuffle(
    seats
      .filter((s) => !s.isDisabled && !s.isLocked)
      .slice()
      .sort((a, b) => a.rowNo - b.rowNo || a.colNo - b.colNo),
    rng
  )

  const fixedTalkative = lockedOccupied.filter((s) => studentById.get(s.studentId as string)?.isTalkative)
  const talkativePool = pool.filter((s) => s.isTalkative)
  const normalPool = pool.filter((s) => !s.isTalkative)

  const chosenTalkativeSeats = pickTalkativeSeats(
    availableSeats,
    talkativePool.length,
    fixedTalkative,
    aisles,
    rng
  )
  const chosenIds = new Set(chosenTalkativeSeats.map((s) => s.id))
  const remainingSeats = availableSeats.filter((s) => !chosenIds.has(s.id))

  const assignMap = new Map<string, string>()
  talkativePool.slice(0, chosenTalkativeSeats.length).forEach((st, i) => {
    assignMap.set(chosenTalkativeSeats[i].id, st.id)
  })
  const normalCount = Math.min(normalPool.length, remainingSeats.length)
  for (let i = 0; i < normalCount; i++) {
    assignMap.set(remainingSeats[i].id, normalPool[i].id)
  }

  const ts = nowIso()
  return seats.map((s) => {
    if (s.isLocked || s.isDisabled) return s
    const nextStudentId = assignMap.get(s.id) ?? null
    return { ...s, studentId: nextStudentId, updatedAt: ts }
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
