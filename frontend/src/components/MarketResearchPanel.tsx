import { useCallback, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Compass,
  Copy,
  Download,
  Flame,
  Image as ImageIcon,
  Layers,
  Loader2,
  Sparkles,
  ThumbsUp,
  UploadCloud,
  Video,
} from 'lucide-react';
import { analyzeMarketGap, downloadMarketPlaybookMarkdown } from '../api';
import type { MarketAnalyzeResponse, MarketTargetChannel } from '../types';
import type { SavedReportItem } from '../utils/analytics';
import { ShareReportControl } from './ShareReportControl';
import { useUiFeedback } from './UiFeedback';

interface MarketResearchPanelProps {
  options: SavedReportItem[];
  onGoIngest: () => void;
}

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
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const copyBlock = useCallback(
    async (key: string, text: string, label: string) => {
      if (!text.trim()) return;
      try {
        await navigator.clipboard.writeText(text);
        setCopiedKey(key);
        toast.success(`Đã sao chép ${label}`);
        setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1800);
      } catch {
        toast.warning('Không thể tự động sao chép', 'Hãy bôi đen đoạn chữ để sao chép thủ công.');
      }
    },
    [toast],
  );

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

  if (persistedOptions.length < 2) {
    return (
      <section className="rounded-xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
        <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-blue-50 text-[var(--color-primary)]">
          <Layers className="h-6 w-6" aria-hidden="true" />
        </div>
        <h2 className="text-base font-bold text-slate-900">
          Cần ít nhất 2 báo cáo sản phẩm (tốt nhất 3–5 đối thủ cùng ngách)
        </h2>
        <p className="mx-auto mt-1.5 max-w-xl text-sm text-slate-500">
          Quét 3–5 sản phẩm bán chạy nhất trong ngách bạn định nhập hàng hoặc chạy Ads. ReviewPulse VN sẽ gộp toàn bộ đánh giá để chỉ ra <strong>lỗi hệ thống cả thị trường đang dính</strong>, <strong>checklist chọn nguồn hàng</strong>, <strong>góc ảnh bìa Shopee</strong> và <strong>hook 3 giây video TikTok</strong>.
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
  const topSystemicPain = marketResult?.market_pains.find((p) => p.category !== 'Khác') ?? marketResult?.market_pains[0];

  return (
    <div className="space-y-5">
      {/* Multi-competitor picker card */}
      <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-slate-900 sm:text-base">
              Chọn 2–5 sản phẩm đối thủ cùng ngách để soi gộp thị trường
            </h2>
            <p className="mt-0.5 text-xs text-slate-600">
              Hệ thống gộp số liệu chính xác bằng Python để tìm lỗi cả ngành đang dính, sau đó xuất checklist nhập hàng, góc ảnh bìa Shopee và kịch bản hook video TikTok.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() =>
                setSelectedIds(persistedOptions.slice(0, Math.min(5, persistedOptions.length)).map((o) => o.id))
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
                        Chưa có 1–3★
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
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-400 focus:bg-white sm:text-sm"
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
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-800 sm:text-sm"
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
              className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-lg bg-[var(--color-primary)] px-4 py-2.5 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-blue-900 disabled:cursor-not-allowed disabled:opacity-50 sm:text-sm"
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

      {/* MARKET GAP RESULTS */}
      {marketResult && (
        <div className="space-y-5">
          {/* Executive KPI Strip */}
          <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
              <p className="text-[11px] font-bold tracking-wide text-slate-500 uppercase">
                Quy mô mẫu ngành hàng
              </p>
              <p className="font-mono-num mt-1.5 text-2xl font-extrabold text-slate-900">
                {marketResult.total_valid_reviews.toLocaleString('vi-VN')}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Gộp từ {marketResult.competitor_count} đối thủ (đã lọc {marketResult.total_spam_filtered} rác)
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
              <p className="text-[11px] font-bold tracking-wide text-slate-500 uppercase">
                Tỷ lệ tiêu cực toàn nhóm
              </p>
              <p className="font-mono-num mt-1.5 text-2xl font-extrabold text-red-600">
                {marketResult.avg_negative_pct.toFixed(1)}%
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Tỷ lệ trung bình có trọng số trên toàn bộ đánh giá hợp lệ
              </p>
            </div>

            <div className="rounded-xl border border-red-200 bg-red-50/40 p-4 shadow-xs sm:col-span-2">
              <div className="flex items-center justify-between gap-2">
                <p className="flex items-center gap-1.5 text-[11px] font-bold tracking-wide text-red-800 uppercase">
                  <Flame className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Tử huyệt hệ thống #1 cả ngành đang vướng</span>
                </p>
                {topSystemicPain && (
                  <span className="font-mono-num rounded-full bg-red-100 px-2.5 py-0.5 text-[11px] font-bold text-red-800">
                    Dính {topSystemicPain.affected_competitors}/{topSystemicPain.total_competitors} đối thủ
                  </span>
                )}
              </div>
              <p className="mt-1.5 text-lg font-extrabold text-slate-900">
                {topSystemicPain?.category ?? 'Chưa phát hiện lỗi lặp lại'}
              </p>
              {topSystemicPain && (
                <p className="mt-1 text-xs text-slate-700">
                  Tổng <strong className="font-mono-num">{topSystemicPain.total_mentions}</strong> lượt phàn nàn ({topSystemicPain.market_pct.toFixed(1)}% toàn nhóm · cao nhất ở 1 đối thủ tới {topSystemicPain.max_competitor_pct.toFixed(1)}%).
                </p>
              )}
            </div>
          </section>

          {/* Market Executive Summary + Export */}
          <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                      marketResult.mode === 'gemini_live'
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                        : 'border-amber-200 bg-amber-50 text-amber-800'
                    }`}
                  >
                    <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                    {marketResult.mode === 'gemini_live'
                      ? 'Kế hoạch chiến lược AI + Số liệu Python chính xác'
                      : 'Số liệu Python chính xác + Khung kịch bản tiêu chuẩn'}
                  </span>
                  <span className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600">
                    {marketResult.target_channel}
                  </span>
                </div>
                {marketResult.mode_note && (
                  <p role="status" className="mt-2 text-xs text-amber-800">
                    {marketResult.mode_note}
                  </p>
                )}
                <h3 className="mt-2.5 text-sm font-bold text-slate-900 sm:text-base">
                  Bức tranh ngành hàng: {marketResult.niche_name}
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-700 sm:text-sm">
                  {marketResult.playbook.market_summary}
                </p>
              </div>

              <button
                type="button"
                onClick={() => {
                  downloadMarketPlaybookMarkdown(marketResult);
                  toast.success('Đã xuất trọn bộ Bản đồ tử huyệt & Kịch bản (.md)');
                }}
                className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Tải trọn bộ Playbook (.md)</span>
              </button>
            </div>

            {marketResult.report_id && (
              <div className="mt-3.5 border-t border-slate-100 pt-3">
                <ShareReportControl kind="market" targetId={marketResult.report_id} />
              </div>
            )}

            {marketResult.playbook.positioning_tip && (
              <div className="mt-3.5 flex items-start gap-2.5 rounded-xl border border-blue-200 bg-blue-50/60 p-3.5 text-xs leading-relaxed text-slate-800">
                <Compass className="mt-0.5 h-4 w-4 shrink-0 text-[var(--color-primary)]" aria-hidden="true" />
                <div>
                  <p className="font-bold text-slate-900">Góc định vị khác biệt để không phải phá giá:</p>
                  <p className="mt-0.5">{marketResult.playbook.positioning_tip}</p>
                </div>
              </div>
            )}
          </section>

          {/* Cross-Competitor Pain Heatmap Matrix */}
          <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Ma trận tử huyệt theo từng đối thủ (Heatmap số liệu thật)
                </h3>
                <p className="text-xs text-slate-500">
                  Hàng nào đỏ đậm trên nhiều cột là lỗi hệ thống của cả ngách — cơ hội rõ nhất để bạn làm tốt hơn và đánh truyền thông.
                </p>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold text-slate-600 uppercase">
                    <th className="px-3 py-2.5">Nhóm lỗi &amp; Trích dẫn thật</th>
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
                        <td className="max-w-[280px] px-3 py-3">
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
                                ? 'bg-red-100 text-red-800'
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

            {marketResult.market_praises.length > 0 && (
              <div className="mt-4 border-t border-slate-100 pt-3.5">
                <p className="flex items-center gap-1.5 text-xs font-bold text-emerald-900">
                  <ThumbsUp className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                  <span>Top lý do khách khen &amp; sẵn sàng chốt đơn trên nhóm đối thủ:</span>
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {marketResult.market_praises.slice(0, 5).map((pr) => (
                    <span
                      key={pr.category}
                      className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-900"
                    >
                      <span>{pr.category}</span>
                      <span className="font-mono-num rounded-full bg-white px-1.5 py-0.5 text-[11px] text-emerald-800">
                        {pr.market_pct.toFixed(1)}% · {pr.affected_competitors}/{pr.total_competitors} shop
                      </span>
                    </span>
                  ))}
                </div>
              </div>
            )}
          </section>

          {/* ACTIONABLE PLAYBOOK: 1) Sourcing Checklist + 2) Shopee Covers + 3) TikTok Hooks */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            {/* Sourcing & QC Checklist */}
            <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5 lg:col-span-5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
                  <ClipboardCheck className="h-4 w-4 text-[var(--color-primary)]" aria-hidden="true" />
                  <span>Checklist nhập hàng / chọn xưởng</span>
                </h3>
                <button
                  type="button"
                  onClick={() =>
                    void copyBlock(
                      'sourcing',
                      marketResult.playbook.product_sourcing_checklist.map((s, i) => `${i + 1}. ${s}`).join('\n'),
                      'checklist nhập hàng',
                    )
                  }
                  className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                >
                  {copiedKey === 'sourcing' ? (
                    <Check className="h-3 w-3 text-emerald-600" aria-hidden="true" />
                  ) : (
                    <Copy className="h-3 w-3" aria-hidden="true" />
                  )}
                  <span>{copiedKey === 'sourcing' ? 'Đã chép' : 'Sao chép'}</span>
                </button>
              </div>
              <p className="mt-1 text-xs text-slate-500">
                Kiểm tra đủ các điểm này trước khi chốt lô hàng để tránh lặp lại đúng lỗi khiến đối thủ bị ăn 1–2 sao.
              </p>
              <ul className="mt-3 space-y-2.5">
                {marketResult.playbook.product_sourcing_checklist.map((item, idx) => (
                  <li
                    key={idx}
                    className="flex items-start gap-2.5 rounded-lg border border-slate-100 bg-slate-50/80 p-3 text-xs leading-relaxed text-slate-800"
                  >
                    <span className="font-mono-num flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-blue-100 text-[11px] font-bold text-[var(--color-primary)]">
                      {idx + 1}
                    </span>
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </section>

            {/* Shopee Cover Angles */}
            <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5 lg:col-span-7">
              <div className="flex items-center justify-between gap-2">
                <h3 className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
                  <ImageIcon className="h-4 w-4 text-orange-600" aria-hidden="true" />
                  <span>Góc thiết kế ảnh bìa &amp; ảnh phụ Shopee</span>
                </h3>
              </div>
              <p className="mt-1 text-xs text-slate-500">
                Đặt thẳng câu giải quyết nỗi đau đối thủ lên 3 ảnh đầu để khách nhìn vào là yên tâm bấm mua ngay.
              </p>
              <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                {marketResult.playbook.shopee_cover_angles.map((angle, idx) => {
                  const key = `cover-${idx}`;
                  const copyText = `${angle.headline}\nÝ tưởng ảnh chứng minh: ${angle.visual_proof_idea}`;
                  return (
                    <article
                      key={idx}
                      className="flex flex-col justify-between rounded-xl border border-orange-200/80 bg-orange-50/30 p-3.5"
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="rounded bg-orange-100 px-2 py-0.5 text-[10px] font-bold text-orange-900">
                            Đánh vào: {angle.attacked_pain}
                          </span>
                          <button
                            type="button"
                            onClick={() => void copyBlock(key, copyText, `góc ảnh bìa #${idx + 1}`)}
                            className="inline-flex cursor-pointer items-center gap-1 rounded border border-orange-200 bg-white px-2 py-0.5 text-[10px] font-semibold text-orange-900 hover:bg-orange-100"
                          >
                            {copiedKey === key ? (
                              <Check className="h-3 w-3 text-emerald-600" aria-hidden="true" />
                            ) : (
                              <Copy className="h-3 w-3" aria-hidden="true" />
                            )}
                            <span>{copiedKey === key ? 'Đã chép' : 'Copy'}</span>
                          </button>
                        </div>
                        <p className="mt-2 text-sm font-extrabold text-slate-900">
                          &ldquo;{angle.headline}&rdquo;
                        </p>
                        <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                          {angle.visual_proof_idea}
                        </p>
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>
          </div>

          {/* TikTok / Reels / Ads 3-Second Video Hooks */}
          <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="flex items-center gap-1.5 text-sm font-bold text-slate-900 sm:text-base">
                  <Video className="h-4 w-4 text-[var(--color-primary)]" aria-hidden="true" />
                  <span>Hook 3 giây mở đầu Video TikTok Shop / Reels / Ads</span>
                </h3>
                <p className="mt-0.5 text-xs text-slate-500">
                  Mượn đúng nỗi bực mình thật của khách khi mua ở shop đối thủ để giữ chân người xem ngay 3 giây đầu tiên.
                </p>
              </div>
            </div>

            <div className="mt-3.5 grid grid-cols-1 gap-3.5 md:grid-cols-2 lg:grid-cols-3">
              {marketResult.playbook.tiktok_video_hooks.map((hook, idx) => {
                const key = `hook-${idx}`;
                const script = `[${hook.angle_tag} — Đánh vào: ${hook.target_pain}]\nHook 3s: "${hook.hook_3s}"\nSườn quay: ${hook.body_outline}`;
                return (
                  <article
                    key={idx}
                    className="flex flex-col justify-between rounded-xl border border-slate-200 bg-slate-50/70 p-4"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="rounded-full bg-slate-900 px-2.5 py-0.5 text-[10px] font-bold text-white">
                          {hook.angle_tag}
                        </span>
                        <button
                          type="button"
                          onClick={() => void copyBlock(key, script, `kịch bản hook #${idx + 1}`)}
                          className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-slate-300 bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                        >
                          {copiedKey === key ? (
                            <Check className="h-3 w-3 text-emerald-600" aria-hidden="true" />
                          ) : (
                            <Copy className="h-3 w-3" aria-hidden="true" />
                          )}
                          <span>{copiedKey === key ? 'Đã chép' : 'Copy kịch bản'}</span>
                        </button>
                      </div>
                      <p className="mt-1.5 text-[11px] font-semibold text-[var(--color-primary)]">
                        Đánh vào: {hook.target_pain}
                      </p>
                      <blockquote className="mt-2 rounded-lg border border-blue-200 bg-white p-2.5 text-xs font-bold leading-relaxed text-slate-900">
                        &ldquo;{hook.hook_3s}&rdquo;
                      </blockquote>
                      <p className="mt-2 text-xs leading-relaxed text-slate-600">
                        <strong className="text-slate-800">Sườn quay:</strong> {hook.body_outline}
                      </p>
                    </div>
                  </article>
                );
              })}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
