import { useMemo, useState } from 'react';
import {
  Leaf,
  FileText,
  Trash2,
  Check,
  X,
  BookOpen,
  Layers,
  HelpCircle,
  Loader2,
  WifiOff,
  LogIn,
  LogOut,
  UserCheck,
  Search,
  Tag,
  CheckSquare,
  Square,
  Sparkles,
} from 'lucide-react';
import PdfUploader from './PdfUploader.jsx';

function formatBytes(bytes = 0) {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  return `${(kb / 1024).toFixed(2)} MB`;
}

export default function Sidebar({
  documents,
  activeDocId,
  selectedDocIds = [],
  multiSelectMode = false,
  onToggleMultiMode,
  onToggleSelectDoc,
  onSelectDoc,
  onDeleteDoc,
  onUpdateTag,
  isLoadingDocs,
  uploadState,
  onUpload,
  onClearUploadError,
  onOpenStudyTools,
  mobileOpen,
  onCloseMobile,
  backendOffline,
  authState,
  onOpenAuth,
  onLogout,
}) {
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);
  const [deletingId, setDeletingId] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeTagFilter, setActiveTagFilter] = useState('All');
  const [editingTagId, setEditingTagId] = useState(null);
  const [tagDraft, setTagDraft] = useState('');

  const availableTags = useMemo(() => {
    const customTags = new Set();
    for (const d of documents) {
      if (d.folderTag && d.folderTag !== 'General') {
        customTags.add(d.folderTag);
      }
    }
    return customTags.size > 0 ? ['All', ...customTags] : [];
  }, [documents]);

  const filteredDocuments = useMemo(() => {
    return documents.filter((d) => {
      const docTag = d.folderTag || 'General';
      if (activeTagFilter !== 'All' && docTag !== activeTagFilter) return false;
      if (searchQuery.trim()) {
        return d.fileName?.toLowerCase().includes(searchQuery.trim().toLowerCase());
      }
      return true;
    });
  }, [documents, activeTagFilter, searchQuery]);

  const handleConfirmDelete = async (e, id) => {
    e.stopPropagation();
    setDeletingId(id);
    try {
      await onDeleteDoc(id);
    } finally {
      setDeletingId(null);
      setConfirmDeleteId(null);
    }
  };

  const handleSaveTag = async (e, docId) => {
    e.stopPropagation();
    e.preventDefault();
    const cleaned = tagDraft.trim() || 'General';
    await onUpdateTag(docId, cleaned);
    setEditingTagId(null);
  };

  const activeDoc = documents.find((d) => d._id === activeDocId) || null;
  const quota = authState?.quota;
  const docsPercent = quota
    ? Math.min(100, Math.round((quota.docsUsed / quota.docsLimit) * 100))
    : 0;

  return (
    <>
      {mobileOpen && (
        <div
          className="fixed inset-0 z-30 bg-slate-950/75 backdrop-blur-xs md:hidden"
          onClick={onCloseMobile}
          aria-hidden="true"
        />
      )}

      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-80 shrink-0 flex-col border-r border-slate-800/90 bg-slate-900 transition-transform duration-200 ease-out md:static md:translate-x-0 ${
          mobileOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        {/* Brand Header */}
        <div className="flex h-[72px] shrink-0 items-center justify-between border-b border-slate-800/80 px-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-400 ring-1 ring-emerald-500/30">
              <Leaf className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-lg font-bold tracking-tight text-slate-100">
                Query<span className="text-emerald-400">Leaf</span>
              </h1>
              <p className="text-xs text-slate-400">AI Research Workspace</p>
            </div>
          </div>

          <button
            type="button"
            onClick={onCloseMobile}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-slate-200 md:hidden"
            aria-label="Close sidebar"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Upload Dropzone */}
        <div className="border-b border-slate-800/80 p-4">
          <PdfUploader
            onUpload={onUpload}
            uploadState={uploadState}
            onClearError={onClearUploadError}
          />
        </div>

        {/* Document Library + Quota + Tags */}
        <div className="flex min-h-0 flex-1 flex-col">
          <div className="flex items-center justify-between px-4 pt-3.5 pb-1.5">
            <span className="text-xs font-semibold tracking-wider text-slate-400 uppercase">
              PDF Library ({documents.length}
              {quota ? `/${quota.docsLimit}` : ''})
            </span>
            <div className="flex items-center gap-1.5">
              {documents.length > 1 && (
                <button
                  type="button"
                  onClick={onToggleMultiMode}
                  className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-semibold transition ${
                    multiSelectMode
                      ? 'bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-500/40'
                      : 'bg-slate-800 text-slate-400 hover:text-slate-200'
                  }`}
                  title="Select 2-5 PDFs to compare and query together"
                >
                  <CheckSquare className="h-3 w-3" />
                  Compare
                </button>
              )}
              {backendOffline && (
                <span
                  title="Backend API offline"
                  className="inline-flex items-center gap-1 rounded-full bg-amber-500/10 px-2 py-0.5 text-[10px] font-medium text-amber-300 ring-1 ring-amber-500/20"
                >
                  <WifiOff className="h-2.5 w-2.5" />
                </span>
              )}
            </div>
          </div>

          {quota && (
            <div className="mx-4 mb-2.5 space-y-2 rounded-lg border border-slate-800/80 bg-slate-950/50 px-3 py-2.5">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>
                  PDFs: <strong className="font-mono text-slate-200">{quota.docsUsed}</strong>/{quota.docsLimit}
                </span>
                <span>
                  Q&amp;A: <strong className="font-mono text-slate-200">{quota.questionsToday}</strong>/{quota.dailyLimit}
                </span>
                <span className={authState?.isAuthenticated ? 'font-medium text-emerald-400' : 'text-slate-400'}>
                  {authState?.isAuthenticated ? 'Saved' : 'Guest'}
                </span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                <div
                  className="h-full rounded-full bg-emerald-500 transition-all duration-300"
                  style={{ width: `${docsPercent}%` }}
                />
              </div>
            </div>
          )}

          {/* Course / Folder Tag Filter Pills */}
          {availableTags.length > 1 && (
            <div className="flex gap-1.5 overflow-x-auto px-3 pb-2">
              {availableTags.map((tag) => (
                <button
                  key={tag}
                  type="button"
                  onClick={() => setActiveTagFilter(tag)}
                  className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-medium transition ${
                    activeTagFilter === tag
                      ? 'bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-500/40'
                      : 'bg-slate-800/70 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {tag}
                </button>
              ))}
            </div>
          )}

          {documents.length > 1 && (
            <div className="px-3 pb-2">
              <div className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search PDFs..."
                  className="w-full rounded-lg border border-slate-800 bg-slate-950/70 py-2 pr-7 pl-8 text-[13px] text-slate-200 placeholder-slate-500 focus:border-emerald-500/50 focus:outline-none"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="absolute top-1/2 right-2 -translate-y-1/2 text-slate-500 hover:text-slate-300"
                    aria-label="Clear search"
                  >
                    <X className="h-3 w-3" />
                  </button>
                )}
              </div>
            </div>
          )}

          <div className="flex-1 space-y-1.5 overflow-y-auto px-3 pb-4">
            {isLoadingDocs ? (
              <div className="space-y-2 pt-1">
                {[1, 2, 3].map((item) => (
                  <div
                    key={item}
                    className="h-16 animate-pulse rounded-xl border border-slate-800/70 bg-slate-800/40"
                  />
                ))}
              </div>
            ) : documents.length === 0 ? (
              <div className="mt-4 rounded-xl border border-slate-800/80 bg-slate-950/40 p-4 text-center">
                <FileText className="mx-auto h-8 w-8 text-slate-600" />
                <p className="mt-2.5 text-sm font-semibold text-slate-300">No PDFs yet</p>
                <p className="mt-1 text-xs text-slate-500">Upload a PDF above to get started</p>
              </div>
            ) : filteredDocuments.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-500">
                No PDFs match current filter.
              </p>
            ) : (
              filteredDocuments.map((doc) => {
                const isSelectedMulti = selectedDocIds.includes(doc._id);
                const isActive = multiSelectMode ? isSelectedMulti : doc._id === activeDocId;
                const isConfirming = confirmDeleteId === doc._id;
                const isDeleting = deletingId === doc._id;
                const docTag = doc.folderTag || 'General';

                return (
                  <div
                    key={doc._id}
                    role="button"
                    tabIndex={0}
                    onClick={() => {
                      if (multiSelectMode) {
                        onToggleSelectDoc(doc._id);
                      } else {
                        onSelectDoc(doc._id);
                        onCloseMobile?.();
                      }
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        if (multiSelectMode) {
                          onToggleSelectDoc(doc._id);
                        } else {
                          onSelectDoc(doc._id);
                          onCloseMobile?.();
                        }
                      }
                    }}
                    className={`group relative flex cursor-pointer items-start gap-2.5 rounded-xl border p-3 transition-all ${
                      isActive
                        ? 'border-emerald-500/40 bg-emerald-500/10 shadow-[inset_0_0_0_1px_rgba(16,185,129,0.15)]'
                        : 'border-slate-800/70 bg-slate-900/40 hover:border-slate-700 hover:bg-slate-800/60'
                    }`}
                  >
                    <div
                      className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                        isActive
                          ? 'bg-emerald-500/20 text-emerald-400'
                          : 'bg-slate-800 text-slate-400 group-hover:text-slate-300'
                      }`}
                    >
                      {multiSelectMode ? (
                        isSelectedMulti ? (
                          <CheckSquare className="h-4 w-4 text-emerald-400" />
                        ) : (
                          <Square className="h-4 w-4" />
                        )
                      ) : (
                        <FileText className="h-4 w-4" />
                      )}
                    </div>

                    <div className="min-w-0 flex-1">
                      <p
                        className={`truncate text-sm font-semibold ${
                          isActive ? 'text-emerald-200' : 'text-slate-200'
                        }`}
                        title={doc.fileName}
                      >
                        {doc.fileName}
                      </p>
                      <div className="mt-1 font-mono text-xs text-slate-400">
                        <span>
                          {doc.pageCount || 0} {doc.pageCount === 1 ? 'page' : 'pages'}
                        </span>
                      </div>

                      {/* Optional Custom Course Tag + OCR Badge */}
                      {(docTag !== 'General' || doc.ocrApplied) && (
                        <div
                          className="mt-1.5 flex flex-wrap items-center gap-1.5"
                          onClick={(e) => e.stopPropagation()}
                        >
                          {docTag !== 'General' &&
                            (editingTagId === doc._id ? (
                              <form
                                onSubmit={(e) => handleSaveTag(e, doc._id)}
                                className="flex items-center gap-1"
                              >
                                <input
                                  type="text"
                                  autoFocus
                                  maxLength={32}
                                  value={tagDraft}
                                  onChange={(e) => setTagDraft(e.target.value)}
                                  className="w-28 rounded border border-emerald-500/50 bg-slate-950 px-2 py-0.5 text-xs text-slate-100 focus:outline-none"
                                  placeholder="e.g. CS527"
                                />
                                <button
                                  type="submit"
                                  className="rounded bg-emerald-500/20 p-0.5 text-emerald-300 hover:bg-emerald-500/30"
                                  aria-label="Save tag"
                                >
                                  <Check className="h-3 w-3" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingTagId(null)}
                                  className="rounded bg-slate-800 p-0.5 text-slate-400"
                                  aria-label="Cancel tag edit"
                                >
                                  <X className="h-3 w-3" />
                                </button>
                              </form>
                            ) : (
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingTagId(doc._id);
                                  setTagDraft(docTag);
                                }}
                                className="inline-flex items-center gap-1 rounded bg-slate-800/80 px-2 py-0.5 text-[11px] font-medium text-slate-300 hover:bg-slate-700 hover:text-emerald-300"
                                title="Click to change course/folder tag"
                              >
                                <Tag className="h-3 w-3 text-emerald-400" />
                                {docTag}
                              </button>
                            ))}

                          {doc.ocrApplied && (
                            <span className="inline-flex items-center gap-0.5 rounded bg-emerald-500/15 px-1.5 py-0.5 font-mono text-[11px] text-emerald-300">
                              <Sparkles className="h-2.5 w-2.5" />
                              OCR
                            </span>
                          )}
                        </div>
                      )}
                    </div>

                    <div
                      className="flex shrink-0 items-center gap-1"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {isDeleting ? (
                        <Loader2 className="h-4 w-4 animate-spin text-rose-400" />
                      ) : isConfirming ? (
                        <>
                          <button
                            type="button"
                            onClick={(e) => handleConfirmDelete(e, doc._id)}
                            className="rounded-md bg-rose-500/20 p-1 text-rose-300 hover:bg-rose-500/30"
                            title="Confirm delete"
                            aria-label={`Confirm delete ${doc.fileName}`}
                          >
                            <Check className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setConfirmDeleteId(null);
                            }}
                            className="rounded-md bg-slate-800 p-1 text-slate-400 hover:text-slate-200"
                            title="Cancel delete"
                            aria-label="Cancel delete"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setConfirmDeleteId(doc._id);
                          }}
                          className="rounded-md p-1 text-slate-500 opacity-70 transition-opacity hover:bg-rose-500/15 hover:text-rose-400 group-hover:opacity-100"
                          title="Delete PDF"
                          aria-label={`Delete ${doc.fileName}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Study Tools Quick Launchers — shown once a document is active */}
        {activeDoc && !multiSelectMode && (
          <div className="flex h-[108px] shrink-0 flex-col justify-center border-t border-slate-800/80 bg-slate-900/95 px-3.5 py-2.5">
            <p className="mb-2 text-xs font-semibold tracking-wider text-slate-400 uppercase">
              AI Study Tools
            </p>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => {
                  onOpenStudyTools('summary');
                  onCloseMobile?.();
                }}
                className="flex flex-col items-center gap-1 rounded-lg border border-slate-800 bg-slate-950/60 px-2 py-2 text-xs font-medium text-slate-300 transition hover:border-emerald-500/40 hover:bg-emerald-500/10 hover:text-emerald-300"
              >
                <BookOpen className="h-4 w-4 text-emerald-400" />
                Summary
              </button>
              <button
                type="button"
                onClick={() => {
                  onOpenStudyTools('flashcards');
                  onCloseMobile?.();
                }}
                className="flex flex-col items-center gap-1 rounded-lg border border-slate-800 bg-slate-950/60 px-2 py-2 text-xs font-medium text-slate-300 transition hover:border-emerald-500/40 hover:bg-emerald-500/10 hover:text-emerald-300"
              >
                <Layers className="h-4 w-4 text-emerald-400" />
                Flashcards
              </button>
              <button
                type="button"
                onClick={() => {
                  onOpenStudyTools('quiz');
                  onCloseMobile?.();
                }}
                className="flex flex-col items-center gap-1 rounded-lg border border-slate-800 bg-slate-950/60 px-2 py-2 text-xs font-medium text-slate-300 transition hover:border-emerald-500/40 hover:bg-emerald-500/10 hover:text-emerald-300"
              >
                <HelpCircle className="h-4 w-4 text-emerald-400" />
                Quiz
              </button>
            </div>
          </div>
        )}

        {/* Account / Guest Footer */}
        <div className="flex h-[68px] shrink-0 items-center border-t border-slate-800/80 bg-slate-950/60 px-4 py-3">
          {authState?.isAuthenticated && authState?.user ? (
            <div className="flex w-full items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2.5">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-500/20 text-emerald-400">
                  <UserCheck className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-slate-100">
                    {authState.user.name}
                  </p>
                  <p className="truncate text-xs text-slate-400">{authState.user.email}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={onLogout}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs font-medium text-slate-300 hover:border-rose-500/40 hover:text-rose-300"
                title="Sign out"
              >
                <LogOut className="h-3.5 w-3.5" />
                Sign Out
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => {
                onOpenAuth();
                onCloseMobile?.();
              }}
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2.5 text-sm font-semibold text-emerald-300 transition hover:bg-emerald-500/20"
            >
              <LogIn className="h-4 w-4" />
              Sign In
            </button>
          )}
        </div>
      </aside>
    </>
  );
}
