import { useDeferredValue, useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, FilterX, Search, ShieldAlert, Star } from 'lucide-react';
import type { EnrichedReview, FilteredSpamItem, SentimentKey } from '../types';

const PAGE_SIZE = 25;

interface EvidenceTableProps {
  reviews: EnrichedReview[];
  filteredSpam: FilteredSpamItem[];
  categories: string[];
  activeView: 'valid' | 'spam';
  onViewChange: (view: 'valid' | 'spam') => void;
  selectedCategory: string | null;
  onSelectCategory: (category: string | null) => void;
  selectedSentiment: SentimentKey | 'all';
  onSelectSentiment: (sentiment: SentimentKey | 'all') => void;
}

const SENTIMENT_BADGE: Record<SentimentKey, { label: string; className: string }> = {
  positive: { label: 'Tích cực', className: 'bg-green-100 text-green-800 border-green-200' },
  neutral: { label: 'Trung tính', className: 'bg-slate-100 text-slate-700 border-slate-200' },
  negative: { label: 'Tiêu cực', className: 'bg-red-100 text-red-800 border-red-200' },
};

function StarRating({ rating }: { rating: number | null }) {
  if (rating === null) {
    return <span className="text-xs text-[var(--color-text-muted)]">Không rõ</span>;
  }
  return (
    <div className="inline-flex items-center gap-0.5" aria-label={`${rating} trên 5 sao`}>
      {[1, 2, 3, 4, 5].map((num) => (
        <Star
          key={num}
          className={`h-3.5 w-3.5 ${
            num <= rating ? 'fill-amber-500 text-amber-500' : 'text-slate-300'
          }`}
          aria-hidden="true"
        />
      ))}
    </div>
  );
}

export function EvidenceTable({
  reviews,
  filteredSpam,
  categories,
  activeView,
  onViewChange,
  selectedCategory,
  onSelectCategory,
  selectedSentiment,
  onSelectSentiment,
}: EvidenceTableProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [starFilter, setStarFilter] = useState<'all' | '1-2' | '3' | '4-5'>('all');
  const [page, setPage] = useState(1);
  const deferredSearch = useDeferredValue(searchQuery.trim().toLowerCase());

  useEffect(() => {
    setPage(1);
  }, [activeView, selectedCategory, selectedSentiment, starFilter, deferredSearch, reviews]);

  const filteredReviews = useMemo(() => {
    return reviews.filter((r) => {
      if (selectedCategory && !r.categories.includes(selectedCategory)) {
        return false;
      }
      if (selectedSentiment !== 'all' && r.sentiment !== selectedSentiment) {
        return false;
      }
      if (starFilter === '1-2' && (r.rating === null || r.rating > 2)) {
        return false;
      }
      if (starFilter === '3' && r.rating !== 3) {
        return false;
      }
      if (starFilter === '4-5' && (r.rating === null || r.rating < 4)) {
        return false;
      }
      if (deferredSearch) {
        const hay = `${r.review_id} ${r.comment} ${r.key_quote} ${r.variant} ${r.categories.join(' ')}`.toLowerCase();
        if (!hay.includes(deferredSearch)) {
          return false;
        }
      }
      return true;
    });
  }, [reviews, selectedCategory, selectedSentiment, starFilter, deferredSearch]);

  const filteredSpamList = useMemo(() => {
    if (!deferredSearch) return filteredSpam;
    return filteredSpam.filter((s) =>
      `${s.review_id} ${s.comment} ${s.reason}`.toLowerCase().includes(deferredSearch),
    );
  }, [filteredSpam, deferredSearch]);

  const totalItems = activeView === 'valid' ? filteredReviews.length : filteredSpamList.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pagedReviews = useMemo(
    () => filteredReviews.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE),
    [filteredReviews, safePage],
  );
  const pagedSpam = useMemo(
    () => filteredSpamList.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE),
    [filteredSpamList, safePage],
  );

  const hasActiveFilters =
    selectedCategory !== null ||
    selectedSentiment !== 'all' ||
    starFilter !== 'all' ||
    searchQuery.trim() !== '';

  const resetFilters = () => {
    setSearchQuery('');
    setStarFilter('all');
    onSelectCategory(null);
    onSelectSentiment('all');
  };

  return (
    <section
      id="evidence-table-section"
      aria-label="Bảng trích dẫn bằng chứng"
      className="rounded-xl border border-[var(--color-border)] bg-white p-4 shadow-sm sm:p-5"
    >
      <div className="mb-4 flex flex-col gap-3 border-b border-[var(--color-muted)] pb-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h2 className="text-base font-semibold text-[var(--color-heading)] sm:text-lg">
            Bảng Trích Dẫn Bằng Chứng
          </h2>
          <p className="mt-0.5 text-xs text-[var(--color-text-muted)]">
            Đối chiếu nguyên văn đánh giá gốc của khách hàng để kiểm chứng AI không tự bịa số liệu.
          </p>
        </div>

        <div className="inline-flex rounded-lg bg-[var(--color-muted)] p-1" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={activeView === 'valid'}
            onClick={() => onViewChange('valid')}
            className={`cursor-pointer rounded-md px-3 py-1.5 text-xs font-semibold transition-colors duration-150 ${
              activeView === 'valid'
                ? 'bg-white text-[var(--color-primary)] shadow-sm'
                : 'text-[var(--color-text-muted)] hover:text-[var(--color-body)]'
            }`}
          >
            Review hợp lệ ({reviews.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeView === 'spam'}
            onClick={() => onViewChange('spam')}
            className={`inline-flex cursor-pointer items-center gap-1 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors duration-150 ${
              activeView === 'spam'
                ? 'bg-white text-[var(--color-accent-hover)] shadow-sm'
                : 'text-[var(--color-text-muted)] hover:text-[var(--color-body)]'
            }`}
          >
            <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Rác đã lọc ({filteredSpam.length})</span>
          </button>
        </div>
      </div>

      {/* Filter toolbar */}
      <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="relative w-full lg:max-w-sm">
          <Search
            className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Tìm từ khóa trong bình luận, nhãn lỗi..."
            aria-label="Tìm kiếm trong bảng đánh giá"
            className="w-full rounded-lg border border-[var(--color-border)] bg-[var(--color-background)] py-2 pr-3 pl-9 text-sm text-[var(--color-body)] placeholder:text-slate-500 focus:border-[var(--color-primary)] focus:bg-white focus-visible:ring-2 focus-visible:ring-blue-600/30"
          />
        </div>

        {activeView === 'valid' && (
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Lọc theo nhóm vấn đề"
              value={selectedCategory ?? ''}
              onChange={(e) => onSelectCategory(e.target.value || null)}
              className="rounded-lg border border-[var(--color-border)] bg-white px-2.5 py-2 text-xs font-medium text-[var(--color-body)]"
            >
              <option value="">Tất cả nhóm nhãn</option>
              {categories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>

            <select
              aria-label="Lọc theo cảm xúc"
              value={selectedSentiment}
              onChange={(e) => onSelectSentiment(e.target.value as SentimentKey | 'all')}
              className="rounded-lg border border-[var(--color-border)] bg-white px-2.5 py-2 text-xs font-medium text-[var(--color-body)]"
            >
              <option value="all">Mọi cảm xúc</option>
              <option value="negative">Tiêu cực</option>
              <option value="neutral">Trung tính</option>
              <option value="positive">Tích cực</option>
            </select>

            <div className="inline-flex rounded-lg border border-[var(--color-border)] bg-[var(--color-background)] p-0.5">
              {(
                [
                  { id: 'all', label: 'Tất cả' },
                  { id: '1-2', label: '1-2 sao' },
                  { id: '3', label: '3 sao' },
                  { id: '4-5', label: '4-5 sao' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setStarFilter(opt.id)}
                  className={`cursor-pointer rounded-md px-2.5 py-1 text-xs font-medium transition-colors duration-150 ${
                    starFilter === opt.id
                      ? 'bg-[var(--color-primary)] text-white'
                      : 'text-[var(--color-text-muted)] hover:text-[var(--color-body)]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5 text-xs font-medium text-red-800 hover:bg-red-100"
              >
                <FilterX className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Xóa bộ lọc</span>
              </button>
            )}
          </div>
        )}
      </div>

      {activeView === 'valid' ? (
        <div className="overflow-x-auto rounded-lg border border-[var(--color-border)]">
          <table className="w-full min-w-[680px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-[var(--color-border)] bg-[var(--color-muted)] text-xs font-semibold tracking-wide text-[var(--color-heading)] uppercase">
                <th className="px-3 py-2.5">Mã</th>
                <th className="px-3 py-2.5">Đánh giá</th>
                <th className="px-3 py-2.5">Cảm xúc</th>
                <th className="px-3 py-2.5">Nhãn vấn đề / khen</th>
                <th className="px-3 py-2.5">Nguyên văn bình luận khách hàng</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredReviews.length === 0 ? (
                <tr>
                  <td
                    colSpan={5}
                    className="px-4 py-8 text-center text-sm text-[var(--color-text-muted)]"
                  >
                    Không có đánh giá nào khớp bộ lọc hiện tại.{' '}
                    <button
                      type="button"
                      onClick={resetFilters}
                      className="cursor-pointer font-semibold text-[var(--color-primary)] underline"
                    >
                      Đặt lại bộ lọc
                    </button>
                  </td>
                </tr>
              ) : (
                pagedReviews.map((row) => {
                  const badge = SENTIMENT_BADGE[row.sentiment];
                  return (
                    <tr
                      key={row.review_id}
                      className="align-top transition-colors duration-150 hover:bg-blue-50/35"
                    >
                      <td className="font-mono-num whitespace-nowrap px-3 py-3 text-xs font-semibold text-[var(--color-text-muted)]">
                        <div>{row.review_id}</div>
                        {row.created_at && (
                          <div className="mt-0.5 font-normal text-slate-600">
                            {row.created_at}
                          </div>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-3 py-3">
                        <StarRating rating={row.rating} />
                        {row.variant && (
                          <div
                            title={row.variant}
                            className="mt-1 max-w-[140px] truncate text-xs text-[var(--color-text-muted)]"
                          >
                            {row.variant}
                          </div>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-3 py-3">
                        <span
                          className={`inline-block rounded-full border px-2.5 py-0.5 text-xs font-semibold ${badge.className}`}
                        >
                          {badge.label}
                        </span>
                      </td>
                      <td className="px-3 py-3">
                        <div className="flex max-w-[200px] flex-wrap gap-1">
                          {row.categories.map((cat) => (
                            <button
                              key={cat}
                              type="button"
                              onClick={() =>
                                onSelectCategory(selectedCategory === cat ? null : cat)
                              }
                              className={`cursor-pointer rounded-md border px-2 py-0.5 text-[11px] font-medium transition-colors ${
                                selectedCategory === cat
                                  ? 'border-amber-300 bg-amber-100 text-amber-950'
                                  : 'border-blue-100 bg-blue-50 text-[var(--color-heading)] hover:bg-blue-100'
                              }`}
                            >
                              {cat}
                            </button>
                          ))}
                        </div>
                      </td>
                      <td className="px-3 py-3 leading-relaxed text-[var(--color-body)]">
                        <p>{row.comment}</p>
                        {row.summary_point && (
                          <p className="mt-1 text-xs font-medium text-[var(--color-text-muted)]">
                            Tóm tắt AI: {row.summary_point}
                          </p>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-amber-200">
          <table className="w-full min-w-[540px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-amber-200 bg-amber-50 text-xs font-semibold tracking-wide text-amber-950 uppercase">
                <th className="px-3 py-2.5">Mã</th>
                <th className="px-3 py-2.5">Số sao</th>
                <th className="px-3 py-2.5">Lý do tự động lọc bỏ</th>
                <th className="px-3 py-2.5">Nội dung gốc</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-amber-100">
              {filteredSpamList.length === 0 ? (
                <tr>
                  <td
                    colSpan={4}
                    className="px-4 py-8 text-center text-sm text-[var(--color-text-muted)]"
                  >
                    Không tìm thấy bình luận rác nào khớp từ khóa tìm kiếm.
                  </td>
                </tr>
              ) : (
                pagedSpam.map((s, idx) => (
                  <tr key={`${s.review_id}-${idx}`} className="hover:bg-amber-50/40">
                    <td className="font-mono-num whitespace-nowrap px-3 py-2.5 text-xs font-semibold text-[var(--color-text-muted)]">
                      {s.review_id}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5">
                      <StarRating rating={s.rating} />
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5">
                      <span className="rounded-full border border-amber-300 bg-amber-100 px-2.5 py-0.5 text-xs font-medium text-amber-950">
                        {s.reason}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 text-[var(--color-text-muted)]">{s.comment}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--color-text-muted)]">
        <span>
          {activeView === 'valid'
            ? `Đang hiển thị ${pagedReviews.length} / ${filteredReviews.length} đánh giá hợp lệ (tổng ${reviews.length})`
            : `Đang hiển thị ${pagedSpam.length} / ${filteredSpamList.length} bình luận rác đã tự động loại bỏ`}
        </span>
        {totalPages > 1 && (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              aria-label="Trang trước"
              className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Trước</span>
            </button>
            <span className="font-mono-num px-2 font-semibold text-slate-700">
              Trang {safePage} / {totalPages}
            </span>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              aria-label="Trang sau"
              className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <span>Sau</span>
              <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
