import { ArrowUpCircle, Coins, Gauge, RefreshCw } from 'lucide-react';
import { quotaChanged, type Allowance, type DailyQuota } from '../api';
import type { HealthResponse, PlanId } from '../types';

function QuotaRow({ name, value, hasBackup }: { name: string; value: Allowance; hasBackup: boolean }) {
  const exhausted = value.remaining === 0;
  const pct = value.limit > 0 ? Math.min(100, (100 * value.remaining) / value.limit) : 0;
  return (
    <div className="mt-2">
      <div className="flex items-center justify-between gap-1 text-xs">
        <span className="font-medium text-slate-700">{name}</span>
        <span
          className={`font-mono-num font-semibold ${
            exhausted ? (hasBackup ? 'text-[var(--color-primary)]' : 'text-amber-800') : 'text-slate-900'
          }`}
        >
          Còn {value.remaining}/{value.limit}
        </span>
      </div>
      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-200" aria-hidden="true">
        <div
          className={`h-full rounded-full ${
            exhausted ? (hasBackup ? 'bg-blue-400' : 'bg-amber-500') : 'bg-[var(--color-primary)]'
          }`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

const PLAN_LABELS: Record<PlanId, { label: string; style: string }> = {
  free: { label: 'FREE', style: 'bg-slate-200 text-slate-700' },
  pro: { label: 'PRO', style: 'bg-blue-100 text-[var(--color-primary)]' },
  business: { label: 'BUSINESS', style: 'bg-amber-100 text-amber-800' },
};

const shortDateFormatter = new Intl.DateTimeFormat('vi-VN', {
  timeZone: 'Asia/Ho_Chi_Minh',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
});

function formatShortDate(unixSeconds: number): string {
  if (!unixSeconds || unixSeconds <= 0) return '';
  const d = new Date(unixSeconds * 1000);
  return Number.isNaN(d.getTime()) ? '' : shortDateFormatter.format(d);
}

interface QuotaProps {
  quota: DailyQuota | null;
  failed: boolean;
  health: HealthResponse | null;
  currentPlan?: PlanId;
  onUpgrade?: () => void;
}

export function QuotaCard({ quota, failed, health, currentPlan = 'free', onUpgrade }: QuotaProps) {
  const planKey: PlanId = quota?.plan ?? currentPlan;
  const planMeta = PLAN_LABELS[planKey] ?? PLAN_LABELS.free;
  const isWeekly = quota ? (quota.reset_period ? quota.reset_period === 'weekly' : planKey === 'free') : planKey === 'free';
  const creditBalance = quota?.credit_balance ?? 0;
  const creditExpiresAt = quota?.credit_expires_at ?? 0;
  const hasCredits = creditBalance > 0;
  const noAnalysis = quota?.analysis.remaining === 0;
  const noTools = quota?.tools.remaining === 0;
  const fallback = !health?.ai_configured || (noAnalysis && noTools && !hasCredits);

  return (
    <section
      aria-label="Lượt AI còn lại và số dư lượt mua lẻ"
      className="mx-3 mb-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5"
    >
      <div className="flex items-center justify-between gap-1">
        <h2 className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
          <Gauge className="h-4 w-4 text-[var(--color-primary)]" aria-hidden="true" />
          <span>{isWeekly ? 'Hạn mức 7 ngày' : 'Lượt hôm nay'}</span>
          <span className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${planMeta.style}`}>
            {planMeta.label}
          </span>
        </h2>
        <span className={`text-[11px] font-semibold ${fallback ? 'text-amber-800' : 'text-emerald-700'}`}>
          {health ? (fallback ? 'Tiêu chuẩn' : 'AI Sẵn sàng') : ''}
        </span>
      </div>

      <div aria-live="polite" aria-atomic="true">
        {quota ? (
          <>
            <QuotaRow name="Phân tích đánh giá" value={quota.analysis} hasBackup={hasCredits} />
            <QuotaRow name="Soi đối thủ, ảnh & SEO" value={quota.tools} hasBackup={hasCredits} />

            {/* Credit Pack Reserve Balance */}
            {hasCredits ? (
              <div className="mt-2 rounded-lg border border-blue-200 bg-blue-50/80 px-2.5 py-1.5">
                <div className="flex items-center justify-between gap-1 text-[11px]">
                  <span className="inline-flex items-center gap-1 font-semibold text-[var(--color-primary)]">
                    <Coins className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>Lượt mua lẻ</span>
                  </span>
                  <span className="font-mono-num font-extrabold text-slate-900">
                    {creditBalance} lượt
                  </span>
                </div>
                <p className="mt-0.5 text-[10px] text-slate-600">
                  {creditExpiresAt > 0
                    ? `HSD: ${formatShortDate(creditExpiresAt)} · Tự trừ khi hết lượt ${isWeekly ? 'tuần' : 'ngày'}`
                    : `Tự động trừ khi hết lượt ${isWeekly ? '7 ngày' : 'ngày'}`}
                </p>
              </div>
            ) : (noAnalysis || noTools) && (
              <p className="mt-1.5 text-[11px] font-medium text-amber-800">
                {noAnalysis && noTools
                  ? `Đã hết lượt AI ${isWeekly ? 'tuần này' : 'hôm nay'}. Nạp Gói Lẻ 99k/30 lượt để chạy tiếp ngay.`
                  : noAnalysis
                    ? `Hết lượt phân tích ${isWeekly ? '7 ngày — nạp Gói Lẻ 99k hoặc đợi Thứ 2' : 'ngày — nạp Gói Lẻ 99k hoặc đợi 00:00'}.`
                    : `Hết lượt công cụ ${isWeekly ? '7 ngày — nạp Gói Lẻ 99k hoặc đợi Thứ 2' : 'ngày — nạp Gói Lẻ 99k hoặc đợi 00:00'}.`}
              </p>
            )}

            <div className="mt-2 flex items-center justify-between gap-2">
              <span className="text-[11px] text-slate-500">
                {isWeekly ? 'Cấp mới 00:00 Thứ 2' : 'Cấp mới 00:00 (UTC+7)'}
              </span>
              {onUpgrade && (
                <button
                  type="button"
                  onClick={onUpgrade}
                  className="inline-flex cursor-pointer items-center gap-1 text-[11px] font-bold text-[var(--color-primary)] hover:underline"
                >
                  <ArrowUpCircle className="h-3 w-3" aria-hidden="true" />
                  <span>{planKey === 'free' && !hasCredits ? 'Gói Lẻ 99k' : 'Mua thêm'}</span>
                </button>
              )}
            </div>
          </>
        ) : failed ? (
          <button
            type="button"
            className="mt-2 flex min-h-8 cursor-pointer items-center gap-1.5 text-xs font-medium text-blue-700"
            onClick={() => window.dispatchEvent(new Event(quotaChanged))}
          >
            <RefreshCw aria-hidden="true" className="h-3.5 w-3.5" /> Tải lại số lượt
          </button>
        ) : (
          <p className="mt-2 text-xs text-slate-600">Đang tải hạn mức…</p>
        )}
      </div>
    </section>
  );
}
