import { describe, expect, test } from 'bun:test';
import {
  findWordBoundsAtOffset,
  formatMergeTokenLabel,
  hydrateMustacheTokensToChips,
  resolveMergeTokenValue,
  serializeChipsToMustacheHtml,
} from './tiptap-merge-chip';

describe('Phase 1: Atomic Live Merge Chips & Exact Caret Helpers', () => {
  test('hydrates mustache tokens in text nodes without touching HTML attributes', () => {
    const input =
      '<p data-note="{{DoNotTouch}}">Student: <strong>{{Student_Name}}</strong> ({{Percentage}}%)</p>';
    const hydrated = hydrateMustacheTokensToChips(input);

    expect(hydrated).toContain('data-note="{{DoNotTouch}}"');
    expect(hydrated).toContain(
      '<span data-merge-token="Student_Name">{{Student_Name}}</span>'
    );
    expect(hydrated).toContain(
      '<span data-merge-token="Percentage">{{Percentage}}</span>'
    );
  });

  test('hydration is idempotent and does not double-wrap existing chips', () => {
    const once = hydrateMustacheTokensToChips('<p>Roll {{Roll_No}}</p>');
    const twice = hydrateMustacheTokensToChips(once);
    expect(twice).toBe(once);
  });

  test('round-trips hydrated chips cleanly back to canonical mustache HTML', () => {
    const original =
      '<h1>{{School_Name}}</h1><p>Name: {{Student_Name}} | Grade: {{Grade}}</p>';
    const hydrated = hydrateMustacheTokensToChips(original);
    const serialized = serializeChipsToMustacheHtml(hydrated);
    expect(serialized).toBe(original);
  });

  test('resolves live values and friendly labels cleanly', () => {
    const tokenMap = {
      '{{Student_Name}}': 'Ajinkya Balu Gurav',
      '{{Percentage}}': '94.5',
    };
    expect(resolveMergeTokenValue('Student_Name', tokenMap)).toBe('Ajinkya Balu Gurav');
    expect(resolveMergeTokenValue('{{Percentage}}', tokenMap)).toBe('94.5');
    expect(resolveMergeTokenValue('Unknown_Field', tokenMap)).toBe('{{Unknown_Field}}');
    expect(formatMergeTokenLabel('Student_Name')).toBe('Student Name');
    expect(formatMergeTokenLabel('Custom_Badge')).toBe('Custom Badge');
  });

  test('finds exact word boundaries for double-click caret selection', () => {
    const line = 'Saraswati Vidya Academy';
    expect(findWordBoundsAtOffset(line, 12)).toEqual({ start: 10, end: 15 }); // "Vidya"
    expect(findWordBoundsAtOffset(line, 0)).toEqual({ start: 0, end: 9 }); // "Saraswati"
    expect(findWordBoundsAtOffset(line, 23)).toEqual({ start: 16, end: 23 }); // "Academy"
  });
});
