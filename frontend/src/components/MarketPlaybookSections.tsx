import { useCallback, useEffect, useState } from 'react';
import {
  Building2,
  Calculator,
  CalendarClock,
  Check,
  ClipboardCheck,
  Copy,
  FileText,
  Image as ImageIcon,
  MessageSquareWarning,
  Palette,
  Printer,
  ShieldAlert,
  Sparkles,
  Video,
} from 'lucide-react';
import type { MarketPlaybook } from '../types';

interface MarketPlaybookSectionsProps {
  nicheName: string;
  targetChannel: string;
  competitorCount: number;
  totalValidReviews: number;
  avgNegativePct: number;
  playbook: MarketPlaybook;
  onNotify?: (title: string, detail?: string) => void;
}

const SEVERITY_STYLES: Record<string, string> = {
  'Chí mạng': 'bg-red-100 text-red-800 border-red-200',
  Cao: 'bg-amber-100 text-amber-900 border-amber-200',
  'Trung bình': 'bg-slate-100 text-slate-700 border-slate-200',
};

function formatVnd(amount: number): string {
  return `${Math.round(amount).toLocaleString('vi-VN')} đ`;
}

export function MarketPlaybookSections({
  nicheName,
  targetChannel,
  competitorCount,
  totalValidReviews,
  avgNegativePct,
  playbook,
  onNotify,
}: MarketPlaybookSectionsProps) {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [showPitchConfig, setShowPitchConfig] = useState(false);
  const [agencyName, setAgencyName] = useState('');
  const [clientName, setClientName] = useState('');

  // Brand ROI / Return-loss calculator
  const suggestedCutPct = Number(
    Math.min(12, Math.max(2, avgNegativePct > 0 ? avgNegativePct * 0.12 : 3)).toFixed(1),
  );
  const [monthlyOrders, setMonthlyOrders] = useState<number>(1000);
  const [returnCostPerOrder, setReturnCostPerOrder] = useState<number>(45000);
  const [targetReductionPct, setTargetReductionPct] = useState<number>(suggestedCutPct);

  useEffect(() => {
    setTargetReductionPct(suggestedCutPct);
  }, [nicheName, suggestedCutPct]);

  const savedOrdersPerMonth = Math.max(
    0,
    Math.round((Math.max(0, monthlyOrders) * Math.max(0, targetReductionPct)) / 100),
  );
  const savedPerMonthVnd = savedOrdersPerMonth * Math.max(0, returnCostPerOrder);
  const savedPerQuarterVnd = savedPerMonthVnd * 3;

  const copyText = useCallback(
    async (key: string, text: string, label: string) => {
      if (!text.trim()) return;
      try {
        await navigator.clipboard.writeText(text);
        setCopiedKey(key);
        onNotify?.(`Đã sao chép ${label}`);
        window.setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1800);
      } catch {
        onNotify?.('Không thể tự động sao chép', 'Hãy bôi đen đoạn chữ để sao chép thủ công.');
      }
    },
    [onNotify],
  );

  const rootCauses = playbook.root_cause_clusters ?? [];
  const battlecard = playbook.live_objection_battlecard ?? [];
  const roadmap = playbook.execution_roadmap ?? [];

  const designerBriefAll = [
    `[BRIEF THIẾT KẾ BỘ ẢNH SHOPEE — ${nicheName}]`,
    `Kênh: ${targetChannel} | Dựa trên ${totalValidReviews} đánh giá thật (${competitorCount} đối thủ)`,
    '',
    ...playbook.shopee_cover_angles.flatMap((c, i) => [
      `${c.slide_slot || `Slide ${i + 1}`} — Xử lý lỗi: ${c.attacked_pain}`,
      `- Tiêu đề chính: "${c.headline}"`,
      ...(c.sub_headline ? [`- Dòng phụ: ${c.sub_headline}`] : []),
      `- Ảnh chứng minh: ${c.visual_proof_idea}`,
      ...(c.designer_brief ? [`- Chỉ dẫn Designer: ${c.designer_brief}`] : []),
      '',
    ]),
  ].join('\n');

  const videoBriefAll = [
    `[BRIEF KỊCH BẢN VIDEO 35S — KOC / EDITOR / ADS — ${nicheName}]`,
    `Kênh: ${targetChannel}`,
    '',
    ...playbook.tiktok_video_hooks.flatMap((h, i) => [
      `Video #${i + 1}: [${h.angle_tag}] (Đánh vào: ${h.target_pain})`,
      `- Hook 0–3s: "${h.hook_3s}"`,
      ...(h.on_screen_text ? [`- Chữ nổi màn hình: ${h.on_screen_text}`] : []),
      `- Cảnh chứng minh 4–22s: ${h.body_outline}`,
      ...(h.cta_line ? [`- CTA 23–35s: ${h.cta_line}`] : []),
      ...(h.compliance_note ? [`- Lưu ý kiểm duyệt Ads: ${h.compliance_note}`] : []),
      '',
    ]),
  ].join('\n');

  const liveBriefAll = [
    `[BATTLECARD LIVESTREAM & CSKH — ${nicheName}]`,
    '',
    ...battlecard.flatMap((card, i) => [
      `Tình huống #${i + 1} (${card.source_pain}):`,
      `- Khách hỏi: "${card.customer_objection}"`,
      `- Lời đáp Host/CSKH: ${card.host_reply_script}`,
      `- Thao tác chứng minh trên Live: ${card.live_demo_action}`,
      '',
    ]),
  ].join('\n');

  const opsBriefAll = [
    `[CHECKLIST KHO / QC & LỘ TRÌNH 30 NGÀY — ${nicheName}]`,
    '',
    '1. CHECKLIST KIỂM HÀNG & XƯỞNG:',
    ...playbook.product_sourcing_checklist.map((item, i) => `${i + 1}. ${item}`),
    '',
    ...(roadmap.length > 0
      ? [
          '2. LỘ TRÌNH TRIỂN KHAI 30 NGÀY:',
          ...roadmap.flatMap((sp) => [
            `- ${sp.phase} [Phụ trách: ${sp.owner_team}]`,
            `  Đầu việc: ${sp.deliverables}`,
            `  KPI: ${sp.target_kpi}`,
          ]),
        ]
      : []),
  ].join('\n');

  const hasWhiteLabel = Boolean(agencyName.trim() || clientName.trim());

  return (
    <div className="space-y-5">
      {/* White-Label Pitch Cover Header (visible when filled, also shows at top of PDF print) */}
      {hasWhiteLabel && (
        <section className="rp-print-avoid-break rounded-2xl border border-[var(--color-primary)]/30 bg-gradient-to-r from-[#1E3A8A] to-[#1E40AF] p-5 text-white shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-[11px] font-bold tracking-wider text-blue-200 uppercase">
                Báo cáo phân tích đối thủ &amp; kế hoạch tăng trưởng sàn TMĐT
              </p>
              <h2 className="mt-1 text-lg font-extrabold tracking-tight sm:text-xl">
                {clientName.trim() ? `Đề xuất chiến lược cho: ${clientName.trim()}` : nicheName}
              </h2>
              <p className="mt-0.5 text-xs text-blue-100">
                {agencyName.trim() ? `Thực hiện bởi: ${agencyName.trim()} · ` : ''}
                {competitorCount} đối thủ · {totalValidReviews.toLocaleString('vi-VN')} đánh giá hợp lệ
              </p>
            </div>
            <span className="rounded-full border border-white/25 bg-white/10 px-3 py-1 text-[11px] font-semibold text-blue-50">
              {targetChannel}
            </span>
          </div>
        </section>
      )}

      {/* Agency Pitch Toolbar & 4 Department Brief Copy Buttons */}
      <section className="rp-no-print rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
              <Sparkles className="h-4 w-4 text-[var(--color-primary)]" aria-hidden="true" />
              <span>Bộ công cụ Agency: Giao việc từng phòng ban &amp; Xuất Pitch Deck</span>
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Copy thẳng brief chuẩn gửi vào nhóm Zalo / Lark / Slack hoặc xuất file PDF A4 gửi khách hàng duyệt.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowPitchConfig((prev) => !prev)}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold transition-colors ${
                showPitchConfig || hasWhiteLabel
                  ? 'border-[var(--color-primary)] bg-blue-50 text-[var(--color-primary)]'
                  : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              <Building2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Gắn tên Agency / Brand</span>
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[var(--color-primary)] px-3.5 py-2 text-xs font-bold text-white shadow-xs transition-colors hover:bg-blue-900"
            >
              <Printer className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Xuất PDF Pitch Deck (A4)</span>
            </button>
          </div>
        </div>

        {showPitchConfig && (
          <div className="mt-3 grid grid-cols-1 gap-3 rounded-xl border border-blue-100 bg-blue-50/50 p-3 sm:grid-cols-2">
            <label className="block text-xs font-semibold text-slate-700">
              Tên Agency / Đơn vị tư vấn
              <input
                type="text"
                value={agencyName}
                onChange={(e) => setAgencyName(e.target.value)}
                placeholder="Ví dụ: Tuki Agency / Growth Ecom Team"
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-normal text-slate-900"
              />
            </label>
            <label className="block text-xs font-semibold text-slate-700">
              Tên khách hàng / Brand trình bày
              <input
                type="text"
                value={clientName}
                onChange={(e) => setClientName(e.target.value)}
                placeholder="Ví dụ: Brand Thời Trang ABC"
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-normal text-slate-900"
              />
            </label>
          </div>
        )}

        <div className="mt-3.5 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
          <button
            type="button"
            onClick={() => void copyText('dept-designer', designerBriefAll, 'Brief Designer (Ảnh Shopee)')}
            className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50/70 px-3 py-2 text-xs font-semibold text-amber-950 transition-colors hover:bg-amber-100"
          >
            {copiedKey === 'dept-designer' ? (
              <Check className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
            ) : (
              <Palette className="h-3.5 w-3.5 text-amber-700" aria-hidden="true" />
            )}
            <span>{copiedKey === 'dept-designer' ? 'Đã chép Brief' : 'Brief Designer (Ảnh)'}</span>
          </button>

          <button
            type="button"
            onClick={() => void copyText('dept-video', videoBriefAll, 'Brief KOC / Editor (Video 35s)')}
            className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50/70 px-3 py-2 text-xs font-semibold text-[var(--color-primary)] transition-colors hover:bg-blue-100"
          >
            {copiedKey === 'dept-video' ? (
              <Check className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
            ) : (
              <Video className="h-3.5 w-3.5 text-[var(--color-primary)]" aria-hidden="true" />
            )}
            <span>{copiedKey === 'dept-video' ? 'Đã chép Brief' : 'Brief KOC / Video 35s'}</span>
          </button>

          <button
            type="button"
            disabled={battlecard.length === 0}
            onClick={() => void copyText('dept-live', liveBriefAll, 'Brief Host Live & CSKH')}
            className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {copiedKey === 'dept-live' ? (
              <Check className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
            ) : (
              <MessageSquareWarning className="h-3.5 w-3.5 text-slate-700" aria-hidden="true" />
            )}
            <span>{copiedKey === 'dept-live' ? 'Đã chép Brief' : 'Brief Host Live & CSKH'}</span>
          </button>

          <button
            type="button"
            onClick={() => void copyText('dept-ops', opsBriefAll, 'Brief Kho / QC & Lộ trình 30 ngày')}
            className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-xs font-semibold text-emerald-900 transition-colors hover:bg-emerald-100"
          >
            {copiedKey === 'dept-ops' ? (
              <Check className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
            ) : (
              <ClipboardCheck className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
            )}
            <span>{copiedKey === 'dept-ops' ? 'Đã chép Brief' : 'Brief Kho / QC & 30 ngày'}</span>
          </button>
        </div>
      </section>

      {/* Interactive Brand ROI & Return-Loss Pitch Calculator */}
      <section className="rp-print-avoid-break rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
              <Calculator className="h-4 w-4 text-[var(--color-primary)]" aria-hidden="true" />
              <span>Máy tính ROI chặn đơn hoàn (Số liệu pitch ngân sách với Brand / Chủ shop)</span>
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Ước tính trực tiếp tiền lãi ròng giữ lại nếu xử lý các tử huyệt ngành hàng dựa trên chi phí vận hành thật của shop.
            </p>
          </div>
        </div>

        <div className="mt-3.5 grid grid-cols-1 gap-4 lg:grid-cols-12 lg:items-center">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 lg:col-span-7">
            <label className="block text-xs font-semibold text-slate-700">
              Đơn hàng / tháng
              <input
                type="number"
                min={0}
                step={100}
                value={monthlyOrders}
                onChange={(e) => setMonthlyOrders(Math.max(0, Number(e.target.value) || 0))}
                className="font-mono-num mt-1 w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm font-semibold text-slate-900"
              />
            </label>
            <label className="block text-xs font-semibold text-slate-700">
              Chi phí / đơn hoàn (đ)
              <input
                type="number"
                min={0}
                step={5000}
                value={returnCostPerOrder}
                onChange={(e) => setReturnCostPerOrder(Math.max(0, Number(e.target.value) || 0))}
                className="font-mono-num mt-1 w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm font-semibold text-slate-900"
              />
            </label>
            <label className="block text-xs font-semibold text-slate-700">
              Mục tiêu giảm hoàn (%)
              <input
                type="number"
                min={0}
                max={40}
                step={0.5}
                value={targetReductionPct}
                onChange={(e) => setTargetReductionPct(Math.max(0, Math.min(40, Number(e.target.value) || 0)))}
                className="font-mono-num mt-1 w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm font-semibold text-slate-900"
              />
            </label>
          </div>

          <div className="grid grid-cols-3 gap-2.5 lg:col-span-5">
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-center">
              <p className="text-[10px] font-bold tracking-wide text-slate-500 uppercase">Chặn / tháng</p>
              <p className="font-mono-num mt-1 text-base font-extrabold text-slate-900 sm:text-lg">
                {savedOrdersPerMonth.toLocaleString('vi-VN')}
              </p>
              <p className="text-[10px] text-slate-500">đơn hoàn</p>
            </div>
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-center">
              <p className="text-[10px] font-bold tracking-wide text-emerald-800 uppercase">Giữ / tháng</p>
              <p className="font-mono-num mt-1 text-sm font-extrabold text-emerald-900 sm:text-base">
                {formatVnd(savedPerMonthVnd)}
              </p>
              <p className="text-[10px] text-emerald-700">lãi ròng</p>
            </div>
            <div className="rounded-xl border border-blue-200 bg-blue-50 p-3 text-center">
              <p className="text-[10px] font-bold tracking-wide text-[var(--color-primary)] uppercase">Giữ / quý</p>
              <p className="font-mono-num mt-1 text-sm font-extrabold text-[var(--color-heading)] sm:text-base">
                {formatVnd(savedPerQuarterVnd)}
              </p>
              <p className="text-[10px] text-blue-700">90 ngày</p>
            </div>
          </div>
        </div>
      </section>

      {/* 1. Root-Cause VOC Bank */}
      {rootCauses.length > 0 && (
        <section className="rp-print-avoid-break rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="flex items-center gap-1.5 text-sm font-bold text-slate-900 sm:text-base">
                <FileText className="h-4 w-4 text-[var(--color-destructive)]" aria-hidden="true" />
                <span>Phân rã nguyên nhân gốc &amp; Ngân hàng ngôn ngữ khách hàng (VOC Bank)</span>
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Tách sâu từng lỗi cụ thể dưới 7 nhóm lớn kèm đúng cụm từ đời thường khách dùng để đưa thẳng vào tiêu đề Ads &amp; SEO.
              </p>
            </div>
          </div>

          <div className="mt-3.5 grid grid-cols-1 gap-3 md:grid-cols-2">
            {rootCauses.map((rc, idx) => {
              const key = `rc-${idx}`;
              return (
                <article
                  key={idx}
                  className="rp-print-avoid-break rounded-xl border border-slate-200 bg-slate-50/70 p-3.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                          SEVERITY_STYLES[rc.severity] ?? SEVERITY_STYLES['Trung bình']
                        }`}
                      >
                        {rc.severity}
                      </span>
                      <span className="rounded bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                        {rc.parent_category}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        void copyText(key, rc.customer_language, 'ngôn ngữ khách hàng (VOC)')
                      }
                      className="rp-no-print inline-flex cursor-pointer items-center gap-1 rounded border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-700 hover:bg-slate-100"
                    >
                      {copiedKey === key ? (
                        <Check className="h-3 w-3 text-emerald-700" aria-hidden="true" />
                      ) : (
                        <Copy className="h-3 w-3" aria-hidden="true" />
                      )}
                      <span>{copiedKey === key ? 'Đã chép' : 'Copy VOC'}</span>
                    </button>
                  </div>
                  <p className="mt-2 text-sm font-bold text-slate-900">{rc.sub_issue}</p>
                  <p className="mt-1.5 rounded-lg border border-blue-100 bg-white px-2.5 py-1.5 text-xs italic text-slate-700">
                    Ngôn ngữ khách: {rc.customer_language}
                  </p>
                  <p className="mt-1.5 text-xs text-slate-600">
                    <strong className="text-slate-800">Tác động:</strong> {rc.business_impact}
                  </p>
                </article>
              );
            })}
          </div>
        </section>
      )}

      {/* 2. Sourcing Checklist + 4-Slide Shopee Designer Brief */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <section className="rp-print-avoid-break rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5 lg:col-span-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
              <ClipboardCheck className="h-4 w-4 text-[var(--color-primary)]" aria-hidden="true" />
              <span>Checklist nhập hàng &amp; QC xưởng</span>
            </h2>
            <button
              type="button"
              onClick={() =>
                void copyText(
                  'sourcing',
                  playbook.product_sourcing_checklist.map((s, i) => `${i + 1}. ${s}`).join('\n'),
                  'checklist nhập hàng',
                )
              }
              className="rp-no-print inline-flex cursor-pointer items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
            >
              {copiedKey === 'sourcing' ? (
                <Check className="h-3 w-3 text-emerald-600" aria-hidden="true" />
              ) : (
                <Copy className="h-3 w-3" aria-hidden="true" />
              )}
              <span>{copiedKey === 'sourcing' ? 'Đã chép' : 'Copy'}</span>
            </button>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Kiểm tra đủ các mục này trước khi chốt lô để tránh lặp lại đúng lỗi 1–2 sao của đối thủ.
          </p>
          <ul className="mt-3 space-y-2.5">
            {playbook.product_sourcing_checklist.map((item, idx) => (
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

        <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5 lg:col-span-8">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
                <ImageIcon className="h-4 w-4 text-amber-600" aria-hidden="true" />
                <span>Bộ Brief 4 Slide ảnh Shopee (Giao thẳng Designer)</span>
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Gắn rõ vị trí từng slide, tiêu đề chính/phụ và chỉ dẫn bố cục xử lý thẳng tử huyệt đối thủ.
              </p>
            </div>
          </div>

          <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
            {playbook.shopee_cover_angles.map((angle, idx) => {
              const key = `cover-${idx}`;
              const copyBody = [
                `${angle.slide_slot || `Slide ${idx + 1}`} — Xử lý lỗi: ${angle.attacked_pain}`,
                `Tiêu đề: ${angle.headline}`,
                ...(angle.sub_headline ? [`Dòng phụ: ${angle.sub_headline}`] : []),
                `Ảnh chứng minh: ${angle.visual_proof_idea}`,
                ...(angle.designer_brief ? [`Brief Designer: ${angle.designer_brief}`] : []),
              ].join('\n');
              return (
                <article
                  key={idx}
                  className="rp-print-avoid-break flex flex-col justify-between rounded-xl border border-amber-200/80 bg-amber-50/35 p-3.5"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {angle.slide_slot && (
                          <span className="rounded bg-slate-900 px-2 py-0.5 text-[10px] font-bold text-white">
                            {angle.slide_slot}
                          </span>
                        )}
                        <span className="rounded bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-950">
                          {angle.attacked_pain}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => void copyText(key, copyBody, `brief ảnh #${idx + 1}`)}
                        className="rp-no-print inline-flex shrink-0 cursor-pointer items-center gap-1 rounded border border-amber-200 bg-white px-2 py-0.5 text-[10px] font-semibold text-amber-950 hover:bg-amber-100"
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
                    {angle.sub_headline && (
                      <p className="mt-1 text-xs font-medium text-slate-700">
                        {angle.sub_headline}
                      </p>
                    )}
                    <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                      <strong className="text-slate-800">Chụp chứng minh:</strong>{' '}
                      {angle.visual_proof_idea}
                    </p>
                    {angle.designer_brief && (
                      <p className="mt-2 rounded-lg border border-amber-200/70 bg-white px-2.5 py-1.5 text-[11px] leading-relaxed text-slate-700">
                        <strong className="text-amber-950">Brief Designer:</strong>{' '}
                        {angle.designer_brief}
                      </p>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      </div>

      {/* 3. Full 35s TikTok / Reels / GMV Max Video Scripts */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-1.5 text-sm font-bold text-slate-900 sm:text-base">
              <Video className="h-4 w-4 text-[var(--color-primary)]" aria-hidden="true" />
              <span>Kịch bản Video 35 giây hoàn chỉnh (TikTok Shop / Reels / GMV Max)</span>
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Đủ 4 nhịp chuyển đổi: Hook 0–3s, Text nổi màn hình, Cảnh chứng minh 4–22s, CTA 23–35s và lưu ý tránh từ cấm kiểm duyệt Ads.
            </p>
          </div>
        </div>

        <div className="mt-3.5 grid grid-cols-1 gap-3.5 lg:grid-cols-3">
          {playbook.tiktok_video_hooks.map((hook, idx) => {
            const key = `hook-${idx}`;
            const script = [
              `[${hook.angle_tag} — Đánh vào: ${hook.target_pain}]`,
              `Hook 0–3s: "${hook.hook_3s}"`,
              ...(hook.on_screen_text ? [`Text màn hình: ${hook.on_screen_text}`] : []),
              `Cảnh chứng minh 4–22s: ${hook.body_outline}`,
              ...(hook.cta_line ? [`CTA 23–35s: ${hook.cta_line}`] : []),
              ...(hook.compliance_note ? [`Kiểm duyệt Ads: ${hook.compliance_note}`] : []),
            ].join('\n');
            return (
              <article
                key={idx}
                className="rp-print-avoid-break flex flex-col justify-between rounded-xl border border-slate-200 bg-slate-50/70 p-4"
              >
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="rounded-full bg-slate-900 px-2.5 py-0.5 text-[10px] font-bold text-white">
                      {hook.angle_tag}
                    </span>
                    <button
                      type="button"
                      onClick={() => void copyText(key, script, `kịch bản video #${idx + 1}`)}
                      className="rp-no-print inline-flex cursor-pointer items-center gap-1 rounded-md border border-slate-300 bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                    >
                      {copiedKey === key ? (
                        <Check className="h-3 w-3 text-emerald-700" aria-hidden="true" />
                      ) : (
                        <Copy className="h-3 w-3" aria-hidden="true" />
                      )}
                      <span>{copiedKey === key ? 'Đã chép' : 'Copy kịch bản'}</span>
                    </button>
                  </div>

                  <p className="text-[11px] font-semibold text-[var(--color-primary)]">
                    Đánh vào: {hook.target_pain}
                  </p>

                  <blockquote className="rounded-lg border border-blue-200 bg-white p-2.5 text-xs font-bold leading-relaxed text-slate-900">
                    <span className="mb-1 block text-[10px] font-bold tracking-wider text-blue-700 uppercase">
                      0–3s Hook mở đầu
                    </span>
                    &ldquo;{hook.hook_3s}&rdquo;
                  </blockquote>

                  {hook.on_screen_text && (
                    <div className="rounded-md bg-slate-900 px-2.5 py-1.5 text-[11px] font-bold text-amber-300">
                      TEXT: {hook.on_screen_text}
                    </div>
                  )}

                  <p className="text-xs leading-relaxed text-slate-700">
                    <strong className="text-slate-900">4–22s Cảnh chứng minh:</strong>{' '}
                    {hook.body_outline}
                  </p>

                  {hook.cta_line && (
                    <p className="rounded-lg border border-emerald-200 bg-emerald-50/70 px-2.5 py-1.5 text-xs text-emerald-950">
                      <strong>23–35s CTA:</strong> {hook.cta_line}
                    </p>
                  )}

                  {hook.compliance_note && (
                    <p className="flex items-start gap-1.5 rounded-lg border border-amber-200 bg-amber-50/60 px-2.5 py-1.5 text-[11px] text-amber-950">
                      <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700" aria-hidden="true" />
                      <span>{hook.compliance_note}</span>
                    </p>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      </section>

      {/* 4. Livestream & CSKH Objection Battlecard */}
      {battlecard.length > 0 && (
        <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="flex items-center gap-1.5 text-sm font-bold text-slate-900 sm:text-base">
                <MessageSquareWarning className="h-4 w-4 text-amber-600" aria-hidden="true" />
                <span>Livestream &amp; CSKH Objection Battlecard (Gỡ nghi ngờ trực tiếp trên sóng)</span>
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Tổng hợp đúng các câu hỏi khó khách hay bình luận trên Live / Inbox rút từ nỗi đau 1–2 sao đối thủ kèm thao tác chứng minh ngay trước camera.
              </p>
            </div>
          </div>

          <div className="mt-3.5 grid grid-cols-1 gap-3.5 md:grid-cols-2">
            {battlecard.map((card, idx) => {
              const key = `live-${idx}`;
              const copyBody = `Khách hỏi: "${card.customer_objection}"\nHost/CSKH đáp: ${card.host_reply_script}\nThao tác trên Live: ${card.live_demo_action}`;
              return (
                <article
                  key={idx}
                  className="rp-print-avoid-break rounded-xl border border-slate-200 bg-slate-50/60 p-4"
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="rounded bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-950">
                      Nguồn nghi ngờ: {card.source_pain}
                    </span>
                    <button
                      type="button"
                      onClick={() => void copyText(key, copyBody, `thẻ xử lý từ chối #${idx + 1}`)}
                      className="rp-no-print inline-flex shrink-0 cursor-pointer items-center gap-1 rounded border border-slate-300 bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-700 hover:bg-slate-100"
                    >
                      {copiedKey === key ? (
                        <Check className="h-3 w-3 text-emerald-700" aria-hidden="true" />
                      ) : (
                        <Copy className="h-3 w-3" aria-hidden="true" />
                      )}
                      <span>{copiedKey === key ? 'Đã chép' : 'Copy'}</span>
                    </button>
                  </div>
                  <p className="mt-2 text-sm font-bold text-slate-900">
                    &ldquo;{card.customer_objection}&rdquo;
                  </p>
                  <div className="mt-2 rounded-lg border border-blue-100 bg-white p-2.5 text-xs leading-relaxed text-slate-800">
                    <strong className="text-[var(--color-primary)]">Lời đáp Host / CSKH:</strong>{' '}
                    {card.host_reply_script}
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-slate-700">
                    <strong className="text-slate-900">Thao tác tay trước camera:</strong>{' '}
                    {card.live_demo_action}
                  </p>
                </article>
              );
            })}
          </div>
        </section>
      )}

      {/* 5. 30-Day Agency Execution Roadmap */}
      {roadmap.length > 0 && (
        <section className="rp-print-avoid-break rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="flex items-center gap-1.5 text-sm font-bold text-slate-900 sm:text-base">
                <CalendarClock className="h-4 w-4 text-emerald-700" aria-hidden="true" />
                <span>Lộ trình triển khai 30 ngày theo phòng ban (Agency Execution Roadmap)</span>
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Chia rõ mốc thời gian, phòng ban chịu trách nhiệm, đầu việc bàn giao và KPI đo lường hiệu quả báo cáo Brand.
              </p>
            </div>
          </div>

          <div className="mt-3.5 grid grid-cols-1 gap-3.5 lg:grid-cols-3">
            {roadmap.map((sprint, idx) => (
              <article
                key={idx}
                className="rp-print-avoid-break flex flex-col justify-between rounded-xl border border-emerald-200/80 bg-emerald-50/30 p-4"
              >
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono-num inline-flex h-6 w-6 items-center justify-center rounded-full bg-emerald-700 text-xs font-bold text-white">
                      {idx + 1}
                    </span>
                    <span className="rounded-full border border-emerald-200 bg-white px-2.5 py-0.5 text-[10px] font-bold text-emerald-900">
                      {sprint.owner_team}
                    </span>
                  </div>
                  <h3 className="mt-2.5 text-sm font-bold text-slate-900">{sprint.phase}</h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-700">
                    {sprint.deliverables}
                  </p>
                </div>
                <div className="mt-3 rounded-lg border border-emerald-200 bg-white px-3 py-2 text-[11px] leading-relaxed text-emerald-950">
                  <strong>KPI mục tiêu:</strong> {sprint.target_kpi}
                </div>
              </article>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
