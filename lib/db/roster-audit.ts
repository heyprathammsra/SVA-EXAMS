import type { PersistedErpState } from '../erp-persistence';
import { getEffectiveExamConfigForClass } from '../report-card-types';

export interface DuplicateRollIssue {
  section: string;
  rollNo: string;
  studentIds: string[];
  studentNames: string[];
}

export interface OutOfRangeMarkIssue {
  examId: string;
  section: string;
  studentId: string;
  studentName: string;
  subject: string;
  mark: number;
  maxMarks: number;
}

export interface ClassRosterAuditSummary {
  section: string;
  gradeLabel: string;
  studentCount: number;
  duplicateRollsCount: number;
  missingDobCount: number;
  missingParentsCount: number;
  missingPhotoCount: number;
  outOfRangeMarksCount: number;
}

export interface RosterDataAuditReport {
  totalStudents: number;
  totalClasses: number;
  duplicateRolls: DuplicateRollIssue[];
  outOfRangeMarks: OutOfRangeMarkIssue[];
  blankNameStudentIds: string[];
  unmappedSectionStudents: Array<{ studentId: string; studentName: string; section: string }>;
  missingDobTotal: number;
  missingParentsTotal: number;
  missingPhotoTotal: number;
  criticalCount: number;
  warningCount: number;
  classes: ClassRosterAuditSummary[];
  auditedAt: number;
}

/**
 * Scans the complete school roster and exam marks store for data-quality anomalies:
 * duplicate roll numbers per class, blank student names, unmapped class sections,
 * out-of-range marks (< 0 or > maxMarks), and missing profile fields (DOB, parent names, photos).
 */
export function computeRosterDataAudit(
  state: PersistedErpState | null,
  nowMs: number = Date.now()
): RosterDataAuditReport {
  const students = Array.isArray(state?.students) ? state.students : [];
  const classes = Array.isArray(state?.classes) ? state.classes : [];
  const examConfigs = state?.examConfigs || {};
  const examMarksStore = state?.examMarksStore || {};

  const knownSections = new Map<string, { section: string; gradeLabel: string }>();
  for (const cls of classes) {
    const sec = (cls.section || '').trim();
    if (!sec) continue;
    const key = sec.toLowerCase();
    if (!knownSections.has(key)) {
      const grade = (cls.grade || '').trim();
      knownSections.set(key, {
        section: sec,
        gradeLabel: grade ? `${grade} · ${sec}` : sec,
      });
    }
  }

  const duplicateRolls: DuplicateRollIssue[] = [];
  const outOfRangeMarks: OutOfRangeMarkIssue[] = [];
  const blankNameStudentIds: string[] = [];
  const unmappedSectionStudents: Array<{ studentId: string; studentName: string; section: string }> =
    [];

  // Track rolls per class section
  const rollsBySection = new Map<
    string,
    Map<string, Array<{ id: string; name: string }>>
  >();

  const perClassStats = new Map<
    string,
    {
      section: string;
      gradeLabel: string;
      studentCount: number;
      duplicateRollsCount: number;
      missingDobCount: number;
      missingParentsCount: number;
      missingPhotoCount: number;
      outOfRangeMarksCount: number;
    }
  >();

  for (const [key, info] of knownSections.entries()) {
    perClassStats.set(key, {
      section: info.section,
      gradeLabel: info.gradeLabel,
      studentCount: 0,
      duplicateRollsCount: 0,
      missingDobCount: 0,
      missingParentsCount: 0,
      missingPhotoCount: 0,
      outOfRangeMarksCount: 0,
    });
  }

  let missingDobTotal = 0;
  let missingParentsTotal = 0;
  let missingPhotoTotal = 0;

  for (const stu of students) {
    const cleanName = (stu.name || '').trim();
    const cleanSection = (stu.section || '').trim();
    const secKey = cleanSection.toLowerCase();

    if (!cleanName) {
      blankNameStudentIds.push(stu.id);
    }

    if (knownSections.size > 0 && (!cleanSection || !knownSections.has(secKey))) {
      unmappedSectionStudents.push({
        studentId: stu.id,
        studentName: cleanName || '(Unnamed)',
        section: cleanSection || '(None)',
      });
    }

    if (!perClassStats.has(secKey)) {
      perClassStats.set(secKey, {
        section: cleanSection || '(Unassigned)',
        gradeLabel: stu.class
          ? `Class ${stu.class} · ${cleanSection || '(Unassigned)'}`
          : cleanSection || '(Unassigned)',
        studentCount: 0,
        duplicateRollsCount: 0,
        missingDobCount: 0,
        missingParentsCount: 0,
        missingPhotoCount: 0,
        outOfRangeMarksCount: 0,
      });
    }

    const bucket = perClassStats.get(secKey)!;
    bucket.studentCount += 1;

    const cleanRoll = (stu.rollNo || '').trim();
    if (cleanRoll) {
      const normalizedRoll = /^\d+$/.test(cleanRoll) ? String(Number(cleanRoll)) : cleanRoll.toLowerCase();
      let secRollMap = rollsBySection.get(secKey);
      if (!secRollMap) {
        secRollMap = new Map();
        rollsBySection.set(secKey, secRollMap);
      }
      const list = secRollMap.get(normalizedRoll) || [];
      list.push({ id: stu.id, name: cleanName || stu.id });
      secRollMap.set(normalizedRoll, list);
    }

    if (!stu.dob || !stu.dob.trim()) {
      bucket.missingDobCount += 1;
      missingDobTotal += 1;
    }

    if ((!stu.fatherName || !stu.fatherName.trim()) && (!stu.motherName || !stu.motherName.trim())) {
      bucket.missingParentsCount += 1;
      missingParentsTotal += 1;
    }

    if (!stu.photoUrl || !stu.photoUrl.trim()) {
      bucket.missingPhotoCount += 1;
      missingPhotoTotal += 1;
    }
  }

  for (const [secKey, secRollMap] of rollsBySection.entries()) {
    const bucket = perClassStats.get(secKey);
    for (const [rollNo, matched] of secRollMap.entries()) {
      if (matched.length > 1) {
        duplicateRolls.push({
          section: bucket?.section || secKey,
          rollNo,
          studentIds: matched.map((m) => m.id),
          studentNames: matched.map((m) => m.name),
        });
        if (bucket) {
          bucket.duplicateRollsCount += 1;
        }
      }
    }
  }

  // Scan marks across all exams for out-of-range values
  const studentMap = new Map(students.map((s) => [s.id, s]));
  for (const [examId, config] of Object.entries(examConfigs)) {
    const maxBySubBySection = new Map<string, Map<string, number>>();
    const getSectionMaxMap = (section: string): Map<string, number> => {
      const key = section.trim().toLowerCase();
      const cached = maxBySubBySection.get(key);
      if (cached) return cached;
      const eff = getEffectiveExamConfigForClass(config, section, classes);
      const map = new Map<string, number>();
      for (const sub of eff?.subjects || []) {
        if (sub?.name && typeof sub.maxMarks === 'number' && Number.isFinite(sub.maxMarks)) {
          map.set(sub.name.trim().toLowerCase(), sub.maxMarks);
        }
      }
      maxBySubBySection.set(key, map);
      return map;
    };

    const examMarks = examMarksStore[examId] || {};
    for (const [studentId, markRecord] of Object.entries(examMarks)) {
      const stu = studentMap.get(studentId);
      if (!stu || !markRecord) continue;
      const secKey = (stu.section || '').trim().toLowerCase();
      const bucket = perClassStats.get(secKey);
      const maxBySub = getSectionMaxMap(stu.section || '');

      for (const [subject, rawVal] of Object.entries(markRecord)) {
        if (typeof rawVal !== 'number' || !Number.isFinite(rawVal)) continue;
        const maxMarks = maxBySub.get(subject.trim().toLowerCase());
        if (maxMarks === undefined) continue;
        if (rawVal < 0 || rawVal > maxMarks) {
          outOfRangeMarks.push({
            examId,
            section: stu.section || '',
            studentId,
            studentName: (stu.name || '').trim() || studentId,
            subject,
            mark: rawVal,
            maxMarks,
          });
          if (bucket) {
            bucket.outOfRangeMarksCount += 1;
          }
        }
      }
    }
  }

  const criticalCount =
    duplicateRolls.length +
    outOfRangeMarks.length +
    blankNameStudentIds.length +
    unmappedSectionStudents.length;

  const warningCount = missingDobTotal + missingParentsTotal + missingPhotoTotal;

  return {
    totalStudents: students.length,
    totalClasses: knownSections.size || perClassStats.size,
    duplicateRolls,
    outOfRangeMarks,
    blankNameStudentIds,
    unmappedSectionStudents,
    missingDobTotal,
    missingParentsTotal,
    missingPhotoTotal,
    criticalCount,
    warningCount,
    classes: Array.from(perClassStats.values()),
    auditedAt: nowMs,
  };
}
