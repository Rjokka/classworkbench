# ClassWorkbench 安装说明（v0.6.0）

本版本提供 **Windows NSIS 安装包** 与 **Android APK**，不提供 macOS / iOS 版本。所有安装包均未使用正式代码签名证书；如系统出现安全提示，请先核对文件来源与 SHA-256 校验值。

Release 资产：

- `ClassWorkbench-Setup-0.6.0.exe`：Windows x64 NSIS 安装包（assisted 模式，未签名）
- `ClassWorkbench-0.6.0-android-debug.apk`：Android 调试签名 APK
- `SHA256SUMS.txt`：上述文件的 SHA-256 校验值

校验示例：

- Windows PowerShell：`Get-FileHash .\ClassWorkbench-Setup-0.6.0.exe -Algorithm SHA256`
- Linux / macOS：`sha256sum -c SHA256SUMS.txt`

---

## Windows 安装流程

适用系统：Windows 10 22H2 / Windows 11 x64（标准用户即可，无需管理员权限）。

1. 从 GitHub Release 下载 `ClassWorkbench-Setup-0.6.0.exe`，建议先用 `SHA256SUMS.txt` 校验。
2. 双击运行安装包。
   - **SmartScreen 提示**：安装包未进行代码签名，Windows 可能弹出“Windows 已保护你的电脑”。请确认文件来自本项目官方 GitHub Release 后，点击 **“更多信息” → “仍要运行”**。
   - 如果单位电脑由组织策略禁止运行未签名程序，需要由管理员放行；本项目不会伪造签名或绕过系统策略。
3. 安装向导步骤：
   - 欢迎页：说明安装目录选择与未签名提示。
   - 安装范围：默认 **仅当前用户**（无需管理员权限）；如选择为所有用户安装，会请求管理员权限。
   - 安装目录：可点击“浏览”自行选择目录与盘符（例如 `D:\Programs\ClassWorkbench`）；默认安装在 `%LOCALAPPDATA%\Programs\ClassWorkbench`。
   - 安装完成：可勾选立即启动 ClassWorkbench。
4. 首次启动会展示项目介绍；可关闭或选择“不再显示”，之后可从左下角“使用帮助”再次打开。
5. 本地数据位于 `%APPDATA%\ClassWorkbench\`；卸载时会询问是否同时删除本地数据，默认保留。

说明：安装包未签名，SmartScreen 提示属于正常现象；后续如配置正式代码签名证书（`CSC_LINK` / `CSC_KEY_PASSWORD`）可消除该提示。安装包采用最大压缩并只保留中文/英文 Electron 语言包以减小体积。

---

## Android 安装流程

适用系统：Android 6.0（API 23）及以上，推荐 Android 10 及以上；需要系统 WebView 支持现代 JavaScript / WebAssembly。

安装包为 Capacitor 壳包现有网页版，使用 **debug 签名**，可直接安装：

1. 从 GitHub Release 下载 `ClassWorkbench-0.6.0-android-debug.apk`。
2. 在手机上允许安装未知来源应用：
   - Android 8.0+：打开系统设置 → 应用 → 特殊应用权限 → 安装未知应用，允许你使用的文件管理器或浏览器安装 APK。
   - 部分厂商系统（小米 / 华为 / OPPO / vivo 等）可能还需要在安全中心或“纯净模式”中临时允许安装。
3. 点击 APK 文件安装；如系统提示“Play Protect 未知开发者”或“未通过验证”，确认文件来源后选择“仍要安装”。
4. 安装完成后从桌面图标启动 ClassWorkbench。

功能与限制：

- 网页版适配器自动接管存储：数据保存在应用 WebView 的 `localStorage`，**未使用 SQLCipher / DPAPI 原生加密**；请勿在安卓版录入真实学生名单或成绩，仅用于演示 / 试用。
- 图片花名册 OCR 在手机本机使用随 APK 打包的 Tesseract 中文模型处理，不上传云端；首次识别会加载本地模型。
- 依赖 Electron 原生能力的部分（SQLCipher、DPAPI、系统保存/打印对话框等）在安卓不可用；PDF / 图片导出依赖 WebView 的打印或下载能力，以设备实际表现为准。
- 已提供手机窄屏响应式布局；不提供 macOS / iOS 版本。
- APK 使用 debug 签名，签名密钥不进入仓库；如后续需要正式分发，应配置独立的 release 签名密钥并通过 GitHub Secrets 注入。

---

## 构建方式

- Windows 安装包：`.github/workflows/package.yml` 在 `windows-latest` 上执行 `pnpm install --frozen-lockfile --ignore-scripts`、`pnpm dist`，生成 `release/ClassWorkbench-Setup-<version>.exe` 并上传产物。
- Android APK：同一工作流在 `ubuntu-latest` 上构建 `pnpm build:web`、`pnpm exec cap sync android`，使用 JDK 21 与 Android SDK 35 执行 `./gradlew assembleDebug`，生成并上传 `ClassWorkbench-<version>-android-debug.apk`。
- 本地 Linux 环境缺少 Wine / NSIS / Java / Android SDK 时，可直接使用上述 GitHub Actions 工作流构建并下载产物；本地已有工具链时也可执行 `pnpm dist` 与 `cd android && ./gradlew assembleDebug`。
- 签名密钥、证书、密码均不提交仓库；Windows 代码签名通过 GitHub Secrets `CSC_LINK` / `CSC_KEY_PASSWORD` 注入。
