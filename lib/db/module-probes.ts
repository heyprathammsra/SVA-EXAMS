import type { SchoolDatabaseAdapter } from './adapter';
import {
  computeStudentResult,
  getEffectiveExamConfigForClass,
} from '../report-card-types';

export type ModuleProbeStatus = 'healthy' | 'warning' | 'error';

export interface ModuleProbeResult {
  id: string;
  module: string;
  status: ModuleProbeStatus;
  latencyMs: number;
  summary: string;
  detail?: string;
}

export interface FullModuleProbesReport {
  ok: boolean;
  checkedAt: number;
  totalDurationMs: number;
  healthyCount: number;
  warningCount: number;
  errorCount: number;
  probes: ModuleProbeResult[];
}

function runProbe(
  id: string,
  module: string,
  fn: () => { status: ModuleProbeStatus; summary: string; detail?: string }
): ModuleProbeResult {
  const start = Date.now();
  try {
    const out = fn();
    return {
      id,
      module,
      status: out.status,
      latencyMs: Math.max(0, Date.now() - start),
      summary: out.summary,
      ...(out.detail ? { detail: out.detail } : {}),
    };
  } catch (err: unknown) {
    return {
      id,
      module,
      status: 'error',
      latencyMs: Math.max(0, Date.now() - start),
      summary: `${module} probe failed`,
      detail: err instanceof Error ? err.message : String(err),
    };
  }
}

/**
 * Runs non-destructive live diagnostic probes across every core ERP module
 * (SQLite storage, Roster, Grade Calculation Engine, Templates, Teachers,
 * and Academic Sessions/Locks).
 */
export function runAllModuleProbes(db: SchoolDatabaseAdapter): FullModuleProbesReport {
  const startedAt = Date.now();
  const probes: ModuleProbeResult[] = [];

  const health = db.getHealth();
  const state = db.readFullState();
  const activeSession = db.getActiveAcademicSession();
  const sessionId = activeSession?.sessionId || '2025-26';

  // 1. SQLite Core & WAL
  probes.push(
    runProbe('sqlite_core', 'SQLite Database', () => {
      const quickCheck = db.runQuickCheck();
      if (quickCheck.toLowerCase() !== 'ok') {
        return {
          status: 'error',
          summary: `SQLite integrity check reported: ${quickCheck}`,
        };
      }
      return {
        status: 'healthy',
        summary: `OK (${health.journalMode.toUpperCase()}, ${Math.round(health.fileSizeBytes / 1024)} KB)`,
      };
    })
  );

  // 2. Roster & Classes
  probes.push(
    runProbe('roster_classes', 'Students & Classes', () => {
      if (!state || !state.initialized) {
        return { status: 'warning', summary: 'Not initialized yet' };
      }
      const sections = new Set((state.classes || []).map((c) => c.section.toLowerCase()));
      let unmapped = 0;
      const seenIds = new Set<string>();
      let dupes = 0;
      for (const stu of state.students || []) {
        if (seenIds.has(stu.id)) dupes += 1;
        seenIds.add(stu.id);
        if (!stu.section || !sections.has(stu.section.toLowerCase())) {
          unmapped += 1;
        }
      }
      if (dupes > 0 || unmapped > 0) {
        return {
          status: 'warning',
          summary: `${dupes} duplicate ID(s), ${unmapped} unmapped section(s)`,
        };
      }
      return {
        status: 'healthy',
        summary: `${state.students.length} students across ${state.classes.length} classes`,
      };
    })
  );

  // 3. Exam Configs & Grade Calculation Engine
  probes.push(
    runProbe('grade_engine', 'Marks & Grade Engine', () => {
      if (!state || !state.initialized) {
        return { status: 'warning', summary: 'Waiting for initial school setup' };
      }
      const examIds = Object.keys(state.examConfigs || {});
      if (examIds.length === 0) {
        return { status: 'warning', summary: 'No exams configured' };
      }
      const sampleStudent = state.students?.[0];
      let examsChecked = 0;
      if (sampleStudent) {
        for (const examId of examIds) {
          const cfg = state.examConfigs[examId];
          const eff = getEffectiveExamConfigForClass(cfg, sampleStudent.section, state.classes);
          const examMarks = state.examMarksStore?.[examId]?.[sampleStudent.id] || sampleStudent.marks || {};
          const computed = computeStudentResult(
            { ...sampleStudent, marks: examMarks },
            eff.subjects,
            eff.totalFormula,
            eff.customFormula,
            eff.resultCriteria
          );
          if (!Number.isFinite(computed.percentage) || !Number.isFinite(computed.totalObtained)) {
            return {
              status: 'error',
              summary: `Grade engine produced non-finite result for ${examId}`,
            };
          }
          examsChecked += 1;
        }
      }
      return {
        status: 'healthy',
        summary: `${examIds.length} exams verified (${examsChecked} calculation checks passed)`,
      };
    })
  );

  // 4. Word Templates & Media Metadata
  probes.push(
    runProbe('templates_media', 'Report Cards & Media', () => {
      const templates = db.listTemplates();
      const assets = db.listMediaAssets();
      const assignments = db.getExamTemplateAssignments();
      const validIds = new Set(templates.map((t) => t.id));
      let dangling = 0;
      for (const tplId of Object.values(assignments)) {
        if (validIds.size > 0 && !validIds.has(tplId)) dangling += 1;
      }
      if (dangling > 0) {
        return {
          status: 'warning',
          summary: `${dangling} dangling exam template assignment(s)`,
        };
      }
      return {
        status: 'healthy',
        summary: `${templates.length} template(s), ${assets.length} media file(s)`,
      };
    })
  );

  // 5. Teacher Accounts & RBAC
  probes.push(
    runProbe('teacher_rbac', 'Teacher Accounts', () => {
      const teachers = db.listTeacherAccounts();
      const validSections = new Set((state?.classes || []).map((c) => c.section.toLowerCase()));
      let invalidRefs = 0;
      if (validSections.size > 0) {
        for (const t of teachers) {
          for (const cls of t.assignedClasses || []) {
            if (!validSections.has(cls.toLowerCase())) invalidRefs += 1;
          }
        }
      }
      if (invalidRefs > 0) {
        return {
          status: 'warning',
          summary: `${teachers.length} accounts (${invalidRefs} outdated class link(s))`,
        };
      }
      return {
        status: 'healthy',
        summary: `${teachers.length} teacher account(s) verified`,
      };
    })
  );

  // 6. Sessions & Exam Locks
  probes.push(
    runProbe('sessions_locks', 'Sessions & Locks', () => {
      const sessions = db.listAcademicSessions();
      const locks = db.getLockedExamIds();
      return {
        status: 'healthy',
        summary: `Active ${activeSession?.label || sessionId} · ${sessions.length} session(s), ${locks.length} locked exam(s)`,
      };
    })
  );

  const healthyCount = probes.filter((p) => p.status === 'healthy').length;
  const warningCount = probes.filter((p) => p.status === 'warning').length;
  const errorCount = probes.filter((p) => p.status === 'error').length;

  return {
    ok: errorCount === 0,
    checkedAt: startedAt,
    totalDurationMs: Math.max(1, Date.now() - startedAt),
    healthyCount,
    warningCount,
    errorCount,
    probes,
  };
}
