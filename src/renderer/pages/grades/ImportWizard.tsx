import { useEffect, useMemo, useRef, useState } from 'react'
import { detectMapping, validateImportData } from '@shared/importValidation'
import { buildSampleImportWorkbook } from '@shared/sampleData'
import type {
  ImportCommitResult,
  ImportMapping,
  ImportValidationResult,
  ParsedWorkbook
} from '@shared/types'
import { getExamSubjects } from '@shared/metrics'
import {
  IconArrow,
  IconCheck,
  IconClipboard,
  IconFile,
  IconInfo,
  IconLock,
  IconSeat,
  IconSheet,
  IconUndo,
  IconUpload
} from '../../components/Icons'
import { useApp } from '../../state'
import { ExamFormModal } from './ExamFormModal'

type Step = 1 | 2 | 3

export function ImportWizard() {
  const app = useApp()
  const {
    state,
    api,
    refresh,
    toast,
    currentClass,
    currentClassId,
    currentExam,
    setPage,
    setFocusStudentId,
    confirmAction,
    security,
    showModal
  } = app

  const [step, setStep] = useState<Step>(1)
  const [workbook, setWorkbook] = useState<ParsedWorkbook | null>(null)
  const [sheetIndex, setSheetIndex] = useState(0)
  const [headerRow, setHeaderRow] = useState(0)
  const [rows, setRows] = useState<string[][]>([])
  const [mapping, setMapping] = useState<ImportMapping | null>(null)
  const [fullScores, setFullScores] = useState<Record<string, string>>({})
  const [ignoreErrors, setIgnoreErrors] = useState(false)
  const [confirmNewStudents, setConfirmNewStudents] = useState(false)
  const [result, setResult] = useState<ImportCommitResult | null>(null)
  const [error, setError] = useState('')
  const [committing, setCommitting] = useState(false)
  const [parsing, setParsing] = useState(false)
  const fileInputRef = useRef<HTMLInputElement | null>(null)

  const examSubjects = useMemo(
    () => (currentExam ? getExamSubjects(state, currentExam.id) : []),
    [state, currentExam]
  )

  useEffect(() => {
    // 切换考试时重置向导
    setStep(1)
    setWorkbook(null)
    setRows([])
    setMapping(null)
    setResult(null)
    setError('')
    setIgnoreErrors(false)
    setConfirmNewStudents(false)
  }, [currentExam?.id])

  const resetWizard = () => {
    setStep(1)
    setWorkbook(null)
    setRows([])
    setMapping(null)
    setFullScores({})
    setResult(null)
    setError('')
    setIgnoreErrors(false)
    setConfirmNewStudents(false)
  }

  const prepareWorkbook = (wb: ParsedWorkbook) => {
    setWorkbook(wb)
    setSheetIndex(0)
    setHeaderRow(0)
    setResult(null)
    setError('')
    setIgnoreErrors(false)
    setConfirmNewStudents(false)
    loadSheet(wb, 0, 0)
    setStep(2)
  }

  const loadSheet = (wb: ParsedWorkbook, sIdx: number, hRow: number) => {
    const sheet = wb.sheets[sIdx]
    const sheetRows = sheet?.rows ?? []
    setRows(sheetRows.map((r) => r.slice()))
    const headers = (sheetRows[hRow] ?? []).map((h) => String(h ?? '').trim())
    const auto = detectMapping(
      headers,
      examSubjects.map((es) => ({ subjectId: es.subjectId, subjectName: es.subjectName, shortName: es.shortName }))
    )
    setMapping(auto)
    const defaults: Record<string, string> = {}
    for (const es of examSubjects) defaults[es.subjectId] = String(es.fullScore)
    setFullScores(defaults)
  }

  const handleFile = async (file: File) => {
    setError('')
    setParsing(true)
    try {
      const buffer = await file.arrayBuffer()
      const wb = await api.parseImportFile(file.name, new Uint8Array(buffer))
      prepareWorkbook(wb)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setParsing(false)
    }
  }

  const handleSample = () => {
    try {
      const wb = buildSampleImportWorkbook()
      prepareWorkbook(wb)
      toast('已载入示例成绩表（虚构数据），包含 1 处越界错误、1 人缺考、1 科未录入与 1 名新学生', 'info')
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  const openPasteModal = () => {
    showModal({
      title: '从 Excel 粘贴成绩',
      subtitle: '在 Excel 中选中含标题的成绩区域，复制后粘贴到下方；内容只在本机解析，不保存原文。',
      size: 'lg',
      body: (close) => (
        <PasteModal
          close={close}
          onParsed={(wb) => {
            prepareWorkbook(wb)
            close()
          }}
        />
      )
    })
  }

  const headers = useMemo(() => (rows[headerRow] ?? []).map((h) => String(h ?? '').trim()), [rows, headerRow])
  const dataRowCount = Math.max(0, rows.length - headerRow - 1)

  const validation: ImportValidationResult | null = useMemo(() => {
    if (!mapping || !currentExam || !currentClassId || step !== 2) return null
    const parsedFull: Record<string, number> = {}
    for (const es of examSubjects) {
      const v = Number(fullScores[es.subjectId])
      parsedFull[es.subjectId] = Number.isFinite(v) && v > 0 ? v : NaN
    }
    try {
      return validateImportData(state, {
        classId: currentClassId,
        examId: currentExam.id,
        rows,
        headerRow,
        mapping,
        fullScores: parsedFull
      })
    } catch {
      return null
    }
  }, [state, mapping, currentExam, currentClassId, rows, headerRow, fullScores, examSubjects, step])

  const fullScoreInvalid = examSubjects.some((es) => {
    const v = Number(fullScores[es.subjectId])
    return !Number.isFinite(v) || v <= 0
  })

  const ignoredHeaders = useMemo(() => {
    if (!mapping) return []
    const used = new Set<number>()
    if (mapping.no != null) used.add(mapping.no)
    if (mapping.name != null) used.add(mapping.name)
    for (const es of examSubjects) {
      const idx = mapping.subjects[es.subjectId]
      if (idx != null) used.add(idx)
    }
    return headers
      .map((h, i) => ({ h, i }))
      .filter(({ i }) => !used.has(i))
      .map(({ h, i }) => h || `第 ${i + 1} 列`)
  }, [mapping, headers, examSubjects])

  const updateCell = (sheetRowIndex: number, colIndex: number, value: string) => {
    setRows((prev) => {
      const next = prev.map((r) => r.slice())
      if (!next[sheetRowIndex]) next[sheetRowIndex] = []
      next[sheetRowIndex][colIndex] = value
      return next
    })
  }

  const changeSheet = (idx: number) => {
    if (!workbook) return
    setSheetIndex(idx)
    const nextHeader = Math.min(headerRow, Math.max(0, (workbook.sheets[idx]?.rows.length ?? 1) - 1))
    setHeaderRow(nextHeader)
    loadSheet(workbook, idx, nextHeader)
  }

  const changeHeaderRow = (h: number) => {
    if (!workbook) return
    setHeaderRow(h)
    loadSheet(workbook, sheetIndex, h)
  }

  const commit = async () => {
    if (!currentExam || !currentClassId || !mapping || !workbook || !validation) return
    setError('')
    if (fullScoreInvalid) {
      setError('请检查各科满分，必须为大于 0 的数字')
      return
    }
    if (validation.errorRows > 0 && !ignoreErrors) {
      setError(`仍有 ${validation.errorRows} 行错误需要修正，或勾选“忽略错误行，仅导入其余有效行”`)
      return
    }
    if (validation.newStudents > 0 && !confirmNewStudents) {
      setError(`本次将新增 ${validation.newStudents} 名学生，请先勾选确认新增学生`)
      return
    }
    setCommitting(true)
    try {
      const parsedFull: Record<string, number> = {}
      for (const es of examSubjects) parsedFull[es.subjectId] = Number(fullScores[es.subjectId])
      const res = await api.commitImport({
        classId: currentClassId,
        examId: currentExam.id,
        rows,
        headerRow,
        mapping,
        fullScores: parsedFull,
        sourceType: workbook.sourceType,
        fileName: workbook.fileName,
        ignoreErrors,
        confirmNewStudents
      })
      await refresh()
      setResult(res)
      setStep(3)
      toast(`已导入 ${res.summary.importedRows} 行成绩`, 'success')
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setCommitting(false)
    }
  }

  const undoLast = async () => {
    if (!result) return
    const ok = await confirmAction({
      title: '撤销本次导入',
      confirmText: '确认撤销',
      danger: true,
      message: (
        <div>
          <p>撤销后将：</p>
          <ul className="confirm-list">
            <li>恢复本次导入覆盖的原有成绩</li>
            <li>移除本次新建且没有其他数据的学生</li>
            <li>将导入批次标记为已撤销</li>
          </ul>
          <p className="muted">其他批次的成绩不受影响。确认撤销？</p>
        </div>
      )
    })
    if (!ok) return
    try {
      await api.undoImport(result.batchId)
      await refresh()
      toast('已撤销本次导入，成绩与名单已恢复', 'success')
      resetWizard()
    } catch (err) {
      toast(err instanceof Error ? err.message : String(err), 'error')
    }
  }

  if (!currentExam) {
    return (
      <div className="empty-card">
        <span className="icon-tile mint">
          <IconSheet size={22} />
        </span>
        <h3>先选择或创建一场考试</h3>
        <p>成绩导入需要指定班级与考试，并配置考试科目与满分。</p>
        <button
          className="btn btn-primary"
          type="button"
          onClick={() =>
            showModal({
              title: '新建考试',
              size: 'lg',
              body: (close) => <ExamFormModal close={close} />
            })
          }
        >
          新建考试
        </button>
      </div>
    )
  }

  const stepClass = (n: number) => (step === n ? 'active' : step > n ? 'done' : '')

  return (
    <div className="import-wizard">
      <div className="exam-banner">
        <div className="exam-banner-left">
          <span className="icon-tile mint">
            <IconSheet size={19} />
          </span>
          <div>
            <b>
              {currentExam.name} · {currentClass?.name}
            </b>
            <small>
              {currentExam.examDate || '未填写日期'} · {currentExam.examType} · {currentExam.term || '未填写学期'}
            </small>
          </div>
        </div>
        <div className="subject-chips">
          {examSubjects.map((es) => (
            <span key={es.subjectId} className="tag">
              {es.subjectName} {es.fullScore}
            </span>
          ))}
        </div>
      </div>

      <div className="stepper">
        <div className={`step ${stepClass(1)}`}>
          <span className="step-num">{step > 1 ? <IconCheck size={13} /> : 1}</span>
          <span>选择来源</span>
        </div>
        <span className="step-line" />
        <div className={`step ${stepClass(2)}`}>
          <span className="step-num">{step > 2 ? <IconCheck size={13} /> : 2}</span>
          <span>映射与校验</span>
        </div>
        <span className="step-line" />
        <div className={`step ${stepClass(3)}`}>
          <span className="step-num">3</span>
          <span>完成</span>
        </div>
      </div>

      {step === 1 && (
        <div className="panel import-panel">
          <div className="source-grid">
            <button
              className="source-card primary"
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={parsing}
            >
              <span className="tag accent">推荐</span>
              <span className="source-card-icon">
                <IconUpload size={22} />
              </span>
              <h4>上传 .xlsx / .csv 文件</h4>
              <p>选择本地成绩表，自动识别学号、姓名与科目列；支持多工作表选择与标题行调整。</p>
              <span className="btn btn-accent btn-sm">{parsing ? '解析中…' : '选择文件'}</span>
            </button>
            <button className="source-card" type="button" onClick={openPasteModal}>
              <span className="source-card-icon">
                <IconClipboard size={22} />
              </span>
              <h4>从 Excel 粘贴</h4>
              <p>在 Excel 中复制含标题的成绩表，粘贴到这里即可预览；无需另存文件。</p>
              <span className="btn btn-sm">粘贴表格</span>
            </button>
            {security.isWeb && (
              <button className="source-card" type="button" onClick={handleSample}>
                <span className="tag green">示例数据 · 虚构</span>
                <span className="source-card-icon">
                  <IconSheet size={22} />
                </span>
                <h4>使用示例成绩</h4>
                <p>30 名在册学生 + 1 名新学生；含 1 处越界错误、1 人缺考、1 科未录入，用于体验完整校验与撤销。</p>
                <span className="btn btn-sm">载入示例</span>
              </button>
            )}
          </div>
          <input
            ref={fileInputRef}
            type="file"
            accept=".xlsx,.xlsm,.csv,.tsv,.txt"
            hidden
            onChange={(e) => {
              const file = e.target.files?.[0]
              if (file) void handleFile(file)
              e.target.value = ''
            }}
          />
          {error && <div className="inline-error">{error}</div>}
          <div className="source-note">
            <IconLock size={15} />
            <span>
              原始文件只在本机解析，不复制到应用目录、不上传；导入批次仅记录文件名、列映射与摘要。支持 <b>.xlsx / .csv / 从 Excel 粘贴</b>。
            </span>
          </div>
        </div>
      )}

      {step === 2 && workbook && mapping && validation && (
        <div className="panel import-panel">
          <div className="preview-toolbar">
            <div>
              <h4>来源：{workbook.fileName}</h4>
              <span className="small muted">
                共 {dataRowCount} 行数据 · 列映射可调整 · 点击预览中的分数格可直接修正
              </span>
            </div>
            <div className="action-group">
              {workbook.sheets.length > 1 && (
                <label className="inline-field">
                  <span>工作表</span>
                  <select value={sheetIndex} onChange={(e) => changeSheet(Number(e.target.value))}>
                    {workbook.sheets.map((s, i) => (
                      <option key={s.name} value={i}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <label className="inline-field">
                <span>标题行</span>
                <select value={headerRow} onChange={(e) => changeHeaderRow(Number(e.target.value))}>
                  {rows.slice(0, 10).map((_, i) => (
                    <option key={i} value={i}>
                      第 {i + 1} 行
                    </option>
                  ))}
                </select>
              </label>
              <button className="link-btn" type="button" onClick={resetWizard}>
                重新选择来源
              </button>
            </div>
          </div>

          <div className="mapping-section">
            <div className="mapping-head">
              <h4>列映射与满分</h4>
              <span className="small muted">非成绩列默认忽略并明示；各科满分可在此调整（会同步到考试科目设置）。</span>
            </div>
            <div className="mapping-grid">
              <div className="map-item">
                <b>学号</b>
                <select
                  value={mapping.no ?? ''}
                  onChange={(e) => setMapping({ ...mapping, no: e.target.value === '' ? null : Number(e.target.value) })}
                >
                  <option value="">未映射</option>
                  {headers.map((h, i) => (
                    <option key={i} value={i}>
                      第 {i + 1} 列 · {h || '（空标题）'}
                    </option>
                  ))}
                </select>
              </div>
              <div className="map-item">
                <b>姓名</b>
                <select
                  value={mapping.name ?? ''}
                  onChange={(e) => setMapping({ ...mapping, name: e.target.value === '' ? null : Number(e.target.value) })}
                >
                  <option value="">未映射</option>
                  {headers.map((h, i) => (
                    <option key={i} value={i}>
                      第 {i + 1} 列 · {h || '（空标题）'}
                    </option>
                  ))}
                </select>
              </div>
              {examSubjects.map((es) => (
                <div key={es.subjectId} className="map-item subject-map-item">
                  <b>{es.subjectName}</b>
                  <div className="map-row">
                    <select
                      value={mapping.subjects[es.subjectId] ?? ''}
                      onChange={(e) =>
                        setMapping({
                          ...mapping,
                          subjects: {
                            ...mapping.subjects,
                            [es.subjectId]: e.target.value === '' ? null : Number(e.target.value)
                          }
                        })
                      }
                    >
                      <option value="">未映射</option>
                      {headers.map((h, i) => (
                        <option key={i} value={i}>
                          第 {i + 1} 列 · {h || '（空标题）'}
                        </option>
                      ))}
                    </select>
                    <label className="fullscore-inline">
                      <span>满分</span>
                      <input
                        type="number"
                        min={1}
                        value={fullScores[es.subjectId] ?? ''}
                        onChange={(e) => setFullScores({ ...fullScores, [es.subjectId]: e.target.value })}
                      />
                    </label>
                  </div>
                </div>
              ))}
            </div>
            <div className="ignored-row">
              <span className="muted">已忽略非成绩列：</span>
              {ignoredHeaders.length ? (
                ignoredHeaders.map((h, i) => (
                  <span key={`${h}-${i}`} className="tag gray">
                    {h}
                  </span>
                ))
              ) : (
                <span className="tag gray">无</span>
              )}
            </div>
            {fullScoreInvalid && <div className="inline-error">各科满分必须为大于 0 的数字</div>}
          </div>

          <div className="preview-toolbar">
            <h4>预览与校验</h4>
            <span className="small muted">
              分数格可直接编辑；输入“缺考 / 请假 / 病假”“免考”或留空（未录入）；留空不会当作 0 分。
            </span>
          </div>
          <div className="preview-wrap">
            <table className="data-table import-preview-table">
              <thead>
                <tr>
                  <th>行号</th>
                  <th>学号</th>
                  <th>姓名</th>
                  {examSubjects.map((es) => (
                    <th key={es.subjectId}>
                      {es.subjectName} / {fullScores[es.subjectId] || es.fullScore}
                    </th>
                  ))}
                  <th>校验</th>
                </tr>
              </thead>
              <tbody>
                {validation.rows.map((r) => {
                  const sheetRowIdx = headerRow + 1 + r.rowIndex
                  const noCol = mapping.no
                  const nameCol = mapping.name
                  return (
                    <tr key={`${r.rowNo}-${r.rowIndex}`} className={`${r.errors.length ? 'row-error' : ''} ${r.isNew ? 'row-new' : ''}`}>
                      <td className="muted">{r.rowNo}</td>
                      <td className="student-no">
                        {noCol != null ? (
                          <input
                            className="cell-input narrow"
                            value={rows[sheetRowIdx]?.[noCol] ?? ''}
                            onChange={(e) => updateCell(sheetRowIdx, noCol, e.target.value)}
                          />
                        ) : (
                          '—'
                        )}
                        {r.isNew && <span className="tag green new-flag">新</span>}
                      </td>
                      <td>
                        {nameCol != null ? (
                          <input
                            className="cell-input"
                            value={rows[sheetRowIdx]?.[nameCol] ?? ''}
                            onChange={(e) => updateCell(sheetRowIdx, nameCol, e.target.value)}
                          />
                        ) : (
                          '—'
                        )}
                      </td>
                      {examSubjects.map((es) => {
                        const col = mapping.subjects[es.subjectId]
                        const cell = r.cells[es.subjectId]
                        if (col == null) {
                          return (
                            <td key={es.subjectId} className="muted">
                              未映射
                            </td>
                          )
                        }
                        const cls = cell?.error ? 'error' : cell && cell.status !== 'normal' ? `status-${cell.status}` : ''
                        return (
                          <td key={es.subjectId}>
                            <input
                              className={`cell-input ${cls}`}
                              value={rows[sheetRowIdx]?.[col] ?? ''}
                              onChange={(e) => updateCell(sheetRowIdx, col, e.target.value)}
                              placeholder="未录入"
                              inputMode="decimal"
                              aria-label={`${r.name} ${es.subjectName}`}
                            />
                          </td>
                        )
                      })}
                      <td>
                        {r.errors.length ? (
                          <span className="tag red" title={r.errors.join('；')}>
                            错误 {r.errors.length}
                          </span>
                        ) : r.willUpdate ? (
                          <span className="tag blue">将更新</span>
                        ) : (
                          <span className="tag green">通过</span>
                        )}
                      </td>
                    </tr>
                  )
                })}
                {validation.rows.length === 0 && (
                  <tr>
                    <td colSpan={examSubjects.length + 4} className="empty-cell">
                      标题行之后没有可导入的数据行，请调整标题行或重新选择文件。
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          <div className="validation-bar">
            <span>
              共 <b>{validation.total}</b> 行
            </span>
            <span>
              有效 <b>{validation.validRows}</b> 行
            </span>
            <span>
              新增学生 <b>{validation.newStudents}</b> 人
            </span>
            <span>
              将更新成绩 <b>{validation.updateCount}</b> 人
            </span>
            <span>
              缺考 <b>{validation.absentCount}</b> · 免考 <b>{validation.exemptCount}</b> · 未录入 <b>{validation.missingCount}</b>
            </span>
            <span className={validation.errorRows ? 'err' : 'ok'}>
              {validation.errorRows ? `错误 ${validation.errorRows} 行` : '全部校验通过'}
            </span>
          </div>

          {validation.issues.length > 0 && (
            <div className="error-list">
              <b>需要处理的问题</b>
              <ul>
                {validation.issues.map((issue) => (
                  <li key={`${issue.rowNo}-${issue.messages.join('|')}`}>
                    第 {issue.rowNo} 行{issue.name ? `（${issue.name}）` : ''}：{issue.messages.join('；')}
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="import-options">
            {validation.errorRows > 0 && (
              <label className="checkbox-label warn">
                <input type="checkbox" checked={ignoreErrors} onChange={(e) => setIgnoreErrors(e.target.checked)} />
                <span>
                  忽略错误行，仅导入其余 {validation.validRows} 行有效数据（需显式确认；错误清单会保留在导入记录中）
                </span>
              </label>
            )}
            {validation.newStudents > 0 && (
              <label className="checkbox-label">
                <input
                  type="checkbox"
                  checked={confirmNewStudents}
                  onChange={(e) => setConfirmNewStudents(e.target.checked)}
                />
                <span>
                  确认将新增 {validation.newStudents} 名学生到“{currentClass?.name}”（新学号将自动加入名单）
                </span>
              </label>
            )}
            {validation.updateCount > 0 && (
              <div className="notice info compact">
                <IconInfo size={15} />
                <span>本次导入会更新已有成绩，导入后可在“导入记录”中撤销最近一次导入。</span>
              </div>
            )}
          </div>

          {error && <div className="inline-error">{error}</div>}

          <div className="import-footer">
            <div className="import-footer-note">
              <IconLock size={15} />
              <span>原始文件不保留 · 单事务写入，失败全部回滚 · 可撤销最近一次导入</span>
            </div>
            <div className="action-group">
              <button className="btn" type="button" onClick={resetWizard}>
                上一步
              </button>
              <button
                className="btn btn-primary"
                type="button"
                onClick={commit}
                disabled={
                  committing ||
                  !validation ||
                  fullScoreInvalid ||
                  validation.total === 0 ||
                  (validation.errorRows > 0 && !ignoreErrors) ||
                  (validation.newStudents > 0 && !confirmNewStudents)
                }
              >
                <IconCheck size={16} />
                <span>{committing ? '正在写入…' : '确认导入'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {step === 3 && result && (
        <div className="panel result-panel">
          <div className="result-check">
            <IconCheck size={30} />
          </div>
          <h3>成绩已导入</h3>
          <p>
            {workbook?.fileName} · {currentClass?.name} / {currentExam.name}
          </p>
          <div className="result-stats">
            <div className="result-stat">
              <b>{result.summary.importedRows}</b>
              <span>导入行数</span>
            </div>
            <div className="result-stat">
              <b>{result.summary.newStudents}</b>
              <span>新增学生</span>
            </div>
            <div className="result-stat">
              <b>{result.summary.skippedRows}</b>
              <span>跳过错误行</span>
            </div>
            <div className="result-stat">
              <b>{result.summary.absentCount + result.summary.exemptCount}</b>
              <span>缺考 / 免考</span>
            </div>
            <div className="result-stat">
              <b>{result.summary.missingCount}</b>
              <span>未录入</span>
            </div>
          </div>
          {result.summary.errorList.length > 0 && (
            <div className="error-list compact">
              <b>已跳过 / 需修正的错误行</b>
              <ul>
                {result.summary.errorList.map((issue) => (
                  <li key={`${issue.rowNo}-${issue.messages.join('|')}`}>
                    第 {issue.rowNo} 行{issue.name ? `（${issue.name}）` : ''}：{issue.messages.join('；')}
                  </li>
                ))}
              </ul>
            </div>
          )}
          <div className="result-actions">
            <button
              className="btn btn-primary btn-lg"
              type="button"
              onClick={() => {
                setFocusStudentId(null)
                setPage('reports')
              }}
            >
              <IconFile size={17} />
              <span>生成学情报告</span>
              <IconArrow size={16} />
            </button>
            <button
              className="btn btn-lg"
              type="button"
              onClick={() => {
                setPage('seating')
              }}
            >
              <IconSeat size={17} />
              <span>去排座位</span>
            </button>
            <button className="btn btn-ghost" type="button" onClick={undoLast}>
              <IconUndo size={16} />
              <span>撤销本次导入</span>
            </button>
            <button className="btn btn-ghost" type="button" onClick={resetWizard}>
              继续导入
            </button>
          </div>
          <div className="result-meta">
            原始文件未保留 · 导入在单个事务中完成 · 可在“导入记录”中撤销本次导入
            <br />
            已按口径区分：缺考 / 免考 / 未录入不计入统计，不参与总分排名。
          </div>
        </div>
      )}
    </div>
  )
}

function PasteModal({ close, onParsed }: { close: () => void; onParsed: (wb: ParsedWorkbook) => void }) {
  const { api, security } = useApp()
  const [text, setText] = useState('')
  const [error, setError] = useState('')
  const [parsing, setParsing] = useState(false)

  const parse = async () => {
    setError('')
    setParsing(true)
    try {
      const wb = await api.parseClipboard(text)
      onParsed(wb)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setParsing(false)
    }
  }

  return (
    <div className="paste-modal">
      <label className="field">
        <span>粘贴表格内容（制表符或逗号分隔）</span>
        <textarea
          rows={10}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={'学号\t姓名\t语文\t数学\t英语\t物理\t化学\n01\t张明远\t108\t87\t123\t72\t80'}
          className="mono"
          autoFocus
        />
      </label>
      {error && <div className="inline-error">{error}</div>}
      <div className="notice info compact">
        <IconLock size={15} />
        <span>粘贴内容只在本机解析；原始内容不保存。</span>
      </div>
      <div className="modal-actions">
        {security.isWeb && (
          <button
            className="link-btn"
            type="button"
            style={{ marginRight: 'auto' }}
            onClick={() => {
              const wb = buildSampleImportWorkbook()
              const sampleRows = wb.sheets[0].rows
              setText(sampleRows.map((r) => r.join('\t')).join('\n'))
            }}
          >
            填入示例粘贴内容（虚构）
          </button>
        )}
        <button className="btn" type="button" onClick={close}>
          取消
        </button>
        <button className="btn btn-primary" type="button" onClick={parse} disabled={!text.trim() || parsing}>
          {parsing ? '解析中…' : '解析并预览'} <IconArrow size={15} />
        </button>
      </div>
    </div>
  )
}
