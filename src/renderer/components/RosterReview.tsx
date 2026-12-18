import { useMemo } from 'react'
import type { Gender, Student } from '@shared/types'
import { evaluateRosterRows, type RosterDraftRow } from '@shared/roster'
import { IconCheck, IconPlus, IconTrash } from './Icons'

interface RosterReviewProps {
  rows: RosterDraftRow[]
  onChange: (rows: RosterDraftRow[]) => void
  existingStudents: Pick<Student, 'id' | 'studentNo' | 'name'>[]
  importing: boolean
  onConfirm: () => void
  onCancel: () => void
  confirmLabel?: string
}

const GENDER_OPTIONS: { value: '' | Gender; label: string }[] = [
  { value: '', label: '未填' },
  { value: 'male', label: '男' },
  { value: 'female', label: '女' },
  { value: 'other', label: '其他' },
  { value: 'unknown', label: '未说明' }
]

export function RosterReview({
  rows,
  onChange,
  existingStudents,
  importing,
  onConfirm,
  onCancel,
  confirmLabel
}: RosterReviewProps) {
  const evaluation = useMemo(() => evaluateRosterRows(rows, existingStudents), [rows, existingStudents])

  const updateRow = (index: number, patch: Partial<RosterDraftRow>) => {
    onChange(rows.map((row, i) => (i === index ? { ...row, ...patch, autoNo: false } : row)))
  }

  const removeRow = (index: number) => {
    onChange(rows.filter((_, i) => i !== index))
  }

  const addRow = () => {
    const last = rows[rows.length - 1]
    onChange([
      ...rows,
      {
        rowIndex: rows.length,
        rowNo: last ? last.rowNo + 1 : 1,
        studentNo: '',
        name: '',
        gender: null,
        autoNo: false
      }
    ])
  }

  return (
    <div className="roster-review">
      <div className="roster-summary">
        <span className="tag gray">共 {evaluation.rows.length} 行</span>
        <span className="tag green">可加入 {evaluation.newCount}</span>
        <span className="tag gold">重复跳过 {evaluation.duplicateCount}</span>
        <span className="tag red">待修正 {evaluation.invalidCount}</span>
        <button className="btn btn-xs" type="button" onClick={addRow} disabled={importing}>
          <IconPlus size={13} /> 添加一行
        </button>
      </div>

      {evaluation.rows.length === 0 ? (
        <div className="empty-inline">还没有可导入的学生，请重新选择文件或图片。</div>
      ) : (
        <div className="table-wrap roster-review-table">
          <table className="data-table compact">
            <thead>
              <tr>
                <th>原行号</th>
                <th>学号</th>
                <th>姓名</th>
                <th>性别</th>
                <th>状态</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              {evaluation.rows.map((row, index) => (
                <tr key={`${row.rowNo}-${index}`} className={`roster-row-${row.status}`}>
                  <td className="muted">{row.rowNo}</td>
                  <td>
                    <input
                      className="roster-input no"
                      value={row.studentNo}
                      onChange={(e) => updateRow(index, { studentNo: e.target.value })}
                      placeholder="自动补号"
                      maxLength={30}
                      disabled={importing}
                    />
                  </td>
                  <td>
                    <input
                      className="roster-input name"
                      value={row.name}
                      onChange={(e) => updateRow(index, { name: e.target.value })}
                      placeholder="学生姓名"
                      maxLength={30}
                      disabled={importing}
                    />
                  </td>
                  <td>
                    <select
                      className="roster-select"
                      value={row.gender ?? ''}
                      onChange={(e) => updateRow(index, { gender: (e.target.value || null) as Gender | null })}
                      disabled={importing}
                    >
                      {GENDER_OPTIONS.map((o) => (
                        <option key={o.value} value={o.value}>
                          {o.label}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td>
                    <div className="roster-status">
                      <span
                        className={`tag ${row.status === 'new' ? 'green' : row.status === 'duplicate' ? 'gold' : 'red'}`}
                      >
                        {row.status === 'new' ? '可加入' : row.status === 'duplicate' ? '重复' : '待修正'}
                      </span>
                      <small>{row.message}</small>
                    </div>
                  </td>
                  <td>
                    <button
                      className="icon-btn danger sm"
                      type="button"
                      title="移除该行"
                      aria-label="移除该行"
                      onClick={() => removeRow(index)}
                      disabled={importing}
                    >
                      <IconTrash size={14} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="roster-review-actions">
        <span className="roster-review-note">
          重复学号或姓名的行会自动跳过；可直接修改表格内容后再确认。
        </span>
        <div className="modal-actions">
          <button className="btn" type="button" onClick={onCancel} disabled={importing}>
            取消
          </button>
          <button
            className="btn btn-primary"
            type="button"
            onClick={onConfirm}
            disabled={importing || evaluation.newCount === 0}
          >
            <IconCheck size={16} />
            <span>
              {importing ? '正在加入…' : confirmLabel ?? `确认加入 ${evaluation.newCount} 名学生`}
            </span>
          </button>
        </div>
      </div>
    </div>
  )
}
