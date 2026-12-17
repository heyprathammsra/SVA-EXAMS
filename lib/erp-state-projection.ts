import { getSectionNames, PersistedErpState } from './erp-persistence';
import {
  getVisibleSectionsForUser,
  isCoScholasticSpecialist,
  sectionsMatch,
  TeacherProfile,
} from './teacher-permissions';

export function buildProjectedStateJson(params: {
  state: PersistedErpState;
  stateJson: string;
  role: 'admin' | 'teacher';
  teacherProfile: TeacherProfile | null;
  slim: boolean;
}): { stateJson: string; templatesOmitted: boolean } {
  const { state, stateJson, role, teacherProfile, slim } = params;

  const isScopedTeacher = role === 'teacher' && Boolean(teacherProfile);
  if (!slim && !isScopedTeacher) {
    return { stateJson, templatesOmitted: false };
  }

  let projected: PersistedErpState = state;
  let changed = false;

  if (isScopedTeacher && teacherProfile) {
    if (isCoScholasticSpecialist(teacherProfile)) {
      const specialistStudents = (state.students || []).map((stu) => ({
        id: stu.id,
        rollNo: stu.rollNo,
        name: stu.name,
        admissionNo: '',
        class: stu.class,
        section: stu.section,
        marks: {},
        breakdowns: {},
        subjectRemarks: {},
        customRemarks: '',
        remarks: '',
        ...(stu.coScholastic ? { coScholastic: stu.coScholastic } : {}),
      }));
      const { reportCardTemplates: _omittedTemplates, ...restState } = state;
      void _omittedTemplates;
      return {
        stateJson: JSON.stringify({
          ...restState,
          students: specialistStudents,
          examMarksStore: {},
          examBreakdownsStore: {},
          examRemarksStore: {},
        }),
        templatesOmitted: true,
      };
    }

    const allSections = getSectionNames(state.classes || []);
    const visibleSections = getVisibleSectionsForUser(allSections, 'teacher', teacherProfile);
    if (visibleSections.length > 0 && visibleSections.length < allSections.length) {
      const visibleStudents = (state.students || []).filter((stu) =>
        visibleSections.some((sec) => sectionsMatch(stu.section, sec))
      );
      const visibleIds = new Set(visibleStudents.map((s) => s.id));

      const filterByStudentMap = <T,>(
        store: Record<string, Record<string, T>> | undefined
      ): Record<string, Record<string, T>> => {
        if (!store) return {};
        const out: Record<string, Record<string, T>> = {};
        for (const [examId, byStu] of Object.entries(store)) {
          const filtered: Record<string, T> = {};
          for (const [stuId, val] of Object.entries(byStu || {})) {
            if (visibleIds.has(stuId)) {
              filtered[stuId] = val;
            }
          }
          out[examId] = filtered;
        }
        return out;
      };

      projected = {
        ...projected,
        students: visibleStudents,
        examMarksStore: filterByStudentMap(state.examMarksStore),
        examBreakdownsStore: filterByStudentMap(state.examBreakdownsStore),
        ...(state.examRemarksStore
          ? { examRemarksStore: filterByStudentMap(state.examRemarksStore) }
          : {}),
      };
      changed = true;
    }
  }

  if (slim && projected.reportCardTemplates) {
    const { reportCardTemplates: _omitted, ...rest } = projected;
    void _omitted;
    projected = rest as PersistedErpState;
    changed = true;
  }

  return {
    stateJson: changed ? JSON.stringify(projected) : stateJson,
    templatesOmitted: slim,
  };
}
