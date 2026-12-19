import { AlertTriangle, FileText, Filter, TrendingDown } from 'lucide-react';
import type { KpiSummary } from '../types';

interface KpiCardsProps {
  kpis: KpiSummary;
  onInspectSpam: () => void;
  onSelectTopPain: (category: string) => void;
}

export function KpiCards({ kpis, onInspectSpam, onSelectTopPain }: KpiCardsProps) {
  return (
    <section
      aria-label="Chỉ số KPI tổng quan"
      className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4"
    >
      <div className="rounded-xl border border-[var(--color-border)] bg-white p-4 shadow-sm">
        <div className="flex items-start justify-between gap-2">
          <p className="text-xs font-semibold tracking-wide text-[var(--color-text-muted)] uppercase">
            Tổng review nạp vào
          </p>
          <span className="rounded-lg bg-blue-50 p-2 text-[var(--color-primary)]" aria-hidden="true">
            <FileText className="h-4 w-4" />
          </span>
        </div>
        <p className="font-mono-num mt-2 text-2xl font-bold text-[var(--color-heading)] sm:text-3xl">
          {kpis.total_reviews}
        </p>
        <p className="mt-1 text-xs text-[var(--color-text-muted)]">
          Còn lại{' '}
          <span className="font-mono-num font-semibold text-[var(--color-body)]">
            {kpis.valid_reviews}
          </span>{' '}
          review hợp lệ đưa vào phân tích AI
        </p>
      </div>

      <button
        type="button"
        onClick={onInspectSpam}
        className="group cursor-pointer rounded-xl border border-[var(--color-border)] bg-white p-4 text-left shadow-sm transition-colors duration-150 hover:border-[var(--color-secondary)] hover:bg-blue-50/30"
      >
        <div className="flex items-start justify-between gap-2">
          <p className="text-xs font-semibold tracking-wide text-[var(--color-text-muted)] uppercase">
            Tỷ lệ review rác đã lọc
          </p>
          <span className="rounded-lg bg-amber-50 p-2 text-[var(--color-accent)]" aria-hidden="true">
            <Filter className="h-4 w-4" />
          </span>
        </div>
        <p className="font-mono-num mt-2 text-2xl font-bold text-[var(--color-accent-hover)] sm:text-3xl">
          {kpis.spam_filtered_pct.toFixed(1)}%
        </p>
        <p className="mt-1 text-xs text-[var(--color-text-muted)]">
          Đã loại{' '}
          <span className="font-mono-num font-semibold text-[var(--color-body)]">
            {kpis.spam_filtered_count}
          </span>{' '}
          dòng cày xu/ngắn/trùng{' '}
          <span className="font-medium text-[var(--color-primary)] group-hover:underline">
            (xem danh sách)
          </span>
        </p>
      </button>

      <div className="rounded-xl border border-[var(--color-border)] bg-white p-4 shadow-sm">
        <div className="flex items-start justify-between gap-2">
          <p className="text-xs font-semibold tracking-wide text-[var(--color-text-muted)] uppercase">
            Đánh giá tiêu cực
          </p>
          <span className="rounded-lg bg-red-50 p-2 text-[var(--color-destructive)]" aria-hidden="true">
            <TrendingDown className="h-4 w-4" />
          </span>
        </div>
        <p className="font-mono-num mt-2 text-2xl font-bold text-[var(--color-destructive)] sm:text-3xl">
          {kpis.negative_pct.toFixed(1)}%
        </p>
        <p className="mt-1 text-xs text-[var(--color-text-muted)]">
          Gồm{' '}
          <span className="font-mono-num font-semibold text-[var(--color-body)]">
            {kpis.negative_count}
          </span>{' '}
          / {kpis.valid_reviews} review hợp lệ mang cảm xúc tiêu cực
        </p>
      </div>

      <button
        type="button"
        disabled={kpis.top_pain_point_count === 0}
        onClick={() => onSelectTopPain(kpis.top_pain_point)}
        className="group cursor-pointer rounded-xl border border-red-200 bg-white p-4 text-left shadow-sm transition-colors duration-150 hover:border-red-300 hover:bg-red-50/30 disabled:cursor-default disabled:hover:bg-white"
      >
        <div className="flex items-start justify-between gap-2">
          <p className="text-xs font-semibold tracking-wide text-[var(--color-text-muted)] uppercase">
            Lỗi nghiêm trọng nhất (#1)
          </p>
          <span className="rounded-lg bg-red-100 p-2 text-[var(--color-destructive)]" aria-hidden="true">
            <AlertTriangle className="h-4 w-4" />
          </span>
        </div>
        <p className="mt-2 line-clamp-1 text-lg font-bold text-[var(--color-body)] sm:text-xl">
          {kpis.top_pain_point}
        </p>
        <p className="mt-1 text-xs text-[var(--color-text-muted)]">
          <span className="font-mono-num font-semibold text-[var(--color-destructive)]">
            {kpis.top_pain_point_count}
          </span>{' '}
          lượt phàn nàn ({kpis.top_pain_point_pct.toFixed(1)}% review hợp lệ)
          {kpis.top_pain_point_count > 0 && (
            <span className="ml-1 font-medium text-[var(--color-primary)] group-hover:underline">
              (lọc bảng)
            </span>
          )}
        </p>
      </button>
    </section>
  );
}
