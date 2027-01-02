import { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  ChevronDown,
  Compass,
  Download,
  Flame,
  Layers,
  Loader2,
  Sparkles,
  Table2,
  ThumbsUp,
  UploadCloud,
} from 'lucide-react';
import { analyzeMarketGap, downloadMarketPlaybookMarkdown } from '../api';
import type { MarketAnalyzeResponse, MarketTargetChannel } from '../types';
import type { SavedReportItem } from '../utils/analytics';
import { getNextTabKey } from '../utils/reportView';
import { MarketPlaybookSections } from './MarketPlaybookSections';
import { ShareReportControl } from './ShareReportControl';
import { useUiFeedback } from './UiFeedback';

interface MarketResearchPanelProps {
  options: SavedReportItem[];
  onGoIngest: () => void;
}

type PainViewKey = 'bars' | 'heatmap';
const PAIN_VIEW_KEYS: readonly PainViewKey[] = ['bars', 'heatmap'];

function heatCellClass(pct: number): string {
  if (pct >= 25) return 'bg-red-100 text-red-900 font-bold';
  if (pct >= 12) return 'bg-amber-100/90 text-amber-950 font-semibold';
  if (pct > 0) return 'bg-blue-50 text-slate-800';
  return 'bg-slate-50/70 text-slate-400';
}

export function MarketResearchPanel({ options, onGoIngest }: MarketResearchPanelProps) {
  const { toast } = useUiFeedback();
  const persistedOptions = useMemo(
    () => options.filter((o) => o.id && o.id !== 'current'),
    [options],
  );

  const [selectedIds, setSelectedIds] = useState<string[]>(() =>
    persistedOptions.slice(0, Math.min(4, persistedOptions.length)).map((o) => o.id),
  );
  const [nicheName, setNicheName] = useState('');
  const [targetChannel, setTargetChannel] = useState<MarketTargetChannel>('Cả hai sàn');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [marketResult, setMarketResult] = useState<MarketAnalyzeResponse | null>(null);
  const [pickerCollapsed, setPickerCollapsed] = useState(false);
  const [painView, setPainView] = useState<PainViewKey>('bars');
  const painTabRefs = useRef<Partial<Record<PainViewKey, HTMLButtonElement | null>>>({});

  const toggleReport = (id: string) => {
    setSelectedIds((prev) => {
      if (prev.includes(id)) return prev.filter((item) => item !== id);
      if (prev.length >= 5) {
        toast.info('Tối đa 5 đối thủ mỗi lần soi gộp', 'Hãy bỏ chọn bớt 1 báo cáo trước khi thêm.');
        return prev;
      }
      return [...prev, id];
    });
  };

  const handleAnalyzeMarket = async () => {
    const validIds = selectedIds.filter((id) => persistedOptions.some((o) => o.id === id));
    if (validIds.length < 2) {
      setError('Hãy chọn ít nhất 2 báo cáo đối thủ (khuyến nghị 3–5 sản phẩm cùng ngách).');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const data = await analyzeMarketGap({
        session_ids: validIds,
        niche_name: nicheName.trim(),
        target_channel: targetChannel,
      });
      setMarketResult(data);
      setPickerCollapsed(true);
      setPainView('bars');
      toast.success(
        'Đã tổng hợp bản đồ tử huyệt ngành hàng!',
        `Đã gộp ${data.total_valid_reviews} đánh giá hợp lệ từ ${data.competitor_count} đối thủ.`,
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Không thể phân tích gộp nhóm đối thủ.';
      setError(msg);
      toast.error('Phân tích ngành hàng thất bại', msg);
    } finally {
      setLoading(false);
    }
  };

  const handlePainKeyDown = (
    event: React.KeyboardEvent<HTMLButtonElement>,
    current: PainViewKey,
  ) => {
    const next = getNextTabKey(PAIN_VIEW_KEYS, current, event.key);
    if (!next) return;
    event.preventDefault();
    setPainView(next);
    painTabRefs.current[next]?.focus();
  };

  if (persistedOptions.length < 2) {
    return (
      <section className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
        <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-blue-50 text-[var(--color-primary)]">
          <Layers className="h-6 w-6" aria-hidden="true" />
        </div>
        <h2 className="text-base font-bold text-slate-900">
          Cần ít nhất 2 báo cáo sản phẩm (tốt nhất 3–5 đối thủ cùng ngách)
        </h2>
        <p className="mx-auto mt-1.5 max-w-xl text-sm text-slate-500">
          Quét 3–5 sản phẩm bán chạy nhất trong ngách bạn định nhập hàng hoặc chạy Ads. ReviewPulse VN sẽ gộp toàn bộ đánh giá để chỉ ra <strong>lỗi hệ thống cả thị trường đang dính</strong>, <strong>checklist chọn nguồn hàng</strong>, <strong>4 brief ảnh bìa Shopee</strong> và <strong>kịch bản video 35s TikTok</strong>.
        </p>
        <button
          type="button"
          onClick={onGoIngest}
          className="mt-4 inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[var(--color-primary)] px-4 py-2 text-sm font-semibold text-white hover:bg-blue-900"
        >
          <UploadCloud className="h-4 w-4" aria-hidden="true" />
          <span>Quét / nạp thêm sản phẩm đối thủ</span>
        </button>
      </section>
    );
  }

  const activeSelectedCount = selectedIds.filter((id) =>
    persistedOptions.some((o) => o.id === id),
  ).length;
  const topSystemicPain =
    marketResult?.market_pains.find((p) => p.category !== 'Khác') ?? marketResult?.market_pains[0];
  const maxMarketPct = Math.max(1, ...(marketResult?.market_pains.map((p) => p.market_pct) ?? [1]));

  return (
    <div className="space-y-5">
      {/* Multi-competitor picker card (collapses into a sleek 1-line summary bar after result loads) */}
      {marketResult && pickerCollapsed ? (
        <section className="rp-no-print flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/90 bg-white px-4 py-3 shadow-2xs sm:px-5">
          <div className="flex min-w-0 flex-wrap items-center gap-2 text-xs text-slate-600">
            <span className="inline-flex items-center gap-1 rounded-md bg-blue-50 px-2 py-0.5 font-bold text-[var(--color-primary)]">
              <Layers className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{marketResult.competitor_count} đối thủ</span>
            </span>
            <span className="truncate font-semibold text-slate-900">{marketResult.niche_name}</span>
            <span className="hidden text-slate-300 sm:inline">·</span>
            <span className="hidden sm:inline">{marketResult.target_channel}</span>
          </div>
          <button
            type="button"
            onClick={() => setPickerCollapsed(false)}
            className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-100"
          >
            <span>Đổi danh sách đối thủ</span>
            <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </section>
      ) : (
        <section className="rp-no-print rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs sm:p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-slate-900 sm:text-base">
                Chọn 2–5 sản phẩm đối thủ cùng ngách để soi gộp thị trường
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Tổng hợp lỗi chung của cả ngành và xuất trọn bộ brief ảnh Shopee, kịch bản video 35s và bảng xử lý từ chối Livestream.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  setSelectedIds(
                    persistedOptions.slice(0, Math.min(5, persistedOptions.length)).map((o) => o.id),
                  )
                }
                className="cursor-pointer rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1.5 text-xs font-semibold text-[var(--color-primary)] hover:bg-blue-100"
              >
                Chọn nhanh {Math.min(5, persistedOptions.length)} báo cáo đầu
              </button>
              {activeSelectedCount > 0 && (
                <button
                  type="button"
                  onClick={() => setSelectedIds([])}
                  className="cursor-pointer rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                >
                  Bỏ chọn
                </button>
              )}
              {marketResult && (
                <button
                  type="button"
                  onClick={() => setPickerCollapsed(true)}
                  className="cursor-pointer rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                >
                  Thu gọn
                </button>
              )}
            </div>
          </div>

          {/* Selectable cards */}
          <div className="mt-4 grid max-h-[280px] grid-cols-1 gap-2.5 overflow-y-auto pr-1 md:grid-cols-2 xl:grid-cols-3">
            {persistedOptions.map((opt) => {
              const isSelected = selectedIds.includes(opt.id);
              const idx = selectedIds.indexOf(opt.id);
              const lowStarCount = opt.result.reviews.filter(
                (r) => r.rating != null && r.rating <= 3,
              ).length;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => toggleReport(opt.id)}
                  className={`flex cursor-pointer items-start gap-2.5 rounded-xl border p-3 text-left transition-all ${
                    isSelected
                      ? 'border-[var(--color-primary)] bg-blue-50/60 ring-1 ring-[var(--color-primary)]/25'
                      : 'border-slate-200 bg-white hover:border-blue-300'
                  }`}
                >
                  <span
                    className={`font-mono-num mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${
                      isSelected
                        ? 'bg-[var(--color-primary)] text-white'
                        : 'border border-slate-300 bg-slate-50 text-slate-400'
                    }`}
                  >
                    {isSelected ? idx + 1 : '+'}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-bold text-slate-900">{opt.productTitle}</p>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px]">
                      <span className="rounded border border-slate-200 bg-white px-1.5 py-0.5 font-medium text-slate-600">
                        {opt.platform}
                      </span>
                      <span className="font-mono-num font-semibold text-slate-700">
                        {opt.result.kpis.valid_reviews} review
                      </span>
                      <span className="font-mono-num font-semibold text-red-600">
                        {opt.result.kpis.negative_pct.toFixed(1)}% chê
                      </span>
                      {lowStarCount === 0 && (
                        <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-900">
                          Chưa có 1–3 sao
                        </span>
                      )}
                    </div>
                    <p className="mt-1 truncate text-[11px] text-slate-500">
                      Lỗi #1: {opt.result.kpis.top_pain_point}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Niche name + Channel + Submit */}
          <div className="mt-4 grid grid-cols-1 gap-3 border-t border-slate-100 pt-4 md:grid-cols-12 md:items-end">
            <div className="md:col-span-5">
              <label
                htmlFor="market-niche-name"
                className="mb-1 block text-xs font-semibold text-slate-700"
              >
                Tên ngách / dòng sản phẩm đang nghiên cứu
              </label>
              <input
                id="market-niche-name"
                type="text"
                value={nicheName}
                onChange={(e) => setNicheName(e.target.value)}
                placeholder="Ví dụ: Áo thun nam 250GSM, Tai nghe Bluetooth, Serum B5..."
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-400 focus:bg-white sm:text-sm"
              />
            </div>

            <div className="md:col-span-3">
              <label
                htmlFor="market-channel"
                className="mb-1 block text-xs font-semibold text-slate-700"
              >
                Kênh bán &amp; chạy nội dung
              </label>
              <select
                id="market-channel"
                value={targetChannel}
                onChange={(e) => setTargetChannel(e.target.value as MarketTargetChannel)}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-800 sm:text-sm"
              >
                <option value="Cả hai sàn">Shopee &amp; TikTok Shop</option>
                <option value="Shopee">Tập trung Shopee</option>
                <option value="TikTok Shop">Tập trung TikTok Shop</option>
              </select>
            </div>

            <div className="flex justify-end md:col-span-4">
              <button
                type="button"
                disabled={loading || activeSelectedCount < 2}
                onClick={handleAnalyzeMarket}
                className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[var(--color-primary)] px-4 py-2.5 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-blue-900 disabled:cursor-not-allowed disabled:opacity-50 sm:text-sm"
              >
                {loading ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Sparkles className="h-4 w-4" aria-hidden="true" />
                )}
                <span>
                  {loading
                    ? 'Đang tổng hợp tử huyệt ngành...'
                    : `Soi gộp ${activeSelectedCount} đối thủ & tạo kịch bản`}
                </span>
              </button>
            </div>
          </div>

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
      )}

      {/* MARKET GAP RESULTS */}
      {marketResult && (
        <div className="space-y-6">
          {/* Unified Swiss Bento Executive Hero */}
          <section className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            <div className="rp-print-avoid-break flex flex-col justify-between rounded-2xl border border-slate-200/90 bg-white p-5 shadow-2xs sm:p-6 lg:col-span-8">
              <div>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
                        marketResult.mode === 'gemini_live'
                          ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                          : 'border-amber-200 bg-amber-50 text-amber-800'
                      }`}
                    >
                      <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                      {marketResult.mode === 'gemini_live'
                        ? 'AI + Số liệu chính xác'
                        : 'Số liệu chính xác + Khung chuẩn'}
                    </span>
                    <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
                      {marketResult.target_channel}
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      downloadMarketPlaybookMarkdown(marketResult);
                      toast.success('Đã xuất trọn bộ Bản đồ tử huyệt & Kịch bản (.md)');
                    }}
                    className="rp-no-print inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <Download className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Xuất Playbook (.md)</span>
                  </button>
                </div>

                {marketResult.mode_note && (
                  <p role="status" className="mt-2 text-xs text-amber-800">
                    {marketResult.mode_note}
                  </p>
                )}

                <h3 className="mt-3 text-xl font-extrabold tracking-tight text-slate-900 sm:text-2xl">
                  {marketResult.niche_name}
                </h3>
                <p className="mt-2 max-w-[66ch] text-sm leading-relaxed text-slate-600">
                  {marketResult.playbook.market_summary}
                </p>

                {marketResult.playbook.positioning_tip && (
                  <div className="mt-4 flex items-start gap-2.5 rounded-r-xl border-l-2 border-[var(--color-primary)] bg-slate-50/90 px-4 py-3 text-xs leading-relaxed text-slate-700 sm:text-sm">
                    <Compass className="mt-0.5 h-4 w-4 shrink-0 text-[var(--color-primary)]" aria-hidden="true" />
                    <div>
                      <span className="font-bold text-slate-900">Góc định vị: </span>
                      <span>{marketResult.playbook.positioning_tip}</span>
                    </div>
                  </div>
                )}
              </div>

              {marketResult.report_id && (
                <div className="rp-no-print mt-4 border-t border-slate-100 pt-3">
                  <ShareReportControl kind="market" targetId={marketResult.report_id} />
                </div>
              )}
            </div>

            {/* Right 4-col Bento Metric Stack */}
            <div className="grid grid-cols-2 gap-3 lg:col-span-4">
              <div className="rp-print-avoid-break col-span-2 rounded-2xl border border-slate-200/90 border-t-2 border-t-red-600 bg-white p-5 shadow-2xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="flex items-center gap-1.5 text-[10px] font-bold tracking-wider text-red-700 uppercase">
                    <Flame className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Tử huyệt #1 toàn ngành</span>
                  </p>
                  {topSystemicPain && (
                    <span className="font-mono-num rounded-full bg-red-50 px-2 py-0.5 text-[10px] font-bold text-red-700">
                      {topSystemicPain.affected_competitors}/{topSystemicPain.total_competitors} đối thủ
                    </span>
                  )}
                </div>
                <p className="mt-2 text-lg font-extrabold leading-snug text-slate-900">
                  {topSystemicPain?.category ?? 'Chưa phát hiện lỗi lặp lại'}
                </p>
                {topSystemicPain && (
                  <div className="mt-2 flex items-baseline gap-2">
                    <span className="font-mono-num text-2xl font-extrabold text-red-600">
                      {topSystemicPain.market_pct.toFixed(1)}%
                    </span>
                    <span className="text-xs text-slate-500">
                      {topSystemicPain.total_mentions} lượt · tối đa {topSystemicPain.max_competitor_pct.toFixed(1)}%
                    </span>
                  </div>
                )}
              </div>

              <div className="rp-print-avoid-break rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs">
                <p className="text-[10px] font-bold tracking-wider text-slate-500 uppercase">Quy mô mẫu</p>
                <p className="font-mono-num mt-1.5 text-2xl font-extrabold text-slate-900">
                  {marketResult.total_valid_reviews.toLocaleString('vi-VN')}
                </p>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  Lọc {marketResult.total_spam_filtered} rác
                </p>
              </div>

              <div className="rp-print-avoid-break rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs">
                <p className="text-[10px] font-bold tracking-wider text-slate-500 uppercase">Tiêu cực chung</p>
                <p className="font-mono-num mt-1.5 text-2xl font-extrabold text-slate-900">
                  {marketResult.avg_negative_pct.toFixed(1)}%
                </p>
                <p className="mt-0.5 text-[11px] text-slate-500">TB trọng số</p>
              </div>
            </div>
          </section>

          {/* Pain Breakdown: Visual Bars (Default) vs Heatmap Matrix (Always Printed) */}
          <section className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-2xs sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3.5">
              <div>
                <h3 className="text-sm font-bold text-slate-900 sm:text-base">
                  Bản đồ điểm yếu đối thủ
                </h3>
                <p className="mt-0.5 text-xs text-slate-500">
                  Chuyển giữa biểu đồ tổng hợp dễ đọc và bảng nhiệt chi tiết từng đối thủ.
                </p>
              </div>

              <div
                role="tablist"
                aria-label="Chế độ xem điểm yếu đối thủ"
                className="rp-no-print inline-flex items-center rounded-xl border border-slate-200 bg-slate-100/80 p-0.5"
              >
                <button
                  ref={(el) => {
                    painTabRefs.current.bars = el;
                  }}
                  type="button"
                  role="tab"
                  id="rp-mr-pain-tab-bars"
                  aria-selected={painView === 'bars'}
                  aria-controls="rp-mr-pain-panel-bars"
                  tabIndex={painView === 'bars' ? 0 : -1}
                  onKeyDown={(e) => handlePainKeyDown(e, 'bars')}
                  onClick={() => setPainView('bars')}
                  className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                    painView === 'bars'
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <BarChart3 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Biểu đồ tổng hợp</span>
                </button>
                <button
                  ref={(el) => {
                    painTabRefs.current.heatmap = el;
                  }}
                  type="button"
                  role="tab"
                  id="rp-mr-pain-tab-heatmap"
                  aria-selected={painView === 'heatmap'}
                  aria-controls="rp-mr-pain-panel-heatmap"
                  tabIndex={painView === 'heatmap' ? 0 : -1}
                  onKeyDown={(e) => handlePainKeyDown(e, 'heatmap')}
                  onClick={() => setPainView('heatmap')}
                  className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                    painView === 'heatmap'
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Table2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Bảng nhiệt đối thủ</span>
                </button>
              </div>
            </div>

            {/* Bars panel (screen default, hidden on print) */}
            <div
              role="tabpanel"
              id="rp-mr-pain-panel-bars"
              aria-labelledby="rp-mr-pain-tab-bars"
              className={painView === 'bars' ? 'rp-no-print animate-rp-fade mt-4 divide-y divide-slate-100' : 'hidden'}
            >
              {marketResult.market_pains.map((row) => {
                const isSystemic =
                  row.affected_competitors >= Math.max(2, Math.ceil(row.total_competitors * 0.6));
                return (
                  <div key={row.category} className="py-3.5 first:pt-0 last:pb-0">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-bold text-slate-900">{row.category}</span>
                        <span
                          className={`font-mono-num rounded-full px-2 py-0.5 text-[10px] font-bold ${
                            isSystemic ? 'bg-red-50 text-red-700' : 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          {row.affected_competitors}/{row.total_competitors} shop
                        </span>
                      </div>
                      <div className="font-mono-num text-xs font-bold text-slate-900 sm:text-sm">
                        {row.market_pct.toFixed(1)}%
                        <span className="ml-1.5 font-sans text-xs font-normal text-slate-500">
                          ({row.total_mentions} lượt)
                        </span>
                      </div>
                    </div>
                    <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100">
                      <div
                        className={`h-full rounded-full ${isSystemic ? 'bg-red-500' : 'bg-[var(--color-primary)]'}`}
                        style={{ width: `${Math.max(4, (row.market_pct / maxMarketPct) * 100)}%` }}
                      />
                    </div>
                    {row.quotes[0] && (
                      <p className="mt-2 line-clamp-1 text-xs italic text-slate-500">
                        &ldquo;{row.quotes[0]}&rdquo;
                      </p>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Heatmap table (always printed in PDF) */}
            <div
              role="tabpanel"
              id="rp-mr-pain-panel-heatmap"
              aria-labelledby="rp-mr-pain-tab-heatmap"
              className={painView === 'heatmap' ? 'animate-rp-fade mt-4' : 'rp-tab-panel-hidden mt-4'}
            >
              <div className="mb-3 flex flex-wrap items-center gap-3 text-[11px] text-slate-500">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-sm bg-blue-50 ring-1 ring-blue-200" aria-hidden="true" />
                  &lt;12% nhẹ
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-sm bg-amber-100 ring-1 ring-amber-300" aria-hidden="true" />
                  12–24% chú ý
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-sm bg-red-100 ring-1 ring-red-300" aria-hidden="true" />
                  ≥25% tử huyệt
                </span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full min-w-[720px] border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold text-slate-600 uppercase">
                      <th className="sticky left-0 z-10 bg-slate-50 px-3 py-2.5">Nhóm lỗi &amp; Trích dẫn</th>
                      <th className="px-3 py-2.5 text-center">Độ phủ lỗi</th>
                      <th className="px-3 py-2.5 text-right">Toàn ngành</th>
                      {marketResult.competitors.map((c, idx) => (
                        <th
                          key={c.session_id}
                          title={c.product_title}
                          className="max-w-[140px] truncate px-2.5 py-2.5 text-right"
                        >
                          <span className="block truncate font-bold text-slate-800">
                            #{idx + 1} {c.product_title}
                          </span>
                          <span className="font-mono-num font-normal text-slate-500 normal-case">
                            {c.valid_reviews} rv · {c.health_score}/100
                          </span>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {marketResult.market_pains.map((row) => {
                      const isSystemic =
                        row.affected_competitors >= Math.max(2, Math.ceil(row.total_competitors * 0.6));
                      return (
                        <tr key={row.category} className="align-top">
                          <td className="sticky left-0 z-10 max-w-[280px] bg-white px-3 py-3">
                            <p className="font-bold text-slate-900">{row.category}</p>
                            {row.quotes[0] && (
                              <p className="mt-1 line-clamp-2 text-[11px] italic text-slate-500">
                                &ldquo;{row.quotes[0]}&rdquo;
                              </p>
                            )}
                          </td>
                          <td className="px-3 py-3 text-center">
                            <span
                              className={`font-mono-num inline-flex rounded-full px-2 py-0.5 text-[11px] font-bold ${
                                isSystemic
                                  ? 'bg-red-50 text-red-700'
                                  : 'bg-slate-100 text-slate-700'
                              }`}
                            >
                              {row.affected_competitors}/{row.total_competitors} shop
                            </span>
                          </td>
                          <td className="font-mono-num px-3 py-3 text-right font-bold text-slate-900">
                            {row.market_pct.toFixed(1)}%
                            <span className="block text-[10px] font-normal text-slate-500">
                              {row.total_mentions} lượt
                            </span>
                          </td>
                          {row.per_competitor.map((cell) => (
                            <td key={cell.session_id} className="px-2 py-2.5 text-right">
                              <span
                                className={`font-mono-num inline-block min-w-[60px] rounded-md px-2 py-1 text-center text-[11px] ${heatCellClass(
                                  cell.percentage,
                                )}`}
                              >
                                {cell.percentage.toFixed(1)}%
                                <span className="block text-[10px] opacity-75">({cell.count})</span>
                              </span>
                            </td>
                          ))}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {marketResult.market_praises.length > 0 && (
              <div className="mt-5 border-t border-slate-100 pt-4">
                <p className="flex items-center gap-1.5 text-xs font-bold text-emerald-900">
                  <ThumbsUp className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                  <span>Top lý do khách khen &amp; sẵn sàng chốt đơn</span>
                </p>
                <div className="mt-2.5 flex flex-wrap gap-2">
                  {marketResult.market_praises.slice(0, 6).map((pr) => (
                    <span
                      key={pr.category}
                      className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50/70 px-3 py-1 text-xs font-semibold text-emerald-900"
                    >
                      <span>{pr.category}</span>
                      <span className="font-mono-num rounded-full bg-white px-1.5 py-0.5 text-[10px] font-bold text-emerald-800">
                        {pr.market_pct.toFixed(1)}% · {pr.affected_competitors}/{pr.total_competitors} shop
                      </span>
                    </span>
                  ))}
                </div>
              </div>
            )}
          </section>

          {/* Agency Playbook Deliverables (Tabbed + Print All) */}
          <MarketPlaybookSections
            nicheName={marketResult.niche_name}
            targetChannel={marketResult.target_channel}
            competitorCount={marketResult.competitor_count}
            totalValidReviews={marketResult.total_valid_reviews}
            avgNegativePct={marketResult.avg_negative_pct}
            playbook={marketResult.playbook}
            onNotify={(title, detail) => toast.success(title, detail)}
          />
        </div>
      )}
    </div>
  );
}
