import { useCallback, useEffect, useState } from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BarChart3,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Compass,
  Copy,
  ExternalLink,
  Eye,
  Filter,
  Flame,
  Globe,
  Image as ImageIcon,
  Lightbulb,
  Loader2,
  Quote,
  ShieldCheck,
  Sparkles,
  Star,
  ThumbsUp,
  Video,
  XCircle,
} from 'lucide-react';
import { fetchPublicShare } from '../api';
import type {
  PublicMarketReport,
  PublicSessionReport,
  PublicShareResponse,
} from '../types';
import { detectPlatform } from '../utils/analytics';
import { localTime } from '../utils/billing';

interface PublicReportViewProps {
  token: string;
  isSignedIn: boolean;
  onStartFree: () => void;
  onGoHome: () => void;
}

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

  const verdict =
    report.kpis.negative_pct >= 28
      ? { label: 'Rủi ro cao — Cần xử lý gốc trước khi đẩy Ads', tone: 'avoid' as const }
      : report.kpis.negative_pct >= 12
        ? { label: 'Cẩn trọng — Xử lý top lỗi để giảm hoàn hàng', tone: 'caution' as const }
        : { label: 'Sức khỏe tốt — Có thể đẩy mạnh bán hàng', tone: 'good' as const };

  return (
    <div className="space-y-5">
      {/* Product Executive Header */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="min-w-0 flex-1 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center rounded-md border border-blue-200 bg-blue-50 px-2.5 py-0.5 text-[11px] font-bold text-[var(--color-primary)]">
                {platform}
              </span>
              {report.marketplace_rating != null && (
                <span className="font-mono-num inline-flex items-center gap-1 rounded-md border border-amber-300 bg-amber-50 px-2 py-0.5 text-[11px] font-bold text-amber-900">
                  <Star className="h-3 w-3 fill-amber-500 text-amber-500" aria-hidden="true" />
                  <span>
                    Điểm sàn: {report.marketplace_rating.toFixed(1)}/5
                    {report.marketplace_rating_count ? ` (${report.marketplace_rating_count})` : ''}
                  </span>
                </span>
              )}
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                  verdict.tone === 'avoid'
                    ? 'bg-red-100 text-red-800'
                    : verdict.tone === 'caution'
                      ? 'bg-amber-100 text-amber-900'
                      : 'bg-emerald-100 text-emerald-800'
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
            <h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
              {report.product_title}
            </h1>
          </div>

          <div className={`flex shrink-0 items-center gap-3 rounded-xl border px-4 py-3 ${health.style}`}>
            <div>
              <p className="text-[10px] font-bold tracking-wider uppercase opacity-80">
                Điểm sức khỏe đánh giá
              </p>
              <p className="text-xs font-semibold">{health.label}</p>
            </div>
            <div className="font-mono-num text-3xl font-extrabold">
              {health.score}
              <span className="text-xs font-medium opacity-70">/100</span>
            </div>
          </div>
        </div>
      </section>

      {/* 4 KPI Strip */}
      <section className="grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <p className="text-[11px] font-bold tracking-wide text-slate-500 uppercase">Tổng review quét</p>
          <p className="font-mono-num mt-1.5 text-2xl font-extrabold text-slate-900">
            {report.kpis.total_reviews.toLocaleString('vi-VN')}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Còn <strong className="font-mono-num">{report.kpis.valid_reviews}</strong> hợp lệ
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="flex items-center justify-between gap-1">
            <p className="text-[11px] font-bold tracking-wide text-slate-500 uppercase">Rác nhận xu đã lọc</p>
            <Filter className="h-3.5 w-3.5 text-amber-600" aria-hidden="true" />
          </div>
          <p className="font-mono-num mt-1.5 text-2xl font-extrabold text-amber-700">
            {report.kpis.spam_filtered_pct.toFixed(1)}%
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Loại <strong className="font-mono-num">{report.kpis.spam_filtered_count}</strong> bình luận rác
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <p className="text-[11px] font-bold tracking-wide text-slate-500 uppercase">Đánh giá tiêu cực</p>
          <p className="font-mono-num mt-1.5 text-2xl font-extrabold text-red-600">
            {report.kpis.negative_pct.toFixed(1)}%
          </p>
          <p className="mt-1 text-xs text-slate-500">
            <strong className="font-mono-num">{report.kpis.negative_count}</strong> / {report.kpis.valid_reviews} hợp lệ
          </p>
        </div>

        <div className="rounded-xl border border-red-200 bg-red-50/50 p-4 shadow-xs">
          <p className="text-[11px] font-bold tracking-wide text-red-800 uppercase">Lỗi nghiêm trọng #1</p>
          <p className="mt-1.5 text-sm font-extrabold text-slate-900 sm:text-base">
            {report.kpis.top_pain_point}
          </p>
          <p className="font-mono-num mt-1 text-xs text-red-800">
            {report.kpis.top_pain_point_count} lượt ({report.kpis.top_pain_point_pct.toFixed(1)}%)
          </p>
        </div>
      </section>

      {/* Top Pain Breakdown */}
      {report.pain_points.length > 0 && (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center gap-2">
            <BarChart3 className="h-4 w-4 text-[var(--color-primary)]" aria-hidden="true" />
            <h2 className="text-sm font-bold text-slate-900 sm:text-base">
              Phân bổ nhóm lỗi khách hàng phản ánh (Số liệu thống kê thật)
            </h2>
          </div>
          <div className="mt-4 space-y-3">
            {report.pain_points.map((pain) => (
              <div key={pain.category} className="rounded-xl border border-slate-100 bg-slate-50/70 p-3">
                <div className="flex items-center justify-between gap-2 text-xs sm:text-sm">
                  <span className="font-bold text-slate-900">{pain.category}</span>
                  <span className="font-mono-num font-bold text-red-700">
                    {pain.count} lượt ({pain.percentage.toFixed(1)}%)
                  </span>
                </div>
                <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-slate-200">
                  <div
                    className="h-full rounded-full bg-[var(--color-primary)]"
                    style={{ width: `${Math.max(4, (pain.percentage / maxPainPct) * 100)}%` }}
                  />
                </div>
                {pain.quotes[0] && (
                  <p className="mt-2 flex items-start gap-1.5 text-xs text-slate-600 italic">
                    <Quote className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
                    <span>&ldquo;{pain.quotes[0]}&rdquo;</span>
                  </p>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Weaknesses, Strengths, Action Plan */}
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="rounded-2xl border border-red-200 bg-red-50/40 p-4 sm:p-5">
          <h2 className="mb-3 flex items-center gap-2 text-sm font-bold text-red-900">
            <AlertOctagon className="h-4 w-4 text-red-600" aria-hidden="true" />
            <span>Khách đang chê gì nhất</span>
          </h2>
          <ul className="space-y-2.5 text-xs leading-relaxed text-slate-800 sm:text-sm">
            {report.action_report.top_weaknesses_summary.map((item, idx) => (
              <li key={idx} className="rounded-lg border border-red-100 bg-white p-3 shadow-2xs">
                {item}
              </li>
            ))}
          </ul>
        </div>

        <div className="rounded-2xl border border-emerald-200 bg-emerald-50/40 p-4 sm:p-5">
          <h2 className="mb-3 flex items-center gap-2 text-sm font-bold text-emerald-900">
            <ThumbsUp className="h-4 w-4 text-emerald-700" aria-hidden="true" />
            <span>Khách khen / Lý do chốt đơn</span>
          </h2>
          <ul className="space-y-2.5 text-xs leading-relaxed text-slate-800 sm:text-sm">
            {report.action_report.top_strengths_summary.map((item, idx) => (
              <li key={idx} className="rounded-lg border border-emerald-100 bg-white p-3 shadow-2xs">
                {item}
              </li>
            ))}
          </ul>
        </div>

        <div className="rounded-2xl border border-blue-200 bg-blue-50/40 p-4 sm:p-5">
          <h2 className="mb-3 flex items-center gap-2 text-sm font-bold text-[var(--color-heading)]">
            <Lightbulb className="h-4 w-4 text-amber-600" aria-hidden="true" />
            <span>Đề xuất sửa sản phẩm &amp; mô tả</span>
          </h2>
          <div className="space-y-3">
            {report.action_report.recommendations.map((rec, idx) => (
              <div key={idx} className="rounded-lg border border-blue-100 bg-white p-3 shadow-2xs">
                <div className="mb-1 flex flex-wrap items-center gap-1.5">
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
                <p className="mt-1 text-xs leading-relaxed text-slate-700">{rec.concrete_action}</p>
                <p className="mt-2 rounded-md border border-amber-200 bg-amber-50/70 px-2.5 py-1.5 text-xs text-amber-950">
                  <strong>Gợi ý câu chữ:</strong> {rec.copywriting_fix}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Public Evidence Reviews (anonymized) */}
      {report.reviews.length > 0 && (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <h2 className="text-sm font-bold text-slate-900 sm:text-base">
            Bằng chứng đánh giá tiêu biểu ({report.reviews.length} mẫu ẩn danh)
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Tên tài khoản người mua đã được ẩn tự động để đảm bảo quyền riêng tư.
          </p>
          <div className="mt-3 grid grid-cols-1 gap-2.5 md:grid-cols-2">
            {report.reviews.slice(0, 12).map((rev, idx) => (
              <article
                key={idx}
                className="rounded-xl border border-slate-200/80 bg-slate-50/60 p-3 text-xs"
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
        </section>
      )}
    </div>
  );
}

function PublicMarketBody({ report }: { report: PublicMarketReport }) {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const topPain = report.market_pains.find((p) => p.category !== 'Khác') ?? report.market_pains[0];

  const copyText = useCallback(async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1800);
    } catch {
      // Ignore clipboard permission failure
    }
  }, []);

  return (
    <div className="min-w-0 space-y-5">
      {/* Executive Header */}
      <section className="min-w-0 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1 rounded-full border border-blue-200 bg-blue-50 px-2.5 py-0.5 text-[11px] font-bold text-[var(--color-primary)]">
            <Sparkles className="h-3 w-3" aria-hidden="true" />
            <span>Bản đồ tử huyệt {report.competitor_count} đối thủ</span>
          </span>
          <span className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-[11px] font-semibold text-slate-700">
            {report.target_channel}
          </span>
        </div>
        <h1 className="mt-2.5 text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
          {report.niche_name}
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-slate-700">
          {report.playbook.market_summary}
        </p>

        {report.playbook.positioning_tip && (
          <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-blue-200 bg-blue-50/60 p-3.5 text-xs leading-relaxed text-slate-800 sm:text-sm">
            <Compass className="mt-0.5 h-4 w-4 shrink-0 text-[var(--color-primary)]" aria-hidden="true" />
            <div>
              <p className="font-bold text-slate-900">Góc định vị thắng đối thủ không cần phá giá:</p>
              <p className="mt-0.5">{report.playbook.positioning_tip}</p>
            </div>
          </div>
        )}
      </section>

      {/* KPI Strip */}
      <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4 sm:gap-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <p className="text-[11px] font-bold tracking-wide text-slate-500 uppercase">Quy mô mẫu ngành hàng</p>
          <p className="font-mono-num mt-1.5 text-2xl font-extrabold text-slate-900">
            {report.total_valid_reviews.toLocaleString('vi-VN')}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Gộp {report.competitor_count} đối thủ (đã lọc {report.total_spam_filtered} rác)
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <p className="text-[11px] font-bold tracking-wide text-slate-500 uppercase">Tỷ lệ tiêu cực chung</p>
          <p className="font-mono-num mt-1.5 text-2xl font-extrabold text-red-600">
            {report.avg_negative_pct.toFixed(1)}%
          </p>
          <p className="mt-1 text-xs text-slate-500">Trung bình có trọng số trên mẫu hợp lệ</p>
        </div>

        <div className="rounded-xl border border-red-200 bg-red-50/40 p-4 shadow-xs sm:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="flex items-center gap-1.5 text-[11px] font-bold tracking-wide text-red-800 uppercase">
              <Flame className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Tử huyệt hệ thống #1 cả ngành đang vướng</span>
            </p>
            {topPain && (
              <span className="font-mono-num rounded-full bg-red-100 px-2.5 py-0.5 text-[11px] font-bold text-red-800">
                Dính {topPain.affected_competitors}/{topPain.total_competitors} đối thủ
              </span>
            )}
          </div>
          <p className="mt-1.5 text-lg font-extrabold text-slate-900">
            {topPain?.category ?? 'Chưa phát hiện lỗi lặp lại'}
          </p>
          {topPain && (
            <p className="mt-1 text-xs text-slate-700">
              Tổng <strong className="font-mono-num">{topPain.total_mentions}</strong> lượt phàn nàn (
              {topPain.market_pct.toFixed(1)}% toàn nhóm · cao nhất ở 1 đối thủ tới{' '}
              {topPain.max_competitor_pct.toFixed(1)}%).
            </p>
          )}
        </div>
      </section>

      {/* Competitor Pain Heatmap */}
      <section className="min-w-0 overflow-hidden rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5">
        <h2 className="text-sm font-bold text-slate-900 sm:text-base">
          Bảng nhiệt (Heatmap) tử huyệt theo từng đối thủ
        </h2>
        <p className="mt-0.5 text-xs text-slate-500">
          Ô màu đỏ đậm lặp lại trên nhiều cột là lỗi cả ngành đang dính — điểm đánh mạnh nhất khi nhập hàng và làm nội dung.
        </p>
        <p className="mt-1.5 text-[11px] font-medium text-[var(--color-primary)] sm:hidden">
          Vuốt ngang bảng bên dưới để xem đầy đủ {report.competitor_count} đối thủ.
        </p>

        <div className="mt-3.5 w-full max-w-full overflow-x-auto overscroll-x-contain">
          <table className="w-full min-w-[680px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold text-slate-600 uppercase">
                <th className="px-3 py-2.5">Nhóm lỗi &amp; Trích dẫn thật</th>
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
                    <td className="max-w-[280px] px-3 py-3">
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
                          isSystemic ? 'bg-red-100 text-red-800' : 'bg-slate-100 text-slate-700'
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
      </section>

      {/* Sourcing Checklist + Shopee Cover Angles */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs lg:col-span-5">
          <h2 className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
            <ClipboardCheck className="h-4 w-4 text-[var(--color-primary)]" aria-hidden="true" />
            <span>Checklist nhập hàng &amp; chọn xưởng</span>
          </h2>
          <ul className="mt-3 space-y-2.5">
            {report.playbook.product_sourcing_checklist.map((item, idx) => (
              <li
                key={idx}
                className="flex items-start gap-2.5 rounded-lg border border-slate-100 bg-slate-50/80 p-3 text-xs leading-relaxed text-slate-800"
              >
                <span className="font-mono-num flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-blue-100 text-[11px] font-bold text-[var(--color-primary)]">
                  {idx + 1}
                </span>
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs lg:col-span-7">
          <h2 className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
            <ImageIcon className="h-4 w-4 text-amber-600" aria-hidden="true" />
            <span>3 Góc thiết kế ảnh bìa Shopee đánh thẳng tử huyệt đối thủ</span>
          </h2>
          <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
            {report.playbook.shopee_cover_angles.map((angle, idx) => {
              const key = `pub-cover-${idx}`;
              const text = `${angle.headline}\nÝ tưởng chụp chứng minh: ${angle.visual_proof_idea}`;
              return (
                <article
                  key={idx}
                  className="rounded-xl border border-amber-200/80 bg-amber-50/35 p-3.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="rounded bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-950">
                      {angle.attacked_pain}
                    </span>
                    <button
                      type="button"
                      onClick={() => void copyText(key, text)}
                      className="inline-flex cursor-pointer items-center gap-1 rounded border border-amber-200 bg-white px-2 py-0.5 text-[10px] font-semibold text-amber-950 hover:bg-amber-100"
                    >
                      {copiedKey === key ? (
                        <Check className="h-3 w-3 text-emerald-700" aria-hidden="true" />
                      ) : (
                        <Copy className="h-3 w-3" aria-hidden="true" />
                      )}
                      <span>{copiedKey === key ? 'Đã chép' : 'Copy'}</span>
                    </button>
                  </div>
                  <p className="mt-2 text-sm font-extrabold text-slate-900">
                    &ldquo;{angle.headline}&rdquo;
                  </p>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                    {angle.visual_proof_idea}
                  </p>
                </article>
              );
            })}
          </div>
        </section>
      </div>

      {/* TikTok 3-Second Hooks */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <h2 className="flex items-center gap-1.5 text-sm font-bold text-slate-900 sm:text-base">
          <Video className="h-4 w-4 text-[var(--color-primary)]" aria-hidden="true" />
          <span>Hook 3 giây mở đầu Video TikTok Shop / Reels / Ads</span>
        </h2>
        <p className="mt-0.5 text-xs text-slate-500">
          Kịch bản lấy trực tiếp từ nỗi bực mình có thật của khách khi mua ở đối thủ để giữ chân người xem ngay 3 giây đầu.
        </p>

        <div className="mt-3.5 grid grid-cols-1 gap-3.5 md:grid-cols-3">
          {report.playbook.tiktok_video_hooks.map((hook, idx) => {
            const key = `pub-hook-${idx}`;
            const script = `[${hook.angle_tag} — ${hook.target_pain}]\nHook 3s: "${hook.hook_3s}"\nSườn quay: ${hook.body_outline}`;
            return (
              <article
                key={idx}
                className="flex flex-col justify-between rounded-xl border border-slate-200 bg-slate-50/70 p-4"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="rounded-full bg-slate-900 px-2.5 py-0.5 text-[10px] font-bold text-white">
                      {hook.angle_tag}
                    </span>
                    <button
                      type="button"
                      onClick={() => void copyText(key, script)}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-slate-300 bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                    >
                      {copiedKey === key ? (
                        <Check className="h-3 w-3 text-emerald-700" aria-hidden="true" />
                      ) : (
                        <Copy className="h-3 w-3" aria-hidden="true" />
                      )}
                      <span>{copiedKey === key ? 'Đã chép' : 'Copy'}</span>
                    </button>
                  </div>
                  <p className="mt-1.5 text-[11px] font-semibold text-[var(--color-primary)]">
                    Đánh vào: {hook.target_pain}
                  </p>
                  <blockquote className="mt-2 rounded-lg border border-blue-200 bg-white p-2.5 text-xs font-bold leading-relaxed text-slate-900">
                    &ldquo;{hook.hook_3s}&rdquo;
                  </blockquote>
                  <p className="mt-2 text-xs leading-relaxed text-slate-600">
                    <strong className="text-slate-800">Sườn quay:</strong> {hook.body_outline}
                  </p>
                </div>
              </article>
            );
          })}
        </div>
      </section>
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
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-sm">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-4 py-3 sm:gap-3 sm:px-6">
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
                className="h-6 w-auto max-w-[140px] object-contain sm:h-8 sm:max-w-none"
              />
            </button>
            <span className="hidden items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600 sm:inline-flex">
              <Globe className="h-3 w-3 text-[var(--color-primary)]" aria-hidden="true" />
              <span>{data?.is_demo ? 'Báo cáo mẫu công khai' : 'Báo cáo công khai · Chỉ đọc'}</span>
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={onStartFree}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[var(--color-primary)] px-3 py-2 text-xs font-bold text-white shadow-xs transition-colors hover:bg-blue-900 sm:px-4 sm:text-sm"
            >
              <span className="hidden sm:inline">
                {isSignedIn ? 'Vào bảng điều khiển' : 'Tự quét đối thủ của bạn miễn phí'}
              </span>
              <span className="sm:hidden">{isSignedIn ? 'Vào Dashboard' : 'Tự quét miễn phí'}</span>
              <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl min-w-0 space-y-6 px-4 py-6 pb-20 sm:px-6">
        {loading && (
          <div
            role="status"
            className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-slate-200 bg-white px-6 py-16 text-center shadow-xs"
          >
            <Loader2 className="h-7 w-7 animate-spin text-[var(--color-primary)]" aria-hidden="true" />
            <p className="text-sm font-semibold text-slate-800">Đang tải báo cáo công khai…</p>
          </div>
        )}

        {!loading && error && (
          <section className="mx-auto max-w-xl rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-xs">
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
            {/* Meta trust bar */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-blue-100 bg-blue-50/50 px-4 py-2.5 text-xs text-slate-700">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--color-primary)]">
                  <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>
                    {data.is_demo
                      ? 'Báo cáo mẫu công khai của ReviewPulse VN — xem trước đầy đủ không cần tài khoản'
                      : 'Báo cáo chia sẻ công khai (chỉ đọc) — tự động ẩn toàn bộ thông tin nội bộ của shop'}
                  </span>
                </span>
              </div>
              <div className="flex items-center gap-3 text-[11px] text-slate-500">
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
            <section className="overflow-hidden rounded-2xl border border-blue-200 bg-gradient-to-r from-[#1E40AF] via-[#1D4ED8] to-[#1E3A8A] p-6 text-white shadow-md sm:p-8">
              <div className="flex flex-col items-start justify-between gap-5 lg:flex-row lg:items-center">
                <div className="max-w-2xl">
                  <p className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-bold text-blue-50">
                    <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Dành cho Chủ shop Shopee / TikTok Shop, Team tìm hàng nhập &amp; KOC</span>
                  </p>
                  <h2 className="mt-3 text-xl font-bold tracking-tight text-white sm:text-2xl">
                    Muốn tự quét sản phẩm hoặc soi gộp 3–5 đối thủ trong ngách của bạn?
                  </h2>
                  <p className="mt-1.5 text-sm leading-relaxed text-blue-100">
                    Bắt đầu miễn phí 0đ ngay hôm nay (3 lượt phân tích miễn phí / 7 ngày) hoặc chọn Gói Lẻ chỉ{' '}
                    <strong className="font-mono-num text-white">99.000 đ / 30 lượt</strong> dùng trọn 6 tháng không lo phí thuê bao.
                  </p>
                </div>

                <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row lg:flex-col">
                  <button
                    type="button"
                    onClick={onStartFree}
                    className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-xl bg-white px-5 py-3 text-sm font-extrabold text-[var(--color-primary)] shadow-sm transition-colors hover:bg-blue-50"
                  >
                    <span>
                      {isSignedIn
                        ? 'Mở bảng điều khiển của tôi'
                        : 'Tự quét đối thủ của bạn miễn phí'}
                    </span>
                    <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={onGoHome}
                    className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-white/30 bg-white/10 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-white/20"
                  >
                    <span>Tìm hiểu thêm về ReviewPulse VN</span>
                  </button>
                </div>
              </div>
            </section>
          </>
        )}
      </main>
    </div>
  );
}
