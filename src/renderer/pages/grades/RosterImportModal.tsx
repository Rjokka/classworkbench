import { useMemo, useRef, useState } from 'react'
import type { ParsedWorkbook } from '@shared/types'
import {
  detectRosterColumns,
  detectRosterMapping,
  evaluateRosterRows,
  extractRosterRows,
  type RosterDraftRow,
  type RosterMapping
} from '@shared/roster'
import { RosterReview } from '../../components/RosterReview'
import { IconAlert, IconUpload } from '../../components/Icons'
import { useApp } from '../../state'

export function RosterImportModal({ close }: { close: () => void }) {
  const { state, api, refresh, toast, currentClassId } = useApp()
  const inputRef = useRef<HTMLInputElement | null>(null)
  const [workbook, setWorkbook] = useState<ParsedWorkbook | null>(null)
  const [sheetIndex, setSheetIndex] = useState(0)
  const [mapping, setMapping] = useState<RosterMapping>({ headerRow: -1, name: null, studentNo: null, gender: null })
  const [rows, setRows] = useState<RosterDraftRow[]>([])
  const [error, setError] = useState('')
  const [parsing, setParsing] = useState(false)
  const [importing, setImporting] = useState(false)

  const existingStudents = useMemo(
    () => (currentClassId ? state.students.filter((s) => s.classId === currentClassId) : []),
    [state.students, currentClassId]
  )
  const rawRows = workbook?.sheets[sheetIndex]?.rows ?? []
  const columnLabels = useMemo(() => {
    if (!rawRows.length) return []
    const colCount = Math.max(...rawRows.map((r) => r.length))
    const sampleStart = mapping.headerRow >= 0 ? mapping.headerRow + 1 : 0
    return Array.from({ length: colCount }, (_, c) => {
      const samples = rawRows
        .slice(sampleStart, sampleStart + 3)
        .map((r) => String(r[c] ?? '').trim())
        .filter(Boolean)
      return `${c + 1} 列${samples.length ? `（${samples.join(' / ').slice(0, 18)}）` : ''}`
    })
  }, [rawRows, mapping.headerRow])

  const loadWorkbook = (wb: ParsedWorkbook) => {
    setWorkbook(wb)
    setSheetIndex(0)
    const firstRows = wb.sheets[0]?.rows ?? []
    const nextMapping = detectRosterMapping(firstRows)
    setMapping(nextMapping)
    setRows(extractRosterRows(firstRows, nextMapping))
    setError('')
  }

  const handleFile = async (file: File) => {
    setError('')
    setParsing(true)
    try {
      const buffer = await file.arrayBuffer()
      const wb = await api.parseImportFile(file.name, new Uint8Array(buffer))
      loadWorkbook(wb)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setParsing(false)
    }
  }

  const changeSheet = (nextIndex: number) => {
    if (!workbook) return
    setSheetIndex(nextIndex)
    const nextRows = workbook.sheets[nextIndex]?.rows ?? []
    const nextMapping = detectRosterMapping(nextRows)
    setMapping(nextMapping)
    setRows(extractRosterRows(nextRows, nextMapping))
  }

  const applyMapping = (next: RosterMapping) => {
    setMapping(next)
    setRows(extractRosterRows(rawRows, next))
  }

  const changeHeaderRow = (value: number) => {
    if (value < 0) {
      const next = detectRosterMapping(rawRows)
      applyMapping(next)
      return
    }
    const cols = detectRosterColumns(rawRows[value] ?? [])
    applyMapping({ headerRow: value, ...cols })
  }

  const confirmImport = async () => {
    if (!currentClassId) return
    const evaluation = evaluateRosterRows(rows, existingStudents)
    const toAdd = evaluation.rows.filter((r) => r.willImport)
    if (!toAdd.length) return
    setImporting(true)
    setError('')
    let added = 0
    try {
      for (const row of toAdd) {
        await api.createStudent(currentClassId, {
          studentNo: row.studentNo,
          name: row.name,
          gender: row.gender,
          isTalkative: false
        })
        added += 1
      }
      await refresh()
      toast(`已从花名册加入 ${added} 名学生`, 'success')
      close()
    } catch (err) {
      await refresh()
      const message = err instanceof Error ? err.message : String(err)
      setError(added > 0 ? `已加入 ${added} 名学生，后续加入失败：${message}` : message)
      toast(added > 0 ? `部分学生已加入（${added} 名）` : '花名册导入失败', 'error')
    } finally {
      setImporting(false)
    }
  }

  const pickFile = () => inputRef.current?.click()

  return (
    <div className="roster-import-modal">
      <input
        ref={inputRef}
        type="file"
        accept=".xlsx,.csv,.tsv,.txt"
        style={{ display: 'none' }}
        onChange={(e) => {
          const file = e.target.files?.[0]
          e.target.value = ''
          if (file) void handleFile(file)
        }}
      />

      {!workbook ? (
        <div
          className="roster-dropzone"
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault()
            const file = e.dataTransfer.files?.[0]
            if (file) void handleFile(file)
          }}
        >
          <span className="icon-tile blue lg">
            <IconUpload size={24} />
          </span>
          <h3>{parsing ? '正在读取花名册…' : '选择花名册文件'}</h3>
          <p>支持 Excel（.xlsx）与 CSV；自动识别姓名、学号、性别列，导入前可预览、修改与去重。</p>
          <button className="btn btn-primary" type="button" onClick={pickFile} disabled={parsing}>
            <IconUpload size={16} />
            <span>{parsing ? '读取中…' : '选择文件'}</span>
          </button>
          <small>文件只在本机解析，不保留原始文件，也不会上传云端。</small>
        </div>
      ) : (
        <>
          <div className="roster-file-bar">
            <div>
              <b>{workbook.fileName}</b>
              <span>
                {workbook.sheets.length} 个工作表 · 当前 {rawRows.length} 行
              </span>
            </div>
            <button className="btn btn-sm" type="button" onClick={pickFile} disabled={parsing || importing}>
              重新选择
            </button>
          </div>

          <div className="roster-mapping-grid">
            {workbook.sheets.length > 1 && (
              <label className="field">
                <span>工作表</span>
                <select value={sheetIndex} onChange={(e) => changeSheet(Number(e.target.value))} disabled={importing}>
                  {workbook.sheets.map((s, i) => (
                    <option key={`${s.name}-${i}`} value={i}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label className="field">
              <span>表头行</span>
              <select value={mapping.headerRow} onChange={(e) => changeHeaderRow(Number(e.target.value))} disabled={importing}>
                <option value={-1}>自动检测 / 无表头</option>
                {Array.from({ length: Math.min(rawRows.length, 10) }, (_, i) => (
                  <option key={i} value={i}>
                    第 {i + 1} 行：{rawRows[i]?.slice(0, 4).join(' / ').slice(0, 26)}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>姓名列（必选）</span>
              <select
                value={mapping.name ?? ''}
                onChange={(e) => applyMapping({ ...mapping, name: e.target.value === '' ? null : Number(e.target.value) })}
                disabled={importing}
              >
                <option value="">未选择</option>
                {columnLabels.map((label, c) => (
                  <option key={c} value={c}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>学号列（可选）</span>
              <select
                value={mapping.studentNo ?? ''}
                onChange={(e) => applyMapping({ ...mapping, studentNo: e.target.value === '' ? null : Number(e.target.value) })}
                disabled={importing}
              >
                <option value="">不导入（自动补号）</option>
                {columnLabels.map((label, c) => (
                  <option key={c} value={c}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>性别列（可选）</span>
              <select
                value={mapping.gender ?? ''}
                onChange={(e) => applyMapping({ ...mapping, gender: e.target.value === '' ? null : Number(e.target.value) })}
                disabled={importing}
              >
                <option value="">不导入</option>
                {columnLabels.map((label, c) => (
                  <option key={c} value={c}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {mapping.name == null && (
            <div className="notice warn compact">
              <IconAlert size={16} />
              <span>未自动识别到姓名列，请在“姓名列”中手动选择。</span>
            </div>
          )}

          <RosterReview
            rows={rows}
            onChange={setRows}
            existingStudents={existingStudents}
            importing={importing}
            onConfirm={() => void confirmImport()}
            onCancel={close}
          />
        </>
      )}

      {error && (
        <div className="notice danger compact">
          <IconAlert size={16} />
          <span>{error}</span>
        </div>
      )}
    </div>
  )
}
