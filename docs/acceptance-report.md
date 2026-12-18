# 验收自测报告 · ClassWorkbench v0.4

> 环境说明：本仓库在当前 Linux 云环境中完成开发与自测，使用 Node 22、pnpm 10、Chromium（SwiftShader WebGL2）与 Electron 45（Linux 开发运行）。**Windows 10 22H2 / 11 x64 干净虚拟机安装卸载、NSIS 构建、代码签名、5 名教师可用性测试**需在 Windows 环境与 TBD 确认后完成，下表如实标注状态。

| 编号 | 验收项 | 当前状态 | 自测证据 / 说明 |
| --- | --- | --- | --- |
| AC-01 | 安装与卸载 | 部分完成（待 Windows 验证） | `electron-builder.yml` 配置 NSIS、`perMachine: false`、`deleteAppDataOnUninstall: false`；`build/installer.nsh` 卸载默认保留数据并显示路径。未在 Windows 干净虚拟机实际安装卸载（需 Windows runner + 签名 TBD）。 |
| AC-02 | 首次设置与数据边界 | 通过（逻辑与界面） | 三步设置（数据与安全 / 创建班级 / 模型可跳过）；展示数据目录与加密状态；目录不可写、DPAPI 不可用、密钥解密失败均阻止进入，不降级明文；不写注册表、不读环境变量密钥。Linux 开发环境验证了 Electron 启动与数据目录创建。 |
| AC-03 | 班级与学生 | 通过 | 建班 / 编辑 / 归档 / 恢复 / 删除；学号班内唯一；手动增改停用；导入自动建学生；不采集无关敏感字段。`tests/unit/core.test.ts` 覆盖。 |
| AC-04 | 考试与科目 | 通过 | 创建 / 编辑考试，配置科目与满分；降低满分低于已有成绩时阻止并提示；按日期排序。`tests/unit/core.test.ts` 覆盖。 |
| AC-05 | 成绩导入 | 通过 | `.xlsx` / `.csv` / 粘贴解析（`tests/unit/importParser.test.ts`）；列映射、忽略列、缺考 / 免考 / 未录入、越界 / 非数字 / 重复学号 / 姓名冲突、新学生确认、单事务写入、错误行显式忽略（`tests/unit/importValidation.test.ts`、`tests/unit/core.test.ts`）。浏览器与 Electron 实测粘贴导入与结果页。 |
| AC-06 | 导入撤销 | 通过 | 恢复被覆盖成绩、移除本批新建且无其他数据学生、保留已有报告学生、批次 `undone`、仅最近一次可撤销。`tests/unit/core.test.ts` 覆盖；浏览器实测撤销确认。 |
| AC-07 | 成绩表与统计 | 通过 | 可查看、排序、单格修正；平均 / 最高 / 最低 / 及格率 / 优秀率 / 得分率与独立计算误差 < 0.01；缺考 / 免考 / 未录入不计入分母；不完整总分不参与排名。`tests/unit/metrics.test.ts` 覆盖。 |
| AC-08 | 学情指标 | 通过 | 总分得分率、各科得分率、班级平均差、位次 / 百分位、趋势、相对优势 / 薄弱；无历史显示“暂无对比”；缺科不做趋势推断；科目不一致仅比较共同科目并注明。`tests/unit/metrics.test.ts` 覆盖。 |
| AC-09 | 数据版报告 | 通过 | 无模型可批量生成；含指标、学科表现、完整性、教师备注区；草稿状态、可编辑、保存、确认锁定。`tests/unit/reportContent.test.ts`、`tests/unit/core.test.ts` 与浏览器实测。 |
| AC-10 | AI 版报告 | 通过（mock 服务验证） | 使用本地 mock OpenAI 兼容服务验证叙述与 2 条假设、AI 标识与依据、免责声明；禁用表述命中时拒绝应用并保留原内容；单节重写、删除假设 / 建议、批量生成取消与失败重试逻辑已实现；未自动切换模型。 |
| AC-11 | 云端匿名化 | 通过 | 浏览器实测抓取发送请求不含真实姓名 / 学号 / 班级名，教师备注中的姓名被替换；本地还原姓名；关闭匿名化需二次确认；残留校验失败中止请求。`tests/unit/anonymizer.test.ts`、`tests/unit/core.test.ts` 覆盖。 |
| AC-12 | 模板与规则 | 通过 | 两套内置模板；规则可编辑、启停、恢复默认；写入 `rules.json` / `report_rules.md`；修改只影响下一次生成，历史报告快照不变。`tests/unit/reportContent.test.ts`、`tests/integration/database.test.ts` 与浏览器实测。 |
| AC-13 | 报告导出 | 部分完成 | 打印页 HTML 已通过 `tests/unit/printTemplates.test.ts` 验证（A4 纵向、状态、AI 标识、依据、转义、文件名不含学生姓名）；浏览器使用打印窗口另存 PDF；Electron `printToPDF` 代码路径已实现，未在 Windows 实机验证中文分页。 |
| AC-14 | 3D 座位编排 | 通过（Linux/Chromium 与 Electron 降级） | 多方案新建 / 复制 / 重命名 / 删除 / 当前；排 / 列 / 过道 / 不可用 / 讲台；3D 拖拽 / 点击交换、随机填充、锁定、撤销 / 重做、3D / 俯视 / 2D 同步；WebGL2 不可用时自动降级 2D。浏览器实测 3D 画布、2D 交换 / 锁定 / 随机 / 撤销重做；Electron 在 `--disable-gpu` 下验证 2D 降级。50 座帧率未在集成显卡 Windows 实机记录。 |
| AC-15 | 座位导出 | 通过（PNG 实测；PDF 打印页测试） | 浏览器实测导出 2400×1500 3D PNG（无选中高亮与锁定环，姓名清晰，见 `assets/screenshots/07-seat-export.png`）；A4 横向 PDF 打印页含 3D 快照 / 2D 网格 / 讲台 / 班级 / 方案 / 日期 / 未入座人数（`tests/unit/printTemplates.test.ts`）；2D 降级可导出 2D PNG / PDF。Windows 实机 PDF 分页待验证。 |
| AC-16 | 静态加密与密钥 | 通过（Linux SQLCipher 集成测试） | 数据库文件头非明文 SQLite；无密钥 / 错误密钥无法读取；触发器与唯一索引约束；迁移前加密备份；日志脱敏；配置镜像不含 API Key；默认无遥测。DPAPI 在 Windows 实机待验证（Linux 开发使用本地保护器）。 |
| AC-17 | 模型错误处理 | 通过 | 401/403、404、429、5xx、网络、Ollama 未启动 / 无模型均有中文提示与下一步；保留原内容；不自动切换模型。`tests/integration/modelClient.test.ts` 覆盖。 |
| AC-18 | 发布与升级 | 部分完成（待 Windows 与 TBD） | 手动检查更新调用 GitHub Releases 最新版本接口并跳转 Release，未配置仓库时明确提示 TBD；CI / Release 工作流与校验文件生成脚本已准备；Windows 安装包、签名、升级后数据完整性待 Windows 环境验证。 |
| AC-19 | 可用性 | 待执行 | 需 5 名目标教师实测；界面已按“小清新”方向优化并通过浏览器走查。 |

## 自动化验证记录

- `pnpm typecheck`：通过
- `pnpm lint`：通过
- `pnpm test`：9 个测试文件、53 个用例全部通过（指标、导入校验 / 解析、匿名化、报告规则、打印模板、核心业务、SQLCipher 数据库、模型错误分类与更新检查）
- `pnpm build`：Electron main / preload / renderer 构建通过
- `pnpm build:web`：在线体验版构建通过
- 浏览器端到端走查（Chromium + SwiftShader）：示例数据 → 导入校验 / 导入 / 撤销 / 再导入 → 数据版报告 → 编辑 / 保存 / 确认锁定 / 解锁 → 配置 mock 云端模型 → 匿名化预览 → AI 生成（校验发送内容无真实姓名、还原姓名）→ 批量生成 31 份数据版 → 3D 画布 → 2D 交换 / 随机填充 / 锁定 / 撤销重做 → 导出 3D PNG
- Electron 开发运行：首次设置 → 建班 → 建考试 → 粘贴导入 → 报告生成 → 座位页（无 GPU 时降级 2D）
