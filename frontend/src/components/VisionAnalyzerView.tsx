import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  Camera,
  Check,
  CheckCircle2,
  Chrome,
  ClipboardPaste,
  Copy,
  ImageOff,
  ImagePlus,
  Loader2,
  MessageSquareReply,
  Package,
  Send,
  ShieldAlert,
  Sparkles,
  Star,
  Trash2,
  Truck,
  UploadCloud,
} from 'lucide-react';
import { analyzeVisionImages, analyzeVisionUrls } from '../api';
import type {
  AnalysisResult,
  ResponsibilityOwner,
  VisionAnalyzeResponse,
  VisionUrlItem,
} from '../types';
import type { SavedReportItem } from '../utils/analytics';
import { useUiFeedback } from './UiFeedback';

interface VisionAnalyzerViewProps {
  result: AnalysisResult | null;
  history: SavedReportItem[];
  onOpenExtension: () => void;
}

interface StagedImage {
  id: string;
  file: File;
  previewUrl: string;
}

interface CollectedPhotoCandidate {
  id: string;
  url: string;
  comment: string;
  rating: number | null;
  sentiment: 'positive' | 'neutral' | 'negative';
  variant: string;
  author: string;
  createdAt: string;
  isLowStar: boolean;
}

const SEVERITY_BADGE: Record<string, string> = {
  'Nghiêm trọng': 'border-red-200 bg-red-50 text-red-700',
  'Trung bình': 'border-amber-200 bg-amber-50 text-amber-800',
  'Nhẹ / Bình thường': 'border-emerald-200 bg-emerald-50 text-emerald-700',
};

const RESPONSIBILITY_STYLE: Record<
  ResponsibilityOwner,
  { badge: string; icon: typeof Building2; short: string }
> = {
  'Chất lượng hàng / QC': {
    badge: 'border-rose-200 bg-rose-50 text-rose-800',
    icon: Building2,
    short: 'Chất lượng hàng / QC',
  },
  'Đóng gói & Soạn đơn': {
    badge: 'border-amber-200 bg-amber-50 text-amber-900',
    icon: Package,
    short: 'Đóng gói & Soạn đơn',
  },
  'Vận chuyển & Chống sốc': {
    badge: 'border-violet-200 bg-violet-50 text-violet-800',
    icon: Truck,
    short: 'Vận chuyển & Chống sốc',
  },
  'Ảnh không hợp lệ / Spam': {
    badge: 'border-slate-300 bg-slate-100 text-slate-800',
    icon: ShieldAlert,
    short: 'Ảnh không hợp lệ / Spam',
  },
  'Cần kiểm tra thêm': {
    badge: 'border-blue-200 bg-blue-50 text-blue-800',
    icon: AlertTriangle,
    short: 'Cần kiểm tra thêm',
  },
};

const MAX_IMAGES = 6;

function extractReportPhotos(report: AnalysisResult | null): CollectedPhotoCandidate[] {
  if (!report) return [];
  const list: CollectedPhotoCandidate[] = [];
  const seen = new Set<string>();
  for (const rev of report.reviews) {
    const imgs = rev.images ?? [];
    if (imgs.length === 0) continue;
    const isLow = (rev.rating != null && rev.rating <= 2) || rev.sentiment === 'negative';
    imgs.forEach((url, imgIdx) => {
      if (!url || seen.has(url)) return;
      seen.add(url);
      list.push({
        id: `${rev.review_id}-${imgIdx}`,
        url,
        comment: rev.comment || '',
        rating: rev.rating,
        sentiment: rev.sentiment,
        variant: rev.variant || '',
        author: rev.author || '',
        createdAt: rev.created_at || '',
        isLowStar: isLow,
      });
    });
  }
  // Sort 1-2 star & negative reviews first so the most urgent defects are immediately on top
  list.sort((a, b) => {
    if (a.isLowStar !== b.isLowStar) return a.isLowStar ? -1 : 1;
    const ra = a.rating ?? 6;
    const rb = b.rating ?? 6;
    return ra - rb;
  });
  return list;
}

export function VisionAnalyzerView({
  result,
  history,
  onOpenExtension,
}: VisionAnalyzerViewProps) {
  const { toast } = useUiFeedback();

  // Reports that have collected review images (from Extension v2.3+)
  const reportsWithPhotos = useMemo(() => {
    const map = new Map<string, { id: string; title: string; report: AnalysisResult; photos: CollectedPhotoCandidate[] }>();
    const pushIfHasPhotos = (rep: AnalysisResult | null, fallbackId: string, fallbackTitle: string) => {
      if (!rep) return;
      const photos = extractReportPhotos(rep);
      if (photos.length === 0) return;
      const id = rep.session_id || fallbackId;
      if (!map.has(id)) {
        map.set(id, {
          id,
          title: rep.product_title || fallbackTitle,
          report: rep,
          photos,
        });
      }
    };
    pushIfHasPhotos(result, 'current', 'Báo cáo đang xem');
    history.forEach((item) => pushIfHasPhotos(item.result, item.id, item.productTitle));
    return Array.from(map.values());
  }, [result, history]);

  const [sourceMode, setSourceMode] = useState<'extension' | 'upload'>(() =>
    extractReportPhotos(result).length > 0 ? 'extension' : 'upload',
  );
  const [selectedReportId, setSelectedReportId] = useState<string>('');
  const [photoFilter, setPhotoFilter] = useState<'low' | 'all'>('low');
  const [selectedUrls, setSelectedUrls] = useState<string[]>([]);
  const [brokenUrls, setBrokenUrls] = useState<Record<string, boolean>>({});

  // Manual upload state
  const [staged, setStaged] = useState<StagedImage[]>([]);
  const [productTitleInput, setProductTitleInput] = useState<string>(() => result?.product_title ?? '');
  const [reviewComments, setReviewComments] = useState('');
  const [dragActive, setDragActive] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Result & UX feedback state
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [visionResult, setVisionResult] = useState<VisionAnalyzeResponse | null>(null);
  const [resultLocalPreviews, setResultLocalPreviews] = useState<string[]>([]);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Sync product title placeholder when user switches active report (if input is empty)
  useEffect(() => {
    if (result?.product_title && !productTitleInput.trim()) {
      setProductTitleInput(result.product_title);
    }
  }, [result?.product_title, productTitleInput]);

  // Keep selectedReportId pointing at an existing report with photos
  const activePhotoReport = useMemo(() => {
    if (reportsWithPhotos.length === 0) return null;
    return reportsWithPhotos.find((r) => r.id === selectedReportId) ?? reportsWithPhotos[0];
  }, [reportsWithPhotos, selectedReportId]);

  useEffect(() => {
    if (reportsWithPhotos.length > 0 && !selectedReportId) {
      setSelectedReportId(reportsWithPhotos[0].id);
      if (extractReportPhotos(result).length > 0) {
        setSourceMode('extension');
      }
    }
  }, [reportsWithPhotos, selectedReportId, result]);

  const visibleCollectedPhotos = useMemo(() => {
    if (!activePhotoReport) return [];
    const lowPhotos = activePhotoReport.photos.filter((p) => p.isLowStar);
    if (photoFilter === 'low' && lowPhotos.length > 0) return lowPhotos;
    return activePhotoReport.photos;
  }, [activePhotoReport, photoFilter]);

  const lowStarCount = useMemo(
    () => (activePhotoReport ? activePhotoReport.photos.filter((p) => p.isLowStar).length : 0),
    [activePhotoReport],
  );

  // Pre-select up to 6 low-star photos automatically when switching report
  useEffect(() => {
    if (!activePhotoReport) {
      setSelectedUrls([]);
      return;
    }
    const preferred = activePhotoReport.photos.filter((p) => p.isLowStar);
    const pool = preferred.length > 0 ? preferred : activePhotoReport.photos;
    setSelectedUrls(pool.slice(0, MAX_IMAGES).map((p) => p.url));
  }, [activePhotoReport]);

  const copyText = useCallback(
    async (key: string, text: string, label: string) => {
      if (!text.trim()) return;
      try {
        await navigator.clipboard.writeText(text);
        setCopiedKey(key);
        toast.success(`Đã sao chép ${label}`);
        setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1800);
      } catch {
        toast.warning('Không thể tự động sao chép', 'Hãy bôi đen đoạn nội dung để copy thủ công.');
      }
    },
    [toast],
  );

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
    let overflowMsg: string | null =
      oversizedCount > 0 ? `Đã bỏ qua ${oversizedCount} ảnh vượt quá 5 MB.` : null;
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
    setSourceMode('upload');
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
  const resultLocalPreviewsRef = useRef<string[]>([]);
  resultLocalPreviewsRef.current = resultLocalPreviews;

  useEffect(() => {
    return () => {
      stagedRef.current.forEach((item) => URL.revokeObjectURL(item.previewUrl));
      resultLocalPreviewsRef.current.forEach((url) => URL.revokeObjectURL(url));
    };
  }, []);

  const replaceLocalResultPreviews = (urls: string[]) => {
    setResultLocalPreviews((prev) => {
      prev.forEach((u) => URL.revokeObjectURL(u));
      return urls;
    });
  };

  const removeImage = (id: string) => {
    setStaged((prev) => {
      const target = prev.find((i) => i.id === id);
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((i) => i.id !== id);
    });
  };

  const toggleCollectedUrl = (url: string) => {
    setSelectedUrls((prev) => {
      if (prev.includes(url)) {
        return prev.filter((u) => u !== url);
      }
      if (prev.length >= MAX_IMAGES) {
        toast.info(`Mỗi lượt soi tối đa ${MAX_IMAGES} ảnh`, 'Hãy bỏ chọn bớt 1 ảnh trước khi chọn thêm.');
        return prev;
      }
      return [...prev, url];
    });
  };

  const handleAnalyzeUploads = async () => {
    if (staged.length === 0) {
      setError('Hãy tải ảnh đánh giá lên hoặc bấm Ctrl + V để dán ảnh chụp màn hình từ sàn.');
      return;
    }
    setLoading(true);
    setError(null);
    const snapshotPreviews = staged.map((s) => URL.createObjectURL(s.file));

    try {
      const form = new FormData();
      staged.forEach((s) => form.append('files', s.file));
      if (reviewComments.trim()) {
        form.append('review_comments', reviewComments.trim());
      }
      if (productTitleInput.trim()) {
        form.append('product_title', productTitleInput.trim());
      }
      const res = await analyzeVisionImages(form);
      replaceLocalResultPreviews(snapshotPreviews);
      setVisionResult(res);
      toast.success(
        'Đã hoàn tất soi ảnh & lập phương án xử lý!',
        `Đã gợi ý khâu cần rà soát và tạo mẫu phản hồi cho ${res.findings.length} ảnh.`,
      );
    } catch (err) {
      snapshotPreviews.forEach((u) => URL.revokeObjectURL(u));
      const msg = err instanceof Error ? err.message : 'Lỗi khi phân tích ảnh review.';
      setError(msg);
      toast.error('Không thể phân tích ảnh', msg);
    } finally {
      setLoading(false);
    }
  };

  const handleAnalyzeCollected = async () => {
    if (!activePhotoReport || selectedUrls.length === 0) {
      setError('Hãy chọn ít nhất 1 ảnh đánh giá đã gom từ Extension.');
      return;
    }
    setLoading(true);
    setError(null);

    try {
      const byUrl = new Map(activePhotoReport.photos.map((p) => [p.url, p]));
      const items: VisionUrlItem[] = selectedUrls
        .slice(0, MAX_IMAGES)
        .map((url) => {
          const meta = byUrl.get(url);
          return {
            url,
            comment: meta?.comment ?? '',
            rating: meta?.rating ?? null,
            variant: meta?.variant ?? '',
          };
        });
      const res = await analyzeVisionUrls({
        product_title: activePhotoReport.title,
        items,
      });
      replaceLocalResultPreviews([]);
      setVisionResult(res);
      toast.success(
        'Đã hoàn tất soi loạt ảnh từ Extension!',
        `Đã phân tích ${res.findings.length} ảnh kèm mẫu trả lời 1 sao & tin nhắn Zalo.`,
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Không thể soi loạt ảnh đánh giá từ sàn.';
      setError(msg);
      toast.error('Không thể phân tích ảnh từ Extension', msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Main Input Card */}
      <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <span className="rounded-lg bg-blue-50 p-2.5 text-[var(--color-primary)]">
              <Camera className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <h2 className="text-sm font-bold text-slate-900 sm:text-base">
                Soi ảnh 1–2 sao, gợi ý khâu rà soát &amp; tạo sẵn câu xử lý
              </h2>
              <p className="mt-0.5 text-xs text-slate-600">
                Gợi ý khâu nên kiểm tra trước (<strong>Chất lượng hàng / QC · Đóng gói · Vận chuyển · Ảnh spam</strong>), xuất ngay mẫu trả lời công khai dưới đánh giá 1 sao và tin nhắn copy gửi thẳng nhóm Zalo nội bộ.
              </p>
            </div>
          </div>

          {/* Mode Toggle */}
          <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-1 text-xs font-semibold">
            <button
              type="button"
              onClick={() => {
                setSourceMode('extension');
                setError(null);
              }}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-md px-3 py-1.5 transition-colors ${
                sourceMode === 'extension'
                  ? 'bg-white text-[var(--color-primary)] shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Chrome className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Ảnh từ Extension</span>
              {reportsWithPhotos.length > 0 && (
                <span className="font-mono-num rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-900">
                  {activePhotoReport?.photos.length ?? 0}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => {
                setSourceMode('upload');
                setError(null);
              }}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-md px-3 py-1.5 transition-colors ${
                sourceMode === 'upload'
                  ? 'bg-white text-[var(--color-primary)] shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <UploadCloud className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Tải lên / Ctrl + V</span>
            </button>
          </div>
        </div>

        {/* SOURCE 1: AUTO-COLLECTED EXTENSION GALLERY */}
        {sourceMode === 'extension' && (
          <div className="mt-4 space-y-4">
            {reportsWithPhotos.length === 0 ? (
              <div className="rounded-xl border border-dashed border-blue-200 bg-blue-50/40 p-5 text-center sm:p-6">
                <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-white text-[var(--color-primary)] shadow-xs">
                  <Chrome className="h-5 w-5" aria-hidden="true" />
                </div>
                <h3 className="mt-3 text-sm font-bold text-slate-900">
                  Chưa có báo cáo nào chứa ảnh đánh giá từ Tiện ích
                </h3>
                <p className="mx-auto mt-1 max-w-xl text-xs leading-relaxed text-slate-600">
                  Khi dùng <strong>Tiện ích ReviewPulse VN (v2.3)</strong> quét đánh giá 1–2 sao trên Shopee hoặc TikTok Shop, toàn bộ ảnh khách đính kèm sẽ tự động gom về đây để bạn chọn soi hàng loạt mà không cần tải tay từng ảnh.
                </p>
                <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
                  <button
                    type="button"
                    onClick={onOpenExtension}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[var(--color-primary)] px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-900"
                  >
                    <Chrome className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Cài / Cập nhật Tiện ích gom ảnh</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSourceMode('upload')}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <ClipboardPaste className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Tải ảnh hoặc dán Ctrl + V ngay</span>
                  </button>
                </div>
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                  <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
                    <label
                      htmlFor="vision-report-select"
                      className="text-xs font-semibold text-slate-700"
                    >
                      Báo cáo sản phẩm:
                    </label>
                    <select
                      id="vision-report-select"
                      value={activePhotoReport?.id ?? ''}
                      onChange={(e) => setSelectedReportId(e.target.value)}
                      className="max-w-md truncate rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 focus:border-blue-500"
                    >
                      {reportsWithPhotos.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.title} ({item.photos.length} ảnh)
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 text-[11px] font-semibold">
                      <button
                        type="button"
                        onClick={() => setPhotoFilter('low')}
                        disabled={lowStarCount === 0}
                        className={`cursor-pointer rounded-md px-2.5 py-1 transition-colors disabled:opacity-40 ${
                          photoFilter === 'low' && lowStarCount > 0
                            ? 'bg-red-50 text-red-700'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        1–2 sao / Tiêu cực ({lowStarCount})
                      </button>
                      <button
                        type="button"
                        onClick={() => setPhotoFilter('all')}
                        className={`cursor-pointer rounded-md px-2.5 py-1 transition-colors ${
                          photoFilter === 'all' || lowStarCount === 0
                            ? 'bg-blue-50 text-[var(--color-primary)]'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        Tất cả ({activePhotoReport?.photos.length ?? 0})
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() =>
                        setSelectedUrls(
                          visibleCollectedPhotos.slice(0, MAX_IMAGES).map((p) => p.url),
                        )
                      }
                      className="cursor-pointer rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1.5 text-[11px] font-semibold text-[var(--color-primary)] hover:bg-blue-100"
                    >
                      Chọn nhanh {Math.min(MAX_IMAGES, visibleCollectedPhotos.length)} ảnh đầu
                    </button>
                    {selectedUrls.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setSelectedUrls([])}
                        className="cursor-pointer rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-600 hover:bg-slate-100"
                      >
                        Bỏ chọn
                      </button>
                    )}
                  </div>
                </div>

                <div className="grid max-h-[380px] grid-cols-1 gap-3 overflow-y-auto pr-1 sm:grid-cols-2 lg:grid-cols-3">
                  {visibleCollectedPhotos.map((photo) => {
                    const isSelected = selectedUrls.includes(photo.url);
                    const orderIdx = selectedUrls.indexOf(photo.url);
                    const isBroken = Boolean(brokenUrls[photo.url]);
                    return (
                      <button
                        key={photo.id}
                        type="button"
                        onClick={() => toggleCollectedUrl(photo.url)}
                        className={`group flex cursor-pointer items-start gap-3 rounded-xl border p-2.5 text-left transition-all ${
                          isSelected
                            ? 'border-[var(--color-primary)] bg-blue-50/60 ring-1 ring-[var(--color-primary)]/30'
                            : 'border-slate-200 bg-white hover:border-blue-300'
                        }`}
                      >
                        <div className="relative h-20 w-20 shrink-0 overflow-hidden rounded-lg border border-slate-200 bg-slate-100">
                          {!isBroken ? (
                            <img
                              src={photo.url}
                              alt="Ảnh đánh giá khách hàng"
                              referrerPolicy="no-referrer"
                              loading="lazy"
                              onError={() =>
                                setBrokenUrls((prev) => ({ ...prev, [photo.url]: true }))
                              }
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <div className="flex h-full w-full flex-col items-center justify-center text-[10px] text-slate-400">
                              <ImageOff className="h-4 w-4" aria-hidden="true" />
                              <span className="mt-0.5">Hết hạn</span>
                            </div>
                          )}
                          <span
                            className={`font-mono-num absolute top-1 left-1 flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-bold shadow-xs ${
                              isSelected
                                ? 'bg-[var(--color-primary)] text-white'
                                : 'bg-white/90 text-slate-500'
                            }`}
                          >
                            {isSelected ? orderIdx + 1 : '+'}
                          </span>
                        </div>

                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {photo.rating != null && (
                              <span
                                className={`font-mono-num inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[10px] font-bold ${
                                  photo.rating <= 2
                                    ? 'bg-red-100 text-red-700'
                                    : photo.rating === 3
                                      ? 'bg-amber-100 text-amber-800'
                                      : 'bg-emerald-100 text-emerald-700'
                                }`}
                              >
                                <Star className="h-2.5 w-2.5 fill-current" aria-hidden="true" />
                                {photo.rating} sao
                              </span>
                            )}
                            {photo.variant && (
                              <span className="max-w-[140px] truncate rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
                                {photo.variant}
                              </span>
                            )}
                          </div>
                          <p className="line-clamp-3 text-[11px] leading-relaxed text-slate-700">
                            {photo.comment || '(Khách chỉ gửi ảnh, không kèm bình luận dài)'}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3">
                  <p className="text-xs text-slate-600">
                    Đã chọn{' '}
                    <strong className="font-mono-num text-slate-900">
                      {selectedUrls.length}/{MAX_IMAGES}
                    </strong>{' '}
                    ảnh (kèm đúng số sao, phân loại và bình luận gốc của từng đơn).
                  </p>
                  <button
                    type="button"
                    disabled={loading || selectedUrls.length === 0}
                    onClick={handleAnalyzeCollected}
                    className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-[var(--color-primary)] px-4 py-2 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-blue-900 disabled:cursor-not-allowed disabled:opacity-50 sm:text-sm"
                  >
                    {loading ? (
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    ) : (
                      <Sparkles className="h-4 w-4" aria-hidden="true" />
                    )}
                    <span>
                      {loading
                        ? 'Đang soi ảnh & tạo câu xử lý...'
                        : `Soi ${selectedUrls.length} ảnh & lập phản hồi ngay`}
                    </span>
                  </button>
                </div>
              </>
            )}
          </div>
        )}

        {/* SOURCE 2: MANUAL UPLOAD / CTRL+V */}
        {sourceMode === 'upload' && (
          <div className="mt-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-[220px] flex-1">
                <label
                  htmlFor="vision-product-title"
                  className="mb-1 block text-xs font-semibold text-slate-700"
                >
                  Tên sản phẩm đang kiểm tra (giúp AI phát hiện ảnh sai sản phẩm / spam)
                </label>
                <input
                  id="vision-product-title"
                  type="text"
                  value={productTitleInput}
                  onChange={(e) => setProductTitleInput(e.target.value)}
                  placeholder="Ví dụ: Áo thun cotton form rộng nam nữ, Serum dưỡng ẩm..."
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-800 placeholder:text-slate-400 focus:border-blue-400 focus:bg-white sm:text-sm"
                />
              </div>
              <span className="mt-5 inline-flex items-center gap-1.5 rounded-full border border-blue-200 bg-blue-50 px-3 py-1 text-[11px] font-semibold text-[var(--color-primary)]">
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
              className={`flex flex-col items-center justify-center rounded-xl border-2 border-dashed px-4 py-7 text-center transition-colors ${
                dragActive
                  ? 'border-[var(--color-primary)] bg-blue-50/70'
                  : 'border-slate-300 bg-slate-50/70 hover:border-blue-300'
              }`}
            >
              <ImagePlus className="h-7 w-7 text-[var(--color-primary)]" aria-hidden="true" />
              <p className="mt-2 text-sm font-semibold text-slate-800">
                Kéo-thả ảnh đánh giá vào đây, bấm Ctrl + V, hoặc chọn từ máy tính
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Hỗ trợ .PNG, .JPG, .WEBP — Tối đa {MAX_IMAGES} ảnh / lượt (5 MB mỗi ảnh)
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
              <div>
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
                        className="absolute top-1 right-1 cursor-pointer rounded-md bg-slate-900/75 p-1 text-white opacity-90 hover:bg-red-600"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="space-y-3">
              <div>
                <label
                  htmlFor="vision-comment-input"
                  className="mb-1 block text-xs font-semibold text-slate-700"
                >
                  Bình luận khách viết kèm trên sàn (tùy chọn)
                </label>
                <textarea
                  id="vision-comment-input"
                  rows={2}
                  value={reviewComments}
                  onChange={(e) => setReviewComments(e.target.value)}
                  placeholder="Nhập câu khách phàn nàn kèm theo ảnh (nếu có) để câu trả lời CSKH sát ngữ cảnh nhất..."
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
                    <Sparkles className="h-4 w-4" aria-hidden="true" />
                  )}
                  <span>
                    {loading
                      ? 'Đang soi ảnh & lập phương án xử lý...'
                      : 'Soi ảnh & lập phản hồi ngay'}
                  </span>
                </button>
              </div>
            </div>
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="mt-3 flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
          >
            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}
      </section>

      {/* PRACTICAL RESULTS SECTION */}
      {visionResult && (
        <section className="space-y-4">
          {/* Executive Summary + Responsibility Attribution + Batch Zalo Briefing */}
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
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
                  {visionResult.irrelevant_count > 0 && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-2.5 py-0.5 text-[11px] font-bold text-amber-900">
                      <ShieldAlert className="h-3 w-3" aria-hidden="true" />
                      Phát hiện {visionResult.irrelevant_count} ảnh không hợp lệ / spam (có thể khiếu nại sàn)
                    </span>
                  )}
                </div>

                {visionResult.mode_note && (
                  <p role="status" className="mt-2 text-xs leading-relaxed text-amber-800">
                    {visionResult.mode_note}
                  </p>
                )}

                <h3 className="mt-2.5 text-sm font-bold text-slate-900">
                  Kết luận kiểm tra &amp; Khâu ưu tiên rà soát
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-700 sm:text-sm">
                  {visionResult.overall_verdict}
                </p>
              </div>
            </div>

            {/* Triage Breakdown + Defect Categories */}
            <div className="mt-4 grid grid-cols-1 gap-3 border-t border-slate-100 pt-3.5 md:grid-cols-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] font-bold tracking-wide text-slate-500 uppercase">
                  Ưu tiên rà soát:
                </span>
                {Object.entries(visionResult.responsibility_counts ?? {}).map(([owner, count]) => {
                  const style =
                    RESPONSIBILITY_STYLE[owner as ResponsibilityOwner] ??
                    RESPONSIBILITY_STYLE['Cần kiểm tra thêm'];
                  const OwnerIcon = style.icon;
                  return (
                    <span
                      key={owner}
                      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold ${style.badge}`}
                    >
                      <OwnerIcon className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{owner}</span>
                      <span className="font-mono-num rounded-full bg-white/80 px-1.5 py-0.5 text-[11px] font-bold text-slate-900">
                        {count}
                      </span>
                    </span>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] font-bold tracking-wide text-slate-500 uppercase">
                  Nhóm lỗi:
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

            {/* Consolidated Batch Zalo Briefing (1-click copy) */}
            {visionResult.batch_zalo_summary && (
              <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50/50 p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-950">
                    <Send className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                    <span>Bản tin tổng hợp gửi 1 lần vào nhóm Zalo vận hành</span>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      void copyText(
                        'batch-zalo',
                        visionResult.batch_zalo_summary,
                        'bản tin tổng hợp gửi nhóm Zalo',
                      )
                    }
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-emerald-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-emerald-900 transition-colors hover:bg-emerald-100"
                  >
                    {copiedKey === 'batch-zalo' ? (
                      <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    <span>{copiedKey === 'batch-zalo' ? 'Đã sao chép' : 'Sao chép gửi Zalo'}</span>
                  </button>
                </div>
                <pre className="mt-2 font-sans text-xs leading-relaxed whitespace-pre-wrap text-emerald-950">
                  {visionResult.batch_zalo_summary}
                </pre>
              </div>
            )}
          </div>

          {/* Per-Photo Actionable Cards */}
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
            {visionResult.findings.map((finding, idx) => {
              const ownerStyle =
                RESPONSIBILITY_STYLE[finding.responsibility] ??
                RESPONSIBILITY_STYLE['Cần kiểm tra thêm'];
              const OwnerIcon = ownerStyle.icon;
              const thumbSrc = finding.source_url || resultLocalPreviews[idx] || '';
              const replyKey = `reply-${idx}`;
              const zaloKey = `zalo-${idx}`;
              const disputeKey = `dispute-${idx}`;

              return (
                <article
                  key={`${finding.image_name}-${idx}`}
                  className="flex flex-col gap-3.5 rounded-xl border border-slate-200 bg-white p-4 shadow-xs"
                >
                  {/* Card Header with Thumbnail & Attribution Badges */}
                  <div className="flex items-start gap-3">
                    {thumbSrc && (
                      <div className="h-16 w-16 shrink-0 overflow-hidden rounded-lg border border-slate-200 bg-slate-100">
                        <img
                          src={thumbSrc}
                          alt={finding.image_name}
                          referrerPolicy="no-referrer"
                          className="h-full w-full object-cover"
                        />
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="truncate text-sm font-bold text-slate-900">
                          {finding.image_name}
                        </p>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-bold ${ownerStyle.badge}`}
                          >
                            <OwnerIcon className="h-3 w-3" aria-hidden="true" />
                            {finding.responsibility}
                          </span>
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[11px] font-bold ${
                              SEVERITY_BADGE[finding.severity] ?? SEVERITY_BADGE['Trung bình']
                            }`}
                          >
                            {finding.severity}
                          </span>
                        </div>
                      </div>

                      <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs">
                        <span className="font-semibold text-[var(--color-primary)]">
                          {finding.detected_category}
                        </span>
                        {finding.rating != null && (
                          <span className="font-mono-num rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-700">
                            {finding.rating} sao
                          </span>
                        )}
                        {finding.variant && (
                          <span className="truncate rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-600">
                            {finding.variant}
                          </span>
                        )}
                      </div>

                      {finding.review_comment && (
                        <p className="mt-1.5 line-clamp-2 text-[11px] italic text-slate-500">
                          &ldquo;{finding.review_comment}&rdquo;
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Dispute / Spam Alert Box when applicable */}
                  {finding.dispute_hint && (
                    <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <p className="flex items-center gap-1.5 font-bold text-amber-950">
                          <ShieldAlert className="h-3.5 w-3.5 text-amber-700" aria-hidden="true" />
                          <span>Gợi ý đối soát / Khiếu nại sàn &amp; ĐVVC</span>
                        </p>
                        <button
                          type="button"
                          onClick={() =>
                            void copyText(disputeKey, finding.dispute_hint, 'nội dung đối soát')
                          }
                          className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-amber-300 bg-white px-2 py-0.5 text-[11px] font-semibold text-amber-900 hover:bg-amber-100"
                        >
                          {copiedKey === disputeKey ? (
                            <Check className="h-3 w-3 text-emerald-600" aria-hidden="true" />
                          ) : (
                            <Copy className="h-3 w-3" aria-hidden="true" />
                          )}
                          <span>{copiedKey === disputeKey ? 'Đã chép' : 'Sao chép'}</span>
                        </button>
                      </div>
                      <p className="mt-1 leading-relaxed text-amber-950">{finding.dispute_hint}</p>
                    </div>
                  )}

                  {/* Evidence + Operational Fix */}
                  <div className="grid grid-cols-1 gap-2.5 text-xs sm:grid-cols-2">
                    <div className="rounded-lg bg-slate-50 p-2.5">
                      <p className="font-semibold text-slate-800">Bằng chứng nhìn thấy trên ảnh:</p>
                      <p className="mt-1 leading-relaxed text-slate-600">
                        {finding.visual_evidence}
                      </p>
                    </div>
                    <div className="rounded-lg bg-slate-50 p-2.5">
                      <p className="font-semibold text-slate-800">Hướng khắc phục gốc rễ:</p>
                      <p className="mt-1 leading-relaxed text-slate-600">
                        {finding.suggested_fix}
                      </p>
                    </div>
                  </div>

                  {/* 1-Click Actionable Box 1: Public Reply under 1-2 Star Review */}
                  <div className="rounded-lg border border-blue-200 bg-blue-50/50 p-3 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="flex items-center gap-1.5 font-bold text-slate-900">
                        <MessageSquareReply
                          className="h-3.5 w-3.5 text-[var(--color-primary)]"
                          aria-hidden="true"
                        />
                        <span>Mẫu trả lời công khai dưới đánh giá 1–2 sao</span>
                      </p>
                      <button
                        type="button"
                        onClick={() =>
                          void copyText(replyKey, finding.public_reply, 'mẫu trả lời công khai')
                        }
                        className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-blue-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-[var(--color-primary)] transition-colors hover:bg-blue-100"
                      >
                        {copiedKey === replyKey ? (
                          <Check className="h-3 w-3 text-emerald-600" aria-hidden="true" />
                        ) : (
                          <Copy className="h-3 w-3" aria-hidden="true" />
                        )}
                        <span>{copiedKey === replyKey ? 'Đã sao chép' : 'Sao chép trả lời'}</span>
                      </button>
                    </div>
                    <p className="mt-1.5 leading-relaxed text-slate-800">{finding.public_reply}</p>
                  </div>

                  {/* 1-Click Actionable Box 2: Internal Zalo Note */}
                  <div className="rounded-lg border border-emerald-200 bg-emerald-50/50 p-3 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="flex items-center gap-1.5 font-bold text-emerald-950">
                        <Send className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                        <span>Tin nhắn gửi nhóm Zalo kho / xưởng</span>
                      </p>
                      <button
                        type="button"
                        onClick={() =>
                          void copyText(zaloKey, finding.internal_zalo_note, 'tin nhắn báo Zalo')
                        }
                        className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-emerald-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-emerald-900 transition-colors hover:bg-emerald-100"
                      >
                        {copiedKey === zaloKey ? (
                          <Check className="h-3 w-3 text-emerald-600" aria-hidden="true" />
                        ) : (
                          <Copy className="h-3 w-3" aria-hidden="true" />
                        )}
                        <span>{copiedKey === zaloKey ? 'Đã sao chép' : 'Sao chép gửi Zalo'}</span>
                      </button>
                    </div>
                    <pre className="mt-1.5 font-sans leading-relaxed whitespace-pre-wrap text-emerald-950">
                      {finding.internal_zalo_note}
                    </pre>
                  </div>

                  <p className="text-[11px] text-slate-400">{finding.confidence_note}</p>
                </article>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
