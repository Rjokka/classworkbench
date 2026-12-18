import { useEffect, useState } from 'react'
import { DEFAULT_RULES, TEMPLATES } from '@shared/constants'
import type { ModelConfig, ModelType, RulesConfig, Tone } from '@shared/types'
import {
  IconAlert,
  IconCheck,
  IconExternal,
  IconInfo,
  IconLock,
  IconPlus,
  IconRefresh,
  IconSave,
  IconSettings,
  IconShield,
  IconSparkles,
  IconTrash
} from '../components/Icons'
import { useApp, type SettingsTab } from '../state'

const TABS: { key: SettingsTab; label: string }[] = [
  { key: 'models', label: '模型服务' },
  { key: 'rules', label: '模板与规则' },
  { key: 'security', label: '数据与安全' },
  { key: 'about', label: '关于与更新' }
]

export function SettingsPage() {
  const { settingsTab, setSettingsTab, state, api, refresh, toast, security, showModal, confirmAction } = useApp()
  const [checking, setChecking] = useState(false)
  const [updateResult, setUpdateResult] = useState<Awaited<ReturnType<typeof api.checkUpdate>> | null>(null)

  const testModel = async (m: ModelConfig) => {
    try {
      const res = await api.testModel({ id: m.id })
      toast(res.ok ? `连接成功：${res.message}` : `连接失败：${res.message}`, res.ok ? 'success' : 'error')
    } catch (err) {
      toast(err instanceof Error ? err.message : String(err), 'error')
    }
  }

  const removeModel = async (m: ModelConfig) => {
    const ok = await confirmAction({
      title: '删除模型服务',
      danger: true,
      confirmText: '确认删除',
      message: `将删除模型服务“${m.name}”及其保存的 API Key（不会影响已生成的报告）。确认删除？`
    })
    if (!ok) return
    try {
      await api.deleteModel(m.id)
      await refresh()
      toast('模型服务已删除', 'success')
    } catch (err) {
      toast(err instanceof Error ? err.message : String(err), 'error')
    }
  }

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
    <div className="page-settings">
      <div className="page-head">
        <div>
          <div className="eyebrow">设置</div>
          <h2>模型、规则与数据边界</h2>
          <p>配置模型服务、报告模板与全局规则，查看本地数据目录与加密状态。</p>
        </div>
      </div>

      <div className="tab-bar">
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

      {settingsTab === 'models' && (
        <div className="settings-models">
          <div className="notice info">
            <IconShield size={16} />
            <div>
              <b>推荐本地 Ollama 处理学生数据；云端模型默认匿名化</b>
              <p>
                应用不会自动安装、启动或拉取 Ollama，也不会读取环境变量中的 API Key。API Key 保存在系统加密凭据中（在线体验版仅保存在当前页面内存）。
                本地模型失败不会自动改用云端，云端失败也不会自动改用本地。
              </p>
            </div>
          </div>

          <div className="panel">
            <div className="panel-head">
              <div>
                <h3>模型服务</h3>
                <p>支持 OpenAI 兼容 API 与本地 Ollama；首次设置可跳过，之后随时回来配置。</p>
              </div>
              <button
                className="btn btn-primary btn-sm"
                type="button"
                onClick={() =>
                  showModal({
                    title: '添加模型服务',
                    subtitle: '配置服务地址、模型名称与 API Key；可先测试连接再保存。',
                    size: 'lg',
                    body: (close) => <ModelForm close={close} />
                  })
                }
              >
                <IconPlus size={15} />
                <span>添加模型服务</span>
              </button>
            </div>
            {state.models.length === 0 ? (
              <div className="empty-inline">
                <IconSparkles size={20} />
                <span>尚未配置模型。数据版报告、导入、统计与座位编排仍可正常使用。</span>
              </div>
            ) : (
              <div className="model-list">
                {state.models.map((m) => (
                  <div key={m.id} className="model-card">
                    <div className="model-card-head">
                      <div className="model-card-title">
                        <span className={`icon-tile ${m.type === 'ollama' ? 'mint' : 'sky'} sm`}>
                          {m.type === 'ollama' ? <IconLock size={16} /> : <IconSparkles size={16} />}
                        </span>
                        <div>
                          <b>{m.name}</b>
                          <div className="model-badges">
                            <span className={`tag ${m.type === 'ollama' ? 'green' : 'blue'}`}>
                              {m.type === 'ollama' ? '本地 Ollama' : 'OpenAI 兼容 API'}
                            </span>
                            {m.isDefault && <span className="tag gold">默认</span>}
                            <span className={`tag ${m.anonymize ? 'green' : 'red'}`}>
                              {m.anonymize ? '匿名化开启' : '匿名化关闭'}
                            </span>
                            {m.type === 'openai' && (
                              <span className={`tag ${m.hasApiKey ? 'gray' : 'gold'}`}>{m.hasApiKey ? 'API Key 已保存' : '未保存 API Key'}</span>
                            )}
                          </div>
                        </div>
                      </div>
                      <div className="model-card-actions">
                        <button className="btn btn-xs" type="button" onClick={() => void testModel(m)}>
                          测试连接
                        </button>
                        {!m.isDefault && (
                          <button
                            className="btn btn-xs"
                            type="button"
                            onClick={async () => {
                              await api.setDefaultModel(m.id)
                              await refresh()
                              toast('已设为默认模型', 'success')
                            }}
                          >
                            设为默认
                          </button>
                        )}
                        <button
                          className="icon-btn sm"
                          type="button"
                          title="编辑"
                          onClick={() =>
                            showModal({
                              title: `编辑模型服务 · ${m.name}`,
                              size: 'lg',
                              body: (close) => <ModelForm model={m} close={close} />
                            })
                          }
                        >
                          <IconSettings size={15} />
                        </button>
                        <button className="icon-btn sm danger" type="button" title="删除" onClick={() => void removeModel(m)}>
                          <IconTrash size={15} />
                        </button>
                      </div>
                    </div>
                    <div className="model-card-meta">
                      <span>
                        <small>Base URL</small>
                        {m.baseUrl}
                      </span>
                      <span>
                        <small>模型</small>
                        {m.model}
                      </span>
                      <span>
                        <small>上下文上限</small>
                        {m.contextLimit}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {settingsTab === 'rules' && <RulesTab />}

      {settingsTab === 'security' && (
        <div className="settings-security">
          <div className="panel">
            <div className="panel-head">
              <div>
                <h3>本地数据与加密</h3>
                <p>学生成绩、姓名、座位与教师观察属于敏感个人信息，默认只保存在本机。</p>
              </div>
            </div>
            <div className="security-detail-grid">
              <div className="security-detail">
                <span>数据目录</span>
                <code>{security.dataDir}</code>
                {!security.isWeb && (
                  <button
                    className="btn btn-xs"
                    type="button"
                    onClick={async () => {
                      await api.openDataDir()
                    }}
                  >
                    打开目录
                  </button>
                )}
              </div>
              <div className="security-detail">
                <span>加密状态</span>
                <div>
                  <span className={`tag ${security.encryptionEnabled ? 'green' : 'gold'}`}>
                    {security.encryptionEnabled ? '已启用 · SQLCipher + DPAPI' : '在线体验版 · 未加密浏览器存储'}
                  </span>
                </div>
                <p className="muted small">{security.note}</p>
              </div>
              {security.backupDir && (
                <div className="security-detail">
                  <span>加密备份目录</span>
                  <code>{security.backupDir}</code>
                  <p className="muted small">数据库迁移前自动生成加密备份（与当前 Windows 账户绑定）；跨设备口令备份为 P1。</p>
                </div>
              )}
              {security.logPath && (
                <div className="security-detail">
                  <span>脱敏日志</span>
                  <code>{security.logPath}</code>
                  <p className="muted small">仅记录时间、模块、错误码与数量；不记录学生姓名、学号、分数、备注或密钥。</p>
                </div>
              )}
            </div>
            {security.isWeb && (
              <div className="notice warn">
                <IconAlert size={16} />
                <div>
                  <b>在线体验版存储说明</b>
                  <p>当前数据保存在浏览器 localStorage 中，未做数据库加密；请只使用虚构数据体验。正式版为 Windows 桌面应用，使用 SQLCipher 页级加密与 DPAPI 密钥保护。</p>
                </div>
              </div>
            )}
          </div>

          <div className="panel">
            <div className="panel-head">
              <div>
                <h3>数据边界与匿名化</h3>
                <p>以下为已确认的产品边界（D-01–D-16），应用按此实现。</p>
              </div>
            </div>
            <div className="security-list">
              <div className="security-item">
                <IconLock size={17} />
                <div>
                  <b>本地加密数据库</b>
                  <p>SQLCipher 页级加密，密钥由 Windows DPAPI（safeStorage）保护并绑定当前 Windows 账户；加密不可用时阻止进入，不降级明文。</p>
                </div>
              </div>
              <div className="security-item">
                <IconShield size={17} />
                <div>
                  <b>云端模型默认匿名化</b>
                  <p>发送前替换学生姓名、学号、班级名与学校名（教师备注中的本班姓名也会替换）；映射表仅存内存，本地还原。匿名化校验失败时中止请求，绝不发送真实数据。</p>
                </div>
              </div>
              <div className="security-item">
                <IconInfo size={17} />
                <div>
                  <b>原始导入文件不保留</b>
                  <p>Excel / CSV / 粘贴内容只在本地解析，不复制到应用目录；仅记录文件名、映射摘要与导入批次。</p>
                </div>
              </div>
              <div className="security-item">
                <IconCheck size={17} />
                <div>
                  <b>无遥测 · 导出由教师控制</b>
                  <p>默认无遥测；除模型请求与更新检查外无出站连接。PDF / PNG 保存到用户选择的位置，导出前提示敏感信息，应用不保留副本。</p>
                </div>
              </div>
              <div className="security-item">
                <IconSettings size={17} />
                <div>
                  <b>不修改系统边界</b>
                  <p>不修改 PATH、环境变量、文件关联、服务或计划任务；运行期不写注册表；不读取其他应用目录或环境变量密钥。</p>
                </div>
              </div>
            </div>
          </div>

          <div className="panel danger-zone">
            <div className="panel-head">
              <div>
                <h3>清理与重置</h3>
                <p>清理缓存不影响数据；清空全部数据不可恢复，请谨慎操作。</p>
              </div>
            </div>
            <div className="danger-actions">
              <button
                className="btn"
                type="button"
                onClick={async () => {
                  const ok = await confirmAction({
                    title: '清理缓存与临时文件',
                    message: '将清理可再生成的缓存与临时打印文件，不影响成绩、报告与座位方案。确认清理？',
                    confirmText: '清理缓存'
                  })
                  if (!ok) return
                  try {
                    await api.clearCache()
                    toast('缓存与临时文件已清理', 'success')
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
                    subtitle: '此操作不可恢复：班级、学生、考试、成绩、报告、座位方案与模型配置都将被清除。',
                    size: 'sm',
                    body: (close) => (
                      <ClearDataForm
                        close={close}
                        onConfirm={async () => {
                          await api.clearAllData()
                          await refresh()
                          toast('全部数据已清空', 'success')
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
      )}

      {settingsTab === 'about' && (
        <div className="settings-about">
          <div className="panel about-card">
            <div className="about-head">
              <span className="icon-tile mint lg">
                <IconShield size={24} />
              </span>
              <div>
                <h3>ClassWorkbench · 教师工作台</h3>
                <p>
                  版本 v{security.appVersion} · {security.isWeb ? '在线体验版' : `Windows 桌面版（${security.platform}）`} · 工作名（正式品牌名 TBD）
                </p>
              </div>
            </div>
            <div className="about-grid">
              <div>
                <span>运行模式</span>
                <b>{security.isWeb ? '在线体验版（浏览器）' : 'Electron 桌面端'}</b>
              </div>
              <div>
                <span>数据位置</span>
                <b className="small">{security.dataDir}</b>
              </div>
              <div>
                <span>隐私政策与用户协议</span>
                <b>待定（TBD，需用户 / 法务确认）</b>
              </div>
              <div>
                <span>许可证与版权归属</span>
                <b>待定（TBD，由用户决定）</b>
              </div>
            </div>
          </div>

          <div className="panel">
            <div className="panel-head">
              <div>
                <h3>检查更新</h3>
                <p>MVP 采用手动检查并跳转 GitHub Releases；不做应用内下载安装（自动更新为 P1）。</p>
              </div>
              <button className="btn btn-primary" type="button" onClick={() => void checkUpdate()} disabled={checking}>
                <IconRefresh size={15} />
                <span>{checking ? '检查中…' : '检查更新'}</span>
              </button>
            </div>
            {updateResult && (
              <div className={`update-result ${updateResult.hasUpdate ? 'has-update' : ''}`}>
                <div className="update-row">
                  <span>当前版本</span>
                  <b>v{updateResult.currentVersion}</b>
                </div>
                {updateResult.latestVersion && (
                  <div className="update-row">
                    <span>最新版本</span>
                    <b>v{updateResult.latestVersion}</b>
                  </div>
                )}
                {updateResult.error && (
                  <div className="notice warn compact">
                    <IconAlert size={15} />
                    <span>{updateResult.error}</span>
                  </div>
                )}
                {updateResult.hasUpdate && (
                  <div className="notice info compact">
                    <IconSparkles size={15} />
                    <span>发现新版本 v{updateResult.latestVersion}，可前往 Release 页面查看更新说明并下载安装包。</span>
                  </div>
                )}
                {updateResult.notes && (
                  <pre className="update-notes">{updateResult.notes}</pre>
                )}
                <div className="action-group">
                  {updateResult.releaseUrl && (
                    <button
                      className="btn btn-sm"
                      type="button"
                      onClick={async () => {
                        try {
                          await api.openExternal(updateResult.releaseUrl)
                        } catch (err) {
                          toast(err instanceof Error ? err.message : String(err), 'error')
                        }
                      }}
                    >
                      <IconExternal size={14} />
                      <span>打开 Releases 页面</span>
                    </button>
                  )}
                </div>
              </div>
            )}
            <p className="hint-line">
              发布仓库为工作名占位（正式仓库名 / 可见性 TBD）；客户端不内置任何 GitHub Token 或签名密钥。
            </p>
          </div>

          <div className="panel">
            <div className="panel-head">
              <div>
                <h3>已知限制与使用提示</h3>
              </div>
            </div>
            <div className="about-notes">
              <p>
                <b>学生数据使用提示：</b>请在学校授权范围内使用本工具，遵守学校数据管理制度与个人信息保护要求；报告为教学辅助材料，不构成医学、心理或家庭背景诊断。
              </p>
              <p>
                <b>MVP 范围：</b>三条主线（成绩导入、学情报告、3D 座位编排）与设置/数据安全。通用 AI 教学助手、约束自动编排、座位表 Excel 导出、应用内自动更新、家长沟通版等为 P1/P2，尚未实现。
              </p>
              <p>
                <b>在线体验版说明：</b>仅用于演示与试用，数据保存在当前浏览器，未做本地数据库加密；正式版为 Windows 桌面应用。
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

function ModelForm({ model, close }: { model?: ModelConfig; close: () => void }) {
  const { api, refresh, toast, security } = useApp()
  const [name, setName] = useState(model?.name ?? '')
  const [type, setType] = useState<ModelType>(model?.type ?? 'ollama')
  const [baseUrl, setBaseUrl] = useState(model?.baseUrl ?? 'http://127.0.0.1:11434')
  const [modelName, setModelName] = useState(model?.model ?? '')
  const [contextLimit, setContextLimit] = useState(String(model?.contextLimit ?? 8192))
  const [apiKey, setApiKey] = useState('')
  const [anonymize, setAnonymize] = useState(model ? model.anonymize : true)
  const [confirmOff, setConfirmOff] = useState(false)
  const [ollamaModels, setOllamaModels] = useState<string[]>([])
  const [testing, setTesting] = useState(false)
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(null)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  const changeType = (next: ModelType) => {
    setType(next)
    setTestResult(null)
    setOllamaModels([])
    if (!model) {
      setBaseUrl(next === 'ollama' ? 'http://127.0.0.1:11434' : 'https://api.example.com/v1')
      if (!name) setName(next === 'ollama' ? '本地 Ollama' : 'OpenAI 兼容服务')
      if (next === 'openai') setAnonymize(true)
    }
  }

  const detectOllama = async () => {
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
        if (!modelName && res.models.length) setModelName(res.models[0])
      } else {
        setTestResult({ ok: false, message: res.error || '未检测到本地 Ollama 服务' })
      }
    } finally {
      setTesting(false)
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
    if (!name.trim()) {
      setError('请填写服务名称')
      return
    }
    if (!/^https?:\/\//i.test(baseUrl.trim())) {
      setError('Base URL 需以 http:// 或 https:// 开头')
      return
    }
    if (!modelName.trim()) {
      setError('请填写模型名称')
      return
    }
    const limit = Number(contextLimit)
    if (!Number.isFinite(limit) || limit < 512 || limit > 2_000_000) {
      setError('上下文上限需在 512–2000000 之间')
      return
    }
    if (type === 'openai' && !anonymize && !confirmOff) {
      setError('关闭云端匿名化需要勾选下方的二次确认')
      return
    }
    setSaving(true)
    try {
      await api.saveModel({
        id: model?.id,
        name: name.trim(),
        type,
        baseUrl: baseUrl.trim(),
        model: modelName.trim(),
        contextLimit: limit,
        anonymize,
        apiKey: apiKey.trim() ? apiKey.trim() : undefined,
        isDefault: model?.isDefault
      })
      await refresh()
      toast(model ? '模型服务已更新' : '模型服务已添加', 'success')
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
        <button type="button" className={type === 'ollama' ? 'active' : ''} onClick={() => changeType('ollama')}>
          本地 Ollama（推荐）
        </button>
        <button type="button" className={type === 'openai' ? 'active' : ''} onClick={() => changeType('openai')}>
          OpenAI 兼容 API
        </button>
      </div>

      <div className="form-grid form-grid-2">
        <label className="field">
          <span>服务名称</span>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="如：本地 Ollama / 我的云端模型" />
        </label>
        <label className="field">
          <span>Base URL</span>
          <input value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} placeholder={type === 'ollama' ? 'http://127.0.0.1:11434' : 'https://api.example.com/v1'} />
        </label>
        <label className="field">
          <span>模型名称</span>
          <input value={modelName} onChange={(e) => setModelName(e.target.value)} placeholder={type === 'ollama' ? '如：qwen2.5:7b' : '如：gpt-4o-mini'} list="settings-ollama-models" />
          {ollamaModels.length > 0 && (
            <datalist id="settings-ollama-models">
              {ollamaModels.map((m) => (
                <option key={m} value={m} />
              ))}
            </datalist>
          )}
        </label>
        <label className="field">
          <span>上下文上限（tokens）</span>
          <input type="number" min={512} max={2000000} value={contextLimit} onChange={(e) => setContextLimit(e.target.value)} />
        </label>
        {type === 'openai' && (
          <label className="field field-wide">
            <span>API Key（仅保存在系统加密凭据中，不会显示明文）</span>
            <input
              type="password"
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              placeholder={model?.hasApiKey ? '已保存；留空保持不变，输入新值则覆盖' : 'sk-…'}
              autoComplete="off"
            />
            {security.isWeb && <small className="hint-line">在线体验版不会持久化 API Key，刷新页面后需重新填写。</small>}
          </label>
        )}
      </div>

      {type === 'ollama' && (
        <div className="model-hint-box">
          <div>
            <b>本地 Ollama 指引</b>
            <p>
              应用只访问你确认的地址，不会自动安装、启动或拉取模型。若未启动，请先运行 <code>ollama serve</code>；若没有模型，请执行 <code>ollama pull &lt;模型名&gt;</code>。
            </p>
          </div>
          <button className="btn btn-sm" type="button" onClick={detectOllama} disabled={testing}>
            <IconRefresh size={14} />
            <span>检测本地服务</span>
          </button>
        </div>
      )}

      {ollamaModels.length > 0 && (
        <div className="ollama-model-chips">
          <span className="muted small">已安装模型：</span>
          {ollamaModels.map((m) => (
            <button key={m} type="button" className={`chip-btn ${modelName === m ? 'active' : ''}`} onClick={() => setModelName(m)}>
              {m}
            </button>
          ))}
        </div>
      )}

      <div className="anonymize-setting">
        <label className="checkbox-label">
          <input
            type="checkbox"
            checked={anonymize}
            onChange={(e) => {
              setAnonymize(e.target.checked)
              if (e.target.checked) setConfirmOff(false)
            }}
          />
          <span>
            <b>发送前匿名化</b>（默认开启：姓名 / 学号 / 班级 / 学校名替换为代号；本地 Ollama 也默认使用代号构造请求）
          </span>
        </label>
        {type === 'openai' && !anonymize && (
          <div className="notice danger compact">
            <IconAlert size={16} />
            <div>
              <b>关闭云端匿名化风险提示</b>
              <p>关闭后，报告生成请求会发送学生真实姓名、学号、班级名与教师备注。请确认你已获得学校授权并了解风险。</p>
              <label className="checkbox-label" style={{ marginTop: 6 }}>
                <input type="checkbox" checked={confirmOff} onChange={(e) => setConfirmOff(e.target.checked)} />
                <span>我了解风险，确认关闭该模型的云端匿名化</span>
              </label>
            </div>
          </div>
        )}
      </div>

      <div className="model-test-row">
        <button className="btn btn-sm" type="button" onClick={test} disabled={testing || !modelName.trim()}>
          测试连接
        </button>
        {testResult && <span className={`test-result ${testResult.ok ? 'ok' : 'err'}`}>{testResult.message}</span>}
      </div>

      {error && <div className="inline-error">{error}</div>}

      <div className="modal-actions">
        <button className="btn" type="button" onClick={close}>
          取消
        </button>
        <button className="btn btn-primary" type="button" onClick={save} disabled={saving}>
          <IconCheck size={16} />
          <span>{saving ? '保存中…' : '保存模型服务'}</span>
        </button>
      </div>
    </div>
  )
}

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
    if (!Number.isFinite(passRate) || passRate <= 0 || passRate >= 1) {
      setError('及格阈值需在 1–99% 之间')
      return
    }
    if (!Number.isFinite(excellentRate) || excellentRate <= 0 || excellentRate > 1) {
      setError('优秀阈值需在 1–100% 之间')
      return
    }
    if (passRate > excellentRate) {
      setError('及格阈值不能高于优秀阈值')
      return
    }
    if (!Number.isFinite(strengthThreshold) || strengthThreshold < 1 || strengthThreshold > 50) {
      setError('相对强弱阈值需在 1–50 个百分点之间')
      return
    }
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
      toast('规则已保存；只影响之后生成的报告，已生成报告保留快照', 'success')
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setSaving(false)
    }
  }

  const reset = async () => {
    const ok = await confirmAction({
      title: '恢复默认规则',
      message: '将恢复默认的及格 / 优秀阈值、相对强弱阈值、禁用表述与分析口径文本；已生成报告的快照不受影响。确认恢复？',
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
      <div className="template-cards">
        {TEMPLATES.map((t) => (
          <div key={t.key} className="template-card">
            <div className="template-card-head">
              <span className="icon-tile peach sm">
                <IconSparkles size={16} />
              </span>
              <div>
                <b>{t.name}</b>
                <small>{t.audience}</small>
              </div>
              <span className="tag gray xs">内置只读</span>
            </div>
            <p>{t.description}</p>
            <div className="template-sections">
              {t.sections.map((s) => (
                <span key={s.key} className="chip">
                  {s.title}
                </span>
              ))}
            </div>
            <small className="muted">语气提示：{t.toneHint}</small>
          </div>
        ))}
      </div>

      <div className="panel">
        <div className="panel-head">
          <div>
            <h3>全局分析口径与报告规则</h3>
            <p>保存后从下一次生成开始生效；每份报告会保存生成时的规则与模板快照，后续修改不回溯改变历史报告。</p>
          </div>
          <div className="action-group">
            <button className="btn btn-sm" type="button" onClick={() => void reset()}>
              <IconRefresh size={14} />
              <span>恢复默认</span>
            </button>
            <button className="btn btn-sm btn-primary" type="button" onClick={() => void save()} disabled={saving}>
              <IconSave size={14} />
              <span>{saving ? '保存中…' : '保存规则'}</span>
            </button>
          </div>
        </div>

        <label className="checkbox-label rule-enable">
          <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />
          <span>
            <b>启用全局分析规则</b>（停用后，AI 提示不再附加自定义要求与语气设置，但仍保留教育伦理边界与禁用表述检查）
          </span>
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
          <span>
            <b>在报告中显示班级位次（仅内部）</b>：默认关闭（D-03）；开启后报告与指标卡会显示内部位次与百分位，导出给家长仍默认关闭。
          </span>
        </label>

        <div className="form-grid form-grid-2">
          <label className="field">
            <span>禁用表述（每行一个）</span>
            <textarea
              rows={6}
              value={forbidden}
              onChange={(e) => setForbidden(e.target.value)}
              placeholder={'因为家庭原因\n确诊\n抑郁症'}
            />
            <small className="hint-line">AI 返回内容命中禁用表述时，应用会中止本次结果并提示重试，不覆盖原有内容。</small>
          </label>
          <label className="field">
            <span>自定义分析要求（可选）</span>
            <textarea
              rows={6}
              value={custom}
              onChange={(e) => setCustom(e.target.value)}
              placeholder="例如：每条建议尽量具体到 1–2 周内可完成的教学行动；避免使用绝对化措辞。"
            />
          </label>
        </div>

        <label className="field">
          <span>分析口径与报告规则文本（可读，随报告保存快照）</span>
          <textarea rows={10} value={markdown} onChange={(e) => setMarkdown(e.target.value)} className="mono" />
        </label>

        {error && <div className="inline-error">{error}</div>}
        <div className="hint-line">
          <IconInfo size={14} /> 默认值：及格 {Math.round(DEFAULT_RULES.passRate * 100)}% · 优秀 {Math.round(DEFAULT_RULES.excellentRate * 100)}% · 相对强弱 {DEFAULT_RULES.strengthThreshold}pp · 显示位次关闭。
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
      <div className="notice danger">
        <IconAlert size={16} />
        <div>
          <b>此操作不可恢复</b>
          <p>所有班级、学生、成绩、报告、座位方案、模型配置与 API Key 都将被清除。建议先在“关于与更新”确认版本，或联系管理员备份。</p>
        </div>
      </div>
      <label className="field">
        <span>请输入“清空”以确认</span>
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
          {busy ? '正在清空…' : '确认清空全部数据'}
        </button>
      </div>
    </div>
  )
}
