import { mkdirSync, accessSync, constants, writeFileSync, unlinkSync } from 'node:fs'
import { join } from 'node:path'

export interface AppPaths {
  root: string
  configDir: string
  secretsDir: string
  templatesDir: string
  dataDir: string
  backupsDir: string
  tempDir: string
  logsDir: string
  cacheDir: string
  dbPath: string
  dbKeyPath: string
  credentialsPath: string
  appConfigPath: string
  modelsConfigPath: string
  rulesPath: string
  rulesMarkdownPath: string
  logPath: string
}

export function resolveAppPaths(root: string): AppPaths {
  const configDir = join(root, 'config')
  const secretsDir = join(root, 'secrets')
  const templatesDir = join(root, 'templates', 'custom')
  const dataDir = join(root, 'data')
  const backupsDir = join(dataDir, 'backups')
  const tempDir = join(dataDir, 'temp')
  const logsDir = join(root, 'logs')
  const cacheDir = join(root, 'cache')
  return {
    root,
    configDir,
    secretsDir,
    templatesDir,
    dataDir,
    backupsDir,
    tempDir,
    logsDir,
    cacheDir,
    dbPath: join(dataDir, 'classworkbench.db'),
    dbKeyPath: join(secretsDir, 'db.key.enc'),
    credentialsPath: join(secretsDir, 'credentials.dat'),
    appConfigPath: join(configDir, 'app.json'),
    modelsConfigPath: join(configDir, 'models.json'),
    rulesPath: join(configDir, 'rules.json'),
    rulesMarkdownPath: join(configDir, 'report_rules.md'),
    logPath: join(logsDir, 'app.log')
  }
}

export function ensureDirectories(paths: AppPaths): void {
  for (const dir of [
    paths.root,
    paths.configDir,
    paths.secretsDir,
    paths.templatesDir,
    paths.dataDir,
    paths.backupsDir,
    paths.tempDir,
    paths.logsDir,
    paths.cacheDir
  ]) {
    mkdirSync(dir, { recursive: true })
  }
}

/** 检查数据目录是否可写；不可写时抛出带路径的明确错误，不尝试提权或改权限。 */
export function assertWritable(paths: AppPaths): void {
  ensureDirectories(paths)
  accessSync(paths.root, constants.W_OK)
  const probe = join(paths.tempDir, `.write-probe-${process.pid}`)
  try {
    writeFileSync(probe, 'ok')
  } finally {
    try {
      unlinkSync(probe)
    } catch {
      /* ignore */
    }
  }
}
