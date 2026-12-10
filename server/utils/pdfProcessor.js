import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
// Import internal lib directly to bypass pdf-parse@1.1.1's index.js test-file bug
const pdfParse = require('pdf-parse/lib/pdf-parse.js');

export class PdfProcessingError extends Error {
  constructor(message, statusCode = 422, code = 'PDF_PROCESSING_ERROR') {
    super(message);
    this.name = 'PdfProcessingError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

/**
 * Normalizes raw page text while preserving readable paragraph breaks.
 */
function normalizePageText(rawText = '') {
  return rawText
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

export function inferFolderTagFromFilename(fileName = '') {
  const match = String(fileName).match(/(?:^|[^A-Za-z0-9])([A-Za-z]{2,5}[-_ ]?\d{3,4})(?:[^A-Za-z0-9]|$)/);
  if (match) {
    return match[1].replace(/[-_ ]+/g, '').toUpperCase().slice(0, 32);
  }
  return 'General';
}

/**
 * Extracts text per page from a PDF Buffer using pdf-parse's pagerender hook.
 * If < 50 selectable characters are found (scanned PDF), returns needsOcr: true
 * when within safe Multimodal OCR limits so the caller can run Gemini OCR.
 */
export async function extractPagesFromPdf(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 5) {
    throw new PdfProcessingError('Uploaded file buffer is empty or invalid.', 400, 'INVALID_PDF');
  }

  // Verify %PDF- header magic bytes
  const header = buffer.subarray(0, 5).toString('ascii');
  if (header !== '%PDF-') {
    throw new PdfProcessingError('File does not have a valid PDF signature.', 400, 'INVALID_PDF');
  }

  const pages = [];

  const options = {
    pagerender: async (pageData) => {
      const textContent = await pageData.getTextContent({
        normalizeWhitespace: false,
        disableCombineTextItems: false,
      });

      let lastY = null;
      let pageText = '';

      for (const item of textContent.items) {
        const y = item.transform?.[5];
        if (lastY === null || Math.abs(y - lastY) < 2) {
          pageText += (pageText && !pageText.endsWith(' ') && !item.str.startsWith(' ') ? ' ' : '') + item.str;
        } else {
          pageText += '\n' + item.str;
        }
        lastY = y;
      }

      const cleaned = normalizePageText(pageText);
      pages.push({
        pageNumber: pageData.pageNumber || pages.length + 1,
        text: cleaned,
      });

      return cleaned;
    },
  };

  let parsed;
  try {
    parsed = await pdfParse(buffer, options);
  } catch (err) {
    const msg = err?.message || '';
    if (/password/i.test(msg)) {
      throw new PdfProcessingError(
        'Password-protected PDFs are not supported. Please unlock the PDF first.',
        422,
        'PDF_ENCRYPTED'
      );
    }
    throw new PdfProcessingError(
      'Unable to parse PDF file. The file may be corrupted.',
      422,
      'PDF_PARSE_FAILED'
    );
  }

  pages.sort((a, b) => a.pageNumber - b.pageNumber);

  const pageCount = parsed?.numpages || pages.length;
  const totalNonWhitespace = pages.reduce(
    (sum, p) => sum + p.text.replace(/\s+/g, '').length,
    0
  );

  if (totalNonWhitespace < 50) {
    if (pageCount <= 10 && buffer.length <= 12 * 1024 * 1024) {
      return {
        pageCount,
        pages: [],
        previewText: '',
        needsOcr: true,
      };
    }
    throw new PdfProcessingError(
      'No selectable text was found in this PDF. Scanned PDFs over 10 pages / 12 MB require external OCR.',
      422,
      'PDF_NO_TEXT'
    );
  }

  const firstNonEmptyPage = pages.find((p) => p.text.length > 0);
  const previewText = firstNonEmptyPage ? firstNonEmptyPage.text.slice(0, 300) : '';

  return {
    pageCount,
    pages,
    previewText,
    needsOcr: false,
  };
}

/**
 * Finds a clean split boundary near targetEnd (sentence ending first, then whitespace).
 */
function findCleanSplitIndex(text, start, targetEnd, maxEnd) {
  if (maxEnd >= text.length) return text.length;

  const searchWindowStart = Math.max(start + 350, targetEnd - 140);
  const slice = text.slice(searchWindowStart, maxEnd);

  // 1. Prefer paragraph or sentence boundary
  const sentenceMatch = [...slice.matchAll(/(?:\n\n|[.!?]\s+)/g)].pop();
  if (sentenceMatch) {
    return searchWindowStart + sentenceMatch.index + sentenceMatch[0].length;
  }

  // 2. Fallback to nearest whitespace near targetEnd
  const spaceAfter = text.indexOf(' ', targetEnd);
  if (spaceAfter !== -1 && spaceAfter <= maxEnd) {
    return spaceAfter + 1;
  }

  const spaceBefore = text.lastIndexOf(' ', targetEnd);
  if (spaceBefore > start + 250) {
    return spaceBefore + 1;
  }

  // 3. Hard split only if there are no spaces in the window
  return maxEnd;
}

/**
 * Splits per-page text into overlapping ~600-800 char chunks while preserving exact pageNumber.
 */
export function chunkPages(
  pages,
  { targetSize = 700, maxSize = 800, overlap = 120 } = {}
) {
  const chunks = [];
  let chunkIndex = 0;

  for (const page of pages) {
    const text = page.text;
    if (!text || text.trim().length === 0) continue;

    if (text.length <= maxSize) {
      chunks.push({
        text,
        pageNumber: page.pageNumber,
        chunkIndex: chunkIndex++,
        charCount: text.length,
      });
      continue;
    }

    let start = 0;
    while (start < text.length) {
      const targetEnd = start + targetSize;
      const maxEnd = Math.min(text.length, start + maxSize);
      const end = findCleanSplitIndex(text, start, targetEnd, maxEnd);

      const chunkText = text.slice(start, end).trim();
      if (chunkText.length > 0) {
        chunks.push({
          text: chunkText,
          pageNumber: page.pageNumber,
          chunkIndex: chunkIndex++,
          charCount: chunkText.length,
        });
      }

      if (end >= text.length) break;

      // Step back by overlap and align forward to word boundary
      let nextStart = Math.max(start + 1, end - overlap);
      if (nextStart > 0 && nextStart < text.length && !/\s/.test(text[nextStart - 1])) {
        const nextSpace = text.indexOf(' ', nextStart);
        if (nextSpace !== -1 && nextSpace < end - 20) {
          nextStart = nextSpace + 1;
        }
      }
      start = nextStart;
    }
  }

  return chunks;
}
