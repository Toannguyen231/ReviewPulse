import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpDown,
  ArrowUpRight,
  GitCompareArrows,
  History,
  Search,
  Tag,
  Trash2,
  TrendingUp,
  UploadCloud,
} from 'lucide-react';
import type { SkuTag } from '../types';
import { canonicalProductKey, type SavedReportItem } from '../utils/analytics';

interface HistoryViewProps {
  history: SavedReportItem[];
  activeSessionId?: string;
  onOpenReport: (item: SavedReportItem) => void;
  onCompareReport: (item: SavedReportItem) => void;
  onTrackProgress?: (productKey: string) => void;
  onChangeTag?: (id: string, tag: SkuTag) => void;
  onDeleteReport: (id: string) => void;
  onGoIngest: () => void;
}

type RiskLevel = 'red' | 'yellow' | 'green';
type SortMode = 'newest' | 'risk_first' | 'neg_desc';

const SKU_TAG_META: Record<SkuTag, { label: string; cls: string }> = {
  '': { label: 'Chưa gắn nhãn', cls: 'border-slate-200 bg-slate-50 text-slate-500' },
  own_shop: { label: 'Shop mình', cls: 'border-blue-200 bg-blue-50 text-[var(--color-primary)] font-semibold' },
  competitor: { label: 'Đối thủ', cls: 'border-amber-200 bg-amber-50 text-amber-900 font-semibold' },
  research: { label: 'Nghiên cứu nhập hàng', cls: 'border-violet-200 bg-violet-50 text-violet-800 font-semibold' },
};

function riskOf(item: SavedReportItem): RiskLevel {
  if (item.healthScore < 55 || item.result.kpis.negative_pct >= 30) return 'red';
  if (item.healthScore < 75 || item.result.kpis.negative_pct >= 15) return 'yellow';
  return 'green';
}

export function HistoryView({
  history,
  activeSessionId,
  onOpenReport,
  onCompareReport,
  onTrackProgress,
  onChangeTag,
  onDeleteReport,
  onGoIngest,
}: HistoryViewProps) {
  const [query, setQuery] = useState('');
  const [platformFilter, setPlatformFilter] = useState<string>('all');
  const [tagFilter, setTagFilter] = useState<'all' | SkuTag>('all');
  const [riskFilter, setRiskFilter] = useState<'all' | RiskLevel>('all');
  const [sortMode, setSortMode] = useState<SortMode>('newest');

  const scanCountsByKey = useMemo(() => {
    const counts = new Map<string, number>();
    history.forEach((item) => {
      const { key } = canonicalProductKey(item.result.source_url, item.productTitle);
      counts.set(key, (counts.get(key) ?? 0) + 1);
    });
    return counts;
  }, [history]);

  const riskCounts = useMemo(() => {
    const counts = { red: 0, yellow: 0, green: 0 };
    history.forEach((item) => {
      counts[riskOf(item)] += 1;
    });
    return counts;
  }, [history]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = history.filter((item) => {
      if (platformFilter !== 'all' && item.platform !== platformFilter) return false;
      if (tagFilter !== 'all' && (item.result.sku_tag ?? '') !== tagFilter) return false;
      if (riskFilter !== 'all' && riskOf(item) !== riskFilter) return false;
      if (q && !item.productTitle.toLowerCase().includes(q)) return false;
      return true;
    });

    const sorted = [...list];
    if (sortMode === 'risk_first') {
      sorted.sort(
        (a, b) =>
          a.healthScore - b.healthScore ||
          b.result.kpis.negative_pct - a.result.kpis.negative_pct,
      );
    } else if (sortMode === 'neg_desc') {
      sorted.sort(
        (a, b) =>
          b.result.kpis.negative_pct - a.result.kpis.negative_pct ||
          a.healthScore - b.healthScore,
      );
    } else {
      sorted.sort((a, b) => new Date(b.savedAt).getTime() - new Date(a.savedAt).getTime());
    }
    return sorted;
  }, [history, query, platformFilter, tagFilter, riskFilter, sortMode]);

  if (history.length === 0) {
    return (
      <section className="rounded-xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
        <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-blue-50 text-[var(--color-primary)]">
          <History className="h-6 w-6" aria-hidden="true" />
        </div>
        <h2 className="text-base font-bold text-slate-900">Kho báo cáo SKU đang trống</h2>
        <p className="mx-auto mt-1 max-w-lg text-sm text-slate-500">
          Mỗi lần bạn phân tích file CSV/Excel hoặc quét sản phẩm từ Tiện ích trình duyệt (Edge / Chrome), báo cáo sẽ tự động được lưu tại đây để theo dõi rủi ro, gắn nhãn SKU hoặc so sánh đối thủ.
        </p>
        <button
          type="button"
          onClick={onGoIngest}
          className="mt-4 inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[var(--color-primary)] px-4 py-2 text-sm font-semibold text-white hover:bg-blue-900"
        >
          <UploadCloud className="h-4 w-4" aria-hidden="true" />
          <span>Phân tích sản phẩm đầu tiên</span>
        </button>
      </section>
    );
  }

  return (
    <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5">
      {/* Header + Quick Risk Sort */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-bold text-slate-900 sm:text-base">
            Bảng theo dõi SKU &amp; Kho báo cáo ({filtered.length}/{history.length})
          </h2>
          <p className="text-xs text-slate-500">
            Gắn nhãn từng SKU (Shop mình / Đối thủ / Nghiên cứu nhập hàng), lọc nhanh theo mức rủi ro và đẩy SKU nguy hiểm lên đầu.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setSortMode((prev) => (prev === 'risk_first' ? 'newest' : 'risk_first'))}
          className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold transition-colors ${
            sortMode === 'risk_first'
              ? 'border-red-300 bg-red-600 text-white shadow-xs hover:bg-red-700'
              : 'border-red-200 bg-red-50 text-red-800 hover:bg-red-100'
          }`}
        >
          <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
          <span>
            {sortMode === 'risk_first'
              ? 'Đang xếp SKU nguy hiểm nhất lên đầu'
              : 'Xếp SKU nguy hiểm nhất lên đầu'}
          </span>
        </button>
      </div>

      {/* Risk Level Filter Strip (Đỏ / Vàng / Xanh) */}
      <div className="flex flex-wrap items-center gap-2 border-y border-slate-100 py-3">
        <span className="text-[11px] font-bold tracking-wide text-slate-500 uppercase">
          Mức rủi ro:
        </span>
        <button
          type="button"
          onClick={() => setRiskFilter('all')}
          className={`cursor-pointer rounded-full border px-2.5 py-1 text-xs font-semibold transition-colors ${
            riskFilter === 'all'
              ? 'border-slate-900 bg-slate-900 text-white'
              : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
          }`}
        >
          Tất cả ({history.length})
        </button>
        <button
          type="button"
          onClick={() => setRiskFilter(riskFilter === 'red' ? 'all' : 'red')}
          className={`cursor-pointer rounded-full border px-2.5 py-1 text-xs font-semibold transition-colors ${
            riskFilter === 'red'
              ? 'border-red-600 bg-red-600 text-white'
              : 'border-red-200 bg-red-50 text-red-800 hover:bg-red-100'
          }`}
        >
          Đỏ · Nguy hiểm ({riskCounts.red})
        </button>
        <button
          type="button"
          onClick={() => setRiskFilter(riskFilter === 'yellow' ? 'all' : 'yellow')}
          className={`cursor-pointer rounded-full border px-2.5 py-1 text-xs font-semibold transition-colors ${
            riskFilter === 'yellow'
              ? 'border-amber-600 bg-amber-600 text-white'
              : 'border-amber-200 bg-amber-50 text-amber-900 hover:bg-amber-100'
          }`}
        >
          Vàng · Cảnh báo ({riskCounts.yellow})
        </button>
        <button
          type="button"
          onClick={() => setRiskFilter(riskFilter === 'green' ? 'all' : 'green')}
          className={`cursor-pointer rounded-full border px-2.5 py-1 text-xs font-semibold transition-colors ${
            riskFilter === 'green'
              ? 'border-emerald-600 bg-emerald-600 text-white'
              : 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
          }`}
        >
          Xanh · An toàn ({riskCounts.green})
        </button>
      </div>

      {/* Search + Tag Filter + Platform + Sort Controls */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[200px] flex-1">
          <Search
            className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
            aria-hidden="true"
          />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Tìm tên sản phẩm / SKU..."
            aria-label="Tìm báo cáo theo tên sản phẩm"
            className="w-full rounded-lg border border-slate-200 bg-slate-50 py-1.5 pr-3 pl-8 text-xs text-slate-800 placeholder:text-slate-500 focus:border-blue-400 focus:bg-white"
          />
        </div>

        <div className="inline-flex items-center gap-1.5">
          <Tag className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
          <select
            value={tagFilter}
            onChange={(e) => setTagFilter(e.target.value as 'all' | SkuTag)}
            aria-label="Lọc theo nhãn SKU"
            className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700"
          >
            <option value="all">Tất cả nhãn</option>
            <option value="own_shop">Shop mình</option>
            <option value="competitor">Đối thủ</option>
            <option value="research">Nghiên cứu nhập hàng</option>
            <option value="">Chưa gắn nhãn</option>
          </select>
        </div>

        <select
          value={platformFilter}
          onChange={(e) => setPlatformFilter(e.target.value)}
          aria-label="Lọc theo sàn"
          className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700"
        >
          <option value="all">Tất cả sàn</option>
          <option value="Shopee">Shopee</option>
          <option value="TikTok Shop">TikTok Shop</option>
          <option value="Lazada">Lazada</option>
          <option value="Tiki">Tiki</option>
          <option value="Đa sàn">Đa sàn</option>
        </select>

        <div className="inline-flex items-center gap-1.5">
          <ArrowUpDown className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
          <select
            value={sortMode}
            onChange={(e) => setSortMode(e.target.value as SortMode)}
            aria-label="Sắp xếp danh sách SKU"
            className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700"
          >
            <option value="newest">Mới nhất</option>
            <option value="risk_first">Nguy hiểm nhất (điểm thấp trước)</option>
            <option value="neg_desc">Tỷ lệ tiêu cực cao nhất</option>
          </select>
        </div>
      </div>

      {/* SKU Tracking Table */}
      <div className="overflow-x-auto">
        <table className="w-full min-w-[740px] border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold text-slate-600 uppercase">
              <th className="px-2.5 py-2.5">Sản phẩm / Nguồn</th>
              <th className="px-2.5 py-2.5">Nhãn</th>
              <th className="px-2.5 py-2.5">Sàn</th>
              <th className="px-2.5 py-2.5 text-right">Hợp lệ</th>
              <th className="px-2.5 py-2.5 text-right">Tiêu cực</th>
              <th className="px-2.5 py-2.5 text-right">Rủi ro</th>
              <th className="px-2.5 py-2.5">Lỗi #1</th>
              <th className="px-2.5 py-2.5 text-right">Thao tác</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={8} className="px-4 py-8 text-center text-xs text-slate-600">
                  Không có báo cáo nào khớp bộ lọc hiện tại.{' '}
                  <button
                    type="button"
                    onClick={() => {
                      setQuery('');
                      setPlatformFilter('all');
                      setTagFilter('all');
                      setRiskFilter('all');
                    }}
                    className="cursor-pointer font-semibold text-[var(--color-primary)] underline"
                  >
                    Đặt lại bộ lọc
                  </button>
                </td>
              </tr>
            ) : (
              filtered.map((item) => {
                const isCurrent = item.id === activeSessionId;
                const { key: productKey } = canonicalProductKey(item.result.source_url, item.productTitle);
                const repeatCount = scanCountsByKey.get(productKey) ?? 1;
                const currentTag: SkuTag = item.result.sku_tag ?? '';
                const risk = riskOf(item);
                const dateStr = new Date(item.savedAt).toLocaleString('vi-VN', {
                  day: '2-digit',
                  month: '2-digit',
                  hour: '2-digit',
                  minute: '2-digit',
                });
                return (
                  <tr
                    key={item.id}
                    className={`transition-colors hover:bg-blue-50/30 ${
                      isCurrent ? 'bg-blue-50/40' : ''
                    }`}
                  >
                    <td className="max-w-[210px] px-2.5 py-2.5">
                      <p title={item.productTitle} className="truncate font-semibold text-slate-900">
                        {item.productTitle}
                      </p>
                      <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                        <p className="font-mono-num text-[11px] text-slate-500">Lưu lúc {dateStr}</p>
                        {repeatCount >= 2 && onTrackProgress && (
                          <button
                            type="button"
                            onClick={() => onTrackProgress(productKey)}
                            className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-800 hover:bg-emerald-100"
                          >
                            <TrendingUp className="h-2.5 w-2.5" aria-hidden="true" />
                            <span>{repeatCount} đợt · Trước vs Sau</span>
                          </button>
                        )}
                      </div>
                    </td>
                    <td className="px-2.5 py-2.5">
                      {onChangeTag ? (
                        <select
                          aria-label={`Gắn nhãn cho ${item.productTitle}`}
                          value={currentTag}
                          onChange={(e) => onChangeTag(item.id, e.target.value as SkuTag)}
                          className={`cursor-pointer rounded-md border px-2 py-1 text-[11px] transition-colors ${SKU_TAG_META[currentTag].cls}`}
                        >
                          <option value="">Chưa gắn nhãn</option>
                          <option value="own_shop">Shop mình</option>
                          <option value="competitor">Đối thủ</option>
                          <option value="research">Nghiên cứu nhập hàng</option>
                        </select>
                      ) : (
                        <span
                          className={`inline-flex rounded-md border px-2 py-0.5 text-[11px] ${SKU_TAG_META[currentTag].cls}`}
                        >
                          {SKU_TAG_META[currentTag].label}
                        </span>
                      )}
                    </td>
                    <td className="px-2.5 py-2.5">
                      <span className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
                        {item.platform}
                      </span>
                    </td>
                    <td className="font-mono-num px-2.5 py-2.5 text-right font-semibold text-slate-800">
                      {item.result.kpis.valid_reviews}
                      <span className="font-normal text-slate-500">
                        /{item.result.kpis.total_reviews}
                      </span>
                    </td>
                    <td className="font-mono-num px-2.5 py-2.5 text-right font-semibold text-red-600">
                      {item.result.kpis.negative_pct.toFixed(1)}%
                    </td>
                    <td className="font-mono-num px-2.5 py-2.5 text-right">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold ${
                          risk === 'green'
                            ? 'bg-emerald-50 text-emerald-700'
                            : risk === 'yellow'
                              ? 'bg-amber-50 text-amber-800'
                              : 'bg-red-100 text-red-700'
                        }`}
                      >
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${
                            risk === 'green'
                              ? 'bg-emerald-500'
                              : risk === 'yellow'
                                ? 'bg-amber-500'
                                : 'bg-red-600'
                          }`}
                          aria-hidden="true"
                        />
                        {item.healthScore}/100
                      </span>
                    </td>
                    <td
                      title={item.result.kpis.top_pain_point}
                      className="max-w-[140px] truncate px-2.5 py-2.5 text-slate-700"
                    >
                      {item.result.kpis.top_pain_point}
                    </td>
                    <td className="px-2.5 py-2.5 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onOpenReport(item)}
                          className="inline-flex cursor-pointer items-center gap-0.5 rounded-md border border-blue-200 bg-blue-50 px-2 py-1 text-[11px] font-semibold text-[var(--color-primary)] hover:bg-blue-100"
                        >
                          <span>Mở</span>
                          <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onCompareReport(item)}
                          title="Đưa vào so sánh đối thủ"
                          aria-label={`So sánh ${item.productTitle}`}
                          className="inline-flex cursor-pointer items-center rounded-md border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-50 hover:text-[var(--color-primary)]"
                        >
                          <GitCompareArrows className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteReport(item.id)}
                          title="Xóa khỏi lịch sử"
                          aria-label={`Xóa báo cáo ${item.productTitle}`}
                          className="inline-flex cursor-pointer items-center rounded-md border border-slate-200 bg-white p-1.5 text-slate-500 hover:border-red-200 hover:bg-red-50 hover:text-red-600"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
