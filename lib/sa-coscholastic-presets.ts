import {
  DEFAULT_SA_CO_SCHOLASTIC_INDICATORS,
  SA_ATTITUDES_VALUES_ITEMS,
  SA_CO_SCHOLASTIC_INDICATOR_KEYS,
  SA_HEALTH_PE_ITEMS,
  SA_LIFE_SKILLS_ITEMS,
  SA_PART3_ACTIVITIES_ITEMS,
  SaCoScholasticIndicatorItem,
  SaCoScholasticIndicatorKey,
  StudentCoScholasticGrades,
  StudentReportRow,
} from './report-card-types';

export type SaIndicatorTier = 'outstanding' | 'very_good' | 'good' | 'developing';

export interface SaIndicatorTierMeta {
  id: SaIndicatorTier;
  label: string;
  shortLabel: string;
  description: string;
}

export const SA_INDICATOR_TIERS: readonly SaIndicatorTierMeta[] = [
  {
    id: 'outstanding',
    label: 'Outstanding',
    shortLabel: 'Outstanding',
    description: 'High-achieving, proactive leadership & excellence descriptors',
  },
  {
    id: 'very_good',
    label: 'Very Good (Standard)',
    shortLabel: 'Standard',
    description: 'Standard SVA positive CBSE descriptors',
  },
  {
    id: 'good',
    label: 'Good',
    shortLabel: 'Good',
    description: 'Consistent, steady participation & positive conduct descriptors',
  },
  {
    id: 'developing',
    label: 'Needs Encouragement',
    shortLabel: 'Developing',
    description: 'Supportive growth-oriented descriptors for developing areas',
  },
] as const;

export const SA_PAGE3_SECTION_GROUPS: ReadonlyArray<{
  id: 'life_skills' | 'attitudes' | 'activities' | 'health_pe';
  title: string;
  shortTitle: string;
  items: readonly SaCoScholasticIndicatorItem[];
}> = [
  {
    id: 'life_skills',
    title: 'Part 2 — A: Life Skills',
    shortTitle: 'Life Skills (3)',
    items: SA_LIFE_SKILLS_ITEMS,
  },
  {
    id: 'attitudes',
    title: 'Part 2 — B: Attitudes & Values',
    shortTitle: 'Attitudes & Values (7)',
    items: SA_ATTITUDES_VALUES_ITEMS,
  },
  {
    id: 'activities',
    title: 'Part 3 — A: Activities',
    shortTitle: 'Activities (3)',
    items: SA_PART3_ACTIVITIES_ITEMS,
  },
  {
    id: 'health_pe',
    title: 'Part 3 — B: Health & Physical Education',
    shortTitle: 'Sports & Yoga (2)',
    items: SA_HEALTH_PE_ITEMS,
  },
];

export const ALL_SA_PAGE3_ITEMS: readonly SaCoScholasticIndicatorItem[] = [
  ...SA_LIFE_SKILLS_ITEMS,
  ...SA_ATTITUDES_VALUES_ITEMS,
  ...SA_PART3_ACTIVITIES_ITEMS,
  ...SA_HEALTH_PE_ITEMS,
];

export const SA_CO_SCHOLASTIC_TIER_PRESETS: Record<
  SaIndicatorTier,
  Record<SaCoScholasticIndicatorKey, string>
> = {
  outstanding: {
    thinkingSkills:
      'Exhibits exceptional analytical, critical, and creative thinking in complex tasks.',
    socialSkills:
      'Leads group activities harmoniously, communicates clearly, and supports peers proactively.',
    emotionalSkills:
      'Displays exemplary self-awareness, composure, and empathy in all situations.',
    attitudeTeachers:
      'Deeply respectful towards teachers, attentive in class, and eager for constructive feedback.',
    attitudeSchoolMates:
      'Warm, inclusive, and always willing to help classmates collaborate effectively.',
    attitudeSchoolProgrammes:
      'Takes active leadership and participates enthusiastically in all school programmes.',
    attitudeEnvironment:
      'Champions eco-friendly habits and inspires peers to care for the school environment.',
    valueSystem:
      'Consistently upholds integrity, responsibility, courtesy, and strong moral values.',
    workEdIndicator:
      'Shows remarkable initiative, neatness, and dedication across all class responsibilities.',
    artEdIndicator:
      'Demonstrates exceptional creativity and produces neat, detailed, visually appealing artwork.',
    literaryCreativeSkills:
      'Expresses ideas fluently with rich vocabulary and originality in writing and speaking.',
    scientificSkills:
      'Asks insightful questions, conducts accurate observations, and applies scientific reasoning well.',
    aestheticPerformingArts:
      'Performs with confidence, rhythm, and expressive talent in cultural and art activities.',
    sports:
      'Excels in sports with outstanding stamina, teamwork, and exemplary sportsmanship.',
    yoga: 'Demonstrates excellent posture, breath control, focus, and discipline during yoga.',
  },
  very_good: {
    ...DEFAULT_SA_CO_SCHOLASTIC_INDICATORS,
  },
  good: {
    thinkingSkills:
      'Applies sound logical reasoning and solves routine class problems steadily.',
    socialSkills:
      'Cooperates well with classmates and follows group norms politely.',
    emotionalSkills:
      'Manages emotions appropriately and adapts well to classroom routines.',
    attitudeTeachers:
      'Respectful towards teachers and follows instructions attentively.',
    attitudeSchoolMates:
      'Maintains friendly and courteous relations with peers in class.',
    attitudeSchoolProgrammes:
      'Participates willingly in school assemblies and co-curricular events.',
    attitudeEnvironment:
      'Keeps surroundings clean and handles school resources responsibly.',
    valueSystem:
      'Shows honesty, politeness, and respect in daily school interactions.',
    workEdIndicator:
      'Completes assigned tasks neatly and helps willingly when asked.',
    artEdIndicator:
      'Shows good interest in art and produces neat, colourful work.',
    literaryCreativeSkills:
      'Participates well in reading and writing tasks with steady expression.',
    scientificSkills:
      'Observes experiments carefully and understands core scientific concepts.',
    aestheticPerformingArts:
      'Participates cheerfully in music, dance, and cultural activities.',
    sports: 'Participates actively in outdoor games and follows team rules.',
    yoga: 'Follows yoga postures attentively and shows steady flexibility.',
  },
  developing: {
    thinkingSkills:
      'Is developing analytical thinking skills and benefits from guided problem solving.',
    socialSkills:
      'Is learning to collaborate more actively and share ideas with peers.',
    emotionalSkills:
      'Is working on staying calm and expressing feelings constructively.',
    attitudeTeachers:
      'Responds politely to teachers and is improving attentiveness to guidance.',
    attitudeSchoolMates:
      'Is building positive friendships and practising better teamwork with classmates.',
    attitudeSchoolProgrammes:
      'Is gradually building confidence and needs encouragement to join school programmes.',
    attitudeEnvironment:
      'Is learning to take greater care of classroom cleanliness and surroundings.',
    valueSystem:
      'Understands core values and is guided to apply responsibility consistently.',
    workEdIndicator:
      'Completes practical tasks with teacher encouragement and support.',
    artEdIndicator:
      'Shows growing interest in drawing and craft with regular practice.',
    literaryCreativeSkills:
      'Is developing reading comprehension and is encouraged in creative writing.',
    scientificSkills:
      'Is developing observation skills and curiosity during science activities.',
    aestheticPerformingArts: 'Keep Practicing',
    sports:
      'Is encouraged to participate more actively in physical games and team play.',
    yoga: 'Is practising basic breathing and posture exercises with guidance.',
  },
};

export interface SaPresetOption {
  tier: SaIndicatorTier;
  tierLabel: string;
  text: string;
}

export function getSaIndicatorOptions(key: SaCoScholasticIndicatorKey): SaPresetOption[] {
  const seen = new Set<string>();
  const options: SaPresetOption[] = [];
  for (const tierMeta of SA_INDICATOR_TIERS) {
    const text = SA_CO_SCHOLASTIC_TIER_PRESETS[tierMeta.id][key];
    const norm = text.trim().toLowerCase();
    if (!norm || seen.has(norm)) continue;
    seen.add(norm);
    options.push({
      tier: tierMeta.id,
      tierLabel: tierMeta.shortLabel,
      text,
    });
  }
  return options;
}

export function buildTierCoScholasticPatch(
  tier: SaIndicatorTier
): Record<SaCoScholasticIndicatorKey, string> {
  return { ...SA_CO_SCHOLASTIC_TIER_PRESETS[tier] };
}

export function applyTierToStudentIndicators(
  current: Partial<Record<SaCoScholasticIndicatorKey, string>>,
  tier: SaIndicatorTier,
  onlyEmpty: boolean
): Record<SaCoScholasticIndicatorKey, string> {
  const preset = SA_CO_SCHOLASTIC_TIER_PRESETS[tier];
  const next = {} as Record<SaCoScholasticIndicatorKey, string>;
  for (const key of SA_CO_SCHOLASTIC_INDICATOR_KEYS) {
    const existing = typeof current[key] === 'string' ? current[key]!.trim() : '';
    if (onlyEmpty && existing.length > 0) {
      next[key] = current[key]!;
    } else {
      next[key] = preset[key];
    }
  }
  return next;
}

export function countCustomizedSaIndicators(
  coScholastic?: StudentCoScholasticGrades | Partial<Record<SaCoScholasticIndicatorKey, string>>
): number {
  if (!coScholastic) return 0;
  let count = 0;
  for (const key of SA_CO_SCHOLASTIC_INDICATOR_KEYS) {
    const val = coScholastic[key];
    if (typeof val === 'string' && val.trim().length > 0) {
      count++;
    }
  }
  return count;
}

/**
 * Serializes a list of students' Page 3 SA Co-Scholastic indicators to TSV
 * (Roll No, Student Name, plus the 15 Page 3 indicators) for Excel/Sheets paste.
 */
export function serializeSaIndicatorsToTsv(students: StudentReportRow[]): string {
  const headers = [
    'Roll No',
    'Student Name',
    ...ALL_SA_PAGE3_ITEMS.map((item) =>
      item.sno ? `${item.sno} ${item.label}` : item.label
    ),
  ];
  const lines: string[] = [headers.join('\t')];
  for (const stu of students) {
    const cs = stu.coScholastic || {};
    const cells = [
      stu.rollNo || '',
      stu.name || '',
      ...ALL_SA_PAGE3_ITEMS.map((item) => {
        const val = cs[item.key];
        return typeof val === 'string' && val.trim().length > 0
          ? val.trim().replace(/[\t\r\n]+/g, ' ')
          : '';
      }),
    ];
    lines.push(cells.join('\t'));
  }
  return lines.join('\n');
}

function normalizeHeaderForKey(raw: string): SaCoScholasticIndicatorKey | 'rollNo' | 'name' | null {
  const h = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
  if (!h) return null;
  if (/^(roll|roll no|roll number|sr|sr no|s no)$/.test(h)) return 'rollNo';
  if (/^(name|student name|student|full name)$/.test(h)) return 'name';

  for (const item of ALL_SA_PAGE3_ITEMS) {
    const labelNorm = item.label
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();
    const withSnoNorm = item.sno
      ? `${item.sno} ${item.label}`
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, ' ')
          .trim()
      : '';
    if (h === labelNorm || (withSnoNorm && h === withSnoNorm) || h === item.key.toLowerCase()) {
      return item.key;
    }
  }
  return null;
}

/**
 * Parses pasted TSV (or comma-free tab-separated Excel matrix) into per-student
 * Page 3 indicator patches. Supports either:
 *  - Header row + Roll No / Name + indicator columns (any subset or all 15), OR
 *  - Headerless 15-column paste (aligned to the visible students starting at row 0), OR
 *  - Headerless 17-column paste (Roll No, Name, + 15 indicators).
 */
export function parseSaIndicatorsTsv(
  tsvText: string,
  sectionStudents: StudentReportRow[]
): {
  patchesByStudentId: Record<string, Partial<Record<SaCoScholasticIndicatorKey, string>>>;
  matchedStudents: number;
  updatedCells: number;
} {
  const clean = (tsvText || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n').trimEnd();
  if (!clean) {
    return { patchesByStudentId: {}, matchedStudents: 0, updatedCells: 0 };
  }

  const rows = clean.split('\n').map((line) => line.split('\t'));
  if (rows.length === 0) {
    return { patchesByStudentId: {}, matchedStudents: 0, updatedCells: 0 };
  }

  // Detect optional header row
  const firstRowMapped = rows[0].map((cell) => normalizeHeaderForKey(cell));
  const indicatorHits = firstRowMapped.filter(
    (m) => m !== null && m !== 'rollNo' && m !== 'name'
  ).length;
  const hasHeader = indicatorHits >= 2;

  const dataRows = hasHeader ? rows.slice(1) : rows;
  const colMapping: Array<SaCoScholasticIndicatorKey | 'rollNo' | 'name' | null> = hasHeader
    ? firstRowMapped
    : rows[0].length >= 17
    ? ['rollNo', 'name', ...SA_CO_SCHOLASTIC_INDICATOR_KEYS]
    : [...SA_CO_SCHOLASTIC_INDICATOR_KEYS];

  const rollColIdx = colMapping.indexOf('rollNo');
  const nameColIdx = colMapping.indexOf('name');

  const byRoll = new Map<string, StudentReportRow>();
  const byName = new Map<string, StudentReportRow>();
  for (const stu of sectionStudents) {
    const r = (stu.rollNo || '').trim().toLowerCase();
    if (r && !byRoll.has(r)) byRoll.set(r, stu);
    const n = (stu.name || '').trim().toLowerCase();
    if (n && !byName.has(n)) byName.set(n, stu);
  }

  const patchesByStudentId: Record<
    string,
    Partial<Record<SaCoScholasticIndicatorKey, string>>
  > = {};
  let updatedCells = 0;

  dataRows.forEach((cells, rowIdx) => {
    if (cells.every((c) => c.trim() === '')) return;

    let targetStudent: StudentReportRow | undefined;
    if (rollColIdx >= 0) {
      const rKey = (cells[rollColIdx] || '').trim().toLowerCase();
      if (rKey) targetStudent = byRoll.get(rKey);
    }
    if (!targetStudent && nameColIdx >= 0) {
      const nKey = (cells[nameColIdx] || '').trim().toLowerCase();
      if (nKey) targetStudent = byName.get(nKey);
    }
    if (!targetStudent) {
      targetStudent = sectionStudents[rowIdx];
    }
    if (!targetStudent) return;

    const patch: Partial<Record<SaCoScholasticIndicatorKey, string>> = {};
    colMapping.forEach((mappedKey, cIdx) => {
      if (!mappedKey || mappedKey === 'rollNo' || mappedKey === 'name') return;
      if (cIdx >= cells.length) return;
      const val = (cells[cIdx] || '').trim().slice(0, 240);
      if (!val) return;
      patch[mappedKey] = val;
      updatedCells++;
    });

    if (Object.keys(patch).length > 0) {
      patchesByStudentId[targetStudent.id] = {
        ...(patchesByStudentId[targetStudent.id] || {}),
        ...patch,
      };
    }
  });

  return {
    patchesByStudentId,
    matchedStudents: Object.keys(patchesByStudentId).length,
    updatedCells,
  };
}
