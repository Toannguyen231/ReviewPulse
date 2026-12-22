import { useEffect, useRef, useState } from 'react';
import {
  BarChart3,
  BellRing,
  Camera,
  ChevronsUpDown,
  Chrome,
  CreditCard,
  GitCompareArrows,
  History,
  LogOut,
  Menu,
  MessageSquareText,
  Settings,
  ShieldCheck,
  UploadCloud,
  X,
} from 'lucide-react';
import type { AccountSection, HealthResponse, PlanId } from '../types';
import { useDailyQuota } from '../useDailyQuota';
import { planName } from '../utils/billing';
import { QuotaCard } from './QuotaCard';
import type { NavTab } from '../utils/analytics';

function accountInitials(displayName: string | undefined, email: string): string {
  const source = (displayName?.trim() || email || 'RP').trim();
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0] ?? ''}${parts[parts.length - 1][0] ?? ''}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

interface SidebarProps {
  email: string;
  displayName?: string;
  isAdmin: boolean;
  plan?: PlanId;
  pendingOrdersCount?: number;
  onSignOut: () => void;
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  onOpenAccount: (section?: AccountSection) => void;
  historyCount: number;
  hasLiveResult: boolean;
  health: HealthResponse | null;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

interface NavItemConfig {
  id: NavTab;
  label: string;
  description: string;
  icon: typeof BarChart3;
  badge?: string;
  badgeTone?: 'live' | 'alert' | 'neutral';
  badgeLabel?: string;
}

export function Sidebar({
  email,
  displayName,
  isAdmin,
  plan,
  pendingOrdersCount = 0,
  onSignOut,
  activeTab,
  onSelectTab,
  onOpenAccount,
  historyCount,
  hasLiveResult,
  health,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const usage = useDailyQuota();
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const menuContainerRef = useRef<HTMLDivElement | null>(null);
  const resolvedLabel = displayName?.trim() || email;
  const initials = accountInitials(displayName, email);
  const resolvedPlanLabel = isAdmin ? 'Quản trị viên' : `Gói ${planName[plan ?? 'free']}`;

  useEffect(() => {
    if (!accountMenuOpen) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (menuContainerRef.current && !menuContainerRef.current.contains(event.target as Node)) {
        setAccountMenuOpen(false);
      }
    };
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setAccountMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKey);
    };
  }, [accountMenuOpen]);

  const mainNav: NavItemConfig[] = [
    {
      id: 'overview',
      label: 'Tổng quan sản phẩm',
      description: 'KPI, biểu đồ & bằng chứng',
      icon: BarChart3,
      badge: hasLiveResult ? 'Live' : undefined,
      badgeTone: 'live',
    },
    {
      id: 'ingest',
      label: 'Nạp & Quét dữ liệu',
      description: 'CSV, Excel, dán text',
      icon: UploadCloud,
    },
    {
      id: 'compare',
      label: 'So sánh đối thủ',
      description: 'Đối đầu 2 sản phẩm',
      icon: GitCompareArrows,
    },
    {
      id: 'vision',
      label: 'Soi ảnh lỗi thực tế',
      description: 'Đọc ảnh đánh giá 1-2 sao',
      icon: Camera,
    },
    {
      id: 'optimizer',
      label: 'Tối ưu mô tả & CSKH',
      description: 'Viết lại mô tả & mẫu trả lời',
      icon: MessageSquareText,
    },
  ];

  const workspaceNav: NavItemConfig[] = [
    {
      id: 'alerts',
      label: 'Cảnh báo tự động',
      description: 'Báo qua Telegram khi nhiều sao xấu',
      icon: BellRing,
    },
    {
      id: 'history',
      label: 'Kho báo cáo đã lưu',
      description: 'Lịch sử phân tích của shop',
      icon: History,
      badge: historyCount > 0 ? String(historyCount) : undefined,
    },
    {
      id: 'extension',
      label: 'Tiện ích Chrome',
      description: 'Quét 1-click trên Shopee / TikTok',
      icon: Chrome,
    },
  ];

  const ownerNav: NavItemConfig[] = isAdmin
    ? [
        {
          id: 'admin',
          label: 'Quản trị hệ thống',
          description: 'Doanh thu, Giftcode & Vận hành',
          icon: ShieldCheck,
          badge: pendingOrdersCount > 0 ? `${pendingOrdersCount} chờ` : 'Owner',
          badgeTone: pendingOrdersCount > 0 ? 'alert' : 'neutral',
          badgeLabel:
            pendingOrdersCount > 0
              ? `${pendingOrdersCount} đơn đang chờ đối soát`
              : 'Chủ hệ thống',
        },
      ]
    : [];

  if (!isAdmin) {
    workspaceNav.push({
      id: 'billing',
      label: 'Gói & thanh toán',
      icon: CreditCard,
      description: 'Hạn mức, Giftcode & nâng cấp',
    });
  }

  const handleSelect = (tab: NavTab) => {
    setAccountMenuOpen(false);
    onSelectTab(tab);
    onCloseMobile();
  };

  const handleOpenAccount = (section: AccountSection = 'profile') => {
    setAccountMenuOpen(false);
    onOpenAccount(section);
    onCloseMobile();
  };

  const renderNavGroup = (title: string, items: NavItemConfig[]) => (
    <div className="space-y-1">
      <p className="px-3 pb-1 text-[11px] font-semibold tracking-wider text-slate-500 uppercase">
        {title}
      </p>
      {items.map((item) => {
        const Icon = item.icon;
        const active = activeTab === item.id;
        return (
          <button
            key={item.id}
            aria-current={active ? 'page' : undefined}
            type="button"
            onClick={() => handleSelect(item.id)}
            className={`group flex w-full cursor-pointer items-center justify-between rounded-lg px-2.5 py-2.5 text-left transition-colors duration-150 [@media(max-height:820px)]:py-2 ${
              active
                ? 'bg-blue-50 text-[var(--color-primary)] shadow-2xs ring-1 ring-blue-200/80'
                : 'text-slate-600 hover:bg-slate-100/80 hover:text-slate-900'
            }`}
          >
            <span className="flex min-w-0 items-center gap-2.5">
              <Icon
                className={`h-4 w-4 shrink-0 ${
                  active ? 'text-[var(--color-primary)]' : 'text-slate-400 group-hover:text-slate-600'
                }`}
                aria-hidden="true"
              />
              <span className="min-w-0">
                <span className="block truncate text-sm font-semibold">{item.label}</span>
                <span className="block truncate text-[11px] font-normal text-slate-500 [@media(max-height:940px)]:hidden">
                  {item.description}
                </span>
              </span>
            </span>
            {item.badge && (
              <span
                aria-label={item.badgeLabel}
                className={`ml-2 shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                  item.badgeTone === 'live'
                    ? 'bg-green-100 text-green-800'
                    : item.badgeTone === 'alert'
                      ? 'bg-amber-100 font-bold text-amber-900 ring-1 ring-amber-300'
                      : 'bg-slate-100 text-slate-700'
                }`}
              >
                {item.badge}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );

  useEffect(() => {
    if (!mobileOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onCloseMobile();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [mobileOpen, onCloseMobile]);

  const sidebarContent = (
    <div className="flex h-full flex-col overflow-hidden bg-white">
      {/* Brand header */}
      <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
        <button
          type="button"
          onClick={() => handleSelect(isAdmin ? 'admin' : 'overview')}
          className="flex min-w-0 cursor-pointer flex-col items-start text-left"
          aria-label="ReviewPulse VN - Trang chủ"
        >
          <img
            src="/logo-full.png"
            alt="ReviewPulse VN"
            className="h-8 w-auto max-w-[184px] object-contain"
          />
          <p className="mt-0.5 truncate pl-0.5 text-[10.5px] font-medium text-slate-500">
            Phân tích Đánh giá TMĐT
          </p>
        </button>

        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Đóng thanh điều hướng"
          className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 lg:hidden"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* Navigation groups */}
      <nav className="min-h-32 flex-1 space-y-3 overflow-y-auto px-3 py-3" aria-label="Điều hướng chính">
        {isAdmin && renderNavGroup('Điều hành Chủ hệ thống', ownerNav)}
        {renderNavGroup('Phân tích Đánh giá', mainNav)}
        {renderNavGroup('Dữ liệu & Công cụ', workspaceNav)}
      </nav>

      <QuotaCard {...usage} health={health} currentPlan={plan}
        onUpgrade={isAdmin ? undefined : () => handleSelect('billing')} />

      <div ref={menuContainerRef} className="relative border-t border-slate-200 p-2.5">
        {accountMenuOpen && (
          <div
            role="menu"
            aria-label="Menu tài khoản"
            className="animate-rp-modal absolute right-2.5 bottom-full left-2.5 z-40 mb-2 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl"
          >
            <div className="border-b border-slate-100 bg-slate-50/70 px-3.5 py-2.5">
              <p className="truncate text-xs font-bold text-slate-900">{resolvedLabel}</p>
              <p className="truncate text-[11px] text-slate-500">{email}</p>
              <span
                className={`mt-1.5 inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                  isAdmin
                    ? 'bg-slate-900 text-white'
                    : plan === 'business'
                      ? 'bg-amber-100 text-amber-900'
                      : plan === 'pro'
                        ? 'bg-blue-100 text-[var(--color-primary)]'
                        : 'bg-slate-200 text-slate-700'
                }`}
              >
                {resolvedPlanLabel}
              </span>
            </div>

            <div className="space-y-0.5 p-1.5">
              <button
                type="button"
                role="menuitem"
                onClick={() => handleOpenAccount('profile')}
                className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-slate-700 hover:bg-blue-50 hover:text-[var(--color-primary)]"
              >
                <Settings className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
                <span>Hồ sơ &amp; Cài đặt</span>
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => handleOpenAccount('security')}
                className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-slate-700 hover:bg-blue-50 hover:text-[var(--color-primary)]"
              >
                <ShieldCheck className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
                <span>Bảo mật &amp; Phiên đăng nhập</span>
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => handleSelect(isAdmin ? 'admin' : 'billing')}
                className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-slate-700 hover:bg-blue-50 hover:text-[var(--color-primary)]"
              >
                <CreditCard className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
                <span>{isAdmin ? 'Quản trị hệ thống' : 'Gói & thanh toán'}</span>
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => handleSelect('alerts')}
                className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-slate-700 hover:bg-blue-50 hover:text-[var(--color-primary)]"
              >
                <BellRing className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
                <span>Cảnh báo Telegram</span>
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => handleSelect('extension')}
                className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-slate-700 hover:bg-blue-50 hover:text-[var(--color-primary)]"
              >
                <Chrome className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
                <span>Tiện ích trình duyệt</span>
              </button>
            </div>

            <div className="border-t border-slate-100 p-1.5">
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setAccountMenuOpen(false);
                  onSignOut();
                }}
                className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs font-semibold text-red-700 hover:bg-red-50"
              >
                <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Đăng xuất</span>
              </button>
            </div>
          </div>
        )}

        <button
          type="button"
          onClick={() => setAccountMenuOpen((open) => !open)}
          aria-expanded={accountMenuOpen}
          aria-haspopup="menu"
          aria-label="Mở menu tài khoản và cài đặt"
          className={`flex w-full items-center gap-2.5 rounded-xl px-2 py-2 text-left transition-colors ${
            accountMenuOpen || activeTab === 'account'
              ? 'bg-blue-50 text-[var(--color-primary)] ring-1 ring-blue-200/80'
              : 'hover:bg-slate-100'
          }`}
        >
          <span
            aria-hidden="true"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--color-primary)] text-xs font-bold text-white"
          >
            {initials}
          </span>
          <span className="min-w-0 flex-1">
            <span title={resolvedLabel} className="block truncate text-sm font-semibold text-slate-900">
              {resolvedLabel}
            </span>
            <span className="block truncate text-[11px] font-medium text-slate-500">
              {resolvedPlanLabel}
            </span>
          </span>
          <ChevronsUpDown className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
        </button>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop fixed sidebar */}
      <aside className="hidden w-64 shrink-0 border-r border-slate-200 bg-white lg:fixed lg:inset-y-0 lg:left-0 lg:z-30 lg:block">
        {sidebarContent}
      </aside>

      {/* Mobile slide-over drawer */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Thanh điều hướng chính"
        >
          <div
            className="fixed inset-0 bg-slate-900/40 backdrop-blur-[1px]"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="fixed inset-y-0 left-0 w-72 max-w-[85vw] shadow-xl">
            {sidebarContent}
          </aside>
        </div>
      )}
    </>
  );
}

interface TopbarProps {
  title: string;
  subtitle: string;
  loading: boolean;
  email: string;
  displayName?: string;
  accountActive: boolean;
  onOpenMobileMenu: () => void;
  onGoIngest: () => void;
  onOpenAccount: () => void;
}

export function Topbar({
  title,
  subtitle,
  loading,
  email,
  displayName,
  accountActive,
  onOpenMobileMenu,
  onGoIngest,
  onOpenAccount,
}: TopbarProps) {
  const initials = accountInitials(displayName, email);
  const label = displayName?.trim() || email;

  return (
    <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/95 backdrop-blur-sm">
      <div className="flex items-center justify-between gap-2 px-4 py-3 sm:gap-3 sm:px-6">
        <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
          <button
            type="button"
            onClick={onOpenMobileMenu}
            aria-label="Mở menu điều hướng"
            className="inline-flex shrink-0 cursor-pointer items-center justify-center rounded-lg border border-slate-200 bg-white p-2 text-slate-600 hover:bg-slate-50 lg:hidden"
          >
            <Menu className="h-5 w-5" aria-hidden="true" />
          </button>
          <div className="min-w-0">
            <h1 className="truncate text-base font-bold tracking-tight text-slate-900 sm:text-lg">
              {title}
            </h1>
            <p className="hidden truncate text-xs text-slate-600 sm:block">{subtitle}</p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            disabled={loading}
            onClick={onGoIngest}
            className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-lg bg-[var(--color-primary)] px-3 py-2 text-xs font-semibold text-white shadow-sm transition-colors hover:bg-blue-900 disabled:opacity-60 sm:px-3.5 sm:text-sm"
          >
            <UploadCloud className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="whitespace-nowrap">Nạp dữ liệu</span>
          </button>
          <button
            type="button"
            onClick={onOpenAccount}
            aria-label="Trang cá nhân và cài đặt"
            title={`Hồ sơ & Cài đặt — ${label}`}
            className={`inline-flex shrink-0 items-center gap-2 rounded-lg border px-1.5 py-1 text-xs font-semibold transition-colors sm:pr-2.5 ${
              accountActive
                ? 'border-blue-300 bg-blue-50 text-[var(--color-primary)]'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            <span
              aria-hidden="true"
              className="flex h-7 w-7 items-center justify-center rounded-full bg-[var(--color-primary)] text-[11px] font-bold text-white"
            >
              {initials}
            </span>
            <span className="hidden max-w-[112px] truncate sm:inline">{label}</span>
          </button>
        </div>
      </div>
    </header>
  );
}
