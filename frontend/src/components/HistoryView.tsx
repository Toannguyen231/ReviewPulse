import { useMemo, useState } from 'react';
import {
  ArrowUpRight,
  GitCompareArrows,
  History,
  Search,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import type { SavedReportItem } from '../utils/analytics';

interface HistoryViewProps {
  history: SavedReportItem[];
  activeSessionId?: string;
  onOpenReport: (item: SavedReportItem) => void;
  onCompareReport: (item: SavedReportItem) => void;
  onDeleteReport: (id: string) => void;
  onGoIngest: () => void;
}

export function HistoryView({
  history,
  activeSessionId,
  onOpenReport,
  onCompareReport,
  onDeleteReport,
  onGoIngest,
}: HistoryViewProps) {
  const [query, setQuery] = useState('');
  const [platformFilter, setPlatformFilter] = useState<string>('all');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return history.filter((item) => {
      if (platformFilter !== 'all' && item.platform !== platformFilter) return false;
      if (q && !item.productTitle.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [history, query, platformFilter]);

  if (history.length === 0) {
    return (
      <section className="rounded-xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
        <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-blue-50 text-[var(--color-primary)]">
          <History className="h-6 w-6" aria-hidden="true" />
        </div>
        <h2 className="text-base font-bold text-slate-900">Kho báo cáo đang trống</h2>
        <p className="mx-auto mt-1 max-w-lg text-sm text-slate-500">
          Mỗi lần bạn phân tích file CSV/Excel hoặc quét sản phẩm từ Tiện ích trình duyệt (Edge / Chrome), báo cáo sẽ tự động được lưu tại đây để mở lại hoặc so sánh đối thủ.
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
    <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-bold text-slate-900">
            Danh sách báo cáo đã phân tích ({filtered.length}/{history.length})
          </h2>
          <p className="text-xs text-slate-500">
            Chọn một báo cáo để mở lại Dashboard hoặc đưa vào So sánh đối thủ.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search
              className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Tìm tên sản phẩm..."
              aria-label="Tìm báo cáo theo tên sản phẩm"
              className="rounded-lg border border-slate-200 bg-slate-50 py-1.5 pr-3 pl-8 text-xs text-slate-800 placeholder:text-slate-500 focus:border-blue-400 focus:bg-white"
            />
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
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[680px] border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold text-slate-600 uppercase">
              <th className="px-3 py-2.5">Sản phẩm / Nguồn</th>
              <th className="px-3 py-2.5">Sàn</th>
              <th className="px-3 py-2.5 text-right">Đánh giá hợp lệ</th>
              <th className="px-3 py-2.5 text-right">Tiêu cực</th>
              <th className="px-3 py-2.5 text-right">Điểm sức khỏe</th>
              <th className="px-3 py-2.5">Lỗi #1</th>
              <th className="px-3 py-2.5 text-right">Thao tác</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-4 py-8 text-center text-xs text-slate-600">
                  Không có báo cáo nào khớp bộ lọc hiện tại.{' '}
                  <button
                    type="button"
                    onClick={() => {
                      setQuery('');
                      setPlatformFilter('all');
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
                  <td className="max-w-[260px] px-3 py-3">
                    <p title={item.productTitle} className="truncate font-semibold text-slate-900">{item.productTitle}</p>
                    <p className="font-mono-num text-[11px] text-slate-500">Lưu lúc {dateStr}</p>
                  </td>
                  <td className="px-3 py-3">
                    <span className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
                      {item.platform}
                    </span>
                  </td>
                  <td className="font-mono-num px-3 py-3 text-right font-semibold text-slate-800">
                    {item.result.kpis.valid_reviews}
                    <span className="font-normal text-slate-500">
                      /{item.result.kpis.total_reviews}
                    </span>
                  </td>
                  <td className="font-mono-num px-3 py-3 text-right font-semibold text-red-600">
                    {item.result.kpis.negative_pct.toFixed(1)}%
                  </td>
                  <td className="font-mono-num px-3 py-3 text-right">
                    <span
                      className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-bold ${
                        item.healthScore >= 75
                          ? 'bg-emerald-50 text-emerald-700'
                          : item.healthScore >= 55
                            ? 'bg-amber-50 text-amber-800'
                            : 'bg-red-50 text-red-700'
                      }`}
                    >
                      {item.healthScore}/100
                    </span>
                  </td>
                  <td title={item.result.kpis.top_pain_point} className="max-w-[160px] truncate px-3 py-3 text-slate-700">
                    {item.result.kpis.top_pain_point}
                  </td>
                  <td className="px-3 py-3 text-right">
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => onOpenReport(item)}
                        className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-blue-200 bg-blue-50 px-2.5 py-1 text-[11px] font-semibold text-[var(--color-primary)] hover:bg-blue-100"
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
