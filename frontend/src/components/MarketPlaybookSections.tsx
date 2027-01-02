import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Building2,
  Calculator,
  CalendarClock,
  Check,
  ClipboardCheck,
  Copy,
  FileText,
  Image as ImageIcon,
  Layers,
  LayoutList,
  MessageSquareWarning,
  Palette,
  Printer,
  ShieldAlert,
  Video,
} from 'lucide-react';
import type { MarketPlaybook } from '../types';
import {
  buildDepartmentBriefs,
  buildPlaybookTabs,
  getNextTabKey,
  resolveActivePlaybookTab,
  type PlaybookTabKey,
} from '../utils/reportView';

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
  'Chí mạng': 'bg-red-50 text-red-700 border-red-200',
  Cao: 'bg-amber-50 text-amber-800 border-amber-200',
  'Trung bình': 'bg-slate-100 text-slate-700 border-slate-200',
};

function formatVnd(amount: number): string {
  return `${Math.round(amount).toLocaleString('vi-VN')} đ`;
}

function TabIcon({ tabKey }: { tabKey: PlaybookTabKey }) {
  if (tabKey === 'video') return <Video className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />;
  if (tabKey === 'covers') return <ImageIcon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />;
  if (tabKey === 'live_voc') {
    return <MessageSquareWarning className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />;
  }
  if (tabKey === 'ops') {
    return <ClipboardCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />;
  }
  return <Calculator className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />;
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
  const [requestedTab, setRequestedTab] = useState<PlaybookTabKey>('video');
  const [viewMode, setViewMode] = useState<'tabs' | 'all'>('tabs');
  const [agencyName, setAgencyName] = useState('');
  const [clientName, setClientName] = useState('');
  const [checkedOps, setCheckedOps] = useState<Record<number, boolean>>({});
  const tabRefs = useRef<Partial<Record<PlaybookTabKey, HTMLButtonElement | null>>>({});

  // Brand ROI / Return-loss calculator
  const suggestedCutPct = Number(
    Math.min(12, Math.max(2, avgNegativePct > 0 ? avgNegativePct * 0.12 : 3)).toFixed(1),
  );
  const [monthlyOrders, setMonthlyOrders] = useState<number>(1000);
  const [returnCostPerOrder, setReturnCostPerOrder] = useState<number>(45000);
  const [targetReductionPct, setTargetReductionPct] = useState<number>(suggestedCutPct);

  useEffect(() => {
    setTargetReductionPct(suggestedCutPct);
    setCheckedOps({});
  }, [nicheName, suggestedCutPct]);

  const tabs = useMemo(() => buildPlaybookTabs(playbook), [playbook]);
  const tabKeys = useMemo(() => tabs.map((t) => t.key), [tabs]);
  const activeTab = resolveActivePlaybookTab(tabs, requestedTab);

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

  const handleTabKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>, current: PlaybookTabKey) => {
    const next = getNextTabKey(tabKeys, current, event.key);
    if (!next) return;
    event.preventDefault();
    setRequestedTab(next);
    setViewMode('tabs');
    tabRefs.current[next]?.focus();
  };

  const toggleOpItem = (idx: number) => {
    setCheckedOps((prev) => ({ ...prev, [idx]: !prev[idx] }));
  };

  const rootCauses = playbook.root_cause_clusters ?? [];
  const battlecard = playbook.live_objection_battlecard ?? [];
  const roadmap = playbook.execution_roadmap ?? [];

  const briefs = useMemo(
    () =>
      buildDepartmentBriefs({
        nicheName,
        targetChannel,
        competitorCount,
        totalValidReviews,
        playbook,
      }),
    [nicheName, targetChannel, competitorCount, totalValidReviews, playbook],
  );

  const hasWhiteLabel = Boolean(agencyName.trim() || clientName.trim());
  const isPanelVisible = (key: PlaybookTabKey) => viewMode === 'all' || activeTab === key;

  const contextualBrief = useMemo(() => {
    if (activeTab === 'video') {
      return { key: 'ctx-video', label: 'Copy Brief Video', text: briefs.video, toastLabel: 'Brief KOC / Editor (Video 35s)' };
    }
    if (activeTab === 'covers') {
      return { key: 'ctx-designer', label: 'Copy Brief Ảnh', text: briefs.designer, toastLabel: 'Brief Designer (Ảnh Shopee)' };
    }
    if (activeTab === 'live_voc' && battlecard.length > 0) {
      return { key: 'ctx-live', label: 'Copy Brief Live', text: briefs.live, toastLabel: 'Brief Host Live & CSKH' };
    }
    if (activeTab === 'ops') {
      return { key: 'ctx-ops', label: 'Copy Brief Kho', text: briefs.ops, toastLabel: 'Brief Kho / QC & Lộ trình 30 ngày' };
    }
    return null;
  }, [activeTab, briefs, battlecard.length]);

  const videoGridClass =
    playbook.tiktok_video_hooks.length === 4 || playbook.tiktok_video_hooks.length === 2
      ? 'grid-cols-1 gap-4 md:grid-cols-2'
      : 'grid-cols-1 gap-4 lg:grid-cols-3';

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

      {/* Sticky Liquid Glass Command & Accessible Tab Bar (controls only; content cards stay crisp solid white) */}
      <div className="rp-no-print rp-glass-bar sticky top-[57px] z-20 rounded-2xl border border-slate-200/90 p-2 shadow-sm sm:top-[61px]">
        <div className="flex flex-col gap-2 xl:flex-row xl:items-center xl:justify-between">
          <div
            role="tablist"
            aria-label="Các mục Playbook hành động"
            className="flex min-w-0 items-center gap-1 overflow-x-auto pb-0.5 [-ms-overflow-style:none] [scrollbar-width:none] xl:pb-0 [&::-webkit-scrollbar]:hidden"
          >
            {tabs.map((tab) => {
              const isSelected = viewMode === 'tabs' && activeTab === tab.key;
              return (
                <button
                  key={tab.key}
                  ref={(el) => {
                    tabRefs.current[tab.key] = el;
                  }}
                  type="button"
                  role="tab"
                  id={`rp-playbook-tab-${tab.key}`}
                  aria-selected={isSelected}
                  aria-controls={`rp-playbook-panel-${tab.key}`}
                  tabIndex={activeTab === tab.key ? 0 : -1}
                  onKeyDown={(e) => handleTabKeyDown(e, tab.key)}
                  onClick={() => {
                    setRequestedTab(tab.key);
                    setViewMode('tabs');
                  }}
                  className={`inline-flex shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-xl px-3 py-2 text-xs font-semibold transition-colors ${
                    isSelected
                      ? 'bg-[var(--color-primary)] text-white shadow-xs'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  <TabIcon tabKey={tab.key} />
                  <span className="hidden sm:inline">{tab.label}</span>
                  <span className="sm:hidden">{tab.shortLabel}</span>
                  {tab.count !== null && (
                    <span
                      className={`font-mono-num rounded-full px-1.5 py-0.5 text-[10px] font-bold leading-none ${
                        isSelected
                          ? 'bg-white/20 text-white'
                          : 'bg-slate-200/75 text-slate-700'
                      }`}
                    >
                      {tab.count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/70 pt-2 xl:shrink-0 xl:border-t-0 xl:pt-0">
            <div
              role="group"
              aria-label="Chế độ hiển thị nội dung Playbook"
              className="inline-flex items-center rounded-xl border border-slate-200 bg-slate-100/80 p-0.5"
            >
              <button
                type="button"
                aria-pressed={viewMode === 'tabs'}
                onClick={() => setViewMode('tabs')}
                className={`inline-flex cursor-pointer items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold transition-colors ${
                  viewMode === 'tabs'
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Layers className="h-3 w-3" aria-hidden="true" />
                <span>Theo tab</span>
              </button>
              <button
                type="button"
                aria-pressed={viewMode === 'all'}
                onClick={() => setViewMode('all')}
                className={`inline-flex cursor-pointer items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold transition-colors ${
                  viewMode === 'all'
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <LayoutList className="h-3 w-3" aria-hidden="true" />
                <span>Xem tất cả</span>
              </button>
            </div>

            <div className="flex items-center gap-1.5">
              {contextualBrief ? (
                <button
                  type="button"
                  onClick={() =>
                    void copyText(contextualBrief.key, contextualBrief.text, contextualBrief.toastLabel)
                  }
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50"
                >
                  {copiedKey === contextualBrief.key ? (
                    <Check className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  <span className="hidden sm:inline">
                    {copiedKey === contextualBrief.key ? 'Đã chép' : contextualBrief.label}
                  </span>
                  <span className="sm:hidden">
                    {copiedKey === contextualBrief.key ? 'Đã chép' : 'Copy'}
                  </span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setRequestedTab('roi');
                    setViewMode('tabs');
                    document.getElementById('rp-agency-name-input')?.focus();
                  }}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50"
                >
                  <Building2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">Gắn tên Brand</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-bold text-white transition-colors hover:bg-slate-800"
              >
                <Printer className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Xuất PDF A4</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* PANEL 1: 35s TikTok / Reels / GMV Max Video Scripts */}
      {playbook.tiktok_video_hooks.length > 0 && (
        <section
          role="tabpanel"
          id="rp-playbook-panel-video"
          aria-labelledby="rp-playbook-tab-video"
          className={
            isPanelVisible('video')
              ? 'animate-rp-fade space-y-4'
              : 'rp-tab-panel-hidden space-y-4'
          }
        >
          <div className="flex flex-wrap items-end justify-between gap-2 border-b border-slate-200/80 pb-3">
            <div>
              <h2 className="flex items-center gap-2 text-base font-bold tracking-tight text-slate-900">
                <Video className="h-4 w-4 text-[var(--color-primary)]" aria-hidden="true" />
                <span>Kịch bản Video 35 giây</span>
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                4 nhịp chuyển đổi sẵn quay cho TikTok Shop, Reels và GMV Max — kèm cảnh báo kiểm duyệt Ads.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void copyText('all-video', briefs.video, 'toàn bộ kịch bản Video 35s')}
              className="rp-no-print inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              {copiedKey === 'all-video' ? (
                <Check className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
              ) : (
                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>{copiedKey === 'all-video' ? 'Đã chép' : 'Copy toàn bộ kịch bản'}</span>
            </button>
          </div>

          <div className={`grid ${videoGridClass}`}>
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
                  className="rp-print-avoid-break flex flex-col rounded-2xl border border-slate-200/90 bg-white p-5 shadow-2xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="font-mono-num inline-flex h-5 min-w-5 items-center justify-center rounded-md bg-slate-900 px-1.5 text-[10px] font-bold text-white">
                        0{idx + 1}
                      </span>
                      <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-800">
                        {hook.angle_tag}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => void copyText(key, script, `kịch bản video #${idx + 1}`)}
                      className="rp-no-print inline-flex cursor-pointer items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900"
                    >
                      {copiedKey === key ? (
                        <Check className="h-3 w-3 text-emerald-700" aria-hidden="true" />
                      ) : (
                        <Copy className="h-3 w-3" aria-hidden="true" />
                      )}
                      <span>{copiedKey === key ? 'Đã chép' : 'Copy'}</span>
                    </button>
                  </div>

                  <p className="mt-2.5 text-[11px] font-semibold text-[var(--color-primary)]">
                    Đánh vào: {hook.target_pain}
                  </p>

                  {/* 4-step vertical script timeline */}
                  <div className="mt-3 flex-1 space-y-3">
                    <blockquote className="rounded-r-lg border-l-2 border-[var(--color-primary)] bg-slate-50/90 px-3.5 py-2.5 text-sm font-bold leading-snug text-slate-900">
                      <span className="mb-1 block text-[10px] font-bold tracking-wider text-[var(--color-primary)] uppercase">
                        0–3s · Hook mở đầu
                      </span>
                      &ldquo;{hook.hook_3s}&rdquo;
                    </blockquote>

                    {hook.on_screen_text && (
                      <div className="rounded-lg bg-slate-900 px-3 py-1.5 font-mono-num text-[11px] font-semibold text-amber-300">
                        TEXT: {hook.on_screen_text}
                      </div>
                    )}

                    <div className="border-l-2 border-slate-200 pl-3">
                      <p className="text-[10px] font-bold tracking-wider text-slate-500 uppercase">
                        4–22s · Cảnh chứng minh
                      </p>
                      <p className="mt-0.5 text-xs leading-relaxed text-slate-700">
                        {hook.body_outline}
                      </p>
                    </div>

                    {hook.cta_line && (
                      <div className="border-l-2 border-emerald-500 pl-3">
                        <p className="text-[10px] font-bold tracking-wider text-emerald-700 uppercase">
                          23–35s · Kêu gọi hành động
                        </p>
                        <p className="mt-0.5 text-xs leading-relaxed text-slate-800">
                          {hook.cta_line}
                        </p>
                      </div>
                    )}
                  </div>

                  {hook.compliance_note && (
                    <p className="mt-4 flex items-start gap-1.5 border-t border-slate-100 pt-3 text-[11px] leading-relaxed text-amber-900">
                      <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" aria-hidden="true" />
                      <span>{hook.compliance_note}</span>
                    </p>
                  )}
                </article>
              );
            })}
          </div>
        </section>
      )}

      {/* PANEL 2: Shopee 4-Slide Designer Brief */}
      {playbook.shopee_cover_angles.length > 0 && (
        <section
          role="tabpanel"
          id="rp-playbook-panel-covers"
          aria-labelledby="rp-playbook-tab-covers"
          className={
            isPanelVisible('covers')
              ? 'animate-rp-fade space-y-4'
              : 'rp-tab-panel-hidden space-y-4'
          }
        >
          <div className="flex flex-wrap items-end justify-between gap-2 border-b border-slate-200/80 pb-3">
            <div>
              <h2 className="flex items-center gap-2 text-base font-bold tracking-tight text-slate-900">
                <ImageIcon className="h-4 w-4 text-amber-600" aria-hidden="true" />
                <span>Brief Bộ ảnh Shopee ({playbook.shopee_cover_angles.length} slide)</span>
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Gửi thẳng Designer — ghi rõ bố cục, câu chữ chính/phụ và ảnh chứng minh xử lý lỗi đối thủ.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void copyText('all-covers', briefs.designer, 'Brief Designer (Ảnh Shopee)')}
              className="rp-no-print inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              {copiedKey === 'all-covers' ? (
                <Check className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
              ) : (
                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>{copiedKey === 'all-covers' ? 'Đã chép' : 'Copy Brief Designer'}</span>
            </button>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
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
                  className="rp-print-avoid-break flex flex-col justify-between rounded-2xl border border-slate-200/90 border-t-2 border-t-amber-500 bg-white p-5 shadow-2xs"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="rounded-md bg-slate-900 px-2 py-0.5 text-[10px] font-bold text-white">
                          {angle.slide_slot || `Slide ${idx + 1}`}
                        </span>
                        <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-700">
                          {angle.attacked_pain}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => void copyText(key, copyBody, `brief ảnh #${idx + 1}`)}
                        className="rp-no-print inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                      >
                        {copiedKey === key ? (
                          <Check className="h-3 w-3 text-emerald-700" aria-hidden="true" />
                        ) : (
                          <Copy className="h-3 w-3" aria-hidden="true" />
                        )}
                        <span>{copiedKey === key ? 'Đã chép' : 'Copy'}</span>
                      </button>
                    </div>

                    <h3 className="mt-3 text-base font-extrabold leading-snug text-slate-900">
                      &ldquo;{angle.headline}&rdquo;
                    </h3>
                    {angle.sub_headline && (
                      <p className="mt-1 text-xs font-medium text-slate-600">
                        {angle.sub_headline}
                      </p>
                    )}
                  </div>

                  <dl className="mt-4 space-y-2.5 border-t border-slate-100 pt-3.5 text-xs">
                    <div>
                      <dt className="text-[10px] font-bold tracking-wider text-slate-500 uppercase">
                        Ảnh chứng minh
                      </dt>
                      <dd className="mt-0.5 leading-relaxed text-slate-700">
                        {angle.visual_proof_idea}
                      </dd>
                    </div>
                    {angle.designer_brief && (
                      <div>
                        <dt className="text-[10px] font-bold tracking-wider text-amber-700 uppercase">
                          Chỉ dẫn Designer
                        </dt>
                        <dd className="mt-0.5 leading-relaxed text-slate-700">
                          {angle.designer_brief}
                        </dd>
                      </div>
                    )}
                  </dl>
                </article>
              );
            })}
          </div>
        </section>
      )}

      {/* PANEL 3: Livestream Battlecard & Root-Cause VOC Bank */}
      {(battlecard.length > 0 || rootCauses.length > 0) && (
        <section
          role="tabpanel"
          id="rp-playbook-panel-live_voc"
          aria-labelledby="rp-playbook-tab-live_voc"
          className={
            isPanelVisible('live_voc')
              ? 'animate-rp-fade space-y-6'
              : 'rp-tab-panel-hidden space-y-6'
          }
        >
          {battlecard.length > 0 && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-end justify-between gap-2 border-b border-slate-200/80 pb-3">
                <div>
                  <h2 className="flex items-center gap-2 text-base font-bold tracking-tight text-slate-900">
                    <MessageSquareWarning className="h-4 w-4 text-[var(--color-primary)]" aria-hidden="true" />
                    <span>Thẻ xử lý từ chối Livestream &amp; CSKH</span>
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Câu hỏi khó khách hay bình luận trên sóng kèm lời đáp và thao tác chứng minh trực tiếp.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void copyText('all-live', briefs.live, 'Brief Host Live & CSKH')}
                  className="rp-no-print inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  {copiedKey === 'all-live' ? (
                    <Check className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  <span>{copiedKey === 'all-live' ? 'Đã chép' : 'Copy toàn bộ Battlecard'}</span>
                </button>
              </div>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                {battlecard.map((card, idx) => {
                  const key = `live-${idx}`;
                  const copyBody = `Khách hỏi: "${card.customer_objection}"\nHost/CSKH đáp: ${card.host_reply_script}\nThao tác trên Live: ${card.live_demo_action}`;
                  return (
                    <article
                      key={idx}
                      className="rp-print-avoid-break rounded-2xl border border-slate-200/90 bg-white p-5 shadow-2xs"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-700">
                          Nguồn lỗi: {card.source_pain}
                        </span>
                        <button
                          type="button"
                          onClick={() => void copyText(key, copyBody, `thẻ xử lý từ chối #${idx + 1}`)}
                          className="rp-no-print inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                        >
                          {copiedKey === key ? (
                            <Check className="h-3 w-3 text-emerald-700" aria-hidden="true" />
                          ) : (
                            <Copy className="h-3 w-3" aria-hidden="true" />
                          )}
                          <span>{copiedKey === key ? 'Đã chép' : 'Copy'}</span>
                        </button>
                      </div>

                      <div className="mt-3 space-y-3">
                        <div>
                          <p className="text-[10px] font-bold tracking-wider text-slate-500 uppercase">
                            Khách hỏi
                          </p>
                          <p className="mt-0.5 text-sm font-bold leading-snug text-slate-900">
                            &ldquo;{card.customer_objection}&rdquo;
                          </p>
                        </div>

                        <div className="border-t border-slate-100 pt-2.5">
                          <p className="text-[10px] font-bold tracking-wider text-[var(--color-primary)] uppercase">
                            Host / CSKH đáp
                          </p>
                          <p className="mt-0.5 text-xs leading-relaxed text-slate-700">
                            {card.host_reply_script}
                          </p>
                        </div>

                        <div className="rounded-xl bg-slate-50 px-3.5 py-2.5">
                          <p className="text-[10px] font-bold tracking-wider text-slate-500 uppercase">
                            Thao tác trước camera
                          </p>
                          <p className="mt-0.5 text-xs leading-relaxed text-slate-800">
                            {card.live_demo_action}
                          </p>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            </div>
          )}

          {rootCauses.length > 0 && (
            <div className="space-y-4">
              <div className="border-b border-slate-200/80 pb-3">
                <h2 className="flex items-center gap-2 text-base font-bold tracking-tight text-slate-900">
                  <FileText className="h-4 w-4 text-[var(--color-destructive)]" aria-hidden="true" />
                  <span>Nguyên nhân gốc &amp; Ngân hàng câu chữ khách hàng (VOC)</span>
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  Cụm từ nguyên văn khách thường dùng để đưa thẳng vào tiêu đề Ads, SEO và mô tả sản phẩm.
                </p>
              </div>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                {rootCauses.map((rc, idx) => {
                  const key = `rc-${idx}`;
                  return (
                    <article
                      key={idx}
                      className="rp-print-avoid-break rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`rounded-md border px-2 py-0.5 text-[10px] font-bold ${
                              SEVERITY_STYLES[rc.severity] ?? SEVERITY_STYLES['Trung bình']
                            }`}
                          >
                            {rc.severity}
                          </span>
                          <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                            {rc.parent_category}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            void copyText(key, rc.customer_language, 'ngôn ngữ khách hàng (VOC)')
                          }
                          className="rp-no-print inline-flex cursor-pointer items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                        >
                          {copiedKey === key ? (
                            <Check className="h-3 w-3 text-emerald-700" aria-hidden="true" />
                          ) : (
                            <Copy className="h-3 w-3" aria-hidden="true" />
                          )}
                          <span>{copiedKey === key ? 'Đã chép' : 'Copy VOC'}</span>
                        </button>
                      </div>
                      <h3 className="mt-2.5 text-sm font-bold text-slate-900">{rc.sub_issue}</h3>
                      <p className="mt-2 rounded-r-lg border-l-2 border-slate-300 bg-slate-50 px-3 py-2 text-xs italic text-slate-700">
                        {rc.customer_language}
                      </p>
                      <p className="mt-2 text-xs leading-relaxed text-slate-600">
                        <strong className="text-slate-800">Tác động:</strong> {rc.business_impact}
                      </p>
                    </article>
                  );
                })}
              </div>
            </div>
          )}
        </section>
      )}

      {/* PANEL 4: Sourcing QC Checklist & 30-Day Execution Roadmap */}
      {(playbook.product_sourcing_checklist.length > 0 || roadmap.length > 0) && (
        <section
          role="tabpanel"
          id="rp-playbook-panel-ops"
          aria-labelledby="rp-playbook-tab-ops"
          className={
            isPanelVisible('ops')
              ? 'animate-rp-fade space-y-4'
              : 'rp-tab-panel-hidden space-y-4'
          }
        >
          <div className="flex flex-wrap items-end justify-between gap-2 border-b border-slate-200/80 pb-3">
            <div>
              <h2 className="flex items-center gap-2 text-base font-bold tracking-tight text-slate-900">
                <CalendarClock className="h-4 w-4 text-emerald-700" aria-hidden="true" />
                <span>Checklist QC xưởng &amp; Lộ trình 30 ngày</span>
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Đánh dấu từng mục kiểm hàng trước khi chốt lô và phân công rõ đầu việc, KPI theo tuần.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void copyText('all-ops', briefs.ops, 'Brief Kho / QC & Lộ trình 30 ngày')}
              className="rp-no-print inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              {copiedKey === 'all-ops' ? (
                <Check className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
              ) : (
                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>{copiedKey === 'all-ops' ? 'Đã chép' : 'Copy Brief Kho & 30 ngày'}</span>
            </button>
          </div>

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            {/* Sourcing checklist (5 cols) */}
            <div className="rp-print-avoid-break rounded-2xl border border-slate-200/90 bg-white p-5 shadow-2xs lg:col-span-5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
                  <ClipboardCheck className="h-4 w-4 text-[var(--color-primary)]" aria-hidden="true" />
                  <span>Kiểm hàng &amp; QC xưởng</span>
                </h3>
                <button
                  type="button"
                  onClick={() =>
                    void copyText(
                      'sourcing',
                      playbook.product_sourcing_checklist.map((s, i) => `${i + 1}. ${s}`).join('\n'),
                      'checklist nhập hàng',
                    )
                  }
                  className="rp-no-print inline-flex cursor-pointer items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-50"
                >
                  {copiedKey === 'sourcing' ? (
                    <Check className="h-3 w-3 text-emerald-700" aria-hidden="true" />
                  ) : (
                    <Copy className="h-3 w-3" aria-hidden="true" />
                  )}
                  <span>{copiedKey === 'sourcing' ? 'Đã chép' : 'Copy'}</span>
                </button>
              </div>
              <ul className="mt-3.5 divide-y divide-slate-100">
                {playbook.product_sourcing_checklist.map((item, idx) => {
                  const isDone = Boolean(checkedOps[idx]);
                  return (
                    <li key={idx} className="py-2.5 first:pt-0 last:pb-0">
                      <label className="flex cursor-pointer items-start gap-3">
                        <input
                          type="checkbox"
                          checked={isDone}
                          onChange={() => toggleOpItem(idx)}
                          className="rp-no-print mt-0.5 h-4 w-4 shrink-0 accent-[var(--color-primary)]"
                        />
                        <span className="rp-print-only font-mono-num mt-0.5 inline-flex h-4 w-4 shrink-0 items-center justify-center text-[11px] font-bold text-slate-700">
                          {idx + 1}.
                        </span>
                        <span
                          className={`text-xs leading-relaxed ${
                            isDone ? 'text-slate-400 line-through' : 'text-slate-800'
                          }`}
                        >
                          {item}
                        </span>
                      </label>
                    </li>
                  );
                })}
              </ul>
            </div>

            {/* 30-day execution stepper (7 cols) */}
            {roadmap.length > 0 && (
              <div className="rp-print-avoid-break rounded-2xl border border-slate-200/90 bg-white p-5 shadow-2xs lg:col-span-7">
                <h3 className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
                  <CalendarClock className="h-4 w-4 text-emerald-700" aria-hidden="true" />
                  <span>Lộ trình triển khai 30 ngày</span>
                </h3>
                <ol className="mt-4 space-y-5">
                  {roadmap.map((sprint, idx) => (
                    <li key={idx} className="relative flex gap-4">
                      {idx < roadmap.length - 1 && (
                        <span
                          aria-hidden="true"
                          className="absolute top-7 bottom-[-20px] left-[13px] w-px bg-slate-200"
                        />
                      )}
                      <span className="font-mono-num relative z-10 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-slate-900 text-xs font-bold text-white">
                        {idx + 1}
                      </span>
                      <div className="min-w-0 flex-1 pb-1">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <h4 className="text-sm font-bold text-slate-900">{sprint.phase}</h4>
                          <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-700">
                            {sprint.owner_team}
                          </span>
                        </div>
                        <p className="mt-1 text-xs leading-relaxed text-slate-600">
                          {sprint.deliverables}
                        </p>
                        <p className="mt-2 inline-flex rounded-md border border-emerald-200 bg-emerald-50/70 px-2.5 py-1 text-[11px] text-emerald-950">
                          <strong className="mr-1">KPI:</strong> {sprint.target_kpi}
                        </p>
                      </div>
                    </li>
                  ))}
                </ol>
              </div>
            )}
          </div>
        </section>
      )}

      {/* PANEL 5: ROI Return-Loss Calculator & Agency White-Label Pitch Toolbar */}
      <section
        role="tabpanel"
        id="rp-playbook-panel-roi"
        aria-labelledby="rp-playbook-tab-roi"
        className={
          isPanelVisible('roi')
            ? 'animate-rp-fade space-y-5'
            : 'rp-tab-panel-hidden space-y-5'
        }
      >
        {/* ROI Calculator Card */}
        <div className="rp-print-avoid-break rounded-2xl border border-slate-200/90 bg-white p-5 shadow-2xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="flex items-center gap-2 text-base font-bold tracking-tight text-slate-900">
                <Calculator className="h-4 w-4 text-[var(--color-primary)]" aria-hidden="true" />
                <span>Máy tính ROI chặn đơn hoàn</span>
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Tính nhanh lợi nhuận giữ lại nếu giảm lỗi hoàn hàng dựa trên số liệu thật của shop.
              </p>
            </div>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-center">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 lg:col-span-7">
              <label className="block text-xs font-semibold text-slate-700">
                Đơn hàng / tháng
                <input
                  type="number"
                  min={0}
                  step={100}
                  value={monthlyOrders}
                  onChange={(e) => setMonthlyOrders(Math.max(0, Number(e.target.value) || 0))}
                  className="font-mono-num mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-semibold text-slate-900 focus:border-blue-400 focus:bg-white"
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
                  className="font-mono-num mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-semibold text-slate-900 focus:border-blue-400 focus:bg-white"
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
                  onChange={(e) =>
                    setTargetReductionPct(Math.max(0, Math.min(40, Number(e.target.value) || 0)))
                  }
                  className="font-mono-num mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-semibold text-slate-900 focus:border-blue-400 focus:bg-white"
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
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 text-center">
                <p className="text-[10px] font-bold tracking-wide text-emerald-800 uppercase">Giữ / tháng</p>
                <p className="font-mono-num mt-1 text-sm font-extrabold text-emerald-900 sm:text-base">
                  {formatVnd(savedPerMonthVnd)}
                </p>
                <p className="text-[10px] text-emerald-700">lãi ròng</p>
              </div>
              <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-3 text-center">
                <p className="text-[10px] font-bold tracking-wide text-[var(--color-primary)] uppercase">Giữ / quý</p>
                <p className="font-mono-num mt-1 text-sm font-extrabold text-[var(--color-heading)] sm:text-base">
                  {formatVnd(savedPerQuarterVnd)}
                </p>
                <p className="text-[10px] text-blue-700">90 ngày</p>
              </div>
            </div>
          </div>
        </div>

        {/* Agency White-Label Pitch & Department Export Toolbar */}
        <div className="rp-no-print rounded-2xl border border-slate-200/90 bg-white p-5 shadow-2xs">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="flex items-center gap-2 text-base font-bold tracking-tight text-slate-900">
                <Building2 className="h-4 w-4 text-[var(--color-primary)]" aria-hidden="true" />
                <span>Bộ công cụ Pitch Agency &amp; Giao việc</span>
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Gắn tên Agency / Brand để xuất PDF A4 chuyên nghiệp hoặc copy brief gửi từng nhóm.
              </p>
            </div>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-[var(--color-primary)] px-4 py-2 text-xs font-bold text-white shadow-xs transition-colors hover:bg-blue-900"
            >
              <Printer className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Xuất PDF Pitch Deck (A4)</span>
            </button>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="block text-xs font-semibold text-slate-700">
              Tên Agency / Đơn vị tư vấn
              <input
                id="rp-agency-name-input"
                type="text"
                value={agencyName}
                onChange={(e) => setAgencyName(e.target.value)}
                placeholder="Ví dụ: Growth Ecom Team"
                className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-normal text-slate-900 focus:border-blue-400 focus:bg-white"
              />
            </label>
            <label className="block text-xs font-semibold text-slate-700">
              Tên khách hàng / Brand trình bày
              <input
                type="text"
                value={clientName}
                onChange={(e) => setClientName(e.target.value)}
                placeholder="Ví dụ: Brand Thời Trang ABC"
                className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-normal text-slate-900 focus:border-blue-400 focus:bg-white"
              />
            </label>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
            <button
              type="button"
              onClick={() => void copyText('dept-designer', briefs.designer, 'Brief Designer (Ảnh Shopee)')}
              className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-semibold text-slate-800 transition-colors hover:border-amber-300 hover:bg-amber-50"
            >
              {copiedKey === 'dept-designer' ? (
                <Check className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
              ) : (
                <Palette className="h-3.5 w-3.5 text-amber-600" aria-hidden="true" />
              )}
              <span>{copiedKey === 'dept-designer' ? 'Đã chép Brief' : 'Brief Designer (Ảnh)'}</span>
            </button>

            <button
              type="button"
              onClick={() => void copyText('dept-video', briefs.video, 'Brief KOC / Editor (Video 35s)')}
              className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-semibold text-slate-800 transition-colors hover:border-blue-300 hover:bg-blue-50"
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
              onClick={() => void copyText('dept-live', briefs.live, 'Brief Host Live & CSKH')}
              className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-semibold text-slate-800 transition-colors hover:border-slate-300 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50"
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
              onClick={() => void copyText('dept-ops', briefs.ops, 'Brief Kho / QC & Lộ trình 30 ngày')}
              className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-semibold text-slate-800 transition-colors hover:border-emerald-300 hover:bg-emerald-50"
            >
              {copiedKey === 'dept-ops' ? (
                <Check className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
              ) : (
                <ClipboardCheck className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
              )}
              <span>{copiedKey === 'dept-ops' ? 'Đã chép Brief' : 'Brief Kho / QC & 30 ngày'}</span>
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
