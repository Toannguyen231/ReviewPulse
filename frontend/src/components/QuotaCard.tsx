import { ArrowUpCircle, Gauge, RefreshCw } from 'lucide-react';
import { quotaChanged, type Allowance, type DailyQuota } from '../api';
import type { HealthResponse, PlanId } from '../types';

function QuotaRow({ name, value }: { name: string; value: Allowance }) {
  const exhausted = value.remaining === 0;
  const pct = value.limit > 0 ? Math.min(100, (100 * value.remaining) / value.limit) : 0;
  return (
    <div className="mt-2">
      <div className="flex items-center justify-between gap-1 text-xs">
        <span className="font-medium text-slate-700">{name}</span>
        <span className={`font-mono-num font-semibold ${exhausted ? 'text-amber-800' : 'text-slate-900'}`}>
          {value.remaining}/{value.limit}
        </span>
      </div>
      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-200" aria-hidden="true">
        <div
          className={`h-full rounded-full ${exhausted ? 'bg-amber-500' : 'bg-[var(--color-primary)]'}`}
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
  const noAnalysis = quota?.analysis.remaining === 0;
  const noTools = quota?.tools.remaining === 0;
  const fallback = !health?.ai_configured || (noAnalysis && noTools);

  return (
    <section
      aria-label="Lượt AI còn lại trong ngày"
      className="mx-3 mb-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5"
    >
      <div className="flex items-center justify-between gap-1">
        <h2 className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
          <Gauge className="h-4 w-4 text-[var(--color-primary)]" aria-hidden="true" />
          <span>Lượt còn lại</span>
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
            <QuotaRow name="Phân tích đánh giá" value={quota.analysis} />
            <QuotaRow name="Soi ảnh & viết mô tả" value={quota.tools} />
            {(noAnalysis || noTools) && (
              <p className="mt-1.5 text-[11px] font-medium text-amber-800">
                {noAnalysis && noTools
                  ? 'Đã dùng hết lượt AI hôm nay.'
                  : noAnalysis
                    ? 'Phân tích đánh giá đã hết lượt AI.'
                    : 'Soi ảnh & viết mô tả đã hết lượt AI.'}
              </p>
            )}
            <div className="mt-2 flex items-center justify-between gap-2">
              <span className="text-[11px] text-slate-500">Cấp mới 00:00 (UTC+7)</span>
              {planKey !== 'business' && onUpgrade && (
                <button
                  type="button"
                  onClick={onUpgrade}
                  className="inline-flex cursor-pointer items-center gap-1 text-[11px] font-bold text-[var(--color-primary)] hover:underline"
                >
                  <ArrowUpCircle className="h-3 w-3" />
                  <span>{planKey === 'free' ? 'Nâng cấp' : 'Xem gói'}</span>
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
