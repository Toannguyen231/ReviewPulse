import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  BellRing,
  Check,
  Chrome,
  Copy,
  CreditCard,
  Database,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileBarChart2,
  KeyRound,
  Laptop,
  Loader2,
  LogOut,
  MonitorCheck,
  RefreshCw,
  ShieldCheck,
  Store,
  Trash2,
  UserCircle2,
} from 'lucide-react';
import {
  changeAccountPassword,
  clearAllAccountReports,
  deleteOwnAccount,
  downloadAccountDataExport,
  fetchAccountProfile,
  fetchAccountSessions,
  patchSessionUser,
  revokeAccountSession,
  revokeOtherAccountSessions,
  updateAccountProfile,
  updateSession,
} from '../api';
import type {
  AccountProfile,
  AccountSection,
  ActiveSessionItem,
  PlatformChoice,
} from '../types';
import { useDailyQuota } from '../useDailyQuota';
import type { NavTab } from '../utils/analytics';
import { errorText, localTime, planName } from '../utils/billing';
import { evaluatePasswordStrength, generateStrongPassword } from '../utils/password';
import { PasswordStrengthMeter } from './PasswordStrengthMeter';
import { useUiFeedback } from './UiFeedback';

interface AccountSettingsViewProps {
  initialSection: AccountSection;
  onSectionChange: (section: AccountSection) => void;
  onNavigateTab: (tab: NavTab) => void;
  onReportsCleared: () => void;
  onAccountDeleted: () => void;
}

const PLATFORM_OPTIONS: PlatformChoice[] = [
  'Shopee',
  'TikTok Shop',
  'Lazada',
  'Tiki',
  'Đa sàn',
];

const SECTION_TABS: Array<{
  id: AccountSection;
  label: string;
  description: string;
  icon: typeof UserCircle2;
}> = [
  {
    id: 'profile',
    label: 'Hồ sơ shop',
    description: 'Thông tin & gói dịch vụ',
    icon: UserCircle2,
  },
  {
    id: 'security',
    label: 'Bảo mật & Phiên',
    description: 'Mật khẩu & thiết bị',
    icon: ShieldCheck,
  },
  {
    id: 'data',
    label: 'Dữ liệu & Quyền riêng tư',
    description: 'Xuất, dọn dẹp & xóa tài khoản',
    icon: Database,
  },
];

function getInitials(displayName: string, email: string): string {
  const source = (displayName || email || 'RP').trim();
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0] ?? ''}${parts[parts.length - 1][0] ?? ''}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

export function AccountSettingsView({
  initialSection,
  onSectionChange,
  onNavigateTab,
  onReportsCleared,
  onAccountDeleted,
}: AccountSettingsViewProps) {
  const { confirm, toast } = useUiFeedback();
  const { quota } = useDailyQuota();

  const [section, setSection] = useState<AccountSection>(initialSection);
  const [profile, setProfile] = useState<AccountProfile | null>(null);
  const [sessions, setSessions] = useState<ActiveSessionItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [sessionsLoading, setSessionsLoading] = useState(false);

  // Profile form state
  const [displayName, setDisplayName] = useState('');
  const [primaryPlatform, setPrimaryPlatform] = useState<PlatformChoice>('Shopee');
  const [industry, setIndustry] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);
  const [copiedId, setCopiedId] = useState(false);

  // Password change state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [showCurrentPw, setShowCurrentPw] = useState(false);
  const [showNewPw, setShowNewPw] = useState(false);
  const [changingPassword, setChangingPassword] = useState(false);
  const [passwordError, setPasswordError] = useState('');

  // Session actions state
  const [revokingRef, setRevokingRef] = useState('');
  const [revokingOthers, setRevokingOthers] = useState(false);

  // Data & danger zone state
  const [exporting, setExporting] = useState(false);
  const [clearingReports, setClearingReports] = useState(false);
  const [deleteEmail, setDeleteEmail] = useState('');
  const [deletePassword, setDeletePassword] = useState('');
  const [showDeletePw, setShowDeletePw] = useState(false);
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  useEffect(() => {
    setSection(initialSection);
  }, [initialSection]);

  const handleSelectSection = (next: AccountSection) => {
    setSection(next);
    onSectionChange(next);
  };

  const applyProfile = useCallback((data: AccountProfile) => {
    setProfile(data);
    setDisplayName(data.display_name);
    setPrimaryPlatform(data.primary_platform);
    setIndustry(data.industry);
    setContactPhone(data.contact_phone);
  }, []);

  const loadSessions = useCallback(async () => {
    setSessionsLoading(true);
    try {
      const list = await fetchAccountSessions();
      setSessions(list);
    } catch (err) {
      toast.error('Không tải được danh sách phiên', errorText(err));
    } finally {
      setSessionsLoading(false);
    }
  }, [toast]);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const [prof, sess] = await Promise.all([
        fetchAccountProfile(),
        fetchAccountSessions(),
      ]);
      applyProfile(prof);
      setSessions(sess);
    } catch (err) {
      setLoadError(errorText(err));
    } finally {
      setLoading(false);
    }
  }, [applyProfile]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const isProfileDirty = useMemo(() => {
    if (!profile) return false;
    return (
      displayName.trim() !== profile.display_name ||
      primaryPlatform !== profile.primary_platform ||
      industry.trim() !== profile.industry ||
      contactPhone.trim() !== profile.contact_phone
    );
  }, [profile, displayName, primaryPlatform, industry, contactPhone]);

  const otherSessionsCount = useMemo(
    () => sessions.filter((s) => !s.is_current).length,
    [sessions],
  );

  const newPasswordEval = evaluatePasswordStrength(newPassword, profile?.email ?? '');

  function handleGenerateNewPassword() {
    const generated = generateStrongPassword(16);
    setNewPassword(generated);
    setConfirmNewPassword(generated);
    setShowNewPw(true);
    setPasswordError('');
  }

  async function copyAccountId() {
    if (!profile) return;
    try {
      await navigator.clipboard.writeText(profile.id);
      setCopiedId(true);
      toast.success('Đã sao chép mã tài khoản', profile.id);
      window.setTimeout(() => setCopiedId(false), 2000);
    } catch {
      toast.warning('Không thể tự động sao chép', 'Bạn hãy chọn và sao chép thủ công mã tài khoản.');
    }
  }

  async function handleSaveProfile(event: FormEvent) {
    event.preventDefault();
    if (!profile || savingProfile) return;
    const cleanPhone = contactPhone.trim();
    if (cleanPhone && !/^[0-9+\-\s()]{8,20}$/.test(cleanPhone)) {
      toast.error('Số điện thoại không hợp lệ', 'Chỉ dùng chữ số, dấu +, -, khoảng trắng (8–20 ký tự).');
      return;
    }

    setSavingProfile(true);
    try {
      const updated = await updateAccountProfile({
        display_name: displayName.trim(),
        primary_platform: primaryPlatform,
        industry: industry.trim(),
        contact_phone: cleanPhone,
      });
      applyProfile(updated);
      patchSessionUser({ display_name: updated.display_name });
      toast.success('Đã lưu thông tin hồ sơ shop');
    } catch (err) {
      toast.error('Cập nhật hồ sơ thất bại', errorText(err));
    } finally {
      setSavingProfile(false);
    }
  }

  async function handleChangePassword(event: FormEvent) {
    event.preventDefault();
    if (changingPassword) return;
    setPasswordError('');

    if (!currentPassword) {
      setPasswordError('Vui lòng nhập mật khẩu hiện tại.');
      return;
    }
    if (!newPasswordEval.valid) {
      setPasswordError(newPasswordEval.firstError || 'Mật khẩu mới chưa đạt chuẩn bảo mật.');
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setPasswordError('Mật khẩu nhập lại không khớp với mật khẩu mới.');
      return;
    }
    if (newPassword === currentPassword) {
      setPasswordError('Mật khẩu mới cần khác với mật khẩu hiện tại.');
      return;
    }

    setChangingPassword(true);
    try {
      const rotated = await changeAccountPassword(currentPassword, newPassword);
      updateSession(rotated);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmNewPassword('');
      setShowCurrentPw(false);
      setShowNewPw(false);
      toast.success(
        'Đã đổi mật khẩu thành công',
        'Tất cả thiết bị khác và mã kết nối tiện ích cũ đã bị đăng xuất để bảo vệ tài khoản.',
      );
      await loadAll();
    } catch (err) {
      setPasswordError(errorText(err));
    } finally {
      setChangingPassword(false);
    }
  }

  async function handleRevokeSession(item: ActiveSessionItem) {
    const accepted = await confirm({
      tone: 'warning',
      title: 'Thu hồi phiên đăng nhập',
      description: 'Thiết bị hoặc tiện ích sử dụng phiên này sẽ cần đăng nhập lại để tiếp tục truy cập.',
      details: [
        { label: 'Thiết bị', value: item.device_label },
        { label: 'Loại phiên', value: item.scope === 'extension' ? 'Tiện ích trình duyệt' : 'Trình duyệt Web' },
        { label: 'Đăng nhập lúc', value: item.created_at > 0 ? localTime(item.created_at) : '—', mono: true },
      ],
      confirmLabel: 'Thu hồi phiên',
      cancelLabel: 'Hủy',
    });
    if (!accepted) return;

    setRevokingRef(item.session_ref);
    try {
      await revokeAccountSession(item.session_ref);
      setSessions((prev) => prev.filter((s) => s.session_ref !== item.session_ref));
      setProfile((prev) =>
        prev
          ? {
              ...prev,
              active_sessions_count: Math.max(1, prev.active_sessions_count - 1),
              extension_sessions_count:
                item.scope === 'extension'
                  ? Math.max(0, prev.extension_sessions_count - 1)
                  : prev.extension_sessions_count,
            }
          : prev,
      );
      toast.success('Đã thu hồi phiên đăng nhập', item.device_label);
    } catch (err) {
      toast.error('Không thể thu hồi phiên', errorText(err));
    } finally {
      setRevokingRef('');
    }
  }

  async function handleRevokeOthers() {
    if (revokingOthers || otherSessionsCount === 0) return;
    const accepted = await confirm({
      tone: 'warning',
      title: 'Đăng xuất tất cả thiết bị khác',
      description:
        'Mọi phiên trình duyệt khác, phiên Tiện ích Chrome/Edge và mã ghép nối đang chờ sẽ bị vô hiệu hóa ngay lập tức. Phiên hiện tại vẫn được giữ nguyên.',
      details: [
        { label: 'Số phiên sẽ đăng xuất', value: String(otherSessionsCount), mono: true, highlight: true },
      ],
      confirmLabel: 'Đăng xuất thiết bị khác',
      cancelLabel: 'Giữ lại',
    });
    if (!accepted) return;

    setRevokingOthers(true);
    try {
      const res = await revokeOtherAccountSessions();
      toast.success(
        'Đã đăng xuất thiết bị khác',
        `Đã thu hồi ${res.revoked_sessions} phiên đăng nhập ngoài phiên hiện tại.`,
      );
      await loadSessions();
      setProfile((prev) =>
        prev ? { ...prev, active_sessions_count: 1, extension_sessions_count: 0 } : prev,
      );
    } catch (err) {
      toast.error('Thao tác thất bại', errorText(err));
    } finally {
      setRevokingOthers(false);
    }
  }

  async function handleExportData() {
    if (exporting) return;
    setExporting(true);
    try {
      await downloadAccountDataExport();
      toast.success('Đã tải xuống bản sao dữ liệu JSON', 'File không chứa mật khẩu hay token Telegram gốc.');
    } catch (err) {
      toast.error('Xuất dữ liệu thất bại', errorText(err));
    } finally {
      setExporting(false);
    }
  }

  async function handleClearReports() {
    if (!profile || clearingReports) return;
    const accepted = await confirm({
      tone: 'danger',
      title: 'Xóa toàn bộ báo cáo đã lưu',
      description:
        'Tất cả báo cáo phân tích trong kho lịch sử của shop sẽ bị xóa vĩnh viễn và không thể khôi phục. Hồ sơ tài khoản và gói dịch vụ vẫn được giữ nguyên.',
      details: [
        { label: 'Số báo cáo hiện có', value: String(profile.reports_count), mono: true, highlight: true },
      ],
      confirmLabel: 'Xóa toàn bộ báo cáo',
      cancelLabel: 'Giữ lại',
    });
    if (!accepted) return;

    setClearingReports(true);
    try {
      const res = await clearAllAccountReports();
      setProfile((prev) => (prev ? { ...prev, reports_count: 0 } : prev));
      onReportsCleared();
      toast.success('Đã dọn sạch kho báo cáo', `Đã xóa ${res.deleted_reports} báo cáo khỏi tài khoản.`);
    } catch (err) {
      toast.error('Không thể xóa kho báo cáo', errorText(err));
    } finally {
      setClearingReports(false);
    }
  }

  async function handleDeleteAccount(event: FormEvent) {
    event.preventDefault();
    if (!profile || deletingAccount) return;
    setDeleteError('');

    if (deleteEmail.trim().toLowerCase() !== profile.email.toLowerCase()) {
      setDeleteError('Email xác nhận chưa khớp chính xác với email tài khoản của bạn.');
      return;
    }
    if (profile.auth_provider === 'password' && !deletePassword) {
      setDeleteError('Vui lòng nhập mật khẩu hiện tại để xác minh quyền sở hữu tài khoản.');
      return;
    }

    const accepted = await confirm({
      tone: 'danger',
      title: 'Xóa vĩnh viễn tài khoản shop',
      description:
        'Hành động này không thể hoàn tác. Toàn bộ hồ sơ, báo cáo phân tích, cài đặt cảnh báo Telegram và phiên đăng nhập sẽ bị xóa ngay lập tức.',
      details: [
        { label: 'Tài khoản sẽ xóa', value: profile.email, mono: true, highlight: true },
        { label: 'Số báo cáo mất vĩnh viễn', value: String(profile.reports_count), mono: true },
      ],
      confirmLabel: 'Tôi hiểu, xóa vĩnh viễn',
      cancelLabel: 'Hủy bỏ',
    });
    if (!accepted) return;

    setDeletingAccount(true);
    try {
      await deleteOwnAccount(
        deleteEmail.trim(),
        profile.auth_provider === 'password' ? deletePassword : undefined,
      );
      toast.success('Đã xóa tài khoản vĩnh viễn');
      onAccountDeleted();
    } catch (err) {
      setDeleteError(errorText(err));
    } finally {
      setDeletingAccount(false);
    }
  }

  if (loading && !profile) {
    return (
      <div role="status" className="space-y-4">
        <div className="h-24 animate-pulse rounded-2xl border border-slate-200 bg-white" />
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="h-72 animate-pulse rounded-2xl border border-slate-200 bg-white lg:col-span-7" />
          <div className="h-72 animate-pulse rounded-2xl border border-slate-200 bg-white lg:col-span-5" />
        </div>
      </div>
    );
  }

  if (loadError && !profile) {
    return (
      <div role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-6 text-sm text-red-900">
        <p className="font-semibold">Không thể tải trang cá nhân</p>
        <p className="mt-1 text-red-800">{loadError}</p>
        <button
          type="button"
          onClick={() => void loadAll()}
          className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-red-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-red-800"
        >
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Thử lại</span>
        </button>
      </div>
    );
  }

  if (!profile) return null;

  const isAdmin = profile.role === 'admin';
  const initials = getInitials(profile.display_name, profile.email);
  const canSelfDelete = !isAdmin && !profile.has_approved_orders;

  const analysisPct = quota?.analysis.limit
    ? Math.min(100, Math.round((quota.analysis.used / quota.analysis.limit) * 100))
    : 0;
  const toolsPct = quota?.tools.limit
    ? Math.min(100, Math.round((quota.tools.used / quota.tools.limit) * 100))
    : 0;

  return (
    <div className="space-y-5">
      {/* Top profile identity card */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 items-center gap-4">
            <div
              className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-[var(--color-primary)] text-lg font-bold text-white shadow-xs"
              aria-hidden="true"
            >
              {initials}
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="truncate text-lg font-bold text-slate-900">
                  {profile.display_name || profile.email}
                </h2>
                <span
                  className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                    isAdmin
                      ? 'bg-slate-900 text-white'
                      : profile.plan === 'business'
                        ? 'bg-amber-100 text-amber-900'
                        : profile.plan === 'pro'
                          ? 'bg-blue-100 text-[var(--color-primary)]'
                          : 'bg-slate-100 text-slate-700'
                  }`}
                >
                  {isAdmin ? 'Quản trị viên' : `Gói ${planName[profile.plan]}`}
                </span>
                <span className="inline-flex items-center rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-medium text-emerald-800 ring-1 ring-emerald-200/80">
                  {profile.auth_provider === 'google' ? 'Đăng nhập Google' : 'Email & Mật khẩu'}
                </span>
              </div>
              <p className="mt-0.5 truncate text-sm text-slate-600">{profile.email}</p>
              <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
                <span>Tham gia: {localTime(profile.created_at)}</span>
                <button
                  type="button"
                  onClick={() => void copyAccountId()}
                  className="inline-flex items-center gap-1 font-mono-num text-slate-600 hover:text-[var(--color-primary)]"
                >
                  <span>ID: {profile.id.slice(0, 12)}…</span>
                  {copiedId ? (
                    <Check className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                </button>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void loadAll()}
            className="inline-flex shrink-0 items-center justify-center gap-1.5 self-start rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 sm:self-center"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span>Làm mới</span>
          </button>
        </div>

        {/* Sub-navigation tabs */}
        <div
          role="tablist"
          aria-label="Mục cài đặt tài khoản"
          className="mt-5 grid grid-cols-1 gap-2 border-t border-slate-100 pt-4 sm:grid-cols-3"
        >
          {SECTION_TABS.map((tab) => {
            const Icon = tab.icon;
            const active = section === tab.id;
            return (
              <button
                key={tab.id}
                role="tab"
                type="button"
                aria-selected={active}
                onClick={() => handleSelectSection(tab.id)}
                className={`flex items-center gap-3 rounded-xl border px-3.5 py-2.5 text-left transition-colors ${
                  active
                    ? 'border-blue-300 bg-blue-50/70 text-[var(--color-primary)]'
                    : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50'
                }`}
              >
                <Icon
                  className={`h-4 w-4 shrink-0 ${active ? 'text-[var(--color-primary)]' : 'text-slate-400'}`}
                  aria-hidden="true"
                />
                <span className="min-w-0">
                  <span className="block truncate text-sm font-semibold">{tab.label}</span>
                  <span className="block truncate text-[11px] font-normal text-slate-500">
                    {tab.description}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* SECTION 1: PROFILE */}
      {section === 'profile' && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6 lg:col-span-7">
            <div className="flex items-center gap-2.5">
              <Store className="h-5 w-5 text-[var(--color-primary)]" aria-hidden="true" />
              <div>
                <h3 className="text-base font-bold text-slate-900">Thông tin gian hàng & cá nhân</h3>
                <p className="text-xs text-slate-500">
                  Hiển thị trong thanh điều hướng và bản xuất dữ liệu riêng của bạn.
                </p>
              </div>
            </div>

            <form onSubmit={(e) => void handleSaveProfile(e)} className="mt-5 space-y-4">
              <div>
                <label htmlFor="acct-email" className="block text-xs font-semibold text-slate-700">
                  Email đăng nhập (đã gắn với tài khoản)
                </label>
                <input
                  id="acct-email"
                  type="email"
                  value={profile.email}
                  disabled
                  className="mt-1.5 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm text-slate-500"
                />
              </div>

              <div>
                <label htmlFor="acct-display-name" className="block text-xs font-semibold text-slate-700">
                  Tên hiển thị / Tên shop
                </label>
                <input
                  id="acct-display-name"
                  type="text"
                  maxLength={80}
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Ví dụ: Shop Thời Trang An Nhiên"
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 placeholder:text-slate-400"
                />
                <p className="mt-1 text-[11px] text-slate-500">
                  Để trống nếu muốn hiển thị địa chỉ email ở thanh bên.
                </p>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="acct-platform" className="block text-xs font-semibold text-slate-700">
                    Sàn bán hàng chính
                  </label>
                  <select
                    id="acct-platform"
                    value={primaryPlatform}
                    onChange={(e) => setPrimaryPlatform(e.target.value as PlatformChoice)}
                    className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900"
                  >
                    {PLATFORM_OPTIONS.map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="acct-phone" className="block text-xs font-semibold text-slate-700">
                    Số điện thoại liên hệ (tùy chọn)
                  </label>
                  <input
                    id="acct-phone"
                    type="tel"
                    maxLength={20}
                    value={contactPhone}
                    onChange={(e) => setContactPhone(e.target.value)}
                    placeholder="0901 234 567"
                    className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm font-mono-num text-slate-900 placeholder:text-slate-400"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="acct-industry" className="block text-xs font-semibold text-slate-700">
                  Ngành hàng chủ lực (tùy chọn)
                </label>
                <input
                  id="acct-industry"
                  type="text"
                  maxLength={60}
                  value={industry}
                  onChange={(e) => setIndustry(e.target.value)}
                  placeholder="Ví dụ: Thời trang nữ, Mỹ phẩm, Gia dụng thông minh..."
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 placeholder:text-slate-400"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
                <span className="text-xs text-slate-500">
                  {isProfileDirty ? 'Có thay đổi chưa lưu.' : 'Mọi thông tin đã được đồng bộ.'}
                </span>
                <div className="flex items-center gap-2">
                  {isProfileDirty && (
                    <button
                      type="button"
                      disabled={savingProfile}
                      onClick={() => applyProfile(profile)}
                      className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                    >
                      Hoàn tác
                    </button>
                  )}
                  <button
                    type="submit"
                    disabled={!isProfileDirty || savingProfile}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--color-primary)] px-4 py-2 text-xs font-semibold text-white hover:bg-blue-900 disabled:opacity-50"
                  >
                    {savingProfile && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
                    <span>Lưu thay đổi</span>
                  </button>
                </div>
              </div>
            </form>
          </section>

          <section className="space-y-4 lg:col-span-5">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-base font-bold text-slate-900">
                  {profile.plan === 'free' ? 'Gói & Hạn mức 7 ngày' : 'Gói & Hạn mức hôm nay'}
                </h3>
                <span className="rounded-full bg-blue-50 px-2.5 py-0.5 text-[11px] font-bold text-[var(--color-primary)]">
                  {isAdmin ? 'OWNER' : profile.plan.toUpperCase()}
                </span>
              </div>
              <p className="mt-1 text-xs text-slate-500">
                {isAdmin
                  ? 'Tài khoản chủ hệ thống có quyền vận hành cao nhất.'
                  : profile.plan === 'free'
                    ? 'Miễn phí 3 lượt phân tích & 2 lượt công cụ / 7 ngày — mua thêm Gói Lẻ 99k/30 lượt hoặc nâng Pro bất cứ lúc nào.'
                    : `Hiệu lực đến: ${localTime(profile.plan_expires_at)}`}
              </p>

              {!isAdmin && (
                <div className="mt-3 flex items-center justify-between gap-2 rounded-xl border border-blue-200 bg-blue-50/70 px-3 py-2.5 text-xs">
                  <div>
                    <p className="font-bold text-[var(--color-primary)]">Số dư Gói Lẻ theo lượt</p>
                    <p className="text-[11px] text-slate-600">
                      {(profile.credit_balance ?? quota?.credit_balance ?? 0) > 0 &&
                      (profile.credit_expires_at ?? quota?.credit_expires_at ?? 0) > 0
                        ? `Hạn sử dụng: ${localTime(profile.credit_expires_at ?? quota?.credit_expires_at ?? 0)}`
                        : 'Không mất lượt theo tháng · Dùng trong 180 ngày'}
                    </p>
                  </div>
                  <span className="font-mono-num text-base font-extrabold text-slate-900">
                    {profile.credit_balance ?? quota?.credit_balance ?? 0} lượt
                  </span>
                </div>
              )}

              <div className="mt-4 space-y-3">
                <div>
                  <div className="flex justify-between gap-2 text-xs">
                    <span className="font-medium text-slate-700">Lượt phân tích đánh giá</span>
                    <span className="font-mono-num font-semibold text-slate-900">
                      {quota ? `Còn ${quota.analysis.remaining}/${quota.analysis.limit}` : '—'}
                      {quota && (
                        <span className="ml-1.5 font-sans text-[11px] font-normal text-slate-500">
                          (đã dùng {quota.analysis.used})
                        </span>
                      )}
                    </span>
                  </div>
                  <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-slate-100">
                    <div
                      className="h-full rounded-full bg-[var(--color-primary)] transition-all"
                      style={{
                        width: `${quota && quota.analysis.limit > 0 ? Math.min(100, Math.round((quota.analysis.remaining / quota.analysis.limit) * 100)) : analysisPct}%`,
                      }}
                    />
                  </div>
                </div>

                <div>
                  <div className="flex justify-between gap-2 text-xs">
                    <span className="font-medium text-slate-700">Soi đối thủ, ảnh &amp; SEO</span>
                    <span className="font-mono-num font-semibold text-slate-900">
                      {quota ? `Còn ${quota.tools.remaining}/${quota.tools.limit}` : '—'}
                      {quota && (
                        <span className="ml-1.5 font-sans text-[11px] font-normal text-slate-500">
                          (đã dùng {quota.tools.used})
                        </span>
                      )}
                    </span>
                  </div>
                  <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-slate-100">
                    <div
                      className="h-full rounded-full bg-[var(--color-accent)] transition-all"
                      style={{
                        width: `${quota && quota.tools.limit > 0 ? Math.min(100, Math.round((quota.tools.remaining / quota.tools.limit) * 100)) : toolsPct}%`,
                      }}
                    />
                  </div>
                </div>
              </div>

              <div className="mt-5 grid grid-cols-3 gap-2 text-center">
                <div className="rounded-xl border border-slate-100 bg-slate-50 p-2.5">
                  <p className="font-mono-num text-base font-bold text-slate-900">
                    {profile.reports_count}
                  </p>
                  <p className="text-[11px] text-slate-500">Báo cáo</p>
                </div>
                <div className="rounded-xl border border-slate-100 bg-slate-50 p-2.5">
                  <p className="font-mono-num text-base font-bold text-slate-900">
                    {profile.active_sessions_count}
                  </p>
                  <p className="text-[11px] text-slate-500">Phiên mở</p>
                </div>
                <div className="rounded-xl border border-slate-100 bg-slate-50 p-2.5">
                  <p className="font-mono-num text-base font-bold text-slate-900">
                    {profile.alerts_enabled ? 'Bật' : 'Tắt'}
                  </p>
                  <p className="text-[11px] text-slate-500">Cảnh báo</p>
                </div>
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
              <h4 className="text-xs font-bold tracking-wide text-slate-500 uppercase">
                Lối tắt cấu hình
              </h4>
              <div className="mt-3 space-y-2">
                <button
                  type="button"
                  onClick={() => onNavigateTab(isAdmin ? 'admin' : 'billing')}
                  className="flex w-full items-center justify-between rounded-xl border border-slate-200 px-3.5 py-2.5 text-left text-sm font-medium text-slate-800 hover:border-blue-200 hover:bg-blue-50/50"
                >
                  <span className="flex items-center gap-2.5">
                    {isAdmin ? (
                      <ShieldCheck className="h-4 w-4 text-[var(--color-primary)]" aria-hidden="true" />
                    ) : (
                      <CreditCard className="h-4 w-4 text-[var(--color-primary)]" aria-hidden="true" />
                    )}
                    <span>{isAdmin ? 'Quản trị hệ thống' : 'Gói & Thanh toán VietQR'}</span>
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => onNavigateTab('alerts')}
                  className="flex w-full items-center justify-between rounded-xl border border-slate-200 px-3.5 py-2.5 text-left text-sm font-medium text-slate-800 hover:border-blue-200 hover:bg-blue-50/50"
                >
                  <span className="flex items-center gap-2.5">
                    <BellRing className="h-4 w-4 text-amber-700" aria-hidden="true" />
                    <span>Cảnh báo tự động qua Telegram</span>
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => onNavigateTab('extension')}
                  className="flex w-full items-center justify-between rounded-xl border border-slate-200 px-3.5 py-2.5 text-left text-sm font-medium text-slate-800 hover:border-blue-200 hover:bg-blue-50/50"
                >
                  <span className="flex items-center gap-2.5">
                    <Chrome className="h-4 w-4 text-emerald-700" aria-hidden="true" />
                    <span>Tiện ích Edge / Chrome & Mã ghép nối</span>
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => onNavigateTab('history')}
                  className="flex w-full items-center justify-between rounded-xl border border-slate-200 px-3.5 py-2.5 text-left text-sm font-medium text-slate-800 hover:border-blue-200 hover:bg-blue-50/50"
                >
                  <span className="flex items-center gap-2.5">
                    <FileBarChart2 className="h-4 w-4 text-slate-600" aria-hidden="true" />
                    <span>Kho báo cáo đã lưu ({profile.reports_count})</span>
                  </span>
                </button>
              </div>
            </div>
          </section>
        </div>
      )}

      {/* SECTION 2: SECURITY & SESSIONS */}
      {section === 'security' && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6 lg:col-span-5">
            <div className="flex items-center gap-2.5">
              <KeyRound className="h-5 w-5 text-[var(--color-primary)]" aria-hidden="true" />
              <div>
                <h3 className="text-base font-bold text-slate-900">Đổi mật khẩu đăng nhập</h3>
                <p className="text-xs text-slate-500">
                  Sau khi đổi, các thiết bị khác sẽ tự động đăng xuất để đảm bảo an toàn.
                </p>
              </div>
            </div>

            {profile.auth_provider === 'google' ? (
              <div className="mt-5 rounded-xl border border-blue-100 bg-blue-50/60 p-4 text-sm text-slate-700">
                <p className="font-semibold text-slate-900">Tài khoản này đăng nhập bằng Google</p>
                <p className="mt-1 text-xs leading-relaxed text-slate-600">
                  ReviewPulse VN không lưu mật khẩu riêng cho tài khoản Google của bạn. Mọi thiết lập mật khẩu và xác thực 2 bước (2FA) được quản lý trực tiếp trên Google.
                </p>
                <a
                  href="https://myaccount.google.com/security"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-white px-3.5 py-2 text-xs font-semibold text-[var(--color-primary)] ring-1 ring-blue-200 hover:bg-blue-50"
                >
                  <span>Mở Bảo mật Tài khoản Google</span>
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                </a>
              </div>
            ) : (
              <form onSubmit={(e) => void handleChangePassword(e)} className="mt-5 space-y-4">
                <div>
                  <label htmlFor="pw-current" className="block text-xs font-semibold text-slate-700">
                    Mật khẩu hiện tại
                  </label>
                  <div className="relative mt-1.5">
                    <input
                      id="pw-current"
                      type={showCurrentPw ? 'text' : 'password'}
                      autoComplete="current-password"
                      value={currentPassword}
                      onChange={(e) => setCurrentPassword(e.target.value)}
                      required
                      className="w-full rounded-lg border border-slate-300 px-3 py-2.5 pr-10 text-sm"
                    />
                    <button
                      type="button"
                      onClick={() => setShowCurrentPw((v) => !v)}
                      aria-label={showCurrentPw ? 'Ẩn mật khẩu hiện tại' : 'Hiện mật khẩu hiện tại'}
                      className="absolute inset-y-0 right-0 grid w-10 place-items-center text-slate-500 hover:text-[var(--color-primary)]"
                    >
                      {showCurrentPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                <div>
                  <label htmlFor="pw-new" className="block text-xs font-semibold text-slate-700">
                    Mật khẩu mới
                  </label>
                  <div className="relative mt-1.5">
                    <input
                      id="pw-new"
                      type={showNewPw ? 'text' : 'password'}
                      autoComplete="new-password"
                      minLength={12}
                      maxLength={128}
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      required
                      placeholder="Tối thiểu 12 ký tự"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2.5 pr-10 text-sm"
                    />
                    <button
                      type="button"
                      onClick={() => setShowNewPw((v) => !v)}
                      aria-label={showNewPw ? 'Ẩn mật khẩu mới' : 'Hiện mật khẩu mới'}
                      className="absolute inset-y-0 right-0 grid w-10 place-items-center text-slate-500 hover:text-[var(--color-primary)]"
                    >
                      {showNewPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                  <div className="mt-2">
                    <PasswordStrengthMeter
                      evaluation={newPasswordEval}
                      passwordLength={newPassword.length}
                      onGenerate={handleGenerateNewPassword}
                      disabled={changingPassword}
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="pw-confirm" className="block text-xs font-semibold text-slate-700">
                    Nhập lại mật khẩu mới
                  </label>
                  <input
                    id="pw-confirm"
                    type={showNewPw ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={confirmNewPassword}
                    onChange={(e) => setConfirmNewPassword(e.target.value)}
                    required
                    className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm"
                  />
                </div>

                {passwordError && (
                  <p role="alert" className="rounded-lg bg-red-50 p-3 text-xs text-red-800">
                    {passwordError}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={changingPassword}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[var(--color-primary)] px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-900 disabled:opacity-60"
                >
                  {changingPassword && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                  <span>Cập nhật mật khẩu</span>
                </button>
              </form>
            )}
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6 lg:col-span-7">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-2.5">
                <MonitorCheck className="h-5 w-5 text-[var(--color-primary)]" aria-hidden="true" />
                <div>
                  <h3 className="text-base font-bold text-slate-900">Phiên đăng nhập đang hoạt động</h3>
                  <p className="text-xs text-slate-500">
                    Quản lý các trình duyệt web và tiện ích Edge/Chrome đang truy cập tài khoản.
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={sessionsLoading}
                  onClick={() => void loadSessions()}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${sessionsLoading ? 'animate-spin' : ''}`} aria-hidden="true" />
                  <span>Tải lại</span>
                </button>
                <button
                  type="button"
                  disabled={otherSessionsCount === 0 || revokingOthers}
                  onClick={() => void handleRevokeOthers()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-100 disabled:opacity-50"
                >
                  <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Đăng xuất thiết bị khác</span>
                </button>
              </div>
            </div>

            <div className="mt-4 divide-y divide-slate-100 rounded-xl border border-slate-200">
              {sessions.length === 0 ? (
                <p className="p-4 text-center text-xs text-slate-500">Chưa ghi nhận phiên nào.</p>
              ) : (
                sessions.map((item) => (
                  <div
                    key={item.session_ref}
                    className="flex flex-col gap-3 p-3.5 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="flex min-w-0 items-start gap-3">
                      <div
                        className={`mt-0.5 rounded-lg p-2 ${
                          item.scope === 'extension'
                            ? 'bg-emerald-50 text-emerald-700'
                            : 'bg-blue-50 text-[var(--color-primary)]'
                        }`}
                      >
                        {item.scope === 'extension' ? (
                          <Chrome className="h-4 w-4" aria-hidden="true" />
                        ) : (
                          <Laptop className="h-4 w-4" aria-hidden="true" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="truncate text-sm font-semibold text-slate-900">
                            {item.device_label}
                          </span>
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                              item.scope === 'extension'
                                ? 'bg-emerald-100 text-emerald-800'
                                : 'bg-slate-100 text-slate-700'
                            }`}
                          >
                            {item.scope === 'extension' ? 'Tiện ích' : 'Web'}
                          </span>
                          {item.is_current && (
                            <span className="rounded-full bg-blue-100 px-2 py-0.5 text-[10px] font-bold text-[var(--color-primary)]">
                              Phiên hiện tại
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 text-[11px] text-slate-500">
                          Đăng nhập: <span className="font-mono-num">{item.created_at > 0 ? localTime(item.created_at) : '—'}</span>
                          {' · '}
                          Hết hạn: <span className="font-mono-num">{localTime(item.expires_at)}</span>
                        </p>
                      </div>
                    </div>

                    {!item.is_current && (
                      <button
                        type="button"
                        disabled={revokingRef === item.session_ref}
                        onClick={() => void handleRevokeSession(item)}
                        className="inline-flex shrink-0 items-center justify-center gap-1 self-start rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:opacity-60 sm:self-center"
                      >
                        {revokingRef === item.session_ref ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                        ) : (
                          <span>Thu hồi</span>
                        )}
                      </button>
                    )}
                  </div>
                ))
              )}
            </div>
          </section>
        </div>
      )}

      {/* SECTION 3: DATA & PRIVACY */}
      {section === 'data' && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6">
              <div className="flex items-start gap-3">
                <span className="rounded-xl bg-blue-50 p-2.5 text-[var(--color-primary)]">
                  <Download className="h-5 w-5" aria-hidden="true" />
                </span>
                <div>
                  <h3 className="text-base font-bold text-slate-900">Xuất bản sao dữ liệu cá nhân</h3>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600">
                    Tải về tệp JSON gồm hồ sơ shop, danh sách báo cáo đã lưu và lịch sử cảnh báo (mọi token Telegram và mật khẩu đều được ẩn an toàn).
                  </p>
                  <button
                    type="button"
                    disabled={exporting}
                    onClick={() => void handleExportData()}
                    className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-[var(--color-primary)] px-4 py-2 text-xs font-semibold text-white hover:bg-blue-900 disabled:opacity-60"
                  >
                    {exporting ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <Download className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    <span>Tải dữ liệu JSON</span>
                  </button>
                </div>
              </div>
            </section>

            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6">
              <div className="flex items-start gap-3">
                <span className="rounded-xl bg-amber-50 p-2.5 text-amber-800">
                  <Trash2 className="h-5 w-5" aria-hidden="true" />
                </span>
                <div>
                  <h3 className="text-base font-bold text-slate-900">Dọn sạch kho báo cáo đã lưu</h3>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600">
                    Xóa toàn bộ <strong className="font-mono-num">{profile.reports_count}</strong> báo cáo phân tích hiện có trong lịch sử của shop. Tài khoản và gói dịch vụ vẫn hoạt động bình thường.
                  </p>
                  <button
                    type="button"
                    disabled={profile.reports_count === 0 || clearingReports}
                    onClick={() => void handleClearReports()}
                    className="mt-4 inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-4 py-2 text-xs font-semibold text-amber-900 hover:bg-amber-100 disabled:opacity-50"
                  >
                    {clearingReports ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    <span>Xóa tất cả báo cáo</span>
                  </button>
                </div>
              </div>
            </section>
          </div>

          <section className="rounded-2xl border border-red-200 bg-red-50/40 p-5 shadow-xs sm:p-6">
            <div className="flex items-start gap-3">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-red-700" aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <h3 className="text-base font-bold text-red-950">Vùng nguy hiểm — Xóa vĩnh viễn tài khoản</h3>
                <p className="mt-1 text-xs leading-relaxed text-red-900/90">
                  Khi xóa tài khoản, toàn bộ hồ sơ, báo cáo phân tích, cấu hình cảnh báo và phiên đăng nhập sẽ bị xóa vĩnh viễn khỏi hệ thống và không thể khôi phục.
                </p>

                {!canSelfDelete ? (
                  <div className="mt-4 rounded-xl border border-red-200 bg-white p-4 text-xs leading-relaxed text-slate-700">
                    {isAdmin ? (
                      <p>
                        <strong>Tài khoản Quản trị viên được bảo vệ.</strong> Bạn không thể tự xóa tài khoản chủ hệ thống trực tiếp từ giao diện web.
                      </p>
                    ) : (
                      <p>
                        <strong>Tài khoản có lịch sử đơn thanh toán đã duyệt.</strong> Để đảm bảo tính toàn vẹn dữ liệu kế toán, bạn không thể tự xóa tài khoản này. Bạn vẫn có thể dọn sạch kho báo cáo ở trên hoặc liên hệ hỗ trợ để khóa tài khoản.
                      </p>
                    )}
                  </div>
                ) : (
                  <form onSubmit={(e) => void handleDeleteAccount(e)} className="mt-4 max-w-lg space-y-3 rounded-xl border border-red-200 bg-white p-4">
                    <div>
                      <label htmlFor="del-email" className="block text-xs font-semibold text-slate-700">
                        Nhập chính xác email <span className="font-mono-num text-red-700">{profile.email}</span> để xác nhận
                      </label>
                      <input
                        id="del-email"
                        type="email"
                        required
                        value={deleteEmail}
                        onChange={(e) => setDeleteEmail(e.target.value)}
                        placeholder={profile.email}
                        className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                      />
                    </div>

                    {profile.auth_provider === 'password' && (
                      <div>
                        <label htmlFor="del-password" className="block text-xs font-semibold text-slate-700">
                          Nhập mật khẩu hiện tại
                        </label>
                        <div className="relative mt-1.5">
                          <input
                            id="del-password"
                            type={showDeletePw ? 'text' : 'password'}
                            autoComplete="current-password"
                            required
                            value={deletePassword}
                            onChange={(e) => setDeletePassword(e.target.value)}
                            className="w-full rounded-lg border border-slate-300 px-3 py-2 pr-10 text-sm"
                          />
                          <button
                            type="button"
                            onClick={() => setShowDeletePw((v) => !v)}
                            aria-label={showDeletePw ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                            className="absolute inset-y-0 right-0 grid w-10 place-items-center text-slate-500 hover:text-red-700"
                          >
                            {showDeletePw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                          </button>
                        </div>
                      </div>
                    )}

                    {deleteError && (
                      <p role="alert" className="rounded-lg bg-red-50 p-2.5 text-xs text-red-800">
                        {deleteError}
                      </p>
                    )}

                    <button
                      type="submit"
                      disabled={deletingAccount}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-60"
                    >
                      {deletingAccount ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                      ) : (
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      <span>Xóa vĩnh viễn tài khoản</span>
                    </button>
                  </form>
                )}
              </div>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
