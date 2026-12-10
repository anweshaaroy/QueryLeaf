import axios from 'axios';

function normalizeApiBase(raw) {
  if (!raw || raw === '/api') return '/api';
  const trimmed = raw.trim().replace(/\/+$/, '');
  return trimmed.endsWith('/api') ? trimmed : `${trimmed}/api`;
}

const API_BASE = normalizeApiBase(import.meta.env.VITE_API_URL);

const apiClient = axios.create({
  baseURL: API_BASE,
  timeout: 120000,
  withCredentials: true,
});

export function extractErrorMessage(error, fallback = 'Something went wrong. Please try again.') {
  if (error?.response) {
    const data = error.response.data;
    if (data?.error?.message) {
      return data.error.message;
    }
    if (typeof data?.message === 'string' && data.message.trim()) {
      return data.message;
    }
    if (error.response.status >= 500 && !data?.error) {
      return 'Backend API server is unreachable (start the server on port 5000).';
    }
    return `Request failed with status ${error.response.status}.`;
  }

  if (error?.code === 'ECONNABORTED') {
    return 'Request timed out while processing the document. Please try again.';
  }

  if (error?.request) {
    return 'Cannot reach QueryLeaf server. Make sure the backend is running on port 5000.';
  }

  return error?.message || fallback;
}

export function isBackendOfflineError(error) {
  if (!error) return false;
  if (!error.response && error.request) return true;
  if (error.response?.status >= 502 && !error.response?.data?.error) return true;
  if (error.response?.status === 500 && !error.response?.data?.error) return true;
  return false;
}

export async function checkHealth() {
  const { data } = await apiClient.get('/health');
  return data;
}

export async function getAuthMe() {
  const { data } = await apiClient.get('/auth/me');
  return data;
}

export async function registerUser({ name, email, password }) {
  const { data } = await apiClient.post('/auth/register', { name, email, password });
  return data;
}

export async function loginUser({ email, password }) {
  const { data } = await apiClient.post('/auth/login', { email, password });
  return data;
}

export async function resetPassword({ email, recoveryCode, newPassword }) {
  const { data } = await apiClient.post('/auth/reset-password', {
    email,
    recoveryCode,
    newPassword,
  });
  return data;
}

export async function googleLogin(idToken) {
  const { data } = await apiClient.post('/auth/google', { idToken });
  return data;
}

export async function logoutUser() {
  const { data } = await apiClient.post('/auth/logout');
  return data;
}

export async function getDocuments(status) {
  const params = status ? { status } : undefined;
  const { data } = await apiClient.get('/documents', { params });
  return {
    documents: data.documents || [],
    quota: data.quota || null,
  };
}

export async function uploadDocument(file, onProgress, folderTag) {
  const formData = new FormData();
  formData.append('pdf', file);
  if (folderTag) {
    formData.append('folderTag', folderTag);
  }

  const { data } = await apiClient.post('/documents/upload', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
    onUploadProgress: (progressEvent) => {
      if (!onProgress || !progressEvent.total) return;
      const percent = Math.round((progressEvent.loaded * 100) / progressEvent.total);
      onProgress(Math.min(100, Math.max(0, percent)));
    },
  });

  return {
    document: data.document,
    duplicate: Boolean(data.duplicate),
    message: data.message || null,
    quota: data.quota || null,
  };
}

export async function updateDocumentTag(documentId, folderTag) {
  const { data } = await apiClient.patch(`/documents/${documentId}/tag`, { folderTag });
  return data.document;
}

export async function getDocumentPage(documentId, pageNumber) {
  const { data } = await apiClient.get(`/documents/${documentId}/page/${pageNumber}`);
  return data;
}

export async function deleteDocument(documentId) {
  const { data } = await apiClient.delete(`/documents/${documentId}`);
  return data;
}

export async function getChatHistory(documentId) {
  const { data } = await apiClient.get(`/chat/history/${documentId}`);
  return data.messages || [];
}

export async function clearChatHistory(documentId) {
  const { data } = await apiClient.delete(`/chat/history/${documentId}`);
  return data;
}

export async function askQuestion({ documentId, documentIds, question, history = [] }) {
  const { data } = await apiClient.post('/chat/ask', {
    documentId,
    documentIds,
    question,
    history,
  });
  return {
    answer: data.answer,
    citations: data.citations || [],
    quota: data.quota || null,
  };
}

export async function askQuestionStream({
  documentId,
  documentIds,
  question,
  history = [],
  onToken,
}) {
  const response = await fetch(`${API_BASE}/chat/ask-stream`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({ documentId, documentIds, question, history }),
  });

  if (!response.ok) {
    let errMsg = `Request failed with status ${response.status}.`;
    try {
      const errJson = await response.json();
      if (errJson?.error?.message) errMsg = errJson.error.message;
    } catch {
      // Ignore JSON parse fallback
    }
    const err = new Error(errMsg);
    err.status = response.status;
    throw err;
  }

  if (!response.body) {
    return askQuestion({ documentId, documentIds, question, history });
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';
  let finalPayload = null;

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true });
    const events = buffer.split('\n\n');
    buffer = events.pop() || '';

    for (const rawEvent of events) {
      const line = rawEvent
        .split('\n')
        .find((l) => l.startsWith('data: '));
      if (!line) continue;

      const payload = JSON.parse(line.slice(6));
      if (payload.type === 'token' && onToken) {
        onToken(payload.text || '');
      } else if (payload.type === 'done') {
        finalPayload = {
          answer: payload.answer,
          citations: payload.citations || [],
          quota: payload.quota || null,
        };
      } else if (payload.type === 'error') {
        throw new Error(payload.message || 'Streaming error occurred.');
      }
    }
  }

  if (!finalPayload) {
    throw new Error('Stream ended unexpectedly without a final response.');
  }

  return finalPayload;
}

export async function generateStudyTool({
  documentId,
  mode,
  count,
  forceRegenerate = false,
}) {
  const payload = { documentId, mode, forceRegenerate };
  if (typeof count === 'number') {
    payload.count = count;
  }
  const { data } = await apiClient.post('/chat/study-tools', payload);
  return data.data;
}

export default apiClient;
