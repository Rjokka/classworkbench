# ClassWorkbench v0.6.0

面向教师的本地优先工作台：成绩导入、学情报告、座位编排。本版本提供 **Windows 安装包** 与 **Android APK**，不提供 macOS / iOS 版本。

## 发布资产

- `ClassWorkbench-Setup-0.6.0.exe`：Windows 10 22H2 / 11 x64 NSIS 安装包（assisted 模式，可选择安装目录与盘符，未签名）
- `ClassWorkbench-0.6.0-android-debug.apk`：Android debug 签名 APK（可直接安装）
- `SHA256SUMS.txt`：上述文件的 SHA-256 校验值

## Windows 安装说明

1. 下载 `ClassWorkbench-Setup-0.6.0.exe`，建议先按 `SHA256SUMS.txt` 校验文件。
2. 双击运行。安装包**未进行代码签名**，Windows SmartScreen 可能提示“Windows 已保护你的电脑”；确认文件来自本仓库官方 Release 后，点击 **“更多信息 → 仍要运行”**。如单位策略禁止运行未签名程序，需由管理员放行。
3. 安装向导支持选择安装范围（默认仅当前用户，无需管理员权限）和安装目录 / 盘符（例如 `D:\Programs\ClassWorkbench`）。
4. 默认数据目录为 `%APPDATA%\ClassWorkbench\`；卸载时会询问是否保留本地数据，默认保留。
5. 完整步骤见仓库 [docs/install.md](docs/install.md)。

## Android 安装说明

1. 下载 `ClassWorkbench-0.6.0-android-debug.apk`。
2. 允许安装未知来源应用：Android 8.0+ 在“设置 → 应用 → 特殊应用权限 → 安装未知应用”中允许浏览器或文件管理器；部分厂商系统还需在安全中心允许外部来源安装。
3. 点击 APK 安装；若 Play Protect 提示未知开发者，确认来源后选择“仍要安装”。
4. 安卓版使用 Capacitor 壳包现有网页版，数据保存在 WebView `localStorage`，**未使用 SQLCipher / DPAPI 原生加密**；请勿录入真实学生名单或成绩，仅用于演示 / 试用。Electron 原生能力在安卓不可用，PDF / 图片导出等以设备 WebView 实际表现为准。
5. APK 使用 debug 签名，签名密钥不进入仓库；正式分发前应配置独立 release 签名密钥并通过 Secrets 注入。
6. 完整步骤见仓库 [docs/install.md](docs/install.md)。

## 版本内容

- 正式矢量 Logo（蓝色圆角方块 + 打开书本），接入品牌区、favicon、README 与桌面 / 安卓图标
- Anime.js v4 Timeline / ScrollObserver 动效体系
- 座位编排：点击选中交换、2D / 俯视 / 3D 通用、右键取消选中、一键随机分配、爱讲话学生尽量分开
- 学生名单：手动新增、花名册文件导入（xlsx / csv）、本地 Tesseract 中文模型图片导入
- UI 重绘、首次加载介绍与使用帮助入口、数据库 schema v2 自动迁移
