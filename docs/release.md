# 构建与发布流程 · ClassWorkbench

> 适用基线：开发任务书 §8 / §10、`github-upload-checklist.md`。**品牌名、图标、签名证书主体等 TBD 未确认前，不执行公开 Release 动作；许可证（MIT）与仓库可见性（public）已确认。**

## 1. 发布前条件

- [x] 许可证与版权已确认（MIT，Copyright (c) 2026 Rjokka）、仓库可见性已确认（public）。
- [ ] 其余 TBD 已由用户确认：正式产品名 / 图标、代码签名证书主体与采购渠道、定价 / 商业化模式、隐私政策法律文本、发布负责人与学校授权。
- [ ] `main` 分支 CI 通过：`pnpm install --frozen-lockfile`、`pnpm typecheck`、`pnpm lint`、`pnpm test`、`pnpm build`。
- [ ] 版本号按 SemVer 更新，`package.json`、`CHANGELOG.md`、tag、Release 标题与安装包版本一致。
- [ ] Windows 代码签名证书已配置到 GitHub Secrets：`CSC_LINK`、`CSC_KEY_PASSWORD`；证书与密码未进入仓库。
- [ ] 已在干净 Windows 10 22H2 与 Windows 11 x64 虚拟机完成候选包验证。

## 2. 本地构建

```bash
pnpm install --ignore-scripts
node node_modules/electron/install.js
pnpm typecheck
pnpm lint
pnpm test
pnpm build
pnpm build:web        # 可选：在线体验版构建到 dist-web/
pnpm dist             # Windows 上生成 NSIS 安装包到 release/（不发布）
pnpm exec cap sync android
cd android && ./gradlew assembleDebug   # 需 JDK 21 + Android SDK 35
```

> 在 Linux / macOS 上交叉构建 Windows NSIS 安装包通常需要 Wine，推荐使用 Windows 本机或 GitHub Actions `windows-latest`；Android 推荐使用 GitHub Actions `ubuntu-latest`（JDK 21 + Android SDK 35）。`electron` 运行时若未随依赖安装，可执行 `node node_modules/electron/install.js`。安装包与安卓安装步骤、SmartScreen / 未知来源提示见 [docs/install.md](docs/install.md)。

## 3. 版本号与打 tag

```bash
pnpm version X.Y.Z --no-git-tag-version
# 更新 CHANGELOG.md 与 Release Notes
git add package.json pnpm-lock.yaml CHANGELOG.md
git commit -m "chore(release): vX.Y.Z"
git push origin main
git tag -a vX.Y.Z -m "ClassWorkbench vX.Y.Z"
git push origin vX.Y.Z
```

不复用已发布 tag、不移动已发布 tag、不在发布后修改已发布资产；有问题发布新补丁版本。

## 4. CI 与草稿 Release

- `.github/workflows/ci.yml`：`push` / `pull_request` 到 `main`，`windows-latest`，`contents: read`，执行 `pnpm install --frozen-lockfile --ignore-scripts`、类型检查、Lint、测试、构建。
- `.github/workflows/package.yml`：`push` 到 `main` 或手动触发，分别构建 Windows NSIS 安装包（`windows-latest`）与 Android debug APK（`ubuntu-latest`），上传 `windows-installer` 与 `android-debug-apk` 产物，供验证与发布下载。
- `.github/workflows/release.yml`：`v*.*.*` tag 触发，构建 Windows NSIS 与 Android debug APK，生成 `SHA256SUMS.txt`，创建 **draft Release** 并上传：
  - `ClassWorkbench-Setup-X.Y.Z.exe`
  - `ClassWorkbench-X.Y.Z-android-debug.apk`
  - `SHA256SUMS.txt`
  - Release Notes
- 安装说明与未签名 SmartScreen / Android 未知来源提示见 [docs/install.md](install.md)。
- `latest.yml`、`.blockmap` 仅作为 Release 资产，不提交到 Git 仓库。
- 客户端不内置 GitHub Token、签名密钥或证书密码。

## 5. 下载草稿产物并在干净虚拟机验证

1. 校验 SHA-256：
   - PowerShell：`Get-FileHash .\ClassWorkbench-Setup-X.Y.Z.exe -Algorithm SHA256`，与 `SHA256SUMS.txt` 比对。
2. Windows 10 22H2 标准用户（无管理员权限）安装并启动；不修改 PATH / 环境变量 / 文件关联 / 服务 / 计划任务。
3. Windows 11 x64 标准用户安装并启动；检查 SmartScreen / 签名状态。
4. 核心流程：首次设置 → 建班 → 导入（xlsx / csv / 粘贴）→ 撤销 → 数据版 / AI 版报告 → PDF → 3D 座位 → PNG / PDF。
5. 安全验证：数据目录 `%APPDATA%\ClassWorkbench\`、数据库文件非明文 SQLite、DPAPI 不可用时阻止进入、日志无学生信息、云端匿名化请求不含真实姓名、无遥测。
6. 升级验证：安装上一版本 → 覆盖安装新版本 → 加密数据库、报告、座位方案完整可用；`data/backups/` 存在迁移前备份。
7. 卸载验证：询问保留 / 删除数据，默认保留并提示路径；不残留安装目录外文件。
8. 将验证结果记录到 PR / Release 检查表。

## 6. 发布与发布后

- 在 GitHub Release 草稿页确认标题、版本、Release Notes、资产、签名文件后手动 **Publish release**。
- 发布后从公开页面下载一次安装包，确认校验和一致；在应用“设置 → 关于与更新 → 检查更新”中确认能看到新版本与 Release 链接。
- 保留上一版本安装包与校验文件，便于手动回退；不删除旧 Release / tag，除非用户明确要求。
- 严重问题：将问题版本标记为 pre-release 或撤下下载，发布修复版本并记录；不覆盖已发布 tag。
- 回滚：electron-updater 不自动回滚（P1 接入时）；严重问题时下架问题版本并发布修复版本；数据库迁移前自动备份。

## 7. 分支保护与仓库设置（公开前）

- 保护 `main`：禁止直接 push / 要求 PR、要求 CI `verify` 通过、要求解决 Review 讨论、合并后删除分支、禁止 force push 与删除 `main`。
- 保护版本 tag `v*.*.*`：限制创建 / 更新权限给发布负责人。
- 启用 Dependabot alerts、Secret scanning / push protection、Private vulnerability reporting。
- Actions 默认权限只读，仅 release 作业按需 `contents: write`。
