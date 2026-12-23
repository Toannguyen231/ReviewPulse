import { useEffect, useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  CalendarClock,
  CheckCircle2,
  Download,
  History,
  Link2,
  Minus,
  TrendingDown,
  TrendingUp,
  UploadCloud,
} from 'lucide-react';
import type { AnalysisResult } from '../types';
import {
  computeHealthScore,
  detectPlatform,
  groupReportsByProduct,
  type SavedReportItem,
} from '../utils/analytics';
import { useUiFeedback } from './UiFeedback';

interface ProductProgressViewProps {
  currentResult: AnalysisResult | null;
  history: SavedReportItem[];
  initialProductKey?: string | null;
  onOpenReport: (item: SavedReportItem) => void;
  onGoIngest: () => void;
}

function formatScanDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: '2-digit' });
}

function formatScanDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function ProductProgressView({
  currentResult,
  history,
  initialProductKey,
  onOpenReport,
  onGoIngest,
}: ProductProgressViewProps) {
  const { toast } = useUiFeedback();

  const allReports = useMemo<SavedReportItem[]>(() => {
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

  const groups = useMemo(() => groupReportsByProduct(allReports), [allReports]);
  const multiScanGroups = useMemo(() => groups.filter((g) => g.scans.length >= 2), [groups]);

  const [mode, setMode] = useState<'auto' | 'manual'>(() =>
    multiScanGroups.length > 0 ? 'auto' : 'manual',
  );
  const [selectedGroupKey, setSelectedGroupKey] = useState<string>(
    () => initialProductKey || multiScanGroups[0]?.key || '',
  );
  const [beforeId, setBeforeId] = useState<string>('');
  const [afterId, setAfterId] = useState<string>('');

  // Sync if user jumped here from a specific product
  useEffect(() => {
    if (initialProductKey && multiScanGroups.some((g) => g.key === initialProductKey)) {
      setSelectedGroupKey(initialProductKey);
      setMode('auto');
    }
  }, [initialProductKey, multiScanGroups]);

  const activeGroup = useMemo(() => {
    if (multiScanGroups.length === 0) return null;
    return multiScanGroups.find((g) => g.key === selectedGroupKey) ?? multiScanGroups[0];
  }, [multiScanGroups, selectedGroupKey]);

  // Keep beforeId & afterId valid whenever mode / activeGroup / allReports changes
  const chronologicalAll = useMemo(
    () =>
      [...allReports].sort(
        (a, b) => new Date(a.savedAt).getTime() - new Date(b.savedAt).getTime(),
      ),
    [allReports],
  );

  const scanPool = mode === 'auto' && activeGroup ? activeGroup.scans : chronologicalAll;

  useEffect(() => {
    if (scanPool.length < 2) return;
    const validBefore = scanPool.some((s) => s.id === beforeId);
    const validAfter = scanPool.some((s) => s.id === afterId);
    if (!validBefore || !validAfter || beforeId === afterId) {
      setBeforeId(scanPool[0].id);
      setAfterId(scanPool[scanPool.length - 1].id);
    }
  }, [scanPool, beforeId, afterId]);

  const beforeScan = scanPool.find((s) => s.id === beforeId) ?? scanPool[0];
  const afterScan =
    scanPool.find((s) => s.id === afterId && s.id !== beforeScan?.id) ??
    scanPool[scanPool.length - 1];

  const categoryDiffs = useMemo(() => {
    if (!beforeScan || !afterScan) return [];
    const cats = new Set<string>();
    beforeScan.result.pain_points.forEach((p) => cats.add(p.category));
    afterScan.result.pain_points.forEach((p) => cats.add(p.category));
    const bMap = new Map(beforeScan.result.pain_points.map((p) => [p.category, p]));
    const aMap = new Map(afterScan.result.pain_points.map((p) => [p.category, p]));

    return Array.from(cats)
      .map((category) => {
        const bPct = bMap.get(category)?.percentage ?? 0;
        const aPct = aMap.get(category)?.percentage ?? 0;
        const bCount = bMap.get(category)?.count ?? 0;
        const aCount = aMap.get(category)?.count ?? 0;
        const delta = Number((aPct - bPct).toFixed(1));
        return { category, bPct, aPct, bCount, aCount, delta };
      })
      .sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta) || Math.max(b.bPct, b.aPct) - Math.max(a.bPct, a.aPct));
  }, [beforeScan, afterScan]);

  const timelineData = useMemo(() => {
    if (mode !== 'auto' || !activeGroup) return [];
    return activeGroup.scans.map((scan, idx) => ({
      label: `Lần ${idx + 1} (${formatScanDate(scan.savedAt)})`,
      healthScore: scan.healthScore,
      negativePct: Number(scan.result.kpis.negative_pct.toFixed(1)),
      validReviews: scan.result.kpis.valid_reviews,
    }));
  }, [mode, activeGroup]);

  if (allReports.length < 2) {
    return (
      <section className="rounded-xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
        <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-blue-50 text-[var(--color-primary)]">
          <TrendingUp className="h-6 w-6" aria-hidden="true" />
        </div>
        <h2 className="text-base font-bold text-slate-900">
          Cần ít nhất 2 lần quét để đo tiến độ Trước vs Sau
        </h2>
        <p className="mx-auto mt-1.5 max-w-xl text-sm text-slate-500">
          Sau khi bạn sửa mô tả, đổi quy cách đóng gói hoặc siết lại xưởng/kho, hãy quét lại <strong>chính link sản phẩm đó</strong> sau 1–4 tuần. Hệ thống sẽ tự gom các lần quét của cùng sản phẩm để đo rõ từng nhóm lỗi đã giảm bao nhiêu %.
        </p>
        <button
          type="button"
          onClick={onGoIngest}
          className="mt-4 inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[var(--color-primary)] px-4 py-2 text-sm font-semibold text-white hover:bg-blue-900"
        >
          <UploadCloud className="h-4 w-4" aria-hidden="true" />
          <span>Quét / nạp lần tiếp theo</span>
        </button>
      </section>
    );
  }

  const healthDelta = afterScan.healthScore - beforeScan.healthScore;
  const negDelta = Number(
    (afterScan.result.kpis.negative_pct - beforeScan.result.kpis.negative_pct).toFixed(1),
  );
  const sentimentPct = (scan: SavedReportItem, key: 'positive' | 'neutral' | 'negative') =>
    scan.result.sentiments.find((s) => s.key === key)?.percentage ?? 0;
  const posBefore = sentimentPct(beforeScan, 'positive');
  const posAfter = sentimentPct(afterScan, 'positive');
  const posDelta = Number((posAfter - posBefore).toFixed(1));
  const neuBefore = sentimentPct(beforeScan, 'neutral');
  const neuAfter = sentimentPct(afterScan, 'neutral');
  const neuDelta = Number((neuAfter - neuBefore).toFixed(1));
  const spamBefore = beforeScan.result.kpis.spam_filtered_pct;
  const spamAfter = afterScan.result.kpis.spam_filtered_pct;
  const spamDelta = Number((spamAfter - spamBefore).toFixed(1));
  const validDelta =
    afterScan.result.kpis.valid_reviews - beforeScan.result.kpis.valid_reviews;

  const countLowStars = (res: AnalysisResult) =>
    res.reviews.filter((r) => r.rating !== null && r.rating <= 3).length;
  const beforeLowCount = countLowStars(beforeScan.result);
  const afterLowCount = countLowStars(afterScan.result);
  const bothOnlyHighStars = beforeLowCount === 0 && afterLowCount === 0;
  const maxValid = Math.max(beforeScan.result.kpis.valid_reviews, afterScan.result.kpis.valid_reviews);
  const minValid = Math.min(beforeScan.result.kpis.valid_reviews, afterScan.result.kpis.valid_reviews);
  const sampleMismatch = maxValid >= 20 && minValid < maxValid * 0.25;

  const biggestImprovement = [...categoryDiffs]
    .filter((d) => d.delta < 0)
    .sort((a, b) => a.delta - b.delta)[0];
  const biggestRegression = [...categoryDiffs]
    .filter((d) => d.delta > 0)
    .sort((a, b) => b.delta - a.delta)[0];

  const handleDownloadProgressMd = () => {
    const lines = [
      `# Báo Cáo Tiến Độ Trước vs Sau — ${afterScan.productTitle}`,
      '',
      `- **Đợt quét TRƯỚC:** ${beforeScan.productTitle} (${formatScanDateTime(beforeScan.savedAt)}) — ${beforeScan.result.kpis.valid_reviews} review hợp lệ`,
      `- **Đợt quét SAU:** ${afterScan.productTitle} (${formatScanDateTime(afterScan.savedAt)}) — ${afterScan.result.kpis.valid_reviews} review hợp lệ`,
      `- **Điểm sức khỏe đánh giá:** ${beforeScan.healthScore}/100 → ${afterScan.healthScore}/100 (${healthDelta >= 0 ? `+${healthDelta}` : healthDelta} điểm)`,
      `- **Tỷ lệ đánh giá tiêu cực:** ${beforeScan.result.kpis.negative_pct.toFixed(1)}% → ${afterScan.result.kpis.negative_pct.toFixed(1)}% (${negDelta >= 0 ? `+${negDelta}` : negDelta} điểm %)`,
      '',
      '## Biến động theo từng nhóm lỗi',
      '| Nhóm lỗi | Trước (%) | Sau (%) | Chênh lệch |',
      '| --- | ---: | ---: | ---: |',
      ...categoryDiffs.map(
        (d) =>
          `| ${d.category} | ${d.bPct.toFixed(1)}% (${d.bCount}) | ${d.aPct.toFixed(1)}% (${d.aCount}) | ${d.delta > 0 ? `+${d.delta}` : d.delta} điểm % |`,
      ),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'reviewpulse-tien-do-truoc-sau.md';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    toast.success('Đã tải báo cáo tiến độ Trước vs Sau (.md)');
  };

  return (
    <div className="space-y-5">
      {/* Mode selector & tracked products */}
      <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex flex-wrap rounded-lg border border-slate-200 bg-slate-100 p-1 text-xs font-semibold">
            <button
              type="button"
              onClick={() => setMode('auto')}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-md px-3 py-1.5 transition-colors ${
                mode === 'auto'
                  ? 'bg-white text-[var(--color-primary)] shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Tự gom cùng sản phẩm ({multiScanGroups.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setMode('manual')}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-md px-3 py-1.5 transition-colors ${
                mode === 'manual'
                  ? 'bg-white text-[var(--color-primary)] shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <CalendarClock className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Chọn thủ công 2 đợt bất kỳ</span>
            </button>
          </div>

          <button
            type="button"
            onClick={handleDownloadProgressMd}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Xuất báo cáo tiến độ (.md)</span>
          </button>
        </div>

        {/* Auto-grouped product picker */}
        {mode === 'auto' && (
          <div className="mt-4">
            {multiScanGroups.length === 0 ? (
              <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-4 text-xs leading-relaxed text-amber-950">
                <p className="font-bold">
                  Chưa có sản phẩm nào được quét từ 2 lần trở lên cùng 1 link/tên.
                </p>
                <p className="mt-1">
                  Khi bạn quét lại cùng 1 link sản phẩm Shopee/TikTok Shop ở các tuần sau, hệ thống sẽ tự nhận diện và vẽ đường tiến độ tại đây. Hiện bạn có thể bấm nút{' '}
                  <button
                    type="button"
                    onClick={() => setMode('manual')}
                    className="cursor-pointer font-bold text-[var(--color-primary)] underline"
                  >
                    Chọn thủ công 2 đợt bất kỳ
                  </button>{' '}
                  để đối chiếu 2 báo cáo đang có sẵn trong kho.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2 xl:grid-cols-3">
                {multiScanGroups.map((grp) => {
                  const selected = activeGroup?.key === grp.key;
                  return (
                    <button
                      key={grp.key}
                      type="button"
                      onClick={() => setSelectedGroupKey(grp.key)}
                      className={`flex cursor-pointer flex-col items-start rounded-xl border p-3 text-left transition-all ${
                        selected
                          ? 'border-[var(--color-primary)] bg-blue-50/60 ring-1 ring-[var(--color-primary)]/25'
                          : 'border-slate-200 bg-white hover:border-blue-300'
                      }`}
                    >
                      <div className="flex w-full items-center justify-between gap-2">
                        <span className="rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] font-bold text-slate-600">
                          {grp.platform} · {grp.scans.length} đợt quét
                        </span>
                        <span
                          className={`font-mono-num rounded-full px-2 py-0.5 text-[10px] font-bold ${
                            grp.healthDelta > 0
                              ? 'bg-emerald-100 text-emerald-800'
                              : grp.healthDelta < 0
                                ? 'bg-red-100 text-red-700'
                                : 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          {grp.healthDelta > 0 ? `+${grp.healthDelta}` : grp.healthDelta} điểm sức khỏe
                        </span>
                      </div>
                      <p className="mt-1.5 line-clamp-1 text-xs font-bold text-slate-900">
                        {grp.productTitle}
                      </p>
                      <p className="font-mono-num mt-1 text-[11px] text-slate-500">
                        {formatScanDate(grp.scans[0].savedAt)} →{' '}
                        {formatScanDate(grp.scans[grp.scans.length - 1].savedAt)} · Tiêu cực{' '}
                        {grp.negDelta > 0 ? `+${grp.negDelta}` : grp.negDelta} điểm %
                      </p>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Before / After dropdown pickers */}
        {scanPool.length >= 2 && (
          <div className="mt-4 grid grid-cols-1 gap-3 border-t border-slate-100 pt-4 md:grid-cols-2">
            <div>
              <label
                htmlFor="progress-before"
                className="mb-1 block text-xs font-bold tracking-wide text-slate-600 uppercase"
              >
                Đợt quét TRƯỚC (Mốc cũ)
              </label>
              <select
                id="progress-before"
                value={beforeScan.id}
                onChange={(e) => {
                  if (e.target.value === afterScan.id) setAfterId(beforeScan.id);
                  setBeforeId(e.target.value);
                }}
                className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-900 sm:text-sm"
              >
                {scanPool.map((opt, idx) => (
                  <option key={opt.id} value={opt.id}>
                    Lần {idx + 1} · {formatScanDateTime(opt.savedAt)} · {opt.productTitle.slice(0, 42)} ({opt.healthScore}/100)
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label
                htmlFor="progress-after"
                className="mb-1 block text-xs font-bold tracking-wide text-[var(--color-primary)] uppercase"
              >
                Đợt quét SAU (Sau khi tối ưu)
              </label>
              <select
                id="progress-after"
                value={afterScan.id}
                onChange={(e) => {
                  if (e.target.value === beforeScan.id) setBeforeId(afterScan.id);
                  setAfterId(e.target.value);
                }}
                className="w-full rounded-lg border border-blue-300 bg-blue-50/40 px-3 py-2 text-xs font-medium text-slate-900 sm:text-sm"
              >
                {scanPool.map((opt, idx) => (
                  <option key={opt.id} value={opt.id}>
                    Lần {idx + 1} · {formatScanDateTime(opt.savedAt)} · {opt.productTitle.slice(0, 42)} ({opt.healthScore}/100)
                  </option>
                ))}
              </select>
            </div>
          </div>
        )}
      </section>

      {/* DATA QUALITY WARNINGS (all 5-star or huge sample mismatch) */}
      {(bothOnlyHighStars || sampleMismatch) && (
        <section
          role="status"
          className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs leading-relaxed text-amber-950"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
          <div className="space-y-1">
            {bothOnlyHighStars && (
              <p>
                <strong>Vì sao Điểm sức khỏe (99 → 99) và Tiêu cực (0.0% → 0.0%) không chênh lệch?</strong>{' '}
                Cả 2 đợt quét đều chỉ chứa đánh giá <strong>5 sao</strong> (0 đánh giá 1–3 sao và 0 nhóm lỗi phàn nàn). Trên Shopee, tab mặc định luôn hiện 5 sao trước — hãy bấm lọc <strong>1 Sao / 2 Sao / 3 Sao</strong> khi quét lại để đo được mức giảm lỗi thật.
              </p>
            )}
            {sampleMismatch && (
              <p>
                <strong>Cảnh báo lệch cỡ mẫu lớn:</strong> Đợt trước có{' '}
                <strong className="font-mono-num">{beforeScan.result.kpis.valid_reviews}</strong> review hợp lệ trong khi đợt sau có{' '}
                <strong className="font-mono-num">{afterScan.result.kpis.valid_reviews}</strong> review hợp lệ — nên quét cỡ mẫu tương đương nhau để so sánh công bằng hơn.
              </p>
            )}
          </div>
        </section>
      )}

      {/* DELTA KPI CARDS */}
      <section className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <p className="text-[11px] font-bold tracking-wide text-slate-500 uppercase">
            Điểm sức khỏe đánh giá
          </p>
          <div className="mt-2 flex items-baseline justify-between gap-2">
            <div className="font-mono-num flex items-baseline gap-2">
              <span className="text-lg font-semibold text-slate-500">{beforeScan.healthScore}</span>
              <span className="text-xs text-slate-400">→</span>
              <span className="text-2xl font-extrabold text-slate-900">{afterScan.healthScore}</span>
            </div>
            <span
              className={`font-mono-num inline-flex items-center gap-0.5 rounded-full px-2.5 py-0.5 text-xs font-bold ${
                healthDelta > 0
                  ? 'bg-emerald-100 text-emerald-800'
                  : healthDelta < 0
                    ? 'bg-red-100 text-red-700'
                    : 'bg-slate-100 text-slate-600'
              }`}
            >
              {healthDelta > 0 ? (
                <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
              ) : healthDelta < 0 ? (
                <ArrowDownRight className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <Minus className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              {healthDelta > 0 ? `+${healthDelta}` : healthDelta} điểm
            </span>
          </div>
          <p className="mt-1.5 text-xs text-slate-500">
            {healthDelta > 0
              ? 'Trải nghiệm khách hàng đã cải thiện rõ sau đợt điều chỉnh.'
              : healthDelta < 0
                ? 'Điểm sức khỏe giảm — cần xem ngay nhóm lỗi nào vừa tăng bên dưới.'
                : 'Điểm sức khỏe giữ nguyên giữa 2 đợt quét.'}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <p className="text-[11px] font-bold tracking-wide text-slate-500 uppercase">
            Tỷ lệ đánh giá tiêu cực
          </p>
          <div className="mt-2 flex items-baseline justify-between gap-2">
            <div className="font-mono-num flex items-baseline gap-2">
              <span className="text-lg font-semibold text-slate-500">
                {beforeScan.result.kpis.negative_pct.toFixed(1)}%
              </span>
              <span className="text-xs text-slate-400">→</span>
              <span className="text-2xl font-extrabold text-slate-900">
                {afterScan.result.kpis.negative_pct.toFixed(1)}%
              </span>
            </div>
            <span
              className={`font-mono-num inline-flex items-center gap-0.5 rounded-full px-2.5 py-0.5 text-xs font-bold ${
                negDelta < 0
                  ? 'bg-emerald-100 text-emerald-800'
                  : negDelta > 0
                    ? 'bg-red-100 text-red-700'
                    : 'bg-slate-100 text-slate-600'
              }`}
            >
              {negDelta < 0 ? (
                <TrendingDown className="h-3.5 w-3.5" aria-hidden="true" />
              ) : negDelta > 0 ? (
                <TrendingUp className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <Minus className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              {negDelta > 0 ? `+${negDelta}` : negDelta} điểm %
            </span>
          </div>
          <p className="mt-1.5 text-xs text-slate-500">
            Đánh giá 1–3★: trước {beforeLowCount} · sau {afterLowCount}.
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <p className="text-[11px] font-bold tracking-wide text-slate-500 uppercase">
            Tích cực &amp; Cỡ mẫu quét
          </p>
          <div className="mt-2 flex items-baseline justify-between gap-2">
            <div className="font-mono-num flex items-baseline gap-2">
              <span className="text-lg font-semibold text-slate-500">{posBefore.toFixed(1)}%</span>
              <span className="text-xs text-slate-400">→</span>
              <span className="text-2xl font-extrabold text-emerald-700">{posAfter.toFixed(1)}%</span>
            </div>
            <span
              className={`font-mono-num inline-flex rounded-full px-2 py-0.5 text-xs font-bold ${
                posDelta > 0
                  ? 'bg-emerald-100 text-emerald-800'
                  : posDelta < 0
                    ? 'bg-amber-100 text-amber-900'
                    : 'bg-slate-100 text-slate-600'
              }`}
            >
              {posDelta > 0 ? `+${posDelta}` : posDelta}đ%
            </span>
          </div>
          <p className="font-mono-num mt-1.5 text-xs text-slate-500">
            Hợp lệ: {beforeScan.result.kpis.valid_reviews} → {afterScan.result.kpis.valid_reviews} ({validDelta > 0 ? `+${validDelta}` : validDelta}) · Trung tính: {neuBefore.toFixed(1)}% → {neuAfter.toFixed(1)}% ({neuDelta > 0 ? `+${neuDelta}` : neuDelta}đ%) · Rác: {spamBefore.toFixed(1)}% → {spamAfter.toFixed(1)}% ({spamDelta > 0 ? `+${spamDelta}` : spamDelta}đ%)
          </p>
        </div>

        <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-4 shadow-xs">
          <p className="flex items-center gap-1.5 text-[11px] font-bold tracking-wide text-emerald-900 uppercase">
            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{biggestImprovement ? 'Nhóm lỗi giảm mạnh nhất' : 'Biến động đáng chú ý'}</span>
          </p>
          {biggestImprovement ? (
            <>
              <p className="mt-1.5 truncate text-base font-extrabold text-slate-900">
                {biggestImprovement.category}
              </p>
              <p className="font-mono-num mt-1 text-xs font-bold text-emerald-800">
                {biggestImprovement.bPct.toFixed(1)}% → {biggestImprovement.aPct.toFixed(1)}% (giảm{' '}
                {Math.abs(biggestImprovement.delta).toFixed(1)} điểm %)
              </p>
            </>
          ) : biggestRegression ? (
            <>
              <p className="mt-1.5 truncate text-base font-extrabold text-red-800">
                {biggestRegression.category}
              </p>
              <p className="font-mono-num mt-1 text-xs font-bold text-red-700">
                {biggestRegression.bPct.toFixed(1)}% → {biggestRegression.aPct.toFixed(1)}% (tăng +
                {biggestRegression.delta.toFixed(1)} điểm %)
              </p>
            </>
          ) : (
            <p className="mt-2 text-xs text-slate-600">
              {bothOnlyHighStars
                ? 'Chưa ghi nhận nhóm lỗi nào ở cả 2 đợt (toàn bộ là đánh giá 5 sao).'
                : 'Chưa có chênh lệch đáng kể giữa 2 đợt quét.'}
            </p>
          )}
        </div>
      </section>

      {/* MULTI-SCAN TIMELINE LINE CHART (when auto-grouped with >= 2 scans) */}
      {timelineData.length >= 2 && (
        <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5">
          <div className="mb-3">
            <h3 className="text-sm font-bold text-slate-900">
              Đường tiến độ sức khỏe đánh giá qua {timelineData.length} lần quét
            </h3>
            <p className="text-xs text-slate-500">
              Đường xanh (Điểm sức khỏe) đi lên và đường đỏ (Tỷ lệ tiêu cực %) đi xuống chứng tỏ các điều chỉnh của shop đang phát huy tác dụng thật.
            </p>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={timelineData} margin={{ top: 10, right: 16, left: 0, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#475569' }} />
                <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: '#475569' }} />
                <Tooltip
                  contentStyle={{
                    borderRadius: '10px',
                    borderColor: '#cbd5e1',
                    fontSize: '12px',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Line
                  type="monotone"
                  dataKey="healthScore"
                  name="Điểm sức khỏe (/100)"
                  stroke="#1e40af"
                  strokeWidth={2.5}
                  dot={{ r: 4 }}
                  activeDot={{ r: 6 }}
                />
                <Line
                  type="monotone"
                  dataKey="negativePct"
                  name="Tỷ lệ tiêu cực (%)"
                  stroke="#dc2626"
                  strokeWidth={2.5}
                  dot={{ r: 4 }}
                  activeDot={{ r: 6 }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </section>
      )}

      {/* BEFORE VS AFTER CATEGORY CHART + DIFF TABLE */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5 lg:col-span-6">
          <h3 className="text-sm font-bold text-slate-900">
            So sánh tỷ lệ lỗi Trước vs Sau theo từng nhóm (%)
          </h3>
          <p className="mt-0.5 text-xs text-slate-500">
            Cột xanh thấp hơn cột xám cho thấy lỗi đó đã giảm sau khi shop điều chỉnh.
          </p>
          <div className="mt-3 h-72 w-full">
            {categoryDiffs.length === 0 ? (
              <div className="flex h-full items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50/70 px-4 text-center text-xs text-slate-500">
                Cả 2 đợt quét đều không ghi nhận nhóm lỗi phàn nàn nào (ví dụ mẫu chỉ chứa đánh giá 5 sao). Hãy quét thêm tab 1–3 sao để so sánh mức giảm lỗi.
              </div>
            ) : (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={categoryDiffs} layout="vertical" margin={{ top: 4, right: 16, left: 10, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis type="number" unit="%" tick={{ fontSize: 11, fill: '#475569' }} />
                <YAxis
                  type="category"
                  dataKey="category"
                  width={135}
                  tick={{ fontSize: 11, fill: '#334155' }}
                />
                <Tooltip
                  formatter={(v: number) => `${v.toFixed(1)}%`}
                  contentStyle={{ borderRadius: '10px', borderColor: '#cbd5e1', fontSize: '12px' }}
                />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Bar dataKey="bPct" name="Trước (%)" fill="#94a3b8" radius={[0, 4, 4, 0]} />
                <Bar dataKey="aPct" name="Sau (%)" fill="#1e40af" radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
            )}
          </div>
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5 lg:col-span-6">
          <h3 className="text-sm font-bold text-slate-900">
            Bảng chi tiết biến động từng nhóm lỗi
          </h3>
          <p className="mt-0.5 text-xs text-slate-500">
            Số liệu tính chính xác theo tỷ lệ % trên tổng đánh giá hợp lệ của mỗi đợt.
          </p>
          <div className="mt-3 overflow-x-auto">
            {categoryDiffs.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 px-4 py-10 text-center text-xs text-slate-500">
                Chưa có nhóm lỗi để đối chiếu giữa 2 đợt này. Bạn có thể chuyển sang chế độ{' '}
                <strong>Chọn thủ công 2 đợt bất kỳ</strong> để đối chiếu với các báo cáo có đánh giá 1–3 sao.
              </div>
            ) : (
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold text-slate-600 uppercase">
                  <th className="px-2.5 py-2">Nhóm lỗi</th>
                  <th className="px-2.5 py-2 text-right">Trước</th>
                  <th className="px-2.5 py-2 text-right">Sau</th>
                  <th className="px-2.5 py-2 text-right">Chênh lệch</th>
                  <th className="px-2.5 py-2 text-right">Trạng thái</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {categoryDiffs.map((row) => {
                  const status =
                    row.delta <= -5
                      ? { label: 'Giảm lỗi mạnh', cls: 'bg-emerald-100 text-emerald-800' }
                      : row.delta < 0
                        ? { label: 'Đã cải thiện', cls: 'bg-emerald-50 text-emerald-700' }
                        : row.delta >= 5
                          ? { label: 'Tăng lỗi mạnh', cls: 'bg-red-100 text-red-700' }
                          : row.delta > 0
                            ? { label: 'Tăng nhẹ', cls: 'bg-amber-100 text-amber-900' }
                            : { label: 'Ổn định', cls: 'bg-slate-100 text-slate-600' };
                  return (
                    <tr key={row.category}>
                      <td className="px-2.5 py-2.5 font-semibold text-slate-900">{row.category}</td>
                      <td className="font-mono-num px-2.5 py-2.5 text-right text-slate-600">
                        {row.bPct.toFixed(1)}%
                      </td>
                      <td className="font-mono-num px-2.5 py-2.5 text-right font-bold text-slate-900">
                        {row.aPct.toFixed(1)}%
                      </td>
                      <td
                        className={`font-mono-num px-2.5 py-2.5 text-right font-bold ${
                          row.delta < 0
                            ? 'text-emerald-700'
                            : row.delta > 0
                              ? 'text-red-600'
                              : 'text-slate-500'
                        }`}
                      >
                        {row.delta > 0 ? `+${row.delta}` : row.delta} điểm %
                      </td>
                      <td className="px-2.5 py-2.5 text-right">
                        <span className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-bold ${status.cls}`}>
                          {status.label}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            )}
          </div>
        </section>
      </div>

      {/* Scan Timeline List */}
      {mode === 'auto' && activeGroup && (
        <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5">
          <h3 className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
            <History className="h-4 w-4 text-[var(--color-primary)]" aria-hidden="true" />
            <span>Các mốc quét của sản phẩm này ({activeGroup.scans.length} lần)</span>
          </h3>
          <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {activeGroup.scans.map((scan, idx) => (
              <div
                key={scan.id}
                className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50/70 p-3 text-xs"
              >
                <div className="min-w-0">
                  <p className="font-bold text-slate-900">
                    Lần {idx + 1} · {formatScanDateTime(scan.savedAt)}
                  </p>
                  <p className="font-mono-num mt-0.5 text-[11px] text-slate-600">
                    {scan.healthScore}/100 · {scan.result.kpis.negative_pct.toFixed(1)}% tiêu cực ·{' '}
                    {scan.result.kpis.valid_reviews} review
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onOpenReport(scan)}
                  className="shrink-0 cursor-pointer rounded-md border border-blue-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-[var(--color-primary)] hover:bg-blue-50"
                >
                  Mở
                </button>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
