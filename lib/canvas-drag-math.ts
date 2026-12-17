export const MM_TO_PX = 3.7795275591;
export const PX_TO_MM = 1 / MM_TO_PX;

export type PhotoBoxShape = 'rect' | 'rounded' | 'circle' | 'oval';
export type ResizeHandleDirection = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';

export interface SnapCanvasPositionInput {
  rawXMm: number;
  rawYMm: number;
  boxWidthMm: number;
  boxHeightMm: number;
  paperWidthMm: number;
  paperHeightMm: number;
  margins: {
    topMm: number;
    rightMm: number;
    bottomMm: number;
    leftMm: number;
  };
  siblingAnchors?: Array<{
    xMm?: number;
    yMm?: number;
    widthMm?: number;
    heightMm?: number;
  }>;
  snapThresholdMm?: number;
}

export interface SnapCanvasPositionResult {
  xMm: number;
  yMm: number;
  snapCenterX: boolean;
  snapMiddleY: boolean;
  snapMarginEdge: 'left' | 'right' | null;
  snapSiblingYMm: number | null;
}

function roundHalfMm(value: number): number {
  return Math.round(value * 2) / 2;
}

/**
 * Computes clamped page coordinates in millimeters with magnetic alignment snapping
 * to page center, left/right/top margins, and sibling visual elements (e.g., Logo <-> Student Photo).
 */
export function computeSnappedCanvasPosition(
  input: SnapCanvasPositionInput
): SnapCanvasPositionResult {
  const threshold = input.snapThresholdMm ?? 2.5;
  const maxX = Math.max(0, input.paperWidthMm - Math.max(8, input.boxWidthMm));
  const maxY = Math.max(0, input.paperHeightMm - Math.max(8, input.boxHeightMm));

  let xMm = Math.max(0, Math.min(maxX, roundHalfMm(input.rawXMm)));
  let yMm = Math.max(0, Math.min(maxY, roundHalfMm(input.rawYMm)));

  let snapCenterX = false;
  let snapMiddleY = false;
  let snapMarginEdge: 'left' | 'right' | null = null;
  let snapSiblingYMm: number | null = null;

  // Horizontal magnetic snaps: page center -> left margin -> right margin
  const centerTargetX = (input.paperWidthMm - input.boxWidthMm) / 2;
  const leftMarginX = input.margins.leftMm;
  const rightMarginX = Math.max(0, input.paperWidthMm - input.margins.rightMm - input.boxWidthMm);

  if (Math.abs(xMm - centerTargetX) <= threshold) {
    xMm = roundHalfMm(Math.max(0, Math.min(maxX, centerTargetX)));
    snapCenterX = true;
  } else if (Math.abs(xMm - leftMarginX) <= threshold) {
    xMm = roundHalfMm(Math.max(0, Math.min(maxX, leftMarginX)));
    snapMarginEdge = 'left';
  } else if (Math.abs(xMm - rightMarginX) <= threshold) {
    xMm = roundHalfMm(Math.max(0, Math.min(maxX, rightMarginX)));
    snapMarginEdge = 'right';
  }

  // Vertical magnetic snaps: page middle -> top margin -> sibling top alignment
  const middleTargetY = (input.paperHeightMm - input.boxHeightMm) / 2;
  if (Math.abs(yMm - middleTargetY) <= threshold) {
    yMm = roundHalfMm(Math.max(0, Math.min(maxY, middleTargetY)));
    snapMiddleY = true;
  } else if (Math.abs(yMm - input.margins.topMm) <= threshold) {
    yMm = roundHalfMm(Math.max(0, Math.min(maxY, input.margins.topMm)));
    snapSiblingYMm = yMm;
  } else if (Array.isArray(input.siblingAnchors)) {
    for (const sib of input.siblingAnchors) {
      if (typeof sib.yMm === 'number' && Math.abs(yMm - sib.yMm) <= threshold) {
        yMm = roundHalfMm(Math.max(0, Math.min(maxY, sib.yMm)));
        snapSiblingYMm = yMm;
        break;
      }
    }
  }

  return {
    xMm,
    yMm,
    snapCenterX,
    snapMiddleY,
    snapMarginEdge,
    snapSiblingYMm,
  };
}

export interface ResizeBoxInput {
  mode: ResizeHandleDirection;
  startWidthPx: number;
  startHeightPx: number;
  startXMm: number;
  startYMm: number;
  dxPx: number;
  dyPx: number;
  lockAspectRatio?: boolean;
  minWidthPx?: number;
  maxWidthPx?: number;
  minHeightPx?: number;
  maxHeightPx?: number;
  paperWidthMm: number;
  paperHeightMm: number;
}

export interface ResizeBoxResult {
  widthPx: number;
  heightPx: number;
  xMm: number;
  yMm: number;
}

/**
 * Computes new box size and anchored top-left mm coordinates for any of the 8 resize handles.
 * Supports optional Shift aspect-ratio lock for corner handles.
 */
export function computeResizedBoxDimensions(input: ResizeBoxInput): ResizeBoxResult {
  const minW = input.minWidthPx ?? 36;
  const maxW = input.maxWidthPx ?? 260;
  const minH = input.minHeightPx ?? 36;
  const maxH = input.maxHeightPx ?? 300;
  const aspect = input.startHeightPx > 0 ? input.startWidthPx / input.startHeightPx : 1;

  let nextW = input.startWidthPx;
  let nextH = input.startHeightPx;

  const affectsE = input.mode === 'e' || input.mode === 'ne' || input.mode === 'se';
  const affectsW = input.mode === 'w' || input.mode === 'nw' || input.mode === 'sw';
  const affectsS = input.mode === 's' || input.mode === 'se' || input.mode === 'sw';
  const affectsN = input.mode === 'n' || input.mode === 'ne' || input.mode === 'nw';

  if (affectsE) nextW = input.startWidthPx + input.dxPx;
  if (affectsW) nextW = input.startWidthPx - input.dxPx;
  if (affectsS) nextH = input.startHeightPx + input.dyPx;
  if (affectsN) nextH = input.startHeightPx - input.dyPx;

  const isCorner = (affectsE || affectsW) && (affectsN || affectsS);
  if (input.lockAspectRatio && isCorner && aspect > 0) {
    const scaleW = nextW / Math.max(1, input.startWidthPx);
    const scaleH = nextH / Math.max(1, input.startHeightPx);
    const uniformScale = Math.abs(scaleW - 1) >= Math.abs(scaleH - 1) ? scaleW : scaleH;
    nextW = input.startWidthPx * uniformScale;
    nextH = nextW / aspect;
  }

  nextW = Math.max(minW, Math.min(maxW, Math.round(nextW)));
  nextH = Math.max(minH, Math.min(maxH, Math.round(nextH)));

  // Keep opposite edge anchored when resizing from north or west handles
  const deltaWMm = (nextW - input.startWidthPx) * PX_TO_MM;
  const deltaHMm = (nextH - input.startHeightPx) * PX_TO_MM;

  let xMm = affectsW ? input.startXMm - deltaWMm : input.startXMm;
  let yMm = affectsN ? input.startYMm - deltaHMm : input.startYMm;

  const maxX = Math.max(0, input.paperWidthMm - nextW * PX_TO_MM);
  const maxY = Math.max(0, input.paperHeightMm - nextH * PX_TO_MM);
  xMm = Math.max(0, Math.min(maxX, roundHalfMm(xMm)));
  yMm = Math.max(0, Math.min(maxY, roundHalfMm(yMm)));

  return { widthPx: nextW, heightPx: nextH, xMm, yMm };
}

export function getPhotoBoxRadiusCss(shape: PhotoBoxShape | undefined): string {
  switch (shape) {
    case 'rounded':
      return '10px';
    case 'circle':
      return '9999px';
    case 'oval':
      return '50% / 50%';
    default:
      return '0px';
  }
}

export function sanitizePhotoBoxShape(value: unknown): PhotoBoxShape {
  if (value === 'rect' || value === 'rounded' || value === 'circle' || value === 'oval') {
    return value;
  }
  return 'rect';
}
