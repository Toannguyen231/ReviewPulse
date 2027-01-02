import { useEffect, useState } from 'react';
import {
  Calculator,
  Camera,
  CheckCircle2,
  ChevronDown,
  Download,
  ExternalLink,
  FileSpreadsheet,
  GitCompareArrows,
  Layers,
  MessageSquareText,
  ShieldAlert,
  ShieldCheck,
  Star,
  TrendingUp,
  XCircle,
} from 'lucide-react';
import { downloadCsvReport, downloadMarkdownReport } from '../api';
import type { AnalysisResult } from '../types';
import {
  computeHealthScore,
  computeRatingBreakdown,
  computeSourcingVerdict,
  computeVariantRisk,
  detectPlatform,
  estimateMonthlyReturnLoss,
} from '../utils/analytics';
import { ShareReportControl } from './ShareReportControl';
import { useUiFeedback } from './UiFeedback';

interface ProductIntelligenceStripProps {
  result: AnalysisResult;
  onCompareThis: () => void;
  onOpenVision?: () => void;
  onOpenOptimizer?: () => void;
  repeatScanCount?: number;
  onOpenProgress?: () => void;
}

const PLATFORM_BADGE_STYLES: Record<string, string> = {
  Shopee: 'bg-orange-50 text-orange-700 border-orange-200',
  'TikTok Shop': 'bg-slate-900 text-white border-slate-800',
  Lazada: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  Tiki: 'bg-sky-50 text-sky-700 border-sky-200',
  'Đa sàn': 'bg-blue-50 text-[var(--color-primary)] border-blue-200',
};

const HEALTH_TONE_STYLES = {
  positive: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  info: 'border-blue-200 bg-blue-50 text-[var(--color-primary)]',
  warning: 'border-amber-200 bg-amber-50 text-amber-800',
  danger: 'border-red-200 bg-red-50 text-red-700',
};

function safeProductUrl(raw?: string): string | null {
  if (!raw) return null;
  try {
    const url = new URL(raw);
    if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) return null;
    return url.href;
  } catch {
    return null;
  }
}

export function ProductIntelligenceStrip({
  result,
  onCompareThis,
  onOpenVision,
  onOpenOptimizer,
  repeatScanCount = 0,
  onOpenProgress,
}: ProductIntelligenceStripProps) {
  const { toast } = useUiFeedback();
  const source = safeProductUrl(result.source_url);
  const platform = detectPlatform(result.source_url, result.product_title);
  const health = computeHealthScore(result);
  const population = result.gemini_reviews != null ? result.rating_counts : undefined;
  const ratings = computeRatingBreakdown(result.reviews, population);
  const ratedCount = ratings.reduce((sum, bucket) => sum + bucket.count, 0);
  const avgStar = ratedCount ? Number((ratings.reduce((sum, b) => sum + b.count * b.star, 0) / ratedCount).toFixed(2)) : null;
  const variants = computeVariantRisk(result.reviews);
  const hasRatedReviews = ratings.some((b) => b.count > 0);
  const totalReviewImages = result.reviews.reduce((sum, r) => sum + (r.images?.length ?? 0), 0);
  const lowStarReviewImages = result.reviews.reduce(
    (sum, r) => sum + ((r.rating != null && r.rating <= 2) || r.sentiment === 'negative' ? (r.images?.length ?? 0) : 0),
    0,
  );
  const verdict = computeSourcingVerdict(result);
  const suggestedReturnRate =
    result.kpis.negative_pct > 0
      ? Math.min(45, Math.max(2, Number((result.kpis.negative_pct * 0.5).toFixed(1))))
      : 3;
  const [monthlyOrders, setMonthlyOrders] = useState<number>(300);
  const [avgReturnFee, setAvgReturnFee] = useState<number>(40000);
  const [returnRatePct, setReturnRatePct] = useState<number>(suggestedReturnRate);

  useEffect(() => {
    setReturnRatePct(suggestedReturnRate);
  }, [result.session_id, suggestedReturnRate]);

  const lossEstimate = estimateMonthlyReturnLoss(monthlyOrders, avgReturnFee, returnRatePct);

  return (
    <div className="space-y-4">
      {/* Executive Product Header */}
      <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-bold ${
                  PLATFORM_BADGE_STYLES[platform] ?? PLATFORM_BADGE_STYLES['Đa sàn']
                }`}
              >
                {platform}
              </span>
              <span className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                {result.mode === 'gemini_live' ? (
                  <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                ) : (
                  <ShieldAlert className="h-3.5 w-3.5 text-amber-600" aria-hidden="true" />
                )}
                <span>
                  {result.mode === 'gemini_live' ? 'Gemini' : 'Phân tích cơ bản'}
                </span>
              </span>
              {result.marketplace_rating != null && (
                <span
                  title="Điểm đánh giá tổng hiển thị công khai trên toàn trang sản phẩm của sàn (gồm cả lượt chấm sao không viết bình luận)."
                  className="font-mono-num inline-flex items-center gap-1 rounded-md border border-amber-300 bg-amber-50 px-2 py-0.5 text-[11px] font-bold text-amber-900"
                >
                  <Star className="h-3 w-3 fill-amber-500 text-amber-500" aria-hidden="true" />
                  <span>
                    Điểm sàn: {result.marketplace_rating.toFixed(1)} / 5
                    {result.marketplace_rating_count ? ` (${result.marketplace_rating_count} đánh giá)` : ''}
                  </span>
                </span>
              )}
              {avgStar !== null && (
                <span
                  title="Trung bình số sao tính riêng trên các bình luận có chữ bạn đã gom về để phân tích (có thể khác điểm sàn nếu bạn lọc riêng 1–3 sao hoặc chỉ gom vài trang đầu)."
                  className="font-mono-num inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-semibold text-slate-700"
                >
                  <Star className="h-3 w-3 fill-slate-400 text-slate-400" aria-hidden="true" />
                  <span>
                    TB mẫu quét: {avgStar.toFixed(2)} / 5 ({ratedCount.toLocaleString('vi-VN')} mẫu)
                  </span>
                </span>
              )}
              {source && (
                <a
                  href={source}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-medium text-[var(--color-primary)] hover:underline"
                >
                  <span>Trang nguồn</span>
                  <ExternalLink className="h-3 w-3" aria-hidden="true" />
                </a>
              )}
            </div>

            <h2 className="truncate text-base font-bold text-slate-900 sm:text-lg">
              {result.product_title || 'Báo cáo phân tích đánh giá sản phẩm'}
            </h2>
            <p className="text-xs text-slate-500">{result.mode_note}</p>
            {result.gemini_reviews != null && (
              <div className="mt-1 text-xs text-slate-600">
                {result.collection_mode && <strong>{result.collection_mode === 'quick' ? 'Phân tích nhanh' : 'Gom toàn bộ'} · </strong>}
                {result.collection_mode && <span>
                  {result.collection_filter && `${result.collection_filter} · `}
                  {result.first_page && result.last_page && `Trang ${result.first_page}–${result.last_page} · `}
                  {result.collection_finished === false && 'Đã gửi phần gom hiện có · '}
                </span>}
                Hệ thống thống kê {result.kpis.total_reviews.toLocaleString('vi-VN')} đánh giá đã thu.
                {' '}Gemini phân loại thành công {result.gemini_reviews}/{result.kpis.valid_reviews} đánh giá hợp lệ.
                {result.gemini_reviews < result.kpis.valid_reviews && ' Các đánh giá hợp lệ còn lại được phân loại bằng bộ quy tắc tiêu chuẩn.'}
              </div>
            )}
          </div>

          {/* Health Score + Action buttons */}
          <div className="flex flex-wrap items-center gap-3">
            <div
              className={`flex items-center gap-3 rounded-xl border px-3.5 py-2.5 ${
                HEALTH_TONE_STYLES[health.tone]
              }`}
            >
              <div>
                <p className="text-[10px] font-bold tracking-wider uppercase opacity-80">
                  Điểm sức khỏe đánh giá
                </p>
                <p className="text-xs font-semibold">{health.label}</p>
              </div>
              <div className="font-mono-num text-2xl font-extrabold">
                {health.score}
                <span className="text-xs font-medium opacity-70">/100</span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {onOpenProgress && repeatScanCount >= 2 && (
                <button
                  type="button"
                  onClick={onOpenProgress}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-900 transition-colors hover:bg-emerald-100"
                >
                  <TrendingUp className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Trước vs Sau ({repeatScanCount} đợt)</span>
                </button>
              )}
              {onOpenVision && totalReviewImages > 0 && (
                <button
                  type="button"
                  onClick={onOpenVision}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900 transition-colors hover:bg-amber-100"
                >
                  <Camera className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>
                    {lowStarReviewImages > 0
                      ? `Soi ${lowStarReviewImages} ảnh 1–2 sao`
                      : `Soi ${totalReviewImages} ảnh đã gom`}
                  </span>
                </button>
              )}
              {onOpenOptimizer && (
                <button
                  type="button"
                  onClick={onOpenOptimizer}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-xs font-semibold text-[var(--color-primary)] transition-colors hover:bg-blue-100"
                >
                  <MessageSquareText className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Sửa mô tả &amp; CSKH</span>
                </button>
              )}
              <button
                type="button"
                onClick={onCompareThis}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50"
              >
                <GitCompareArrows className="h-3.5 w-3.5 text-[var(--color-primary)]" aria-hidden="true" />
                <span>So sánh đối thủ</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  downloadCsvReport(result);
                  toast.success('Đã xuất báo cáo CSV', 'Tệp mở trực tiếp bằng Excel hiển thị chuẩn tiếng Việt.');
                }}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50"
              >
                <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                <span>CSV</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  downloadMarkdownReport(result);
                  toast.success('Đã xuất báo cáo Markdown (.md)');
                }}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50"
              >
                <Download className="h-3.5 w-3.5 text-[var(--color-primary)]" aria-hidden="true" />
                <span>Markdown</span>
              </button>
            </div>
          </div>
        </div>

        {result.session_id && (
          <div className="mt-3.5 border-t border-slate-100 pt-3">
            <ShareReportControl kind="session" targetId={result.session_id} />
          </div>
        )}
      </section>

      {/* Business Decision Row: Sourcing Verdict + Monthly Return Loss Calculator */}
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* 3-level Sourcing / Go-No-Go Verdict */}
        <div
          className={`flex flex-col justify-between rounded-xl border p-4 shadow-xs lg:col-span-5 ${
            verdict.level === 'avoid'
              ? 'border-red-200 bg-red-50/50'
              : verdict.level === 'caution'
                ? 'border-amber-200 bg-amber-50/50'
                : 'border-emerald-200 bg-emerald-50/50'
          }`}
        >
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-[11px] font-bold tracking-wide text-slate-600 uppercase">
                Kết luận nhập hàng &amp; đẩy bán
              </p>
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-extrabold ${
                  verdict.level === 'avoid'
                    ? 'bg-red-600 text-white'
                    : verdict.level === 'caution'
                      ? 'bg-amber-600 text-white'
                      : 'bg-emerald-600 text-white'
                }`}
              >
                {verdict.level === 'avoid' ? (
                  <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                ) : verdict.level === 'caution' ? (
                  <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span>{verdict.label}</span>
              </span>
            </div>
            <p className="mt-2 text-xs leading-relaxed text-slate-800">{verdict.reason}</p>
          </div>

          <div className="mt-3 grid grid-cols-2 gap-2 border-t border-black/5 pt-3 text-xs">
            <div className="rounded-lg bg-white/80 px-2.5 py-2">
              <p className="text-[10px] font-semibold text-slate-500 uppercase">Lỗi gốc SP / Size</p>
              <p className="font-mono-num mt-0.5 text-sm font-bold text-slate-900">
                {verdict.productDefectPct.toFixed(1)}%
              </p>
            </div>
            <div className="rounded-lg bg-white/80 px-2.5 py-2">
              <p className="text-[10px] font-semibold text-slate-500 uppercase">Lỗi đóng gói / Mô tả</p>
              <p className="font-mono-num mt-0.5 text-sm font-bold text-slate-900">
                {verdict.opsDefectPct.toFixed(1)}%
              </p>
            </div>
          </div>
        </div>

        {/* Interactive Monthly Return Loss Estimator (compact headline + native disclosure accordion) */}
        <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs sm:p-5 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Calculator className="h-4 w-4 text-[var(--color-primary)]" aria-hidden="true" />
              <h3 className="text-sm font-bold text-slate-900">
                Ước tính tiền hoàn hàng rò rỉ / tháng
              </h3>
            </div>
            <span className="font-mono-num rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
              {monthlyOrders.toLocaleString('vi-VN')} đơn · {avgReturnFee.toLocaleString('vi-VN')}đ · {returnRatePct}%
            </span>
          </div>

          <div className="mt-3 grid grid-cols-1 gap-3 rounded-xl border border-slate-100 bg-slate-50/70 p-3.5 sm:grid-cols-2">
            <div>
              <p className="text-[11px] font-semibold text-slate-600">Thất thoát ước tính / tháng</p>
              <p className="font-mono-num mt-0.5 text-xl font-extrabold text-red-600">
                {lossEstimate.monthlyLossVnd.toLocaleString('vi-VN')} đ
              </p>
              <p className="font-mono-num text-[11px] text-slate-500">
                ~{lossEstimate.estimatedReturns.toLocaleString('vi-VN')} đơn hoàn ×{' '}
                {lossEstimate.avgFeeVnd.toLocaleString('vi-VN')}đ
              </p>
            </div>
            <div className="border-t border-slate-200/80 pt-2.5 sm:border-t-0 sm:border-l sm:pt-0 sm:pl-3.5">
              <p className="text-[11px] font-semibold text-emerald-800">
                Tiết kiệm nếu giảm 50% lỗi hoàn
              </p>
              <p className="font-mono-num mt-0.5 text-xl font-extrabold text-emerald-700">
                +{lossEstimate.potentialSavingVnd.toLocaleString('vi-VN')} đ
                <span className="text-xs font-medium text-emerald-800">/tháng</span>
              </p>
              <p className="text-[11px] text-slate-600">
                Ưu tiên xử lý: <strong>{result.kpis.top_pain_point}</strong>
              </p>
            </div>
          </div>

          <details className="rp-disclosure group mt-3">
            <summary className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50">
              <span>Tùy chỉnh số đơn &amp; phí hoàn</span>
              <ChevronDown
                className="h-3.5 w-3.5 text-slate-500 transition-transform duration-150 group-open:rotate-180"
                aria-hidden="true"
              />
            </summary>
            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label
                  htmlFor="loss-monthly-orders"
                  className="mb-1 block text-[11px] font-semibold text-slate-600"
                >
                  Số đơn / tháng
                </label>
                <input
                  id="loss-monthly-orders"
                  type="number"
                  min={0}
                  max={1000000}
                  step={50}
                  value={monthlyOrders}
                  onChange={(e) => setMonthlyOrders(Math.max(0, Number(e.target.value) || 0))}
                  className="font-mono-num w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-900 focus:border-blue-400 focus:bg-white"
                />
              </div>
              <div>
                <label
                  htmlFor="loss-avg-fee"
                  className="mb-1 block text-[11px] font-semibold text-slate-600"
                >
                  Phí hoàn TB / đơn (đ)
                </label>
                <input
                  id="loss-avg-fee"
                  type="number"
                  min={0}
                  max={5000000}
                  step={5000}
                  value={avgReturnFee}
                  onChange={(e) => setAvgReturnFee(Math.max(0, Number(e.target.value) || 0))}
                  className="font-mono-num w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-900 focus:border-blue-400 focus:bg-white"
                />
              </div>
              <div>
                <label
                  htmlFor="loss-return-rate"
                  className="mb-1 block text-[11px] font-semibold text-slate-600"
                >
                  Tỷ lệ hoàn dự kiến (%)
                </label>
                <input
                  id="loss-return-rate"
                  type="number"
                  min={0}
                  max={100}
                  step={0.5}
                  value={returnRatePct}
                  onChange={(e) => setReturnRatePct(Math.max(0, Math.min(100, Number(e.target.value) || 0)))}
                  className="font-mono-num w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-900 focus:border-blue-400 focus:bg-white"
                />
              </div>
            </div>
          </details>
        </div>
      </section>

      {/* Deep-dive BI row: Star Rating Distribution + Variant/SKU Risk */}
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Rating distribution */}
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs lg:col-span-5">
          <div className="mb-3 flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900">Phân bổ số sao trên mẫu đã quét</h3>
              <p className="text-xs text-slate-500">
                {population ? 'Tính trên toàn bộ đánh giá đã thu có số sao' : 'Tính trên các đánh giá hợp lệ có số sao'}
                {Boolean(population?.unknown) && ` · ${population?.unknown} đánh giá chưa có số sao`}
                {result.marketplace_rating != null && (
                  <>
                    {' '}· Điểm toàn sàn:{' '}
                    <strong className="font-mono-num text-amber-800">
                      {result.marketplace_rating.toFixed(1)}/5
                    </strong>
                  </>
                )}
              </p>
            </div>
            <Star className="h-4 w-4 text-amber-500" aria-hidden="true" />
          </div>

          {!hasRatedReviews ? (
            <div className="rounded-lg border border-dashed border-slate-200 bg-slate-50 px-3 py-6 text-center text-xs text-slate-500">
              Bộ dữ liệu này không có cột số sao (1-5). Hãy dùng Tiện ích trình duyệt (Edge / Chrome) hoặc file CSV có cột{' '}
              <span className="font-mono-num font-semibold">rating</span> để xem phân bổ sao.
            </div>
          ) : (
            <div className="space-y-2.5">
              {ratings.map((bucket) => {
                const barColor =
                  bucket.star >= 4
                    ? 'bg-emerald-500'
                    : bucket.star === 3
                      ? 'bg-amber-400'
                      : 'bg-red-500';
                return (
                  <div key={bucket.star} className="flex items-center gap-3 text-xs">
                    <span className="font-mono-num w-12 shrink-0 font-semibold text-slate-700">
                      {bucket.label}
                    </span>
                    <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-slate-100">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${barColor}`}
                        style={{ width: `${Math.max(bucket.percentage, bucket.count > 0 ? 3 : 0)}%` }}
                      />
                    </div>
                    <span className="font-mono-num w-10 text-right font-semibold text-slate-900">
                      {bucket.count}
                    </span>
                    <span className="font-mono-num w-12 text-right text-slate-500">
                      {bucket.percentage.toFixed(1)}%
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Variant / SKU Risk Table */}
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs lg:col-span-7">
          <div className="mb-3 flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Cảnh báo rủi ro theo Phân loại hàng (SKU / Màu / Size)
              </h3>
              <p className="text-xs text-slate-500">
                Phát hiện nhanh phân loại hàng nào đang nhận tỷ lệ chê cao nhất để kiểm tra kho/xưởng
              </p>
            </div>
            <Layers className="h-4 w-4 text-[var(--color-primary)]" aria-hidden="true" />
          </div>

          {variants.length === 0 ? (
            <div className="rounded-lg border border-dashed border-slate-200 bg-slate-50 px-3 py-6 text-center text-xs text-slate-500">
              Chưa phát hiện thông tin phân loại hàng (variant) trong dữ liệu nạp vào.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-[11px] font-semibold text-slate-500 uppercase">
                    <th className="py-2 pr-3">Phân loại hàng</th>
                    <th className="py-2 px-2 text-right">Tổng</th>
                    <th className="py-2 px-2 text-right">Tiêu cực</th>
                    <th className="py-2 pl-3">Lỗi phổ biến nhất</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {variants.map((item) => (
                    <tr key={item.variant} className="hover:bg-slate-50/80">
                      <td className="max-w-[200px] truncate py-2 pr-3 font-medium text-slate-800">
                        {item.variant}
                      </td>
                      <td className="font-mono-num py-2 px-2 text-right text-slate-700">
                        {item.total}
                      </td>
                      <td className="font-mono-num py-2 px-2 text-right">
                        <span
                          className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                            item.negativePct >= 40
                              ? 'bg-red-100 text-red-700'
                              : item.negativePct >= 20
                                ? 'bg-amber-100 text-amber-800'
                                : 'bg-emerald-100 text-emerald-800'
                          }`}
                        >
                          {item.negativeCount} ({item.negativePct.toFixed(0)}%)
                        </span>
                      </td>
                      <td className="py-2 pl-3 text-slate-600">{item.topIssue}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
