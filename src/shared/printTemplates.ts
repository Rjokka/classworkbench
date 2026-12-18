import type { ClassRoom, Exam, ReportDetail, Seat, SeatingPlan, Student } from './types'
import { pct, pp } from './utils'

export function escapeHtml(value: unknown): string {
  return String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string)
}

const BASE_CSS = `
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; }
  body {
    font-family: "Microsoft YaHei", "PingFang SC", "Noto Sans SC", "Source Han Sans SC", "Hiragino Sans GB", "Segoe UI", sans-serif;
    color: #172335;
    background: #ffffff;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  .badge { display: inline-block; padding: 2px 8px; border-radius: 999px; font-size: 11px; font-weight: 600; }
  .badge.green { background: #edf4ff; color: #2563c9; }
  .badge.orange { background: #fdf0e9; color: #b85f2e; }
  .badge.blue { background: #edf4ff; color: #2563c9; }
  .badge.gray { background: #f1f5fa; color: #5e7088; }
  .muted { color: #5e7088; }
  .evidence { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 6px; }
  .evidence span { background: #f1f6fd; border: 1px solid #dce8fb; color: #4a5a70; padding: 1px 7px; border-radius: 999px; font-size: 10.5px; }
`

function reportCss(): string {
  return `
  ${BASE_CSS}
  @page { size: A4 portrait; margin: 14mm 13mm 14mm 13mm; }
  body { font-size: 12.5px; line-height: 1.65; }
  .head { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #3b82f6; padding-bottom: 10px; margin-bottom: 14px; }
  .head h1 { margin: 0 0 4px; font-size: 22px; letter-spacing: 0.5px; color: #172335; }
  .head .sub { font-size: 12px; color: #5e7088; }
  .head .meta { text-align: right; font-size: 11px; color: #5e7088; line-height: 1.7; }
  .student-line { display: flex; gap: 16px; align-items: baseline; background: #f7faff; border: 1px solid #e3eaf3; border-radius: 10px; padding: 9px 12px; margin-bottom: 12px; }
  .student-line b { font-size: 16px; color: #172335; }
  .metric-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; margin-bottom: 14px; }
  .metric { border: 1px solid #e3eaf3; border-radius: 10px; padding: 8px 10px; background: #ffffff; }
  .metric .k { font-size: 10.5px; color: #5e7088; }
  .metric .v { font-size: 17px; font-weight: 700; color: #172335; margin-top: 2px; }
  .metric .s { font-size: 10.5px; color: #5e7088; margin-top: 1px; }
  .section { border: 1px solid #e3eaf3; border-radius: 12px; padding: 10px 13px; margin-bottom: 10px; page-break-inside: avoid; }
  .section h2 { margin: 0 0 6px; font-size: 14px; color: #2563c9; display: flex; align-items: center; gap: 8px; }
  .section h2 .num { display: inline-grid; place-items: center; width: 21px; height: 21px; border-radius: 7px; background: #edf4ff; color: #2563c9; font-size: 11px; }
  .section p { margin: 4px 0; }
  .ai-block { margin-top: 8px; padding: 8px 10px; background: #f7faff; border: 1px dashed #c7dcfd; border-radius: 9px; }
  .ai-block .ai-title { font-size: 11px; font-weight: 700; color: #2563c9; margin-bottom: 3px; }
  .hypothesis { border: 1px solid #e3eaf3; border-radius: 9px; padding: 8px 10px; margin-top: 7px; background: #ffffff; }
  .hypothesis h3 { margin: 0 0 3px; font-size: 12.5px; color: #1f4fae; }
  table { width: 100%; border-collapse: collapse; margin: 6px 0 4px; font-size: 11.5px; }
  th, td { border: 1px solid #e3eaf3; padding: 4px 6px; text-align: left; word-break: break-word; }
  th { background: #f1f6fd; color: #35465c; font-weight: 600; }
  td.num, th.num { text-align: right; white-space: nowrap; }
  .tag-strong { color: #2563c9; font-weight: 600; }
  .tag-weak { color: #b85f2e; font-weight: 600; }
  .tag-miss { color: #8b5e12; font-weight: 600; }
  .foot { margin-top: 12px; padding-top: 8px; border-top: 1px solid #e3eaf3; font-size: 10.5px; color: #5e7088; display: flex; justify-content: space-between; gap: 12px; }
  .warn { background: #fbf3df; border: 1px solid #ead9b0; color: #8a6216; border-radius: 8px; padding: 6px 9px; font-size: 11px; margin-bottom: 10px; }
  .break { page-break-inside: auto; }
  `
}

function statusText(detail: ReportDetail): string {
  return detail.report.status === 'confirmed' ? '已确认' : '草稿'
}

export function buildReportPrintHTML(detail: ReportDetail): string {
  const { report, content, metrics, classRoom, exam, student, modelInfo } = detail
  const m = metrics.student
  const showRank = metrics.rules.showRank && m.rank != null
  const generatedAt = new Date().toLocaleString('zh-CN', { hour12: false })

  const aiNarrative = (text?: string, label = 'AI 补充') =>
    text
      ? `<div class="ai-block"><div class="ai-title">${escapeHtml(label)}</div><p>${escapeHtml(text)}</p></div>`
      : ''

  const subjectRows = m.subjects
    .map((s) => {
      const rel = s.isStrength ? '<span class="tag-strong">相对优势</span>' : s.isWeak ? '<span class="tag-weak">相对薄弱</span>' : '—'
      const status = s.status !== 'normal' ? `<span class="tag-miss">${{ absent: '缺考', exempt: '免考', missing: '未录入' }[s.status]}</span>` : '正常'
      return `<tr>
        <td>${escapeHtml(s.name)}</td>
        <td class="num">${s.score != null ? `${s.score} / ${s.fullScore}` : '—'}</td>
        <td class="num">${pct(s.rate)}</td>
        <td class="num">${pct(s.classAvgRate)}</td>
        <td class="num">${s.diffClass != null ? pp(s.diffClass) : '—'}</td>
        <td class="num">${s.diffPersonal != null ? pp(s.diffPersonal) : '—'}</td>
        <td>${status}</td>
        <td>${rel}</td>
      </tr>`
    })
    .join('')

  const trendRows = m.trend
    .map(
      (t) => `<tr>
        <td>${escapeHtml(t.label)}</td>
        <td>${escapeHtml(t.examDate || '—')}</td>
        <td class="num">${pct(t.rate)}</td>
        <td>${t.complete ? '完整' : '不完整 / 不可比'}</td>
        <td>${escapeHtml(t.note ?? (t.commonOnly ? '仅比较共同科目' : '—'))}</td>
      </tr>`
    )
    .join('')

  const hypothesesHtml = content.sections.causes.hypotheses?.length
    ? content.sections.causes.hypotheses
        .map(
          (h) => `<div class="hypothesis">
            <h3>${escapeHtml(h.title)}</h3>
            <p>${escapeHtml(h.body)}</p>
            <div class="evidence">${(h.evidence || []).map((e) => `<span>依据：${escapeHtml(e)}</span>`).join('')}</div>
          </div>`
        )
        .join('')
    : `<p class="muted">${escapeHtml(content.sections.causes.body || '尚未补充分析。')}</p>`

  const aiNext = content.sections.teacher.aiNextSteps?.length
    ? `<div class="ai-block"><div class="ai-title">AI 建议</div><ol style="margin:4px 0 0 18px;padding:0;">${content.sections.teacher.aiNextSteps.map((s) => `<li>${escapeHtml(s)}</li>`).join('')}</ol></div>`
    : ''

  const teacherBody = escapeHtml(content.sections.teacher.body || '').replace(/\n/g, '<br/>')

  return `<!DOCTYPE html>
<html lang="zh-CN"><head><meta charset="UTF-8"/><title>学习报告</title><style>${reportCss()}</style></head>
<body>
  <div class="head">
    <div>
      <h1>学习报告</h1>
      <div class="sub">${escapeHtml(classRoom.name)} · ${escapeHtml(exam.name)}${exam.examDate ? ` · ${escapeHtml(exam.examDate)}` : ''}</div>
    </div>
    <div class="meta">
      <div><span class="badge ${report.status === 'confirmed' ? 'green' : 'gray'}">${statusText(detail)}</span> <span class="badge ${report.mode === 'ai' ? 'blue' : 'gray'}">${report.mode === 'ai' ? 'AI 版' : '数据版'}</span></div>
      <div>模板：${escapeHtml(detail.template.name)}</div>
      <div>生成时间：${escapeHtml(generatedAt)}</div>
    </div>
  </div>

  <div class="student-line">
    <div><span class="muted">学生</span> <b>${escapeHtml(student.name)}</b></div>
    <div><span class="muted">学号</span> ${escapeHtml(student.studentNo)}</div>
    <div><span class="muted">数据完整性</span> ${escapeHtml(m.dataCompleteness)} ${m.complete ? '（完整）' : '（不完整）'}</div>
  </div>

  ${content.aiWarnings?.length ? `<div class="warn">${content.aiWarnings.map(escapeHtml).join('；')}</div>` : ''}

  <div class="metric-grid">
    <div class="metric"><div class="k">总分得分率</div><div class="v">${pct(m.totalRate)}</div><div class="s">${m.complete ? '全科完整' : '非全科，仅参考'}</div></div>
    <div class="metric"><div class="k">班级平均</div><div class="v">${pct(m.classAvgRate)}</div><div class="s">${m.classDiff != null ? `较班级 ${pp(m.classDiff)}` : '仅完整总分参与'}</div></div>
    <div class="metric"><div class="k">较上次</div><div class="v">${m.totalDelta != null ? pp(m.totalDelta) : '—'}</div><div class="s">${m.prevRate != null ? `上次 ${pct(m.prevRate)}` : '暂无对比'}</div></div>
    <div class="metric"><div class="k">${showRank ? '班级位次（内部）' : '相对优势 / 薄弱'}</div><div class="v">${showRank ? `${m.rank}/${m.rankTotal}` : escapeHtml(m.strong?.name ?? m.weak?.name ?? '均衡')}</div><div class="s">${showRank ? (m.percentile != null ? `百分位 ${m.percentile.toFixed(0)}%` : '有效人数不足') : (m.weak ? `薄弱：${escapeHtml(m.weak.name)}` : m.strong ? `优势：${escapeHtml(m.strong.name)}` : '差距在阈值内')}</div></div>
  </div>

  <div class="section">
    <h2><span class="num">01</span>总体表现</h2>
    <p>${escapeHtml(content.sections.overall.body)}</p>
    ${aiNarrative(content.sections.overall.aiNarrative)}
    <div class="evidence">${content.sections.overall.evidence.map((e) => `<span>依据：${escapeHtml(e)}</span>`).join('')}</div>
  </div>

  <div class="section break">
    <h2><span class="num">02</span>学科表现</h2>
    <p>${escapeHtml(content.sections.subjects.body)}</p>
    <table>
      <thead><tr><th>科目</th><th class="num">得分 / 满分</th><th class="num">得分率</th><th class="num">班级平均</th><th class="num">较班级</th><th class="num">较个人均</th><th>状态</th><th>相对表现</th></tr></thead>
      <tbody>${subjectRows}</tbody>
    </table>
    ${aiNarrative(content.sections.subjects.aiNarrative)}
  </div>

  <div class="section">
    <h2><span class="num">03</span>趋势变化</h2>
    <p>${escapeHtml(content.sections.trend.body)}</p>
    <table>
      <thead><tr><th>考试</th><th>日期</th><th class="num">总分得分率</th><th>完整性</th><th>说明</th></tr></thead>
      <tbody>${trendRows}</tbody>
    </table>
    ${aiNarrative(content.sections.trend.aiNarrative)}
  </div>

  <div class="section">
    <h2><span class="num">04</span>可能原因</h2>
    ${hypothesesHtml}
  </div>

  <div class="section">
    <h2><span class="num">05</span>教师观察与下一步</h2>
    ${teacherBody ? `<p>${teacherBody}</p>` : '<p class="muted">教师尚未填写观察与下一步。</p>'}
    ${aiNext}
  </div>

  <div class="foot">
    <span>${escapeHtml(classRoom.name)} · ${escapeHtml(exam.name)}</span>
    <span>${modelInfo.providerType === 'none' ? '数据版' : `模型：${escapeHtml(modelInfo.modelName)}`}</span>
  </div>
</body></html>`
}

export function buildSeatingPrintHTML(input: {
  classRoom: ClassRoom
  exam?: Exam | null
  plan: SeatingPlan
  seats: Seat[]
  students: Student[]
  imageDataUrl: string | null
  dateText: string
}): string {
  const { classRoom, exam, plan, seats, students, imageDataUrl, dateText } = input
  const studentMap = new Map(students.map((s) => [s.id, s]))
  const seatMap = new Map(seats.map((s) => [`${s.rowNo}-${s.colNo}`, s]))
  const aisles = new Set(plan.layout.aisles ?? [])
  const seatedIds = new Set(seats.map((s) => s.studentId).filter(Boolean) as string[])
  const unassigned = students.filter((s) => s.status === 'active' && !seatedIds.has(s.id))
  const cellFont = plan.cols <= 6 ? 15 : plan.cols <= 8 ? 13 : plan.cols <= 10 ? 11 : plan.cols <= 12 ? 9.5 : 8.5

  let headerCells = '<th class="row-label"></th>'
  for (let c = 1; c <= plan.cols; c++) {
    headerCells += `<th>${c} 列</th>`
    if (aisles.has(c) && c < plan.cols) headerCells += '<th class="aisle"></th>'
  }
  const bodyRows = []
  for (let r = 1; r <= plan.rows; r++) {
    let rowHtml = `<th class="row-label">第 ${r} 排</th>`
    for (let c = 1; c <= plan.cols; c++) {
      const seat = seatMap.get(`${r}-${c}`)
      let content = ''
      let cls = 'seat'
      if (!seat || seat.isDisabled) {
        cls += ' disabled'
        content = '<span class="muted">不可用</span>'
      } else if (seat.studentId) {
        const st = studentMap.get(seat.studentId)
        content = st ? escapeHtml(st.name) : '<span class="muted">已删除学生</span>'
        if (seat.isLocked) cls += ' locked'
      } else {
        cls += ' empty'
        content = '<span class="muted">空位</span>'
      }
      rowHtml += `<td class="${cls}">${content}</td>`
      if (aisles.has(c) && c < plan.cols) rowHtml += '<td class="aisle"></td>'
    }
    bodyRows.push(`<tr>${rowHtml}</tr>`)
  }

  return `<!DOCTYPE html>
<html lang="zh-CN"><head><meta charset="UTF-8"/><title>${escapeHtml(classRoom.name)} · 座位表</title>
<style>
  ${BASE_CSS}
  @page { size: A4 landscape; margin: 9mm 10mm; }
  body { font-size: 12px; line-height: 1.45; }
  .head { display: flex; justify-content: space-between; align-items: flex-end; border-bottom: 2px solid #3b82f6; padding-bottom: 6px; margin-bottom: 8px; }
  .head h1 { margin: 0; font-size: 21px; color: #172335; }
  .head .sub { color: #5e7088; font-size: 11.5px; margin-top: 3px; }
  .head .right { text-align: right; font-size: 11px; color: #5e7088; }
  .layout { display: flex; gap: 10px; align-items: stretch; }
  .snapshot-wrap { flex: 0 0 43%; border: 1px solid #dbe6f5; border-radius: 10px; overflow: hidden; background: #f7faff; display: flex; align-items: center; justify-content: center; min-height: 240px; }
  .snapshot-wrap img { width: 100%; height: 100%; object-fit: contain; display: block; }
  .grid-wrap { flex: 1 1 auto; border: 1px solid #dbe6f5; border-radius: 10px; padding: 8px 9px; background: #fff; }
  .grid-wrap.full { flex: 1 1 100%; }
  .podium { text-align: center; background: #3b82f6; color: #ffffff; border-radius: 8px; padding: 5px 10px; font-weight: 700; letter-spacing: 4px; font-size: 12px; margin-bottom: 7px; }
  table.seats { width: 100%; border-collapse: separate; border-spacing: 4px; table-layout: fixed; }
  table.seats th { font-size: 9.5px; color: #5e7088; font-weight: 500; text-align: center; padding: 0; background: transparent; border: 0; }
  table.seats th.row-label { width: 42px; text-align: right; padding-right: 2px; white-space: nowrap; }
  table.seats td { border: 1px solid #dbe6f5; border-radius: 7px; height: ${plan.rows > 10 ? 30 : plan.rows > 8 ? 36 : 44}px; text-align: center; vertical-align: middle; padding: 2px 3px; word-break: break-all; font-size: ${cellFont}px; color: #172335; background: #f7faff; font-weight: 600; }
  table.seats td.empty { background: #ffffff; color: #8494a8; font-weight: 400; }
  table.seats td.disabled { background: repeating-linear-gradient(45deg, #eef2f7, #eef2f7 5px, #e3e9f1 5px, #e3e9f1 10px); color: #8494a8; font-weight: 400; }
  table.seats td.locked { border-color: #e0a87e; background: #fdf5ee; }
  table.seats td.aisle, table.seats th.aisle { width: 12px; border: 0; background: transparent; padding: 0; }
  .foot { display: flex; justify-content: space-between; gap: 12px; margin-top: 8px; padding-top: 5px; border-top: 1px solid #e3eaf3; font-size: 10.5px; color: #5e7088; }
</style></head>
<body>
  <div class="head">
    <div>
      <h1>${escapeHtml(classRoom.name)} · 座位表</h1>
      <div class="sub">${escapeHtml(plan.name)} · ${plan.rows} 排 × ${plan.cols} 列${exam ? ` · ${escapeHtml(exam.name)}` : ''}</div>
    </div>
    <div class="right">
      <div>日期：${escapeHtml(dateText)}</div>
      <div>讲台方向：前方（第 1 排最靠近讲台）</div>
      <div>未入座：${unassigned.length} 人 · 不可用座位：${seats.filter((s) => s.isDisabled).length} 个</div>
    </div>
  </div>
  <div class="layout">
    ${imageDataUrl ? `<div class="snapshot-wrap"><img src="${imageDataUrl}" alt="3D 教室快照"/></div>` : ''}
    <div class="grid-wrap ${imageDataUrl ? '' : 'full'}">
      <div class="podium">讲 台 · 前 方</div>
      <table class="seats">
        <thead><tr>${headerCells}</tr></thead>
        <tbody>${bodyRows.join('')}</tbody>
      </table>
    </div>
  </div>
  <div class="foot">
    <span>本座位表包含学生姓名，请妥善保管。</span>
    <span>${unassigned.length ? `未入座学生：${unassigned.map((s) => escapeHtml(s.name)).join('、')}` : '全部在读学生已入座'}</span>
  </div>
</body></html>`
}

export function buildReportExportFileName(classRoomName: string, examName: string, dateText: string): string {
  const clean = (s: string) => s.replace(/[\\/:*?"<>|]/g, '_').replace(/\s+/g, ' ').trim()
  return `学情报告_${clean(classRoomName)}_${clean(examName)}_${dateText}.pdf`
}

export function buildSeatingExportFileName(
  classRoomName: string,
  planName: string,
  dateText: string,
  ext: 'pdf' | 'png'
): string {
  const clean = (s: string) => s.replace(/[\\/:*?"<>|]/g, '_').replace(/\s+/g, ' ').trim()
  return `座位表_${clean(classRoomName)}_${clean(planName)}_${dateText}.${ext}`
}
