import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  LabelList,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { BarChart2, FilterX, PieChart as PieChartIcon } from 'lucide-react';
import type { CategoryStat, SentimentKey, SentimentStat } from '../types';

interface ChartsSectionProps {
  painPoints: CategoryStat[];
  sentiments: SentimentStat[];
  selectedCategory: string | null;
  onSelectCategory: (category: string | null) => void;
  onSelectSentiment: (sentiment: SentimentKey | 'all') => void;
}

const SENTIMENT_COLORS: Record<SentimentKey, string> = {
  positive: '#15803d',
  neutral: '#64748b',
  negative: '#dc2626',
};

export function ChartsSection({
  painPoints,
  sentiments,
  selectedCategory,
  onSelectCategory,
  onSelectSentiment,
}: ChartsSectionProps) {
  const barData = painPoints.slice(0, 7).map((item) => ({
    ...item,
    labelText: `${item.percentage.toFixed(1)}% (${item.count})`,
  }));

  const chartHeight = Math.max(250, barData.length * 42);

  return (
    <section
      aria-label="Biểu đồ phân tích số liệu"
      className="grid grid-cols-1 gap-4 lg:grid-cols-12"
    >
      {/* Left 7 cols: Horizontal bar chart of Pain Points */}
      <div className="flex min-w-0 flex-col rounded-xl border border-[var(--color-border)] bg-white p-4 shadow-sm sm:p-5 lg:col-span-7">
        <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-2 text-base font-semibold text-[var(--color-heading)]">
              <BarChart2 className="h-4.5 w-4.5 text-[var(--color-primary)]" aria-hidden="true" />
              <span>Top nhóm vấn đề khách hàng phàn nàn</span>
            </h2>
            <p className="mt-0.5 text-xs text-[var(--color-text-muted)]">
              Số lượng &amp; tỷ lệ % được hệ thống thống kê chính xác từ đánh giá hợp lệ. Bấm vào cột để lọc bảng trích dẫn bên dưới.
            </p>
          </div>
          {selectedCategory && (
            <button
              type="button"
              onClick={() => onSelectCategory(null)}
              className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-blue-200 bg-blue-50 px-2.5 py-1 text-xs font-medium text-[var(--color-primary)] transition-colors hover:bg-blue-100"
            >
              <FilterX className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Bỏ lọc: {selectedCategory}</span>
            </button>
          )}
        </div>

        {barData.length === 0 ? (
          <div className="flex h-56 items-center justify-center rounded-lg border border-dashed border-[var(--color-border)] bg-[var(--color-background)] px-4 text-center text-sm text-[var(--color-text-muted)]">
            Không ghi nhận nhóm phàn nàn nổi bật nào trong tập dữ liệu này.
          </div>
        ) : (
          <div className="w-full min-w-0" style={{ height: chartHeight }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={barData}
                layout="vertical"
                margin={{ top: 4, right: 64, left: 2, bottom: 4 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" horizontal={false} />
                <XAxis
                  type="number"
                  tick={{ fill: '#475569', fontSize: 12 }}
                  axisLine={{ stroke: '#cbd5e1' }}
                  allowDecimals={false}
                />
                <YAxis
                  type="category"
                  dataKey="category"
                  width={126}
                  tickFormatter={(v: string) => (v.length > 18 ? `${v.slice(0, 17)}…` : v)}
                  tick={{ fill: '#0f172a', fontSize: 11.5 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  cursor={{ fill: '#eff6ff' }}
                  contentStyle={{
                    borderRadius: '8px',
                    border: '1px solid #dbeafe',
                    fontSize: '12px',
                    color: '#0f172a',
                  }}
                  formatter={(value: number, _name: string, props: { payload?: CategoryStat }) => [
                    `${value} lượt (${props.payload?.percentage?.toFixed(1) ?? 0}%)`,
                    'Số phản ánh',
                  ]}
                />
                <Bar
                  dataKey="count"
                  radius={[0, 6, 6, 0]}
                  barSize={24}
                  onClick={(entry) => {
                    const cat = entry?.category as string | undefined;
                    if (!cat) return;
                    onSelectCategory(selectedCategory === cat ? null : cat);
                  }}
                >
                  {barData.map((entry, idx) => {
                    const isSelected = selectedCategory === entry.category;
                    const isDimmed = selectedCategory !== null && !isSelected;
                    const baseFill = idx === 0 ? '#dc2626' : '#1e40af';
                    return (
                      <Cell
                        key={entry.category}
                        cursor="pointer"
                        fill={isSelected ? '#d97706' : baseFill}
                        fillOpacity={isDimmed ? 0.32 : 1}
                      />
                    );
                  })}
                  <LabelList
                    dataKey="labelText"
                    position="right"
                    style={{
                      fill: '#1e3a8a',
                      fontSize: 11,
                      fontFamily: 'Fira Code, monospace',
                      fontWeight: 500,
                    }}
                  />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>

      {/* Right 5 cols: Sentiment Donut Chart + Accessible Summary List */}
      <div className="flex min-w-0 flex-col rounded-xl border border-[var(--color-border)] bg-white p-4 shadow-sm sm:p-5 lg:col-span-5">
        <div className="mb-2">
          <h2 className="flex items-center gap-2 text-base font-semibold text-[var(--color-heading)]">
            <PieChartIcon className="h-4.5 w-4.5 text-[var(--color-primary)]" aria-hidden="true" />
            <span>Tỷ lệ cảm xúc khách hàng</span>
          </h2>
          <p className="mt-0.5 text-xs text-[var(--color-text-muted)]">
            Phân bổ trên tổng số review hợp lệ sau khi lọc rác.
          </p>
        </div>

        <div className="h-52 w-full min-w-0">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                data={sentiments}
                dataKey="count"
                nameKey="label"
                cx="50%"
                cy="50%"
                innerRadius={52}
                outerRadius={80}
                paddingAngle={2}
                startAngle={90}
                endAngle={-270}
                onClick={(entry) => {
                  const key = entry?.key as SentimentKey | undefined;
                  if (key) onSelectSentiment(key);
                }}
              >
                {sentiments.map((s) => (
                  <Cell
                    key={s.key}
                    cursor="pointer"
                    fill={SENTIMENT_COLORS[s.key]}
                    stroke="#ffffff"
                    strokeWidth={2}
                  />
                ))}
              </Pie>
              <Tooltip
                contentStyle={{
                  borderRadius: '8px',
                  border: '1px solid #dbeafe',
                  fontSize: '12px',
                  color: '#0f172a',
                }}
                formatter={(value: number, name: string, props: { payload?: SentimentStat }) => [
                  `${value} review (${props.payload?.percentage?.toFixed(1) ?? 0}%)`,
                  name,
                ]}
              />
            </PieChart>
          </ResponsiveContainer>
        </div>

        {/* Accessible text breakdown so meaning never relies on color alone */}
        <ul className="mt-2 space-y-2" aria-label="Bảng tóm tắt tỷ lệ cảm xúc">
          {sentiments.map((s) => (
            <li key={s.key}>
              <button
                type="button"
                onClick={() => onSelectSentiment(s.key)}
                className="flex w-full cursor-pointer items-center justify-between gap-3 rounded-lg border border-[var(--color-muted)] bg-[var(--color-background)] px-3 py-2 text-left transition-colors duration-150 hover:border-[var(--color-border)] hover:bg-blue-50/40"
              >
                <div className="flex min-w-0 items-center gap-2">
                  <span
                    className="h-3 w-3 shrink-0 rounded-sm"
                    style={{ backgroundColor: SENTIMENT_COLORS[s.key] }}
                    aria-hidden="true"
                  />
                  <span className="truncate text-sm font-medium text-[var(--color-body)]">
                    {s.label}
                  </span>
                </div>
                <div className="flex shrink-0 items-center gap-2.5">
                  <div className="hidden h-1.5 w-20 overflow-hidden rounded-full bg-slate-200 sm:block">
                    <div
                      className="h-full rounded-full"
                      style={{
                        width: `${Math.min(100, s.percentage)}%`,
                        backgroundColor: SENTIMENT_COLORS[s.key],
                      }}
                    />
                  </div>
                  <span className="font-mono-num text-xs font-semibold text-[var(--color-heading)]">
                    {s.count} ({s.percentage.toFixed(1)}%)
                  </span>
                </div>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
