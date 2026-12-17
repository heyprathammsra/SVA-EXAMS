import type { WordCustomElementBlock } from './report-card-template';
import {
  createWord24ShapeBlock,
  type Word24ShapePresetId,
} from './studio-pro-engine';

// ============================================================================
// 1. Marathi & Hindi Phonetic Transliteration Engine (Roman -> Devanagari)
// ============================================================================

const SCHOOL_DICTIONARY: Record<string, string> = {
  saraswati: 'सरस्वती',
  vidya: 'विद्या',
  academy: 'अकादमी',
  vidyalaya: 'विद्यालय',
  shala: 'शाळा',
  pragati: 'प्रगती',
  pustak: 'पुस्तक',
  patrak: 'पत्रक',
  vidyarthi: 'विद्यार्थी',
  vidyarthini: 'विद्यार्थिनी',
  varshik: 'वार्षिक',
  pariksha: 'परीक्षा',
  uttirna: 'उत्तीर्ण',
  anuttirna: 'अनुत्तीर्ण',
  shreni: 'श्रेणी',
  mukhyadhyapak: 'मुख्याध्यापक',
  vargashikshak: 'वर्गशिक्षक',
  shikshak: 'शिक्षक',
  palak: 'पालक',
  swakshari: 'स्वाक्षरी',
  namaste: 'नमस्ते',
  namaskar: 'नमस्कार',
  dhanyawad: 'धन्यवाद',
  dhanyavad: 'धन्यवाद',
  abhinandan: 'अभिनंदन',
  shubheccha: 'शुभेच्छा',
  shaikshanik: 'शैक्षणिक',
  varsha: 'वर्ष',
  pramanpatra: 'प्रमाणपत्र',
  marathi: 'मराठी',
  hindi: 'हिंदी',
  ingraji: 'इंग्रजी',
  english: 'इंग्रजी',
  ganit: 'गणित',
  vidnyan: 'विज्ञान',
  vigyan: 'विज्ञान',
  samajshastra: 'समाजशास्त्र',
  itihas: 'इतिहास',
  bhugol: 'भूगोल',
  chhan: 'छान',
  uttam: 'उत्तम',
  atiuttam: 'अतिउत्तम',
  shabash: 'शाबास',
  hushar: 'हुशार',
  niyamit: 'नियमित',
  upasthiti: 'उपस्थिती',
  gun: 'गुण',
  ekun: 'एकूण',
  takkevari: 'टक्केवारी',
  kramank: 'क्रमांक',
  tukadi: 'तुकडी',
  iyatta: 'इयत्ता',
  varga: 'वर्ग',
  suchana: 'सूचना',
  paripatrak: 'परिपत्रक',
  dinank: 'दिनांक',
  pune: 'पुणे',
  maval: 'मावळ',
  shilatne: 'शिलाटणे',
  maharashtra: 'महाराष्ट्र',
  bharat: 'भारत',
  sinhagad: 'सिंहगड',
  shivneri: 'शिवनेरी',
  torna: 'तोरणा',
  raigad: 'रायगड',
};

const CONSONANTS: Array<[string, string]> = [
  ['ksh', 'क्ष'],
  ['dny', 'ज्ञ'],
  ['gny', 'ज्ञ'],
  ['shr', 'श्र'],
  ['kh', 'ख'],
  ['gh', 'घ'],
  ['chh', 'छ'],
  ['ch', 'च'],
  ['jh', 'झ'],
  ['th', 'थ'],
  ['dh', 'ध'],
  ['ph', 'फ'],
  ['bh', 'भ'],
  ['sh', 'श'],
  ['ng', 'ङ'],
  ['ny', 'ञ'],
  ['k', 'क'],
  ['g', 'ग'],
  ['c', 'च'],
  ['j', 'ज'],
  ['t', 'त'],
  ['d', 'द'],
  ['n', 'न'],
  ['p', 'प'],
  ['f', 'फ'],
  ['b', 'ब'],
  ['m', 'म'],
  ['y', 'य'],
  ['r', 'र'],
  ['l', 'ल'],
  ['v', 'व'],
  ['w', 'व'],
  ['s', 'स'],
  ['h', 'ह'],
  ['z', 'झ'],
];

const INDEPENDENT_VOWELS: Array<[string, string]> = [
  ['aa', 'आ'],
  ['ai', 'ऐ'],
  ['au', 'औ'],
  ['ee', 'ई'],
  ['oo', 'ऊ'],
  ['ri', 'ऋ'],
  ['a', 'अ'],
  ['i', 'इ'],
  ['u', 'उ'],
  ['e', 'ए'],
  ['o', 'ओ'],
];

const MATRAS: Array<[string, string]> = [
  ['aa', 'ा'],
  ['ai', 'ै'],
  ['au', 'ौ'],
  ['ee', 'ी'],
  ['oo', 'ू'],
  ['a', ''],
  ['i', 'ि'],
  ['u', 'ु'],
  ['e', 'े'],
  ['o', 'ो'],
];

const DEV_DIGITS = ['०', '१', '२', '३', '४', '५', '६', '७', '८', '९'];

function transliterateWord(rawWord: string): string {
  const lower = rawWord.toLowerCase();
  if (SCHOOL_DICTIONARY[lower]) {
    return SCHOOL_DICTIONARY[lower];
  }
  if (/^\d+$/.test(rawWord)) {
    return rawWord
      .split('')
      .map((d) => DEV_DIGITS[Number(d)] ?? d)
      .join('');
  }
  if (!/^[a-zA-Z]+$/.test(rawWord)) {
    return rawWord;
  }

  let out = '';
  let i = 0;
  const n = lower.length;

  while (i < n) {
    // Try consonant match first
    let matchedConsonant: [string, string] | null = null;
    for (const entry of CONSONANTS) {
      if (lower.startsWith(entry[0], i)) {
        matchedConsonant = entry;
        break;
      }
    }

    if (matchedConsonant) {
      out += matchedConsonant[1];
      i += matchedConsonant[0].length;

      // Check for anusvara 'm'/'n' after vowel or following vowel matra
      let matchedMatra: [string, string] | null = null;
      for (const mEntry of MATRAS) {
        if (lower.startsWith(mEntry[0], i)) {
          matchedMatra = mEntry;
          break;
        }
      }
      if (matchedMatra) {
        out += matchedMatra[1];
        i += matchedMatra[0].length;
      } else if (i < n) {
        // Check if next character is another consonant -> insert halant (virama)
        const nextIsConsonant = CONSONANTS.some((c) => lower.startsWith(c[0], i));
        if (nextIsConsonant) {
          out += '्';
        }
      }
      continue;
    }

    // Try independent vowel
    let matchedVowel: [string, string] | null = null;
    for (const vEntry of INDEPENDENT_VOWELS) {
      if (lower.startsWith(vEntry[0], i)) {
        matchedVowel = vEntry;
        break;
      }
    }
    if (matchedVowel) {
      out += matchedVowel[1];
      i += matchedVowel[0].length;
      continue;
    }

    out += rawWord[i];
    i += 1;
  }

  return out;
}

export function transliterateRomanToDevanagari(input: string): string {
  if (!input) return '';
  return input.replace(/[A-Za-z0-9]+/g, (token) => transliterateWord(token));
}

export const MARATHI_PHONETIC_EXAMPLES: Array<{ roman: string; devanagari: string }> = [
  { roman: 'saraswati vidya academy', devanagari: 'सरस्वती विद्या अकादमी' },
  { roman: 'vidyarthi pragati pustak', devanagari: 'विद्यार्थी प्रगती पुस्तक' },
  { roman: 'varshik pariksha uttirna', devanagari: 'वार्षिक परीक्षा उत्तीर्ण' },
  { roman: 'atiuttam pragati abhinandan', devanagari: 'अतिउत्तम प्रगती अभिनंदन' },
  { roman: 'vargashikshak swakshari', devanagari: 'वर्गशिक्षक स्वाक्षरी' },
  { roman: 'mukhyadhyapak swakshari', devanagari: 'मुख्याध्यापक स्वाक्षरी' },
];

// ============================================================================
// 2. Draw Tab — Geometric Ink-to-Shape Recognizer
// ============================================================================

export interface RecognizedInkShapeResult {
  shapePreset: Word24ShapePresetId;
  shapeLabel: string;
  block: WordCustomElementBlock;
}

export function recognizeInkStrokeToShape(
  points: Array<{ x: number; y: number }>,
  pageNum: number,
  strokeColor: string,
  paperWidthPx: number,
  paperHeightPx: number,
  paperWidthMm: number,
  paperHeightMm: number
): RecognizedInkShapeResult | null {
  if (!points || points.length < 4) return null;

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let pathLength = 0;

  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
    if (i > 0) {
      pathLength += Math.hypot(p.x - points[i - 1].x, p.y - points[i - 1].y);
    }
  }

  const bboxW = Math.max(12, maxX - minX);
  const bboxH = Math.max(12, maxY - minY);
  const diag = Math.hypot(bboxW, bboxH);
  if (diag < 20 || pathLength < 25) return null;

  const start = points[0];
  const end = points[points.length - 1];
  const startEndDist = Math.hypot(end.x - start.x, end.y - start.y);
  const isClosed = startEndDist < diag * 0.42;

  // Measure straightness (distance from start-to-end line segment)
  let maxLineDev = 0;
  if (startEndDist > 10) {
    for (const p of points) {
      const dist =
        Math.abs((end.y - start.y) * p.x - (end.x - start.x) * p.y + end.x * start.y - end.y * start.x) /
        startEndDist;
      if (dist > maxLineDev) maxLineDev = dist;
    }
  }

  let shapePreset: Word24ShapePresetId = 'rounded-rect';
  let shapeLabel = 'Rounded Box';

  if (!isClosed && maxLineDev < diag * 0.16) {
    // Open straight stroke -> directional arrow
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    if (Math.abs(dx) >= Math.abs(dy)) {
      shapePreset = dx >= 0 ? 'arrow-right' : 'arrow-left';
      shapeLabel = dx >= 0 ? 'Right Arrow' : 'Left Arrow';
    } else {
      shapePreset = dy >= 0 ? 'arrow-down' : 'arrow-up';
      shapeLabel = dy >= 0 ? 'Down Arrow' : 'Up Arrow';
    }
  } else {
    // Closed or curved shape: check radial variance around center to distinguish Oval vs Polygon
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;
    const rx = bboxW / 2;
    const ry = bboxH / 2;

    let normRadiusSum = 0;
    let normRadiusSqSum = 0;
    let cornerHits = 0;
    let topCenterCount = 0;
    let bottomWideCount = 0;

    for (const p of points) {
      const nx = (p.x - cx) / Math.max(1, rx);
      const ny = (p.y - cy) / Math.max(1, ry);
      const r = Math.hypot(nx, ny);
      normRadiusSum += r;
      normRadiusSqSum += r * r;

      if (Math.abs(nx) > 0.72 && Math.abs(ny) > 0.72) cornerHits++;
      if (ny < -0.55 && Math.abs(nx) < 0.35) topCenterCount++;
      if (ny > 0.45 && Math.abs(nx) > 0.55) bottomWideCount++;
    }

    const meanR = normRadiusSum / points.length;
    const varianceR = Math.max(0, normRadiusSqSum / points.length - meanR * meanR);
    const stdR = Math.sqrt(varianceR);
    const cornerRatio = cornerHits / points.length;

    if (stdR < 0.14 && cornerRatio < 0.14) {
      shapePreset = 'oval';
      shapeLabel = 'Oval / Ellipse';
    } else if (topCenterCount > points.length * 0.08 && bottomWideCount > points.length * 0.1 && cornerRatio < 0.22) {
      shapePreset = 'triangle-iso';
      shapeLabel = 'Triangle';
    } else if (cornerRatio < 0.1) {
      shapePreset = 'diamond';
      shapeLabel = 'Diamond';
    } else {
      shapePreset = 'rect';
      shapeLabel = 'Rectangle';
    }
  }

  const pxToMmX = paperWidthMm / Math.max(1, paperWidthPx);
  const pxToMmY = paperHeightMm / Math.max(1, paperHeightPx);

  const xMm = Math.max(5, Math.min(paperWidthMm - 20, Math.round(minX * pxToMmX)));
  const yMm = Math.max(8, Math.min(paperHeightMm - 20, Math.round(minY * pxToMmY)));
  const widthMm = Math.max(22, Math.min(paperWidthMm - 15, Math.round(bboxW * pxToMmX)));

  const baseBlock = createWord24ShapeBlock(shapePreset, {
    pageNumber: pageNum,
    xMm,
    yMm,
  });

  return {
    shapePreset,
    shapeLabel,
    block: {
      ...baseBlock,
      title: '',
      widthPercent: Math.max(12, Math.min(90, Math.round((widthMm / Math.max(1, paperWidthMm)) * 100))),
      minHeightPx: Math.max(36, Math.min(480, Math.round(bboxH))),
      borderColor: strokeColor,
      textColor:
        strokeColor === '#1E293B' || strokeColor === '#0F172A'
          ? '#EFF6FF'
          : `${strokeColor}22`,
    },
  };
}

// ============================================================================
// 3. Layout Tab — Column Breaks & Section Breaks + Endnote Roman Numerals
// ============================================================================

export type WordDocumentBreakKind =
  | 'column-break'
  | 'section-next-page'
  | 'section-continuous';

export function createDocumentBreakBlock(
  breakKind: WordDocumentBreakKind,
  page: 1 | 2 = 1
): WordCustomElementBlock {
  const labels: Record<WordDocumentBreakKind, string> = {
    'column-break': 'Column Break',
    'section-next-page': 'Section Break (Next Page)',
    'section-continuous': 'Section Break (Continuous)',
  };

  return {
    id: `break-${breakKind}-${Date.now().toString(36)}`,
    kind: 'divider',
    page,
    placement: 'afterSubjectsTable',
    layoutMode: 'flow',
    title: labels[breakKind],
    contentTemplate: breakKind,
    breakKind,
    borderStyle: breakKind === 'section-next-page' ? 'double' : 'dashed',
    borderColor: '#64748B',
    borderWidthPx: 1,
    textColor: '#64748B',
    backgroundColor: 'transparent',
    alignment: 'center',
    fontSizePx: 10,
    paddingSize: 'compact',
  };
}

export function formatRomanLower(num: number): string {
  const n = Math.max(1, Math.min(39, Math.round(num)));
  const pairs: Array<[number, string]> = [
    [10, 'x'],
    [9, 'ix'],
    [5, 'v'],
    [4, 'iv'],
    [1, 'i'],
  ];
  let rem = n;
  let out = '';
  for (const [val, sym] of pairs) {
    while (rem >= val) {
      out += sym;
      rem -= val;
    }
  }
  return out;
}

// ============================================================================
// 4. Layout Tab — 9-Point Page Position Anchor Grid & Rotate / Flip Helpers
// ============================================================================

export type Word9PointPositionAnchorId =
  | 'top-left'
  | 'top-center'
  | 'top-right'
  | 'middle-left'
  | 'middle-center'
  | 'middle-right'
  | 'bottom-left'
  | 'bottom-center'
  | 'bottom-right';

export const WORD_9_POINT_POSITIONS: Array<{
  id: Word9PointPositionAnchorId;
  label: string;
  shortLabel: string;
}> = [
  { id: 'top-left', label: 'Top Left with Square Text Wrapping', shortLabel: '↖ Top-Left' },
  { id: 'top-center', label: 'Top Center with Square Text Wrapping', shortLabel: '↑ Top-Center' },
  { id: 'top-right', label: 'Top Right with Square Text Wrapping', shortLabel: '↗ Top-Right' },
  { id: 'middle-left', label: 'Middle Left with Square Text Wrapping', shortLabel: '← Mid-Left' },
  { id: 'middle-center', label: 'Middle Center on Page', shortLabel: '✚ Center' },
  { id: 'middle-right', label: 'Middle Right with Square Text Wrapping', shortLabel: '→ Mid-Right' },
  { id: 'bottom-left', label: 'Bottom Left with Square Text Wrapping', shortLabel: '↙ Btm-Left' },
  { id: 'bottom-center', label: 'Bottom Center with Square Text Wrapping', shortLabel: '↓ Btm-Center' },
  { id: 'bottom-right', label: 'Bottom Right with Square Text Wrapping', shortLabel: '↘ Btm-Right' },
];

export function apply9PointPagePositionToBlock(
  block: WordCustomElementBlock,
  anchor: Word9PointPositionAnchorId,
  paperWidthMm: number = 210,
  paperHeightMm: number = 297,
  margins: { topMm: number; rightMm: number; bottomMm: number; leftMm: number } = {
    topMm: 14,
    rightMm: 14,
    bottomMm: 14,
    leftMm: 14,
  }
): WordCustomElementBlock {
  const widthPct = block.widthPercent && block.widthPercent < 95 ? block.widthPercent : 42;
  const blockWidthMm = Math.round((widthPct / 100) * paperWidthMm);
  const blockHeightMm = Math.max(20, Math.round((block.minHeightPx || 80) * 0.264));

  const leftX = Math.max(6, margins.leftMm);
  const centerX = Math.max(6, Math.round((paperWidthMm - blockWidthMm) / 2));
  const rightX = Math.max(6, Math.round(paperWidthMm - margins.rightMm - blockWidthMm));

  const topY = Math.max(10, margins.topMm + 6);
  const middleY = Math.max(15, Math.round((paperHeightMm - blockHeightMm) / 2));
  const bottomY = Math.max(20, Math.round(paperHeightMm - margins.bottomMm - blockHeightMm - 8));

  const xMm = anchor.endsWith('left')
    ? leftX
    : anchor.endsWith('right')
    ? rightX
    : centerX;
  const yMm = anchor.startsWith('top')
    ? topY
    : anchor.startsWith('bottom')
    ? bottomY
    : middleY;

  return {
    ...block,
    layoutMode: 'free',
    wrapMode:
      anchor.endsWith('left')
        ? 'square-left'
        : anchor.endsWith('right')
        ? 'square-right'
        : 'in-front-of-text',
    widthPercent: widthPct,
    xMm,
    yMm,
  };
}

export type WordRotateFlipAction =
  | 'rotate-right-90'
  | 'rotate-left-90'
  | 'flip-vertical'
  | 'flip-horizontal'
  | 'reset-rotation';

export function applyRotateOrFlipToBlock(
  block: WordCustomElementBlock,
  action: WordRotateFlipAction
): WordCustomElementBlock {
  const currentDeg = block.rotationDeg || 0;
  if (action === 'rotate-right-90') {
    const next = (((currentDeg + 90 + 180) % 360) + 360) % 360 - 180;
    return { ...block, rotationDeg: next };
  }
  if (action === 'rotate-left-90') {
    const next = (((currentDeg - 90 + 180) % 360) + 360) % 360 - 180;
    return { ...block, rotationDeg: next };
  }
  if (action === 'flip-horizontal') {
    return { ...block, flipHorizontal: !block.flipHorizontal };
  }
  if (action === 'flip-vertical') {
    return { ...block, flipVertical: !block.flipVertical };
  }
  return {
    ...block,
    rotationDeg: 0,
    flipHorizontal: false,
    flipVertical: false,
  };
}

// ============================================================================
// 5. Insert Tab — Custom Insert Table Dialog & Draw Table Builder
// ============================================================================

export type WordTableAutoFitBehavior =
  | 'fixed-column-width'
  | 'autofit-contents'
  | 'autofit-window';

export function createCustomConfiguredTableBlock(options: {
  rows: number;
  cols: number;
  title?: string;
  autoFitBehavior: WordTableAutoFitBehavior;
  repeatHeaderRows?: boolean;
  headerShading?: string;
  page?: 1 | 2;
}): WordCustomElementBlock {
  const safeRows = Math.max(1, Math.min(25, Math.round(options.rows || 4)));
  const safeCols = Math.max(1, Math.min(12, Math.round(options.cols || 4)));
  const suffix = Date.now().toString(36);

  const tableRows = Array.from({ length: safeRows }, (_, rIdx) => ({
    id: `tbl-r-${rIdx}-${suffix}`,
    cells: Array.from({ length: safeCols }, (__, cIdx) =>
      rIdx === 0 ? `Header ${cIdx + 1}` : ''
    ),
  }));

  const equalWidth = Number((100 / safeCols).toFixed(2));
  const tableColumnWidthsPct =
    options.autoFitBehavior === 'fixed-column-width'
      ? Array.from({ length: safeCols }, () => equalWidth)
      : undefined;

  return {
    id: `custom-tbl-${suffix}`,
    kind: 'table',
    page: options.page || 1,
    placement: 'afterSubjectsTable',
    layoutMode: 'flow',
    title: options.title?.trim() ?? '',
    contentTemplate: '',
    tableRows,
    tableColumnWidthsPct,
    widthPercent: options.autoFitBehavior === 'autofit-contents' ? 75 : 100,
    paddingSize: options.autoFitBehavior === 'autofit-contents' ? 'compact' : 'normal',
    repeatHeaderRows: Boolean(options.repeatHeaderRows),
    tableHeaderShading: options.headerShading || '#1E3A8A',
    tableHeaderTextColor: '#FFFFFF',
    tableZebraColor: '#F8FAFC',
    borderStyle: 'single',
    borderColor: '#334155',
    borderWidthPx: 1,
    fontSizePx: 11,
  };
}

// ============================================================================
// 6. Review Tab — Step-by-Step Track Changes & Comment Navigation Helpers
// ============================================================================

export function stepTrackedRevisionDecision<
  T extends { id: string; status?: 'pending' | 'accepted' | 'rejected' }
>(
  revisions: T[],
  activeRevisionId: string | null,
  decision: 'accepted' | 'rejected' | 'navigate-prev' | 'navigate-next'
): {
  nextRevisions: T[];
  nextActiveRevisionId: string | null;
} {
  if (!revisions || revisions.length === 0) {
    return { nextRevisions: [], nextActiveRevisionId: null };
  }

  const currentIdx = revisions.findIndex((r) => r.id === activeRevisionId);
  const resolvedIdx = currentIdx >= 0 ? currentIdx : 0;

  if (decision === 'navigate-prev') {
    const prevIdx = (resolvedIdx - 1 + revisions.length) % revisions.length;
    return {
      nextRevisions: revisions,
      nextActiveRevisionId: revisions[prevIdx].id,
    };
  }

  if (decision === 'navigate-next') {
    const nextIdx = (resolvedIdx + 1) % revisions.length;
    return {
      nextRevisions: revisions,
      nextActiveRevisionId: revisions[nextIdx].id,
    };
  }

  // Apply decision ('accepted' | 'rejected') to current revision and advance to next pending
  const updated = revisions.map((rev, idx) =>
    idx === resolvedIdx ? { ...rev, status: decision } : rev
  );
  const remainingPending = updated.filter(
    (rev, idx) => idx !== resolvedIdx && (rev.status || 'pending') === 'pending'
  );
  const nextActiveRevisionId =
    remainingPending.length > 0
      ? remainingPending[0].id
      : updated[(resolvedIdx + 1) % updated.length]?.id || null;

  return {
    nextRevisions: updated,
    nextActiveRevisionId,
  };
}

// ============================================================================
// 7. References Tab — Dynamic Table of Contents Scanner & Refresh Helper
// ============================================================================

export function buildDynamicTableOfContentsLines(options: {
  schoolName?: string;
  examHeading?: string;
  showPage2?: boolean;
  customBlocks?: WordCustomElementBlock[];
  extraPagesCount?: number;
}): string[] {
  const entries: Array<{ title: string; page: number }> = [
    {
      title: options.schoolName
        ? `${options.schoolName} — School Header & CBSE Affiliation`
        : 'School Header & CBSE Affiliation',
      page: 1,
    },
    {
      title: 'Student Particulars & House Profile ({{House}})',
      page: 1,
    },
    {
      title: options.examHeading
        ? `Scholastic Subject Marks (${options.examHeading})`
        : 'Scholastic Subject Marks & Evaluation ({{Exam_Heading}})',
      page: 1,
    },
    {
      title: 'Overall Percentage ({{Percentage}}) & Teacher Remarks',
      page: 1,
    },
  ];

  for (const blk of options.customBlocks || []) {
    if (blk.id.startsWith('toc-') || blk.title === 'TABLE OF CONTENTS') continue;
    const label = blk.title?.trim();
    if (label && label.length >= 2) {
      entries.push({
        title: label,
        page: blk.page || 1,
      });
    }
  }

  if (options.showPage2) {
    entries.push({
      title: 'CBSE 9-Point Grading Scale & Official Signatures',
      page: 2,
    });
  }

  const extraCount = options.extraPagesCount || 0;
  for (let i = 0; i < extraCount; i++) {
    entries.push({
      title: `Supplementary Academic Page ${i + 3}`,
      page: i + 3,
    });
  }

  return entries.map((item, idx) => {
    const prefix = `${idx + 1}. ${item.title} `;
    const dotsCount = Math.max(8, 68 - prefix.length);
    const dots = '.'.repeat(dotsCount);
    return `${prefix}${dots} Page ${item.page}`;
  });
}

// ============================================================================
// 8. Title Bar "Tell Me / Search Word Commands (Alt+Q)" Command Palette Catalog
// ============================================================================

export interface WordCommandPaletteItem {
  id: string;
  label: string;
  category: string;
  shortcut?: string;
  keywords: string[];
}

export const WORD_COMMAND_PALETTE_ITEMS: WordCommandPaletteItem[] = [
  {
    id: 'open-font-dialog',
    label: 'Font & Typography Dialog (120 Fonts)',
    category: 'Home',
    shortcut: 'Ctrl+Shift+F',
    keywords: ['font', 'size', 'small caps', 'double strikethrough', 'kerning', 'typography'],
  },
  {
    id: 'open-marathi-hindi-pad',
    label: 'Marathi & Hindi Phonetic Pad (मराठी / हिंदी)',
    category: 'Home / Review',
    keywords: ['marathi', 'hindi', 'devanagari', 'phonetic', 'akshar', 'bilingual', 'language'],
  },
  {
    id: 'open-paragraph-dialog',
    label: 'Paragraph Indents & Space Before/After (pt)',
    category: 'Home / Layout',
    keywords: ['paragraph', 'indent', 'spacing', 'line height', 'before', 'after'],
  },
  {
    id: 'open-styles-manager',
    label: 'Quick Styles & Modify Style Manager',
    category: 'Home',
    keywords: ['style', 'heading', 'title', 'modify', 'normal'],
  },
  {
    id: 'open-find-replace',
    label: 'Find & Replace in Document',
    category: 'Home',
    shortcut: 'Ctrl+H',
    keywords: ['find', 'replace', 'search', 'text'],
  },
  {
    id: 'open-insert-table',
    label: 'Insert Table… (Custom Grid & AutoFit)',
    category: 'Insert',
    keywords: ['table', 'rows', 'columns', 'grid', 'autofit', 'draw table'],
  },
  {
    id: 'open-chart-modal',
    label: 'Insert Chart (Column, Bar, Line, Pie)',
    category: 'Insert',
    keywords: ['chart', 'graph', 'bar', 'line', 'pie', 'marks'],
  },
  {
    id: 'open-smartart-modal',
    label: 'Insert SmartArt Graphic',
    category: 'Insert',
    keywords: ['smartart', 'diagram', 'process', 'hierarchy', 'cycle'],
  },
  {
    id: 'open-equation-modal',
    label: 'Insert Equation & CBSE Formula Builder (π)',
    category: 'Insert / References',
    keywords: ['equation', 'math', 'formula', 'fraction', 'sqrt', 'pi', 'sigma'],
  },
  {
    id: 'open-hyperlink-modal',
    label: 'Insert Hyperlink (Ctrl+K)',
    category: 'Insert',
    shortcut: 'Ctrl+K',
    keywords: ['link', 'hyperlink', 'url', 'website', 'email'],
  },
  {
    id: 'open-page-setup',
    label: 'Page Setup (Paper Size, Margins & Gutter)',
    category: 'Layout',
    keywords: ['page setup', 'margins', 'a4', 'legal', 'letter', 'landscape', 'portrait', 'gutter'],
  },
  {
    id: 'open-borders-shading',
    label: 'Page Borders, Box Frame & Shading',
    category: 'Design',
    keywords: ['border', 'frame', 'box', 'shading', 'watermark', 'page color'],
  },
  {
    id: 'insert-update-toc',
    label: 'Insert or Update Table of Contents',
    category: 'References',
    keywords: ['toc', 'table of contents', 'update table', 'headings', 'index'],
  },
  {
    id: 'insert-footnote',
    label: 'Insert Footnote (AB¹)',
    category: 'References',
    keywords: ['footnote', 'endnote', 'citation', 'reference', 'note'],
  },
  {
    id: 'open-edit-individual-docs',
    label: 'Mail Merge: Edit Individual Documents…',
    category: 'Mailings',
    keywords: ['mail merge', 'recipients', 'students', 'batch', 'finish', 'individual'],
  },
  {
    id: 'open-spelling-grammar',
    label: 'Spelling, Grammar & Bilingual Thesaurus',
    category: 'Review',
    shortcut: 'F7',
    keywords: ['spelling', 'grammar', 'proofing', 'thesaurus', 'translate', 'check'],
  },
  {
    id: 'open-word-count',
    label: 'Word Count & Document Statistics',
    category: 'Review',
    keywords: ['word count', 'characters', 'pages', 'paragraphs', 'statistics'],
  },
  {
    id: 'toggle-track-changes',
    label: 'Toggle Track Changes (ON / OFF)',
    category: 'Review',
    keywords: ['track changes', 'revisions', 'markup', 'accept', 'reject', 'review'],
  },
  {
    id: 'open-comments-modal',
    label: 'New Review Comment',
    category: 'Review',
    keywords: ['comment', 'note', 'feedback', 'review'],
  },
  {
    id: 'toggle-navigation-pane',
    label: 'Toggle Left Navigation & Page Thumbnails Pane',
    category: 'View',
    keywords: ['navigation', 'outline', 'thumbnails', 'search', 'pane'],
  },
  {
    id: 'toggle-selection-pane',
    label: 'Toggle Right Selection & Layers Pane',
    category: 'Home / Layout',
    keywords: ['selection pane', 'layers', 'z-order', 'hide', 'lock', 'objects'],
  },
  {
    id: 'open-zoom-dialog',
    label: 'Zoom Dialog (50%–200%, Page Width, 2-Up)',
    category: 'View',
    keywords: ['zoom', 'magnification', 'two pages', 'side by side', '100%'],
  },
  {
    id: 'export-docx',
    label: 'Export Microsoft Word Document (.docx)',
    category: 'File',
    keywords: ['docx', 'word', 'export', 'download', 'save as'],
  },
  {
    id: 'print-vector-pdf',
    label: 'Print Vector PDF Report Card (Ctrl+P)',
    category: 'File',
    shortcut: 'Ctrl+P',
    keywords: ['print', 'pdf', 'vector', 'export'],
  },
];

export function filterWordCommandPalette(query: string): WordCommandPaletteItem[] {
  const q = query.trim().toLowerCase();
  if (!q) return WORD_COMMAND_PALETTE_ITEMS.slice(0, 10);
  return WORD_COMMAND_PALETTE_ITEMS.filter(
    (item) =>
      item.label.toLowerCase().includes(q) ||
      item.category.toLowerCase().includes(q) ||
      item.keywords.some((kw) => kw.toLowerCase().includes(q))
  );
}

// ============================================================================
// 9. Continuous Word / Google Docs Mode Converters
// ============================================================================

export function createDefaultContinuousWordHtml(_schoolName = 'SARASWATI VIDYA ACADEMY'): string {
  void _schoolName;
  return '<p></p>';
}

export function convertReportCardToWordHtml(
  template: {
    schoolHeader: {
      schoolName?: string;
      affiliationLine?: string;
      addressLine?: string;
      emailLine?: string;
      showLogo?: boolean;
      logoUrl?: string;
    };
    titleBlock: {
      reportTitle?: string;
      examHeadingTemplate?: string;
      subtitleText?: string;
    };
    studentTable: {
      fields: {
        rollNoLabel: string;
        rollNoTemplate: string;
        classSectionLabel: string;
        classSectionTemplate: string;
        studentNameLabel: string;
        studentNameTemplate: string;
        fatherNameLabel: string;
        fatherNameTemplate: string;
        motherNameLabel: string;
        motherNameTemplate: string;
        houseLabel: string;
        houseTemplate: string;
        attendanceLabel: string;
        attendanceTemplate: string;
      };
    };
    summaryAndRemarks: {
      remarksLabel?: string;
      remarksValueTemplate?: string;
    };
    page2?: {
      gradingTableTitle?: string;
      leftSignatureTop?: string;
      centerSignatureTop?: string;
      rightSignatureTop?: string;
    };
  },
  subjects: Array<{ name: string; maxMarks: number | string; obtained: number | string; grade: string; remark?: string }> = []
): string {
  const esc = (v?: string) => (v || '').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const f = template.studentTable.fields;
  const parts: string[] = [];

  parts.push(`<h1 style="text-align: center">${esc(template.schoolHeader.schoolName || 'SARASWATI VIDYA ACADEMY')}</h1>`);
  if (template.schoolHeader.affiliationLine) {
    parts.push(`<p style="text-align: center"><strong>${esc(template.schoolHeader.affiliationLine)}</strong></p>`);
  }
  if (template.schoolHeader.addressLine) {
    parts.push(`<p style="text-align: center">${esc(template.schoolHeader.addressLine)}</p>`);
  }
  parts.push(`<h2 style="text-align: center">${esc(template.titleBlock.reportTitle || 'PROGRESS REPORT CARD')} — ${esc(template.titleBlock.examHeadingTemplate || '{{Exam_Heading}}')}</h2>`);

  parts.push(`
    <table>
      <tbody>
        <tr>
          <th><p>${esc(f.studentNameLabel)}</p></th>
          <td><p><strong>${esc(f.studentNameTemplate)}</strong></p></td>
          <th><p>${esc(f.rollNoLabel)}</p></th>
          <td><p>${esc(f.rollNoTemplate)}</p></td>
        </tr>
        <tr>
          <th><p>${esc(f.classSectionLabel)}</p></th>
          <td><p>${esc(f.classSectionTemplate)}</p></td>
          <th><p>${esc(f.houseLabel)}</p></th>
          <td><p>${esc(f.houseTemplate)}</p></td>
        </tr>
        <tr>
          <th><p>${esc(f.fatherNameLabel)}</p></th>
          <td><p>${esc(f.fatherNameTemplate)}</p></td>
          <th><p>${esc(f.motherNameLabel)}</p></th>
          <td><p>${esc(f.motherNameTemplate)}</p></td>
        </tr>
        <tr>
          <th><p>${esc(f.attendanceLabel)}</p></th>
          <td colspan="3"><p>${esc(f.attendanceTemplate)}</p></td>
        </tr>
      </tbody>
    </table>
  `);

  const subjectRows =
    subjects.length > 0
      ? subjects
      : [
          { name: 'English', maxMarks: 100, obtained: '—', grade: '—', remark: '' },
          { name: 'Hindi / Marathi', maxMarks: 100, obtained: '—', grade: '—', remark: '' },
          { name: 'Mathematics', maxMarks: 100, obtained: '—', grade: '—', remark: '' },
          { name: 'Science / EVS', maxMarks: 100, obtained: '—', grade: '—', remark: '' },
          { name: 'Social Science', maxMarks: 100, obtained: '—', grade: '—', remark: '' },
        ];

  const rowsHtml = subjectRows
    .map(
      (s, idx) => `
      <tr>
        <td><p>${idx + 1}</p></td>
        <td><p><strong>${esc(s.name)}</strong></p></td>
        <td><p>${esc(String(s.maxMarks))}</p></td>
        <td><p>${esc(String(s.obtained))}</p></td>
        <td><p>${esc(s.grade)}</p></td>
        <td><p>${esc(s.remark || '')}</p></td>
      </tr>`
    )
    .join('');

  parts.push(`
    <table>
      <tbody>
        <tr>
          <th><p>S.No.</p></th>
          <th><p>Subject</p></th>
          <th><p>Max Marks</p></th>
          <th><p>Marks Obtained</p></th>
          <th><p>Grade</p></th>
          <th><p>Remarks</p></th>
        </tr>
        ${rowsHtml}
        <tr>
          <th colspan="2"><p>Grand Total &amp; Percentage</p></th>
          <td colspan="2"><p><strong>{{Total_Marks}}</strong> · <strong>{{Percentage}}%</strong></p></td>
          <td><p><strong>{{Grade}}</strong></p></td>
          <td style="white-space: nowrap"><p>{{Result_Status}}</p></td>
        </tr>
      </tbody>
    </table>
  `);

  const cleanRemarksLabel = (
    template.summaryAndRemarks.remarksLabel || 'Class Teacher Remarks'
  ).replace(/:+\s*$/, '');
  parts.push(
    `<p><strong>${esc(cleanRemarksLabel)}:</strong> ${esc(
      template.summaryAndRemarks.remarksValueTemplate || '{{Class_Teacher_Remarks}}'
    )}</p>`
  );

  parts.push(`
    <table>
      <tbody>
        <tr>
          <td><p style="text-align: center"><br/><strong>${esc(template.page2?.leftSignatureTop || 'Class Teacher')}</strong></p></td>
          <td><p style="text-align: center"><br/><strong>${esc(template.page2?.centerSignatureTop || 'Parent / Guardian')}</strong></p></td>
          <td><p style="text-align: center"><br/><strong>${esc(template.page2?.rightSignatureTop || 'Principal')}</strong></p></td>
        </tr>
      </tbody>
    </table>
  `);

  return parts.join('\n');
}



