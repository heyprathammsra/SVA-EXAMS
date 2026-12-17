/**
 * Pure, server-safe helpers for atomic inline live mail-merge tokens
 * inside TipTap/ProseMirror documents.
 *
 * Storage format remains 100% canonical `{{Token_Name}}` inside HTML so
 * SQLite persistence, PDF print, .docx export, Find & Replace, and existing
 * mail-merge pipelines remain completely backward-compatible.
 */

export type MergeFieldGroup =
  | 'Student Info'
  | 'Academic Result'
  | 'Co-Scholastic'
  | 'School & Exam';

export interface MergeFieldCatalogItem {
  key: string;
  label: string;
  group: MergeFieldGroup;
}

export const MERGE_FIELD_CATALOG: MergeFieldCatalogItem[] = [
  // Student Info
  { key: 'Student_Name', label: 'Student Name', group: 'Student Info' },
  { key: 'Roll_No', label: 'Roll No.', group: 'Student Info' },
  { key: 'Class_Section', label: 'Class & Section', group: 'Student Info' },
  { key: 'DOB', label: 'Date of Birth', group: 'Student Info' },
  { key: 'Father_Name', label: "Father's Name", group: 'Student Info' },
  { key: 'Mother_Name', label: "Mother's Name", group: 'Student Info' },
  { key: 'House', label: 'House', group: 'Student Info' },
  { key: 'Admission_No', label: 'Admission No.', group: 'Student Info' },
  { key: 'Attendance', label: 'Attendance', group: 'Student Info' },
  { key: 'Height', label: 'Height', group: 'Student Info' },
  { key: 'Weight', label: 'Weight', group: 'Student Info' },

  // Academic Result
  { key: 'Total_Marks', label: 'Total Marks', group: 'Academic Result' },
  { key: 'Max_Marks', label: 'Max Marks', group: 'Academic Result' },
  { key: 'Percentage', label: 'Percentage', group: 'Academic Result' },
  { key: 'Grade', label: 'Overall Grade', group: 'Academic Result' },
  { key: 'Class_Rank', label: 'Class Rank', group: 'Academic Result' },
  { key: 'Result_Status', label: 'Result Status', group: 'Academic Result' },
  { key: 'Teacher_Remarks', label: 'Teacher Remarks', group: 'Academic Result' },

  // Co-Scholastic
  { key: 'CoScholastic_WorkEd', label: 'Work Education Grade', group: 'Co-Scholastic' },
  { key: 'CoScholastic_Art', label: 'Art Education Grade', group: 'Co-Scholastic' },
  { key: 'CoScholastic_PE', label: 'Health & PE Grade', group: 'Co-Scholastic' },
  { key: 'CoScholastic_Discipline', label: 'Discipline Grade', group: 'Co-Scholastic' },

  // School & Exam
  { key: 'Exam_Title', label: 'Exam Title', group: 'School & Exam' },
  { key: 'Academic_Session', label: 'Academic Session', group: 'School & Exam' },
  { key: 'School_Name', label: 'School Name', group: 'School & Exam' },
  { key: 'Issue_Date', label: 'Issue Date', group: 'School & Exam' },
];

export function searchMergeFieldCatalog(
  query: string,
  group?: MergeFieldGroup | 'All'
): MergeFieldCatalogItem[] {
  const q = query.trim().toLowerCase();
  return MERGE_FIELD_CATALOG.filter((item) => {
    if (group && group !== 'All' && item.group !== group) return false;
    if (!q) return true;
    return (
      item.label.toLowerCase().includes(q) ||
      item.key.toLowerCase().includes(q) ||
      item.group.toLowerCase().includes(q)
    );
  });
}

const LABEL_BY_KEY = new Map<string, string>(
  MERGE_FIELD_CATALOG.map((item) => [item.key, item.label])
);

/** Formats `Student_Name` -> `Student Name` (using friendly catalog labels when available). */
export function formatMergeTokenLabel(tokenKey: string): string {
  const cleanKey = tokenKey.replace(/^\{\{|\}\}$/g, '').trim();
  if (!cleanKey) return 'Field';
  return LABEL_BY_KEY.get(cleanKey) || cleanKey.replace(/_/g, ' ');
}

/** Resolves a token key against the active student's mail-merge tokenMap. */
export function resolveMergeTokenValue(
  tokenKey: string,
  tokenMap: Record<string, string>
): string {
  const cleanKey = tokenKey.replace(/^\{\{|\}\}$/g, '').trim();
  if (!cleanKey) return '';
  const mustache = `{{${cleanKey}}}`;
  if (tokenMap[mustache] !== undefined) {
    return tokenMap[mustache];
  }
  if (tokenMap[cleanKey] !== undefined) {
    return tokenMap[cleanKey];
  }
  return mustache;
}

/**
 * Hydrates canonical `{{Token_Name}}` placeholders inside HTML text nodes into
 * TipTap-parseable `<span data-merge-token="Token_Name">{{Token_Name}}</span>`
 * inline atom nodes.
 *
 * Safely skips HTML tags/attributes and avoids double-wrapping tokens that are
 * already wrapped in a `data-merge-token` span.
 */
export function hydrateMustacheTokensToChips(html: string): string {
  if (!html || !html.includes('{{')) return html;

  // Split HTML into tags and text segments so attributes are never altered
  const segments = html.split(/(<[^>]+>)/g);
  let insideMergeSpanDepth = 0;

  return segments
    .map((segment) => {
      if (!segment) return segment;
      if (segment.startsWith('<') && segment.endsWith('>')) {
        if (/^<\s*span\b[^>]*\bdata-merge-token\s*=/i.test(segment) && !/\/>\s*$/.test(segment)) {
          insideMergeSpanDepth += 1;
        } else if (/^<\s*\/\s*span\s*>/i.test(segment) && insideMergeSpanDepth > 0) {
          insideMergeSpanDepth -= 1;
        }
        return segment;
      }

      if (insideMergeSpanDepth > 0 || !segment.includes('{{')) {
        return segment;
      }

      return segment.replace(/\{\{([A-Za-z0-9_]+)\}\}/g, (_match, key: string) => {
        return `<span data-merge-token="${key}">{{${key}}}</span>`;
      });
    })
    .join('');
}

/**
 * Serializes TipTap `<span data-merge-token="Token_Name">...</span>` atom nodes
 * cleanly back into canonical `{{Token_Name}}` strings for persistence, PDF print,
 * .docx export, and search.
 */
export function serializeChipsToMustacheHtml(html: string): string {
  if (!html || !html.includes('data-merge-token')) return html;

  return html.replace(
    /<span\b[^>]*\bdata-merge-token=["']([A-Za-z0-9_]+)["'][^>]*>[\s\S]*?<\/span>/gi,
    (_match, key: string) => `{{${key}}}`
  );
}

/**
 * Given a ProseMirror text node string and a character offset within that node,
 * returns the [startOffset, endOffset] bounds of the word under the click for
 * natural double-click word selection.
 */
export function findWordBoundsAtOffset(
  text: string,
  offset: number
): { start: number; end: number } {
  if (!text) return { start: 0, end: 0 };
  const clamped = Math.max(0, Math.min(text.length, offset));
  const isWordChar = (ch: string) => /[\p{L}\p{N}_'-]/u.test(ch);

  let start = clamped;
  let end = clamped;

  if (start > 0 && !isWordChar(text[start] || '') && isWordChar(text[start - 1])) {
    start -= 1;
    end = start;
  }

  while (start > 0 && isWordChar(text[start - 1])) {
    start -= 1;
  }
  while (end < text.length && isWordChar(text[end])) {
    end += 1;
  }

  return { start, end };
}
