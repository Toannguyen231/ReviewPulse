import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckSquare,
  ClipboardCheck,
  Copy,
  HelpCircle,
  Loader2,
  MessageCircle,
  MessageSquareText,
  ShieldAlert,
  UploadCloud,
  Wand2,
} from 'lucide-react';
import { requestListingRewrite } from '../api';
import type { AnalysisResult, ListingRewriteResponse } from '../types';
import {
  buildCskhTemplates,
  buildPreShipChatScripts,
  buildPreShipQcChecklist,
  computeHealthScore,
} from '../utils/analytics';
import { useUiFeedback } from './UiFeedback';

interface OptimizerViewProps {
  result: AnalysisResult | null;
  onGoIngest: () => void;
}

export function OptimizerView({ result, onGoIngest }: OptimizerViewProps) {
  const { toast } = useUiFeedback();
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [platform, setPlatform] = useState<'Shopee' | 'TikTok Shop'>('Shopee');
  const [productTitle, setProductTitle] = useState(result?.product_title || '');
  const [currentDesc, setCurrentDesc] = useState('');
  const [rewriting, setRewriting] = useState(false);
  const [rewriteError, setRewriteError] = useState<string | null>(null);
  const [rewriteRes, setRewriteRes] = useState<ListingRewriteResponse | null>(null);
  const [checkedQcIds, setCheckedQcIds] = useState<Record<string, boolean>>({});

  useEffect(() => {
    setProductTitle(result?.product_title || '');
    setCheckedQcIds({});
  }, [result?.session_id, result?.product_title]);

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      toast.success('Đã sao chép nội dung vào khay nhớ tạm');
      setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
    } catch {
      toast.warning('Không thể tự động sao chép', 'Bạn hãy bôi đen và sao chép thủ công.');
    }
  };

  const handleRewrite = async () => {
    setRewriting(true);
    setRewriteError(null);
    try {
      const resp = await requestListingRewrite({
        session_id: result?.session_id,
        product_title: productTitle.trim() || result?.product_title || 'Sản phẩm đang tối ưu',
        current_description: currentDesc.trim(),
        target_platform: platform,
        top_pain_points: result ? result.pain_points.slice(0, 3).map((p) => p.category) : [],
        top_praise_points: result ? result.praise_points.slice(0, 3).map((p) => p.category) : [],
      });
      setRewriteRes(resp);
      toast.success(
        'Đã tạo bản mô tả chuẩn SEO mới!',
        `Điểm tối ưu tăng từ ${resp.rewrite.before_score} lên ${resp.rewrite.after_score}/100.`,
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Không thể viết lại mô tả sản phẩm.';
      setRewriteError(msg);
      toast.error('Không thể viết lại mô tả', msg);
    } finally {
      setRewriting(false);
    }
  };

  const templates = result ? buildCskhTemplates(result) : [];
  const health = result ? computeHealthScore(result) : null;
  const qcChecklist = result ? buildPreShipQcChecklist(result) : [];
  const preShipScripts = result ? buildPreShipChatScripts(result) : [];

  const allListingBullets = result
    ? [
        ...templates.map((t) => `- ${t.listingBullet}`),
        ...result.action_report.recommendations
          .filter((r) => r.copywriting_fix)
          .map((r) => `- ${r.copywriting_fix}`),
      ].join('\n')
    : '';

  return (
    <div className="space-y-5">
      {/* Section 1: AI Listing Rewriter Studio (Always usable, enriched when result exists) */}
      <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5">
        <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <span className="rounded-lg bg-blue-50 p-2.5 text-[var(--color-primary)]">
              <Wand2 className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <h2 className="text-sm font-bold text-slate-900 sm:text-base">
                Chấm điểm &amp; Viết lại Mô tả Trang Sản Phẩm chuẩn SEO
              </h2>
              <p className="mt-0.5 text-xs text-slate-600">
                Hệ thống tự chấm điểm chất lượng mô tả trước/sau; Trợ lý AI đối chiếu Top 3 lỗi khách hay chê &amp; điểm khách khen để viết lại tiêu đề SEO, gạch đầu dòng bán hàng và FAQ chốt đơn.
              </p>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
          <div className="md:col-span-8">
            <label
              htmlFor="rewrite-title"
              className="mb-1 block text-xs font-semibold text-slate-700"
            >
              Tên sản phẩm hiện tại
            </label>
            <input
              id="rewrite-title"
              type="text"
              value={productTitle}
              onChange={(e) => setProductTitle(e.target.value)}
              placeholder="Ví dụ: Áo Polo Nam Cá Sấu Form Ôm"
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:border-blue-400 focus:bg-white sm:text-sm"
            />
          </div>
          <div className="md:col-span-4">
            <label
              htmlFor="rewrite-platform"
              className="mb-1 block text-xs font-semibold text-slate-700"
            >
              Sàn mục tiêu
            </label>
            <select
              id="rewrite-platform"
              value={platform}
              onChange={(e) => setPlatform(e.target.value as 'Shopee' | 'TikTok Shop')}
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-900 sm:text-sm"
            >
              <option value="Shopee">Shopee</option>
              <option value="TikTok Shop">TikTok Shop</option>
            </select>
          </div>
        </div>

        <div className="mt-3">
          <label
            htmlFor="rewrite-desc"
            className="mb-1 block text-xs font-semibold text-slate-700"
          >
            Mô tả sản phẩm hiện tại của shop (có thể để trống để AI tạo mới từ đầu)
          </label>
          <textarea
            id="rewrite-desc"
            rows={4}
            value={currentDesc}
            onChange={(e) => setCurrentDesc(e.target.value)}
            placeholder="Dán nội dung mô tả đang dùng trên Shopee / TikTok Shop vào đây..."
            className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs leading-relaxed text-slate-900 focus:border-blue-400 focus:bg-white sm:text-sm"
          />
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
            <span className="font-semibold">Dữ liệu đối chiếu:</span>
            {result ? (
              result.pain_points.slice(0, 3).map((p) => (
                <span
                  key={p.category}
                  className="rounded-full border border-red-200 bg-red-50 px-2 py-0.5 font-semibold text-red-700"
                >
                  Lỗi: {p.category}
                </span>
              ))
            ) : (
              <span>Chưa nạp review — sẽ dùng tiêu chuẩn chung cho sàn {platform}</span>
            )}
          </div>

          <button
            type="button"
            disabled={rewriting}
            onClick={handleRewrite}
            className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-[var(--color-primary)] px-4 py-2 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-blue-900 disabled:opacity-60 sm:text-sm"
          >
            {rewriting ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Wand2 className="h-4 w-4" aria-hidden="true" />
            )}
            <span>{rewriting ? 'Đang chấm điểm & viết lại...' : 'Chấm điểm & Viết lại bằng AI'}</span>
          </button>
        </div>

        {rewriteError && (
          <div className="mt-3 flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{rewriteError}</span>
          </div>
        )}

        {/* Rewrite Results */}
        {rewriteRes && (
          <div className="mt-5 space-y-4 border-t border-slate-200 pt-5">
            {/* Before / After Scores */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-blue-200 bg-blue-50/50 p-4">
              <div className="flex flex-wrap items-center gap-3">
                <div className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-center">
                  <p className="text-[10px] font-bold text-slate-500 uppercase">Điểm trước</p>
                  <p className="font-mono-num text-xl font-extrabold text-amber-700">
                    {rewriteRes.rewrite.before_score}/100
                  </p>
                </div>
                <ArrowRight className="h-5 w-5 text-[var(--color-primary)]" aria-hidden="true" />
                <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-center">
                  <p className="text-[10px] font-bold text-emerald-700 uppercase">Điểm sau tối ưu</p>
                  <p className="font-mono-num text-xl font-extrabold text-emerald-700">
                    {rewriteRes.rewrite.after_score}/100
                  </p>
                </div>
                <span className="font-mono-num rounded-full bg-emerald-600 px-2.5 py-1 text-xs font-bold text-white">
                  +{rewriteRes.rewrite.after_score - rewriteRes.rewrite.before_score} điểm
                </span>
              </div>
              <span className="text-[11px] font-semibold text-slate-600">
                Công nghệ: {rewriteRes.mode === 'gemini_live' ? 'Gemini AI' : 'Bộ mẫu tối ưu tiêu chuẩn'}
              </span>
            </div>

            {rewriteRes.mode_note && (
              <p role="status" className="text-xs leading-relaxed text-amber-800">{rewriteRes.mode_note}</p>
            )}

            {/* Critique */}
            <div className="rounded-lg border border-amber-200 bg-amber-50/40 p-3.5">
              <h3 className="text-xs font-bold text-amber-900">
                Điểm yếu phát hiện trong mô tả cũ
              </h3>
              <ul className="mt-2 list-disc space-y-1 pl-4 text-xs text-slate-700">
                {rewriteRes.rewrite.critique_points.map((pt, i) => (
                  <li key={i}>{pt}</li>
                ))}
              </ul>
            </div>

            {/* Optimized SEO Title */}
            <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5">
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <h3 className="text-xs font-bold text-slate-900">Tiêu đề chuẩn SEO gợi ý</h3>
                <button
                  type="button"
                  onClick={() => handleCopy('seo-title', rewriteRes.rewrite.optimized_title)}
                  className="inline-flex cursor-pointer items-center gap-1 text-xs font-semibold text-[var(--color-primary)] hover:underline"
                >
                  {copiedId === 'seo-title' ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                  <span>{copiedId === 'seo-title' ? 'Đã copy' : 'Copy tiêu đề'}</span>
                </button>
              </div>
              <p className="text-sm font-semibold text-[var(--color-heading)]">
                {rewriteRes.rewrite.optimized_title}
              </p>
            </div>

            {/* 5 Conversion Bullets */}
            <div className="rounded-lg border border-slate-200 bg-white p-3.5">
              <div className="mb-2 flex items-center justify-between gap-2">
                <h3 className="text-xs font-bold text-slate-900">
                  5 gạch đầu dòng chốt đơn (chặn trước lo ngại khách hàng)
                </h3>
                <button
                  type="button"
                  onClick={() =>
                    handleCopy(
                      'hook-bullets',
                      rewriteRes.rewrite.hook_bullets.map((b) => `- ${b}`).join('\n'),
                    )
                  }
                  className="inline-flex cursor-pointer items-center gap-1 text-xs font-semibold text-[var(--color-primary)] hover:underline"
                >
                  {copiedId === 'hook-bullets' ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                  <span>{copiedId === 'hook-bullets' ? 'Đã copy' : 'Copy 5 ý'}</span>
                </button>
              </div>
              <ul className="space-y-1.5 text-xs text-slate-700">
                {rewriteRes.rewrite.hook_bullets.map((b, i) => (
                  <li key={i} className="flex items-start gap-2 rounded-md bg-slate-50 px-2.5 py-2">
                    <span className="font-mono-num shrink-0 font-bold text-[var(--color-primary)]">
                      0{i + 1}
                    </span>
                    <span>{b}</span>
                  </li>
                ))}
              </ul>
            </div>

            {/* Full Copyable Description */}
            <div className="rounded-lg border border-slate-200 bg-white p-3.5">
              <div className="mb-2 flex items-center justify-between gap-2">
                <h3 className="text-xs font-bold text-slate-900">
                  Toàn bộ mô tả mới (sẵn sàng dán lên {platform})
                </h3>
                <button
                  type="button"
                  onClick={() => handleCopy('full-desc', rewriteRes.rewrite.full_description)}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-md bg-[var(--color-primary)] px-2.5 py-1 text-xs font-semibold text-white hover:bg-blue-900"
                >
                  {copiedId === 'full-desc' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  <span>{copiedId === 'full-desc' ? 'Đã sao chép' : 'Copy toàn bộ mô tả'}</span>
                </button>
              </div>
              <pre className="max-h-72 overflow-auto whitespace-pre-wrap rounded-lg bg-slate-50 p-3 font-sans text-xs leading-relaxed text-slate-800">
                {rewriteRes.rewrite.full_description}
              </pre>
            </div>

            {/* FAQ Section */}
            <div>
              <div className="mb-2 flex items-center gap-1.5">
                <HelpCircle className="h-4 w-4 text-[var(--color-primary)]" aria-hidden="true" />
                <h3 className="text-xs font-bold text-slate-900">Bộ FAQ giải đáp thắc mắc trước khi mua</h3>
              </div>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                {rewriteRes.rewrite.faq_items.map((faq, idx) => (
                  <div key={idx} className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 text-xs">
                    <p className="font-bold text-slate-900">{faq.question}</p>
                    <p className="mt-1 leading-relaxed text-slate-600">{faq.answer}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </section>

      {/* Section 2: Existing CSKH Scripts & Checklist (requires analyzed result) */}
      {!result || !health ? (
        <section className="rounded-xl border border-dashed border-slate-300 bg-white px-6 py-8 text-center">
          <div className="mx-auto mb-2 flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-[var(--color-primary)]">
            <MessageSquareText className="h-5 w-5" aria-hidden="true" />
          </div>
          <h3 className="text-sm font-bold text-slate-900">
            Chưa có dữ liệu review để sinh bộ mẫu CSKH 1-2 sao
          </h3>
          <p className="mx-auto mt-1 max-w-lg text-xs text-slate-500">
            Hãy nạp file đánh giá hoặc quét sản phẩm trên sàn để mở khóa checklist phòng lỗi và mẫu trả lời 1-2 sao khớp trực tiếp với từng nhóm lỗi.
          </p>
          <button
            type="button"
            onClick={onGoIngest}
            className="mt-3 inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[var(--color-primary)] px-4 py-2 text-xs font-semibold text-white hover:bg-blue-900"
          >
            <UploadCloud className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Nạp dữ liệu đánh giá sản phẩm</span>
          </button>
        </section>
      ) : (
        <>
          <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="rounded-lg bg-amber-50 p-2.5 text-amber-700">
                  <ShieldAlert className="h-5 w-5" aria-hidden="true" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    Đánh giá rủi ro trước khi nhập hàng / đẩy quảng cáo
                  </h3>
                  <p className="mt-0.5 text-xs text-slate-600">
                    Điểm sức khỏe đánh giá:{' '}
                    <span className="font-mono-num font-bold text-slate-900">{health.score}/100</span> ({health.label}) — Tỷ lệ tiêu cực{' '}
                    <span className="font-mono-num font-bold text-red-600">
                      {result.kpis.negative_pct.toFixed(1)}%
                    </span>
                    . Lỗi cần chốt trước với xưởng/kho:{' '}
                    <span className="font-bold text-slate-900">{result.kpis.top_pain_point}</span>.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => handleCopy('all-bullets', allListingBullets)}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[var(--color-primary)] px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-900"
              >
                {copiedId === 'all-bullets' ? (
                  <>
                    <Check className="h-3.5 w-3.5" />
                    <span>Đã sao chép toàn bộ mô tả</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    <span>Sao chép trọn bộ câu phòng lỗi</span>
                  </>
                )}
              </button>
            </div>
          </section>

          {/* Pre-Ship Anti-Return Blockers: 1) Warehouse QC Checklist + 2) Pre-Ship Confirmation Chat */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            <section className="rounded-xl border border-emerald-200 bg-white p-4 shadow-xs sm:p-5 lg:col-span-6">
              <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
                <div className="flex items-start gap-2">
                  <ClipboardCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">
                      Chốt chặn #1: Checklist QC kho trước khi đóng gói
                    </h3>
                    <p className="text-xs text-slate-500">
                      Rút trực tiếp từ lỗi sản phẩm, đóng gói &amp; SKU rủi ro để chặn đơn lỗi ngay tại bàn đóng hàng.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    handleCopy(
                      'qc-checklist',
                      [
                        `[CHECKLIST QC KHO] ${result.product_title || 'Sản phẩm'}`,
                        ...qcChecklist.map((item, idx) => `${idx + 1}. [${item.tag}] ${item.task}`),
                      ].join('\n'),
                    )
                  }
                  className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-900 hover:bg-emerald-100"
                >
                  {copiedId === 'qc-checklist' ? (
                    <Check className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  <span>{copiedId === 'qc-checklist' ? 'Đã chép' : 'Copy gửi kho'}</span>
                </button>
              </div>
              <ul className="space-y-2">
                {qcChecklist.map((item) => {
                  const checked = Boolean(checkedQcIds[item.id]);
                  return (
                    <li key={item.id}>
                      <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-slate-200 bg-slate-50/70 p-2.5 text-xs transition-colors hover:border-emerald-300">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setCheckedQcIds((prev) => ({ ...prev, [item.id]: !prev[item.id] }))
                          }
                          className="mt-0.5 h-4 w-4 shrink-0 rounded border-slate-300 text-emerald-600"
                        />
                        <div className={checked ? 'line-through opacity-60' : ''}>
                          <span className="inline-block rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-900">
                            {item.tag}
                          </span>
                          <p className="mt-1 leading-relaxed text-slate-800">{item.task}</p>
                        </div>
                      </label>
                    </li>
                  );
                })}
              </ul>
            </section>

            <section className="rounded-xl border border-blue-200 bg-white p-4 shadow-xs sm:p-5 lg:col-span-6">
              <div className="mb-3 flex items-start gap-2">
                <MessageCircle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--color-primary)]" aria-hidden="true" />
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    Chốt chặn #2: Tin nhắn Chat xác nhận trước khi giao shipper
                  </h3>
                  <p className="text-xs text-slate-500">
                    Copy dán vào tin nhắn nhanh Shopee / TikTok Chat để chặn hoàn vì nhầm size, nhầm màu từ trước khi gửi.
                  </p>
                </div>
              </div>
              <div className="space-y-3">
                {preShipScripts.map((script) => {
                  const key = `preship-${script.id}`;
                  return (
                    <div
                      key={script.id}
                      className="rounded-lg border border-slate-200 bg-blue-50/30 p-3 text-xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <p className="font-bold text-slate-900">{script.title}</p>
                          <p className="text-[11px] text-slate-500">{script.trigger}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleCopy(key, script.message)}
                          className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-blue-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-[var(--color-primary)] hover:bg-blue-50"
                        >
                          {copiedId === key ? (
                            <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                          )}
                          <span>{copiedId === key ? 'Đã sao chép' : 'Copy tin nhắn'}</span>
                        </button>
                      </div>
                      <p className="mt-2 rounded-md bg-white p-2.5 leading-relaxed text-slate-700">
                        {script.message}
                      </p>
                    </div>
                  );
                })}
              </div>
            </section>
          </div>

          <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5">
            <div className="mb-3 flex items-center gap-2">
              <CheckSquare className="h-4 w-4 text-[var(--color-primary)]" aria-hidden="true" />
              <h3 className="text-sm font-bold text-slate-900">
                Checklist câu chữ nên bổ sung ngay vào Mô tả &amp; Ảnh sản phẩm
              </h3>
            </div>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {templates.map((item) => {
                const copyKey = `bullet-${item.category}`;
                return (
                  <div
                    key={item.category}
                    className="flex flex-col justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50/70 p-3.5"
                  >
                    <div>
                      <div className="mb-1 flex items-center justify-between gap-2">
                        <span className="rounded bg-blue-100 px-2 py-0.5 text-[11px] font-bold text-[var(--color-primary)]">
                          Phòng lỗi: {item.category}
                        </span>
                        <span className="font-mono-num text-[11px] text-slate-500">
                          {item.issueCount} lượt chê
                        </span>
                      </div>
                      <p className="text-xs leading-relaxed text-slate-800">{item.listingBullet}</p>
                    </div>
                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={() => handleCopy(copyKey, item.listingBullet)}
                        className="inline-flex cursor-pointer items-center gap-1 text-xs font-semibold text-[var(--color-primary)] hover:underline"
                      >
                        {copiedId === copyKey ? (
                          <>
                            <Check className="h-3.5 w-3.5 text-emerald-600" />
                            <span className="text-emerald-700">Đã copy</span>
                          </>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5" />
                            <span>Sao chép câu này</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5">
            <div className="mb-3 flex items-center gap-2">
              <MessageSquareText className="h-4 w-4 text-emerald-700" aria-hidden="true" />
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Bộ mẫu phản hồi CSKH xử lý đánh giá 1-2 sao trên Shopee / TikTok Shop
                </h3>
                <p className="text-xs text-slate-500">
                  Giúp giữ hình ảnh chuyên nghiệp với khách mua mới đang đọc mục bình luận 1 sao.
                </p>
              </div>
            </div>

            <div className="space-y-3">
              {templates.map((item) => {
                const copyKey = `reply-${item.category}`;
                return (
                  <div
                    key={item.category}
                    className="rounded-lg border border-slate-200 bg-white p-3.5 transition-colors hover:border-blue-200"
                  >
                    <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-bold text-slate-900">
                        Kịch bản xử lý nhóm lỗi: {item.category}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleCopy(copyKey, item.replyShopee)}
                        className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-blue-50 hover:text-[var(--color-primary)]"
                      >
                        {copiedId === copyKey ? (
                          <>
                            <Check className="h-3.5 w-3.5 text-emerald-600" />
                            <span className="text-emerald-700">Đã sao chép</span>
                          </>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5" />
                            <span>Sao chép mẫu trả lời</span>
                          </>
                        )}
                      </button>
                    </div>
                    <p className="rounded-md bg-slate-50 p-3 text-xs leading-relaxed text-slate-700">
                      {item.replyShopee}
                    </p>
                  </div>
                );
              })}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
