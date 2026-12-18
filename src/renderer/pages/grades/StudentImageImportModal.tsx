import { useEffect, useMemo, useRef, useState } from 'react'
import { evaluateRosterRows, parseRosterOcrText, type RosterDraftRow } from '@shared/roster'
import { RosterReview } from '../../components/RosterReview'
import { IconAlert, IconCamera, IconImage, IconRefresh, IconShield } from '../../components/Icons'
import { prepareImageForOcr, translateOcrStatus, type OcrProgress } from '../../lib/rosterOcr'
import { useApp } from '../../state'

interface WorkerLike {
  setParameters: (params: Record<string, string>) => Promise<unknown>
  recognize: (image: HTMLCanvasElement) => Promise<{ data?: { text?: string } }>
  terminate: () => Promise<unknown>
}

export function StudentImageImportModal({ close }: { close: () => void }) {
  const { state, api, refresh, toast, currentClassId } = useApp()
  const imageInputRef = useRef<HTMLInputElement | null>(null)
  const cameraInputRef = useRef<HTMLInputElement | null>(null)
  const workerRef = useRef<WorkerLike | null>(null)
  const aliveRef = useRef(true)
  const runSeqRef = useRef(0)
  const imageUrlRef = useRef('')
  const [imageFile, setImageFile] = useState<File | null>(null)
  const [imageUrl, setImageUrl] = useState('')
  const [ocrText, setOcrText] = useState('')
  const [rows, setRows] = useState<RosterDraftRow[]>([])
  const [progress, setProgress] = useState<OcrProgress | null>(null)
  const [running, setRunning] = useState(false)
  const [importing, setImporting] = useState(false)
  const [error, setError] = useState('')

  const existingStudents = useMemo(
    () => (currentClassId ? state.students.filter((s) => s.classId === currentClassId) : []),
    [state.students, currentClassId]
  )

  useEffect(() => {
    aliveRef.current = true
    return () => {
      aliveRef.current = false
      runSeqRef.current += 1
      if (imageUrlRef.current) {
        URL.revokeObjectURL(imageUrlRef.current)
        imageUrlRef.current = ''
      }
      const worker = workerRef.current
      workerRef.current = null
      if (worker) void worker.terminate().catch(() => undefined)
    }
  }, [])

  const setPreviewUrl = (file: File) => {
    if (imageUrlRef.current) URL.revokeObjectURL(imageUrlRef.current)
    const url = URL.createObjectURL(file)
    imageUrlRef.current = url
    setImageUrl(url)
  }

  const runOcr = async (file: File) => {
    const runSeq = ++runSeqRef.current
    const isCurrent = () => aliveRef.current && runSeq === runSeqRef.current
    setRunning(true)
    setError('')
    setProgress({ status: '正在准备本地中文识别模型…', progress: 0 })
    try {
      const mod: any = await import('tesseract.js')
      if (!isCurrent()) return
      const Tesseract = mod?.default ?? mod
      if (!workerRef.current) {
        const worker = await Tesseract.createWorker('chi_sim', 1, {
          workerPath: './tesseract/worker.min.js',
          corePath: './tesseract/core',
          langPath: './tesseract/lang',
          workerBlobURL: false,
          gzip: true,
          cacheMethod: 'none',
          logger: (m: { status?: string; progress?: number }) => {
            if (!isCurrent()) return
            setProgress({
              status: translateOcrStatus(String(m?.status ?? '')),
              progress: Math.max(0, Math.min(1, Number(m?.progress) || 0))
            })
          },
          errorHandler: (err: unknown) => {
            if (isCurrent()) {
              setError(`本地识别出错：${err instanceof Error ? err.message : String(err)}`)
            }
          }
        })
        if (!isCurrent()) {
          void worker.terminate().catch(() => undefined)
          return
        }
        workerRef.current = worker
        await worker.setParameters({
          tessedit_pageseg_mode: Tesseract.PSM?.AUTO ?? '3',
          preserve_interword_spaces: '1',
          user_defined_dpi: '300'
        })
      }
      const canvas = await prepareImageForOcr(file)
      if (!isCurrent()) return
      const worker = workerRef.current
      if (!worker) throw new Error('识别引擎尚未就绪')
      const result = await worker.recognize(canvas)
      if (!isCurrent()) return
      const text = String(result?.data?.text ?? '')
      setOcrText(text)
      const parsed = parseRosterOcrText(text)
      setRows(parsed)
      if (!parsed.length) {
        setError('未识别到学生姓名。请换一张更清晰、正对的花名册照片，或改用手动新增。')
      } else {
        toast(`本地识别到 ${parsed.length} 行，可逐条修改后确认`, 'success')
      }
    } catch (err) {
      if (isCurrent()) {
        setError(
          `本地识别失败：${err instanceof Error ? err.message : String(err)}。图片不会上传云端，可重试或改用手动新增。`
        )
      }
    } finally {
      if (isCurrent()) {
        setRunning(false)
        setProgress(null)
      }
    }
  }

  const handleFile = (file: File) => {
    if (running) return
    const isImage = file.type.startsWith('image/') || /\.(png|jpe?g|webp|bmp|gif)$/i.test(file.name)
    if (!isImage) {
      setError('请选择图片文件（截图或拍照）。')
      return
    }
    setImageFile(file)
    setPreviewUrl(file)
    setOcrText('')
    setRows([])
    setError('')
    void runOcr(file)
  }

  const retryOcr = () => {
    if (imageFile && !running) void runOcr(imageFile)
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
      toast(`已从图片加入 ${added} 名学生`, 'success')
      close()
    } catch (err) {
      await refresh()
      const message = err instanceof Error ? err.message : String(err)
      setError(added > 0 ? `已加入 ${added} 名学生，后续加入失败：${message}` : message)
      toast(added > 0 ? `部分学生已加入（${added} 名）` : '图片导入失败', 'error')
    } finally {
      setImporting(false)
    }
  }

  const pickImage = () => imageInputRef.current?.click()
  const takePhoto = () => cameraInputRef.current?.click()

  return (
    <div className="roster-import-modal image-import-modal">
      <input
        ref={imageInputRef}
        type="file"
        accept="image/*"
        style={{ display: 'none' }}
        onChange={(e) => {
          const file = e.target.files?.[0]
          e.target.value = ''
          if (file) handleFile(file)
        }}
      />
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        style={{ display: 'none' }}
        onChange={(e) => {
          const file = e.target.files?.[0]
          e.target.value = ''
          if (file) handleFile(file)
        }}
      />

      <div className="notice info compact ocr-local-note">
        <IconShield size={16} />
        <span>本地识别：图片只在本机使用 Tesseract 中文模型处理，不会上传到云端；识别失败也不会自动改用云端。</span>
      </div>

      {!imageFile ? (
        <div
          className="roster-dropzone"
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault()
            const file = e.dataTransfer.files?.[0]
            if (file) handleFile(file)
          }}
        >
          <span className="icon-tile blue lg">
            <IconImage size={24} />
          </span>
          <h3>选择或拍摄花名册图片</h3>
          <p>支持拍照、相册与截图；识别出姓名后可以逐条修改、去重，再确认加入。</p>
          <div className="roster-dropzone-actions">
            <button className="btn btn-primary" type="button" onClick={pickImage}>
              <IconImage size={16} />
              <span>选择图片 / 截图</span>
            </button>
            <button className="btn" type="button" onClick={takePhoto}>
              <IconCamera size={16} />
              <span>拍照</span>
            </button>
          </div>
          <small>首次识别会加载本地中文模型（约 13 MB），之后会快很多。</small>
        </div>
      ) : (
        <>
          <div className="ocr-preview-row">
            <div className="ocr-preview-thumb">
              <img src={imageUrl} alt="花名册图片预览" />
            </div>
            <div className="ocr-preview-meta">
              <b>{imageFile.name}</b>
              <span>图片仅在本机处理</span>
              <div className="ocr-preview-actions">
                <button className="btn btn-sm" type="button" onClick={pickImage} disabled={running || importing}>
                  更换图片
                </button>
                <button className="btn btn-sm" type="button" onClick={takePhoto} disabled={running || importing}>
                  <IconCamera size={14} /> 重新拍照
                </button>
                <button className="btn btn-sm" type="button" onClick={retryOcr} disabled={running || importing}>
                  <IconRefresh size={14} /> 重新识别
                </button>
              </div>
            </div>
          </div>

          {running && (
            <div className="ocr-progress">
              <div className="ocr-progress-head">
                <span>{progress?.status ?? '正在识别…'}</span>
                <b>{Math.round((progress?.progress ?? 0) * 100)}%</b>
              </div>
              <div className="ocr-progress-track">
                <div
                  className="ocr-progress-bar"
                  style={{ width: `${Math.max(4, Math.round((progress?.progress ?? 0) * 100))}%` }}
                />
              </div>
            </div>
          )}

          {!running && ocrText && (
            <details className="ocr-raw-text">
              <summary>查看识别原文</summary>
              <pre>{ocrText}</pre>
            </details>
          )}

          {!running && (rows.length > 0 || ocrText) && (
            <RosterReview
              rows={rows}
              onChange={setRows}
              existingStudents={existingStudents}
              importing={importing}
              onConfirm={() => void confirmImport()}
              onCancel={close}
            />
          )}

          {!running && !ocrText && !error && (
            <div className="empty-inline">正在等待识别结果…</div>
          )}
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
