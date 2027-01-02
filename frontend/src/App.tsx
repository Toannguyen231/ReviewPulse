import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  Camera,
  CheckCircle2,
  Chrome,
  ClipboardList,
  GitCompareArrows,
  Info,
  Megaphone,
  MessageSquareText,
  Sparkles,
  TrendingUp,
  X,
} from 'lucide-react';
import {
  adminStateChanged,
  type Shop,
  deleteSessionApi,
  fetchAdminOverview,
  fetchHealth,
  fetchSessionResult,
  fetchSessionsList,
  fetchSystemAnnouncement,
  runAnalysisStream,
  updateSession,
  updateSessionTagApi,
} from './api';
import { ActionPlanSection } from './components/ActionPlanSection';
import { AuthGate } from './components/AuthGate';
import { Sidebar, Topbar } from './components/AppShell';
import { DataIngestionPanel, SAMPLE_TEXT_LINES } from './components/DataIngestionPanel';
import { ErrorBoundary } from './components/ErrorBoundary';
import { EvidenceTable } from './components/EvidenceTable';
import { ExtensionGuideView } from './components/ExtensionGuideView';
import { HistoryView } from './components/HistoryView';
import { KpiCards } from './components/KpiCards';
import { ProductIntelligenceStrip } from './components/ProductIntelligenceStrip';
import { SupportChatWidget } from './components/SupportChatWidget';
import { UiFeedbackProvider, useUiFeedback } from './components/UiFeedback';
import type {
  AccountSection,
  AnalysisResult,
  AnalyzePayload,
  HealthResponse,
  SentimentKey,
  SkuTag,
  StreamProgressState,
  SessionSummaryItem,
  SystemAnnouncementResponse,
} from './types';
import {
  canonicalProductKey,
  reportItem,
  type NavTab,
  type SavedReportItem,
} from './utils/analytics';

const ChartsSection = lazy(() =>
  import('./components/ChartsSection').then((m) => ({ default: m.ChartsSection })),
);
const TrendChartSection = lazy(() =>
  import('./components/TrendChartSection').then((m) => ({ default: m.TrendChartSection })),
);
const CompetitorCompareView = lazy(() =>
  import('./components/CompetitorCompareView').then((m) => ({ default: m.CompetitorCompareView })),
);
const ProductProgressView = lazy(() =>
  import('./components/ProductProgressView').then((m) => ({ default: m.ProductProgressView })),
);
const VisionAnalyzerView = lazy(() =>
  import('./components/VisionAnalyzerView').then((m) => ({ default: m.VisionAnalyzerView })),
);
const OptimizerView = lazy(() =>
  import('./components/OptimizerView').then((m) => ({ default: m.OptimizerView })),
);
const AlertsView = lazy(() =>
  import('./components/AlertsView').then((m) => ({ default: m.AlertsView })),
);

const BillingView = lazy(() =>
  import('./components/BillingView').then((m) => ({ default: m.BillingView })),
);
const AdminConsoleView = lazy(() =>
  import('./components/AdminConsoleView').then((m) => ({ default: m.AdminConsoleView })),
);
const AccountSettingsView = lazy(() =>
  import('./components/AccountSettingsView').then((m) => ({ default: m.AccountSettingsView })),
);

function LoadingSection() {
  return (
    <div role="status" className="rounded-xl border border-slate-200 bg-white p-5 text-sm text-slate-600">
      Đang tải nội dung…
    </div>
  );
}

const ONBOARDING_STORAGE_KEY = 'reviewpulse_onboarding_dismissed_v1';

const TAB_META: Record<NavTab, { title: string; subtitle: string }> = {
  admin: {
    title: 'Quản trị hệ thống',
    subtitle: 'Theo dõi hoạt động, đối soát chuyển khoản và quản lý tài khoản shop',
  },
  billing: {
    title: 'Gói & thanh toán',
    subtitle: 'Xem hạn mức ngày, thời hạn gói và lịch sử thanh toán VietQR',
  },
  overview: {
    title: 'Báo cáo sản phẩm',
    subtitle: 'Tóm tắt lỗi khách chê, việc cần sửa ngay và bình luận gốc',
  },
  ingest: {
    title: 'Quét sản phẩm mới',
    subtitle: 'Dán bình luận khách hàng hoặc tải file đánh giá từ Shopee, TikTok Shop',
  },
  compare: {
    title: 'Đối thủ & Tiến độ',
    subtitle: 'Gộp 3–5 đối thủ tìm lỗ hổng thị trường hoặc đối đầu trực tiếp 2 sản phẩm',
  },
  progress: {
    title: 'Đối thủ & Tiến độ',
    subtitle: 'So sánh cùng 1 sản phẩm trước và sau khi sửa để xem tỷ lệ lỗi giảm bao nhiêu',
  },
  vision: {
    title: 'Báo cáo sản phẩm',
    subtitle: 'Soi ảnh đánh giá 1–2 sao để chốt khâu cần rà soát và lấy mẫu phản hồi',
  },
  optimizer: {
    title: 'Báo cáo sản phẩm',
    subtitle: 'Viết lại mô tả dễ chốt đơn, checklist QC kho và mẫu trả lời đánh giá xấu',
  },
  alerts: {
    title: 'Cảnh báo Telegram',
    subtitle: 'Tự động báo về điện thoại khi có từ khóa rủi ro hoặc nhiều đánh giá 1–2 sao',
  },
  history: {
    title: 'Sản phẩm đã quét',
    subtitle: 'Quản lý các báo cáo đã lưu, gắn nhãn SKU và lọc sản phẩm cần xử lý gấp',
  },
  extension: {
    title: 'Tiện ích quét 1-click',
    subtitle: 'Gom hàng trăm đánh giá trực tiếp trên Shopee, TikTok Shop không cần xuất file',
  },
  account: {
    title: 'Tài khoản & Cài đặt',
    subtitle: 'Cập nhật hồ sơ gian hàng, mật khẩu và thiết lập bảo mật tài khoản',
  },
};

function DashboardSkeleton() {
  return (
    <div className="space-y-4" aria-label="Đang tải kết quả phân tích">
      <div className="h-28 animate-pulse rounded-xl border border-slate-200 bg-white p-4" />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[1, 2, 3, 4].map((idx) => (
          <div
            key={idx}
            className="h-28 animate-pulse rounded-xl border border-slate-200 bg-white p-4"
          >
            <div className="h-3 w-1/2 rounded bg-slate-200" />
            <div className="mt-4 h-7 w-1/3 rounded bg-slate-200" />
            <div className="mt-3 h-3 w-3/4 rounded bg-slate-100" />
          </div>
        ))}
      </div>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="h-72 animate-pulse rounded-xl border border-slate-200 bg-white lg:col-span-7" />
        <div className="h-72 animate-pulse rounded-xl border border-slate-200 bg-white lg:col-span-5" />
      </div>
    </div>
  );
}

export default function App() {
  return (
    <UiFeedbackProvider>
      <AuthGate>
        {(shop, signOut) => <Dashboard key={shop.id} shop={shop} signOut={signOut} />}
      </AuthGate>
    </UiFeedbackProvider>
  );
}

async function fetchReportItems(items: SessionSummaryItem[]): Promise<SavedReportItem[]> {
  const settled = await Promise.allSettled(
    items.map(async (item) => reportItem(await fetchSessionResult(item.session_id), item.created_at)),
  );
  return settled
    .filter((entry): entry is PromiseFulfilledResult<SavedReportItem> => entry.status === 'fulfilled')
    .map((entry) => entry.value);
}

function Dashboard({ shop, signOut }: { shop: Shop; signOut: () => void }) {
  const { confirm, toast } = useUiFeedback();
  const isAdmin = shop.role === 'admin';
  const searchParams = new URLSearchParams(window.location.search);
  const hasSessionQuery = Boolean(searchParams.get('session')?.trim());
  const requestedTab = searchParams.get('tab');
  const [activeTab, setActiveTab] = useState<NavTab>(() =>
    requestedTab === 'vision'
      ? 'vision'
      : hasSessionQuery
        ? 'overview'
        : requestedTab === 'extension'
          ? 'extension'
          : requestedTab === 'account'
            ? 'account'
            : isAdmin
              ? 'admin'
              : 'overview',
  );
  const [overviewSubTab, setOverviewSubTab] = useState<'summary' | 'details'>('summary');
  const [accountSection, setAccountSection] = useState<AccountSection>('profile');
  const [progressProductKey, setProgressProductKey] = useState<string | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [onboardingDismissed, setOnboardingDismissed] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(ONBOARDING_STORAGE_KEY) === '1';
    } catch {
      return false;
    }
  });

  const dismissOnboarding = () => {
    setOnboardingDismissed(true);
    try {
      window.localStorage.setItem(ONBOARDING_STORAGE_KEY, '1');
    } catch {
      // Ignore storage quota / privacy mode errors
    }
  };

  const openAccount = (section: AccountSection = 'profile') => {
    setAccountSection(section);
    setActiveTab('account');
  };

  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [announcement, setAnnouncement] = useState<SystemAnnouncementResponse | null>(null);
  const [dismissedBannerKey, setDismissedBannerKey] = useState<string>('');
  const [pendingOrdersCount, setPendingOrdersCount] = useState<number>(0);
  const [result, setResult] = useState<AnalysisResult | null>(null);
  const [history, setHistory] = useState<SavedReportItem[]>([]);
  const [remaining, setRemaining] = useState<SessionSummaryItem[]>([]);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [progress, setProgress] = useState<StreamProgressState | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const [selectedSentiment, setSelectedSentiment] = useState<SentimentKey | 'all'>('all');
  const [tableView, setTableView] = useState<'valid' | 'spam'>('valid');

  useEffect(() => {
    let active = true;
    fetchHealth()
      .then((h) => {
        if (active) setHealth(h);
      })
      .catch(() => {
        if (active) setHealth(null);
      });

    const sessionId = new URLSearchParams(window.location.search).get('session')?.trim();
    setLoading(true);
    async function restore() {
      try {
        const summaries = await fetchSessionsList();
        if (!active) return;
        const first = summaries.slice(0, 6);
        const items = await fetchReportItems(first);
        if (!active) return;
        setHistory(items);
        setRemaining(summaries.slice(first.length));
        if (!sessionId) {
          setResult(items[0]?.result ?? null);
          return;
        }
        const item = items.find((entry) => entry.id === sessionId);
        const selected = item?.result ?? await fetchSessionResult(sessionId);
        if (active) {
          setResult(selected);
          window.history.replaceState(null, '', window.location.pathname);
        }
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : 'Không tải được báo cáo của shop.');
      } finally {
        if (active) setLoading(false);
      }
    }
    void restore();

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    const syncPlatformState = () => {
      fetchSystemAnnouncement()
        .then((a) => {
          if (active) setAnnouncement(a);
        })
        .catch(() => {
          if (active) setAnnouncement(null);
        });
      if (isAdmin) {
        fetchAdminOverview()
          .then((ov) => {
            if (active) setPendingOrdersCount(ov.pending_orders);
          })
          .catch(() => {
            // Ignore transient poll errors
          });
      }
    };
    syncPlatformState();
    window.addEventListener(adminStateChanged, syncPlatformState);
    return () => {
      active = false;
      window.removeEventListener(adminStateChanged, syncPlatformState);
    };
  }, [isAdmin]);

  async function loadMore() {
    setLoadingMore(true);
    try {
      const items = await fetchReportItems(remaining.slice(0, 6));
      setHistory((old) => [...old, ...items]);
      setRemaining((old) => old.slice(6));
    } catch {
      setError('Không tải được các báo cáo cũ hơn. Hãy tải lại trang.');
    } finally {
      setLoadingMore(false);
    }
  }

  const handleAnalyze = async (payload: AnalyzePayload) => {
    if (loading) return;
    setError(null);
    setLoading(true);
    setSelectedCategory(null);
    setSelectedSentiment('all');
    setTableView('valid');
    setProgress({
      step: 'cleaning',
      progress: 8,
      message: 'Đang gửi dữ liệu tới hệ thống phân tích...',
    });

    try {
      const data = await runAnalysisStream(payload, (st) => setProgress(st));
      setResult(data);
      setHistory((items) => [reportItem(data), ...items]);
      window.history.replaceState(null, '', window.location.pathname);
      setOverviewSubTab('summary');
      setActiveTab('overview');
      toast.success(
        'Hoàn tất phân tích đánh giá!',
        `${data.kpis.valid_reviews} đánh giá hợp lệ (đã lọc ${data.kpis.spam_filtered_count} bình luận rác).`,
      );
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : 'Không thể kết nối máy chủ phân tích. Vui lòng kiểm tra kết nối mạng và thử lại.';
      setError(message);
      toast.error('Phân tích thất bại', message);
    } finally {
      setLoading(false);
    }
  };

  const allCategories = useMemo(() => {
    if (!result) return [];
    const set = new Set<string>();
    result.reviews.forEach((r) => r.categories.forEach((c) => set.add(c)));
    return Array.from(set);
  }, [result]);

  const currentProductTrack = useMemo(() => {
    if (!result) return { key: '', count: 0 };
    const { key } = canonicalProductKey(result.source_url, result.product_title);
    const matchingIds = new Set<string>();
    if (result.session_id) matchingIds.add(result.session_id);
    history.forEach((item) => {
      const k = canonicalProductKey(item.result.source_url, item.productTitle).key;
      if (k === key) matchingIds.add(item.id);
    });
    return { key, count: matchingIds.size };
  }, [result, history]);

  const scrollToTable = () => {
    document
      .getElementById('evidence-table-section')
      ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleOpenSavedReport = (item: SavedReportItem) => {
    setResult(item.result);
    setSelectedCategory(null);
    setSelectedSentiment('all');
    setTableView('valid');
    setOverviewSubTab('summary');
    setActiveTab('overview');
  };

  const handleChangeReportTag = async (id: string, skuTag: SkuTag) => {
    const prevHistory = history;
    const prevResult = result;
    setHistory((items) =>
      items.map((item) =>
        item.id === id ? { ...item, result: { ...item.result, sku_tag: skuTag } } : item,
      ),
    );
    setResult((curr) => (curr && curr.session_id === id ? { ...curr, sku_tag: skuTag } : curr));
    try {
      await updateSessionTagApi(id, skuTag);
      toast.success('Đã cập nhật nhãn SKU');
    } catch {
      setHistory(prevHistory);
      setResult(prevResult);
      toast.error('Không thể lưu nhãn SKU', 'Hãy thử lại sau vài giây.');
    }
  };

  const handleDeleteSavedReport = async (id: string) => {
    const target = history.find((item) => item.id === id);
    const accepted = await confirm({
      tone: 'danger',
      title: 'Xóa báo cáo khỏi kho của shop',
      description:
        'Báo cáo phân tích này sẽ bị xóa vĩnh viễn khỏi kho lưu trữ của shop và không thể khôi phục.',
      details: target
        ? [
            { label: 'Sản phẩm', value: target.productTitle },
            {
              label: 'Số đánh giá hợp lệ',
              value: String(target.result.kpis.valid_reviews),
              mono: true,
            },
          ]
        : undefined,
      confirmLabel: 'Xóa vĩnh viễn',
      cancelLabel: 'Giữ lại',
    });
    if (!accepted) return;

    try {
      await deleteSessionApi(id);
      setHistory((items) => items.filter((item) => item.id !== id));
      setRemaining((items) => items.filter((item) => item.session_id !== id));
      setResult((current) => (current?.session_id === id ? null : current));
      toast.success('Đã xóa báo cáo khỏi kho của shop');
    } catch {
      setError('Không thể xóa báo cáo. Hãy tải lại trang và thử lại.');
      toast.error('Không thể xóa báo cáo', 'Hãy tải lại trang và thử lại.');
    }
  };

  const meta = TAB_META[activeTab];

  return (
    <div className="min-h-screen bg-[var(--color-background)] text-[var(--color-body)]">
      <Sidebar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        onOpenAccount={openAccount}
        email={shop.email}
        displayName={shop.display_name}
        isAdmin={isAdmin}
        plan={shop.plan}
        pendingOrdersCount={pendingOrdersCount}
        onSignOut={signOut}
        historyCount={history.length + remaining.length}
        hasLiveResult={Boolean(result)}
        health={health}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="rp-print-main flex min-h-screen flex-col lg:pl-64">
        <Topbar
          title={meta.title}
          subtitle={meta.subtitle}
          loading={loading}
          email={shop.email}
          displayName={shop.display_name}
          accountActive={activeTab === 'account'}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
          onGoIngest={() => setActiveTab('ingest')}
          onOpenAccount={() => openAccount('profile')}
        />

        <main className="mx-auto w-full max-w-[1400px] flex-1 space-y-5 px-4 pt-5 pb-20 sm:px-6">
          {announcement?.enabled &&
            announcement.message &&
            dismissedBannerKey !== `${announcement.tone}:${announcement.title}:${announcement.message}` && (
              <div
                role="status"
                className={`flex items-start justify-between gap-3 rounded-xl border px-4 py-3 text-xs sm:text-sm ${
                  announcement.tone === 'warning'
                    ? 'border-amber-300 bg-amber-50 text-amber-950'
                    : announcement.tone === 'promo'
                      ? 'border-emerald-300 bg-emerald-50 text-emerald-950'
                      : 'border-blue-200 bg-blue-50 text-blue-950'
                }`}
              >
                <div className="flex min-w-0 items-start gap-2.5">
                  {announcement.tone === 'warning' ? (
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
                  ) : announcement.tone === 'promo' ? (
                    <Megaphone className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />
                  ) : (
                    <Info className="mt-0.5 h-4 w-4 shrink-0 text-blue-700" aria-hidden="true" />
                  )}
                  <p className="leading-relaxed">
                    {announcement.title && (
                      <strong className="mr-1.5 font-bold">{announcement.title}:</strong>
                    )}
                    <span>{announcement.message}</span>
                  </p>
                </div>
                <button
                  type="button"
                  aria-label="Ẩn thông báo hệ thống"
                  onClick={() =>
                    setDismissedBannerKey(
                      `${announcement.tone}:${announcement.title}:${announcement.message}`,
                    )
                  }
                  className="cursor-pointer rounded-md p-1 opacity-70 hover:bg-black/5 hover:opacity-100"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            )}

          {/* Global inline progress / error banner when running from non-ingest tabs */}
          {activeTab !== 'ingest' && (loading || error) && (
            <div className="space-y-2">
              {loading && progress && (
                <div className="rounded-xl border border-blue-200 bg-blue-50/80 p-3.5">
                  <div className="flex items-center justify-between gap-2 text-xs font-semibold text-[var(--color-heading)]">
                    <span>{progress.message}</span>
                    <span className="font-mono-num">{progress.progress}%</span>
                  </div>
                  <div
                    role="progressbar"
                    aria-label="Tiến độ phân tích đánh giá"
                    aria-valuenow={Math.min(100, Math.max(5, progress.progress))}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    className="mt-2 h-2 w-full overflow-hidden rounded-full bg-blue-100"
                  >
                    <div
                      className="h-full rounded-full bg-[var(--color-primary)] transition-all duration-300"
                      style={{ width: `${Math.min(100, Math.max(5, progress.progress))}%` }}
                    />
                  </div>
                </div>
              )}
              {error && (
                <div
                  role="alert"
                  className="flex items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800"
                >
                  <span>{error}</span>
                  <button
                    type="button"
                    onClick={() => setError(null)}
                    className="font-semibold underline"
                  >
                    Đóng
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Onboarding Checklist for brand-new accounts */}
          {!isAdmin &&
            !loading &&
            history.length === 0 &&
            !onboardingDismissed &&
            activeTab !== 'billing' &&
            activeTab !== 'account' && (
              <section
                aria-label="Hướng dẫn nhanh 3 bước cho người mới"
                className="rounded-xl border border-blue-200 bg-blue-50/50 p-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-[var(--color-primary)]" aria-hidden="true" />
                    <p className="text-xs font-bold text-slate-900 sm:text-sm">
                      Làm quen ReviewPulse VN trong 3 bước
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={dismissOnboarding}
                    aria-label="Ẩn hướng dẫn người mới"
                    className="inline-flex cursor-pointer items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-slate-500 transition-colors hover:bg-blue-100/70 hover:text-slate-800"
                  >
                    <span>Ẩn</span>
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>

                <ol className="mt-3 grid grid-cols-1 gap-2.5 md:grid-cols-3">
                  <li>
                    <button
                      type="button"
                      onClick={() => void handleAnalyze({ kind: 'text', rawText: SAMPLE_TEXT_LINES })}
                      className="flex h-full w-full cursor-pointer items-start gap-2.5 rounded-lg border border-blue-100 bg-white p-3 text-left transition-colors hover:border-blue-300"
                    >
                      <span className="font-mono-num inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[var(--color-primary)] text-[11px] font-bold text-white">
                        1
                      </span>
                      <span className="text-xs leading-relaxed text-slate-700">
                        <strong className="block font-semibold text-slate-900">
                          Xem thử báo cáo mẫu hoặc dán vài bình luận
                        </strong>
                        Bấm để chạy mẫu 12 đánh giá ngay.
                      </span>
                    </button>
                  </li>
                  <li>
                    <button
                      type="button"
                      onClick={() => setActiveTab('compare')}
                      className="flex h-full w-full cursor-pointer items-start gap-2.5 rounded-lg border border-blue-100 bg-white p-3 text-left transition-colors hover:border-blue-300"
                    >
                      <span className="font-mono-num inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-slate-200 text-[11px] font-bold text-slate-700">
                        2
                      </span>
                      <span className="text-xs leading-relaxed text-slate-700">
                        <strong className="block font-semibold text-slate-900">
                          Soi gộp 3–5 đối thủ lấy Ảnh bìa &amp; Hook TikTok
                        </strong>
                        Hoặc tối ưu mô tả &amp; xuất link báo cáo công khai.
                      </span>
                    </button>
                  </li>
                  <li>
                    <button
                      type="button"
                      onClick={() => setActiveTab('extension')}
                      className="flex h-full w-full cursor-pointer items-start gap-2.5 rounded-lg border border-blue-100 bg-white p-3 text-left transition-colors hover:border-blue-300"
                    >
                      <span className="font-mono-num inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-slate-200 text-[11px] font-bold text-slate-700">
                        3
                      </span>
                      <span className="text-xs leading-relaxed text-slate-700">
                        <strong className="block font-semibold text-slate-900">
                          Cài tiện ích quét 1-click trên Shopee / TikTok
                        </strong>
                        Gom trăm đánh giá thật chỉ với 1 bấm.
                      </span>
                    </button>
                  </li>
                </ol>
              </section>
            )}

          {/* Contextual Sub-tabs: Báo cáo sản phẩm (4 sub-tabs) */}
          {(activeTab === 'vision' ||
            activeTab === 'optimizer' ||
            (activeTab === 'overview' && Boolean(result))) && (
            <nav
              aria-label="Các mục trong báo cáo sản phẩm"
              className="overflow-x-auto pb-0.5 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            >
              <div className="inline-flex min-w-full items-center gap-1 rounded-xl border border-slate-200 bg-white p-1 shadow-xs sm:min-w-0">
                {[
                  {
                    key: 'summary',
                    label: 'Tóm tắt & Việc cần làm',
                    icon: ClipboardList,
                    active: activeTab === 'overview' && overviewSubTab === 'summary',
                    onClick: () => {
                      setOverviewSubTab('summary');
                      setActiveTab('overview');
                    },
                  },
                  {
                    key: 'details',
                    label: 'Biểu đồ & Bằng chứng',
                    icon: BarChart3,
                    active: activeTab === 'overview' && overviewSubTab === 'details',
                    onClick: () => {
                      setOverviewSubTab('details');
                      setActiveTab('overview');
                    },
                  },
                  {
                    key: 'vision',
                    label: 'Soi ảnh 1–2 sao',
                    icon: Camera,
                    active: activeTab === 'vision',
                    onClick: () => setActiveTab('vision'),
                  },
                  {
                    key: 'optimizer',
                    label: 'Sửa mô tả & CSKH',
                    icon: MessageSquareText,
                    active: activeTab === 'optimizer',
                    onClick: () => setActiveTab('optimizer'),
                  },
                ].map((tab) => {
                  const Icon = tab.icon;
                  return (
                    <button
                      key={tab.key}
                      type="button"
                      onClick={tab.onClick}
                      aria-current={tab.active ? 'page' : undefined}
                      className={`inline-flex shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-2 text-xs font-semibold transition-colors sm:text-[13px] ${
                        tab.active
                          ? 'bg-[var(--color-primary)] text-white shadow-xs'
                          : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>{tab.label}</span>
                    </button>
                  );
                })}
              </div>
            </nav>
          )}

          {/* Contextual Sub-tabs: Đối thủ & Tiến độ (2 sub-tabs) */}
          {(activeTab === 'compare' || activeTab === 'progress') && (
            <nav
              aria-label="Các mục trong Đối thủ và Tiến độ"
              className="overflow-x-auto pb-0.5 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            >
              <div className="inline-flex min-w-full items-center gap-1 rounded-xl border border-slate-200 bg-white p-1 shadow-xs sm:min-w-0">
                <button
                  type="button"
                  onClick={() => setActiveTab('compare')}
                  aria-current={activeTab === 'compare' ? 'page' : undefined}
                  className={`inline-flex shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors sm:text-[13px] ${
                    activeTab === 'compare'
                      ? 'bg-[var(--color-primary)] text-white shadow-xs'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  <GitCompareArrows className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>Soi đối thủ &amp; Ngành</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('progress')}
                  aria-current={activeTab === 'progress' ? 'page' : undefined}
                  className={`inline-flex shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors sm:text-[13px] ${
                    activeTab === 'progress'
                      ? 'bg-[var(--color-primary)] text-white shadow-xs'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  <TrendingUp className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>Theo dõi Trước – Sau</span>
                </button>
              </div>
            </nav>
          )}

          {/* TAB 1: OVERVIEW BI DASHBOARD */}
          {activeTab === 'overview' && (
            <>
              {loading && !result && <DashboardSkeleton />}

              {result && (
                <div
                  className={`space-y-5 transition-opacity duration-200 ${
                    loading ? 'opacity-60' : 'opacity-100'
                  }`}
                >
                  {overviewSubTab === 'summary' ? (
                    <>
                      <ProductIntelligenceStrip
                        result={result}
                        onCompareThis={() => setActiveTab('compare')}
                        onOpenVision={() => setActiveTab('vision')}
                        onOpenOptimizer={() => setActiveTab('optimizer')}
                        repeatScanCount={currentProductTrack.count}
                        onOpenProgress={() => {
                          setProgressProductKey(currentProductTrack.key);
                          setActiveTab('progress');
                        }}
                      />

                      <ActionPlanSection result={result} />

                      <div className="flex flex-col items-start justify-between gap-3 rounded-xl border border-slate-200 bg-white px-5 py-4 shadow-xs sm:flex-row sm:items-center">
                        <div>
                          <p className="text-sm font-bold text-slate-900">
                            Cần kiểm tra số liệu chi tiết &amp; từng bình luận gốc?
                          </p>
                          <p className="mt-0.5 text-xs text-slate-500">
                            Xem đầy đủ biểu đồ nhóm lỗi, xu hướng theo thời gian và danh sách bình luận đã lọc rác.
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setOverviewSubTab('details');
                            window.scrollTo({ top: 0, behavior: 'smooth' });
                          }}
                          className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-4 py-2 text-xs font-bold text-[var(--color-primary)] transition-colors hover:bg-blue-100"
                        >
                          <span>Xem chi tiết biểu đồ &amp; bình luận gốc</span>
                          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </>
                  ) : (
                    <>
                      <KpiCards
                        kpis={result.kpis}
                        onInspectSpam={() => {
                          setTableView('spam');
                          scrollToTable();
                        }}
                        onSelectTopPain={(cat) => {
                          setTableView('valid');
                          setSelectedCategory(cat);
                          scrollToTable();
                        }}
                      />

                      <ErrorBoundary key={`charts-${result.session_id || 'live'}`} scope="section">
                        <Suspense fallback={<LoadingSection />}>
                          <ChartsSection
                            painPoints={result.pain_points}
                            sentiments={result.sentiments}
                            selectedCategory={selectedCategory}
                            onSelectCategory={(cat) => {
                              setTableView('valid');
                              setSelectedCategory(cat);
                              if (cat) scrollToTable();
                            }}
                            onSelectSentiment={(sent) => {
                              setTableView('valid');
                              setSelectedSentiment(sent);
                              scrollToTable();
                            }}
                          />
                          <TrendChartSection
                            trends={result.trends}
                            painPoints={result.pain_points}
                          />
                        </Suspense>
                      </ErrorBoundary>

                      <EvidenceTable
                        reviews={result.reviews}
                        filteredSpam={result.filtered_spam}
                        categories={allCategories}
                        activeView={tableView}
                        onViewChange={setTableView}
                        selectedCategory={selectedCategory}
                        onSelectCategory={setSelectedCategory}
                        selectedSentiment={selectedSentiment}
                        onSelectSentiment={setSelectedSentiment}
                      />
                    </>
                  )}
                </div>
              )}

              {!loading && !result && (
                <section className="rounded-2xl border border-slate-200 bg-white px-6 py-8 shadow-xs sm:px-10 sm:py-10">
                  <div className="mx-auto max-w-2xl text-center">
                    <div className="mx-auto mb-3.5 flex h-12 w-12 items-center justify-center rounded-xl bg-blue-50 text-[var(--color-primary)]">
                      <BarChart3 className="h-6 w-6" aria-hidden="true" />
                    </div>
                    <h2 className="text-xl font-bold text-slate-900">
                      Tìm hàng Win từ nỗi đau đối thủ &amp; chẩn đoán lỗi giảm hoàn hàng
                    </h2>
                    <p className="mt-1.5 text-sm leading-relaxed text-slate-500">
                      ReviewPulse tự lọc review nhận xu, soi gộp 3–5 đối thủ lấy 4 brief ảnh bìa Shopee, kịch bản video 35s TikTok &amp; thẻ xử lý từ chối Livestream, đồng thời chỉ rõ lỗi cần sửa trên sản phẩm của shop bạn.
                    </p>
                  </div>

                  {/* Primary CTA: 1-click sample report */}
                  <div className="mx-auto mt-6 max-w-xl">
                    <button
                      type="button"
                      disabled={loading}
                      onClick={() => void handleAnalyze({ kind: 'text', rawText: SAMPLE_TEXT_LINES })}
                      className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[var(--color-primary)] px-5 py-3.5 text-sm font-bold text-white shadow-sm transition-colors hover:bg-blue-900 disabled:opacity-60"
                    >
                      <Sparkles className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>Xem thử báo cáo mẫu ngay (1 click)</span>
                      <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                    </button>
                    <p className="mt-2 text-center text-xs text-slate-500">
                      Chạy thử 12 đánh giá mẫu có sẵn — thấy ngay Điểm sức khỏe, Top lỗi và nút xuất link công khai.
                    </p>
                  </div>

                  {/* Three secondary paths */}
                  <div className="mx-auto mt-6 grid max-w-3xl grid-cols-1 gap-3.5 sm:grid-cols-3">
                    <button
                      type="button"
                      onClick={() => setActiveTab('compare')}
                      className="flex cursor-pointer items-start gap-3 rounded-xl border border-amber-200 bg-amber-50/50 p-4 text-left transition-colors hover:border-amber-300 hover:bg-amber-50"
                    >
                      <span className="mt-0.5 rounded-lg bg-amber-100 p-2 text-amber-800">
                        <GitCompareArrows className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <div>
                        <span className="block text-sm font-bold text-slate-900">
                          Soi gộp 3–5 đối thủ
                        </span>
                        <span className="mt-0.5 block text-xs leading-relaxed text-slate-600">
                          Lấy bảng nhiệt tử huyệt, 3 góc ảnh bìa Shopee &amp; 3 hook TikTok 3 giây.
                        </span>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => setActiveTab('ingest')}
                      className="flex cursor-pointer items-start gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4 text-left transition-colors hover:border-blue-300 hover:bg-blue-50/40"
                    >
                      <span className="mt-0.5 rounded-lg bg-blue-100 p-2 text-[var(--color-primary)]">
                        <ClipboardList className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <div>
                        <span className="block text-sm font-bold text-slate-900">
                          Dán bình luận / Tải file
                        </span>
                        <span className="mt-0.5 block text-xs leading-relaxed text-slate-600">
                          Chẩn đoán lỗi 1–2 sao từ CSV, Excel hoặc bình luận copy trực tiếp.
                        </span>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => setActiveTab('extension')}
                      className="flex cursor-pointer items-start gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4 text-left transition-colors hover:border-blue-300 hover:bg-blue-50/40"
                    >
                      <span className="mt-0.5 rounded-lg bg-emerald-100 p-2 text-emerald-700">
                        <Chrome className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <div>
                        <span className="block text-sm font-bold text-slate-900">
                          Tiện ích quét 1-click
                        </span>
                        <span className="mt-0.5 block text-xs leading-relaxed text-slate-600">
                          Gom đánh giá Shopee / TikTok trực tiếp trên trang sản phẩm.
                        </span>
                      </div>
                    </button>
                  </div>
                </section>
              )}
            </>
          )}

          {/* TAB 2: DATA INGESTION */}
          {activeTab === 'ingest' && (
            <DataIngestionPanel
              loading={loading}
              progress={progress}
              error={error}
              onClearError={() => setError(null)}
              onAnalyze={handleAnalyze}
              onOpenExtension={() => setActiveTab('extension')}
            />
          )}

          <ErrorBoundary key={`tab-${activeTab}`} scope="section">
            <Suspense fallback={<LoadingSection />}>
              {isAdmin && activeTab === 'admin' && <AdminConsoleView />}
              {!isAdmin && activeTab === 'billing' && <BillingView />}
              {activeTab === 'compare' && (
                <CompetitorCompareView
                  currentResult={result}
                  history={history}
                  onGoIngest={() => setActiveTab('ingest')}
                />
              )}
              {activeTab === 'progress' && (
                <ProductProgressView
                  currentResult={result}
                  history={history}
                  initialProductKey={progressProductKey}
                  onOpenReport={handleOpenSavedReport}
                  onGoIngest={() => setActiveTab('ingest')}
                />
              )}
              {activeTab === 'vision' && (
                <VisionAnalyzerView
                  result={result}
                  history={history}
                  onOpenExtension={() => setActiveTab('extension')}
                />
              )}
              {activeTab === 'optimizer' && (
                <OptimizerView
                  result={result}
                  onGoIngest={() => setActiveTab('ingest')}
                />
              )}
              {activeTab === 'alerts' && (
                <AlertsView
                  activeSessionId={result?.session_id}
                  onOpenExtension={() => setActiveTab('extension')}
                />
              )}
              {activeTab === 'account' && (
                <AccountSettingsView
                  initialSection={accountSection}
                  onSectionChange={setAccountSection}
                  onNavigateTab={setActiveTab}
                  onReportsCleared={() => {
                    setHistory([]);
                    setRemaining([]);
                    setResult(null);
                  }}
                  onAccountDeleted={() => updateSession(null)}
                />
              )}
            </Suspense>
          </ErrorBoundary>

          {/* TAB 7: REPORT HISTORY */}
          {activeTab === 'history' && (
            <HistoryView
              history={history}
              activeSessionId={result?.session_id}
              onOpenReport={handleOpenSavedReport}
              onCompareReport={(item) => {
                setResult(item.result);
                setActiveTab('compare');
              }}
              onTrackProgress={(productKey) => {
                setProgressProductKey(productKey);
                setActiveTab('progress');
              }}
              onChangeTag={handleChangeReportTag}
              onDeleteReport={handleDeleteSavedReport}
              onGoIngest={() => setActiveTab('ingest')}
            />
          )}

          {activeTab === 'history' && remaining.length > 0 && (
            <button type="button" disabled={loadingMore} onClick={loadMore}
              className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-blue-800 disabled:opacity-60">
              {loadingMore ? 'Đang tải…' : `Tải thêm báo cáo (còn ${remaining.length})`}
            </button>
          )}

          {/* TAB 8: CHROME EXTENSION GUIDE */}
          {activeTab === 'extension' && <ExtensionGuideView />}
        </main>
      </div>

      <SupportChatWidget
        activeTab={activeTab}
        activeSessionId={result?.session_id}
        activeProductTitle={result?.product_title}
        onNavigateTab={setActiveTab}
      />
    </div>
  );
}
