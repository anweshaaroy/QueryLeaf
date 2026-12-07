import { useState, useEffect } from 'react';
import { FileSearch, ChevronDown, ChevronUp } from 'lucide-react';

export default function CitationCard({ citation, isHighlighted = false }) {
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
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left"
      >
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1 rounded-md bg-emerald-500/15 px-2 py-0.5 font-mono text-[11px] font-medium text-emerald-300 ring-1 ring-emerald-500/25">
            <FileSearch className="h-3 w-3" />
            Page {citation.pageNumber}
          </span>
          {matchPercent !== null && (
            <span className="font-mono text-[10px] text-slate-400">
              {matchPercent}% match
            </span>
          )}
        </div>

        <span className="text-slate-500">
          {expanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
        </span>
      </button>

      <div className="px-3 pb-2.5">
        <p
          className={`text-xs leading-relaxed text-slate-300 ${
            expanded ? '' : 'line-clamp-2 text-slate-400'
          }`}
        >
          “{citation.snippet}”
        </p>
      </div>
    </div>
  );
}
