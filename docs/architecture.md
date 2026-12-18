# 架构说明 · ClassWorkbench v0.4

## 1. 总体形态

- **目标产品**：Windows 桌面应用（Electron，当前稳定版），单主窗口，`contextIsolation: true`、`sandbox: true`、`nodeIntegration: false`。
- **共享核心**：`src/shared/` 中的纯 TypeScript 逻辑同时被主进程与浏览器适配器使用，保证桌面端与在线体验版在统计口径、导入校验、匿名化、报告规则上完全一致。
- **在线体验版（仅演示）**：`src/renderer/webApi.ts` 使用 `localStorage` 实现同一套 `WorkbenchApi` 接口，用于浏览器预览与走查；不是正式交付形态，不包含 SQLCipher / DPAPI 加密。

```text
Electron 主进程 (src/main)
├─ 生命周期 / 单实例 / 窗口 / 导航与打开外部链接限制
├─ crypto/keyStore.ts   safeStorage(DPAPI) 保护数据库密钥与 API Key
├─ db/database.ts       SQLCipher 连接、schema、完整性检查、迁移前备份、快照读写、配置镜像
├─ services/import       xlsx / csv / 粘贴解析（共享 importParser）
├─ services/export       报告 PDF、座位表 PDF、PNG 落盘（printToPDF + 系统保存对话框）
├─ 模型请求             共享 modelClient（OpenAI 兼容 / Ollama），AbortController 取消
└─ IPC (cw:invoke)      方法名白名单 + 参数校验；preload 仅暴露 invoke

共享核心 (src/shared)
├─ core.ts               WorkbenchCore：所有业务操作与状态变更
├─ metrics.ts            统计与学情指标（严格按 D-01–D-16 与产品口径）
├─ importValidation.ts   列映射、分数格解析、逐行校验
├─ anonymizer.ts         云端匿名化与还原、残留校验
├─ reportContent.ts      数据版内容、规则快照、AI 提示词、JSON 解析与禁用表述检查
├─ modelClient.ts        OpenAI 兼容 / Ollama 请求、错误分类、测试连接、更新检查
├─ seating.ts            座位布局、锁定、交换、随机填充、校验
├─ printTemplates.ts     报告 A4 纵向打印页、座位表 A4 横向打印页
└─ sampleData.ts         虚构示例数据（30 名学生 + 1 名新学生，3 次考试）

渲染进程 (src/renderer)
├─ React + Vite；AppProvider 管理状态、Toast、Modal、Confirm
├─ pages/               Onboarding、Home、Grades（成绩表 / 导入 / 名单 / 记录）、Reports、Seating、Settings
├─ three/ClassroomScene Three.js 低多边形教室、OrbitControls、Raycaster 拖拽/交换、离屏导出
├─ lib/seat2d.ts        2D 座位画布（降级导出与 PNG）
└─ webApi.ts            浏览器适配器（在线体验版）
```

## 2. 数据持久化策略

- 主进程在内存中持有 `WorkbenchState`（由 `WorkbenchCore` 管理），每次变更后调用 `WorkbenchDatabase.saveState`，在**单个 SQLite 事务**中重写业务表并同步配置镜像文件。当前 MVP 数据规模（≤ 数百学生 / 数千成绩）下性能足够，且保证主进程与渲染进程看到同一份状态。
- 数据库启用外键、WAL、`integrity_check`；`scores` 表带 `CHECK` 约束与触发器兜底；`seats` 带不可用座位约束与同一学生唯一索引；`seating_plans` 带每班至多一个当前方案的部分唯一索引。
- `PRAGMA user_version` 记录 schema 版本；低于当前版本时先 `wal_checkpoint`、关闭数据库、复制加密文件到 `data/backups/classworkbench-pre-migration-v<old>-<time>.db`，再重新打开并执行迁移。

## 3. 进程边界与安全

- 渲染进程只负责界面，不直接访问文件系统、数据库或密钥。
- `preload` 仅暴露 `window.classworkbench.invoke(method, ...args)`；主进程维护 `buildHandlers()` 白名单，未知方法直接拒绝，并对参数做类型 / 大小校验。
- 文件导入由渲染进程读取文件字节（`ArrayBuffer`）传给主进程解析（上限 20 MB），解析在内存中完成，不复制原始文件到应用目录。
- 模型请求在主进程完成（桌面端）；API Key 由 `FileKeyStore` 使用 DPAPI 加密保存；匿名化与还原只在主进程内存中进行，映射表不落盘、不写日志。
- 导出由系统保存对话框选择路径；报告 PDF / 座位表 PDF 通过隐藏 `BrowserWindow` 加载临时打印页并调用 `webContents.printToPDF`，完成后清理临时文件。

## 4. 3D 座位与 2D 降级

- `ClassroomScene` 使用 Three.js 程序化生成教室（地板、前墙与黑板、讲台、课桌、椅子、抽象学生模型、Sprite 姓名牌），不加载外部模型与贴图。
- 交互：`OrbitControls` 控制视角；`Raycaster` 命中座位进行点击选择、拖拽交换、名单 HTML5 拖拽入座；2D 平面使用同一份 `seats` 状态实时同步。
- 姓名牌用 Canvas 生成纹理并按学生缓存；导出时隐藏选中环、锁定环与拖拽提示，临时切换 2400 × 1500 渲染尺寸输出 PNG。
- 启动时检测 WebGL2；不可用或初始化失败时提示并切换到 2D 平面，3D 导出禁用，2D PNG / PDF 仍可用。

## 5. 错误与边界

- 模型错误按 401/403、404、429、超时、5xx、网络、Ollama 未启动、Ollama 无模型分类为中文提示与下一步；不自动切换模型。
- AI 输出解析失败、缺少目标分节或命中禁用表述时中止应用，保留原内容与草稿。
- 数据不完整（缺考 / 免考 / 未录入）在报告顶部标注；不参与统计与总分排名，不计算总分趋势，AI 不对缺失科目推断。
- 加密不可用、密钥解密失败、数据库损坏或目录不可写时阻止进入并给出原因与重试 / 退出；不自动提权、不改权限、不降级明文。
