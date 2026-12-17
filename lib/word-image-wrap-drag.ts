import type { WordTextWrapMode } from './report-card-template';

export type LegacyWordImageAlign = 'inline' | 'left' | 'center' | 'right';

const VALID_WRAP_MODES: ReadonlySet<WordTextWrapMode> = new Set([
  'inline',
  'square-left',
  'square-right',
  'top-bottom',
  'behind-text',
  'in-front-of-text',
]);

/**
 * Normalizes a TipTap WordImage node's wrap mode from either explicit `data-wrap`
 * or legacy `data-align` attributes so older saved documents stay 100% compatible.
 */
export function normalizeWordImageWrapMode(
  rawWrap?: string | null,
  rawAlign?: string | null
): WordTextWrapMode {
  if (rawWrap && VALID_WRAP_MODES.has(rawWrap as WordTextWrapMode)) {
    return rawWrap as WordTextWrapMode;
  }
  switch (rawAlign) {
    case 'left':
      return 'square-left';
    case 'right':
      return 'square-right';
    case 'center':
      return 'top-bottom';
    default:
      return 'inline';
  }
}

/**
 * Maps a rich WordTextWrapMode back to legacy `data-align` for backward-compatible
 * HTML / DOCX pipelines that inspect `data-align`.
 */
export function wrapModeToLegacyAlign(mode: WordTextWrapMode): LegacyWordImageAlign {
  switch (mode) {
    case 'square-left':
      return 'left';
    case 'square-right':
      return 'right';
    case 'top-bottom':
    case 'behind-text':
    case 'in-front-of-text':
      return 'center';
    case 'inline':
    default:
      return 'inline';
  }
}

/**
 * Returns true when an image uses absolute page-relative coordinates
 * (free dragging over or behind document text).
 */
export function isFloatingWordImageWrap(mode: WordTextWrapMode): boolean {
  return mode === 'in-front-of-text' || mode === 'behind-text';
}

/**
 * When a user turns on Square Left or Square Right wrapping on a wide/unconstrained
 * image, automatically constrain its width to ~42% of the text column so surrounding
 * paragraph text immediately has generous room to wrap beside the image.
 */
export function computeAutoWrapWidthPx(
  currentWidthPx: number | null | undefined,
  containerWidthPx: number,
  mode: WordTextWrapMode
): number | null {
  if (mode !== 'square-left' && mode !== 'square-right') {
    return typeof currentWidthPx === 'number' && Number.isFinite(currentWidthPx)
      ? Math.round(currentWidthPx)
      : null;
  }
  const safeContainer = Math.max(240, Math.round(containerWidthPx || 640));
  const maxComfortWrapWidth = Math.round(safeContainer * 0.56);
  const defaultWrapWidth = Math.max(120, Math.min(340, Math.round(safeContainer * 0.42)));

  if (
    typeof currentWidthPx !== 'number' ||
    !Number.isFinite(currentWidthPx) ||
    currentWidthPx <= 0 ||
    currentWidthPx > maxComfortWrapWidth
  ) {
    return defaultWrapWidth;
  }
  return Math.round(currentWidthPx);
}

export interface DraggedWordImageInput {
  startX: number;
  startY: number;
  dxPx: number;
  dyPx: number;
  scale: number;
  imgWidth: number;
  imgHeight: number;
  containerWidth: number;
  containerHeight: number;
  snapThresholdPx?: number;
}

export interface DraggedWordImageResult {
  posX: number;
  posY: number;
  snapLabel: string;
  snappedCenterX: boolean;
}

/**
 * Computes clamped, zoom-compensated, magnetically snapped (X, Y) page coordinates
 * when dragging a floating image inside the Continuous Word Editor surface.
 */
export function computeDraggedWordImagePosition(
  input: DraggedWordImageInput
): DraggedWordImageResult {
  const safeScale = Math.max(0.25, input.scale || 1);
  const safeContainerW = Math.max(200, input.containerWidth || 640);
  const safeContainerH = Math.max(200, input.containerHeight || 760);
  const safeImgW = Math.max(32, input.imgWidth || 160);
  const safeImgH = Math.max(32, input.imgHeight || 120);
  const threshold = input.snapThresholdPx ?? 7;

  const rawX = input.startX + input.dxPx / safeScale;
  const rawY = input.startY + input.dyPx / safeScale;

  const minX = -24;
  const maxX = Math.max(24, safeContainerW - Math.min(safeImgW, 48));
  const minY = -16;
  const maxY = Math.max(160, safeContainerH + 220 - Math.min(safeImgH, 48));

  let posX = Math.round(Math.max(minX, Math.min(maxX, rawX)));
  const posY = Math.round(Math.max(minY, Math.min(maxY, rawY)));

  const leftEdge = 0;
  const centerEdge = Math.round((safeContainerW - safeImgW) / 2);
  const rightEdge = Math.round(safeContainerW - safeImgW);

  let snapLabel = '';
  let snappedCenterX = false;

  if (Math.abs(posX - centerEdge) <= threshold) {
    posX = centerEdge;
    snapLabel = 'Center';
    snappedCenterX = true;
  } else if (Math.abs(posX - leftEdge) <= threshold) {
    posX = leftEdge;
    snapLabel = 'Left Margin';
  } else if (Math.abs(posX - rightEdge) <= threshold) {
    posX = rightEdge;
    snapLabel = 'Right Margin';
  }

  return {
    posX,
    posY,
    snapLabel,
    snappedCenterX,
  };
}

export interface DraggedWordImageInAnchorInput extends DraggedWordImageInput {
  /** Offset (in unscaled CSS px) of the positioning ancestor's padding-box relative to the page root (.ProseMirror). */
  anchorOffsetX: number;
  anchorOffsetY: number;
}

export interface DraggedWordImageInAnchorResult extends DraggedWordImageResult {
  /** Page-relative coordinates (for HUD display and page-wide magnetic snapping). */
  pageX: number;
  pageY: number;
}

/**
 * Computes dragged floating image CSS coordinates (`posX`, `posY`) relative to its actual
 * CSS containing block (e.g. a `<td>` or `.ProseMirror`), while clamping and magnetically
 * snapping across the entire document page surface without teleportation.
 */
export function computeDraggedWordImageInAnchor(
  input: DraggedWordImageInAnchorInput
): DraggedWordImageInAnchorResult {
  const anchorX = Number.isFinite(input.anchorOffsetX) ? input.anchorOffsetX : 0;
  const anchorY = Number.isFinite(input.anchorOffsetY) ? input.anchorOffsetY : 0;

  const pageResult = computeDraggedWordImagePosition({
    ...input,
    startX: input.startX + anchorX,
    startY: input.startY + anchorY,
  });

  return {
    posX: Math.round(pageResult.posX - anchorX),
    posY: Math.round(pageResult.posY - anchorY),
    pageX: pageResult.posX,
    pageY: pageResult.posY,
    snapLabel: pageResult.snapLabel,
    snappedCenterX: pageResult.snappedCenterX,
  };
}

/**
 * Finds the actual CSS containing block (`position !== 'static'`) that `position: absolute`
 * will resolve against within `pageRoot` (e.g. a `<td>` inside a Word table, or `pageRoot` itself).
 */
export function findFloatingContainingBlock(
  wrapperEl: HTMLElement,
  pageRoot: HTMLElement
): HTMLElement {
  let cur: HTMLElement | null = wrapperEl.parentElement;
  while (cur && cur !== pageRoot) {
    const pos = typeof window !== 'undefined' ? window.getComputedStyle(cur).position : '';
    if (pos && pos !== 'static') {
      return cur;
    }
    cur = cur.parentElement;
  }
  return pageRoot;
}

/**
 * Resolves visual zoom scale, containing-block offset relative to `pageRoot`, and
 * initial CSS `left`/`top` coordinates matching `wrapperEl`'s current on-screen position.
 */
export function resolveFloatingAnchorGeometry(
  wrapperEl: HTMLElement,
  pageRoot: HTMLElement
): {
  anchorEl: HTMLElement;
  scale: number;
  anchorOffsetX: number;
  anchorOffsetY: number;
  initialPosX: number;
  initialPosY: number;
} {
  const pmRect = pageRoot.getBoundingClientRect();
  const pmOffsetW = pageRoot.offsetWidth || 640;
  const scale = Math.max(0.25, pmRect.width / Math.max(1, pmOffsetW));
  const anchorEl = findFloatingContainingBlock(wrapperEl, pageRoot);
  const anchorRect = anchorEl.getBoundingClientRect();
  const anchorPadLeft = anchorRect.left + (anchorEl.clientLeft || 0) * scale;
  const anchorPadTop = anchorRect.top + (anchorEl.clientTop || 0) * scale;
  const elRect = wrapperEl.getBoundingClientRect();
  return {
    anchorEl,
    scale,
    anchorOffsetX: (anchorPadLeft - pmRect.left) / scale,
    anchorOffsetY: (anchorPadTop - pmRect.top) / scale,
    initialPosX: Math.round((elRect.left - anchorPadLeft) / scale),
    initialPosY: Math.round((elRect.top - anchorPadTop) / scale),
  };
}

/**
 * Determines whether a Report Card placement container must use block float flow
 * (`flow-root`) instead of CSS Flexbox so `float: left` / `float: right` text wrapping
 * actually takes effect across sibling blocks.
 */
export function shouldUseBlockFloatFlow(
  blocks: ReadonlyArray<{ layoutMode?: string; wrapMode?: string }>
): boolean {
  return blocks.some(
    (b) =>
      b.layoutMode !== 'free' &&
      (b.wrapMode === 'square-left' || b.wrapMode === 'square-right')
  );
}
