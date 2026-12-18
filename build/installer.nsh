; 卸载时询问保留 / 删除本地数据；默认按钮为“否（保留）”。
!macro customUnInstall
  MessageBox MB_YESNO|MB_ICONQUESTION|MB_DEFBUTTON2 "是否同时删除 ClassWorkbench 的本地数据？$\r$\n$\r$\n选择“否”将保留数据，重新安装后可继续使用。$\r$\n数据目录：$APPDATA\ClassWorkbench" IDNO cwKeepData
  RMDir /r "$APPDATA\ClassWorkbench"
  cwKeepData:
!macroend
