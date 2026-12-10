import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, X } from 'lucide-react';
import Sidebar from '../components/Sidebar.jsx';
import ChatWindow from '../components/ChatWindow.jsx';
import StudyToolsModal from '../components/StudyToolsModal.jsx';
import AuthModal from '../components/AuthModal.jsx';
import {
  getAuthMe,
  logoutUser,
  getDocuments,
  uploadDocument,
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
  const [isLoadingDocs, setIsLoadingDocs] = useState(true);
  const [backendOffline, setBackendOffline] = useState(false);

  const [authState, setAuthState] = useState({
    isAuthenticated: false,
    user: null,
    quota: null,
  });
  const [authModalOpen, setAuthModalOpen] = useState(false);

  const [chatsByDoc, setChatsByDoc] = useState({});
  const [loadedHistoryIds, setLoadedHistoryIds] = useState({});
  const [loadingHistoryDocId, setLoadingHistoryDocId] = useState(null);
  const [askingDocIds, setAskingDocIds] = useState({});
  const [studyCacheByDoc, setStudyCacheByDoc] = useState({});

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
  const [toast, setToast] = useState(null); // { type: 'error' | 'info', message: string }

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

  // Fetch saved MongoDB conversation when selecting a document
  useEffect(() => {
    if (!activeDocId || loadedHistoryIds[activeDocId]) return;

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
  }, [activeDocId, loadedHistoryIds]);

  const handleUpload = async (file) => {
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

      setDocuments((prev) => [createdDoc, ...prev.filter((d) => d._id !== createdDoc._id)]);
      setActiveDocId(createdDoc._id);
      setBackendOffline(false);
      if (quota) {
        setAuthState((prev) => ({ ...prev, quota }));
      }
      if (duplicate) {
        showToast('info', message || `"${createdDoc.fileName}" is already in your library.`);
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
      setUploadState({
        uploading: false,
        indexing: false,
        progress: 0,
        fileName: '',
        error: extractErrorMessage(err, 'Failed to upload PDF.'),
      });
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

  const handleClearChat = async () => {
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
    const targetDocId = activeDocId;
    if (!targetDocId || askingDocIds[targetDocId]) return;

    const existingMessages = chatsByDoc[targetDocId] || [];
    const history = existingMessages
      .filter((m) => !m.isError)
      .slice(-6)
      .map((m) => ({
        role: m.role === 'assistant' ? 'model' : 'user',
        content: m.content,
      }));

    const userMsgId = `user-${Date.now()}`;
    const streamMsgId = `assistant-${Date.now()}`;

    setChatsByDoc((prev) => ({
      ...prev,
      [targetDocId]: [
        ...(prev[targetDocId] || []),
        { id: userMsgId, role: 'user', content: questionText },
        {
          id: streamMsgId,
          role: 'assistant',
          content: '',
          citations: [],
          isStreaming: true,
        },
      ],
    }));

    setAskingDocIds((prev) => ({ ...prev, [targetDocId]: true }));

    try {
      const { answer, citations, quota } = await askQuestionStream({
        documentId: targetDocId,
        question: questionText,
        history,
        onToken: (delta) => {
          setChatsByDoc((prev) => {
            const list = prev[targetDocId] || [];
            return {
              ...prev,
              [targetDocId]: list.map((msg) =>
                msg.id === streamMsgId ? { ...msg, content: msg.content + delta } : msg
              ),
            };
          });
        },
      });

      setBackendOffline(false);
      if (quota) {
        setAuthState((prev) => ({ ...prev, quota }));
      }

      setChatsByDoc((prev) => {
        const list = prev[targetDocId] || [];
        return {
          ...prev,
          [targetDocId]: list.map((msg) =>
            msg.id === streamMsgId
              ? { ...msg, content: answer, citations, isStreaming: false }
              : msg
          ),
        };
      });
    } catch (err) {
      if (isBackendOfflineError(err)) {
        setBackendOffline(true);
      }
      const errText = extractErrorMessage(err, 'Could not generate an answer. Please try again.');
      setChatsByDoc((prev) => {
        const list = prev[targetDocId] || [];
        return {
          ...prev,
          [targetDocId]: list.map((msg) =>
            msg.id === streamMsgId
              ? { ...msg, content: errText, isError: true, isStreaming: false, citations: [] }
              : msg
          ),
        };
      });
    } finally {
      setAskingDocIds((prev) => ({ ...prev, [targetDocId]: false }));
    }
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
    setLoadedHistoryIds({});
    setStudyCacheByDoc({});
    await refreshWorkspace();
    const claimedMsg =
      result.claimedDocsCount > 0
        ? ` Signed in & saved ${result.claimedDocsCount} PDF(s) to your account!`
        : ` Welcome, ${result.user?.name || 'back'}!`;
    showToast('info', claimedMsg.trim());
  };

  const handleLogout = async () => {
    try {
      await logoutUser();
      setChatsByDoc({});
      setLoadedHistoryIds({});
      setStudyCacheByDoc({});
      await refreshWorkspace();
      showToast('info', 'Signed out. Switched back to Guest workspace.');
    } catch (err) {
      showToast('error', extractErrorMessage(err, 'Failed to sign out.'));
    }
  };

  const activeDoc = documents.find((d) => d._id === activeDocId) || null;
  const activeMessages = activeDocId ? chatsByDoc[activeDocId] || [] : [];
  const isAsking = Boolean(activeDocId && askingDocIds[activeDocId]);
  const isLoadingHistory = Boolean(activeDocId && loadingHistoryDocId === activeDocId);
  const activeStudyCache = activeDocId ? studyCacheByDoc[activeDocId] || {} : {};

  return (
    <div className="relative flex h-screen w-full overflow-hidden bg-slate-950 text-slate-100">
      <Sidebar
        documents={documents}
        activeDocId={activeDocId}
        onSelectDoc={setActiveDocId}
        onDeleteDoc={handleDeleteDoc}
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
        messages={activeMessages}
        isAsking={isAsking}
        isLoadingHistory={isLoadingHistory}
        onSendMessage={handleSendMessage}
        onClearChat={handleClearChat}
        onOpenStudyTools={handleOpenStudyTools}
        onOpenSidebar={() => setMobileSidebarOpen(true)}
        backendOffline={backendOffline}
      />

      <StudyToolsModal
        isOpen={studyModal.open}
        onClose={() => setStudyModal((prev) => ({ ...prev, open: false }))}
        activeDoc={activeDoc}
        initialTab={studyModal.initialTab}
        studyCache={activeStudyCache}
        onGenerate={handleGenerateStudyTool}
      />

      <AuthModal
        isOpen={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        onAuthSuccess={handleAuthSuccess}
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
