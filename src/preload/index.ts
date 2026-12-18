import { contextBridge, ipcRenderer } from 'electron'

/**
 * 仅暴露白名单 IPC 入口：渲染进程不能直接访问文件系统、数据库或密钥。
 * 主进程按方法名白名单校验并执行具体操作。
 */
contextBridge.exposeInMainWorld('classworkbench', {
  mode: 'electron',
  invoke: (method: string, ...args: unknown[]) => ipcRenderer.invoke('cw:invoke', method, args)
})
