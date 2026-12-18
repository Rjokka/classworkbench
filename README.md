# ClassWorkbench · 教师工作台

> 面向中小学教师个人的 **Windows 本地优先工作台**：把 **成绩导入、每个学生的学情报告与成因分析、3D 座位编排与导出** 放进一个本地优先的应用里。学生数据默认留在本机，AI 只做辅助，最终判断由教师完成。
>
> 工作名：`ClassWorkbench`（正式品牌名、图标、许可证、版权归属、发布仓库与签名证书主体均为 **TBD**，详见 [docs/tbd.md](docs/tbd.md)）。
>
> **v0.6.0**：默认模型切换为智谱 GLM-4.7-Flash（智谱开放平台免费 Flash 系列，OpenAI 兼容、国内直连）；设置页只需粘贴一次 API Key，并附注册入口；豆包保留为可选模型。
>
> **v0.5.0**：界面改为蓝色清新风格，支持自定义主题色；精简页面说明与 AI 提示。

![工作台首页](assets/screenshots/01-home.png)

> 以上及下文截图均来自本项目实际界面，使用**虚构示例数据**（“高一(3)班”、虚构学生姓名与成绩）。

## 目录

- [产品简介与三条主线](#产品简介与三条主线)
- [系统要求](#系统要求)
- [安装与首次使用](#安装与首次使用)
- [数据与隐私](#数据与隐私)
- [模型配置](#模型配置)
- [成绩导入说明](#成绩导入说明)
- [学情报告说明](#学情报告说明)
- [3D 座位编排说明](#3d-座位编排说明)
- [开发指南](#开发指南)
- [构建与发布](#构建与发布)
- [截图与演示素材](#截图与演示素材)
- [已知限制与路线图](#已知限制与路线图)
- [界面设计参考](#界面设计参考)
- [许可证与版权](#许可证与版权)
- [隐私与安全](#隐私与安全)
- [学生数据使用提示](#学生数据使用提示)

## 产品简介与三条主线

ClassWorkbench 不是学校教务系统，而是教师在自己电脑上完成“考后分析 → 报告 → 排座”的个人工作台：

1. **成绩导入**：支持 `.xlsx`、`.csv` 与从 Excel 粘贴；列映射、预览、逐行校验、缺考 / 免考 / 未录入区分、新学生确认、单事务写入、撤销最近一次导入。
2. **学情报告**：先由本地计算给出可核对的事实与趋势，再由 AI 补充“可能原因”与“下一步建议”；支持数据版（不依赖模型）与 AI 版，教师确认后锁定并导出 A4 PDF。
3. **3D 座位编排**：在程序化低多边形 3D 教室中拖拽入座、交换、锁定、随机填充；支持俯视 / 2D 平面切换；导出高清 PNG 与 A4 横向 PDF 座位表。

| 成绩导入预览 | 学情报告（AI 辅助） |
| --- | --- |
| ![导入预览](assets/screenshots/03-import-preview.png) | ![学情报告](assets/screenshots/04-report.png) |

| AI 成因假设（带依据与标识） | 3D 座位编排 |
| --- | --- |
| ![AI 成因](assets/screenshots/05-report-causes.png) | ![3D 座位](assets/screenshots/06-seating-3d.png) |

| 2D 平面（与 3D 实时同步） | 导出的高清 3D 座位表 PNG |
| --- | --- |
| ![2D 平面](assets/screenshots/08-seating-2d.png) | ![座位表导出](assets/screenshots/07-seat-export.png) |

### 在线体验版（仅演示）

- 访问地址（当前为仅自己可见部署）：<https://37qgwl8k941nx6g7g8o.traesite.cn>
- 仓库内同一套渲染界面也提供浏览器适配器（`src/renderer/webApi.ts`），用于**在线体验与走查**：数据保存在当前浏览器的 `localStorage`，未做数据库加密，请只使用虚构数据；首次进入可点击“载入示例数据（虚构）”。
- 正式产品形态为 Windows 桌面应用（Electron + SQLCipher + DPAPI），不是 Web 版；在线体验版仅用于演示，部署可见性可按需调整。

## 系统要求

- **目标系统**：Windows 10 22H2 / Windows 11 x64（标准用户，无需管理员权限）。
- **3D**：需要 WebGL2；不可用时自动降级到 2D 平面并提示，编排与 2D 导出仍可用。
- **默认模型**：智谱 GLM-4.7-Flash（智谱开放平台免费 Flash 系列，OpenAI 兼容接口，国内直连）。免费调用仍需教师自己的智谱 API Key；仓库与前端不内置任何密钥。豆包保留为可选模型，也可在“设置 → AI 助手”添加本地 Ollama 或其他兼容服务。
- **开发环境**：Node.js ≥ 22.12、pnpm 10（项目使用 `pnpm-lock.yaml`，请勿混用 npm / yarn）。

## 安装与首次使用

> 公开 Release 与安装包需先确认许可证、正式品牌名、仓库可见性与 Windows 代码签名证书主体（均为 TBD，见 [docs/tbd.md](docs/tbd.md)）。当前仓库已提供 `electron-builder.yml` 与 GitHub Actions 工作流，可在 Windows runner 生成草稿 Release 的 NSIS 安装包。

1. 从 GitHub Releases 下载 `ClassWorkbench-Setup-<version>.exe`（x64，NSIS，按用户安装，无需管理员）。
2. 安装到 `%LOCALAPPDATA%\Programs\ClassWorkbench\`，开始菜单与桌面快捷方式可选。
3. 首次启动填写班级名称（可跳过），直接进入工作台。
4. 导入成绩 → 生成学情报告 → 3D 座位编排与导出。
5. 使用 AI 补充分析时，到“设置 → AI 助手”粘贴智谱 API Key 即可；默认模型已预置为智谱 GLM-4.7-Flash。

## 数据与隐私

- **数据目录**：固定 `%APPDATA%\ClassWorkbench\`，应用内可查看并打开。
  - `config/`：`app.json`、`models.json`（不含密钥）、`rules.json`、`report_rules.md`
  - `secrets/`：`db.key.enc`（DPAPI 保护的数据库密钥）、`credentials.dat`（DPAPI 保护的 API Key）
  - `data/classworkbench.db`（SQLCipher 加密数据库）、`data/backups/`（迁移前自动加密备份）、`data/temp/`（结束清理）
  - `logs/app.log`（脱敏轮转日志）
- **静态加密**：数据库使用 SQLCipher 页级加密；256 位密钥随机生成并由 Windows DPAPI（Electron `safeStorage`）保护。加密不可用或密钥解密失败时**阻止进入**，不降级明文、不自动重建空库、不删除原文件。
- **云端匿名化**：默认开启且不可静默关闭。发送前替换学生姓名、学号、班级名与学校名（教师备注中的本班学生姓名也会替换），映射表仅存内存、不写日志与数据库；校验发现残留真实信息时中止请求。
- **原始导入文件不保留**：Excel / CSV / 粘贴内容只在本地解析，不复制到应用目录；仅记录文件名、映射摘要与批次。
- **无遥测**：默认无遥测；除模型请求与更新检查外无出站连接。
- **导出提示**：PDF / PNG 保存到用户选择的位置，导出前提示包含学生姓名；文件名不含学生姓名；应用不保留副本、不上传。
- **卸载**：卸载时询问“保留数据 / 同时删除数据”，默认保留并显示数据目录路径。
- **系统边界**：不修改 `PATH`、环境变量、文件关联、服务、计划任务；运行期不写注册表；仅安装器写入 Windows 标准卸载登记项（HKCU）；不读取其他应用目录或环境变量中的 API Key。

详细说明见 [docs/security.md](docs/security.md)、[SECURITY.md](SECURITY.md) 与 [docs/privacy.md](docs/privacy.md)（隐私政策法律文本为 TBD 占位）。

## 模型配置

设置 → AI 助手：

- **默认智谱 GLM-4.7-Flash**：预置智谱开放平台地址 `https://open.bigmodel.cn/api/paas/v4`，模型 `glm-4.7-flash`（免费 Flash 系列，200K 上下文，OpenAI 兼容、国内直连）。设置页只需粘贴一次 API Key 并保存；还没有 Key 可在“设置 → AI 助手”点击“前往获取”，到智谱开放平台注册并创建：<https://bigmodel.cn/usercenter/proj-mgmt/apikeys>。
- **免费额度说明**：智谱 GLM-4.7-Flash 当前在官方文档中列为免费模型，可能有并发/频率限制；如后续官方调整免费政策，可在“其他模型”中切换豆包或其他兼容服务。
- **豆包保留为可选**：仍可在“其他模型”中配置豆包（火山方舟，`https://ark.cn-beijing.volces.com/api/v3`）并设为默认。
- **在线版密钥存储**：仅保存在当前浏览器标签页的 `sessionStorage`，不写入 `localStorage`、不进入仓库；刷新同标签页仍有效，关闭标签页后清除。桌面版使用 DPAPI 加密保存。
- **匿名化**：云端请求默认开启，姓名 / 学号 / 班级 / 学校名先替换为代号再发送。
- **自定义模型（可选）**：可添加本地 Ollama 或其他 OpenAI 兼容服务；失败不自动切换模型。

## 成绩导入说明

支持 `.xlsx`、`.csv` / `.tsv`、从 Excel 粘贴（TSV / HTML 表格）。`.xls` 与单独名单导入为 P1。

- **列映射**：自动识别学号、姓名与科目列；可手动调整；总分、排名、班级等非成绩列默认忽略并明示。
- **满分**：可在映射步骤调整各科满分；修改会同步到考试科目设置，若低于已有成绩会被阻止并提示。
- **状态写法**：
  - 留空 → 未录入（`missing`，不当作 0 分）
  - `缺考` / `请假` / `病假` / `旷考` → 缺考（`absent`）
  - `免考` → 免考（`exempt`）
  - 数字（支持全角数字）→ 正常成绩，需在 `0–满分` 之间
- **校验**：越界 / 非数字 / 重复学号 / 学号与名单姓名不一致 / 缺少学号或姓名 → 错误；新学号 → 待新增学生（需勾选确认）；已有成绩 → 提示将更新。可在预览表格中直接修正分数或状态。
- **错误处理**：默认阻止导入；需显式勾选“忽略错误行，仅导入其余有效行”，错误清单会保留在导入记录中。
- **事务与撤销**：单事务写入学生、成绩、批次与撤销快照，失败全部回滚；原始文件不保存。导入记录中可撤销最近一次导入：恢复被覆盖成绩、移除本批新建且无其他数据的学生、批次标记 `undone`；其他批次不受影响。
- **统计口径**：缺考 / 免考 / 未录入不参与平均分、得分率、及格率、优秀率与排名；仅完整总分参与总分排名与趋势；及格 / 优秀默认 60% / 85%，可在规则中配置。

## 学情报告说明

- **数据版**：本地计算 + 固定文案，不调用模型；含指标摘要、总体表现、学科表现（条形对比，标注班级平均）、趋势变化、可能原因占位与教师观察区。
- **AI 版**：在数据版基础上由模型补充叙述、2–3 条成因假设与下一步建议；每条假设附数据依据标签。界面已精简 AI 提示与免责声明文案，数据事实仍由本地计算并保存快照。
- **模板**：内置“学科教师版”“班主任版”（只读）；切换模板会按新模板重新生成数据版内容并保留教师备注。
- **规则**：设置 → 模板与规则可编辑及格 / 优秀阈值、相对强弱阈值（默认 10pp）、是否显示班级位次（默认关闭，D-03）、语气、禁用表述、自定义要求与分析口径文本；可启停、恢复默认。每份报告保存生成时的模板、规则与指标快照，后续修改不回溯改变历史报告。
- **AI 边界**：只基于学业数据与教师备注；不做医学 / 心理 / 学习障碍诊断；不推测家庭背景、经济状况、亲子关系等；不自动贴标签；不篡改数字。AI 返回命中禁用表述时中止应用并提示重试，保留原有内容。
- **编辑与确认**：分节可编辑、可单节重写、可删除假设或建议；草稿可保存；教师点击“确认并锁定”后只读，可随时“解锁修改”。不自动替教师确认。
- **批量生成**：可选择学生、模板与数据版 / AI 版；显示逐份进度；可取消剩余任务与当前请求；失败项可重试；失败不影响已完成报告；已确认报告不会被覆盖。
- **导出 PDF**：A4 纵向，中文字体与表格不截断，含草稿 / 已确认状态、AI 标识与依据；导出前提示敏感信息；文件名不含学生姓名。

## 3D 座位编排说明

- **方案**：每班多个方案（如日常座位 / 考试座位），支持新建、复制、重命名、删除、设为当前；建班时自动创建“日常座位”。
- **布局**：排数、列数（1–15，总数 ≤ 100）、过道位置、不可用座位、讲台方向固定为前方；布局调整可撤销，超出新范围或设为不可用的学生回到未入座。
- **3D 场景**：程序化低多边形教室（地板、前墙与黑板、讲台、课桌、椅子、抽象学生模型、始终朝向相机的姓名牌）；只显示姓名，不显示照片、成绩、排名，不按成绩或性别着色。
- **交互**：
  - 从左侧名单拖学生到 3D / 2D 座位；或先选学生再点座位入座 / 交换；
  - 拖动已入座学生到另一座位即交换；也可依次点击两个座位交换；
  - 锁定座位后，随机填充与交换都会保护它；随机填充只安排未入座学生到未锁定空位（不按成绩排座）；
  - 撤销 / 重做；3D 空白处拖动旋转、滚轮缩放、右键平移、重置视角；3D 斜视 / 俯视 / 2D 平面切换且数据实时同步；
  - 右侧详情支持锁定 / 解锁、移出座位、设为不可用 / 恢复。
- **WebGL 降级**：WebGL2 不可用或初始化失败时提示并自动切换到 2D 平面；编排与 2D PNG / PDF 导出可用，3D 导出禁用。
- **导出**：高清 3D PNG（2400 × 1500，隐藏选中高亮、锁定环与操作控件）；A4 横向 PDF 含 3D 快照 + 2D 座位网格 + 讲台 / 班级 / 方案 / 日期 / 未入座人数；导出前提示敏感信息；WebGL 不可用时导出 2D 网格版 PDF / PNG。

## 开发指南

环境：Windows 10/11（或用于开发调试的 Linux/macOS）、Node.js ≥ 22.12、pnpm 10。

```bash
pnpm install          # 安装依赖（lockfile 必须提交）
pnpm dev              # 启动 Electron + 渲染进程
pnpm dev:web          # 启动在线体验版开发服务器
pnpm typecheck        # TypeScript 类型检查
pnpm lint             # ESLint
pnpm test             # 单元 + 集成测试（Vitest）
pnpm build            # 编译 main / preload / renderer 到 out/
pnpm build:web        # 构建在线体验版到 dist-web/
pnpm dist             # electron-vite build + electron-builder 生成 NSIS 安装包（不发布）
```

> 说明：`electron` 45 与 `better-sqlite3-multiple-ciphers` 13 均使用预编译产物；`pnpm-workspace.yaml` 中设置了 `ignoredBuiltDependencies`，避免在无编译工具的机器上触发 `node-gyp`。如本机 `node_modules/electron/dist` 不存在，可运行 `node node_modules/electron/install.js`（或在 Windows CI 中执行该步骤）下载 Electron 运行时。

主要目录：

```text
src/
├─ main/        Electron 主进程：SQLCipher + DPAPI、IPC 白名单、导入解析、模型请求、PDF/PNG 导出、更新检查
├─ preload/     仅暴露白名单 IPC（cw:invoke）
├─ renderer/    React + Vite 界面、Three.js 3D 教室、2D 座位画布、浏览器适配器（在线体验版）
└─ shared/      类型、统计口径、导入校验、匿名化、报告内容与规则、打印模板、模型客户端（主/渲染共用）
tests/
├─ unit/        指标、导入校验、匿名化、报告规则、打印模板、核心业务
└─ integration/ SQLCipher 加密与触发器、迁移备份、模型错误分类与更新检查
```

## 构建与发布

- `electron-builder.yml`：NSIS、按用户安装（`perMachine: false`）、x64、`deleteAppDataOnUninstall: false`、`build/installer.nsh` 卸载时默认保留数据并提示路径、`publish.releaseType: draft`。`appId` / `owner` / `repo` 等为 TBD 占位。
- `.github/workflows/ci.yml`：`windows-latest` 上执行 `pnpm install --frozen-lockfile`、`typecheck`、`lint`、`test`、`build`。
- `.github/workflows/release.yml`：推送 `v*.*.*` tag 时在 `windows-latest` 构建，通过 Secrets 注入签名证书（`CSC_LINK` / `CSC_KEY_PASSWORD`，主体 TBD），生成 `ClassWorkbench-Setup-<version>.exe`、`latest.yml`、`*.blockmap`、`SHA256SUMS.txt`，创建 **draft Release**，人工在干净 Windows 10 22H2 / 11 x64 虚拟机验证后再发布。
- 发布前验证清单、升级与回滚流程见 [docs/release.md](docs/release.md)。

## 截图与演示素材

- 所有截图位于 `assets/screenshots/`，均使用虚构数据（“高一(3)班”、虚构学生姓名与成绩、虚构示例学校），不含真实学生、学校、密钥或本机用户名路径。
- 截图来自本项目实际构建（在线体验版适配器），正式 Windows 桌面版界面一致；`07-seat-export.png` 为实际导出的 3D 座位表 PNG。

## 已知限制与路线图

**MVP（P0）已实现**：首次设置、班级与学生、考试与科目、成绩导入与撤销、成绩表与统计、学情指标、数据版 / AI 版报告、模板与规则、报告 PDF、模型接入与错误分类、3D 座位编排与 PNG / PDF 导出、数据安全、设置与手动检查更新。

**明确未包含（P1 / P2，不在当前版本）**：

- 通用 AI 教学助手对话、家长沟通版、报告 DOCX 导出、批量报告 ZIP、报告历史版本对比；
- 座位约束自动编排（优先前排 / 避开组合 / 均衡分组）、按成绩自动排座（不做）、座位表 Excel 导出、学号模式；
- 应用内自动更新（当前为手动检查并跳转 GitHub Releases）、跨设备口令加密备份、定期备份界面、应用锁、更改数据目录；
- 学生名单 Excel 导入、`.xls` 导入、题目级 / 知识点诊断、OCR、语音、插件 / 工具调用、多教师协作与云同步。

**当前环境验证说明**：本仓库在 Linux 环境完成 `typecheck / lint / test / build / build:web`，并在浏览器与 Electron 开发运行中验证了三条主线、SQLCipher 加密、撤销、匿名化请求、3D / 2D 编排与 PNG 导出；Windows 10 / 11 干净虚拟机安装卸载、NSIS 构建、代码签名、5 名教师可用性测试需在 Windows 环境与用户确认 TBD 后完成（见 [docs/acceptance-report.md](docs/acceptance-report.md)）。

## 界面设计参考

界面按“小清新、清爽、低干扰”的方向重新设计，参考了 GitHub 上同类开源教育 / 教务项目的公开界面与信息架构（仅参考设计思路，未复制代码或素材）：

- [classroomio/classroomio](https://github.com/classroomio/classroomio)：浅色侧边栏、柔和薄荷绿强调色、白色卡片与细边框、克制的图标块。
- [frappe/lms](https://github.com/frappe/lms)：通透留白、轻量分隔线、浅色工作区与清晰的层级。
- [learnhouse/learnhouse](https://github.com/learnhouse/learnhouse)：友好的圆角卡片、轻盈的配色与清晰的学习内容组织。

设计原则与配色记录见 [docs/design.md](docs/design.md)。明确避免“半透明底 + 白色说明文字”等装饰性叠层：所有文字均置于实色背景之上，保证对比度与可读性。

## 许可证与版权

**TBD（待用户决定）**：当前仓库不包含 `LICENSE` 文件，`package.json` 的 `license` 为 `TBD`，未预设 MIT / Apache-2.0 / GPL 等任何许可证；版权归属（个人 / 团队 / 学校 / 公司）同样待确认。公开仓库或发布安装包前需先确认许可证与版权主体，并同步更新 README、`package.json` 与安装器。

## 隐私与安全

- 安全设计摘要、报告渠道与支持范围见 [SECURITY.md](SECURITY.md) 与 [docs/security.md](docs/security.md)。
- 隐私政策为 **TBD 占位**（[docs/privacy.md](docs/privacy.md)），正式法律文本需由用户 / 法务确认后再用于公开版本。
- 请**不要**通过公开 Issue 报告安全漏洞，也不要附带真实学生数据、成绩、数据库或 API Key；复现请使用虚构数据。

## 学生数据使用提示

请在学校授权范围内使用本工具，遵守学校数据管理制度与个人信息保护相关要求；报告与成因假设为教学辅助材料，不构成医学、心理或家庭背景诊断，最终判断由教师核实完成。导出的 PDF / PNG 为明文文件，请妥善保管；设备丢失风险请结合 Windows 锁屏与磁盘加密管理。
