import {
  CLASS_TEACHER_REMARK_PRESETS,
  SUBJECT_REMARK_PRESETS,
} from './remarks-utils';

export type RemarkPresetScope = 'subject' | 'class_teacher';

export interface CustomRemarkPreset {
  id: string;
  text: string;
  scope: RemarkPresetScope;
  /** Optional subject name (e.g., "Mathematics"); null means available for all subjects */
  subject: string | null;
  createdBy: string;
  createdByName: string;
  createdAt: number;
}

export const MAX_CUSTOM_REMARK_PRESETS = 200;
export const MAX_REMARK_PRESET_LENGTH = 220;

export function sanitizeRemarkPresetText(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '')
    .replace(/[<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_REMARK_PRESET_LENGTH);
}

export function sanitizePresetSubject(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const cleaned = raw.replace(/[<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 64);
  if (!cleaned || cleaned.toLowerCase() === 'all' || cleaned.toLowerCase() === 'all subjects') {
    return null;
  }
  return cleaned;
}

export function normalizePresetSignature(params: {
  text: string;
  scope: RemarkPresetScope;
  subject: string | null;
}): string {
  const normText = sanitizeRemarkPresetText(params.text).toLowerCase();
  const normSub = params.scope === 'subject' && params.subject ? params.subject.trim().toLowerCase() : '';
  return `${params.scope}|${normSub}|${normText}`;
}

export function isPresetDuplicate(
  existing: CustomRemarkPreset[],
  candidate: { text: string; scope: RemarkPresetScope; subject: string | null }
): boolean {
  const targetSig = normalizePresetSignature(candidate);
  return existing.some((p) => normalizePresetSignature(p) === targetSig);
}

/**
 * Returns the ordered custom presets and built-in presets relevant to a given
 * remark cell (either a specific subject or Class Teacher remark).
 */
export function getRemarkPresetsForCell(params: {
  customPresets: CustomRemarkPreset[];
  scope: RemarkPresetScope;
  subjectName?: string | null;
}): {
  customPresets: CustomRemarkPreset[];
  defaultPresets: string[];
} {
  const { customPresets, scope, subjectName } = params;
  const normSub = (subjectName || '').trim().toLowerCase();

  const filtered = (customPresets || []).filter((preset) => {
    if (preset.scope !== scope) return false;
    if (scope === 'class_teacher') return true;
    // Subject scope: include presets matching this subject OR general (subject === null)
    if (!preset.subject) return true;
    if (!normSub) return true;
    return preset.subject.trim().toLowerCase() === normSub;
  });

  // Sort: exact subject matches first, then newest first
  const sortedCustom = [...filtered].sort((a, b) => {
    const aExact = Boolean(normSub && a.subject && a.subject.trim().toLowerCase() === normSub);
    const bExact = Boolean(normSub && b.subject && b.subject.trim().toLowerCase() === normSub);
    if (aExact !== bExact) return aExact ? -1 : 1;
    return (b.createdAt || 0) - (a.createdAt || 0);
  });

  const baseDefaults =
    scope === 'class_teacher' ? CLASS_TEACHER_REMARK_PRESETS : SUBJECT_REMARK_PRESETS;

  // Hide built-in default if an identical custom preset already exists
  const customLower = new Set(sortedCustom.map((p) => p.text.trim().toLowerCase()));
  const defaultPresets = baseDefaults.filter(
    (txt) => !customLower.has(txt.trim().toLowerCase())
  );

  return {
    customPresets: sortedCustom,
    defaultPresets,
  };
}
