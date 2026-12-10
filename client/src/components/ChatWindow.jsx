import { useEffect, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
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
} from 'lucide-react';
import CitationCard from './CitationCard.jsx';

const STARTER_PROMPTS = [
  'Summarize the main arguments and structure of this document.',
  'List the key concepts and technical definitions explained here.',
  'What conclusions or recommendations are highlighted?',
];

function linkifyPageCitations(markdownText = '') {
  return markdownText.replace(/\[Page\s+(\d+)\]/gi, (_, page) => `[Page ${page}](#page-${page})`);
}

export default function ChatWindow({
  activeDoc,
  messages,
  isAsking,
  isLoadingHistory,
  onSendMessage,
  onClearChat,
  onOpenStudyTools,
  onOpenSidebar,
  backendOffline,
}) {
  const [input, setInput] = useState('');
  const [highlightedCitation, setHighlightedCitation] = useState(null);
  const [copiedMsgKey, setCopiedMsgKey] = useState(null);
  const messagesEndRef = useRef(null);
  const textareaRef = useRef(null);

  const handleCopyAnswer = async (msgKey, text) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedMsgKey(msgKey);
      setTimeout(() => setCopiedMsgKey((curr) => (curr === msgKey ? null : curr)), 1800);
    } catch {
      // Clipboard unavailable in insecure context
    }
  };

  const handlePagePillClick = (messageIdx, pageNumber) => {
    setHighlightedCitation({ messageIdx, pageNumber });
    const el = document.getElementById(`cit-${messageIdx}-${pageNumber}`);
    el?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  };

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isAsking]);

  const handleSubmit = (e) => {
    e?.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || !activeDoc || isAsking) return;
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

  return (
    <main className="flex min-w-0 flex-1 flex-col bg-slate-950">
      {/* Top Context Bar */}
      <header className="flex flex-wrap items-center justify-between gap-2.5 border-b border-slate-800/80 bg-slate-900/70 px-4 py-3 backdrop-blur-md">
        <div className="flex min-w-0 flex-1 items-center gap-2.5">
          <button
            type="button"
            onClick={onOpenSidebar}
            className="shrink-0 rounded-lg border border-slate-800 bg-slate-900 p-2 text-slate-300 hover:bg-slate-800 md:hidden"
            aria-label="Open document sidebar"
          >
            <Menu className="h-4 w-4" />
          </button>

          {activeDoc ? (
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <FileText className="h-4 w-4 shrink-0 text-emerald-400" />
                <h2 className="truncate text-sm font-semibold text-slate-100">
                  {activeDoc.fileName}
                </h2>
              </div>
              <p className="mt-0.5 truncate font-mono text-[11px] text-slate-400">
                {activeDoc.pageCount || 0} pages · {activeDoc.chunkCount || 0} indexed chunks
              </p>
            </div>
          ) : (
            <div className="flex min-w-0 items-center gap-2">
              <Sparkles className="h-4 w-4 shrink-0 text-emerald-400" />
              <span className="truncate text-sm font-medium text-slate-300">
                Select or upload a PDF to begin
              </span>
            </div>
          )}
        </div>

        {activeDoc && (
          <div className="flex shrink-0 items-center gap-1.5">
            {messages.length > 0 && (
              <button
                type="button"
                disabled={isAsking}
                onClick={onClearChat}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-800 bg-slate-900/80 px-2.5 py-1.5 text-xs font-medium text-slate-400 transition hover:border-rose-500/40 hover:text-rose-300 disabled:opacity-40"
                title="Clear saved chat history for this PDF"
              >
                <Eraser className="h-3.5 w-3.5" />
                <span className="hidden lg:inline">Clear</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => onOpenStudyTools('summary')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700/80 bg-slate-800/70 px-2.5 py-1.5 text-xs font-medium text-slate-200 transition hover:border-emerald-500/40 hover:bg-emerald-500/10 hover:text-emerald-300"
              title="Open AI Summary"
            >
              <BookOpen className="h-3.5 w-3.5 text-emerald-400" />
              <span className="hidden sm:inline">Summary</span>
            </button>
            <button
              type="button"
              onClick={() => onOpenStudyTools('flashcards')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700/80 bg-slate-800/70 px-2.5 py-1.5 text-xs font-medium text-slate-200 transition hover:border-emerald-500/40 hover:bg-emerald-500/10 hover:text-emerald-300"
              title="Open AI Flashcards"
            >
              <Layers className="h-3.5 w-3.5 text-emerald-400" />
              <span className="hidden sm:inline">Flashcards</span>
            </button>
            <button
              type="button"
              onClick={() => onOpenStudyTools('quiz')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700/80 bg-slate-800/70 px-2.5 py-1.5 text-xs font-medium text-slate-200 transition hover:border-emerald-500/40 hover:bg-emerald-500/10 hover:text-emerald-300"
              title="Open AI Quiz"
            >
              <HelpCircle className="h-3.5 w-3.5 text-emerald-400" />
              <span className="hidden sm:inline">Quiz</span>
            </button>
          </div>
        )}
      </header>

      {backendOffline && (
        <div className="flex items-center gap-2 border-b border-amber-500/20 bg-amber-500/10 px-4 py-2 text-xs text-amber-200">
          <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />
          <span>
            Backend server (<code className="font-mono">localhost:5000</code>) is offline. Start the Express server to upload PDFs and run Vector Search.
          </span>
        </div>
      )}

      {/* Message Stream / Empty States */}
      <div className="flex flex-1 flex-col overflow-y-auto px-4 py-6 sm:px-6">
        <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col space-y-6">
          {!activeDoc ? (
            <div className="my-auto rounded-2xl border border-slate-800 bg-slate-900/60 p-8 text-center shadow-xl">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-400 ring-1 ring-emerald-500/30">
                <Leaf className="h-7 w-7" />
              </div>
              <h3 className="mt-4 text-xl font-bold text-slate-100">Welcome to QueryLeaf</h3>
              <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-slate-400">
                Your private page-aware PDF research & study portal. Upload a PDF to start immediately — or sign in anytime to keep your library across devices.
              </p>
              <div className="mt-6 grid gap-3 text-left sm:grid-cols-3">
                <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3.5">
                  <p className="text-xs font-semibold text-emerald-400">1. Private Upload</p>
                  <p className="mt-1 text-xs text-slate-400">
                    Isolated per session/account with duplicate check & 768-d vectors.
                  </p>
                </div>
                <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3.5">
                  <p className="text-xs font-semibold text-emerald-400">2. Streaming Citations</p>
                  <p className="mt-1 text-xs text-slate-400">
                    Live token answers with clickable [Page X] sources saved to history.
                  </p>
                </div>
                <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3.5">
                  <p className="text-xs font-semibold text-emerald-400">3. Study Tools</p>
                  <p className="mt-1 text-xs text-slate-400">
                    Cached summaries, flip flashcards & scored interactive quizzes.
                  </p>
                </div>
              </div>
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
                  Ask anything about {activeDoc.fileName}
                </h3>
                <p className="mt-1.5 text-xs text-slate-400">
                  Answers stream live with exact <code className="font-mono text-emerald-400">[Page X]</code> citations and stay saved across refreshes.
                </p>
              </div>
              <div className="grid gap-3 sm:grid-cols-3">
                {STARTER_PROMPTS.map((prompt) => (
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

                    <div className="prose prose-invert prose-sm max-w-none space-y-2.5 text-sm leading-relaxed text-slate-200 [&_code]:rounded [&_code]:bg-slate-800 [&_code]:px-1.5 [&_code]:py-0.5 [&_code]:font-mono [&_code]:text-xs [&_li]:ml-4 [&_ol]:list-decimal [&_strong]:text-slate-100 [&_ul]:list-disc">
                      <ReactMarkdown
                        components={{
                          a: ({ href, children, ...props }) => {
                            if (href?.startsWith('#page-')) {
                              const pageNum = Number(href.replace('#page-', ''));
                              return (
                                <button
                                  type="button"
                                  onClick={() => handlePagePillClick(idx, pageNum)}
                                  className="mx-0.5 inline-flex items-center rounded bg-emerald-500/20 px-1.5 py-0.5 font-mono text-[11px] font-medium text-emerald-300 ring-1 ring-emerald-500/30 transition hover:bg-emerald-500/30"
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
                        {linkifyPageCitations(msg.content)}
                      </ReactMarkdown>
                    </div>
                  </div>

                  {Array.isArray(msg.citations) && msg.citations.length > 0 && (
                    <div className="pl-2">
                      <p className="mb-2 text-[11px] font-semibold tracking-wider text-slate-500 uppercase">
                        Sources ({msg.citations.length})
                      </p>
                      <div className="grid gap-2 sm:grid-cols-2">
                        {msg.citations.map((cit, cIdx) => (
                          <div
                            key={`${cit.chunkIndex ?? cIdx}-${cit.pageNumber}`}
                            id={`cit-${idx}-${cit.pageNumber}`}
                          >
                            <CitationCard
                              citation={cit}
                              isHighlighted={
                                highlightedCitation?.messageIdx === idx &&
                                highlightedCitation?.pageNumber === cit.pageNumber
                              }
                            />
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}

          {isAsking && !isCurrentlyStreaming && (
            <div className="flex items-center gap-3 rounded-2xl border border-slate-800 bg-slate-900/70 px-4 py-3 text-xs text-slate-300">
              <Loader2 className="h-4 w-4 animate-spin text-emerald-400" />
              <span>Searching vector chunks...</span>
            </div>
          )}

          <div ref={messagesEndRef} />
        </div>
      </div>

      {/* Sticky Composer */}
      <div className="border-t border-slate-800/80 bg-slate-900/70 px-4 py-3 backdrop-blur-md sm:px-6">
        <form onSubmit={handleSubmit} className="mx-auto max-w-3xl">
          <div className="flex items-end gap-2 rounded-2xl border border-slate-700/80 bg-slate-950/90 p-2 focus-within:border-emerald-500/60 focus-within:ring-1 focus-within:ring-emerald-500/30">
            <textarea
              ref={textareaRef}
              rows={1}
              value={input}
              onChange={handleInputResize}
              onKeyDown={handleKeyDown}
              disabled={!activeDoc || isAsking}
              placeholder={
                activeDoc
                  ? `Ask a question about ${activeDoc.fileName}...`
                  : 'Select or upload a PDF to start chatting...'
              }
              className="max-h-40 min-h-[40px] flex-1 resize-none bg-transparent px-2.5 py-2 text-sm text-slate-100 placeholder-slate-500 focus:outline-none disabled:cursor-not-allowed disabled:opacity-50"
            />
            <button
              type="submit"
              disabled={!activeDoc || isAsking || !input.trim()}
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
          <p className="mt-1.5 text-center text-[11px] text-slate-500">
            Press <kbd className="rounded bg-slate-800 px-1 py-0.5 font-mono text-[10px]">Enter</kbd>{' '}
            to send ·{' '}
            <kbd className="rounded bg-slate-800 px-1 py-0.5 font-mono text-[10px]">Shift+Enter</kbd>{' '}
            for new line
          </p>
        </form>
      </div>
    </main>
  );
}
