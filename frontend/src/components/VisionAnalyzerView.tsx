import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  ClipboardPaste,
  ImagePlus,
  Loader2,
  Trash2,
} from 'lucide-react';
import { analyzeVisionImages } from '../api';
import type { VisionAnalyzeResponse } from '../types';
import { useUiFeedback } from './UiFeedback';

interface StagedImage {
  id: string;
  file: File;
  previewUrl: string;
}

const SEVERITY_BADGE: Record<string, string> = {
  'Nghiêm trọng': 'border-red-200 bg-red-50 text-red-700',
  'Trung bình': 'border-amber-200 bg-amber-50 text-amber-800',
  'Nhẹ / Bình thường': 'border-emerald-200 bg-emerald-50 text-emerald-700',
};

const MAX_IMAGES = 6;

export function VisionAnalyzerView() {
  const { toast } = useUiFeedback();
  const [staged, setStaged] = useState<StagedImage[]>([]);
  const [reviewComments, setReviewComments] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [visionResult, setVisionResult] = useState<VisionAnalyzeResponse | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const appendFiles = useCallback((files: File[]) => {
    const MAX_FILE_BYTES = 5 * 1024 * 1024;
    const validType = files.filter(
      (f) =>
        ['image/png', 'image/jpeg', 'image/webp'].includes(f.type) ||
        /\.(png|jpe?g|webp)$/i.test(f.name),
    );
    if (validType.length === 0) {
      setError('Chỉ hỗ trợ ảnh định dạng .png, .jpg hoặc .webp.');
      return;
    }
    const valid = validType.filter((f) => f.size <= MAX_FILE_BYTES);
    const oversizedCount = validType.length - valid.length;
    if (valid.length === 0) {
      setError('Ảnh vượt quá dung lượng tối đa 5 MB mỗi ảnh.');
      return;
    }
    let overflowMsg: string | null = oversizedCount > 0
      ? `Đã bỏ qua ${oversizedCount} ảnh vượt quá 5 MB.`
      : null;
    setStaged((prev) => {
      const remaining = Math.max(0, MAX_IMAGES - prev.length);
      if (valid.length > remaining) {
        overflowMsg = `Tối đa ${MAX_IMAGES} ảnh mỗi lần phân tích.`;
      }
      const picked = valid.slice(0, remaining).map((file, idx) => ({
        id: `${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 7)}`,
        file: file.name
          ? file
          : new File([file], `anh_dan_clipboard_${prev.length + idx + 1}.png`, {
              type: file.type || 'image/png',
            }),
        previewUrl: URL.createObjectURL(file),
      }));
      return [...prev, ...picked];
    });
    setError(overflowMsg);
  }, []);

  useEffect(() => {
    const handlePaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      const imageFiles: File[] = [];
      for (let i = 0; i < items.length; i += 1) {
        const item = items[i];
        if (item.kind === 'file' && item.type.startsWith('image/')) {
          const f = item.getAsFile();
          if (f) {
            const named = new File(
              [f],
              f.name && f.name !== 'image.png'
                ? f.name
                : `screenshot_${Date.now()}_${i + 1}.png`,
              { type: f.type || 'image/png' },
            );
            imageFiles.push(named);
          }
        }
      }
      if (imageFiles.length > 0) {
        e.preventDefault();
        appendFiles(imageFiles);
        toast.info(`Đã dán ${imageFiles.length} ảnh từ khay nhớ tạm`);
      }
    };
    window.addEventListener('paste', handlePaste);
    return () => window.removeEventListener('paste', handlePaste);
  }, [appendFiles, toast]);

  const stagedRef = useRef<StagedImage[]>([]);
  stagedRef.current = staged;
  useEffect(() => {
    return () => {
      stagedRef.current.forEach((item) => URL.revokeObjectURL(item.previewUrl));
    };
  }, []);

  const removeImage = (id: string) => {
    setStaged((prev) => {
      const target = prev.find((i) => i.id === id);
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((i) => i.id !== id);
    });
  };

  const handleAnalyzeUploads = async () => {
    if (staged.length === 0) {
      setError('Hãy tải ảnh đánh giá lên hoặc bấm Ctrl + V để dán ảnh chụp màn hình từ sàn.');
      return;
    }
    setLoading(true);
    setError(null);

    try {
      const form = new FormData();
      staged.forEach((s) => form.append('files', s.file));
      if (reviewComments.trim()) {
        form.append('review_comments', reviewComments.trim());
      }
      const res = await analyzeVisionImages(form);
      setVisionResult(res);
      toast.success('Đã hoàn tất soi ảnh đánh giá!', `Đã kiểm tra ${res.findings.length} hình ảnh.`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Lỗi khi phân tích ảnh review.';
      setError(msg);
      toast.error('Không thể phân tích ảnh', msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-5">
      <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5">
        <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <span className="rounded-lg bg-blue-50 p-2.5 text-[var(--color-primary)]">
              <Camera className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <h2 className="text-sm font-bold text-slate-900 sm:text-base">
                Phân tích ảnh review thực tế bằng Gemini
              </h2>
              <p className="mt-0.5 text-xs text-slate-600">
                Nhận diện trực tiếp lỗi hộp móp, bung đường chỉ, lem màu, lệch form từ hình ảnh khách hàng đăng kèm đánh giá 1-2 sao.
              </p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-blue-200 bg-blue-50 px-3 py-1 text-[11px] font-semibold text-[var(--color-primary)]">
            <ClipboardPaste className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Hỗ trợ Ctrl + V dán ảnh trực tiếp</span>
          </span>
        </div>

        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragActive(true);
          }}
          onDragLeave={() => setDragActive(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragActive(false);
            appendFiles(Array.from(e.dataTransfer.files));
          }}
          className={`flex flex-col items-center justify-center rounded-xl border-2 border-dashed px-4 py-8 text-center transition-colors ${
            dragActive
              ? 'border-[var(--color-primary)] bg-blue-50/70'
              : 'border-slate-300 bg-slate-50/70 hover:border-blue-300'
          }`}
        >
          <ImagePlus className="h-8 w-8 text-[var(--color-primary)]" aria-hidden="true" />
          <p className="mt-2 text-sm font-semibold text-slate-800">
            Kéo-thả ảnh đánh giá vào đây, bấm Ctrl + V, hoặc chọn từ máy tính
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Định dạng hỗ trợ: .PNG, .JPG, .WEBP — Tối đa {MAX_IMAGES} ảnh / lần (5 MB mỗi ảnh)
          </p>
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept="image/png,image/jpeg,image/webp"
            className="hidden"
            onChange={(e) => {
              if (e.target.files) {
                appendFiles(Array.from(e.target.files));
              }
              e.target.value = '';
            }}
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="mt-3 inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:border-blue-300 hover:bg-blue-50/40 hover:text-[var(--color-primary)]"
          >
            <ImagePlus className="h-4 w-4" aria-hidden="true" />
            <span>Chọn ảnh từ máy tính</span>
          </button>
        </div>

        {staged.length > 0 && (
          <div className="mt-4">
            <p className="mb-2 text-xs font-semibold text-slate-700">
              Ảnh đã nạp ({staged.length}/{MAX_IMAGES})
            </p>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-6">
              {staged.map((item) => (
                <div
                  key={item.id}
                  className="group relative overflow-hidden rounded-lg border border-slate-200 bg-white"
                >
                  <img
                    src={item.previewUrl}
                    alt={item.file.name}
                    className="h-24 w-full object-cover"
                  />
                  <div className="truncate px-1.5 py-1 text-[10px] text-slate-600">
                    {item.file.name}
                  </div>
                  <button
                    type="button"
                    onClick={() => removeImage(item.id)}
                    aria-label={`Xóa ${item.file.name}`}
                    className="absolute top-1 right-1 rounded-md bg-slate-900/75 p-1 text-white opacity-90 hover:bg-red-600"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="mt-4 space-y-3">
          <div>
            <label
              htmlFor="vision-comment-input"
              className="mb-1 block text-xs font-semibold text-slate-700"
            >
              Nội dung bình luận đi kèm trên sàn (tùy chọn)
            </label>
            <textarea
              id="vision-comment-input"
              rows={2}
              value={reviewComments}
              onChange={(e) => setReviewComments(e.target.value)}
              placeholder="Nhập câu bình luận khách hàng viết kèm theo ảnh (nếu có)..."
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-800 placeholder:text-slate-400 focus:border-blue-400 focus:bg-white sm:text-sm"
            />
          </div>

          <div className="flex justify-end">
            <button
              type="button"
              disabled={loading || staged.length === 0}
              onClick={handleAnalyzeUploads}
              className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-[var(--color-primary)] px-4 py-2 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-blue-900 disabled:cursor-not-allowed disabled:opacity-50 sm:text-sm"
            >
              {loading ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Camera className="h-4 w-4" aria-hidden="true" />
              )}
              <span>{loading ? 'Đang soi ảnh bằng AI...' : 'Phân tích ảnh đã chọn'}</span>
            </button>
          </div>
        </div>

        {error && (
          <div role="alert" className="mt-3 flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}
      </section>

      {visionResult && (
        <section className="space-y-4">
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                      visionResult.mode === 'gemini_live'
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                        : 'border-amber-200 bg-amber-50 text-amber-800'
                    }`}
                  >
                    <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                    {visionResult.mode === 'gemini_live'
                      ? 'Phân tích ảnh AI chuyên sâu'
                      : 'Bộ phân tích tiêu chuẩn'}
                  </span>
                </div>
                {visionResult.mode_note && (
                  <p role="status" className="mt-2 text-xs leading-relaxed text-amber-800">
                    {visionResult.mode_note}
                  </p>
                )}
                <h3 className="mt-2 text-sm font-bold text-slate-900">
                  Kết luận kiểm tra bộ ảnh
                </h3>
                <p className="mt-0.5 text-xs leading-relaxed text-slate-600">
                  {visionResult.overall_verdict}
                </p>
              </div>
            </div>

            <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
              <span className="text-[11px] font-semibold tracking-wide text-slate-600 uppercase">
                Thống kê nhóm lỗi phát hiện:
              </span>
              {Object.entries(visionResult.defect_counts).map(([cat, count]) => (
                <span
                  key={cat}
                  className="inline-flex items-center gap-1.5 rounded-full border border-blue-200 bg-blue-50 px-2.5 py-1 text-xs font-semibold text-[var(--color-primary)]"
                >
                  <span>{cat}</span>
                  <span className="font-mono-num rounded-full bg-white px-1.5 py-0.5 text-[11px] text-slate-900">
                    {count}
                  </span>
                </span>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {visionResult.findings.map((finding, idx) => (
              <article
                key={`${finding.image_name}-${idx}`}
                className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-xs"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-slate-900">
                      {finding.image_name}
                    </p>
                    <p className="text-xs font-semibold text-[var(--color-primary)]">
                      {finding.detected_category}
                    </p>
                  </div>
                  <span
                    className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${
                      SEVERITY_BADGE[finding.severity] ?? SEVERITY_BADGE['Trung bình']
                    }`}
                  >
                    {finding.severity}
                  </span>
                </div>

                <div className="space-y-2 text-xs">
                  <div className="rounded-lg bg-slate-50 p-2.5">
                    <p className="font-semibold text-slate-700">Bằng chứng quan sát được:</p>
                    <p className="mt-0.5 leading-relaxed text-slate-600">
                      {finding.visual_evidence}
                    </p>
                  </div>
                  <div className="rounded-lg border border-emerald-200 bg-emerald-50/50 p-2.5">
                    <p className="font-semibold text-emerald-900">Đề xuất xử lý kho / xưởng:</p>
                    <p className="mt-0.5 leading-relaxed text-emerald-950">
                      {finding.suggested_fix}
                    </p>
                  </div>
                  <p className="text-[11px] text-slate-400">{finding.confidence_note}</p>
                </div>
              </article>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
