import { describe, expect, it } from 'bun:test';
import JSZip from 'jszip';
import { SqliteSchoolDatabaseAdapter } from './db/sqlite-adapter';
import {
  DEFAULT_SCHOOL_DOCUMENT_PAGE_SETUP,
  sanitizeSchoolDocumentInput,
} from './school-documents';
import {
  exportSchoolDocumentToDocxBlob,
  parseDocxArrayBufferToRichDocument,
} from './word-docx-ooxml';
import { cleanPastedWordHtml, computeWordDocumentStats } from './word-paste-cleaner';

describe('Word Editor Studio Upgrade (Paste, Saved Docs SQLite, High-Fidelity .docx)', () => {
  it('cleans pasted Microsoft Word and Google Docs HTML while preserving rich formatting', () => {
    const dirtyWordHtml = `
      <!--[if gte mso 9]><xml><w:WordDocument></w:WordDocument></xml><![endif]-->
      <style>.MsoNormal { font-size: 11pt; }</style>
      <script>alert('xss')</script>
      <b id="docs-internal-guid-abc123" style="font-weight:normal;">
        <p class="MsoNormal" style="mso-margin-top-alt: auto; text-align: center; color: #185ABD;">
          <strong>Annual School Circular</strong><o:p></o:p>
        </p>
        <p style="background-image: url(javascript:evil());" onclick="steal()">
          Visit <a href="javascript:alert(1)">bad</a> and <a href="https://example.org">good</a>.
        </p>
      </b>
    `;
    const cleaned = cleanPastedWordHtml(dirtyWordHtml);
    expect(cleaned).not.toContain('<script');
    expect(cleaned).not.toContain('mso-margin');
    expect(cleaned).not.toContain('onclick=');
    expect(cleaned).not.toContain('javascript:');
    expect(cleaned).not.toContain('docs-internal-guid');
    expect(cleaned).toContain('Annual School Circular');
    expect(cleaned).toContain('text-align: center');
    expect(cleaned).toContain('color: #185ABD');
    expect(cleaned).toContain('https://example.org');
  });

  it('computes accurate document statistics including explicit page breaks and tables', () => {
    const html = `
      <h1>Parent Notice</h1>
      <p>Classes resume on Monday morning at eight.</p>
      <table><tbody><tr><th>Class</th><th>Time</th></tr><tr><td>VIII</td><td>8:30 AM</td></tr></tbody></table>
      <hr data-word-page-break="true" />
      <p>Second page details here.</p>
    `;
    const stats = computeWordDocumentStats(html);
    expect(stats.words).toBeGreaterThanOrEqual(14);
    expect(stats.tables).toBe(1);
    expect(stats.explicitPageBreaks).toBe(1);
  });

  it('persists Saved School Documents in SQLite without disturbing existing templates', () => {
    const db = new SqliteSchoolDatabaseAdapter(':memory:');
    try {
      const sanitized = sanitizeSchoolDocumentInput(
        {
          title: 'PTM Circular 2026',
          category: 'circular',
          htmlContent: '<h1>PTM Notice</h1><p>Please attend at 9 AM.</p><script>bad()</script>',
          pageSetup: {
            ...DEFAULT_SCHOOL_DOCUMENT_PAGE_SETUP,
            headerText: 'Swami Vivekanand Academy',
            footerText: 'Official Notice',
            showPageNumbers: true,
          },
        },
        'admin'
      );
      expect(sanitized).not.toBeNull();
      expect(sanitized!.htmlContent).not.toContain('<script');

      db.upsertSchoolDocument(sanitized!);
      const list = db.listSchoolDocuments();
      expect(list.length).toBe(1);
      expect(list[0].title).toBe('PTM Circular 2026');
      expect(list[0].category).toBe('circular');
      expect(list[0].pageSetup.headerText).toBe('Swami Vivekanand Academy');

      const fetched = db.getSchoolDocumentById(sanitized!.id);
      expect(fetched?.id).toBe(sanitized!.id);
      expect(fetched?.wordCount).toBeGreaterThanOrEqual(7);

      expect(db.deleteSchoolDocument(sanitized!.id)).toBe(true);
      expect(db.listSchoolDocuments().length).toBe(0);
    } finally {
      db.close();
    }
  });

  it('round-trips rich HTML (headings, inline runs, lists, merged tables, page breaks, headers, images) through real .docx', async () => {
    // Minimal 1x1 transparent PNG data URI
    const tinyPngDataUri =
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

    const richHtml = `
      <h1 style="text-align: center">SWAMI VIVEKANAND ACADEMY</h1>
      <p>Dear <strong>Parents</strong>, please review <em>important</em> <u>exam</u> <span style="color: #DC2626">dates</span>.</p>
      <ul>
        <li>Carry your ID card</li>
        <li>Arrive 15 minutes early</li>
      </ul>
      <ol>
        <li>Section A: Objective</li>
        <li>Section B: Descriptive</li>
      </ol>
      <table>
        <tbody>
          <tr>
            <th colspan="2" style="background-color: #EFF6FF">Term Schedule</th>
          </tr>
          <tr>
            <td rowspan="2">Monday</td>
            <td>Mathematics</td>
          </tr>
          <tr>
            <td>Science</td>
          </tr>
        </tbody>
      </table>
      <p><img src="${tinyPngDataUri}" width="120" alt="Crest" /></p>
      <hr data-word-page-break="true" />
      <h2>Page 2 Guidelines</h2>
      <p>All answers must be written neatly.</p>
    `;

    const blob = await exportSchoolDocumentToDocxBlob({
      htmlContent: richHtml,
      pageSetup: {
        ...DEFAULT_SCHOOL_DOCUMENT_PAGE_SETUP,
        paperSize: 'A4',
        orientation: 'portrait',
        margins: { topMm: 20, rightMm: 16, bottomMm: 20, leftMm: 16 },
        headerText: 'SVA Official Header',
        footerText: 'SVA Official Footer',
        showPageNumbers: true,
      },
    });

    const arrayBuffer = await blob.arrayBuffer();
    expect(arrayBuffer.byteLength).toBeGreaterThan(500);

    // Inspect generated OOXML archive structure
    const zip = await JSZip.loadAsync(arrayBuffer);
    expect(zip.file('word/document.xml')).not.toBeNull();
    expect(zip.file('word/styles.xml')).not.toBeNull();
    expect(zip.file('word/numbering.xml')).not.toBeNull();
    expect(zip.file('word/header1.xml')).not.toBeNull();
    expect(zip.file('word/footer1.xml')).not.toBeNull();
    expect(zip.file('word/media/image1.png')).not.toBeNull();

    // Round-trip import back into rich HTML
    const imported = await parseDocxArrayBufferToRichDocument(arrayBuffer, 'Term_Circular.docx');
    expect(imported.title).toBe('Term Circular');
    expect(imported.headerText).toContain('SVA Official Header');
    expect(imported.footerText).toContain('SVA Official Footer');
    expect(imported.pageSetup.paperSize).toBe('A4');
    expect(imported.pageSetup.margins?.topMm).toBeCloseTo(20, 0);
    expect(imported.extractedImagesCount).toBe(1);

    expect(imported.htmlContent).toContain('<h1');
    expect(imported.htmlContent).toContain('SWAMI VIVEKANAND ACADEMY');
    expect(imported.htmlContent).toMatch(/<strong>[\s\S]*?Parents[\s\S]*?<\/strong>/);
    expect(imported.htmlContent).toMatch(/<em>[\s\S]*?important[\s\S]*?<\/em>/);
    expect(imported.htmlContent).toMatch(/<u>[\s\S]*?exam[\s\S]*?<\/u>/);
    expect(imported.htmlContent).toContain('#DC2626');
    expect(imported.htmlContent).toContain('<ul>');
    expect(imported.htmlContent).toContain('<ol>');
    expect(imported.htmlContent).toContain('colspan="2"');
    expect(imported.htmlContent).toContain('rowspan="2"');
    expect(imported.htmlContent).toContain('data-word-page-break="true"');
    expect(imported.htmlContent).toContain('<img');
  });

  it('rejects unsafe zip-slip .docx archives during import', async () => {
    const badZip = new JSZip();
    badZip.file('../evil.txt', 'nope');
    badZip.file('word/document.xml', '<w:document><w:body><w:p/></w:body></w:document>');
    const buf = await badZip.generateAsync({ type: 'arraybuffer' });

    await expect(parseDocxArrayBufferToRichDocument(buf, 'malicious.docx')).rejects.toThrow(
      /unsafe file path/i
    );
  });
});
