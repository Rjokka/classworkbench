# 安全与隐私设计 · ClassWorkbench

> 对应已确认决策 D-07、D-10、D-11、D-12、D-16 与开发任务书第 3 / 6 章。隐私政策正式法律文本为 TBD，见 [privacy.md](privacy.md)。

## 1. 威胁模型与边界

学生成绩、姓名、学号、座位与教师观察属于敏感个人信息。本应用按“最小化采集、本地优先、加密存储、默认匿名、教师可控”设计：

- 仅采集：学号、姓名、可选性别、科目成绩、考试信息、座位安排、教师备注。
- 不采集：身份证号、电话、住址、家庭情况、健康 / 心理信息。
- 不修改系统边界：不修改 `PATH`、环境变量、文件关联、服务、计划任务；运行期不写注册表；不读取其他应用目录或环境变量中的 API Key。
- 默认无遥测；除用户主动发起的模型请求与更新检查外无出站连接。
- 不绕过任何模型服务商或学校系统的安全策略 / 内容策略。

## 2. 静态加密与密钥

- 数据库：SQLCipher 页级加密（`better-sqlite3-multiple-ciphers`，`PRAGMA key = "x'<256-bit hex>'"`）。
- 密钥：启动时随机生成 256 位密钥，使用 Electron `safeStorage`（Windows 下为 DPAPI，与当前 Windows 账户绑定）加密后保存为 `secrets/db.key.enc`。
- 凭据：模型 API Key 保存在 `secrets/credentials.dat`（DPAPI 加密 JSON 映射，`modelId -> apiKey`），不写 `models.json`、不返回渲染进程、不写日志。
- 失败处理：
  - DPAPI / safeStorage 不可用 → 阻止进入并提示，**不降级明文**；
  - 密钥解密失败或格式异常 → 提示可能原因与备份路径，不自动重建空库、不删除原文件；
  - 数据库无法解密或完整性检查失败 → 提示从加密备份恢复，不覆盖原文件。
- 非 Windows 开发环境（仅未打包时）允许使用本地权限受限的开发保护器 `secrets/dev.key`，便于 Linux 开发调试；Windows 生产构建不会启用该路径。
- 迁移：schema 版本低于当前版本时，先 `wal_checkpoint(TRUNCATE)`、关闭连接、复制加密数据库到 `data/backups/classworkbench-pre-migration-v<old>-<timestamp>.db`，再执行迁移。

## 3. 进程隔离与 IPC

- `BrowserWindow`：`contextIsolation: true`、`sandbox: true`、`nodeIntegration: false`、`webSecurity: true`。
- 禁止渲染进程任意导航与弹窗：`will-navigate` 阻止非应用地址；`setWindowOpenHandler` 仅允许用系统浏览器打开 `http/https` 链接。
- `preload` 仅暴露 `window.classworkbench.invoke(method, ...args)` → `ipcRenderer.invoke('cw:invoke', method, args)`。
- 主进程按**方法名白名单**分发（`buildHandlers()`），未知方法拒绝；对参数做对象 / 字符串 / 数组 / 字节数组类型与大小校验（导入文件上限 20 MB）。
- 文件读写、导出路径选择、模型请求、数据库与密钥均在主进程完成；渲染进程不能直接读磁盘或拿到密钥。

## 4. 云端匿名化

- 触发：`prepareAIRequest(reportId, modelId, anonymize=true)` 在构造模型请求前对每条消息文本执行匿名化。
- 替换规则：
  - 本班学生姓名 → `S01`、`S02`…（按学号排序，长姓名优先替换）；
  - 学号 → `N01`…（仅在“学号 01 / 编号：01 / 01号”等上下文替换，避免误伤日期与分数）；
  - 班级名 → `班级A`；学校名 → `学校A`；
  - 教师备注中的本班学生姓名同样替换。
- 校验：替换后检查是否残留真实姓名、班级 / 学校名、学号上下文；若残留则抛出 `AnonymizationError` 并**中止请求**，绝不发送真实数据。
- 还原：模型返回后先解析 JSON，再在本地按内存映射还原代号；映射表仅存在于本次请求内存中，不写日志、不写数据库。
- 默认策略：云端模型默认开启匿名化；在设置中关闭需勾选风险确认并保存；在单次生成弹窗中关闭需完成二次确认，且仅对本次请求生效。本地 Ollama 也默认使用代号构造请求。
- 不自动回退：本地 Ollama 失败不会自动改用云端，云端失败也不会自动改用本地；切换模型必须由用户显式操作。

## 5. 导入、导出与临时文件

- 导入：渲染进程读取文件字节后传给主进程在内存解析；原始文件不复制到应用目录、不长期保留；仅记录文件名、映射摘要、批次统计与加密库内撤销快照。
- 导出：PDF / PNG 通过系统保存对话框由教师选择位置；导出前界面提示包含学生姓名；文件名不含学生姓名；应用不保留副本、不自动上传。
- 打印页：写入 `data/temp/` 临时 HTML，隐藏窗口调用 `webContents.printToPDF` 后立即删除；临时目录在“清理缓存”时清理。
- 打印页 HTML 对所有文本做 `escapeHtml` 转义；报告 Markdown 不直接渲染为未消毒 HTML。

## 6. 日志与诊断

- `logs/app.log` 仅记录时间、级别、模块、错误码与数量（如导入行数、批次 ID 前缀、匿名化开关）。
- 不记录：学生姓名、学号、分数、报告正文、教师备注、请求体、API Key、数据库密钥。
- 日志超过 1 MB 轮转；默认无遥测；无诊断包上传。

## 7. 数据导出物与设备边界

- 导出 PDF / PNG 为明文文件，由教师自行妥善保管；设备丢失风险需结合 Windows 锁屏与磁盘加密管理。
- 应用不要求管理员权限；数据目录位于当前用户 `%APPDATA%\ClassWorkbench`。
- 卸载询问“保留数据 / 同时删除数据”，默认保留并提示路径；`清空全部数据` 需输入“清空”确认，不可恢复。

## 8. 自动化测试覆盖

- `tests/integration/database.test.ts`：SQLCipher 加密文件头、错误密钥 / 无密钥无法读取、触发器与唯一索引约束、迁移前加密备份、配置镜像不含 API Key 与学生数据。
- `tests/unit/anonymizer.test.ts`、`tests/unit/core.test.ts`：姓名 / 学号 / 班级 / 学校名替换与还原、日期与分数不被误替换、请求文本不含真实信息、禁用表述拒绝应用。
- `tests/integration/modelClient.test.ts`：401/403、404、429、5xx、网络失败、Ollama 未启动 / 无模型的中文错误分类。
