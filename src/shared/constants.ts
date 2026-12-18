import type { RulesConfig, SeatingLayout, TemplateSnapshot } from './types'

export const APP_NAME = 'ClassWorkbench'
export const APP_VERSION = '0.6.0'
export const SCHEMA_VERSION = 2

/**
 * 默认 AI 模型：智谱 GLM-4.7-Flash（智谱开放平台免费 Flash 系列，OpenAI 兼容接口）。
 * 免费额度仍需教师自己的 API Key；仓库与前端均不内置任何密钥。
 */
export const ZHIPU_DEFAULT_MODEL_ID = 'model_glm_default'
export const ZHIPU_DEFAULT_MODEL = {
  id: ZHIPU_DEFAULT_MODEL_ID,
  name: '智谱 GLM-4.7-Flash',
  type: 'openai' as const,
  baseUrl: 'https://open.bigmodel.cn/api/paas/v4',
  model: 'glm-4.7-flash',
  contextLimit: 200000,
  anonymize: true,
  isDefault: true
}
export const ZHIPU_API_KEY_URL = 'https://bigmodel.cn/usercenter/proj-mgmt/apikeys'
export const ZHIPU_SIGNUP_URL = 'https://bigmodel.cn'

/**
 * 可选模型：豆包（火山方舟 OpenAI 兼容接口），保留为可选项，不作为默认模型。
 */
export const DOUBAO_DEFAULT_MODEL_ID = 'model_doubao_default'
export const DOUBAO_DEFAULT_MODEL = {
  id: DOUBAO_DEFAULT_MODEL_ID,
  name: '豆包',
  type: 'openai' as const,
  baseUrl: 'https://ark.cn-beijing.volces.com/api/v3',
  model: 'doubao-seed-2-1-turbo-260628',
  contextLimit: 32768,
  anonymize: true,
  isDefault: false
}
export const DOUBAO_MODEL_OPTIONS = [
  { label: '豆包 Seed 2.1 Turbo（免费额度推荐）', value: 'doubao-seed-2-1-turbo-260628' },
  { label: '豆包 Seed 2.2 Turbo（最新）', value: 'doubao-seed-2-2-turbo-261215' },
  { label: '豆包 Seed 2.1 Lite（轻量）', value: 'doubao-seed-2-1-lite-260915' },
  { label: '豆包 Seed 2.1 Pro（更强）', value: 'doubao-seed-2-1-pro-260915' }
]
export const ARK_CONSOLE_URL = 'https://console.volcengine.com/ark/region:cn-beijing/apiKey'
export const ARK_API_KEY_HELP = 'https://www.volcengine.com/docs/82379/1541594'
/** 工作仓库地址：正式仓库名 / 所属账号 / 可见性仍为 TBD，公开前需用户确认。 */
export const WORKING_RELEASE_REPO = 'Rjokka/classworkbench'
export const TBD_RELEASE_URL = 'https://github.com/Rjokka/classworkbench/releases'

export const DB_DIR_LABEL = '%APPDATA%\\ClassWorkbench\\'

export const DEFAULT_SUBJECTS: { name: string; shortName: string; sortOrder: number }[] = [
  { name: '语文', shortName: '语', sortOrder: 1 },
  { name: '数学', shortName: '数', sortOrder: 2 },
  { name: '英语', shortName: '英', sortOrder: 3 },
  { name: '物理', shortName: '物', sortOrder: 4 },
  { name: '化学', shortName: '化', sortOrder: 5 },
  { name: '生物', shortName: '生', sortOrder: 6 },
  { name: '政治', shortName: '政', sortOrder: 7 },
  { name: '历史', shortName: '史', sortOrder: 8 },
  { name: '地理', shortName: '地', sortOrder: 9 }
]

export const EXAM_TYPES = ['月考', '期中', '期末', '随堂', '模拟', '其他'] as const
export const STAGES = ['小学', '初中', '高中', '其他'] as const

export const DEFAULT_LAYOUT: SeatingLayout = {
  aisles: [4],
  disabled: [],
  podium: 'front'
}

export const DEFAULT_RULES: RulesConfig = {
  enabled: true,
  passRate: 0.6,
  excellentRate: 0.85,
  strengthThreshold: 10,
  showRank: false,
  tone: 'warm',
  forbiddenPhrases: [
    '因为家庭原因',
    '家庭背景',
    '家庭经济',
    '父母离异',
    '智力不足',
    '智商',
    '确诊',
    '抑郁症',
    '焦虑症',
    '多动症',
    '学习障碍',
    '心理问题',
    '品行问题'
  ],
  customInstructions: ''
}

export const DEFAULT_RULES_MARKDOWN = `# ClassWorkbench 分析口径与报告规则

## 一、数据口径
- 缺考（absent）、免考（exempt）、未录入（missing）不参与平均分、得分率、及格率、优秀率与排名。
- 科目得分率 = 得分 / 满分；班级平均分 = 该科有效成绩算术平均。
- 仅当学生所有考试科目均为正常成绩时，总分完整，才参与总分排名与总分趋势。
- 及格线默认 60%，优秀线默认 85%，可在设置中调整；调整只影响之后生成的报告。

## 二、AI 成因分析边界
- 只基于学业数据与教师备注提出“可验证的假设”，不做医学、心理、学习障碍诊断。
- 不推测家庭背景、经济状况、亲子关系等与学业数据无直接证据的敏感因素。
- 不自动给学生贴标签，不替教师下结论；每条推测需附数据依据并标注“AI 推测，需教师核实”。
- 数据不完整时，不对缺失科目做原因推断。
- 报告默认不显示具体名次，仅显示班级平均对比、得分率与个人趋势。

## 三、表达要求
- 使用“可能与……有关”“建议先核实……”等表述，避免确定性归因。
- 语言温和、客观、可执行；建议应具体到可在 1–2 周内完成的教学行动。
`

export const TEMPLATES: TemplateSnapshot[] = [
  {
    key: 'subject_teacher',
    name: '学科教师版',
    audience: '学科教师个人使用',
    description: '聚焦各科得分率、班级平均对比与个人趋势，帮助学科教师快速定位需要跟进的学生。',
    showRankDefault: false,
    toneHint: '简洁、客观、以学科教学行动为主',
    sections: [
      { key: 'overall', title: '总体表现', hint: '总分得分率、班级平均对比与数据完整性' },
      { key: 'subjects', title: '学科表现', hint: '各科得分率、相对优势与薄弱学科' },
      { key: 'trend', title: '趋势变化', hint: '近三次考试的总分得分率变化' },
      { key: 'causes', title: '可能原因', hint: 'AI 推测，需教师核实，附数据依据' },
      { key: 'teacher', title: '教师观察与下一步', hint: '教师填写课堂观察与行动建议' }
    ]
  },
  {
    key: 'head_teacher',
    name: '班主任版',
    audience: '班主任内部使用',
    description: '从全班多科视角呈现学生整体状态与变化，强调综合判断、不因单次成绩贴标签。',
    showRankDefault: false,
    toneHint: '全面、温和、兼顾班级整体与家校沟通准备',
    sections: [
      { key: 'overall', title: '总体表现', hint: '总分得分率、班级位置与数据完整性' },
      { key: 'subjects', title: '学科表现', hint: '各科表现与相对强弱，关注均衡发展' },
      { key: 'trend', title: '趋势变化', hint: '近三次考试变化与需要关注的波动' },
      { key: 'causes', title: '可能原因', hint: 'AI 推测，需教师核实，附数据依据' },
      { key: 'teacher', title: '教师观察与下一步', hint: '班主任观察、沟通与跟进计划' }
    ]
  }
]

export function getTemplate(key: string): TemplateSnapshot {
  return TEMPLATES.find((t) => t.key === key) ?? TEMPLATES[0]
}

export const STATUS_LABELS: Record<string, string> = {
  normal: '正常',
  absent: '缺考',
  exempt: '免考',
  missing: '未录入',
  error: '错误'
}

export const MODEL_ERROR_MESSAGES: Record<string, string> = {
  unauthorized: 'API Key 无效或没有访问权限（401 / 403）。请到“设置 → AI 助手”更新智谱 GLM API Key。',
  not_found: '接口地址或模型不存在（404）。请检查 Base URL 与模型名称。',
  rate_limit: '请求过于频繁或额度不足（429）。请稍后重试，或检查服务商配额。',
  timeout: '请求超时。请检查网络或本地模型服务状态后重试。',
  server: '模型服务端返回错误（5xx）。请稍后重试；已生成内容与草稿会保留。',
  network: '无法连接到模型服务。请检查网络、Base URL 或本地服务是否已启动。',
  ollama_not_running: '未检测到本地 Ollama 服务。请先运行 `ollama serve`，再点击重试；应用不会自动启动或安装 Ollama。',
  ollama_no_model: 'Ollama 中未找到所选模型。请先在终端执行 `ollama pull <模型名>`，再重试。',
  bad_request: '请求参数被模型服务拒绝（400）。请检查模型名称与上下文长度设置。',
  unknown: '模型请求失败。请检查模型服务配置后重试；已生成内容与草稿会保留。'
}

export const MAX_IMPORT_BYTES = 20 * 1024 * 1024
export const MAX_SEATS = 100
export const MAX_ROWS_COLS = 15
