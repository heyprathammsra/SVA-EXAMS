/**
 * Pure, scale-aware math helpers for Word Editor & Report Card table resizing,
 * proportional column preservation, row height clamping, and precision keyboard nudging.
 */

export const MIN_COL_WIDTH_PX = 32;
export const MIN_COL_WIDTH_PCT = 8;
export const MIN_ROW_HEIGHT_PX = 20;
export const MAX_ROW_HEIGHT_PX = 280;

/**
 * Proportionally scales existing ProseMirror `colwidth` pixel arrays when the
 * overall table width changes, preserving carefully tuned column ratios
 * (e.g., wide Subject column + compact Max/Obtained/Grade columns).
 */
export function scaleColumnWidthsProportionally(
  existingWidths: Array<number | null | undefined>,
  ratio: number,
  minWidthPx = MIN_COL_WIDTH_PX
): number[] {
  if (!Array.isArray(existingWidths) || existingWidths.length === 0) return [];
  const safeRatio = Number.isFinite(ratio) && ratio > 0.1 ? ratio : 1;
  return existingWidths.map((w) => {
    const base = typeof w === 'number' && Number.isFinite(w) && w > 0 ? w : 100;
    return Math.max(minWidthPx, Math.round(base * safeRatio));
  });
}

/**
 * Computes evenly distributed pixel column widths summing precisely to `totalWidthPx`
 * (absorbs rounding remainder into the last column to prevent sub-pixel drift).
 */
export function computeEqualColumnWidthsPx(
  colCount: number,
  totalWidthPx: number,
  minWidthPx = MIN_COL_WIDTH_PX
): number[] {
  const safeCols = Math.max(1, Math.min(20, Math.round(colCount)));
  const safeTotal = Math.max(safeCols * minWidthPx, Math.round(totalWidthPx));
  const base = Math.max(minWidthPx, Math.floor(safeTotal / safeCols));
  const result = Array.from({ length: safeCols }, () => base);
  const remainder = safeTotal - base * safeCols;
  if (remainder > 0) {
    result[safeCols - 1] += remainder;
  }
  return result;
}

/**
 * Computes evenly distributed percentage column widths summing cleanly to 100.0%.
 */
export function computeEqualColumnWidthsPct(colCount: number): number[] {
  const safeCols = Math.max(1, Math.min(20, Math.round(colCount)));
  const base = Math.floor((1000 / safeCols)) / 10;
  const result = Array.from({ length: safeCols }, () => base);
  const sumSoFar = Number((base * safeCols).toFixed(1));
  const remainder = Number((100 - sumSoFar).toFixed(1));
  result[safeCols - 1] = Number((result[safeCols - 1] + remainder).toFixed(1));
  return result;
}

/**
 * Resizes two adjacent columns in percentage units while preserving the exact
 * combined width of the pair and enforcing minimum column width bounds.
 */
export function computeAdjacentColumnPctResize(
  initialWidthsPct: number[],
  colIdx: number,
  deltaPct: number,
  minColPct = MIN_COL_WIDTH_PCT
): number[] {
  if (
    !Array.isArray(initialWidthsPct) ||
    colIdx < 0 ||
    colIdx >= initialWidthsPct.length - 1
  ) {
    return [...initialWidthsPct];
  }
  const leftStart = initialWidthsPct[colIdx];
  const rightStart = initialWidthsPct[colIdx + 1];
  const combined = leftStart + rightStart;
  const safeMin = Math.min(minColPct, combined / 2);

  const nextLeft = Math.max(
    safeMin,
    Math.min(combined - safeMin, leftStart + deltaPct)
  );
  const nextRight = combined - nextLeft;

  const updated = [...initialWidthsPct];
  updated[colIdx] = Number(nextLeft.toFixed(1));
  updated[colIdx + 1] = Number(nextRight.toFixed(1));
  return updated;
}

/** Clamps a dragged row height in pixels to a clean, print-safe integer range. */
export function clampRowHeightPx(
  rawPx: number,
  minPx = MIN_ROW_HEIGHT_PX,
  maxPx = MAX_ROW_HEIGHT_PX
): number {
  if (!Number.isFinite(rawPx)) return 32;
  return Math.max(minPx, Math.min(maxPx, Math.round(rawPx)));
}

/** Formats a pixel length alongside its millimeter print equivalent (96 DPI). */
export function formatPxWithMm(px: number): string {
  const safePx = Math.round(px);
  const mm = ((safePx / 96) * 25.4).toFixed(1);
  return `${safePx}px (${mm}mm)`;
}

/**
 * Precision keyboard nudge step in millimeters:
 * - Alt + Arrow = 0.25mm micro-precision
 * - Arrow = 1mm standard
 * - Shift + Arrow = 5mm coarse
 */
export function computeNudgeStepMm(mods: {
  shiftKey?: boolean;
  altKey?: boolean;
}): number {
  if (mods.altKey) return 0.25;
  if (mods.shiftKey) return 5;
  return 1;
}
