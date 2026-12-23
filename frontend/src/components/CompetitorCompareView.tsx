import { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AlertTriangle, ArrowDownRight, ArrowUpRight, GitCompareArrows, Layers, Target, UploadCloud } from 'lucide-react';
import type { AnalysisResult } from '../types';
import {
  computeHealthScore,
  detectPlatform,
  type SavedReportItem,
} from '../utils/analytics';
import { MarketResearchPanel } from './MarketResearchPanel';

interface CompetitorCompareViewProps {
  currentResult: AnalysisResult | null;
  history: SavedReportItem[];
  onGoIngest: () => void;
}

export function CompetitorCompareView({
  currentResult,
  history,
  onGoIngest,
}: CompetitorCompareViewProps) {
  const options = useMemo<SavedReportItem[]>(() => {
    const list: SavedReportItem[] = [...history];
    if (
      currentResult &&
      !list.some((item) => item.id === (currentResult.session_id || 'current'))
    ) {
      list.unshift({
        id: currentResult.session_id || 'current',
        savedAt: new Date().toISOString(),
        productTitle: currentResult.product_title || 'Sản phẩm hiện tại',
        platform: detectPlatform(currentResult.source_url, currentResult.product_title),
        healthScore: computeHealthScore(currentResult).score,
        result: currentResult,
      });
    }
    return list;
  }, [currentResult, history]);

  const [compareMode, setCompareMode] = useState<'market' | 'head2head'>('market');
  const [leftId, setLeftId] = useState<string>(() => currentResult?.session_id || options[0]?.id || '');
  const [rightId, setRightId] = useState<string>(() => options.find(o => o.id !== leftId)?.id ?? '');

  const leftReport = options.find((o) => o.id === leftId) ?? options[0];
  const rightReport = options.find(o => o.id === rightId && o.id !== leftReport?.id)
    ?? options.find(o => o.id !== leftReport?.id) ?? options[0];

  const chartData = useMemo(() => {
    if (!leftReport || !rightReport) return [];
    const catSet = new Set<string>();
    leftReport.result.pain_points.forEach((p) => catSet.add(p.category));
    rightReport.result.pain_points.forEach((p) => catSet.add(p.category));

    const leftMap = new Map(leftReport.result.pain_points.map((p) => [p.category, p.percentage]));
    const rightMap = new Map(rightReport.result.pain_points.map((p) => [p.category, p.percentage]));

    return Array.from(catSet)
      .map((category) => ({
        category,
        shopA: leftMap.get(category) ?? 0,
        shopB: rightMap.get(category) ?? 0,
        advantage: Number(((rightMap.get(category) ?? 0) - (leftMap.get(category) ?? 0)).toFixed(1)),
      }))
      .sort((a, b) => Math.max(b.shopA, b.shopB) - Math.max(a.shopA, a.shopB));
  }, [leftReport, rightReport]);

  if (options.length < 2) {
    return (
      <section className="rounded-xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
        <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-blue-50 text-[var(--color-primary)]">
          <GitCompareArrows className="h-6 w-6" aria-hidden="true" />
        </div>
        <h2 className="text-base font-bold text-slate-900">
          {options.length === 0
            ? 'Cần ít nhất 2 báo cáo sản phẩm để so sánh đối đầu'
            : 'Đã có 1 sản phẩm — hãy quét hoặc nạp thêm sản phẩm đối thủ'}
        </h2>
        <p className="mx-auto mt-1 max-w-lg text-sm text-slate-500">
          Quét sản phẩm của shop bạn và sản phẩm của đối thủ trực tiếp trên Shopee / TikTok Shop bằng Tiện ích trình duyệt (Edge / Chrome) hoặc tải lên file CSV/Excel để hệ thống đối chiếu điểm yếu từng bên.
        </p>
        <button
          type="button"
          onClick={onGoIngest}
          className="mt-4 inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[var(--color-primary)] px-4 py-2 text-sm font-semibold text-white hover:bg-blue-900"
        >
          <UploadCloud className="h-4 w-4" aria-hidden="true" />
          <span>Nạp hoặc quét sản phẩm tiếp theo</span>
        </button>
      </section>
    );
  }

  const leftHealth = computeHealthScore(leftReport.result);
  const rightHealth = computeHealthScore(rightReport.result);
  const healthDelta = leftHealth.score - rightHealth.score;
  const negDelta = Number(
    (leftReport.result.kpis.negative_pct - rightReport.result.kpis.negative_pct).toFixed(1),
  );

  const opportunities = chartData.filter((d) => d.advantage > 2).slice(0, 3);
  const warnings = chartData.filter((d) => d.advantage < -2).slice(0, 3);

  const countLowStars = (res: AnalysisResult) =>
    res.reviews.filter((r) => r.rating !== null && r.rating <= 3).length;
  const starSummaryLabel = (res: AnalysisResult) => {
    const rated = res.reviews.filter((r) => r.rating !== null).map((r) => r.rating as number);
    if (rated.length === 0) return 'chưa rõ số sao';
    const min = Math.min(...rated);
    const max = Math.max(...rated);
    return min === max ? `chỉ ${min}★` : `${min}–${max}★`;
  };
  const leftLowCount = countLowStars(leftReport.result);
  const rightLowCount = countLowStars(rightReport.result);
  const skewedReports = [
    ...(leftLowCount === 0
      ? [{ side: 'SP A', title: leftReport.productTitle, label: starSummaryLabel(leftReport.result) }]
      : []),
    ...(rightLowCount === 0
      ? [{ side: 'SP B', title: rightReport.productTitle, label: starSummaryLabel(rightReport.result) }]
      : []),
  ];

  return (
    <div className="space-y-5">
      {/* Mode Switcher: Multi-Competitor Market Gap vs Head-to-Head A vs B */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3 shadow-xs">
        <div className="inline-flex flex-wrap rounded-lg border border-slate-200 bg-slate-100 p-1 text-xs font-semibold">
          <button
            type="button"
            onClick={() => setCompareMode('market')}
            className={`inline-flex cursor-pointer items-center gap-1.5 rounded-md px-3 py-1.5 transition-colors ${
              compareMode === 'market'
                ? 'bg-white text-[var(--color-primary)] shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Layers className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Soi gộp 3–5 đối thủ (Tử huyệt &amp; Kịch bản Ads)</span>
          </button>
          <button
            type="button"
            onClick={() => setCompareMode('head2head')}
            className={`inline-flex cursor-pointer items-center gap-1.5 rounded-md px-3 py-1.5 transition-colors ${
              compareMode === 'head2head'
                ? 'bg-white text-[var(--color-primary)] shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <GitCompareArrows className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Đối đầu trực tiếp A vs B</span>
          </button>
        </div>
        <p className="text-xs text-slate-500">
          {compareMode === 'market'
            ? 'Gộp nhiều đối thủ cùng ngách để tìm lỗ hổng thị trường, góc ảnh bìa Shopee & hook TikTok.'
            : 'Đặt sản phẩm của bạn cạnh 1 đối thủ cụ thể để so điểm sức khỏe và từng nhóm lỗi.'}
        </p>
      </div>

      {compareMode === 'market' ? (
        <MarketResearchPanel options={options} onGoIngest={onGoIngest} />
      ) : (
      <>
      {/* Selector bar */}
      <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div>
            <label
              htmlFor="compare-left"
              className="mb-1.5 block text-xs font-bold tracking-wide text-[var(--color-primary)] uppercase"
            >
              Sản phẩm A (Shop mình / Đang nghiên cứu)
            </label>
            <select
              id="compare-left"
              value={leftReport.id}
              onChange={(e) => {
                if (e.target.value === rightReport.id) setRightId(leftReport.id);
                setLeftId(e.target.value);
              }}
              className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm font-medium text-slate-900"
            >
              {options.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.productTitle} · {opt.result.kpis.valid_reviews} review ({starSummaryLabel(opt.result)}) · {new Date(opt.savedAt).toLocaleString('vi-VN')}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label
              htmlFor="compare-right"
              className="mb-1.5 block text-xs font-bold tracking-wide text-amber-700 uppercase"
            >
              Sản phẩm B (Đối thủ so sánh)
            </label>
            <select
              id="compare-right"
              value={rightReport.id}
              onChange={(e) => {
                if (e.target.value === leftReport.id) setLeftId(rightReport.id);
                setRightId(e.target.value);
              }}
              className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm font-medium text-slate-900"
            >
              {options.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.productTitle} · {opt.result.kpis.valid_reviews} review ({starSummaryLabel(opt.result)}) · {new Date(opt.savedAt).toLocaleString('vi-VN')}
                </option>
              ))}
            </select>
          </div>
        </div>

        {skewedReports.length > 0 && (
          <div
            role="status"
            className="mt-3.5 flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3 text-xs leading-relaxed text-amber-950"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
            <div className="space-y-1">
              <p className="font-bold">
                Vì sao tỷ lệ lỗi hiển thị 0.0%? Do mẫu đánh giá chưa có bình luận 1–3 sao!
              </p>
              <p>
                {skewedReports
                  .map((item) => `${item.side} ("${item.title.slice(0, 48)}${item.title.length > 48 ? '…' : ''}") hiện đang có 0 đánh giá 1–3 sao (${item.label})`)
                  .join(' · ')}
                . Trên Shopee, tab <strong>&ldquo;Tất cả&rdquo;</strong> luôn xếp đánh giá 5 sao lên đầu nên dù quét hàng trăm review vẫn có thể toàn 5 sao. Hãy quay lại sản phẩm đó, bấm bộ lọc <strong>1 Sao / 2 Sao / 3 Sao</strong> rồi bật Thanh Hút gom thêm để so sánh chính xác điểm yếu thực sự.
              </p>
            </div>
          </div>
        )}
      </section>

      {/* Head-to-head metric cards */}
      <section className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <p className="text-xs font-semibold text-slate-500 uppercase">Điểm sức khỏe đánh giá</p>
          <div className="mt-2 flex items-baseline justify-between gap-2">
            <div>
              <span className="font-mono-num text-2xl font-bold text-[var(--color-primary)]">
                {leftHealth.score}
              </span>
              <span className="mx-2 text-xs text-slate-600">vs</span>
              <span className="font-mono-num text-xl font-bold text-amber-700">
                {rightHealth.score}
              </span>
            </div>
            <span
              className={`font-mono-num inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-xs font-bold ${
                healthDelta >= 0 ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-700'
              }`}
            >
              {healthDelta >= 0 ? (
                <ArrowUpRight className="h-3.5 w-3.5" />
              ) : (
                <ArrowDownRight className="h-3.5 w-3.5" />
              )}
              {healthDelta >= 0 ? `+${healthDelta}` : healthDelta} điểm
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            {healthDelta >= 0
              ? 'Sản phẩm A đang có sức khỏe đánh giá tốt hơn đối thủ B.'
              : 'Đối thủ B đang giữ trải nghiệm khách hàng tốt hơn sản phẩm A.'}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <p className="text-xs font-semibold text-slate-500 uppercase">Tỷ lệ đánh giá tiêu cực</p>
          <div className="mt-2 flex items-baseline justify-between gap-2">
            <div>
              <span className="font-mono-num text-2xl font-bold text-slate-900">
                {leftReport.result.kpis.negative_pct.toFixed(1)}%
              </span>
              <span className="mx-2 text-xs text-slate-600">vs</span>
              <span className="font-mono-num text-xl font-bold text-amber-700">
                {rightReport.result.kpis.negative_pct.toFixed(1)}%
              </span>
            </div>
            <span
              className={`font-mono-num inline-flex items-center rounded-full px-2 py-0.5 text-xs font-bold ${
                negDelta <= 0 ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-700'
              }`}
            >
              {negDelta <= 0 ? `${negDelta}%` : `+${negDelta}%`}
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Tỷ lệ càng thấp càng giảm rủi ro hoàn hàng và tụt điểm shop.
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <p className="text-xs font-semibold text-slate-500 uppercase">Điểm yếu #1 của mỗi bên</p>
          <div className="mt-2 space-y-1.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-[var(--color-primary)]">SP A:</span>
              <span className="truncate font-semibold text-slate-800">
                {leftReport.result.kpis.top_pain_point} ({leftReport.result.kpis.top_pain_point_pct.toFixed(1)}%)
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-amber-700">SP B:</span>
              <span className="truncate font-semibold text-slate-800">
                {rightReport.result.kpis.top_pain_point} ({rightReport.result.kpis.top_pain_point_pct.toFixed(1)}%)
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* Grouped Bar Chart */}
      <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5">
        <div className="mb-4">
          <h3 className="text-sm font-bold text-slate-900">
            Biểu đồ so sánh tỷ lệ phàn nàn theo từng nhóm lỗi (%)
          </h3>
          <p className="text-xs text-slate-500">
            Cột màu cam (Đối thủ B) càng cao hơn cột xanh (Sản phẩm A) → đó là điểm yếu chí mạng của đối thủ bạn có thể khai thác trong quảng cáo và mô tả.
          </p>
        </div>

        <div className="h-72 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chartData} margin={{ top: 8, right: 16, left: 0, bottom: 8 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
              <XAxis dataKey="category" tick={{ fontSize: 12, fill: '#334155' }} />
              <YAxis unit="%" tick={{ fontSize: 12, fill: '#475569' }} />
              <Tooltip
                formatter={(val) => [`${Number(val).toFixed(1)}%`]}
                contentStyle={{ borderRadius: 10, borderColor: '#CBD5E1', fontSize: 12 }}
              />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <Bar dataKey="shopA" name="Sản phẩm A" fill="#1E40AF" radius={[4, 4, 0, 0]} />
              <Bar dataKey="shopB" name="Đối thủ B" fill="#D97706" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </section>

      {/* Strategic Takeaways */}
      <section className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-4">
          <div className="mb-2 flex items-center gap-2 text-emerald-800">
            <Target className="h-4 w-4" aria-hidden="true" />
            <h3 className="text-sm font-bold">Cơ hội đánh thẳng vào điểm yếu đối thủ B</h3>
          </div>
          {opportunities.length === 0 ? (
            <p className="text-xs text-slate-600">
              Chưa phát hiện nhóm lỗi nào đối thủ B cao hơn đáng kể so với sản phẩm A.
            </p>
          ) : (
            <ul className="space-y-2 text-xs text-slate-700">
              {opportunities.map((item) => (
                <li key={item.category} className="rounded-lg border border-emerald-200 bg-white p-2.5">
                  <span className="font-bold text-emerald-800">{item.category}:</span> Đối thủ B bị chê{' '}
                  <span className="font-mono-num font-bold text-red-600">{item.shopB}%</span> trong khi SP A chỉ{' '}
                  <span className="font-mono-num font-bold text-emerald-700">{item.shopA}%</span>. Hãy nhấn mạnh ưu thế này ngay ở 3 dòng đầu mô tả &amp; ảnh bìa.
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="rounded-xl border border-red-200 bg-red-50/40 p-4">
          <div className="mb-2 flex items-center gap-2 text-red-800">
            <GitCompareArrows className="h-4 w-4" aria-hidden="true" />
            <h3 className="text-sm font-bold">Nhóm lỗi SP A đang thua kém đối thủ B</h3>
          </div>
          {warnings.length === 0 ? (
            <p className="text-xs text-slate-600">
              Sản phẩm A không có nhóm lỗi nào tệ hơn rõ rệt so với đối thủ B.
            </p>
          ) : (
            <ul className="space-y-2 text-xs text-slate-700">
              {warnings.map((item) => (
                <li key={item.category} className="rounded-lg border border-red-200 bg-white p-2.5">
                  <span className="font-bold text-red-700">{item.category}:</span> SP A bị phàn nàn{' '}
                  <span className="font-mono-num font-bold text-red-600">{item.shopA}%</span> (cao hơn đối thủ B:{' '}
                  <span className="font-mono-num font-bold">{item.shopB}%</span>). Cần ưu tiên khắc phục trước khi chạy quảng cáo mạnh.
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
      </>
      )}
    </div>
  );
}
