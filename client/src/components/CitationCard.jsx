import { useState, useEffect } from 'react';
import { FileSearch, ChevronDown, ChevronUp, PanelRightOpen } from 'lucide-react';

function cleanSnippetText(text = '') {
  if (!text) return '';
  return String(text)
    .replace(/\s+/g, ' ')
    // Repair broken PDF hyphenation across line breaks (e.g. "thresh- olding" -> "thresholding")
    .replace(/([a-z]{2,})-\s+([a-z]{2,})/g, '$1$2')
    // Repair spaced decimals/numbers (e.g. "0 . 090" -> "0.090", "0 . 65%" -> "0.65%")
    .replace(/(\d)\s*\.\s*(\d)/g, '$1.$2')
    // Trim stray spaces inside parentheses and before punctuation
    .replace(/\(\s+/g, '(')
    .replace(/\s+\)/g, ')')
    .replace(/\s+([.,;:!?%])/g, '$1')
    .trim();
}

export default function CitationCard({
  citation,
  isHighlighted = false,
  showFileName = false,
  onOpenPage,
}) {
  const [expanded, setExpanded] = useState(isHighlighted);

  useEffect(() => {
    if (isHighlighted) {
      setExpanded(true);
    }
  }, [isHighlighted]);

  const matchPercent =
    typeof citation.score === 'number' ? Math.round(citation.score * 100) : null;

  return (
    <div
      className={`rounded-xl border transition-all duration-200 ${
        isHighlighted
          ? 'border-emerald-400/60 bg-emerald-500/10 shadow-[0_0_16px_rgba(16,185,129,0.12)]'
          : 'border-slate-800 bg-slate-950/70 hover:border-slate-700'
      }`}
    >
      <div className="flex items-center justify-between gap-2 px-3 py-2">
        <button
          type="button"
          onClick={() => setExpanded((prev) => !prev)}
          className="flex min-w-0 flex-1 items-center gap-2 text-left"
        >
          <span className="inline-flex shrink-0 items-center gap-1 rounded-md bg-emerald-500/15 px-2 py-0.5 font-mono text-xs font-medium text-emerald-300 ring-1 ring-emerald-500/25">
            <FileSearch className="h-3 w-3" />
            Page {citation.pageNumber}
          </span>
          {showFileName && citation.fileName && (
            <span className="truncate text-xs font-medium text-slate-300" title={citation.fileName}>
              {citation.fileName}
            </span>
          )}
          {matchPercent !== null && (
            <span className="shrink-0 font-mono text-xs text-slate-400">
              {matchPercent}%
            </span>
          )}
        </button>

        <div className="flex shrink-0 items-center gap-1">
          {onOpenPage && (
            <button
              type="button"
              onClick={() => onOpenPage(citation)}
              className="rounded p-1 text-slate-400 hover:bg-emerald-500/15 hover:text-emerald-300"
              title="Open in Split-Screen Reader"
              aria-label={`View Page ${citation.pageNumber} in reader`}
            >
              <PanelRightOpen className="h-3.5 w-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            className="rounded p-0.5 text-slate-500 hover:text-slate-300"
            aria-label="Toggle snippet"
          >
            {expanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
          </button>
        </div>
      </div>

      <div className="px-3 pb-2.5">
        <p
          className={`text-xs leading-relaxed text-slate-300 ${
            expanded ? '' : 'line-clamp-2 text-slate-400'
          }`}
        >
          “{cleanSnippetText(citation.snippet)}”
        </p>
      </div>
    </div>
  );
}
