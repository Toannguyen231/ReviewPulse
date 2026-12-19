import { useMemo, useState } from 'react';
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AlertOctagon, Calendar, TrendingUp } from 'lucide-react';
import type { CategoryStat, TrendAnalysis } from '../types';

interface TrendChartSectionProps {
  trends?: TrendAnalysis;
  painPoints: CategoryStat[];
}

const LINE_COLORS = ['#1E40AF', '#D97706', '#059669'];

export function TrendChartSection({ trends, painPoints }: TrendChartSectionProps) {
  const [granularity, setGranularity] = useState<'weekly' | 'monthly'>('weekly');

  const topCategories = useMemo(
    () => painPoints.slice(0, 3).map((p) => p.category),
    [painPoints],
  );

  const activePoints = useMemo(() => {
    if (!trends) return [];
    const source = granularity === 'weekly' ? trends.weekly : trends.monthly;
    return source.map((pt) => {
      const row: Record<string, string | number> = {
        period: pt.period,
        total_valid: pt.total_valid,
        negative_pct: pt.negative_pct,
      };
      topCategories.forEach((cat, idx) => {
        row[`cat_${idx}`] = pt.category_pcts[cat] ?? 0;
      });
      return row;
    });
  }, [trends, granularity, topCategories]);

  const hasEnoughWeekly = (trends?.weekly?.length ?? 0) >= 2;
  const hasEnoughMonthly = (trends?.monthly?.length ?? 0) >= 2;
  const hasChartData = activePoints.length >= 2;

  return (
    <section
      aria-label="Xu hướng lỗi theo thời gian"
      className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5"
    >
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <span
            className="mt-0.5 rounded-lg bg-blue-50 p-2 text-[var(--color-primary)]"
            aria-hidden="true"
          >
            <TrendingUp className="h-4 w-4" />
          </span>
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              Xu hướng tỷ lệ tiêu cực &amp; nhóm lỗi theo thời gian
            </h3>
            <p className="text-xs text-slate-500">
              Theo dõi biến động theo lô hàng mới để phát hiện sớm tuần/tháng nào lỗi tăng đột biến
              {trends?.parsed_date_count ? (
                <span>
                  {' '}
                  (<span className="font-mono-num font-semibold text-slate-700">{trends.parsed_date_count}</span>{' '}
                  review có ngày hợp lệ)
                </span>
              ) : null}
            </p>
          </div>
        </div>

        <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-xs">
          <button
            type="button"
            onClick={() => setGranularity('weekly')}
            disabled={!hasEnoughWeekly && hasEnoughMonthly}
            className={`inline-flex cursor-pointer items-center gap-1 rounded-md px-3 py-1.5 font-semibold transition-colors ${
              granularity === 'weekly'
                ? 'bg-white text-[var(--color-primary)] shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            } disabled:cursor-not-allowed disabled:opacity-50`}
          >
            <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Theo tuần</span>
          </button>
          <button
            type="button"
            onClick={() => setGranularity('monthly')}
            disabled={!hasEnoughMonthly && hasEnoughWeekly}
            className={`inline-flex cursor-pointer items-center gap-1 rounded-md px-3 py-1.5 font-semibold transition-colors ${
              granularity === 'monthly'
                ? 'bg-white text-[var(--color-primary)] shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            } disabled:cursor-not-allowed disabled:opacity-50`}
          >
            <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Theo tháng</span>
          </button>
        </div>
      </div>

      {trends?.spike_alerts && trends.spike_alerts.length > 0 && (
        <div className="mb-4 space-y-2 rounded-xl border border-amber-200 bg-amber-50/70 p-3.5">
          <div className="flex items-center gap-2 text-xs font-bold text-amber-900">
            <AlertOctagon className="h-4 w-4 shrink-0 text-[var(--color-accent)]" aria-hidden="true" />
            <span>Phát hiện biến động lỗi tăng đột biến (Python tự tính)</span>
          </div>
          <ul className="space-y-1 text-xs leading-relaxed text-amber-950">
            {trends.spike_alerts.map((alert, idx) => (
              <li key={idx} className="pl-6">
                {alert}
              </li>
            ))}
          </ul>
        </div>
      )}

      {!hasChartData ? (
        <div className="rounded-lg border border-dashed border-slate-200 bg-slate-50 px-4 py-8 text-center text-xs text-slate-500">
          {granularity === 'monthly' && hasEnoughWeekly
            ? 'Toàn bộ đánh giá nằm trong cùng 1 tháng. Hãy chuyển sang chế độ "Theo tuần" để xem biểu đồ chi tiết.'
            : (
              <>
                Cần tối thiểu 2 mốc thời gian khác nhau trong cột{' '}
                <span className="font-mono-num font-semibold text-slate-700">created_at</span>{' '}
                (định dạng <span className="font-mono-num">YYYY-MM-DD</span> hoặc{' '}
                <span className="font-mono-num">DD/MM/YYYY</span>) để vẽ biểu đồ xu hướng và phát hiện lô hàng lỗi sớm.
              </>
            )}
        </div>
      ) : (
        <div className="h-72 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={activePoints} margin={{ top: 8, right: 20, left: 0, bottom: 8 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
              <XAxis dataKey="period" tick={{ fontSize: 12, fill: '#334155' }} />
              <YAxis unit="%" tick={{ fontSize: 12, fill: '#475569' }} />
              <Tooltip
                formatter={(value, name) => [`${Number(value).toFixed(1)}%`, String(name)]}
                contentStyle={{
                  borderRadius: 10,
                  borderColor: '#CBD5E1',
                  fontSize: 12,
                }}
              />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <Line
                type="monotone"
                dataKey="negative_pct"
                name="Tỷ lệ tiêu cực chung (%)"
                stroke="#DC2626"
                strokeWidth={2.5}
                dot={{ r: 4 }}
                activeDot={{ r: 6 }}
              />
              {topCategories.map((cat, idx) => (
                <Line
                  key={cat}
                  type="monotone"
                  dataKey={`cat_${idx}`}
                  name={cat}
                  stroke={LINE_COLORS[idx % LINE_COLORS.length]}
                  strokeWidth={2}
                  dot={{ r: 3 }}
                  activeDot={{ r: 5 }}
                />
              ))}
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}
    </section>
  );
}
