import { useEffect, useState } from 'react';
import {
  X,
  ChevronLeft,
  ChevronRight,
  FileText,
  Loader2,
  Eye,
  AlignLeft,
  Sparkles,
} from 'lucide-react';
import { getDocumentPage, extractErrorMessage } from '../services/api.js';

function cleanPdfText(text = '') {
  if (!text) return '';
  return String(text)
    .replace(/\r\n/g, '\n')
    // Repair hyphenated breaks across newlines or stray spaces: "op-\ntional" or "thresh- olding"
    .replace(/([A-Za-z]{2,})-\s*\n\s*([a-z]{2,})/g, '$1$2')
    .replace(/([a-z]{2,})-\s+([a-z]{2,})/g, '$1$2')
    // Merge single soft line wraps inside a paragraph, keep intentional section/list breaks
    .replace(/([^\n.!?:\]])\n(?!\s*(?:[•\-\*]|\d+[).]|[A-Z]\.|[IVX]+\.|Fig\.|Table))/g, '$1 ')
    // Normalize horizontal spaces
    .replace(/[ \t]{2,}/g, ' ')
    // Repair spaced decimals/numbers: "0 . 05" -> "0.05", "1 . 2" -> "1.2"
    .replace(/(\d)\s*\.\s*(\d)/g, '$1.$2')
    // Trim stray spaces inside parentheses and before punctuation
    .replace(/\(\s+/g, '(')
    .replace(/\s+\)/g, ')')
    .replace(/\s+([.,;:!?%])/g, '$1')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * Merges overlapping RAG chunks back into clean, non-duplicated page text.
 */
function reconstructPageParagraphs(chunks = []) {
  if (!Array.isArray(chunks) || chunks.length === 0) return [];

  let merged = (chunks[0]?.text || '').trim();
  for (let i = 1; i < chunks.length; i++) {
    const next = (chunks[i]?.text || '').trim();
    if (!next) continue;
    if (!merged) {
      merged = next;
      continue;
    }

    // Find the longest suffix of `merged` matching a prefix of `next` (overlap removal)
    const maxOverlap = Math.min(merged.length, next.length, 320);
    let overlapLen = 0;
    for (let len = maxOverlap; len >= 15; len--) {
      if (merged.endsWith(next.slice(0, len))) {
        overlapLen = len;
        break;
      }
    }

    if (overlapLen > 0) {
      merged += next.slice(overlapLen);
    } else {
      merged += `\n\n${next}`;
    }
  }

  const cleaned = cleanPdfText(merged);
  return cleaned
    .split(/\n{1,}/)
    .map((p) => p.trim())
    .filter(Boolean);
}

function highlightMatch(text, snippet) {
  if (!snippet || !text) return text;
  const cleanSnippet = cleanPdfText(snippet);
  const needle = cleanSnippet.replace(/\.\.\.$/, '').trim().slice(0, 64);
  if (needle.length < 12) return text;

  const idx = text.toLowerCase().indexOf(needle.toLowerCase());
  if (idx === -1) return text;

  const before = text.slice(0, idx);
  const match = text.slice(idx, idx + needle.length);
  const after = text.slice(idx + needle.length);

  return (
    <>
      {before}
      <mark className="rounded bg-emerald-500/25 px-0.5 text-emerald-200 ring-1 ring-emerald-400/40">
        {match}
      </mark>
      {after}
    </>
  );
}

export default function PdfViewerPane({
  isOpen,
  documentId,
  pageNumber,
  highlightSnippet,
  localBlobUrl,
  onChangePage,
  onClose,
}) {
  const [viewMode, setViewMode] = useState(localBlobUrl ? 'pdf' : 'text'); // 'text' | 'pdf'
  const [pageData, setPageData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!localBlobUrl && viewMode === 'pdf') {
      setViewMode('text');
    }
  }, [localBlobUrl, viewMode]);

  useEffect(() => {
    if (!isOpen || !documentId) return;

    let cancelled = false;
    const loadPage = async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await getDocumentPage(documentId, pageNumber || 1);
        if (!cancelled) {
          setPageData(res);
        }
      } catch (err) {
        if (!cancelled) {
          setError(extractErrorMessage(err, 'Failed to load page content.'));
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };

    loadPage();
    return () => {
      cancelled = true;
    };
  }, [isOpen, documentId, pageNumber]);

  if (!isOpen || !documentId) return null;

  const totalPages = pageData?.pageCount || 1;
  const currentPage = pageData?.pageNumber || pageNumber || 1;

  return (
    <aside className="fixed inset-y-0 right-0 z-40 flex w-full flex-col border-l border-slate-800 bg-slate-900 shadow-2xl md:static md:w-[400px] lg:w-[460px] md:shrink-0">
      {/* Header */}
      <div className="flex items-center justify-between gap-2 border-b border-slate-800 px-4 py-3">
        <div className="flex min-w-0 items-center gap-2">
          <FileText className="h-4 w-4 shrink-0 text-emerald-400" />
          <div className="min-w-0">
            <h3 className="truncate text-sm font-semibold text-slate-100" title={pageData?.fileName}>
              {pageData?.fileName || 'Document Reader'}
            </h3>
            <div className="flex items-center gap-1.5 font-mono text-xs text-slate-400">
              <span>
                Page {currentPage} of {totalPages}
              </span>
              {pageData?.ocrApplied && (
                <span className="inline-flex items-center gap-0.5 rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] text-emerald-300">
                  <Sparkles className="h-2.5 w-2.5" />
                  OCR
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          {localBlobUrl && (
            <div className="flex rounded-lg border border-slate-800 bg-slate-950 p-0.5 text-[11px]">
              <button
                type="button"
                onClick={() => setViewMode('pdf')}
                className={`inline-flex items-center gap-1 rounded-md px-2 py-1 font-medium transition ${
                  viewMode === 'pdf'
                    ? 'bg-emerald-500/20 text-emerald-300'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Eye className="h-3 w-3" />
                PDF
              </button>
              <button
                type="button"
                onClick={() => setViewMode('text')}
                className={`inline-flex items-center gap-1 rounded-md px-2 py-1 font-medium transition ${
                  viewMode === 'text'
                    ? 'bg-emerald-500/20 text-emerald-300'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <AlignLeft className="h-3 w-3" />
                Text
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-slate-200"
            aria-label="Close document viewer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto bg-slate-950/60 p-4">
        {viewMode === 'pdf' && localBlobUrl ? (
          <iframe
            key={`${localBlobUrl}-${currentPage}`}
            src={`${localBlobUrl}#page=${currentPage}`}
            title="PDF Page Preview"
            className="h-full min-h-[500px] w-full rounded-xl border border-slate-800 bg-white"
          />
        ) : loading ? (
          <div className="flex flex-col items-center justify-center py-16 text-xs text-slate-400">
            <Loader2 className="h-6 w-6 animate-spin text-emerald-400" />
            <span className="mt-2">Loading Page {currentPage}...</span>
          </div>
        ) : error ? (
          <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-xs text-rose-300">
            {error}
          </div>
        ) : pageData?.chunks?.length > 0 ? (
          <div className="space-y-3.5">
            {highlightSnippet && (
              <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3.5 text-xs leading-relaxed text-emerald-200">
                <p className="mb-1 text-[11px] font-semibold tracking-wider text-emerald-400 uppercase">
                  Cited Snippet (Page {currentPage})
                </p>
                <p>“{cleanPdfText(highlightSnippet)}”</p>
              </div>
            )}

            <div className="space-y-3.5 rounded-xl border border-slate-800 bg-slate-900/70 p-5">
              {reconstructPageParagraphs(pageData.chunks).map((paragraph, pIdx) => (
                <p
                  key={pIdx}
                  className="text-[13.5px] leading-7 text-slate-200"
                >
                  {highlightMatch(paragraph, highlightSnippet)}
                </p>
              ))}
            </div>
          </div>
        ) : (
          <p className="py-12 text-center text-xs text-slate-500">
            No indexed text found on Page {currentPage}.
          </p>
        )}
      </div>

      {/* Page Navigation Footer */}
      <div className="flex items-center justify-between border-t border-slate-800 bg-slate-900 px-4 py-2.5">
        <button
          type="button"
          disabled={currentPage <= 1}
          onClick={() => onChangePage(currentPage - 1)}
          className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700 disabled:opacity-40"
        >
          <ChevronLeft className="h-3.5 w-3.5" />
          Prev
        </button>

        <span className="font-mono text-xs text-slate-400">
          Page <strong className="text-slate-100">{currentPage}</strong> / {totalPages}
        </span>

        <button
          type="button"
          disabled={currentPage >= totalPages}
          onClick={() => onChangePage(currentPage + 1)}
          className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700 disabled:opacity-40"
        >
          Next
          <ChevronRight className="h-3.5 w-3.5" />
        </button>
      </div>
    </aside>
  );
}
