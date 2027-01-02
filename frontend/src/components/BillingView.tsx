import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import QRCode from 'qrcode';
import {
  ArrowRight,
  Building2,
  CalendarDays,
  Check,
  CheckCircle2,
  Clock,
  Coins,
  Copy,
  CreditCard,
  Download,
  Gift,
  Landmark,
  Layers,
  Loader2,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Tag,
  X,
  Zap,
} from 'lucide-react';
import {
  createUpgradeOrder,
  fetchBillingOverview,
  previewPromoCode,
  quotaChanged,
  redeemGiftCode,
} from '../api';
import type {
  BillingOrderItem,
  BillingOverviewResponse,
  OrderTarget,
  PlanId,
  PromoPreviewResponse,
} from '../types';
import {
  currency,
  errorText,
  localTime,
  orderState,
  orderSummaryLabel,
  planName,
} from '../utils/billing';
import { buildVietQrPayload } from '../utils/vietqr';
import { type ConfirmDetailRow, useUiFeedback } from './UiFeedback';

const plans: PlanId[] = ['free', 'pro', 'business'];
const cycleOptions = [1, 3, 6, 12] as const;
const creditPackOptions = [1, 2, 3] as const;

const PLAN_PRESENTATION: Record<
  PlanId,
  {
    tagline: string;
    audience: string;
    featured?: boolean;
    badge?: string;
    icon: typeof Layers;
    iconStyle: string;
  }
> = {
  free: {
    tagline: 'Khởi đầu & Trải nghiệm',
    audience: 'Phù hợp shop mới bắt đầu kiểm tra chất lượng đánh giá sản phẩm lẻ.',
    icon: Layers,
    iconStyle: 'bg-slate-100 text-slate-700',
  },
  pro: {
    tagline: 'Tối ưu Chuyển đổi Gian hàng',
    audience: 'Phù hợp chủ shop Shopee / TikTok Shop có 10–50 mã hàng cần theo dõi đối thủ.',
    featured: true,
    badge: 'Phổ biến nhất',
    icon: Zap,
    iconStyle: 'bg-blue-100 text-[var(--color-primary)]',
  },
  business: {
    tagline: 'Vận hành Chuỗi & Agency',
    audience: 'Phù hợp đội ngũ quản lý đa gian hàng, xưởng sỉ nghiên cứu ngách số lượng lớn.',
    badge: 'Hiệu suất tối đa',
    icon: Building2,
    iconStyle: 'bg-amber-100 text-amber-800',
  },
};

function TransferInstructions({ order }: { order: BillingOrderItem }) {
  const { toast } = useUiFeedback();
  const [copiedField, setCopiedField] = useState('');
  const [qrDataUrl, setQrDataUrl] = useState<string>('');

  const vietQr = useMemo(
    () =>
      buildVietQrPayload({
        bankId: order.bank_id,
        accountNo: order.account_no,
        amountVnd: order.amount_vnd,
        memo: order.order_code,
      }),
    [order.bank_id, order.account_no, order.amount_vnd, order.order_code],
  );

  useEffect(() => {
    let active = true;
    if (!vietQr) {
      setQrDataUrl('');
      return;
    }
    QRCode.toDataURL(vietQr.payload, {
      errorCorrectionLevel: 'M',
      margin: 2,
      width: 260,
      color: { dark: '#0F172A', light: '#FFFFFF' },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [vietQr]);

  async function copy(fieldKey: string, label: string, value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(fieldKey);
      toast.success(`Đã sao chép ${label.toLowerCase()}`, value);
      window.setTimeout(() => {
        setCopiedField((prev) => (prev === fieldKey ? '' : prev));
      }, 2000);
    } catch {
      toast.warning('Không thể tự động sao chép', 'Bạn hãy bôi đen và sao chép trực tiếp trên màn hình.');
    }
  }

  function downloadQr() {
    if (!qrDataUrl) return;
    const link = document.createElement('a');
    link.href = qrDataUrl;
    link.download = `VietQR-${order.order_code}.png`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    toast.success('Đã tải ảnh mã VietQR', `Mở app ngân hàng và chọn quét QR từ ảnh ${order.order_code}.`);
  }

  const rows: Array<{ key: string; label: string; value: string; toCopy?: string; highlight?: boolean }> = [
    {
      key: 'bank',
      label: 'Ngân hàng thụ hưởng',
      value: vietQr ? `${vietQr.bank.shortName} (${order.bank_id})` : order.bank_id,
    },
    { key: 'name', label: 'Chủ tài khoản', value: order.account_name },
    { key: 'acc', label: 'Số tài khoản', value: order.account_no, toCopy: order.account_no },
    {
      key: 'amt',
      label: 'Số tiền chính xác',
      value: currency(order.amount_vnd),
      toCopy: String(order.amount_vnd),
      highlight: true,
    },
    {
      key: 'code',
      label: 'Nội dung chuyển khoản (tự điền khi quét QR)',
      value: order.order_code,
      toCopy: order.order_code,
      highlight: true,
    },
  ];

  return (
    <section className="overflow-hidden rounded-2xl border border-blue-200 bg-white shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-blue-100 bg-gradient-to-r from-blue-50/90 via-white to-blue-50/50 px-5 py-4">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--color-primary)] text-white shadow-xs">
            <Landmark className="size-5" aria-hidden="true" />
          </span>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-bold text-slate-900 sm:text-base">
                Quét mã VietQR kích hoạt {orderSummaryLabel(order)}
              </h2>
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-bold text-amber-900">
                <Clock size={12} aria-hidden="true" /> Đang chờ đối soát
              </span>
            </div>
            <p className="mt-0.5 text-xs text-slate-600">
              Mã đơn <strong className="font-mono-num text-slate-900">{order.order_code}</strong> ·{' '}
              {orderSummaryLabel(order)}
            </p>
          </div>
        </div>

        {order.promo_code && (order.discount_vnd ?? 0) > 0 && (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-800">
            <Tag size={13} aria-hidden="true" />
            Đã áp mã {order.promo_code} (-{currency(order.discount_vnd ?? 0)})
          </span>
        )}
      </div>

      {/* 3-Step Visual Progress Bar */}
      <div className="grid grid-cols-1 gap-2 border-b border-slate-100 bg-slate-50/70 px-5 py-3 text-xs sm:grid-cols-3">
        {[
          {
            step: '01',
            text: vietQr
              ? 'Mở ứng dụng Ngân hàng và quét mã VietQR bên dưới'
              : 'Mở ứng dụng Ngân hàng trên điện thoại',
          },
          {
            step: '02',
            text: vietQr
              ? 'Đối chiếu tên chủ tài khoản, số tiền & mã đơn đã tự điền sẵn'
              : 'Sao chép chính xác Số tài khoản, Số tiền & Mã đơn',
          },
          { step: '03', text: 'Xác nhận chuyển khoản — Đối soát & mở khóa trong 5–15 phút (8:00–23:00 mỗi ngày)' },
        ].map((s) => (
          <div key={s.step} className="flex items-center gap-2 text-slate-700">
            <span className="font-mono-num inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-blue-100 text-[11px] font-bold text-[var(--color-primary)]">
              {s.step}
            </span>
            <span className="font-medium">{s.text}</span>
          </div>
        ))}
      </div>

      <div
        className={`grid gap-5 p-5 ${vietQr ? 'lg:grid-cols-[290px_1fr]' : 'lg:grid-cols-[1.45fr_1fr]'}`}
      >
        {vietQr && (
          <div className="flex flex-col items-center justify-between rounded-2xl border border-blue-200/80 bg-gradient-to-b from-blue-50/50 via-white to-slate-50/70 p-4 text-center">
            <div className="flex items-center gap-1.5 text-xs font-bold tracking-wide text-[var(--color-primary)] uppercase">
              <QrCode className="size-4" aria-hidden="true" />
              <span>VietQR · NAPAS 247</span>
            </div>

            <div className="my-3 rounded-xl border border-slate-200 bg-white p-2.5 shadow-2xs">
              {qrDataUrl ? (
                <img
                  src={qrDataUrl}
                  alt={`Mã VietQR chuyển khoản ${currency(order.amount_vnd)} cho đơn ${order.order_code}`}
                  width={220}
                  height={220}
                  className="h-[220px] w-[220px] rounded-lg"
                />
              ) : (
                <div className="flex h-[220px] w-[220px] items-center justify-center text-xs text-slate-500">
                  <Loader2 className="mr-1.5 size-4 animate-spin" aria-hidden="true" />
                  Đang tạo mã QR…
                </div>
              )}
            </div>

            <div className="w-full space-y-2">
              <p className="font-mono-num text-base font-extrabold text-[var(--color-primary)]">
                {currency(order.amount_vnd)}
              </p>
              <p className="text-[11px] leading-relaxed text-slate-600">
                Tự điền sẵn STK <strong>{vietQr.bank.shortName}</strong>, đúng số tiền và mã đơn{' '}
                <strong className="font-mono-num text-slate-900">{order.order_code}</strong>.
              </p>
              <button
                type="button"
                disabled={!qrDataUrl}
                onClick={downloadQr}
                className="inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-blue-200 bg-white px-3 py-2 text-xs font-semibold text-[var(--color-primary)] transition-colors hover:bg-blue-50 disabled:opacity-50"
              >
                <Download size={14} aria-hidden="true" />
                <span>Tải ảnh QR để quét trên điện thoại</span>
              </button>
            </div>
          </div>
        )}

        <div className="flex flex-col justify-between gap-4">
          <div className="rounded-xl border border-slate-200 bg-slate-50/80 px-4 pt-3 pb-1">
            <p className="mb-1 text-xs font-bold tracking-wide text-slate-700 uppercase">
              {vietQr
                ? 'Thông tin đối chiếu (hoặc chép tay nếu không quét QR)'
                : 'Thông tin chuyển khoản'}
            </p>
            <dl className="divide-y divide-slate-200/80 text-sm">
              {rows.map((row) => {
                const isCopied = copiedField === row.key;
                return (
                  <div
                    key={row.key}
                    className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 py-2.5"
                  >
                    <dt className="text-xs font-medium text-slate-600">{row.label}</dt>
                    <dd className="flex min-w-0 items-center gap-2">
                      <span
                        className={`font-mono-num select-all break-all font-bold ${
                          row.highlight ? 'text-base text-[var(--color-primary)]' : 'text-slate-900'
                        }`}
                      >
                        {row.value}
                      </span>
                      {row.toCopy && (
                        <button
                          type="button"
                          aria-label={`Sao chép ${row.label.toLowerCase()}`}
                          onClick={() => copy(row.key, row.label, row.toCopy!)}
                          className={`inline-flex cursor-pointer items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                            isCopied
                              ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                              : 'border-slate-200 bg-white text-blue-800 hover:bg-blue-50'
                          }`}
                        >
                          {isCopied ? (
                            <>
                              <Check size={13} aria-hidden="true" />
                              <span>Đã chép</span>
                            </>
                          ) : (
                            <>
                              <Copy size={13} aria-hidden="true" />
                              <span>Chép</span>
                            </>
                          )}
                        </button>
                      )}
                    </dd>
                  </div>
                );
              })}
            </dl>
          </div>

          <div className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200/80 bg-white p-4 text-xs leading-relaxed text-slate-700">
            <div className="space-y-1.5">
              <p className="flex items-center gap-1.5 font-bold text-slate-900">
                <ShieldCheck className="size-4 text-emerald-700" aria-hidden="true" />
                Lưu ý kiểm tra trước khi bấm Chuyển tiền
              </p>
              <p>
                Sau khi quét mã QR, hãy đối chiếu đúng tên chủ tài khoản{' '}
                <strong className="text-slate-900">{order.account_name}</strong> và giữ nguyên nội dung{' '}
                <strong className="font-mono-num text-slate-900">{order.order_code}</strong> để Quản trị viên xác nhận nhanh nhất.
              </p>
            </div>
            <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs leading-5 text-amber-950">
              Nếu bạn đã hoàn tất chuyển khoản, vui lòng chờ Quản trị viên đối soát (trang này tự cập nhật khi bạn quay lại). Không chuyển khoản lặp lại lần hai.
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}

export function BillingView() {
  const { confirm, toast } = useUiFeedback();
  const [data, setData] = useState<BillingOverviewResponse | null>(null);
  const [months, setMonths] = useState<number>(1);
  const [creditPacks, setCreditPacks] = useState<number>(1);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState('');
  const [promoInput, setPromoInput] = useState('');
  const [applyingPromo, setApplyingPromo] = useState(false);
  const [activeVoucher, setActiveVoucher] = useState<PromoPreviewResponse | null>(null);
  const requestId = useRef(0);

  const refresh = useCallback(
    async (notifyUser = false) => {
      const id = ++requestId.current;
      setLoading(true);
      setError('');
      try {
        const fresh = await fetchBillingOverview();
        if (id !== requestId.current) return;
        setData(fresh);
        window.dispatchEvent(new Event(quotaChanged));
        if (notifyUser) {
          toast.info('Đã đồng bộ trạng thái mới nhất', `Gói hiện tại: ${planName[fresh.current_plan]}`);
        }
      } catch (err) {
        if (id !== requestId.current) return;
        const msg = errorText(err);
        setError(msg);
        if (notifyUser) toast.error('Không thể tải trạng thái gói', msg);
      } finally {
        if (id === requestId.current) setLoading(false);
      }
    },
    [toast],
  );

  useEffect(() => {
    void refresh(false);
    return () => {
      requestId.current++;
    };
  }, [refresh]);

  const pending = data?.orders.find((orderItem) => orderItem.status === 'pending');
  useEffect(() => {
    if (!pending || creating) return;
    const onFocus = () => {
      void refresh(false);
    };
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [pending, creating, refresh]);

  async function handleApplyPromo(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const cleaned = promoInput.trim().toUpperCase();
    if (!cleaned || applyingPromo || creating) return;
    setApplyingPromo(true);
    setError('');
    try {
      const preview = await previewPromoCode(cleaned);
      if (preview.kind === 'gift_plan') {
        const planLabel = preview.target_plan === 'business' ? 'Business' : 'Pro';
        const accepted = await confirm({
          tone: 'success',
          title: `Kích hoạt Giftcode ${preview.code}`,
          description:
            'Mã quà tặng hợp lệ! Xác nhận để nâng cấp hạn mức AI cho tài khoản shop của bạn ngay lập tức.',
          details: [
            { label: 'Mã kích hoạt', value: preview.code, mono: true },
            { label: 'Gói mở khóa', value: `Gói ${planLabel}` },
            { label: 'Thời hạn cộng thêm', value: `${preview.duration_days} ngày`, mono: true },
            { label: 'Chi phí thanh toán', value: '0 đ (Miễn phí)', mono: true, highlight: true },
          ],
          confirmLabel: `Kích hoạt gói ${planLabel} ngay`,
          cancelLabel: 'Để sau',
        });
        if (!accepted) return;

        const redeemed = await redeemGiftCode(preview.code);
        setPromoInput('');
        setActiveVoucher(null);
        toast.success('Kích hoạt Giftcode thành công!', redeemed.message);
        await refresh(false);
      } else if (preview.kind === 'gift_credits') {
        const credits = preview.credit_amount ?? 0;
        const accepted = await confirm({
          tone: 'success',
          title: `Nhận lượt từ Giftcode ${preview.code}`,
          description:
            'Mã quà tặng cộng lượt hợp lệ! Lượt sẽ được cộng trực tiếp vào Ví Lượt Mua Lẻ của shop và tự động dùng khi hết hạn mức ngày.',
          details: [
            { label: 'Mã quà tặng', value: preview.code, mono: true },
            { label: 'Số lượt cộng thêm', value: `+${credits} lượt phân tích & công cụ`, mono: true },
            { label: 'Hạn sử dụng lượt', value: `${preview.duration_days} ngày`, mono: true },
            { label: 'Chi phí thanh toán', value: '0 đ (Miễn phí)', mono: true, highlight: true },
          ],
          confirmLabel: `Nhận +${credits} lượt ngay`,
          cancelLabel: 'Để sau',
        });
        if (!accepted) return;

        const redeemed = await redeemGiftCode(preview.code);
        setPromoInput('');
        setActiveVoucher(null);
        toast.success('Đã cộng lượt vào tài khoản!', redeemed.message);
        await refresh(false);
      } else {
        setActiveVoucher(preview);
        const scopeLabel =
          preview.target_plan === 'any'
            ? 'Gói Lẻ, Pro & Business'
            : preview.target_plan === 'credit_pack'
              ? 'Gói Lẻ theo lượt'
              : preview.target_plan === 'business'
                ? 'Business'
                : 'Pro';
        toast.success(
          `Đã áp dụng mã giảm ${preview.discount_pct}% (${preview.code})`,
          `Áp dụng cho ${scopeLabel}. Giá ưu đãi đã được cập nhật trực tiếp bên dưới.`,
        );
      }
    } catch (err) {
      const msg = errorText(err);
      toast.error('Không thể áp dụng mã ưu đãi', msg);
    } finally {
      setApplyingPromo(false);
    }
  }

  function calcPlanQuote(plan: PlanId, baseUnitPrice: number) {
    const baseTotal = baseUnitPrice * months;
    if (
      plan === 'free' ||
      !activeVoucher ||
      activeVoucher.kind !== 'discount_pct' ||
      (activeVoucher.target_plan !== 'any' && activeVoucher.target_plan !== plan)
    ) {
      return { baseTotal, finalTotal: baseTotal, discountVnd: 0, promoCode: '' };
    }
    const discountVnd = Math.floor((baseTotal * activeVoucher.discount_pct) / 100);
    const finalTotal = Math.max(10_000, baseTotal - discountVnd);
    return {
      baseTotal,
      finalTotal,
      discountVnd: baseTotal - finalTotal,
      promoCode: activeVoucher.code,
    };
  }

  function calcProProration() {
    if (!data || data.current_plan !== 'pro' || data.plan_expires_at <= 0 || data.business_price_vnd <= 0) {
      return { remainingProDays: 0, convertedBizDays: 0 };
    }
    const remainingSec = Math.max(0, data.plan_expires_at - Math.floor(Date.now() / 1000));
    const remainingProDays = Math.floor(remainingSec / 86400);
    const ratio = Math.min(1, data.pro_price_vnd / data.business_price_vnd);
    const convertedBizDays = Math.round((remainingSec * ratio) / 86400);
    return { remainingProDays, convertedBizDays };
  }

  function calcCreditPackQuote(unitPrice: number, qty: number) {
    const baseTotal = unitPrice * qty;
    if (
      !activeVoucher ||
      activeVoucher.kind !== 'discount_pct' ||
      (activeVoucher.target_plan !== 'any' && activeVoucher.target_plan !== 'credit_pack')
    ) {
      return { baseTotal, finalTotal: baseTotal, discountVnd: 0, promoCode: '' };
    }
    const discountVnd = Math.floor((baseTotal * activeVoucher.discount_pct) / 100);
    const finalTotal = Math.max(10_000, baseTotal - discountVnd);
    return {
      baseTotal,
      finalTotal,
      discountVnd: baseTotal - finalTotal,
      promoCode: activeVoucher.code,
    };
  }

  async function order(
    target: OrderTarget,
    quantity: number,
    amount: number,
    promoCode: string,
    discountVnd: number,
  ) {
    if (pending || !data?.checkout_available || creating || loading) return;
    const isCreditPack = target === 'credit_pack';
    const totalCredits = quantity * (data.credit_pack_credits || 30);
    const cap = isCreditPack ? data.plans.pro : data.plans[target];
    const isUpgradeFromPro = !isCreditPack && data.current_plan === 'pro' && target === 'business';
    const { remainingProDays, convertedBizDays } = isUpgradeFromPro
      ? calcProProration()
      : { remainingProDays: 0, convertedBizDays: 0 };
    const newTermDays = quantity * data.term_days;
    const details: ConfirmDetailRow[] = isCreditPack
      ? [
          { label: 'Sản phẩm', value: `Gói Lẻ ${totalCredits} lượt (${quantity} gói)` },
          {
            label: 'Hạn sử dụng lượt',
            value: `${data.credit_pack_days || 180} ngày (không mất lượt theo tháng)`,
            mono: true,
          },
          {
            label: 'Độ sâu phân tích',
            value: `Tối đa ${cap.max_reviews} review hợp lệ / báo cáo · Dùng cho cả phân tích & công cụ`,
          },
        ]
      : [
          { label: 'Gói dịch vụ', value: `Gói ${planName[target]}` },
          {
            label: 'Thời hạn đăng ký mới',
            value: `${quantity} tháng (${newTermDays} ngày)`,
            mono: true,
          },
          ...(isUpgradeFromPro && convertedBizDays > 0
            ? [
                {
                  label: 'Quy đổi từ gói Pro còn dư',
                  value: `+${convertedBizDays} ngày (từ ~${remainingProDays} ngày Pro)`,
                  mono: true,
                },
                {
                  label: 'Tổng hạn Business dự kiến',
                  value: `${newTermDays + convertedBizDays} ngày`,
                  mono: true,
                },
              ]
            : []),
          {
            label: 'Hạn mức mỗi ngày',
            value: `${cap.analysis} báo cáo · ${cap.tools} lượt Soi đối thủ, Soi ảnh & Viết mô tả`,
          },
        ];
    if (promoCode && discountVnd > 0) {
      details.push({
        label: `Mã ưu đãi (${promoCode})`,
        value: `-${currency(discountVnd)}`,
        mono: true,
      });
    }
    details.push({
      label: 'Tổng tiền chuyển khoản',
      value: currency(amount),
      mono: true,
      highlight: true,
    });

    const accepted = await confirm({
      tone: 'primary',
      title: isCreditPack
        ? `Xác nhận mua Gói Lẻ ${totalCredits} lượt`
        : `Xác nhận tạo đơn nâng cấp ${planName[target]}`,
      description: isCreditPack
        ? 'Thanh toán 1 lần qua VietQR, không đăng ký định kỳ. Lượt sẽ tự động cộng dồn vào ví khi quản trị viên đối soát xong và chỉ trừ khi shop dùng hết lượt miễn phí theo chu kỳ.'
        : isUpgradeFromPro
          ? 'Tài khoản sẽ chuyển lên Business ngay khi đối soát xong. Số ngày gói Pro còn dư được tự động quy đổi theo tỷ lệ giá và cộng thêm vào hạn mới.'
          : 'Hệ thống sẽ cấp một mã đơn chuyển khoản riêng cho shop của bạn. Gói mua trả trước theo chu kỳ, không tự động trừ tiền thẻ.',
      details,
      footnote:
        'Sau khi bấm Tạo đơn, mã VietQR động và thông tin đối chiếu sẽ hiển thị ngay trên màn hình này.',
      confirmLabel: 'Tạo đơn & Xem mã VietQR',
      cancelLabel: 'Xem lại gói',
    });
    if (!accepted) return;

    setCreating(true);
    setError('');
    const id = ++requestId.current;
    try {
      const next = await createUpgradeOrder(target, quantity, amount, promoCode);
      if (id !== requestId.current) return;
      setActiveVoucher(null);
      setPromoInput('');
      setData({ ...data, orders: [next, ...data.orders] });
      toast.success(
        `Đã tạo đơn ${next.order_code}`,
        'Vui lòng chuyển khoản đúng số tiền và mã đơn hiển thị trên màn hình.',
      );
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      if (id !== requestId.current) return;
      const msg = errorText(err);
      setError(msg + ' Hãy bấm Cập nhật trạng thái để kiểm tra đơn trước khi tạo lại.');
      toast.error('Không thể tạo đơn thanh toán', msg);
    } finally {
      if (id === requestId.current) setCreating(false);
    }
  }

  const currentCaps = data ? data.plans[data.current_plan] : null;

  return (
    <div className="space-y-6">
      {/* Hero Current Subscription Summary */}
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-4 bg-gradient-to-r from-slate-50 via-white to-blue-50/50 p-5 sm:px-6">
          <div className="flex items-start gap-3.5">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[var(--color-primary)] text-white shadow-xs">
              <CreditCard size={22} aria-hidden="true" />
            </span>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Thuê bao của shop
                </span>
                {data && (
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${
                      data.current_plan === 'business'
                        ? 'bg-amber-100 text-amber-900'
                        : data.current_plan === 'pro'
                          ? 'bg-blue-100 text-[var(--color-primary)]'
                          : 'bg-slate-200 text-slate-800'
                    }`}
                  >
                    Gói {planName[data.current_plan]}
                  </span>
                )}
              </div>

              <h2 className="mt-1 text-base font-bold text-slate-900 sm:text-lg">
                {data
                  ? data.current_plan === 'free'
                    ? 'Đang dùng gói Miễn phí — Nâng cấp để mở khóa quét sâu & tối ưu không gián đoạn'
                    : `Đang kích hoạt gói ${planName[data.current_plan]}`
                  : loading
                    ? 'Đang đồng bộ thông tin gói dịch vụ…'
                    : 'Gói dịch vụ của shop'}
              </h2>

              {data && (
                <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-slate-600">
                  <span className="inline-flex items-center gap-1.5">
                    <CalendarDays size={14} className="text-slate-400" aria-hidden="true" />
                    {data.current_plan !== 'free' && data.plan_expires_at > 0
                      ? `Hiệu lực đến ${localTime(data.plan_expires_at)} (UTC+7)`
                      : 'Không giới hạn ngày sử dụng'}
                  </span>
                  {currentCaps && (
                    <>
                      <span className="hidden text-slate-300 sm:inline">•</span>
                      <span>
                        Hạn mức hiện tại:{' '}
                        <strong className="font-mono-num text-slate-900">
                          {currentCaps.analysis}
                        </strong>{' '}
                        {data.current_plan === 'free' ? 'báo cáo / 7 ngày' : 'báo cáo / ngày'} &amp;{' '}
                        <strong className="font-mono-num text-slate-900">{currentCaps.tools}</strong>{' '}
                        lượt Soi đối thủ, ảnh &amp; SEO
                      </span>
                    </>
                  )}
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {data && (
              <div className="flex items-center gap-3 rounded-xl border border-blue-200 bg-blue-50/70 px-3.5 py-2">
                <Coins className="h-5 w-5 shrink-0 text-[var(--color-primary)]" aria-hidden="true" />
                <div>
                  <p className="text-[10px] font-bold tracking-wider text-slate-600 uppercase">
                    Ví Lượt Mua Lẻ
                  </p>
                  <p className="font-mono-num text-sm font-extrabold text-slate-900">
                    {data.credit_balance} lượt
                    {data.credit_balance > 0 && data.credit_expires_at > 0 && (
                      <span className="ml-1.5 font-sans text-[11px] font-medium text-slate-600">
                        · HSD {localTime(data.credit_expires_at)}
                      </span>
                    )}
                  </p>
                </div>
              </div>
            )}

            <button
              type="button"
              disabled={loading || creating}
              onClick={() => void refresh(true)}
              className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 shadow-2xs transition-colors hover:bg-slate-50 disabled:opacity-60"
            >
              <RefreshCw size={15} className={loading ? 'animate-spin' : ''} aria-hidden="true" />
              <span>Đồng bộ trạng thái</span>
            </button>
          </div>
        </div>
      </section>

      {/* Giftcode & Discount Voucher Card */}
      <section className="rounded-2xl border border-blue-200/90 bg-gradient-to-r from-blue-50/70 via-white to-blue-50/40 p-4 shadow-2xs sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-100 text-[var(--color-primary)]">
              <Gift size={19} aria-hidden="true" />
            </span>
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Có Mã kích hoạt (Giftcode) hoặc Voucher ưu đãi?
              </h2>
              <p className="mt-0.5 text-xs text-slate-600">
                Nhập mã quà tặng để mở khóa ngay gói VIP miễn phí hoặc giảm trực tiếp % trên hóa đơn nâng cấp.
              </p>
            </div>
          </div>

          <form
            onSubmit={handleApplyPromo}
            className="flex w-full flex-wrap items-center gap-2 sm:w-auto"
          >
            <input
              type="text"
              value={promoInput}
              onChange={(e) =>
                setPromoInput(e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, ''))
              }
              placeholder="Nhập mã (VD: SHOPEE7)"
              aria-label="Mã kích hoạt hoặc mã giảm giá"
              maxLength={32}
              disabled={applyingPromo || creating}
              className="font-mono-num min-w-52 flex-1 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold tracking-wider text-slate-900 uppercase shadow-2xs sm:text-sm"
            />
            <button
              type="submit"
              disabled={!promoInput.trim() || applyingPromo || creating}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-[var(--color-primary)] px-4 py-2 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-blue-900 disabled:opacity-50 sm:text-sm"
            >
              {applyingPromo ? (
                <Loader2 size={15} className="animate-spin" aria-hidden="true" />
              ) : (
                <Tag size={15} aria-hidden="true" />
              )}
              <span>Áp dụng mã</span>
            </button>
          </form>
        </div>

        {activeVoucher && (
          <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50/80 px-3.5 py-2.5 text-xs text-emerald-950">
            <span className="inline-flex items-center gap-1.5 font-semibold">
              <CheckCircle2 size={15} className="text-emerald-700" aria-hidden="true" />
              <span>
                Đang áp dụng voucher <strong className="font-mono-num">{activeVoucher.code}</strong>{' '}
                (Giảm {activeVoucher.discount_pct}%)
                {activeVoucher.description ? ` · ${activeVoucher.description}` : ''}
              </span>
            </span>
            <button
              type="button"
              onClick={() => {
                setActiveVoucher(null);
                toast.info('Đã gỡ mã giảm giá khỏi bảng tính');
              }}
              className="inline-flex cursor-pointer items-center gap-1 rounded-lg px-2 py-1 font-semibold text-slate-700 hover:bg-white hover:text-red-700"
            >
              <X size={14} aria-hidden="true" /> Gỡ mã
            </button>
          </div>
        )}
      </section>

      {error && (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-800 sm:text-sm"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={() => setError('')}
            className="cursor-pointer rounded-md p-1 text-red-700 hover:bg-red-100"
            aria-label="Đóng thông báo lỗi"
          >
            <X size={15} aria-hidden="true" />
          </button>
        </div>
      )}

      {data && (
        <>
          {!data.checkout_available ? (
            <div
              role="status"
              className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50/90 p-4 text-xs leading-relaxed text-amber-950 sm:text-sm"
            >
              <Clock className="mt-0.5 size-4 shrink-0 text-amber-700" aria-hidden="true" />
              <div>
                <p className="font-bold">
                  {data.payments_enabled
                    ? 'Hệ thống đang tạm ngưng tạo đơn mới trong lúc bảo trì hạn mức AI.'
                    : 'Cổng nhận chuyển khoản đang tạm đóng để bảo trì/cấu hình.'}
                </p>
                <p className="mt-0.5 text-xs text-amber-900">
                  Bạn vẫn sử dụng gói hiện tại bình thường hoặc nhập mã <strong>Giftcode</strong> ở khung trên để kích hoạt gói dùng thử VIP.
                  {pending ? ` Đơn ${pending.order_code} của bạn vẫn đang được lưu chờ đối soát.` : ''}
                </p>
              </div>
            </div>
          ) : (
            pending &&
            (pending.account_no && pending.bank_id && pending.account_name ? (
              <TransferInstructions key={pending.order_code} order={pending} />
            ) : (
              <p role="alert" className="rounded-xl bg-amber-50 p-4 text-sm text-amber-900">
                Thiếu thông tin người nhận. Hãy liên hệ quản trị viên về đơn {pending.order_code}{' '}
                trước khi chuyển khoản.
              </p>
            ))
          )}

          {/* SPOTLIGHT: Credit Pack 99.000đ / 30 lượt / 180 ngày */}
          {(() => {
            const packPrice = data.credit_pack_price_vnd || 99000;
            const packCredits = data.credit_pack_credits || 30;
            const packDays = data.credit_pack_days || 180;
            const totalCredits = creditPacks * packCredits;
            const packQuote = calcCreditPackQuote(packPrice, creditPacks);
            const perTurnVnd = Math.round(packQuote.finalTotal / Math.max(1, totalCredits));
            const packAllowed = !pending && data.checkout_available;

            return (
              <section
                aria-label="Gói Lẻ theo lượt dùng 6 tháng không thuê bao"
                className="overflow-hidden rounded-2xl border-2 border-[var(--color-primary)] bg-white shadow-md"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 bg-[var(--color-primary)] px-5 py-2 text-xs font-bold text-white">
                  <span className="inline-flex items-center gap-1.5 uppercase tracking-wide">
                    <Sparkles size={14} aria-hidden="true" />
                    <span>Gói Lẻ Theo Lượt · Đề xuất dùng thử đầu tiên</span>
                  </span>
                  <span className="rounded-full bg-amber-400 px-2.5 py-0.5 text-[11px] font-extrabold text-slate-950">
                    Không thuê bao tháng · Dùng trọn 6 tháng ({packDays} ngày)
                  </span>
                </div>

                <div className="grid gap-6 p-5 sm:p-6 lg:grid-cols-12 lg:items-center">
                  <div className="space-y-3 lg:col-span-7">
                    <div className="flex items-start gap-3">
                      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-blue-100 text-[var(--color-primary)]">
                        <Coins size={22} aria-hidden="true" />
                      </span>
                      <div>
                        <h2 className="text-lg font-extrabold text-slate-900 sm:text-xl">
                          Gói Lẻ {packCredits} Lượt — {currency(packPrice)}
                        </h2>
                        <p className="mt-0.5 text-xs leading-relaxed text-slate-600 sm:text-sm">
                          Mua 1 lần qua VietQR, <strong>không lo phí thuê bao hàng tháng</strong> và <strong>không mất lượt nếu tháng này ít quét</strong>. Rất phù hợp chủ shop tìm hàng win, soi 3–5 đối thủ hoặc KOC cần lấy kịch bản theo đợt.
                        </p>
                      </div>
                    </div>

                    <ul className="grid grid-cols-1 gap-2 pt-1 text-xs text-slate-700 sm:grid-cols-2 sm:text-sm">
                      <li className="flex items-start gap-2">
                        <Check className="mt-0.5 size-4 shrink-0 text-emerald-600" aria-hidden="true" />
                        <span>
                          <strong className="font-mono-num text-slate-900">{totalCredits} lượt</strong> dùng cho cả phân tích review, soi gộp 3–5 đối thủ, soi ảnh &amp; viết mô tả
                        </span>
                      </li>
                      <li className="flex items-start gap-2">
                        <Check className="mt-0.5 size-4 shrink-0 text-emerald-600" aria-hidden="true" />
                        <span>
                          Hạn dùng <strong className="font-mono-num text-slate-900">{packDays} ngày</strong> — dùng hết lượt miễn phí (7 ngày với Free) mới tự trừ vào ví lượt lẻ
                        </span>
                      </li>
                      <li className="flex items-start gap-2">
                        <Check className="mt-0.5 size-4 shrink-0 text-emerald-600" aria-hidden="true" />
                        <span>
                          Mở khóa quét sâu <strong className="font-mono-num text-slate-900">{data.plans.pro.max_reviews} review</strong> hợp lệ / báo cáo (ngang gói Pro)
                        </span>
                      </li>
                      <li className="flex items-start gap-2">
                        <Check className="mt-0.5 size-4 shrink-0 text-emerald-600" aria-hidden="true" />
                        <span>
                          Phân tích lỗi / gián đoạn tự động <strong>hoàn lượt 100%</strong>, không bao giờ trừ nhầm
                        </span>
                      </li>
                    </ul>
                  </div>

                  <div className="rounded-xl border border-blue-100 bg-slate-50/90 p-4 lg:col-span-5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-slate-700">Chọn số gói muốn nạp</span>
                      <span className="font-mono-num rounded bg-blue-100 px-2 py-0.5 text-[11px] font-bold text-[var(--color-primary)]">
                        ~{currency(perTurnVnd)}/lượt
                      </span>
                    </div>

                    <div
                      role="group"
                      aria-label="Chọn số gói lượt mua lẻ"
                      className="mt-2.5 grid grid-cols-3 gap-1.5"
                    >
                      {creditPackOptions.map((qty) => {
                        const active = creditPacks === qty;
                        return (
                          <button
                            key={qty}
                            type="button"
                            disabled={creating || !!pending}
                            aria-pressed={active}
                            onClick={() => setCreditPacks(qty)}
                            className={`cursor-pointer rounded-lg border px-2 py-2 text-center transition-all disabled:opacity-60 ${
                              active
                                ? 'border-[var(--color-primary)] bg-[var(--color-primary)] text-white shadow-xs'
                                : 'border-slate-200 bg-white text-slate-700 hover:border-blue-300'
                            }`}
                          >
                            <span className="font-mono-num block text-xs font-extrabold">
                              {qty * packCredits} lượt
                            </span>
                            <span className={`block text-[10px] ${active ? 'text-blue-100' : 'text-slate-500'}`}>
                              {qty} gói
                            </span>
                          </button>
                        );
                      })}
                    </div>

                    <div className="mt-3.5 flex items-baseline justify-between border-t border-slate-200 pt-3">
                      <span className="text-xs font-medium text-slate-600">
                        Thanh toán 1 lần (VietQR)
                      </span>
                      <div className="text-right">
                        {packQuote.discountVnd > 0 && (
                          <span className="font-mono-num mr-1.5 text-xs text-slate-400 line-through">
                            {currency(packQuote.baseTotal)}
                          </span>
                        )}
                        <strong className="font-mono-num text-xl font-extrabold text-[var(--color-primary)]">
                          {currency(packQuote.finalTotal)}
                        </strong>
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={!packAllowed || creating || loading}
                      onClick={() =>
                        void order(
                          'credit_pack',
                          creditPacks,
                          packQuote.finalTotal,
                          packQuote.promoCode,
                          packQuote.discountVnd,
                        )
                      }
                      className="mt-3 inline-flex min-h-11 w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-[var(--color-primary)] px-4 py-2.5 text-sm font-bold text-white shadow-sm transition-colors hover:bg-blue-900 disabled:cursor-default disabled:bg-slate-200 disabled:text-slate-500"
                    >
                      {creating && packAllowed ? (
                        <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                      ) : null}
                      <span>
                        {!data.checkout_available
                          ? 'Đang tạm khóa đặt mua'
                          : pending
                            ? 'Đang có đơn chờ đối soát'
                            : `Mua Gói Lẻ ${totalCredits} lượt ngay`}
                      </span>
                      {packAllowed && !creating && <ArrowRight className="size-4" aria-hidden="true" />}
                    </button>
                    <p className="mt-2.5 flex items-center justify-center gap-1.5 text-center text-[11px] font-medium text-slate-600">
                      <ShieldCheck className="size-3.5 shrink-0 text-emerald-600" aria-hidden="true" />
                      <span>Duyệt VietQR nhanh trong 5–15 phút (8:00–23:00 mỗi ngày)</span>
                    </p>
                  </div>
                </div>
              </section>
            );
          })()}

          {/* Pricing Section with Interactive Segmented Cycle Selector */}
          <section className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-slate-900 sm:text-lg">
                  Hoặc chọn Gói Thuê bao tháng (dành cho shop quét hàng ngày)
                </h2>
                <p className="text-xs text-slate-600">
                  Mọi gói đều bao gồm Tiện ích trình duyệt (Edge / Chrome), lọc rác nhận xu, xuất link báo cáo công khai và cảnh báo Telegram.
                </p>
              </div>

              <div
                role="group"
                aria-label="Chọn chu kỳ thanh toán"
                className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-slate-200 bg-white p-1 shadow-2xs"
              >
                {cycleOptions.map((m) => {
                  const active = months === m;
                  return (
                    <button
                      key={m}
                      type="button"
                      disabled={creating || !!pending}
                      aria-pressed={active}
                      onClick={() => setMonths(m)}
                      className={`cursor-pointer rounded-lg px-3 py-1.5 text-xs font-semibold transition-all disabled:opacity-60 ${
                        active
                          ? 'bg-[var(--color-primary)] text-white shadow-xs'
                          : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                      }`}
                    >
                      {m} tháng
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid gap-5 lg:grid-cols-3">
              {plans.map((plan) => {
                const meta = PLAN_PRESENTATION[plan];
                const TierIcon = meta.icon;
                const current = data.current_plan === plan;
                const price =
                  plan === 'pro'
                    ? data.pro_price_vnd
                    : plan === 'business'
                      ? data.business_price_vnd
                      : 0;
                const quote = calcPlanQuote(plan, price);
                const cap = data.plans[plan];
                const freeCap = data.plans.free;
                const isDowngrade = data.current_plan === 'business' && plan === 'pro';
                const allowed =
                  plan !== 'free' && !isDowngrade && !pending && data.checkout_available;

                const label =
                  plan === 'free'
                    ? current
                      ? 'Đang sử dụng'
                      : 'Gói cơ bản'
                    : !data.checkout_available
                      ? 'Đang tạm khóa đặt mua'
                      : pending
                        ? 'Đang có đơn chờ duyệt'
                        : isDowngrade
                          ? 'Đang dùng gói cao hơn'
                          : current
                            ? `Gia hạn thêm ${months} tháng`
                            : `Nâng cấp lên ${planName[plan]}`;

                return (
                  <article
                    key={plan}
                    className={`relative flex flex-col overflow-hidden rounded-2xl border bg-white transition-shadow ${
                      meta.featured
                        ? 'border-blue-600 shadow-md ring-2 ring-blue-600/15'
                        : current
                          ? 'border-blue-400 shadow-xs ring-1 ring-blue-100'
                          : 'border-slate-200 shadow-xs hover:border-slate-300'
                    }`}
                  >
                    {meta.featured && (
                      <div className="flex items-center justify-center gap-1.5 bg-[var(--color-primary)] px-3 py-1.5 text-[11px] font-bold tracking-wide text-white uppercase">
                        <Sparkles size={12} aria-hidden="true" />
                        <span>Đề xuất cho Chủ shop Shopee & TikTok</span>
                      </div>
                    )}

                    <div className="flex flex-1 flex-col p-5 sm:p-6">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2.5">
                          <span
                            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${meta.iconStyle}`}
                          >
                            <TierIcon size={18} aria-hidden="true" />
                          </span>
                          <div>
                            <h3 className="text-base font-bold text-slate-900">{planName[plan]}</h3>
                            <p className="text-[11px] font-medium text-slate-500">{meta.tagline}</p>
                          </div>
                        </div>

                        <div className="flex flex-col items-end gap-1">
                          {current && (
                            <span className="rounded-full bg-blue-50 px-2.5 py-0.5 text-[11px] font-bold text-[var(--color-primary)] ring-1 ring-blue-200">
                              Đang dùng
                            </span>
                          )}
                          {!current && meta.badge && !meta.featured && (
                            <span className="rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-bold text-amber-800 ring-1 ring-amber-200">
                              {meta.badge}
                            </span>
                          )}
                          {quote.discountVnd > 0 && (
                            <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-bold text-emerald-800">
                              Tiết kiệm {activeVoucher?.discount_pct}%
                            </span>
                          )}
                        </div>
                      </div>

                      <p className="mt-3 text-xs leading-relaxed text-slate-600">{meta.audience}</p>

                      {/* Unit Price */}
                      <div className="mt-4 flex items-baseline gap-1.5 border-y border-slate-100 py-4">
                        <span className="font-mono-num text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
                          {currency(price)}
                        </span>
                        <span className="text-xs font-medium text-slate-500">
                          / {data.term_days} ngày
                        </span>
                      </div>

                      {/* Feature Checklist */}
                      <ul className="my-4 flex-1 space-y-2.5 text-xs text-slate-700 sm:text-sm">
                        <li className="flex items-start gap-2.5">
                          <Check
                            className="mt-0.5 size-4 shrink-0 text-emerald-600"
                            aria-hidden="true"
                          />
                          <span>
                            <strong className="font-mono-num text-slate-900">{cap.analysis}</strong>{' '}
                            {plan === 'free'
                              ? 'lượt phân tích đánh giá / 7 ngày'
                              : 'lượt phân tích đánh giá / ngày'}
                            {plan === 'free' ? (
                              <span className="ml-1.5 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-600">
                                Cấp mới Thứ 2
                              </span>
                            ) : (
                              freeCap.analysis > 0 && (
                                <span className="ml-1.5 rounded bg-blue-50 px-1.5 py-0.5 text-[10px] font-bold text-blue-800">
                                  Cấp mỗi ngày
                                </span>
                              )
                            )}
                          </span>
                        </li>
                        <li className="flex items-start gap-2.5">
                          <Check
                            className="mt-0.5 size-4 shrink-0 text-emerald-600"
                            aria-hidden="true"
                          />
                          <span>
                            <strong className="font-mono-num text-slate-900">{cap.tools}</strong>{' '}
                            {plan === 'free'
                              ? 'lượt Soi đối thủ, ảnh lỗi & SEO / 7 ngày'
                              : 'lượt Soi đối thủ, ảnh lỗi & SEO / ngày'}
                          </span>
                        </li>
                        <li className="flex items-start gap-2.5">
                          <Check
                            className="mt-0.5 size-4 shrink-0 text-emerald-600"
                            aria-hidden="true"
                          />
                          <span>
                            Quét sâu tối đa{' '}
                            <strong className="font-mono-num text-slate-900">
                              {cap.max_reviews.toLocaleString('vi-VN')}
                            </strong>{' '}
                            review hợp lệ / báo cáo
                          </span>
                        </li>
                        <li className="flex items-start gap-2.5">
                          <Check
                            className="mt-0.5 size-4 shrink-0 text-emerald-600"
                            aria-hidden="true"
                          />
                          <span>
                            Dung lượng{' '}
                            <strong className="font-mono-num text-slate-900">
                              {cap.max_chars.toLocaleString('vi-VN')}
                            </strong>{' '}
                            ký tự / yêu cầu + Cảnh báo Bot Telegram
                          </span>
                        </li>
                      </ul>

                      {/* Cycle Total & CTA */}
                      {plan === 'business' &&
                        data.current_plan === 'pro' &&
                        (() => {
                          const { remainingProDays, convertedBizDays } = calcProProration();
                          if (convertedBizDays <= 0) return null;
                          return (
                            <div className="mb-2.5 rounded-xl border border-emerald-200 bg-emerald-50/80 px-3 py-2 text-[11px] leading-relaxed text-emerald-900">
                              Lên Business ngay khi duyệt · <strong>+{convertedBizDays} ngày</strong> quy đổi từ ~{remainingProDays} ngày Pro còn dư (tổng{' '}
                              <strong className="font-mono-num">
                                {months * data.term_days + convertedBizDays} ngày
                              </strong>
                              ).
                            </div>
                          );
                        })()}

                      {plan !== 'free' ? (
                        <div className="mb-3 flex items-center justify-between rounded-xl bg-slate-50 px-3.5 py-2.5 text-xs">
                          <span className="font-medium text-slate-600">
                            Thanh toán ({months} tháng)
                          </span>
                          <div className="text-right">
                            {quote.discountVnd > 0 && (
                              <span className="font-mono-num mr-1.5 text-slate-400 line-through">
                                {currency(quote.baseTotal)}
                              </span>
                            )}
                            <strong className="font-mono-num text-sm font-extrabold text-slate-900">
                              {currency(quote.finalTotal)}
                            </strong>
                          </div>
                        </div>
                      ) : (
                        <div className="mb-3 rounded-xl bg-slate-50 px-3.5 py-2.5 text-center text-xs font-medium text-slate-500">
                          Miễn phí trọn đời · Không cần thẻ ngân hàng
                        </div>
                      )}

                      <button
                        type="button"
                        disabled={!allowed || creating || loading}
                        onClick={() =>
                          plan !== 'free' &&
                          void order(plan, months, quote.finalTotal, quote.promoCode, quote.discountVnd)
                        }
                        className={`inline-flex min-h-11 w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-bold transition-all sm:text-sm ${
                          !allowed
                            ? 'cursor-default bg-slate-100 text-slate-500'
                            : meta.featured
                              ? 'bg-[var(--color-primary)] text-white shadow-sm hover:bg-blue-900'
                              : 'bg-slate-900 text-white shadow-xs hover:bg-slate-800'
                        }`}
                      >
                        {creating && allowed ? (
                          <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                        ) : null}
                        <span>{label}</span>
                        {allowed && !creating && <ArrowRight className="size-4" aria-hidden="true" />}
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>

            <div className="rounded-xl border border-slate-200/80 bg-white px-4 py-3 text-xs leading-relaxed text-slate-600">
              <strong>Chính sách minh bạch:</strong> Gói tháng tính theo chu kỳ {data.term_days} ngày, không tự động trừ tiền gia hạn. Gia hạn cùng gói được cộng dồn trực tiếp vào ngày hết hạn hiện tại; nâng cấp từ Pro lên Business sẽ tự động quy đổi số ngày Pro còn dư theo tỷ lệ giá. Gói Miễn phí cấp mới theo chu kỳ <strong>7 ngày vào 00:00 Thứ 2 (UTC+7)</strong>; gói Pro/Business cấp mới hằng ngày lúc <strong>00:00 (UTC+7)</strong>; khi hết lượt AI, hệ thống tự trừ vào Gói Lẻ (nếu có) hoặc chuyển sang Bộ phân tích tiêu chuẩn miễn phí.
            </div>
          </section>

          {/* Order History */}
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
            <h2 className="mb-3 text-sm font-bold text-slate-900 sm:text-base">
              Lịch sử đơn nâng cấp của shop
            </h2>
            {data.orders.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/60 p-6 text-center text-xs text-slate-500 sm:text-sm">
                Shop chưa phát sinh đơn nâng cấp nào.
              </div>
            ) : (
              <ul className="divide-y divide-slate-100">
                {data.orders.map((orderItem) => (
                  <li
                    key={orderItem.order_code}
                    className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3.5 text-sm"
                  >
                    <div className="min-w-44 flex-1">
                      <p className="font-mono-num font-bold text-slate-900">
                        {orderItem.order_code}
                      </p>
                      <p className="text-xs text-slate-500">{localTime(orderItem.created_at)}</p>
                    </div>
                    <span className="text-xs font-semibold text-slate-700 sm:text-sm">
                      {orderSummaryLabel(orderItem)}
                      {orderItem.promo_code ? ` (Mã ${orderItem.promo_code})` : ''}
                    </span>
                    <strong className="font-mono-num text-slate-900">
                      {currency(orderItem.amount_vnd)}
                    </strong>
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold ${orderState[orderItem.status].style}`}
                    >
                      {orderItem.status === 'approved' && (
                        <CheckCircle2 size={13} aria-hidden="true" />
                      )}
                      {orderState[orderItem.status].label}
                    </span>
                    {orderItem.note && (
                      <p className="w-full break-words rounded-lg bg-slate-50 px-3 py-1.5 text-xs text-slate-600">
                        Phản hồi đối soát: {orderItem.note}
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </div>
  );
}
