import axios from 'axios';

const apiClient = axios.create({
  baseURL: import.meta.env.VITE_API_URL || '/api',
  timeout: 120000,
});

/**
 * Normalizes Axios / Express / proxy errors into user-friendly messages.
 * Distinguishes backend-offline scenarios from structured API errors.
 */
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

export async function getDocuments(status) {
  const params = status ? { status } : undefined;
  const { data } = await apiClient.get('/documents', { params });
  return data.documents || [];
}

export async function uploadDocument(file, onProgress) {
  const formData = new FormData();
  formData.append('pdf', file);

  const { data } = await apiClient.post('/documents/upload', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
    onUploadProgress: (progressEvent) => {
      if (!onProgress || !progressEvent.total) return;
      const percent = Math.round((progressEvent.loaded * 100) / progressEvent.total);
      onProgress(Math.min(100, Math.max(0, percent)));
    },
  });

  return data.document;
}

export async function deleteDocument(documentId) {
  const { data } = await apiClient.delete(`/documents/${documentId}`);
  return data;
}

export async function askQuestion({ documentId, question, history = [] }) {
  const { data } = await apiClient.post('/chat/ask', {
    documentId,
    question,
    history,
  });
  return {
    answer: data.answer,
    citations: data.citations || [],
  };
}

export async function generateStudyTool({ documentId, mode, count }) {
  const payload = { documentId, mode };
  if (typeof count === 'number') {
    payload.count = count;
  }
  const { data } = await apiClient.post('/chat/study-tools', payload);
  return data.data;
}

export default apiClient;
