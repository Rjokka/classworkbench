; 安装向导欢迎页：说明安装目录 / 盘符选择与未签名 SmartScreen 提示。
!macro customWelcomePage
  !define MUI_WELCOMEPAGE_TITLE "安装 ClassWorkbench 教师工作台"
  !define MUI_WELCOMEPAGE_TEXT "本向导将引导你完成 ClassWorkbench 的安装。$\r$\n$\r$\n• 安装位置：下一步可自行选择安装目录和盘符。$\r$\n• 安装范围：默认仅当前用户，无需管理员权限。$\r$\n• 卸载时会询问是否保留本地数据（默认保留）。$\r$\n$\r$\n提示：当前安装包未进行代码签名，Windows SmartScreen 可能提示“Windows 已保护你的电脑”。请确认安装包来自本项目官方 GitHub Release，然后点击“更多信息 → 仍要运行”。"
  !insertmacro MUI_PAGE_WELCOME
!macroend

; 卸载时询问保留 / 删除本地数据；默认按钮为“否（保留）”。
!macro customUnInstall
  MessageBox MB_YESNO|MB_ICONQUESTION|MB_DEFBUTTON2 "是否同时删除 ClassWorkbench 的本地数据？$\r$\n$\r$\n选择“否”将保留数据，重新安装后可继续使用。$\r$\n数据目录：$APPDATA\ClassWorkbench" IDNO cwKeepData
  RMDir /r "$APPDATA\ClassWorkbench"
  cwKeepData:
!macroend
