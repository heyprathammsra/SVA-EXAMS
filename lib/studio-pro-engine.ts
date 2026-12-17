/**
 * Studio Pro Engine — Pure TypeScript helpers for Full MS Word Processor & Canva Pro Studio.
 * Covers:
 *  - XSS-safe TipTap/ProseMirror rich HTML sanitization + live {{Token}} resolution in HTML
 *  - Canva Gradients, Text Effects (shadow, lift, hollow, neon, gradient, curved SVG), 25+ Vector Shapes/Icons/Stickers, and Photo Masks/Crop
 *  - Advanced MS Word Table geometry: 2D cell-range selection, Merge/Split cells (rowSpan/colSpan), Diagonal Split headers, Per-Edge Borders & vAlign
 *  - Pro Canvas controls: Multi-select, Group/Ungroup, Align/Distribute, Smart Magnetic Alignment Snap Lines (mm)
 *  - Multi-page document layout (Page 1..N, columns 1/2/3, decorative page borders)
 */

import type {
  WordCustomElementBlock,
  WordPageMargins,
  WordPageOrientation,
  WordPaperSize,
} from './report-card-template';
import { getPaperDimensionsMm } from './report-card-template';

// ---------------------------------------------------------------------------
// 1. Extended Pro Types (fully optional on WordCustomElementBlock / Template)
// ---------------------------------------------------------------------------

export type WordRibbonTabId =
  | 'home'
  | 'insert'
  | 'draw'
  | 'design'
  | 'layout'
  | 'references'
  | 'mailings'
  | 'review'
  | 'view'
  | 'help'
  | 'table-design'
  | 'table'
  | 'picture'
  | 'shape'
  | 'header-footer';

export type WordViewMode =
  | 'print-layout'
  | 'read-mode'
  | 'web-layout'
  | 'outline'
  | 'draft';

export type WordDrawTool =
  | 'select'
  | 'pen'
  | 'correction-pen'
  | 'highlighter'
  | 'eraser';

export interface WordInkStroke {
  id: string;
  tool: 'pen' | 'correction-pen' | 'highlighter';
  color: string;
  widthPx: number;
  opacity?: number;
  points: Array<[number, number]>;
  pageNumber: number;
}

export interface WordDocumentComment {
  id: string;
  author: string;
  createdAt: string;
  text: string;
  targetLabel: string;
  resolved?: boolean;
}

export interface WordTrackedRevision {
  id: string;
  type: 'insert' | 'delete' | 'format';
  author: string;
  timestamp: string;
  summary: string;
  targetSection: string;
  status: 'pending' | 'accepted' | 'rejected';
}

export interface WordFootnoteEntry {
  id: string;
  number: number;
  markerNumber?: number;
  text: string;
  pageNumber: number;
  kind?: 'footnote' | 'endnote';
}

export type CanvaTextEffectId =
  | 'none'
  | 'shadow'
  | 'lift'
  | 'hollow'
  | 'neon'
  | 'gradient'
  | 'splice';

export type CanvaPhotoMaskId =
  | 'none'
  | 'circle'
  | 'rounded'
  | 'arch'
  | 'shield'
  | 'hexagon'
  | 'star';

export type CanvaVectorGraphicId =
  | 'star-5'
  | 'ribbon-award'
  | 'trophy'
  | 'graduation-cap'
  | 'laurel-wreath'
  | 'shield-crest'
  | 'seal-burst'
  | 'arrow-right'
  | 'arrow-banner'
  | 'callout-bubble'
  | 'diamond'
  | 'hexagon'
  | 'octagon'
  | 'heart'
  | 'book-open'
  | 'medal-gold'
  | 'crown'
  | 'check-badge'
  | 'sparkle-star'
  | 'divider-ornate'
  | 'corner-flourish'
  | 'frame-certificate'
  | 'banner-folded'
  | 'pennant-house'
  | 'globe-academic';

export interface CanvaImageCropSettings {
  zoom?: number; // 1.0 - 3.0
  offsetX?: number; // -50 to 50 (%)
  offsetY?: number; // -50 to 50 (%)
  brightness?: number; // 50 - 150 (%)
  contrast?: number; // 50 - 150 (%)
  grayscale?: boolean;
  sepia?: number; // 0 - 100 (%)
  saturate?: number; // 0 - 200 (%)
}

export interface WordTableBorderEdge {
  style: 'none' | 'solid' | 'dashed' | 'double';
  widthPx: number;
  color: string;
}

export interface WordAdvancedTableCellMeta {
  richHtml?: string;
  rowSpan?: number;
  colSpan?: number;
  mergedInto?: string; // "r:c" anchor cell key when covered by a merge
  diagonalSplit?: {
    topRightLabel: string;
    bottomLeftLabel: string;
    lineColor?: string;
  };
  vAlign?: 'top' | 'middle' | 'bottom';
  borders?: {
    top?: WordTableBorderEdge;
    right?: WordTableBorderEdge;
    bottom?: WordTableBorderEdge;
    left?: WordTableBorderEdge;
  };
}

export interface StudioCustomPageConfig {
  id: string;
  pageNumber: number; // 1, 2, 3...
  label: string;
  backgroundColor?: string;
  backgroundGradient?: string;
  columnsCount?: 1 | 2 | 3;
  pageBorderPreset?:
    | 'inherit'
    | 'none'
    | 'classic-double'
    | 'certificate-gold'
    | 'royal-corner'
    | 'modern-minimal';
  pageBorderColor?: string;
  runningHeaderHtml?: string;
  runningFooterHtml?: string;
}

export interface TableCellRangeSelection {
  blockId: string;
  startRow: number;
  startCol: number;
  endRow: number;
  endCol: number;
}

export interface MagneticSnapGuide {
  axis: 'x' | 'y';
  positionMm: number;
  label?: string;
  startMm: number;
  endMm: number;
}

export interface StudioProBlockExtras {
  richHtml?: string;
  richTitleHtml?: string;
  backgroundGradient?: string;
  textEffect?: CanvaTextEffectId;
  textEffectColor?: string;
  curveAngleDeg?: number; // -180..180 for arched/curved SVG text
  vectorGraphicId?: CanvaVectorGraphicId;
  imageMask?: CanvaPhotoMaskId;
  imageCrop?: CanvaImageCropSettings;
  groupId?: string;
  pageNumber?: number; // 1..N (extends legacy page: 1 | 2)
  columnsCount?: 1 | 2 | 3;
  tableCellMeta?: Record<string, WordAdvancedTableCellMeta>;
  tableColumnWidthsPct?: number[];
  tabStopsMm?: number[];
  wordShapePreset?: Word24ShapePresetId;
  chartConfig?: WordChartConfig;
  smartArtConfig?: WordSmartArtConfig;
  dropCap?: 'none' | 'dropped' | 'margin';
}

export type StudioProBlock = WordCustomElementBlock & StudioProBlockExtras;

// ---------------------------------------------------------------------------
// 2. Curated Canva Gradients, Photo Masks & 25 Vector Graphics Catalog
// ---------------------------------------------------------------------------

export interface CanvaGradientPreset {
  id: string;
  name: string;
  css: string;
  textColor: string;
}

export const CANVA_GRADIENT_PRESETS: CanvaGradientPreset[] = [
  {
    id: 'royal-navy',
    name: 'Royal Academic',
    css: 'linear-gradient(135deg, #0F172A 0%, #1E3A8A 55%, #2563EB 100%)',
    textColor: '#FFFFFF',
  },
  {
    id: 'imperial-gold',
    name: 'Imperial Gold',
    css: 'linear-gradient(135deg, #FEF3C7 0%, #FDE68A 50%, #F59E0B 100%)',
    textColor: '#78350F',
  },
  {
    id: 'emerald-honors',
    name: 'Emerald Honors',
    css: 'linear-gradient(135deg, #064E3B 0%, #059669 60%, #34D399 100%)',
    textColor: '#FFFFFF',
  },
  {
    id: 'crimson-crest',
    name: 'Crimson Crest',
    css: 'linear-gradient(135deg, #7F1D1D 0%, #B91C1C 55%, #EF4444 100%)',
    textColor: '#FFFFFF',
  },
  {
    id: 'soft-parchment',
    name: 'Warm Parchment',
    css: 'linear-gradient(180deg, #FFFDF7 0%, #FEF3C7 100%)',
    textColor: '#1E293B',
  },
  {
    id: 'sky-glass',
    name: 'Sky Mist',
    css: 'linear-gradient(135deg, #EFF6FF 0%, #DBEAFE 50%, #E0E7FF 100%)',
    textColor: '#1E3A8A',
  },
  {
    id: 'sunset-merit',
    name: 'Sunset Merit',
    css: 'linear-gradient(135deg, #EA580C 0%, #DB2777 100%)',
    textColor: '#FFFFFF',
  },
  {
    id: 'slate-graphite',
    name: 'Slate Graphite',
    css: 'linear-gradient(135deg, #1E293B 0%, #475569 100%)',
    textColor: '#FFFFFF',
  },
];

export const CANVA_PHOTO_MASKS: Array<{
  id: CanvaPhotoMaskId;
  label: string;
  clipPath: string;
  borderRadius?: string;
}> = [
  { id: 'none', label: 'Rectangle', clipPath: 'none', borderRadius: '0px' },
  { id: 'rounded', label: 'Rounded Card', clipPath: 'none', borderRadius: '14px' },
  { id: 'circle', label: 'Circle Portrait', clipPath: 'circle(50% at 50% 50%)', borderRadius: '9999px' },
  {
    id: 'arch',
    label: 'Classic Arch',
    clipPath: 'inset(0 round 999px 999px 8px 8px)',
    borderRadius: '999px 999px 8px 8px',
  },
  {
    id: 'shield',
    label: 'Academic Shield',
    clipPath: 'polygon(50% 0%, 96% 14%, 92% 62%, 50% 100%, 8% 62%, 4% 14%)',
  },
  {
    id: 'hexagon',
    label: 'Hexagon Badge',
    clipPath: 'polygon(25% 4%, 75% 4%, 98% 50%, 75% 96%, 25% 96%, 2% 50%)',
  },
  {
    id: 'star',
    label: 'Star Merit',
    clipPath:
      'polygon(50% 2%, 61% 35%, 96% 35%, 68% 57%, 79% 91%, 50% 70%, 21% 91%, 32% 57%, 4% 35%, 39% 35%)',
  },
];

export function getPhotoMaskCss(mask?: CanvaPhotoMaskId): {
  clipPath?: string;
  borderRadius?: string;
} {
  const found = CANVA_PHOTO_MASKS.find((m) => m.id === mask);
  if (!found || found.id === 'none') return {};
  return {
    ...(found.clipPath !== 'none' ? { clipPath: found.clipPath } : {}),
    ...(found.borderRadius ? { borderRadius: found.borderRadius } : {}),
  };
}

export interface CanvaVectorGraphicMeta {
  id: CanvaVectorGraphicId;
  label: string;
  category: 'academic' | 'shapes' | 'ribbons' | 'ornaments';
  defaultFill: string;
  defaultStroke: string;
  viewBox: string;
  svgBody: string;
}

export const CANVA_VECTOR_GRAPHICS: CanvaVectorGraphicMeta[] = [
  {
    id: 'trophy',
    label: 'Merit Trophy',
    category: 'academic',
    defaultFill: '#F59E0B',
    defaultStroke: '#92400E',
    viewBox: '0 0 64 64',
    svgBody:
      '<path d="M18 10h28v16c0 9-6 16-14 16s-14-7-14-16V10z" fill="currentColor" stroke="var(--v-stroke)" stroke-width="2.5"/><path d="M18 15H10c0 9 3 14 8 15M46 15h8c0 9-3 14-8 15" fill="none" stroke="var(--v-stroke)" stroke-width="2.5" stroke-linecap="round"/><path d="M32 42v10M22 54h20l-2-4H24l-2 4z" fill="currentColor" stroke="var(--v-stroke)" stroke-width="2.5"/>',
  },
  {
    id: 'graduation-cap',
    label: 'Scholar Cap',
    category: 'academic',
    defaultFill: '#1E3A8A',
    defaultStroke: '#0F172A',
    viewBox: '0 0 64 64',
    svgBody:
      '<polygon points="32,12 60,25 32,38 4,25" fill="currentColor" stroke="var(--v-stroke)" stroke-width="2.5"/><path d="M16 31v13c0 4 7 8 16 8s16-4 16-8V31" fill="currentColor" fill-opacity="0.85" stroke="var(--v-stroke)" stroke-width="2.5"/><path d="M54 28v14" stroke="#F59E0B" stroke-width="3" stroke-linecap="round"/><circle cx="54" cy="44" r="3" fill="#F59E0B"/>',
  },
  {
    id: 'medal-gold',
    label: 'Gold Medal',
    category: 'academic',
    defaultFill: '#FBBF24',
    defaultStroke: '#B45309',
    viewBox: '0 0 64 64',
    svgBody:
      '<polygon points="20,6 28,28 20,28 12,6" fill="#1D4ED8"/><polygon points="44,6 36,28 44,28 52,6" fill="#DC2626"/><circle cx="32" cy="40" r="16" fill="currentColor" stroke="var(--v-stroke)" stroke-width="3"/><polygon points="32,30 35,37 42,37 36,41 38,48 32,44 26,48 28,41 22,37 29,37" fill="#FFFBEB"/>',
  },
  {
    id: 'laurel-wreath',
    label: 'Laurel Wreath',
    category: 'academic',
    defaultFill: '#D97706',
    defaultStroke: '#92400E',
    viewBox: '0 0 64 64',
    svgBody:
      '<path d="M20 50C10 40 10 22 22 12M44 50C54 40 54 22 42 12" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"/><ellipse cx="14" cy="36" rx="5" ry="2.5" transform="rotate(-35 14 36)" fill="currentColor"/><ellipse cx="13" cy="26" rx="5" ry="2.5" transform="rotate(-15 13 26)" fill="currentColor"/><ellipse cx="18" cy="17" rx="5" ry="2.5" transform="rotate(20 18 17)" fill="currentColor"/><ellipse cx="50" cy="36" rx="5" ry="2.5" transform="rotate(35 50 36)" fill="currentColor"/><ellipse cx="51" cy="26" rx="5" ry="2.5" transform="rotate(15 51 26)" fill="currentColor"/><ellipse cx="46" cy="17" rx="5" ry="2.5" transform="rotate(-20 46 17)" fill="currentColor"/><polygon points="32,20 35,28 43,28 36,33 39,41 32,36 25,41 28,33 21,28 29,28" fill="currentColor"/>',
  },
  {
    id: 'shield-crest',
    label: 'School Shield',
    category: 'academic',
    defaultFill: '#1E3A8A',
    defaultStroke: '#F59E0B',
    viewBox: '0 0 64 64',
    svgBody:
      '<path d="M32 6L54 14v18c0 14-10 22-22 26C20 54 10 46 10 32V14L32 6z" fill="currentColor" stroke="var(--v-stroke)" stroke-width="3"/><path d="M32 12v40M14 26h36" stroke="var(--v-stroke)" stroke-width="2" stroke-opacity="0.7"/>',
  },
  {
    id: 'book-open',
    label: 'Open Book',
    category: 'academic',
    defaultFill: '#EFF6FF',
    defaultStroke: '#1D4ED8',
    viewBox: '0 0 64 64',
    svgBody:
      '<path d="M8 16c8-3 17-3 24 2 7-5 16-5 24-2v34c-8-3-17-3-24 2-7-5-16-5-24-2V16z" fill="currentColor" stroke="var(--v-stroke)" stroke-width="2.5"/><path d="M32 18v34" stroke="var(--v-stroke)" stroke-width="2.5"/>',
  },
  {
    id: 'crown',
    label: 'Topper Crown',
    category: 'academic',
    defaultFill: '#F59E0B',
    defaultStroke: '#78350F',
    viewBox: '0 0 64 64',
    svgBody:
      '<polygon points="8,48 12,20 24,34 32,14 40,34 52,20 56,48" fill="currentColor" stroke="var(--v-stroke)" stroke-width="2.5" stroke-linejoin="round"/><rect x="10" y="48" width="44" height="6" rx="2" fill="currentColor" stroke="var(--v-stroke)" stroke-width="2.5"/>',
  },
  {
    id: 'check-badge',
    label: 'Verified Seal',
    category: 'academic',
    defaultFill: '#059669',
    defaultStroke: '#064E3B',
    viewBox: '0 0 64 64',
    svgBody:
      '<circle cx="32" cy="32" r="24" fill="currentColor" stroke="var(--v-stroke)" stroke-width="2.5" stroke-dasharray="6 3"/><circle cx="32" cy="32" r="18" fill="currentColor"/><path d="M22 32l7 7 14-14" fill="none" stroke="#FFFFFF" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>',
  },
  {
    id: 'globe-academic',
    label: 'Global Education',
    category: 'academic',
    defaultFill: '#DBEAFE',
    defaultStroke: '#1D4ED8',
    viewBox: '0 0 64 64',
    svgBody:
      '<circle cx="32" cy="32" r="22" fill="currentColor" stroke="var(--v-stroke)" stroke-width="2.5"/><ellipse cx="32" cy="32" rx="10" ry="22" fill="none" stroke="var(--v-stroke)" stroke-width="2"/><path d="M10 32h44M14 21h36M14 43h36" stroke="var(--v-stroke)" stroke-width="2"/>',
  },
  {
    id: 'pennant-house',
    label: 'House Pennant',
    category: 'academic',
    defaultFill: '#DC2626',
    defaultStroke: '#7F1D1D',
    viewBox: '0 0 64 64',
    svgBody:
      '<path d="M12 8v48" stroke="#334155" stroke-width="3.5" stroke-linecap="round"/><polygon points="14,10 56,22 14,34" fill="currentColor" stroke="var(--v-stroke)" stroke-width="2"/>',
  },
  {
    id: 'star-5',
    label: '5-Point Star',
    category: 'shapes',
    defaultFill: '#F59E0B',
    defaultStroke: '#B45309',
    viewBox: '0 0 64 64',
    svgBody:
      '<polygon points="32,6 39,23 58,24 43,36 48,54 32,44 16,54 21,36 6,24 25,23" fill="currentColor" stroke="var(--v-stroke)" stroke-width="2.5" stroke-linejoin="round"/>',
  },
  {
    id: 'seal-burst',
    label: 'Starburst Seal',
    category: 'shapes',
    defaultFill: '#1D4ED8',
    defaultStroke: '#1E3A8A',
    viewBox: '0 0 64 64',
    svgBody:
      '<polygon points="32,4 38,14 49,9 49,21 60,24 54,34 60,44 49,47 49,59 38,54 32,62 26,54 15,59 15,47 4,44 10,34 4,24 15,21 15,9 26,14" fill="currentColor" stroke="var(--v-stroke)" stroke-width="2"/>',
  },
  {
    id: 'diamond',
    label: 'Diamond',
    category: 'shapes',
    defaultFill: '#DBEAFE',
    defaultStroke: '#1D4ED8',
    viewBox: '0 0 64 64',
    svgBody:
      '<polygon points="32,6 58,32 32,58 6,32" fill="currentColor" stroke="var(--v-stroke)" stroke-width="2.5"/>',
  },
  {
    id: 'hexagon',
    label: 'Hexagon',
    category: 'shapes',
    defaultFill: '#ECFDF5',
    defaultStroke: '#059669',
    viewBox: '0 0 64 64',
    svgBody:
      '<polygon points="18,8 46,8 60,32 46,56 18,56 4,32" fill="currentColor" stroke="var(--v-stroke)" stroke-width="2.5"/>',
  },
  {
    id: 'octagon',
    label: 'Octagon Badge',
    category: 'shapes',
    defaultFill: '#FEF3C7',
    defaultStroke: '#D97706',
    viewBox: '0 0 64 64',
    svgBody:
      '<polygon points="22,6 42,6 58,22 58,42 42,58 22,58 6,42 6,22" fill="currentColor" stroke="var(--v-stroke)" stroke-width="2.5"/>',
  },
  {
    id: 'arrow-right',
    label: 'Block Arrow',
    category: 'shapes',
    defaultFill: '#2563EB',
    defaultStroke: '#1E3A8A',
    viewBox: '0 0 64 64',
    svgBody:
      '<polygon points="6,22 38,22 38,10 58,32 38,54 38,42 6,42" fill="currentColor" stroke="var(--v-stroke)" stroke-width="2.5" stroke-linejoin="round"/>',
  },
  {
    id: 'callout-bubble',
    label: 'Speech Callout',
    category: 'shapes',
    defaultFill: '#EFF6FF',
    defaultStroke: '#2563EB',
    viewBox: '0 0 64 64',
    svgBody:
      '<path d="M10 12h44a4 4 0 0 1 4 4v26a4 4 0 0 1-4 4H26l-10 10v-10h-6a4 4 0 0 1-4-4V16a4 4 0 0 1 4-4z" fill="currentColor" stroke="var(--v-stroke)" stroke-width="2.5"/>',
  },
  {
    id: 'heart',
    label: 'Heart Merit',
    category: 'shapes',
    defaultFill: '#E11D48',
    defaultStroke: '#881337',
    viewBox: '0 0 64 64',
    svgBody:
      '<path d="M32 54C16 42 8 32 8 22a12 12 0 0 1 24-4 12 12 0 0 1 24 4c0 10-8 20-24 32z" fill="currentColor" stroke="var(--v-stroke)" stroke-width="2.5"/>',
  },
  {
    id: 'sparkle-star',
    label: 'Four-Point Star',
    category: 'shapes',
    defaultFill: '#F59E0B',
    defaultStroke: '#B45309',
    viewBox: '0 0 64 64',
    svgBody:
      '<path d="M32 4C34 22 42 30 60 32C42 34 34 42 32 60C30 42 22 34 4 32C22 30 30 22 32 4z" fill="currentColor" stroke="var(--v-stroke)" stroke-width="2"/>',
  },
  {
    id: 'ribbon-award',
    label: 'Award Rosette',
    category: 'ribbons',
    defaultFill: '#1D4ED8',
    defaultStroke: '#1E3A8A',
    viewBox: '0 0 64 64',
    svgBody:
      '<polygon points="22,38 14,60 25,54 30,60 32,42" fill="#DC2626"/><polygon points="42,38 50,60 39,54 34,60 32,42" fill="#B91C1C"/><circle cx="32" cy="26" r="18" fill="currentColor" stroke="var(--v-stroke)" stroke-width="2.5"/><circle cx="32" cy="26" r="12" fill="none" stroke="#FFFFFF" stroke-width="2" stroke-dasharray="3 2"/>',
  },
  {
    id: 'banner-folded',
    label: 'Folded Ribbon',
    category: 'ribbons',
    defaultFill: '#1E3A8A',
    defaultStroke: '#0F172A',
    viewBox: '0 0 160 44',
    svgBody:
      '<polygon points="4,14 26,14 26,38 4,38 14,26" fill="currentColor" fill-opacity="0.8"/><polygon points="156,14 134,14 134,38 156,38 146,26" fill="currentColor" fill-opacity="0.8"/><rect x="20" y="6" width="120" height="28" rx="3" fill="currentColor" stroke="var(--v-stroke)" stroke-width="2"/>',
  },
  {
    id: 'arrow-banner',
    label: 'Chevron Banner',
    category: 'ribbons',
    defaultFill: '#059669',
    defaultStroke: '#064E3B',
    viewBox: '0 0 160 40',
    svgBody:
      '<polygon points="6,6 142,6 154,20 142,34 6,34 18,20" fill="currentColor" stroke="var(--v-stroke)" stroke-width="2"/>',
  },
  {
    id: 'divider-ornate',
    label: 'Ornate Divider',
    category: 'ornaments',
    defaultFill: '#B45309',
    defaultStroke: '#B45309',
    viewBox: '0 0 200 24',
    svgBody:
      '<line x1="8" y1="12" x2="84" y2="12" stroke="currentColor" stroke-width="2"/><polygon points="100,4 110,12 100,20 90,12" fill="currentColor"/><line x1="116" y1="12" x2="192" y2="12" stroke="currentColor" stroke-width="2"/><circle cx="84" cy="12" r="2.5" fill="currentColor"/><circle cx="116" cy="12" r="2.5" fill="currentColor"/>',
  },
  {
    id: 'corner-flourish',
    label: 'Corner Flourish',
    category: 'ornaments',
    defaultFill: '#92400E',
    defaultStroke: '#92400E',
    viewBox: '0 0 64 64',
    svgBody:
      '<path d="M8 56V14a6 6 0 0 1 6-6h42" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round"/><path d="M16 48V20a4 4 0 0 1 4-4h28" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><circle cx="16" cy="16" r="3" fill="currentColor"/>',
  },
  {
    id: 'frame-certificate',
    label: 'Certificate Frame',
    category: 'ornaments',
    defaultFill: '#FFFDF7',
    defaultStroke: '#B45309',
    viewBox: '0 0 160 100',
    svgBody:
      '<rect x="4" y="4" width="152" height="92" fill="currentColor" stroke="var(--v-stroke)" stroke-width="3"/><rect x="10" y="10" width="140" height="80" fill="none" stroke="var(--v-stroke)" stroke-width="1.5" stroke-dasharray="4 2"/><circle cx="10" cy="10" r="3.5" fill="var(--v-stroke)"/><circle cx="150" cy="10" r="3.5" fill="var(--v-stroke)"/><circle cx="10" cy="90" r="3.5" fill="var(--v-stroke)"/><circle cx="150" cy="90" r="3.5" fill="var(--v-stroke)"/>',
  },
];

// ---------------------------------------------------------------------------
// 3. XSS-Safe Rich HTML Sanitizer & Live {{Token}} HTML Resolver
// ---------------------------------------------------------------------------

/**
 * Safely sanitizes TipTap/ProseMirror rich HTML so no scripts, event handlers,
 * iframes, or javascript: URLs can persist while keeping all MS Word inline formatting.
 */
export function sanitizeRichHtml(rawHtml?: string): string {
  if (!rawHtml || typeof rawHtml !== 'string') return '';
  let clean = rawHtml.slice(0, 250000).replace(/\u0000/g, '');
  const dangerousTagBlock =
    /<\s*(script|style|iframe|object|embed|form|input|button|textarea|meta|link|base|svg|math|template|noscript)\b[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi;
  const dangerousTagOpen =
    /<\s*\/?\s*(script|style|iframe|object|embed|form|input|button|textarea|meta|link|base|svg|math|template|noscript)\b[^>]*\/?\s*>/gi;

  // Multi-pass loop prevents nested tag smuggling such as <scr<script>ipt>
  for (let pass = 0; pass < 5; pass++) {
    const before = clean;
    clean = clean.replace(dangerousTagBlock, '');
    clean = clean.replace(dangerousTagOpen, '');
    // Strip inline event handlers (onclick=, onerror=, onload=, etc.) and srcdoc=
    clean = clean.replace(/\s+(?:on[a-z]+|srcdoc)\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');
    // Neutralize quoted javascript:, vbscript:, data:text/html, or data:image/svg+xml URLs
    clean = clean.replace(
      /(href|src|xlink:href|formaction)\s*=\s*(["'])\s*(?:javascript:|vbscript:|data:\s*(?:text\/html|image\/svg\+xml))[^"']*\2/gi,
      '$1=$2#$2'
    );
    // Neutralize unquoted dangerous URL schemes
    clean = clean.replace(
      /(href|src|xlink:href|formaction)\s*=\s*(?:javascript:|vbscript:|data:\s*(?:text\/html|image\/svg\+xml))[^\s>]*/gi,
      '$1="#"'
    );
    // Strip expression() and dangerous url() schemes in inline styles
    clean = clean.replace(/expression\s*\([^)]*\)/gi, '');
    clean = clean.replace(
      /url\s*\(\s*["']?\s*(?:javascript:|vbscript:|data:\s*(?:text\/html|image\/svg\+xml))[^)]*\)/gi,
      'none'
    );
    if (clean === before) break;
  }

  return clean.trim();
}

/**
 * Convert sanitized HTML back into plain text for fallback/preview/search.
 */
export function stripRichHtmlToPlainText(html?: string): string {
  if (!html) return '';
  return html
    .replace(/<\s*br\s*\/?>/gi, '\n')
    .replace(/<\/\s*(p|div|li|h[1-6]|blockquote)\s*>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function escapeHtmlEntities(val: string): string {
  return val
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Resolves {{Mail_Merge_Tokens}} inside sanitized rich HTML while escaping resolved values
 * so student data never injects markup. Optionally renders Design Mode blue chip pills.
 */
export function resolveMailMergeRichHtml(
  html: string,
  tokenMap: Record<string, string>,
  mode: 'merged' | 'tags' = 'merged'
): string {
  const safe = sanitizeRichHtml(html);
  if (!safe) return '';
  return safe.replace(/\{\{([A-Za-z0-9_]+)\}\}/g, (fullMatch, innerName: string) => {
    if (mode === 'tags') {
      const pretty = escapeHtmlEntities(innerName.replace(/_/g, ' '));
      return `<span data-mail-chip="true" style="display:inline-flex;align-items:center;padding:0 5px;margin:0 1px;border-radius:4px;background:#DBEAFE;color:#1E40AF;border:1px solid #93C5FD;font-size:0.86em;font-weight:700;font-family:ui-monospace,monospace;">${pretty}</span>`;
    }
    const resolved = tokenMap[fullMatch];
    if (resolved !== undefined) {
      return escapeHtmlEntities(resolved);
    }
    return fullMatch;
  });
}

// ---------------------------------------------------------------------------
// 4. Canva Text Effect Style Builder
// ---------------------------------------------------------------------------

export function getCanvaTextEffectStyle(
  effect?: CanvaTextEffectId,
  effectColor?: string,
  baseColor?: string
): Record<string, string | number | undefined> {
  const fxColor = effectColor || '#1D4ED8';
  const textCol = baseColor || '#0F172A';
  if (!effect || effect === 'none') return {};
  if (effect === 'shadow') {
    return { textShadow: `2px 3px 6px ${fxColor}88` };
  }
  if (effect === 'lift') {
    return { textShadow: '0 4px 12px rgba(15, 23, 42, 0.38)' };
  }
  if (effect === 'hollow') {
    return {
      color: 'transparent',
      WebkitTextStroke: `1.4px ${textCol}`,
    };
  }
  if (effect === 'neon') {
    return {
      textShadow: `0 0 6px ${fxColor}, 0 0 14px ${fxColor}AA`,
    };
  }
  if (effect === 'splice') {
    return {
      WebkitTextStroke: `1px ${textCol}`,
      textShadow: `2px 2px 0px ${fxColor}`,
    };
  }
  if (effect === 'gradient') {
    return {
      backgroundImage: `linear-gradient(90deg, ${textCol}, ${fxColor})`,
      WebkitBackgroundClip: 'text',
      backgroundClip: 'text',
      color: 'transparent',
    };
  }
  return {};
}

// ---------------------------------------------------------------------------
// 5. Advanced MS Word Table Engine (Merge, Split, Diagonal Header, Borders)
// ---------------------------------------------------------------------------

export function normalizeCellRange(range: TableCellRangeSelection): {
  minRow: number;
  maxRow: number;
  minCol: number;
  maxCol: number;
} {
  return {
    minRow: Math.min(range.startRow, range.endRow),
    maxRow: Math.max(range.startRow, range.endRow),
    minCol: Math.min(range.startCol, range.endCol),
    maxCol: Math.max(range.startCol, range.endCol),
  };
}

/**
 * Merge a rectangular range of cells (rowSpan / colSpan) inside a custom table block.
 * Combines non-empty text into the top-left anchor cell and marks covered cells with `mergedInto`.
 */
export function mergeTableCellRange(
  block: StudioProBlock,
  range: TableCellRangeSelection
): StudioProBlock {
  const rows = block.tableRows || [];
  if (rows.length === 0) return block;
  const { minRow, maxRow, minCol, maxCol } = normalizeCellRange(range);
  if (minRow === maxRow && minCol === maxCol) return block;
  if (minRow < 0 || maxRow >= rows.length) return block;
  const colCount = rows[0]?.cells.length || 0;
  if (minCol < 0 || maxCol >= colCount) return block;

  const anchorKey = `${minRow}:${minCol}`;
  const nextMeta: Record<string, WordAdvancedTableCellMeta> = {
    ...(block.tableCellMeta || {}),
  };

  // Collect text from merged cells so content isn't silently lost
  const mergedTexts: string[] = [];
  const nextRows = rows.map((row, rIdx) => ({
    ...row,
    cells: row.cells.map((cell, cIdx) => {
      if (rIdx >= minRow && rIdx <= maxRow && cIdx >= minCol && cIdx <= maxCol) {
        const trimmed = (cell || '').trim();
        if (trimmed && !mergedTexts.includes(trimmed)) {
          mergedTexts.push(trimmed);
        }
        return rIdx === minRow && cIdx === minCol ? cell : '';
      }
      return cell;
    }),
  }));

  // Clear any prior merges intersecting this range and set new anchor + mergedInto pointers
  for (let r = minRow; r <= maxRow; r++) {
    for (let c = minCol; c <= maxCol; c++) {
      const key = `${r}:${c}`;
      if (r === minRow && c === minCol) {
        nextMeta[key] = {
          ...(nextMeta[key] || {}),
          rowSpan: maxRow - minRow + 1,
          colSpan: maxCol - minCol + 1,
          mergedInto: undefined,
        };
      } else {
        nextMeta[key] = {
          ...(nextMeta[key] || {}),
          rowSpan: undefined,
          colSpan: undefined,
          mergedInto: anchorKey,
          richHtml: undefined,
        };
      }
    }
  }

  nextRows[minRow].cells[minCol] = mergedTexts.join(' ');
  return {
    ...block,
    tableRows: nextRows,
    tableCellMeta: nextMeta,
  };
}

/**
 * Unmerge / split a merged anchor cell back into individual 1x1 cells.
 */
export function splitTableCell(
  block: StudioProBlock,
  rowIdx: number,
  colIdx: number
): StudioProBlock {
  const anchorKey = `${rowIdx}:${colIdx}`;
  const existingMeta = block.tableCellMeta || {};
  const anchor = existingMeta[anchorKey];
  if (!anchor || ((anchor.rowSpan || 1) <= 1 && (anchor.colSpan || 1) <= 1)) {
    return block;
  }

  const nextMeta: Record<string, WordAdvancedTableCellMeta> = { ...existingMeta };
  nextMeta[anchorKey] = {
    ...anchor,
    rowSpan: 1,
    colSpan: 1,
    mergedInto: undefined,
  };

  for (const [key, meta] of Object.entries(nextMeta)) {
    if (meta.mergedInto === anchorKey) {
      nextMeta[key] = {
        ...meta,
        mergedInto: undefined,
        rowSpan: 1,
        colSpan: 1,
      };
    }
  }

  return {
    ...block,
    tableCellMeta: nextMeta,
  };
}

/**
 * Toggle or configure an MS Word Diagonal Split Header cell (e.g., "Subject \ Term").
 */
export function toggleTableCellDiagonalSplit(
  block: StudioProBlock,
  rowIdx: number,
  colIdx: number,
  labels?: { topRightLabel: string; bottomLeftLabel: string; lineColor?: string }
): StudioProBlock {
  const key = `${rowIdx}:${colIdx}`;
  const existingMeta = block.tableCellMeta || {};
  const current = existingMeta[key] || {};
  const nextDiagonal = labels
    ? labels
    : current.diagonalSplit
    ? undefined
    : {
        topRightLabel: 'TERM / MARKS',
        bottomLeftLabel: 'SUBJECT',
        lineColor: '#334155',
      };

  return {
    ...block,
    tableCellMeta: {
      ...existingMeta,
      [key]: {
        ...current,
        diagonalSplit: nextDiagonal,
      },
    },
  };
}

/**
 * Apply MS Word border preset (all, outside, inside, top, bottom, left, right, none)
 * to a rectangular range of cells.
 */
export function applyTableRangeBorders(
  block: StudioProBlock,
  range: TableCellRangeSelection,
  preset: 'all' | 'outside' | 'inside' | 'top' | 'bottom' | 'left' | 'right' | 'none',
  edge: WordTableBorderEdge
): StudioProBlock {
  const { minRow, maxRow, minCol, maxCol } = normalizeCellRange(range);
  const nextMeta: Record<string, WordAdvancedTableCellMeta> = {
    ...(block.tableCellMeta || {}),
  };
  const noneEdge: WordTableBorderEdge = { style: 'none', widthPx: 0, color: 'transparent' };

  for (let r = minRow; r <= maxRow; r++) {
    for (let c = minCol; c <= maxCol; c++) {
      const key = `${r}:${c}`;
      const prev = nextMeta[key] || {};
      const prevBorders = prev.borders || {};
      const nextBorders = { ...prevBorders };

      if (preset === 'all') {
        nextBorders.top = edge;
        nextBorders.right = edge;
        nextBorders.bottom = edge;
        nextBorders.left = edge;
      } else if (preset === 'none') {
        nextBorders.top = noneEdge;
        nextBorders.right = noneEdge;
        nextBorders.bottom = noneEdge;
        nextBorders.left = noneEdge;
      } else if (preset === 'outside') {
        if (r === minRow) nextBorders.top = edge;
        if (r === maxRow) nextBorders.bottom = edge;
        if (c === minCol) nextBorders.left = edge;
        if (c === maxCol) nextBorders.right = edge;
      } else if (preset === 'inside') {
        if (r > minRow) nextBorders.top = edge;
        if (r < maxRow) nextBorders.bottom = edge;
        if (c > minCol) nextBorders.left = edge;
        if (c < maxCol) nextBorders.right = edge;
      } else {
        nextBorders[preset] = edge;
      }

      nextMeta[key] = { ...prev, borders: nextBorders };
    }
  }

  return {
    ...block,
    tableCellMeta: nextMeta,
  };
}

/**
 * Apply vertical alignment ('top' | 'middle' | 'bottom') to a selected cell range.
 */
export function applyTableRangeVAlign(
  block: StudioProBlock,
  range: TableCellRangeSelection,
  vAlign: 'top' | 'middle' | 'bottom'
): StudioProBlock {
  const { minRow, maxRow, minCol, maxCol } = normalizeCellRange(range);
  const nextMeta: Record<string, WordAdvancedTableCellMeta> = {
    ...(block.tableCellMeta || {}),
  };
  for (let r = minRow; r <= maxRow; r++) {
    for (let c = minCol; c <= maxCol; c++) {
      const key = `${r}:${c}`;
      nextMeta[key] = { ...(nextMeta[key] || {}), vAlign };
    }
  }
  return { ...block, tableCellMeta: nextMeta };
}

// ---------------------------------------------------------------------------
// 6. Pro Canvas Controls: Multi-Select, Grouping, Align/Distribute, Snap Guides
// ---------------------------------------------------------------------------

/**
 * Expand a selection of block IDs to include all sibling members of any touched groupId.
 */
export function expandSelectionWithGroups(
  blocks: StudioProBlock[],
  selectedIds: string[]
): string[] {
  const selectedSet = new Set(selectedIds);
  const touchedGroups = new Set<string>();
  for (const b of blocks) {
    if (selectedSet.has(b.id) && b.groupId) {
      touchedGroups.add(b.groupId);
    }
  }
  if (touchedGroups.size === 0) return Array.from(selectedSet);
  for (const b of blocks) {
    if (b.groupId && touchedGroups.has(b.groupId)) {
      selectedSet.add(b.id);
    }
  }
  return Array.from(selectedSet);
}

/**
 * Group 2+ selected blocks under a shared groupId so they move & act together.
 */
export function groupSelectedBlocks(
  blocks: StudioProBlock[],
  selectedIds: string[],
  customGroupId?: string
): { blocks: StudioProBlock[]; groupId: string | null } {
  const uniqueIds = Array.from(new Set(selectedIds));
  if (uniqueIds.length < 2) return { blocks, groupId: null };
  const groupId = customGroupId || `grp-${Date.now().toString(36)}`;
  const idSet = new Set(uniqueIds);
  return {
    groupId,
    blocks: blocks.map((b) => (idSet.has(b.id) ? { ...b, groupId } : b)),
  };
}

/**
 * Ungroup any blocks matching the selected IDs or their shared groupId(s).
 */
export function ungroupSelectedBlocks(
  blocks: StudioProBlock[],
  selectedIds: string[]
): StudioProBlock[] {
  const expanded = new Set(expandSelectionWithGroups(blocks, selectedIds));
  return blocks.map((b) => (expanded.has(b.id) ? { ...b, groupId: undefined } : b));
}

/**
 * Align or distribute 2+ free-positioned blocks cleanly along X or Y axes.
 */
export function alignOrDistributeBlocks(
  blocks: StudioProBlock[],
  selectedIds: string[],
  action: 'left' | 'center-x' | 'right' | 'top' | 'center-y' | 'bottom' | 'distribute-h' | 'distribute-v',
  pageSetup: {
    paperSize?: WordPaperSize;
    orientation?: WordPageOrientation;
    margins?: WordPageMargins;
  }
): StudioProBlock[] {
  const idSet = new Set(selectedIds);
  const targets = blocks.filter((b) => idSet.has(b.id));
  if (targets.length < 2) return blocks;

  const dims = getPaperDimensionsMm(pageSetup);
  const leftM = pageSetup.margins?.leftMm ?? 12;
  const rightM = pageSetup.margins?.rightMm ?? 12;
  const contentW = Math.max(40, dims.widthMm - leftM - rightM);

  const getBox = (b: StudioProBlock) => {
    const x = b.xMm ?? leftM;
    const y = b.yMm ?? 20;
    const w = (contentW * Math.min(100, Math.max(12, b.widthPercent || 45))) / 100;
    const h = Math.max(12, ((b.minHeightPx || 48) / 96) * 25.4);
    return { id: b.id, x, y, w, h };
  };

  const boxes = targets.map(getBox);
  const updates = new Map<string, { xMm?: number; yMm?: number }>();

  if (action === 'left') {
    const minX = Math.min(...boxes.map((b) => b.x));
    boxes.forEach((b) => updates.set(b.id, { xMm: Number(minX.toFixed(1)) }));
  } else if (action === 'right') {
    const maxRight = Math.max(...boxes.map((b) => b.x + b.w));
    boxes.forEach((b) => updates.set(b.id, { xMm: Number(Math.max(2, maxRight - b.w).toFixed(1)) }));
  } else if (action === 'center-x') {
    const minX = Math.min(...boxes.map((b) => b.x));
    const maxRight = Math.max(...boxes.map((b) => b.x + b.w));
    const midX = (minX + maxRight) / 2;
    boxes.forEach((b) => updates.set(b.id, { xMm: Number(Math.max(2, midX - b.w / 2).toFixed(1)) }));
  } else if (action === 'top') {
    const minY = Math.min(...boxes.map((b) => b.y));
    boxes.forEach((b) => updates.set(b.id, { yMm: Number(minY.toFixed(1)) }));
  } else if (action === 'bottom') {
    const maxBottom = Math.max(...boxes.map((b) => b.y + b.h));
    boxes.forEach((b) => updates.set(b.id, { yMm: Number(Math.max(2, maxBottom - b.h).toFixed(1)) }));
  } else if (action === 'center-y') {
    const minY = Math.min(...boxes.map((b) => b.y));
    const maxBottom = Math.max(...boxes.map((b) => b.y + b.h));
    const midY = (minY + maxBottom) / 2;
    boxes.forEach((b) => updates.set(b.id, { yMm: Number(Math.max(2, midY - b.h / 2).toFixed(1)) }));
  } else if (action === 'distribute-h' && boxes.length >= 3) {
    const sorted = [...boxes].sort((a, b) => a.x - b.x);
    const first = sorted[0];
    const last = sorted[sorted.length - 1];
    const totalSpan = last.x + last.w - first.x;
    const sumW = sorted.reduce((acc, b) => acc + b.w, 0);
    const gap = (totalSpan - sumW) / (sorted.length - 1);
    let cursor = first.x;
    sorted.forEach((b) => {
      updates.set(b.id, { xMm: Number(cursor.toFixed(1)) });
      cursor += b.w + gap;
    });
  } else if (action === 'distribute-v' && boxes.length >= 3) {
    const sorted = [...boxes].sort((a, b) => a.y - b.y);
    const first = sorted[0];
    const last = sorted[sorted.length - 1];
    const totalSpan = last.y + last.h - first.y;
    const sumH = sorted.reduce((acc, b) => acc + b.h, 0);
    const gap = (totalSpan - sumH) / (sorted.length - 1);
    let cursor = first.y;
    sorted.forEach((b) => {
      updates.set(b.id, { yMm: Number(cursor.toFixed(1)) });
      cursor += b.h + gap;
    });
  }

  return blocks.map((b) => {
    const patch = updates.get(b.id);
    if (!patch) return b;
    return {
      ...b,
      layoutMode: 'free',
      xMm: patch.xMm ?? b.xMm,
      yMm: patch.yMm ?? b.yMm,
    };
  });
}

/**
 * Compute Canva-style magnetic snap coordinates & live alignment guide lines when dragging a block.
 */
export function computeMagneticSnap(params: {
  draggingBlockId: string;
  candidateXMm: number;
  candidateYMm: number;
  widthMm: number;
  heightMm: number;
  siblingBlocks: StudioProBlock[];
  pageSetup: {
    paperSize?: WordPaperSize;
    orientation?: WordPageOrientation;
    margins?: WordPageMargins;
  };
  thresholdMm?: number;
}): {
  snappedXMm: number;
  snappedYMm: number;
  guides: MagneticSnapGuide[];
} {
  const {
    draggingBlockId,
    candidateXMm,
    candidateYMm,
    widthMm,
    heightMm,
    siblingBlocks,
    pageSetup,
    thresholdMm = 2.5,
  } = params;

  const dims = getPaperDimensionsMm(pageSetup);
  const leftM = pageSetup.margins?.leftMm ?? 12;
  const rightM = pageSetup.margins?.rightMm ?? 12;
  const topM = pageSetup.margins?.topMm ?? 10;
  const bottomM = pageSetup.margins?.bottomMm ?? 12;
  const contentW = Math.max(40, dims.widthMm - leftM - rightM);

  const pageCenterX = dims.widthMm / 2;
  const pageCenterY = dims.heightMm / 2;

  const xTargets: Array<{ pos: number; label: string }> = [
    { pos: leftM, label: `Margin ${leftM}mm` },
    { pos: pageCenterX, label: 'Page Center' },
    { pos: dims.widthMm - rightM, label: `Right Margin` },
  ];
  const yTargets: Array<{ pos: number; label: string }> = [
    { pos: topM, label: `Top ${topM}mm` },
    { pos: pageCenterY, label: 'Page Middle' },
    { pos: dims.heightMm - bottomM, label: 'Bottom Margin' },
  ];

  for (const sib of siblingBlocks) {
    if (sib.id === draggingBlockId || sib.layoutMode !== 'free') continue;
    const sx = sib.xMm ?? leftM;
    const sy = sib.yMm ?? topM;
    const sw = (contentW * Math.min(100, Math.max(12, sib.widthPercent || 45))) / 100;
    const sh = Math.max(12, ((sib.minHeightPx || 48) / 96) * 25.4);
    xTargets.push({ pos: sx, label: 'Align Left' });
    xTargets.push({ pos: sx + sw / 2, label: 'Align Center' });
    xTargets.push({ pos: sx + sw, label: 'Align Right' });
    yTargets.push({ pos: sy, label: 'Align Top' });
    yTargets.push({ pos: sy + sh / 2, label: 'Align Middle' });
    yTargets.push({ pos: sy + sh, label: 'Align Bottom' });
  }

  let snappedXMm = candidateXMm;
  let snappedYMm = candidateYMm;
  const guides: MagneticSnapGuide[] = [];

  // Check X edges (left, center, right)
  let bestXDelta = thresholdMm + 0.01;
  let bestXGuide: MagneticSnapGuide | null = null;
  for (const t of xTargets) {
    const candidates = [
      { edge: candidateXMm, offset: 0 },
      { edge: candidateXMm + widthMm / 2, offset: widthMm / 2 },
      { edge: candidateXMm + widthMm, offset: widthMm },
    ];
    for (const c of candidates) {
      const delta = Math.abs(c.edge - t.pos);
      if (delta < bestXDelta) {
        bestXDelta = delta;
        snappedXMm = Number((t.pos - c.offset).toFixed(1));
        bestXGuide = {
          axis: 'x',
          positionMm: Number(t.pos.toFixed(1)),
          label: t.label,
          startMm: 0,
          endMm: dims.heightMm,
        };
      }
    }
  }
  if (bestXGuide) guides.push(bestXGuide);

  // Check Y edges (top, middle, bottom)
  let bestYDelta = thresholdMm + 0.01;
  let bestYGuide: MagneticSnapGuide | null = null;
  for (const t of yTargets) {
    const candidates = [
      { edge: candidateYMm, offset: 0 },
      { edge: candidateYMm + heightMm / 2, offset: heightMm / 2 },
      { edge: candidateYMm + heightMm, offset: heightMm },
    ];
    for (const c of candidates) {
      const delta = Math.abs(c.edge - t.pos);
      if (delta < bestYDelta) {
        bestYDelta = delta;
        snappedYMm = Number((t.pos - c.offset).toFixed(1));
        bestYGuide = {
          axis: 'y',
          positionMm: Number(t.pos.toFixed(1)),
          label: t.label,
          startMm: 0,
          endMm: dims.widthMm,
        };
      }
    }
  }
  if (bestYGuide) guides.push(bestYGuide);

  return { snappedXMm, snappedYMm, guides };
}

// ---------------------------------------------------------------------------
// 7. Curved Text & Vector Graphic Block Factories + Multi-Page Helpers
// ---------------------------------------------------------------------------

export function createCurvedTextBlock(options?: {
  pageNumber?: number;
  text?: string;
  curveAngleDeg?: number;
}): StudioProBlock {
  const pageNum = options?.pageNumber || 1;
  return {
    id: `curved-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
    kind: 'text',
    page: pageNum === 2 ? 2 : 1,
    pageNumber: pageNum,
    placement: 'beforeStudentTable',
    title: options?.text || '{{School_Name}}',
    contentTemplate: '',
    fontFamily: "'Playfair Display', Georgia, serif",
    fontSizePx: 24,
    textColor: '#1E3A8A',
    backgroundColor: 'transparent',
    borderStyle: 'none',
    alignment: 'center',
    bold: true,
    curveAngleDeg: options?.curveAngleDeg ?? 48,
    textEffect: 'shadow',
    textEffectColor: '#93C5FD',
    layoutMode: 'free',
    xMm: 25,
    yMm: 18,
    widthPercent: 75,
    minHeightPx: 92,
  };
}

export function createVectorGraphicBlock(
  graphicId: CanvaVectorGraphicId,
  options?: { pageNumber?: number; xMm?: number; yMm?: number }
): StudioProBlock {
  const meta =
    CANVA_VECTOR_GRAPHICS.find((g) => g.id === graphicId) || CANVA_VECTOR_GRAPHICS[0];
  const pageNum = options?.pageNumber || 1;
  const isWide = meta.category === 'ribbons' || meta.id === 'divider-ornate' || meta.id === 'frame-certificate';
  return {
    id: `vec-${graphicId}-${Date.now().toString(36)}`,
    kind: 'shape',
    shapeType: 'rectangle',
    vectorGraphicId: meta.id,
    page: pageNum === 2 ? 2 : 1,
    pageNumber: pageNum,
    placement: 'afterRemarksTable',
    title: meta.category === 'ribbons' ? '{{Exam_Heading}}' : '',
    contentTemplate: '',
    textColor: meta.defaultFill,
    borderColor: meta.defaultStroke,
    backgroundColor: 'transparent',
    borderStyle: 'none',
    alignment: 'center',
    bold: true,
    fontSizePx: 14,
    layoutMode: 'free',
    xMm: options?.xMm ?? (isWide ? 24 : 148),
    yMm: options?.yMm ?? 30,
    widthPercent: isWide ? 72 : 22,
    minHeightPx: meta.id === 'divider-ornate' ? 28 : isWide ? 64 : 76,
  };
}

export function addDocumentPage(
  existingPages: StudioCustomPageConfig[],
  label?: string
): StudioCustomPageConfig[] {
  const nextNumber = existingPages.length + 3;
  return [
    ...existingPages,
    {
      id: `page-${nextNumber}-${Date.now().toString(36)}`,
      pageNumber: nextNumber,
      label: label || `Page ${nextNumber}`,
      backgroundColor: '#FFFFFF',
      columnsCount: 1,
      pageBorderPreset: 'inherit',
    },
  ];
}

export function deleteDocumentPage(
  existingPages: StudioCustomPageConfig[],
  pageNumber: number
): StudioCustomPageConfig[] {
  if (pageNumber < 3) return existingPages;
  return existingPages
    .filter((p) => p.pageNumber !== pageNumber)
    .map((p, idx) => ({
      ...p,
      pageNumber: idx + 3,
      label: p.label.startsWith('Page ') ? `Page ${idx + 3}` : p.label,
    }));
}

/**
 * Duplicates an existing extra page (Page 3+) along with all custom blocks placed on it,
 * renumbering subsequent extra pages cleanly.
 */
export function duplicateDocumentPage(
  existingPages: StudioCustomPageConfig[],
  blocks: StudioProBlock[],
  pageNumber: number
): { extraPages: StudioCustomPageConfig[]; customBlocks: StudioProBlock[]; newPageNumber: number } {
  const sourceIdx = existingPages.findIndex((p) => p.pageNumber === pageNumber);
  if (sourceIdx < 0) {
    return { extraPages: existingPages, customBlocks: blocks, newPageNumber: pageNumber };
  }
  const source = existingPages[sourceIdx];
  const insertAt = sourceIdx + 1;
  const newPageNumber = insertAt + 3;
  const uid = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

  const clonedPage: StudioCustomPageConfig = {
    ...source,
    id: `page-${newPageNumber}-${uid}`,
    pageNumber: newPageNumber,
    label: source.label.startsWith('Page ') ? `Page ${newPageNumber}` : `${source.label} (Copy)`,
  };

  const nextExtraPages = [
    ...existingPages.slice(0, insertAt),
    clonedPage,
    ...existingPages.slice(insertAt),
  ].map((p, idx) => ({
    ...p,
    pageNumber: idx + 3,
    label: p.label.startsWith('Page ') ? `Page ${idx + 3}` : p.label,
  }));

  // Shift blocks on pages > pageNumber down by +1, and clone blocks on pageNumber onto newPageNumber
  const shiftedBlocks = blocks.map((b) => {
    const pNum = b.pageNumber ?? b.page;
    if (pNum > pageNumber) {
      return { ...b, pageNumber: pNum + 1 };
    }
    return b;
  });

  const clonedBlocks = blocks
    .filter((b) => (b.pageNumber ?? b.page) === pageNumber)
    .map((b, idx) => ({
      ...b,
      id: `${b.id}-dup-${uid}-${idx}`,
      pageNumber: newPageNumber,
      groupId: b.groupId ? `${b.groupId}-dup-${uid}` : undefined,
    }));

  return {
    extraPages: nextExtraPages,
    customBlocks: [...shiftedBlocks, ...clonedBlocks],
    newPageNumber,
  };
}

/**
 * Reorders an extra page (Page 3+) up or down and keeps custom block page assignments synchronized.
 */
export function reorderDocumentPage(
  existingPages: StudioCustomPageConfig[],
  blocks: StudioProBlock[],
  pageNumber: number,
  direction: 'up' | 'down'
): { extraPages: StudioCustomPageConfig[]; customBlocks: StudioProBlock[] } {
  const idx = existingPages.findIndex((p) => p.pageNumber === pageNumber);
  if (idx < 0) return { extraPages: existingPages, customBlocks: blocks };
  const targetIdx = direction === 'up' ? idx - 1 : idx + 1;
  if (targetIdx < 0 || targetIdx >= existingPages.length) {
    return { extraPages: existingPages, customBlocks: blocks };
  }

  const targetPageNumber = existingPages[targetIdx].pageNumber;
  const swapped = [...existingPages];
  [swapped[idx], swapped[targetIdx]] = [swapped[targetIdx], swapped[idx]];

  const nextExtraPages = swapped.map((p, i) => ({
    ...p,
    pageNumber: i + 3,
    label: p.label.startsWith('Page ') ? `Page ${i + 3}` : p.label,
  }));

  const nextBlocks = blocks.map((b) => {
    const pNum = b.pageNumber ?? b.page;
    if (pNum === pageNumber) return { ...b, pageNumber: targetPageNumber };
    if (pNum === targetPageNumber) return { ...b, pageNumber };
    return b;
  });

  return { extraPages: nextExtraPages, customBlocks: nextBlocks };
}

/**
 * Returns IDs of all custom blocks on `targetPage` whose bounding box intersects
 * the given millimeter marquee selection rectangle, auto-expanded with sibling group members.
 */
export function findBlocksIntersectingMarquee(
  blocks: StudioProBlock[],
  marqueeMm: { x1: number; y1: number; x2: number; y2: number },
  pageSetup: {
    paperSize?: WordPaperSize;
    orientation?: WordPageOrientation;
    margins?: WordPageMargins;
  },
  targetPage = 1
): string[] {
  const minX = Math.min(marqueeMm.x1, marqueeMm.x2);
  const maxX = Math.max(marqueeMm.x1, marqueeMm.x2);
  const minY = Math.min(marqueeMm.y1, marqueeMm.y2);
  const maxY = Math.max(marqueeMm.y1, marqueeMm.y2);
  if (maxX - minX < 2 && maxY - minY < 2) return [];

  const dims = getPaperDimensionsMm(pageSetup);
  const leftM = pageSetup.margins?.leftMm ?? 12;
  const rightM = pageSetup.margins?.rightMm ?? 12;
  const contentW = Math.max(40, dims.widthMm - leftM - rightM);

  const hitIds: string[] = [];
  for (const b of blocks) {
    if ((b.pageNumber ?? b.page) !== targetPage) continue;
    if (b.layoutMode !== 'free') continue;
    const bx = b.xMm ?? leftM;
    const by = b.yMm ?? 20;
    const bw = (contentW * Math.min(100, Math.max(12, b.widthPercent || 45))) / 100;
    const bh = Math.max(12, ((b.minHeightPx || 48) / 96) * 25.4);

    const overlapsX = bx <= maxX && bx + bw >= minX;
    const overlapsY = by <= maxY && by + bh >= minY;
    if (overlapsX && overlapsY) {
      hitIds.push(b.id);
    }
  }
  return expandSelectionWithGroups(blocks, hitIds);
}

// ---------------------------------------------------------------------------
// 7. Marathi & Hindi (Devanagari) School Phrases, Equations & Word Table Formulas
// ---------------------------------------------------------------------------

export interface BilingualSchoolPhrase {
  id: string;
  language: 'Marathi' | 'Hindi';
  text: string;
  englishMeaning: string;
}

export const MARATHI_HINDI_SCHOOL_PHRASES: BilingualSchoolPhrase[] = [
  { id: 'mr-1', language: 'Marathi', text: 'सरस्वती विद्या अकादमी', englishMeaning: 'Saraswati Vidya Academy' },
  { id: 'mr-2', language: 'Marathi', text: 'वार्षिक प्रगती पुस्तक', englishMeaning: 'Annual Progress Report Card' },
  { id: 'mr-3', language: 'Marathi', text: 'प्रथम सत्र परीक्षा', englishMeaning: 'First Term Examination (SA-1)' },
  { id: 'mr-4', language: 'Marathi', text: 'द्वितीय सत्र परीक्षा', englishMeaning: 'Second Term Examination (SA-2)' },
  { id: 'mr-5', language: 'Marathi', text: 'विद्यार्थ्याचे संपूर्ण नाव', englishMeaning: 'Student Full Name' },
  { id: 'mr-6', language: 'Marathi', text: 'हजेरी क्रमांक (Roll No.)', englishMeaning: 'Roll Number' },
  { id: 'mr-7', language: 'Marathi', text: 'इयत्ता व तुकडी', englishMeaning: 'Standard & Division' },
  { id: 'mr-8', language: 'Marathi', text: 'प्राप्त गुण / एकूण गुण', englishMeaning: 'Obtained Marks / Total Marks' },
  { id: 'mr-9', language: 'Marathi', text: 'टक्केवारी (%) व श्रेणी', englishMeaning: 'Percentage & Grade' },
  { id: 'mr-10', language: 'Marathi', text: 'निकाल : उत्तीर्ण (अभिनंदन!)', englishMeaning: 'Result: Passed (Congratulations!)' },
  { id: 'mr-11', language: 'Marathi', text: 'वर्ग शिक्षकांचा अभिप्राय', englishMeaning: 'Class Teacher Remarks' },
  { id: 'mr-12', language: 'Marathi', text: 'वर्ग शिक्षक स्वाक्षरी', englishMeaning: 'Class Teacher Signature' },
  { id: 'mr-13', language: 'Marathi', text: 'मुख्याध्यापक स्वाक्षरी व शिक्का', englishMeaning: 'Principal Signature & Seal' },
  { id: 'mr-14', language: 'Marathi', text: 'पालकांची स्वाक्षरी', englishMeaning: 'Parent Signature' },
  { id: 'mr-15', language: 'Marathi', text: 'अतिशय उत्तम शैक्षणिक प्रगती! हार्दिक अभिनंदन.', englishMeaning: 'Excellent Academic Progress!' },
  { id: 'hi-1', language: 'Hindi', text: 'सरस्वती विद्या अकादमी — वार्षिक परीक्षा प्रगति पत्रक', englishMeaning: 'Annual Exam Report Card' },
  { id: 'hi-2', language: 'Hindi', text: 'विद्यार्थी का नाम', englishMeaning: 'Name of Student' },
  { id: 'hi-3', language: 'Hindi', text: 'अनुक्रमांक (Roll No.)', englishMeaning: 'Roll Number' },
  { id: 'hi-4', language: 'Hindi', text: 'कक्षा एवं वर्ग', englishMeaning: 'Class & Section' },
  { id: 'hi-5', language: 'Hindi', text: 'प्राप्तांक / पूर्णांक', englishMeaning: 'Marks Obtained / Maximum Marks' },
  { id: 'hi-6', language: 'Hindi', text: 'प्रतिशत (%) एवं श्रेणी', englishMeaning: 'Percentage & Grade' },
  { id: 'hi-7', language: 'Hindi', text: 'परीक्षा परिणाम : उत्तीर्ण', englishMeaning: 'Exam Result: Passed' },
  { id: 'hi-8', language: 'Hindi', text: 'कक्षा अध्यापक के हस्ताक्षर', englishMeaning: 'Class Teacher Signature' },
  { id: 'hi-9', language: 'Hindi', text: 'प्रधानाचार्य के हस्ताक्षर एवं मुहर', englishMeaning: 'Principal Signature & Stamp' },
];

export const DEVANAGARI_AKSHAR_PALETTE: string[] = [
  'अ', 'आ', 'इ', 'ई', 'उ', 'ऊ', 'ऋ', 'ए', 'ऐ', 'ओ', 'औ', 'अं', 'अः',
  'क', 'ख', 'ग', 'घ', 'च', 'छ', 'ज', 'झ', 'ट', 'ठ', 'ड', 'ढ', 'ण',
  'त', 'थ', 'द', 'ध', 'न', 'प', 'फ', 'ब', 'भ', 'म', 'य', 'र', 'ल',
  'व', 'श', 'ष', 'स', 'ह', 'ळ', 'क्ष', 'ज्ञ', 'श्र',
  'ा', 'ि', 'ी', 'ु', 'ू', 'ृ', 'े', 'ै', 'ो', 'ौ', 'ं', 'ः', '्', 'ँ',
  '०', '१', '२', '३', '४', '५', '६', '७', '८', '९', '।', '॥', 'ॐ', '₹',
];

export interface WordEquationTemplate {
  id: string;
  label: string;
  category: 'Academic & Grading' | 'Algebra & Calculus' | 'Geometry & Physics';
  expression: string;
}

export const WORD_EQUATION_TEMPLATES: WordEquationTemplate[] = [
  {
    id: 'eq-percent',
    label: 'Exam Percentage Formula',
    category: 'Academic & Grading',
    expression: 'Percentage (%) = (∑ Obtained Marks ÷ ∑ Maximum Marks) × 100',
  },
  {
    id: 'eq-cgpa',
    label: 'CBSE CGPA Formula',
    category: 'Academic & Grading',
    expression: 'CGPA = (∑ Grade Points of 5 Main Subjects) ÷ 5   |   Approx % = CGPA × 9.5',
  },
  {
    id: 'eq-mean',
    label: 'Arithmetic Mean & SD',
    category: 'Academic & Grading',
    expression: 'x̄ = (1/n) ∑ᵢ₌₁ⁿ xᵢ   ,   σ = √[ (1/n) ∑ᵢ₌₁ⁿ (xᵢ − x̄)² ]',
  },
  {
    id: 'eq-quad',
    label: 'Quadratic Formula',
    category: 'Algebra & Calculus',
    expression: 'x = ( −b ± √(b² − 4ac) ) ÷ (2a)',
  },
  {
    id: 'eq-binom',
    label: 'Binomial Expansion',
    category: 'Algebra & Calculus',
    expression: '(a + b)ⁿ = ∑ₖ₌₀ⁿ (ⁿCₖ) aⁿ⁻ᵏ bᵏ',
  },
  {
    id: 'eq-integral',
    label: 'Fundamental Theorem of Calculus',
    category: 'Algebra & Calculus',
    expression: '∫ₐᵇ f(x) dx = F(b) − F(a)',
  },
  {
    id: 'eq-limit',
    label: 'Standard Trigonometric Limit',
    category: 'Algebra & Calculus',
    expression: 'lim(x→0) [ sin(x) ÷ x ] = 1',
  },
  {
    id: 'eq-pythagoras',
    label: 'Pythagorean & Circle Area',
    category: 'Geometry & Physics',
    expression: 'a² + b² = c²   |   A = πr²   |   V = (4/3)πr³',
  },
  {
    id: 'eq-trig',
    label: 'Trigonometric Identity',
    category: 'Geometry & Physics',
    expression: 'sin²(θ) + cos²(θ) = 1   |   1 + tan²(θ) = sec²(θ)',
  },
  {
    id: 'eq-newton',
    label: 'Universal Gravitation & Mass-Energy',
    category: 'Geometry & Physics',
    expression: 'F = G · (m₁m₂ ÷ r²)   |   E = mc²',
  },
];

/**
 * Evaluates MS Word table cell formulas such as `=SUM(ABOVE)`, `=SUM(LEFT)`,
 * `=AVERAGE(ABOVE)`, `=AVERAGE(LEFT)`, `=MAX(ABOVE)`, `=MIN(ABOVE)`, `=COUNT(ABOVE)`.
 */
export function evaluateWordTableFormula(
  formulaRaw: string,
  rows: Array<{ cells: string[] } | string[]>,
  rowIdx: number,
  colIdx: number
): string {
  const cleaned = formulaRaw.trim().toUpperCase();
  const match = cleaned.match(/^=\s*(SUM|AVERAGE|AVG|MAX|MIN|COUNT)\s*\(\s*(ABOVE|LEFT|BELOW|RIGHT)\s*\)$/);
  if (!match) return formulaRaw;

  const fn = match[1];
  const dir = match[2];
  const values: number[] = [];

  const getRowCells = (r: { cells: string[] } | string[] | undefined): string[] => {
    if (!r) return [];
    return Array.isArray(r) ? r : r.cells || [];
  };

  const extractNumber = (cellStr: string | undefined): number | null => {
    if (!cellStr) return null;
    const m = cellStr.replace(/,/g, '').match(/-?\d+(\.\d+)?/);
    if (!m) return null;
    const n = Number(m[0]);
    return Number.isFinite(n) ? n : null;
  };

  if (dir === 'ABOVE') {
    for (let r = 0; r < rowIdx; r++) {
      const n = extractNumber(getRowCells(rows[r])[colIdx]);
      if (n !== null) values.push(n);
    }
  } else if (dir === 'BELOW') {
    for (let r = rowIdx + 1; r < rows.length; r++) {
      const n = extractNumber(getRowCells(rows[r])[colIdx]);
      if (n !== null) values.push(n);
    }
  } else if (dir === 'LEFT') {
    const rowCells = getRowCells(rows[rowIdx]);
    for (let c = 0; c < colIdx; c++) {
      const n = extractNumber(rowCells[c]);
      if (n !== null) values.push(n);
    }
  } else if (dir === 'RIGHT') {
    const rowCells = getRowCells(rows[rowIdx]);
    for (let c = colIdx + 1; c < rowCells.length; c++) {
      const n = extractNumber(rowCells[c]);
      if (n !== null) values.push(n);
    }
  }

  if (values.length === 0) return '0';
  if (fn === 'COUNT') return String(values.length);
  const sum = values.reduce((a, b) => a + b, 0);
  if (fn === 'SUM') return Number.isInteger(sum) ? String(sum) : sum.toFixed(2);
  if (fn === 'AVERAGE' || fn === 'AVG') {
    const avg = sum / values.length;
    return Number.isInteger(avg) ? String(avg) : avg.toFixed(2);
  }
  if (fn === 'MAX') return String(Math.max(...values));
  if (fn === 'MIN') return String(Math.min(...values));
  return formulaRaw;
}

// ---------------------------------------------------------------------------
// 8. MS Word SmartArt, Live Subject Charts & 24 Vector Shape Catalog
// ---------------------------------------------------------------------------

export type WordChartType = 'column' | 'bar' | 'pie' | 'radar';

export interface WordChartConfig {
  chartType: WordChartType;
  title: string;
  dataSource: 'live-subjects' | 'custom';
  accentColor: string;
  showDataLabels?: boolean;
  customSeries?: Array<{ label: string; value: number }>;
}

export type WordSmartArtLayout = 'process' | 'hierarchy' | 'cycle' | 'pyramid' | 'list';

export interface WordSmartArtNode {
  id: string;
  title: string;
  subtitle?: string;
}

export interface WordSmartArtConfig {
  layout: WordSmartArtLayout;
  accentColor: string;
  nodes: WordSmartArtNode[];
}

export type Word24ShapePresetId =
  | 'rect'
  | 'rounded-rect'
  | 'oval'
  | 'triangle-iso'
  | 'triangle-right'
  | 'diamond'
  | 'pentagon'
  | 'hexagon'
  | 'octagon'
  | 'parallelogram'
  | 'trapezoid'
  | 'arrow-right'
  | 'arrow-left'
  | 'arrow-up'
  | 'arrow-down'
  | 'arrow-quad'
  | 'callout-rect'
  | 'callout-oval'
  | 'callout-cloud'
  | 'star-4'
  | 'star-5'
  | 'star-8'
  | 'banner-wave'
  | 'flowchart-decision';

export interface Word24ShapeMeta {
  id: Word24ShapePresetId;
  label: string;
  category: 'Basic Shapes' | 'Block Arrows' | 'Callouts' | 'Stars & Banners';
  svgElement: string;
}

export const WORD_24_SHAPES_CATALOG: Word24ShapeMeta[] = [
  { id: 'rect', label: 'Rectangle', category: 'Basic Shapes', svgElement: '<rect x="6" y="10" width="88" height="44" fill="currentColor" stroke="var(--s-stroke)" stroke-width="2.5"/>' },
  { id: 'rounded-rect', label: 'Rounded Box', category: 'Basic Shapes', svgElement: '<rect x="6" y="10" width="88" height="44" rx="10" fill="currentColor" stroke="var(--s-stroke)" stroke-width="2.5"/>' },
  { id: 'oval', label: 'Oval / Ellipse', category: 'Basic Shapes', svgElement: '<ellipse cx="50" cy="32" rx="44" ry="24" fill="currentColor" stroke="var(--s-stroke)" stroke-width="2.5"/>' },
  { id: 'triangle-iso', label: 'Triangle', category: 'Basic Shapes', svgElement: '<polygon points="50,6 92,58 8,58" fill="currentColor" stroke="var(--s-stroke)" stroke-width="2.5" stroke-linejoin="round"/>' },
  { id: 'triangle-right', label: 'Right Triangle', category: 'Basic Shapes', svgElement: '<polygon points="10,8 10,56 90,56" fill="currentColor" stroke="var(--s-stroke)" stroke-width="2.5" stroke-linejoin="round"/>' },
  { id: 'diamond', label: 'Diamond', category: 'Basic Shapes', svgElement: '<polygon points="50,4 94,32 50,60 6,32" fill="currentColor" stroke="var(--s-stroke)" stroke-width="2.5"/>' },
  { id: 'pentagon', label: 'Pentagon', category: 'Basic Shapes', svgElement: '<polygon points="50,4 92,24 76,58 24,58 8,24" fill="currentColor" stroke="var(--s-stroke)" stroke-width="2.5"/>' },
  { id: 'hexagon', label: 'Hexagon', category: 'Basic Shapes', svgElement: '<polygon points="24,6 76,6 94,32 76,58 24,58 6,32" fill="currentColor" stroke="var(--s-stroke)" stroke-width="2.5"/>' },
  { id: 'octagon', label: 'Octagon', category: 'Basic Shapes', svgElement: '<polygon points="30,6 70,6 92,20 92,44 70,58 30,58 8,44 8,20" fill="currentColor" stroke="var(--s-stroke)" stroke-width="2.5"/>' },
  { id: 'parallelogram', label: 'Parallelogram', category: 'Basic Shapes', svgElement: '<polygon points="22,10 92,10 78,54 8,54" fill="currentColor" stroke="var(--s-stroke)" stroke-width="2.5"/>' },
  { id: 'trapezoid', label: 'Trapezoid', category: 'Basic Shapes', svgElement: '<polygon points="22,10 78,10 92,54 8,54" fill="currentColor" stroke="var(--s-stroke)" stroke-width="2.5"/>' },
  { id: 'flowchart-decision', label: 'Process Node', category: 'Basic Shapes', svgElement: '<rect x="12" y="10" width="76" height="44" fill="currentColor" stroke="var(--s-stroke)" stroke-width="2.5"/><line x1="22" y1="10" x2="22" y2="54" stroke="var(--s-stroke)" stroke-width="2"/><line x1="78" y1="10" x2="78" y2="54" stroke="var(--s-stroke)" stroke-width="2"/>' },
  { id: 'arrow-right', label: 'Right Arrow', category: 'Block Arrows', svgElement: '<polygon points="8,22 62,22 62,10 92,32 62,54 62,42 8,42" fill="currentColor" stroke="var(--s-stroke)" stroke-width="2.5" stroke-linejoin="round"/>' },
  { id: 'arrow-left', label: 'Left Arrow', category: 'Block Arrows', svgElement: '<polygon points="92,22 38,22 38,10 8,32 38,54 38,42 92,42" fill="currentColor" stroke="var(--s-stroke)" stroke-width="2.5" stroke-linejoin="round"/>' },
  { id: 'arrow-up', label: 'Up Arrow', category: 'Block Arrows', svgElement: '<polygon points="50,6 82,28 64,28 64,58 36,58 36,28 18,28" fill="currentColor" stroke="var(--s-stroke)" stroke-width="2.5" stroke-linejoin="round"/>' },
  { id: 'arrow-down', label: 'Down Arrow', category: 'Block Arrows', svgElement: '<polygon points="36,6 64,6 64,36 82,36 50,58 18,36 36,36" fill="currentColor" stroke="var(--s-stroke)" stroke-width="2.5" stroke-linejoin="round"/>' },
  { id: 'arrow-quad', label: '4-Way Arrow', category: 'Block Arrows', svgElement: '<polygon points="50,4 62,16 55,16 55,27 76,27 76,20 92,32 76,44 76,37 55,37 55,48 62,48 50,60 38,48 45,48 45,37 24,37 24,44 8,32 24,20 24,27 45,27 45,16 38,16" fill="currentColor" stroke="var(--s-stroke)" stroke-width="2" stroke-linejoin="round"/>' },
  { id: 'callout-rect', label: 'Rect Callout', category: 'Callouts', svgElement: '<path d="M10 8h80a4 4 0 0 1 4 4v30a4 4 0 0 1-4 4H42l-16 12v-12H10a4 4 0 0 1-4-4V12a4 4 0 0 1 4-4z" fill="currentColor" stroke="var(--s-stroke)" stroke-width="2.5"/>' },
  { id: 'callout-oval', label: 'Oval Callout', category: 'Callouts', svgElement: '<path d="M50 8c24 0 42 10 42 22s-18 22-42 22c-6 0-11-.6-16-1.7L18 59l5-12C14 43 8 37 8 30 8 18 26 8 50 8z" fill="currentColor" stroke="var(--s-stroke)" stroke-width="2.5"/>' },
  { id: 'callout-cloud', label: 'Thought Bubble', category: 'Callouts', svgElement: '<path d="M26 42a12 12 0 0 1-4-23 15 15 0 0 1 28-6 14 14 0 0 1 24 8 11 11 0 0 1-2 21H26z" fill="currentColor" stroke="var(--s-stroke)" stroke-width="2.5"/><circle cx="24" cy="50" r="4" fill="currentColor" stroke="var(--s-stroke)" stroke-width="2"/><circle cx="15" cy="57" r="2.5" fill="currentColor" stroke="var(--s-stroke)" stroke-width="1.8"/>' },
  { id: 'star-4', label: '4-Point Star', category: 'Stars & Banners', svgElement: '<polygon points="50,4 58,24 94,32 58,40 50,60 42,40 6,32 42,24" fill="currentColor" stroke="var(--s-stroke)" stroke-width="2.2"/>' },
  { id: 'star-5', label: '5-Point Star', category: 'Stars & Banners', svgElement: '<polygon points="50,4 61,22 86,23 67,37 73,58 50,46 27,58 33,37 14,23 39,22" fill="currentColor" stroke="var(--s-stroke)" stroke-width="2.2"/>' },
  { id: 'star-8', label: '8-Point Seal', category: 'Stars & Banners', svgElement: '<polygon points="50,4 58,18 76,11 72,26 92,32 72,38 76,53 58,46 50,60 42,46 24,53 28,38 8,32 28,26 24,11 42,18" fill="currentColor" stroke="var(--s-stroke)" stroke-width="2"/>' },
  { id: 'banner-wave', label: 'Scroll Wave Banner', category: 'Stars & Banners', svgElement: '<path d="M8 14 Q30 6 50 14 T92 14 L92 50 Q70 58 50 50 T8 50 Z" fill="currentColor" stroke="var(--s-stroke)" stroke-width="2.5"/>' },
];

export const WORD_SMARTART_TEMPLATES: Array<{
  layout: WordSmartArtLayout;
  label: string;
  description: string;
  defaultNodes: WordSmartArtNode[];
}> = [
  {
    layout: 'process',
    label: 'Evaluation Process Flow',
    description: 'Left-to-right assessment stages (PT → Notebook → Annual Exam)',
    defaultNodes: [
      { id: 'n1', title: 'Periodic Test', subtitle: '20 Marks Internal' },
      { id: 'n2', title: 'Activity & NB', subtitle: '10 Marks Lab / HW' },
      { id: 'n3', title: 'Written Exam', subtitle: '50 Marks Assessment' },
      { id: 'n4', title: 'Final Grade', subtitle: '{{Grade}} ({{Percentage}})' },
    ],
  },
  {
    layout: 'hierarchy',
    label: 'School Authority Hierarchy',
    description: 'Top-down organizational chart (Principal → Coordinator → Teacher)',
    defaultNodes: [
      { id: 'n1', title: 'Principal — Saraswati Vidya Academy', subtitle: 'Academic Head' },
      { id: 'n2', title: 'Exam Controller', subtitle: 'Moderation & Verification' },
      { id: 'n3', title: 'Class Teacher', subtitle: 'Subject & House Mentorship' },
    ],
  },
  {
    layout: 'cycle',
    label: 'Continuous Growth Cycle',
    description: 'Circular holistic learning stages around core theme',
    defaultNodes: [
      { id: 'n1', title: 'Scholastic Mastery', subtitle: '{{Percentage}} Average' },
      { id: 'n2', title: 'House Spirit', subtitle: '{{House}} House' },
      { id: 'n3', title: 'Discipline', subtitle: 'Attendance {{Attendance}}' },
      { id: 'n4', title: 'Overall Merit', subtitle: '{{Result_Status}}' },
    ],
  },
  {
    layout: 'pyramid',
    label: 'CBSE Merit Pyramid',
    description: 'Stacked achievement tiers from foundation to honors',
    defaultNodes: [
      { id: 'n1', title: 'Tier 1: Scholar Honors (A1 / 91%+)' },
      { id: 'n2', title: 'Tier 2: Distinction (A2–B1 / 71–90%)' },
      { id: 'n3', title: 'Tier 3: Core Competency (B2–C1)' },
    ],
  },
  {
    layout: 'list',
    label: 'Key Milestones Matrix',
    description: 'Clean horizontal feature cards bound to student fields',
    defaultNodes: [
      { id: 'n1', title: 'Student', subtitle: '{{Student_Name}} · Roll {{Roll_No}}' },
      { id: 'n2', title: 'Class & House', subtitle: '{{Class_Section}} · {{House}}' },
      { id: 'n3', title: 'Final Outcome', subtitle: '{{Total_Marks}} · {{Grade}}' },
    ],
  },
];

export function createWordChartBlock(
  chartType: WordChartType = 'column',
  options?: { pageNumber?: number; title?: string }
): StudioProBlock {
  const pageNum = options?.pageNumber || 1;
  return {
    id: `chart-${chartType}-${Date.now().toString(36)}`,
    kind: 'chart',
    page: pageNum === 2 ? 2 : 1,
    pageNumber: pageNum,
    placement: 'afterSubjectsTable',
    title: options?.title || 'Subject-Wise Marks Performance ({{Student_Name}})',
    contentTemplate: '',
    borderStyle: 'single',
    borderColor: '#CBD5E1',
    backgroundColor: '#FFFFFF',
    paddingSize: 'compact',
    widthPercent: 100,
    layoutMode: 'flow',
    minHeightPx: 170,
    chartConfig: {
      chartType,
      title: options?.title || 'Subject-Wise Marks Performance ({{Student_Name}})',
      dataSource: 'live-subjects',
      accentColor: '#185ABD',
      showDataLabels: true,
    },
  };
}

export function createWordSmartArtBlock(
  layout: WordSmartArtLayout = 'process',
  options?: { pageNumber?: number }
): StudioProBlock {
  const tpl =
    WORD_SMARTART_TEMPLATES.find((t) => t.layout === layout) || WORD_SMARTART_TEMPLATES[0];
  const pageNum = options?.pageNumber || 1;
  return {
    id: `smartart-${layout}-${Date.now().toString(36)}`,
    kind: 'smartart',
    page: pageNum === 2 ? 2 : 1,
    pageNumber: pageNum,
    placement: 'afterRemarksTable',
    title: tpl.label,
    contentTemplate: '',
    borderStyle: 'none',
    backgroundColor: 'transparent',
    paddingSize: 'compact',
    widthPercent: 100,
    layoutMode: 'flow',
    minHeightPx: 110,
    smartArtConfig: {
      layout,
      accentColor: '#185ABD',
      nodes: tpl.defaultNodes.map((n) => ({ ...n })),
    },
  };
}

export function createWord24ShapeBlock(
  presetId: Word24ShapePresetId,
  options?: { pageNumber?: number; xMm?: number; yMm?: number }
): StudioProBlock {
  const meta =
    WORD_24_SHAPES_CATALOG.find((s) => s.id === presetId) || WORD_24_SHAPES_CATALOG[0];
  const pageNum = options?.pageNumber || 1;
  return {
    id: `wshape-${presetId}-${Date.now().toString(36)}`,
    kind: 'shape',
    shapeType: 'rectangle',
    wordShapePreset: meta.id,
    page: pageNum === 2 ? 2 : 1,
    pageNumber: pageNum,
    placement: 'afterRemarksTable',
    title: meta.label,
    contentTemplate: '',
    textColor: '#EFF6FF',
    borderColor: '#185ABD',
    backgroundColor: 'transparent',
    borderStyle: 'none',
    alignment: 'center',
    bold: true,
    fontSizePx: 12,
    layoutMode: 'free',
    wrapMode: 'in-front-of-text',
    xMm: options?.xMm ?? 30,
    yMm: options?.yMm ?? 42,
    widthPercent: 32,
    minHeightPx: 76,
    zIndex: 35,
  };
}

/**
 * Computes Microsoft Word-style detailed Review > Word Count metrics.
 */
export function computeDetailedWordStats(template: {
  schoolHeader: { schoolName?: string; affiliationLine?: string; addressLine?: string };
  titleBlock: { reportTitle?: string; examHeadingTemplate?: string; subtitleText?: string };
  summaryAndRemarks: { customParagraphBeforeTables?: string; customParagraphAfterTables?: string };
  page2: { customNoteParagraph?: string };
  customBlocks?: Array<{ kind?: string; title?: string; contentTemplate?: string; tableRows?: Array<{ cells: string[] }> }>;
  pageSetup: { showPage2GradingAndSignatures?: boolean; extraPages?: Array<unknown> };
}): {
  pages: number;
  words: number;
  charactersNoSpaces: number;
  charactersWithSpaces: number;
  paragraphs: number;
  tables: number;
} {
  const chunks: string[] = [
    template.schoolHeader.schoolName || '',
    template.schoolHeader.affiliationLine || '',
    template.schoolHeader.addressLine || '',
    template.titleBlock.reportTitle || '',
    template.titleBlock.examHeadingTemplate || '',
    template.titleBlock.subtitleText || '',
    template.summaryAndRemarks.customParagraphBeforeTables || '',
    template.summaryAndRemarks.customParagraphAfterTables || '',
    template.page2.customNoteParagraph || '',
  ];
  let tableCount = 3; // Student + Marks + Summary built-in tables
  for (const blk of template.customBlocks || []) {
    if (blk.title) chunks.push(blk.title);
    if (blk.contentTemplate) chunks.push(blk.contentTemplate);
    if (blk.kind === 'table' && blk.tableRows) {
      tableCount += 1;
      for (const r of blk.tableRows) {
        chunks.push(...r.cells);
      }
    }
  }
  const joined = chunks.filter(Boolean).join('\n').trim();
  const words = joined ? joined.split(/\s+/).filter(Boolean).length : 0;
  const charactersWithSpaces = joined.length;
  const charactersNoSpaces = joined.replace(/\s+/g, '').length;
  const paragraphs = joined ? joined.split(/\n+/).filter((p) => p.trim().length > 0).length : 0;
  const pages =
    (template.pageSetup.showPage2GradingAndSignatures ? 2 : 1) +
    (template.pageSetup.extraPages?.length || 0);
  return { pages, words, charactersNoSpaces, charactersWithSpaces, paragraphs, tables: tableCount };
}

// ---------------------------------------------------------------------------
// 9. Authentic MS Word Ruler Scale & Full-Page-Width Resize Geometry
// ---------------------------------------------------------------------------

export type WordRulerUnit = 'cm' | 'in';

export interface WordRulerTick {
  posMm: number;
  kind: 'major' | 'half' | 'quarter';
  label?: string;
  inMargin: boolean;
}

/**
 * Generates Microsoft Word-style ruler ticks with zero-origin anchored at `startMarginMm`.
 * Numbers count outward (`1, 2...`) into the leading shaded margin and continuously
 * (`1, 2, 3...`) across the printable track and trailing margin, with half and quarter sub-ticks.
 */
export function buildWordRulerTicks(
  totalMm: number,
  startMarginMm: number,
  endMarginMm: number,
  unit: WordRulerUnit = 'cm'
): WordRulerTick[] {
  const safeTotal = Math.max(20, totalMm);
  const safeStart = Math.max(0, Math.min(safeTotal - 10, startMarginMm));
  const safeEnd = Math.max(0, Math.min(safeTotal - safeStart - 10, endMarginMm));
  const printableEndMm = safeTotal - safeEnd;

  const majorStepMm = unit === 'in' ? 25.4 : 10;
  const subDivisions = unit === 'in' ? 8 : 4; // 1/8 inch or 2.5 mm
  const stepMm = majorStepMm / subDivisions;

  const minIndex = -Math.floor(safeStart / stepMm);
  const maxIndex = Math.floor((safeTotal - safeStart) / stepMm);
  const ticks: WordRulerTick[] = [];

  for (let idx = minIndex; idx <= maxIndex; idx++) {
    const posMm = safeStart + idx * stepMm;
    if (posMm < 0.5 || posMm > safeTotal - 0.5) continue;

    const absIdx = Math.abs(idx);
    const inMargin = posMm < safeStart - 0.1 || posMm > printableEndMm + 0.1;

    if (idx !== 0 && absIdx % subDivisions === 0) {
      const majorNum = Math.round(absIdx / subDivisions);
      ticks.push({
        posMm: Number(posMm.toFixed(3)),
        kind: 'major',
        label: String(majorNum),
        inMargin,
      });
    } else if (absIdx % (subDivisions / 2) === 0 && idx !== 0) {
      ticks.push({
        posMm: Number(posMm.toFixed(3)),
        kind: 'half',
        inMargin,
      });
    } else if (idx !== 0) {
      ticks.push({
        posMm: Number(posMm.toFixed(3)),
        kind: 'quarter',
        inMargin,
      });
    }
  }

  return ticks;
}

export function formatRulerMeasurement(mm: number, unit: WordRulerUnit): string {
  if (unit === 'in') {
    return `${(mm / 25.4).toFixed(2)} in`;
  }
  return `${(mm / 10).toFixed(1)} cm`;
}

export interface ResizeBlockGeometryInput {
  mode: 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';
  layoutMode: 'free' | 'flow';
  blockAlign?: 'left' | 'center' | 'right' | 'inline-row' | 'inline-3col';
  startXMm: number;
  startYMm: number;
  startWidthPct: number;
  startMinHeightPx: number;
  dxPx: number;
  dyPx: number;
  scalePxPerMmX: number;
  scalePxPerMmY: number;
  paperWidthMm: number;
  paperHeightMm: number;
  leftMarginMm: number;
  rightMarginMm: number;
}

export interface ResizeBlockGeometryResult {
  xMm: number;
  yMm: number;
  widthPercent: number;
  minHeightPx: number;
  widthMm: number;
  snappedEdge?: 'left-edge' | 'left-margin' | 'right-margin' | 'right-edge' | 'printable-width' | 'full-page-width';
  shouldClearInlineColumn: boolean;
}

/**
 * Pure resize math for all 8 handles in both Free and Flow layout modes.
 * Allows side handles (`e`, `w`, and corners) to smoothly stretch textboxes, tables,
 * images, and shapes across the full printable width AND edge-to-edge full page width.
 */
export function computeResizedBlockGeometry(
  input: ResizeBlockGeometryInput
): ResizeBlockGeometryResult {
  const {
    mode,
    layoutMode,
    blockAlign,
    startXMm,
    startYMm,
    startWidthPct,
    startMinHeightPx,
    dxPx,
    dyPx,
    scalePxPerMmX,
    scalePxPerMmY,
    paperWidthMm,
    paperHeightMm,
    leftMarginMm,
    rightMarginMm,
  } = input;

  const safeScaleX = Math.max(0.5, scalePxPerMmX);
  const safeScaleY = Math.max(0.5, scalePxPerMmY);
  const dxMm = dxPx / safeScaleX;
  const printableWidthMm = Math.max(40, paperWidthMm - leftMarginMm - rightMarginMm);

  let nextXMm = startXMm;
  let nextYMm = startYMm;
  let nextWidthPct = startWidthPct;
  let nextMinHeightPx = startMinHeightPx;
  let snappedEdge: ResizeBlockGeometryResult['snappedEdge'];

  // Vertical height & top-edge anchoring
  if (mode.includes('s')) {
    nextMinHeightPx = Math.max(24, Math.min(900, Math.round(startMinHeightPx + dyPx)));
  } else if (mode.includes('n')) {
    const rawH = Math.max(24, Math.min(900, Math.round(startMinHeightPx - dyPx)));
    const actualDeltaH = rawH - startMinHeightPx;
    nextMinHeightPx = rawH;
    if (layoutMode === 'free') {
      const movedUpMm = actualDeltaH / safeScaleY;
      nextYMm = Math.max(
        0,
        Math.min(paperHeightMm - 10, Math.round((startYMm - movedUpMm) * 2) / 2)
      );
    }
  }

  if (layoutMode === 'free') {
    const minBlockMm = Math.max(18, paperWidthMm * 0.1);
    const startWidthMm = (Math.max(10, Math.min(100, startWidthPct)) / 100) * paperWidthMm;
    const startRightMm = startXMm + startWidthMm;
    const rightMarginEdgeMm = paperWidthMm - rightMarginMm;

    if (mode.includes('e')) {
      let rawRightMm = startRightMm + dxMm;
      if (Math.abs(rawRightMm - paperWidthMm) <= 2.8) {
        rawRightMm = paperWidthMm;
        snappedEdge = 'right-edge';
      } else if (rightMarginMm > 0 && Math.abs(rawRightMm - rightMarginEdgeMm) <= 2.4) {
        rawRightMm = rightMarginEdgeMm;
        snappedEdge = 'right-margin';
      }
      const clampedRightMm = Math.max(startXMm + minBlockMm, Math.min(paperWidthMm, rawRightMm));
      const nextWidthMm = clampedRightMm - startXMm;
      nextWidthPct = Math.round(((nextWidthMm / paperWidthMm) * 100) * 10) / 10;
    } else if (mode.includes('w')) {
      let rawLeftMm = startXMm + dxMm;
      if (Math.abs(rawLeftMm - 0) <= 2.8) {
        rawLeftMm = 0;
        snappedEdge = 'left-edge';
      } else if (leftMarginMm > 0 && Math.abs(rawLeftMm - leftMarginMm) <= 2.4) {
        rawLeftMm = leftMarginMm;
        snappedEdge = 'left-margin';
      }
      const clampedLeftMm = Math.max(0, Math.min(startRightMm - minBlockMm, rawLeftMm));
      const nextWidthMm = startRightMm - clampedLeftMm;
      nextXMm = Math.round(clampedLeftMm * 2) / 2;
      nextWidthPct = Math.round(((nextWidthMm / paperWidthMm) * 100) * 10) / 10;
    }

    const finalWidthPct = Math.max(10, Math.min(100, nextWidthPct));
    return {
      xMm: nextXMm,
      yMm: nextYMm,
      widthPercent: finalWidthPct,
      minHeightPx: nextMinHeightPx,
      widthMm: Math.round(((finalWidthPct / 100) * paperWidthMm) * 10) / 10,
      snappedEdge,
      shouldClearInlineColumn: false,
    };
  }

  // Flow layout mode:
  // Width is % of printableWidthMm, with seamless bleed >100% up to full edge-to-edge paperWidthMm!
  const maxBleedWidthPct = Math.min(
    150,
    Math.round(((paperWidthMm / printableWidthMm) * 100) * 10) / 10
  );
  const isCenteredFlow = !blockAlign || blockAlign === 'center';
  const multiplier = isCenteredFlow ? 2 : 1;

  if (mode.includes('e')) {
    const deltaPct = ((dxMm * multiplier) / printableWidthMm) * 100;
    let rawPct = startWidthPct + deltaPct;
    if (Math.abs(rawPct - 100) <= 2.5) {
      rawPct = 100;
      snappedEdge = 'printable-width';
    } else if (maxBleedWidthPct > 101 && Math.abs(rawPct - maxBleedWidthPct) <= 2.8) {
      rawPct = maxBleedWidthPct;
      snappedEdge = 'full-page-width';
    }
    nextWidthPct = Math.max(10, Math.min(maxBleedWidthPct, Math.round(rawPct * 10) / 10));
  } else if (mode.includes('w')) {
    const deltaPct = ((-dxMm * multiplier) / printableWidthMm) * 100;
    let rawPct = startWidthPct + deltaPct;
    if (Math.abs(rawPct - 100) <= 2.5) {
      rawPct = 100;
      snappedEdge = 'printable-width';
    } else if (maxBleedWidthPct > 101 && Math.abs(rawPct - maxBleedWidthPct) <= 2.8) {
      rawPct = maxBleedWidthPct;
      snappedEdge = 'full-page-width';
    }
    nextWidthPct = Math.max(10, Math.min(maxBleedWidthPct, Math.round(rawPct * 10) / 10));
  }

  const shouldClearInlineColumn =
    (blockAlign === 'inline-row' || blockAlign === 'inline-3col') && nextWidthPct > 55;

  return {
    xMm: nextXMm,
    yMm: nextYMm,
    widthPercent: nextWidthPct,
    minHeightPx: nextMinHeightPx,
    widthMm: Math.round(((nextWidthPct / 100) * printableWidthMm) * 10) / 10,
    snappedEdge,
    shouldClearInlineColumn,
  };
}



