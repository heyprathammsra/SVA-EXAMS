import { describe, expect, test } from 'bun:test';
import {
  clampRowHeightPx,
  computeAdjacentColumnPctResize,
  computeEqualColumnWidthsPct,
  computeEqualColumnWidthsPx,
  computeNudgeStepMm,
  formatPxWithMm,
  scaleColumnWidthsProportionally,
} from './word-table-resize-math';

describe('Phases 2–5: Precision Nudging, Proportional Column Scaling & Row Heights', () => {
  test('scales tuned column widths proportionally without wiping ratios', () => {
    const scaledUp = scaleColumnWidthsProportionally([240, 80, 80], 1.25);
    expect(scaledUp).toEqual([300, 100, 100]);

    // Enforces minimum column width when scaling far down
    const scaledDown = scaleColumnWidthsProportionally([240, 40], 0.5, 32);
    expect(scaledDown).toEqual([120, 32]);
  });

  test('distributes pixel column widths evenly with exact total sum', () => {
    const widths = computeEqualColumnWidthsPx(3, 640);
    expect(widths).toEqual([213, 213, 214]);
    expect(widths.reduce((a, b) => a + b, 0)).toBe(640);
  });

  test('distributes percentage column widths evenly summing strictly to 100%', () => {
    const cols3 = computeEqualColumnWidthsPct(3);
    expect(cols3).toEqual([33.3, 33.3, 33.4]);
    expect(Number(cols3.reduce((a, b) => a + b, 0).toFixed(1))).toBe(100);

    const cols4 = computeEqualColumnWidthsPct(4);
    expect(cols4).toEqual([25, 25, 25, 25]);
  });

  test('resizes adjacent percentage columns without drifting total or collapsing columns', () => {
    const initial = [40, 30, 30];
    const resized = computeAdjacentColumnPctResize(initial, 0, 12.5, 8);
    expect(resized).toEqual([52.5, 17.5, 30]);
    expect(Number(resized.reduce((a, b) => a + b, 0).toFixed(1))).toBe(100);

    // Clamps safely against minimum column width
    const clamped = computeAdjacentColumnPctResize(initial, 0, 99, 8);
    expect(clamped).toEqual([62, 8, 30]);
  });

  test('clamps row heights cleanly and formats px + mm HUD readout', () => {
    expect(clampRowHeightPx(10)).toBe(20);
    expect(clampRowHeightPx(48.4)).toBe(48);
    expect(clampRowHeightPx(500)).toBe(280);
    expect(formatPxWithMm(48)).toBe('48px (12.7mm)');
  });

  test('computes precision keyboard nudge step (Alt=0.25mm, default=1mm, Shift=5mm)', () => {
    expect(computeNudgeStepMm({})).toBe(1);
    expect(computeNudgeStepMm({ altKey: true })).toBe(0.25);
    expect(computeNudgeStepMm({ shiftKey: true })).toBe(5);
  });
});
