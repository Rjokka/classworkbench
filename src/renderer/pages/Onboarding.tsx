import { useState } from 'react'
import { STAGES } from '@shared/constants'
import type { ModelType } from '@shared/types'
import { useApp } from '../state'
import {
  IconArrow,
  IconCheck,
  IconFile,
  IconLeaf,
  IconLock,
  IconLogo,
  IconRefresh,
  IconShield,
  IconSparkles,
  IconUpload
} from '../components/Icons'

type Step = 1 | 2 | 3

export function Onboarding() {
  const { api, security, state, refresh, toast, setPage } = useApp()
  const [step, setStep] = useState<Step>(1)
  const [className, setClassName] = useState('')
  const [stage, setStage] = useState('高中')
  const [schoolYear, setSchoolYear] = useState('2026-2027')
  const [modelChoice, setModelChoice] = useState<'skip' | ModelType>('skip')
  const [modelName, setModelName] = useState('')
  const [baseUrl, setBaseUrl] = useState('http://127.0.0.1:11434')
  const [model, setModel] = useState('')
  const [apiKey, setApiKey] = useState('')
  const [testing, setTesting] = useState(false)
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(null)
  const [ollamaModels, setOllamaModels] = useState<string[]>([])
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  const loadOllama = async () => {
    setTesting(true)
    setTestResult(null)
    try {
      const res = await api.listOllamaModels(baseUrl)
      if (res.ok) {
        setOllamaModels(res.models)
        setTestResult({
          ok: true,
          message: res.models.length ? `检测到 ${res.models.length} 个本地模型：${res.models.join('、')}` : 'Ollama 服务已启动，但尚未安装模型。请执行 ollama pull <模型名>。'
        })
        if (!model && res.models.length) setModel(res.models[0])
      } else {
        setTestResult({ ok: false, message: res.error || '未检测到本地 Ollama 服务' })
      }
    } finally {
      setTesting(false)
    }
  }

  const testConnection = async () => {
    setTesting(true)
    setTestResult(null)
    try {
      const res = await api.testModel({
        config: { type: modelChoice === 'skip' ? 'ollama' : modelChoice, baseUrl, model },
        apiKey: apiKey || undefined
      })
      setTestResult({ ok: res.ok, message: res.message })
    } finally {
      setTesting(false)
    }
  }

  const finish = async () => {
    setError('')
    if (step === 2 && className.trim() && !schoolYear.trim()) {
      setError('请填写学年，或跳过创建班级')
      return
    }
    if (step === 3) {
      if (modelChoice !== 'skip') {
        if (!model.trim()) {
          setError('请填写模型名称，或选择“暂不配置”')
          return
        }
        if (modelChoice === 'openai' && !apiKey.trim()) {
          setError('请填写 API Key，或选择“暂不配置”')
          return
        }
      }
      setSaving(true)
      try {
        const input: Parameters<typeof api.completeOnboarding>[0] = {}
        if (className.trim()) {
          input.createClass = { name: className.trim(), stage, schoolYear: schoolYear.trim() }
        }
        if (modelChoice !== 'skip') {
          input.model = {
            name: modelName.trim() || (modelChoice === 'ollama' ? '本地 Ollama' : 'OpenAI 兼容服务'),
            type: modelChoice,
            baseUrl: baseUrl.trim() || (modelChoice === 'ollama' ? 'http://127.0.0.1:11434' : ''),
            model: model.trim(),
            contextLimit: 8192,
            anonymize: true,
            apiKey: modelChoice === 'openai' ? apiKey.trim() : undefined,
            isDefault: true
          }
        }
        await api.completeOnboarding(input)
        await refresh()
        setPage('home')
        toast('首次设置已完成，欢迎使用 ClassWorkbench', 'success')
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err))
      } finally {
        setSaving(false)
      }
      return
    }
    setStep((s) => (s + 1) as Step)
  }

  const loadSample = async () => {
    setSaving(true)
    try {
      await api.loadSampleData()
      await refresh()
      setPage('home')
      toast('已载入虚构示例数据：高一(3)班 · 30 名学生 · 3 次考试', 'success')
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="onboarding">
      <div className="onboarding-aside">
        <div className="onboarding-brand">
          <span className="brand-mark">
            <IconLogo size={26} />
          </span>
          <div>
            <div className="brand-name">ClassWorkbench</div>
            <div className="brand-sub">教师工作台</div>
          </div>
        </div>
        <div className="onboarding-pitch">
          <span className="soft-tag">
            <IconLeaf size={14} /> 本地优先 · 小步清爽
          </span>
          <h1>
            把考后工作，
            <br />
            收进一张工作台。
          </h1>
          <p>
            成绩导入、每个学生的学情报告、3D 座位编排，三条主线放在同一间本地教室里完成。数据留在本机，AI 只做辅助，最终判断由你完成。
          </p>
        </div>
        <div className="onboarding-points">
          <div className="point-item">
            <span className="point-icon">
              <IconLock size={17} />
            </span>
            <div>
              <b>本地加密存储</b>
              <span>SQLCipher 页级加密，密钥由系统凭据保护</span>
            </div>
          </div>
          <div className="point-item">
            <span className="point-icon">
              <IconShield size={17} />
            </span>
            <div>
              <b>云端模型默认匿名化</b>
              <span>姓名、学号、班级与学校名先替换为代号</span>
            </div>
          </div>
          <div className="point-item">
            <span className="point-icon">
              <IconSparkles size={17} />
            </span>
            <div>
              <b>AI 只给可验证假设</b>
              <span>不做诊断、不贴标签，需教师核实后使用</span>
            </div>
          </div>
        </div>
        <div className="onboarding-foot">
          {security.isWeb ? '在线体验版 · 数据仅保存在当前浏览器' : `ClassWorkbench v${security.appVersion}`}
        </div>
      </div>

      <div className="onboarding-main">
        <div className="onboarding-card">
          <div className="onboarding-steps">
            {[
              { n: 1, label: '数据与安全' },
              { n: 2, label: '创建班级' },
              { n: 3, label: 'AI 模型（可选）' }
            ].map((s, i) => (
              <div key={s.n} className="onboarding-step-wrap">
                <div className={`onboarding-step ${step === s.n ? 'active' : step > s.n ? 'done' : ''}`}>
                  <span className="step-dot">{step > s.n ? <IconCheck size={13} /> : s.n}</span>
                  <span>{s.label}</span>
                </div>
                {i < 2 && <span className="step-connector" />}
              </div>
            ))}
          </div>

          {step === 1 && (
            <div className="onboarding-body">
              <h2>先了解数据如何被保护</h2>
              <p className="lead">学生成绩、姓名与教师观察属于敏感个人信息。应用按以下方式处理，不需要管理员权限，也不会修改系统环境。</p>
              {security.isWeb && (
                <div className="notice warn">
                  <b>在线体验版说明</b>
                  <p>当前为浏览器体验环境，数据只保存在本机浏览器且未做数据库加密，请只使用虚构数据。正式版为 Windows 桌面应用，使用 SQLCipher + DPAPI 本地加密。</p>
                </div>
              )}
              <div className="security-cards">
                <div className="security-card">
                  <IconLock size={18} />
                  <b>本地加密数据库</b>
                  <p>成绩与报告保存在本机加密数据库；加密不可用时阻止进入，不降级明文。</p>
                </div>
                <div className="security-card">
                  <IconUpload size={18} />
                  <b>原始文件不保留</b>
                  <p>Excel / CSV 只在本地解析，不复制到应用目录；只记录文件名与批次摘要。</p>
                </div>
                <div className="security-card">
                  <IconShield size={18} />
                  <b>云端默认匿名化</b>
                  <p>只发送代号、科目、分数与班级统计量；教师备注中的本班姓名也会替换。</p>
                </div>
                <div className="security-card">
                  <IconFile size={18} />
                  <b>导出由你掌控</b>
                  <p>PDF / PNG 保存到你选择的位置，导出前提示包含学生姓名；默认无遥测。</p>
                </div>
              </div>
              <div className="security-status">
                <div>
                  <span className="muted">数据目录</span>
                  <code>{security.dataDir}</code>
                </div>
                <div>
                  <span className="muted">加密状态</span>
                  <span className={`tag ${security.encryptionEnabled ? 'green' : 'gold'}`}>
                    {security.encryptionEnabled ? '已启用 · SQLCipher + DPAPI' : '在线体验版 · 浏览器本地存储'}
                  </span>
                </div>
              </div>
              <div className="onboarding-actions">
                {security.isWeb && state.classes.length === 0 && (
                  <button className="btn btn-ghost" type="button" onClick={loadSample} disabled={saving}>
                    <IconRefresh size={16} />
                    <span>载入示例数据（虚构）</span>
                  </button>
                )}
                <button className="btn btn-primary btn-lg" type="button" onClick={() => setStep(2)}>
                  <span>下一步</span>
                  <IconArrow size={17} />
                </button>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="onboarding-body">
              <h2>创建第一个班级</h2>
              <p className="lead">班级名称、学段与学年会显示在首页和报告中；也可以先跳过，进入工作台后再创建。</p>
              <div className="form-grid form-grid-3">
                <label className="field">
                  <span>班级名称</span>
                  <input value={className} onChange={(e) => setClassName(e.target.value)} placeholder="如：高一(3)班" maxLength={40} />
                </label>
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
                  <input value={schoolYear} onChange={(e) => setSchoolYear(e.target.value)} placeholder="如：2026-2027" maxLength={20} />
                </label>
              </div>
              {error && <div className="inline-error">{error}</div>}
              <div className="onboarding-actions">
                <button className="btn btn-ghost" type="button" onClick={() => setStep(1)}>
                  上一步
                </button>
                <span className="spacer" />
                <button
                  className="btn btn-ghost"
                  type="button"
                  onClick={() => {
                    setClassName('')
                    setStep(3)
                  }}
                >
                  暂不创建，先跳过
                </button>
                <button className="btn btn-primary btn-lg" type="button" onClick={() => setStep(3)}>
                  <span>{className.trim() ? '下一步' : '下一步（跳过建班）'}</span>
                  <IconArrow size={17} />
                </button>
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="onboarding-body">
              <h2>配置 AI 模型（可选）</h2>
              <p className="lead">不配置也能完成成绩导入、统计、数据版报告与座位编排。推荐使用本地 Ollama 处理学生数据；云端模型默认开启匿名化。</p>
              <div className="choice-list">
                <button
                  type="button"
                  className={`choice-card ${modelChoice === 'skip' ? 'active' : ''}`}
                  onClick={() => setModelChoice('skip')}
                >
                  <div className="choice-title">
                    <b>暂不配置</b>
                    <span className="tag gray">可稍后在设置中配置</span>
                  </div>
                  <p>仍可使用导入、统计、数据版报告、PDF 导出与 3D 座位编排。</p>
                </button>
                <button
                  type="button"
                  className={`choice-card ${modelChoice === 'ollama' ? 'active' : ''}`}
                  onClick={() => {
                    setModelChoice('ollama')
                    setBaseUrl('http://127.0.0.1:11434')
                    setModelName((n) => n || '本地 Ollama')
                    setTestResult(null)
                  }}
                >
                  <div className="choice-title">
                    <b>本地 Ollama</b>
                    <span className="tag green">推荐用于学生数据</span>
                  </div>
                  <p>数据不出本机。应用不会自动安装、启动或拉取模型，仅访问你确认的本地地址。</p>
                </button>
                <button
                  type="button"
                  className={`choice-card ${modelChoice === 'openai' ? 'active' : ''}`}
                  onClick={() => {
                    setModelChoice('openai')
                    setBaseUrl('https://api.example.com/v1')
                    setModelName((n) => n || 'OpenAI 兼容服务')
                    setTestResult(null)
                  }}
                >
                  <div className="choice-title">
                    <b>OpenAI 兼容 API</b>
                    <span className="tag blue">默认匿名化</span>
                  </div>
                  <p>支持常见 OpenAI 兼容服务；发送前会替换姓名、学号、班级与学校名。</p>
                </button>
              </div>

              {modelChoice !== 'skip' && (
                <div className="model-inline-form">
                  <div className="form-grid form-grid-2">
                    <label className="field">
                      <span>服务名称</span>
                      <input value={modelName} onChange={(e) => setModelName(e.target.value)} placeholder="如：本地 Ollama / 我的云端模型" />
                    </label>
                    <label className="field">
                      <span>Base URL</span>
                      <input value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} placeholder={modelChoice === 'ollama' ? 'http://127.0.0.1:11434' : 'https://api.example.com/v1'} />
                    </label>
                    <label className="field">
                      <span>模型名称</span>
                      <div className="input-with-btn">
                        <input value={model} onChange={(e) => setModel(e.target.value)} placeholder={modelChoice === 'ollama' ? '如：qwen2.5:7b' : '如：gpt-4o-mini'} list="onboarding-ollama-models" />
                        {ollamaModels.length > 0 && (
                          <datalist id="onboarding-ollama-models">
                            {ollamaModels.map((m) => (
                              <option key={m} value={m} />
                            ))}
                          </datalist>
                        )}
                      </div>
                    </label>
                    {modelChoice === 'openai' && (
                      <label className="field">
                        <span>API Key</span>
                        <input type="password" value={apiKey} onChange={(e) => setApiKey(e.target.value)} placeholder="sk-…" autoComplete="off" />
                      </label>
                    )}
                  </div>
                  <div className="model-test-row">
                    {modelChoice === 'ollama' && (
                      <button className="btn btn-sm" type="button" onClick={loadOllama} disabled={testing}>
                        <IconRefresh size={14} />
                        <span>检测本地服务</span>
                      </button>
                    )}
                    <button className="btn btn-sm" type="button" onClick={testConnection} disabled={testing || !model.trim()}>
                      测试连接
                    </button>
                    {testResult && <span className={`test-result ${testResult.ok ? 'ok' : 'err'}`}>{testResult.message}</span>}
                  </div>
                  {modelChoice === 'ollama' && (
                    <p className="hint-line">
                      若未检测到服务：请先在终端运行 <code>ollama serve</code>，并执行 <code>ollama pull &lt;模型名&gt;</code>。应用不会自动安装或启动 Ollama。
                    </p>
                  )}
                  <p className="hint-line">
                    <IconShield size={14} /> 匿名化默认开启且不可静默关闭；关闭需在设置中二次确认。本地 Ollama 也默认使用代号构造请求。
                  </p>
                </div>
              )}

              {error && <div className="inline-error">{error}</div>}
              <div className="onboarding-actions">
                <button className="btn btn-ghost" type="button" onClick={() => setStep(2)}>
                  上一步
                </button>
                <span className="spacer" />
                <button className="btn btn-primary btn-lg" type="button" onClick={finish} disabled={saving}>
                  <IconCheck size={17} />
                  <span>{saving ? '正在进入…' : '完成设置，进入工作台'}</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
