import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import {
  CalendarDays,
  Check,
  CheckCircle2,
  Copy,
  CreditCard,
  Gift,
  Landmark,
  Loader2,
  RefreshCw,
  Tag,
  X,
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
  PlanId,
  PromoPreviewResponse,
} from '../types';
import { currency, errorText, localTime, orderState, planName } from '../utils/billing';

const plans: PlanId[] = ['free', 'pro', 'business'];

function TransferInstructions({ order }: { order: BillingOrderItem }) {
  const [feedback, setFeedback] = useState('');
  async function copy(label: string, value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setFeedback('Đã sao chép ' + label.toLowerCase() + '.');
    } catch {
      setFeedback('Hãy chọn và sao chép nội dung thủ công.');
    }
  }

  const rows: Array<[string, string, string?]> = [
    ['Ngân hàng', order.bank_id],
    ['Chủ tài khoản', order.account_name],
    ['Số tài khoản', order.account_no, order.account_no],
    ['Số tiền cần chuyển', currency(order.amount_vnd), String(order.amount_vnd)],
    ['Nội dung chuyển khoản', order.order_code, order.order_code],
  ];

  return (
    <section className="rounded-xl border border-blue-200 bg-white p-5 shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Landmark className="size-5 text-blue-800" aria-hidden="true" />
          <h2 className="font-bold">Chuyển khoản để kích hoạt {planName[order.target_plan]}</h2>
        </div>
        {order.promo_code && (order.discount_vnd ?? 0) > 0 && (
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-800">
            <Tag size={13} aria-hidden="true" />
            Đã áp mã {order.promo_code} (-{currency(order.discount_vnd ?? 0)})
          </span>
        )}
      </div>
      <div className="mt-4 grid gap-5 lg:grid-cols-[1.4fr_1fr]">
        <dl className="divide-y divide-slate-200 rounded-xl bg-slate-50 px-4 text-sm">
          {rows.map(([label, value, toCopy]) => (
            <div key={label} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2">
              <dt className="text-xs text-slate-600">{label}</dt>
              <dd className="flex min-w-0 items-center gap-2">
                <span className="font-mono-num select-all break-all font-semibold text-slate-900">{value}</span>
                {toCopy && (
                  <button
                    type="button"
                    aria-label={`Sao chép ${label.toLowerCase()}`}
                    onClick={() => copy(label, toCopy)}
                    className="cursor-pointer rounded-md border border-slate-200 bg-white p-2 text-blue-800 hover:bg-blue-50"
                  >
                    <Copy size={15} aria-hidden="true" />
                  </button>
                )}
              </dd>
            </div>
          ))}
        </dl>
        <div className="text-sm leading-6 text-slate-700">
          <p className="mb-2 font-semibold text-slate-900">
            Đơn {order.order_code} · {order.months} tháng
          </p>
          <p>
            Kiểm tra đúng người nhận trong ứng dụng ngân hàng. Chuyển đủ số tiền, ghi chính xác mã đơn và lưu biên nhận.
          </p>
          <p className="mt-3 rounded-lg bg-amber-50 p-3 text-xs leading-5 text-amber-900">
            Nếu đã chuyển khoản, hãy chờ quản trị viên đối soát. Không chuyển lần hai.
            Để hủy đơn chưa thanh toán, liên hệ quản trị viên và cung cấp mã đơn.
          </p>
          <p role="status" className="mt-2 text-xs font-semibold text-blue-800">
            {feedback}
          </p>
        </div>
      </div>
    </section>
  );
}

export function BillingView() {
  const [data, setData] = useState<BillingOverviewResponse | null>(null);
  const [months, setMonths] = useState(1);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState('');
  const [promoInput, setPromoInput] = useState('');
  const [applyingPromo, setApplyingPromo] = useState(false);
  const [activeVoucher, setActiveVoucher] = useState<PromoPreviewResponse | null>(null);
  const [promoSuccess, setPromoSuccess] = useState('');
  const requestId = useRef(0);

  const refresh = useCallback(async () => {
    const id = ++requestId.current;
    setLoading(true);
    setError('');
    try {
      const fresh = await fetchBillingOverview();
      if (id !== requestId.current) return;
      setData(fresh);
      window.dispatchEvent(new Event(quotaChanged));
    } catch (err) {
      if (id !== requestId.current) return;
      setData(null);
      setError(errorText(err));
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
    return () => {
      requestId.current++;
    };
  }, [refresh]);

  const pending = data?.orders.find((order) => order.status === 'pending');
  useEffect(() => {
    if (!pending || creating) return;
    window.addEventListener('focus', refresh);
    return () => window.removeEventListener('focus', refresh);
  }, [pending, creating, refresh]);

  async function handleApplyPromo(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const cleaned = promoInput.trim().toUpperCase();
    if (!cleaned || applyingPromo || creating) return;
    setApplyingPromo(true);
    setError('');
    setPromoSuccess('');
    try {
      const preview = await previewPromoCode(cleaned);
      if (preview.kind === 'gift_plan') {
        const planLabel = preview.target_plan === 'business' ? 'Business' : 'Pro';
        if (
          !window.confirm(
            `Kích hoạt ngay Giftcode ${preview.code} để nhận ${preview.duration_days} ngày sử dụng gói ${planLabel}?`,
          )
        ) {
          return;
        }
        const redeemed = await redeemGiftCode(preview.code);
        setPromoInput('');
        setActiveVoucher(null);
        setPromoSuccess(redeemed.message);
        await refresh();
      } else {
        setActiveVoucher(preview);
        const scopeLabel =
          preview.target_plan === 'any'
            ? 'Pro & Business'
            : preview.target_plan === 'business'
              ? 'Business'
              : 'Pro';
        setPromoSuccess(
          `Đã áp dụng mã ${preview.code}: giảm ${preview.discount_pct}% cho gói ${scopeLabel}. Chọn gói bên dưới để tạo đơn.`,
        );
      }
    } catch (err) {
      setError(errorText(err));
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

  async function order(target: 'pro' | 'business', amount: number, promoCode: string) {
    if (pending || !data?.checkout_available || creating || loading) return;
    const promoNote = promoCode ? ` (đã áp dụng mã ${promoCode})` : '';
    if (
      !window.confirm(
        `Tạo đơn ${planName[target]} cho ${months * data.term_days} ngày${promoNote}, tổng cộng ${currency(amount)}? Bạn sẽ tự chuyển khoản sau khi tạo đơn.`,
      )
    )
      return;
    setCreating(true);
    setError('');
    setPromoSuccess('');
    const id = ++requestId.current;
    try {
      const next = await createUpgradeOrder(target, months, amount, promoCode);
      if (id !== requestId.current) return;
      setActiveVoucher(null);
      setPromoInput('');
      setData({ ...data, orders: [next, ...data.orders] });
      window.scrollTo(0, 0);
    } catch (err) {
      if (id !== requestId.current) return;
      setData(null);
      setError(errorText(err) + ' Tải lại để kiểm tra đơn trước khi thử lại.');
    } finally {
      if (id === requestId.current) setCreating(false);
    }
  }

  return (
    <div className="space-y-5">
      <section className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="flex items-center gap-3">
          <span className="rounded-xl bg-blue-50 p-3 text-blue-800">
            <CreditCard size={21} aria-hidden="true" />
          </span>
          <div>
            <h2 className="font-semibold text-slate-900">
              {data
                ? `Gói hiện tại · ${planName[data.current_plan]}`
                : loading
                  ? 'Đang tải gói dịch vụ…'
                  : 'Gói dịch vụ'}
            </h2>
            {data && (
              <p className="mt-1 flex items-center gap-1.5 text-xs text-slate-600">
                <CalendarDays size={14} aria-hidden="true" />
                {data.current_plan !== 'free' && data.plan_expires_at > 0
                  ? `Có hiệu lực đến ${localTime(data.plan_expires_at)} (giờ Việt Nam)`
                  : 'Không giới hạn thời hạn sử dụng'}
              </p>
            )}
          </div>
        </div>
        <button
          type="button"
          disabled={loading || creating}
          onClick={refresh}
          className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-60"
        >
          <RefreshCw size={15} className={loading ? 'animate-spin' : ''} aria-hidden="true" />
          Cập nhật trạng thái
        </button>
      </section>

      {/* Giftcode & Discount Voucher Redemption Bar */}
      <section className="rounded-xl border border-blue-200 bg-blue-50/40 p-4 shadow-2xs sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <span className="rounded-lg bg-blue-100 p-2.5 text-blue-800">
              <Gift size={18} aria-hidden="true" />
            </span>
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Nhập Mã kích hoạt (Giftcode) hoặc Mã giảm giá
              </h2>
              <p className="mt-0.5 text-xs text-slate-600">
                Kích hoạt ngay gói dùng thử VIP hoặc áp dụng ưu đãi % trước khi tạo đơn nâng cấp.
              </p>
            </div>
          </div>

          <form onSubmit={handleApplyPromo} className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
            <input
              type="text"
              value={promoInput}
              onChange={(e) => setPromoInput(e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, ''))}
              placeholder="VD: SHOPEE7 hoặc LAUNCH20"
              aria-label="Mã kích hoạt hoặc mã giảm giá"
              maxLength={32}
              disabled={applyingPromo || creating}
              className="font-mono-num min-w-52 flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold tracking-wider text-slate-900 uppercase sm:text-sm"
            />
            <button
              type="submit"
              disabled={!promoInput.trim() || applyingPromo || creating}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-blue-800 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-900 disabled:opacity-50 sm:text-sm"
            >
              {applyingPromo ? <Loader2 size={15} className="animate-spin" aria-hidden="true" /> : <Tag size={15} aria-hidden="true" />}
              <span>Áp dụng mã</span>
            </button>
          </form>
        </div>

        {activeVoucher && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-white px-3 py-2 text-xs text-emerald-900">
            <span className="font-semibold">
              Voucher đang chọn: <strong className="font-mono-num">{activeVoucher.code}</strong> (-{activeVoucher.discount_pct}%)
              {activeVoucher.description ? ` · ${activeVoucher.description}` : ''}
            </span>
            <button
              type="button"
              onClick={() => {
                setActiveVoucher(null);
                setPromoSuccess('');
              }}
              className="inline-flex cursor-pointer items-center gap-1 font-semibold text-slate-600 hover:text-red-700"
            >
              <X size={14} aria-hidden="true" /> Gỡ mã
            </button>
          </div>
        )}
      </section>

      {promoSuccess && (
        <p
          role="status"
          className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900"
        >
          <CheckCircle2 size={17} className="shrink-0 text-emerald-700" aria-hidden="true" />
          <span>{promoSuccess}</span>
        </p>
      )}

      {error && (
        <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          {error}
        </p>
      )}

      {data && (
        <>
          {!data.checkout_available ? (
            <p role="status" className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
              {data.payments_enabled
                ? 'Tạm dừng nhận đơn mới khi dịch vụ Gemini đang bảo trì hoặc chạm ngân sách ngày.'
                : 'Tạm dừng nhận thanh toán chuyển khoản. Bạn vẫn có thể kích hoạt gói bằng Giftcode ở trên nếu có.'}
              {pending && ` Đơn ${pending.order_code} đang chờ đối soát.`}
            </p>
          ) : (
            pending &&
            (pending.account_no && pending.bank_id && pending.account_name ? (
              <TransferInstructions key={pending.order_code} order={pending} />
            ) : (
              <p role="alert" className="rounded-xl bg-amber-50 p-4 text-sm text-amber-900">
                Thiếu thông tin người nhận. Hãy liên hệ quản trị viên về đơn {pending.order_code} trước khi chuyển khoản.
              </p>
            ))
          )}
          <section>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-bold text-slate-900">So sánh các gói</h2>
              <label className="flex items-center gap-2 text-sm text-slate-600">
                Thời hạn
                <select
                  value={months}
                  onChange={(event) => setMonths(Number(event.target.value))}
                  disabled={creating || !!pending}
                  className="cursor-pointer rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-800"
                >
                  {Array.from({ length: 12 }, (_, i) => i + 1).map((month) => (
                    <option key={month} value={month}>
                      {month} tháng · {month * data.term_days} ngày
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <div className="grid gap-4 md:grid-cols-3">
              {plans.map((plan) => {
                const current = data.current_plan === plan;
                const price =
                  plan === 'pro' ? data.pro_price_vnd : plan === 'business' ? data.business_price_vnd : 0;
                const quote = calcPlanQuote(plan, price);
                const cap = data.plans[plan];
                const switchBlocked = data.current_plan !== 'free' && !current;
                const allowed = plan !== 'free' && !switchBlocked && !pending && data.checkout_available;
                const label =
                  plan === 'free'
                    ? 'Gói mặc định'
                    : !data.checkout_available
                      ? 'Tạm dừng nhận đơn'
                      : pending
                        ? 'Đang có đơn chờ'
                        : switchBlocked
                          ? 'Liên hệ để đổi gói'
                          : current
                            ? 'Gia hạn'
                            : 'Tạo đơn nâng cấp';
                return (
                  <article
                    key={plan}
                    className={`flex flex-col rounded-xl border bg-white p-5 shadow-xs ${
                      current ? 'border-blue-400 ring-1 ring-blue-100' : 'border-slate-200'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-base font-bold text-slate-900">{planName[plan]}</h3>
                      <div className="flex items-center gap-1.5">
                        {quote.discountVnd > 0 && (
                          <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-bold text-emerald-800">
                            -{activeVoucher?.discount_pct}%
                          </span>
                        )}
                        {current && (
                          <span className="rounded-full bg-blue-50 px-2 py-1 text-[11px] font-semibold text-blue-800">
                            Đang sử dụng
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="mt-4">
                      <span className="font-mono-num text-xl font-bold tracking-tight text-slate-900">
                        {currency(price)}
                      </span>
                      <span className="text-xs text-slate-600"> / {data.term_days} ngày</span>
                    </div>
                    <ul className="my-5 flex-1 space-y-3 border-t border-slate-100 pt-4 text-sm text-slate-700">
                      {[
                        `${cap.analysis} lượt phân tích mỗi ngày`,
                        `${cap.tools} lượt chung cho Vision và viết lại mỗi ngày`,
                        `Tối đa ${cap.max_reviews.toLocaleString('vi-VN')} đánh giá hợp lệ mỗi báo cáo dùng Gemini`,
                        `${cap.max_chars.toLocaleString('vi-VN')} ký tự mỗi yêu cầu Gemini`,
                      ].map((item) => (
                        <li className="flex gap-2" key={item}>
                          <Check className="mt-0.5 size-4 shrink-0 text-emerald-600" aria-hidden="true" />
                          {item}
                        </li>
                      ))}
                    </ul>
                    <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2 text-xs text-slate-600">
                      <span>Tổng cộng ({months} tháng)</span>
                      <span className="text-right">
                        {quote.discountVnd > 0 && (
                          <span className="font-mono-num mr-2 text-slate-400 line-through">
                            {currency(quote.baseTotal)}
                          </span>
                        )}
                        <strong className="font-mono-num text-sm text-slate-900">
                          {currency(quote.finalTotal)}
                        </strong>
                      </span>
                    </div>
                    <button
                      type="button"
                      disabled={!allowed || creating || loading}
                      onClick={() => plan !== 'free' && order(plan, quote.finalTotal, quote.promoCode)}
                      className="inline-flex min-h-10 cursor-pointer items-center justify-center gap-1 rounded-lg bg-blue-800 px-3 py-2 text-sm font-semibold text-white hover:bg-blue-900 disabled:cursor-default disabled:bg-slate-100 disabled:text-slate-600"
                    >
                      {creating && allowed && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
                      {label}
                    </button>
                  </article>
                );
              })}
            </div>
            <div className="mt-3 space-y-1 text-xs leading-5 text-slate-600">
              <p>
                Gói mua trước tính theo chu kỳ {data.term_days} ngày, không tự động trừ tiền. Gia hạn cùng gói sẽ cộng thêm thời gian. Muốn đổi gói khi còn hạn, hãy liên hệ quản trị viên.
              </p>
              <p>
                Hạn mức tối đa đặt lại lúc 00:00 giờ Việt Nam. Khi vượt ngưỡng dữ liệu, hết lượt hoặc Gemini không khả dụng, hệ thống chuyển sang phân tích cơ bản. Lượt đã bắt đầu gửi đến Gemini vẫn được tính nếu gặp lỗi.
              </p>
            </div>
          </section>
          <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
            <h2 className="mb-3 font-bold text-slate-900">Lịch sử đơn gần đây</h2>
            {data.orders.length === 0 ? (
              <p className="text-sm text-slate-600">Shop chưa có đơn thanh toán.</p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {data.orders.map((orderItem) => (
                  <li
                    key={orderItem.order_code}
                    className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3 text-sm"
                  >
                    <div className="min-w-40 flex-1">
                      <p className="font-mono-num font-semibold">{orderItem.order_code}</p>
                      <p className="text-xs text-slate-600">{localTime(orderItem.created_at)}</p>
                    </div>
                    <span>
                      {planName[orderItem.target_plan]} · {orderItem.months} tháng
                      {orderItem.promo_code ? ` (${orderItem.promo_code})` : ''}
                    </span>
                    <strong className="font-mono-num">{currency(orderItem.amount_vnd)}</strong>
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2 py-1 text-xs font-semibold ${orderState[orderItem.status].style}`}
                    >
                      {orderItem.status === 'approved' && <CheckCircle2 size={14} aria-hidden="true" />}
                      {orderState[orderItem.status].label}
                    </span>
                    {orderItem.note && (
                      <p className="w-full break-words text-xs text-slate-600">{orderItem.note}</p>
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
