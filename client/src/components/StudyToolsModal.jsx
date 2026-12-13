import { useEffect, useState } from 'react';
import {
  X,
  BookOpen,
  Layers,
  HelpCircle,
  Loader2,
  RefreshCw,
  ChevronLeft,
  ChevronRight,
  CheckCircle2,
  XCircle,
  AlertCircle,
  RotateCcw,
  Download,
} from 'lucide-react';
import {
  exportSummaryAsMarkdown,
  exportFlashcardsAsAnkiCsv,
} from '../utils/exportUtils.js';

const TABS = [
  { id: 'summary', label: 'Summary', icon: BookOpen },
  { id: 'flashcards', label: 'Flashcards', icon: Layers },
  { id: 'quiz', label: 'Quiz', icon: HelpCircle },
];

export default function StudyToolsModal({
  isOpen,
  onClose,
  activeDoc,
  initialTab = 'summary',
  studyCache,
  onGenerate,
  onOpenPage,
}) {
  const [activeTab, setActiveTab] = useState(initialTab);
  const [loadingMode, setLoadingMode] = useState(null);
  const [error, setError] = useState(null);

  // Flashcard state
  const [cardIndex, setCardIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);

  // Quiz state: { [questionIdx]: selectedOptionIdx }
  const [quizAnswers, setQuizAnswers] = useState({});

  useEffect(() => {
    if (isOpen) {
      setActiveTab(initialTab);
      setError(null);
    }
  }, [isOpen, initialTab]);

  useEffect(() => {
    setCardIndex(0);
    setFlipped(false);
    setQuizAnswers({});
  }, [activeDoc?._id]);

  // Auto-generate when opening a tab that isn't cached yet
  useEffect(() => {
    if (!isOpen || !activeDoc) return;
    if (studyCache?.[activeTab]) return;

    let cancelled = false;
    const run = async () => {
      setLoadingMode(activeTab);
      setError(null);
      try {
        await onGenerate(activeTab);
      } catch (err) {
        if (!cancelled) {
          setError(err.message || `Failed to generate ${activeTab}.`);
        }
      } finally {
        if (!cancelled) {
          setLoadingMode(null);
        }
      }
    };

    run();
    return () => {
      cancelled = true;
    };
  }, [isOpen, activeTab, activeDoc?._id]);

  if (!isOpen || !activeDoc) return null;

  const currentData = studyCache?.[activeTab] || null;
  const isLoading = loadingMode === activeTab;

  const handleRegenerate = async () => {
    setLoadingMode(activeTab);
    setError(null);
    if (activeTab === 'flashcards') {
      setCardIndex(0);
      setFlipped(false);
    }
    if (activeTab === 'quiz') {
      setQuizAnswers({});
    }
    try {
      await onGenerate(activeTab, true);
    } catch (err) {
      setError(err.message || `Failed to regenerate ${activeTab}.`);
    } finally {
      setLoadingMode(null);
    }
  };

  // Flashcard helpers
  const cards = currentData?.cards || [];
  const activeCard = cards[cardIndex] || null;
  const flashProgress = cards.length > 0 ? Math.round(((cardIndex + 1) / cards.length) * 100) : 0;

  // Quiz helpers
  const questions = currentData?.questions || [];
  const answeredCount = Object.keys(quizAnswers).length;
  const correctCount = questions.reduce(
    (acc, q, idx) => (quizAnswers[idx] === q.correctIndex ? acc + 1 : acc),
    0
  );
  const quizCompleted = questions.length > 0 && answeredCount === questions.length;
  const quizPercent = quizCompleted ? Math.round((correctCount / questions.length) * 100) : 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Study Tools"
    >
      <div className="flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-slate-800 bg-slate-900 shadow-2xl">
        {/* Modal Header */}
        <div className="flex items-center justify-between gap-3 border-b border-slate-800 px-5 py-4">
          <div className="min-w-0 flex-1 pr-2">
            <h3 className="text-base font-bold text-slate-100">AI Study Tools</h3>
            <p className="truncate text-xs text-slate-400" title={activeDoc.fileName}>
              {activeDoc.fileName}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {activeTab === 'summary' && currentData && !isLoading && (
              <button
                type="button"
                onClick={() => exportSummaryAsMarkdown(activeDoc.fileName, currentData)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:border-emerald-500/40 hover:text-emerald-300"
                title="Export summary as Markdown"
              >
                <Download className="h-3.5 w-3.5" />
                Export .md
              </button>
            )}
            <button
              type="button"
              disabled={isLoading}
              onClick={handleRegenerate}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:border-emerald-500/40 hover:text-emerald-300 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`} />
              Regenerate
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-slate-200"
              aria-label="Close modal"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Tabs */}
        <div className="flex gap-2 border-b border-slate-800 bg-slate-950/40 px-5 py-2.5">
          {TABS.map(({ id, label, icon: Icon }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => {
                  setError(null);
                  setActiveTab(id);
                }}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
                  active
                    ? 'bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/40'
                    : 'text-slate-400 hover:bg-slate-800/70 hover:text-slate-200'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {label}
              </button>
            );
          })}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5">
          {isLoading ? (
            <div className="flex flex-col items-center justify-center py-16 text-center">
              <Loader2 className="h-8 w-8 animate-spin text-emerald-400" />
              <p className="mt-3 text-sm font-medium text-slate-200">
                Generating {activeTab} with Gemini...
              </p>
              <p className="mt-1 text-xs text-slate-400">
                Synthesizing representative sections across your PDF
              </p>
            </div>
          ) : error ? (
            <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-5 text-center">
              <AlertCircle className="mx-auto h-7 w-7 text-rose-400" />
              <p className="mt-2 text-sm font-medium text-rose-200">{error}</p>
              <button
                type="button"
                onClick={handleRegenerate}
                className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-rose-500/20 px-4 py-2 text-xs font-semibold text-rose-200 hover:bg-rose-500/30"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Try Again
              </button>
            </div>
          ) : !currentData ? (
            <p className="py-12 text-center text-sm text-slate-400">No study data generated yet.</p>
          ) : (
            <>
              {/* SUMMARY VIEW */}
              {activeTab === 'summary' && (
                <div className="space-y-5">
                  <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-4">
                    <h4 className="text-base font-bold text-emerald-300">
                      {currentData.title || activeDoc.fileName}
                    </h4>
                    <p className="mt-2.5 text-sm leading-relaxed whitespace-pre-line text-slate-300">
                      {currentData.overview}
                    </p>
                  </div>

                  {Array.isArray(currentData.keyConcepts) && currentData.keyConcepts.length > 0 && (
                    <div className="space-y-3">
                      <h5 className="text-xs font-semibold tracking-wider text-slate-400 uppercase">
                        Key Concepts
                      </h5>
                      <div className="grid gap-3 sm:grid-cols-2">
                        {currentData.keyConcepts.map((concept, idx) => (
                          <div
                            key={idx}
                            className="rounded-xl border border-slate-800 bg-slate-950/50 p-3.5"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <p className="text-sm font-semibold text-slate-100">
                                {concept.heading}
                              </p>
                              {concept.pageNumber &&
                                (onOpenPage ? (
                                  <button
                                    type="button"
                                    onClick={() => onOpenPage(activeDoc._id, concept.pageNumber)}
                                    className="shrink-0 rounded bg-emerald-500/15 px-2 py-0.5 font-mono text-[11px] font-medium text-emerald-300 ring-1 ring-emerald-500/30 transition hover:bg-emerald-500/25"
                                    title={`Open Page ${concept.pageNumber} in Split-Screen Reader`}
                                  >
                                    Page {concept.pageNumber}
                                  </button>
                                ) : (
                                  <span className="shrink-0 rounded bg-emerald-500/15 px-2 py-0.5 font-mono text-[11px] text-emerald-300">
                                    Page {concept.pageNumber}
                                  </span>
                                ))}
                            </div>
                            <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
                              {concept.summary}
                            </p>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {Array.isArray(currentData.takeaways) && currentData.takeaways.length > 0 && (
                    <div className="space-y-2">
                      <h5 className="text-xs font-semibold tracking-wider text-slate-400 uppercase">
                        Key Takeaways
                      </h5>
                      <ul className="space-y-2 rounded-xl border border-slate-800 bg-slate-950/50 p-4">
                        {currentData.takeaways.map((item, idx) => (
                          <li key={idx} className="flex items-start gap-2 text-xs leading-relaxed text-slate-300">
                            <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-400" />
                            <span>{item}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              )}

              {/* FLASHCARDS VIEW */}
              {activeTab === 'flashcards' && (
                <div className="space-y-4">
                  {activeCard ? (
                    <>
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between text-xs text-slate-400">
                          <span>
                            Card <strong className="text-slate-200">{cardIndex + 1}</strong> of{' '}
                            {cards.length}
                          </span>
                          <div className="flex items-center gap-2">
                            {activeCard.pageNumber && (
                              <span className="rounded bg-emerald-500/15 px-2 py-0.5 font-mono text-[11px] text-emerald-300">
                                Page {activeCard.pageNumber}
                              </span>
                            )}
                            <button
                              type="button"
                              onClick={() => exportFlashcardsAsAnkiCsv(activeDoc.fileName, cards)}
                              className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-slate-900 px-2 py-0.5 text-[11px] font-medium text-slate-300 hover:border-emerald-500/40 hover:text-emerald-300"
                              title="Download Anki-compatible CSV"
                            >
                              <Download className="h-3 w-3" />
                              Anki .csv
                            </button>
                          </div>
                        </div>
                        <div className="h-1 w-full overflow-hidden rounded-full bg-slate-800">
                          <div
                            className="h-full rounded-full bg-emerald-500 transition-all duration-300"
                            style={{ width: `${flashProgress}%` }}
                          />
                        </div>
                      </div>

                      <div
                        role="button"
                        tabIndex={0}
                        onClick={() => setFlipped((prev) => !prev)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setFlipped((prev) => !prev);
                          }
                        }}
                        className="perspective-1000 cursor-pointer"
                      >
                        <div
                          className={`transform-style-3d relative min-h-[240px] w-full transition-transform duration-500 ${
                            flipped ? 'rotate-y-180' : ''
                          }`}
                        >
                          {/* Front */}
                          <div className="backface-hidden absolute inset-0 flex flex-col items-center justify-center rounded-2xl border border-slate-700 bg-slate-950 p-6 text-center">
                            <span className="mb-3 rounded-full bg-slate-800 px-2.5 py-0.5 text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
                              Question · Click to flip
                            </span>
                            <p className="text-base font-semibold leading-relaxed text-slate-100">
                              {activeCard.front}
                            </p>
                          </div>

                          {/* Back */}
                          <div className="backface-hidden rotate-y-180 absolute inset-0 flex flex-col items-center justify-center rounded-2xl border border-emerald-500/40 bg-emerald-500/10 p-6 text-center">
                            <span className="mb-3 rounded-full bg-emerald-500/20 px-2.5 py-0.5 text-[10px] font-semibold tracking-wider text-emerald-300 uppercase">
                              Answer · Click to flip back
                            </span>
                            <p className="text-sm leading-relaxed text-slate-100">
                              {activeCard.back}
                            </p>
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center justify-between pt-1">
                        <button
                          type="button"
                          disabled={cardIndex === 0}
                          onClick={() => {
                            setFlipped(false);
                            setCardIndex((i) => Math.max(0, i - 1));
                          }}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-medium text-slate-200 hover:bg-slate-700 disabled:opacity-40"
                        >
                          <ChevronLeft className="h-4 w-4" />
                          Previous
                        </button>
                        <button
                          type="button"
                          disabled={cardIndex >= cards.length - 1}
                          onClick={() => {
                            setFlipped(false);
                            setCardIndex((i) => Math.min(cards.length - 1, i + 1));
                          }}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-medium text-slate-200 hover:bg-slate-700 disabled:opacity-40"
                        >
                          Next
                          <ChevronRight className="h-4 w-4" />
                        </button>
                      </div>
                    </>
                  ) : (
                    <p className="py-8 text-center text-sm text-slate-400">No flashcards available.</p>
                  )}
                </div>
              )}

              {/* QUIZ VIEW */}
              {activeTab === 'quiz' && (
                <div className="space-y-5">
                  {questions.length > 0 && (
                    <div className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950/70 px-4 py-3">
                      <span className="text-xs text-slate-300">
                        Progress:{' '}
                        <strong className="text-slate-100">
                          {answeredCount}/{questions.length}
                        </strong>{' '}
                        answered · Score:{' '}
                        <strong className="text-emerald-400">
                          {correctCount}/{questions.length}
                        </strong>
                      </span>
                      <button
                        type="button"
                        onClick={() => setQuizAnswers({})}
                        className="inline-flex items-center gap-1 text-xs font-medium text-slate-400 hover:text-emerald-300"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        Reset
                      </button>
                    </div>
                  )}

                  {quizCompleted && (
                    <div className="flex items-center justify-between rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-200">
                      <span>
                        Quiz complete! Final Score:{' '}
                        <strong className="text-emerald-300">
                          {correctCount}/{questions.length} ({quizPercent}%)
                        </strong>
                      </span>
                      <button
                        type="button"
                        onClick={() => setQuizAnswers({})}
                        className="rounded-lg bg-emerald-500/20 px-2.5 py-1 font-semibold text-emerald-200 hover:bg-emerald-500/30"
                      >
                        Retake Quiz
                      </button>
                    </div>
                  )}

                  {questions.map((q, qIdx) => {
                    const selected = quizAnswers[qIdx];
                    const hasAnswered = selected !== undefined;

                    return (
                      <div
                        key={qIdx}
                        className="space-y-3 rounded-xl border border-slate-800 bg-slate-950/50 p-4"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <p className="text-sm font-semibold text-slate-100">
                            {qIdx + 1}. {q.question}
                          </p>
                          {q.pageNumber && (
                            <span className="shrink-0 rounded bg-emerald-500/15 px-1.5 py-0.5 font-mono text-[10px] text-emerald-300">
                              Page {q.pageNumber}
                            </span>
                          )}
                        </div>

                        <div className="grid gap-2">
                          {q.options?.map((opt, optIdx) => {
                            const isSelected = selected === optIdx;
                            const isCorrect = q.correctIndex === optIdx;

                            let optionStyle =
                              'border-slate-800 bg-slate-900/70 text-slate-300 hover:border-slate-600';
                            if (hasAnswered) {
                              if (isCorrect) {
                                optionStyle =
                                  'border-emerald-500/60 bg-emerald-500/15 text-emerald-200';
                              } else if (isSelected) {
                                optionStyle = 'border-rose-500/60 bg-rose-500/15 text-rose-200';
                              } else {
                                optionStyle = 'border-slate-800/60 bg-slate-900/40 text-slate-500';
                              }
                            }

                            return (
                              <button
                                key={optIdx}
                                type="button"
                                disabled={hasAnswered}
                                onClick={() =>
                                  setQuizAnswers((prev) => ({ ...prev, [qIdx]: optIdx }))
                                }
                                className={`flex items-center justify-between rounded-lg border px-3.5 py-2.5 text-left text-xs transition ${optionStyle}`}
                              >
                                <span>{opt}</span>
                                {hasAnswered && isCorrect && (
                                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
                                )}
                                {hasAnswered && isSelected && !isCorrect && (
                                  <XCircle className="h-4 w-4 shrink-0 text-rose-400" />
                                )}
                              </button>
                            );
                          })}
                        </div>

                        {hasAnswered && q.explanation && (
                          <p className="rounded-lg bg-slate-900/90 px-3 py-2 text-xs leading-relaxed text-slate-300">
                            <strong className="text-emerald-400">Explanation:</strong> {q.explanation}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
