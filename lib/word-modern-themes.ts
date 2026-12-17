import type {
  CustomFontAsset,
  ReportCardTemplateConfig,
  WordCustomElementBlock,
} from './report-card-template';
import {
  normalizeCellRange,
  type TableCellRangeSelection,
  type WordAdvancedTableCellMeta,
  type WordTableBorderEdge,
} from './studio-pro-engine';

/* ============================================================================
   1. PHASE 9 — MODERN CLEAN SOFT-ACCENT REPORT CARD THEMES (60-30-10 Balance)
   ============================================================================ */

export type ModernSoftAccentThemeId =
  | 'slate-indigo'
  | 'sage-emerald'
  | 'royal-navy'
  | 'warm-sand'
  | 'soft-plum'
  | 'editorial-mono';

export interface ModernSoftAccentTheme {
  id: ModernSoftAccentThemeId;
  name: string;
  tagline: string;
  /** Primary brand/heading ink */
  accentHex: string;
  /** Soft header wash (table headers, summary bar) */
  headerWashHex: string;
  /** Crisp dark ink for header wash text */
  headerTextHex: string;
  /** Subtle alternating zebra tint */
  zebraWashHex: string;
  /** Refined hairline grid border color */
  borderHex: string;
  /** Subtle page accent frame color */
  frameHex: string;
}

export const MODERN_SOFT_ACCENT_THEMES: ModernSoftAccentTheme[] = [
  {
    id: 'slate-indigo',
    name: 'Slate Indigo',
    tagline: 'Crisp modern academic with soft indigo wash',
    accentHex: '#3730A3',
    headerWashHex: '#EEF2FF',
    headerTextHex: '#1E1B4B',
    zebraWashHex: '#F8FAFC',
    borderHex: '#CBD5E1',
    frameHex: '#C7D2FE',
  },
  {
    id: 'sage-emerald',
    name: 'Sage Emerald',
    tagline: 'Calm progressive school palette in soft mint & teal',
    accentHex: '#0F766E',
    headerWashHex: '#F0FDFA',
    headerTextHex: '#134E4A',
    zebraWashHex: '#F8FAFC',
    borderHex: '#CBD5E1',
    frameHex: '#99F6E4',
  },
  {
    id: 'royal-navy',
    name: 'Royal Navy',
    tagline: 'Institutional clarity with cool slate cloud wash',
    accentHex: '#1E3A5F',
    headerWashHex: '#F1F5F9',
    headerTextHex: '#0F172A',
    zebraWashHex: '#F8FAFC',
    borderHex: '#CBD5E1',
    frameHex: '#CBD5E1',
  },
  {
    id: 'warm-sand',
    name: 'Warm Sand',
    tagline: 'Understated warm ivory wash & refined bronze accents',
    accentHex: '#92400E',
    headerWashHex: '#FAF7F2',
    headerTextHex: '#451A03',
    zebraWashHex: '#FAFAF9',
    borderHex: '#D6D3D1',
    frameHex: '#E7E5E4',
  },
  {
    id: 'soft-plum',
    name: 'Soft Plum',
    tagline: 'Contemporary lavender tint with dignified plum ink',
    accentHex: '#5B21B6',
    headerWashHex: '#F5F3FF',
    headerTextHex: '#2E1065',
    zebraWashHex: '#FAFAFA',
    borderHex: '#D4D4D8',
    frameHex: '#DDD6FE',
  },
  {
    id: 'editorial-mono',
    name: 'Editorial Monochrome',
    tagline: 'Minimalist carbon ink & alabaster hairlines',
    accentHex: '#111827',
    headerWashHex: '#F3F4F6',
    headerTextHex: '#111827',
    zebraWashHex: '#F9FAFB',
    borderHex: '#D1D5DB',
    frameHex: '#D1D5DB',
  },
];

export function applyModernSoftAccentTheme(
  template: ReportCardTemplateConfig,
  themeId: ModernSoftAccentThemeId
): ReportCardTemplateConfig {
  const theme =
    MODERN_SOFT_ACCENT_THEMES.find((t) => t.id === themeId) || MODERN_SOFT_ACCENT_THEMES[0];

  return {
    ...template,
    pageSetup: {
      ...template.pageSetup,
      pageBorderStyle:
        template.pageSetup.pageBorderStyle === 'none' ? 'none' : 'single',
      pageBorderColor: theme.frameHex,
      canvaSecondaryColor: theme.headerWashHex,
      pageBackgroundTint: '#FFFFFF',
    },
    typography: {
      ...template.typography,
      schoolNameColor: theme.accentHex,
    },
    schoolHeader: {
      ...template.schoolHeader,
      studentPhotoBorderColor: theme.borderHex,
      studentPhotoShape: template.schoolHeader.studentPhotoShape || 'rounded',
    },
    studentTable: {
      ...template.studentTable,
      borderStyle: 'single',
      headerShading: theme.headerWashHex,
    },
    subjectsTable: {
      ...template.subjectsTable,
      borderStyle: 'single',
      headerShading: theme.headerWashHex,
      zebraStripeColor: theme.zebraWashHex,
    },
    summaryAndRemarks: {
      ...template.summaryAndRemarks,
      summaryBorderStyle: 'single',
      summaryShading: theme.headerWashHex,
      remarksBorderStyle: 'single',
    },
    page2: {
      ...template.page2,
      gradingBorderStyle: 'single',
    },
    customBlocks: (template.customBlocks || []).map((b) => {
      if (b.kind === 'table') {
        return {
          ...b,
          borderColor: theme.borderHex,
          tableHeaderShading: theme.headerWashHex,
          tableHeaderTextColor: theme.headerTextHex,
          tableZebraColor: theme.zebraWashHex,
        };
      }
      if (b.kind === 'banner') {
        return {
          ...b,
          backgroundColor: theme.headerWashHex,
          textColor: theme.headerTextHex,
          borderColor: theme.frameHex,
        };
      }
      if (b.kind === 'divider') {
        return {
          ...b,
          borderColor: theme.borderHex,
        };
      }
      return b;
    }),
  };
}

/* ============================================================================
   2. PHASE 10 — EDITORIAL TYPOGRAPHY PAIRINGS (2+1 Font Discipline)
   ============================================================================ */

export type EditorialFontPairingId =
  | 'modern-academic'
  | 'clean-contemporary'
  | 'swiss-editorial'
  | 'refined-heritage'
  | 'prestige-transcript'
  | 'classic-cbse';

export interface EditorialFontPairing {
  id: EditorialFontPairingId;
  name: string;
  previewLabel: string;
  displayFont: string;
  bodyFont: string;
  googleFonts: Array<{ family: string; weights: string }>;
}

export const EDITORIAL_FONT_PAIRINGS: EditorialFontPairing[] = [
  {
    id: 'modern-academic',
    name: 'Modern Academic',
    previewLabel: 'Plus Jakarta Sans + DM Sans',
    displayFont: 'Plus Jakarta Sans',
    bodyFont: 'DM Sans',
    googleFonts: [
      { family: 'Plus Jakarta Sans', weights: '500;600;700;800' },
      { family: 'DM Sans', weights: '400;500;600;700' },
    ],
  },
  {
    id: 'clean-contemporary',
    name: 'Clean Contemporary',
    previewLabel: 'Outfit + Public Sans',
    displayFont: 'Outfit',
    bodyFont: 'Public Sans',
    googleFonts: [
      { family: 'Outfit', weights: '500;600;700;800' },
      { family: 'Public Sans', weights: '400;500;600;700' },
    ],
  },
  {
    id: 'swiss-editorial',
    name: 'Swiss Editorial',
    previewLabel: 'Manrope + DM Sans',
    displayFont: 'Manrope',
    bodyFont: 'DM Sans',
    googleFonts: [
      { family: 'Manrope', weights: '600;700;800' },
      { family: 'DM Sans', weights: '400;500;600;700' },
    ],
  },
  {
    id: 'refined-heritage',
    name: 'Refined Heritage',
    previewLabel: 'Playfair Display + Plus Jakarta Sans',
    displayFont: 'Playfair Display',
    bodyFont: 'Plus Jakarta Sans',
    googleFonts: [
      { family: 'Playfair Display', weights: '600;700;800' },
      { family: 'Plus Jakarta Sans', weights: '400;500;600;700' },
    ],
  },
  {
    id: 'prestige-transcript',
    name: 'Prestige Transcript',
    previewLabel: 'Fraunces + Public Sans',
    displayFont: 'Fraunces',
    bodyFont: 'Public Sans',
    googleFonts: [
      { family: 'Fraunces', weights: '600;700' },
      { family: 'Public Sans', weights: '400;500;600;700' },
    ],
  },
  {
    id: 'classic-cbse',
    name: 'Classic CBSE Official',
    previewLabel: 'Rockwell + Aptos',
    displayFont: 'Rockwell',
    bodyFont: 'Aptos',
    googleFonts: [],
  },
];

export function applyEditorialFontPairing(
  template: ReportCardTemplateConfig,
  pairingId: EditorialFontPairingId
): ReportCardTemplateConfig {
  const pairing =
    EDITORIAL_FONT_PAIRINGS.find((p) => p.id === pairingId) || EDITORIAL_FONT_PAIRINGS[0];

  const existingFonts: CustomFontAsset[] = [...(template.customFonts || [])];
  for (const gf of pairing.googleFonts) {
    const alreadyExists = existingFonts.some(
      (f) => f.familyName.trim().toLowerCase() === gf.family.trim().toLowerCase()
    );
    if (!alreadyExists) {
      const encodedFamily = encodeURIComponent(gf.family).replace(/%20/g, '+');
      existingFonts.push({
        id: `gf-${gf.family.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
        familyName: gf.family,
        sourceType: 'google',
        cssUrl: `https://fonts.googleapis.com/css2?family=${encodedFamily}:wght@${gf.weights}&display=swap`,
        fallbackStack: 'sans-serif',
      });
    }
  }

  return {
    ...template,
    customFonts: existingFonts,
    typography: {
      ...template.typography,
      schoolNameFont: pairing.displayFont,
      affiliationFont: pairing.bodyFont,
      addressFont: pairing.bodyFont,
      bodyFont: pairing.bodyFont,
    },
    customBlocks: (template.customBlocks || []).map((b) => ({
      ...b,
      fontFamily: b.kind === 'banner' ? pairing.displayFont : pairing.bodyFont,
    })),
  };
}

/* ============================================================================
   3. PHASE 7 & 8 — PRECISION TABLE BORDERS, SOFT SHADING & CELL MERGE/SPLIT
   ============================================================================ */

export type ModernTableBorderPresetId =
  | 'modern-horizontal'
  | 'soft-grid'
  | 'header-accent'
  | 'outer-frame'
  | 'classic-grid'
  | 'none';

export interface ModernTableBorderPreset {
  id: ModernTableBorderPresetId;
  label: string;
  description: string;
}

export const MODERN_TABLE_BORDER_PRESETS: ModernTableBorderPreset[] = [
  {
    id: 'modern-horizontal',
    label: 'Modern Horizontal',
    description: 'Clean horizontal hairlines with zero vertical clutter',
  },
  {
    id: 'soft-grid',
    label: 'Soft Clean Grid',
    description: 'Light cool-slate 1px grid across all cells',
  },
  {
    id: 'header-accent',
    label: 'Header Accent Rule',
    description: '2px accent line below header + subtle row dividers',
  },
  {
    id: 'outer-frame',
    label: 'Outer Frame Only',
    description: 'Crisp outer box with open interior cells',
  },
  {
    id: 'classic-grid',
    label: 'Classic Black Grid',
    description: 'Official crisp 1px dark academic grid',
  },
  {
    id: 'none',
    label: 'Borderless',
    description: 'Clean open layout with no visible lines',
  },
];

export interface SoftCellShadingSwatch {
  label: string;
  bgHex: string;
  textHex?: string;
}

export const SOFT_CELL_SHADING_SWATCHES: SoftCellShadingSwatch[] = [
  { label: 'No Fill', bgHex: '' },
  { label: 'Slate Wash', bgHex: '#F8FAFC', textHex: '#0F172A' },
  { label: 'Soft Indigo', bgHex: '#EEF2FF', textHex: '#1E1B4B' },
  { label: 'Mint Wash', bgHex: '#F0FDFA', textHex: '#134E4A' },
  { label: 'Sky Tint', bgHex: '#EFF6FF', textHex: '#1E3A8A' },
  { label: 'Warm Sand', bgHex: '#FAF7F2', textHex: '#451A03' },
  { label: 'Soft Plum', bgHex: '#F5F3FF', textHex: '#2E1065' },
  { label: 'Soft Amber', bgHex: '#FFFBEB', textHex: '#78350F' },
  { label: 'Soft Blush', bgHex: '#FEF2F2', textHex: '#7F1D1D' },
  { label: 'Indigo Header', bgHex: '#3730A3', textHex: '#FFFFFF' },
  { label: 'Teal Header', bgHex: '#0F766E', textHex: '#FFFFFF' },
  { label: 'Navy Header', bgHex: '#1E3A5F', textHex: '#FFFFFF' },
];

const NO_EDGE: WordTableBorderEdge = { style: 'none', widthPx: 0, color: 'transparent' };

export function applyBorderPresetToTableBlock(
  block: WordCustomElementBlock,
  presetId: ModernTableBorderPresetId,
  accentColor = '#3730A3'
): WordCustomElementBlock {
  const rows = block.tableRows || [];
  const rowCount = rows.length;
  const colCount = rows[0]?.cells.length || 0;
  const nextMeta: Record<string, WordAdvancedTableCellMeta> = {
    ...(block.tableCellMeta || {}),
  };

  if (presetId === 'none') {
    for (let r = 0; r < rowCount; r++) {
      for (let c = 0; c < colCount; c++) {
        const key = `${r}:${c}`;
        nextMeta[key] = {
          ...(nextMeta[key] || {}),
          borders: { top: NO_EDGE, right: NO_EDGE, bottom: NO_EDGE, left: NO_EDGE },
        };
      }
    }
    return {
      ...block,
      borderStyle: 'none',
      borderWidthPx: 0,
      tableCellMeta: nextMeta,
    };
  }

  if (presetId === 'classic-grid' || presetId === 'soft-grid') {
    const color = presetId === 'classic-grid' ? '#0F172A' : '#CBD5E1';
    for (let r = 0; r < rowCount; r++) {
      for (let c = 0; c < colCount; c++) {
        const key = `${r}:${c}`;
        if (nextMeta[key]?.borders) {
          const rest = { ...nextMeta[key] };
          delete rest.borders;
          nextMeta[key] = rest;
        }
      }
    }
    return {
      ...block,
      borderStyle: 'single',
      borderWidthPx: 1,
      borderColor: color,
      tableCellMeta: nextMeta,
    };
  }

  const hairline: WordTableBorderEdge = { style: 'solid', widthPx: 1, color: '#CBD5E1' };
  const accentRule: WordTableBorderEdge = { style: 'solid', widthPx: 2, color: accentColor };

  for (let r = 0; r < rowCount; r++) {
    for (let c = 0; c < colCount; c++) {
      const key = `${r}:${c}`;
      if (presetId === 'modern-horizontal') {
        nextMeta[key] = {
          ...(nextMeta[key] || {}),
          borders: {
            top: r === 0 ? hairline : NO_EDGE,
            bottom: hairline,
            left: NO_EDGE,
            right: NO_EDGE,
          },
        };
      } else if (presetId === 'header-accent') {
        nextMeta[key] = {
          ...(nextMeta[key] || {}),
          borders: {
            top: NO_EDGE,
            bottom: r === 0 ? accentRule : hairline,
            left: NO_EDGE,
            right: NO_EDGE,
          },
        };
      } else if (presetId === 'outer-frame') {
        nextMeta[key] = {
          ...(nextMeta[key] || {}),
          borders: {
            top: r === 0 ? hairline : NO_EDGE,
            bottom: r === rowCount - 1 ? hairline : NO_EDGE,
            left: c === 0 ? hairline : NO_EDGE,
            right: c === colCount - 1 ? hairline : NO_EDGE,
          },
        };
      }
    }
  }

  return {
    ...block,
    borderStyle: presetId === 'outer-frame' ? 'single' : 'none',
    borderWidthPx: presetId === 'outer-frame' ? 1 : 0,
    borderColor: '#CBD5E1',
    tableCellMeta: nextMeta,
  };
}

export function applyCellStylingToRange(
  block: WordCustomElementBlock,
  range: TableCellRangeSelection,
  update: {
    bgColor?: string | null;
    textColor?: string | null;
    hAlign?: 'left' | 'center' | 'right';
    vAlign?: 'top' | 'middle' | 'bottom';
  }
): WordCustomElementBlock {
  const norm = normalizeCellRange(range);
  const nextCellStyles = { ...(block.cellStyles || {}) };
  const nextMeta = { ...(block.tableCellMeta || {}) };

  for (let r = norm.minRow; r <= norm.maxRow; r++) {
    for (let c = norm.minCol; c <= norm.maxCol; c++) {
      const key = `${r}:${c}`;
      const existingStyle = { ...(nextCellStyles[key] || {}) };
      if (update.bgColor !== undefined) {
        if (update.bgColor) existingStyle.bgColor = update.bgColor;
        else delete existingStyle.bgColor;
      }
      if (update.textColor !== undefined) {
        if (update.textColor) existingStyle.textColor = update.textColor;
        else delete existingStyle.textColor;
      }
      if (update.hAlign !== undefined) {
        existingStyle.align = update.hAlign;
      }
      nextCellStyles[key] = existingStyle;

      if (update.vAlign !== undefined) {
        nextMeta[key] = {
          ...(nextMeta[key] || {}),
          vAlign: update.vAlign,
        };
      }
    }
  }

  return {
    ...block,
    cellStyles: nextCellStyles,
    tableCellMeta: nextMeta,
  };
}

export function mergeSelectedTableCellsInBlock(
  block: WordCustomElementBlock,
  range: TableCellRangeSelection
): WordCustomElementBlock {
  const norm = normalizeCellRange(range);
  const rowSpan = norm.maxRow - norm.minRow + 1;
  const colSpan = norm.maxCol - norm.minCol + 1;
  if (rowSpan <= 1 && colSpan <= 1) return block;

  const anchorKey = `${norm.minRow}:${norm.minCol}`;
  const nextMeta: Record<string, WordAdvancedTableCellMeta> = {
    ...(block.tableCellMeta || {}),
  };

  for (let r = norm.minRow; r <= norm.maxRow; r++) {
    for (let c = norm.minCol; c <= norm.maxCol; c++) {
      const key = `${r}:${c}`;
      if (r === norm.minRow && c === norm.minCol) {
        const cleanAnchor = { ...(nextMeta[key] || {}) };
        delete cleanAnchor.mergedInto;
        nextMeta[key] = { ...cleanAnchor, rowSpan, colSpan };
      } else {
        const cleanSub = { ...(nextMeta[key] || {}) };
        delete cleanSub.rowSpan;
        delete cleanSub.colSpan;
        nextMeta[key] = { ...cleanSub, mergedInto: anchorKey };
      }
    }
  }

  return {
    ...block,
    tableCellMeta: nextMeta,
  };
}

export function splitSelectedTableCellInBlock(
  block: WordCustomElementBlock,
  rIdx: number,
  cIdx: number
): WordCustomElementBlock {
  const anchorKey = `${rIdx}:${cIdx}`;
  const meta = block.tableCellMeta?.[anchorKey];
  if (!meta || ((meta.rowSpan || 1) <= 1 && (meta.colSpan || 1) <= 1)) {
    return block;
  }

  const nextMeta: Record<string, WordAdvancedTableCellMeta> = {
    ...(block.tableCellMeta || {}),
  };

  const anchorCopy = { ...(nextMeta[anchorKey] || {}) };
  delete anchorCopy.rowSpan;
  delete anchorCopy.colSpan;
  nextMeta[anchorKey] = anchorCopy;

  for (const [k, val] of Object.entries(nextMeta)) {
    if (val.mergedInto === anchorKey) {
      const cleaned = { ...val };
      delete cleaned.mergedInto;
      nextMeta[k] = cleaned;
    }
  }

  return {
    ...block,
    tableCellMeta: nextMeta,
  };
}
