import { appendFileSync, existsSync, renameSync, statSync } from 'node:fs'

const MAX_LOG_SIZE = 1024 * 1024

/** 脱敏日志：只记录时间、级别、模块、消息与错误码；调用方不得传入学生姓名、学号、分数、备注或密钥。 */
export class SanitizedLogger {
  private logPath: string

  constructor(logPath: string) {
    this.logPath = logPath
  }

  private rotateIfNeeded(): void {
    try {
      if (existsSync(this.logPath) && statSync(this.logPath).size > MAX_LOG_SIZE) {
        renameSync(this.logPath, `${this.logPath}.1`)
      }
    } catch {
      /* ignore */
    }
  }

  private write(level: string, module: string, message: string, code?: string): void {
    this.rotateIfNeeded()
    const line = `[${new Date().toISOString()}] [${level}] [${module}] ${message}${code ? ` code=${code}` : ''}\n`
    try {
      appendFileSync(this.logPath, line, 'utf8')
    } catch {
      /* 日志写入失败不应阻塞主流程 */
    }
  }

  info(module: string, message: string): void {
    this.write('INFO', module, message)
  }

  warn(module: string, message: string, code?: string): void {
    this.write('WARN', module, message, code)
  }

  error(module: string, message: string, code?: string): void {
    this.write('ERROR', module, message, code)
  }
}

/** 对渲染进程传来的日志消息做保守截断，避免误写敏感长文本。 */
export function sanitizeLogMessage(message: string): string {
  return String(message ?? '')
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '[email]')
    .replace(/sk-[A-Za-z0-9_-]{8,}/g, '[key]')
    .replace(/gh[pousr]_[A-Za-z0-9]{8,}/g, '[token]')
    .slice(0, 200)
}
