import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Calendar,
  Check,
  Chrome,
  Copy,
  FileSpreadsheet,
  FileSearch,
  Filter,
  GitCompareArrows,
  Inbox,
  Layers,
  LayoutGrid,
  MessageSquareReply,
  Package,
  PenLine,
  Quote,
  ScanSearch,
  Sparkles,
  Star,
  TrendingDown,
  TrendingUp,
  type LucideIcon,
} from 'lucide-react';

export type LandingPlatformId = 'both' | 'shopee' | 'tiktok';

export const LANDING_PLATFORM_OPTIONS: { id: LandingPlatformId; label: string }[] = [
  { id: 'both', label: 'Shopee & TikTok Shop' },
  { id: 'shopee', label: 'Shopee' },
  { id: 'tiktok', label: 'TikTok Shop' },
];

export function landingPlatformLabel(id: LandingPlatformId): string {
  return LANDING_PLATFORM_OPTIONS.find((opt) => opt.id === id)?.label ?? LANDING_PLATFORM_OPTIONS[0].label;
}

function Stars({ rating, size = 'sm' }: { rating: number; size?: 'xs' | 'sm' }) {
  return (
    <span
      className="inline-flex items-center gap-0.5"
      role="img"
      aria-label={`Đánh giá ${rating} trên 5 sao`}
    >
      {Array.from({ length: 5 }, (_, idx) => (
        <Star
          key={idx}
          className={`${size === 'xs' ? 'h-3 w-3' : 'h-3.5 w-3.5'} ${
            idx < rating
              ? 'fill-lp-warning-mark text-lp-warning-mark'
              : 'fill-lp-track text-lp-track'
          }`}
          aria-hidden="true"
        />
      ))}
    </span>
  );
}

function PreviewShell({
  title,
  subtitle,
  badge,
  children,
}: {
  title: string;
  subtitle: string;
  badge: string;
  children: ReactNode;
}) {
  return (
    <div className="overflow-hidden rounded-xl border border-lp-border bg-lp-bg shadow-[0_1px_2px_rgba(15,23,42,0.04),0_24px_50px_-32px_rgba(15,23,42,0.22)]">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-lp-border bg-lp-muted/60 px-4 py-3 sm:px-6">
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-lp-fg">{title}</p>
          <p className="mt-0.5 truncate text-xs text-lp-muted-fg">{subtitle}</p>
        </div>
        <span className="inline-flex shrink-0 items-center rounded-md border border-lp-border bg-lp-bg px-2 py-1 text-xs text-lp-muted-fg">
          {badge}
        </span>
      </div>
      <div className="p-4 sm:p-6">{children}</div>
    </div>
  );
}

/* ==================== HERO APP FRAME + DASHBOARD ==================== */

interface IssueGroup {
  id: string;
  label: string;
  count: number;
  percent: number;
  quote: string;
  marketplace: string;
  variant: string;
  date: string;
}

const ISSUE_GROUPS: IssueGroup[] = [
  {
    id: 'quality',
    label: 'Chất lượng sản phẩm',
    count: 18,
    percent: 28.6,
    quote:
      'Vải mỏng như giấy, giặt lần đầu đã xù lông và ra màu. Nhìn hình tưởng dày dặn lắm, nhận hàng thất vọng toàn tập.',
    marketplace: 'Shopee',
    variant: 'Đen, XL',
    date: '12/11/2026',
  },
  {
    id: 'size',
    label: 'Kích cỡ / Form dáng',
    count: 12,
    percent: 19.0,
    quote:
      'Mình 1m60 52kg đặt size M mà rộng thùng thình, tay áo dài quá tay. Bảng size trên shop không đúng gì cả.',
    marketplace: 'Shopee',
    variant: 'Trắng, M',
    date: '03/11/2026',
  },
  {
    id: 'support',
    label: 'Tư vấn & CSKH',
    count: 11,
    percent: 17.5,
    quote:
      'Nhắn tin hỏi shop từ sáng tới tối không ai trả lời, tới lúc giao sai màu mới nhắn lại một câu cho có.',
    marketplace: 'TikTok Shop',
    variant: 'Xanh rêu, L',
    date: '19/11/2026',
  },
  {
    id: 'shipping',
    label: 'Giao hàng & Vận chuyển',
    count: 11,
    percent: 17.5,
    quote:
      'Đặt gói giao nhanh mà gần 10 ngày mới tới, hộp thì bẹp góc, áo bên trong cũng bị nhàu.',
    marketplace: 'Shopee',
    variant: 'Đen, L',
    date: '08/11/2026',
  },
  {
    id: 'description',
    label: 'Mô tả không đúng thực tế',
    count: 8,
    percent: 12.7,
    quote:
      'Trên mô tả ghi cotton 100% mà nhận về tem ghi 65% poly. Màu thực tế khác xa ảnh chụp.',
    marketplace: 'Shopee',
    variant: 'Be, XL',
    date: '25/10/2026',
  },
  {
    id: 'packaging',
    label: 'Đóng gói & Bảo quản',
    count: 7,
    percent: 11.1,
    quote:
      'Hàng gấp trong túi nilon mỏng, mở ra có mùi ẩm mốc, hộp ngoài móp méo cả góc.',
    marketplace: 'TikTok Shop',
    variant: 'Đen, M',
    date: '14/09/2026',
  },
];

const MAX_PERCENT = Math.max(...ISSUE_GROUPS.map((g) => g.percent));

const HERO_KPIS: {
  label: string;
  value: string;
  hint: string;
  icon: LucideIcon;
  tone?: 'warning';
}[] = [
  { label: 'Tổng review nạp vào', value: '80', hint: 'Còn 63 review hợp lệ sau khi lọc rác', icon: Inbox },
  {
    label: 'Tỉ lệ rác đã lọc',
    value: '21.2%',
    hint: 'Bình luận nhận xu, quá ngắn và trùng lặp',
    icon: Filter,
    tone: 'warning',
  },
  { label: 'Đánh giá tiêu cực', value: '60.3%', hint: '38 trên 63 review hợp lệ', icon: TrendingDown },
];

const RAIL_ITEMS = [
  { icon: LayoutGrid, active: true },
  { icon: FileSearch, active: false },
  { icon: GitCompareArrows, active: false },
  { icon: ScanSearch, active: false },
  { icon: PenLine, active: false },
  { icon: MessageSquareReply, active: false },
];

export function HeroAppFrame({ platform }: { platform: LandingPlatformId }) {
  const [selectedId, setSelectedId] = useState(ISSUE_GROUPS[0].id);
  const selected = ISSUE_GROUPS.find((g) => g.id === selectedId) ?? ISSUE_GROUPS[0];

  return (
    <div className="overflow-hidden rounded-2xl border border-lp-border bg-lp-card shadow-[0_28px_70px_-32px_rgba(15,23,42,0.18)]">
      <div
        aria-hidden="true"
        className="flex h-12 items-center justify-between gap-3 border-b border-lp-border bg-lp-muted px-4"
      >
        <div className="flex items-center gap-3">
          <span className="flex gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-lp-neutral-mark" />
            <span className="h-2.5 w-2.5 rounded-full bg-lp-neutral-mark" />
            <span className="h-2.5 w-2.5 rounded-full bg-lp-neutral-mark" />
          </span>
          <span className="font-lp-mono hidden text-xs text-lp-muted-fg sm:inline">
            reviewpulse.ap.vn/overview
          </span>
        </div>
        <div className="flex items-center gap-3">
          <span className="hidden items-center rounded-md border border-lp-border bg-lp-card px-2 py-1 text-xs text-lp-muted-fg sm:inline-flex">
            {landingPlatformLabel(platform)}
          </span>
          <span className="inline-flex items-center gap-1.5 text-xs text-lp-muted-fg">
            <span className="h-1.5 w-1.5 rounded-full bg-lp-primary" />
            Báo cáo minh họa
          </span>
        </div>
      </div>

      <div className="flex">
        <aside
          aria-hidden="true"
          className="hidden w-14 shrink-0 flex-col items-center gap-1 border-r border-lp-border bg-lp-muted py-3 sm:flex"
        >
          {RAIL_ITEMS.map((item, idx) => {
            const Icon = item.icon;
            return (
              <span
                key={idx}
                className={`flex h-9 w-9 items-center justify-center rounded-lg ${
                  item.active
                    ? 'bg-lp-accent text-lp-accent-fg'
                    : 'text-lp-neutral-mark'
                }`}
              >
                <Icon className="h-4 w-4" />
              </span>
            );
          })}
        </aside>

        <div className="min-w-0 flex-1 bg-lp-bg p-2 sm:p-3">
          <div className="canvas-light overflow-hidden rounded-xl border border-lp-border bg-lp-bg">
            <div
              role="region"
              aria-label="Bản xem trước bảng điều khiển ReviewPulse"
              className="p-4 text-left sm:p-5"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex min-w-0 items-center gap-3">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-lp-border bg-lp-muted text-lp-fg">
                    <Package className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-lp-fg">Áo thun Cotton 250GSM Oversize</p>
                    <p className="mt-0.5 text-xs text-lp-muted-fg">
                      {landingPlatformLabel(platform)} · Bộ dữ liệu mẫu 80 đánh giá
                    </p>
                  </div>
                </div>
                <span className="font-lp-mono inline-flex items-center gap-1.5 rounded-md border border-lp-border bg-lp-muted px-2.5 py-1.5 text-xs tabular-nums text-lp-muted-fg">
                  <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
                  02/11 – 13/12/2026
                </span>
              </div>

              <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
                {HERO_KPIS.map((kpi) => {
                  const Icon = kpi.icon;
                  return (
                    <div key={kpi.label} className="rounded-lg border border-lp-border bg-lp-muted/60 p-4">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs font-medium text-lp-muted-fg">{kpi.label}</p>
                        <Icon
                          className={`h-4 w-4 shrink-0 ${
                            kpi.tone === 'warning' ? 'text-lp-warning-mark' : 'text-lp-muted-fg'
                          }`}
                          aria-hidden="true"
                        />
                      </div>
                      <p
                        className={`font-lp-mono mt-2 text-[1.75rem] leading-none font-semibold tracking-tight tabular-nums ${
                          kpi.tone === 'warning' ? 'text-lp-warning' : 'text-lp-fg'
                        }`}
                      >
                        {kpi.value}
                      </p>
                      <p className="mt-2 text-xs leading-relaxed text-lp-muted-fg">{kpi.hint}</p>
                    </div>
                  );
                })}

                <div className="rounded-lg border border-lp-warning-border bg-lp-warning-soft p-4">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-medium text-lp-warning">Lỗi nghiêm trọng nhất</p>
                    <AlertTriangle className="h-4 w-4 shrink-0 text-lp-warning-mark" aria-hidden="true" />
                  </div>
                  <p className="mt-2 text-base leading-snug font-semibold text-lp-fg">
                    Chất lượng sản phẩm
                  </p>
                  <p className="mt-2 text-xs leading-relaxed text-lp-muted-fg">
                    <span className="font-lp-mono tabular-nums">18</span> lượt ·{' '}
                    <span className="font-lp-mono tabular-nums">28.6%</span> review hợp lệ
                  </p>
                </div>
              </div>

              <div className="mt-3 grid gap-3 md:grid-cols-12">
                <div className="rounded-xl border border-lp-border bg-lp-bg p-4 sm:p-5 md:col-span-7">
                  <p className="text-sm font-semibold text-lp-fg">Nhóm vấn đề khách hàng phản ánh</p>
                  <p className="mt-1 text-xs leading-relaxed text-lp-muted-fg">
                    Số lượt nhắc và tỉ lệ trên 63 review hợp lệ. Chọn một nhóm để xem bằng chứng gốc.
                  </p>

                  <div
                    className="mt-3 flex flex-col gap-1"
                    role="group"
                    aria-label="Các nhóm vấn đề, chọn để xem bằng chứng"
                  >
                    {ISSUE_GROUPS.map((group) => {
                      const isSelected = group.id === selected.id;
                      return (
                        <button
                          key={group.id}
                          type="button"
                          aria-pressed={isSelected}
                          onClick={() => setSelectedId(group.id)}
                          className={`group -mx-2 rounded-lg px-2 py-2 text-left transition-colors outline-none focus-visible:ring-2 focus-visible:ring-lp-ring ${
                            isSelected ? 'bg-lp-muted' : 'hover:bg-lp-muted/70'
                          }`}
                        >
                          <span className="flex items-baseline justify-between gap-3">
                            <span
                              className={`flex items-center gap-1.5 text-sm font-medium transition-colors ${
                                isSelected
                                  ? 'text-lp-fg'
                                  : 'text-lp-muted-fg group-hover:text-lp-fg'
                              }`}
                            >
                              {group.id === 'quality' && (
                                <AlertTriangle
                                  className="h-3.5 w-3.5 shrink-0 text-lp-warning-mark"
                                  aria-hidden="true"
                                />
                              )}
                              {group.label}
                            </span>
                            <span
                              className={`font-lp-mono shrink-0 text-xs tabular-nums transition-colors ${
                                isSelected ? 'text-lp-fg' : 'text-lp-muted-fg'
                              }`}
                            >
                              {group.count} · {group.percent.toFixed(1)}%
                            </span>
                          </span>
                          <span className="mt-2 block h-1.5 overflow-hidden rounded-full bg-lp-track">
                            <span
                              className={`block h-full rounded-full transition-colors duration-200 ${
                                isSelected
                                  ? 'bg-lp-primary'
                                  : 'bg-lp-primary/35 group-hover:bg-lp-primary/55'
                              }`}
                              style={{ width: `${(group.percent / MAX_PERCENT) * 100}%` }}
                            />
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="flex flex-col rounded-xl border border-lp-border bg-lp-muted/50 p-4 sm:p-5 md:col-span-5">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-semibold text-lp-fg">Bằng chứng gốc</p>
                    <span className="inline-flex items-center gap-1 rounded-md border border-lp-border bg-lp-bg px-2 py-0.5 text-xs text-lp-muted-fg">
                      <Quote className="h-3 w-3" aria-hidden="true" />
                      Nguyên văn
                    </span>
                  </div>

                  <div className="mt-4 flex flex-1 flex-col" aria-live="polite">
                    <div key={selected.id} className="animate-rp-fade flex flex-1 flex-col">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="inline-flex items-center rounded-md bg-lp-accent px-2 py-0.5 text-xs font-medium text-lp-accent-fg">
                          {selected.label}
                        </span>
                        <Stars rating={1} />
                      </div>
                      <blockquote className="mt-3 min-h-24 text-pretty text-base leading-relaxed text-lp-fg">
                        “{selected.quote}”
                      </blockquote>
                      <div className="mt-auto border-t border-lp-border pt-3">
                        <p className="text-xs leading-relaxed text-lp-muted-fg">
                          {selected.marketplace} · Phân loại {selected.variant} ·{' '}
                          <span className="font-lp-mono tabular-nums">{selected.date}</span>
                        </p>
                        <p className="mt-1 text-xs text-lp-muted-fg">
                          <span className="font-lp-mono tabular-nums">{selected.count}</span> lượt phản ánh ·{' '}
                          <span className="font-lp-mono tabular-nums">{selected.percent.toFixed(1)}%</span> review hợp lệ
                        </p>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 px-1 text-xs text-lp-muted-fg">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-1.5 w-1.5 rounded-full bg-lp-primary" aria-hidden="true" />
                  Đã lọc <span className="font-lp-mono tabular-nums">17</span> bình luận rác trước khi phân tích
                </span>
                <span>
                  <span className="font-lp-mono tabular-nums">63</span> review hợp lệ ·{' '}
                  <span className="font-lp-mono tabular-nums">67</span> lượt phản ánh
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ==================== TAB 1: DIAGNOSIS PREVIEW ==================== */

export function DiagnosisPreview() {
  const pipeline = [
    { label: 'Review nạp vào', value: '80', tone: 'default' },
    { label: 'Rác đã lọc', value: '17', tone: 'warning' },
    { label: 'Review hợp lệ', value: '63', tone: 'default' },
    { label: 'Tiêu cực', value: '38', tone: 'warning' },
  ] as const;

  const sentiment = [
    { label: 'Tích cực', count: 17, percent: 27.0, bar: 'bg-lp-primary' },
    { label: 'Trung tính', count: 8, percent: 12.7, bar: 'bg-lp-neutral-mark' },
    { label: 'Tiêu cực', count: 38, percent: 60.3, bar: 'bg-lp-warning-mark' },
  ];

  const rows = [
    {
      label: 'Chất lượng sản phẩm',
      count: 18,
      percent: 28.6,
      quote: 'Vải mỏng như giấy, giặt lần đầu đã xù lông và ra màu.',
    },
    {
      label: 'Kích cỡ / Form dáng',
      count: 12,
      percent: 19.0,
      quote: 'Mình 1m60 52kg đặt size M mà rộng thùng thình, tay áo dài quá tay.',
    },
    {
      label: 'Tư vấn & CSKH',
      count: 11,
      percent: 17.5,
      quote: 'Nhắn tin hỏi shop từ sáng tới tối không ai trả lời.',
    },
    {
      label: 'Giao hàng & Vận chuyển',
      count: 11,
      percent: 17.5,
      quote: 'Đặt gói giao nhanh mà gần 10 ngày mới tới, hộp bẹp góc.',
    },
  ];

  return (
    <PreviewShell
      title="Báo cáo chẩn đoán · Áo thun Cotton 250GSM"
      subtitle="Shopee · 02/11 – 13/12/2026"
      badge="63 review hợp lệ"
    >
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {pipeline.map((step) => (
          <div key={step.label} className="rounded-lg border border-lp-border bg-lp-muted/60 px-3 py-2.5">
            <p className="text-xs text-lp-muted-fg">{step.label}</p>
            <p
              className={`font-lp-mono mt-1.5 text-2xl leading-none font-semibold tabular-nums ${
                step.tone === 'warning' ? 'text-lp-warning' : 'text-lp-fg'
              }`}
            >
              {step.value}
            </p>
          </div>
        ))}
      </div>

      <div className="mt-5">
        <p className="text-sm font-semibold text-lp-fg">
          Phân bố cảm xúc trên <span className="font-lp-mono tabular-nums">63</span> review hợp lệ
        </p>
        <div
          className="mt-3 flex h-2.5 w-full overflow-hidden rounded-full bg-lp-track"
          role="img"
          aria-label="27.0% tích cực, 12.7% trung tính, 60.3% tiêu cực"
        >
          {sentiment.map((item) => (
            <span key={item.label} className={item.bar} style={{ width: `${item.percent}%` }} />
          ))}
        </div>
        <ul className="mt-3 grid gap-2 sm:grid-cols-3">
          {sentiment.map((item) => (
            <li key={item.label} className="flex items-center gap-2 text-xs text-lp-muted-fg">
              <span className={`h-2 w-2 shrink-0 rounded-full ${item.bar}`} aria-hidden="true" />
              <span className="text-lp-fg">{item.label}</span>
              <span className="font-lp-mono ml-auto tabular-nums">
                {item.count} · {item.percent.toFixed(1)}%
              </span>
            </li>
          ))}
        </ul>
      </div>

      <div className="mt-5 overflow-hidden rounded-lg border border-lp-border">
        <div className="flex items-center justify-between gap-3 border-b border-lp-border bg-lp-muted/60 px-4 py-2 text-xs font-medium text-lp-muted-fg">
          <span>Nhóm lỗi &amp; trích dẫn tiêu biểu</span>
          <span className="shrink-0">Lượt · Tỉ lệ</span>
        </div>
        <ul className="divide-y divide-lp-border">
          {rows.map((row) => (
            <li key={row.label} className="flex items-start justify-between gap-4 px-4 py-3">
              <div className="min-w-0">
                <p className="text-sm font-medium text-lp-fg">{row.label}</p>
                <p className="mt-1 line-clamp-1 text-xs text-lp-muted-fg">“{row.quote}”</p>
              </div>
              <span className="font-lp-mono shrink-0 text-xs tabular-nums text-lp-muted-fg">
                {row.count} · {row.percent.toFixed(1)}%
              </span>
            </li>
          ))}
        </ul>
      </div>
    </PreviewShell>
  );
}

/* ==================== TAB 2: COMPETITOR PREVIEW ==================== */

export function CompetitorPreview() {
  const products = [
    {
      tag: 'Shop của bạn',
      name: 'Áo thun Cotton 250GSM Oversize',
      meta: '63 review hợp lệ · 1–5 sao',
      dot: 'bg-lp-primary',
    },
    {
      tag: 'Đối thủ',
      name: 'Áo thun Basic Local Brand',
      meta: '14 review hợp lệ · 1–5 sao',
      dot: 'bg-lp-warning-mark',
    },
  ];

  const groups = [
    { label: 'Chất lượng sản phẩm', you: 28.6, rival: 50.0 },
    { label: 'Kích cỡ / Form dáng', you: 19.0, rival: 21.4 },
    { label: 'Mô tả không đúng thực tế', you: 12.7, rival: 21.4 },
    { label: 'Giao hàng & Vận chuyển', you: 17.5, rival: 21.4 },
    { label: 'Tư vấn & CSKH', you: 17.5, rival: 14.3 },
  ];

  const metrics = [
    { label: 'Điểm sức khỏe đánh giá', you: '34', rival: '18', hint: 'Shop bạn cao hơn 16 điểm' },
    { label: 'Tỉ lệ đánh giá tiêu cực', you: '60.3%', rival: '71.4%', hint: 'Shop bạn thấp hơn 11.1%' },
  ];

  return (
    <PreviewShell
      title="So sánh trực tiếp với đối thủ"
      subtitle="Cùng ngành · Áo thun nam · 02/11 – 13/12/2026"
      badge="2 sản phẩm"
    >
      <div className="grid gap-2 sm:grid-cols-2">
        {products.map((product) => (
          <div key={product.tag} className="rounded-lg border border-lp-border bg-lp-muted/60 p-3.5">
            <p className="flex items-center gap-1.5 text-xs font-medium text-lp-muted-fg">
              <span className={`h-2 w-2 shrink-0 rounded-full ${product.dot}`} aria-hidden="true" />
              {product.tag}
            </p>
            <p className="mt-1.5 text-sm font-semibold text-lp-fg">{product.name}</p>
            <p className="mt-0.5 text-xs text-lp-muted-fg">{product.meta}</p>
          </div>
        ))}
      </div>

      <div className="mt-3 grid gap-2 sm:grid-cols-3">
        {metrics.map((metric) => (
          <div key={metric.label} className="rounded-lg border border-lp-border bg-lp-bg p-3.5">
            <p className="text-xs font-medium text-lp-muted-fg">{metric.label}</p>
            <p className="mt-1.5 flex flex-wrap items-baseline gap-x-1.5">
              <span className="font-lp-mono text-xl leading-none font-semibold tabular-nums text-lp-primary">
                {metric.you}
              </span>
              <span className="text-xs text-lp-muted-fg">so với</span>
              <span className="font-lp-mono text-xl leading-none font-semibold tabular-nums text-lp-warning">
                {metric.rival}
              </span>
            </p>
            <p className="mt-2 text-xs text-lp-muted-fg">{metric.hint}</p>
          </div>
        ))}
        <div className="rounded-lg border border-lp-border bg-lp-bg p-3.5">
          <p className="text-xs font-medium text-lp-muted-fg">Lỗi #1 của cả hai bên</p>
          <p className="mt-1.5 text-base leading-snug font-semibold text-lp-fg">Chất lượng sản phẩm</p>
          <p className="mt-2 text-xs text-lp-muted-fg">
            Shop bạn <span className="font-lp-mono tabular-nums">28.6%</span> · Đối thủ{' '}
            <span className="font-lp-mono tabular-nums">50.0%</span>
          </p>
        </div>
      </div>

      <div className="mt-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm font-semibold text-lp-fg">Tỉ lệ nhắc lỗi theo từng nhóm</p>
          <div className="flex items-center gap-4 text-xs text-lp-muted-fg">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-lp-primary" aria-hidden="true" />
              Shop của bạn
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-lp-warning-mark" aria-hidden="true" />
              Đối thủ
            </span>
          </div>
        </div>

        <ul className="mt-3 flex flex-col gap-3">
          {groups.map((group) => (
            <li key={group.label}>
              <div className="flex items-baseline justify-between gap-3">
                <span className="text-sm text-lp-fg">{group.label}</span>
                <span className="font-lp-mono shrink-0 text-xs tabular-nums">
                  <span className="text-lp-primary">{group.you.toFixed(1)}%</span>
                  <span className="text-lp-muted-fg"> / </span>
                  <span className="text-lp-warning">{group.rival.toFixed(1)}%</span>
                </span>
              </div>
              <div className="mt-1.5 flex flex-col gap-1" aria-hidden="true">
                <span className="block h-1.5 overflow-hidden rounded-full bg-lp-track">
                  <span
                    className="block h-full rounded-full bg-lp-primary"
                    style={{ width: `${(group.you / 50) * 100}%` }}
                  />
                </span>
                <span className="block h-1.5 overflow-hidden rounded-full bg-lp-track">
                  <span
                    className="block h-full rounded-full bg-lp-warning-mark"
                    style={{ width: `${(group.rival / 50) * 100}%` }}
                  />
                </span>
              </div>
            </li>
          ))}
        </ul>
      </div>

      <div className="mt-5 grid gap-2 sm:grid-cols-2">
        <div className="rounded-lg border border-lp-border bg-lp-accent p-3.5">
          <p className="flex items-center gap-1.5 text-xs font-semibold text-lp-accent-fg">
            <TrendingUp className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            Cơ hội vượt mặt đối thủ
          </p>
          <p className="mt-1.5 text-xs leading-relaxed text-lp-fg">
            Chất lượng sản phẩm: đối thủ bị chê <span className="font-lp-mono tabular-nums">50.0%</span>, shop bạn{' '}
            <span className="font-lp-mono tabular-nums">28.6%</span>. Đưa ảnh cận đường may và tem thành phần lên đầu trang sản phẩm.
          </p>
        </div>
        <div className="rounded-lg border border-lp-warning-border bg-lp-warning-soft p-3.5">
          <p className="flex items-center gap-1.5 text-xs font-semibold text-lp-warning">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            Cần cải thiện trước khi chạy quảng cáo
          </p>
          <p className="mt-1.5 text-xs leading-relaxed text-lp-fg">
            Tư vấn &amp; CSKH: shop bạn bị nhắc <span className="font-lp-mono tabular-nums">17.5%</span>, đối thủ{' '}
            <span className="font-lp-mono tabular-nums">14.3%</span>. Rút thời gian phản hồi chat xuống dưới 15 phút.
          </p>
        </div>
      </div>
    </PreviewShell>
  );
}

/* ==================== TAB 3: BEFORE VS AFTER PROGRESS PREVIEW ==================== */

export function ProgressPreview({ onOpenOptimizer }: { onOpenOptimizer: () => void }) {
  const rows = [
    { category: 'Đóng gói & Bảo quản', before: 28.0, after: 6.5, delta: -21.5 },
    { category: 'Chất lượng sản phẩm', before: 24.5, after: 14.0, delta: -10.5 },
    { category: 'Kích cỡ / Form dáng', before: 19.0, after: 11.2, delta: -7.8 },
    { category: 'Giao hàng & Vận chuyển', before: 15.4, after: 14.8, delta: -0.6 },
  ];

  return (
    <PreviewShell
      title="Theo dõi Trước – Sau · Áo thun Cotton 250GSM"
      subtitle="Tự gom theo link Shopee · Lần 1 (10/11) → Lần 2 (12/12)"
      badge="2 đợt quét"
    >
      <div className="grid gap-2.5 sm:grid-cols-3">
        <div className="rounded-lg border border-lp-border bg-lp-muted/60 p-3.5">
          <p className="text-xs font-medium text-lp-muted-fg">Điểm sức khỏe đánh giá</p>
          <p className="font-lp-mono mt-1.5 flex items-baseline gap-1.5 tabular-nums">
            <span className="text-sm text-lp-muted-fg">38</span>
            <span className="text-xs text-lp-muted-fg">→</span>
            <span className="text-2xl leading-none font-semibold text-lp-primary">71</span>
            <span className="ml-auto rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">
              +33 điểm
            </span>
          </p>
          <p className="mt-1.5 text-xs text-lp-muted-fg">Cải thiện rõ sau khi đổi hộp &amp; bảng size</p>
        </div>

        <div className="rounded-lg border border-lp-border bg-lp-muted/60 p-3.5">
          <p className="text-xs font-medium text-lp-muted-fg">Tỉ lệ đánh giá tiêu cực</p>
          <p className="font-lp-mono mt-1.5 flex items-baseline gap-1.5 tabular-nums">
            <span className="text-sm text-lp-muted-fg">54.2%</span>
            <span className="text-xs text-lp-muted-fg">→</span>
            <span className="text-2xl leading-none font-semibold text-lp-fg">22.8%</span>
            <span className="ml-auto rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">
              -31.4%
            </span>
          </p>
          <p className="mt-1.5 text-xs text-lp-muted-fg">Giảm hơn một nửa đánh giá 1–2 sao</p>
        </div>

        <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 p-3.5">
          <p className="text-xs font-semibold text-emerald-900">Nhóm lỗi giảm mạnh nhất</p>
          <p className="mt-1.5 text-sm font-semibold text-lp-fg">Đóng gói &amp; Bảo quản</p>
          <p className="font-lp-mono mt-1 text-xs font-semibold tabular-nums text-emerald-800">
            28.0% → 6.5% (-21.5 điểm %)
          </p>
        </div>
      </div>

      <div className="mt-5 overflow-hidden rounded-lg border border-lp-border">
        <div className="grid grid-cols-[minmax(0,1fr)_auto_auto_auto] gap-3 border-b border-lp-border bg-lp-muted/60 px-4 py-2 text-xs font-medium text-lp-muted-fg">
          <span>Nhóm lỗi theo đợt quét</span>
          <span className="text-right">Trước</span>
          <span className="text-right">Sau</span>
          <span className="text-right">Biến động</span>
        </div>
        <ul className="divide-y divide-lp-border">
          {rows.map((row) => (
            <li
              key={row.category}
              className="grid grid-cols-[minmax(0,1fr)_auto_auto_auto] items-center gap-3 px-4 py-3 text-xs"
            >
              <div className="min-w-0">
                <p className="truncate font-medium text-lp-fg">{row.category}</p>
                <div className="mt-1.5 flex items-center gap-1.5">
                  <span className="h-1.5 w-24 overflow-hidden rounded-full bg-lp-track">
                    <span
                      className="block h-full rounded-full bg-slate-400"
                      style={{ width: `${(row.before / 30) * 100}%` }}
                    />
                  </span>
                  <span className="h-1.5 w-24 overflow-hidden rounded-full bg-lp-track">
                    <span
                      className="block h-full rounded-full bg-lp-primary"
                      style={{ width: `${(row.after / 30) * 100}%` }}
                    />
                  </span>
                </div>
              </div>
              <span className="font-lp-mono text-right tabular-nums text-lp-muted-fg">
                {row.before.toFixed(1)}%
              </span>
              <span className="font-lp-mono text-right font-semibold tabular-nums text-lp-fg">
                {row.after.toFixed(1)}%
              </span>
              <span className="font-lp-mono rounded-full bg-emerald-50 px-2 py-0.5 text-right font-semibold tabular-nums text-emerald-800">
                {row.delta.toFixed(1)}đ%
              </span>
            </li>
          ))}
        </ul>
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-lp-border bg-lp-muted/50 px-3.5 py-2.5 text-xs">
        <span className="text-lp-muted-fg">
          Quét định kỳ hàng tháng cùng 1 link sản phẩm để kiểm chứng hiệu quả đổi xưởng, hộp đóng gói và mô tả.
        </span>
        <button
          type="button"
          onClick={onOpenOptimizer}
          className="inline-flex shrink-0 items-center gap-1 font-medium text-lp-primary underline-offset-4 hover:underline"
        >
          Xem tối ưu SEO &amp; CSKH
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>
    </PreviewShell>
  );
}

/* ==================== TAB 3 (ALT): PRACTICAL VISION AI PHOTO PREVIEW ==================== */

const SAMPLE_PUBLIC_REPLY =
  'Chào bạn, shop rất tiếc về tình trạng bề mặt vải xù lông và vết bẩn trên áo. Shop đã chuyển phản ánh sang bộ phận QC kiểm tra lại lô hàng tối màu và gia cố hộp đóng gói; mời bạn nhắn tin mã đơn qua khung chat để CSKH hỗ trợ nhanh theo chính sách của sàn nhé.';

const SAMPLE_ZALO_NOTE =
  '[QC / HÀNG - NGHIÊM TRỌNG] Lô áo Đen XL phát hiện xù lông bề mặt vải + vết ố dưới cổ áo kèm hộp carton móp góc.\n- Ưu tiên rà lại chất lượng lô vải tối màu, khâu kiểm hàng trước khi gói và bọc thêm chống sốc cho hộp carton.';

export function PhotoPreview({ onOpenOptimizer }: { onOpenOptimizer: () => void }) {
  const [copiedId, setCopiedId] = useState<'reply' | 'zalo' | null>(null);

  const handleCopy = (id: 'reply' | 'zalo', text: string) => {
    void navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedId(id);
    window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1600);
  };

  return (
    <PreviewShell
      title="Soi ảnh lỗi & Xử lý 1–2 sao (Vision AI)"
      subtitle="Ảnh gom tự động từ Extension · Đánh giá 1 sao · Shopee"
      badge="Phân loại Đen, XL"
    >
      <div className="grid gap-5 sm:grid-cols-[minmax(0,0.72fr)_minmax(0,1fr)]">
        <div className="flex flex-col gap-3">
          <figure className="relative w-full max-w-xs self-start overflow-hidden rounded-lg border border-lp-border bg-lp-muted sm:max-w-none">
            <div className="relative aspect-[3/4]">
              <img
                src="/review-photo.jpg"
                alt="Ảnh đánh giá 1 sao khách gửi: áo thun tối màu bị xù lông ngực áo, có vết ố dưới cổ áo và hộp carton phía sau bị móp góc"
                loading="lazy"
                className="h-full w-full object-cover"
              />
            </div>
            <figcaption className="absolute top-3 left-3 inline-flex items-center gap-1.5 rounded-md border border-lp-border bg-lp-bg/92 px-2 py-1 text-xs font-medium text-lp-fg backdrop-blur-sm">
              Ảnh 1 sao · Gom tự động
            </figcaption>
          </figure>

          <div className="rounded-lg border border-lp-border bg-lp-muted/50 p-3 text-xs">
            <p className="font-medium text-lp-muted-fg">Gợi ý khâu ưu tiên rà soát</p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              <span className="rounded-full border border-red-200 bg-red-50 px-2 py-0.5 text-[11px] font-semibold text-red-800">
                Chất lượng hàng / QC · 1
              </span>
              <span className="rounded-full border border-lp-warning-border bg-lp-warning-soft px-2 py-0.5 text-[11px] font-semibold text-lp-warning">
                Vận chuyển &amp; Chống sốc · 1
              </span>
            </div>
          </div>
        </div>

        <div className="flex flex-col gap-3">
          <div className="rounded-lg border border-lp-border bg-lp-muted/50 p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-semibold text-lp-fg">Chất lượng sản phẩm</p>
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="rounded-full border border-red-200 bg-red-50 px-2 py-0.5 text-[11px] font-semibold text-red-800">
                  Chất lượng hàng / QC
                </span>
                <span className="rounded bg-red-100 px-1.5 py-0.5 text-[11px] font-semibold text-red-800">
                  Nghiêm trọng
                </span>
              </div>
            </div>
            <p className="mt-2 text-xs leading-relaxed text-lp-muted-fg">
              <strong className="text-lp-fg">Bằng chứng trên ảnh:</strong> Bề mặt vải ngực áo nổi hạt xù lông, xuất hiện vết ố sáng ngay dưới viền cổ và góc hộp carton phía sau bị móp khi giao.
            </p>
          </div>

          <div className="rounded-lg border border-lp-border bg-lp-accent p-3.5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold text-lp-accent-fg">
                Mẫu trả lời công khai dưới đánh giá 1 sao
              </p>
              <button
                type="button"
                onClick={() => handleCopy('reply', SAMPLE_PUBLIC_REPLY)}
                className="inline-flex cursor-pointer items-center gap-1 rounded border border-lp-border bg-lp-bg px-2 py-0.5 text-[11px] font-medium text-lp-fg hover:bg-lp-muted"
              >
                {copiedId === 'reply' ? (
                  <>
                    <Check className="h-3 w-3 text-lp-primary" aria-hidden="true" />
                    Đã chép
                  </>
                ) : (
                  <>
                    <Copy className="h-3 w-3" aria-hidden="true" />
                    Sao chép
                  </>
                )}
              </button>
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-lp-fg">{SAMPLE_PUBLIC_REPLY}</p>
          </div>

          <div className="rounded-lg border border-lp-border bg-lp-muted/50 p-3.5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold text-lp-fg">Tin nhắn báo nhóm Zalo kho / xưởng</p>
              <button
                type="button"
                onClick={() => handleCopy('zalo', SAMPLE_ZALO_NOTE)}
                className="inline-flex cursor-pointer items-center gap-1 rounded border border-lp-border bg-lp-bg px-2 py-0.5 text-[11px] font-medium text-lp-fg hover:bg-lp-muted"
              >
                {copiedId === 'zalo' ? (
                  <>
                    <Check className="h-3 w-3 text-lp-primary" aria-hidden="true" />
                    Đã chép
                  </>
                ) : (
                  <>
                    <Copy className="h-3 w-3" aria-hidden="true" />
                    Gửi Zalo
                  </>
                )}
              </button>
            </div>
            <pre className="mt-1.5 font-sans text-xs leading-relaxed whitespace-pre-wrap text-lp-muted-fg">
              {SAMPLE_ZALO_NOTE}
            </pre>
            <button
              type="button"
              onClick={onOpenOptimizer}
              className="mt-3 inline-flex items-center gap-1.5 rounded-md text-xs font-medium text-lp-primary underline-offset-4 transition-colors outline-none hover:text-lp-primary-hover hover:underline"
            >
              Xem thêm tối ưu mô tả &amp; CSKH
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>
    </PreviewShell>
  );
}

/* ==================== TAB 4: OPTIMIZER PREVIEW ==================== */

const SUGGESTED_TITLE =
  'Áo Thun Cotton 250GSM Oversize Nam Nữ — Vải dày dặn, đường may 2 kim, tem thành phần rõ ràng';

const OPTIMIZER_EDITS = [
  'Thêm “250GSM” và “đường may 2 kim” vào đầu tiêu đề sản phẩm',
  'Bổ sung bảng size đo thực tế: dài áo, ngang ngực, dài tay',
  'Ghi rõ tỷ lệ thành phần vải và ảnh chụp ánh sáng tự nhiên',
];

const REPLY_TEMPLATE =
  'Shop rất tiếc vì trải nghiệm chưa trọn vẹn ạ. Toàn bộ lô hàng mới đều được shop kiểm tra QC 2 bước trước khi xuất kho. Với đơn hàng hiện tại, shop xin hỗ trợ đổi mới hoặc hoàn tiền nhanh qua Shopee — bạn nhắn tin trực tiếp để đội ngũ CSKH xử lý ngay nhé!';

function ScoreCard({ label, value, highlight }: { label: string; value: number; highlight?: boolean }) {
  return (
    <div className="rounded-lg border border-lp-border bg-lp-muted/60 p-3.5">
      <div className="flex items-baseline justify-between gap-2">
        <p className="text-xs text-lp-muted-fg">{label}</p>
        <p className="font-lp-mono text-lg leading-none font-semibold tabular-nums">
          <span className={highlight ? 'text-lp-primary' : 'text-lp-fg'}>{value}</span>
          <span className="text-xs font-medium text-lp-muted-fg">/100</span>
        </p>
      </div>
      <div className="mt-2.5 h-1.5 overflow-hidden rounded-full bg-lp-track" aria-hidden="true">
        <span
          className={`block h-full rounded-full ${highlight ? 'bg-lp-primary' : 'bg-lp-muted-fg'}`}
          style={{ width: `${value}%` }}
        />
      </div>
    </div>
  );
}

export function OptimizerPreview() {
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'error'>('idle');
  const resetTimer = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (resetTimer.current) window.clearTimeout(resetTimer.current);
    };
  }, []);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(REPLY_TEMPLATE);
      setCopyState('copied');
    } catch {
      setCopyState('error');
    }
    if (resetTimer.current) window.clearTimeout(resetTimer.current);
    resetTimer.current = window.setTimeout(() => setCopyState('idle'), 2400);
  }

  return (
    <PreviewShell
      title="Tối ưu nội dung từ đánh giá thật"
      subtitle="Áo thun Cotton 250GSM Oversize · 18 phản ánh về chất lượng"
      badge="SEO & CSKH"
    >
      <div className="grid gap-2 sm:grid-cols-2">
        <ScoreCard label="Điểm nội dung hiện tại" value={58} />
        <ScoreCard label="Sau khi áp dụng gợi ý" value={86} highlight />
      </div>

      <div className="mt-4 rounded-lg border border-lp-border p-4">
        <div className="flex items-center justify-between gap-2">
          <p className="text-sm font-semibold text-lp-fg">Tiêu đề &amp; mô tả gợi ý</p>
          <span className="shrink-0 rounded-md bg-lp-accent px-2 py-0.5 text-xs font-medium text-lp-accent-fg">
            Chuẩn SEO
          </span>
        </div>
        <p className="mt-3 text-xs font-medium text-lp-muted-fg">Tiêu đề đề xuất</p>
        <p className="mt-1 rounded-md border border-lp-border bg-lp-muted/60 px-3 py-2.5 text-sm leading-relaxed text-lp-fg">
          {SUGGESTED_TITLE}
        </p>
        <ul className="mt-3 flex flex-col gap-2">
          {OPTIMIZER_EDITS.map((edit) => (
            <li key={edit} className="flex items-start gap-2 text-xs leading-relaxed text-lp-muted-fg">
              <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-lp-primary" strokeWidth={2.5} aria-hidden="true" />
              {edit}
            </li>
          ))}
        </ul>
      </div>

      <div className="mt-3 rounded-lg border border-lp-border p-4">
        <div className="flex items-center justify-between gap-2">
          <p className="text-sm font-semibold text-lp-fg">Mẫu trả lời đánh giá 1 sao</p>
          <button
            type="button"
            onClick={() => void handleCopy()}
            className="inline-flex h-8 min-w-28 shrink-0 items-center justify-center gap-1.5 rounded-lg border border-lp-border bg-lp-bg px-2.5 text-xs font-medium text-lp-fg transition-colors hover:bg-lp-muted"
          >
            {copyState === 'copied' ? (
              <Check className="h-3.5 w-3.5 text-lp-primary" aria-hidden="true" />
            ) : (
              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            {copyState === 'copied' ? 'Đã sao chép' : 'Sao chép'}
          </button>
        </div>
        <p className="mt-3 rounded-md border border-lp-border bg-lp-muted/60 px-3 py-2.5 text-sm leading-relaxed text-lp-fg">
          {REPLY_TEMPLATE}
        </p>
        <p
          role="status"
          aria-live="polite"
          className={`mt-2 text-xs leading-relaxed ${
            copyState === 'error' ? 'text-lp-warning' : 'text-lp-muted-fg'
          }`}
        >
          {copyState === 'copied'
            ? 'Đã sao chép mẫu trả lời vào bộ nhớ tạm.'
            : copyState === 'error'
              ? 'Trình duyệt không cho phép sao chép. Hãy bôi đen và sao chép thủ công.'
              : 'Cá nhân hóa tên khách và mã đơn trước khi phản hồi trên sàn.'}
        </p>
      </div>
    </PreviewShell>
  );
}

/* ==================== DEEP DIVE: SPAM FILTER + EVIDENCE ==================== */

export function SpamFilterPreview() {
  const reviews = [
    {
      id: 'coin',
      rating: 5,
      text: 'Shop giao nhanh, áo đẹp lắm ạ. Hình ảnh mang tính chất nhận xu nhé!',
      status: 'excluded' as const,
      reason: 'Nhận xu',
      note: 'Mẫu câu cày xu phổ biến, không có thông tin đánh giá sản phẩm',
    },
    {
      id: 'duplicate',
      rating: 5,
      text: 'Sản phẩm tuyệt vời ạ',
      status: 'excluded' as const,
      reason: 'Trùng lặp',
      note: 'Trùng nguyên văn nội dung với bình luận trước đó',
    },
    {
      id: 'short',
      rating: 5,
      text: 'Ok tốt lắm giao nhanh',
      status: 'excluded' as const,
      reason: 'Quá ngắn',
      note: 'Bình luận quá ngắn / sáo rỗng, chưa đủ ngữ cảnh để phân loại',
    },
    {
      id: 'fabric',
      rating: 1,
      text: 'Vải mỏng như giấy, giặt lần đầu đã xù lông và ra màu.',
      status: 'kept' as const,
      reason: 'Giữ lại',
      note: 'Xếp vào nhóm Chất lượng sản phẩm',
    },
    {
      id: 'shipping',
      rating: 2,
      text: 'Đặt gói giao nhanh mà gần 10 ngày mới tới, hộp thì bẹp góc.',
      status: 'kept' as const,
      reason: 'Giữ lại',
      note: 'Xếp vào nhóm Giao hàng & Vận chuyển',
    },
  ];

  return (
    <PreviewShell
      title="Lọc rác trước khi phân tích"
      subtitle="80 review nạp vào · 02/11 – 13/12/2026"
      badge="17 bị loại"
    >
      <div className="flex flex-wrap items-center gap-2">
        <div className="rounded-lg border border-lp-border bg-lp-muted/60 px-3 py-2">
          <p className="text-xs text-lp-muted-fg">Review nạp vào</p>
          <p className="font-lp-mono mt-0.5 text-xl leading-none font-semibold tabular-nums text-lp-fg">80</p>
        </div>
        <span className="text-lp-muted-fg" aria-hidden="true">→</span>
        <div className="rounded-lg border border-lp-warning-border bg-lp-warning-soft px-3 py-2">
          <p className="text-xs text-lp-warning">Rác đã loại</p>
          <p className="font-lp-mono mt-0.5 text-xl leading-none font-semibold tabular-nums text-lp-warning">−17</p>
        </div>
        <span className="text-lp-muted-fg" aria-hidden="true">→</span>
        <div className="rounded-lg border border-lp-border bg-lp-accent px-3 py-2">
          <p className="text-xs text-lp-accent-fg">Review hợp lệ</p>
          <p className="font-lp-mono mt-0.5 text-xl leading-none font-semibold tabular-nums text-lp-accent-fg">63</p>
        </div>
      </div>

      <ul className="mt-4 divide-y divide-lp-border overflow-hidden rounded-lg border border-lp-border">
        {reviews.map((review) => (
          <li key={review.id} className="flex items-start justify-between gap-3 px-3.5 py-3 sm:gap-4 sm:px-4">
            <div className="min-w-0">
              <Stars rating={review.rating} size="xs" />
              <p
                className={`mt-1.5 text-sm leading-relaxed ${
                  review.status === 'excluded'
                    ? 'text-lp-muted-fg'
                    : 'font-medium text-lp-fg'
                }`}
              >
                “{review.text}”
              </p>
              <p className="mt-1 text-xs text-lp-muted-fg">{review.note}</p>
            </div>
            <span
              className={`mt-0.5 shrink-0 rounded-md border px-2 py-0.5 text-xs font-medium whitespace-nowrap ${
                review.status === 'excluded'
                  ? 'border-lp-warning-border bg-lp-warning-soft text-lp-warning'
                  : 'border-transparent bg-lp-accent text-lp-accent-fg'
              }`}
            >
              {review.reason}
            </span>
          </li>
        ))}
      </ul>

      <p className="mt-3 text-xs leading-relaxed text-lp-muted-fg">
        <span className="font-lp-mono tabular-nums">17</span> bình luận bị loại khỏi phân tích. Lý do của từng bình luận được lưu trong bảng kiểm chứng để bạn mở xem bất cứ lúc nào.
      </p>
    </PreviewShell>
  );
}

export function EvidencePreview() {
  const quotes = [
    {
      rating: 1,
      text: 'Vải mỏng như giấy, giặt lần đầu đã xù lông và ra màu. Nhìn hình tưởng dày dặn lắm, nhận hàng thất vọng toàn tập.',
      meta: 'Shopee · Đen, XL · 12/11/2026',
    },
    {
      rating: 2,
      text: 'Hình quảng cáo dày dặn, thực tế mỏng tang, đưa lên đèn là thấy ánh màu áo bên trong.',
      meta: 'TikTok Shop · Trắng, M · 03/11/2026',
    },
    {
      rating: 1,
      text: 'Mặc thử mới thấy đường may tay lệch hẳn một bên, chỉ chực bung ra sau hai lần giặt.',
      meta: 'Shopee · Xanh rêu, L · 19/11/2026',
    },
  ];

  return (
    <div className="flex h-full w-full flex-col rounded-xl border border-lp-border bg-lp-bg p-4 shadow-[0_18px_40px_-28px_rgba(15,23,42,0.35)]">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-semibold text-lp-fg">Bằng chứng gốc</p>
        <span className="font-lp-mono rounded-md bg-lp-accent px-2 py-0.5 text-xs tabular-nums text-lp-accent-fg">
          18 · 28.6%
        </span>
      </div>
      <p className="mt-1 text-xs text-lp-muted-fg">Nhóm lỗi: Chất lượng sản phẩm</p>

      <ul className="mt-3 flex flex-1 flex-col justify-center gap-2.5">
        {quotes.map((q) => (
          <li key={q.text} className="rounded-lg border border-lp-border bg-lp-muted/50 p-3">
            <Stars rating={q.rating} size="xs" />
            <p className="mt-2 text-sm leading-relaxed text-lp-fg">“{q.text}”</p>
            <p className="mt-2 text-xs text-lp-muted-fg">{q.meta}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}

/* ==================== 3-STEP WORKFLOW MINI MOCKS (REAL INGESTION) ==================== */

const STEP_CARD =
  'rounded-xl border border-lp-border bg-lp-bg p-3.5 shadow-[0_18px_40px_-28px_rgba(15,23,42,0.35)]';

export function IngestDataMock() {
  return (
    <div className={STEP_CARD}>
      <p className="text-xs font-medium text-lp-muted-fg">Chọn nguồn đánh giá</p>
      <div className="mt-2 space-y-1.5">
        <div className="flex items-center gap-2 rounded-lg border border-lp-primary/30 bg-lp-accent px-2.5 py-1.5">
          <Chrome className="h-3.5 w-3.5 shrink-0 text-lp-accent-fg" aria-hidden="true" />
          <span className="truncate text-xs font-medium text-lp-accent-fg">
            Tiện ích Edge / Chrome (1-click)
          </span>
        </div>
        <div className="flex items-center gap-2 rounded-lg border border-lp-border bg-lp-muted/60 px-2.5 py-1.5">
          <FileSpreadsheet className="h-3.5 w-3.5 shrink-0 text-lp-muted-fg" aria-hidden="true" />
          <span className="truncate text-xs text-lp-fg">Tải CSV / Excel hoặc dán text</span>
        </div>
      </div>
      <p className="mt-2.5 inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-md bg-lp-primary text-xs font-medium text-lp-primary-fg">
        <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
        Phân tích ngay
      </p>
    </div>
  );
}

export function PipelineMock() {
  const rows = [
    { icon: Inbox, label: 'Đọc review', value: '80' },
    { icon: Filter, label: 'Loại bình luận rác', value: '−17' },
    { icon: Layers, label: 'Phân loại nhóm lỗi', value: '7' },
  ];
  return (
    <div className={STEP_CARD}>
      <p className="text-xs font-medium text-lp-muted-fg">Đang phân tích</p>
      <ul className="mt-2.5 flex flex-col gap-2">
        {rows.map((row) => {
          const Icon = row.icon;
          return (
            <li
              key={row.label}
              className="flex items-center gap-2 rounded-lg border border-lp-border bg-lp-muted/50 px-2.5 py-2"
            >
              <Icon className="h-3.5 w-3.5 shrink-0 text-lp-muted-fg" aria-hidden="true" />
              <span className="text-xs text-lp-fg">{row.label}</span>
              <span className="font-lp-mono ml-auto text-xs font-semibold tabular-nums text-lp-fg">
                {row.value}
              </span>
            </li>
          );
        })}
      </ul>
      <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-lp-track" aria-hidden="true">
        <span className="block h-full w-full rounded-full bg-lp-primary" />
      </div>
    </div>
  );
}

export function ReportMock() {
  return (
    <div className={STEP_CARD}>
      <p className="text-xs font-medium text-lp-muted-fg">Báo cáo đã sẵn sàng</p>
      <p className="mt-2 text-sm font-semibold text-lp-fg">Lỗi #1 · Chất lượng sản phẩm</p>
      <div className="mt-2 flex items-center gap-2">
        <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-lp-track" aria-hidden="true">
          <span className="block h-full w-[28.6%] rounded-full bg-lp-primary" />
        </span>
        <span className="font-lp-mono text-xs tabular-nums text-lp-fg">28.6%</span>
      </div>
      <p className="mt-3 rounded-lg bg-lp-accent px-3 py-2 text-xs leading-relaxed text-lp-accent-fg">
        Gợi ý: thêm ảnh cận đường may và tem thành phần vào đầu trang sản phẩm.
      </p>
    </div>
  );
}
