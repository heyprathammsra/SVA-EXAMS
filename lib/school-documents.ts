import type { WordPageOrientation, WordPaperSize } from './report-card-template';
import { sanitizeRichHtml } from './studio-pro-engine';
import { computeWordDocumentStats } from './word-paste-cleaner';

export type SchoolDocumentCategory =
  | 'circular'
  | 'notice'
  | 'question-paper'
  | 'letter'
  | 'certificate'
  | 'imported'
  | 'general';

export const SCHOOL_DOCUMENT_CATEGORIES: Array<{
  id: SchoolDocumentCategory;
  label: string;
}> = [
  { id: 'circular', label: 'Circular' },
  { id: 'notice', label: 'Notice' },
  { id: 'question-paper', label: 'Question Paper' },
  { id: 'letter', label: 'Official Letter' },
  { id: 'certificate', label: 'Certificate' },
  { id: 'imported', label: 'Imported Word' },
  { id: 'general', label: 'General' },
];

export interface SchoolDocumentPageSetup {
  paperSize: WordPaperSize;
  orientation: WordPageOrientation;
  margins: {
    topMm: number;
    rightMm: number;
    bottomMm: number;
    leftMm: number;
  };
  headerText: string;
  footerText: string;
  showPageNumbers: boolean;
  watermarkText: string;
  bodyFont: string;
  bodySizePx: number;
}

export interface SchoolDocumentRecord {
  id: string;
  title: string;
  category: SchoolDocumentCategory;
  htmlContent: string;
  pageSetup: SchoolDocumentPageSetup;
  wordCount: number;
  pageCount: number;
  createdBy: string;
  updatedBy: string;
  createdAt: number;
  updatedAt: number;
}

export const DEFAULT_SCHOOL_DOCUMENT_PAGE_SETUP: SchoolDocumentPageSetup = {
  paperSize: 'A4',
  orientation: 'portrait',
  margins: {
    topMm: 18,
    rightMm: 18,
    bottomMm: 18,
    leftMm: 18,
  },
  headerText: '',
  footerText: '',
  showPageNumbers: true,
  watermarkText: '',
  bodyFont: 'Public Sans, Arial, sans-serif',
  bodySizePx: 13,
};

const VALID_CATEGORIES = new Set<SchoolDocumentCategory>([
  'circular',
  'notice',
  'question-paper',
  'letter',
  'certificate',
  'imported',
  'general',
]);

const VALID_PAPER_SIZES = new Set<WordPaperSize>(['A4', 'LETTER', 'LEGAL', 'A5']);

function clampMargin(value: unknown, fallback: number): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(5, Math.min(45, Math.round(num * 10) / 10));
}

export function sanitizeSchoolDocumentPageSetup(raw: unknown): SchoolDocumentPageSetup {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const rawMargins =
    obj.margins && typeof obj.margins === 'object'
      ? (obj.margins as Record<string, unknown>)
      : {};
  const normalizedPaper =
    typeof obj.paperSize === 'string' ? obj.paperSize.trim().toUpperCase() : 'A4';
  const paperSize = VALID_PAPER_SIZES.has(normalizedPaper as WordPaperSize)
    ? (normalizedPaper as WordPaperSize)
    : 'A4';
  const orientation: WordPageOrientation =
    obj.orientation === 'landscape' ? 'landscape' : 'portrait';
  const bodySizeNum = Number(obj.bodySizePx);

  return {
    paperSize,
    orientation,
    margins: {
      topMm: clampMargin(rawMargins.topMm, 18),
      rightMm: clampMargin(rawMargins.rightMm, 18),
      bottomMm: clampMargin(rawMargins.bottomMm, 18),
      leftMm: clampMargin(rawMargins.leftMm, 18),
    },
    headerText: typeof obj.headerText === 'string' ? obj.headerText.trim().slice(0, 200) : '',
    footerText: typeof obj.footerText === 'string' ? obj.footerText.trim().slice(0, 200) : '',
    showPageNumbers: obj.showPageNumbers !== false,
    watermarkText:
      typeof obj.watermarkText === 'string' ? obj.watermarkText.trim().slice(0, 80) : '',
    bodyFont:
      typeof obj.bodyFont === 'string' && obj.bodyFont.trim()
        ? obj.bodyFont.trim().slice(0, 120)
        : DEFAULT_SCHOOL_DOCUMENT_PAGE_SETUP.bodyFont,
    bodySizePx:
      Number.isFinite(bodySizeNum) && bodySizeNum >= 9 && bodySizeNum <= 28
        ? Math.round(bodySizeNum)
        : 13,
  };
}

export function sanitizeSchoolDocumentInput(
  raw: unknown,
  actor: string,
  existing?: SchoolDocumentRecord | null
): SchoolDocumentRecord | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const now = Date.now();

  const rawTitle =
    typeof obj.title === 'string'
      ? obj.title.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, 140)
      : '';
  const title = rawTitle || existing?.title || 'Untitled Document';

  const category = VALID_CATEGORIES.has(obj.category as SchoolDocumentCategory)
    ? (obj.category as SchoolDocumentCategory)
    : existing?.category || 'general';

  const rawHtml =
    typeof obj.htmlContent === 'string'
      ? obj.htmlContent.slice(0, 1_500_000)
      : existing?.htmlContent || '<p></p>';
  const htmlContent = sanitizeRichHtml(rawHtml) || '<p></p>';
  const pageSetup = sanitizeSchoolDocumentPageSetup(
    obj.pageSetup !== undefined ? obj.pageSetup : existing?.pageSetup
  );

  const stats = computeWordDocumentStats(htmlContent);
  const requestedPages = Number(obj.pageCount);
  const computedPages = Math.max(
    1,
    1 + stats.explicitPageBreaks,
    Math.ceil(stats.words / 450)
  );
  const pageCount =
    Number.isFinite(requestedPages) && requestedPages >= 1 && requestedPages <= 200
      ? Math.round(requestedPages)
      : computedPages;

  const rawId =
    typeof obj.id === 'string' && /^[a-zA-Z0-9_-]{4,80}$/.test(obj.id.trim())
      ? obj.id.trim()
      : existing?.id || `doc-${now}-${Math.random().toString(36).slice(2, 8)}`;

  return {
    id: rawId,
    title,
    category,
    htmlContent,
    pageSetup,
    wordCount: stats.words,
    pageCount,
    createdBy: existing?.createdBy || actor,
    updatedBy: actor,
    createdAt: existing?.createdAt || now,
    updatedAt: now,
  };
}

export interface SchoolDocumentStarterPreset {
  id: string;
  label: string;
  description: string;
  category: SchoolDocumentCategory;
  defaultTitle: string;
  pageSetup: Partial<SchoolDocumentPageSetup>;
  buildHtml: (schoolName: string) => string;
}

function escapePlain(text: string): string {
  return String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export const SCHOOL_DOCUMENT_STARTER_PRESETS: SchoolDocumentStarterPreset[] = [
  {
    id: 'blank-a4',
    label: 'Blank A4 Document',
    description: 'Clean white A4 page ready for free writing',
    category: 'general',
    defaultTitle: 'Untitled School Document',
    pageSetup: {
      paperSize: 'A4',
      orientation: 'portrait',
      showPageNumbers: false,
      headerText: '',
      footerText: '',
    },
    buildHtml: () => '<p></p>',
  },
  {
    id: 'parent-circular',
    label: 'Parent Circular',
    description: 'Official school notice with ref no., date, and Principal sign-off',
    category: 'circular',
    defaultTitle: 'Parent Circular — Important Notice',
    pageSetup: {
      paperSize: 'A4',
      orientation: 'portrait',
      headerText: '',
      footerText: 'Official School Circular',
      showPageNumbers: true,
    },
    buildHtml: (schoolName) => {
      const school = escapePlain(schoolName || 'SWAMI VIVEKANAND ACADEMY');
      const today = new Date().toLocaleDateString('en-IN', {
        day: '2-digit',
        month: 'long',
        year: 'numeric',
      });
      return `
        <h1 style="text-align: center">${school}</h1>
        <p style="text-align: center"><strong>CIRCULAR TO PARENTS</strong></p>
        <hr />
        <p><strong>Circular No.:</strong> SVA/CIR/2026-27/01 &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp; <strong>Date:</strong> ${escapePlain(today)}</p>
        <p><strong>Subject:</strong> <u>Upcoming Parent-Teacher Meeting &amp; Academic Schedule</u></p>
        <p>Dear Parents,</p>
        <p>Warm greetings from ${school}. This is to inform you that the upcoming Parent-Teacher Meeting (PTM) will be held on Saturday from <strong>9:00 AM to 1:00 PM</strong> in the respective classrooms.</p>
        <ul>
          <li>Parents are requested to accompany their ward in proper school uniform.</li>
          <li>Please bring the student diary and previous assessment records for review.</li>
          <li>Fee dues for the current quarter may be cleared at the accounts counter.</li>
        </ul>
        <p>Your presence and cooperation are highly appreciated for the holistic progress of your child.</p>
        <p><br /></p>
        <p><strong>Principal</strong><br />${school}</p>
      `.trim();
    },
  },
  {
    id: 'official-letterhead',
    label: 'Official Letterhead',
    description: 'Formal correspondence layout for offices and parents',
    category: 'letter',
    defaultTitle: 'Official School Letter',
    pageSetup: {
      paperSize: 'A4',
      orientation: 'portrait',
      headerText: '',
      footerText: 'School Administration Office',
      showPageNumbers: false,
    },
    buildHtml: (schoolName) => {
      const school = escapePlain(schoolName || 'SWAMI VIVEKANAND ACADEMY');
      const today = new Date().toLocaleDateString('en-IN', {
        day: '2-digit',
        month: 'long',
        year: 'numeric',
      });
      return `
        <h1 style="text-align: center">${school}</h1>
        <p style="text-align: center">Office of the Principal · Official Correspondence</p>
        <hr />
        <p><strong>Ref. No.:</strong> SVA/ADM/2026/___ &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp; <strong>Date:</strong> ${escapePlain(today)}</p>
        <p><strong>To,</strong><br />The Concerned Authority / Parent,<br />Address Line 1</p>
        <p><strong>Subject:</strong> Request / Official Intimation regarding ____________________</p>
        <p>Respected Sir / Madam,</p>
        <p>With reference to the subject cited above, we write to formally communicate the details below for your kind information and necessary action.</p>
        <p>Thanking you,</p>
        <p><br /></p>
        <p><strong>Yours sincerely,</strong><br />Principal<br />${school}</p>
      `.trim();
    },
  },
  {
    id: 'question-paper',
    label: 'Exam Question Paper',
    description: 'Structured examination header, instructions, and sectioned questions',
    category: 'question-paper',
    defaultTitle: 'Term Examination Question Paper',
    pageSetup: {
      paperSize: 'A4',
      orientation: 'portrait',
      headerText: 'Term Examination · Question Paper',
      footerText: 'All questions are compulsory unless stated otherwise.',
      showPageNumbers: true,
    },
    buildHtml: (schoolName) => {
      const school = escapePlain(schoolName || 'SWAMI VIVEKANAND ACADEMY');
      return `
        <h1 style="text-align: center">${school}</h1>
        <h2 style="text-align: center">PERIODIC / TERM EXAMINATION (2026–27)</h2>
        <table>
          <tbody>
            <tr>
              <th>Class: VIII</th>
              <th>Subject: Science</th>
              <th>Time: 2 Hours</th>
              <th>Max. Marks: 50</th>
            </tr>
          </tbody>
        </table>
        <p><strong>General Instructions:</strong></p>
        <ol>
          <li>All questions are compulsory.</li>
          <li>Marks are indicated against each section.</li>
          <li>Draw neat and well-labelled diagrams wherever necessary.</li>
        </ol>
        <hr />
        <h3>Section A — Multiple Choice Questions (1 × 5 = 5 Marks)</h3>
        <ol>
          <li>Which cell organelle is known as the powerhouse of the cell?</li>
          <li>State the SI unit of force and pressure.</li>
        </ol>
        <h3>Section B — Short Answer Questions (3 × 5 = 15 Marks)</h3>
        <ol>
          <li>Distinguish between renewable and non-renewable natural resources with two examples each.</li>
          <li>Explain how friction can be both a friend and a foe in daily life.</li>
        </ol>
        <h3>Section C — Long Answer Questions (5 × 6 = 30 Marks)</h3>
        <ol>
          <li>Draw a neat labelled diagram of the human eye and explain the function of iris and retina.</li>
        </ol>
      `.trim();
    },
  },
  {
    id: 'timetable-schedule',
    label: 'Timetable & Schedule',
    description: 'Ready-to-edit exam datesheet or weekly class schedule table',
    category: 'notice',
    defaultTitle: 'Examination Date Sheet / Timetable',
    pageSetup: {
      paperSize: 'A4',
      orientation: 'portrait',
      headerText: '',
      footerText: 'Examination Cell · Verified Schedule',
      showPageNumbers: true,
    },
    buildHtml: (schoolName) => {
      const school = escapePlain(schoolName || 'SWAMI VIVEKANAND ACADEMY');
      return `
        <h1 style="text-align: center">${school}</h1>
        <h2 style="text-align: center">EXAMINATION DATE SHEET (2026–27)</h2>
        <p style="text-align: center"><strong>Reporting Time:</strong> 8:30 AM &nbsp;|&nbsp; <strong>Exam Timing:</strong> 9:00 AM – 11:30 AM</p>
        <table>
          <tbody>
            <tr>
              <th>Date &amp; Day</th>
              <th>Classes I – V</th>
              <th>Classes VI – VIII</th>
              <th>Classes IX – X</th>
            </tr>
            <tr>
              <td>Monday</td>
              <td>English</td>
              <td>Mathematics</td>
              <td>Science</td>
            </tr>
            <tr>
              <td>Wednesday</td>
              <td>Mathematics</td>
              <td>Science</td>
              <td>Social Science</td>
            </tr>
            <tr>
              <td>Friday</td>
              <td>Hindi</td>
              <td>English</td>
              <td>Mathematics</td>
            </tr>
          </tbody>
        </table>
        <p><strong>Note:</strong> Students must carry their School ID Card and Admit Card on all examination days.</p>
      `.trim();
    },
  },
];
