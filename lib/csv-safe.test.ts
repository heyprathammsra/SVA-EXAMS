import { test } from 'node:test';
import assert from 'node:assert/strict';
import { escapeCsvCell, buildCsvDocument } from './csv-safe';

test('escapeCsvCell neutralizes leading spreadsheet formula characters', () => {
  assert.equal(escapeCsvCell('=SUM(A1:A10)'), `"'=SUM(A1:A10)"`);
  assert.equal(escapeCsvCell('+cmd|calc'), `"'+cmd|calc"`);
  assert.equal(escapeCsvCell('-2+3'), `"'-2+3"`);
  assert.equal(escapeCsvCell('@IMPORTXML'), `"'@IMPORTXML"`);
  assert.equal(escapeCsvCell('\t=1+1'), `"'\t=1+1"`);
  assert.equal(escapeCsvCell('\r=1+1'), `"'\r=1+1"`);
});

test('escapeCsvCell properly escapes quotes, commas, newlines, and nullish values', () => {
  assert.equal(escapeCsvCell('Hello, "World"'), '"Hello, ""World"""');
  assert.equal(escapeCsvCell('Line 1\nLine 2'), '"Line 1\nLine 2"');
  assert.equal(escapeCsvCell(null), '""');
  assert.equal(escapeCsvCell(undefined), '""');
  assert.equal(escapeCsvCell(42), '"42"');
  assert.equal(escapeCsvCell('Normal Student Name'), '"Normal Student Name"');
});

test('buildCsvDocument formats RFC 4180 CRLF lines with formula protection', () => {
  const csv = buildCsvDocument(
    ['Section', 'Student', 'Score'],
    [
      ['Sparkle', '=HYPERLINK("http://evil")', 95],
      ['Diamond', 'Aarav, "Jr."', 88],
    ]
  );

  const lines = csv.split('\r\n');
  assert.equal(lines.length, 3);
  assert.equal(lines[0], '"Section","Student","Score"');
  assert.equal(lines[1], '"Sparkle","\'=HYPERLINK(""http://evil"")","95"');
  assert.equal(lines[2], '"Diamond","Aarav, ""Jr.""","88"');
});
