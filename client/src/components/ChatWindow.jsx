import { useEffect, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';
import 'katex/dist/katex.min.css';
import {
  Send,
  Sparkles,
  Leaf,
  Menu,
  BookOpen,
  Layers,
  HelpCircle,
  Loader2,
  FileText,
  AlertTriangle,
  Eraser,
  Copy,
  Check,
  RotateCcw,
  Download,
  PanelRightOpen,
  FileUp,
  BookOpenCheck,
  ExternalLink,
  UploadCloud,
  ChevronRight,
  ChevronDown,
} from 'lucide-react';
import CitationCard from './CitationCard.jsx';
import { exportChatAsMarkdown } from '../utils/exportUtils.js';

const STARTER_PROMPTS = [
  'Summarize the main arguments and structure of this document.',
  'List the key concepts and technical definitions explained here.',
  'What conclusions or recommendations are highlighted?',
];

const MULTI_STARTER_PROMPTS = [
  'Compare the main topics covered across these selected PDFs.',
  'List key differences and overlapping concepts between these documents.',
  'Summarize important points from each selected PDF with citations.',
];

function linkifyPageCitations(markdownText = '', activeFileName = '') {
  if (!markdownText) return '';
  let cleaned = markdownText;

  // Convert [filename.pdf, Page 3, 6] or [Pages? 3, 4, 6] into individual clickable [Page X](#page-X) pills
  cleaned = cleaned.replace(
    /\[(?:[^\]\n]*?\.pdf,\s*)?Pages?\s+([\d,\s]+)\]/gi,
    (match, pageList) => {
      const pages = pageList
        .split(/[\s,]+/)
        .map((p) => p.trim())
        .filter((p) => /^\d+$/.test(p));
      if (pages.length === 0) return match;
      return pages.map((page) => `[Page ${page}](#page-${page})`).join(' ');
    }
  );

  // In single-PDF chats, strip repetitive " in filename.pdf" following citations
  if (activeFileName) {
    const escapedName = activeFileName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const inFileRegex = new RegExp(`\\s+in\\s+[*_\`]*${escapedName}[*_\`]*`, 'gi');
    cleaned = cleaned.replace(inFileRegex, '');
  }

  return cleaned;
}

export default function ChatWindow({
  activeDoc,
  selectedDocs = [],
  documentsCount = 0,
  multiSelectMode = false,
  messages,
  isAsking,
  isLoadingHistory,
  uploadState,
  onUpload,
  onSendMessage,
  onClearChat,
  onOpenStudyTools,
  onOpenSidebar,
  onOpenViewer,
  backendOffline,
}) {
  const [input, setInput] = useState('');
  const [highlightedCitation, setHighlightedCitation] = useState(null);
  const [expandedSourcesMap, setExpandedSourcesMap] = useState({});
  const [copiedMsgKey, setCopiedMsgKey] = useState(null);
  const messagesEndRef = useRef(null);
  const textareaRef = useRef(null);
  const welcomeUploadRef = useRef(null);

  const isUploadBusy = Boolean(uploadState?.uploading || uploadState?.indexing);
  const handleWelcomeFileChange = (event) => {
    const file = event.target.files?.[0];
    if (file && onUpload) {
      onUpload(file);
    }
    event.target.value = '';
  };

  const hasTargetDocs = multiSelectMode ? selectedDocs.length > 0 : Boolean(activeDoc);
  const headerTitle = multiSelectMode
    ? `Comparing ${selectedDocs.length} PDF${selectedDocs.length === 1 ? '' : 's'}`
    : activeDoc?.fileName || 'Workspace';

  const handleCopyAnswer = async (msgKey, text) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedMsgKey(msgKey);
      setTimeout(() => setCopiedMsgKey((curr) => (curr === msgKey ? null : curr)), 1800);
    } catch {
      // Clipboard unavailable
    }
  };

  const handlePagePillClick = (messageIdx, pageNumber, msgCitations = []) => {
    setHighlightedCitation({ messageIdx, pageNumber });
    const el = document.getElementById(`cit-${messageIdx}-${pageNumber}`);
    el?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });

    const matchedCit = msgCitations.find((c) => Number(c.pageNumber) === Number(pageNumber));
    const targetDocId = matchedCit?.documentId || activeDoc?._id;
    if (targetDocId && onOpenViewer) {
      onOpenViewer(targetDocId, pageNumber, matchedCit?.snippet || '');
    }
  };

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isAsking]);

  const handleSubmit = (e) => {
    e?.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || !hasTargetDocs || isAsking) return;
    onSendMessage(trimmed);
    setInput('');
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
    }
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    }
  };

  const handleInputResize = (e) => {
    setInput(e.target.value);
    e.target.style.height = 'auto';
    e.target.style.height = `${Math.min(e.target.scrollHeight, 160)}px`;
  };

  const isCurrentlyStreaming = messages.some((m) => m.isStreaming);
  const promptsToShow = multiSelectMode ? MULTI_STARTER_PROMPTS : STARTER_PROMPTS;

  return (
    <main className="flex min-w-0 flex-1 flex-col bg-slate-950 bg-[radial-gradient(ellipse_at_top,rgba(16,185,129,0.06),transparent_60%)]">
      {/* Top Context Bar */}
      <header className="flex min-h-[72px] shrink-0 flex-wrap items-center justify-between gap-2.5 border-b border-slate-800/80 bg-slate-900/70 px-4 py-3 backdrop-blur-md sm:px-6">
        <div className="flex min-w-0 flex-1 items-center gap-2.5">
          <button
            type="button"
            onClick={onOpenSidebar}
            className="shrink-0 rounded-lg border border-slate-800 bg-slate-900 p-2 text-slate-300 hover:bg-slate-800 md:hidden"
            aria-label="Open document sidebar"
          >
            <Menu className="h-4 w-4" />
          </button>

          {hasTargetDocs ? (
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <FileText className="h-4 w-4 shrink-0 text-emerald-400" />
                <h2 className="truncate text-sm font-semibold text-slate-100">
                  {headerTitle}
                </h2>
              </div>
              <p className="mt-0.5 truncate font-mono text-[11px] text-slate-400">
                {multiSelectMode
                  ? selectedDocs.map((d) => d.fileName).join(' · ')
                  : `${activeDoc.pageCount || 0} pages · Ready for Q&A`}
              </p>
            </div>
          ) : (
            <div className="flex min-w-0 flex-1 items-center justify-between gap-3">
              {multiSelectMode ? (
                <div className="flex min-w-0 items-center gap-2">
                  <Sparkles className="h-4 w-4 shrink-0 text-emerald-400" />
                  <span className="truncate text-sm font-medium text-slate-300">
                    Select 1–5 PDFs from the sidebar to compare
                  </span>
                </div>
              ) : (
                <>
                  <div>
                    <p className="text-[11px] font-semibold tracking-wider text-emerald-400 uppercase">
                      QueryLeaf Portal
                    </p>
                    <h2 className="truncate text-base font-semibold text-slate-100">Workspace</h2>
                  </div>
                  <span className="inline-flex shrink-0 items-center gap-2 rounded-full border border-slate-800 bg-slate-950/70 px-3 py-1.5 text-xs font-medium text-slate-300">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                    {documentsCount === 0
                      ? 'Ready · 0 PDFs'
                      : `${documentsCount} PDF${documentsCount === 1 ? '' : 's'} Saved`}
                  </span>
                </>
              )}
            </div>
          )}
        </div>

        {hasTargetDocs && (
          <div className="flex shrink-0 items-center gap-1.5">
            {messages.length > 0 && (
              <>
                <button
                  type="button"
                  onClick={() => exportChatAsMarkdown(headerTitle, messages)}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-800 bg-slate-900/80 px-2.5 py-1.5 text-xs font-medium text-slate-300 transition hover:border-emerald-500/40 hover:text-emerald-300"
                  title="Export chat transcript (.md)"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span className="hidden xl:inline">Export</span>
                </button>
                <button
                  type="button"
                  disabled={isAsking}
                  onClick={onClearChat}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-800 bg-slate-900/80 px-2.5 py-1.5 text-xs font-medium text-slate-400 transition hover:border-rose-500/40 hover:text-rose-300 disabled:opacity-40"
                  title="Clear chat history"
                >
                  <Eraser className="h-3.5 w-3.5" />
                  <span className="hidden xl:inline">Clear</span>
                </button>
              </>
            )}

            {!multiSelectMode && activeDoc && (
              <>
                <button
                  type="button"
                  onClick={() => onOpenViewer(activeDoc._id, 1, '')}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700/80 bg-slate-800/70 px-2.5 py-1.5 text-xs font-medium text-slate-200 transition hover:border-emerald-500/40 hover:bg-emerald-500/10 hover:text-emerald-300"
                  title="Open Split-Screen Page Reader"
                >
                  <PanelRightOpen className="h-3.5 w-3.5 text-emerald-400" />
                  <span className="hidden lg:inline">Reader</span>
                </button>
                <button
                  type="button"
                  onClick={() => onOpenStudyTools('summary')}
                  className="hidden items-center gap-1.5 rounded-lg border border-slate-700/80 bg-slate-800/70 px-2.5 py-1.5 text-xs font-medium text-slate-200 transition hover:border-emerald-500/40 hover:bg-emerald-500/10 hover:text-emerald-300 sm:inline-flex"
                  title="Open AI Summary"
                >
                  <BookOpen className="h-3.5 w-3.5 text-emerald-400" />
                  <span>Summary</span>
                </button>
                <button
                  type="button"
                  onClick={() => onOpenStudyTools('flashcards')}
                  className="hidden items-center gap-1.5 rounded-lg border border-slate-700/80 bg-slate-800/70 px-2.5 py-1.5 text-xs font-medium text-slate-200 transition hover:border-emerald-500/40 hover:bg-emerald-500/10 hover:text-emerald-300 sm:inline-flex"
                  title="Open AI Flashcards"
                >
                  <Layers className="h-3.5 w-3.5 text-emerald-400" />
                  <span>Flashcards</span>
                </button>
                <button
                  type="button"
                  onClick={() => onOpenStudyTools('quiz')}
                  className="hidden items-center gap-1.5 rounded-lg border border-slate-700/80 bg-slate-800/70 px-2.5 py-1.5 text-xs font-medium text-slate-200 transition hover:border-emerald-500/40 hover:bg-emerald-500/10 hover:text-emerald-300 sm:inline-flex"
                  title="Open AI Quiz"
                >
                  <HelpCircle className="h-3.5 w-3.5 text-emerald-400" />
                  <span>Quiz</span>
                </button>
              </>
            )}
          </div>
        )}
      </header>

      {backendOffline && (
        <div className="flex items-center gap-2 border-b border-amber-500/20 bg-amber-500/10 px-4 py-2 text-xs text-amber-200 sm:px-6">
          <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />
          <span>
            Unable to reach the QueryLeaf server. If the workspace was idle, it may take ~30 seconds to wake up — please retry shortly.
          </span>
        </div>
      )}

      {/* Message Stream / Empty States */}
      <div className="flex flex-1 flex-col overflow-y-auto px-4 py-6 sm:px-6">
        <div
          className={`mx-auto flex w-full ${
            !hasTargetDocs ? 'max-w-4xl' : 'max-w-3xl'
          } flex-1 flex-col space-y-6`}
        >
          {!hasTargetDocs ? (
            <div className="my-auto rounded-2xl border border-slate-800/90 bg-slate-900/70 p-8 text-center shadow-2xl">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-400 ring-1 ring-emerald-500/30 shadow-[0_0_24px_rgba(16,185,129,0.12)]">
                <Leaf className="h-7 w-7" />
              </div>
              <h3 className="mt-5 text-2xl font-bold tracking-tight text-slate-100">
                {multiSelectMode ? 'Multi-PDF Comparison Mode' : 'Welcome to QueryLeaf'}
              </h3>
              <p className="mx-auto mt-2 max-w-xl text-sm leading-relaxed text-slate-400">
                {multiSelectMode
                  ? 'Select up to 5 PDFs from the sidebar to ask cross-document questions and compare concepts.'
                  : 'Ask questions, inspect cited pages, and create study guides from any PDF.'}
              </p>
              <div className="mt-7 grid gap-3.5 text-left sm:grid-cols-3">
                <div className="rounded-xl border border-slate-800/90 bg-slate-950/60 p-4">
                  <div className="flex items-center gap-2">
                    <FileUp className="h-4 w-4 shrink-0 text-emerald-400" />
                    <p className="text-xs font-semibold text-slate-100">Smart Library</p>
                  </div>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
                    Upload standard or scanned PDFs and organize by course.
                  </p>
                </div>
                <div className="rounded-xl border border-slate-800/90 bg-slate-950/60 p-4">
                  <div className="flex items-center gap-2">
                    <BookOpenCheck className="h-4 w-4 shrink-0 text-emerald-400" />
                    <p className="text-xs font-semibold text-slate-100">Page-Linked Answers</p>
                  </div>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
                    Verify every answer side-by-side with the exact source page.
                  </p>
                </div>
                <div className="rounded-xl border border-slate-800/90 bg-slate-950/60 p-4">
                  <div className="flex items-center gap-2">
                    <Sparkles className="h-4 w-4 shrink-0 text-emerald-400" />
                    <p className="text-xs font-semibold text-slate-100">Instant Study Suite</p>
                  </div>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
                    Generate summaries, flashcards, and quizzes with one click.
                  </p>
                </div>
              </div>

              {!multiSelectMode && onUpload && (
                <div className="mt-7 flex flex-col items-center gap-2">
                  <input
                    ref={welcomeUploadRef}
                    type="file"
                    accept="application/pdf,.pdf"
                    onChange={handleWelcomeFileChange}
                    disabled={isUploadBusy}
                    className="hidden"
                    aria-label="Upload PDF document"
                  />
                  <button
                    type="button"
                    disabled={isUploadBusy}
                    onClick={() => welcomeUploadRef.current?.click()}
                    className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-5 py-2.5 text-sm font-semibold text-slate-950 shadow-lg shadow-emerald-500/20 transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-70"
                  >
                    {isUploadBusy ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        {uploadState?.indexing
                          ? 'Analyzing pages for AI search...'
                          : `Uploading PDF... ${uploadState?.progress ?? 0}%`}
                      </>
                    ) : (
                      <>
                        <UploadCloud className="h-4 w-4" />
                        {documentsCount > 0 ? 'Upload Another PDF' : 'Upload Your First PDF'}
                      </>
                    )}
                  </button>
                  <span className="text-xs text-slate-500">
                    Supports standard &amp; scanned PDFs · Max 15 MB
                  </span>
                </div>
              )}
            </div>
          ) : isLoadingHistory ? (
            <div className="my-auto flex items-center justify-center gap-2.5 py-16 text-xs text-slate-400">
              <Loader2 className="h-4 w-4 animate-spin text-emerald-400" />
              <span>Loading saved conversation history...</span>
            </div>
          ) : messages.length === 0 ? (
            <div className="my-auto space-y-6 text-center">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-400 ring-1 ring-emerald-500/30 shadow-[0_0_24px_rgba(16,185,129,0.12)]">
                <Sparkles className="h-6 w-6" />
              </div>
              <div>
                <h3 className="text-xl font-bold text-slate-100">
                  {multiSelectMode
                    ? `Ask across ${selectedDocs.length} selected PDFs`
                    : 'Ask anything about this PDF'}
                </h3>
              </div>
              <div className="grid gap-3 sm:grid-cols-3">
                {promptsToShow.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    disabled={isAsking}
                    onClick={() => onSendMessage(prompt)}
                    className="rounded-xl border border-slate-800 bg-slate-900/75 p-4 text-left text-xs leading-relaxed text-slate-300 transition hover:border-emerald-500/40 hover:bg-emerald-500/10 hover:text-emerald-200 disabled:opacity-50"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((msg, idx) => {
              const isUser = msg.role === 'user';

              if (isUser) {
                return (
                  <div key={msg._id || msg.id || idx} className="flex justify-end">
                    <div className="max-w-[85%] rounded-2xl rounded-tr-sm border border-emerald-500/30 bg-emerald-500/15 px-4 py-3 text-sm leading-relaxed text-slate-100">
                      {msg.content}
                    </div>
                  </div>
                );
              }

              return (
                <div key={msg._id || msg.id || idx} className="space-y-3">
                  <div
                    className={`rounded-2xl rounded-tl-sm border px-5 py-4 ${
                      msg.isError
                        ? 'border-rose-500/30 bg-rose-500/10 text-rose-200'
                        : 'border-slate-800 bg-slate-900/90 text-slate-200'
                    }`}
                  >
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-xs font-semibold text-emerald-400">
                        <Leaf className="h-3.5 w-3.5" />
                        QueryLeaf Assistant
                        {msg.isStreaming && (
                          <span className="ml-1 inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-medium text-emerald-300">
                            Streaming...
                          </span>
                        )}
                      </div>

                      {!msg.isStreaming && !msg.isError && msg.content && (
                        <button
                          type="button"
                          onClick={() => handleCopyAnswer(msg._id || msg.id || idx, msg.content)}
                          className="inline-flex items-center gap-1 rounded-md border border-slate-800 bg-slate-950/60 px-2 py-1 text-[11px] font-medium text-slate-400 transition hover:border-emerald-500/40 hover:text-emerald-300"
                          title="Copy answer"
                        >
                          {copiedMsgKey === (msg._id || msg.id || idx) ? (
                            <>
                              <Check className="h-3 w-3 text-emerald-400" />
                              Copied
                            </>
                          ) : (
                            <>
                              <Copy className="h-3 w-3" />
                              Copy
                            </>
                          )}
                        </button>
                      )}

                      {msg.isError && idx > 0 && messages[idx - 1]?.role === 'user' && (
                        <button
                          type="button"
                          disabled={isAsking}
                          onClick={() => onSendMessage(messages[idx - 1].content)}
                          className="inline-flex items-center gap-1 rounded-md border border-rose-500/30 bg-rose-500/15 px-2.5 py-1 text-[11px] font-medium text-rose-200 transition hover:bg-rose-500/25 disabled:opacity-40"
                          title="Retry this question"
                        >
                          <RotateCcw className="h-3 w-3" />
                          Retry
                        </button>
                      )}
                    </div>

                    <div className="max-w-none text-sm leading-relaxed text-slate-200 [&_code]:rounded [&_code]:bg-slate-800 [&_code]:px-1.5 [&_code]:py-0.5 [&_code]:font-mono [&_code]:text-xs [&_.katex-display]:my-3 [&_.katex-display]:overflow-x-auto [&_.katex]:text-slate-100">
                      <ReactMarkdown
                        remarkPlugins={[remarkMath]}
                        rehypePlugins={[rehypeKatex]}
                        components={{
                          h1: ({ children }) => (
                            <h3 className="mt-5 mb-2 border-b border-slate-800/80 pb-1.5 text-base font-bold tracking-tight text-emerald-300 first:mt-0">
                              {children}
                            </h3>
                          ),
                          h2: ({ children }) => (
                            <h3 className="mt-5 mb-2 border-b border-slate-800/80 pb-1.5 text-[15px] font-bold tracking-tight text-emerald-300 first:mt-0">
                              {children}
                            </h3>
                          ),
                          h3: ({ children }) => (
                            <h4 className="mt-4 mb-2 border-b border-slate-800/70 pb-1 text-[15px] font-semibold tracking-tight text-emerald-300 first:mt-0">
                              {children}
                            </h4>
                          ),
                          h4: ({ children }) => (
                            <h5 className="mt-3 mb-1.5 text-sm font-semibold text-slate-100 first:mt-0">
                              {children}
                            </h5>
                          ),
                          p: ({ children }) => (
                            <p className="my-2.5 leading-relaxed text-slate-200 first:mt-0 last:mb-0">
                              {children}
                            </p>
                          ),
                          ul: ({ children }) => (
                            <ul className="my-2.5 list-disc space-y-2 pl-5 marker:text-emerald-400">
                              {children}
                            </ul>
                          ),
                          ol: ({ children }) => (
                            <ol className="my-2.5 list-decimal space-y-2 pl-5 marker:font-semibold marker:text-emerald-400">
                              {children}
                            </ol>
                          ),
                          li: ({ children }) => (
                            <li className="leading-relaxed text-slate-200">{children}</li>
                          ),
                          strong: ({ children }) => (
                            <strong className="font-semibold text-white">{children}</strong>
                          ),
                          hr: () => <hr className="my-4 border-slate-800/70" />,
                          blockquote: ({ children }) => (
                            <blockquote className="my-3 border-l-2 border-emerald-500/50 bg-slate-950/40 px-3.5 py-2 text-slate-300 italic">
                              {children}
                            </blockquote>
                          ),
                          a: ({ href, children, ...props }) => {
                            if (href?.startsWith('#page-')) {
                              const pageNum = Number(href.replace('#page-', ''));
                              return (
                                <button
                                  type="button"
                                  onClick={() =>
                                    handlePagePillClick(idx, pageNum, msg.citations || [])
                                  }
                                  className="mx-0.5 inline-flex items-center rounded bg-emerald-500/20 px-1.5 py-0.5 font-mono text-[11px] font-medium text-emerald-300 ring-1 ring-emerald-500/30 transition hover:bg-emerald-500/30"
                                  title="Open page in Split-Screen Reader"
                                >
                                  {children}
                                </button>
                              );
                            }
                            return (
                              <a
                                href={href}
                                target="_blank"
                                rel="noreferrer"
                                className="text-emerald-400 underline hover:text-emerald-300"
                                {...props}
                              >
                                {children}
                              </a>
                            );
                          },
                        }}
                      >
                        {linkifyPageCitations(
                          msg.content,
                          multiSelectMode ? '' : activeDoc?.fileName || ''
                        )}
                      </ReactMarkdown>
                    </div>
                  </div>

                  {Array.isArray(msg.citations) && msg.citations.length > 0 && (() => {
                    const isSourcesOpen = Boolean(expandedSourcesMap[idx]);
                    const uniquePages = [
                      ...new Set(
                        msg.citations
                          .map((c) => Number(c.pageNumber))
                          .filter((n) => Number.isFinite(n) && n > 0)
                      ),
                    ].sort((a, b) => a - b);
                    const pageSummary =
                      uniquePages.length > 0 ? ` · Page ${uniquePages.join(', ')}` : '';

                    return (
                      <div className="space-y-2.5 pl-1">
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedSourcesMap((prev) => ({
                              ...prev,
                              [idx]: !prev[idx],
                            }))
                          }
                          aria-expanded={isSourcesOpen}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-900/70 px-3 py-1.5 text-xs font-medium text-slate-400 transition hover:border-emerald-500/40 hover:bg-emerald-500/10 hover:text-emerald-300"
                        >
                          {isSourcesOpen ? (
                            <ChevronDown className="h-3.5 w-3.5 text-emerald-400" />
                          ) : (
                            <ChevronRight className="h-3.5 w-3.5 text-slate-500" />
                          )}
                          <span>Sources ({msg.citations.length})</span>
                          {pageSummary && (
                            <span className="font-mono text-[11px] text-slate-500">
                              {pageSummary}
                            </span>
                          )}
                        </button>

                        {isSourcesOpen && (
                          <div className="grid gap-2 sm:grid-cols-2">
                            {msg.citations.map((cit, cIdx) => (
                              <div
                                key={`${cit.documentId ?? ''}-${cit.chunkIndex ?? cIdx}-${cit.pageNumber}`}
                                id={`cit-${idx}-${cit.pageNumber}`}
                              >
                                <CitationCard
                                  citation={cit}
                                  showFileName={multiSelectMode}
                                  isHighlighted={
                                    highlightedCitation?.messageIdx === idx &&
                                    highlightedCitation?.pageNumber === cit.pageNumber
                                  }
                                  onOpenPage={(c) =>
                                    onOpenViewer?.(
                                      c.documentId || activeDoc?._id,
                                      c.pageNumber,
                                      c.snippet
                                    )
                                  }
                                />
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })()}
                </div>
              );
            })
          )}

          {isAsking && !isCurrentlyStreaming && (
            <div className="flex items-center gap-3 rounded-2xl border border-slate-800 bg-slate-900/70 px-4 py-3 text-xs text-slate-300">
              <Loader2 className="h-4 w-4 animate-spin text-emerald-400" />
              <span>Searching document pages...</span>
            </div>
          )}

          <div ref={messagesEndRef} />
        </div>
      </div>

      {/* Sticky Composer (Active Chat) or Compact Portal Footer (Welcome State) */}
      {hasTargetDocs ? (
        <>
          <div className="flex min-h-[108px] shrink-0 items-center px-4 py-3 sm:px-6">
            <form onSubmit={handleSubmit} className="mx-auto w-full max-w-3xl">
              <div className="flex items-end gap-2 rounded-2xl border border-slate-700/80 bg-slate-950/90 p-2 focus-within:border-emerald-500/60 focus-within:ring-1 focus-within:ring-emerald-500/30">
                <textarea
                  ref={textareaRef}
                  rows={1}
                  value={input}
                  onChange={handleInputResize}
                  onKeyDown={handleKeyDown}
                  disabled={isAsking}
                  placeholder={
                    multiSelectMode
                      ? `Ask across ${selectedDocs.length} selected PDFs...`
                      : 'Ask a question about this PDF...'
                  }
                  className="max-h-40 min-h-[40px] flex-1 resize-none bg-transparent px-2.5 py-2 text-sm text-slate-100 placeholder-slate-500 focus:outline-none disabled:cursor-not-allowed disabled:opacity-50"
                />
                <button
                  type="submit"
                  disabled={isAsking || !input.trim()}
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-500 text-slate-950 transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:bg-slate-800 disabled:text-slate-500"
                  aria-label="Send question"
                >
                  {isAsking ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Send className="h-4 w-4" />
                  )}
                </button>
              </div>
            </form>
          </div>
          <div className="flex min-h-[40px] shrink-0 items-center border-t border-slate-800/80 bg-slate-950/60 px-4 py-2 backdrop-blur-md sm:min-h-[68px] sm:px-6 sm:py-2.5">
            <div className="flex w-full items-center justify-center gap-2 text-xs text-slate-500 sm:justify-between">
              <span className="hidden items-center gap-1.5 sm:flex">
                <kbd className="rounded border border-slate-700/80 bg-slate-800/80 px-1.5 py-0.5 font-mono text-[11px] text-slate-300">
                  Enter
                </kbd>
                <span>to send</span>
                <span>·</span>
                <kbd className="rounded border border-slate-700/80 bg-slate-800/80 px-1.5 py-0.5 font-mono text-[11px] text-slate-300">
                  Shift+Enter
                </kbd>
                <span>new line</span>
              </span>
              <span className="text-[11px] sm:text-xs">
                AI can make mistakes. Verify page citations.
              </span>
            </div>
          </div>
        </>
      ) : (
        <footer className="flex min-h-[48px] shrink-0 items-center border-t border-slate-800/80 bg-slate-900/50 px-4 py-2.5 backdrop-blur-md sm:min-h-[68px] sm:px-6">
          <div className="flex w-full flex-col gap-1 text-xs">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-slate-400">
                <span className="inline-flex h-5 w-5 items-center justify-center rounded-md bg-emerald-500/15 text-emerald-400 ring-1 ring-emerald-500/30">
                  <Leaf className="h-3 w-3" />
                </span>
                <span className="font-semibold text-slate-200">QueryLeaf</span>
                <span className="hidden text-slate-600 sm:inline">·</span>
                <span className="hidden sm:inline">AI Research Workspace</span>
              </div>

              <div className="flex items-center gap-2 text-slate-400">
                <span className="hidden sm:inline">Vector Search</span>
                <span className="hidden text-slate-700 sm:inline">·</span>
                <span className="hidden sm:inline">Gemini AI</span>
                <span className="hidden text-slate-700 sm:inline">·</span>
                <span className="hidden sm:inline">MongoDB Atlas</span>
                <span className="hidden text-slate-700 sm:inline">·</span>
                <a
                  href="https://github.com/anweshaaroy/QueryLeaf"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-medium text-slate-300 transition hover:text-emerald-400"
                >
                  GitHub
                  <ExternalLink className="h-3 w-3" />
                </a>
                <span className="text-slate-700 sm:hidden">·</span>
                <span className="text-[11px] text-slate-500 sm:hidden">
                  © {new Date().getFullYear()}
                </span>
              </div>
            </div>

            <div className="hidden items-center justify-between gap-2 text-[11px] text-slate-500 sm:flex">
              <span>
                Grounded in your uploaded PDFs — verify key answers using clickable page citations.
              </span>
              <span>© {new Date().getFullYear()} QueryLeaf</span>
            </div>
          </div>
        </footer>
      )}
    </main>
  );
}
