import { mkdirSync, statSync } from 'node:fs';
import path from 'node:path';
import type {
  ExamBreakdownsStore,
  ExamMarksStore,
  ExamRemarksStore,
} from '../erp-persistence';
import { resolveLiveExamId } from '../erp-persistence';
import { resolveLiveCoScholasticExamIds } from '../teacher-permissions';
import type {
  ExamTemplateAssignmentMap,
  ReportCardTemplateConfig,
} from '../report-card-template';
import {
  getEffectiveExamConfigForClass,
  type ClassDefinition,
  type ExamConfig,
  type StudentReportRow,
  type SubjectBreakdown,
} from '../report-card-types';
import {
  CustomRemarkPreset,
  MAX_CUSTOM_REMARK_PRESETS,
  normalizePresetSignature,
  sanitizePresetSubject,
  sanitizeRemarkPresetText,
} from '../remark-presets';
import {
  sanitizeSchoolDocumentPageSetup,
  type SchoolDocumentCategory,
  type SchoolDocumentRecord,
} from '../school-documents';
import {
  AUDIT_RETENTION_MS,
  evaluateMarkCellChange,
  getActionsForAuditCategory,
  normalizeMarkValueForAudit,
  summarizeMarkDeltasForAudit,
} from '../audit-retention';
import type {
  AcademicSessionSummary,
  ApplyDeltaSqlParams,
  AuditLogQueryOptions,
  AuditLogRecord,
  AuditTrailSummaryStats,
  EditedMarkCellRecord,
  FullStateWriteOptions,
  MediaAssetCategory,
  MediaAssetRecord,
  PersistedServerErpState,
  SchoolDatabaseAdapter,
  SchoolDbHealthStats,
  StoredTeacherAccountRecord,
  WalCheckpointReport,
} from './adapter';

interface SqlStatementLike {
  run(...params: unknown[]): unknown;
  get(...params: unknown[]): Record<string, unknown> | undefined;
  all(...params: unknown[]): Array<Record<string, unknown>>;
}

interface SqliteDatabaseLike {
  exec(sql: string): void;
  prepare(sql: string): SqlStatementLike;
  close(): void;
}

function openNativeSqlite(dbPath: string): SqliteDatabaseLike {
  const getBuiltin = (
    process as unknown as {
      getBuiltinModule?: (id: string) => Record<string, unknown> | undefined;
    }
  ).getBuiltinModule;

  // Prefer Node.js built-in node:sqlite (Node 22.5+, zero native compile required)
  if (typeof getBuiltin === 'function') {
    const nodeSqlite = getBuiltin('node:sqlite') as
      | { DatabaseSync?: new (file: string) => SqliteDatabaseLike }
      | undefined;
    if (nodeSqlite && typeof nodeSqlite.DatabaseSync === 'function') {
      return new nodeSqlite.DatabaseSync(dbPath);
    }
    const bunSqlite = getBuiltin('bun:sqlite') as
      | { Database?: new (file: string) => SqliteDatabaseLike }
      | undefined;
    if (bunSqlite && typeof bunSqlite.Database === 'function') {
      return new bunSqlite.Database(dbPath);
    }
  }

  throw new Error(
    'Built-in SQLite driver (node:sqlite) is unavailable in this Node.js version. Please run Node.js 22.5 or newer.'
  );
}

function encodeMarkValue(value: number | 'AB' | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  if (value === 'AB') return 'AB';
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return null;
}

function decodeMarkValue(raw: unknown): number | 'AB' | null {
  if (raw === null || raw === undefined) return null;
  const str = String(raw).trim();
  if (!str) return null;
  if (str.toUpperCase() === 'AB') return 'AB';
  const num = Number(str);
  return Number.isFinite(num) ? num : null;
}

function safeJsonParse<T>(raw: unknown, fallback: T): T {
  if (typeof raw !== 'string' || !raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export class SqliteSchoolDatabaseAdapter implements SchoolDatabaseAdapter {
  public readonly provider = 'sqlite-wal' as const;
  public readonly dbPath: string;
  private db: SqliteDatabaseLike;
  private journalMode = 'wal';
  private closed = false;

  constructor(dbPath: string) {
    this.dbPath = dbPath;
    if (dbPath !== ':memory:') {
      mkdirSync(path.dirname(dbPath), { recursive: true });
    }
    this.db = openNativeSqlite(dbPath);
    this.initializePragmasAndSchema();
  }

  private initializePragmasAndSchema(): void {
    this.db.exec('PRAGMA foreign_keys = ON;');
    this.db.exec('PRAGMA busy_timeout = 5000;');
    if (this.dbPath !== ':memory:') {
      const modeRow = this.db.prepare('PRAGMA journal_mode = WAL;').get();
      if (modeRow) {
        const modeVal = Object.values(modeRow)[0];
        if (typeof modeVal === 'string' && modeVal.trim()) {
          this.journalMode = modeVal.trim().toLowerCase();
        }
      }
      this.db.exec('PRAGMA synchronous = FULL;');
      this.db.exec('PRAGMA temp_store = MEMORY;');
      this.db.exec('PRAGMA cache_size = -16000;');
      this.db.exec('PRAGMA wal_autocheckpoint = 100;');
      try {
        this.db.exec('PRAGMA mmap_size = 67108864;');
      } catch {
        // Ignore on platforms/filesystems that do not support SQLite mmap
      }
    } else {
      this.journalMode = 'memory';
    }

    this.db.exec(`
      CREATE TABLE IF NOT EXISTS erp_meta (
        key TEXT PRIMARY KEY,
        value_json TEXT NOT NULL,
        updated_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS classes (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        section TEXT NOT NULL,
        sort_order INTEGER NOT NULL DEFAULT 0,
        data_json TEXT NOT NULL,
        updated_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS exam_configs (
        exam_id TEXT PRIMARY KEY,
        code TEXT NOT NULL,
        title TEXT NOT NULL,
        sort_order INTEGER NOT NULL DEFAULT 0,
        data_json TEXT NOT NULL,
        updated_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS students (
        id TEXT PRIMARY KEY,
        roll_no TEXT NOT NULL DEFAULT '',
        name TEXT NOT NULL DEFAULT '',
        class_section TEXT NOT NULL DEFAULT '',
        father_name TEXT NOT NULL DEFAULT '',
        mother_name TEXT NOT NULL DEFAULT '',
        house TEXT NOT NULL DEFAULT '',
        photo_url TEXT,
        sort_order INTEGER NOT NULL DEFAULT 0,
        data_json TEXT NOT NULL,
        updated_at INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_students_section_order
        ON students(class_section, sort_order);

      CREATE TABLE IF NOT EXISTS exam_marks (
        exam_id TEXT NOT NULL,
        student_id TEXT NOT NULL,
        subject_name TEXT NOT NULL,
        raw_value TEXT,
        breakdown_json TEXT,
        updated_at INTEGER NOT NULL,
        PRIMARY KEY (exam_id, student_id, subject_name)
      );
      CREATE INDEX IF NOT EXISTS idx_exam_marks_exam_student
        ON exam_marks(exam_id, student_id);

      CREATE TABLE IF NOT EXISTS exam_remarks (
        exam_id TEXT NOT NULL,
        student_id TEXT NOT NULL,
        custom_remarks TEXT NOT NULL DEFAULT '',
        subject_remarks_json TEXT NOT NULL DEFAULT '{}',
        updated_at INTEGER NOT NULL,
        PRIMARY KEY (exam_id, student_id)
      );

      CREATE TABLE IF NOT EXISTS word_templates (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        sort_order INTEGER NOT NULL DEFAULT 0,
        template_json TEXT NOT NULL,
        updated_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS exam_template_assignments (
        exam_id TEXT PRIMARY KEY,
        template_id TEXT NOT NULL,
        updated_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS school_documents (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        category TEXT NOT NULL DEFAULT 'general',
        html_content TEXT NOT NULL,
        page_setup_json TEXT NOT NULL,
        word_count INTEGER NOT NULL DEFAULT 0,
        page_count INTEGER NOT NULL DEFAULT 1,
        created_by TEXT NOT NULL DEFAULT 'admin',
        updated_by TEXT NOT NULL DEFAULT 'admin',
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_school_documents_updated
        ON school_documents(updated_at DESC);

      CREATE TABLE IF NOT EXISTS teacher_users (
        id TEXT PRIMARY KEY,
        username TEXT NOT NULL UNIQUE,
        name TEXT NOT NULL,
        password_hash_hex TEXT NOT NULL,
        data_json TEXT NOT NULL,
        sort_order INTEGER NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS media_assets (
        id TEXT PRIMARY KEY,
        sha256 TEXT NOT NULL UNIQUE,
        original_name TEXT NOT NULL,
        mime_type TEXT NOT NULL,
        byte_size INTEGER NOT NULL,
        category TEXT NOT NULL DEFAULT 'other',
        file_name TEXT NOT NULL,
        created_by TEXT NOT NULL DEFAULT 'system',
        created_at INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_media_assets_category
        ON media_assets(category, created_at DESC);

      CREATE TABLE IF NOT EXISTS audit_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        actor TEXT NOT NULL,
        role TEXT NOT NULL,
        action TEXT NOT NULL,
        entity_type TEXT NOT NULL,
        entity_id TEXT NOT NULL,
        summary TEXT NOT NULL,
        source TEXT NOT NULL DEFAULT '',
        created_at INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_audit_logs_created
        ON audit_logs(created_at DESC);

      CREATE TABLE IF NOT EXISTS mark_cell_audit (
        exam_id TEXT NOT NULL,
        student_id TEXT NOT NULL,
        subject_name TEXT NOT NULL,
        component_key TEXT NOT NULL DEFAULT '_total',
        first_filled_at INTEGER NOT NULL,
        current_value TEXT NOT NULL DEFAULT '',
        edited_after_1h INTEGER NOT NULL DEFAULT 0,
        edited_at INTEGER,
        edited_by TEXT NOT NULL DEFAULT '',
        edited_role TEXT NOT NULL DEFAULT '',
        prev_value TEXT NOT NULL DEFAULT '',
        new_value TEXT NOT NULL DEFAULT '',
        PRIMARY KEY (exam_id, student_id, subject_name, component_key)
      );
      CREATE INDEX IF NOT EXISTS idx_mark_cell_audit_edited
        ON mark_cell_audit(exam_id, edited_after_1h, edited_at DESC);

      CREATE TABLE IF NOT EXISTS academic_sessions (
        session_id TEXT PRIMARY KEY,
        label TEXT NOT NULL,
        start_date TEXT NOT NULL DEFAULT '',
        end_date TEXT NOT NULL DEFAULT '',
        is_active INTEGER NOT NULL DEFAULT 0,
        is_archived INTEGER NOT NULL DEFAULT 0,
        students_count INTEGER NOT NULL DEFAULT 0,
        exams_count INTEGER NOT NULL DEFAULT 0,
        classes_count INTEGER NOT NULL DEFAULT 0,
        state_json TEXT,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_academic_sessions_active
        ON academic_sessions(is_active DESC, created_at DESC);
    `);

    // Live migration: ensure legacy audit_logs tables have the source column
    try {
      this.db.exec(`ALTER TABLE audit_logs ADD COLUMN source TEXT NOT NULL DEFAULT '';`);
    } catch {
      // Column already exists
    }

    // Backfill baseline mark_cell_audit entries for pre-existing marks and purge invalid synthetic keys
    this.seedMissingMarkCellAuditFromExisting();

    // Verify B-tree index integrity on file-backed databases and auto-rebuild stale indexes
    if (this.dbPath !== ':memory:') {
      try {
        const checkRow = this.db.prepare('PRAGMA integrity_check(1);').get();
        const checkVal = checkRow ? String(Object.values(checkRow)[0] || '').toLowerCase() : 'ok';
        if (checkVal && checkVal !== 'ok') {
          this.db.exec('REINDEX;');
        }
      } catch {
        // Non-fatal: individual queries also recover if an index needs rebuilding
      }
    }
  }

  private resolveAllowedAuditComponentKeys(
    examConfig: ExamConfig | undefined,
    studentSection: string | undefined,
    classes: ClassDefinition[],
    subjectName: string
  ): Set<string> | null {
    if (!examConfig) return null;
    const effectiveCfg = getEffectiveExamConfigForClass(examConfig, studentSection || '', classes);
    const subCfg = effectiveCfg.subjects?.find(
      (s) => s.name.toLowerCase() === subjectName.toLowerCase()
    );
    if (!subCfg || !Array.isArray(subCfg.components)) {
      return null;
    }
    if (subCfg.components.length <= 1) {
      return new Set<string>();
    }
    return new Set<string>(subCfg.components.map((c) => c.key));
  }

  private seedMissingMarkCellAuditFromExisting(): void {
    try {
      const existingMarks = this.db
        .prepare(
          `SELECT em.exam_id, em.student_id, em.subject_name, em.raw_value, em.breakdown_json, em.updated_at,
                  s.class_section
           FROM exam_marks em
           LEFT JOIN students s ON s.id = em.student_id
           WHERE (em.raw_value IS NOT NULL AND TRIM(em.raw_value) != '')
              OR (em.breakdown_json IS NOT NULL AND TRIM(em.breakdown_json) != '')`
        )
        .all();

      const classRows = this.db.prepare('SELECT data_json FROM classes').all();
      const classes = classRows
        .map((r) => safeJsonParse<ClassDefinition | null>(r.data_json, null))
        .filter((c): c is ClassDefinition => Boolean(c));

      const examRows = this.db.prepare('SELECT exam_id, data_json FROM exam_configs').all();
      const examConfigs: Record<string, ExamConfig> = {};
      for (const r of examRows) {
        const parsed = safeJsonParse<ExamConfig | null>(r.data_json, null);
        if (parsed && typeof r.exam_id === 'string') {
          examConfigs[r.exam_id] = parsed;
        }
      }

      if (existingMarks.length > 0) {
        const insertIgnoreAudit = this.db.prepare(
          `INSERT OR IGNORE INTO mark_cell_audit (
             exam_id, student_id, subject_name, component_key,
             first_filled_at, current_value, edited_after_1h, edited_at,
             edited_by, edited_role, prev_value, new_value
           ) VALUES (?, ?, ?, ?, ?, ?, 0, NULL, '', '', '', '')`
        );
        const nowFallback = Date.now();
        for (const row of existingMarks) {
          const examId = String(row.exam_id);
          const studentId = String(row.student_id);
          const subjectName = String(row.subject_name);
          const studentSection = typeof row.class_section === 'string' ? row.class_section : '';
          const filledAt =
            typeof row.updated_at === 'number' && Number.isFinite(row.updated_at) && row.updated_at > 0
              ? Math.floor(row.updated_at)
              : nowFallback;

          const totalNorm = normalizeMarkValueForAudit(decodeMarkValue(row.raw_value));
          if (totalNorm) {
            insertIgnoreAudit.run(examId, studentId, subjectName, '_total', filledAt, totalNorm);
          }

          const allowedCompKeys = this.resolveAllowedAuditComponentKeys(
            examConfigs[examId],
            studentSection,
            classes,
            subjectName
          );
          if (allowedCompKeys && allowedCompKeys.size === 0) {
            continue;
          }
          const bdObj = safeJsonParse<Record<string, unknown> | null>(row.breakdown_json, null);
          if (bdObj && typeof bdObj === 'object') {
            for (const [compKey, compVal] of Object.entries(bdObj)) {
              if (allowedCompKeys !== null && !allowedCompKeys.has(compKey)) continue;
              if (
                compVal !== null &&
                compVal !== undefined &&
                typeof compVal !== 'number' &&
                typeof compVal !== 'string'
              ) {
                continue;
              }
              const compNorm = normalizeMarkValueForAudit(compVal as number | string | null);
              if (compNorm) {
                insertIgnoreAudit.run(examId, studentId, subjectName, compKey, filledAt, compNorm);
              }
            }
          }
        }
      }

      // Clean up any stale unconfigured component audit rows on single-score exams (e.g. PT-1..PT-4)
      const auditRows = this.db
        .prepare(
          `SELECT m.exam_id, m.student_id, m.subject_name, m.component_key, s.class_section
           FROM mark_cell_audit m
           LEFT JOIN students s ON s.id = m.student_id
           WHERE m.component_key != '_total'`
        )
        .all();
      if (auditRows.length > 0) {
        const delStmt = this.db.prepare(
          `DELETE FROM mark_cell_audit
           WHERE exam_id = ? AND student_id = ? AND subject_name = ? AND component_key = ?`
        );
        for (const aRow of auditRows) {
          const examId = String(aRow.exam_id);
          const subjectName = String(aRow.subject_name);
          const compKey = String(aRow.component_key);
          const section = typeof aRow.class_section === 'string' ? aRow.class_section : '';
          const allowed = this.resolveAllowedAuditComponentKeys(
            examConfigs[examId],
            section,
            classes,
            subjectName
          );
          if (allowed !== null && !allowed.has(compKey)) {
            delStmt.run(examId, String(aRow.student_id), subjectName, compKey);
          }
        }
      }
    } catch {
      // Non-fatal schema backfill
    }
  }

  private formatComponentLabelForAudit(componentKey: string): string {
    switch (componentKey) {
      case '_total':
      case 'writtenExam':
        return '';
      case 'internalMarks':
        return ' [Internal Marks]';
      case 'penPaper':
        return ' [Pen & Paper]';
      case 'multipleAssessment':
        return ' [Multiple Assessment]';
      case 'subjectEnrichment':
        return ' [Subject Enrichment]';
      case 'portfolio':
        return ' [Portfolio]';
      case 'listening':
        return ' [Listening]';
      case 'speaking':
        return ' [Speaking]';
      case 'project':
        return ' [Project]';
      case 'saExam':
        return ' [SA Exam]';
      case 'notebook':
        return ' [Notebook]';
      case 'oral':
        return ' [Oral]';
      case 'practical':
        return ' [Practical]';
      case 'pt':
        return ' [PT]';
      case 'halfYearly':
        return ' [Half Yearly]';
      case 'annual':
        return ' [Annual]';
      default:
        return ` [${componentKey}]`;
    }
  }

  private trackMarkCellAudit(params: {
    examId: string;
    studentId: string;
    studentLabel: string;
    subjectName: string;
    componentKey: string;
    nextRawValue: number | 'AB' | string | null | undefined;
    actor: string;
    role: string;
    source: string;
    now: number;
    seedOnly?: boolean;
    suppressAuditLog?: boolean;
  }): { record: EditedMarkCellRecord | null; emittedAuditEvent: boolean } {
    const existing = this.db
      .prepare(
        `SELECT first_filled_at, current_value, edited_after_1h, edited_at,
                edited_by, edited_role, prev_value, new_value
         FROM mark_cell_audit
         WHERE exam_id = ? AND student_id = ? AND subject_name = ? AND component_key = ?`
      )
      .get(params.examId, params.studentId, params.subjectName, params.componentKey);

    const nextValue = normalizeMarkValueForAudit(params.nextRawValue);

    if (params.seedOnly) {
      if (!existing && nextValue) {
        this.db
          .prepare(
            `INSERT INTO mark_cell_audit (
               exam_id, student_id, subject_name, component_key,
               first_filled_at, current_value, edited_after_1h, edited_at,
               edited_by, edited_role, prev_value, new_value
             ) VALUES (?, ?, ?, ?, ?, ?, 0, NULL, '', '', '', '')`
          )
          .run(
            params.examId,
            params.studentId,
            params.subjectName,
            params.componentKey,
            params.now,
            nextValue
          );
      }
      return { record: null, emittedAuditEvent: false };
    }

    const evaluation = evaluateMarkCellChange({
      existingFirstFilledAt:
        existing && existing.first_filled_at !== null && existing.first_filled_at !== undefined
          ? Number(existing.first_filled_at)
          : null,
      existingCurrentValue: existing ? String(existing.current_value || '') : '',
      existingEditedAfter1h: existing ? Number(existing.edited_after_1h || 0) === 1 : false,
      existingEditedAt:
        existing && existing.edited_at !== null && existing.edited_at !== undefined
          ? Number(existing.edited_at)
          : null,
      existingPrevValue: existing ? String(existing.prev_value || '') : '',
      nextValue,
      nowMs: params.now,
    });

    if (!evaluation.shouldKeepRow) {
      if (existing) {
        this.db
          .prepare(
            `DELETE FROM mark_cell_audit
             WHERE exam_id = ? AND student_id = ? AND subject_name = ? AND component_key = ?`
          )
          .run(params.examId, params.studentId, params.subjectName, params.componentKey);
      }
      return { record: null, emittedAuditEvent: false };
    }

    const editedBy = evaluation.shouldEmitAuditEvent
      ? params.actor
      : existing
        ? String(existing.edited_by || '')
        : '';
    const editedRole = evaluation.shouldEmitAuditEvent
      ? params.role
      : existing
        ? String(existing.edited_role || '')
        : '';
    const newValue = evaluation.shouldEmitAuditEvent
      ? evaluation.currentValue
      : existing
        ? String(existing.new_value || '')
        : '';

    this.db
      .prepare(
        `INSERT INTO mark_cell_audit (
           exam_id, student_id, subject_name, component_key,
           first_filled_at, current_value, edited_after_1h, edited_at,
           edited_by, edited_role, prev_value, new_value
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(exam_id, student_id, subject_name, component_key) DO UPDATE SET
           first_filled_at = excluded.first_filled_at,
           current_value = excluded.current_value,
           edited_after_1h = excluded.edited_after_1h,
           edited_at = excluded.edited_at,
           edited_by = excluded.edited_by,
           edited_role = excluded.edited_role,
           prev_value = excluded.prev_value,
           new_value = excluded.new_value`
      )
      .run(
        params.examId,
        params.studentId,
        params.subjectName,
        params.componentKey,
        evaluation.firstFilledAt,
        evaluation.currentValue,
        evaluation.editedAfter1h ? 1 : 0,
        evaluation.editedAt,
        editedBy,
        editedRole,
        evaluation.prevValue,
        newValue
      );

    if (evaluation.shouldEmitAuditEvent && !params.suppressAuditLog) {
      const compSuffix = this.formatComponentLabelForAudit(params.componentKey);
      const prevLabel = evaluation.prevValue || 'blank';
      const nextLabel = evaluation.currentValue || 'blank';
      const summary = `Changed ${params.subjectName}${compSuffix} (${params.examId}) for ${params.studentLabel}: ${prevLabel} → ${nextLabel}`;
      this.db
        .prepare(
          `INSERT INTO audit_logs (actor, role, action, entity_type, entity_id, summary, source, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          params.actor,
          params.role,
          'marks.edited',
          'mark_cell',
          `${params.examId}:${params.studentId}:${params.subjectName}:${params.componentKey}`,
          summary,
          params.source,
          params.now
        );
    }

    const record: EditedMarkCellRecord | null = evaluation.editedAfter1h
      ? {
          examId: params.examId,
          studentId: params.studentId,
          subjectName: params.subjectName,
          componentKey: params.componentKey,
          firstFilledAt: evaluation.firstFilledAt,
          currentValue: evaluation.currentValue,
          editedAfter1h: true,
          editedAt: evaluation.editedAt,
          editedBy,
          editedRole,
          prevValue: evaluation.prevValue,
          newValue,
        }
      : null;

    return { record, emittedAuditEvent: evaluation.shouldEmitAuditEvent };
  }

  private runInTransaction<T>(fn: () => T): T {
    this.db.exec('BEGIN IMMEDIATE;');
    try {
      const result = fn();
      this.db.exec('COMMIT;');
      return result;
    } catch (err) {
      try {
        this.db.exec('ROLLBACK;');
      } catch {
        // Ignore rollback errors if transaction already aborted
      }
      throw err;
    }
  }

  private getMetaValue<T>(key: string, fallback: T): T {
    const row = this.db.prepare('SELECT value_json FROM erp_meta WHERE key = ?').get(key);
    if (!row) return fallback;
    return safeJsonParse<T>(row.value_json, fallback);
  }

  private setMetaValue(key: string, value: unknown, updatedAt: number): void {
    this.db
      .prepare(
        `INSERT INTO erp_meta (key, value_json, updated_at)
         VALUES (?, ?, ?)
         ON CONFLICT(key) DO UPDATE SET
           value_json = excluded.value_json,
           updated_at = excluded.updated_at`
      )
      .run(key, JSON.stringify(value), updatedAt);
  }

  private bumpStateUpdatedAt(now: number = Date.now()): void {
    const initialized = this.getMetaValue<boolean>('initialized', false);
    if (!initialized) return;
    const prev = this.getMetaValue<number>('updatedAt', 0);
    const next = Math.max(now, prev + 1);
    this.setMetaValue('updatedAt', next, next);
  }

  public getStateVersion(): { initialized: boolean; updatedAt: number; dataVersion: number } {
    const initialized = this.getMetaValue<boolean>('initialized', false);
    const updatedAt = initialized ? this.getMetaValue<number>('updatedAt', 0) : 0;
    let dataVersion = 0;
    try {
      const row = this.db.prepare('PRAGMA data_version').get();
      if (row && typeof row.data_version === 'number') {
        dataVersion = row.data_version;
      }
    } catch {
      dataVersion = 0;
    }
    return { initialized, updatedAt, dataVersion };
  }

  public readFullState(): PersistedServerErpState | null {
    const initialized = this.getMetaValue<boolean>('initialized', false);
    if (!initialized) return null;

    const updatedAt = this.getMetaValue<number>('updatedAt', Date.now());
    const academicSession = this.getMetaValue<string>('academicSession', '2025-2026');
    const selectedClass = this.getMetaValue<string>('selectedClass', 'Diamond');
    const selectedExam = this.getMetaValue<string>('selectedExam', 'SA-1');
    const liveExamIdRaw = this.getMetaValue<string | undefined>('liveExamId', undefined);
    const liveCoScholasticExamIdsRaw = this.getMetaValue<string[] | undefined>(
      'liveCoScholasticExamIds',
      undefined
    );
    const lastModifiedBy = this.getMetaValue<string | undefined>('lastModifiedBy', undefined);
    const lastModifiedRole = this.getMetaValue<string | undefined>('lastModifiedRole', undefined);
    const integrityHmac = this.getMetaValue<string | undefined>('integrityHmac', undefined);

    const classRows = this.db
      .prepare('SELECT data_json FROM classes ORDER BY sort_order ASC, id ASC')
      .all();
    const classes: ClassDefinition[] = classRows
      .map((r) => safeJsonParse<ClassDefinition | null>(r.data_json, null))
      .filter((c): c is ClassDefinition => Boolean(c));

    const examRows = this.db
      .prepare('SELECT exam_id, data_json FROM exam_configs ORDER BY sort_order ASC, exam_id ASC')
      .all();
    const examConfigs: Record<string, ExamConfig> = {};
    for (const r of examRows) {
      const parsed = safeJsonParse<ExamConfig | null>(r.data_json, null);
      if (parsed && typeof r.exam_id === 'string') {
        examConfigs[r.exam_id] = parsed;
      }
    }

    const studentRows = this.db
      .prepare('SELECT data_json FROM students ORDER BY sort_order ASC, id ASC')
      .all();
    const students: StudentReportRow[] = studentRows
      .map((r) => safeJsonParse<StudentReportRow | null>(r.data_json, null))
      .filter((s): s is StudentReportRow => Boolean(s));

    const markRows = this.db
      .prepare('SELECT exam_id, student_id, subject_name, raw_value, breakdown_json FROM exam_marks')
      .all();
    const examMarksStore: ExamMarksStore = {};
    const examBreakdownsStore: ExamBreakdownsStore = {};
    for (const r of markRows) {
      const examId = String(r.exam_id);
      const studentId = String(r.student_id);
      const subjectName = String(r.subject_name);
      if (!examMarksStore[examId]) examMarksStore[examId] = {};
      if (!examMarksStore[examId][studentId]) examMarksStore[examId][studentId] = {};
      examMarksStore[examId][studentId][subjectName] = decodeMarkValue(r.raw_value);

      if (typeof r.breakdown_json === 'string' && r.breakdown_json) {
        const bd = safeJsonParse<SubjectBreakdown | null>(r.breakdown_json, null);
        if (bd) {
          if (!examBreakdownsStore[examId]) examBreakdownsStore[examId] = {};
          if (!examBreakdownsStore[examId][studentId]) examBreakdownsStore[examId][studentId] = {};
          examBreakdownsStore[examId][studentId][subjectName] = bd;
        }
      }
    }

    const remarkRows = this.db
      .prepare('SELECT exam_id, student_id, custom_remarks, subject_remarks_json FROM exam_remarks')
      .all();
    const examRemarksStore: ExamRemarksStore = {};
    for (const r of remarkRows) {
      const examId = String(r.exam_id);
      const studentId = String(r.student_id);
      if (!examRemarksStore[examId]) examRemarksStore[examId] = {};
      examRemarksStore[examId][studentId] = {
        customRemarks: typeof r.custom_remarks === 'string' ? r.custom_remarks : '',
        subjectRemarks: safeJsonParse<Record<string, string>>(r.subject_remarks_json, {}),
      };
    }

    const reportCardTemplates = this.listTemplates();

    const assignRows = this.db
      .prepare('SELECT exam_id, template_id FROM exam_template_assignments')
      .all();
    const examTemplateAssignments: ExamTemplateAssignmentMap = {};
    for (const r of assignRows) {
      if (typeof r.exam_id === 'string' && typeof r.template_id === 'string') {
        examTemplateAssignments[r.exam_id] = r.template_id;
      }
    }

    const resolvedLiveExamId = resolveLiveExamId({
      liveExamId: liveExamIdRaw,
      selectedExam,
      examConfigs,
    });

    const state: PersistedServerErpState = {
      version: 1,
      initialized: true,
      updatedAt,
      academicSession,
      selectedClass,
      selectedExam,
      liveExamId: resolvedLiveExamId,
      ...(Array.isArray(liveCoScholasticExamIdsRaw)
        ? {
            liveCoScholasticExamIds: resolveLiveCoScholasticExamIds({
              liveCoScholasticExamIds: liveCoScholasticExamIdsRaw,
              liveExamId: resolvedLiveExamId,
              examConfigs,
            }),
          }
        : {}),
      classes,
      examConfigs,
      students,
      examMarksStore,
      examBreakdownsStore,
      examRemarksStore,
      ...(reportCardTemplates.length > 0 ? { reportCardTemplates } : {}),
      ...(Object.keys(examTemplateAssignments).length > 0 ? { examTemplateAssignments } : {}),
      ...(lastModifiedBy ? { lastModifiedBy } : {}),
      ...(lastModifiedRole ? { lastModifiedRole } : {}),
      ...(integrityHmac ? { integrityHmac } : {}),
    };

    return state;
  }

  public writeFullState(state: PersistedServerErpState, options?: FullStateWriteOptions): void {
    const now = typeof state.updatedAt === 'number' && state.updatedAt > 0 ? state.updatedAt : Date.now();
    const wasInitialized = this.getMetaValue<boolean>('initialized', false);
    const seedOnly = !wasInitialized || Boolean(options?.skipAuditTracking);
    const actor = options?.actor || state.lastModifiedBy || 'admin';
    const role = options?.role || state.lastModifiedRole || 'admin';
    const source = options?.source || '';

    const studentLabels = new Map<string, string>();
    for (const stu of state.students || []) {
      if (!stu?.id) continue;
      const rollPart = stu.rollNo ? ` (Roll ${stu.rollNo})` : '';
      studentLabels.set(stu.id, stu.name ? `${stu.name}${rollPart}` : stu.id);
    }

    this.runInTransaction(() => {
      // 1. Metadata
      this.setMetaValue('version', 1, now);
      this.setMetaValue('initialized', Boolean(state.initialized), now);
      this.setMetaValue('updatedAt', now, now);
      if (typeof state.academicSession === 'string' && state.academicSession.trim()) {
        this.setMetaValue('academicSession', state.academicSession.trim().slice(0, 48), now);
      } else if (!this.getMetaValue<string | null>('academicSession', null)) {
        this.setMetaValue('academicSession', '2025-2026', now);
      }
      this.setMetaValue('selectedClass', state.selectedClass || 'Diamond', now);
      this.setMetaValue('selectedExam', state.selectedExam || 'SA-1', now);
      const resolvedLiveForWrite = resolveLiveExamId({
        liveExamId: state.liveExamId,
        selectedExam: state.selectedExam,
        examConfigs: state.examConfigs,
      });
      this.setMetaValue('liveExamId', resolvedLiveForWrite, now);
      if (Array.isArray(state.liveCoScholasticExamIds)) {
        this.setMetaValue(
          'liveCoScholasticExamIds',
          resolveLiveCoScholasticExamIds({
            liveCoScholasticExamIds: state.liveCoScholasticExamIds,
            liveExamId: resolvedLiveForWrite,
            examConfigs: state.examConfigs,
          }),
          now
        );
      }
      if (state.lastModifiedBy !== undefined) {
        this.setMetaValue('lastModifiedBy', state.lastModifiedBy, now);
      }
      if (state.lastModifiedRole !== undefined) {
        this.setMetaValue('lastModifiedRole', state.lastModifiedRole, now);
      }
      if (state.integrityHmac !== undefined) {
        this.setMetaValue('integrityHmac', state.integrityHmac, now);
      }

      // 2. Classes
      this.db.exec('DELETE FROM classes;');
      const insertClass = this.db.prepare(
        `INSERT INTO classes (id, name, section, sort_order, data_json, updated_at)
         VALUES (?, ?, ?, ?, ?, ?)`
      );
      (state.classes || []).forEach((cls, idx) => {
        const clsId = cls.id || `${cls.grade || ''}-${cls.section || idx}`;
        insertClass.run(
          clsId,
          cls.grade || clsId,
          cls.section || clsId,
          idx,
          JSON.stringify(cls),
          now
        );
      });

      // 3. Exam configs
      this.db.exec('DELETE FROM exam_configs;');
      const insertExam = this.db.prepare(
        `INSERT INTO exam_configs (exam_id, code, title, sort_order, data_json, updated_at)
         VALUES (?, ?, ?, ?, ?, ?)`
      );
      Object.entries(state.examConfigs || {}).forEach(([examId, cfg], idx) => {
        insertExam.run(
          examId,
          cfg.code || examId,
          cfg.name || examId,
          idx,
          JSON.stringify(cfg),
          now
        );
      });

      // 4. Students
      this.db.exec('DELETE FROM students;');
      const insertStudent = this.db.prepare(
        `INSERT INTO students (
           id, roll_no, name, class_section, father_name, mother_name,
           house, photo_url, sort_order, data_json, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );
      (state.students || []).forEach((stu, idx) => {
        insertStudent.run(
          stu.id,
          stu.rollNo || '',
          stu.name || '',
          stu.section || '',
          stu.fatherName || '',
          stu.motherName || '',
          stu.house || '',
          stu.photoUrl || null,
          idx,
          JSON.stringify(stu),
          now
        );
      });

      // 5. Exam marks & breakdowns (merged by composite key)
      if (options?.skipAuditTracking) {
        this.db.exec('DELETE FROM mark_cell_audit;');
      }
      this.db.exec('DELETE FROM exam_marks;');
      const insertMark = this.db.prepare(
        `INSERT INTO exam_marks (
           exam_id, student_id, subject_name, raw_value, breakdown_json, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?)`
      );
      const examIds = new Set<string>([
        ...Object.keys(state.examMarksStore || {}),
        ...Object.keys(state.examBreakdownsStore || {}),
      ]);
      const studentSections = new Map<string, string>();
      for (const stu of state.students || []) {
        if (stu?.id) {
          studentSections.set(stu.id, stu.section || '');
        }
      }
      const deleteDisallowedAudit = this.db.prepare(
        `DELETE FROM mark_cell_audit
         WHERE exam_id = ? AND student_id = ? AND subject_name = ? AND component_key != '_total'`
      );

      for (const examId of examIds) {
        const marksByStu = state.examMarksStore?.[examId] || {};
        const bdsByStu = state.examBreakdownsStore?.[examId] || {};
        const examCfg = state.examConfigs?.[examId];
        const studentIds = new Set<string>([
          ...Object.keys(marksByStu),
          ...Object.keys(bdsByStu),
        ]);
        for (const studentId of studentIds) {
          const stuMarks = marksByStu[studentId] || {};
          const stuBds = bdsByStu[studentId] || {};
          const subjects = new Set<string>([
            ...Object.keys(stuMarks),
            ...Object.keys(stuBds),
          ]);
          const studentLabel = studentLabels.get(studentId) || studentId;
          const studentSection = studentSections.get(studentId) || '';
          for (const subjectName of subjects) {
            const rawVal = encodeMarkValue(stuMarks[subjectName]);
            const bdObj = stuBds[subjectName];
            const bdJson = bdObj ? JSON.stringify(bdObj) : null;
            insertMark.run(examId, studentId, subjectName, rawVal, bdJson, now);

            const allowedCompKeys = this.resolveAllowedAuditComponentKeys(
              examCfg,
              studentSection,
              state.classes || [],
              subjectName
            );

            if (allowedCompKeys !== null && allowedCompKeys.size === 0) {
              deleteDisallowedAudit.run(examId, studentId, subjectName);
              this.trackMarkCellAudit({
                examId,
                studentId,
                studentLabel,
                subjectName,
                componentKey: '_total',
                nextRawValue: stuMarks[subjectName],
                actor,
                role,
                source,
                now,
                seedOnly,
              });
              continue;
            }

            let anyCompEmittedAudit = false;
            if (bdObj && typeof bdObj === 'object') {
              for (const [compKey, compVal] of Object.entries(bdObj)) {
                if (allowedCompKeys !== null && !allowedCompKeys.has(compKey)) {
                  continue;
                }
                if (
                  compVal !== null &&
                  compVal !== undefined &&
                  typeof compVal !== 'number' &&
                  typeof compVal !== 'string'
                ) {
                  continue;
                }
                const compRes = this.trackMarkCellAudit({
                  examId,
                  studentId,
                  studentLabel,
                  subjectName,
                  componentKey: compKey,
                  nextRawValue: compVal as number | 'AB' | string | null | undefined,
                  actor,
                  role,
                  source,
                  now,
                  seedOnly,
                  suppressAuditLog: false,
                });
                if (compRes.emittedAuditEvent) {
                  anyCompEmittedAudit = true;
                }
              }
            }

            this.trackMarkCellAudit({
              examId,
              studentId,
              studentLabel,
              subjectName,
              componentKey: '_total',
              nextRawValue: stuMarks[subjectName],
              actor,
              role,
              source,
              now,
              seedOnly,
              suppressAuditLog: anyCompEmittedAudit,
            });
          }
        }
      }

      // 6. Exam remarks
      this.db.exec('DELETE FROM exam_remarks;');
      const insertRemark = this.db.prepare(
        `INSERT INTO exam_remarks (
           exam_id, student_id, custom_remarks, subject_remarks_json, updated_at
         ) VALUES (?, ?, ?, ?, ?)`
      );
      for (const [examId, byStu] of Object.entries(state.examRemarksStore || {})) {
        for (const [studentId, rem] of Object.entries(byStu || {})) {
          insertRemark.run(
            examId,
            studentId,
            rem?.customRemarks || '',
            JSON.stringify(rem?.subjectRemarks || {}),
            now
          );
        }
      }

      // 7. Word report card templates (only replace when explicitly included in payload)
      if (Array.isArray(state.reportCardTemplates)) {
        this.db.exec('DELETE FROM word_templates;');
        const insertTpl = this.db.prepare(
          `INSERT INTO word_templates (id, name, sort_order, template_json, updated_at)
           VALUES (?, ?, ?, ?, ?)`
        );
        state.reportCardTemplates.forEach((tpl, idx) => {
          insertTpl.run(tpl.id, tpl.name || tpl.id, idx, JSON.stringify(tpl), now);
        });
      }

      // 8. Exam template assignments (only replace when explicitly included in payload)
      if (state.examTemplateAssignments !== undefined) {
        this.db.exec('DELETE FROM exam_template_assignments;');
        const insertAssign = this.db.prepare(
          `INSERT INTO exam_template_assignments (exam_id, template_id, updated_at)
           VALUES (?, ?, ?)`
        );
        for (const [examId, templateId] of Object.entries(state.examTemplateAssignments || {})) {
          if (examId && templateId) {
            insertAssign.run(examId, templateId, now);
          }
        }
      }
    });
    this.checkpointWalQuietly('PASSIVE');
  }

  public applyMarkDeltas(params: ApplyDeltaSqlParams): EditedMarkCellRecord[] {
    const { nextState, deltas, actor, role } = params;
    const source = params.source || '';
    const now = nextState.updatedAt || Date.now();
    const editedCells: EditedMarkCellRecord[] = [];
    const flaggedTotalTransitions = new Set<string>();

    const studentsById = new Map<string, { stu: StudentReportRow; idx: number }>();
    nextState.students.forEach((stu, idx) => {
      studentsById.set(stu.id, { stu, idx });
    });

    this.runInTransaction(() => {
      // Update metadata stamp & HMAC
      this.setMetaValue('updatedAt', now, now);
      if (nextState.lastModifiedBy !== undefined) {
        this.setMetaValue('lastModifiedBy', nextState.lastModifiedBy, now);
      }
      if (nextState.lastModifiedRole !== undefined) {
        this.setMetaValue('lastModifiedRole', nextState.lastModifiedRole, now);
      }
      if (nextState.integrityHmac !== undefined) {
        this.setMetaValue('integrityHmac', nextState.integrityHmac, now);
      }

      const upsertMark = this.db.prepare(
        `INSERT INTO exam_marks (
           exam_id, student_id, subject_name, raw_value, breakdown_json, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(exam_id, student_id, subject_name) DO UPDATE SET
           raw_value = excluded.raw_value,
           breakdown_json = excluded.breakdown_json,
           updated_at = excluded.updated_at`
      );

      const upsertRemark = this.db.prepare(
        `INSERT INTO exam_remarks (
           exam_id, student_id, custom_remarks, subject_remarks_json, updated_at
         ) VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(exam_id, student_id) DO UPDATE SET
           custom_remarks = excluded.custom_remarks,
           subject_remarks_json = excluded.subject_remarks_json,
           updated_at = excluded.updated_at`
      );

      const upsertStudent = this.db.prepare(
        `INSERT INTO students (
           id, roll_no, name, class_section, father_name, mother_name,
           house, photo_url, sort_order, data_json, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           roll_no = excluded.roll_no,
           name = excluded.name,
           class_section = excluded.class_section,
           father_name = excluded.father_name,
           mother_name = excluded.mother_name,
           house = excluded.house,
           photo_url = excluded.photo_url,
           sort_order = excluded.sort_order,
           data_json = excluded.data_json,
           updated_at = excluded.updated_at`
      );

      const deleteStudentRow = this.db.prepare('DELETE FROM students WHERE id = ?');
      const deleteStudentMarks = this.db.prepare('DELETE FROM exam_marks WHERE student_id = ?');
      const deleteStudentMarkAudit = this.db.prepare(
        'DELETE FROM mark_cell_audit WHERE student_id = ?'
      );
      const deleteStudentRemarks = this.db.prepare('DELETE FROM exam_remarks WHERE student_id = ?');

      const upsertExamConfig = this.db.prepare(
        `INSERT INTO exam_configs (
           exam_id, code, title, sort_order, data_json, updated_at
         ) VALUES (
           ?, ?, ?,
           COALESCE((SELECT sort_order FROM exam_configs WHERE exam_id = ?), (SELECT COUNT(*) FROM exam_configs)),
           ?, ?
         )
         ON CONFLICT(exam_id) DO UPDATE SET
           code = excluded.code,
           title = excluded.title,
           data_json = excluded.data_json,
           updated_at = excluded.updated_at`
      );

      const deleteSingleScoreComponents = this.db.prepare(
        `DELETE FROM mark_cell_audit
         WHERE exam_id = ? AND student_id = ? AND subject_name = ? AND component_key != '_total'`
      );

      const touchedStudentIds = new Set<string>();
      const deletedStudentIds = new Set<string>();
      const touchedExamConfigIds = new Set<string>();
      const touchedMarkKeys = new Set<string>();
      const touchedRemarkKeys = new Set<string>();

      // Track rich human-readable work metadata for the activity log
      let nonPost1hMarkCount = 0;
      let totalPost1hAuditEvents = 0;
      const summarySubjects = new Set<string>();
      const summaryExamIds = new Set<string>();
      const summarySections = new Set<string>();
      let singleMarkDetail: {
        studentLabel: string;
        subjectName: string;
        examId: string;
        valueLabel: string;
        section?: string;
      } | null = null;
      let remarksCount = 0;
      let singleRemarkStudent: string | null = null;
      let studentPatchesCount = 0;
      let studentUpsertsCount = 0;
      let singleUpsertStudent: string | null = null;
      let liveExamChangedTo: string | null = null;

      for (const delta of deltas) {
        if (!delta || typeof delta !== 'object') continue;

        if (delta.kind === 'student_upsert') {
          if (delta.student?.id && studentsById.has(delta.student.id)) {
            touchedStudentIds.add(delta.student.id);
            deletedStudentIds.delete(delta.student.id);
            studentUpsertsCount += 1;
            const s = delta.student;
            singleUpsertStudent = s.name
              ? `${s.name}${s.section ? ` (${s.section})` : ''}`
              : s.id;
          }
          continue;
        }

        if (delta.kind === 'student_delete') {
          if (delta.studentId && !studentsById.has(delta.studentId)) {
            deletedStudentIds.add(delta.studentId);
            touchedStudentIds.delete(delta.studentId);
          }
          continue;
        }

        if (delta.kind === 'exam_config_upsert') {
          if (delta.examId && nextState.examConfigs?.[delta.examId]) {
            touchedExamConfigIds.add(delta.examId);
          }
          continue;
        }

        if (delta.kind === 'live_exam_change') {
          if (nextState.liveExamId) {
            this.setMetaValue('liveExamId', nextState.liveExamId, now);
            liveExamChangedTo = nextState.liveExamId;
          }
          continue;
        }

        if (delta.kind === 'live_coscholastic_exams_change') {
          if (Array.isArray(nextState.liveCoScholasticExamIds)) {
            this.setMetaValue('liveCoScholasticExamIds', nextState.liveCoScholasticExamIds, now);
          }
          continue;
        }

        if (!('studentId' in delta) || !delta.studentId) continue;
        const entry = studentsById.get(delta.studentId);
        if (!entry) continue;

        if (delta.kind === 'subject_mark' || delta.kind === 'internal_breakdown') {
          const examId = delta.examId;
          summaryExamIds.add(examId);
          if (entry.stu.section) summarySections.add(entry.stu.section);
          if (delta.subject) {
            summarySubjects.add(delta.subject);
          }
          const byStu = nextState.examMarksStore?.[examId]?.[delta.studentId] || {};
          const bdByStu = nextState.examBreakdownsStore?.[examId]?.[delta.studentId] || {};
          const examCfg = nextState.examConfigs?.[examId];
          const studentLabel = entry.stu.name
            ? `${entry.stu.name}${entry.stu.rollNo ? ` (Roll ${entry.stu.rollNo})` : ''}`
            : delta.studentId;
          const subjectNames = delta.subject
            ? new Set<string>([delta.subject])
            : new Set<string>([
                ...Object.keys(byStu),
                ...Object.keys(bdByStu),
              ]);

          for (const subName of subjectNames) {
            const compositeKey = `${examId}::${delta.studentId}::${subName}`;
            if (touchedMarkKeys.has(compositeKey)) continue;
            touchedMarkKeys.add(compositeKey);
            const val = byStu[subName];
            const bdObj = bdByStu[subName];
            upsertMark.run(
              examId,
              delta.studentId,
              subName,
              encodeMarkValue(val),
              bdObj ? JSON.stringify(bdObj) : null,
              now
            );

            const allowedCompKeys = this.resolveAllowedAuditComponentKeys(
              examCfg,
              entry.stu.section,
              nextState.classes || [],
              subName
            );

            if (allowedCompKeys !== null && allowedCompKeys.size === 0) {
              // Single-score subject (e.g. PT-1..PT-4): ONLY track '_total'
              deleteSingleScoreComponents.run(examId, delta.studentId, subName);
              const totalAudit = this.trackMarkCellAudit({
                examId,
                studentId: delta.studentId,
                studentLabel,
                subjectName: subName,
                componentKey: '_total',
                nextRawValue: val,
                actor,
                role,
                source,
                now,
              });
              if (totalAudit.emittedAuditEvent) {
                totalPost1hAuditEvents += 1;
              } else if (!delta.subject || delta.subject === subName) {
                nonPost1hMarkCount += 1;
                summarySubjects.add(subName);
                singleMarkDetail = {
                  studentLabel,
                  subjectName: subName,
                  examId,
                  valueLabel: normalizeMarkValueForAudit(val),
                  section: entry.stu.section || undefined,
                };
              }
              if (totalAudit.record) {
                editedCells.push(totalAudit.record);
              }
              continue;
            }

            if (delta.kind === 'internal_breakdown' && allowedCompKeys !== null && allowedCompKeys.size > 0) {
              // Component edit: track configured components first (with full audit log), then sync '_total' without duplicate log
              let anyCompEmittedAudit = false;
              if (bdObj && typeof bdObj === 'object') {
                for (const [compKey, compVal] of Object.entries(bdObj)) {
                  if (!allowedCompKeys.has(compKey)) continue;
                  if (
                    compVal !== null &&
                    compVal !== undefined &&
                    typeof compVal !== 'number' &&
                    typeof compVal !== 'string'
                  ) {
                    continue;
                  }
                  const compAudit = this.trackMarkCellAudit({
                    examId,
                    studentId: delta.studentId,
                    studentLabel,
                    subjectName: subName,
                    componentKey: compKey,
                    nextRawValue: compVal as number | 'AB' | string | null | undefined,
                    actor,
                    role,
                    source,
                    now,
                    suppressAuditLog: false,
                  });
                  if (compAudit.emittedAuditEvent) {
                    anyCompEmittedAudit = true;
                    totalPost1hAuditEvents += 1;
                  }
                  if (compAudit.record) {
                    editedCells.push(compAudit.record);
                  }
                }
              }
              const totalAudit = this.trackMarkCellAudit({
                examId,
                studentId: delta.studentId,
                studentLabel,
                subjectName: subName,
                componentKey: '_total',
                nextRawValue: val,
                actor,
                role,
                source,
                now,
                suppressAuditLog: anyCompEmittedAudit,
              });
              if (!anyCompEmittedAudit && totalAudit.emittedAuditEvent) {
                totalPost1hAuditEvents += 1;
              } else if (!anyCompEmittedAudit && !totalAudit.emittedAuditEvent && delta.subject === subName) {
                nonPost1hMarkCount += 1;
                summarySubjects.add(subName);
                singleMarkDetail = {
                  studentLabel,
                  subjectName: subName,
                  examId,
                  valueLabel: normalizeMarkValueForAudit(val),
                  section: entry.stu.section || undefined,
                };
              }
              if (totalAudit.record) {
                editedCells.push(totalAudit.record);
              }
              continue;
            }

            // Total-cell edit (All Subjects grid) or fallback config without explicit component list
            const totalAudit = this.trackMarkCellAudit({
              examId,
              studentId: delta.studentId,
              studentLabel,
              subjectName: subName,
              componentKey: '_total',
              nextRawValue: val,
              actor,
              role,
              source,
              now,
            });
            let emittedForThisSub = false;
            if (totalAudit.emittedAuditEvent) {
              flaggedTotalTransitions.add(compositeKey);
              totalPost1hAuditEvents += 1;
              emittedForThisSub = true;
            }
            if (totalAudit.record) {
              editedCells.push(totalAudit.record);
            }

            if (bdObj && typeof bdObj === 'object') {
              for (const [compKey, compVal] of Object.entries(bdObj)) {
                if (allowedCompKeys !== null && !allowedCompKeys.has(compKey)) {
                  continue;
                }
                if (
                  compVal !== null &&
                  compVal !== undefined &&
                  typeof compVal !== 'number' &&
                  typeof compVal !== 'string'
                ) {
                  continue;
                }
                const shouldSuppressCompLog =
                  allowedCompKeys !== null
                    ? flaggedTotalTransitions.has(compositeKey)
                    : compKey === 'writtenExam' && flaggedTotalTransitions.has(compositeKey);
                const compAudit = this.trackMarkCellAudit({
                  examId,
                  studentId: delta.studentId,
                  studentLabel,
                  subjectName: subName,
                  componentKey: compKey,
                  nextRawValue: compVal as number | 'AB' | string | null | undefined,
                  actor,
                  role,
                  source,
                  now,
                  suppressAuditLog: shouldSuppressCompLog,
                });
                if (!shouldSuppressCompLog && compAudit.emittedAuditEvent) {
                  totalPost1hAuditEvents += 1;
                  emittedForThisSub = true;
                }
                if (compAudit.record) {
                  editedCells.push(compAudit.record);
                }
              }
            }
            if (!emittedForThisSub && (!delta.subject || delta.subject === subName)) {
              nonPost1hMarkCount += 1;
              summarySubjects.add(subName);
              singleMarkDetail = {
                studentLabel,
                subjectName: subName,
                examId,
                valueLabel: normalizeMarkValueForAudit(val),
                section: entry.stu.section || undefined,
              };
            }
          }
          if (examId === nextState.selectedExam) {
            touchedStudentIds.add(delta.studentId);
          }
        } else if (delta.kind === 'student_remark') {
          const examId =
            delta.examId && nextState.examConfigs?.[delta.examId]
              ? delta.examId
              : nextState.selectedExam;
          const remObj = nextState.examRemarksStore?.[examId]?.[delta.studentId];
          const remKey = `${examId}::${delta.studentId}`;
          if (remObj && !touchedRemarkKeys.has(remKey)) {
            touchedRemarkKeys.add(remKey);
            summaryExamIds.add(examId);
            remarksCount += 1;
            singleRemarkStudent = entry.stu.name
              ? `${entry.stu.name}${entry.stu.rollNo ? ` (Roll ${entry.stu.rollNo})` : ''}`
              : delta.studentId;
            upsertRemark.run(
              examId,
              delta.studentId,
              remObj.customRemarks || '',
              JSON.stringify(remObj.subjectRemarks || {}),
              now
            );
          }
          if (examId === nextState.selectedExam) {
            touchedStudentIds.add(delta.studentId);
          }
        } else if (delta.kind === 'student_patch') {
          touchedStudentIds.add(delta.studentId);
          studentPatchesCount += 1;
        }
      }

      for (const delId of deletedStudentIds) {
        deleteStudentMarks.run(delId);
        deleteStudentMarkAudit.run(delId);
        deleteStudentRemarks.run(delId);
        deleteStudentRow.run(delId);
      }

      for (const exId of touchedExamConfigIds) {
        const cfg = nextState.examConfigs?.[exId];
        if (!cfg) continue;
        upsertExamConfig.run(
          exId,
          cfg.code || exId,
          cfg.name || exId,
          exId,
          JSON.stringify(cfg),
          now
        );
      }

      for (const stuId of touchedStudentIds) {
        const entry = studentsById.get(stuId);
        if (!entry) continue;
        const { stu, idx } = entry;
        upsertStudent.run(
          stu.id,
          stu.rollNo || '',
          stu.name || '',
          stu.section || '',
          stu.fatherName || '',
          stu.motherName || '',
          stu.house || '',
          stu.photoUrl || null,
          idx,
          JSON.stringify(stu),
          now
        );
      }

      const hasOtherWork =
        nonPost1hMarkCount > 0 ||
        remarksCount > 0 ||
        studentPatchesCount > 0 ||
        studentUpsertsCount > 0 ||
        deletedStudentIds.size > 0 ||
        touchedExamConfigIds.size > 0 ||
        liveExamChangedTo !== null;

      // Avoid duplicate noise when every single change in this batch already logged a detailed `marks.edited` alert
      if (hasOtherWork || totalPost1hAuditEvents === 0) {
        const workSummary = summarizeMarkDeltasForAudit({
          marksCount: nonPost1hMarkCount,
          subjects: Array.from(summarySubjects),
          examIds: Array.from(summaryExamIds),
          sections: Array.from(summarySections),
          singleMarkDetail,
          remarksCount,
          singleRemarkStudent,
          studentPatchesCount,
          studentUpsertsCount,
          singleUpsertStudent,
          studentDeletesCount: deletedStudentIds.size,
          examConfigIds: Array.from(touchedExamConfigIds),
          liveExamChangedTo,
        });

        this.db
          .prepare(
            `INSERT INTO audit_logs (actor, role, action, entity_type, entity_id, summary, source, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .run(
            actor,
            role,
            'delta_update',
            'marks',
            Array.from(touchedStudentIds)
              .concat(Array.from(deletedStudentIds))
              .concat(Array.from(touchedExamConfigIds))
              .slice(0, 5)
              .join(',') || 'batch',
            workSummary,
            source,
            now
          );
      }

      this.pruneAuditLogsOlderThan(AUDIT_RETENTION_MS, now);
    });

    this.checkpointWalQuietly('PASSIVE');
    return editedCells;
  }

  public clearErpData(): void {
    this.runInTransaction(() => {
      this.db.exec(`
        DELETE FROM erp_meta;
        DELETE FROM classes;
        DELETE FROM exam_configs;
        DELETE FROM students;
        DELETE FROM exam_marks;
        DELETE FROM mark_cell_audit;
        DELETE FROM exam_remarks;
        DELETE FROM word_templates;
        DELETE FROM exam_template_assignments;
      `);
    });
    this.checkpointWalQuietly('TRUNCATE');
  }

  public listTemplates(): ReportCardTemplateConfig[] {
    const rows = this.db
      .prepare('SELECT template_json FROM word_templates ORDER BY sort_order ASC, updated_at DESC')
      .all();
    return rows
      .map((r) => safeJsonParse<ReportCardTemplateConfig | null>(r.template_json, null))
      .filter((t): t is ReportCardTemplateConfig => Boolean(t));
  }

  public upsertTemplate(template: ReportCardTemplateConfig): void {
    const now = Date.now();
    this.db
      .prepare(
        `INSERT INTO word_templates (id, name, sort_order, template_json, updated_at)
         VALUES (?, ?, COALESCE((SELECT sort_order FROM word_templates WHERE id = ?), (SELECT COUNT(*) FROM word_templates)), ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           name = excluded.name,
           template_json = excluded.template_json,
           updated_at = excluded.updated_at`
      )
      .run(template.id, template.name || template.id, template.id, JSON.stringify(template), now);
    this.bumpStateUpdatedAt(now);
  }

  public deleteTemplate(templateId: string): boolean {
    const res = this.db
      .prepare('DELETE FROM word_templates WHERE id = ?')
      .run(templateId) as { changes?: number } | undefined;
    const deleted = Boolean(res && typeof res.changes === 'number' && res.changes > 0);
    if (deleted) {
      this.bumpStateUpdatedAt(Date.now());
    }
    return deleted;
  }

  public getExamTemplateAssignments(): Record<string, string> {
    const rows = this.db
      .prepare('SELECT exam_id, template_id FROM exam_template_assignments')
      .all();
    const out: Record<string, string> = {};
    for (const r of rows) {
      if (typeof r.exam_id === 'string' && typeof r.template_id === 'string') {
        out[r.exam_id] = r.template_id;
      }
    }
    return out;
  }

  public setExamTemplateAssignment(examId: string, templateId: string | null): void {
    const now = Date.now();
    if (!templateId) {
      this.db.prepare('DELETE FROM exam_template_assignments WHERE exam_id = ?').run(examId);
      this.bumpStateUpdatedAt(now);
      return;
    }
    this.db
      .prepare(
        `INSERT INTO exam_template_assignments (exam_id, template_id, updated_at)
         VALUES (?, ?, ?)
         ON CONFLICT(exam_id) DO UPDATE SET
           template_id = excluded.template_id,
           updated_at = excluded.updated_at`
      )
      .run(examId, templateId, now);
    this.bumpStateUpdatedAt(now);
  }

  public hasTeacherAccounts(): boolean {
    const row = this.db.prepare('SELECT COUNT(*) AS cnt FROM teacher_users').get();
    return Boolean(row && Number(row.cnt || 0) > 0);
  }

  public listTeacherAccounts(): StoredTeacherAccountRecord[] {
    const rows = this.db
      .prepare('SELECT data_json FROM teacher_users ORDER BY sort_order ASC, id ASC')
      .all();
    return rows
      .map((r) => safeJsonParse<StoredTeacherAccountRecord | null>(r.data_json, null))
      .filter((t): t is StoredTeacherAccountRecord => Boolean(t));
  }

  public replaceTeacherAccounts(accounts: StoredTeacherAccountRecord[]): void {
    this.runInTransaction(() => {
      this.db.exec('DELETE FROM teacher_users;');
      const insertStmt = this.db.prepare(
        `INSERT INTO teacher_users (
           id, username, name, password_hash_hex, data_json, sort_order, created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      );
      accounts.forEach((acc, idx) => {
        insertStmt.run(
          acc.id,
          acc.username,
          acc.name,
          acc.passwordHashHex,
          JSON.stringify(acc),
          idx,
          acc.createdAt || Date.now(),
          acc.updatedAt || Date.now()
        );
      });
    });
  }

  public findMediaAssetBySha256(sha256: string): MediaAssetRecord | null {
    const row = this.db
      .prepare(
        `SELECT id, sha256, original_name, mime_type, byte_size, category, file_name, created_by, created_at
         FROM media_assets WHERE sha256 = ?`
      )
      .get(sha256);
    if (!row) return null;
    return this.mapMediaAssetRow(row);
  }

  public getMediaAssetById(id: string): MediaAssetRecord | null {
    const row = this.db
      .prepare(
        `SELECT id, sha256, original_name, mime_type, byte_size, category, file_name, created_by, created_at
         FROM media_assets WHERE id = ?`
      )
      .get(id);
    if (!row) return null;
    return this.mapMediaAssetRow(row);
  }

  public listMediaAssets(category?: MediaAssetCategory): MediaAssetRecord[] {
    const rows = category
      ? this.db
          .prepare(
            `SELECT id, sha256, original_name, mime_type, byte_size, category, file_name, created_by, created_at
             FROM media_assets WHERE category = ? ORDER BY created_at DESC LIMIT 250`
          )
          .all(category)
      : this.db
          .prepare(
            `SELECT id, sha256, original_name, mime_type, byte_size, category, file_name, created_by, created_at
             FROM media_assets ORDER BY created_at DESC LIMIT 250`
          )
          .all();
    return rows.map((r) => this.mapMediaAssetRow(r));
  }

  public insertMediaAsset(record: MediaAssetRecord): void {
    this.db
      .prepare(
        `INSERT INTO media_assets (
           id, sha256, original_name, mime_type, byte_size, category, file_name, created_by, created_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        record.id,
        record.sha256,
        record.originalName,
        record.mimeType,
        record.byteSize,
        record.category,
        record.fileName,
        record.createdBy,
        record.createdAt
      );
  }

  public deleteMediaAsset(id: string): boolean {
    const res = this.db
      .prepare('DELETE FROM media_assets WHERE id = ?')
      .run(id) as { changes?: number } | undefined;
    return Boolean(res && typeof res.changes === 'number' && res.changes > 0);
  }

  public appendAuditLog(entry: Omit<AuditLogRecord, 'id'>): void {
    const createdAt =
      typeof entry.createdAt === 'number' && Number.isFinite(entry.createdAt)
        ? Math.floor(entry.createdAt)
        : Date.now();
    this.db
      .prepare(
        `INSERT INTO audit_logs (actor, role, action, entity_type, entity_id, summary, source, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        entry.actor,
        entry.role,
        entry.action,
        entry.entityType,
        entry.entityId,
        entry.summary,
        entry.source || '',
        createdAt
      );
    this.pruneAuditLogsOlderThan(AUDIT_RETENTION_MS, Date.now());
  }

  public listAuditLogs(limit = 50): AuditLogRecord[] {
    return this.listAuditLogsFiltered({ limit });
  }

  public listAuditLogsFiltered(options: AuditLogQueryOptions = {}): AuditLogRecord[] {
    const safeLimit = Math.max(1, Math.min(500, Math.floor(options.limit ?? 50)));
    const rawQuery = (options.query || '').trim().toLowerCase();
    const rawActor = (options.actor || '').trim();
    const rawAction = (options.action || '').trim();
    const rawActions = Array.isArray(options.actions)
      ? options.actions.map((a) => String(a || '').trim()).filter(Boolean)
      : [];

    const clauses: string[] = [];
    const params: unknown[] = [];

    if (rawActor && rawActor !== 'all') {
      clauses.push('actor = ?');
      params.push(rawActor);
    }

    if (rawActions.length > 0) {
      const placeholders = rawActions.map(() => '?').join(', ');
      clauses.push(`action IN (${placeholders})`);
      params.push(...rawActions);
    } else if (rawAction && rawAction !== 'all') {
      clauses.push('action = ?');
      params.push(rawAction);
    }

    if (typeof options.sinceMs === 'number' && Number.isFinite(options.sinceMs) && options.sinceMs > 0) {
      clauses.push('created_at >= ?');
      params.push(Math.floor(options.sinceMs));
    }

    if (rawQuery) {
      const likePattern = `%${rawQuery}%`;
      clauses.push(
        '(LOWER(actor) LIKE ? OR LOWER(action) LIKE ? OR LOWER(summary) LIKE ? OR LOWER(entity_id) LIKE ? OR LOWER(source) LIKE ?)'
      );
      params.push(likePattern, likePattern, likePattern, likePattern, likePattern);
    }

    const whereClause = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
    params.push(safeLimit);

    const sql = `SELECT id, actor, role, action, entity_type, entity_id, summary, source, created_at
         FROM audit_logs ${whereClause} ORDER BY created_at DESC, id DESC LIMIT ?`;

    let rows: Record<string, unknown>[];
    try {
      rows = this.db.prepare(sql).all(...params);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      if (/malformed|corrupt/i.test(msg)) {
        this.db.exec('REINDEX audit_logs;');
        rows = this.db.prepare(sql).all(...params);
      } else {
        throw err;
      }
    }

    return rows.map((r) => ({
      id: Number(r.id),
      actor: String(r.actor),
      role: String(r.role),
      action: String(r.action),
      entityType: String(r.entity_type),
      entityId: String(r.entity_id),
      summary: String(r.summary),
      source: String(r.source || ''),
      createdAt: Number(r.created_at),
    }));
  }

  public getAuditTrailSummary(sinceMs: number = Date.now() - AUDIT_RETENTION_MS): AuditTrailSummaryStats {
    const cutoff = Math.floor(sinceMs);
    const alertActions = getActionsForAuditCategory('alerts') || ['marks.edited'];
    const alertPlaceholders = alertActions.map(() => '?').join(', ');

    const runSummary = (): AuditTrailSummaryStats => {
      const totalsRow = this.db
        .prepare(
          `SELECT
             COUNT(*) AS total_events,
             COUNT(DISTINCT CASE WHEN role != 'anonymous' AND TRIM(actor) != '' THEN actor END) AS active_staff,
             SUM(CASE WHEN action = 'auth.login' THEN 1 ELSE 0 END) AS sign_ins,
             SUM(CASE WHEN action = 'marks.edited' THEN 1 ELSE 0 END) AS post1h_edits,
             SUM(CASE WHEN action IN (${alertPlaceholders}) THEN 1 ELSE 0 END) AS alerts
           FROM audit_logs
           WHERE created_at >= ?`
        )
        .get(...alertActions, cutoff);

      const actorRows = this.db
        .prepare(
          `SELECT DISTINCT actor
           FROM audit_logs
           WHERE created_at >= ? AND TRIM(actor) != ''
           ORDER BY actor ASC
           LIMIT 100`
        )
        .all(cutoff);

      return {
        totalEvents: Number(totalsRow?.total_events || 0),
        activeStaffCount: Number(totalsRow?.active_staff || 0),
        signIns: Number(totalsRow?.sign_ins || 0),
        post1hMarkEdits: Number(totalsRow?.post1h_edits || 0),
        alerts: Number(totalsRow?.alerts || 0),
        actors: actorRows.map((r) => String(r.actor || '')).filter(Boolean),
      };
    };

    try {
      return runSummary();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      if (/malformed|corrupt/i.test(msg)) {
        this.db.exec('REINDEX audit_logs;');
        return runSummary();
      }
      throw err;
    }
  }

  public getLatestLoginTimestampForActor(
    actor: string,
    sinceMs: number = Date.now() - AUDIT_RETENTION_MS
  ): number | null {
    const cleaned = String(actor || '').trim();
    if (!cleaned) return null;
    const cutoff = Math.floor(sinceMs);
    const sql = `SELECT created_at FROM audit_logs
                 WHERE actor = ? AND action = 'auth.login' AND created_at >= ?
                 ORDER BY created_at DESC, id DESC LIMIT 1`;
    try {
      const row = this.db.prepare(sql).get(cleaned, cutoff);
      return row && row.created_at !== undefined && row.created_at !== null
        ? Number(row.created_at)
        : null;
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      if (/malformed|corrupt/i.test(msg)) {
        this.db.exec('REINDEX audit_logs;');
        const row = this.db.prepare(sql).get(cleaned, cutoff);
        return row && row.created_at !== undefined && row.created_at !== null
          ? Number(row.created_at)
          : null;
      }
      return null;
    }
  }

  public pruneOldAuditLogs(keepCount = 500): number {
    const safeKeep = Math.max(10, Math.min(10000, Math.floor(keepCount)));
    const res = this.db
      .prepare(
        `DELETE FROM audit_logs
         WHERE id NOT IN (
           SELECT id FROM audit_logs ORDER BY created_at DESC, id DESC LIMIT ?
         )`
      )
      .run(safeKeep) as { changes?: number } | undefined;
    return res && typeof res.changes === 'number' ? res.changes : 0;
  }

  public pruneAuditLogsOlderThan(
    maxAgeMs: number = AUDIT_RETENTION_MS,
    nowMs: number = Date.now()
  ): { deletedLogs: number; clearedEditedFlags: number } {
    const safeAgeMs = Math.max(1000, Math.floor(maxAgeMs));
    const cutoff = Math.floor(nowMs) - safeAgeMs;

    const delRes = this.db
      .prepare('DELETE FROM audit_logs WHERE created_at < ?')
      .run(cutoff) as { changes?: number } | undefined;

    const clearRes = this.db
      .prepare(
        `UPDATE mark_cell_audit
         SET edited_after_1h = 0, edited_at = NULL, prev_value = '', new_value = ''
         WHERE edited_after_1h = 1 AND edited_at IS NOT NULL AND edited_at < ?`
      )
      .run(cutoff) as { changes?: number } | undefined;

    return {
      deletedLogs: delRes && typeof delRes.changes === 'number' ? delRes.changes : 0,
      clearedEditedFlags: clearRes && typeof clearRes.changes === 'number' ? clearRes.changes : 0,
    };
  }

  public listEditedMarkCells(
    filters: {
      examId?: string;
      studentId?: string;
      onlyEditedAfter1h?: boolean;
    } = {}
  ): EditedMarkCellRecord[] {
    const clauses: string[] = [];
    const params: unknown[] = [];

    if (filters.examId && filters.examId.trim()) {
      clauses.push('exam_id = ?');
      params.push(filters.examId.trim());
    }
    if (filters.studentId && filters.studentId.trim()) {
      clauses.push('student_id = ?');
      params.push(filters.studentId.trim());
    }
    if (filters.onlyEditedAfter1h) {
      clauses.push('edited_after_1h = 1 AND edited_at IS NOT NULL AND edited_at >= ?');
      params.push(Date.now() - AUDIT_RETENTION_MS);
    }

    const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
    const rows = this.db
      .prepare(
        `SELECT exam_id, student_id, subject_name, component_key,
                first_filled_at, current_value, edited_after_1h, edited_at,
                edited_by, edited_role, prev_value, new_value
         FROM mark_cell_audit
         ${whereSql}
         ORDER BY edited_at DESC, exam_id ASC, student_id ASC`
      )
      .all(...params);

    return rows.map((r) => ({
      examId: String(r.exam_id),
      studentId: String(r.student_id),
      subjectName: String(r.subject_name),
      componentKey: String(r.component_key || '_total'),
      firstFilledAt: Number(r.first_filled_at || 0),
      currentValue: String(r.current_value || ''),
      editedAfter1h: Number(r.edited_after_1h || 0) === 1,
      editedAt:
        r.edited_at !== null && r.edited_at !== undefined ? Number(r.edited_at) : null,
      editedBy: String(r.edited_by || ''),
      editedRole: String(r.edited_role || ''),
      prevValue: String(r.prev_value || ''),
      newValue: String(r.new_value || ''),
    }));
  }

  public runQuickCheck(): string {
    const rows = this.db.prepare('PRAGMA quick_check;').all();
    if (!rows || rows.length === 0) return 'unknown';
    const messages = rows
      .map((r) => String(Object.values(r)[0] ?? '').trim())
      .filter(Boolean);
    return messages.join('; ') || 'ok';
  }

  public checkpointAndOptimize(): WalCheckpointReport {
    const readCombinedBytes = (): number => {
      if (this.dbPath === ':memory:') return 0;
      let total = 0;
      for (const file of [this.dbPath, `${this.dbPath}-wal`, `${this.dbPath}-shm`]) {
        try {
          total += statSync(file).size;
        } catch {
          // ignore missing WAL/SHM
        }
      }
      return total;
    };

    const sizeBeforeBytes = readCombinedBytes();
    let walPagesCheckpointed = 0;

    if (this.dbPath !== ':memory:') {
      try {
        const ckRow = this.db.prepare('PRAGMA wal_checkpoint(TRUNCATE);').get();
        if (ckRow) {
          const vals = Object.values(ckRow);
          // wal_checkpoint returns (busy, log, checkpointed)
          const ckVal = Number(vals[2] ?? vals[1] ?? 0);
          if (Number.isFinite(ckVal) && ckVal > 0) {
            walPagesCheckpointed = ckVal;
          }
        }
      } catch {
        // Fallback if checkpoint fails on read-only or in-memory handle
      }
    }

    try {
      this.db.exec('PRAGMA optimize;');
    } catch {
      // ignore if unsupported
    }

    const sizeAfterBytes = readCombinedBytes();
    const quickCheck = this.runQuickCheck();

    return {
      walPagesCheckpointed,
      sizeBeforeBytes,
      sizeAfterBytes,
      quickCheck,
    };
  }

  public getHealth(): SchoolDbHealthStats {
    const countTable = (table: string): number => {
      const row = this.db.prepare(`SELECT COUNT(*) AS cnt FROM ${table}`).get();
      return row ? Number(row.cnt || 0) : 0;
    };

    let fileSizeBytes = 0;
    if (this.dbPath !== ':memory:') {
      try {
        fileSizeBytes = statSync(this.dbPath).size;
      } catch {
        fileSizeBytes = 0;
      }
    }

    const initialized = this.getMetaValue<boolean>('initialized', false);
    const updatedAt = this.getMetaValue<number | null>('updatedAt', null);

    return {
      provider: this.provider,
      dbPath: this.dbPath,
      journalMode: this.journalMode,
      fileSizeBytes,
      initialized,
      counts: {
        classes: countTable('classes'),
        exams: countTable('exam_configs'),
        students: countTable('students'),
        marks: countTable('exam_marks'),
        remarks: countTable('exam_remarks'),
        templates: countTable('word_templates'),
        teachers: countTable('teacher_users'),
        mediaAssets: countTable('media_assets'),
        auditLogs: countTable('audit_logs'),
      },
      updatedAt,
    };
  }

  public getLockedExamIds(): string[] {
    const raw = this.getMetaValue<unknown>('lockedExamIds', []);
    if (!Array.isArray(raw)) return [];
    const unique = new Set<string>();
    for (const item of raw) {
      if (typeof item === 'string' && item.trim()) {
        unique.add(item.trim());
      }
    }
    return Array.from(unique);
  }

  public setExamLocked(examId: string, locked: boolean): string[] {
    const cleanId = (examId || '').trim();
    if (!cleanId) return this.getLockedExamIds();
    const current = new Set(this.getLockedExamIds());
    if (locked) {
      current.add(cleanId);
    } else {
      current.delete(cleanId);
    }
    const next = Array.from(current);
    const now = Date.now();
    this.setMetaValue('lockedExamIds', next, now);
    this.bumpStateUpdatedAt(now);
    return next;
  }

  private mapSessionRow(row: Record<string, unknown>): AcademicSessionSummary {
    return {
      sessionId: String(row.session_id),
      label: String(row.label),
      startDate: typeof row.start_date === 'string' ? row.start_date : '',
      endDate: typeof row.end_date === 'string' ? row.end_date : '',
      isActive: Number(row.is_active || 0) === 1,
      isArchived: Number(row.is_archived || 0) === 1,
      studentsCount: Number(row.students_count || 0),
      examsCount: Number(row.exams_count || 0),
      classesCount: Number(row.classes_count || 0),
      createdAt: Number(row.created_at || 0),
      updatedAt: Number(row.updated_at || 0),
    };
  }

  private ensureInitialAcademicSession(): void {
    const existing = this.db.prepare('SELECT COUNT(*) AS cnt FROM academic_sessions').get();
    if (existing && Number(existing.cnt || 0) > 0) return;

    const now = Date.now();
    const label = this.getMetaValue<string>('academicSession', '2025-2026') || '2025-2026';
    const sessionId = label
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, '-')
      .replace(/^-+|-+$/g, '') || '2025-2026';
    const health = this.getHealth();
    this.db
      .prepare(
        `INSERT OR IGNORE INTO academic_sessions (
           session_id, label, start_date, end_date, is_active, is_archived,
           students_count, exams_count, classes_count, state_json, created_at, updated_at
         ) VALUES (?, ?, ?, ?, 1, 0, ?, ?, ?, NULL, ?, ?)`
      )
      .run(
        sessionId,
        label,
        '2025-04-01',
        '2026-03-31',
        health.counts.students,
        health.counts.exams,
        health.counts.classes,
        now,
        now
      );
  }

  public listAcademicSessions(): AcademicSessionSummary[] {
    this.ensureInitialAcademicSession();
    const health = this.getHealth();
    const rows = this.db
      .prepare(
        `SELECT session_id, label, start_date, end_date, is_active, is_archived,
                students_count, exams_count, classes_count, created_at, updated_at
         FROM academic_sessions
         ORDER BY is_active DESC, created_at DESC`
      )
      .all();
    return rows.map((row) => {
      const mapped = this.mapSessionRow(row);
      if (mapped.isActive) {
        return {
          ...mapped,
          studentsCount: health.counts.students,
          examsCount: health.counts.exams,
          classesCount: health.counts.classes,
        };
      }
      return mapped;
    });
  }

  public getActiveAcademicSession(): AcademicSessionSummary {
    const all = this.listAcademicSessions();
    const active = all.find((s) => s.isActive);
    if (active) return active;
    return all[0];
  }

  public saveAcademicSessionArchive(
    meta: {
      sessionId: string;
      label: string;
      startDate?: string;
      endDate?: string;
      isActive?: boolean;
      isArchived?: boolean;
    },
    stateSnapshot: PersistedServerErpState | null
  ): AcademicSessionSummary {
    this.ensureInitialAcademicSession();
    const now = Date.now();
    const cleanId = meta.sessionId.trim().slice(0, 48);
    const cleanLabel = meta.label.trim().slice(0, 64) || cleanId;
    const cleanStart = (meta.startDate || '').trim().slice(0, 24);
    const cleanEnd = (meta.endDate || '').trim().slice(0, 24);
    const studentsCount = stateSnapshot?.students?.length ?? 0;
    const examsCount = stateSnapshot ? Object.keys(stateSnapshot.examConfigs || {}).length : 0;
    const classesCount = stateSnapshot?.classes?.length ?? 0;

    this.runInTransaction(() => {
      if (meta.isActive) {
        this.db.prepare('UPDATE academic_sessions SET is_active = 0').run();
        this.setMetaValue('academicSession', cleanLabel, now);
      }

      const existing = this.db
        .prepare(
          'SELECT label, created_at, start_date, end_date, students_count, exams_count, classes_count, state_json FROM academic_sessions WHERE session_id = ?'
        )
        .get(cleanId);
      const createdAt = existing ? Number(existing.created_at || now) : now;
      const finalStart = cleanStart || (typeof existing?.start_date === 'string' ? existing.start_date : '');
      const finalEnd = cleanEnd || (typeof existing?.end_date === 'string' ? existing.end_date : '');
      const finalStudentsCount = stateSnapshot
        ? studentsCount
        : Number(existing?.students_count ?? 0);
      const finalExamsCount = stateSnapshot
        ? examsCount
        : Number(existing?.exams_count ?? 0);
      const finalClassesCount = stateSnapshot
        ? classesCount
        : Number(existing?.classes_count ?? 0);

      let stateJson: string | null = stateSnapshot ? JSON.stringify(stateSnapshot) : null;
      if (!stateJson && typeof existing?.state_json === 'string' && existing.state_json) {
        const parsedExisting = safeJsonParse<PersistedServerErpState | null>(existing.state_json, null);
        if (parsedExisting) {
          stateJson = JSON.stringify({ ...parsedExisting, academicSession: cleanLabel });
        }
      }

      this.db
        .prepare(
          `INSERT INTO academic_sessions (
             session_id, label, start_date, end_date, is_active, is_archived,
             students_count, exams_count, classes_count, state_json, created_at, updated_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(session_id) DO UPDATE SET
             label = excluded.label,
             start_date = excluded.start_date,
             end_date = excluded.end_date,
             is_active = excluded.is_active,
             is_archived = excluded.is_archived,
             students_count = excluded.students_count,
             exams_count = excluded.exams_count,
             classes_count = excluded.classes_count,
             state_json = COALESCE(excluded.state_json, academic_sessions.state_json),
             updated_at = excluded.updated_at`
        )
        .run(
          cleanId,
          cleanLabel,
          finalStart,
          finalEnd,
          meta.isActive ? 1 : 0,
          meta.isArchived ? 1 : 0,
          finalStudentsCount,
          finalExamsCount,
          finalClassesCount,
          stateJson,
          createdAt,
          now
        );
    });

    const row = this.db
      .prepare(
        `SELECT session_id, label, start_date, end_date, is_active, is_archived,
                students_count, exams_count, classes_count, created_at, updated_at
         FROM academic_sessions WHERE session_id = ?`
      )
      .get(cleanId);
    return this.mapSessionRow(row!);
  }

  public readAcademicSessionState(sessionId: string): PersistedServerErpState | null {
    const cleanId = (sessionId || '').trim();
    if (!cleanId) return null;
    const row = this.db
      .prepare('SELECT state_json, is_active FROM academic_sessions WHERE session_id = ?')
      .get(cleanId);
    if (!row) return null;
    if (Number(row.is_active || 0) === 1) {
      return this.readFullState();
    }
    return safeJsonParse<PersistedServerErpState | null>(row.state_json, null);
  }

  public setActiveAcademicSession(
    sessionId: string,
    updates?: { label?: string; startDate?: string; endDate?: string }
  ): AcademicSessionSummary | null {
    this.ensureInitialAcademicSession();
    const cleanId = (sessionId || '').trim();
    if (!cleanId) return null;
    const existing = this.db
      .prepare(
        `SELECT session_id, label, start_date, end_date, is_active, is_archived,
                students_count, exams_count, classes_count, created_at, updated_at
         FROM academic_sessions WHERE session_id = ?`
      )
      .get(cleanId);
    if (!existing) return null;

    const now = Date.now();
    const nextLabel = (updates?.label?.trim() || String(existing.label)).slice(0, 64);
    const nextStart =
      updates?.startDate !== undefined
        ? updates.startDate.trim().slice(0, 24)
        : String(existing.start_date || '');
    const nextEnd =
      updates?.endDate !== undefined
        ? updates.endDate.trim().slice(0, 24)
        : String(existing.end_date || '');

    this.runInTransaction(() => {
      this.db.prepare('UPDATE academic_sessions SET is_active = 0').run();
      this.db
        .prepare(
          `UPDATE academic_sessions
           SET is_active = 1, is_archived = 0, label = ?, start_date = ?, end_date = ?, updated_at = ?
           WHERE session_id = ?`
        )
        .run(nextLabel, nextStart, nextEnd, now, cleanId);
      this.setMetaValue('academicSession', nextLabel, now);
    });

    const refreshed = this.db
      .prepare(
        `SELECT session_id, label, start_date, end_date, is_active, is_archived,
                students_count, exams_count, classes_count, created_at, updated_at
         FROM academic_sessions WHERE session_id = ?`
      )
      .get(cleanId);
    return refreshed ? this.mapSessionRow(refreshed) : null;
  }

  public deleteAcademicSession(sessionId: string): boolean {
    const cleanId = (sessionId || '').trim();
    if (!cleanId) return false;
    const row = this.db
      .prepare('SELECT is_active FROM academic_sessions WHERE session_id = ?')
      .get(cleanId);
    if (!row || Number(row.is_active || 0) === 1) {
      return false; // Never delete the currently active academic session
    }
    this.db.prepare('DELETE FROM academic_sessions WHERE session_id = ?').run(cleanId);
    return true;
  }

  public listRemarkPresets(): CustomRemarkPreset[] {
    const raw = this.getMetaValue<unknown[]>('remark_presets_v1', []);
    if (!Array.isArray(raw)) return [];
    const cleaned: CustomRemarkPreset[] = [];
    for (const item of raw) {
      if (!item || typeof item !== 'object') continue;
      const obj = item as Record<string, unknown>;
      const id = typeof obj.id === 'string' ? obj.id.trim() : '';
      const text = sanitizeRemarkPresetText(obj.text);
      const scope = obj.scope === 'class_teacher' ? 'class_teacher' : 'subject';
      if (!id || !text) continue;
      cleaned.push({
        id,
        text,
        scope,
        subject: scope === 'subject' ? sanitizePresetSubject(obj.subject) : null,
        createdBy: typeof obj.createdBy === 'string' ? obj.createdBy.trim() : 'admin',
        createdByName:
          typeof obj.createdByName === 'string' && obj.createdByName.trim()
            ? obj.createdByName.trim().slice(0, 64)
            : 'Teacher',
        createdAt: typeof obj.createdAt === 'number' && Number.isFinite(obj.createdAt) ? obj.createdAt : Date.now(),
      });
    }
    return cleaned.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  }

  public saveRemarkPreset(preset: CustomRemarkPreset): CustomRemarkPreset[] {
    const existing = this.listRemarkPresets();
    const cleanedText = sanitizeRemarkPresetText(preset.text);
    if (!cleanedText) return existing;
    const scope = preset.scope === 'class_teacher' ? 'class_teacher' : 'subject';
    const subject = scope === 'subject' ? sanitizePresetSubject(preset.subject) : null;
    const normalized: CustomRemarkPreset = {
      id: (preset.id || `rp_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`).trim(),
      text: cleanedText,
      scope,
      subject,
      createdBy: (preset.createdBy || 'admin').trim(),
      createdByName: (preset.createdByName || 'Teacher').trim().slice(0, 64),
      createdAt: preset.createdAt || Date.now(),
    };
    const sig = normalizePresetSignature(normalized);
    const deduped = existing.filter((p) => normalizePresetSignature(p) !== sig && p.id !== normalized.id);
    const next = [normalized, ...deduped].slice(0, MAX_CUSTOM_REMARK_PRESETS);
    this.setMetaValue('remark_presets_v1', next, Date.now());
    return next;
  }

  public deleteRemarkPreset(presetId: string): { deleted: boolean; presets: CustomRemarkPreset[] } {
    const cleanId = (presetId || '').trim();
    const existing = this.listRemarkPresets();
    if (!cleanId) return { deleted: false, presets: existing };
    const next = existing.filter((p) => p.id !== cleanId);
    const deleted = next.length !== existing.length;
    if (deleted) {
      this.setMetaValue('remark_presets_v1', next, Date.now());
    }
    return { deleted, presets: next };
  }

  public listSchoolDocuments(): SchoolDocumentRecord[] {
    const rows = this.db
      .prepare(
        `SELECT id, title, category, html_content, page_setup_json, word_count, page_count,
                created_by, updated_by, created_at, updated_at
         FROM school_documents
         ORDER BY updated_at DESC`
      )
      .all() as Array<Record<string, unknown>>;
    return rows.map((row) => this.mapSchoolDocumentRow(row));
  }

  public getSchoolDocumentById(docId: string): SchoolDocumentRecord | null {
    const cleanId = String(docId || '').trim();
    if (!cleanId) return null;
    const row = this.db
      .prepare(
        `SELECT id, title, category, html_content, page_setup_json, word_count, page_count,
                created_by, updated_by, created_at, updated_at
         FROM school_documents
         WHERE id = ?`
      )
      .get(cleanId) as Record<string, unknown> | undefined;
    return row ? this.mapSchoolDocumentRow(row) : null;
  }

  public upsertSchoolDocument(doc: SchoolDocumentRecord): void {
    this.db
      .prepare(
        `INSERT INTO school_documents (
           id, title, category, html_content, page_setup_json, word_count, page_count,
           created_by, updated_by, created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           title = excluded.title,
           category = excluded.category,
           html_content = excluded.html_content,
           page_setup_json = excluded.page_setup_json,
           word_count = excluded.word_count,
           page_count = excluded.page_count,
           updated_by = excluded.updated_by,
           updated_at = excluded.updated_at`
      )
      .run(
        doc.id,
        doc.title,
        doc.category,
        doc.htmlContent,
        JSON.stringify(doc.pageSetup),
        doc.wordCount,
        doc.pageCount,
        doc.createdBy,
        doc.updatedBy,
        doc.createdAt,
        doc.updatedAt
      );
  }

  public deleteSchoolDocument(docId: string): boolean {
    const cleanId = String(docId || '').trim();
    if (!cleanId) return false;
    const res = this.db.prepare('DELETE FROM school_documents WHERE id = ?').run(cleanId) as
      | { changes?: number }
      | undefined;
    return Number(res?.changes || 0) > 0;
  }

  private mapSchoolDocumentRow(row: Record<string, unknown>): SchoolDocumentRecord {
    let parsedSetup: unknown = undefined;
    try {
      parsedSetup = JSON.parse(String(row.page_setup_json || '{}'));
    } catch {
      parsedSetup = undefined;
    }
    return {
      id: String(row.id),
      title: String(row.title || 'Untitled Document'),
      category: String(row.category || 'general') as SchoolDocumentCategory,
      htmlContent: String(row.html_content || '<p></p>'),
      pageSetup: sanitizeSchoolDocumentPageSetup(parsedSetup),
      wordCount: Number(row.word_count || 0),
      pageCount: Math.max(1, Number(row.page_count || 1)),
      createdBy: String(row.created_by || 'admin'),
      updatedBy: String(row.updated_by || 'admin'),
      createdAt: Number(row.created_at || Date.now()),
      updatedAt: Number(row.updated_at || Date.now()),
    };
  }

  private checkpointWalQuietly(mode: 'PASSIVE' | 'TRUNCATE' = 'PASSIVE'): void {
    if (this.dbPath === ':memory:' || this.closed) return;
    try {
      this.db.exec(`PRAGMA wal_checkpoint(${mode});`);
    } catch {
      // Ignore transient busy errors; synchronous=FULL + autocheckpoint protects WAL frames
    }
  }

  public close(): void {
    if (this.closed) return;
    this.checkpointWalQuietly('TRUNCATE');
    this.closed = true;
    try {
      this.db.close();
    } catch {
      // Ignore close errors
    }
  }

  private mapMediaAssetRow(row: Record<string, unknown>): MediaAssetRecord {
    return {
      id: String(row.id),
      sha256: String(row.sha256),
      originalName: String(row.original_name),
      mimeType: String(row.mime_type),
      byteSize: Number(row.byte_size),
      category: String(row.category) as MediaAssetCategory,
      fileName: String(row.file_name),
      createdBy: String(row.created_by),
      createdAt: Number(row.created_at),
    };
  }
}
