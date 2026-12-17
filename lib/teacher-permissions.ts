import {
  ExamConfig,
  SA_CO_SCHOLASTIC_INDICATOR_KEYS,
  SaCoScholasticIndicatorKey,
  isPtExam,
} from './report-card-types';

export type TeacherType = 'academic' | 'co_scholastic';

export interface TeacherClassSubjectAssignment {
  section: string;
  subject: string;
}

export interface TeacherProfile {
  id: string;
  name: string;
  username: string;
  teacherType?: TeacherType;
  allowedCoScholasticKeys?: SaCoScholasticIndicatorKey[];
  assignedSubject: string;
  assignedClasses: string[];
  classTeacherOf: string | null; // null = "Not a Class Teacher"
  assignments: TeacherClassSubjectAssignment[];
  createdAt?: number;
  updatedAt?: number;
}

export const CO_SCHOLASTIC_SPECIALIST_SUBJECT_LABEL = 'Page 3 Co-Scholastic';

const VALID_CO_SCHOLASTIC_KEY_SET = new Set<string>(SA_CO_SCHOLASTIC_INDICATOR_KEYS);

export function sanitizeAllowedCoScholasticKeys(raw: unknown): SaCoScholasticIndicatorKey[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<SaCoScholasticIndicatorKey>();
  const out: SaCoScholasticIndicatorKey[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const clean = item.trim();
    if (VALID_CO_SCHOLASTIC_KEY_SET.has(clean)) {
      const key = clean as SaCoScholasticIndicatorKey;
      if (!seen.has(key)) {
        seen.add(key);
        out.push(key);
      }
    }
  }
  return out;
}

export function getEffectiveTeacherType(profile?: TeacherProfile | null): TeacherType {
  return profile?.teacherType === 'co_scholastic' ? 'co_scholastic' : 'academic';
}

export function isCoScholasticSpecialist(profile?: TeacherProfile | null): boolean {
  return getEffectiveTeacherType(profile) === 'co_scholastic';
}

export const NOT_A_CLASS_TEACHER_VALUE = '__NOT_CLASS_TEACHER__';

export const DEFAULT_TEACHER_PRATHAM_PROFILE: TeacherProfile = {
  id: 'teacher-pratham',
  name: 'Pratham',
  username: 'pratham',
  assignedSubject: 'Science',
  assignedClasses: [
    'Sparkle',
    'Twinkle',
    'Topaz',
    'Jade',
    'Garnet',
    'Emerald',
    'Ruby',
    'Diamond',
  ],
  classTeacherOf: null,
  assignments: [
    { section: 'Sparkle', subject: 'Science' },
    { section: 'Twinkle', subject: 'Science' },
    { section: 'Topaz', subject: 'Science' },
    { section: 'Jade', subject: 'Science' },
    { section: 'Garnet', subject: 'Science' },
    { section: 'Emerald', subject: 'Science' },
    { section: 'Ruby', subject: 'Science' },
    { section: 'Diamond', subject: 'Science' },
  ],
};

export function normalizeSubjectKey(subject: string): string {
  const trimmed = (subject || '').trim().toLowerCase();
  if (trimmed === 'mathematics' || trimmed === 'math') return 'maths';
  if (trimmed === 'cs') return 'computer science';
  if (trimmed === 'ss' || trimmed === 'sst') return 'social science';
  return trimmed;
}

export function subjectsMatch(a: string, b: string): boolean {
  if (!a || !b) return false;
  return normalizeSubjectKey(a) === normalizeSubjectKey(b);
}

export function sectionsMatch(a: string, b: string): boolean {
  if (!a || !b) return false;
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}

export function normalizeClassTeacherValue(raw: string | null | undefined): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (
    !trimmed ||
    trimmed === NOT_A_CLASS_TEACHER_VALUE ||
    trimmed.toLowerCase() === 'none' ||
    trimmed.toLowerCase() === 'not a class teacher' ||
    trimmed.toLowerCase() === 'null'
  ) {
    return null;
  }
  return trimmed;
}

export function normalizeTeacherProfile(
  input: {
    id?: string;
    name: string;
    username: string;
    teacherType?: TeacherType | string;
    allowedCoScholasticKeys?: unknown;
    assignedSubject: string;
    assignedClasses?: string[];
    classTeacherOf?: string | null;
    assignments?: TeacherClassSubjectAssignment[];
    createdAt?: number;
    updatedAt?: number;
  }
): TeacherProfile {
  const cleanUsername = (input.username || '').trim().toLowerCase();
  const cleanName = (input.name || '').trim() || cleanUsername;
  const teacherType: TeacherType =
    input.teacherType === 'co_scholastic' ? 'co_scholastic' : 'academic';
  const allowedCoScholasticKeys = sanitizeAllowedCoScholasticKeys(input.allowedCoScholasticKeys);

  if (teacherType === 'co_scholastic') {
    return {
      id: input.id || `teacher-${cleanUsername}`,
      name: cleanName,
      username: cleanUsername,
      teacherType: 'co_scholastic',
      allowedCoScholasticKeys,
      assignedSubject: (input.assignedSubject || '').trim() || CO_SCHOLASTIC_SPECIALIST_SUBJECT_LABEL,
      assignedClasses: [],
      classTeacherOf: null,
      assignments: [],
      createdAt: input.createdAt,
      updatedAt: input.updatedAt,
    };
  }

  const cleanSubject = (input.assignedSubject || 'English').trim();
  const classTeacherOf = normalizeClassTeacherValue(input.classTeacherOf);

  const rawAssignedClasses = Array.isArray(input.assignedClasses)
    ? input.assignedClasses.map((c) => (typeof c === 'string' ? c.trim() : '')).filter(Boolean)
    : [];

  const rawAssignments = Array.isArray(input.assignments)
    ? input.assignments
        .filter(
          (a) =>
            a &&
            typeof a.section === 'string' &&
            a.section.trim() !== '' &&
            typeof a.subject === 'string' &&
            a.subject.trim() !== ''
        )
        .map((a) => ({
          section: a.section.trim(),
          subject: a.subject.trim(),
        }))
    : [];

  // Synchronize assignedClasses and assignments:
  // If assignedClasses is provided, ensure every class in assignedClasses is mapped to cleanSubject
  const assignmentMap = new Map<string, TeacherClassSubjectAssignment>();

  for (const cls of rawAssignedClasses) {
    const key = `${cls.toLowerCase()}::${normalizeSubjectKey(cleanSubject)}`;
    assignmentMap.set(key, { section: cls, subject: cleanSubject });
  }

  for (const assign of rawAssignments) {
    // Only keep assignments if rawAssignedClasses was empty OR if it matches rawAssignedClasses
    if (rawAssignedClasses.length === 0) {
      const key = `${assign.section.toLowerCase()}::${normalizeSubjectKey(assign.subject)}`;
      assignmentMap.set(key, assign);
    }
  }

  const normalizedAssignments = Array.from(assignmentMap.values());
  const derivedClasses = Array.from(
    new Set(
      normalizedAssignments
        .filter((a) => subjectsMatch(a.subject, cleanSubject))
        .map((a) => a.section)
    )
  );

  return {
    id: input.id || `teacher-${cleanUsername}`,
    name: cleanName,
    username: cleanUsername,
    teacherType: 'academic',
    allowedCoScholasticKeys: [],
    assignedSubject: cleanSubject,
    assignedClasses: derivedClasses,
    classTeacherOf,
    assignments: normalizedAssignments,
    createdAt: input.createdAt,
    updatedAt: input.updatedAt,
  };
}

export function isClassTeacherForSection(
  section: string,
  role: 'admin' | 'teacher',
  profile?: TeacherProfile | null
): boolean {
  if (
    role !== 'teacher' ||
    !profile ||
    isCoScholasticSpecialist(profile) ||
    !profile.classTeacherOf ||
    !section ||
    section === 'all'
  ) {
    return false;
  }
  return sectionsMatch(profile.classTeacherOf, section);
}

export function getMappedSubjectsForSection(
  section: string,
  profile?: TeacherProfile | null
): string[] {
  if (!profile || !section || section === 'all') return [];
  const matched = new Set<string>();

  if (Array.isArray(profile.assignments)) {
    for (const a of profile.assignments) {
      if (sectionsMatch(a.section, section) && a.subject) {
        matched.add(a.subject);
      }
    }
  }

  if (
    Array.isArray(profile.assignedClasses) &&
    profile.assignedSubject &&
    profile.assignedClasses.some((c) => sectionsMatch(c, section))
  ) {
    matched.add(profile.assignedSubject);
  }

  return Array.from(matched);
}

/**
 * Returns the list of class sections visible to the current user.
 * - Admin sees all classes.
 * - A teacher ONLY sees classes where they are mapped for their subject OR assigned as Class Teacher.
 * - Unmapped classes are completely hidden from other teachers.
 */
export function getVisibleSectionsForUser(
  allSections: string[],
  role: 'admin' | 'teacher',
  profile?: TeacherProfile | null
): string[] {
  if (role === 'admin') {
    return allSections;
  }
  if (!profile) {
    return [];
  }
  if (isCoScholasticSpecialist(profile)) {
    return allSections;
  }
  return allSections.filter((sec) => {
    const hasSubjectMapping = getMappedSubjectsForSection(sec, profile).length > 0;
    const isClassTeacher = isClassTeacherForSection(sec, 'teacher', profile);
    return hasSubjectMapping || isClassTeacher;
  });
}

/**
 * Returns the list of subject names visible to the user in a given class section.
 * - Admin sees all subjects.
 * - Specialist Page 3 teachers see ZERO academic subjects.
 * - Class Teacher of `section` sees ALL subjects in `section` (view-only for unmapped subjects).
 * - Subject Teacher (not Class Teacher of `section`) sees ONLY their mapped subject(s) in `section`.
 */
export function getVisibleSubjectsForClass(
  allSubjectNames: string[],
  section: string,
  role: 'admin' | 'teacher',
  profile?: TeacherProfile | null
): string[] {
  if (role === 'admin') {
    return allSubjectNames;
  }
  if (!profile || isCoScholasticSpecialist(profile) || !section || section === 'all') {
    return [];
  }
  if (isClassTeacherForSection(section, 'teacher', profile)) {
    return allSubjectNames;
  }
  const mappedSubjects = getMappedSubjectsForSection(section, profile);
  return allSubjectNames.filter((subName) =>
    mappedSubjects.some((mapped) => subjectsMatch(mapped, subName))
  );
}

/**
 * Returns the list of subject names that the user is allowed to EDIT (marks & subject remarks) in `section`.
 * - Admin can edit all subjects.
 * - Specialist Page 3 teachers can edit ZERO academic subjects.
 * - Teacher can ONLY edit subjects explicitly mapped to them in `section` (even if they are Class Teacher of `section`).
 * - Class Teacher has strictly view-only access ("just see, no modification") for all unmapped subjects in their class.
 */
export function getEditableSubjectsForClass(
  allSubjectNames: string[],
  section: string,
  role: 'admin' | 'teacher',
  profile?: TeacherProfile | null
): string[] {
  if (role === 'admin') {
    return allSubjectNames;
  }
  if (!profile || isCoScholasticSpecialist(profile) || !section || section === 'all') {
    return [];
  }
  const mappedSubjects = getMappedSubjectsForSection(section, profile);
  return allSubjectNames.filter((subName) =>
    mappedSubjects.some((mapped) => subjectsMatch(mapped, subName))
  );
}

/**
 * Checks whether the current user can modify marks or subject remarks for `(section, subjectName)`.
 */
export function canUserEditSubjectInClass(
  section: string,
  subjectName: string,
  role: 'admin' | 'teacher',
  profile?: TeacherProfile | null
): boolean {
  if (role === 'admin') return true;
  if (!profile || isCoScholasticSpecialist(profile) || !section || !subjectName || section === 'all') {
    return false;
  }
  const mappedSubjects = getMappedSubjectsForSection(section, profile);
  return mappedSubjects.some((mapped) => subjectsMatch(mapped, subjectName));
}

/**
 * Resolves the list of SA exam IDs currently open ("Live") for Page 3 Co-Scholastic specialist editing.
 * - PT exams are always excluded because Page 3 Co-Scholastic remarks belong strictly to SA report cards.
 * - When `liveCoScholasticExamIds` is explicitly stored by Admin, only those valid SA exams are returned.
 * - When unset/undefined (legacy state), defaults to `[liveExamId]` if `liveExamId` is an SA exam, otherwise `[]`.
 */
export function resolveLiveCoScholasticExamIds(params: {
  liveCoScholasticExamIds?: string[] | null;
  liveExamId?: string | null;
  examConfigs?: Record<string, ExamConfig> | null;
}): string[] {
  const configs = params.examConfigs || {};
  const configKeys = Object.keys(configs);
  const isValidSaExam = (examId: string): boolean => {
    const clean = (examId || '').trim();
    if (!clean) return false;
    const cfg = configs[clean];
    if (configKeys.length > 0 && !cfg) return false;
    return !isPtExam(cfg?.code || clean);
  };

  if (Array.isArray(params.liveCoScholasticExamIds)) {
    const seen = new Set<string>();
    const out: string[] = [];
    for (const rawId of params.liveCoScholasticExamIds) {
      if (typeof rawId !== 'string') continue;
      const clean = rawId.trim();
      if (isValidSaExam(clean) && !seen.has(clean)) {
        seen.add(clean);
        out.push(clean);
      }
    }
    return out;
  }

  const cleanLive = typeof params.liveExamId === 'string' ? params.liveExamId.trim() : '';
  return cleanLive && isValidSaExam(cleanLive) ? [cleanLive] : [];
}

/**
 * Returns the Page 3 Co-Scholastic indicator keys a user is permitted to edit.
 */
export function getAllowedCoScholasticKeysForUser(
  role: 'admin' | 'teacher',
  profile?: TeacherProfile | null
): SaCoScholasticIndicatorKey[] {
  if (role === 'admin') {
    return [...SA_CO_SCHOLASTIC_INDICATOR_KEYS];
  }
  if (!profile) return [];
  if (isCoScholasticSpecialist(profile)) {
    return sanitizeAllowedCoScholasticKeys(profile.allowedCoScholasticKeys);
  }
  if (profile.classTeacherOf) {
    return [...SA_CO_SCHOLASTIC_INDICATOR_KEYS];
  }
  return [];
}

/**
 * Checks whether a user can edit a specific Page 3 Co-Scholastic indicator key in `section`.
 */
export function canUserEditCoScholasticKey(
  section: string,
  key: SaCoScholasticIndicatorKey,
  role: 'admin' | 'teacher',
  profile?: TeacherProfile | null
): boolean {
  if (role === 'admin') return true;
  if (!profile) return false;
  if (isCoScholasticSpecialist(profile)) {
    return sanitizeAllowedCoScholasticKeys(profile.allowedCoScholasticKeys).includes(key);
  }
  return isClassTeacherForSection(section, 'teacher', profile);
}

/**
 * Checks whether the current user is permitted to edit Page 3 Co-Scholastic remarks for `examId`.
 * - Admin: always true.
 * - Specialist (`co_scholastic`): true ONLY when `examId` is an SA exam (never PT) AND in `liveCoScholasticExamIds`.
 * - Academic Class Teacher: true when `examId` matches `liveExamId` (or `!liveExamId`).
 */
export function canUserEditCoScholasticExam(params: {
  examId: string | null | undefined;
  liveExamId: string | null | undefined;
  liveCoScholasticExamIds?: string[] | null;
  examConfigs?: Record<string, ExamConfig> | null;
  role: 'admin' | 'teacher';
  profile?: TeacherProfile | null;
}): boolean {
  const { examId, liveExamId, liveCoScholasticExamIds, examConfigs, role, profile } = params;
  if (role === 'admin') return true;
  if (!profile) return false;
  const cleanExam = typeof examId === 'string' ? examId.trim() : '';
  if (!cleanExam) return false;

  if (isCoScholasticSpecialist(profile)) {
    const cfg = examConfigs?.[cleanExam];
    if (isPtExam(cfg?.code || cleanExam)) return false;
    const liveSaIds = resolveLiveCoScholasticExamIds({
      liveCoScholasticExamIds,
      liveExamId,
      examConfigs,
    });
    return liveSaIds.includes(cleanExam);
  }

  return canUserEditExam(cleanExam, liveExamId, role);
}

/**
 * Checks whether the current user is permitted to edit marks or remarks for `examId`.
 * - Admin can always edit any exam (live or archived).
 * - When Admin has configured a `liveExamId`, teachers can ONLY edit that live exam
 *   and have strictly view-only access to all other exams.
 */
export function canUserEditExam(
  examId: string | null | undefined,
  liveExamId: string | null | undefined,
  role: 'admin' | 'teacher'
): boolean {
  if (role === 'admin') return true;
  const cleanLive = typeof liveExamId === 'string' ? liveExamId.trim() : '';
  if (!cleanLive) return true;
  const cleanExam = typeof examId === 'string' ? examId.trim() : '';
  return cleanExam === cleanLive;
}

/**
 * Checks whether the current user can view a given class section.
 */
export function canUserViewSection(
  section: string,
  role: 'admin' | 'teacher',
  profile?: TeacherProfile | null
): boolean {
  if (role === 'admin') return true;
  if (!profile || !section) return false;
  if (isCoScholasticSpecialist(profile)) {
    return true;
  }
  if (section === 'all') return false;
  return (
    getMappedSubjectsForSection(section, profile).length > 0 ||
    isClassTeacherForSection(section, 'teacher', profile)
  );
}

export function renameSectionInTeacherProfile(
  profile: TeacherProfile,
  oldSection: string,
  newSection: string
): TeacherProfile {
  const cleanOld = (oldSection || '').trim();
  const cleanNew = (newSection || '').trim();
  if (!cleanOld || !cleanNew || sectionsMatch(cleanOld, cleanNew)) {
    return profile;
  }

  let changed = false;
  const nextAssignedClasses: string[] = [];
  const seenClasses = new Set<string>();
  for (const cls of profile.assignedClasses || []) {
    const mapped = sectionsMatch(cls, cleanOld) ? cleanNew : cls;
    if (mapped !== cls) changed = true;
    const key = mapped.toLowerCase();
    if (!seenClasses.has(key)) {
      seenClasses.add(key);
      nextAssignedClasses.push(mapped);
    }
  }

  const nextAssignments: TeacherClassSubjectAssignment[] = [];
  const seenAssign = new Set<string>();
  for (const assign of profile.assignments || []) {
    const mappedSection = sectionsMatch(assign.section, cleanOld) ? cleanNew : assign.section;
    if (mappedSection !== assign.section) changed = true;
    const key = `${mappedSection.toLowerCase()}::${normalizeSubjectKey(assign.subject)}`;
    if (!seenAssign.has(key)) {
      seenAssign.add(key);
      nextAssignments.push({
        section: mappedSection,
        subject: assign.subject,
      });
    }
  }

  let nextClassTeacherOf = profile.classTeacherOf;
  if (profile.classTeacherOf && sectionsMatch(profile.classTeacherOf, cleanOld)) {
    nextClassTeacherOf = cleanNew;
    changed = true;
  }

  if (!changed) return profile;

  return {
    ...profile,
    assignedClasses: nextAssignedClasses,
    assignments: nextAssignments,
    classTeacherOf: nextClassTeacherOf,
    updatedAt: Date.now(),
  };
}

export function removeSectionFromTeacherProfile(
  profile: TeacherProfile,
  sectionToRemove: string
): TeacherProfile {
  const cleanTarget = (sectionToRemove || '').trim();
  if (!cleanTarget) return profile;

  const nextAssignedClasses = (profile.assignedClasses || []).filter(
    (cls) => !sectionsMatch(cls, cleanTarget)
  );
  const nextAssignments = (profile.assignments || []).filter(
    (assign) => !sectionsMatch(assign.section, cleanTarget)
  );
  const nextClassTeacherOf =
    profile.classTeacherOf && sectionsMatch(profile.classTeacherOf, cleanTarget)
      ? null
      : profile.classTeacherOf;

  const changed =
    nextAssignedClasses.length !== (profile.assignedClasses || []).length ||
    nextAssignments.length !== (profile.assignments || []).length ||
    nextClassTeacherOf !== profile.classTeacherOf;

  if (!changed) return profile;

  return {
    ...profile,
    assignedClasses: nextAssignedClasses,
    assignments: nextAssignments,
    classTeacherOf: nextClassTeacherOf,
    updatedAt: Date.now(),
  };
}

export function renameSubjectInTeacherProfile(
  profile: TeacherProfile,
  oldSubject: string,
  newSubject: string
): TeacherProfile {
  const cleanOld = (oldSubject || '').trim();
  const cleanNew = (newSubject || '').trim();
  if (!cleanOld || !cleanNew || cleanOld.toLowerCase() === cleanNew.toLowerCase()) {
    return profile;
  }

  let changed = false;
  let nextAssignedSubject = profile.assignedSubject;
  if (profile.assignedSubject.trim().toLowerCase() === cleanOld.toLowerCase()) {
    nextAssignedSubject = cleanNew;
    changed = true;
  }

  const nextAssignments: TeacherClassSubjectAssignment[] = [];
  const seenAssign = new Set<string>();
  for (const assign of profile.assignments || []) {
    const mappedSubject =
      assign.subject.trim().toLowerCase() === cleanOld.toLowerCase()
        ? cleanNew
        : assign.subject;
    if (mappedSubject !== assign.subject) changed = true;
    const key = `${assign.section.toLowerCase()}::${normalizeSubjectKey(mappedSubject)}`;
    if (!seenAssign.has(key)) {
      seenAssign.add(key);
      nextAssignments.push({
        section: assign.section,
        subject: mappedSubject,
      });
    }
  }

  if (!changed) return profile;

  return {
    ...profile,
    assignedSubject: nextAssignedSubject,
    assignments: nextAssignments,
    updatedAt: Date.now(),
  };
}

export interface StudentMarksShape {
  id: string;
  section: string;
  marks: Record<string, number | 'AB' | null>;
  breakdowns?: Record<string, Record<string, number | 'AB' | null | undefined>>;
}

/**
 * Ensures client-side bulk imports / pastes never mutate marks or breakdowns
 * for subjects/classes that the active teacher is not permitted to edit.
 */
export function filterImportedStudentsForRole<T extends StudentMarksShape>(params: {
  previousStudents: T[];
  candidateStudents: T[];
  role: 'admin' | 'teacher';
  teacherProfile?: TeacherProfile | null;
}): { students: T[]; appliedMarkUpdates: number; blockedUpdates: number } {
  const { previousStudents, candidateStudents, role, teacherProfile } = params;
  if (role === 'admin') {
    return {
      students: candidateStudents,
      appliedMarkUpdates: candidateStudents.length,
      blockedUpdates: 0,
    };
  }

  const candidateMap = new Map<string, T>();
  for (const stu of candidateStudents) {
    candidateMap.set(stu.id, stu);
  }

  let appliedMarkUpdates = 0;
  let blockedUpdates = 0;

  const students = previousStudents.map((prevStu) => {
    const incoming = candidateMap.get(prevStu.id);
    if (!incoming) return prevStu;

    const nextMarks: Record<string, number | 'AB' | null> = { ...prevStu.marks };
    const nextBreakdowns = prevStu.breakdowns ? { ...prevStu.breakdowns } : {};
    let rowChanged = false;

    const allSubjects = new Set([
      ...Object.keys(prevStu.marks || {}),
      ...Object.keys(incoming.marks || {}),
      ...Object.keys(prevStu.breakdowns || {}),
      ...Object.keys(incoming.breakdowns || {}),
    ]);

    for (const subName of allSubjects) {
      const incomingMark = incoming.marks?.[subName];
      const prevMark = prevStu.marks?.[subName];
      const incomingBd = incoming.breakdowns?.[subName];
      const prevBd = prevStu.breakdowns?.[subName];

      const markChanged = incomingMark !== prevMark;
      const bdChanged = JSON.stringify(incomingBd ?? null) !== JSON.stringify(prevBd ?? null);
      if (!markChanged && !bdChanged) continue;

      if (!canUserEditSubjectInClass(prevStu.section, subName, 'teacher', teacherProfile)) {
        blockedUpdates++;
        continue;
      }

      if (markChanged) {
        nextMarks[subName] = incomingMark ?? null;
        rowChanged = true;
      }
      if (bdChanged) {
        if (incomingBd) {
          nextBreakdowns[subName] = incomingBd;
        } else {
          delete nextBreakdowns[subName];
        }
        rowChanged = true;
      }
      appliedMarkUpdates++;
    }

    if (!rowChanged) return prevStu;
    return {
      ...prevStu,
      marks: nextMarks,
      breakdowns: Object.keys(nextBreakdowns).length > 0 ? nextBreakdowns : prevStu.breakdowns,
    };
  });

  return { students, appliedMarkUpdates, blockedUpdates };
}

/**
 * Resolves the initial class section for a teacher session:
 * 1. Keeps candidateSection if the teacher can edit at least one subject in it.
 * 2. Otherwise prefers the first section where the teacher has editable mapped subjects.
 * 3. Otherwise keeps candidateSection if viewable (Class Teacher view-only).
 * 4. Otherwise falls back to the first viewable section, or '__NONE__' if unmapped.
 */
export function resolveInitialTeacherSection(
  allSections: string[],
  candidateSection: string | null | undefined,
  profile: TeacherProfile | null | undefined,
  subjectNames: string[]
): string {
  if (isCoScholasticSpecialist(profile)) {
    if (allSections.length === 0) return '__NONE__';
    if (candidateSection === 'all') return 'all';
    if (candidateSection) {
      const matched = allSections.find((sec) => sectionsMatch(sec, candidateSection));
      if (matched) return matched;
    }
    return 'all';
  }

  const visible = getVisibleSectionsForUser(allSections, 'teacher', profile);
  if (visible.length === 0) return '__NONE__';

  const editable = visible.filter(
    (sec) => getEditableSubjectsForClass(subjectNames, sec, 'teacher', profile).length > 0
  );

  if (candidateSection && candidateSection !== 'all') {
    const matchingEditable = editable.find((sec) => sectionsMatch(sec, candidateSection));
    if (matchingEditable) return matchingEditable;
  }

  if (editable.length > 0) {
    return editable[0];
  }

  if (candidateSection && candidateSection !== 'all') {
    const matchingVisible = visible.find((sec) => sectionsMatch(sec, candidateSection));
    if (matchingVisible) return matchingVisible;
  }

  return visible[0];
}

/**
 * Computes default subject, remark, and export scopes for a teacher in a given class section.
 * - Class Teacher division -> defaults to 'all' / 'all_consolidated' (all-subject view).
 * - Subject Teacher division -> defaults to their first mapped visible subject name.
 */
export function getDefaultTeacherScopesForSection(params: {
  section: string;
  profile?: TeacherProfile | null;
  visibleSubjectNames: string[];
}): {
  selectedSubject: string;
  internalActiveSubject: string;
  selectedRemarkScope: string;
  exportSubjectScope: string;
} {
  const { section, profile, visibleSubjectNames } = params;
  const firstSub = visibleSubjectNames[0] || '';
  const isCt = isClassTeacherForSection(section, 'teacher', profile);

  if (isCt) {
    return {
      selectedSubject: 'all',
      internalActiveSubject: firstSub,
      selectedRemarkScope: 'all',
      exportSubjectScope: 'all_consolidated',
    };
  }

  return {
    selectedSubject: firstSub,
    internalActiveSubject: firstSub,
    selectedRemarkScope: firstSub,
    exportSubjectScope: firstSub,
  };
}

/**
 * Picks the best initial exam for a teacher session:
 * - Keeps `preferredExam` if the teacher has at least one visible subject across any of their visible classes.
 * - Otherwise picks the first configured exam where they do have at least one visible subject (e.g., SA-1 for Computer Science in Classes 6–8).
 * - Falls back to `preferredExam`.
 */
export function resolveInitialTeacherExam(params: {
  preferredExam: string;
  examIds: string[];
  getSubjectsForExamAndSection: (examId: string, section: string) => string[];
  allSections: string[];
  profile?: TeacherProfile | null;
}): string {
  const { preferredExam, examIds, getSubjectsForExamAndSection, allSections, profile } = params;
  if (!profile) return preferredExam;

  const visibleSections = getVisibleSectionsForUser(allSections, 'teacher', profile);
  if (visibleSections.length === 0) return preferredExam;

  const hasVisibleSubjectInExam = (examId: string): boolean => {
    for (const sec of visibleSections) {
      const allSubs = getSubjectsForExamAndSection(examId, sec);
      if (getVisibleSubjectsForClass(allSubs, sec, 'teacher', profile).length > 0) {
        return true;
      }
    }
    return false;
  };

  if (preferredExam && examIds.includes(preferredExam) && hasVisibleSubjectInExam(preferredExam)) {
    return preferredExam;
  }

  for (const examId of examIds) {
    if (hasVisibleSubjectInExam(examId)) {
      return examId;
    }
  }

  return preferredExam;
}

/**
 * Picks the best initial SA exam for a Page 3 Co-Scholastic specialist account:
 * - Prefers `preferredExam` if it is a Live SA exam.
 * - Otherwise picks the first configured Live SA exam.
 * - Otherwise picks the first configured SA exam (never PT).
 */
export function resolveInitialSpecialistExam(params: {
  preferredExam?: string | null;
  liveExamId?: string | null;
  liveCoScholasticExamIds?: string[] | null;
  examConfigs?: Record<string, ExamConfig> | null;
}): string {
  const configs = params.examConfigs || {};
  const examIds = Object.keys(configs);
  if (examIds.length === 0) return params.preferredExam || 'SA-1';

  const isSaExamId = (id: string): boolean => {
    const cfg = configs[id];
    return Boolean(cfg) && !isPtExam(cfg.code || id);
  };

  const liveSaIds = resolveLiveCoScholasticExamIds({
    liveCoScholasticExamIds: params.liveCoScholasticExamIds,
    liveExamId: params.liveExamId,
    examConfigs: configs,
  });

  const cleanPreferred =
    typeof params.preferredExam === 'string' ? params.preferredExam.trim() : '';
  if (cleanPreferred && liveSaIds.includes(cleanPreferred) && isSaExamId(cleanPreferred)) {
    return cleanPreferred;
  }
  if (liveSaIds.length > 0 && isSaExamId(liveSaIds[0])) {
    return liveSaIds[0];
  }

  if (cleanPreferred && isSaExamId(cleanPreferred)) {
    return cleanPreferred;
  }

  const firstSa = examIds.find((id) => isSaExamId(id));
  return firstSa || examIds[0] || 'SA-1';
}

/**
 * Compares two TeacherProfile snapshots by their effective permission fields
 * so 10-second background polling detects Admin reassignments immediately.
 */
export function didTeacherPermissionsChange(
  prev: TeacherProfile | null | undefined,
  next: TeacherProfile | null | undefined
): boolean {
  if (!prev && !next) return false;
  if (!prev || !next) return true;
  if (prev.username !== next.username) return true;
  if (prev.name !== next.name) return true;
  if (getEffectiveTeacherType(prev) !== getEffectiveTeacherType(next)) return true;

  const prevCoKeys = [...sanitizeAllowedCoScholasticKeys(prev.allowedCoScholasticKeys)].sort();
  const nextCoKeys = [...sanitizeAllowedCoScholasticKeys(next.allowedCoScholasticKeys)].sort();
  if (prevCoKeys.length !== nextCoKeys.length) return true;
  for (let i = 0; i < prevCoKeys.length; i++) {
    if (prevCoKeys[i] !== nextCoKeys[i]) return true;
  }

  if (!subjectsMatch(prev.assignedSubject, next.assignedSubject)) return true;
  if ((prev.classTeacherOf || null) !== (next.classTeacherOf || null)) return true;

  const prevClasses = [...(prev.assignedClasses || [])].map((c) => c.toLowerCase()).sort();
  const nextClasses = [...(next.assignedClasses || [])].map((c) => c.toLowerCase()).sort();
  if (prevClasses.length !== nextClasses.length) return true;
  for (let i = 0; i < prevClasses.length; i++) {
    if (prevClasses[i] !== nextClasses[i]) return true;
  }

  const prevAssigns = [...(prev.assignments || [])]
    .map((a) => `${a.section.toLowerCase()}::${normalizeSubjectKey(a.subject)}`)
    .sort();
  const nextAssigns = [...(next.assignments || [])]
    .map((a) => `${a.section.toLowerCase()}::${normalizeSubjectKey(a.subject)}`)
    .sort();
  if (prevAssigns.length !== nextAssigns.length) return true;
  for (let i = 0; i < prevAssigns.length; i++) {
    if (prevAssigns[i] !== nextAssigns[i]) return true;
  }

  return false;
}

export interface TeacherCoverageSlot {
  section: string;
  subject: string;
  teachers: Array<{ id: string; name: string; username: string }>;
  status: 'unassigned' | 'assigned' | 'overlap';
}

export interface TeacherCoverageClassRow {
  section: string;
  classTeachers: Array<{ id: string; name: string; username: string }>;
  classTeacherStatus: 'missing' | 'assigned' | 'conflict';
  slots: TeacherCoverageSlot[];
  unassignedSubjectsCount: number;
  overlapSubjectsCount: number;
}

export interface TeacherCoverageMatrix {
  subjects: string[];
  rows: TeacherCoverageClassRow[];
  totalSlots: number;
  coveredSlots: number;
  unassignedSlots: number;
  overlapSlots: number;
  classesMissingClassTeacher: number;
  classesWithClassTeacherConflict: number;
}

/**
 * Builds an admin coverage & conflict audit matrix across all school classes and subjects.
 * Highlights missing Class Teachers, duplicate Class Teachers, unassigned subject slots,
 * and overlapping teacher assignments for the same (class, subject) pair.
 */
export function buildTeacherCoverageMatrix(params: {
  teachers: TeacherProfile[];
  sections: string[];
  subjects: string[];
}): TeacherCoverageMatrix {
  const cleanSections = Array.from(
    new Set(params.sections.map((s) => (s || '').trim()).filter(Boolean))
  );
  const cleanSubjects = Array.from(
    new Set(params.subjects.map((s) => (s || '').trim()).filter(Boolean))
  );
  const teachers = (Array.isArray(params.teachers) ? params.teachers : []).filter(
    (t) => !isCoScholasticSpecialist(t)
  );

  let totalSlots = 0;
  let coveredSlots = 0;
  let unassignedSlots = 0;
  let overlapSlots = 0;
  let classesMissingClassTeacher = 0;
  let classesWithClassTeacherConflict = 0;

  const rows: TeacherCoverageClassRow[] = cleanSections.map((section) => {
    const classTeachers = teachers
      .filter((t) => isClassTeacherForSection(section, 'teacher', t))
      .map((t) => ({ id: t.id, name: t.name, username: t.username }));

    const classTeacherStatus: TeacherCoverageClassRow['classTeacherStatus'] =
      classTeachers.length === 0
        ? 'missing'
        : classTeachers.length === 1
          ? 'assigned'
          : 'conflict';

    if (classTeacherStatus === 'missing') classesMissingClassTeacher += 1;
    if (classTeacherStatus === 'conflict') classesWithClassTeacherConflict += 1;

    let unassignedSubjectsCount = 0;
    let overlapSubjectsCount = 0;

    const slots: TeacherCoverageSlot[] = cleanSubjects.map((subject) => {
      totalSlots += 1;
      const matched = teachers
        .filter((t) => canUserEditSubjectInClass(section, subject, 'teacher', t))
        .map((t) => ({ id: t.id, name: t.name, username: t.username }));

      const status: TeacherCoverageSlot['status'] =
        matched.length === 0 ? 'unassigned' : matched.length === 1 ? 'assigned' : 'overlap';

      if (status === 'unassigned') {
        unassignedSlots += 1;
        unassignedSubjectsCount += 1;
      } else {
        coveredSlots += 1;
        if (status === 'overlap') {
          overlapSlots += 1;
          overlapSubjectsCount += 1;
        }
      }

      return {
        section,
        subject,
        teachers: matched,
        status,
      };
    });

    return {
      section,
      classTeachers,
      classTeacherStatus,
      slots,
      unassignedSubjectsCount,
      overlapSubjectsCount,
    };
  });

  return {
    subjects: cleanSubjects,
    rows,
    totalSlots,
    coveredSlots,
    unassignedSlots,
    overlapSlots,
    classesMissingClassTeacher,
    classesWithClassTeacherConflict,
  };
}

