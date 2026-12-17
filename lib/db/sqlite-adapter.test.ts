import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { migrateLegacyJsonFileIfNeeded } from './index';
import type { PersistedServerErpState } from './adapter';
import { SqliteSchoolDatabaseAdapter } from './sqlite-adapter';
import { applyMarkDeltasToState } from '../marks-delta';
import { getDefaultReportCardTemplates, type ReportCardTemplateConfig } from '../report-card-template';

function makeTestTemplate(id: string, name: string): ReportCardTemplateConfig {
  const base = getDefaultReportCardTemplates()[0];
  return { ...base, id, name };
}

function createSampleState(): PersistedServerErpState {
  const tpl = makeTestTemplate('tpl-school-1', 'SVA Classic Report Card');
  return {
    version: 1,
    initialized: true,
    updatedAt: 1700000000000,
    selectedClass: 'Diamond',
    selectedExam: 'SA-1',
    liveExamId: 'SA-1',
    classes: [
      { id: 'Diamond', grade: 'Class 9', section: 'Diamond' },
    ],
    examConfigs: {
      'SA-1': {
        id: 'SA-1',
        code: 'SA-1',
        name: 'Summative Assessment 1',
        totalFormula: 'sum',
        subjects: [
          { name: 'English', maxMarks: 100, passMarks: 33 },
          { name: 'Mathematics', maxMarks: 100, passMarks: 33 },
        ],
      },
    },
    students: [
      {
        id: 'stu-1',
        rollNo: '1',
        name: 'Aarav Sharma',
        section: 'Diamond',
        className: 'Class 9',
        fatherName: 'Rajesh Sharma',
        motherName: 'Meera Sharma',
        house: 'Emerald',
        photoUrl: '/api/assets/ast_1234567890abcdef1234',
        marks: { English: 88, Mathematics: 94 },
        breakdowns: { English: { pt: 9, notebook: 5, sea: 5, theory: 69 } },
        customRemarks: 'Excellent analytical skills.',
        subjectRemarks: { Mathematics: 'Consistent top performer' },
      },
      {
        id: 'stu-2',
        rollNo: '2',
        name: 'Ananya Deshmukh',
        section: 'Diamond',
        className: 'Class 9',
        fatherName: 'Sunil Deshmukh',
        motherName: 'Priya Deshmukh',
        house: 'Ruby',
        marks: { English: 'AB', Mathematics: 76 },
        breakdowns: {},
      },
    ],
    examMarksStore: {
      'SA-1': {
        'stu-1': { English: 88, Mathematics: 94 },
        'stu-2': { English: 'AB', Mathematics: 76 },
      },
    },
    examBreakdownsStore: {
      'SA-1': {
        'stu-1': { English: { pt: 9, notebook: 5, sea: 5, theory: 69 } },
      },
    },
    examRemarksStore: {
      'SA-1': {
        'stu-1': {
          customRemarks: 'Excellent analytical skills.',
          subjectRemarks: { Mathematics: 'Consistent top performer' },
        },
      },
    },
    reportCardTemplates: [tpl],
    examTemplateAssignments: { 'SA-1': tpl.id },
    lastModifiedBy: 'admin',
    lastModifiedRole: 'admin',
  };
}

test('SqliteSchoolDatabaseAdapter writes and hydrates full school ERP state in WAL mode', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'sva-sqlite-test-'));
  const dbPath = path.join(dir, 'school-erp.sqlite');
  const db = new SqliteSchoolDatabaseAdapter(dbPath);
  try {
    const sample = createSampleState();
    db.writeFullState(sample);

    const health = db.getHealth();
    assert.equal(health.provider, 'sqlite-wal');
    assert.equal(health.journalMode, 'wal');
    assert.equal(health.initialized, true);
    assert.equal(health.counts.classes, 1);
    assert.equal(health.counts.exams, 1);
    assert.equal(health.counts.students, 2);
    assert.equal(health.counts.marks, 4);
    assert.equal(health.counts.remarks, 1);
    assert.equal(health.counts.templates, 1);

    const loaded = db.readFullState();
    assert.ok(loaded);
    assert.equal(loaded.selectedExam, 'SA-1');
    assert.equal(loaded.students.length, 2);
    assert.equal(loaded.students[0].photoUrl, '/api/assets/ast_1234567890abcdef1234');
    assert.equal(loaded.examMarksStore['SA-1']['stu-1'].Mathematics, 94);
    assert.equal(loaded.examMarksStore['SA-1']['stu-2'].English, 'AB');
    assert.deepEqual(loaded.examBreakdownsStore['SA-1']['stu-1'].English, {
      pt: 9,
      notebook: 5,
      sea: 5,
      theory: 69,
    });
    assert.equal(loaded.examRemarksStore?.['SA-1']?.['stu-1']?.customRemarks, 'Excellent analytical skills.');
    assert.equal(loaded.reportCardTemplates?.length, 1);
    assert.equal(loaded.examTemplateAssignments?.['SA-1'], 'tpl-school-1');
  } finally {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('SqliteSchoolDatabaseAdapter applies incremental mark, remark, and student deltas with audit log', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'sva-sqlite-delta-'));
  const db = new SqliteSchoolDatabaseAdapter(path.join(dir, 'school-erp.sqlite'));
  try {
    const initial = createSampleState();
    db.writeFullState(initial);

    const deltas = [
      {
        kind: 'subject_mark' as const,
        studentId: 'stu-2',
        examId: 'SA-1',
        subject: 'English',
        value: 81,
      },
      {
        kind: 'student_remark' as const,
        studentId: 'stu-2',
        examId: 'SA-1',
        remark: 'Great improvement after re-test.',
      },
      {
        kind: 'student_patch' as const,
        studentId: 'stu-2',
        patch: { photoUrl: '/api/assets/ast_abcdef1234567890abcd' },
      },
    ];

    const applied = applyMarkDeltasToState({
      existingState: initial,
      deltas,
      role: 'admin',
      nowMs: 1700000005000,
    });
    assert.equal(applied.appliedCount, 3);

    db.applyMarkDeltas({
      nextState: { ...applied.nextState, lastModifiedBy: 'admin', lastModifiedRole: 'admin' },
      deltas,
      actor: 'admin',
      role: 'admin',
    });

    const reloaded = db.readFullState();
    assert.ok(reloaded);
    assert.equal(reloaded.examMarksStore['SA-1']['stu-2'].English, 81);
    assert.equal(reloaded.examMarksStore['SA-1']['stu-1'].Mathematics, 94);
    assert.equal(reloaded.examRemarksStore?.['SA-1']?.['stu-2']?.customRemarks, 'Great improvement after re-test.');
    assert.equal(reloaded.students[1].photoUrl, '/api/assets/ast_abcdef1234567890abcd');

    const logs = db.listAuditLogs(10);
    assert.equal(logs.length, 1);
    assert.equal(logs[0].action, 'delta_update');
    assert.equal(logs[0].actor, 'admin');
  } finally {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('migrateLegacyJsonFileIfNeeded performs one-time zero-loss migration into fresh SQLite DB', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'sva-sqlite-migrate-'));
  const legacyJson = path.join(dir, 'erp-state.json');
  const db = new SqliteSchoolDatabaseAdapter(path.join(dir, 'school-erp.sqlite'));
  try {
    const sample = createSampleState();
    writeFileSync(legacyJson, JSON.stringify(sample), 'utf8');

    const migratedFirst = migrateLegacyJsonFileIfNeeded(db, legacyJson);
    assert.equal(migratedFirst, true);

    const migratedSecond = migrateLegacyJsonFileIfNeeded(db, legacyJson);
    assert.equal(migratedSecond, false);

    const loaded = db.readFullState();
    assert.ok(loaded);
    assert.equal(loaded.students.length, 2);
    assert.equal(loaded.students[0].name, 'Aarav Sharma');
  } finally {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('Word report card template CRUD works directly on SQLite word_templates table', () => {
  const db = new SqliteSchoolDatabaseAdapter(':memory:');
  try {
    const tpl1 = makeTestTemplate('tpl-a', 'Royal Crest');
    const tpl2 = makeTestTemplate('tpl-b', 'Minimal Slate');

    db.upsertTemplate(tpl1);
    db.upsertTemplate(tpl2);
    assert.equal(db.listTemplates().length, 2);

    db.upsertTemplate({ ...tpl1, name: 'Royal Crest v2' });
    const listAfterUpdate = db.listTemplates();
    assert.equal(listAfterUpdate.find((t) => t.id === 'tpl-a')?.name, 'Royal Crest v2');

    assert.equal(db.deleteTemplate('tpl-b'), true);
    assert.equal(db.listTemplates().length, 1);

    db.setExamTemplateAssignment('SA-1', 'tpl-a');
    assert.equal(db.getExamTemplateAssignments()['SA-1'], 'tpl-a');
    db.setExamTemplateAssignment('SA-1', null);
    assert.equal(db.getExamTemplateAssignments()['SA-1'], undefined);
  } finally {
    db.close();
  }
});

test('Teacher accounts persist cleanly in SQLite teacher_users table', () => {
  const db = new SqliteSchoolDatabaseAdapter(':memory:');
  try {
    assert.equal(db.hasTeacherAccounts(), false);
    assert.deepEqual(db.listTeacherAccounts(), []);

    db.replaceTeacherAccounts([
      {
        id: 'teacher-1',
        name: 'Pratham Sharma',
        username: 'pratham',
        passwordHashHex: 'a'.repeat(64),
        assignedSubject: 'Science',
        assignedClasses: ['Sparkle', 'Diamond'],
        classTeacherOf: 'Sparkle',
        assignments: [
          { section: 'Sparkle', subject: 'Science' },
          { section: 'Diamond', subject: 'Science' },
        ],
        createdAt: 1700000000000,
        updatedAt: 1700000001000,
      },
      {
        id: 'teacher-2',
        name: 'Neha Verma',
        username: 'neha',
        passwordHashHex: 'b'.repeat(64),
        assignedSubject: 'Mathematics',
        assignedClasses: ['Diamond'],
        classTeacherOf: 'Diamond',
        assignments: [{ section: 'Diamond', subject: 'Mathematics' }],
        createdAt: 1700000002000,
        updatedAt: 1700000003000,
      },
    ]);

    assert.equal(db.hasTeacherAccounts(), true);
    const loaded = db.listTeacherAccounts();
    assert.equal(loaded.length, 2);
    assert.equal(loaded[0].username, 'pratham');
    assert.equal(loaded[0].classTeacherOf, 'Sparkle');
    assert.deepEqual(loaded[0].assignedClasses, ['Sparkle', 'Diamond']);
    assert.equal(loaded[1].username, 'neha');
    assert.equal(db.getHealth().counts.teachers, 2);
  } finally {
    db.close();
  }
});

test('writeFullState preserves existing Word templates and assignments when omitted from payload', () => {
  const db = new SqliteSchoolDatabaseAdapter(':memory:');
  try {
    const sample = createSampleState();
    db.writeFullState(sample);
    assert.equal(db.listTemplates().length, 1);
    assert.equal(db.getExamTemplateAssignments()['SA-1'], 'tpl-school-1');

    // Simulate a fallback snapshot without reportCardTemplates / examTemplateAssignments
    const partialState = { ...sample };
    delete partialState.reportCardTemplates;
    delete partialState.examTemplateAssignments;
    db.writeFullState(partialState);

    assert.equal(db.listTemplates().length, 1);
    assert.equal(db.listTemplates()[0].id, 'tpl-school-1');
    assert.equal(db.getExamTemplateAssignments()['SA-1'], 'tpl-school-1');
  } finally {
    db.close();
  }
});

test('applyMarkDeltas persists student_upsert, student_delete, exam_config_upsert, live_exam_change, and checkpointAndOptimize', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'sva-sqlite-roster-delta-'));
  const dbFile = path.join(dir, 'school-erp.sqlite');
  const db = new SqliteSchoolDatabaseAdapter(dbFile);
  try {
    const initial = createSampleState();
    db.writeFullState(initial);

    const deltas = [
      {
        kind: 'student_upsert' as const,
        student: {
          id: 'stu-3',
          rollNo: '03',
          name: 'Kabir Mehta',
          section: 'Sparkle',
          class: 'Class 6',
          marks: {},
        },
      },
      {
        kind: 'student_delete' as const,
        studentId: 'stu-2',
      },
      {
        kind: 'exam_config_upsert' as const,
        examId: 'SA-1',
        examConfig: {
          ...initial.examConfigs['SA-1'],
          name: 'Summative Assessment 1 (Revised)',
          totalFormula: 'BEST_5',
        },
      },
      {
        kind: 'live_exam_change' as const,
        liveExamId: 'SA-1',
      },
    ];

    const applied = applyMarkDeltasToState({
      existingState: initial,
      deltas,
      role: 'admin',
      nowMs: 1700000010000,
    });
    assert.equal(applied.appliedCount, 4);

    db.applyMarkDeltas({
      nextState: { ...applied.nextState, lastModifiedBy: 'admin', lastModifiedRole: 'admin' },
      deltas,
      actor: 'admin',
      role: 'admin',
    });

    const reloaded = db.readFullState();
    assert.ok(reloaded);
    assert.equal(reloaded.students.length, 2);
    assert.equal(reloaded.students.some((s) => s.id === 'stu-2'), false);
    assert.equal(reloaded.students.find((s) => s.id === 'stu-3')?.name, 'Kabir Mehta');
    assert.equal(reloaded.examConfigs['SA-1'].name, 'Summative Assessment 1 (Revised)');
    assert.equal(reloaded.examConfigs['SA-1'].totalFormula, 'BEST_5');
    assert.equal(reloaded.liveExamId, 'SA-1');

    const walReport = db.checkpointAndOptimize();
    assert.equal(walReport.quickCheck, 'ok');
    assert.ok(walReport.sizeAfterBytes > 0);
  } finally {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('pruneOldAuditLogs retains the newest entries and removes aged rows cleanly', () => {
  const db = new SqliteSchoolDatabaseAdapter(':memory:');
  try {
    const baseMs = Date.now() - 10 * 60_000;
    for (let i = 1; i <= 75; i += 1) {
      db.appendAuditLog({
        actor: 'admin',
        role: 'admin',
        action: 'delta_update',
        entityType: 'student',
        entityId: `stu-${i}`,
        summary: `Entry ${i}`,
        createdAt: baseMs + i * 1000,
      });
    }
    assert.equal(db.getHealth().counts.auditLogs, 75);

    const pruned = db.pruneOldAuditLogs(50);
    assert.equal(pruned, 25);
    assert.equal(db.getHealth().counts.auditLogs, 50);

    const remaining = db.listAuditLogs(50);
    assert.equal(remaining[0].summary, 'Entry 75');
    assert.equal(remaining[remaining.length - 1].summary, 'Entry 26');
  } finally {
    db.close();
  }
});

test('listAuditLogsFiltered filters by sinceMs time window and actionPrefix cleanly', () => {
  const db = new SqliteSchoolDatabaseAdapter(':memory:');
  try {
    const baseMs = Date.now();
    db.appendAuditLog({
      actor: 'admin',
      role: 'admin',
      action: 'auth.login',
      entityType: 'session',
      entityId: 'sess-1',
      summary: 'Old login',
      source: '10.0.0.*',
      createdAt: baseMs - 48 * 3_600_000,
    });
    db.appendAuditLog({
      actor: 'neha',
      role: 'teacher',
      action: 'auth.login',
      entityType: 'session',
      entityId: 'sess-2',
      summary: 'Recent teacher login',
      source: '192.168.1.*',
      createdAt: baseMs - 2 * 3_600_000,
    });
    db.appendAuditLog({
      actor: 'admin',
      role: 'admin',
      action: 'delta_update',
      entityType: 'student',
      entityId: 'stu-1',
      summary: 'Recent marks edit',
      source: '127.0.0.*',
      createdAt: baseMs - 1 * 3_600_000,
    });

    const last24hAll = db.listAuditLogsFiltered({
      sinceMs: baseMs - 24 * 3_600_000,
      limit: 50,
    });
    assert.equal(last24hAll.length, 2);

    const last24hLogins = db.listAuditLogsFiltered({
      action: 'auth.login',
      sinceMs: baseMs - 24 * 3_600_000,
      limit: 50,
    });
    assert.equal(last24hLogins.length, 1);
    assert.equal(last24hLogins[0].actor, 'neha');
    assert.equal(last24hLogins[0].summary, 'Recent teacher login');
    assert.equal(last24hLogins[0].source, '192.168.1.*');
  } finally {
    db.close();
  }
});

test('getLockedExamIds and setExamLocked persist exam lock state cleanly', () => {
  const db = new SqliteSchoolDatabaseAdapter(':memory:');
  try {
    assert.deepEqual(db.getLockedExamIds(), []);
    assert.deepEqual(db.setExamLocked('SA-1', true), ['SA-1']);
    assert.deepEqual(db.setExamLocked('PT-1', true), ['SA-1', 'PT-1']);
    assert.deepEqual(db.setExamLocked('SA-1', true), ['SA-1', 'PT-1']); // idempotent
    assert.deepEqual(db.setExamLocked('SA-1', false), ['PT-1']);
    assert.deepEqual(db.getLockedExamIds(), ['PT-1']);
  } finally {
    db.close();
  }
});

test('academic_sessions archive, switch, and delete protection work cleanly in SQLite', () => {
  const db = new SqliteSchoolDatabaseAdapter(':memory:');
  try {
    const sample2025 = { ...createSampleState(), academicSession: '2025-2026' };
    db.writeFullState(sample2025);

    const initialList = db.listAcademicSessions();
    assert.equal(initialList.length, 1);
    assert.equal(initialList[0].label, '2025-2026');
    assert.equal(initialList[0].isActive, true);

    // Archive 2025-2026 and create 2026-2027
    db.saveAcademicSessionArchive(
      {
        sessionId: '2025-2026',
        label: '2025-2026',
        isActive: false,
        isArchived: true,
      },
      sample2025
    );
    const sample2026 = { ...sample2025, academicSession: '2026-2027', students: [] };
    db.writeFullState(sample2026);
    db.saveAcademicSessionArchive(
      {
        sessionId: '2026-2027',
        label: '2026-2027',
        startDate: '2026-04-01',
        endDate: '2027-03-31',
        isActive: true,
        isArchived: false,
      },
      sample2026
    );

    assert.equal(db.getActiveAcademicSession().label, '2026-2027');
    assert.equal(db.listAcademicSessions().length, 2);

    // Cannot delete active session
    assert.equal(db.deleteAcademicSession('2026-2027'), false);

    // Archived 2025-2026 state is intact and restorable
    const archived2025 = db.readAcademicSessionState('2025-2026');
    assert.ok(archived2025);
    assert.equal(archived2025.students.length, 2);

    // Switch back to 2025-2026 and delete 2026-2027
    db.writeFullState(archived2025);
    db.setActiveAcademicSession('2025-2026');
    assert.equal(db.getActiveAcademicSession().label, '2025-2026');
    assert.equal(db.deleteAcademicSession('2026-2027'), true);
    assert.equal(db.listAcademicSessions().length, 1);
  } finally {
    db.close();
  }
});

test('academic session rename preserves archived metadata counts and updates active session label', () => {
  const db = new SqliteSchoolDatabaseAdapter(':memory:');
  try {
    const sample = { ...createSampleState(), academicSession: '2025-2026' };
    db.writeFullState(sample);

    const archived = db.saveAcademicSessionArchive(
      {
        sessionId: '2025-2026',
        label: '2025-2026',
        isActive: false,
        isArchived: true,
      },
      sample
    );
    assert.equal(archived.studentsCount, 2);

    const renamed = db.saveAcademicSessionArchive(
      {
        sessionId: '2025-2026',
        label: 'AY 2025-26',
        isActive: false,
        isArchived: true,
      },
      null
    );
    assert.equal(renamed.studentsCount, 2);
    assert.equal(renamed.examsCount, 1);
    assert.equal(renamed.classesCount, 1);
    assert.equal(db.readAcademicSessionState('2025-2026')?.academicSession, 'AY 2025-26');

    db.setActiveAcademicSession('2025-2026', { label: '2025-26 Final' });
    assert.equal(db.getActiveAcademicSession().label, '2025-26 Final');
  } finally {
    db.close();
  }
});

test('mark_cell_audit tracks 1-hour grace window, highlights both _total and writtenExam, and deduplicates audit logs', () => {
  const db = new SqliteSchoolDatabaseAdapter(':memory:');
  try {
    const now = Date.now();
    const initial = createSampleState();
    initial.updatedAt = now - 3 * 3_600_000;
    initial.examMarksStore = { 'SA-1': { 'stu-1': { English: null } } };
    initial.examBreakdownsStore = { 'SA-1': { 'stu-1': { English: { writtenExam: null } } } };
    db.writeFullState(initial);

    // 1. Blank -> initial fill at T - 2h should NOT highlight or log marks.edited
    const tFill = now - 2 * 3_600_000;
    const afterFill = {
      ...initial,
      updatedAt: tFill,
      examMarksStore: { 'SA-1': { 'stu-1': { English: 18 } } },
      examBreakdownsStore: { 'SA-1': { 'stu-1': { English: { writtenExam: 18 } } } },
    };
    const fillEdited = db.applyMarkDeltas({
      nextState: afterFill,
      deltas: [{ kind: 'subject_mark', examId: 'SA-1', studentId: 'stu-1', subject: 'English', value: 18 }],
      actor: 'teacher1',
      role: 'teacher',
      source: '192.168.1.*',
    });
    assert.equal(fillEdited.length, 0);
    assert.equal(db.listEditedMarkCells({ examId: 'SA-1', onlyEditedAfter1h: true }).length, 0);

    // 2. Edit within 1 hour (30m later) should NOT highlight or emit marks.edited
    const tWithin = tFill + 30 * 60_000;
    const afterWithin = {
      ...afterFill,
      updatedAt: tWithin,
      examMarksStore: { 'SA-1': { 'stu-1': { English: 19 } } },
      examBreakdownsStore: { 'SA-1': { 'stu-1': { English: { writtenExam: 19 } } } },
    };
    const withinEdited = db.applyMarkDeltas({
      nextState: afterWithin,
      deltas: [{ kind: 'subject_mark', examId: 'SA-1', studentId: 'stu-1', subject: 'English', value: 19 }],
      actor: 'teacher1',
      role: 'teacher',
      source: '192.168.1.*',
    });
    assert.equal(withinEdited.length, 0);
    assert.equal(db.listAuditLogsFiltered({ action: 'marks.edited' }).length, 0);

    // 3. Edit >= 1 hour after first fill (at now = tFill + 2h) MUST highlight both _total & writtenExam
    //    and emit ONLY ONE deduplicated marks.edited audit entry
    const afterGrace = {
      ...afterWithin,
      updatedAt: now,
      examMarksStore: { 'SA-1': { 'stu-1': { English: 15 } } },
      examBreakdownsStore: { 'SA-1': { 'stu-1': { English: { writtenExam: 15 } } } },
    };
    const postGraceEdited = db.applyMarkDeltas({
      nextState: afterGrace,
      deltas: [{ kind: 'subject_mark', examId: 'SA-1', studentId: 'stu-1', subject: 'English', value: 15 }],
      actor: 'admin',
      role: 'admin',
      source: '127.0.0.*',
    });
    assert.equal(postGraceEdited.length, 2);
    const activeHighlights = db.listEditedMarkCells({ examId: 'SA-1', onlyEditedAfter1h: true });
    assert.equal(activeHighlights.length, 2);
    assert.ok(activeHighlights.some((c) => c.componentKey === '_total' && c.prevValue === '19' && c.newValue === '15'));
    assert.ok(activeHighlights.some((c) => c.componentKey === 'writtenExam' && c.prevValue === '19' && c.newValue === '15'));

    const markLogs = db.listAuditLogsFiltered({ action: 'marks.edited' });
    assert.equal(markLogs.length, 1);
    assert.match(markLogs[0].summary, /English.*SA-1.*19 → 15/);
    assert.equal(markLogs[0].source, '127.0.0.*');
  } finally {
    db.close();
  }
});

test('pruneAuditLogsOlderThan purges logs and clears edited_after_1h flags older than 7 days while keeping recent ones', () => {
  const db = new SqliteSchoolDatabaseAdapter(':memory:');
  try {
    const now = Date.now();
    const eightDaysAgo = now - 8 * 24 * 3_600_000;
    const twoDaysAgo = now - 2 * 24 * 3_600_000;

    // Seed a mark cell filled 10 days ago and edited 8 days ago
    const initial = createSampleState();
    initial.updatedAt = now - 10 * 24 * 3_600_000;
    initial.examMarksStore = { 'SA-1': { 'stu-1': { Maths: 40 } } };
    initial.examBreakdownsStore = {};
    db.writeFullState(initial);

    // Edit 8 days ago (past 1h grace from 10 days ago)
    const editedOld = {
      ...initial,
      updatedAt: eightDaysAgo,
      examMarksStore: { 'SA-1': { 'stu-1': { Maths: 44 } } },
    };
    db.applyMarkDeltas({
      nextState: editedOld,
      deltas: [{ kind: 'subject_mark', examId: 'SA-1', studentId: 'stu-1', subject: 'Maths', value: 44 }],
      actor: 'admin',
      role: 'admin',
      source: '10.0.0.*',
    });

    // Add a recent login log (2 days ago)
    db.appendAuditLog({
      actor: 'admin',
      role: 'admin',
      action: 'auth.login',
      entityType: 'session',
      entityId: 'recent-sess',
      summary: 'Recent admin sign in',
      source: '127.0.0.*',
      createdAt: twoDaysAgo,
    });

    const purgeReport = db.pruneAuditLogsOlderThan(7 * 24 * 3_600_000, now);
    assert.ok(purgeReport.clearedEditedFlags >= 1 || db.listEditedMarkCells({ onlyEditedAfter1h: true }).length === 0);
    const logsRemaining = db.listAuditLogs(50);
    assert.equal(logsRemaining.length, 1);
    assert.equal(logsRemaining[0].entityId, 'recent-sess');
    assert.equal(db.listEditedMarkCells({ examId: 'SA-1', onlyEditedAfter1h: true }).length, 0);
  } finally {
    db.close();
  }
});

test('single-score exams (PT-3) ignore synthetic breakdowns and emit only one _total marks.edited log', () => {
  const db = new SqliteSchoolDatabaseAdapter(':memory:');
  try {
    const now = Date.now();
    const initial = createSampleState();
    initial.updatedAt = now - 3 * 3_600_000;
    initial.selectedExam = 'PT-3';
    initial.liveExamId = 'PT-3';
    initial.examConfigs = {
      'PT-3': {
        id: 'PT-3',
        code: 'PT-3',
        name: 'Periodic Test 3',
        totalFormula: 'sum',
        subjects: [
          {
            name: 'English',
            maxMarks: 20,
            passMarks: 7,
            components: [
              { key: 'writtenExam', label: 'Written Exam', shortLabel: 'Wr', maxMarks: 20, isMainExam: true },
            ],
          },
        ],
      },
    };
    initial.examMarksStore = { 'PT-3': { 'stu-1': { English: null } } };
    initial.examBreakdownsStore = {};
    db.writeFullState(initial);

    // 1. Initial fill with synthetic breakdown keys populated by syncBreakdownWithTotal
    const tFill = now - 2 * 3_600_000;
    const afterFill = {
      ...initial,
      updatedAt: tFill,
      examMarksStore: { 'PT-3': { 'stu-1': { English: 18 } } },
      examBreakdownsStore: {
        'PT-3': {
          'stu-1': {
            English: {
              internalMarks: 4,
              penPaper: 1,
              multipleAssessment: 1,
              subjectEnrichment: 1,
              portfolio: 1,
              writtenExam: 14,
            },
          },
        },
      },
    };
    db.applyMarkDeltas({
      nextState: afterFill,
      deltas: [{ kind: 'subject_mark', examId: 'PT-3', studentId: 'stu-1', subject: 'English', value: 18 }],
      actor: 'admin',
      role: 'admin',
      source: '127.0.0.*',
    });

    // 2. Edit 2 hours later: MUST highlight only _total and emit ONLY ONE marks.edited audit log
    const afterEdit = {
      ...afterFill,
      updatedAt: now,
      examMarksStore: { 'PT-3': { 'stu-1': { English: 15 } } },
      examBreakdownsStore: {
        'PT-3': {
          'stu-1': {
            English: {
              internalMarks: 3,
              penPaper: 1,
              multipleAssessment: 1,
              subjectEnrichment: 1,
              portfolio: 0,
              writtenExam: 12,
            },
          },
        },
      },
    };
    const edited = db.applyMarkDeltas({
      nextState: afterEdit,
      deltas: [{ kind: 'subject_mark', examId: 'PT-3', studentId: 'stu-1', subject: 'English', value: 15 }],
      actor: 'admin',
      role: 'admin',
      source: '127.0.0.*',
    });
    assert.equal(edited.length, 1);
    assert.equal(edited[0].componentKey, '_total');
    assert.equal(edited[0].prevValue, '18');
    assert.equal(edited[0].newValue, '15');

    const logs = db.listAuditLogsFiltered({ action: 'marks.edited' });
    assert.equal(logs.length, 1);
    assert.match(logs[0].summary, /English \(PT-3\).*18 → 15/);
  } finally {
    db.close();
  }
});

test('pre-existing exam_marks rows are backfilled into mark_cell_audit on reopen', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'sva-sqlite-backfill-'));
  const dbPath = path.join(dir, 'school-erp.sqlite');
  const now = Date.now();
  const threeHoursAgo = now - 3 * 3_600_000;
  try {
    const db1 = new SqliteSchoolDatabaseAdapter(dbPath);
    const initial = createSampleState();
    initial.updatedAt = threeHoursAgo;
    initial.examMarksStore = { 'SA-1': { 'stu-1': { English: 72 } } };
    initial.examBreakdownsStore = {};
    // Simulate legacy DB before mark_cell_audit existed by wiping mark_cell_audit
    db1.writeFullState(initial, { skipAuditTracking: true });
    // Force mark_cell_audit empty while keeping exam_marks populated
    const rawDb = (db1 as unknown as { db: { exec: (sql: string) => void } }).db;
    rawDb.exec('DELETE FROM mark_cell_audit;');
    db1.close();

    // Reopen triggers seedMissingMarkCellAuditFromExisting()
    const db2 = new SqliteSchoolDatabaseAdapter(dbPath);
    try {
      const nextState = {
        ...initial,
        updatedAt: now,
        examMarksStore: { 'SA-1': { 'stu-1': { English: 79 } } },
      };
      const edited = db2.applyMarkDeltas({
        nextState,
        deltas: [{ kind: 'subject_mark', examId: 'SA-1', studentId: 'stu-1', subject: 'English', value: 79 }],
        actor: 'admin',
        role: 'admin',
        source: '127.0.0.*',
      });
      assert.equal(edited.length, 1);
      assert.equal(edited[0].prevValue, '72');
      assert.equal(edited[0].newValue, '79');
      const logs = db2.listAuditLogsFiltered({ action: 'marks.edited' });
      assert.equal(logs.length, 1);
      assert.match(logs[0].summary, /72 → 79/);
    } finally {
      db2.close();
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('audit summary stats, actor filter, latest login lookup, and human-readable delta work summaries work accurately', () => {
  const db = new SqliteSchoolDatabaseAdapter(':memory:');
  try {
    const now = Date.now();
    const initial = createSampleState();
    initial.updatedAt = now - 2 * 3_600_000;
    initial.examMarksStore = { 'SA-1': { 'stu-1': {} } };
    initial.examBreakdownsStore = {};
    db.writeFullState(initial, { skipAuditTracking: true });

    // Record logins for two staff members
    db.appendAuditLog({
      actor: 'admin',
      role: 'admin',
      action: 'auth.login',
      entityType: 'session',
      entityId: 'admin',
      summary: 'admin (admin) signed in',
      source: '10.0.0.*',
      createdAt: now - 30 * 60_000,
    });
    db.appendAuditLog({
      actor: 'ravi',
      role: 'teacher',
      action: 'auth.login',
      entityType: 'session',
      entityId: 'ravi',
      summary: 'ravi (teacher) signed in',
      source: '10.0.0.*',
      createdAt: now - 15 * 60_000,
    });

    // Initial mark entry produces a crisp human-readable summary (not generic incremental count)
    const afterFirstEntry = {
      ...initial,
      updatedAt: now - 2 * 3_600_000,
      examMarksStore: { 'SA-1': { 'stu-1': { English: 74 } } },
    };
    db.applyMarkDeltas({
      nextState: afterFirstEntry,
      deltas: [{ kind: 'subject_mark', examId: 'SA-1', studentId: 'stu-1', subject: 'English', value: 74 }],
      actor: 'ravi',
      role: 'teacher',
      source: '10.0.0.*',
    });

    const deltaLogsAfterFirst = db.listAuditLogsFiltered({ actor: 'ravi', action: 'delta_update' });
    assert.equal(deltaLogsAfterFirst.length, 1);
    assert.match(deltaLogsAfterFirst[0].summary, /English \(SA-1\)/);
    assert.doesNotMatch(deltaLogsAfterFirst[0].summary, /incremental change/);

    // Post-1h edit logs marks.edited and does NOT spam a duplicate delta_update row
    const afterPost1hEdit = {
      ...afterFirstEntry,
      updatedAt: now,
      examMarksStore: { 'SA-1': { 'stu-1': { English: 80 } } },
    };
    db.applyMarkDeltas({
      nextState: afterPost1hEdit,
      deltas: [{ kind: 'subject_mark', examId: 'SA-1', studentId: 'stu-1', subject: 'English', value: 80 }],
      actor: 'ravi',
      role: 'teacher',
      source: '10.0.0.*',
    });

    assert.equal(db.listAuditLogsFiltered({ actor: 'ravi', action: 'delta_update' }).length, 1);
    assert.equal(db.listAuditLogsFiltered({ actor: 'ravi', action: 'marks.edited' }).length, 1);

    // Summary metrics & actor list & latest login timestamp
    const summary = db.getAuditTrailSummary(now - 7 * 24 * 3_600_000);
    assert.equal(summary.activeStaffCount, 2);
    assert.equal(summary.signIns, 2);
    assert.equal(summary.post1hMarkEdits, 1);
    assert.equal(summary.alerts, 1);
    assert.deepEqual(summary.actors, ['admin', 'ravi']);

    assert.equal(db.getLatestLoginTimestampForActor('ravi', now - 3_600_000), now - 15 * 60_000);
    assert.equal(db.getLatestLoginTimestampForActor('nobody', now - 3_600_000), null);
  } finally {
    db.close();
  }
});



