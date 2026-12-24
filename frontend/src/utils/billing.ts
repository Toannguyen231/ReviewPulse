import type { BillingOrderItem, OrderStatus, OrderTarget, PlanId } from '../types';

export const planName: Record<PlanId, string> = { free: 'Miễn phí', pro: 'Pro', business: 'Business' };

export const orderTargetName: Record<OrderTarget, string> = {
  pro: 'Gói Pro',
  business: 'Gói Business',
  credit_pack: 'Gói Lẻ theo lượt',
};

export function orderSummaryLabel(
  order: Pick<BillingOrderItem, 'target_plan' | 'months' | 'credits_granted'>,
): string {
  if (order.target_plan === 'credit_pack') {
    const credits = order.credits_granted || order.months * 30;
    return `Gói Lẻ ${credits} lượt (${order.months} gói · HSD 180 ngày)`;
  }
  return `Gói ${planName[order.target_plan]} · ${order.months} tháng`;
}

export const orderState: Record<OrderStatus, {label: string; style: string}> = {
  pending: { label: 'Chờ đối soát', style: 'bg-amber-50 text-amber-800' },
  approved: { label: 'Đã kích hoạt', style: 'bg-emerald-50 text-emerald-800' },
  rejected: { label: 'Từ chối', style: 'bg-red-50 text-red-800' },
};

export const currency = (vnd: number) => vnd.toLocaleString('vi-VN') + ' đ';

const timeFormat = new Intl.DateTimeFormat('vi-VN', {
  timeZone: 'Asia/Ho_Chi_Minh', dateStyle: 'short', timeStyle: 'short', hour12: false,
});

export function localTime(isoOrSeconds: string | number) {
  const date = new Date(typeof isoOrSeconds === 'number' ? isoOrSeconds * 1000 : isoOrSeconds);
  return Number.isNaN(date.getTime()) ? '—' : timeFormat.format(date);
}

export function errorText(error: unknown) {
  return error instanceof Error && !(error instanceof TypeError)
    ? error.message : 'Không thể kết nối máy chủ. Kiểm tra mạng và tải lại dữ liệu.';
}
