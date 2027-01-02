import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BarChart3,
  Check,
  CheckCircle2,
  Compass,
  Copy,
  ExternalLink,
  Eye,
  Filter,
  Flame,
  Globe,
  Layers,
  LayoutList,
  Lightbulb,
  Loader2,
  MessageSquareText,
  Presentation,
  Quote,
  ShieldCheck,
  Sparkles,
  Star,
  Table2,
  ThumbsUp,
  XCircle,
} from 'lucide-react';
import { fetchPublicShare } from '../api';
import type {
  PublicMarketReport,
  PublicSessionReport,
  PublicShareResponse,
  SentimentKey,
} from '../types';
import { detectPlatform } from '../utils/analytics';
import { localTime } from '../utils/billing';
import { getNextTabKey } from '../utils/reportView';
import { MarketPlaybookSections } from './MarketPlaybookSections';

interface PublicReportViewProps {
  token: string;
  isSignedIn: boolean;
  onStartFree: () => void;
  onGoHome: () => void;
}

type SessionTabKey = 'actions' | 'pains' | 'evidence';
type PainViewKey = 'bars' | 'heatmap';

const SESSION_TAB_KEYS: readonly SessionTabKey[] = ['actions', 'pains', 'evidence'];
const PAIN_VIEW_KEYS: readonly PainViewKey[] = ['bars', 'heatmap'];

function heatCellClass(pct: number): string {
  if (pct >= 25) return 'bg-red-100 text-red-900 font-bold';
  if (pct >= 12) return 'bg-amber-100/90 text-amber-950 font-semibold';
  if (pct > 0) return 'bg-blue-50 text-slate-800';
  return 'bg-slate-50/70 text-slate-400';
}

function safeHref(raw?: string): string | null {
  if (!raw) return null;
  try {
    const u = new URL(raw);
    if (!['https:', 'http:'].includes(u.protocol) || u.username || u.password) return null;
    return u.href;
  } catch {
    return null;
  }
}

function computePublicHealth(negPct: number) {
  const score = Math.max(0, Math.min(100, Math.round(100 - negPct * 1.15)));
  if (score >= 80) return { score, label: 'Rất tốt', style: 'border-emerald-200 bg-emerald-50 text-emerald-800' };
  if (score >= 65) return { score, label: 'Khá ổn định', style: 'border-blue-200 bg-blue-50 text-[var(--color-primary)]' };
  if (score >= 45) return { score, label: 'Cần tối ưu', style: 'border-amber-200 bg-amber-50 text-amber-800' };
  return { score, label: 'Báo động đỏ', style: 'border-red-200 bg-red-50 text-red-700' };
}

function PublicSessionBody({ report }: { report: PublicSessionReport }) {
  const platform = detectPlatform(report.source_url, report.product_title);
  const health = computePublicHealth(report.kpis.negative_pct);
  const source = safeHref(report.source_url);
  const maxPainPct = Math.max(1, ...report.pain_points.map((p) => p.percentage));

  const [activeTab, setActiveTab] = useState<SessionTabKey>('actions');
  const [viewMode, setViewMode] = useState<'tabs' | 'all'>('tabs');
  const [sentimentFilter, setSentimentFilter] = useState<'all' | SentimentKey>('all');
  const [visibleReviewsCount, setVisibleReviewsCount] = useState<number>(8);
  const [copiedRecIdx, setCopiedRecIdx] = useState<number | null>(null);
  const tabRefs = useRef<Partial<Record<SessionTabKey, HTMLButtonElement | null>>>({});

  const verdict =
    report.kpis.negative_pct >= 28
      ? { label: 'Rủi ro cao — Xử lý gốc trước khi đẩy Ads', tone: 'avoid' as const }
      : report.kpis.negative_pct >= 12
        ? { label: 'Cẩn trọng — Xử lý top lỗi để giảm hoàn', tone: 'caution' as const }
        : { label: 'Sức khỏe tốt — Có thể đẩy mạnh bán', tone: 'good' as const };

  const filteredReviews = useMemo(() => {
    if (sentimentFilter === 'all') return report.reviews;
    return report.reviews.filter((r) => r.sentiment === sentimentFilter);
  }, [report.reviews, sentimentFilter]);

  const handleCopyFix = async (idx: number, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedRecIdx(idx);
      window.setTimeout(() => setCopiedRecIdx((prev) => (prev === idx ? null : prev)), 1800);
    } catch {
      // Clipboard blocked silently on restricted browsers
    }
  };

  const handleSessionTabKeyDown = (
    event: React.KeyboardEvent<HTMLButtonElement>,
    current: SessionTabKey,
  ) => {
    const next = getNextTabKey(SESSION_TAB_KEYS, current, event.key);
    if (!next) return;
    event.preventDefault();
    setActiveTab(next);
    setViewMode('tabs');
    tabRefs.current[next]?.focus();
  };

  const isVisible = (key: SessionTabKey) => viewMode === 'all' || activeTab === key;

  return (
    <div className="space-y-5">
      {/* Unified Swiss Bento Executive Hero */}
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="flex flex-col justify-between rounded-2xl border border-slate-200/90 bg-white p-5 shadow-2xs sm:p-6 lg:col-span-8">
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center rounded-md border border-blue-200 bg-blue-50 px-2 py-0.5 text-[11px] font-bold text-[var(--color-primary)]">
                {platform}
              </span>
              {report.marketplace_rating != null && (
                <span className="font-mono-num inline-flex items-center gap-1 rounded-md border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-bold text-amber-900">
                  <Star className="h-3 w-3 fill-amber-500 text-amber-500" aria-hidden="true" />
                  <span>
                    {report.marketplace_rating.toFixed(1)}/5
                    {report.marketplace_rating_count ? ` (${report.marketplace_rating_count})` : ''}
                  </span>
                </span>
              )}
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                  verdict.tone === 'avoid'
                    ? 'bg-red-50 text-red-700'
                    : verdict.tone === 'caution'
                      ? 'bg-amber-50 text-amber-800'
                      : 'bg-emerald-50 text-emerald-800'
                }`}
              >
                {verdict.tone === 'avoid' ? (
                  <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                ) : verdict.tone === 'caution' ? (
                  <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span>{verdict.label}</span>
              </span>
            </div>

            <h1 className="text-xl font-extrabold tracking-tight text-slate-900 sm:text-2xl">
              {report.product_title}
            </h1>
          </div>

          <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs">
              <div>
                <p className="text-[10px] font-bold tracking-wider text-slate-500 uppercase">
                  Tổng quét
                </p>
                <p className="font-mono-num text-sm font-bold text-slate-900">
                  {report.kpis.total_reviews.toLocaleString('vi-VN')}
                  <span className="ml-1 font-sans text-[11px] font-normal text-slate-500">
                    ({report.kpis.valid_reviews} hợp lệ)
                  </span>
                </p>
              </div>
              <div>
                <p className="text-[10px] font-bold tracking-wider text-slate-500 uppercase">
                  Rác đã lọc
                </p>
                <p className="font-mono-num inline-flex items-center gap-1 text-sm font-bold text-amber-700">
                  <Filter className="h-3 w-3" aria-hidden="true" />
                  {report.kpis.spam_filtered_pct.toFixed(1)}%
                  <span className="font-sans text-[11px] font-normal text-slate-500">
                    ({report.kpis.spam_filtered_count})
                  </span>
                </p>
              </div>
              <div>
                <p className="text-[10px] font-bold tracking-wider text-slate-500 uppercase">
                  Tiêu cực
                </p>
                <p className="font-mono-num text-sm font-bold text-red-600">
                  {report.kpis.negative_pct.toFixed(1)}%
                  <span className="ml-1 font-sans text-[11px] font-normal text-slate-500">
                    ({report.kpis.negative_count})
                  </span>
                </p>
              </div>
            </div>

            {source && (
              <a
                href={source}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--color-primary)] hover:underline"
              >
                <span>Xem trang sản phẩm</span>
                <ExternalLink className="h-3 w-3" aria-hidden="true" />
              </a>
            )}
          </div>
        </div>

        {/* Right 4-col Bento Stack */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:col-span-4 lg:grid-cols-1">
          <div className={`flex items-center justify-between gap-3 rounded-2xl border p-4 shadow-2xs ${health.style}`}>
            <div>
              <p className="text-[10px] font-bold tracking-wider uppercase opacity-80">
                Điểm sức khỏe đánh giá
              </p>
              <p className="mt-0.5 text-sm font-bold">{health.label}</p>
            </div>
            <div className="font-mono-num text-3xl font-extrabold">
              {health.score}
              <span className="text-xs font-medium opacity-70">/100</span>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200/90 border-t-2 border-t-red-600 bg-white p-4 shadow-2xs">
            <p className="text-[10px] font-bold tracking-wider text-red-700 uppercase">
              Lỗi nghiêm trọng #1
            </p>
            <p className="mt-1 text-base font-extrabold text-slate-900">
              {report.kpis.top_pain_point}
            </p>
            <p className="font-mono-num mt-0.5 text-xs text-slate-600">
              {report.kpis.top_pain_point_count} lượt ({report.kpis.top_pain_point_pct.toFixed(1)}%)
            </p>
          </div>
        </div>
      </section>

      {/* Accessible Sticky Tab Bar */}
      <div className="rp-no-print rp-glass-bar sticky top-[57px] z-20 rounded-2xl border border-slate-200/90 p-2 shadow-sm sm:top-[61px]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div
            role="tablist"
            aria-label="Các mục báo cáo sản phẩm"
            className="flex min-w-0 items-center gap-1 overflow-x-auto [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          >
            {[
              { key: 'actions' as const, label: 'Đề xuất & Chê/Khen', count: report.action_report.recommendations.length, icon: Lightbulb },
              { key: 'pains' as const, label: 'Phân bổ nhóm lỗi', count: report.pain_points.length, icon: BarChart3 },
              { key: 'evidence' as const, label: 'Bằng chứng đánh giá', count: report.reviews.length, icon: MessageSquareText },
            ].map((tab) => {
              const Icon = tab.icon;
              const selected = viewMode === 'tabs' && activeTab === tab.key;
              return (
                <button
                  key={tab.key}
                  ref={(el) => {
                    tabRefs.current[tab.key] = el;
                  }}
                  type="button"
                  role="tab"
                  id={`rp-session-tab-${tab.key}`}
                  aria-selected={selected}
                  aria-controls={`rp-session-panel-${tab.key}`}
                  tabIndex={activeTab === tab.key ? 0 : -1}
                  onKeyDown={(e) => handleSessionTabKeyDown(e, tab.key)}
                  onClick={() => {
                    setActiveTab(tab.key);
                    setViewMode('tabs');
                  }}
                  className={`inline-flex shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-xl px-3 py-2 text-xs font-semibold transition-colors ${
                    selected
                      ? 'bg-[var(--color-primary)] text-white shadow-xs'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>{tab.label}</span>
                  <span
                    className={`font-mono-num rounded-full px-1.5 py-0.5 text-[10px] font-bold leading-none ${
                      selected ? 'bg-white/20 text-white' : 'bg-slate-200/75 text-slate-700'
                    }`}
                  >
                    {tab.count}
                  </span>
                </button>
              );
            })}
          </div>

          <div
            role="group"
            aria-label="Chế độ xem"
            className="inline-flex items-center rounded-xl border border-slate-200 bg-slate-100/80 p-0.5"
          >
            <button
              type="button"
              aria-pressed={viewMode === 'tabs'}
              onClick={() => setViewMode('tabs')}
              className={`inline-flex cursor-pointer items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold ${
                viewMode === 'tabs' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Layers className="h-3 w-3" aria-hidden="true" />
              <span>Theo tab</span>
            </button>
            <button
              type="button"
              aria-pressed={viewMode === 'all'}
              onClick={() => setViewMode('all')}
              className={`inline-flex cursor-pointer items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold ${
                viewMode === 'all' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <LayoutList className="h-3 w-3" aria-hidden="true" />
              <span>Xem tất cả</span>
            </button>
          </div>
        </div>
      </div>

      {/* Session Tab 1: Weaknesses, Strengths, Recommendations */}
      <section
        role="tabpanel"
        id="rp-session-panel-actions"
        aria-labelledby="rp-session-tab-actions"
        className={isVisible('actions') ? 'animate-rp-fade grid grid-cols-1 gap-4 lg:grid-cols-3' : 'rp-tab-panel-hidden grid grid-cols-1 gap-4 lg:grid-cols-3'}
      >
        <div className="rp-print-avoid-break rounded-2xl border border-slate-200/90 border-t-2 border-t-red-500 bg-white p-5 shadow-2xs">
          <h2 className="mb-3 flex items-center gap-2 text-sm font-bold text-slate-900">
            <AlertOctagon className="h-4 w-4 text-red-600" aria-hidden="true" />
            <span>Khách đang chê gì nhất</span>
          </h2>
          <ul className="divide-y divide-slate-100 text-xs leading-relaxed text-slate-700 sm:text-sm">
            {report.action_report.top_weaknesses_summary.map((item, idx) => (
              <li key={idx} className="py-2.5 first:pt-0 last:pb-0">
                {item}
              </li>
            ))}
          </ul>
        </div>

        <div className="rp-print-avoid-break rounded-2xl border border-slate-200/90 border-t-2 border-t-emerald-600 bg-white p-5 shadow-2xs">
          <h2 className="mb-3 flex items-center gap-2 text-sm font-bold text-slate-900">
            <ThumbsUp className="h-4 w-4 text-emerald-700" aria-hidden="true" />
            <span>Khách khen / Lý do chốt đơn</span>
          </h2>
          <ul className="divide-y divide-slate-100 text-xs leading-relaxed text-slate-700 sm:text-sm">
            {report.action_report.top_strengths_summary.map((item, idx) => (
              <li key={idx} className="py-2.5 first:pt-0 last:pb-0">
                {item}
              </li>
            ))}
          </ul>
        </div>

        <div className="rp-print-avoid-break rounded-2xl border border-slate-200/90 border-t-2 border-t-[var(--color-primary)] bg-white p-5 shadow-2xs">
          <h2 className="mb-3 flex items-center gap-2 text-sm font-bold text-slate-900">
            <Lightbulb className="h-4 w-4 text-amber-600" aria-hidden="true" />
            <span>Đề xuất sửa sản phẩm &amp; mô tả</span>
          </h2>
          <div className="space-y-3">
            {report.action_report.recommendations.map((rec, idx) => (
              <div key={idx} className="rounded-xl border border-slate-100 bg-slate-50/70 p-3.5">
                <div className="mb-1.5 flex flex-wrap items-center gap-1.5">
                  <span
                    className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                      rec.priority === 'Cao' ? 'bg-red-100 text-red-800' : 'bg-amber-100 text-amber-900'
                    }`}
                  >
                    Ưu tiên {rec.priority}
                  </span>
                  <span className="text-[11px] font-medium text-slate-500">{rec.area}</span>
                </div>
                <p className="text-xs font-bold text-slate-900 sm:text-sm">{rec.title}</p>
                <p className="mt-1 text-xs leading-relaxed text-slate-600">{rec.concrete_action}</p>
                <div className="mt-2.5 rounded-r-lg border-l-2 border-amber-500 bg-white px-2.5 py-2 text-xs text-slate-800">
                  <div className="mb-1 flex items-center justify-between gap-2">
                    <span className="text-[10px] font-bold tracking-wider text-amber-800 uppercase">
                      Gợi ý câu chữ
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleCopyFix(idx, rec.copywriting_fix)}
                      className="rp-no-print inline-flex cursor-pointer items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-semibold text-slate-600 hover:bg-slate-100"
                    >
                      {copiedRecIdx === idx ? (
                        <Check className="h-3 w-3 text-emerald-700" aria-hidden="true" />
                      ) : (
                        <Copy className="h-3 w-3" aria-hidden="true" />
                      )}
                      <span>{copiedRecIdx === idx ? 'Đã chép' : 'Copy'}</span>
                    </button>
                  </div>
                  <p className="leading-relaxed">{rec.copywriting_fix}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Session Tab 2: Top Pain Breakdown */}
      {report.pain_points.length > 0 && (
        <section
          role="tabpanel"
          id="rp-session-panel-pains"
          aria-labelledby="rp-session-tab-pains"
          className={isVisible('pains') ? 'animate-rp-fade rounded-2xl border border-slate-200/90 bg-white p-5 shadow-2xs' : 'rp-tab-panel-hidden rounded-2xl border border-slate-200/90 bg-white p-5 shadow-2xs'}
        >
          <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
            <BarChart3 className="h-4 w-4 text-[var(--color-primary)]" aria-hidden="true" />
            <h2 className="text-sm font-bold text-slate-900 sm:text-base">
              Phân bổ nhóm lỗi khách hàng phản ánh
            </h2>
          </div>
          <div className="mt-4 divide-y divide-slate-100">
            {report.pain_points.map((pain) => (
              <div key={pain.category} className="py-3.5 first:pt-0 last:pb-0">
                <div className="flex items-center justify-between gap-2 text-xs sm:text-sm">
                  <span className="font-bold text-slate-900">{pain.category}</span>
                  <span className="font-mono-num font-bold text-slate-900">
                    {pain.percentage.toFixed(1)}%
                    <span className="ml-1.5 font-normal text-slate-500">({pain.count} lượt)</span>
                  </span>
                </div>
                <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100">
                  <div
                    className="h-full rounded-full bg-[var(--color-primary)]"
                    style={{ width: `${Math.max(4, (pain.percentage / maxPainPct) * 100)}%` }}
                  />
                </div>
                {pain.quotes[0] && (
                  <p className="mt-2 flex items-start gap-1.5 text-xs text-slate-500 italic">
                    <Quote className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
                    <span>&ldquo;{pain.quotes[0]}&rdquo;</span>
                  </p>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Session Tab 3: Public Evidence Reviews (filterable + expandable to ALL reviews) */}
      {report.reviews.length > 0 && (
        <section
          role="tabpanel"
          id="rp-session-panel-evidence"
          aria-labelledby="rp-session-tab-evidence"
          className={isVisible('evidence') ? 'animate-rp-fade rounded-2xl border border-slate-200/90 bg-white p-5 shadow-2xs' : 'rp-tab-panel-hidden rounded-2xl border border-slate-200/90 bg-white p-5 shadow-2xs'}
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
            <div>
              <h2 className="text-sm font-bold text-slate-900 sm:text-base">
                Bằng chứng đánh giá tiêu biểu ({report.reviews.length} mẫu ẩn danh)
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Tên người mua được ẩn tự động để bảo vệ quyền riêng tư.
              </p>
            </div>
            <div className="rp-no-print flex flex-wrap items-center gap-1.5">
              {(
                [
                  { key: 'all', label: 'Tất cả' },
                  { key: 'negative', label: 'Tiêu cực' },
                  { key: 'positive', label: 'Tích cực' },
                  { key: 'neutral', label: 'Trung tính' },
                ] as const
              ).map((pill) => (
                <button
                  key={pill.key}
                  type="button"
                  onClick={() => {
                    setSentimentFilter(pill.key);
                    setVisibleReviewsCount(8);
                  }}
                  className={`cursor-pointer rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                    sentimentFilter === pill.key
                      ? 'border-slate-900 bg-slate-900 text-white'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {pill.label}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
            {filteredReviews.slice(0, visibleReviewsCount).map((rev, idx) => (
              <article
                key={idx}
                className="rp-print-avoid-break rounded-xl border border-slate-200/80 bg-slate-50/50 p-3.5 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {rev.rating != null && (
                      <span className="font-mono-num inline-flex items-center gap-0.5 rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-bold text-amber-900">
                        <Star className="h-3 w-3 fill-amber-500 text-amber-500" aria-hidden="true" />
                        {rev.rating}
                      </span>
                    )}
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        rev.sentiment === 'negative'
                          ? 'bg-red-100 text-red-800'
                          : rev.sentiment === 'positive'
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-slate-200 text-slate-700'
                      }`}
                    >
                      {rev.sentiment === 'negative'
                        ? 'Tiêu cực'
                        : rev.sentiment === 'positive'
                          ? 'Tích cực'
                          : 'Trung tính'}
                    </span>
                    {rev.categories.map((c) => (
                      <span
                        key={c}
                        className="rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] font-semibold text-slate-700"
                      >
                        {c}
                      </span>
                    ))}
                  </div>
                  {rev.created_at && (
                    <span className="font-mono-num text-[11px] text-slate-500">{rev.created_at}</span>
                  )}
                </div>
                <p className="mt-2 leading-relaxed text-slate-800">&ldquo;{rev.comment}&rdquo;</p>
                {rev.variant && (
                  <p className="mt-1 text-[11px] text-slate-500">Phân loại: {rev.variant}</p>
                )}
              </article>
            ))}
          </div>

          {filteredReviews.length === 0 && (
            <p className="py-8 text-center text-xs text-slate-500">
              Không có đánh giá nào khớp bộ lọc cảm xúc này.
            </p>
          )}

          {filteredReviews.length > visibleReviewsCount && (
            <div className="rp-no-print mt-4 flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => setVisibleReviewsCount((c) => c + 12)}
                className="cursor-pointer rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Xem thêm ({filteredReviews.length - visibleReviewsCount} đánh giá còn lại)
              </button>
              <button
                type="button"
                onClick={() => setVisibleReviewsCount(filteredReviews.length)}
                className="cursor-pointer rounded-xl px-3 py-2 text-xs font-semibold text-[var(--color-primary)] hover:underline"
              >
                Hiện tất cả
              </button>
            </div>
          )}
        </section>
      )}
    </div>
  );
}

function PublicMarketBody({ report }: { report: PublicMarketReport }) {
  const topPain = report.market_pains.find((p) => p.category !== 'Khác') ?? report.market_pains[0];
  const maxMarketPct = Math.max(1, ...report.market_pains.map((p) => p.market_pct));
  const [painView, setPainView] = useState<PainViewKey>('bars');
  const painTabRefs = useRef<Partial<Record<PainViewKey, HTMLButtonElement | null>>>({});

  const handlePainKeyDown = (
    event: React.KeyboardEvent<HTMLButtonElement>,
    current: PainViewKey,
  ) => {
    const next = getNextTabKey(PAIN_VIEW_KEYS, current, event.key);
    if (!next) return;
    event.preventDefault();
    setPainView(next);
    painTabRefs.current[next]?.focus();
  };

  return (
    <div className="min-w-0 space-y-6">
      {/* Unified Swiss Bento Executive Hero */}
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="rp-print-avoid-break flex flex-col justify-between rounded-2xl border border-slate-200/90 bg-white p-5 shadow-2xs sm:p-7 lg:col-span-8">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 rounded-md border border-blue-200 bg-blue-50 px-2.5 py-0.5 text-[11px] font-bold text-[var(--color-primary)]">
                <Sparkles className="h-3 w-3" aria-hidden="true" />
                <span>Soi gộp {report.competitor_count} đối thủ</span>
              </span>
              <span className="rounded-md bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-700">
                {report.target_channel}
              </span>
            </div>

            <h1 className="mt-3 text-xl font-extrabold tracking-tight text-slate-900 sm:text-2xl">
              {report.niche_name}
            </h1>
            <p className="mt-2 max-w-[66ch] text-sm leading-relaxed text-slate-600">
              {report.playbook.market_summary}
            </p>
          </div>

          {report.playbook.positioning_tip && (
            <div className="mt-5 flex items-start gap-2.5 rounded-r-xl border-l-2 border-[var(--color-primary)] bg-slate-50/90 px-4 py-3 text-xs leading-relaxed text-slate-700 sm:text-sm">
              <Compass className="mt-0.5 h-4 w-4 shrink-0 text-[var(--color-primary)]" aria-hidden="true" />
              <div>
                <span className="font-bold text-slate-900">Góc định vị: </span>
                <span>{report.playbook.positioning_tip}</span>
              </div>
            </div>
          )}
        </div>

        {/* Right 4-col Bento Metric Stack */}
        <div className="grid grid-cols-2 gap-3 lg:col-span-4">
          <div className="rp-print-avoid-break col-span-2 rounded-2xl border border-slate-200/90 border-t-2 border-t-red-600 bg-white p-5 shadow-2xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="flex items-center gap-1.5 text-[10px] font-bold tracking-wider text-red-700 uppercase">
                <Flame className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Tử huyệt #1 toàn ngành</span>
              </p>
              {topPain && (
                <span className="font-mono-num rounded-full bg-red-50 px-2 py-0.5 text-[10px] font-bold text-red-700">
                  {topPain.affected_competitors}/{topPain.total_competitors} đối thủ
                </span>
              )}
            </div>
            <p className="mt-2 text-lg font-extrabold leading-snug text-slate-900">
              {topPain?.category ?? 'Chưa phát hiện lỗi lặp lại'}
            </p>
            {topPain && (
              <div className="mt-2 flex items-baseline gap-2">
                <span className="font-mono-num text-2xl font-extrabold text-red-600">
                  {topPain.market_pct.toFixed(1)}%
                </span>
                <span className="text-xs text-slate-500">
                  {topPain.total_mentions} lượt · tối đa {topPain.max_competitor_pct.toFixed(1)}%
                </span>
              </div>
            )}
          </div>

          <div className="rp-print-avoid-break rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs">
            <p className="text-[10px] font-bold tracking-wider text-slate-500 uppercase">Quy mô mẫu</p>
            <p className="font-mono-num mt-1.5 text-2xl font-extrabold text-slate-900">
              {report.total_valid_reviews.toLocaleString('vi-VN')}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500">
              Lọc {report.total_spam_filtered} rác
            </p>
          </div>

          <div className="rp-print-avoid-break rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs">
            <p className="text-[10px] font-bold tracking-wider text-slate-500 uppercase">Tiêu cực chung</p>
            <p className="font-mono-num mt-1.5 text-2xl font-extrabold text-slate-900">
              {report.avg_negative_pct.toFixed(1)}%
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500">TB trọng số</p>
          </div>
        </div>
      </section>

      {/* Competitor Pain Breakdown: Visual Bars (Default) vs Cross-Competitor Heatmap */}
      <section className="min-w-0 overflow-hidden rounded-2xl border border-slate-200/90 bg-white p-5 shadow-2xs sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3.5">
          <div>
            <h2 className="text-sm font-bold text-slate-900 sm:text-base">
              Bản đồ điểm yếu đối thủ
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Chuyển giữa biểu đồ tổng hợp dễ đọc và bảng nhiệt chi tiết từng đối thủ.
            </p>
          </div>

          <div
            role="tablist"
            aria-label="Chế độ xem điểm yếu đối thủ"
            className="rp-no-print inline-flex items-center rounded-xl border border-slate-200 bg-slate-100/80 p-0.5"
          >
            <button
              ref={(el) => {
                painTabRefs.current.bars = el;
              }}
              type="button"
              role="tab"
              id="rp-pain-tab-bars"
              aria-selected={painView === 'bars'}
              aria-controls="rp-pain-panel-bars"
              tabIndex={painView === 'bars' ? 0 : -1}
              onKeyDown={(e) => handlePainKeyDown(e, 'bars')}
              onClick={() => setPainView('bars')}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                painView === 'bars'
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <BarChart3 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Biểu đồ tổng hợp</span>
            </button>
            <button
              ref={(el) => {
                painTabRefs.current.heatmap = el;
              }}
              type="button"
              role="tab"
              id="rp-pain-tab-heatmap"
              aria-selected={painView === 'heatmap'}
              aria-controls="rp-pain-panel-heatmap"
              tabIndex={painView === 'heatmap' ? 0 : -1}
              onKeyDown={(e) => handlePainKeyDown(e, 'heatmap')}
              onClick={() => setPainView('heatmap')}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                painView === 'heatmap'
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Table2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Bảng nhiệt đối thủ</span>
            </button>
          </div>
        </div>

        {/* Panel A: Clean Scannable Horizontal Bars (default on screen, hidden in print) */}
        <div
          role="tabpanel"
          id="rp-pain-panel-bars"
          aria-labelledby="rp-pain-tab-bars"
          className={painView === 'bars' ? 'rp-no-print animate-rp-fade mt-4 divide-y divide-slate-100' : 'hidden'}
        >
          {report.market_pains.map((row) => {
            const isSystemic =
              row.affected_competitors >= Math.max(2, Math.ceil(row.total_competitors * 0.6));
            return (
              <div key={row.category} className="py-3.5 first:pt-0 last:pb-0">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-bold text-slate-900">{row.category}</span>
                    <span
                      className={`font-mono-num rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        isSystemic ? 'bg-red-50 text-red-700' : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {row.affected_competitors}/{row.total_competitors} shop
                    </span>
                  </div>
                  <div className="font-mono-num text-xs font-bold text-slate-900 sm:text-sm">
                    {row.market_pct.toFixed(1)}%
                    <span className="ml-1.5 font-sans text-xs font-normal text-slate-500">
                      ({row.total_mentions} lượt)
                    </span>
                  </div>
                </div>
                <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100">
                  <div
                    className={`h-full rounded-full ${isSystemic ? 'bg-red-500' : 'bg-[var(--color-primary)]'}`}
                    style={{ width: `${Math.max(4, (row.market_pct / maxMarketPct) * 100)}%` }}
                  />
                </div>
                {row.quotes[0] && (
                  <p className="mt-2 line-clamp-1 text-xs italic text-slate-500">
                    &ldquo;{row.quotes[0]}&rdquo;
                  </p>
                )}
              </div>
            );
          })}
        </div>

        {/* Panel B: Full Cross-Competitor Heatmap Matrix (always printed in PDF) */}
        <div
          role="tabpanel"
          id="rp-pain-panel-heatmap"
          aria-labelledby="rp-pain-tab-heatmap"
          className={painView === 'heatmap' ? 'animate-rp-fade mt-4' : 'rp-tab-panel-hidden mt-4'}
        >
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
            <span className="rp-no-print font-medium text-[var(--color-primary)] sm:hidden">
              Vuốt ngang bảng để xem đủ {report.competitor_count} đối thủ.
            </span>
            <div className="flex flex-wrap items-center gap-3">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-blue-50 ring-1 ring-blue-200" aria-hidden="true" />
                &lt;12% nhẹ
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-amber-100 ring-1 ring-amber-300" aria-hidden="true" />
                12–24% chú ý
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-red-100 ring-1 ring-red-300" aria-hidden="true" />
                ≥25% tử huyệt
              </span>
            </div>
          </div>

          <div className="w-full max-w-full overflow-x-auto overscroll-x-contain">
            <table className="w-full min-w-[680px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold text-slate-600 uppercase">
                  <th className="sticky left-0 z-10 bg-slate-50 px-3 py-2.5">Nhóm lỗi &amp; Trích dẫn</th>
                  <th className="px-3 py-2.5 text-center">Độ phủ</th>
                  <th className="px-3 py-2.5 text-right">Toàn ngành</th>
                  {report.competitors.map((comp, idx) => (
                    <th
                      key={comp.key}
                      title={comp.product_title}
                      className="max-w-[150px] truncate px-2.5 py-2.5 text-right"
                    >
                      <span className="block truncate font-bold text-slate-800">
                        #{idx + 1} {comp.product_title}
                      </span>
                      <span className="font-mono-num font-normal text-slate-500 normal-case">
                        {comp.valid_reviews} rv · {comp.health_score}/100
                      </span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {report.market_pains.map((row) => {
                  const isSystemic =
                    row.affected_competitors >= Math.max(2, Math.ceil(row.total_competitors * 0.6));
                  return (
                    <tr key={row.category} className="align-top">
                      <td className="sticky left-0 z-10 max-w-[260px] bg-white px-3 py-3">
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
                            isSystemic ? 'bg-red-50 text-red-700' : 'bg-slate-100 text-slate-700'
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
                        <td key={cell.key} className="px-2 py-2.5 text-right">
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
        </div>

        {/* Top Market Praises */}
        {report.market_praises.length > 0 && (
          <div className="mt-5 border-t border-slate-100 pt-4">
            <p className="flex items-center gap-1.5 text-xs font-bold text-emerald-900">
              <ThumbsUp className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
              <span>Lý do khách khen &amp; chốt đơn nhiều nhất</span>
            </p>
            <div className="mt-2.5 flex flex-wrap gap-2">
              {report.market_praises.slice(0, 6).map((pr) => (
                <span
                  key={pr.category}
                  className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50/70 px-3 py-1 text-xs font-semibold text-emerald-900"
                >
                  <span>{pr.category}</span>
                  <span className="font-mono-num rounded-full bg-white px-1.5 py-0.5 text-[10px] font-bold text-emerald-800">
                    {pr.market_pct.toFixed(1)}% · {pr.affected_competitors}/{pr.total_competitors} shop
                  </span>
                </span>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* Agency Playbook Deliverables (Tabbed + Print All) */}
      <MarketPlaybookSections
        nicheName={report.niche_name}
        targetChannel={report.target_channel}
        competitorCount={report.competitor_count}
        totalValidReviews={report.total_valid_reviews}
        avgNegativePct={report.avg_negative_pct}
        playbook={report.playbook}
      />
    </div>
  );
}

export function PublicReportView({
  token,
  isSignedIn,
  onStartFree,
  onGoHome,
}: PublicReportViewProps) {
  const [data, setData] = useState<PublicShareResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [presentMode, setPresentMode] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');
    fetchPublicShare(token, controller.signal)
      .then((res) => {
        if (!controller.signal.aborted) setData(res);
      })
      .catch((err) => {
        if (!controller.signal.aborted) {
          setError(
            err instanceof Error
              ? err.message
              : 'Liên kết báo cáo công khai không tồn tại hoặc đã bị tắt chia sẻ.',
          );
          setData(null);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [token]);

  return (
    <div className="min-h-screen w-full max-w-full overflow-x-clip bg-[var(--color-background)] text-[var(--color-body)]">
      {/* Top public navigation bar */}
      <header className="rp-no-print rp-glass-bar sticky top-0 z-30 border-b border-slate-200/80">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-4 py-2.5 sm:gap-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-2 sm:gap-3">
            <button
              type="button"
              onClick={onGoHome}
              className="flex min-w-0 shrink cursor-pointer items-center gap-2"
              aria-label="ReviewPulse VN - Về trang chủ"
            >
              <img
                src="/logo-full.png"
                alt="ReviewPulse VN"
                className="h-6 w-auto max-w-[140px] object-contain sm:h-7 sm:max-w-none"
              />
            </button>
            <span className="hidden items-center gap-1 rounded-full border border-slate-200 bg-white px-2.5 py-0.5 text-[11px] font-semibold text-slate-600 sm:inline-flex">
              <Globe className="h-3 w-3 text-[var(--color-primary)]" aria-hidden="true" />
              <span>{data?.is_demo ? 'Báo cáo mẫu công khai' : 'Chỉ đọc'}</span>
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {data && !data.is_demo && (
              <button
                type="button"
                onClick={() => setPresentMode((prev) => !prev)}
                className={`hidden cursor-pointer items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors sm:inline-flex ${
                  presentMode
                    ? 'border-[var(--color-primary)] bg-blue-50 text-[var(--color-primary)]'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <Presentation className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{presentMode ? 'Đang trình bày' : 'Chế độ trình bày'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onStartFree}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[var(--color-primary)] px-3 py-1.5 text-xs font-bold text-white shadow-xs transition-colors hover:bg-blue-900 sm:px-4 sm:py-2 sm:text-xs"
            >
              <span className="hidden sm:inline">
                {isSignedIn ? 'Vào bảng điều khiển' : 'Tự quét miễn phí'}
              </span>
              <span className="sm:hidden">{isSignedIn ? 'Dashboard' : 'Quét miễn phí'}</span>
              <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl min-w-0 space-y-5 px-4 py-5 pb-20 sm:px-6">
        {loading && (
          <div
            role="status"
            className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-slate-200 bg-white px-6 py-16 text-center shadow-2xs"
          >
            <Loader2 className="h-7 w-7 animate-spin text-[var(--color-primary)]" aria-hidden="true" />
            <p className="text-sm font-semibold text-slate-800">Đang tải báo cáo công khai…</p>
          </div>
        )}

        {!loading && error && (
          <section className="mx-auto max-w-xl rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-2xs">
            <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-amber-50 text-amber-700">
              <AlertTriangle className="h-6 w-6" aria-hidden="true" />
            </div>
            <h1 className="text-lg font-bold text-slate-900">Báo cáo không khả dụng</h1>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">{error}</p>
            <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={onGoHome}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 sm:text-sm"
              >
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                <span>Về trang giới thiệu</span>
              </button>
              <button
                type="button"
                onClick={onStartFree}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[var(--color-primary)] px-4 py-2 text-xs font-bold text-white hover:bg-blue-900 sm:text-sm"
              >
                <span>Tự quét sản phẩm miễn phí</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </section>
        )}

        {!loading && data && (
          <>
            {/* Quiet 1-line metadata strip */}
            <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-xs text-slate-500">
              <span className="inline-flex items-center gap-1.5">
                <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-[var(--color-primary)]" aria-hidden="true" />
                <span>
                  {data.is_demo
                    ? 'Báo cáo mẫu thực tế · Xem đầy đủ không cần đăng nhập'
                    : 'Báo cáo chia sẻ công khai (chỉ đọc) · Đã ẩn thông tin nội bộ shop'}
                </span>
              </span>
              <div className="flex items-center gap-3 text-[11px]">
                {data.shared_at && <span>Chia sẻ: {localTime(data.shared_at)}</span>}
                {!data.is_demo && data.view_count > 0 && (
                  <span className="font-mono-num inline-flex items-center gap-1 font-semibold text-slate-700">
                    <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                    {data.view_count} lượt xem
                  </span>
                )}
              </div>
            </div>

            {data.kind === 'session' && data.session_report && (
              <PublicSessionBody report={data.session_report} />
            )}

            {data.kind === 'market' && data.market_report && (
              <PublicMarketBody report={data.market_report} />
            )}

            {/* High-conversion Bottom CTA Banner */}
            {presentMode ? (
              <footer className="border-t border-slate-200 pt-4 text-center text-xs text-slate-500">
                Dữ liệu đánh giá được lọc trùng &amp; xác thực bởi ReviewPulse VN
              </footer>
            ) : (
              <section className="rp-no-print overflow-hidden rounded-2xl border border-blue-200 bg-gradient-to-r from-[#1E40AF] via-[#1D4ED8] to-[#1E3A8A] p-6 text-white shadow-sm sm:p-7">
                <div className="flex flex-col items-start justify-between gap-5 lg:flex-row lg:items-center">
                  <div className="max-w-2xl">
                    <h2 className="text-lg font-bold tracking-tight text-white sm:text-xl">
                      Muốn tự quét sản phẩm hoặc soi gộp 3–5 đối thủ trong ngách của bạn?
                    </h2>
                    <p className="mt-1.5 text-sm leading-relaxed text-blue-100">
                      Bắt đầu miễn phí 0đ (3 lượt / 7 ngày) hoặc chọn Gói Lẻ{' '}
                      <strong className="font-mono-num text-white">99.000 đ / 30 lượt</strong> dùng 6 tháng.
                    </p>
                  </div>

                  <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row lg:flex-col">
                    <button
                      type="button"
                      onClick={onStartFree}
                      className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-xl bg-white px-5 py-2.5 text-sm font-extrabold text-[var(--color-primary)] shadow-xs transition-colors hover:bg-blue-50"
                    >
                      <span>
                        {isSignedIn ? 'Mở bảng điều khiển' : 'Tự quét đối thủ miễn phí'}
                      </span>
                      <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={onGoHome}
                      className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-white/30 bg-white/10 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-white/20"
                    >
                      <span>Về trang chủ</span>
                    </button>
                  </div>
                </div>
              </section>
            )}

            <footer className="rp-print-only border-t border-slate-200 pt-3 text-center text-[11px] text-slate-500">
              Dữ liệu đánh giá được lọc trùng &amp; xác thực bởi ReviewPulse VN (reviewpulse.ap.vn)
            </footer>
          </>
        )}
      </main>
    </div>
  );
}
