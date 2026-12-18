import Database from 'better-sqlite3-multiple-ciphers'
import { copyFileSync, existsSync, mkdirSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { DEFAULT_RULES, DEFAULT_RULES_MARKDOWN, SCHEMA_VERSION, WORKING_RELEASE_REPO } from '../../shared/constants'
import type {
  AppConfig,
  ClassRoom,
  Exam,
  ExamSubject,
  ImportBatch,
  ModelConfig,
  Report,
  RulesConfig,
  Score,
  Seat,
  SeatingLayout,
  SeatingPlan,
  Student,
  Subject,
  WorkbenchState
} from '../../shared/types'
import { normalizeState } from '../../shared/core'
import type { AppPaths } from '../paths'

export class DatabaseOpenError extends Error {
  code: string
  constructor(message: string, code = 'db_open_failed') {
    super(message)
    this.name = 'DatabaseOpenError'
    this.code = code
  }
}

const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS classes (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  stage TEXT NOT NULL DEFAULT '',
  school_year TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','archived')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (school_year, name)
);

CREATE TABLE IF NOT EXISTS students (
  id TEXT PRIMARY KEY,
  class_id TEXT NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
  student_no TEXT NOT NULL,
  name TEXT NOT NULL,
  gender TEXT NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','inactive')),
  is_talkative INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (class_id, student_no)
);

CREATE TABLE IF NOT EXISTS subjects (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  short_name TEXT NOT NULL DEFAULT '',
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS exams (
  id TEXT PRIMARY KEY,
  class_id TEXT NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  exam_type TEXT NOT NULL DEFAULT '月考',
  exam_date TEXT NOT NULL DEFAULT '',
  term TEXT NOT NULL DEFAULT '',
  is_archived INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS exam_subjects (
  id TEXT PRIMARY KEY,
  exam_id TEXT NOT NULL REFERENCES exams(id) ON DELETE CASCADE,
  subject_id TEXT NOT NULL REFERENCES subjects(id) ON DELETE RESTRICT,
  full_score REAL NOT NULL CHECK (full_score > 0),
  sort_order INTEGER NOT NULL DEFAULT 0,
  UNIQUE (exam_id, subject_id)
);

CREATE TABLE IF NOT EXISTS scores (
  id TEXT PRIMARY KEY,
  exam_id TEXT NOT NULL REFERENCES exams(id) ON DELETE CASCADE,
  subject_id TEXT NOT NULL REFERENCES subjects(id) ON DELETE RESTRICT,
  student_id TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  score REAL NULL,
  status TEXT NOT NULL DEFAULT 'missing' CHECK (status IN ('normal','absent','exempt','missing')),
  note TEXT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (exam_id, subject_id, student_id),
  CHECK (status = 'normal' OR score IS NULL)
);

CREATE TRIGGER IF NOT EXISTS trg_scores_validate_insert
BEFORE INSERT ON scores
BEGIN
  SELECT CASE
    WHEN NEW.status = 'normal' AND NEW.score IS NULL THEN RAISE(ABORT, 'normal score required')
    WHEN NEW.status = 'normal' AND (NEW.score < 0 OR NEW.score > COALESCE((SELECT full_score FROM exam_subjects WHERE exam_id = NEW.exam_id AND subject_id = NEW.subject_id), -1)) THEN RAISE(ABORT, 'score out of range')
  END;
END;

CREATE TRIGGER IF NOT EXISTS trg_scores_validate_update
BEFORE UPDATE ON scores
BEGIN
  SELECT CASE
    WHEN NEW.status = 'normal' AND NEW.score IS NULL THEN RAISE(ABORT, 'normal score required')
    WHEN NEW.status = 'normal' AND (NEW.score < 0 OR NEW.score > COALESCE((SELECT full_score FROM exam_subjects WHERE exam_id = NEW.exam_id AND subject_id = NEW.subject_id), -1)) THEN RAISE(ABORT, 'score out of range')
  END;
END;

CREATE TABLE IF NOT EXISTS import_batches (
  id TEXT PRIMARY KEY,
  class_id TEXT NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
  exam_id TEXT NOT NULL REFERENCES exams(id) ON DELETE CASCADE,
  source_type TEXT NOT NULL,
  file_name TEXT NOT NULL DEFAULT '',
  mapping_json TEXT NOT NULL DEFAULT '{}',
  summary_json TEXT NOT NULL DEFAULT '{}',
  undo_snapshot_json TEXT NOT NULL DEFAULT '{}',
  status TEXT NOT NULL DEFAULT 'committed' CHECK (status IN ('committed','undone')),
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS seating_plans (
  id TEXT PRIMARY KEY,
  class_id TEXT NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  rows INTEGER NOT NULL CHECK (rows BETWEEN 1 AND 15),
  cols INTEGER NOT NULL CHECK (cols BETWEEN 1 AND 15),
  layout_json TEXT NOT NULL DEFAULT '{}',
  is_active INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_seating_plans_active ON seating_plans(class_id) WHERE is_active = 1;

CREATE TABLE IF NOT EXISTS seats (
  id TEXT PRIMARY KEY,
  plan_id TEXT NOT NULL REFERENCES seating_plans(id) ON DELETE CASCADE,
  row_no INTEGER NOT NULL,
  col_no INTEGER NOT NULL,
  seat_code TEXT NOT NULL DEFAULT '',
  is_disabled INTEGER NOT NULL DEFAULT 0,
  student_id TEXT NULL REFERENCES students(id) ON DELETE SET NULL,
  is_locked INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL,
  UNIQUE (plan_id, row_no, col_no),
  CHECK (is_disabled = 0 OR student_id IS NULL)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_seats_student_unique ON seats(plan_id, student_id) WHERE student_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS reports (
  id TEXT PRIMARY KEY,
  class_id TEXT NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
  exam_id TEXT NOT NULL REFERENCES exams(id) ON DELETE CASCADE,
  student_id TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  template_key TEXT NOT NULL,
  template_snapshot_json TEXT NOT NULL DEFAULT '{}',
  rules_snapshot_text TEXT NOT NULL DEFAULT '',
  metrics_snapshot_json TEXT NOT NULL DEFAULT '{}',
  content_json TEXT NOT NULL DEFAULT '{}',
  mode TEXT NOT NULL DEFAULT 'data_only' CHECK (mode IN ('data_only','ai')),
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','confirmed')),
  model_info_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  confirmed_at TEXT NULL
);

CREATE TABLE IF NOT EXISTS models (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('openai','ollama')),
  base_url TEXT NOT NULL,
  model TEXT NOT NULL,
  context_limit INTEGER NOT NULL DEFAULT 8192,
  anonymize INTEGER NOT NULL DEFAULT 1,
  is_default INTEGER NOT NULL DEFAULT 0,
  has_api_key INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS app_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
`

function boolInt(v: boolean): number {
  return v ? 1 : 0
}

export class WorkbenchDatabase {
  private db: Database.Database | null = null
  private dbPath: string
  private keyHex: string
  private paths: AppPaths

  constructor(paths: AppPaths, keyHex: string) {
    this.paths = paths
    this.dbPath = paths.dbPath
    this.keyHex = keyHex
  }

  private openRaw(): Database.Database {
    const db = new Database(this.dbPath)
    db.pragma(`key = "x'${this.keyHex}'"`)
    db.pragma('journal_mode = WAL')
    db.pragma('foreign_keys = ON')
    db.pragma('busy_timeout = 5000')
    db.pragma('synchronous = NORMAL')
    return db
  }

  open(): void {
    mkdirSync(dirname(this.dbPath), { recursive: true })
    const existed = existsSync(this.dbPath) && statSync(this.dbPath).size > 0
    let db: Database.Database
    try {
      db = this.openRaw()
      db.prepare('SELECT count(*) AS c FROM sqlite_master').get()
    } catch (err: any) {
      throw new DatabaseOpenError(
        `数据库无法解密或已损坏（${err?.code || 'unknown'}）。应用不会自动重建空库或删除原文件，请检查密钥或从加密备份恢复。`,
        'db_decrypt_or_corrupt'
      )
    }

    try {
      const check = db.pragma('integrity_check') as { integrity_check: string }[]
      if (!check.length || check[0].integrity_check !== 'ok') {
        db.close()
        throw new DatabaseOpenError('数据库完整性检查未通过，请从加密备份恢复；应用不会自动重建空库。', 'db_integrity')
      }
      const versionRow = db.pragma('user_version', { simple: true }) as number
      const currentVersion = Number(versionRow) || 0
      if (existed && currentVersion < SCHEMA_VERSION) {
        // 迁移前自动生成加密备份
        db.pragma('wal_checkpoint(TRUNCATE)')
        db.close()
        const stamp = new Date().toISOString().replace(/[:.]/g, '-')
        const backupPath = join(this.paths.backupsDir, `classworkbench-pre-migration-v${currentVersion}-${stamp}.db`)
        mkdirSync(this.paths.backupsDir, { recursive: true })
        copyFileSync(this.dbPath, backupPath)
        db = this.openRaw()
        this.applySchema(db)
      } else if (!existed || currentVersion === 0) {
        this.applySchema(db)
      } else if (currentVersion > SCHEMA_VERSION) {
        db.close()
        throw new DatabaseOpenError(
          `数据库版本（v${currentVersion}）高于当前应用支持的版本（v${SCHEMA_VERSION}），请升级应用后再打开。`,
          'db_version_newer'
        )
      }
    } catch (err) {
      if (err instanceof DatabaseOpenError) throw err
      throw new DatabaseOpenError(`数据库初始化失败：${(err as Error).message}`, 'db_init_failed')
    }

    this.db = db
  }

  private applySchema(db: Database.Database): void {
    const tx = db.transaction(() => {
      db.exec(SCHEMA_SQL)
      const studentColumns = db.pragma('table_info(students)') as { name: string }[]
      if (!studentColumns.some((c) => c.name === 'is_talkative')) {
        db.exec('ALTER TABLE students ADD COLUMN is_talkative INTEGER NOT NULL DEFAULT 0')
      }
      db.pragma(`user_version = ${SCHEMA_VERSION}`)
    })
    tx()
  }

  close(): void {
    if (this.db) {
      try {
        this.db.pragma('wal_checkpoint(TRUNCATE)')
      } catch {
        /* ignore */
      }
      this.db.close()
      this.db = null
    }
  }

  private requireDb(): Database.Database {
    if (!this.db) throw new Error('数据库尚未打开')
    return this.db
  }

  loadState(): WorkbenchState {
    const db = this.requireDb()
    const classes = db.prepare('SELECT * FROM classes ORDER BY created_at ASC').all() as any[]
    const students = db.prepare('SELECT * FROM students ORDER BY created_at ASC').all() as any[]
    const subjects = db.prepare('SELECT * FROM subjects ORDER BY sort_order ASC').all() as any[]
    const exams = db.prepare('SELECT * FROM exams ORDER BY exam_date ASC, created_at ASC').all() as any[]
    const examSubjects = db.prepare('SELECT * FROM exam_subjects ORDER BY sort_order ASC').all() as any[]
    const scores = db.prepare('SELECT * FROM scores').all() as any[]
    const importBatches = db.prepare('SELECT * FROM import_batches ORDER BY created_at DESC').all() as any[]
    const seatingPlans = db.prepare('SELECT * FROM seating_plans ORDER BY created_at ASC').all() as any[]
    const seats = db.prepare('SELECT * FROM seats ORDER BY row_no ASC, col_no ASC').all() as any[]
    const reports = db.prepare('SELECT * FROM reports ORDER BY created_at ASC').all() as any[]
    const models = db.prepare('SELECT * FROM models ORDER BY created_at ASC').all() as any[]

    const settingsRows = db.prepare('SELECT key, value FROM app_settings').all() as { key: string; value: string }[]
    const settings = new Map(settingsRows.map((r) => [r.key, r.value]))
    const parseJson = <T,>(text: string | undefined, fallback: T): T => {
      if (!text) return fallback
      try {
        return JSON.parse(text) as T
      } catch {
        return fallback
      }
    }

    const defaultConfig: AppConfig = {
      schemaVersion: SCHEMA_VERSION,
      onboardingCompleted: false,
      defaultClassId: null,
      defaultExamId: null,
      schoolName: '',
      releaseRepo: WORKING_RELEASE_REPO
    }
    const config = parseJson<AppConfig>(settings.get('config'), defaultConfig)
    const rules = parseJson<RulesConfig>(settings.get('rules'), { ...DEFAULT_RULES })
    const rulesMarkdown = settings.get('rulesMarkdown') ?? DEFAULT_RULES_MARKDOWN
    const defaultTemplateKey = (settings.get('defaultTemplateKey') ?? 'subject_teacher') as WorkbenchState['defaultTemplateKey']

    const state: WorkbenchState = normalizeState({
      schemaVersion: SCHEMA_VERSION,
      config,
      classes: classes.map(
        (r): ClassRoom => ({
          id: r.id,
          name: r.name,
          stage: r.stage,
          schoolYear: r.school_year,
          status: r.status,
          createdAt: r.created_at,
          updatedAt: r.updated_at
        })
      ),
      students: students.map(
        (r): Student => ({
          id: r.id,
          classId: r.class_id,
          studentNo: r.student_no,
          name: r.name,
          gender: r.gender ?? null,
          status: r.status,
          isTalkative: !!r.is_talkative,
          createdAt: r.created_at,
          updatedAt: r.updated_at
        })
      ),
      subjects: subjects.map(
        (r): Subject => ({
          id: r.id,
          name: r.name,
          shortName: r.short_name,
          sortOrder: r.sort_order,
          createdAt: r.created_at
        })
      ),
      exams: exams.map(
        (r): Exam => ({
          id: r.id,
          classId: r.class_id,
          name: r.name,
          examType: r.exam_type,
          examDate: r.exam_date,
          term: r.term,
          isArchived: !!r.is_archived,
          createdAt: r.created_at,
          updatedAt: r.updated_at
        })
      ),
      examSubjects: examSubjects.map(
        (r): ExamSubject => ({
          id: r.id,
          examId: r.exam_id,
          subjectId: r.subject_id,
          fullScore: r.full_score,
          sortOrder: r.sort_order
        })
      ),
      scores: scores.map(
        (r): Score => ({
          id: r.id,
          examId: r.exam_id,
          subjectId: r.subject_id,
          studentId: r.student_id,
          score: r.score,
          status: r.status,
          note: r.note,
          updatedAt: r.updated_at
        })
      ),
      importBatches: importBatches.map(
        (r): ImportBatch => ({
          id: r.id,
          classId: r.class_id,
          examId: r.exam_id,
          sourceType: r.source_type,
          fileName: r.file_name,
          mappingJson: r.mapping_json,
          summaryJson: r.summary_json,
          undoSnapshotJson: r.undo_snapshot_json,
          status: r.status,
          createdAt: r.created_at
        })
      ),
      seatingPlans: seatingPlans.map(
        (r): SeatingPlan => ({
          id: r.id,
          classId: r.class_id,
          name: r.name,
          rows: r.rows,
          cols: r.cols,
          layout: parseJson<SeatingLayout>(r.layout_json, { aisles: [], disabled: [], podium: 'front' }),
          isActive: !!r.is_active,
          createdAt: r.created_at,
          updatedAt: r.updated_at
        })
      ),
      seats: seats.map(
        (r): Seat => ({
          id: r.id,
          planId: r.plan_id,
          rowNo: r.row_no,
          colNo: r.col_no,
          seatCode: r.seat_code,
          isDisabled: !!r.is_disabled,
          studentId: r.student_id ?? null,
          isLocked: !!r.is_locked,
          updatedAt: r.updated_at
        })
      ),
      reports: reports.map(
        (r): Report => ({
          id: r.id,
          classId: r.class_id,
          examId: r.exam_id,
          studentId: r.student_id,
          templateKey: r.template_key,
          templateSnapshotJson: r.template_snapshot_json,
          rulesSnapshotText: r.rules_snapshot_text,
          metricsSnapshotJson: r.metrics_snapshot_json,
          contentJson: r.content_json,
          mode: r.mode,
          status: r.status,
          modelInfoJson: r.model_info_json,
          createdAt: r.created_at,
          updatedAt: r.updated_at,
          confirmedAt: r.confirmed_at ?? null
        })
      ),
      models: models.map(
        (r): ModelConfig => ({
          id: r.id,
          name: r.name,
          type: r.type,
          baseUrl: r.base_url,
          model: r.model,
          contextLimit: r.context_limit,
          anonymize: !!r.anonymize,
          isDefault: !!r.is_default,
          hasApiKey: !!r.has_api_key,
          createdAt: r.created_at,
          updatedAt: r.updated_at
        })
      ),
      rules,
      rulesMarkdown,
      defaultTemplateKey
    })
    return state
  }

  saveState(state: WorkbenchState): void {
    const db = this.requireDb()
    const tx = db.transaction(() => {
      db.exec(`
        DELETE FROM reports;
        DELETE FROM seats;
        DELETE FROM seating_plans;
        DELETE FROM import_batches;
        DELETE FROM scores;
        DELETE FROM exam_subjects;
        DELETE FROM exams;
        DELETE FROM students;
        DELETE FROM classes;
        DELETE FROM subjects;
        DELETE FROM models;
      `)

      const insClass = db.prepare(
        'INSERT INTO classes (id,name,stage,school_year,status,created_at,updated_at) VALUES (@id,@name,@stage,@schoolYear,@status,@createdAt,@updatedAt)'
      )
      for (const c of state.classes) {
        insClass.run({
          id: c.id,
          name: c.name,
          stage: c.stage,
          schoolYear: c.schoolYear,
          status: c.status,
          createdAt: c.createdAt,
          updatedAt: c.updatedAt
        })
      }

      const insStudent = db.prepare(
        'INSERT INTO students (id,class_id,student_no,name,gender,status,is_talkative,created_at,updated_at) VALUES (@id,@classId,@studentNo,@name,@gender,@status,@isTalkative,@createdAt,@updatedAt)'
      )
      for (const s of state.students) {
        insStudent.run({
          id: s.id,
          classId: s.classId,
          studentNo: s.studentNo,
          name: s.name,
          gender: s.gender ?? null,
          status: s.status,
          isTalkative: boolInt(!!s.isTalkative),
          createdAt: s.createdAt,
          updatedAt: s.updatedAt
        })
      }

      const insSubject = db.prepare(
        'INSERT INTO subjects (id,name,short_name,sort_order,created_at) VALUES (@id,@name,@shortName,@sortOrder,@createdAt)'
      )
      for (const s of state.subjects) {
        insSubject.run({
          id: s.id,
          name: s.name,
          shortName: s.shortName,
          sortOrder: s.sortOrder,
          createdAt: s.createdAt
        })
      }

      const insExam = db.prepare(
        'INSERT INTO exams (id,class_id,name,exam_type,exam_date,term,is_archived,created_at,updated_at) VALUES (@id,@classId,@name,@examType,@examDate,@term,@isArchived,@createdAt,@updatedAt)'
      )
      for (const e of state.exams) {
        insExam.run({
          id: e.id,
          classId: e.classId,
          name: e.name,
          examType: e.examType,
          examDate: e.examDate,
          term: e.term,
          isArchived: boolInt(e.isArchived),
          createdAt: e.createdAt,
          updatedAt: e.updatedAt
        })
      }

      const insExamSubject = db.prepare(
        'INSERT INTO exam_subjects (id,exam_id,subject_id,full_score,sort_order) VALUES (@id,@examId,@subjectId,@fullScore,@sortOrder)'
      )
      for (const es of state.examSubjects) {
        insExamSubject.run({
          id: es.id,
          examId: es.examId,
          subjectId: es.subjectId,
          fullScore: es.fullScore,
          sortOrder: es.sortOrder
        })
      }

      const insScore = db.prepare(
        'INSERT INTO scores (id,exam_id,subject_id,student_id,score,status,note,updated_at) VALUES (@id,@examId,@subjectId,@studentId,@score,@status,@note,@updatedAt)'
      )
      for (const sc of state.scores) {
        insScore.run({
          id: sc.id,
          examId: sc.examId,
          subjectId: sc.subjectId,
          studentId: sc.studentId,
          score: sc.score,
          status: sc.status,
          note: sc.note ?? null,
          updatedAt: sc.updatedAt
        })
      }

      const insBatch = db.prepare(
        'INSERT INTO import_batches (id,class_id,exam_id,source_type,file_name,mapping_json,summary_json,undo_snapshot_json,status,created_at) VALUES (@id,@classId,@examId,@sourceType,@fileName,@mappingJson,@summaryJson,@undoSnapshotJson,@status,@createdAt)'
      )
      for (const b of state.importBatches) {
        insBatch.run({
          id: b.id,
          classId: b.classId,
          examId: b.examId,
          sourceType: b.sourceType,
          fileName: b.fileName,
          mappingJson: b.mappingJson,
          summaryJson: b.summaryJson,
          undoSnapshotJson: b.undoSnapshotJson,
          status: b.status,
          createdAt: b.createdAt
        })
      }

      const insPlan = db.prepare(
        'INSERT INTO seating_plans (id,class_id,name,rows,cols,layout_json,is_active,created_at,updated_at) VALUES (@id,@classId,@name,@rows,@cols,@layoutJson,@isActive,@createdAt,@updatedAt)'
      )
      for (const p of state.seatingPlans) {
        insPlan.run({
          id: p.id,
          classId: p.classId,
          name: p.name,
          rows: p.rows,
          cols: p.cols,
          layoutJson: JSON.stringify(p.layout),
          isActive: boolInt(p.isActive),
          createdAt: p.createdAt,
          updatedAt: p.updatedAt
        })
      }

      const insSeat = db.prepare(
        'INSERT INTO seats (id,plan_id,row_no,col_no,seat_code,is_disabled,student_id,is_locked,updated_at) VALUES (@id,@planId,@rowNo,@colNo,@seatCode,@isDisabled,@studentId,@isLocked,@updatedAt)'
      )
      for (const s of state.seats) {
        insSeat.run({
          id: s.id,
          planId: s.planId,
          rowNo: s.rowNo,
          colNo: s.colNo,
          seatCode: s.seatCode,
          isDisabled: boolInt(s.isDisabled),
          studentId: s.studentId ?? null,
          isLocked: boolInt(s.isLocked),
          updatedAt: s.updatedAt
        })
      }

      const insReport = db.prepare(
        'INSERT INTO reports (id,class_id,exam_id,student_id,template_key,template_snapshot_json,rules_snapshot_text,metrics_snapshot_json,content_json,mode,status,model_info_json,created_at,updated_at,confirmed_at) VALUES (@id,@classId,@examId,@studentId,@templateKey,@templateSnapshotJson,@rulesSnapshotText,@metricsSnapshotJson,@contentJson,@mode,@status,@modelInfoJson,@createdAt,@updatedAt,@confirmedAt)'
      )
      for (const r of state.reports) {
        insReport.run({
          id: r.id,
          classId: r.classId,
          examId: r.examId,
          studentId: r.studentId,
          templateKey: r.templateKey,
          templateSnapshotJson: r.templateSnapshotJson,
          rulesSnapshotText: r.rulesSnapshotText,
          metricsSnapshotJson: r.metricsSnapshotJson,
          contentJson: r.contentJson,
          mode: r.mode,
          status: r.status,
          modelInfoJson: r.modelInfoJson,
          createdAt: r.createdAt,
          updatedAt: r.updatedAt,
          confirmedAt: r.confirmedAt ?? null
        })
      }

      const insModel = db.prepare(
        'INSERT INTO models (id,name,type,base_url,model,context_limit,anonymize,is_default,has_api_key,created_at,updated_at) VALUES (@id,@name,@type,@baseUrl,@model,@contextLimit,@anonymize,@isDefault,@hasApiKey,@createdAt,@updatedAt)'
      )
      for (const m of state.models) {
        insModel.run({
          id: m.id,
          name: m.name,
          type: m.type,
          baseUrl: m.baseUrl,
          model: m.model,
          contextLimit: m.contextLimit,
          anonymize: boolInt(m.anonymize),
          isDefault: boolInt(m.isDefault),
          hasApiKey: boolInt(m.hasApiKey),
          createdAt: m.createdAt,
          updatedAt: m.updatedAt
        })
      }

      const upsertSetting = db.prepare(
        'INSERT INTO app_settings (key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
      )
      upsertSetting.run('config', JSON.stringify(state.config))
      upsertSetting.run('rules', JSON.stringify(state.rules))
      upsertSetting.run('rulesMarkdown', state.rulesMarkdown)
      upsertSetting.run('defaultTemplateKey', state.defaultTemplateKey)
    })
    tx()

    // 同步可读配置文件（不含 API Key 与学生数据）
    this.writeConfigMirrors(state)
  }

  private writeConfigMirrors(state: WorkbenchState): void {
    try {
      mkdirSync(this.paths.configDir, { recursive: true })
      writeFileSync(this.paths.appConfigPath, JSON.stringify(state.config, null, 2), 'utf8')
      writeFileSync(
        this.paths.modelsConfigPath,
        JSON.stringify(
          {
            note: '仅保存模型服务配置，不包含 API Key；API Key 由系统加密保存在 secrets/credentials.dat。',
            models: state.models
          },
          null,
          2
        ),
        'utf8'
      )
      writeFileSync(this.paths.rulesPath, JSON.stringify(state.rules, null, 2), 'utf8')
      writeFileSync(this.paths.rulesMarkdownPath, state.rulesMarkdown, 'utf8')
    } catch (err) {
      throw new Error(`写入配置文件失败：${(err as Error).message}`)
    }
  }

  backupNow(reason = 'manual'): string {
    const db = this.requireDb()
    db.pragma('wal_checkpoint(TRUNCATE)')
    const stamp = new Date().toISOString().replace(/[:.]/g, '-')
    const backupPath = join(this.paths.backupsDir, `classworkbench-${reason}-${stamp}.db`)
    mkdirSync(this.paths.backupsDir, { recursive: true })
    copyFileSync(this.dbPath, backupPath)
    return backupPath
  }
}
