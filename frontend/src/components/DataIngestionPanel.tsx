import { type ChangeEvent, type DragEvent, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Chrome,
  ClipboardList,
  Database,
  FileSpreadsheet,
  Loader2,
  Upload,
  X,
} from 'lucide-react';
import type { AnalyzePayload, StreamProgressState } from '../types';

interface DataIngestionPanelProps {
  loading: boolean;
  progress: StreamProgressState | null;
  error: string | null;
  onClearError: () => void;
  onAnalyze: (payload: AnalyzePayload) => void;
  onOpenExtension?: () => void;
}

const PIPELINE_STEPS = [
  { id: 'cleaning', label: 'Lọc rác & nhận xu (Python)' },
  { id: 'batch', label: 'Phân loại cảm xúc & lỗi theo lô' },
  { id: 'counting', label: 'Đếm số lượng & % (Python)' },
  { id: 'report', label: 'Sinh báo cáo đề xuất hành động' },
];

function getStepStatus(
  stepId: string,
  progress: StreamProgressState | null,
): 'done' | 'active' | 'pending' {
  if (!progress) return 'pending';
  const order = ['cleaning', 'batch', 'counting', 'report'];
  const currentMap: Record<string, number> = {
    cleaning: 0,
    cleaning_done: 1,
    batch: 1,
    counting: 2,
    report: 3,
    done: 4,
  };
  const currentIdx = currentMap[progress.step] ?? 0;
  const targetIdx = order.indexOf(stepId);
  if (targetIdx < currentIdx) return 'done';
  if (targetIdx === currentIdx) return 'active';
  return 'pending';
}

export function DataIngestionPanel({
  loading,
  progress,
  error,
  onClearError,
  onAnalyze,
  onOpenExtension,
}: DataIngestionPanelProps) {
  const [activeTab, setActiveTab] = useState<'file' | 'text'>('file');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [rawText, setRawText] = useState('');
  const [isDragging, setIsDragging] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const displayError = error || localError;

  const handleFilePick = (file: File | undefined) => {
    if (!file) return;
    const lower = file.name.toLowerCase();
    if (!lower.endsWith('.csv') && !lower.endsWith('.xlsx') && !lower.endsWith('.xls')) {
      setLocalError('Vui lòng chọn file định dạng .csv, .xlsx hoặc .xls.');
      return;
    }
    setLocalError(null);
    onClearError();
    setSelectedFile(file);
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    handleFilePick(e.dataTransfer.files?.[0]);
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    handleFilePick(e.target.files?.[0]);
  };

  const handleSubmit = () => {
    setLocalError(null);
    onClearError();
    if (activeTab === 'file') {
      if (!selectedFile) {
        setLocalError('Vui lòng chọn file CSV hoặc Excel (.xlsx) chứa danh sách đánh giá cần phân tích.');
        return;
      }
      onAnalyze({ kind: 'file', file: selectedFile });
    } else {
      if (!rawText.trim()) {
        setLocalError('Vui lòng dán ít nhất 1 dòng bình luận để phân tích.');
        return;
      }
      onAnalyze({ kind: 'text', rawText });
    }
  };

  return (
    <section
      aria-label="Khu vực nạp dữ liệu đánh giá"
      className="rounded-xl border border-[var(--color-border)] bg-white p-4 shadow-sm sm:p-5"
    >
      <div className="mb-4 flex flex-col gap-3 border-b border-[var(--color-muted)] pb-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h2 className="flex items-center gap-2 text-base font-semibold text-[var(--color-heading)] sm:text-lg">
            <Database className="h-5 w-5 text-[var(--color-primary)]" aria-hidden="true" />
            <span>Nạp dữ liệu đánh giá sản phẩm</span>
          </h2>
          <p className="mt-0.5 text-sm text-[var(--color-text-muted)]">
            Hỗ trợ file xuất từ Shopee / TikTok Shop (.csv, .xlsx) hoặc dán danh sách bình luận thô.
            Python tự động lọc bỏ bình luận nhận xu, ngắn và trùng lặp trước khi gửi Gemini AI.
          </p>
        </div>

        {onOpenExtension && (
          <button
            type="button"
            onClick={onOpenExtension}
            className="inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 rounded-lg border border-blue-200 bg-blue-50 px-4 py-2.5 text-sm font-semibold text-[var(--color-primary)] transition-colors duration-150 hover:bg-blue-100"
          >
            <Chrome className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Quét trực tiếp bằng Chrome Extension</span>
          </button>
        )}
      </div>

      <div className="mb-4 inline-flex rounded-lg bg-[var(--color-muted)] p-1" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'file'}
          onClick={() => {
            setActiveTab('file');
            setLocalError(null);
          }}
          className={`inline-flex cursor-pointer items-center gap-1.5 rounded-md px-3.5 py-2 text-sm font-medium transition-colors duration-150 ${
            activeTab === 'file'
              ? 'bg-white text-[var(--color-primary)] shadow-sm'
              : 'text-[var(--color-text-muted)] hover:text-[var(--color-body)]'
          }`}
        >
          <FileSpreadsheet className="h-4 w-4" aria-hidden="true" />
          <span>Tải file CSV / Excel</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'text'}
          onClick={() => {
            setActiveTab('text');
            setLocalError(null);
          }}
          className={`inline-flex cursor-pointer items-center gap-1.5 rounded-md px-3.5 py-2 text-sm font-medium transition-colors duration-150 ${
            activeTab === 'text'
              ? 'bg-white text-[var(--color-primary)] shadow-sm'
              : 'text-[var(--color-text-muted)] hover:text-[var(--color-body)]'
          }`}
        >
          <ClipboardList className="h-4 w-4" aria-hidden="true" />
          <span>Dán bình luận trực tiếp</span>
        </button>
      </div>

      {activeTab === 'file' ? (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          className={`flex flex-col items-center justify-center rounded-xl border-2 border-dashed px-4 py-7 text-center transition-colors duration-150 ${
            isDragging
              ? 'border-[var(--color-primary)] bg-blue-50/70'
              : 'border-[var(--color-border)] bg-[var(--color-background)] hover:border-[var(--color-secondary)]'
          }`}
        >
          <div className="mb-2.5 flex h-11 w-11 items-center justify-center rounded-full bg-blue-100 text-[var(--color-primary)]">
            <Upload className="h-5 w-5" aria-hidden="true" />
          </div>

          {selectedFile ? (
            <div className="flex flex-wrap items-center justify-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-blue-200 bg-white px-3 py-1 text-sm font-medium text-[var(--color-heading)]">
                <FileSpreadsheet className="h-4 w-4 text-[var(--color-primary)]" aria-hidden="true" />
                {selectedFile.name}
              </span>
              <span className="font-mono-num text-xs text-[var(--color-text-muted)]">
                ({(selectedFile.size / 1024).toFixed(1)} KB)
              </span>
              <button
                type="button"
                aria-label="Xóa file đã chọn"
                onClick={() => {
                  setSelectedFile(null);
                  if (fileInputRef.current) fileInputRef.current.value = '';
                }}
                className="cursor-pointer rounded-full p-1 text-[var(--color-text-muted)] transition-colors hover:bg-red-50 hover:text-[var(--color-destructive)]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          ) : (
            <>
              <p className="text-sm font-medium text-[var(--color-body)]">
                Kéo thả file CSV hoặc Excel (.xlsx) vào đây
              </p>
              <p className="mt-1 text-xs text-[var(--color-text-muted)]">
                Tự nhận diện cột: <span className="font-mono-num">comment / bình luận</span>,{' '}
                <span className="font-mono-num">rating / số sao</span>,{' '}
                <span className="font-mono-num">created_at / ngày</span>
              </p>
            </>
          )}

          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,.xlsx,.xls"
            onChange={handleFileChange}
            className="hidden"
            id="review-file-input"
          />
          <label
            htmlFor="review-file-input"
            className="mt-3.5 inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--color-border)] bg-white px-3.5 py-2 text-xs font-semibold text-[var(--color-primary)] shadow-xs transition-colors duration-150 hover:bg-blue-50"
          >
            {selectedFile ? 'Chọn file khác' : 'Chọn file từ máy tính'}
          </label>
        </div>
      ) : (
        <div>
          <label
            htmlFor="raw-reviews-textarea"
            className="mb-1.5 block text-sm font-medium text-[var(--color-body)]"
          >
            Mỗi dòng một bình luận (tùy chọn ghi số sao ở đầu, ví dụ: <span className="font-mono-num">[1 sao] ...</span>)
          </label>
          <textarea
            id="raw-reviews-textarea"
            rows={5}
            value={rawText}
            onChange={(e) => {
              setRawText(e.target.value);
              setLocalError(null);
            }}
            placeholder={
              '[1 sao] Shop gói hàng quá ẩu, rách túi áo bị bám bẩn.\n[2 sao] Áo form nhỏ hơn bảng size, mặc chật vai.\n[5 sao] Hình ảnh mang tính chất nhận xu thôi ạ.\n[5 sao] Vải mát dày dặn, đóng gói hộp giấy rất đẹp.'
            }
            className="w-full rounded-lg border border-[var(--color-border)] bg-[var(--color-background)] p-3 text-sm text-[var(--color-body)] placeholder:text-slate-400 focus:border-[var(--color-primary)] focus:bg-white focus:outline-none"
          />
        </div>
      )}

      {displayError && (
        <div
          role="alert"
          className="mt-4 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-800"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--color-destructive)]" aria-hidden="true" />
          <span className="flex-1">{displayError}</span>
          <button
            type="button"
            aria-label="Đóng thông báo lỗi"
            onClick={() => {
              setLocalError(null);
              onClearError();
            }}
            className="cursor-pointer rounded p-0.5 text-red-700 hover:bg-red-100"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}

      <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-xs text-[var(--color-text-muted)]">
          Nguyên tắc Hybrid AI: Python tự lọc rác và đếm số liệu; AI chỉ phân loại ý nghĩa từng lô 30 bình luận.
        </p>
        <button
          type="button"
          disabled={loading}
          onClick={handleSubmit}
          className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-lg bg-[var(--color-primary)] px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors duration-150 hover:bg-blue-900 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {loading ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              <span>Đang phân tích...</span>
            </>
          ) : (
            <>
              <Upload className="h-4 w-4" aria-hidden="true" />
              <span>Bắt đầu phân tích</span>
            </>
          )}
        </button>
      </div>

      {loading && progress && (
        <div
          aria-live="polite"
          className="mt-5 rounded-xl border border-blue-200 bg-blue-50/60 p-4"
        >
          <div className="mb-2 flex items-center justify-between gap-2 text-sm">
            <span className="font-semibold text-[var(--color-heading)]">{progress.message}</span>
            <span className="font-mono-num shrink-0 font-semibold text-[var(--color-primary)]">
              {progress.progress}%
            </span>
          </div>
          <div className="h-2.5 w-full overflow-hidden rounded-full bg-blue-100">
            <div
              className="h-full rounded-full bg-[var(--color-primary)] transition-all duration-300"
              style={{ width: `${Math.min(100, Math.max(4, progress.progress))}%` }}
            />
          </div>
          <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {PIPELINE_STEPS.map((st) => {
              const status = getStepStatus(st.id, progress);
              return (
                <div
                  key={st.id}
                  className={`flex items-center gap-2 rounded-lg border px-2.5 py-2 text-xs font-medium ${
                    status === 'done'
                      ? 'border-green-200 bg-white text-green-800'
                      : status === 'active'
                        ? 'border-blue-300 bg-white text-[var(--color-primary)]'
                        : 'border-transparent bg-white/50 text-[var(--color-text-muted)]'
                  }`}
                >
                  {status === 'done' ? (
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[var(--color-positive)]" aria-hidden="true" />
                  ) : status === 'active' ? (
                    <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-[var(--color-primary)]" aria-hidden="true" />
                  ) : (
                    <span className="h-2 w-2 shrink-0 rounded-full bg-slate-300" aria-hidden="true" />
                  )}
                  <span className="truncate">{st.label}</span>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}
