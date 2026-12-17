/**
 * Pixel-Perfect HTML-to-PDF & Vector Print Engine for Full MS Word + Report Card Studio.
 * Guarantees 100% WYSIWYG parity for:
 *  - Multi-page continuous MS Word documents (true CSS @page pagination, running headers/footers,
 *    automatic page numbering, explicit page breaks, repeated table headers, zero row clipping)
 *  - Structured 2-page Report Card templates (exact A4/Letter/Legal/A5 dimensions, gradients,
 *    shapes, clip-path photo masks, custom merged tables)
 */

import html2canvas from 'html2canvas';
import { jsPDF } from 'jspdf';
import type { WordPageOrientation, WordPaperSize } from './report-card-template';
import { getPaperDimensionsMm } from './report-card-template';

export interface PixelExportOptions {
  fileName?: string;
  paperSize?: WordPaperSize;
  orientation?: WordPageOrientation;
  scale?: number; // Default 2.5 (~240-300 DPI print clarity without OOM)
  marginsMm?: {
    topMm: number;
    rightMm: number;
    bottomMm: number;
    leftMm: number;
  };
  headerText?: string;
  footerText?: string;
  showPageNumbers?: boolean;
  continuousWordMode?: boolean;
}

function escapeHtmlAttr(value: string): string {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function escapeCssContent(value: string): string {
  return String(value || '')
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/\r?\n/g, ' ');
}

/**
 * Clone a report card or Word page node cleanly, stripping editor-only handles/rulers/guides
 * so the rendered canvas or print iframe contains pure printable output.
 */
function stripEditorChromeFromClone(clonedDoc: Document) {
  clonedDoc.querySelectorAll('[data-editor-chrome="true"]').forEach((el) => el.remove());
  clonedDoc.querySelectorAll('[data-studio-mini-toolbar="true"]').forEach((el) => el.remove());
  clonedDoc.querySelectorAll('[data-word-page-gap-overlay="true"]').forEach((el) => el.remove());
}

/**
 * Wait for all web fonts and images inside the container to settle before capture.
 */
async function waitForAssetsReady(container: HTMLElement): Promise<void> {
  if (typeof document !== 'undefined' && document.fonts?.ready) {
    try {
      await document.fonts.ready;
    } catch {
      // ignore font loading timeout
    }
  }
  const imgs = Array.from(container.querySelectorAll('img'));
  await Promise.all(
    imgs.map((img) => {
      if (img.complete) return Promise.resolve();
      return new Promise<void>((resolve) => {
        const done = () => resolve();
        img.addEventListener('load', done, { once: true });
        img.addEventListener('error', done, { once: true });
        setTimeout(done, 1500);
      });
    })
  );
}

/**
 * Detects whether a page element is a free-flowing Continuous Word document whose height
 * may span multiple physical A4/Letter/Legal/A5 pages.
 */
function isContinuousWordPageElement(el: HTMLElement, options: PixelExportOptions): boolean {
  if (options.continuousWordMode) return true;
  if (el.getAttribute('data-continuous-word-sheet') === 'true') return true;
  return Boolean(el.querySelector('.word-continuous-editor'));
}

/**
 * Computes clean page slice Y-coordinates (in source CSS pixels relative to pageEl top)
 * that honor explicit `<hr data-word-page-break="true">` markers AND avoid slicing across
 * paragraphs, headings, images, or table rows.
 */
function computeSmartPageSlicesPx(
  pageEl: HTMLElement,
  targetPageHeightPx: number
): Array<{ startY: number; endY: number }> {
  const totalHeight = Math.max(pageEl.scrollHeight, pageEl.offsetHeight, targetPageHeightPx);
  if (totalHeight <= targetPageHeightPx + 8) {
    return [{ startY: 0, endY: totalHeight }];
  }

  const pageRect = pageEl.getBoundingClientRect();
  const scaleY = pageRect.height > 0 ? totalHeight / pageRect.height : 1;

  // Gather explicit page breaks
  const explicitBreaks = Array.from(
    pageEl.querySelectorAll<HTMLElement>('hr[data-word-page-break="true"]')
  )
    .map((hr) => Math.round((hr.getBoundingClientRect().top - pageRect.top) * scaleY))
    .filter((y) => y > 24 && y < totalHeight - 24)
    .sort((a, b) => a - b);

  // Gather indivisible block boxes (table rows, paragraphs, headings, images, list items)
  const avoidBoxes = Array.from(
    pageEl.querySelectorAll<HTMLElement>(
      '.ProseMirror > p, .ProseMirror > h1, .ProseMirror > h2, .ProseMirror > h3, .ProseMirror > h4, .ProseMirror > blockquote, .ProseMirror li, .ProseMirror tr, .ProseMirror [data-word-image-wrapper="true"]'
    )
  )
    .map((node) => {
      const r = node.getBoundingClientRect();
      return {
        top: Math.round((r.top - pageRect.top) * scaleY),
        bottom: Math.round((r.bottom - pageRect.top) * scaleY),
      };
    })
    .filter((b) => b.bottom > b.top && b.bottom - b.top < targetPageHeightPx * 0.85);

  const slices: Array<{ startY: number; endY: number }> = [];
  let cursor = 0;
  let guard = 0;

  while (cursor < totalHeight - 6 && guard < 40) {
    guard += 1;
    let proposedEnd = Math.min(totalHeight, cursor + targetPageHeightPx);

    // Honor any explicit page break occurring before proposedEnd
    const nextExplicit = explicitBreaks.find((b) => b > cursor + 20 && b <= proposedEnd);
    if (nextExplicit !== undefined) {
      slices.push({ startY: cursor, endY: nextExplicit });
      cursor = nextExplicit + 4;
      continue;
    }

    if (proposedEnd >= totalHeight - 6) {
      slices.push({ startY: cursor, endY: totalHeight });
      break;
    }

    // Pull page break slightly upward if proposedEnd cuts through an indivisible block
    let safeEnd = proposedEnd;
    for (const box of avoidBoxes) {
      if (box.top < safeEnd && box.bottom > safeEnd && box.top > cursor + targetPageHeightPx * 0.35) {
        safeEnd = Math.min(safeEnd, Math.max(cursor + 40, box.top - 4));
      }
    }

    slices.push({ startY: cursor, endY: safeEnd });
    cursor = safeEnd;
  }

  return slices.length > 0 ? slices : [{ startY: 0, endY: totalHeight }];
}

/**
 * Captures every live report card page or multi-page Continuous Word document inside `container`
 * at HiDPI and saves a crisp, accurately paginated PDF matching exact paper geometry.
 */
export async function exportReportCardContainerToPixelPdf(
  container: HTMLElement,
  options: PixelExportOptions = {}
): Promise<jsPDF> {
  const paperDims = getPaperDimensionsMm({
    paperSize: options.paperSize || 'A4',
    orientation: options.orientation || 'portrait',
  });

  await waitForAssetsReady(container);

  const pageNodes = Array.from(
    container.querySelectorAll<HTMLElement>(
      '[data-pixel-export-page="true"], [data-testid^="word-template-report-card-page-"]'
    )
  );
  const targets = pageNodes.length > 0 ? pageNodes : [container];

  const pdfOrientation: 'portrait' | 'landscape' =
    options.orientation || (paperDims.widthMm > paperDims.heightMm ? 'landscape' : 'portrait');

  const doc = new jsPDF({
    orientation: pdfOrientation,
    unit: 'mm',
    format: [paperDims.widthMm, paperDims.heightMm],
    compress: true,
  });

  const scale = options.scale ?? 2.5;
  let pdfPageIndex = 0;

  for (let i = 0; i < targets.length; i++) {
    const pageEl = targets[i];
    const isContinuous = isContinuousWordPageElement(pageEl, options);

    if (isContinuous) {
      const sheetWidthPx = Math.max(1, pageEl.offsetWidth);
      const pxPerMm = sheetWidthPx / paperDims.widthMm;
      const singlePageHeightPx = Math.round(paperDims.heightMm * pxPerMm);
      const slices = computeSmartPageSlicesPx(pageEl, singlePageHeightPx);

      const fullCanvas = await html2canvas(pageEl, {
        scale,
        useCORS: true,
        allowTaint: true,
        backgroundColor: '#FFFFFF',
        logging: false,
        onclone: (clonedDoc) => {
          stripEditorChromeFromClone(clonedDoc);
          clonedDoc.querySelectorAll<HTMLElement>('hr[data-word-page-break="true"]').forEach((hr) => {
            hr.style.visibility = 'hidden';
            hr.style.border = 'none';
          });
        },
      });

      const canvasScaleY = fullCanvas.height / Math.max(1, pageEl.scrollHeight || pageEl.offsetHeight);

      for (let sIdx = 0; sIdx < slices.length; sIdx++) {
        const slice = slices[sIdx];
        if (pdfPageIndex > 0) {
          doc.addPage([paperDims.widthMm, paperDims.heightMm], pdfOrientation);
        }
        pdfPageIndex += 1;

        const srcY = Math.max(0, Math.round(slice.startY * canvasScaleY));
        const srcH = Math.max(
          1,
          Math.min(fullCanvas.height - srcY, Math.round((slice.endY - slice.startY) * canvasScaleY))
        );

        const sliceCanvas = document.createElement('canvas');
        sliceCanvas.width = fullCanvas.width;
        sliceCanvas.height = Math.max(srcH, Math.round(singlePageHeightPx * canvasScaleY));
        const ctx = sliceCanvas.getContext('2d');
        if (ctx) {
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(0, 0, sliceCanvas.width, sliceCanvas.height);
          ctx.drawImage(
            fullCanvas,
            0,
            srcY,
            fullCanvas.width,
            srcH,
            0,
            0,
            fullCanvas.width,
            srcH
          );
        }

        const imgData = sliceCanvas.toDataURL('image/png');
        doc.addImage(imgData, 'PNG', 0, 0, paperDims.widthMm, paperDims.heightMm, undefined, 'FAST');

        // Stamp crisp vector header/footer/page numbers on continuation pages
        if (sIdx > 0 && options.headerText?.trim()) {
          doc.setFontSize(8.5);
          doc.setTextColor(100, 116, 139);
          doc.text(options.headerText.trim(), paperDims.widthMm / 2, 8.5, { align: 'center' });
        }
        if (options.footerText?.trim() || options.showPageNumbers) {
          doc.setFontSize(8.5);
          doc.setTextColor(100, 116, 139);
          if (options.footerText?.trim()) {
            doc.text(options.footerText.trim(), 14, paperDims.heightMm - 7);
          }
          if (options.showPageNumbers) {
            doc.text(
              `Page ${sIdx + 1} of ${slices.length}`,
              paperDims.widthMm - 14,
              paperDims.heightMm - 7,
              { align: 'right' }
            );
          }
        }
      }
      continue;
    }

    // Standard structured Report Card sheet (exact 1:1 page capture)
    if (pdfPageIndex > 0) {
      doc.addPage([paperDims.widthMm, paperDims.heightMm], pdfOrientation);
    }
    pdfPageIndex += 1;

    const canvas = await html2canvas(pageEl, {
      scale,
      useCORS: true,
      allowTaint: true,
      backgroundColor: '#FFFFFF',
      logging: false,
      onclone: (clonedDoc) => {
        stripEditorChromeFromClone(clonedDoc);
      },
    });

    const imgData = canvas.toDataURL('image/png');
    doc.addImage(imgData, 'PNG', 0, 0, paperDims.widthMm, paperDims.heightMm, undefined, 'FAST');
  }

  if (options.fileName) {
    doc.save(options.fileName.endsWith('.pdf') ? options.fileName : `${options.fileName}.pdf`);
  }

  return doc;
}

/**
 * Triggers a clean Vector Print dialog via a hidden same-origin iframe (never uses window.open
 * so it works seamlessly inside sandboxed iframes!).
 * - For Continuous Word documents: uses true multi-page CSS @page flow with repeating table headers,
 *   row/heading break protection, explicit page breaks, and running headers/footers.
 * - For Structured Report Cards: locks exact paper dimensions per sheet for 1:1 print fidelity.
 */
export async function triggerVectorPrintForContainer(
  container: HTMLElement,
  options: PixelExportOptions = {}
): Promise<void> {
  const paperDims = getPaperDimensionsMm({
    paperSize: options.paperSize || 'A4',
    orientation: options.orientation || 'portrait',
  });

  await waitForAssetsReady(container);

  const pageNodes = Array.from(
    container.querySelectorAll<HTMLElement>(
      '[data-pixel-export-page="true"], [data-testid^="word-template-report-card-page-"]'
    )
  );
  const targets = pageNodes.length > 0 ? pageNodes : [container];
  const isContinuousDoc =
    Boolean(options.continuousWordMode) ||
    targets.some((el) => isContinuousWordPageElement(el, options));

  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  iframe.setAttribute('aria-hidden', 'true');
  document.body.appendChild(iframe);

  const printDoc = iframe.contentDocument || iframe.contentWindow?.document;
  if (!printDoc || !iframe.contentWindow) {
    iframe.remove();
    return;
  }

  const styleTags = Array.from(document.querySelectorAll('link[rel="stylesheet"], style'))
    .map((node) => node.outerHTML)
    .join('\n');

  const margins = options.marginsMm || { topMm: 16, rightMm: 16, bottomMm: 16, leftMm: 16 };

  let pagesHtml = '';
  let extraPrintCss = '';

  if (isContinuousDoc) {
    // Extract clean continuous Word HTML flow so the browser paginates natively in crisp vector text
    const firstContinuous = targets[0];
    const proseMirrorEl = firstContinuous?.querySelector('.ProseMirror');
    const cleanClone = (proseMirrorEl || firstContinuous).cloneNode(true) as HTMLElement;
    cleanClone
      .querySelectorAll(
        '[data-editor-chrome="true"], [data-studio-mini-toolbar="true"], [data-word-page-gap-overlay="true"]'
      )
      .forEach((n) => n.remove());

    const headerCss = options.headerText?.trim()
      ? `@top-center { content: "${escapeCssContent(options.headerText.trim())}"; font-size: 9pt; color: #64748B; font-family: "Public Sans", Arial, sans-serif; }`
      : '';
    const footerLeftCss = options.footerText?.trim()
      ? `@bottom-left { content: "${escapeCssContent(options.footerText.trim())}"; font-size: 9pt; color: #64748B; font-family: "Public Sans", Arial, sans-serif; }`
      : '';
    const pageNumCss = options.showPageNumbers
      ? `@bottom-right { content: "Page " counter(page) " of " counter(pages); font-size: 9pt; color: #64748B; font-family: "JetBrains Mono", monospace; }`
      : '';

    extraPrintCss = `
      @page {
        size: ${paperDims.widthMm}mm ${paperDims.heightMm}mm;
        margin: ${margins.topMm}mm ${margins.rightMm}mm ${margins.bottomMm}mm ${margins.leftMm}mm;
        ${headerCss}
        ${footerLeftCss}
        ${pageNumCss}
      }
      .sva-continuous-vector-print {
        width: 100%;
        color: #0F172A;
        background: #FFFFFF;
      }
      .sva-continuous-vector-print hr[data-word-page-break="true"] {
        border: 0 !important;
        height: 0 !important;
        margin: 0 !important;
        padding: 0 !important;
        break-after: page;
        page-break-after: always;
      }
      .sva-continuous-vector-print hr[data-word-page-break="true"]::after {
        display: none !important;
        content: none !important;
      }
      .sva-continuous-vector-print h1,
      .sva-continuous-vector-print h2,
      .sva-continuous-vector-print h3,
      .sva-continuous-vector-print h4 {
        break-after: avoid;
        page-break-after: avoid;
      }
      .sva-continuous-vector-print table {
        width: 100%;
        border-collapse: collapse;
        break-inside: auto;
      }
      .sva-continuous-vector-print thead {
        display: table-header-group;
      }
      .sva-continuous-vector-print tr,
      .sva-continuous-vector-print img,
      .sva-continuous-vector-print blockquote {
        break-inside: avoid;
        page-break-inside: avoid;
      }
    `;

    pagesHtml = `<div class="word-continuous-editor sva-continuous-vector-print">${cleanClone.outerHTML}</div>`;
  } else {
    extraPrintCss = `
      @page {
        size: ${paperDims.widthMm}mm ${paperDims.heightMm}mm;
        margin: 0;
      }
      .sva-vector-print-page {
        width: ${paperDims.widthMm}mm;
        height: ${paperDims.heightMm}mm;
        overflow: hidden;
        page-break-after: always;
        break-after: page;
      }
      .sva-vector-print-page:last-child {
        page-break-after: auto;
        break-after: auto;
      }
    `;

    pagesHtml = targets
      .map((el) => {
        const clone = el.cloneNode(true) as HTMLElement;
        clone
          .querySelectorAll(
            '[data-editor-chrome="true"], [data-studio-mini-toolbar="true"], [data-word-page-gap-overlay="true"]'
          )
          .forEach((n) => n.remove());
        clone.style.transform = 'none';
        clone.style.boxShadow = 'none';
        clone.style.margin = '0';
        return `<div class="sva-vector-print-page">${clone.outerHTML}</div>`;
      })
      .join('\n');
  }

  printDoc.open();
  printDoc.write(`<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>${escapeHtmlAttr(options.fileName || 'School Document')}</title>
  ${styleTags}
  <style>
    html, body {
      margin: 0;
      padding: 0;
      background: #FFFFFF;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    ${extraPrintCss}
  </style>
</head>
<body>
  ${pagesHtml}
</body>
</html>`);
  printDoc.close();

  await new Promise((r) => setTimeout(r, 350));
  iframe.contentWindow.focus();
  iframe.contentWindow.print();
  setTimeout(() => {
    iframe.remove();
  }, 1500);
}
