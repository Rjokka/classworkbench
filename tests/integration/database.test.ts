import { afterEach, describe, expect, it } from 'vitest'
import Database from 'better-sqlite3-multiple-ciphers'
import { randomBytes } from 'node:crypto'
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { WorkbenchDatabase } from '../../src/main/db/database'
import { assertWritable, resolveAppPaths } from '../../src/main/paths'
import { buildSampleState } from '../../src/shared/sampleData'

const tempDirs: string[] = []

function makePaths() {
  const dir = mkdtempSync(join(tmpdir(), 'classworkbench-test-'))
  tempDirs.push(dir)
  const paths = resolveAppPaths(dir)
  assertWritable(paths)
  return paths
}

afterEach(() => {
  while (tempDirs.length) {
    const dir = tempDirs.pop()!
    rmSync(dir, { recursive: true, force: true })
  }
})

describe('SQLCipher 数据库与配置镜像（AC-16 / AC-12）', () => {
  it('数据库文件经页级加密，普通 SQLite 工具或错误密钥无法读取', () => {
    const paths = makePaths()
    const key = randomBytes(32).toString('hex')
    const db = new WorkbenchDatabase(paths, key)
    db.open()
    const state = buildSampleState()
    db.saveState(state)
    db.close()

    const header = readFileSync(paths.dbPath).subarray(0, 16).toString('latin1')
    expect(header).not.toContain('SQLite format 3')

    const raw = new Database(paths.dbPath)
    expect(() => raw.prepare('SELECT count(*) FROM classes').get()).toThrow()
    raw.close()

    const wrong = new Database(paths.dbPath)
    wrong.pragma(`key = "x'${randomBytes(32).toString('hex')}'"`)
    expect(() => wrong.prepare('SELECT count(*) FROM classes').get()).toThrow()
    wrong.close()

    const reopen = new WorkbenchDatabase(paths, key)
    reopen.open()
    const loaded = reopen.loadState()
    expect(loaded.classes).toHaveLength(1)
    expect(loaded.students).toHaveLength(30)
    expect(loaded.students.filter((s) => s.isTalkative)).toHaveLength(2)
    expect(loaded.scores).toHaveLength(30 * 5 * 3)
    expect(loaded.seatingPlans).toHaveLength(1)
    expect(loaded.seats).toHaveLength(48)
    reopen.close()
  })

  it('写入可读配置镜像且不包含 API Key 或学生数据', () => {
    const paths = makePaths()
    const key = randomBytes(32).toString('hex')
    const db = new WorkbenchDatabase(paths, key)
    db.open()
    const state = buildSampleState()
    state.models.push({
      id: 'm1',
      name: '云端模型',
      type: 'openai',
      baseUrl: 'https://api.example.com/v1',
      model: 'gpt-4o-mini',
      contextLimit: 8192,
      anonymize: true,
      isDefault: true,
      hasApiKey: true,
      createdAt: '2026-12-16T00:00:00.000Z',
      updatedAt: '2026-12-16T00:00:00.000Z'
    })
    db.saveState(state)
    db.close()

    expect(existsSync(paths.appConfigPath)).toBe(true)
    expect(existsSync(paths.modelsConfigPath)).toBe(true)
    expect(existsSync(paths.rulesPath)).toBe(true)
    expect(existsSync(paths.rulesMarkdownPath)).toBe(true)
    const modelsText = readFileSync(paths.modelsConfigPath, 'utf8')
    expect(modelsText).toContain('云端模型')
    expect(modelsText).not.toContain('sk-')
    expect(modelsText).not.toContain('apiKey')
    const rulesText = readFileSync(paths.rulesPath, 'utf8')
    expect(JSON.parse(rulesText).passRate).toBe(0.6)
    const appText = readFileSync(paths.appConfigPath, 'utf8')
    expect(appText).not.toContain('张明远')
  })

  it('数据库触发器与约束兜底：越界分数、非正常状态带分数、不可用座位有学生、重复当前方案', () => {
    const paths = makePaths()
    const key = randomBytes(32).toString('hex')
    const db = new WorkbenchDatabase(paths, key)
    db.open()
    db.saveState(buildSampleState())
    db.close()

    const raw = new Database(paths.dbPath)
    raw.pragma(`key = "x'${key}'"`)
    raw.pragma('foreign_keys = ON')
    expect(() =>
      raw
        .prepare(
          'INSERT INTO scores (id,exam_id,subject_id,student_id,score,status,note,updated_at) VALUES (?,?,?,?,?,?,?,?)'
        )
        .run('bad1', 'exam_3', 'sub_cn', 'stu_03', 999, 'normal', null, '2026-12-16T00:00:00.000Z')
    ).toThrow()
    expect(() =>
      raw
        .prepare(
          'INSERT INTO scores (id,exam_id,subject_id,student_id,score,status,note,updated_at) VALUES (?,?,?,?,?,?,?,?)'
        )
        .run('bad2', 'exam_3', 'sub_cn', 'stu_03', 100, 'absent', null, '2026-12-16T00:00:00.000Z')
    ).toThrow()
    expect(() =>
      raw
        .prepare(
          'INSERT INTO seats (id,plan_id,row_no,col_no,seat_code,is_disabled,student_id,is_locked,updated_at) VALUES (?,?,?,?,?,?,?,?,?)'
        )
        .run('badseat', 'plan_daily', 1, 1, '1排1座', 1, 'stu_01', 0, '2026-12-16T00:00:00.000Z')
    ).toThrow()
    expect(() =>
      raw
        .prepare(
          'INSERT INTO seating_plans (id,class_id,name,rows,cols,layout_json,is_active,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?)'
        )
        .run('badplan', 'cls_sample', '第二个当前方案', 4, 4, '{}', 1, '2026-12-16T00:00:00.000Z', '2026-12-16T00:00:00.000Z')
    ).toThrow()
    raw.close()
  })

  it('版本低于当前 schema 时迁移前自动生成加密备份', () => {
    const paths = makePaths()
    const key = randomBytes(32).toString('hex')
    const db = new WorkbenchDatabase(paths, key)
    db.open()
    db.saveState(buildSampleState())
    db.close()

    // 模拟旧版本数据库
    const raw = new Database(paths.dbPath)
    raw.pragma(`key = "x'${key}'"`)
    raw.pragma('user_version = 0')
    raw.close()

    const reopened = new WorkbenchDatabase(paths, key)
    reopened.open()
    const backups = readdirSync(paths.backupsDir)
    expect(backups.some((f) => f.startsWith('classworkbench-pre-migration-v0-'))).toBe(true)
    const backupFile = join(paths.backupsDir, backups[0])
    const backupHeader = readFileSync(backupFile).subarray(0, 16).toString('latin1')
    expect(backupHeader).not.toContain('SQLite format 3')
    reopened.close()
  })
})
