# 待用户确认事项（TBD）

> 以下事项均**未代填、未默认选择**。在确认前，不创建正式 `LICENSE`，不公开仓库 / 公开 Release / 发布公开安装包，不编造版权主体、联系方式或法律承诺。

| 编号 | 事项 | 当前处理 | 确认后需同步 |
| --- | --- | --- | --- |
| TBD-01 | 许可证类型与 `LICENSE` 文件内容 | 不创建 `LICENSE`；`package.json` 的 `license` 为 `TBD`；README 写“待定（TBD）” | `LICENSE`、`package.json`、README、Release 说明 |
| TBD-02 | 版权归属（个人 / 团队 / 学校 / 公司）与年份 | 未填写；`package.json` author 为 `TBD`；`electron-builder.yml` copyright 为 `TBD` | 源码文件头（如需要）、`package.json`、安装器、README |
| TBD-03 | 正式产品名称、品牌名、Logo、应用图标、安装器展示名 | 工作名 `ClassWorkbench`；`resources/icon.ico` 为临时占位图标；`appId` 为 `com.example.classworkbench` | `electron-builder.yml`、窗口标题、README、安装器、图标资源 |
| TBD-04 | 仓库名、所属账号 / 组织、仓库可见性、最终仓库地址 | 本地工作目录 `classworkbench`；更新源工作仓库占位 `Rjokka/classworkbench`；未创建公开仓库 / 公开 Release | `electron-builder.yml` publish、更新源配置、README 链接 |
| TBD-05 | Windows 代码签名证书主体、采购渠道、费用承担 | 未配置签名；CI 预留 `CSC_LINK` / `CSC_KEY_PASSWORD` Secrets | GitHub Secrets、Release 验证、SmartScreen 说明 |
| TBD-06 | 是否开源、定价 / 商业化模式 | 未写“免费 / 开源 / 商业版”承诺 | README、Release、官网 / 文档 |
| TBD-07 | 隐私政策与用户协议法律文本 | `docs/privacy.md` 为占位提纲，不构成法律承诺 | `docs/privacy.md`、应用内“关于”入口、首次设置 |
| TBD-08 | 安全报告渠道与响应时限 | `SECURITY.md` 中联系方式为 TBD；建议启用 GitHub Private vulnerability reporting | `SECURITY.md`、仓库安全设置 |
| TBD-09 | 发布负责人、学校授权与合规确认 | 未指定 | Release 检查表、内测组织 |
| TBD-10 | 正式仓库地址与 Git 提交身份 | 当前提交使用环境提供的构建代理身份；正式身份待用户确认 | Git 提交记录（如重写）、Release 签名 |

## 未确认前的安全默认

- 不创建正式 `LICENSE`，不填具体 SPDX 许可证。
- 不公开仓库、不发布公开 Release、不把安装包上传到公开渠道。
- 不使用未授权图标 / 字体 / 图片；不伪造代码签名。
- 所有测试数据、截图、示例数据均为虚构；不提交真实学生数据、成绩表、数据库、密钥或 `.env`。
