import { useState } from 'react'
import { STAGES } from '@shared/constants'
import { useApp } from '../state'
import { IconArrow, IconLogo, IconPlus, IconRefresh } from '../components/Icons'

export function Onboarding() {
  const { api, refresh, toast, setPage } = useApp()
  const [className, setClassName] = useState('')
  const [stage, setStage] = useState('高中')
  const [schoolYear, setSchoolYear] = useState('2026-2027')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  const finish = async () => {
    setError('')
    if (className.trim() && !schoolYear.trim()) {
      setError('请填写学年')
      return
    }
    setSaving(true)
    try {
      await api.completeOnboarding({
        createClass: className.trim()
          ? { name: className.trim(), stage, schoolYear: schoolYear.trim() }
          : undefined
      })
      await refresh()
      setPage('home')
      toast(className.trim() ? '班级已创建' : '欢迎使用 ClassWorkbench', 'success')
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setSaving(false)
    }
  }

  const loadSample = async () => {
    setSaving(true)
    setError('')
    try {
      await api.loadSampleData()
      await refresh()
      setPage('home')
      toast('已载入示例数据', 'success')
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="onboarding onboarding-simple">
      <div className="onboarding-simple-card">
        <div className="onboarding-simple-head">
          <span className="brand-mark">
            <IconLogo size={26} />
          </span>
          <div>
            <div className="brand-name">ClassWorkbench</div>
            <div className="brand-sub">教师工作台</div>
          </div>
        </div>

        <div className="onboarding-simple-copy">
          <h1>把考后工作，收进一张工作台。</h1>
          <p>成绩导入、学情报告、3D 座位编排，都在这里完成。</p>
        </div>

        <div className="onboarding-simple-form">
          <label className="field">
            <span>班级名称</span>
            <input
              value={className}
              onChange={(e) => setClassName(e.target.value)}
              placeholder="如：高一(3)班（可先跳过）"
              maxLength={40}
              autoFocus
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.nativeEvent.isComposing) void finish()
              }}
            />
          </label>
          <div className="form-grid form-grid-2">
            <label className="field">
              <span>学段 / 年级</span>
              <select value={stage} onChange={(e) => setStage(e.target.value)}>
                {STAGES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>学年</span>
              <input value={schoolYear} onChange={(e) => setSchoolYear(e.target.value)} placeholder="2026-2027" maxLength={20} />
            </label>
          </div>
          {error && <div className="inline-error">{error}</div>}
          <div className="onboarding-simple-actions">
            <button className="btn btn-primary btn-lg" type="button" onClick={() => void finish()} disabled={saving}>
              {className.trim() ? <IconPlus size={17} /> : <IconArrow size={17} />}
              <span>{saving ? '正在进入…' : className.trim() ? '创建班级并开始' : '直接进入'}</span>
            </button>
            {!className.trim() && (
              <button className="btn btn-lg" type="button" onClick={() => void loadSample()} disabled={saving}>
                <IconRefresh size={16} />
                <span>载入示例数据</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
