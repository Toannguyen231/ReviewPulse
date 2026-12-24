import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Activity,
  AlertTriangle,
  Banknote,
  BarChart3,
  CheckCircle2,
  ClipboardList,
  Coins,
  Copy,
  CreditCard,
  Download,
  Eye,
  FileText,
  Gift,
  History,
  KeyRound,
  Lock,
  LogOut,
  Megaphone,
  Power,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Settings2,
  ShieldCheck,
  Sparkles,
  Tag,
  Trash2,
  Unlock,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  adminCreatePromo,
  adminCreateUser,
  adminDeleteUser,
  adminDeleteUserReport,
  adminProcessOrder,
  adminResetUserPassword,
  adminRevokeUserSessions,
  adminSaveBillingSettings,
  adminSaveSystemSettings,
  adminTogglePromo,
  adminUpdateUser,
  downloadAdminOrdersCsv,
  downloadAdminUsersCsv,
  fetchAdminAudit,
  fetchAdminOrders,
  fetchAdminOverview,
  fetchAdminPromos,
  fetchAdminSystemSettings,
  fetchAdminUserDetail,
  fetchAdminUsers,
  fetchBillingOverview,
} from '../api';
import type {
  AdminAuditEntry,
  AdminOverviewResponse,
  AdminSystemSettings,
  AdminUserDetailResponse,
  AdminUserItem,
  BannerTone,
  BillingOrderItem,
  BillingSettingsInput,
  PlanId,
  PromoCodeItem,
  PromoKind,
  PromoTarget,
} from '../types';
import {
  currency,
  errorText,
  localTime,
  orderState,
  orderSummaryLabel,
  planName,
} from '../utils/billing';
import { resolveVietQrBank } from '../utils/vietqr';
import { useUiFeedback } from './UiFeedback';

const tabs = [
  { id: 'users', label: 'Tài khoản & Shop', icon: Users },
  { id: 'orders', label: 'Đối soát đơn', icon: ClipboardList },
  { id: 'promos', label: 'Giftcode & Voucher', icon: Gift },
  { id: 'system', label: 'Vận hành & Thông báo', icon: Settings2 },
  { id: 'settings', label: 'Nhận tiền & Bảng giá', icon: CreditCard },
  { id: 'audit', label: 'Nhật ký kiểm toán', icon: History },
] as const;

function cryptoRandomInt(maxExclusive: number): number {
  const arr = new Uint32Array(1);
  const limit = Math.floor(0x100000000 / maxExclusive) * maxExclusive;
  let value = 0;
  do {
    crypto.getRandomValues(arr);
    value = arr[0];
  } while (value >= limit);
  return value % maxExclusive;
}

function generateStrongPassword(length = 14): string {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghijkmnopqrstuvwxyz';
  const digits = '23456789';
  const symbols = '@#$%&*!';
  const all = upper + lower + digits + symbols;
  const pick = (pool: string) => pool[cryptoRandomInt(pool.length)];
  const chars = [pick(upper), pick(lower), pick(digits), pick(symbols)];
  for (let i = chars.length; i < length; i += 1) {
    chars.push(pick(all));
  }
  for (let i = chars.length - 1; i > 0; i -= 1) {
    const j = cryptoRandomInt(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join('');
}

type Tab = (typeof tabs)[number]['id'];
type PlanFilter = '' | 'free' | 'pro' | 'business' | 'locked';
type UserSort = 'newest' | 'usage' | 'reports';
type SaveAction = (action: () => Promise<unknown>, message: string) => Promise<void>;

const primary =
  'inline-flex min-h-9 cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-blue-800 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-900 disabled:cursor-default disabled:opacity-50';
const secondary =
  'inline-flex min-h-9 cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-default disabled:opacity-50';
const input =
  'mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-normal text-slate-900';
const card = 'rounded-xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5';

function ExecutiveOverview({
  data,
  onJumpTab,
}: {
  data: AdminOverviewResponse;
  onJumpTab: (tab: Tab) => void;
}) {
  const [chartMode, setChartMode] = useState<'revenue' | 'activity'>('activity');

  const conversionPct =
    data.total_users > 0 ? ((data.active_paid_users / data.total_users) * 100).toFixed(1) : '0.0';
  const arpuVnd =
    data.active_paid_users > 0 ? Math.round(data.estimated_mrr_vnd / data.active_paid_users) : 0;
  const budgetPct =
    data.project_budget.limit > 0
      ? Math.min(100, Math.round((data.project_budget.used / data.project_budget.limit) * 100))
      : 100;
  const budgetStatus =
    data.project_budget.limit === 0
      ? 'Đang tạm dừng gọi Gemini'
      : budgetPct >= 90
        ? 'Sắp chạm trần ngày'
        : budgetPct >= 70
          ? 'Tải trung bình cao'
          : 'Trong ngưỡng an toàn';

  const totals14d = useMemo(() => {
    return data.daily_series.reduce(
      (acc, pt) => ({
        revenue: acc.revenue + pt.revenue_vnd,
        users: acc.users + pt.new_users,
        reports: acc.reports + pt.new_reports,
      }),
      { revenue: 0, users: 0, reports: 0 },
    );
  }, [data.daily_series]);

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <button
          type="button"
          onClick={() => onJumpTab('users')}
          className={`${card} cursor-pointer text-left transition-colors hover:border-blue-300`}
        >
          <h3 className="flex items-center justify-between gap-2 text-xs font-semibold text-slate-600">
            <span>Tăng trưởng & Chuyển đổi Shop</span>
            <Users className="size-4 text-blue-800" aria-hidden="true" />
          </h3>
          <div className="mt-2 flex items-baseline justify-between gap-2">
            <p className="font-mono-num text-2xl font-bold text-slate-900">{data.total_users}</p>
            <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[11px] font-bold text-blue-800">
              +{data.new_users_7d} trong 7 ngày
            </span>
          </div>
          <p className="mt-1.5 text-xs leading-5 text-slate-600">
            Trả phí: <strong className="text-slate-900">{data.active_paid_users}</strong> ({conversionPct}%) ·{' '}
            {data.pro_users} Pro / {data.business_users} Business
            {(data.credit_pack_users ?? 0) > 0
              ? ` · ${data.credit_pack_users} ví lượt lẻ`
              : ''}
          </p>
        </button>

        <div className={card}>
          <h3 className="flex items-center justify-between gap-2 text-xs font-semibold text-slate-600">
            <span>Doanh thu thực nhận & MRR</span>
            <Banknote className="size-4 text-emerald-700" aria-hidden="true" />
          </h3>
          <p className="font-mono-num mt-2 break-words text-2xl font-bold text-slate-900">
            {currency(data.approved_revenue_vnd)}
          </p>
          <p className="mt-1.5 text-xs leading-5 text-slate-600">
            MRR: <strong className="font-mono-num text-slate-900">{currency(data.estimated_mrr_vnd)}</strong>/tháng
            {arpuVnd > 0 ? ` · ARPU ${currency(arpuVnd)}` : ''}
            {(data.credit_pack_revenue_vnd ?? 0) > 0
              ? ` · Gói Lẻ ${currency(data.credit_pack_revenue_vnd ?? 0)}`
              : ''}
          </p>
        </div>

        <button
          type="button"
          onClick={() => onJumpTab('orders')}
          className={`${card} cursor-pointer text-left transition-colors hover:border-blue-300`}
        >
          <h3 className="flex items-center justify-between gap-2 text-xs font-semibold text-slate-600">
            <span>Hàng đợi chờ đối soát</span>
            <ClipboardList
              className={`size-4 ${data.pending_orders > 0 ? 'text-amber-600' : 'text-blue-800'}`}
              aria-hidden="true"
            />
          </h3>
          <div className="mt-2 flex items-baseline justify-between gap-2">
            <p className="font-mono-num text-2xl font-bold text-slate-900">{data.pending_orders}</p>
            {data.pending_amount_vnd > 0 && (
              <span className="font-mono-num rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-900">
                {currency(data.pending_amount_vnd)}
              </span>
            )}
          </div>
          <p className="mt-1.5 text-xs leading-5 text-slate-600">
            {data.total_reports} báo cáo lưu · {data.active_promos} mã ưu đãi đang mở
          </p>
        </button>

        <button
          type="button"
          onClick={() => onJumpTab('system')}
          className={`${card} cursor-pointer text-left transition-colors hover:border-blue-300`}
        >
          <h3 className="flex items-center justify-between gap-2 text-xs font-semibold text-slate-600">
            <span>Ngân sách Gemini hôm nay</span>
            <Activity className="size-4 text-blue-800" aria-hidden="true" />
          </h3>
          <div className="mt-2 flex items-baseline justify-between gap-2">
            <p className="font-mono-num text-xl font-bold text-slate-900">
              {data.project_budget.used} / {data.project_budget.limit}
            </p>
            <span
              className={`text-[11px] font-semibold ${
                data.project_budget.limit === 0 || budgetPct >= 90 ? 'text-amber-800' : 'text-emerald-700'
              }`}
            >
              {budgetStatus}
            </span>
          </div>
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-200" aria-hidden="true">
            <div
              className={`h-full rounded-full ${
                data.project_budget.limit === 0 || budgetPct >= 90
                  ? 'bg-amber-500'
                  : budgetPct >= 70
                    ? 'bg-blue-600'
                    : 'bg-blue-800'
              }`}
              style={{ width: `${budgetPct}%` }}
            />
          </div>
          <p className="mt-1.5 text-xs text-slate-600">
            {data.ai_calls_today} lượt shop gọi AI hôm nay · Reset 00:00
          </p>
        </button>
      </div>

      {/* Infrastructure & Runtime Status Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs text-slate-600">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <strong className="inline-flex items-center gap-1.5 text-blue-800">
            <ShieldCheck size={16} aria-hidden="true" /> Trạng thái hạ tầng
          </strong>
          {[
            ['Gemini API', data.ai_configured],
            ['Google OAuth', data.google_oauth_configured],
            ['Email OTP', data.smtp_configured],
            ['Đăng ký mới', data.registration_open],
          ].map(([name, enabled]) => (
            <span key={String(name)} className="inline-flex items-center gap-1.5">
              <span
                className={`inline-block h-2 w-2 rounded-full ${enabled ? 'bg-emerald-500' : 'bg-amber-500'}`}
                aria-hidden="true"
              />
              <span>
                {name}: <strong className="text-slate-800">{enabled ? 'Bật' : 'Tắt'}</strong>
              </span>
            </span>
          ))}
        </div>
        {data.banner_enabled && (
          <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2.5 py-0.5 font-semibold text-blue-800">
            <Megaphone size={13} aria-hidden="true" /> Đang phát thông báo toàn hệ thống
          </span>
        )}
      </div>

      {/* 14-Day Executive BI Chart */}
      {data.daily_series.length > 0 && (
        <section className={card} aria-label="Biểu đồ tăng trưởng và doanh thu 14 ngày gần nhất">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
                <BarChart3 className="size-4 text-blue-800" aria-hidden="true" />
                <span>Biểu đồ Điều hành 14 ngày gần nhất (UTC+7)</span>
              </h2>
              <p className="mt-0.5 text-xs text-slate-600">
                14 ngày qua: <strong className="font-mono-num text-slate-900">{currency(totals14d.revenue)}</strong> doanh thu ·{' '}
                <strong className="font-mono-num text-slate-900">{totals14d.users}</strong> shop mới ·{' '}
                <strong className="font-mono-num text-slate-900">{totals14d.reports}</strong> báo cáo phân tích
              </p>
            </div>
            <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-1 text-xs font-semibold">
              <button
                type="button"
                aria-pressed={chartMode === 'activity'}
                onClick={() => setChartMode('activity')}
                className={`cursor-pointer rounded-md px-2.5 py-1.5 ${
                  chartMode === 'activity' ? 'bg-white text-blue-800 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Shop mới & Báo cáo
              </button>
              <button
                type="button"
                aria-pressed={chartMode === 'revenue'}
                onClick={() => setChartMode('revenue')}
                className={`cursor-pointer rounded-md px-2.5 py-1.5 ${
                  chartMode === 'revenue' ? 'bg-white text-blue-800 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Doanh thu (VNĐ)
              </button>
            </div>
          </div>

          <div className="mt-4 h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              {chartMode === 'revenue' ? (
                <BarChart data={data.daily_series} margin={{ top: 8, right: 12, left: 4, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#475569' }} />
                  <YAxis
                    tick={{ fontSize: 11, fill: '#475569' }}
                    tickFormatter={(v: number) => (v >= 1000 ? `${Math.round(v / 1000)}k` : String(v))}
                  />
                  <Tooltip
                    formatter={(value: number) => [currency(value), 'Doanh thu đã duyệt']}
                    labelFormatter={(label) => `Ngày ${String(label)}`}
                  />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Bar
                    dataKey="revenue_vnd"
                    name="Doanh thu đối soát (VNĐ)"
                    fill="#1E40AF"
                    radius={[4, 4, 0, 0]}
                  />
                </BarChart>
              ) : (
                <BarChart data={data.daily_series} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#475569' }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#475569' }} />
                  <Tooltip labelFormatter={(label) => `Ngày ${String(label)}`} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Bar dataKey="new_reports" name="Báo cáo phân tích mới" fill="#1E40AF" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="new_users" name="Shop đăng ký mới" fill="#D97706" radius={[4, 4, 0, 0]} />
                </BarChart>
              )}
            </ResponsiveContainer>
          </div>
        </section>
      )}
    </div>
  );
}

function ReconcileOrder({
  order,
  save,
  close,
}: {
  order: BillingOrderItem;
  save: SaveAction;
  close: () => void;
}) {
  const { confirm } = useUiFeedback();
  const [action, setAction] = useState<'approve' | 'reject'>('approve');
  const [reference, setReference] = useState('');
  const [amount, setAmount] = useState(String(order.amount_vnd));
  const [note, setNote] = useState('');
  const mismatch = !!amount && Number(amount) !== order.amount_vnd;
  const isCreditPack = order.target_plan === 'credit_pack';
  const summaryLabel = orderSummaryLabel(order);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (action === 'approve') {
      if (mismatch || !amount || !reference.trim()) return;
      const accepted = await confirm({
        tone: 'success',
        title: `Duyệt & ${isCreditPack ? 'Cộng lượt lẻ' : 'Kích hoạt'} đơn ${order.order_code}`,
        description:
          'Hãy chắc chắn số tiền đã thực sự ghi có trên sao kê ngân hàng của bạn trước khi xác nhận.',
        details: [
          { label: 'Tài khoản shop', value: order.user_email },
          { label: isCreditPack ? 'Gói mua lẻ' : 'Gói nâng cấp', value: summaryLabel },
          { label: 'Mã giao dịch sao kê', value: reference.trim(), mono: true },
          {
            label: 'Số tiền thực nhận',
            value: currency(Number(amount)),
            mono: true,
            highlight: true,
          },
        ],
        confirmLabel: isCreditPack
          ? 'Xác nhận tiền về & Cộng lượt lẻ'
          : 'Xác nhận tiền về & Kích hoạt gói',
        cancelLabel: 'Kiểm tra lại',
      });
      if (!accepted) return;
      void save(
        () =>
          adminProcessOrder(order.order_code, {
            action: 'approve',
            confirmed_amount_vnd: Number(amount),
            transaction_ref: reference.trim(),
          }),
        isCreditPack
          ? `Đã đối soát và cộng lượt mua lẻ cho đơn ${order.order_code}.`
          : `Đã đối soát và kích hoạt đơn ${order.order_code}.`,
      );
    } else {
      if (!note.trim()) return;
      const accepted = await confirm({
        tone: 'danger',
        title: `Từ chối đơn ${order.order_code}`,
        description:
          'Shop sẽ nhìn thấy lý do từ chối trong lịch sử đơn. Nếu đơn có áp dụng voucher giảm giá, lượt mã sẽ được hoàn lại tự động.',
        details: [
          { label: 'Tài khoản shop', value: order.user_email },
          { label: 'Lý do từ chối', value: note.trim() },
        ],
        confirmLabel: 'Xác nhận từ chối đơn',
        cancelLabel: 'Quay lại',
      });
      if (!accepted) return;
      void save(
        () => adminProcessOrder(order.order_code, { action: 'reject', note: note.trim() }),
        `Đã từ chối đơn ${order.order_code}.`,
      );
    }
  }

  return (
    <form onSubmit={submit} className="mt-3 space-y-3 rounded-xl border border-blue-200 bg-blue-50/60 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="break-all text-sm font-bold text-blue-950">
          {order.order_code} · {order.user_email}
        </h3>
        <button type="button" onClick={close} className={secondary}>
          <X size={14} aria-hidden="true" /> Đóng
        </button>
      </div>
      <p className="text-sm font-semibold">
        {summaryLabel} · {currency(order.amount_vnd)}
        {order.promo_code ? ` (đã áp mã ${order.promo_code}, giảm ${currency(order.discount_vnd ?? 0)})` : ''}
      </p>
      <p className="break-words text-xs text-slate-600">
        Tài khoản nhận tiền · {order.bank_id} · {order.account_no} · {order.account_name}
      </p>
      <label className="block max-w-sm text-xs font-semibold text-slate-700">
        Quyết định
        <select
          className={input}
          value={action}
          onChange={(e) => setAction(e.target.value === 'reject' ? 'reject' : 'approve')}
        >
          <option value="approve">Xác nhận tiền đã vào tài khoản</option>
          <option value="reject">Từ chối / Hủy đơn</option>
        </select>
      </label>
      {action === 'approve' ? (
        <>
          <p className="text-xs leading-5 text-slate-700">
            Kiểm tra giao dịch ghi có trên sao kê ngân hàng. Đối chiếu đúng người nhận, mã đơn, số tiền và mã giao dịch trước khi duyệt.
          </p>
          <div className="grid gap-3 text-xs font-semibold sm:grid-cols-2">
            <label>
              Mã giao dịch ngân hàng (duy nhất)
              <input
                type="text"
                required
                minLength={4}
                maxLength={100}
                autoComplete="off"
                value={reference}
                onChange={(e) => setReference(e.target.value.trim().toUpperCase())}
                className={input}
                placeholder="VD: FT26353190812"
              />
            </label>
            <label>
              Số tiền thực nhận (đồng)
              <input
                type="number"
                min={1}
                step={1}
                required
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className={input}
              />
            </label>
          </div>
          {mismatch && (
            <p role="alert" className="text-xs text-red-800">
              Số tiền không khớp với đơn ({currency(order.amount_vnd)}).
            </p>
          )}
          {reference && !/^[A-Z0-9_./-]{4,100}$/.test(reference) && (
            <p className="text-xs text-red-800">
              Mã phải gồm 4–100 ký tự chữ, số hoặc dấu chấm, gạch ngang, gạch dưới, gạch chéo.
            </p>
          )}
        </>
      ) : (
        <label className="block text-xs font-semibold text-slate-700">
          Lý do từ chối hiển thị cho shop (nếu đơn có dùng mã giảm giá, lượt mã sẽ được hoàn lại)
          <textarea
            className={input}
            required
            maxLength={300}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="VD: Đã hủy đơn theo yêu cầu của shop"
          />
        </label>
      )}
      <button
        type="submit"
        className={primary}
        disabled={
          action === 'approve'
            ? mismatch || !amount || !/^[A-Z0-9_./-]{4,100}$/.test(reference)
            : !note.trim()
        }
      >
        {action === 'approve'
          ? isCreditPack
            ? 'Duyệt và cộng lượt lẻ'
            : 'Duyệt và kích hoạt gói'
          : 'Xác nhận từ chối'}
      </button>
    </form>
  );
}

function OrdersPanel({
  orders,
  filter,
  changeFilter,
  save,
}: {
  orders: BillingOrderItem[];
  filter: string;
  changeFilter: (value: string) => void;
  save: SaveAction;
}) {
  const { toast } = useUiFeedback();
  const [selected, setSelected] = useState<BillingOrderItem | null>(null);
  return (
    <section className={card}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-bold text-slate-900">Đối soát đơn thanh toán</h2>
          <p className="mt-0.5 text-xs text-slate-600">
            Hiển thị {orders.length} đơn · Mỗi mã giao dịch sao kê chỉ kích hoạt được duy nhất 1 đơn.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Lọc đơn theo trạng thái"
            value={filter}
            onChange={(e) => changeFilter(e.target.value)}
            className="cursor-pointer rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold sm:text-sm"
          >
            <option value="">Tất cả trạng thái</option>
            <option value="pending">Chờ đối soát</option>
            <option value="approved">Đã kích hoạt</option>
            <option value="rejected">Từ chối</option>
          </select>
          <button
            type="button"
            disabled={orders.length === 0}
            onClick={() => {
              downloadAdminOrdersCsv(orders);
              toast.success('Đã xuất tệp sao kê đơn hàng (.CSV)', `${orders.length} đơn đã tải xuống máy.`);
            }}
            className={secondary}
          >
            <Download size={14} aria-hidden="true" /> Xuất sao kê (.CSV)
          </button>
        </div>
      </div>

      {selected && (
        <ReconcileOrder
          key={selected.order_code}
          order={selected}
          save={save}
          close={() => setSelected(null)}
        />
      )}

      {orders.length === 0 && (
        <p className="mt-4 rounded-lg bg-slate-50 p-6 text-center text-sm text-slate-600">
          Không có đơn thanh toán nào khớp bộ lọc.
        </p>
      )}

      <ul className="mt-3 divide-y divide-slate-100">
        {orders.map((o) => (
          <li key={o.order_code} className="flex flex-wrap items-center gap-3 py-3 text-sm">
            <div className="min-w-48 flex-1">
              <p className="break-all font-semibold text-slate-900">{o.user_email}</p>
              <p className="font-mono-num text-xs text-slate-600">
                {o.order_code} · {localTime(o.created_at)}
                {o.transaction_ref ? ` · Mã GD: ${o.transaction_ref}` : ''}
              </p>
            </div>
            <div className="text-xs sm:text-sm">
              <span className="font-medium">{orderSummaryLabel(o)}</span>
              {o.promo_code && (
                <span className="ml-2 rounded bg-emerald-50 px-1.5 py-0.5 text-[11px] font-semibold text-emerald-800">
                  {o.promo_code}
                </span>
              )}
            </div>
            <strong className="font-mono-num text-slate-900">{currency(o.amount_vnd)}</strong>
            <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${orderState[o.status].style}`}>
              {orderState[o.status].label}
            </span>
            {o.status === 'pending' && (
              <button
                type="button"
                className={primary}
                onClick={() => {
                  setSelected(o);
                  window.scrollTo(0, 0);
                }}
              >
                Đối soát ngay
              </button>
            )}
            {o.note && <p className="w-full break-words text-xs text-slate-600">Ghi chú: {o.note}</p>}
          </li>
        ))}
      </ul>
    </section>
  );
}

function ShopDetailPanel({
  userId,
  userEmail,
  onClose,
  onMutated,
}: {
  userId: string;
  userEmail: string;
  onClose: () => void;
  onMutated: () => void;
}) {
  const { confirm, toast } = useUiFeedback();
  const [detail, setDetail] = useState<AdminUserDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');
  const [deletingId, setDeletingId] = useState('');

  const load = async () => {
    setLoading(true);
    setErr('');
    try {
      setDetail(await fetchAdminUserDetail(userId));
    } catch (e) {
      setErr(errorText(e));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let active = true;
    setLoading(true);
    setErr('');
    fetchAdminUserDetail(userId)
      .then((res) => {
        if (active) setDetail(res);
      })
      .catch((e) => {
        if (active) setErr(errorText(e));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [userId]);

  const handleDeleteReport = async (sessionId: string, title: string) => {
    const accepted = await confirm({
      tone: 'danger',
      title: 'Xóa báo cáo của shop',
      description: `Xóa vĩnh viễn báo cáo "${title || sessionId.slice(0, 8)}" khỏi kho dữ liệu của ${userEmail}?`,
      confirmLabel: 'Xóa báo cáo',
      cancelLabel: 'Hủy',
    });
    if (!accepted) return;
    setDeletingId(sessionId);
    try {
      await adminDeleteUserReport(userId, sessionId);
      toast.success('Đã xóa báo cáo của shop', title || sessionId.slice(0, 8));
      await load();
      onMutated();
    } catch (e) {
      toast.error('Không thể xóa báo cáo', errorText(e));
    } finally {
      setDeletingId('');
    }
  };

  return (
    <div className="mt-3 w-full space-y-4 rounded-xl border border-blue-200 bg-slate-50/90 p-4 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2.5">
        <div>
          <h4 className="text-sm font-bold text-slate-900">Hồ sơ chi tiết: {userEmail}</h4>
          <p className="font-mono-num text-[11px] text-slate-500">ID: {userId}</p>
        </div>
        <button type="button" onClick={onClose} className={secondary}>
          <X size={14} aria-hidden="true" /> Đóng hồ sơ
        </button>
      </div>

      {loading && <p className="text-slate-600">Đang tải hồ sơ, báo cáo và đơn hàng của shop…</p>}
      {err && <p className="font-medium text-red-700">{err}</p>}

      {detail && !loading && (
        <div className="grid gap-4 lg:grid-cols-2">
          {/* Shop Reports */}
          <div className="rounded-lg border border-slate-200 bg-white p-3">
            <div className="mb-2 flex items-center justify-between">
              <strong className="text-slate-900">
                Báo cáo đã quét ({detail.reports.length})
              </strong>
              <span className="text-[11px] text-slate-500">Tối đa 50 báo cáo gần nhất</span>
            </div>
            {detail.reports.length === 0 ? (
              <p className="rounded bg-slate-50 p-3 text-center text-slate-500">
                Shop chưa có báo cáo phân tích nào.
              </p>
            ) : (
              <ul className="max-h-64 divide-y divide-slate-100 overflow-y-auto pr-1">
                {detail.reports.map((rep) => (
                  <li key={rep.session_id} className="flex items-start justify-between gap-2 py-2">
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-semibold text-slate-900" title={rep.product_title}>
                        {rep.product_title || 'Báo cáo không tiêu đề'}
                      </p>
                      <p className="font-mono-num text-[11px] text-slate-500">
                        {localTime(rep.created_at)} · {rep.valid_reviews}/{rep.total_reviews} mẫu · Tiêu cực{' '}
                        <span className={rep.negative_pct >= 20 ? 'font-bold text-red-700' : ''}>
                          {rep.negative_pct.toFixed(1)}%
                        </span>
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={deletingId === rep.session_id}
                      onClick={() => handleDeleteReport(rep.session_id, rep.product_title)}
                      title="Xóa báo cáo này"
                      aria-label={`Xóa báo cáo ${rep.product_title || rep.session_id.slice(0, 8)}`}
                      className="cursor-pointer rounded p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-700 disabled:opacity-50"
                    >
                      <Trash2 size={14} aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Shop Orders */}
          <div className="rounded-lg border border-slate-200 bg-white p-3">
            <div className="mb-2 flex items-center justify-between">
              <strong className="text-slate-900">
                Lịch sử đơn nâng cấp ({detail.orders.length})
              </strong>
              <span className="text-[11px] text-slate-500">
                {detail.user.has_google ? 'Đăng nhập Google' : 'Email & Mật khẩu'} ·{' '}
                {detail.user.active_sessions ?? 0} phiên online
              </span>
            </div>
            {detail.orders.length === 0 ? (
              <p className="rounded bg-slate-50 p-3 text-center text-slate-500">
                Shop chưa tạo đơn thanh toán nào.
              </p>
            ) : (
              <ul className="max-h-64 divide-y divide-slate-100 overflow-y-auto pr-1">
                {detail.orders.map((ord) => (
                  <li key={ord.order_code} className="flex flex-wrap items-center justify-between gap-2 py-2">
                    <div className="min-w-0">
                      <p className="font-mono-num font-semibold text-slate-900">
                        {ord.order_code} · {orderSummaryLabel(ord)}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {localTime(ord.created_at)}
                        {ord.transaction_ref ? ` · Mã GD: ${ord.transaction_ref}` : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <strong className="font-mono-num text-slate-900">{currency(ord.amount_vnd)}</strong>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${orderState[ord.status].style}`}
                      >
                        {orderState[ord.status].label}
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function ShopActions({
  user,
  save,
  onMutated,
}: {
  user: AdminUserItem;
  save: SaveAction;
  onMutated: () => void;
}) {
  const { confirm, toast } = useUiFeedback();
  const [mode, setMode] = useState<'none' | 'detail' | 'plan' | 'credits' | 'note' | 'password'>('none');
  const [plan, setPlan] = useState<PlanId>(user.plan);
  const [days, setDays] = useState('30');
  const [creditsAmount, setCreditsAmount] = useState('30');
  const [creditDays, setCreditDays] = useState('180');
  const [note, setNote] = useState(user.admin_note ?? '');
  const [newPassword, setNewPassword] = useState('');

  async function grantCredits(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const qty = Number(creditsAmount);
    const validDays = Number(creditDays) || 180;
    if (!Number.isInteger(qty) || qty < 1 || qty > 10000) return;
    const accepted = await confirm({
      tone: 'primary',
      title: `Cộng ${qty} lượt mua lẻ cho ${user.email}`,
      description:
        'Lượt mua lẻ được cộng trực tiếp vào ví lượt của shop (dùng sau khi hết lượt ngày). Thao tác này không cộng vào doanh thu tiền mặt.',
      details: [
        { label: 'Tài khoản shop', value: user.email },
        { label: 'Số lượt hiện có', value: `${user.credit_balance ?? 0} lượt`, mono: true },
        { label: 'Số lượt cộng thêm', value: `+${qty} lượt (HSD ${validDays} ngày)`, mono: true, highlight: true },
      ],
      confirmLabel: 'Xác nhận cộng lượt',
      cancelLabel: 'Hủy',
    });
    if (!accepted) return;
    void save(
      async () => {
        await adminUpdateUser(user.id, { add_credits: qty, credit_days: validDays });
        setMode('none');
      },
      `Đã cộng +${qty} lượt mua lẻ (HSD ${validDays} ngày) cho ${user.email}.`,
    );
  }

  async function changePlan(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const label = planName[plan] + (plan === 'free' ? '' : ` (${days} ngày)`);
    const accepted = await confirm({
      tone: 'warning',
      title: `Cấp gói trực tiếp cho ${user.email}`,
      description:
        'Gói và thời hạn cũ của shop sẽ được thay thế ngay bằng gói mới. Thao tác này không cộng vào doanh thu tiền mặt.',
      details: [
        { label: 'Gói hiện tại', value: planName[user.plan] },
        { label: 'Gói mới áp dụng', value: label, highlight: true },
      ],
      confirmLabel: 'Xác nhận cấp gói',
      cancelLabel: 'Hủy bỏ',
    });
    if (!accepted) return;
    void save(
      () => adminUpdateUser(user.id, { plan, duration_days: plan === 'free' ? 30 : Number(days) }),
      `Đã cấp gói ${label} cho ${user.email}.`,
    );
  }

  function saveNote(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void save(
      () => adminUpdateUser(user.id, { admin_note: note.trim() }),
      `Đã lưu ghi chú CSKH cho ${user.email}.`,
    );
  }

  async function submitResetPassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (newPassword.length < 12) return;
    const accepted = await confirm({
      tone: 'warning',
      title: `Đặt lại mật khẩu cho ${user.email}`,
      description:
        'Mật khẩu mới sẽ có hiệu lực ngay lập tức và toàn bộ phiên đăng nhập cũ (Web + Chrome Extension) sẽ bị ngắt.',
      details: [
        { label: 'Tài khoản shop', value: user.email },
        { label: 'Độ dài mật khẩu mới', value: `${newPassword.length} ký tự`, mono: true },
      ],
      confirmLabel: 'Cập nhật mật khẩu mới',
      cancelLabel: 'Hủy',
    });
    if (!accepted) return;
    const pw = newPassword;
    void save(async () => {
      await adminResetUserPassword(user.id, pw);
      setNewPassword('');
      setMode('none');
    }, `Đã đặt lại mật khẩu và ngắt phiên cũ của ${user.email}.`);
  }

  return (
    <>
      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          className={mode === 'detail' ? primary : secondary}
          onClick={() => setMode(mode === 'detail' ? 'none' : 'detail')}
        >
          <Eye size={14} aria-hidden="true" /> Hồ sơ
        </button>
        <button
          type="button"
          className={mode === 'plan' ? primary : secondary}
          onClick={() => setMode(mode === 'plan' ? 'none' : 'plan')}
        >
          {mode === 'plan' ? 'Đóng' : 'Cấp gói VIP'}
        </button>
        <button
          type="button"
          className={mode === 'credits' ? primary : secondary}
          onClick={() => setMode(mode === 'credits' ? 'none' : 'credits')}
        >
          <Coins size={14} aria-hidden="true" />
          {mode === 'credits' ? 'Đóng' : 'Cộng lượt lẻ'}
        </button>
        <button
          type="button"
          className={mode === 'password' ? primary : secondary}
          onClick={() => setMode(mode === 'password' ? 'none' : 'password')}
        >
          <KeyRound size={14} aria-hidden="true" /> Đổi MK
        </button>
        <button
          type="button"
          className={mode === 'note' ? primary : secondary}
          onClick={() => setMode(mode === 'note' ? 'none' : 'note')}
        >
          <FileText size={14} aria-hidden="true" /> Ghi chú
        </button>
        <button
          type="button"
          className={secondary}
          onClick={async () => {
            const accepted = await confirm({
              tone: 'primary',
              title: 'Hồi lại toàn bộ lượt AI hôm nay',
              description: `Đặt lại bộ đếm lượt phân tích và công cụ hôm nay về 0 cho ${user.email}?`,
              details: [
                { label: 'Tài khoản shop', value: user.email },
                {
                  label: 'Đã dùng hôm nay',
                  value: `${user.analysis_used_today} báo cáo · ${user.tools_used_today} công cụ`,
                },
              ],
              confirmLabel: 'Hồi lượt ngay',
              cancelLabel: 'Hủy',
            });
            if (accepted) {
              void save(
                () => adminUpdateUser(user.id, { reset_daily_quota: true }),
                `Đã cấp lại đầy đủ lượt ngày cho ${user.email}.`,
              );
            }
          }}
        >
          <RotateCcw size={14} aria-hidden="true" /> Hồi lượt
        </button>
        <button
          type="button"
          className={secondary}
          title="Đăng xuất tài khoản khỏi mọi trình duyệt & Extension mà không khóa tài khoản"
          onClick={async () => {
            const accepted = await confirm({
              tone: 'warning',
              title: 'Đăng xuất ép buộc khỏi mọi thiết bị',
              description: `Ngắt toàn bộ phiên đang đăng nhập (Web + Chrome Extension) của ${user.email}? Tài khoản vẫn hoạt động bình thường khi đăng nhập lại.`,
              details: [
                { label: 'Tài khoản shop', value: user.email },
                { label: 'Phiên đang online', value: String(user.active_sessions ?? 0), mono: true },
              ],
              confirmLabel: 'Ngắt mọi phiên ngay',
              cancelLabel: 'Hủy',
            });
            if (accepted) {
              void save(async () => {
                const res = await adminRevokeUserSessions(user.id);
                return res;
              }, `Đã đăng xuất từ xa toàn bộ thiết bị của ${user.email}.`);
            }
          }}
        >
          <LogOut size={14} aria-hidden="true" /> Ngắt phiên
        </button>
        <button
          type="button"
          className={secondary}
          onClick={async () => {
            const locking = user.is_active;
            const accepted = await confirm({
              tone: locking ? 'danger' : 'success',
              title: locking ? 'Khóa tài khoản & Thu hồi phiên' : 'Mở khóa tài khoản shop',
              description: locking
                ? `Khóa ngay tài khoản ${user.email}? Toàn bộ phiên đăng nhập trên Web và Chrome Extension của shop sẽ bị ngắt tức thì.`
                : `Cho phép ${user.email} đăng nhập và sử dụng hệ thống trở lại?`,
              details: [
                { label: 'Tài khoản shop', value: user.email },
                { label: 'Gói hiện tại', value: planName[user.plan] },
              ],
              confirmLabel: locking ? 'Khóa tài khoản ngay' : 'Mở khóa tài khoản',
              cancelLabel: 'Hủy',
            });
            if (accepted) {
              void save(
                () => adminUpdateUser(user.id, { is_active: !user.is_active }),
                `${locking ? 'Đã khóa' : 'Đã mở khóa'} tài khoản ${user.email}.`,
              );
            }
          }}
        >
          {user.is_active ? (
            <Lock size={14} className="text-red-700" aria-hidden="true" />
          ) : (
            <Unlock size={14} aria-hidden="true" />
          )}
          {user.is_active ? 'Khóa' : 'Mở khóa'}
        </button>
        <button
          type="button"
          className="inline-flex min-h-9 cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700 transition-colors hover:bg-red-100"
          onClick={async () => {
            const accepted = await confirm({
              tone: 'danger',
              title: `Xóa vĩnh viễn tài khoản ${user.email}`,
              description:
                'Thao tác này không thể hoàn tác. Toàn bộ báo cáo đã lưu, cài đặt cảnh báo và phiên đăng nhập của shop sẽ bị xóa sạch. (Hệ thống tự chặn xóa nếu shop đã có đơn thanh toán đã duyệt để bảo toàn sổ kế toán.)',
              details: [
                { label: 'Email bị xóa', value: user.email, highlight: true },
                { label: 'Số báo cáo sẽ xóa', value: String(user.report_count), mono: true },
              ],
              confirmLabel: 'Xóa vĩnh viễn tài khoản',
              cancelLabel: 'Hủy bỏ',
            });
            if (accepted) {
              void save(
                () => adminDeleteUser(user.id),
                `Đã xóa vĩnh viễn tài khoản ${user.email} và toàn bộ dữ liệu liên quan.`,
              );
            }
          }}
        >
          <Trash2 size={14} aria-hidden="true" /> Xóa
        </button>
      </div>

      {mode === 'detail' && (
        <ShopDetailPanel
          userId={user.id}
          userEmail={user.email}
          onClose={() => setMode('none')}
          onMutated={onMutated}
        />
      )}

      {mode === 'plan' && (
        <form
          onSubmit={changePlan}
          className="flex w-full flex-wrap items-end gap-3 rounded-lg bg-blue-50 p-3 text-xs"
        >
          <label className="font-semibold text-slate-700">
            Gói thay thế
            <select value={plan} className={input} onChange={(e) => setPlan(e.target.value as PlanId)}>
              <option value="free">Miễn phí</option>
              <option value="pro">Pro</option>
              <option value="business">Business</option>
            </select>
          </label>
          {plan !== 'free' && (
            <label className="font-semibold text-slate-700">
              Số ngày từ hôm nay
              <input
                type="number"
                min={1}
                max={3650}
                required
                value={days}
                onChange={(e) => setDays(e.target.value)}
                className={input}
              />
            </label>
          )}
          <div className="flex gap-1.5">
            {plan !== 'free' &&
              [7, 14, 30, 90].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setDays(String(preset))}
                  className={secondary}
                >
                  {preset} ngày
                </button>
              ))}
          </div>
          <button className={primary} type="submit">
            Xác nhận cấp gói
          </button>
          <p className="w-full text-xs leading-5 text-slate-700">
            Cấp trực tiếp dùng cho quà tặng/hỗ trợ và không cộng vào doanh thu tiền mặt. Với đơn đã chuyển khoản, hãy dùng tab Đối soát đơn.
          </p>
        </form>
      )}

      {mode === 'credits' && (
        <form
          onSubmit={grantCredits}
          className="flex w-full flex-wrap items-end gap-3 rounded-lg border border-amber-200 bg-amber-50/70 p-3 text-xs"
        >
          <label className="font-semibold text-slate-800">
            Số lượt cộng thêm
            <input
              type="number"
              min={1}
              max={10000}
              required
              value={creditsAmount}
              onChange={(e) => setCreditsAmount(e.target.value)}
              className={`${input} font-mono-num`}
            />
          </label>
          <label className="font-semibold text-slate-800">
            Hạn sử dụng (ngày)
            <input
              type="number"
              min={1}
              max={3650}
              required
              value={creditDays}
              onChange={(e) => setCreditDays(e.target.value)}
              className={`${input} font-mono-num`}
            />
          </label>
          <div className="flex flex-wrap gap-1.5">
            {[10, 30, 50, 100].map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => setCreditsAmount(String(preset))}
                className={secondary}
              >
                +{preset} lượt
              </button>
            ))}
          </div>
          <button className={primary} type="submit">
            <Coins size={14} aria-hidden="true" /> Xác nhận cộng lượt
          </button>
          <p className="w-full text-xs leading-5 text-slate-700">
            Cộng trực tiếp cho mục đích CSKH / quà tặng. Nếu shop đã chuyển khoản mua Gói Lẻ 99k, hãy duyệt đơn ở tab Đối soát đơn để ghi nhận doanh thu.
          </p>
        </form>
      )}

      {mode === 'password' && (
        <form
          onSubmit={submitResetPassword}
          className="flex w-full flex-wrap items-end gap-2 rounded-lg border border-amber-200 bg-amber-50/70 p-3 text-xs"
        >
          <label className="min-w-60 flex-1 font-semibold text-slate-800">
            Mật khẩu mới cho {user.email} (12–128 ký tự)
            <input
              type="text"
              required
              minLength={12}
              maxLength={128}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="Nhập mật khẩu mới hoặc bấm Tự sinh"
              className={`${input} font-mono-num`}
            />
          </label>
          <button
            type="button"
            className={secondary}
            onClick={() => setNewPassword(generateStrongPassword(14))}
          >
            <Sparkles size={14} aria-hidden="true" /> Tự sinh MK mạnh
          </button>
          {newPassword && (
            <button
              type="button"
              className={secondary}
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(
                    `Email: ${user.email}\nMật khẩu mới: ${newPassword}`,
                  );
                  toast.success('Đã sao chép thông tin đăng nhập mới');
                } catch {
                  toast.warning('Không thể tự động sao chép', newPassword);
                }
              }}
            >
              <Copy size={14} aria-hidden="true" /> Sao chép
            </button>
          )}
          <button type="submit" disabled={newPassword.length < 12} className={primary}>
            <KeyRound size={14} aria-hidden="true" /> Lưu mật khẩu mới
          </button>
        </form>
      )}

      {mode === 'note' && (
        <form
          onSubmit={saveNote}
          className="flex w-full flex-wrap items-end gap-2 rounded-lg bg-slate-50 p-3 text-xs"
        >
          <label className="min-w-60 flex-1 font-semibold text-slate-700">
            Ghi chú nội bộ CSKH (chỉ Admin thấy, không hiển thị cho shop)
            <input
              type="text"
              maxLength={300}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="VD: Chủ shop ngành thời trang từ Facebook, đã hẹn gia hạn cuối tháng"
              className={input}
            />
          </label>
          <button type="submit" className={primary}>
            <Save size={14} aria-hidden="true" /> Lưu ghi chú
          </button>
        </form>
      )}
    </>
  );
}

function ShopListPanel({
  users,
  query,
  planFilter,
  sortBy,
  onSearch,
  onPlanFilter,
  onSortBy,
  save,
  onRefresh,
}: {
  users: AdminUserItem[];
  query: string;
  planFilter: PlanFilter;
  sortBy: UserSort;
  onSearch: (value: string) => void;
  onPlanFilter: (value: PlanFilter) => void;
  onSortBy: (value: UserSort) => void;
  save: SaveAction;
  onRefresh: () => void;
}) {
  const { toast } = useUiFeedback();
  const [text, setText] = useState(query);
  const [showCreate, setShowCreate] = useState(false);
  const [newEmail, setNewEmail] = useState('');
  const [newPass, setNewPass] = useState(() => generateStrongPassword(14));
  const [newPlan, setNewPlan] = useState<PlanId>('free');
  const [newDays, setNewDays] = useState('30');
  const [newNote, setNewNote] = useState('');

  async function handleCreateShop(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const emailClean = newEmail.trim();
    if (!emailClean || newPass.length < 12) return;
    await save(async () => {
      await adminCreateUser({
        email: emailClean,
        password: newPass,
        plan: newPlan,
        duration_days: newPlan === 'free' ? 30 : Number(newDays) || 30,
        admin_note: newNote.trim(),
      });
      setNewEmail('');
      setNewNote('');
      setNewPass(generateStrongPassword(14));
      setShowCreate(false);
    }, `Đã tạo tài khoản shop ${emailClean} (${planName[newPlan]}).`);
  }

  return (
    <section className={card}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-bold text-slate-900">Quản lý Tài khoản & Toàn bộ Shop đăng ký</h2>
          <p className="mt-0.5 text-xs text-slate-600">
            Đang hiển thị {users.length} tài khoản · Tạo mới, xem hồ sơ báo cáo, cấp gói VIP, đặt lại mật khẩu, đá phiên hoặc xóa tài khoản.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowCreate((v) => !v)}
            className={primary}
          >
            <UserPlus size={14} aria-hidden="true" />
            <span>{showCreate ? 'Đóng form tạo shop' : 'Tạo tài khoản shop'}</span>
          </button>
          <button
            type="button"
            disabled={users.length === 0}
            onClick={() => {
              downloadAdminUsersCsv(users);
              toast.success('Đã xuất danh sách Shop (.CSV)', `${users.length} tài khoản đã tải xuống máy.`);
            }}
            className={secondary}
          >
            <Download size={14} aria-hidden="true" /> Xuất danh sách (.CSV)
          </button>
        </div>
      </div>

      {showCreate && (
        <form
          onSubmit={handleCreateShop}
          className="mt-4 space-y-3 rounded-xl border border-blue-200 bg-blue-50/50 p-4 text-xs"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-blue-950">Tạo tài khoản Shop trực tiếp (bỏ qua OTP)</h3>
            <button
              type="button"
              onClick={async () => {
                if (!newEmail.trim() || !newPass) return;
                try {
                  await navigator.clipboard.writeText(
                    `Tài khoản ReviewPulse VN\nEmail: ${newEmail.trim()}\nMật khẩu: ${newPass}\nGói: ${planName[newPlan]}`,
                  );
                  toast.success('Đã sao chép thông tin bàn giao cho shop');
                } catch {
                  toast.warning('Không thể tự động sao chép', newPass);
                }
              }}
              className={secondary}
            >
              <Copy size={13} aria-hidden="true" /> Chép Email + MK để gửi khách
            </button>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <label className="font-semibold text-slate-700">
              Email tài khoản shop
              <input
                type="email"
                required
                value={newEmail}
                onChange={(e) => setNewEmail(e.target.value)}
                placeholder="shop.khachhang@gmail.com"
                className={input}
              />
            </label>
            <label className="font-semibold text-slate-700">
              Mật khẩu (12–128 ký tự)
              <div className="mt-1 flex gap-1.5">
                <input
                  type="text"
                  required
                  minLength={12}
                  maxLength={128}
                  value={newPass}
                  onChange={(e) => setNewPass(e.target.value)}
                  className="font-mono-num block w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm text-slate-900"
                />
                <button
                  type="button"
                  onClick={() => setNewPass(generateStrongPassword(14))}
                  title="Tạo mật khẩu ngẫu nhiên mới"
                  className={secondary}
                >
                  <Sparkles size={14} aria-hidden="true" />
                </button>
              </div>
            </label>
            <label className="font-semibold text-slate-700">
              Gói khởi tạo
              <select
                value={newPlan}
                onChange={(e) => setNewPlan(e.target.value as PlanId)}
                className={input}
              >
                <option value="free">Miễn phí</option>
                <option value="pro">Pro</option>
                <option value="business">Business</option>
              </select>
            </label>
            {newPlan !== 'free' ? (
              <label className="font-semibold text-slate-700">
                Thời hạn gói (ngày)
                <input
                  type="number"
                  min={1}
                  max={3650}
                  value={newDays}
                  onChange={(e) => setNewDays(e.target.value)}
                  className={input}
                />
              </label>
            ) : (
              <label className="font-semibold text-slate-700">
                Ghi chú CSKH (tùy chọn)
                <input
                  type="text"
                  maxLength={300}
                  value={newNote}
                  onChange={(e) => setNewNote(e.target.value)}
                  placeholder="VD: Shop bán gia dụng Shopee"
                  className={input}
                />
              </label>
            )}
          </div>
          {newPlan !== 'free' && (
            <label className="block font-semibold text-slate-700">
              Ghi chú CSKH (tùy chọn)
              <input
                type="text"
                maxLength={300}
                value={newNote}
                onChange={(e) => setNewNote(e.target.value)}
                placeholder="VD: Khách đối tác / Dùng thử Pro 14 ngày"
                className={input}
              />
            </label>
          )}
          <div className="flex flex-wrap items-center justify-end gap-2">
            <button type="button" onClick={() => setShowCreate(false)} className={secondary}>
              Hủy
            </button>
            <button type="submit" disabled={!newEmail.trim() || newPass.length < 12} className={primary}>
              <UserPlus size={14} aria-hidden="true" /> Tạo tài khoản ngay
            </button>
          </div>
        </form>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            onSearch(text.trim());
          }}
          className="flex min-w-60 flex-1 gap-2"
        >
          <input
            type="search"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Tìm theo địa chỉ email shop..."
            aria-label="Tìm theo email"
            className="min-w-0 flex-1 rounded-lg border border-slate-300 px-3 py-2 text-xs sm:text-sm"
          />
          <button type="submit" className={secondary}>
            <Search size={15} aria-hidden="true" /> Tìm
          </button>
        </form>

        <select
          aria-label="Lọc theo gói dịch vụ"
          value={planFilter}
          onChange={(e) => onPlanFilter(e.target.value as PlanFilter)}
          className="cursor-pointer rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold sm:text-sm"
        >
          <option value="">Tất cả gói</option>
          <option value="free">Đang dùng Free</option>
          <option value="pro">Đang dùng Pro</option>
          <option value="business">Đang dùng Business</option>
          <option value="locked">Tài khoản bị khóa</option>
        </select>

        <select
          aria-label="Sắp xếp danh sách shop"
          value={sortBy}
          onChange={(e) => onSortBy(e.target.value as UserSort)}
          className="cursor-pointer rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold sm:text-sm"
        >
          <option value="newest">Mới đăng ký nhất</option>
          <option value="usage">Dùng AI nhiều nhất hôm nay</option>
          <option value="reports">Nhiều báo cáo nhất</option>
        </select>
      </div>

      {users.length === 0 && (
        <p className="mt-4 rounded-lg bg-slate-50 p-6 text-center text-sm text-slate-600">
          Không có tài khoản nào khớp bộ lọc hiện tại.
        </p>
      )}

      <ul className="mt-3 divide-y divide-slate-100">
        {users.map((u) => (
          <li key={u.id} className="flex flex-wrap items-center gap-4 py-4 text-sm">
            <div className="min-w-56 flex-1">
              <p className="break-all font-semibold text-slate-900">{u.email}</p>
              <div className="my-1 flex flex-wrap items-center gap-2 text-xs font-semibold">
                <span
                  className={`rounded px-2 py-0.5 ${
                    u.role === 'admin'
                      ? 'bg-slate-900 text-white'
                      : u.plan === 'business'
                        ? 'bg-amber-100 text-amber-900'
                        : u.plan === 'pro'
                          ? 'bg-blue-100 text-blue-900'
                          : 'bg-slate-100 text-slate-700'
                  }`}
                >
                  {u.role === 'admin' ? 'Chủ hệ thống' : planName[u.plan]}
                </span>
                <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                  {u.has_google ? 'Google' : 'Email / MK'}
                </span>
                {(u.active_sessions ?? 0) > 0 && (
                  <span className="rounded bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-800">
                    {u.active_sessions} phiên online
                  </span>
                )}
                {!u.is_active && (
                  <span className="rounded bg-red-100 px-2 py-0.5 text-red-800">Đã khóa</span>
                )}
                {u.plan_expires_at > 0 && (
                  <span className="text-slate-600">Hết hạn: {localTime(u.plan_expires_at)}</span>
                )}
                {(u.credit_balance ?? 0) > 0 && (
                  <span className="inline-flex items-center gap-1 rounded bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-900">
                    <Coins size={12} aria-hidden="true" />
                    <span className="font-mono-num">{u.credit_balance}</span> lượt lẻ
                    {u.credit_expires_at ? ` · HSD ${localTime(u.credit_expires_at)}` : ''}
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-600">
                Đăng ký: {localTime(u.created_at)} ·{' '}
                <strong className="font-mono-num text-slate-800">{u.report_count}</strong> báo cáo · Hôm nay dùng{' '}
                <strong className="font-mono-num text-slate-800">{u.analysis_used_today}</strong> phân tích &{' '}
                <strong className="font-mono-num text-slate-800">{u.tools_used_today}</strong> công cụ
                {u.last_report_at ? ` · Quét gần nhất: ${localTime(u.last_report_at)}` : ''}
              </p>
              {u.admin_note && (
                <p className="mt-1 inline-block rounded-md bg-amber-50 px-2 py-1 text-xs text-amber-950">
                  <strong>Ghi chú CSKH:</strong> {u.admin_note}
                </p>
              )}
            </div>
            {u.role !== 'admin' && <ShopActions user={u} save={save} onMutated={onRefresh} />}
          </li>
        ))}
      </ul>
    </section>
  );
}

function PromosPanel({ promos, save }: { promos: PromoCodeItem[]; save: SaveAction }) {
  const { toast } = useUiFeedback();
  const [code, setCode] = useState('');
  const [kind, setKind] = useState<PromoKind>('gift_plan');
  const [targetPlan, setTargetPlan] = useState<PromoTarget>('pro');
  const [durationDays, setDurationDays] = useState('7');
  const [creditAmount, setCreditAmount] = useState('30');
  const [discountPct, setDiscountPct] = useState('20');
  const [maxUses, setMaxUses] = useState('50');
  const [validDays, setValidDays] = useState('30');
  const [description, setDescription] = useState('');
  const [copiedCode, setCopiedCode] = useState('');

  function generateRandomCode() {
    const prefix = kind === 'gift_credits' ? 'LUOT' : kind === 'gift_plan' ? 'VIP' : 'SALE';
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let suffix = '';
    for (let i = 0; i < 6; i++) {
      suffix += chars[Math.floor(Math.random() * chars.length)];
    }
    setCode(`${prefix}_${suffix}`);
  }

  function handleCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const cleaned = code.trim().toUpperCase();
    if (cleaned.length < 3) return;
    const finalPlan: PromoTarget =
      kind === 'gift_credits'
        ? 'credit_pack'
        : kind === 'gift_plan' && (targetPlan === 'any' || targetPlan === 'credit_pack')
          ? 'pro'
          : targetPlan;
    void save(
      async () => {
        await adminCreatePromo({
          code: cleaned,
          kind,
          target_plan: finalPlan,
          duration_days: Number(durationDays) || (kind === 'gift_credits' ? 180 : 7),
          credit_amount: kind === 'gift_credits' ? Number(creditAmount) || 30 : 0,
          discount_pct: kind === 'discount_pct' ? Number(discountPct) || 20 : 0,
          max_uses: Number(maxUses) || 50,
          valid_days: Number(validDays) || 0,
          description: description.trim(),
        });
        setCode('');
        setDescription('');
      },
      `Đã tạo mã ưu đãi ${cleaned} sẵn sàng gửi cho khách hàng.`,
    );
  }

  function promoTargetLabel(target: PromoTarget): string {
    if (target === 'credit_pack') return 'Gói Lẻ 30 lượt';
    if (target === 'any') return 'Mọi gói (Lẻ / Pro / Business)';
    return target.toUpperCase();
  }

  async function copyInviteMessage(p: PromoCodeItem) {
    const benefit =
      p.kind === 'gift_credits'
        ? `tặng ngay ${p.credit_amount ?? 30} lượt mua lẻ (HSD ${p.duration_days} ngày) miễn phí`
        : p.kind === 'gift_plan'
          ? `tặng ngay ${p.duration_days} ngày trải nghiệm gói ${p.target_plan.toUpperCase()} miễn phí`
          : `giảm ngay ${p.discount_pct}% khi thanh toán ${promoTargetLabel(p.target_plan)}`;
    const text = `Tặng shop mã ưu đãi ReviewPulse VN: ${p.code} (${benefit} - giới hạn ${p.max_uses} shop đầu tiên). Đăng nhập và nhập mã tại mục "Gói & thanh toán" để kích hoạt ngay!`;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedCode(p.code);
      toast.success(`Đã sao chép lời mời mã ${p.code}`, 'Bạn có thể dán gửi ngay vào Zalo hoặc Facebook.');
      setTimeout(() => setCopiedCode(''), 2000);
    } catch {
      toast.warning('Không thể tự động sao chép', text);
    }
  }

  return (
    <div className="space-y-4">
      <form onSubmit={handleCreate} className={`${card} space-y-4 text-xs sm:text-sm`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-bold text-slate-900">Tạo Giftcode tặng gói / tặng lượt lẻ hoặc Voucher giảm giá</h2>
            <p className="mt-0.5 text-xs text-slate-600">
              Dùng để phát mã tặng lượt mua lẻ (Credit Pack), tặng ngày Pro/Business hoặc voucher giảm % khi chuyển khoản VietQR. Mỗi shop chỉ dùng được 1 lần/mã.
            </p>
          </div>
          <button type="button" onClick={generateRandomCode} className={secondary}>
            <Sparkles size={14} aria-hidden="true" /> Sinh mã ngẫu nhiên
          </button>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="font-semibold text-slate-700">
            Mã ưu đãi (3–32 ký tự)
            <input
              type="text"
              required
              minLength={3}
              maxLength={32}
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, ''))}
              placeholder={kind === 'gift_credits' ? 'VD: TANG10LUOT' : 'VD: SHOPEE7'}
              className={`${input} font-mono-num uppercase`}
            />
          </label>

          <label className="font-semibold text-slate-700">
            Loại ưu đãi
            <select
              value={kind}
              onChange={(e) => {
                const next = e.target.value as PromoKind;
                setKind(next);
                if (next === 'gift_credits') {
                  setTargetPlan('credit_pack');
                  setDurationDays('180');
                } else if (next === 'gift_plan') {
                  if (targetPlan === 'any' || targetPlan === 'credit_pack') setTargetPlan('pro');
                  if (durationDays === '180') setDurationDays('7');
                }
              }}
              className={input}
            >
              <option value="gift_credits">Giftcode tặng lượt mua lẻ (Credit Pack)</option>
              <option value="gift_plan">Giftcode tặng ngày dùng gói Pro / Business</option>
              <option value="discount_pct">Voucher giảm giá % khi chuyển khoản</option>
            </select>
          </label>

          {kind === 'gift_credits' ? (
            <>
              <label className="font-semibold text-slate-700">
                Số lượt lẻ tặng thêm
                <input
                  type="number"
                  required
                  min={1}
                  max={1000}
                  value={creditAmount}
                  onChange={(e) => setCreditAmount(e.target.value)}
                  className={`${input} font-mono-num`}
                />
              </label>
              <label className="font-semibold text-slate-700">
                Hạn sử dụng lượt (ngày)
                <input
                  type="number"
                  required
                  min={1}
                  max={365}
                  value={durationDays}
                  onChange={(e) => setDurationDays(e.target.value)}
                  className={`${input} font-mono-num`}
                />
              </label>
            </>
          ) : (
            <>
              <label className="font-semibold text-slate-700">
                Áp dụng cho gói
                <select
                  value={targetPlan}
                  onChange={(e) => setTargetPlan(e.target.value as PromoTarget)}
                  className={input}
                >
                  <option value="pro">Gói Pro</option>
                  <option value="business">Gói Business</option>
                  {kind === 'discount_pct' && (
                    <>
                      <option value="credit_pack">Gói Lẻ 30 lượt</option>
                      <option value="any">Tất cả gói (Lẻ · Pro · Business)</option>
                    </>
                  )}
                </select>
              </label>

              {kind === 'gift_plan' ? (
                <label className="font-semibold text-slate-700">
                  Số ngày tặng miễn phí
                  <input
                    type="number"
                    required
                    min={1}
                    max={365}
                    value={durationDays}
                    onChange={(e) => setDurationDays(e.target.value)}
                    className={input}
                  />
                </label>
              ) : (
                <label className="font-semibold text-slate-700">
                  Mức giảm giá (5% – 90%)
                  <input
                    type="number"
                    required
                    min={5}
                    max={90}
                    value={discountPct}
                    onChange={(e) => setDiscountPct(e.target.value)}
                    className={input}
                  />
                </label>
              )}
            </>
          )}
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <label className="font-semibold text-slate-700">
            Giới hạn tổng số shop được dùng
            <input
              type="number"
              required
              min={1}
              max={100000}
              value={maxUses}
              onChange={(e) => setMaxUses(e.target.value)}
              className={input}
            />
          </label>

          <label className="font-semibold text-slate-700">
            Hiệu lực chương trình (ngày, 0 = vô thời hạn)
            <input
              type="number"
              required
              min={0}
              max={3650}
              value={validDays}
              onChange={(e) => setValidDays(e.target.value)}
              className={input}
            />
          </label>

          <label className="font-semibold text-slate-700">
            Ghi chú chiến dịch (tùy chọn)
            <input
              type="text"
              maxLength={160}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="VD: Quà tặng group Lập nghiệp Shopee"
              className={input}
            />
          </label>
        </div>

        <div className="flex justify-end">
          <button type="submit" disabled={code.trim().length < 3} className={primary}>
            <Tag size={14} aria-hidden="true" /> Phát hành mã ưu đãi
          </button>
        </div>
      </form>

      <section className={card}>
        <h2 className="font-bold text-slate-900">Danh sách Mã ưu đãi đã phát hành ({promos.length})</h2>
        {promos.length === 0 ? (
          <p className="mt-3 rounded-lg bg-slate-50 p-6 text-center text-sm text-slate-600">
            Chưa có mã ưu đãi nào. Hãy tạo một Giftcode 7 ngày gói Pro ở trên để mời những chủ shop đầu tiên!
          </p>
        ) : (
          <ul className="mt-3 divide-y divide-slate-100">
            {promos.map((p) => {
              const expired = p.expires_at > 0 && p.expires_at * 1000 <= Date.now();
              const exhausted = p.used_count >= p.max_uses;
              const live = p.is_active && !expired && !exhausted;
              return (
                <li key={p.code} className="flex flex-wrap items-center justify-between gap-4 py-3.5 text-sm">
                  <div className="min-w-56 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono-num text-base font-extrabold text-blue-900">{p.code}</span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                          live
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-slate-200 text-slate-700'
                        }`}
                      >
                        {live ? 'Đang hoạt động' : expired ? 'Hết hạn' : exhausted ? 'Hết lượt' : 'Đã tạm khóa'}
                      </span>
                      <span
                        className={`rounded px-2 py-0.5 text-xs font-semibold ${
                          p.kind === 'gift_credits'
                            ? 'bg-amber-50 text-amber-900'
                            : 'bg-blue-50 text-blue-800'
                        }`}
                      >
                        {p.kind === 'gift_credits'
                          ? `Tặng ${p.credit_amount ?? 30} lượt lẻ (HSD ${p.duration_days} ngày)`
                          : p.kind === 'gift_plan'
                            ? `Tặng ${p.duration_days} ngày ${p.target_plan.toUpperCase()}`
                            : `Giảm ${p.discount_pct}% (${promoTargetLabel(p.target_plan)})`}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-600">
                      Đã dùng: <strong className="font-mono-num text-slate-900">{p.used_count}/{p.max_uses}</strong> shop
                      {p.expires_at > 0 ? ` · Hạn dùng: ${localTime(p.expires_at)}` : ' · Không giới hạn ngày'}
                      {p.description ? ` · ${p.description}` : ''}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => copyInviteMessage(p)}
                      className={secondary}
                    >
                      <Copy size={14} aria-hidden="true" />
                      {copiedCode === p.code ? 'Đã chép lời mời!' : 'Chép lời mời khách'}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void save(
                          () => adminTogglePromo(p.code, !p.is_active),
                          `${p.is_active ? 'Đã tạm khóa' : 'Đã mở lại'} mã ${p.code}.`,
                        )
                      }
                      className={secondary}
                    >
                      <Power size={14} aria-hidden="true" />
                      {p.is_active ? 'Tạm khóa' : 'Mở lại'}
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}

function SystemControlsPanel({
  initial,
  save,
}: {
  initial: AdminSystemSettings;
  save: SaveAction;
}) {
  const [registrationOpen, setRegistrationOpen] = useState(initial.registration_open);
  const [geminiLimit, setGeminiLimit] = useState(String(initial.daily_gemini_limit));
  const [bannerEnabled, setBannerEnabled] = useState(initial.banner_enabled);
  const [bannerTone, setBannerTone] = useState<BannerTone>(initial.banner_tone);
  const [bannerTitle, setBannerTitle] = useState(initial.banner_title);
  const [bannerMessage, setBannerMessage] = useState(initial.banner_message);

  const missingBannerText = bannerEnabled && !bannerMessage.trim();

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (missingBannerText) return;
    const parsedLimit = Number(geminiLimit);
    if (!Number.isInteger(parsedLimit) || parsedLimit < -1 || parsedLimit > 1_000_000) return;
    void save(
      () =>
        adminSaveSystemSettings({
          registration_open: registrationOpen,
          daily_gemini_limit: parsedLimit,
          banner_enabled: bannerEnabled,
          banner_tone: bannerTone,
          banner_title: bannerTitle.trim(),
          banner_message: bannerMessage.trim(),
        }),
      'Đã lưu cấu hình vận hành và thông báo toàn hệ thống.',
    );
  }

  return (
    <form onSubmit={submit} className={`${card} space-y-6 text-sm`}>
      <div>
        <h2 className="font-bold text-slate-900">1. Kiểm soát Đăng ký & Cầu chì Chi phí Gemini</h2>
        <p className="mt-1 text-xs leading-5 text-slate-600">
          Áp dụng ngay lập tức trên toàn hệ thống mà không cần khởi động lại máy chủ hay sửa biến môi trường trên Render.
        </p>

        <div className="mt-4 grid gap-4 md:grid-cols-2">
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
            <label className="flex cursor-pointer items-start gap-2.5">
              <input
                type="checkbox"
                checked={registrationOpen}
                onChange={(e) => setRegistrationOpen(e.target.checked)}
                className="mt-1 size-4 accent-blue-800"
              />
              <span>
                <strong className="block text-sm font-bold text-slate-900">
                  Mở đăng ký tài khoản shop mới
                </strong>
                <span className="mt-0.5 block text-xs text-slate-600">
                  Tắt công tắc này khi bạn muốn chạy Beta kín (chỉ những tài khoản đã tạo mới đăng nhập được).
                </span>
              </span>
            </label>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
            <label className="block text-xs font-semibold text-slate-800">
              Trần gọi SDK Gemini tối đa / ngày (-1 = theo biến .env mặc định)
              <input
                type="number"
                min={-1}
                max={1000000}
                step={1}
                required
                value={geminiLimit}
                onChange={(e) => setGeminiLimit(e.target.value)}
                className={`${input} font-mono-num`}
              />
            </label>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {[
                { label: 'Mặc định (.env)', val: '-1' },
                { label: '500 lượt', val: '500' },
                { label: '1.500 lượt', val: '1500' },
                { label: '0 (Tạm ngắt Gemini)', val: '0' },
              ].map((btn) => (
                <button
                  key={btn.val}
                  type="button"
                  onClick={() => setGeminiLimit(btn.val)}
                  className={secondary}
                >
                  {btn.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      <div className="border-t border-slate-200 pt-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-bold text-slate-900">2. Thanh Thông báo Toàn hệ thống (Global Banner)</h2>
            <p className="mt-0.5 text-xs text-slate-600">
              Hiển thị trực tiếp ở đầu Dashboard của mọi chủ shop (dùng để phát mã khuyến mãi hoặc báo lịch bảo trì).
            </p>
          </div>
          <label className="flex cursor-pointer items-center gap-2 text-xs font-bold text-slate-900 sm:text-sm">
            <input
              type="checkbox"
              checked={bannerEnabled}
              onChange={(e) => setBannerEnabled(e.target.checked)}
              className="size-4 accent-blue-800"
            />
            Bật hiển thị thông báo
          </label>
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          <label className="text-xs font-semibold text-slate-700">
            Kiểu thông báo
            <select
              value={bannerTone}
              onChange={(e) => setBannerTone(e.target.value as BannerTone)}
              className={input}
            >
              <option value="info">Thông tin / Tính năng mới (Xanh dương)</option>
              <option value="promo">Khuyến mãi / Giftcode (Xanh ngọc)</option>
              <option value="warning">Bảo trì / Cảnh báo (Vàng cam)</option>
            </select>
          </label>

          <label className="text-xs font-semibold text-slate-700 sm:col-span-2">
            Tiêu đề ngắn (tùy chọn)
            <input
              type="text"
              maxLength={90}
              value={bannerTitle}
              onChange={(e) => setBannerTitle(e.target.value)}
              placeholder="VD: Ưu đãi ra mắt ReviewPulse VN"
              className={input}
            />
          </label>
        </div>

        <label className="mt-3 block text-xs font-semibold text-slate-700">
          Nội dung thông báo (tối đa 280 ký tự)
          <textarea
            rows={2}
            maxLength={280}
            value={bannerMessage}
            onChange={(e) => setBannerMessage(e.target.value)}
            placeholder="VD: Nhập mã SHOPEE7 tại mục Gói & thanh toán để nhận 7 ngày gói PRO miễn phí (50 shop đầu tiên)."
            className={input}
          />
        </label>

        {missingBannerText && (
          <p role="alert" className="mt-2 text-xs text-red-800">
            Hãy nhập nội dung thông báo trước khi bật hiển thị.
          </p>
        )}

        {bannerMessage.trim() && (
          <div className="mt-3">
            <p className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Xem trước trên màn hình chủ shop:
            </p>
            <div
              className={`rounded-xl border px-4 py-3 text-xs sm:text-sm ${
                bannerTone === 'warning'
                  ? 'border-amber-300 bg-amber-50 text-amber-950'
                  : bannerTone === 'promo'
                    ? 'border-emerald-300 bg-emerald-50 text-emerald-950'
                    : 'border-blue-200 bg-blue-50 text-blue-950'
              }`}
            >
              {bannerTitle.trim() && <strong className="mr-1.5 font-bold">{bannerTitle.trim()}:</strong>}
              <span>{bannerMessage.trim()}</span>
            </div>
          </div>
        )}
      </div>

      <div className="flex justify-end border-t border-slate-200 pt-4">
        <button type="submit" disabled={missingBannerText} className={primary}>
          <Save size={15} aria-hidden="true" /> Lưu cấu hình vận hành
        </button>
      </div>
    </form>
  );
}

function PaymentSettings({
  initial,
  save,
}: {
  initial: BillingSettingsInput;
  save: SaveAction;
}) {
  const { confirm } = useUiFeedback();
  const [bank, setBank] = useState(initial.bank_id);
  const [number, setNumber] = useState(initial.account_no);
  const [recipient, setRecipient] = useState(initial.account_name);
  const [pro, setPro] = useState(String(initial.pro_price_vnd));
  const [business, setBusiness] = useState(String(initial.business_price_vnd));
  const [creditPack, setCreditPack] = useState(String(initial.credit_pack_price_vnd || 99000));
  const [enabled, setEnabled] = useState(initial.payments_enabled);
  const requireRecipient = !!(enabled || number.trim() || recipient.trim());
  const recipientInvalid =
    requireRecipient && !/^[\p{L}\p{N} ./&()'\-]{3,80}$/u.test(recipient.trim());
  const creditPackInvalid = Number(creditPack) < 10000 || Number(creditPack) > 50000000;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (recipientInvalid || creditPackInvalid || Number(business) <= Number(pro)) return;
    const accepted = await confirm({
      tone: enabled ? 'primary' : 'warning',
      title: enabled ? 'Xác nhận mở cổng nhận chuyển khoản' : 'Lưu bảng giá & Tạm dừng nhận đơn',
      description: enabled
        ? 'Thông tin tài khoản ngân hàng dưới đây sẽ hiển thị công khai trên hóa đơn chuyển khoản của khách mua gói.'
        : 'Các shop sẽ tạm thời chưa tạo được đơn chuyển khoản mới cho tới khi bạn bật lại công tắc.',
      details: [
        ...(enabled
          ? [
              { label: 'Ngân hàng nhận', value: `${bank.trim()} · ${number.trim()}`, mono: true },
              { label: 'Chủ tài khoản', value: recipient.trim() },
            ]
          : []),
        { label: 'Gói Lẻ 30 lượt (180 ngày)', value: currency(Number(creditPack)), mono: true },
        { label: 'Giá gói Pro (30 ngày)', value: currency(Number(pro)), mono: true },
        { label: 'Giá gói Business (30 ngày)', value: currency(Number(business)), mono: true },
      ],
      confirmLabel: 'Lưu cấu hình thanh toán',
      cancelLabel: 'Kiểm tra lại',
    });
    if (!accepted) return;
    void save(
      () =>
        adminSaveBillingSettings({
          payments_enabled: enabled,
          bank_id: bank.trim(),
          account_no: number.trim(),
          account_name: recipient.trim(),
          pro_price_vnd: Number(pro),
          business_price_vnd: Number(business),
          credit_pack_price_vnd: Number(creditPack),
        }),
      'Đã lưu thông tin nhận tiền và bảng giá.',
    );
  }

  return (
    <form className={card + ' space-y-5 text-sm'} onSubmit={submit}>
      <div>
        <h2 className="font-bold text-slate-900">Tài khoản nhận chuyển khoản của bạn</h2>
        <p className="mt-1 text-xs leading-5 text-slate-600">
          Chỉ nhập tài khoản được phép hiển thị cho khách mua gói. Hãy xử lý các đơn đang chờ trước khi đổi thông tin người nhận.
        </p>
      </div>
      <div className="grid gap-4 md:grid-cols-3">
        <label className="font-semibold text-slate-700">
          Mã ngân hàng (VD: BIDV, VCB, MB, TCB, ACB)
          <input
            required={requireRecipient}
            minLength={2}
            maxLength={20}
            pattern="[A-Za-z0-9]{2,20}"
            placeholder="BIDV"
            className={input}
            value={bank}
            onChange={(e) => setBank(e.target.value.trim().toUpperCase())}
            autoComplete="off"
          />
          {bank.trim() && (
            <span
              className={`mt-1 block text-[11px] font-medium ${
                resolveVietQrBank(bank) ? 'text-emerald-700' : 'text-amber-700'
              }`}
            >
              {(() => {
                const matched = resolveVietQrBank(bank);
                return matched
                  ? `Tự sinh VietQR động: ${matched.shortName} (BIN ${matched.bin})`
                  : 'Chưa nhận diện mã ngân hàng VietQR — nhập mã chuẩn (VD: BIDV) hoặc BIN 6 số (970418)';
              })()}
            </span>
          )}
        </label>
        <label className="font-semibold text-slate-700">
          Số tài khoản
          <input
            type="text"
            required={requireRecipient}
            minLength={4}
            maxLength={32}
            pattern="[A-Za-z0-9]{4,32}"
            className={input}
            value={number}
            onChange={(e) => setNumber(e.target.value.trim())}
            autoComplete="off"
          />
        </label>
        <label className="font-semibold text-slate-700">
          Tên chủ tài khoản (không dấu hoặc có dấu)
          <input
            type="text"
            required={requireRecipient}
            minLength={3}
            maxLength={80}
            className={input}
            value={recipient}
            onChange={(e) => setRecipient(e.target.value)}
            autoComplete="off"
          />
        </label>
      </div>
      {recipientInvalid && (
        <p role="alert" className="text-xs text-red-800">
          Nhập đúng tên chủ tài khoản từ 3 đến 80 ký tự.
        </p>
      )}
      <div>
        <h2 className="font-bold text-slate-900">Bảng giá niêm yết (Gói Lẻ 30 lượt & Thuê bao 30 ngày)</h2>
        <p className="mt-1 text-xs text-slate-600">
          Giá mới chỉ áp dụng cho các đơn tạo sau thời điểm lưu.
        </p>
      </div>
      <div className="grid gap-4 md:grid-cols-3">
        <label className="font-semibold text-slate-700">
          Gói Lẻ 30 lượt (VNĐ / 180 ngày)
          <input
            type="number"
            required
            min={10000}
            max={50000000}
            className={`${input} font-mono-num`}
            value={creditPack}
            onChange={(e) => setCreditPack(e.target.value)}
          />
        </label>
        <label className="font-semibold text-slate-700">
          Gói Pro (VNĐ / 30 ngày)
          <input
            type="number"
            required
            min={10000}
            max={50000000}
            className={`${input} font-mono-num`}
            value={pro}
            onChange={(e) => setPro(e.target.value)}
          />
        </label>
        <label className="font-semibold text-slate-700">
          Gói Business (VNĐ / 30 ngày)
          <input
            type="number"
            required
            min={10000}
            max={100000000}
            className={`${input} font-mono-num`}
            value={business}
            onChange={(e) => setBusiness(e.target.value)}
          />
        </label>
      </div>
      {Number(business) <= Number(pro) && (
        <p role="alert" className="text-xs text-red-800">
          Giá gói Business cần cao hơn giá gói Pro.
        </p>
      )}
      <div className="flex flex-wrap items-center justify-between gap-4 border-t border-slate-200 pt-4">
        <label className="flex cursor-pointer items-center gap-2 font-semibold text-slate-900">
          <input
            className="size-4 accent-blue-800"
            type="checkbox"
            checked={enabled}
            onChange={(e) => setEnabled(e.target.checked)}
          />
          Cho phép shop tạo đơn đặt mua và chuyển khoản
        </label>
        <button
          type="submit"
          className={primary}
          disabled={recipientInvalid || creditPackInvalid || Number(business) <= Number(pro)}
        >
          <Save size={15} aria-hidden="true" /> Lưu cấu hình thanh toán
        </button>
      </div>
    </form>
  );
}

function AuditLog({ rows }: { rows: AdminAuditEntry[] }) {
  return (
    <section className={card}>
      <h2 className="font-bold text-slate-900">Nhật ký kiểm toán quản trị (100 sự kiện gần nhất)</h2>
      {rows.length === 0 && (
        <p className="mt-3 text-sm text-slate-600">Chưa ghi nhận hoạt động quản trị nào.</p>
      )}
      <ol className="mt-3 divide-y divide-slate-100">
        {rows.map((row) => (
          <li key={row.id} className="flex flex-wrap items-start justify-between gap-3 py-3">
            <div className="min-w-0 flex-1 break-words">
              <h3 className="text-sm font-semibold text-slate-900">
                {row.action} · {row.target}
              </h3>
              <p className="mt-1 text-xs leading-5 text-slate-600">{row.detail}</p>
            </div>
            <div className="text-right text-xs leading-5 text-slate-600">
              <p className="font-medium text-slate-800">{row.actor_email}</p>
              <time dateTime={row.created_at}>{localTime(row.created_at)}</time>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}

type PanelData =
  | { id: 'users'; users: AdminUserItem[] }
  | { id: 'orders'; orders: BillingOrderItem[] }
  | { id: 'promos'; promos: PromoCodeItem[] }
  | { id: 'system'; system: AdminSystemSettings }
  | { id: 'audit'; rows: AdminAuditEntry[] }
  | { id: 'settings'; settings: BillingSettingsInput };

async function loadPanel(
  tab: Tab,
  query: string,
  planFilter: PlanFilter,
  sortBy: UserSort,
  orderFilter: string,
): Promise<PanelData> {
  switch (tab) {
    case 'users':
      return { id: tab, users: await fetchAdminUsers(query, planFilter, sortBy) };
    case 'orders':
      return { id: tab, orders: await fetchAdminOrders(orderFilter) };
    case 'promos':
      return { id: tab, promos: await fetchAdminPromos() };
    case 'system':
      return { id: tab, system: await fetchAdminSystemSettings() };
    case 'settings':
      return { id: tab, settings: await fetchBillingOverview() };
    case 'audit':
      return { id: tab, rows: await fetchAdminAudit() };
  }
}

export function AdminConsoleView() {
  const { toast } = useUiFeedback();
  const [tab, setTab] = useState<Tab>('users');
  const [query, setQuery] = useState('');
  const [planFilter, setPlanFilter] = useState<PlanFilter>('');
  const [sortBy, setSortBy] = useState<UserSort>('newest');
  const [orderFilter, setOrderFilter] = useState('pending');
  const [overview, setOverview] = useState<AdminOverviewResponse | null>(null);
  const [panel, setPanel] = useState<PanelData | null>(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    setPanel(null);
    Promise.all([
      fetchAdminOverview(),
      loadPanel(tab, query, planFilter, sortBy, orderFilter),
    ])
      .then(([stats, data]) => {
        if (active) {
          setOverview(stats);
          setPanel(data);
        }
      })
      .catch((err) => {
        if (active) {
          setError(errorText(err));
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [tab, query, planFilter, sortBy, orderFilter, version]);

  const save: SaveAction = async (action, success) => {
    if (busy || loading) return;
    setBusy(true);
    setMessage('');
    setError('');
    try {
      await action();
      setMessage(success);
      toast.success('Thao tác quản trị thành công', success);
      setPanel(null);
      setVersion((v) => v + 1);
    } catch (err) {
      const msg = errorText(err);
      setError(msg);
      toast.error('Không thể thực hiện thao tác', msg);
    } finally {
      setBusy(false);
      window.scrollTo(0, 0);
    }
  };

  return (
    <div className="space-y-4">
      {overview && (
        <ExecutiveOverview
          data={overview}
          onJumpTab={(nextTab) => {
            setTab(nextTab);
            setMessage('');
            setError('');
          }}
        />
      )}

      {message && (
        <p
          role="status"
          className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900"
        >
          <CheckCircle2 size={16} aria-hidden="true" />
          {message}
        </p>
      )}
      {error && (
        <p
          role="alert"
          className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-900"
        >
          <AlertTriangle size={16} aria-hidden="true" />
          {error}
        </p>
      )}

      <fieldset disabled={busy} className="min-w-0 space-y-4 disabled:opacity-70">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <nav
            aria-label="Phân hệ điều hành quản trị"
            className="inline-flex flex-wrap gap-1 rounded-xl border border-slate-200 bg-white p-1"
          >
            {tabs.map(({ id, label, icon: Icon }) => (
              <button
                type="button"
                key={id}
                aria-pressed={tab === id}
                onClick={() => {
                  if (id === tab) return;
                  setTab(id);
                  setMessage('');
                  setError('');
                }}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition-colors ${
                  tab === id ? 'bg-blue-800 text-white' : 'text-slate-700 hover:bg-slate-100'
                }`}
              >
                <Icon size={15} aria-hidden="true" />
                <span>{label}</span>
                {id === 'users' && (overview?.total_users ?? 0) > 0 && (
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                      tab === id ? 'bg-white text-blue-900' : 'bg-blue-50 text-blue-800'
                    }`}
                  >
                    {overview?.total_users}
                  </span>
                )}
                {id === 'orders' && (overview?.pending_orders ?? 0) > 0 && (
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                      tab === id ? 'bg-white text-blue-900' : 'bg-amber-100 text-amber-900'
                    }`}
                  >
                    {overview?.pending_orders}
                  </span>
                )}
              </button>
            ))}
          </nav>
          <button
            type="button"
            className={secondary}
            disabled={loading}
            onClick={() => {
              setMessage('');
              setVersion((v) => v + 1);
            }}
          >
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} aria-hidden="true" /> Làm mới số liệu
          </button>
        </div>

        {loading && (
          <p role="status" className={card + ' text-sm text-slate-600'}>
            Đang tải dữ liệu điều hành…
          </p>
        )}

        {panel?.id === 'orders' && (
          <OrdersPanel
            orders={panel.orders}
            filter={orderFilter}
            changeFilter={setOrderFilter}
            save={save}
          />
        )}
        {panel?.id === 'users' && (
          <ShopListPanel
            users={panel.users}
            query={query}
            planFilter={planFilter}
            sortBy={sortBy}
            onSearch={setQuery}
            onPlanFilter={setPlanFilter}
            onSortBy={setSortBy}
            save={save}
            onRefresh={() => setVersion((v) => v + 1)}
          />
        )}
        {panel?.id === 'promos' && <PromosPanel promos={panel.promos} save={save} />}
        {panel?.id === 'system' && <SystemControlsPanel initial={panel.system} save={save} />}
        {panel?.id === 'settings' && <PaymentSettings initial={panel.settings} save={save} />}
        {panel?.id === 'audit' && <AuditLog rows={panel.rows} />}
      </fieldset>
    </div>
  );
}
