import { useEffect, useState } from 'react'
import type { ImportBatchView } from '@shared/types'
import { formatDateTime } from '@shared/utils'
import { IconAlert, IconClock, IconUndo } from '../../components/Icons'
import { useApp } from '../../state'

export function BatchesTab() {
  const { state, api, refresh, toast, currentClassId, confirmAction } = useApp()
  const [batches, setBatches] = useState<ImportBatchView[]>([])
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    if (!currentClassId) return
    let mounted = true
    setLoading(true)
    api
      .listImportBatches(currentClassId)
      .then((list) => {
        if (mounted) setBatches(list)
      })
      .catch((err) => {
        if (mounted) toast(err instanceof Error ? err.message : String(err), 'error')
      })
      .finally(() => {
        if (mounted) setLoading(false)
      })
    return () => {
      mounted = false
    }
  }, [currentClassId, state, api, toast])

  const undo = async (batch: ImportBatchView) => {
    const ok = await confirmAction({
      title: '撤销导入批次',
      confirmText: '确认撤销',
      danger: true,
      message: (
        <div>
          <p>
            将撤销 <b>{formatDateTime(batch.createdAt)}</b> 导入的“<b>{batch.fileName}</b>”（{batch.examName}）：
          </p>
          <ul className="confirm-list">
            <li>恢复被本次导入覆盖的原有成绩</li>
            <li>移除本次新建且没有其他数据的学生</li>
            <li>批次标记为“已撤销”，其他批次不受影响</li>
          </ul>
        </div>
      )
    })
    if (!ok) return
    try {
      await api.undoImport(batch.id)
      await refresh()
      toast('导入已撤销，成绩与名单已恢复', 'success')
    } catch (err) {
      toast(err instanceof Error ? err.message : String(err), 'error')
    }
  }

  return (
    <div className="batches-tab">
      <div className="panel">
        <div className="panel-head">
          <div>
            <h3>导入记录</h3>
            <p>仅记录文件名、时间、列映射摘要与统计；不保留原始文件内容。每个考试仅可撤销最近一次有效导入。</p>
          </div>
        </div>
        {loading && batches.length === 0 ? (
          <div className="loading-panel">正在读取导入记录…</div>
        ) : batches.length === 0 ? (
          <div className="empty-inline">
            <IconClock size={20} />
            <span>还没有导入记录。前往“成绩导入”开始第一次导入。</span>
          </div>
        ) : (
          <div className="batch-list">
            {batches.map((b) => (
              <div key={b.id} className={`batch-row ${b.status === 'undone' ? 'undone' : ''}`}>
                <div className="batch-main">
                  <div className="batch-title">
                    <b>{b.fileName}</b>
                    <span className="tag">{b.sourceType === 'xlsx' ? 'Excel' : b.sourceType === 'csv' ? 'CSV' : b.sourceType === 'clipboard' ? '粘贴' : '示例'}</span>
                    <span className={`tag ${b.status === 'committed' ? 'green' : 'gray'}`}>
                      {b.status === 'committed' ? '已提交' : '已撤销'}
                    </span>
                    {b.canUndo && <span className="tag gold">可撤销</span>}
                  </div>
                  <div className="batch-meta">
                    <span>{b.examName}</span>
                    <span>{formatDateTime(b.createdAt)}</span>
                    {b.summary && (
                      <>
                        <span>导入 {b.summary.importedRows} 行</span>
                        <span>新增学生 {b.summary.newStudents} 人</span>
                        <span>更新成绩 {b.summary.updatedScores + b.summary.newScores} 条</span>
                        {b.summary.skippedRows > 0 && <span>跳过错误行 {b.summary.skippedRows}</span>}
                        <span>缺考/免考 {b.summary.absentCount + b.summary.exemptCount}</span>
                        <span>未录入 {b.summary.missingCount}</span>
                      </>
                    )}
                  </div>
                  {b.summary && b.summary.errorList.length > 0 && (
                    <details className="batch-errors">
                      <summary>
                        <IconAlert size={13} /> 查看保留的错误清单（{b.summary.errorList.length} 行）
                      </summary>
                      <ul>
                        {b.summary.errorList.map((issue) => (
                          <li key={`${issue.rowNo}-${issue.messages.join('|')}`}>
                            第 {issue.rowNo} 行{issue.name ? `（${issue.name}）` : ''}：{issue.messages.join('；')}
                          </li>
                        ))}
                      </ul>
                    </details>
                  )}
                </div>
                <div className="batch-actions">
                  {b.canUndo ? (
                    <button className="btn btn-sm btn-danger-ghost" type="button" onClick={() => undo(b)}>
                      <IconUndo size={14} />
                      <span>撤销本次导入</span>
                    </button>
                  ) : (
                    <span className="muted small">{b.status === 'undone' ? '已撤销' : '仅最近一次可撤销'}</span>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
