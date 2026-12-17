import {
  ExamConfig,
  PT_EXAM_SUBJECT_NAMES,
  SubjectConfig,
  getDefaultSubjectComponents,
} from '@/lib/report-card-types';

export const SVA_SUBJECTS: SubjectConfig[] = [
  { name: 'English', maxMarks: 100, passMarks: 32 },
  { name: 'Hindi', maxMarks: 100, passMarks: 32 },
  { name: 'Marathi', maxMarks: 100, passMarks: 32 },
  { name: 'Maths', maxMarks: 100, passMarks: 32 },
  { name: 'Science', maxMarks: 100, passMarks: 32 },
  { name: 'Social Science', maxMarks: 100, passMarks: 32 },
  { name: 'Computer Science', maxMarks: 100, passMarks: 32 },
];

export const SVA_PT_SUBJECTS: SubjectConfig[] = PT_EXAM_SUBJECT_NAMES.map((name) => ({
  name,
  maxMarks: 25,
  passMarks: 8,
}));

export const INITIAL_EXAM_CONFIGS: Record<string, ExamConfig> = {
  'PT-1': {
    id: 'PT-1',
    name: 'PT-1 (Periodic Test 1)',
    code: 'PT-1',
    totalFormula: 'SUM',
    subjects: SVA_PT_SUBJECTS.map((s) => ({ ...s })),
  },
  'PT-2': {
    id: 'PT-2',
    name: 'PT-2 (Periodic Test 2)',
    code: 'PT-2',
    totalFormula: 'SUM',
    subjects: SVA_PT_SUBJECTS.map((s) => ({ ...s })),
  },
  'PT-3': {
    id: 'PT-3',
    name: 'PT-3 (Periodic Test 3)',
    code: 'PT-3',
    totalFormula: 'SUM',
    subjects: SVA_PT_SUBJECTS.map((s) => ({ ...s })),
  },
  'PT-4': {
    id: 'PT-4',
    name: 'PT-4 (Periodic Test 4)',
    code: 'PT-4',
    totalFormula: 'SUM',
    subjects: SVA_PT_SUBJECTS.map((s) => ({ ...s })),
  },
  'SA-1': {
    id: 'SA-1',
    name: 'SA-1 (Summative Assessment 1)',
    code: 'SA-1',
    totalFormula: 'SUM',
    subjects: SVA_SUBJECTS.map((s) => ({
      ...s,
      maxMarks: 100,
      passMarks: 32,
      components: getDefaultSubjectComponents(s.name, 'SA-1'),
    })),
  },
  'SA-2': {
    id: 'SA-2',
    name: 'SA-2 (Summative Assessment 2)',
    code: 'SA-2',
    totalFormula: 'SUM',
    subjects: SVA_SUBJECTS.map((s) => ({
      ...s,
      maxMarks: 100,
      passMarks: 32,
      components: getDefaultSubjectComponents(s.name, 'SA-2'),
    })),
  },
};

export const getDefaultClassNumberForSection = (sec: string): string => {
  if (sec === 'Sparkle' || sec === 'Twinkle') return 'Class 6';
  if (sec === 'Topaz' || sec === 'Jade') return 'Class 7';
  if (sec === 'Garnet' || sec === 'Emerald') return 'Class 8';
  if (sec === 'Ruby' || sec === 'Diamond') return 'Class 9';
  return 'Class 6';
};
