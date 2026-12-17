import type { SaCoScholasticIndicatorKey } from '../report-card-types';
import type { TeacherType } from '../teacher-permissions';
import type { PersistedErpState } from '../erp-persistence';
import type { MarkDeltaItem } from '../marks-delta';
import type { ReportCardTemplateConfig } from '../report-card-template';
import type { CustomRemarkPreset } from '../remark-presets';
import type { SchoolDocumentRecord } from '../school-documents';

export type SchoolDbProviderId = 'sqlite-wal' | 'json-file';

export type MediaAssetCategory =
  | 'school-logo'
  | 'student-photo'
  | 'signature'
  | 'stamp'
  | 'document-image'
  | 'watermark'
  | 'custom-font'
  | 'other';

export interface MediaAssetRecord {
  id: string;
  sha256: string;
  originalName: string;
  mimeType: string;
  byteSize: number;
  category: MediaAssetCategory;
  fileName: string;
  createdBy: string;
  createdAt: number;
}

export interface AuditLogRecord {
  id?: number;
  actor: string;
  role: string;
  action: string;
  entityType: string;
  entityId: string;
  summary: string;
  source?: string;
  createdAt: number;
}

export interface EditedMarkCellRecord {
  examId: string;
  studentId: string;
  subjectName: string;
  componentKey: string;
  firstFilledAt: number;
  currentValue: string;
  editedAfter1h: boolean;
  editedAt: number | null;
  editedBy: string;
  editedRole: string;
  prevValue: string;
  newValue: string;
}

export interface StoredTeacherAccountRecord {
  id: string;
  name: string;
  username: string;
  passwordHashHex: string;
  teacherType?: TeacherType;
  allowedCoScholasticKeys?: SaCoScholasticIndicatorKey[];
  assignedSubject: string;
  assignedClasses: string[];
  classTeacherOf: string | null;
  assignments?: Array<{ section: string; subject: string }>;
  createdAt?: number;
  updatedAt?: number;
}

export interface SchoolDbHealthStats {
  provider: SchoolDbProviderId;
  dbPath: string;
  journalMode: string;
  fileSizeBytes: number;
  initialized: boolean;
  counts: {
    classes: number;
    exams: number;
    students: number;
    marks: number;
    remarks: number;
    templates: number;
    teachers: number;
    mediaAssets: number;
    auditLogs: number;
  };
  updatedAt: number | null;
}

export interface PersistedServerErpState extends PersistedErpState {
  lastModifiedBy?: string;
  lastModifiedRole?: string;
  integrityHmac?: string;
}

export interface ApplyDeltaSqlParams {
  nextState: PersistedServerErpState;
  deltas: MarkDeltaItem[];
  actor: string;
  role: string;
  source?: string;
}

export interface AuditLogQueryOptions {
  limit?: number;
  query?: string;
  actor?: string;
  action?: string;
  actions?: string[];
  sinceMs?: number;
}

export interface AuditTrailSummaryStats {
  totalEvents: number;
  activeStaffCount: number;
  signIns: number;
  post1hMarkEdits: number;
  alerts: number;
  actors: string[];
}

export interface FullStateWriteOptions {
  skipAuditTracking?: boolean;
  actor?: string;
  role?: string;
  source?: string;
}

export interface WalCheckpointReport {
  walPagesCheckpointed: number;
  sizeBeforeBytes: number;
  sizeAfterBytes: number;
  quickCheck: string;
}

/**
 * Pluggable School Server Database Adapter Contract.
 * All ERP state, incremental mark updates, Word templates, teacher accounts,
 * media asset metadata, and audit trails flow through this single interface
 * so the backing database (SQLite WAL today, PostgreSQL / MySQL in the future)
 * can be swapped cleanly.
 */
export interface SchoolDatabaseAdapter {
  readonly provider: SchoolDbProviderId;
  readonly dbPath: string;

  /** Fast O(1) metadata check for read-through caching and HTTP 304 validation. */
  getStateVersion(): { initialized: boolean; updatedAt: number; dataVersion: number };

  /** Reads the full hydrated ERP state from normalized tables. */
  readFullState(): PersistedServerErpState | null;

  /** Atomically writes the full ERP state across normalized tables inside a single transaction. */
  writeFullState(state: PersistedServerErpState, options?: FullStateWriteOptions): void;

  /**
   * Performs fast, targeted SQL row upserts for incremental mark, breakdown,
   * remark, and student-patch deltas instead of rewriting the entire school roster.
   */
  applyMarkDeltas(params: ApplyDeltaSqlParams): EditedMarkCellRecord[];

  /** Deletes all ERP data rows (admin reset). */
  clearErpData(): void;

  /** Word report card template & exam assignment CRUD */
  listTemplates(): ReportCardTemplateConfig[];
  upsertTemplate(template: ReportCardTemplateConfig): void;
  deleteTemplate(templateId: string): boolean;
  getExamTemplateAssignments(): Record<string, string>;
  setExamTemplateAssignment(examId: string, templateId: string | null): void;

  /** Saved School Word Documents library CRUD */
  listSchoolDocuments(): SchoolDocumentRecord[];
  getSchoolDocumentById(docId: string): SchoolDocumentRecord | null;
  upsertSchoolDocument(doc: SchoolDocumentRecord): void;
  deleteSchoolDocument(docId: string): boolean;

  /** Teacher accounts stored in SQLite */
  listTeacherAccounts(): StoredTeacherAccountRecord[];
  replaceTeacherAccounts(accounts: StoredTeacherAccountRecord[]): void;
  hasTeacherAccounts(): boolean;

  /** Media asset metadata CRUD (binary bytes stored in asset-store.ts) */
  findMediaAssetBySha256(sha256: string): MediaAssetRecord | null;
  getMediaAssetById(id: string): MediaAssetRecord | null;
  listMediaAssets(category?: MediaAssetCategory): MediaAssetRecord[];
  insertMediaAsset(record: MediaAssetRecord): void;
  deleteMediaAsset(id: string): boolean;

  /** Audit trail & post-1h mark-edit cell tracking */
  appendAuditLog(entry: Omit<AuditLogRecord, 'id'>): void;
  listAuditLogs(limit?: number): AuditLogRecord[];
  listAuditLogsFiltered(options?: AuditLogQueryOptions): AuditLogRecord[];
  getAuditTrailSummary(sinceMs?: number): AuditTrailSummaryStats;
  getLatestLoginTimestampForActor(actor: string, sinceMs?: number): number | null;
  pruneOldAuditLogs(keepCount?: number): number;
  pruneAuditLogsOlderThan(maxAgeMs?: number, nowMs?: number): {
    deletedLogs: number;
    clearedEditedFlags: number;
  };
  listEditedMarkCells(filters?: {
    examId?: string;
    studentId?: string;
    onlyEditedAfter1h?: boolean;
  }): EditedMarkCellRecord[];

  /** Live diagnostics for School Server IT/Admin dashboard & /api/health */
  getHealth(): SchoolDbHealthStats;
  runQuickCheck(): string;
  checkpointAndOptimize(): WalCheckpointReport;

  /** Exam lock governance (prevent teacher edits to finalized exams) */
  getLockedExamIds(): string[];
  setExamLocked(examId: string, locked: boolean): string[];

  /** Academic session / school year lifecycle storage */
  listAcademicSessions(): AcademicSessionSummary[];
  getActiveAcademicSession(): AcademicSessionSummary;
  saveAcademicSessionArchive(
    meta: {
      sessionId: string;
      label: string;
      startDate?: string;
      endDate?: string;
      isActive?: boolean;
      isArchived?: boolean;
    },
    stateSnapshot: PersistedServerErpState | null
  ): AcademicSessionSummary;
  readAcademicSessionState(sessionId: string): PersistedServerErpState | null;
  setActiveAcademicSession(
    sessionId: string,
    updates?: { label?: string; startDate?: string; endDate?: string }
  ): AcademicSessionSummary | null;
  deleteAcademicSession(sessionId: string): boolean;

  /** Shared & teacher-saved remark presets */
  listRemarkPresets(): CustomRemarkPreset[];
  saveRemarkPreset(preset: CustomRemarkPreset): CustomRemarkPreset[];
  deleteRemarkPreset(presetId: string): { deleted: boolean; presets: CustomRemarkPreset[] };

  /** Cleanly closes file descriptors (used in tests and graceful shutdown) */
  close(): void;
}

export interface AcademicSessionSummary {
  sessionId: string;
  label: string;
  startDate: string;
  endDate: string;
  isActive: boolean;
  isArchived: boolean;
  studentsCount: number;
  examsCount: number;
  classesCount: number;
  createdAt: number;
  updatedAt: number;
}
