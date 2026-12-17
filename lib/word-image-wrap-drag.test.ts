import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeAutoWrapWidthPx,
  computeDraggedWordImageInAnchor,
  computeDraggedWordImagePosition,
  isFloatingWordImageWrap,
  normalizeWordImageWrapMode,
  shouldUseBlockFloatFlow,
  wrapModeToLegacyAlign,
} from './word-image-wrap-drag';

test('normalizeWordImageWrapMode respects explicit wrap modes and maps legacy align values', () => {
  assert.equal(normalizeWordImageWrapMode('behind-text', 'center'), 'behind-text');
  assert.equal(normalizeWordImageWrapMode('in-front-of-text', 'inline'), 'in-front-of-text');
  assert.equal(normalizeWordImageWrapMode('square-left', null), 'square-left');
  assert.equal(normalizeWordImageWrapMode(null, 'left'), 'square-left');
  assert.equal(normalizeWordImageWrapMode(null, 'right'), 'square-right');
  assert.equal(normalizeWordImageWrapMode(null, 'center'), 'top-bottom');
  assert.equal(normalizeWordImageWrapMode(undefined, undefined), 'inline');
});

test('wrapModeToLegacyAlign and isFloatingWordImageWrap classify modes accurately', () => {
  assert.equal(wrapModeToLegacyAlign('square-left'), 'left');
  assert.equal(wrapModeToLegacyAlign('square-right'), 'right');
  assert.equal(wrapModeToLegacyAlign('top-bottom'), 'center');
  assert.equal(wrapModeToLegacyAlign('inline'), 'inline');

  assert.equal(isFloatingWordImageWrap('in-front-of-text'), true);
  assert.equal(isFloatingWordImageWrap('behind-text'), true);
  assert.equal(isFloatingWordImageWrap('square-left'), false);
  assert.equal(isFloatingWordImageWrap('inline'), false);
});

test('computeAutoWrapWidthPx shrinks unconstrained or overly wide images for square wrapping', () => {
  assert.equal(computeAutoWrapWidthPx(null, 640, 'square-left'), 269);
  assert.equal(computeAutoWrapWidthPx(600, 640, 'square-right'), 269);
  // Already narrow images preserve user width
  assert.equal(computeAutoWrapWidthPx(180, 640, 'square-left'), 180);
  // Non-square modes preserve width as-is
  assert.equal(computeAutoWrapWidthPx(520, 640, 'top-bottom'), 520);
  assert.equal(computeAutoWrapWidthPx(null, 640, 'inline'), null);
});

test('computeDraggedWordImagePosition compensates zoom, clamps bounds, and snaps to margins/center', () => {
  // 50% zoom: 50px screen drag -> 100px document delta
  const moved = computeDraggedWordImagePosition({
    startX: 40,
    startY: 50,
    dxPx: 50,
    dyPx: 30,
    scale: 0.5,
    imgWidth: 180,
    imgHeight: 120,
    containerWidth: 640,
    containerHeight: 800,
  });
  assert.equal(moved.posX, 140);
  assert.equal(moved.posY, 110);
  assert.equal(moved.snappedCenterX, false);

  // Magnetic center snap: container 640, img 200 -> center is 220
  const centered = computeDraggedWordImagePosition({
    startX: 215,
    startY: 100,
    dxPx: 2,
    dyPx: 0,
    scale: 1,
    imgWidth: 200,
    imgHeight: 120,
    containerWidth: 640,
    containerHeight: 800,
  });
  assert.equal(centered.posX, 220);
  assert.equal(centered.snappedCenterX, true);
  assert.equal(centered.snapLabel, 'Center');

  // Left margin snap
  const leftSnap = computeDraggedWordImagePosition({
    startX: 3,
    startY: 40,
    dxPx: 0,
    dyPx: 0,
    scale: 1,
    imgWidth: 160,
    imgHeight: 100,
    containerWidth: 640,
    containerHeight: 800,
  });
  assert.equal(leftSnap.posX, 0);
  assert.equal(leftSnap.snapLabel, 'Left Margin');

  // Extreme negative clamp
  const clamped = computeDraggedWordImagePosition({
    startX: 10,
    startY: 10,
    dxPx: -400,
    dyPx: -300,
    scale: 1,
    imgWidth: 160,
    imgHeight: 100,
    containerWidth: 640,
    containerHeight: 800,
  });
  assert.equal(clamped.posX, -24);
  assert.equal(clamped.posY, -16);
});

test('shouldUseBlockFloatFlow detects flow blocks with square-left or square-right wrapping', () => {
  assert.equal(shouldUseBlockFloatFlow([{ layoutMode: 'flow', wrapMode: 'inline' }]), false);
  assert.equal(shouldUseBlockFloatFlow([{ layoutMode: 'free', wrapMode: 'square-left' }]), false);
  assert.equal(
    shouldUseBlockFloatFlow([
      { layoutMode: 'flow', wrapMode: 'square-left' },
      { layoutMode: 'flow', wrapMode: 'inline' },
    ]),
    true
  );
  assert.equal(
    shouldUseBlockFloatFlow([{ layoutMode: 'flow', wrapMode: 'square-right' }]),
    true
  );
});

test('computeDraggedWordImageInAnchor translates table-cell containing block offsets without teleporting', () => {
  // Image sits inside a <td> located at (400, 500) relative to .ProseMirror, with local start (8, 12).
  // Dragging (-100, -80) at scale=1 should move page position from (408, 512) -> (308, 432),
  // yielding anchor-relative CSS left=-92, top=-68 (zero teleportation, free drag outside cell).
  const dragged = computeDraggedWordImageInAnchor({
    startX: 8,
    startY: 12,
    anchorOffsetX: 400,
    anchorOffsetY: 500,
    dxPx: -100,
    dyPx: -80,
    scale: 1,
    imgWidth: 160,
    imgHeight: 120,
    containerWidth: 640,
    containerHeight: 800,
  });
  assert.equal(dragged.pageX, 308);
  assert.equal(dragged.pageY, 432);
  assert.equal(dragged.posX, -92);
  assert.equal(dragged.posY, -68);

  // Dragging near page horizontal center ((640 - 160) / 2 = 240) snaps in page space and adjusts posX cleanly
  const snapped = computeDraggedWordImageInAnchor({
    startX: 8,
    startY: 12,
    anchorOffsetX: 400,
    anchorOffsetY: 500,
    dxPx: -165, // 408 - 165 = 243 -> within 7px of center 240
    dyPx: 0,
    scale: 1,
    imgWidth: 160,
    imgHeight: 120,
    containerWidth: 640,
    containerHeight: 800,
  });
  assert.equal(snapped.pageX, 240);
  assert.equal(snapped.posX, -160);
  assert.equal(snapped.snappedCenterX, true);
  assert.equal(snapped.snapLabel, 'Center');
});

