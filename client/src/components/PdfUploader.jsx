import { useRef, useState } from 'react';
import { UploadCloud, Loader2, AlertCircle, X, FileUp } from 'lucide-react';

const MAX_FILE_SIZE_BYTES = 15 * 1024 * 1024; // 15 MB

export default function PdfUploader({ onUpload, uploadState, onClearError }) {
  const inputRef = useRef(null);
  const [isDragging, setIsDragging] = useState(false);
  const [localError, setLocalError] = useState(null);

  const isBusy = uploadState?.uploading || uploadState?.indexing;
  const activeError = localError || uploadState?.error;

  const validateAndSubmit = (file) => {
    setLocalError(null);
    if (onClearError) onClearError();
    if (!file) return;

    const isPdfMime = file.type === 'application/pdf';
    const isPdfExt = file.name.toLowerCase().endsWith('.pdf');
    if (!isPdfMime && !isPdfExt) {
      setLocalError('Only PDF files (.pdf) are supported.');
      return;
    }

    if (file.size === 0) {
      setLocalError('Selected PDF file is empty.');
      return;
    }

    if (file.size > MAX_FILE_SIZE_BYTES) {
      setLocalError('File exceeds the 15 MB upload limit.');
      return;
    }

    onUpload(file);
  };

  const handleFileChange = (event) => {
    const file = event.target.files?.[0];
    validateAndSubmit(file);
    event.target.value = '';
  };

  const handleDrop = (event) => {
    event.preventDefault();
    event.stopPropagation();
    setIsDragging(false);
    if (isBusy) return;
    const file = event.dataTransfer.files?.[0];
    validateAndSubmit(file);
  };

  const handleDragOver = (event) => {
    event.preventDefault();
    event.stopPropagation();
    if (!isBusy) setIsDragging(true);
  };

  const handleDragLeave = (event) => {
    event.preventDefault();
    event.stopPropagation();
    setIsDragging(false);
  };

  return (
    <div className="space-y-2.5">
      <div
        role="button"
        tabIndex={isBusy ? -1 : 0}
        onClick={() => !isBusy && inputRef.current?.click()}
        onKeyDown={(e) => {
          if (!isBusy && (e.key === 'Enter' || e.key === ' ')) {
            e.preventDefault();
            inputRef.current?.click();
          }
        }}
        onDrop={handleDrop}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        className={`group relative rounded-xl border border-dashed p-4 transition-all duration-200 ${
          isBusy
            ? 'cursor-not-allowed border-emerald-500/40 bg-emerald-500/5'
            : isDragging
              ? 'cursor-copy border-emerald-400 bg-emerald-500/10 shadow-[0_0_20px_rgba(16,185,129,0.12)]'
              : 'cursor-pointer border-slate-700 bg-slate-900/60 hover:border-emerald-500/50 hover:bg-slate-800/60'
        }`}
      >
        <input
          ref={inputRef}
          type="file"
          accept="application/pdf,.pdf"
          onChange={handleFileChange}
          disabled={isBusy}
          className="hidden"
          aria-label="Upload PDF document"
        />

        {isBusy ? (
          <div className="space-y-2.5">
            <div className="flex items-center gap-2.5">
              <Loader2 className="h-5 w-5 shrink-0 animate-spin text-emerald-400" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-medium text-emerald-300">
                  {uploadState.indexing
                    ? 'Indexing & generating 768-d embeddings...'
                    : `Uploading PDF... ${uploadState.progress}%`}
                </p>
                <p className="truncate text-[11px] text-slate-400">
                  {uploadState.fileName || 'Processing document'}
                </p>
              </div>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
              <div
                className={`h-full rounded-full bg-emerald-500 transition-all duration-300 ${
                  uploadState.indexing ? 'w-full animate-pulse' : ''
                }`}
                style={!uploadState.indexing ? { width: `${uploadState.progress}%` } : undefined}
              />
            </div>
          </div>
        ) : (
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-400 ring-1 ring-emerald-500/20 transition-colors group-hover:bg-emerald-500/20">
              {isDragging ? <FileUp className="h-5 w-5" /> : <UploadCloud className="h-5 w-5" />}
            </div>
            <div className="min-w-0">
              <p className="text-xs font-semibold text-slate-200 group-hover:text-emerald-300">
                {isDragging ? 'Drop PDF to index' : 'Upload PDF Document'}
              </p>
              <p className="mt-0.5 text-[11px] text-slate-400">
                Drag & drop or click · Max 15 MB
              </p>
            </div>
          </div>
        )}
      </div>

      {activeError && (
        <div className="flex max-h-36 items-start gap-2 overflow-y-auto rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-400" />
          <span className="min-w-0 flex-1 break-words [overflow-wrap:anywhere] leading-relaxed">
            {activeError}
          </span>
          <button
            type="button"
            onClick={() => {
              setLocalError(null);
              if (onClearError) onClearError();
            }}
            className="shrink-0 rounded p-0.5 text-rose-300/70 hover:bg-rose-500/20 hover:text-rose-200"
            aria-label="Dismiss upload error"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
