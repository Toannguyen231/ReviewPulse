import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, BarChart3, Chrome, Info, Megaphone, UploadCloud, X } from 'lucide-react';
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
} from './api';
import { ActionPlanSection } from './components/ActionPlanSection';
import { AuthGate } from './components/AuthGate';
import { Sidebar, Topbar } from './components/AppShell';
import { DataIngestionPanel } from './components/DataIngestionPanel';
import { ErrorBoundary } from './components/ErrorBoundary';
import { EvidenceTable } from './components/EvidenceTable';
import { ExtensionGuideView } from './components/ExtensionGuideView';
import { HistoryView } from './components/HistoryView';
import { KpiCards } from './components/KpiCards';
import { ProductIntelligenceStrip } from './components/ProductIntelligenceStrip';
import { UiFeedbackProvider, useUiFeedback } from './components/UiFeedback';
import type {
  AccountSection,
  AnalysisResult,
  AnalyzePayload,
  HealthResponse,
  SentimentKey,
  StreamProgressState,
  SessionSummaryItem,
  SystemAnnouncementResponse,
} from './types';
import {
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

const TAB_META: Record<NavTab, { title: string; subtitle: string }> = {
  admin: {
    title: 'Quản trị hệ thống',
    subtitle: 'Theo dõi hoạt động, đối soát chuyển khoản và quản lý tài khoản shop',
  },
  billing: {
    title: 'Gói & thanh toán',
    subtitle: 'Hạn mức, thời hạn sử dụng và lịch sử thanh toán của shop',
  },
  overview: {
    title: 'Tổng quan sản phẩm',
    subtitle: 'Điểm sức khỏe đánh giá, phân bổ sao, nhóm lỗi nổi bật và trích dẫn bằng chứng gốc',
  },
  ingest: {
    title: 'Nạp & Quét dữ liệu đánh giá',
    subtitle: 'Tải file CSV/Excel từ Shopee, TikTok Shop hoặc dán danh sách bình luận để phân tích',
  },
  compare: {
    title: 'So sánh đối thủ',
    subtitle: 'Đối chiếu tỷ lệ lỗi và điểm sức khỏe đánh giá giữa sản phẩm của bạn và đối thủ',
  },
  vision: {
    title: 'Soi ảnh lỗi thực tế',
    subtitle: 'Đọc ảnh đánh giá 1–2 sao để phát hiện lỗi sản phẩm, móp hộp và đối chiếu bình luận khách hàng',
  },
  optimizer: {
    title: 'Tối ưu mô tả & CSKH',
    subtitle: 'Chấm điểm, viết lại mô tả chuẩn SEO và soạn mẫu trả lời đánh giá 1–2 sao',
  },
  alerts: {
    title: 'Cảnh báo tự động',
    subtitle: 'Nhận thông báo tức thì qua Telegram khi tỷ lệ đánh giá tiêu cực tăng bất thường',
  },
  history: {
    title: 'Kho báo cáo của shop',
    subtitle: 'Quản lý lịch sử các sản phẩm đã phân tích để tra cứu nhanh hoặc so sánh',
  },
  extension: {
    title: 'Tiện ích Chrome',
    subtitle: 'Gom nhiều trang đánh giá trực tiếp trên Shopee / TikTok Shop mà không cần xuất file',
  },
  account: {
    title: 'Tài khoản & Cài đặt',
    subtitle: 'Quản lý hồ sơ gian hàng, mật khẩu, phiên đăng nhập và quyền riêng tư dữ liệu',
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
    hasSessionQuery
      ? 'overview'
      : requestedTab === 'extension'
        ? 'extension'
        : requestedTab === 'account'
          ? 'account'
          : isAdmin
            ? 'admin'
            : 'overview',
  );
  const [accountSection, setAccountSection] = useState<AccountSection>('profile');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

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
    setActiveTab('overview');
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
        hasLiveResult={result?.mode === 'gemini_live'}
        health={health}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="flex min-h-screen flex-col lg:pl-64">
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

        <main className="mx-auto w-full max-w-[1400px] flex-1 space-y-5 px-4 py-5 sm:px-6">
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
                  <ProductIntelligenceStrip
                    result={result}
                    onCompareThis={() => setActiveTab('compare')}
                  />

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

                  <ActionPlanSection result={result} />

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
                </div>
              )}

              {!loading && !result && (
                <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs sm:p-8">
                  <div className="mx-auto max-w-2xl text-center">
                    <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-blue-50 text-[var(--color-primary)]">
                      <BarChart3 className="h-6 w-6" aria-hidden="true" />
                    </div>
                    <h2 className="text-lg font-bold text-slate-900">
                      Tạo báo cáo phân tích đầu tiên trong 30 giây
                    </h2>
                    <p className="mt-1 text-sm text-slate-500">
                      Nạp đánh giá từ sản phẩm của bạn hoặc đối thủ để xem khách khen gì, chê gì và cần sửa ngay điểm nào.
                    </p>
                  </div>

                  {/* 3-step quick-start guide */}
                  <div className="mx-auto mt-5 grid max-w-3xl grid-cols-1 gap-3 rounded-xl border border-blue-100 bg-blue-50/40 p-3.5 text-left sm:grid-cols-3">
                    <div className="flex items-start gap-2.5">
                      <span className="font-mono-num inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--color-primary)] text-xs font-bold text-white">
                        1
                      </span>
                      <div className="text-xs">
                        <p className="font-bold text-slate-900">Nạp hoặc quét đánh giá</p>
                        <p className="mt-0.5 text-slate-600">Dán bình luận, tải CSV/Excel hoặc quét trên Shopee.</p>
                      </div>
                    </div>
                    <div className="flex items-start gap-2.5">
                      <span className="font-mono-num inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--color-primary)] text-xs font-bold text-white">
                        2
                      </span>
                      <div className="text-xs">
                        <p className="font-bold text-slate-900">Tự động lọc rác &amp; chấm lỗi</p>
                        <p className="mt-0.5 text-slate-600">Loại bỏ câu nhận xu, thống kê chính xác từng nhóm lỗi.</p>
                      </div>
                    </div>
                    <div className="flex items-start gap-2.5">
                      <span className="font-mono-num inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--color-primary)] text-xs font-bold text-white">
                        3
                      </span>
                      <div className="text-xs">
                        <p className="font-bold text-slate-900">Nhận kế hoạch sửa ngay</p>
                        <p className="mt-0.5 text-slate-600">Đề xuất tối ưu sản phẩm, mô tả chốt đơn và mẫu CSKH.</p>
                      </div>
                    </div>
                  </div>

                  <div className="mx-auto mt-5 grid max-w-3xl grid-cols-1 gap-4 md:grid-cols-2">
                    <button
                      type="button"
                      onClick={() => setActiveTab('ingest')}
                      className="flex cursor-pointer flex-col items-start rounded-xl border border-slate-200 bg-slate-50/60 p-4 text-left transition-colors hover:border-blue-300 hover:bg-blue-50/40"
                    >
                      <span className="rounded-lg bg-blue-100 p-2 text-[var(--color-primary)]">
                        <UploadCloud className="h-4 w-4" />
                      </span>
                      <span className="mt-3 text-sm font-bold text-slate-900">
                        Dán bình luận hoặc tải tệp CSV / Excel
                      </span>
                      <span className="mt-1 text-xs text-slate-600">
                        Có sẵn nút tải file CSV mẫu và chèn nhanh bình luận để chạy thử ngay trong 30 giây.
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setActiveTab('extension')}
                      className="flex cursor-pointer flex-col items-start rounded-xl border border-slate-200 bg-slate-50/60 p-4 text-left transition-colors hover:border-blue-300 hover:bg-blue-50/40"
                    >
                      <span className="rounded-lg bg-emerald-100 p-2 text-emerald-700">
                        <Chrome className="h-4 w-4" />
                      </span>
                      <span className="mt-3 text-sm font-bold text-slate-900">
                        Quét 1-click trên Shopee bằng Tiện ích Chrome
                      </span>
                      <span className="mt-1 text-xs text-slate-600">
                        Không cần xuất file: mở sản phẩm, gom đánh giá 1–5 sao và gửi thẳng về báo cáo.
                      </span>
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
              {activeTab === 'vision' && <VisionAnalyzerView />}
              {activeTab === 'optimizer' && (
                <OptimizerView
                  result={result}
                  onGoIngest={() => setActiveTab('ingest')}
                />
              )}
              {activeTab === 'alerts' && (
                <AlertsView activeSessionId={result?.session_id} />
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
    </div>
  );
}
