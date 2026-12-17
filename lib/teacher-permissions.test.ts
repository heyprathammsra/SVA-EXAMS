import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildTeacherCoverageMatrix,
  canUserEditCoScholasticExam,
  canUserEditCoScholasticKey,
  canUserEditExam,
  canUserEditSubjectInClass,
  canUserViewSection,
  didTeacherPermissionsChange,
  filterImportedStudentsForRole,
  getAllowedCoScholasticKeysForUser,
  getDefaultTeacherScopesForSection,
  getEditableSubjectsForClass,
  getVisibleSectionsForUser,
  getVisibleSubjectsForClass,
  isClassTeacherForSection,
  isCoScholasticSpecialist,
  NOT_A_CLASS_TEACHER_VALUE,
  normalizeTeacherProfile,
  removeSectionFromTeacherProfile,
  renameSectionInTeacherProfile,
  renameSubjectInTeacherProfile,
  resolveInitialSpecialistExam,
  resolveInitialTeacherExam,
  resolveInitialTeacherSection,
  resolveLiveCoScholasticExamIds,
} from './teacher-permissions';
import { buildProjectedStateJson } from './erp-state-projection';
import { sanitizeAndValidateErpState } from './erp-security';
import {
  PersistedErpState,
  removeStudentFromErpStores,
  switchExamState,
} from './erp-persistence';

const ALL_CLASSES = ['Sparkle', 'Twinkle', 'Topaz', 'Jade', 'Garnet', 'Emerald', 'Ruby', 'Diamond'];
const ALL_SUBJECTS = [
  'English',
  'Hindi',
  'Marathi',
  'Maths',
  'Science',
  'Social Science',
  'Computer Science',
];

describe('teacher-permissions & class-subject mapping', () => {
  it('supports "Not a Class Teacher" option and normalizes assigned classes with subject', () => {
    const teacher = normalizeTeacherProfile({
      name: 'Anita Sharma',
      username: 'anita',
      assignedSubject: 'Maths',
      assignedClasses: ['Sparkle', 'Topaz'],
      classTeacherOf: NOT_A_CLASS_TEACHER_VALUE,
    });

    assert.equal(teacher.classTeacherOf, null);
    assert.deepEqual(teacher.assignedClasses, ['Sparkle', 'Topaz']);
    assert.deepEqual(teacher.assignments, [
      { section: 'Sparkle', subject: 'Maths' },
      { section: 'Topaz', subject: 'Maths' },
    ]);

    // Visible classes: only Sparkle and Topaz (no other unmapped classes)
    assert.deepEqual(getVisibleSectionsForUser(ALL_CLASSES, 'teacher', teacher), [
      'Sparkle',
      'Topaz',
    ]);
    assert.equal(canUserViewSection('Sparkle', 'teacher', teacher), true);
    assert.equal(canUserViewSection('Twinkle', 'teacher', teacher), false);
    assert.equal(canUserViewSection('Diamond', 'teacher', teacher), false);

    // In mapped class Sparkle: can ONLY see and edit Maths (no other subject)
    assert.deepEqual(getVisibleSubjectsForClass(ALL_SUBJECTS, 'Sparkle', 'teacher', teacher), [
      'Maths',
    ]);
    assert.deepEqual(getEditableSubjectsForClass(ALL_SUBJECTS, 'Sparkle', 'teacher', teacher), [
      'Maths',
    ]);
    assert.equal(canUserEditSubjectInClass('Sparkle', 'Maths', 'teacher', teacher), true);
    assert.equal(canUserEditSubjectInClass('Sparkle', 'Science', 'teacher', teacher), false);
    assert.equal(canUserEditSubjectInClass('Twinkle', 'Maths', 'teacher', teacher), false);
  });

  it('allows a Class Teacher to SEE all subjects marks & remarks in their class, but NO modification on unmapped subjects', () => {
    const classTeacher = normalizeTeacherProfile({
      name: 'Rahul Verma',
      username: 'rahul',
      assignedSubject: 'English',
      assignedClasses: ['Sparkle'], // teaches English in Sparkle only
      classTeacherOf: 'Twinkle', // Class Teacher of 6 Twinkle (does not teach a subject in Twinkle)
    });

    assert.equal(classTeacher.classTeacherOf, 'Twinkle');
    assert.equal(isClassTeacherForSection('Twinkle', 'teacher', classTeacher), true);
    assert.equal(isClassTeacherForSection('Sparkle', 'teacher', classTeacher), false);

    // Visible classes: Sparkle (mapped subject) + Twinkle (Class Teacher)
    assert.deepEqual(getVisibleSectionsForUser(ALL_CLASSES, 'teacher', classTeacher), [
      'Sparkle',
      'Twinkle',
    ]);

    // In Sparkle (Subject Teacher only): sees and edits ONLY English
    assert.deepEqual(
      getVisibleSubjectsForClass(ALL_SUBJECTS, 'Sparkle', 'teacher', classTeacher),
      ['English']
    );
    assert.deepEqual(
      getEditableSubjectsForClass(ALL_SUBJECTS, 'Sparkle', 'teacher', classTeacher),
      ['English']
    );
    assert.equal(canUserEditSubjectInClass('Sparkle', 'English', 'teacher', classTeacher), true);
    assert.equal(canUserEditSubjectInClass('Sparkle', 'Maths', 'teacher', classTeacher), false);

    // In Twinkle (Class Teacher only): SEES all 7 subjects, but CANNOT modify any subject
    assert.deepEqual(
      getVisibleSubjectsForClass(ALL_SUBJECTS, 'Twinkle', 'teacher', classTeacher),
      ALL_SUBJECTS
    );
    assert.deepEqual(
      getEditableSubjectsForClass(ALL_SUBJECTS, 'Twinkle', 'teacher', classTeacher),
      []
    );
    for (const sub of ALL_SUBJECTS) {
      assert.equal(
        canUserEditSubjectInClass('Twinkle', sub, 'teacher', classTeacher),
        false,
        `Expected ${sub} in Twinkle to be read-only for Class Teacher`
      );
    }
  });

  it('allows a Class Teacher who also teaches their assigned subject in that same class to edit ONLY their subject while viewing all others read-only', () => {
    const ctAndSubjectTeacher = normalizeTeacherProfile({
      name: 'Sneha Kulkarni',
      username: 'sneha',
      assignedSubject: 'Science',
      assignedClasses: ['Diamond', 'Ruby'],
      classTeacherOf: 'Diamond',
    });

    // In Diamond: sees all 7 subjects, but can ONLY edit Science
    assert.deepEqual(
      getVisibleSubjectsForClass(ALL_SUBJECTS, 'Diamond', 'teacher', ctAndSubjectTeacher),
      ALL_SUBJECTS
    );
    assert.deepEqual(
      getEditableSubjectsForClass(ALL_SUBJECTS, 'Diamond', 'teacher', ctAndSubjectTeacher),
      ['Science']
    );
    assert.equal(canUserEditSubjectInClass('Diamond', 'Science', 'teacher', ctAndSubjectTeacher), true);
    assert.equal(canUserEditSubjectInClass('Diamond', 'English', 'teacher', ctAndSubjectTeacher), false);
    assert.equal(canUserEditSubjectInClass('Diamond', 'Maths', 'teacher', ctAndSubjectTeacher), false);

    // In Ruby (not Class Teacher): sees and edits ONLY Science
    assert.deepEqual(
      getVisibleSubjectsForClass(ALL_SUBJECTS, 'Ruby', 'teacher', ctAndSubjectTeacher),
      ['Science']
    );
    assert.deepEqual(
      getEditableSubjectsForClass(ALL_SUBJECTS, 'Ruby', 'teacher', ctAndSubjectTeacher),
      ['Science']
    );
  });

  it('grants Admin full visibility and edit permissions across all classes and subjects', () => {
    assert.deepEqual(getVisibleSectionsForUser(ALL_CLASSES, 'admin', null), ALL_CLASSES);
    assert.deepEqual(
      getVisibleSubjectsForClass(ALL_SUBJECTS, 'Diamond', 'admin', null),
      ALL_SUBJECTS
    );
    assert.deepEqual(
      getEditableSubjectsForClass(ALL_SUBJECTS, 'Diamond', 'admin', null),
      ALL_SUBJECTS
    );
    assert.equal(canUserEditSubjectInClass('Diamond', 'Maths', 'admin', null), true);
  });

  it('synchronizes teacher profile mappings when Admin renames/deletes classes or renames subjects', () => {
    const teacher = normalizeTeacherProfile({
      name: 'Pratham',
      username: 'pratham',
      assignedSubject: 'Maths',
      assignedClasses: ['Sparkle', 'Topaz'],
      classTeacherOf: 'Sparkle',
    });

    const renamedSection = renameSectionInTeacherProfile(teacher, 'sparkle', 'Lotus');
    assert.deepEqual(renamedSection.assignedClasses, ['Lotus', 'Topaz']);
    assert.equal(renamedSection.classTeacherOf, 'Lotus');
    assert.deepEqual(renamedSection.assignments, [
      { section: 'Lotus', subject: 'Maths' },
      { section: 'Topaz', subject: 'Maths' },
    ]);

    const deletedSection = removeSectionFromTeacherProfile(renamedSection, 'Lotus');
    assert.deepEqual(deletedSection.assignedClasses, ['Topaz']);
    assert.equal(deletedSection.classTeacherOf, null);
    assert.deepEqual(deletedSection.assignments, [{ section: 'Topaz', subject: 'Maths' }]);

    const renamedSubject = renameSubjectInTeacherProfile(deletedSection, 'maths', 'Mathematics');
    assert.equal(renamedSubject.assignedSubject, 'Mathematics');
    assert.deepEqual(renamedSubject.assignments, [{ section: 'Topaz', subject: 'Mathematics' }]);
  });

  it('filters imported student marks by role so teachers cannot overwrite unmapped classes or subjects', () => {
    const teacher = normalizeTeacherProfile({
      name: 'Anita',
      username: 'anita',
      assignedSubject: 'Maths',
      assignedClasses: ['Sparkle'],
      classTeacherOf: 'Twinkle',
    });

    const previousStudents = [
      {
        id: 'stu-1',
        section: 'Sparkle',
        marks: { Maths: 15, Science: 20 },
      },
      {
        id: 'stu-2',
        section: 'Twinkle',
        marks: { Maths: 18, Science: 22 },
      },
    ];

    const candidateStudents = [
      {
        id: 'stu-1',
        section: 'Sparkle',
        marks: { Maths: 24, Science: 99 }, // Maths allowed, Science blocked
      },
      {
        id: 'stu-2',
        section: 'Twinkle',
        marks: { Maths: 99, Science: 99 }, // Twinkle is Class Teacher view-only -> both blocked
      },
    ];

    const teacherFiltered = filterImportedStudentsForRole({
      previousStudents,
      candidateStudents,
      role: 'teacher',
      teacherProfile: teacher,
    });

    assert.equal(teacherFiltered.appliedMarkUpdates, 1);
    assert.equal(teacherFiltered.blockedUpdates, 3);
    assert.equal(teacherFiltered.students[0].marks.Maths, 24);
    assert.equal(teacherFiltered.students[0].marks.Science, 20);
    assert.equal(teacherFiltered.students[1].marks.Maths, 18);
    assert.equal(teacherFiltered.students[1].marks.Science, 22);

    const adminFiltered = filterImportedStudentsForRole({
      previousStudents,
      candidateStudents,
      role: 'admin',
      teacherProfile: null,
    });
    assert.equal(adminFiltered.blockedUpdates, 0);
    assert.equal(adminFiltered.students[0].marks.Science, 99);
    assert.equal(adminFiltered.students[1].marks.Maths, 99);
  });

  it('prefers editable subject class on initial login and resets scopes cleanly when switching to a Class Teacher division', () => {
    const teacher = normalizeTeacherProfile({
      name: 'Anita',
      username: 'anita',
      assignedSubject: 'Maths',
      assignedClasses: ['Sparkle'],
      classTeacherOf: 'Twinkle',
    });

    // Even if persisted Admin selectedClass was Twinkle or Diamond, initial landing prefers editable Sparkle
    assert.equal(
      resolveInitialTeacherSection(ALL_CLASSES, 'Diamond', teacher, ALL_SUBJECTS),
      'Sparkle'
    );
    assert.equal(
      resolveInitialTeacherSection(ALL_CLASSES, 'Twinkle', teacher, ALL_SUBJECTS),
      'Sparkle'
    );

    // Teacher with ONLY Class Teacher division falls back to their Class Teacher class
    const ctOnly = normalizeTeacherProfile({
      name: 'Meera',
      username: 'meera',
      assignedSubject: 'Hindi',
      assignedClasses: [],
      classTeacherOf: 'Topaz',
    });
    assert.equal(
      resolveInitialTeacherSection(ALL_CLASSES, 'Diamond', ctOnly, ALL_SUBJECTS),
      'Topaz'
    );

    // Subject Teacher division defaults to mapped subject
    assert.deepEqual(
      getDefaultTeacherScopesForSection({
        section: 'Sparkle',
        profile: teacher,
        visibleSubjectNames: ['Maths'],
      }),
      {
        selectedSubject: 'Maths',
        internalActiveSubject: 'Maths',
        selectedRemarkScope: 'Maths',
        exportSubjectScope: 'Maths',
      }
    );

    // Class Teacher division defaults to 'all' / 'all_consolidated' instead of staying stuck on 'Maths'
    assert.deepEqual(
      getDefaultTeacherScopesForSection({
        section: 'Twinkle',
        profile: teacher,
        visibleSubjectNames: ALL_SUBJECTS,
      }),
      {
        selectedSubject: 'all',
        internalActiveSubject: 'English',
        selectedRemarkScope: 'all',
        exportSubjectScope: 'all_consolidated',
      }
    );
  });

  it('switches initial teacher exam away from PT-2 to SA-1 when Computer Science is excluded from PT in Classes 6-8', () => {
    const csMiddleSchoolTeacher = normalizeTeacherProfile({
      name: 'Pratham',
      username: 'pratham',
      assignedSubject: 'Computer Science',
      assignedClasses: ['Sparkle', 'Twinkle', 'Topaz', 'Jade', 'Garnet', 'Emerald'],
      classTeacherOf: null,
    });

    const getSubjectsForExamAndSection = (examId: string, section: string): string[] => {
      const isSenior = section === 'Ruby' || section === 'Diamond';
      if (examId === 'PT-1' || examId === 'PT-2') {
        return isSenior
          ? ['English', 'Hindi', 'Maths', 'Science', 'Social Science', 'Computer Science']
          : ['English', 'Hindi', 'Marathi', 'Maths', 'Science', 'Social Science'];
      }
      return ['English', 'Hindi', 'Marathi', 'Maths', 'Science', 'Social Science', 'Computer Science'];
    };

    // Admin left active exam on PT-2, but Computer Science only runs in SA-1/SA-2 for Classes 6-8
    assert.equal(
      resolveInitialTeacherExam({
        preferredExam: 'PT-2',
        examIds: ['PT-1', 'SA-1', 'PT-2', 'SA-2'],
        getSubjectsForExamAndSection,
        allSections: ALL_CLASSES,
        profile: csMiddleSchoolTeacher,
      }),
      'SA-1'
    );

    // If assigned Class 9 (Diamond), PT-2 includes Computer Science so PT-2 is preserved
    const csSeniorTeacher = normalizeTeacherProfile({
      name: 'Pratham',
      username: 'pratham',
      assignedSubject: 'Computer Science',
      assignedClasses: ['Diamond'],
      classTeacherOf: null,
    });
    assert.equal(
      resolveInitialTeacherExam({
        preferredExam: 'PT-2',
        examIds: ['PT-1', 'SA-1', 'PT-2', 'SA-2'],
        getSubjectsForExamAndSection,
        allSections: ALL_CLASSES,
        profile: csSeniorTeacher,
      }),
      'PT-2'
    );
  });

  it('detects Admin permission changes on subject, classes, and classTeacherOf cleanly', () => {
    const base = normalizeTeacherProfile({
      name: 'Pratham',
      username: 'pratham',
      assignedSubject: 'Science',
      assignedClasses: ['Sparkle', 'Twinkle'],
      classTeacherOf: null,
    });
    const identicalClone = normalizeTeacherProfile({
      name: 'Pratham',
      username: 'pratham',
      assignedSubject: 'science',
      assignedClasses: ['Twinkle', 'Sparkle'],
      classTeacherOf: null,
    });
    assert.equal(didTeacherPermissionsChange(base, identicalClone), false);

    assert.equal(
      didTeacherPermissionsChange(
        base,
        normalizeTeacherProfile({
          ...base,
          assignedSubject: 'Maths',
        })
      ),
      true
    );

    assert.equal(
      didTeacherPermissionsChange(
        base,
        normalizeTeacherProfile({
          ...base,
          assignedClasses: ['Sparkle'],
        })
      ),
      true
    );

    assert.equal(
      didTeacherPermissionsChange(
        base,
        normalizeTeacherProfile({
          ...base,
          classTeacherOf: 'Sparkle',
        })
      ),
      true
    );
  });

  it('allows a Class Teacher to update, add, and delete student roster fields strictly in their classTeacherOf class', () => {
    const classTeacher = normalizeTeacherProfile({
      name: 'Demo Teacher',
      username: 'demo',
      assignedSubject: 'Maths',
      assignedClasses: ['Sparkle', 'Twinkle'],
      classTeacherOf: 'Sparkle',
    });

    const baseState: PersistedErpState = {
      version: 1,
      initialized: true,
      updatedAt: 1000,
      selectedClass: 'Sparkle',
      selectedExam: 'PT-1',
      classes: [
        { id: 'c1', grade: 'Class 6', section: 'Sparkle' },
        { id: 'c2', grade: 'Class 6', section: 'Twinkle' },
      ],
      examConfigs: {
        'PT-1': {
          id: 'PT-1',
          name: 'Periodic Test 1',
          code: 'PT-1',
          totalFormula: 'SUM',
          subjects: [{ name: 'Maths', maxMarks: 20, passMarks: 7 }],
        },
      },
      students: [
        {
          id: 's-sparkle-1',
          rollNo: '01',
          name: 'Aarav',
          section: 'Sparkle',
          class: '6',
          fatherName: 'Raj',
          attendance: '28/30',
          marks: { Maths: 15 },
        },
        {
          id: 's-sparkle-2',
          rollNo: '02',
          name: 'Riya',
          section: 'Sparkle',
          class: '6',
          marks: { Maths: 16 },
        },
        {
          id: 's-twinkle-1',
          rollNo: '01',
          name: 'Kabir',
          section: 'Twinkle',
          class: '6',
          fatherName: 'Original Father',
          attendance: '29/30',
          marks: { Maths: 18 },
        },
      ],
      examMarksStore: {},
      examBreakdownsStore: {},
    };

    const incomingState: PersistedErpState = {
      ...baseState,
      students: [
        {
          ...baseState.students[0],
          name: 'Aarav Updated',
          fatherName: 'Rajesh',
          height: '140',
          weight: '34',
          house: 'Shivneri',
          attendance: '30/31',
        },
        // s-sparkle-2 deleted by Class Teacher (allowed)
        // s-twinkle-1 deleted by Class Teacher (MUST be restored!) and modified if kept
        // New student in Sparkle (allowed)
        {
          id: 's-sparkle-new',
          rollNo: '03',
          name: 'Meera',
          section: 'Sparkle',
          class: '6',
          attendance: '31/31',
          marks: {},
        },
        // Attempted unauthorized new student in Twinkle (MUST be dropped!)
        {
          id: 's-twinkle-evil',
          rollNo: '99',
          name: 'Hacker',
          section: 'Twinkle',
          class: '6',
          marks: {},
        },
      ],
    };

    const sanitized = sanitizeAndValidateErpState(
      incomingState,
      baseState,
      'teacher',
      2000,
      classTeacher
    );

    const s1 = sanitized.students.find((s) => s.id === 's-sparkle-1');
    assert.ok(s1);
    assert.equal(s1.name, 'Aarav Updated');
    assert.equal(s1.fatherName, 'Rajesh');
    assert.equal(s1.height, '140');
    assert.equal(s1.weight, '34');
    assert.equal(s1.house, 'Shivneri');
    assert.equal(s1.attendance, '30/31');

    // Deletion in Sparkle succeeds
    assert.equal(
      sanitized.students.some((s) => s.id === 's-sparkle-2'),
      false
    );
    // Addition in Sparkle succeeds
    assert.equal(
      sanitized.students.some((s) => s.id === 's-sparkle-new'),
      true
    );
    // Deletion in Twinkle is blocked & restored
    assert.equal(
      sanitized.students.some((s) => s.id === 's-twinkle-1'),
      true
    );
    // Unauthorized addition in Twinkle is blocked
    assert.equal(
      sanitized.students.some((s) => s.id === 's-twinkle-evil'),
      false
    );
  });

  it('enforces Live Exam lock for teachers while allowing Admin to edit any exam', () => {
    assert.equal(canUserEditExam('SA-1', 'SA-1', 'teacher'), true);
    assert.equal(canUserEditExam('PT-1', 'SA-1', 'teacher'), false);
    assert.equal(canUserEditExam('PT-1', 'SA-1', 'admin'), true);
    assert.equal(canUserEditExam('SA-1', 'SA-1', 'admin'), true);

    const teacher = normalizeTeacherProfile({
      name: 'Anita',
      username: 'anita',
      assignedSubject: 'Maths',
      assignedClasses: ['Sparkle'],
      classTeacherOf: null,
    });

    const baseState: PersistedErpState = {
      version: 1,
      initialized: true,
      updatedAt: 1000,
      selectedClass: 'Sparkle',
      selectedExam: 'SA-1',
      liveExamId: 'SA-1',
      classes: [{ id: 'c1', grade: 'Class 6', section: 'Sparkle' }],
      examConfigs: {
        'PT-1': {
          id: 'PT-1',
          name: 'Periodic Test 1',
          code: 'PT-1',
          totalFormula: 'SUM',
          subjects: [{ name: 'Maths', maxMarks: 20, passMarks: 7 }],
        },
        'SA-1': {
          id: 'SA-1',
          name: 'Summative Assessment 1',
          code: 'SA-1',
          totalFormula: 'SUM',
          subjects: [{ name: 'Maths', maxMarks: 100, passMarks: 33 }],
        },
      },
      students: [
        {
          id: 's1',
          rollNo: '01',
          name: 'Aarav',
          section: 'Sparkle',
          class: '6',
          marks: { Maths: 88 },
          subjectRemarks: { Maths: 'Live remark' },
        },
      ],
      examMarksStore: {
        'PT-1': { s1: { Maths: 18 } },
        'SA-1': { s1: { Maths: 88 } },
      },
      examBreakdownsStore: {},
      examRemarksStore: {
        'PT-1': { s1: { customRemarks: '', subjectRemarks: { Maths: 'Old PT-1 remark' } } },
        'SA-1': { s1: { customRemarks: '', subjectRemarks: { Maths: 'Live remark' } } },
      },
    };

    // Teacher attempts to tamper with archived PT-1 marks & remarks, change liveExamId, and edit live SA-1
    const incomingTeacherAttempt: PersistedErpState = {
      ...baseState,
      liveExamId: 'PT-1', // teacher trying to unlock PT-1
      students: [
        {
          ...baseState.students[0],
          marks: { Maths: 95 },
          subjectRemarks: { Maths: 'Updated live remark' },
        },
      ],
      examMarksStore: {
        'PT-1': { s1: { Maths: 5 } }, // must be rejected
        'SA-1': { s1: { Maths: 95 } }, // allowed
      },
      examRemarksStore: {
        'PT-1': { s1: { customRemarks: '', subjectRemarks: { Maths: 'Tampered old remark' } } },
        'SA-1': { s1: { customRemarks: '', subjectRemarks: { Maths: 'Updated live remark' } } },
      },
    };

    const sanitized = sanitizeAndValidateErpState(
      incomingTeacherAttempt,
      baseState,
      'teacher',
      2000,
      teacher
    );

    // Live exam stays SA-1
    assert.equal(sanitized.liveExamId, 'SA-1');
    // Archived PT-1 marks & remarks remain untouched
    assert.equal(sanitized.examMarksStore['PT-1'].s1.Maths, 18);
    assert.equal(
      sanitized.examRemarksStore?.['PT-1']?.s1?.subjectRemarks?.Maths,
      'Old PT-1 remark'
    );
    // Live SA-1 marks & remarks are updated
    assert.equal(sanitized.examMarksStore['SA-1'].s1.Maths, 95);
    assert.equal(
      sanitized.examRemarksStore?.['SA-1']?.s1?.subjectRemarks?.Maths,
      'Updated live remark'
    );

    // Legacy server state without explicit liveExamId still resolves selectedExam (SA-1) as live and blocks PT-1 edits
    const legacyServerState: PersistedErpState = {
      ...baseState,
      liveExamId: undefined,
    };
    const sanitizedLegacy = sanitizeAndValidateErpState(
      incomingTeacherAttempt,
      legacyServerState,
      'teacher',
      2100,
      teacher
    );
    assert.equal(sanitizedLegacy.liveExamId, 'SA-1');
    assert.equal(sanitizedLegacy.examMarksStore['PT-1'].s1.Maths, 18);
    assert.equal(
      sanitizedLegacy.examRemarksStore?.['PT-1']?.s1?.subjectRemarks?.Maths,
      'Old PT-1 remark'
    );

    // Admin can still edit archived PT-1 marks & remarks freely
    const adminArchivedEdit = sanitizeAndValidateErpState(
      {
        ...baseState,
        selectedExam: 'PT-1',
        liveExamId: 'SA-1',
        students: [
          {
            ...baseState.students[0],
            marks: { Maths: 19 },
            customRemarks: 'Admin PT-1 overall remark',
            subjectRemarks: { Maths: 'Admin PT-1 maths remark' },
          },
        ],
        examMarksStore: {
          ...baseState.examMarksStore,
          'PT-1': { s1: { Maths: 19 } },
        },
        examRemarksStore: {
          ...baseState.examRemarksStore,
          'PT-1': {
            s1: {
              customRemarks: 'Admin PT-1 overall remark',
              subjectRemarks: { Maths: 'Admin PT-1 maths remark' },
            },
          },
        },
      },
      baseState,
      'admin',
      2200,
      null
    );
    assert.equal(adminArchivedEdit.liveExamId, 'SA-1');
    assert.equal(adminArchivedEdit.examMarksStore['PT-1'].s1.Maths, 19);
    assert.equal(
      adminArchivedEdit.examRemarksStore?.['PT-1']?.s1?.subjectRemarks?.Maths,
      'Admin PT-1 maths remark'
    );
  });

  it('keeps per-exam remarks isolated when switching exams and cleans them on student removal', () => {
    const configs = {
      'PT-1': {
        id: 'PT-1',
        name: 'Periodic Test 1',
        code: 'PT-1',
        totalFormula: 'SUM' as const,
        subjects: [{ name: 'Maths', maxMarks: 25, passMarks: 8 }],
      },
      'SA-1': {
        id: 'SA-1',
        name: 'Summative Assessment 1',
        code: 'SA-1',
        totalFormula: 'SUM' as const,
        subjects: [{ name: 'Maths', maxMarks: 100, passMarks: 33 }],
      },
    };

    const switchedToPt1 = switchExamState({
      students: [
        {
          id: 's1',
          rollNo: '01',
          name: 'Aarav',
          section: 'Sparkle',
          class: '6',
          marks: { Maths: 90 },
          customRemarks: 'SA-1 overall',
          subjectRemarks: { Maths: 'SA-1 maths remark' },
        },
      ],
      currentExam: 'SA-1',
      targetExam: 'PT-1',
      examConfigs: configs,
      initialConfigs: configs,
      examMarksStore: {
        'PT-1': { s1: { Maths: 22 } },
        'SA-1': { s1: { Maths: 90 } },
      },
      examBreakdownsStore: {},
      examRemarksStore: {
        'PT-1': { s1: { customRemarks: 'PT-1 overall', subjectRemarks: { Maths: 'PT-1 maths remark' } } },
        'SA-1': { s1: { customRemarks: 'SA-1 overall', subjectRemarks: { Maths: 'SA-1 maths remark' } } },
      },
    });

    assert.equal(switchedToPt1.nextRoster[0].customRemarks, 'PT-1 overall');
    assert.equal(switchedToPt1.nextRoster[0].subjectRemarks?.Maths, 'PT-1 maths remark');
    assert.equal(switchedToPt1.nextRemarksStore['SA-1'].s1.subjectRemarks?.Maths, 'SA-1 maths remark');

    const cleaned = removeStudentFromErpStores(
      switchedToPt1.nextMarksStore,
      switchedToPt1.nextBreakdownsStore,
      's1',
      switchedToPt1.nextRemarksStore
    );
    assert.equal('s1' in (cleaned.examMarksStore['PT-1'] || {}), false);
    assert.equal('s1' in (cleaned.examRemarksStore['PT-1'] || {}), false);
    assert.equal('s1' in (cleaned.examRemarksStore['SA-1'] || {}), false);
  });

  it('builds a teacher coverage matrix flagging missing class teachers, unassigned subjects, and overlaps', () => {
    const t1 = normalizeTeacherProfile({
      name: 'Anita',
      username: 'anita',
      assignedSubject: 'Maths',
      assignedClasses: ['Sparkle', 'Twinkle'],
      classTeacherOf: 'Sparkle',
    });
    const t2 = normalizeTeacherProfile({
      name: 'Pratham',
      username: 'pratham',
      assignedSubject: 'Maths',
      assignedClasses: ['Sparkle'],
      classTeacherOf: 'Sparkle',
    });

    const matrix = buildTeacherCoverageMatrix({
      teachers: [t1, t2],
      sections: ['Sparkle', 'Twinkle'],
      subjects: ['Maths', 'Science'],
    });

    assert.equal(matrix.totalSlots, 4);
    assert.equal(matrix.coveredSlots, 2);
    assert.equal(matrix.unassignedSlots, 2);
    assert.equal(matrix.overlapSlots, 1);
    assert.equal(matrix.classesMissingClassTeacher, 1);
    assert.equal(matrix.classesWithClassTeacherConflict, 1);

    const sparkle = matrix.rows.find((r) => r.section === 'Sparkle');
    assert.ok(sparkle);
    assert.equal(sparkle.classTeacherStatus, 'conflict');
    assert.equal(sparkle.slots.find((s) => s.subject === 'Maths')?.status, 'overlap');
    assert.equal(sparkle.slots.find((s) => s.subject === 'Science')?.status, 'unassigned');

    const twinkle = matrix.rows.find((r) => r.section === 'Twinkle');
    assert.ok(twinkle);
    assert.equal(twinkle.classTeacherStatus, 'missing');
    assert.equal(twinkle.slots.find((s) => s.subject === 'Maths')?.status, 'assigned');
  });

  it('grants Page 3 specialists access to all classes, assigned keys only, and zero academic subjects', () => {
    const specialist = normalizeTeacherProfile({
      name: 'Coach Vikram',
      username: 'vikram',
      teacherType: 'co_scholastic',
      allowedCoScholasticKeys: ['sports', 'yoga', 'invalidKey' as unknown as string],
      assignedSubject: 'Sports Teacher',
      assignedClasses: ['Sparkle'], // ignored for co_scholastic
      classTeacherOf: 'Sparkle', // forced null for co_scholastic
    });

    assert.equal(isCoScholasticSpecialist(specialist), true);
    assert.equal(specialist.classTeacherOf, null);
    assert.deepEqual(specialist.assignedClasses, []);
    assert.deepEqual(specialist.allowedCoScholasticKeys, ['sports', 'yoga']);

    // All sections visible, including 'all', while zero academic subjects are visible/editable
    assert.deepEqual(getVisibleSectionsForUser(ALL_CLASSES, 'teacher', specialist), ALL_CLASSES);
    assert.equal(canUserViewSection('Diamond', 'teacher', specialist), true);
    assert.equal(canUserViewSection('all', 'teacher', specialist), true);
    assert.deepEqual(getVisibleSubjectsForClass(ALL_SUBJECTS, 'Sparkle', 'teacher', specialist), []);
    assert.deepEqual(getEditableSubjectsForClass(ALL_SUBJECTS, 'Sparkle', 'teacher', specialist), []);
    assert.equal(canUserEditSubjectInClass('Sparkle', 'Maths', 'teacher', specialist), false);

    // Key-level allowlist
    assert.deepEqual(getAllowedCoScholasticKeysForUser('teacher', specialist), ['sports', 'yoga']);
    assert.equal(canUserEditCoScholasticKey('Diamond', 'sports', 'teacher', specialist), true);
    assert.equal(canUserEditCoScholasticKey('Diamond', 'yoga', 'teacher', specialist), true);
    assert.equal(canUserEditCoScholasticKey('Diamond', 'artEdIndicator', 'teacher', specialist), false);

    // Regular Class Teacher retains all 15 keys for their own class
    const classTeacher = normalizeTeacherProfile({
      name: 'Sneha',
      username: 'sneha',
      assignedSubject: 'Science',
      assignedClasses: ['Diamond'],
      classTeacherOf: 'Diamond',
    });
    assert.equal(getAllowedCoScholasticKeysForUser('teacher', classTeacher).length, 15);
    assert.equal(canUserEditCoScholasticKey('Diamond', 'sports', 'teacher', classTeacher), true);
    assert.equal(canUserEditCoScholasticKey('Sparkle', 'sports', 'teacher', classTeacher), false);

    // Excluded from academic coverage matrix
    const matrix = buildTeacherCoverageMatrix({
      teachers: [specialist, classTeacher],
      sections: ['Diamond'],
      subjects: ['Science'],
    });
    assert.equal(matrix.rows[0].slots[0].teachers.length, 1);
  });

  it('enforces SA-only live exam rules and initial SA exam resolution for specialists', () => {
    const specialist = normalizeTeacherProfile({
      name: 'Music Teacher',
      username: 'music',
      teacherType: 'co_scholastic',
      allowedCoScholasticKeys: ['aestheticPerformingArts'],
      assignedSubject: 'Music Teacher',
    });

    const examConfigs = {
      'PT-1': {
        id: 'PT-1',
        name: 'Periodic Test 1',
        code: 'PT-1',
        totalFormula: 'SUM' as const,
        subjects: [{ name: 'English', maxMarks: 25, passMarks: 8 }],
      },
      'SA-1': {
        id: 'SA-1',
        name: 'Summative Assessment 1',
        code: 'SA-1',
        totalFormula: 'SUM' as const,
        subjects: [{ name: 'English', maxMarks: 100, passMarks: 33 }],
      },
      'SA-2': {
        id: 'SA-2',
        name: 'Summative Assessment 2',
        code: 'SA-2',
        totalFormula: 'SUM' as const,
        subjects: [{ name: 'English', maxMarks: 100, passMarks: 33 }],
      },
    };

    // Unset liveCoScholasticExamIds falls back to liveExamId ONLY when it's an SA exam
    assert.deepEqual(
      resolveLiveCoScholasticExamIds({ liveCoScholasticExamIds: undefined, liveExamId: 'SA-1', examConfigs }),
      ['SA-1']
    );
    assert.deepEqual(
      resolveLiveCoScholasticExamIds({ liveCoScholasticExamIds: undefined, liveExamId: 'PT-1', examConfigs }),
      []
    );
    // Explicit array strips any PT exam IDs
    assert.deepEqual(
      resolveLiveCoScholasticExamIds({
        liveCoScholasticExamIds: ['PT-1', 'SA-2', 'SA-1'],
        liveExamId: 'PT-1',
        examConfigs,
      }),
      ['SA-2', 'SA-1']
    );

    // Edit permission checks: only SA exams inside liveCoScholasticExamIds
    assert.equal(
      canUserEditCoScholasticExam({
        examId: 'SA-2',
        liveExamId: 'PT-1',
        liveCoScholasticExamIds: ['SA-2'],
        examConfigs,
        role: 'teacher',
        profile: specialist,
      }),
      true
    );
    assert.equal(
      canUserEditCoScholasticExam({
        examId: 'PT-1',
        liveExamId: 'PT-1',
        liveCoScholasticExamIds: ['PT-1', 'SA-2'],
        examConfigs,
        role: 'teacher',
        profile: specialist,
      }),
      false
    );
    assert.equal(
      canUserEditCoScholasticExam({
        examId: 'SA-1',
        liveExamId: 'SA-1',
        liveCoScholasticExamIds: ['SA-2'],
        examConfigs,
        role: 'teacher',
        profile: specialist,
      }),
      false
    );

    // Initial specialist exam lands on Live SA exam and never PT
    assert.equal(
      resolveInitialSpecialistExam({
        preferredExam: 'PT-1',
        liveExamId: 'PT-1',
        liveCoScholasticExamIds: ['SA-2'],
        examConfigs,
      }),
      'SA-2'
    );
    assert.equal(
      resolveInitialSpecialistExam({
        preferredExam: 'PT-1',
        liveExamId: 'PT-1',
        liveCoScholasticExamIds: [],
        examConfigs,
      }),
      'SA-1'
    );
  });

  it('completely strips student marks, breakdowns, remarks, personal details, and templates for specialists in buildProjectedStateJson', () => {
    const specialist = normalizeTeacherProfile({
      name: 'Art Teacher',
      username: 'art',
      teacherType: 'co_scholastic',
      allowedCoScholasticKeys: ['artEdIndicator'],
      assignedSubject: 'Art Teacher',
    });

    const fullState: PersistedErpState = {
      version: 1,
      initialized: true,
      updatedAt: 5000,
      selectedClass: 'Sparkle',
      selectedExam: 'SA-1',
      liveExamId: 'SA-1',
      liveCoScholasticExamIds: ['SA-1'],
      classes: [{ id: 'c1', grade: 'Class 6', section: 'Sparkle' }],
      examConfigs: {
        'SA-1': {
          id: 'SA-1',
          name: 'Summative Assessment 1',
          code: 'SA-1',
          totalFormula: 'SUM',
          subjects: [{ name: 'Maths', maxMarks: 100, passMarks: 33 }],
        },
      },
      students: [
        {
          id: 's1',
          rollNo: '01',
          name: 'Aarav',
          admissionNo: 'ADM-999',
          dob: '2014-01-01',
          fatherName: 'Raj',
          motherName: 'Priya',
          house: 'Shivneri',
          height: '140',
          weight: '35',
          attendance: '28/30',
          section: 'Sparkle',
          class: '6',
          marks: { Maths: 92 },
          breakdowns: { Maths: { penPaper: 72, writtenExam: 20 } },
          subjectRemarks: { Maths: 'Secret academic remark' },
          customRemarks: 'Overall secret remark',
          coScholastic: { sports: 'Active', artEdIndicator: 'Creative' },
        },
      ],
      examMarksStore: { 'SA-1': { s1: { Maths: 92 } } },
      examBreakdownsStore: { 'SA-1': { s1: { Maths: { penPaper: 72 } } } },
      examRemarksStore: {
        'SA-1': { s1: { customRemarks: 'Overall secret remark', subjectRemarks: { Maths: 'Secret' } } },
      },
      reportCardTemplates: [{ id: 'tpl-1' } as never],
    };

    const projected = buildProjectedStateJson({
      state: fullState,
      stateJson: JSON.stringify(fullState),
      role: 'teacher',
      teacherProfile: specialist,
      slim: false,
    });

    assert.equal(projected.templatesOmitted, true);
    const parsed = JSON.parse(projected.stateJson) as PersistedErpState;
    assert.deepEqual(parsed.examMarksStore, {});
    assert.deepEqual(parsed.examBreakdownsStore, {});
    assert.deepEqual(parsed.examRemarksStore, {});
    assert.equal(parsed.reportCardTemplates, undefined);
    assert.equal(parsed.students.length, 1);
    assert.deepEqual(parsed.students[0].marks, {});
    assert.deepEqual(parsed.students[0].breakdowns, {});
    assert.deepEqual(parsed.students[0].subjectRemarks, {});
    assert.equal(parsed.students[0].customRemarks, '');
    assert.equal(parsed.students[0].admissionNo, '');
    assert.equal(parsed.students[0].dob, undefined);
    assert.equal(parsed.students[0].fatherName, undefined);
    assert.equal(parsed.students[0].coScholastic?.artEdIndicator, 'Creative');
    assert.equal(parsed.students[0].coScholastic?.sports, 'Active');
  });
});


