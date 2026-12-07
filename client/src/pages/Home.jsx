import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, X } from 'lucide-react';
import Sidebar from '../components/Sidebar.jsx';
import ChatWindow from '../components/ChatWindow.jsx';
import StudyToolsModal from '../components/StudyToolsModal.jsx';
import {
  getDocuments,
  uploadDocument,
  deleteDocument,
  askQuestion,
  generateStudyTool,
  extractErrorMessage,
  isBackendOfflineError,
} from '../services/api.js';

export default function Home() {
  const [documents, setDocuments] = useState([]);
  const [activeDocId, setActiveDocId] = useState(null);
  const [isLoadingDocs, setIsLoadingDocs] = useState(true);
  const [backendOffline, setBackendOffline] = useState(false);

  const [chatsByDoc, setChatsByDoc] = useState({});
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
  const [toastError, setToastError] = useState(null);

  const loadDocuments = useCallback(async () => {
    setIsLoadingDocs(true);
    try {
      const docs = await getDocuments();
      setDocuments(docs);
      setBackendOffline(false);
      setActiveDocId((prev) => {
        if (prev && docs.some((d) => d._id === prev)) return prev;
        return docs[0]?._id || null;
      });
    } catch (err) {
      if (isBackendOfflineError(err)) {
        setBackendOffline(true);
      } else {
        setToastError(extractErrorMessage(err, 'Failed to load PDF library.'));
      }
    } finally {
      setIsLoadingDocs(false);
    }
  }, []);

  useEffect(() => {
    loadDocuments();
  }, [loadDocuments]);

  const handleUpload = async (file) => {
    setUploadState({
      uploading: true,
      indexing: false,
      progress: 0,
      fileName: file.name,
      error: null,
    });

    try {
      const createdDoc = await uploadDocument(file, (percent) => {
        setUploadState((prev) => ({
          ...prev,
          progress: percent,
          indexing: percent >= 100,
        }));
      });

      setDocuments((prev) => [createdDoc, ...prev.filter((d) => d._id !== createdDoc._id)]);
      setActiveDocId(createdDoc._id);
      setBackendOffline(false);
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
      await deleteDocument(docId);
      setDocuments((prev) => {
        const remaining = prev.filter((d) => d._id !== docId);
        setActiveDocId((currActive) =>
          currActive === docId ? remaining[0]?._id || null : currActive
        );
        return remaining;
      });

      setChatsByDoc((prev) => {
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
      setToastError(extractErrorMessage(err, 'Failed to delete document.'));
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

    const userMsg = {
      id: `user-${Date.now()}`,
      role: 'user',
      content: questionText,
    };

    setChatsByDoc((prev) => ({
      ...prev,
      [targetDocId]: [...(prev[targetDocId] || []), userMsg],
    }));

    setAskingDocIds((prev) => ({ ...prev, [targetDocId]: true }));

    try {
      const { answer, citations } = await askQuestion({
        documentId: targetDocId,
        question: questionText,
        history,
      });

      setBackendOffline(false);
      const assistantMsg = {
        id: `assistant-${Date.now()}`,
        role: 'assistant',
        content: answer,
        citations,
      };

      setChatsByDoc((prev) => ({
        ...prev,
        [targetDocId]: [...(prev[targetDocId] || []), assistantMsg],
      }));
    } catch (err) {
      if (isBackendOfflineError(err)) {
        setBackendOffline(true);
      }
      const errorMsg = {
        id: `err-${Date.now()}`,
        role: 'assistant',
        isError: true,
        content: extractErrorMessage(err, 'Could not generate an answer. Please try again.'),
        citations: [],
      };
      setChatsByDoc((prev) => ({
        ...prev,
        [targetDocId]: [...(prev[targetDocId] || []), errorMsg],
      }));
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

  const activeDoc = documents.find((d) => d._id === activeDocId) || null;
  const activeMessages = activeDocId ? chatsByDoc[activeDocId] || [] : [];
  const isAsking = Boolean(activeDocId && askingDocIds[activeDocId]);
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
      />

      <ChatWindow
        activeDoc={activeDoc}
        messages={activeMessages}
        isAsking={isAsking}
        onSendMessage={handleSendMessage}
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

      {toastError && (
        <div className="fixed right-4 bottom-4 z-50 flex max-w-sm items-start gap-2.5 rounded-xl border border-rose-500/40 bg-slate-900 px-4 py-3 text-xs text-rose-200 shadow-2xl">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
          <span className="flex-1 leading-relaxed">{toastError}</span>
          <button
            type="button"
            onClick={() => setToastError(null)}
            className="rounded p-0.5 text-slate-400 hover:bg-slate-800 hover:text-slate-200"
            aria-label="Dismiss error"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
