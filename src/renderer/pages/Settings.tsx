import { useEffect, useState } from 'react'
import {
  DOUBAO_DEFAULT_MODEL_ID,
  TEMPLATES,
  ZHIPU_API_KEY_URL,
  ZHIPU_DEFAULT_MODEL,
  ZHIPU_DEFAULT_MODEL_ID
} from '@shared/constants'
import type { ModelConfig, ModelType, RulesConfig, Tone } from '@shared/types'
import {
  IconAlert,
  IconCheck,
  IconExternal,
  IconHelp,
  IconPlus,
  IconRefresh,
  IconSave,
  IconSettings,
  IconSparkles,
  IconTrash
} from '../components/Icons'
import { ThemeSwatches } from '../components/ThemePicker'
import { LogoMark } from '../components/Logo'
import { useSlidingHighlight } from '../animations/useSlidingHighlight'
import { useApp, type SettingsTab } from '../state'

const TABS: { key: SettingsTab; label: string }[] = [
  { key: 'models', label: 'AI 助手' },
  { key: 'appearance', label: '外观' },
  { key: 'rules', label: '报告规则' },
  { key: 'security', label: '数据' },
  { key: 'about', label: '关于' }
]

export function SettingsPage() {
  const { settingsTab, setSettingsTab } = useApp()
  const tabHighlight = useSlidingHighlight<HTMLDivElement>(
    { itemSelector: '.tab-btn', activeSelector: '.tab-btn.active' },
    [settingsTab]
  )

  return (
    <div className="page-settings">
      <div
        className="tab-bar"
        ref={tabHighlight.containerRef}
        onPointerMove={tabHighlight.onPointerMove}
        onPointerLeave={tabHighlight.onPointerLeave}
        onPointerCancel={tabHighlight.onPointerCancel}
        onFocus={tabHighlight.onFocus}
        onBlur={tabHighlight.onBlur}
      >
        <span ref={tabHighlight.gliderRef} className="tab-glider" aria-hidden="true" />
        {TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            className={`tab-btn ${settingsTab === t.key ? 'active' : ''}`}
            onClick={() => setSettingsTab(t.key)}
          >
            {t.label}
          </button>
        ))}
      </div>

      {settingsTab === 'models' && <ModelsTab />}
      {settingsTab === 'appearance' && <AppearanceTab />}
      {settingsTab === 'rules' && <RulesTab />}
      {settingsTab === 'security' && <SecurityTab />}
      {settingsTab === 'about' && <AboutTab />}
    </div>
  )
}

/* ----------------------------- AI 助手 ----------------------------- */

function ModelsTab() {
  const { state, api, refresh, toast, showModal, confirmAction } = useApp()
  const glm = state.models.find((m) => m.id === ZHIPU_DEFAULT_MODEL_ID) ?? null
  const otherModels = state.models.filter((m) => m.id !== ZHIPU_DEFAULT_MODEL_ID)
  const [apiKey, setApiKey] = useState('')
  const [busy, setBusy] = useState(false)
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(null)

  const saveGlm = async () => {
    if (!apiKey.trim() && !glm?.hasApiKey) {
      toast('请先粘贴智谱 API 密钥', 'error')
      return
    }
    setBusy(true)
    setTestResult(null)
    try {
      await api.saveModel({
        id: ZHIPU_DEFAULT_MODEL_ID,
        name: ZHIPU_DEFAULT_MODEL.name,
        type: 'openai',
        baseUrl: ZHIPU_DEFAULT_MODEL.baseUrl,
        model: ZHIPU_DEFAULT_MODEL.model,
        contextLimit: glm?.contextLimit ?? ZHIPU_DEFAULT_MODEL.contextLimit,
        anonymize: true,
        isDefault: true,
        apiKey: apiKey.trim() ? apiKey.trim() : undefined
      })
      setApiKey('')
      await refresh()
      toast('智谱 GLM 配置已保存', 'success')
    } catch (err) {
      toast(err instanceof Error ? err.message : String(err), 'error')
    } finally {
      setBusy(false)
    }
  }

  const testGlm = async () => {
    if (!apiKey.trim() && !glm?.hasApiKey) {
      setTestResult({ ok: false, message: '请先粘贴智谱 API 密钥' })
      return
    }
    setBusy(true)
    setTestResult(null)
    try {
      const res = await api.testModel({
        id: ZHIPU_DEFAULT_MODEL_ID,
        apiKey: apiKey.trim() || undefined,
        config: { type: 'openai', baseUrl: ZHIPU_DEFAULT_MODEL.baseUrl, model: ZHIPU_DEFAULT_MODEL.model }
      })
      setTestResult({ ok: res.ok, message: res.message })
    } catch (err) {
      setTestResult({ ok: false, message: err instanceof Error ? err.message : String(err) })
    } finally {
      setBusy(false)
    }
  }

  const removeModel = async (m: ModelConfig) => {
    const ok = await confirmAction({
      title: '删除模型',
      danger: true,
      confirmText: '删除',
      message: `删除“${m.name}”？已生成的报告不受影响。`
    })
    if (!ok) return
    try {
      await api.deleteModel(m.id)
      await refresh()
      toast('已删除', 'success')
    } catch (err) {
      toast(err instanceof Error ? err.message : String(err), 'error')
    }
  }

  const setDefault = async (id: string) => {
    await api.setDefaultModel(id)
    await refresh()
    toast('已设为默认模型', 'success')
  }

  return (
    <div className="settings-models">
      <div className="panel ai-card">
        <div className="ai-card-head">
          <div className="ai-card-title">
            <span className="icon-tile blue">
              <IconSparkles size={20} />
            </span>
            <div>
              <h3>智谱 GLM-4.7-Flash</h3>
              <p>智谱开放平台 · 免费模型</p>
            </div>
          </div>
          {glm?.isDefault ? <span className="tag blue">默认</span> : <span className="tag gray">未启用</span>}
        </div>

        <div className="form-grid form-grid-2 ai-fields">
          <label className="field field-wide">
            <span>API 密钥</span>
            <input
              type="password"
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              placeholder={glm?.hasApiKey ? '已保存，留空保持不变' : '粘贴智谱 API 密钥'}
              autoComplete="off"
            />
          </label>
        </div>

        <div className="ai-actions">
          <button className="btn btn-primary" type="button" onClick={() => void saveGlm()} disabled={busy}>
            <IconCheck size={15} />
            <span>{busy ? '保存中…' : glm?.isDefault ? '保存' : '保存并设为默认'}</span>
          </button>
          <button className="btn" type="button" onClick={() => void testGlm()} disabled={busy}>
            测试连接
          </button>
        </div>

        <div className="key-entry-line">
          <span>还没有密钥？到智谱开放平台注册并创建。</span>
          <button
            className="link-btn"
            type="button"
            onClick={() => void api.openExternal(ZHIPU_API_KEY_URL).catch((err) => toast(String(err), 'error'))}
          >
            <span>前往获取</span>
            <IconExternal size={13} />
          </button>
        </div>

        {testResult && <div className={`test-result-line ${testResult.ok ? 'ok' : 'err'}`}>{testResult.message}</div>}
      </div>

      <div className="panel">
        <div className="panel-head">
          <div>
            <h3>其他模型</h3>
            <p>豆包保留为可选，也可添加本地模型或其他兼容服务</p>
          </div>
          <button
            className="btn btn-sm"
            type="button"
            onClick={() =>
              showModal({
                title: '添加自定义模型',
                size: 'md',
                body: (close) => <ModelForm close={close} />
              })
            }
          >
            <IconPlus size={14} />
            <span>添加</span>
          </button>
        </div>
        {otherModels.length === 0 ? (
          <div className="empty-inline">暂无其他模型。</div>
        ) : (
          <div className="model-list compact">
            {otherModels.map((m) => (
              <div key={m.id} className="model-row">
                <div className="model-row-main">
                  <b>{m.name}</b>
                  <span>{m.model}</span>
                </div>
                <div className="model-row-actions">
                  {m.isDefault ? (
                    <span className="tag blue">默认</span>
                  ) : (
                    <button className="btn btn-xs" type="button" onClick={() => void setDefault(m.id)}>
                      设为默认
                    </button>
                  )}
                  <button
                    className="icon-btn sm"
                    type="button"
                    title="编辑"
                    onClick={() =>
                      showModal({
                        title: `编辑 · ${m.name}`,
                        size: 'md',
                        body: (close) => <ModelForm model={m} close={close} />
                      })
                    }
                  >
                    <IconSettings size={15} />
                  </button>
                  {m.id !== DOUBAO_DEFAULT_MODEL_ID && (
                    <button className="icon-btn sm danger" type="button" title="删除" onClick={() => void removeModel(m)}>
                      <IconTrash size={15} />
                    </button>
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

function ModelForm({ model, close }: { model?: ModelConfig; close: () => void }) {
  const { api, refresh, toast } = useApp()
  const [name, setName] = useState(model?.name ?? '')
  const [type, setType] = useState<ModelType>(model?.type ?? 'openai')
  const [baseUrl, setBaseUrl] = useState(model?.baseUrl ?? '')
  const [modelName, setModelName] = useState(model?.model ?? '')
  const [contextLimit, setContextLimit] = useState(String(model?.contextLimit ?? 8192))
  const [apiKey, setApiKey] = useState('')
  const [testing, setTesting] = useState(false)
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(null)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  const changeType = (next: ModelType) => {
    setType(next)
    setTestResult(null)
    if (!model) {
      setBaseUrl(next === 'ollama' ? 'http://127.0.0.1:11434' : 'https://api.example.com/v1')
      if (!name) setName(next === 'ollama' ? '本地模型' : '自定义模型')
    }
  }

  const test = async () => {
    setTesting(true)
    setTestResult(null)
    try {
      const res = await api.testModel({
        id: model?.id,
        config: { type, baseUrl, model: modelName },
        apiKey: apiKey.trim() || undefined
      })
      setTestResult({ ok: res.ok, message: res.message })
    } finally {
      setTesting(false)
    }
  }

  const save = async () => {
    setError('')
    if (!name.trim()) return setError('请填写名称')
    if (!/^https?:\/\//i.test(baseUrl.trim())) return setError('地址需以 http:// 或 https:// 开头')
    if (!modelName.trim()) return setError('请填写模型名称')
    const limit = Number(contextLimit)
    if (!Number.isFinite(limit) || limit < 512 || limit > 2_000_000) return setError('上下文上限需在 512–2000000 之间')
    setSaving(true)
    try {
      await api.saveModel({
        id: model?.id,
        name: name.trim(),
        type,
        baseUrl: baseUrl.trim(),
        model: modelName.trim(),
        contextLimit: limit,
        anonymize: true,
        apiKey: apiKey.trim() ? apiKey.trim() : undefined,
        isDefault: model ? model.isDefault : true
      })
      await refresh()
      toast('已保存', 'success')
      close()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="model-form">
      <div className="segmented wide">
        <button type="button" className={type === 'openai' ? 'active' : ''} onClick={() => changeType('openai')}>
          兼容接口
        </button>
        <button type="button" className={type === 'ollama' ? 'active' : ''} onClick={() => changeType('ollama')}>
          本地模型
        </button>
      </div>
      <div className="form-grid form-grid-2">
        <label className="field">
          <span>名称</span>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="如：本地模型" />
        </label>
        <label className="field">
          <span>模型名称</span>
          <input value={modelName} onChange={(e) => setModelName(e.target.value)} placeholder={type === 'ollama' ? 'qwen2.5:7b' : '模型 ID'} />
        </label>
        <label className="field">
          <span>服务地址</span>
          <input value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} placeholder={type === 'ollama' ? 'http://127.0.0.1:11434' : 'https://…/v1'} />
        </label>
        <label className="field">
          <span>上下文上限</span>
          <input type="number" min={512} max={2000000} value={contextLimit} onChange={(e) => setContextLimit(e.target.value)} />
        </label>
        {type === 'openai' && (
          <label className="field field-wide">
            <span>API 密钥</span>
            <input
              type="password"
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              placeholder={model?.hasApiKey ? '已保存，留空保持不变' : 'API 密钥'}
              autoComplete="off"
            />
          </label>
        )}
      </div>
      <div className="model-test-row">
        <button className="btn btn-sm" type="button" onClick={() => void test()} disabled={testing || !modelName.trim()}>
          测试连接
        </button>
        {testResult && <span className={`test-result ${testResult.ok ? 'ok' : 'err'}`}>{testResult.message}</span>}
      </div>
      {error && <div className="inline-error">{error}</div>}
      <div className="modal-actions">
        <button className="btn" type="button" onClick={close}>
          取消
        </button>
        <button className="btn btn-primary" type="button" onClick={() => void save()} disabled={saving}>
          <IconCheck size={16} />
          <span>{saving ? '保存中…' : '保存'}</span>
        </button>
      </div>
    </div>
  )
}

/* ----------------------------- 外观 ----------------------------- */

function AppearanceTab() {
  return (
    <div className="settings-appearance">
      <div className="panel">
        <div className="panel-head">
          <div>
            <h3>主题色</h3>
            <p>选择喜欢的颜色，整个界面会跟着变化</p>
          </div>
        </div>
        <ThemeSwatches />
        <div className="theme-preview-row">
          <div className="theme-preview-card">
            <span className="theme-preview-dot" />
            <div>
              <b>示例卡片</b>
              <span>按钮、标签、图表和 3D 教室会使用同一主题色</span>
            </div>
            <button className="btn btn-primary btn-sm" type="button">
              主要按钮
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

/* ----------------------------- 规则 ----------------------------- */

function RulesTab() {
  const { state, api, refresh, toast, confirmAction } = useApp()
  const [enabled, setEnabled] = useState(state.rules.enabled)
  const [passPct, setPassPct] = useState(String(Math.round(state.rules.passRate * 100)))
  const [excellentPct, setExcellentPct] = useState(String(Math.round(state.rules.excellentRate * 100)))
  const [strength, setStrength] = useState(String(state.rules.strengthThreshold))
  const [showRank, setShowRank] = useState(state.rules.showRank)
  const [tone, setTone] = useState<Tone>(state.rules.tone)
  const [forbidden, setForbidden] = useState(state.rules.forbiddenPhrases.join('\n'))
  const [custom, setCustom] = useState(state.rules.customInstructions)
  const [markdown, setMarkdown] = useState(state.rulesMarkdown)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    setEnabled(state.rules.enabled)
    setPassPct(String(Math.round(state.rules.passRate * 100)))
    setExcellentPct(String(Math.round(state.rules.excellentRate * 100)))
    setStrength(String(state.rules.strengthThreshold))
    setShowRank(state.rules.showRank)
    setTone(state.rules.tone)
    setForbidden(state.rules.forbiddenPhrases.join('\n'))
    setCustom(state.rules.customInstructions)
    setMarkdown(state.rulesMarkdown)
  }, [state.rules, state.rulesMarkdown])

  const save = async () => {
    setError('')
    const passRate = Number(passPct) / 100
    const excellentRate = Number(excellentPct) / 100
    const strengthThreshold = Number(strength)
    if (!Number.isFinite(passRate) || passRate <= 0 || passRate >= 1) return setError('及格阈值需在 1–99% 之间')
    if (!Number.isFinite(excellentRate) || excellentRate <= 0 || excellentRate > 1) return setError('优秀阈值需在 1–100% 之间')
    if (passRate > excellentRate) return setError('及格阈值不能高于优秀阈值')
    if (!Number.isFinite(strengthThreshold) || strengthThreshold < 1 || strengthThreshold > 50) return setError('相对强弱阈值需在 1–50 之间')
    const rules: RulesConfig = {
      enabled,
      passRate,
      excellentRate,
      strengthThreshold,
      showRank,
      tone,
      forbiddenPhrases: forbidden
        .split(/\n|,|，/)
        .map((s) => s.trim())
        .filter(Boolean),
      customInstructions: custom
    }
    setSaving(true)
    try {
      await api.saveRules({ rules, rulesMarkdown: markdown })
      await refresh()
      toast('规则已保存', 'success')
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setSaving(false)
    }
  }

  const reset = async () => {
    const ok = await confirmAction({
      title: '恢复默认规则',
      message: '恢复默认的及格 / 优秀阈值与分析口径？已生成的报告不受影响。',
      confirmText: '恢复默认'
    })
    if (!ok) return
    try {
      await api.resetRules()
      await refresh()
      toast('已恢复默认规则', 'success')
    } catch (err) {
      toast(err instanceof Error ? err.message : String(err), 'error')
    }
  }

  return (
    <div className="settings-rules">
      <div className="panel">
        <div className="panel-head">
          <div>
            <h3>分析口径</h3>
            <p>只影响之后生成的报告</p>
          </div>
          <div className="action-group">
            <button className="btn btn-sm" type="button" onClick={() => void reset()}>
              <IconRefresh size={14} />
              <span>恢复默认</span>
            </button>
            <button className="btn btn-sm btn-primary" type="button" onClick={() => void save()} disabled={saving}>
              <IconSave size={14} />
              <span>{saving ? '保存中…' : '保存'}</span>
            </button>
          </div>
        </div>

        <label className="checkbox-label rule-enable">
          <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />
          <span>启用分析规则</span>
        </label>

        <div className="form-grid form-grid-4">
          <label className="field">
            <span>及格阈值（%）</span>
            <input type="number" min={1} max={99} value={passPct} onChange={(e) => setPassPct(e.target.value)} />
          </label>
          <label className="field">
            <span>优秀阈值（%）</span>
            <input type="number" min={1} max={100} value={excellentPct} onChange={(e) => setExcellentPct(e.target.value)} />
          </label>
          <label className="field">
            <span>相对强弱阈值（pp）</span>
            <input type="number" min={1} max={50} value={strength} onChange={(e) => setStrength(e.target.value)} />
          </label>
          <label className="field">
            <span>报告语气</span>
            <select value={tone} onChange={(e) => setTone(e.target.value as Tone)}>
              <option value="warm">温和客观</option>
              <option value="concise">简洁直接</option>
              <option value="formal">正式规范</option>
            </select>
          </label>
        </div>

        <label className="checkbox-label">
          <input type="checkbox" checked={showRank} onChange={(e) => setShowRank(e.target.checked)} />
          <span>在报告中显示班级位次（仅内部）</span>
        </label>

        <div className="form-grid form-grid-2">
          <label className="field">
            <span>禁用表述（每行一个）</span>
            <textarea rows={5} value={forbidden} onChange={(e) => setForbidden(e.target.value)} />
          </label>
          <label className="field">
            <span>自定义分析要求</span>
            <textarea rows={5} value={custom} onChange={(e) => setCustom(e.target.value)} />
          </label>
        </div>

        <label className="field">
          <span>分析口径文本</span>
          <textarea rows={8} value={markdown} onChange={(e) => setMarkdown(e.target.value)} className="mono" />
        </label>

        {error && <div className="inline-error">{error}</div>}
      </div>

      <div className="panel">
        <div className="panel-head">
          <div>
            <h3>报告模板</h3>
            <p>内置两种模板</p>
          </div>
        </div>
        <div className="template-cards compact">
          {TEMPLATES.map((t) => (
            <div key={t.key} className="template-card">
              <div className="template-card-head">
                <span className="icon-tile blue sm">
                  <IconSparkles size={16} />
                </span>
                <div>
                  <b>{t.name}</b>
                  <small>{t.audience}</small>
                </div>
              </div>
              <p>{t.description}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

/* ----------------------------- 数据 ----------------------------- */

function SecurityTab() {
  const { api, refresh, toast, security, showModal } = useApp()
  return (
    <div className="settings-security">
      <div className="panel">
        <div className="panel-head">
          <div>
            <h3>数据存储</h3>
          </div>
        </div>
        <div className="security-detail-grid">
          <div className="security-detail">
            <span>数据位置</span>
            <code>{security.dataDir}</code>
            {!security.isWeb && (
              <button className="btn btn-xs" type="button" onClick={() => void api.openDataDir()}>
                打开目录
              </button>
            )}
          </div>
          <div className="security-detail">
            <span>加密状态</span>
            <div>
              <span className={`tag ${security.encryptionEnabled ? 'blue' : 'gold'}`}>
                {security.encryptionEnabled ? '已加密' : '浏览器本地存储'}
              </span>
            </div>
          </div>
        </div>
        {security.isWeb && <div className="notice warn compact">在线版数据保存在当前浏览器，请勿录入真实学生信息。</div>}
      </div>

      <div className="panel danger-zone">
        <div className="panel-head">
          <div>
            <h3>清理与重置</h3>
          </div>
        </div>
        <div className="danger-actions">
          <button
            className="btn"
            type="button"
            onClick={async () => {
              try {
                await api.clearCache()
                toast('缓存已清理', 'success')
              } catch (err) {
                toast(err instanceof Error ? err.message : String(err), 'error')
              }
            }}
          >
            <IconRefresh size={15} />
            <span>清理缓存</span>
          </button>
          <button
            className="btn btn-danger-ghost"
            type="button"
            onClick={() =>
              showModal({
                title: '清空全部数据',
                size: 'sm',
                body: (close) => (
                  <ClearDataForm
                    close={close}
                    onConfirm={async () => {
                      await api.clearAllData()
                      await refresh()
                      toast('已清空', 'success')
                      close()
                    }}
                  />
                )
              })
            }
          >
            <IconTrash size={15} />
            <span>清空全部数据</span>
          </button>
        </div>
      </div>
    </div>
  )
}

function ClearDataForm({ close, onConfirm }: { close: () => void; onConfirm: () => Promise<void> }) {
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const canSubmit = text.trim() === '清空'
  return (
    <div className="clear-form">
      <div className="notice danger compact">
        <IconAlert size={16} />
        <span>班级、学生、成绩、报告与座位方案都将被清除，不可恢复。</span>
      </div>
      <label className="field">
        <span>请输入“清空”确认</span>
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder="清空" autoFocus />
      </label>
      {error && <div className="inline-error">{error}</div>}
      <div className="modal-actions">
        <button className="btn" type="button" onClick={close} disabled={busy}>
          取消
        </button>
        <button
          className="btn btn-danger"
          type="button"
          disabled={!canSubmit || busy}
          onClick={async () => {
            setBusy(true)
            setError('')
            try {
              await onConfirm()
            } catch (err) {
              setError(err instanceof Error ? err.message : String(err))
            } finally {
              setBusy(false)
            }
          }}
        >
          {busy ? '正在清空…' : '确认清空'}
        </button>
      </div>
    </div>
  )
}

/* ----------------------------- 关于 ----------------------------- */

function AboutTab() {
  const { api, security, toast, showIntro } = useApp()
  const [checking, setChecking] = useState(false)
  const [updateResult, setUpdateResult] = useState<Awaited<ReturnType<typeof api.checkUpdate>> | null>(null)

  const checkUpdate = async () => {
    setChecking(true)
    try {
      const res = await api.checkUpdate()
      setUpdateResult(res)
    } catch (err) {
      setUpdateResult({
        currentVersion: security.appVersion,
        latestVersion: null,
        hasUpdate: false,
        releaseUrl: '',
        error: err instanceof Error ? err.message : String(err)
      })
    } finally {
      setChecking(false)
    }
  }

  return (
    <div className="settings-about">
      <div className="panel about-card">
        <div className="about-head">
          <span className="about-logo">
            <LogoMark size={48} />
          </span>
          <div>
            <h3>ClassWorkbench · 教师工作台</h3>
            <p>
              v{security.appVersion} · {security.isWeb ? '在线版' : '桌面端'}
            </p>
          </div>
          <div className="about-actions">
            <button className="btn btn-sm" type="button" onClick={() => showIntro(true)}>
              <IconHelp size={14} />
              <span>使用说明</span>
            </button>
            <button className="btn btn-sm" type="button" onClick={() => void checkUpdate()} disabled={checking}>
              <IconRefresh size={14} />
              <span>{checking ? '检查中…' : '检查更新'}</span>
            </button>
          </div>
        </div>
        {updateResult && (
          <div className="update-result">
            {updateResult.error && <div className="notice warn compact">{updateResult.error}</div>}
            {updateResult.hasUpdate && (
              <div className="update-row">
                <span>发现新版本 v{updateResult.latestVersion}</span>
                {updateResult.releaseUrl && (
                  <button
                    className="btn btn-sm"
                    type="button"
                    onClick={() => void api.openExternal(updateResult.releaseUrl).catch((err) => toast(String(err), 'error'))}
                  >
                    <IconExternal size={14} />
                    <span>查看</span>
                  </button>
                )}
              </div>
            )}
            {!updateResult.error && !updateResult.hasUpdate && <span>已是最新版本</span>}
          </div>
        )}
      </div>
    </div>
  )
}
