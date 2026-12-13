import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, X } from 'lucide-react';
import Sidebar from '../components/Sidebar.jsx';
import ChatWindow from '../components/ChatWindow.jsx';
import PdfViewerPane from '../components/PdfViewerPane.jsx';
import StudyToolsModal from '../components/StudyToolsModal.jsx';
import AuthModal from '../components/AuthModal.jsx';
import {
  getAuthMe,
  logoutUser,
  getDocuments,
  uploadDocument,
  updateDocumentTag,
  deleteDocument,
  getChatHistory,
  clearChatHistory,
  askQuestionStream,
  generateStudyTool,
  extractErrorMessage,
  isBackendOfflineError,
} from '../services/api.js';

export default function Home() {
  const [documents, setDocuments] = useState([]);
  const [activeDocId, setActiveDocId] = useState(null);
  const [multiSelectMode, setMultiSelectMode] = useState(false);
  const [selectedDocIds, setSelectedDocIds] = useState([]);
  const [isLoadingDocs, setIsLoadingDocs] = useState(true);
  const [backendOffline, setBackendOffline] = useState(false);

  const [authState, setAuthState] = useState({
    isAuthenticated: false,
    user: null,
    googleAuthEnabled: false,
    quota: null,
  });
  const [authModalOpen, setAuthModalOpen] = useState(false);

  const [chatsByDoc, setChatsByDoc] = useState({});
  const [multiChatMessages, setMultiChatMessages] = useState([]);
  const [loadedHistoryIds, setLoadedHistoryIds] = useState({});
  const [loadingHistoryDocId, setLoadingHistoryDocId] = useState(null);
  const [askingKeys, setAskingKeys] = useState({});
  const [studyCacheByDoc, setStudyCacheByDoc] = useState({});
  const [localBlobUrls, setLocalBlobUrls] = useState({});

  const [viewerState, setViewerState] = useState({
    open: false,
    documentId: null,
    pageNumber: 1,
    highlightSnippet: '',
  });

  const [uploadState, setUploadState] = useState({
    uploading: false,
    indexing: false,
    progress: 0,
    fileName: '',
    error: null,
  });

  const [studyModal, setStudyModal] = useState({
    open: false,
    initialTab: 'summary',
  });

  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [toast, setToast] = useState(null);

  const showToast = useCallback((type, message) => {
    setToast({ type, message });
  }, []);

  const refreshWorkspace = useCallback(async () => {
    setIsLoadingDocs(true);
    try {
      const [me, docsRes] = await Promise.all([getAuthMe(), getDocuments()]);
      setAuthState({
        isAuthenticated: Boolean(me.isAuthenticated),
        user: me.user || null,
        googleAuthEnabled: Boolean(me.googleAuthEnabled),
        quota: docsRes.quota || me.quota || null,
      });
      setDocuments(docsRes.documents);
      setBackendOffline(false);
      setActiveDocId((prev) => {
        if (prev && docsRes.documents.some((d) => d._id === prev)) return prev;
        return docsRes.documents[0]?._id || null;
      });
    } catch (err) {
      if (isBackendOfflineError(err)) {
        setBackendOffline(true);
      } else {
        showToast('error', extractErrorMessage(err, 'Failed to load workspace.'));
      }
    } finally {
      setIsLoadingDocs(false);
    }
  }, [showToast]);

  useEffect(() => {
    refreshWorkspace();
  }, [refreshWorkspace]);

  // Revoke any local PDF blob URLs on unmount
  useEffect(() => {
    return () => {
      Object.values(localBlobUrls).forEach((url) => URL.revokeObjectURL(url));
    };
  }, [localBlobUrls]);

  // Fetch saved MongoDB conversation when selecting a single PDF
  useEffect(() => {
    if (multiSelectMode || !activeDocId || loadedHistoryIds[activeDocId]) return;

    let cancelled = false;
    const fetchHistory = async () => {
      setLoadingHistoryDocId(activeDocId);
      try {
        const savedMessages = await getChatHistory(activeDocId);
        if (!cancelled) {
          setChatsByDoc((prev) => ({
            ...prev,
            [activeDocId]: savedMessages,
          }));
          setLoadedHistoryIds((prev) => ({ ...prev, [activeDocId]: true }));
        }
      } catch (err) {
        if (!cancelled && !isBackendOfflineError(err)) {
          setLoadedHistoryIds((prev) => ({ ...prev, [activeDocId]: true }));
        }
      } finally {
        if (!cancelled) {
          setLoadingHistoryDocId((curr) => (curr === activeDocId ? null : curr));
        }
      }
    };

    fetchHistory();
    return () => {
      cancelled = true;
    };
  }, [multiSelectMode, activeDocId, loadedHistoryIds]);

  const handleUpload = async (file) => {
    if (!file) return;
    const isPdfMime = file.type === 'application/pdf';
    const isPdfExt = file.name.toLowerCase().endsWith('.pdf');
    if (!isPdfMime && !isPdfExt) {
      const msg = 'Only PDF files (.pdf) are supported.';
      setUploadState((prev) => ({ ...prev, error: msg }));
      showToast('error', msg);
      return;
    }
    if (file.size === 0) {
      const msg = 'Selected PDF file is empty.';
      setUploadState((prev) => ({ ...prev, error: msg }));
      showToast('error', msg);
      return;
    }
    if (file.size > 15 * 1024 * 1024) {
      const msg = 'File exceeds the 15 MB upload limit.';
      setUploadState((prev) => ({ ...prev, error: msg }));
      showToast('error', msg);
      return;
    }

    setUploadState({
      uploading: true,
      indexing: false,
      progress: 0,
      fileName: file.name,
      error: null,
    });

    try {
      const { document: createdDoc, duplicate, message, quota } = await uploadDocument(
        file,
        (percent) => {
          setUploadState((prev) => ({
            ...prev,
            progress: percent,
            indexing: percent >= 100,
          }));
        }
      );

      // Keep local Blob URL in session for instant PDF page visual preview
      const blobUrl = URL.createObjectURL(file);
      setLocalBlobUrls((prev) => {
        if (prev[createdDoc._id]) URL.revokeObjectURL(prev[createdDoc._id]);
        return { ...prev, [createdDoc._id]: blobUrl };
      });

      setDocuments((prev) => [createdDoc, ...prev.filter((d) => d._id !== createdDoc._id)]);
      setActiveDocId(createdDoc._id);
      setMultiSelectMode(false);
      setBackendOffline(false);
      if (quota) {
        setAuthState((prev) => ({ ...prev, quota }));
      }
      if (duplicate) {
        showToast('info', message || `"${createdDoc.fileName}" is already in your library.`);
      } else if (createdDoc.ocrApplied) {
        showToast('info', `Indexed "${createdDoc.fileName}" using AI OCR.`);
      }
      setUploadState({
        uploading: false,
        indexing: false,
        progress: 0,
        fileName: '',
        error: null,
      });
    } catch (err) {
      if (isBackendOfflineError(err)) {
        setBackendOffline(true);
      }
      const errMsg = extractErrorMessage(err, 'Failed to upload PDF.');
      setUploadState({
        uploading: false,
        indexing: false,
        progress: 0,
        fileName: '',
        error: errMsg,
      });
      showToast('error', errMsg);
    }
  };

  const handleUpdateTag = async (docId, folderTag) => {
    try {
      const updated = await updateDocumentTag(docId, folderTag);
      setDocuments((prev) => prev.map((d) => (d._id === docId ? updated : d)));
    } catch (err) {
      showToast('error', extractErrorMessage(err, 'Failed to update folder tag.'));
    }
  };

  const handleDeleteDoc = async (docId) => {
    try {
      const res = await deleteDocument(docId);
      setDocuments((prev) => {
        const remaining = prev.filter((d) => d._id !== docId);
        setActiveDocId((currActive) =>
          currActive === docId ? remaining[0]?._id || null : currActive
        );
        return remaining;
      });
      setSelectedDocIds((prev) => prev.filter((id) => id !== docId));

      if (viewerState.documentId === docId) {
        setViewerState({ open: false, documentId: null, pageNumber: 1, highlightSnippet: '' });
      }

      if (localBlobUrls[docId]) {
        URL.revokeObjectURL(localBlobUrls[docId]);
        setLocalBlobUrls((prev) => {
          const next = { ...prev };
          delete next[docId];
          return next;
        });
      }

      if (res.quota) {
        setAuthState((prev) => ({ ...prev, quota: res.quota }));
      }

      setChatsByDoc((prev) => {
        const next = { ...prev };
        delete next[docId];
        return next;
      });
      setLoadedHistoryIds((prev) => {
        const next = { ...prev };
        delete next[docId];
        return next;
      });
      setStudyCacheByDoc((prev) => {
        const next = { ...prev };
        delete next[docId];
        return next;
      });
    } catch (err) {
      showToast('error', extractErrorMessage(err, 'Failed to delete document.'));
    }
  };

  const handleToggleMultiMode = () => {
    setMultiSelectMode((prev) => {
      const next = !prev;
      if (next) {
        setSelectedDocIds(activeDocId ? [activeDocId] : []);
        setViewerState((v) => ({ ...v, open: false }));
      }
      return next;
    });
  };

  const handleToggleSelectDoc = (docId) => {
    setSelectedDocIds((prev) => {
      if (prev.includes(docId)) {
        return prev.filter((id) => id !== docId);
      }
      if (prev.length >= 5) {
        showToast('error', 'You can compare up to 5 PDFs at a time.');
        return prev;
      }
      return [...prev, docId];
    });
  };

  const handleClearChat = async () => {
    if (multiSelectMode) {
      setMultiChatMessages([]);
      return;
    }
    if (!activeDocId) return;
    try {
      await clearChatHistory(activeDocId);
      setChatsByDoc((prev) => ({ ...prev, [activeDocId]: [] }));
      showToast('info', 'Chat history cleared for this document.');
    } catch (err) {
      showToast('error', extractErrorMessage(err, 'Failed to clear chat history.'));
    }
  };

  const handleSendMessage = async (questionText) => {
    const targetIds = multiSelectMode ? selectedDocIds : activeDocId ? [activeDocId] : [];
    if (targetIds.length === 0) return;

    const chatKey = multiSelectMode ? 'MULTI' : activeDocId;
    if (askingKeys[chatKey]) return;

    const existingMessages = multiSelectMode
      ? multiChatMessages
      : chatsByDoc[activeDocId] || [];

    const history = existingMessages
      .filter((m) => !m.isError)
      .slice(-6)
      .map((m) => ({
        role: m.role === 'assistant' ? 'model' : 'user',
        content: m.content,
      }));

    const userMsgId = `user-${Date.now()}`;
    const streamMsgId = `assistant-${Date.now()}`;

    const appendMsgs = (prevList) => [
      ...prevList,
      { id: userMsgId, role: 'user', content: questionText },
      { id: streamMsgId, role: 'assistant', content: '', citations: [], isStreaming: true },
    ];

    if (multiSelectMode) {
      setMultiChatMessages(appendMsgs);
    } else {
      setChatsByDoc((prev) => ({ ...prev, [activeDocId]: appendMsgs(prev[activeDocId] || []) }));
    }

    setAskingKeys((prev) => ({ ...prev, [chatKey]: true }));

    const updateStreamMsg = (updater) => {
      if (multiSelectMode) {
        setMultiChatMessages((list) => list.map((m) => (m.id === streamMsgId ? updater(m) : m)));
      } else {
        setChatsByDoc((prev) => ({
          ...prev,
          [chatKey]: (prev[chatKey] || []).map((m) => (m.id === streamMsgId ? updater(m) : m)),
        }));
      }
    };

    try {
      const { answer, citations, quota } = await askQuestionStream({
        documentId: targetIds.length === 1 ? targetIds[0] : undefined,
        documentIds: targetIds,
        question: questionText,
        history,
        onToken: (delta) => {
          updateStreamMsg((msg) => ({ ...msg, content: msg.content + delta }));
        },
      });

      setBackendOffline(false);
      if (quota) {
        setAuthState((prev) => ({ ...prev, quota }));
      }

      updateStreamMsg((msg) => ({
        ...msg,
        content: answer,
        citations,
        isStreaming: false,
      }));
    } catch (err) {
      if (isBackendOfflineError(err)) {
        setBackendOffline(true);
      }
      const errText = extractErrorMessage(err, 'Could not generate an answer. Please try again.');
      updateStreamMsg((msg) => ({
        ...msg,
        content: errText,
        isError: true,
        isStreaming: false,
        citations: [],
      }));
    } finally {
      setAskingKeys((prev) => ({ ...prev, [chatKey]: false }));
    }
  };

  const handleOpenViewer = (docId, pageNumber = 1, highlightSnippet = '') => {
    if (!docId) return;
    setViewerState({
      open: true,
      documentId: docId,
      pageNumber,
      highlightSnippet,
    });
  };

  const handleOpenStudyTools = (tab) => {
    if (!activeDocId) return;
    setStudyModal({ open: true, initialTab: tab });
  };

  const handleGenerateStudyTool = async (mode, forceRegenerate = false) => {
    const targetDocId = activeDocId;
    if (!targetDocId) return null;

    if (!forceRegenerate && studyCacheByDoc[targetDocId]?.[mode]) {
      return studyCacheByDoc[targetDocId][mode];
    }

    const count = mode === 'flashcards' ? 8 : mode === 'quiz' ? 5 : undefined;
    try {
      const data = await generateStudyTool({
        documentId: targetDocId,
        mode,
        count,
        forceRegenerate,
      });

      setBackendOffline(false);
      setStudyCacheByDoc((prev) => ({
        ...prev,
        [targetDocId]: {
          ...(prev[targetDocId] || {}),
          [mode]: data,
        },
      }));
      return data;
    } catch (err) {
      if (isBackendOfflineError(err)) {
        setBackendOffline(true);
      }
      throw new Error(extractErrorMessage(err, `Failed to generate ${mode}.`));
    }
  };

  const handleAuthSuccess = async (result) => {
    setChatsByDoc({});
    setMultiChatMessages([]);
    setLoadedHistoryIds({});
    setStudyCacheByDoc({});
    await refreshWorkspace();
    const claimedMsg =
      result.claimedDocsCount > 0
        ? `Signed in & saved ${result.claimedDocsCount} PDF(s) to your account!`
        : `Welcome, ${result.user?.name || 'back'}!`;
    showToast('info', claimedMsg);
  };

  const handleLogout = async () => {
    try {
      await logoutUser();
      setChatsByDoc({});
      setMultiChatMessages([]);
      setLoadedHistoryIds({});
      setStudyCacheByDoc({});
      setViewerState({ open: false, documentId: null, pageNumber: 1, highlightSnippet: '' });
      await refreshWorkspace();
      showToast('info', 'Signed out. Switched back to Guest workspace.');
    } catch (err) {
      showToast('error', extractErrorMessage(err, 'Failed to sign out.'));
    }
  };

  const activeDoc = documents.find((d) => d._id === activeDocId) || null;
  const selectedDocs = documents.filter((d) => selectedDocIds.includes(d._id));
  const activeMessages = multiSelectMode
    ? multiChatMessages
    : activeDocId
      ? chatsByDoc[activeDocId] || []
      : [];
  const chatKey = multiSelectMode ? 'MULTI' : activeDocId;
  const isAsking = Boolean(chatKey && askingKeys[chatKey]);
  const isLoadingHistory = Boolean(!multiSelectMode && activeDocId && loadingHistoryDocId === activeDocId);
  const activeStudyCache = activeDocId ? studyCacheByDoc[activeDocId] || {} : {};

  return (
    <div className="relative flex h-[100dvh] w-full overflow-hidden bg-slate-950 text-slate-100">
      <Sidebar
        documents={documents}
        activeDocId={activeDocId}
        selectedDocIds={selectedDocIds}
        multiSelectMode={multiSelectMode}
        onToggleMultiMode={handleToggleMultiMode}
        onToggleSelectDoc={handleToggleSelectDoc}
        onSelectDoc={setActiveDocId}
        onDeleteDoc={handleDeleteDoc}
        onUpdateTag={handleUpdateTag}
        isLoadingDocs={isLoadingDocs}
        uploadState={uploadState}
        onUpload={handleUpload}
        onClearUploadError={() => setUploadState((prev) => ({ ...prev, error: null }))}
        onOpenStudyTools={handleOpenStudyTools}
        mobileOpen={mobileSidebarOpen}
        onCloseMobile={() => setMobileSidebarOpen(false)}
        backendOffline={backendOffline}
        authState={authState}
        onOpenAuth={() => setAuthModalOpen(true)}
        onLogout={handleLogout}
      />

      <ChatWindow
        activeDoc={activeDoc}
        selectedDocs={selectedDocs}
        documentsCount={documents.length}
        multiSelectMode={multiSelectMode}
        messages={activeMessages}
        isAsking={isAsking}
        isLoadingHistory={isLoadingHistory}
        uploadState={uploadState}
        onUpload={handleUpload}
        onSendMessage={handleSendMessage}
        onClearChat={handleClearChat}
        onOpenStudyTools={handleOpenStudyTools}
        onOpenSidebar={() => setMobileSidebarOpen(true)}
        onOpenViewer={handleOpenViewer}
        backendOffline={backendOffline}
      />

      <PdfViewerPane
        isOpen={viewerState.open}
        documentId={viewerState.documentId}
        pageNumber={viewerState.pageNumber}
        highlightSnippet={viewerState.highlightSnippet}
        localBlobUrl={viewerState.documentId ? localBlobUrls[viewerState.documentId] : null}
        onChangePage={(nextPage) =>
          setViewerState((prev) => ({ ...prev, pageNumber: nextPage, highlightSnippet: '' }))
        }
        onClose={() => setViewerState((prev) => ({ ...prev, open: false }))}
      />

      <StudyToolsModal
        isOpen={studyModal.open}
        onClose={() => setStudyModal((prev) => ({ ...prev, open: false }))}
        activeDoc={activeDoc}
        initialTab={studyModal.initialTab}
        studyCache={activeStudyCache}
        onGenerate={handleGenerateStudyTool}
        onOpenPage={(docId, pageNum) => {
          setStudyModal((prev) => ({ ...prev, open: false }));
          handleOpenViewer(docId, pageNum, '');
        }}
      />

      <AuthModal
        isOpen={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        onAuthSuccess={handleAuthSuccess}
        googleAuthEnabled={authState.googleAuthEnabled}
      />

      {toast && (
        <div
          className={`fixed right-4 bottom-4 z-50 flex max-w-sm items-start gap-2.5 rounded-xl border bg-slate-900 px-4 py-3 text-xs shadow-2xl ${
            toast.type === 'error'
              ? 'border-rose-500/40 text-rose-200'
              : 'border-emerald-500/40 text-emerald-200'
          }`}
        >
          {toast.type === 'error' ? (
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
          ) : (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
          )}
          <span className="flex-1 leading-relaxed">{toast.message}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            className="rounded p-0.5 text-slate-400 hover:bg-slate-800 hover:text-slate-200"
            aria-label="Dismiss notification"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
