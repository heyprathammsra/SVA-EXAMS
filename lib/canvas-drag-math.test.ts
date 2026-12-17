import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeResizedBoxDimensions,
  computeSnappedCanvasPosition,
  getPhotoBoxRadiusCss,
  sanitizePhotoBoxShape,
} from './canvas-drag-math';

test('computeSnappedCanvasPosition snaps horizontally to page center, left margin, and right margin', () => {
  const base = {
    boxWidthMm: 20,
    boxHeightMm: 22,
    paperWidthMm: 210,
    paperHeightMm: 297,
    margins: { topMm: 10, rightMm: 12, bottomMm: 10, leftMm: 12 },
  };

  // Center X target = (210 - 20) / 2 = 95mm
  const centerSnap = computeSnappedCanvasPosition({ ...base, rawXMm: 96.2, rawYMm: 40 });
  assert.equal(centerSnap.snapCenterX, true);
  assert.equal(centerSnap.xMm, 95);

  // Left margin target = 12mm
  const leftSnap = computeSnappedCanvasPosition({ ...base, rawXMm: 13.4, rawYMm: 40 });
  assert.equal(leftSnap.snapMarginEdge, 'left');
  assert.equal(leftSnap.xMm, 12);

  // Right margin target = 210 - 12 - 20 = 178mm
  const rightSnap = computeSnappedCanvasPosition({ ...base, rawXMm: 176.5, rawYMm: 40 });
  assert.equal(rightSnap.snapMarginEdge, 'right');
  assert.equal(rightSnap.xMm, 178);
});

test('computeSnappedCanvasPosition snaps vertically to sibling anchor (Logo <-> Student Photo top edge)', () => {
  const res = computeSnappedCanvasPosition({
    rawXMm: 165,
    rawYMm: 26.2,
    boxWidthMm: 19,
    boxHeightMm: 22,
    paperWidthMm: 210,
    paperHeightMm: 297,
    margins: { topMm: 10, rightMm: 12, bottomMm: 10, leftMm: 12 },
    siblingAnchors: [{ xMm: 14, yMm: 25, widthMm: 18, heightMm: 18 }],
  });
  assert.equal(res.yMm, 25);
  assert.equal(res.snapSiblingYMm, 25);
});

test('computeResizedBoxDimensions anchors opposite edge on west/north handles and supports Shift aspect lock', () => {
  // Dragging west handle left by 19px expands width and shifts xMm left
  const west = computeResizedBoxDimensions({
    mode: 'w',
    startWidthPx: 70,
    startHeightPx: 82,
    startXMm: 160,
    startYMm: 20,
    dxPx: -19,
    dyPx: 0,
    paperWidthMm: 210,
    paperHeightMm: 297,
  });
  assert.equal(west.widthPx, 89);
  assert.equal(west.heightPx, 82);
  assert.ok(west.xMm < 160);

  // Dragging se handle with Shift aspect-ratio lock keeps original 70:82 proportion
  const locked = computeResizedBoxDimensions({
    mode: 'se',
    startWidthPx: 70,
    startHeightPx: 82,
    startXMm: 140,
    startYMm: 20,
    dxPx: 35,
    dyPx: 5,
    lockAspectRatio: true,
    paperWidthMm: 210,
    paperHeightMm: 297,
  });
  assert.equal(locked.widthPx, 105);
  assert.equal(locked.heightPx, 123);
});

test('photo box shape helpers sanitize unknown values and return expected border radii', () => {
  assert.equal(sanitizePhotoBoxShape('circle'), 'circle');
  assert.equal(sanitizePhotoBoxShape('oval'), 'oval');
  assert.equal(sanitizePhotoBoxShape('hexagon'), 'rect');
  assert.equal(getPhotoBoxRadiusCss('rect'), '0px');
  assert.equal(getPhotoBoxRadiusCss('rounded'), '10px');
  assert.equal(getPhotoBoxRadiusCss('circle'), '9999px');
  assert.equal(getPhotoBoxRadiusCss('oval'), '50% / 50%');
});
