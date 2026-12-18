import type { Seat, SeatingPlan, Student } from '@shared/types'

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const radius = Math.min(r, w / 2, h / 2)
  ctx.beginPath()
  ctx.moveTo(x + radius, y)
  ctx.lineTo(x + w - radius, y)
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius)
  ctx.lineTo(x + w, y + h - radius)
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h)
  ctx.lineTo(x + radius, y + h)
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius)
  ctx.lineTo(x, y + radius)
  ctx.quadraticCurveTo(x, y, x + radius, y)
  ctx.closePath()
}

export function render2DSeatCanvas(opts: {
  plan: SeatingPlan
  seats: Seat[]
  students: Student[]
  title: string
  subtitle?: string
  dateText?: string
  width?: number
  height?: number
}): string {
  const { plan, seats, students, title, subtitle, dateText } = opts
  const width = opts.width ?? 2400
  const height = opts.height ?? 1500
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('无法创建 2D 画布')
  const fontFamily = '"Microsoft YaHei", "PingFang SC", "Noto Sans SC", "Hiragino Sans GB", sans-serif'

  ctx.fillStyle = '#f7faf5'
  ctx.fillRect(0, 0, width, height)

  // 标题
  ctx.fillStyle = '#1f3a31'
  ctx.font = `700 64px ${fontFamily}`
  ctx.textBaseline = 'top'
  ctx.fillText(title, 90, 70)
  ctx.fillStyle = '#5d6d65'
  ctx.font = `400 34px ${fontFamily}`
  const subLine = [subtitle, dateText ? `日期：${dateText}` : ''].filter(Boolean).join(' · ')
  if (subLine) ctx.fillText(subLine, 92, 152)

  // 网格区域
  const gridTop = 260
  const gridLeft = 110
  const gridRight = width - 110
  const gridBottom = height - 110
  const aisleCount = (plan.layout.aisles ?? []).filter((a) => a >= 1 && a < plan.cols).length
  const gap = 14
  const aisleW = 46
  const rowLabelW = 110
  const cellW = (gridRight - gridLeft - rowLabelW - aisleCount * aisleW - (plan.cols - 1) * gap) / plan.cols
  const cellH = Math.min(150, (gridBottom - gridTop - 90 - (plan.rows - 1) * gap) / plan.rows)
  const aisleSet = new Set(plan.layout.aisles ?? [])

  // 讲台
  const podiumW = Math.min(640, (gridRight - gridLeft) * 0.32)
  const podiumX = gridLeft + (gridRight - gridLeft - podiumW) / 2
  ctx.fillStyle = '#2f7a62'
  roundRect(ctx, podiumX, gridTop, podiumW, 62, 18)
  ctx.fill()
  ctx.fillStyle = '#ffffff'
  ctx.font = `700 32px ${fontFamily}`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText('讲 台 · 前 方', podiumX + podiumW / 2, gridTop + 32)

  const studentMap = new Map(students.map((s) => [s.id, s]))
  const seatMap = new Map(seats.map((s) => [`${s.rowNo}-${s.colNo}`, s]))
  const nameSize = plan.cols <= 6 ? 34 : plan.cols <= 8 ? 28 : plan.cols <= 10 ? 24 : 20

  let y = gridTop + 100
  for (let r = 1; r <= plan.rows; r++) {
    let x = gridLeft + rowLabelW
    // 排号
    ctx.fillStyle = '#7b8a83'
    ctx.font = `500 26px ${fontFamily}`
    ctx.textAlign = 'right'
    ctx.textBaseline = 'middle'
    ctx.fillText(`第 ${r} 排`, gridLeft + rowLabelW - 18, y + cellH / 2)
    for (let c = 1; c <= plan.cols; c++) {
      const seat = seatMap.get(`${r}-${c}`)
      const isDisabled = !seat || seat.isDisabled
      const student = seat?.studentId ? studentMap.get(seat.studentId) : null

      if (isDisabled) {
        ctx.save()
        roundRect(ctx, x, y, cellW, cellH, 16)
        ctx.fillStyle = '#edf0ec'
        ctx.fill()
        ctx.clip()
        ctx.strokeStyle = '#dfe4de'
        ctx.lineWidth = 6
        for (let k = -cellH; k < cellW + cellH; k += 26) {
          ctx.beginPath()
          ctx.moveTo(x + k, y + cellH)
          ctx.lineTo(x + k + cellH, y)
          ctx.stroke()
        }
        ctx.restore()
        ctx.fillStyle = '#93a098'
        ctx.font = `500 ${Math.max(16, nameSize - 6)}px ${fontFamily}`
        ctx.textAlign = 'center'
        ctx.fillText('不可用', x + cellW / 2, y + cellH / 2)
      } else {
        roundRect(ctx, x, y, cellW, cellH, 16)
        ctx.fillStyle = seat?.isLocked ? '#fdf4ec' : '#ffffff'
        ctx.fill()
        ctx.lineWidth = seat?.isLocked ? 5 : 3
        ctx.strokeStyle = seat?.isLocked ? '#e0a87e' : '#d7e3d4'
        ctx.stroke()
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        if (student) {
          ctx.fillStyle = '#22302b'
          ctx.font = `700 ${nameSize}px ${fontFamily}`
          // 长姓名自动缩小
          const text = student.name
          let size = nameSize
          while (ctx.measureText(text).width > cellW - 24 && size > 12) {
            size -= 2
            ctx.font = `700 ${size}px ${fontFamily}`
          }
          ctx.fillText(text, x + cellW / 2, y + cellH / 2 - (seat?.isLocked ? 8 : 0))
          if (seat?.isLocked) {
            ctx.fillStyle = '#b0723f'
            ctx.font = `500 16px ${fontFamily}`
            ctx.fillText('已锁定', x + cellW / 2, y + cellH - 22)
          }
        } else {
          ctx.fillStyle = '#a6b2ac'
          ctx.font = `400 ${Math.max(16, nameSize - 6)}px ${fontFamily}`
          ctx.fillText('空位', x + cellW / 2, y + cellH / 2)
        }
      }
      x += cellW + gap
      if (aisleSet.has(c) && c < plan.cols) x += aisleW
    }
    y += cellH + gap
  }

  // 页脚
  const seated = seats.filter((s) => s.studentId).length
  const unassigned = students.filter((s) => s.status === 'active' && !seats.some((x) => x.studentId === s.id)).length
  ctx.fillStyle = '#7b8a83'
  ctx.font = `400 24px ${fontFamily}`
  ctx.textAlign = 'left'
  ctx.textBaseline = 'alphabetic'
  ctx.fillText(`已入座 ${seated} 人 · 未入座 ${unassigned} 人 · 不可用座位 ${seats.filter((s) => s.isDisabled).length} 个`, 90, height - 42)
  ctx.textAlign = 'right'
  ctx.fillText('本座位表包含学生姓名，请妥善保管', width - 90, height - 42)

  return canvas.toDataURL('image/png')
}
