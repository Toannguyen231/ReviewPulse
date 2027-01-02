import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from 'react';
import {
  ArrowRight,
  BellRing,
  Check,
  ChevronDown,
  Chrome,
  Clapperboard,
  ExternalLink,
  FileSearch,
  Filter,
  GitCompareArrows,
  Image as ImageIcon,
  Menu,
  MessageSquareReply,
  PackageSearch,
  PenLine,
  Plus,
  QrCode,
  Quote,
  Share2,
  ShieldCheck,
  ShoppingBag,
  Store,
  TrendingUp,
  X,
  type LucideIcon,
} from 'lucide-react';
import {
  CompetitorPreview,
  DiagnosisPreview,
  EvidencePreview,
  HeroAppFrame,
  IngestDataMock,
  LANDING_PLATFORM_OPTIONS,
  OptimizerPreview,
  PipelineMock,
  ProgressPreview,
  ReportMock,
  SpamFilterPreview,
  landingPlatformLabel,
  type LandingPlatformId,
} from './LandingPreviews';

interface LandingPageProps {
  onOpenAuth: (mode: 'login' | 'register') => void;
  onOpenPublicDemo?: () => void;
}

const NAV_LINKS = [
  { href: '#tinh-nang', label: 'Tính năng' },
  { href: '#cach-hoat-dong', label: 'Cách hoạt động' },
  { href: '#bang-gia', label: 'Bảng giá' },
  { href: '#hoi-dap', label: 'Hỏi đáp' },
];

const HERO_BADGES = [
  { icon: GitCompareArrows, label: 'Soi gộp 3–5 đối thủ tìm hàng Win' },
  { icon: Clapperboard, label: 'Kịch bản TikTok 35s & Live Battlecard' },
  { icon: Filter, label: 'Lọc sạch review nhận xu & giảm hoàn hàng' },
];

const PERSONA_CARDS: {
  icon: LucideIcon;
  audience: string;
  headline: string;
  detail: string;
}[] = [
  {
    icon: Store,
    audience: 'Chủ shop Shopee / TikTok Shop',
    headline: 'Chẩn đoán lỗi 1–2 sao & giảm tỷ lệ hoàn hàng',
    detail:
      'Lọc sạch review nhận xu, khoanh đúng khâu xưởng / đóng gói / bảng size gây mất đơn và đo rõ lỗi giảm bao nhiêu Trước – Sau.',
  },
  {
    icon: PackageSearch,
    audience: 'Team tìm hàng nhập & Sourcing',
    headline: 'Quét gộp 3–5 đối thủ trước khi xuống tiền nhập lô',
    detail:
      'Phơi bày tử huyệt hệ thống của cả ngành trên 1 bảng nhiệt, xuất ngay checklist kiểm hàng QC gửi xưởng để né hàng lỗi.',
  },
  {
    icon: Clapperboard,
    audience: 'KOC / Affiliate & Team Content',
    headline: 'Soi sản phẩm tránh phốt + lấy kịch bản 35s & lời đáp Livestream',
    detail:
      'Biến đúng câu chữ khách phàn nàn ở đối thủ thành 4 brief ảnh bìa, kịch bản video TikTok 35s tránh từ cấm Ads, bảng xử lý từ chối trên sóng Live và link báo cáo PDF/share gửi Brand.',
  },
];

const MARQUEE_ITEMS: { icon: LucideIcon; label: string }[] = [
  { icon: GitCompareArrows, label: 'Soi gộp 3–5 đối thủ' },
  { icon: ImageIcon, label: '3 góc ảnh bìa Shopee' },
  { icon: Clapperboard, label: '3 hook TikTok 3 giây' },
  { icon: ShieldCheck, label: 'Lọc bình luận nhận xu' },
  { icon: Store, label: 'Shopee' },
  { icon: ShoppingBag, label: 'TikTok Shop' },
  { icon: Share2, label: 'Xuất link báo cáo công khai' },
  { icon: Quote, label: 'Trích dẫn nguyên văn' },
  { icon: TrendingUp, label: 'Đo giảm lỗi Trước – Sau' },
  { icon: MessageSquareReply, label: 'Mẫu trả lời 1 sao' },
  { icon: Chrome, label: 'Tiện ích Edge & Chrome' },
  { icon: BellRing, label: 'Cảnh báo Telegram' },
  { icon: QrCode, label: 'Gói Lẻ 99k / 30 lượt · VietQR' },
];

type ShowcaseTabId = 'competitor' | 'diagnosis' | 'progress' | 'optimizer';

const SHOWCASE_TABS: {
  id: ShowcaseTabId;
  label: string;
  icon: LucideIcon;
  title: string;
  description: string;
  bullets: string[];
}[] = [
  {
    id: 'competitor',
    label: 'Soi gộp 3–5 đối thủ',
    icon: GitCompareArrows,
    title: 'Tìm hàng Win & lấy kịch bản bán từ nỗi đau đối thủ.',
    description:
      'Gộp 3–5 đối thủ bán chạy cùng ngách để lộ rõ tử huyệt cả thị trường — xuất ngay ngân hàng câu chữ khách hàng (VOC), 4 brief ảnh bìa Shopee, kịch bản video TikTok 35s, bảng xử lý từ chối Live, PDF Pitch Deck A4 và link chia sẻ công khai.',
    bullets: [
      'Bảng nhiệt tử huyệt 3–5 đối thủ + phân rã nguyên nhân gốc & câu chữ thật (VOC)',
      '4 brief ảnh bìa Shopee, 3–4 kịch bản video 35s (kèm cảnh báo từ cấm Ads) & Live Battlecard',
      'Lộ trình 30 ngày, xuất PDF Pitch Deck A4 gửi Brand & link /share công khai chỉ đọc',
    ],
  },
  {
    id: 'diagnosis',
    label: 'Chẩn đoán lỗi',
    icon: FileSearch,
    title: 'Chặn đứng đánh giá 1–2 sao & giảm hoàn hàng.',
    description:
      'Gom hàng trăm đánh giá Shopee và TikTok Shop về một báo cáo, tự động lọc bình luận nhận xu, quá ngắn và trùng lặp trước khi thống kê chính xác bằng số liệu thật.',
    bullets: [
      'Lọc rác nhận xu, câu sáo rỗng và trùng lặp',
      'Bảy nhóm vấn đề TMĐT & phân loại SKU kèm tỉ lệ phần trăm thật',
      'Mỗi nhóm lỗi gắn trực tiếp trích dẫn nguyên văn & kế hoạch xử lý gấp',
    ],
  },
  {
    id: 'progress',
    label: 'Theo dõi Trước – Sau',
    icon: TrendingUp,
    title: 'Đo rõ lỗi đã giảm bao nhiêu sau khi sửa.',
    description:
      'Tự động gom các lần quét của cùng một link sản phẩm theo từng tuần/tháng để đối chiếu điểm sức khỏe, tỷ lệ tiêu cực và biến động từng nhóm lỗi Trước vs Sau.',
    bullets: [
      'Tự nhận diện cùng link sản phẩm Shopee / TikTok Shop qua nhiều đợt quét',
      'Biểu đồ đường theo dõi điểm sức khỏe và tỷ lệ tiêu cực theo thời gian',
      'Bảng biến động Trước – Sau từng nhóm lỗi & xuất báo cáo tiến độ .md',
    ],
  },
  {
    id: 'optimizer',
    label: 'Tối ưu SEO & CSKH',
    icon: PenLine,
    title: 'Viết lại tiêu đề, mô tả và trả lời 1 sao.',
    description:
      'Chấm điểm nội dung hiện tại rồi đề xuất bản sửa dựa trên đúng những gì khách phàn nàn, kèm kịch bản CSKH xử lý đánh giá thấp.',
    bullets: [
      'Tiêu đề, mô tả & FAQ chuẩn Shopee / TikTok Shop',
      'Bộ mẫu trả lời đánh giá 1–2 sao theo từng nhóm lỗi',
      'Checklist câu chữ phòng lỗi cần bổ sung ngay',
    ],
  },
];

const WORKFLOW_STEPS: { title: string; description: string; visual: ReactNode }[] = [
  {
    title: 'Quét hoặc nạp đánh giá',
    description:
      'Dùng Tiện ích Edge/Chrome gom nhiều trang đánh giá trực tiếp trên Shopee & TikTok Shop, hoặc tải tệp CSV/Excel và dán bình luận trực tiếp.',
    visual: <IngestDataMock />,
  },
  {
    title: 'AI lọc rác và phân loại',
    description:
      'Bình luận nhận xu, quá ngắn và trùng lặp bị loại trước. Phần đánh giá hợp lệ được thống kê chính xác theo 7 nhóm vấn đề TMĐT.',
    visual: <PipelineMock />,
  },
  {
    title: 'Nhận báo cáo và xử lý',
    description:
      'Xem lỗi nào đang làm mất đơn nhất, đối chiếu với đối thủ, áp dụng gợi ý sửa mô tả, mẫu trả lời 1 sao và bật cảnh báo Telegram.',
    visual: <ReportMock />,
  },
];

const PRICING_PLANS = [
  {
    id: 'free',
    name: 'Miễn phí',
    blurb: 'Trải nghiệm soi lỗi cơ bản & xem báo cáo mẫu 1-click',
    price: '0 đ',
    period: '/ trọn đời',
    badge: undefined as string | undefined,
    featured: false,
    cta: 'Dùng thử miễn phí 0đ',
    features: [
      { value: '3', label: 'lượt phân tích miễn phí mỗi 7 ngày (cấp mới Thứ 2)' },
      { value: '2', label: 'lượt công cụ (Soi đối thủ / SEO / Ảnh) mỗi 7 ngày' },
      { value: '50', label: 'review hợp lệ tối đa mỗi báo cáo' },
      { value: '1-click', label: 'xem báo cáo đối thủ mẫu (/demo) không cần đăng nhập' },
    ],
  },
  {
    id: 'credit_pack',
    name: 'Gói Lẻ 30 Lượt',
    blurb: 'Dùng trong 6 tháng — không lo phí thuê bao hàng tháng',
    price: '99.000 đ',
    period: '/ 180 ngày',
    badge: 'Đáng mua nhất',
    featured: true,
    cta: 'Mua Gói Lẻ 99k',
    features: [
      { value: '30', label: 'lượt phân tích & công cụ linh hoạt (HSD 180 ngày)' },
      { value: '0đ', label: 'phí duy trì tháng — không mất lượt nếu ít dùng' },
      { value: '140', label: 'review hợp lệ mỗi báo cáo (mở khóa chuẩn Pro)' },
      { value: '100%', label: 'tự động hoàn lượt nếu AI lỗi · VietQR duyệt nhanh' },
    ],
  },
  {
    id: 'pro',
    name: 'Pro',
    blurb: 'Cho chủ shop tối ưu gian hàng & soi đối thủ mỗi ngày',
    price: '199.000 đ',
    period: '/ 30 ngày',
    badge: undefined as string | undefined,
    featured: false,
    cta: 'Chọn gói Pro',
    features: [
      { value: '12', label: 'lượt phân tích mỗi ngày' },
      { value: '8', label: 'lượt soi đối thủ, ảnh & SEO mỗi ngày' },
      { value: '140', label: 'review hợp lệ mỗi báo cáo' },
      { value: '120.000', label: 'ký tự/lượt + Cảnh báo Telegram' },
    ],
  },
  {
    id: 'business',
    name: 'Business',
    blurb: 'Cho chuỗi đa gian hàng, team tìm hàng nhập & agency',
    price: '499.000 đ',
    period: '/ 30 ngày',
    badge: undefined as string | undefined,
    featured: false,
    cta: 'Chọn gói Business',
    features: [
      { value: '25', label: 'lượt phân tích mỗi ngày' },
      { value: '15', label: 'lượt soi đối thủ, ảnh & SEO mỗi ngày' },
      { value: '210', label: 'review hợp lệ mỗi báo cáo' },
      { value: '240.000', label: 'ký tự/lượt + Cảnh báo Telegram' },
    ],
  },
];

const FAQS = [
  {
    question: 'Gói Lẻ 99.000đ / 30 lượt hoạt động thế nào? Có bị mất lượt theo tháng không?',
    answer:
      'Không. Gói Lẻ có hạn sử dụng 180 ngày (6 tháng) và chỉ trừ khi bạn dùng hết hạn mức miễn phí theo chu kỳ (7 ngày với Free, theo ngày với Pro/Business). Khi số dư lượt lẻ còn hạn, mỗi báo cáo còn được mở khóa quét sâu 140 review chuẩn Pro. Nếu quá trình AI gặp sự cố kỹ thuật, hệ thống tự động hoàn lại đúng 1 lượt.',
  },
  {
    question: 'Chia sẻ link báo cáo công khai (/share/...) có lộ thông tin shop không?',
    answer:
      'Tuyệt đối không. Link chia sẻ chỉ đọc chỉ hiển thị biểu đồ điểm sức khỏe, nhóm lỗi, bảng nhiệt đối thủ, góc ảnh bìa Shopee và hook TikTok 3 giây — hoàn toàn ẩn email, tài khoản, cấu hình Telegram và toàn bộ báo cáo khác của shop. Bạn có thể tắt link chia sẻ bất cứ lúc nào chỉ với 1 bấm.',
  },
  {
    question: 'Review như thế nào bị tính là rác?',
    answer:
      'Bình luận nhận xu, câu quá ngắn sáo rỗng hoặc nội dung trùng lặp được gắn nhãn rác và loại trước khi tính tỷ lệ %. Bạn vẫn xem lại được toàn bộ danh sách đã lọc kèm lý do cụ thể trong từng báo cáo.',
  },
  {
    question: 'Thu thập đánh giá từ Shopee và TikTok Shop bằng cách nào?',
    answer:
      'Bạn có thể cài Tiện ích trình duyệt chính thức (Edge & Chrome) ngay trong bảng điều khiển để gom nhiều trang đánh giá 1-click, hoặc tải tệp CSV/Excel và dán trực tiếp danh sách bình luận — tất cả đều quy về cùng một chuẩn báo cáo.',
  },
  {
    question: 'Nâng cấp gói giữa kỳ thì tính thế nào?',
    answer:
      'Khi nâng cấp từ Pro lên Business, số ngày Pro còn dư sẽ được tự động quy đổi theo tỷ lệ và cộng dồn vào thời hạn Business mới. Thanh toán bằng mã chuyển khoản VietQR, không tự động trừ thẻ.',
  },
];

function BrandMark() {
  return (
    <span className="inline-flex items-center gap-2.5">
      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-lp-border bg-white p-0.5 shadow-xs">
        <img src="/logo-mark.png" alt="" className="h-full w-full object-contain" />
      </span>
      <span className="text-[16px] font-bold tracking-tight text-lp-fg">
        ReviewPulse <span className="text-lp-link">VN</span>
      </span>
    </span>
  );
}

function PlatformPicker({
  value,
  onChange,
}: {
  value: LandingPlatformId;
  onChange: (id: LandingPlatformId) => void;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const idx = LANDING_PLATFORM_OPTIONS.findIndex((o) => o.id === value);
    itemRefs.current[idx]?.focus();
  }, [open, value]);

  function handleMenuKeyDown(event: ReactKeyboardEvent<HTMLDivElement>) {
    const items = itemRefs.current.filter((item): item is HTMLButtonElement => item !== null);
    const currentIndex = items.indexOf(document.activeElement as HTMLButtonElement);
    let nextIndex: number | null = null;
    if (event.key === 'ArrowDown') nextIndex = (currentIndex + 1) % items.length;
    else if (event.key === 'ArrowUp') nextIndex = (currentIndex - 1 + items.length) % items.length;
    else if (event.key === 'Home') nextIndex = 0;
    else if (event.key === 'End') nextIndex = items.length - 1;
    if (nextIndex === null) return;
    event.preventDefault();
    items[nextIndex]?.focus();
  }

  return (
    <div ref={rootRef} className="relative">
      <button
        ref={buttonRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls="platform-menu"
        onClick={() => setOpen((cur) => !cur)}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown' && !open) {
            event.preventDefault();
            setOpen(true);
          }
        }}
        className="inline-flex h-11 items-center gap-2.5 rounded-full border border-lp-border bg-lp-card pr-3.5 pl-4 text-sm font-medium text-lp-fg shadow-[0_8px_24px_-14px_rgba(15,23,42,0.22)] transition-colors outline-none hover:border-lp-neutral-mark focus-visible:ring-2 focus-visible:ring-lp-ring"
      >
        <Store className="h-4 w-4 text-lp-muted-fg" aria-hidden="true" />
        {landingPlatformLabel(value)}
        <ChevronDown
          className={`h-4 w-4 text-lp-muted-fg transition-transform duration-200 ${
            open ? 'rotate-180' : ''
          }`}
          aria-hidden="true"
        />
      </button>

      {open && (
        <div
          id="platform-menu"
          role="menu"
          aria-label="Chọn sàn để xem báo cáo mẫu"
          onKeyDown={handleMenuKeyDown}
          className="animate-rp-fade absolute top-full left-1/2 z-30 mt-2 w-64 -translate-x-1/2 rounded-xl border border-lp-border bg-lp-popover p-1.5 text-left shadow-[0_18px_40px_-16px_rgba(15,23,42,0.18)]"
        >
          <p className="px-3 pt-1.5 pb-1.5 text-xs text-lp-muted-fg">Xem báo cáo mẫu từ</p>
          {LANDING_PLATFORM_OPTIONS.map((option, index) => {
            const selected = option.id === value;
            return (
              <button
                key={option.id}
                ref={(el) => {
                  itemRefs.current[index] = el;
                }}
                type="button"
                role="menuitemradio"
                aria-checked={selected}
                onClick={() => {
                  onChange(option.id);
                  setOpen(false);
                  buttonRef.current?.focus();
                }}
                className={`flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2 text-sm transition-colors outline-none hover:bg-lp-muted focus-visible:bg-lp-muted ${
                  selected ? 'text-lp-fg' : 'text-lp-muted-fg'
                }`}
              >
                {option.label}
                {selected && <Check className="h-4 w-4 shrink-0 text-lp-link" aria-hidden="true" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

function MarqueeRow({ duplicate, hidden }: { duplicate?: boolean; hidden?: boolean }) {
  return (
    <ul
      aria-hidden={hidden ? 'true' : undefined}
      aria-label={duplicate ? undefined : 'Các khả năng có trong mọi báo cáo ReviewPulse'}
      className={`flex shrink-0 items-center gap-10 px-5 sm:gap-14 sm:px-7 ${
        duplicate ? 'motion-reduce:hidden' : 'motion-reduce:mx-auto'
      }`}
    >
      {MARQUEE_ITEMS.map((item) => {
        const Icon = item.icon;
        return (
          <li key={item.label} className="flex items-center gap-2.5 whitespace-nowrap">
            <Icon className="h-4 w-4 shrink-0 text-lp-neutral-mark" aria-hidden="true" />
            <span className="text-base font-semibold tracking-[-0.01em] text-lp-muted-fg/85 sm:text-lg">
              {item.label}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

export function LandingPage({ onOpenAuth, onOpenPublicDemo }: LandingPageProps) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [platform, setPlatform] = useState<LandingPlatformId>('both');
  const [activeTabId, setActiveTabId] = useState<ShowcaseTabId>('competitor');
  const [openFaqIndex, setOpenFaqIndex] = useState<number | null>(0);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const activeTab = SHOWCASE_TABS.find((t) => t.id === activeTabId) ?? SHOWCASE_TABS[0];
  const ActiveTabIcon = activeTab.icon;

  useEffect(() => {
    if (!mobileOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMobileOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileOpen]);

  function handleTabKeyDown(event: ReactKeyboardEvent<HTMLButtonElement>, index: number) {
    let nextIndex: number | null = null;
    if (event.key === 'ArrowRight') nextIndex = (index + 1) % SHOWCASE_TABS.length;
    else if (event.key === 'ArrowLeft')
      nextIndex = (index - 1 + SHOWCASE_TABS.length) % SHOWCASE_TABS.length;
    else if (event.key === 'Home') nextIndex = 0;
    else if (event.key === 'End') nextIndex = SHOWCASE_TABS.length - 1;
    if (nextIndex === null) return;
    event.preventDefault();
    setActiveTabId(SHOWCASE_TABS[nextIndex].id);
    tabRefs.current[nextIndex]?.focus();
  }

  function openOptimizerFromPhoto() {
    setActiveTabId('optimizer');
    const optimizerIndex = SHOWCASE_TABS.findIndex((t) => t.id === 'optimizer');
    requestAnimationFrame(() => tabRefs.current[optimizerIndex]?.focus({ preventScroll: true }));
  }

  return (
    <div id="top" className="rp-landing min-h-screen bg-lp-bg text-lp-fg antialiased">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-[60] focus:rounded-md focus:bg-lp-primary focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-lp-primary-fg"
      >
        Chuyển đến nội dung chính
      </a>

      {/* HEADER */}
      <header className="sticky top-0 z-50 border-b border-lp-border bg-lp-bg/85 backdrop-blur-xl">
        <div className="mx-auto flex h-16 w-full max-w-7xl items-center gap-6 px-5 sm:px-6 lg:px-8">
          <a
            href="#top"
            aria-label="ReviewPulse VN — về đầu trang"
            className="shrink-0 rounded-md outline-none focus-visible:ring-2 focus-visible:ring-lp-ring"
          >
            <BrandMark />
          </a>

          <nav aria-label="Điều hướng chính" className="hidden lg:block">
            <ul className="flex items-center gap-0.5">
              {NAV_LINKS.map((link) => (
                <li key={link.href}>
                  <a
                    href={link.href}
                    className="rounded-md px-3 py-2 text-sm font-medium text-lp-fg/80 transition-colors outline-none hover:text-lp-fg focus-visible:ring-2 focus-visible:ring-lp-ring"
                  >
                    {link.label}
                  </a>
                </li>
              ))}
            </ul>
          </nav>

          <div className="ml-auto hidden items-center gap-2 lg:flex">
            <button
              type="button"
              onClick={() => onOpenAuth('login')}
              className="rounded-md px-3 py-2 text-sm font-medium text-lp-fg/90 transition-colors outline-none hover:text-lp-fg focus-visible:ring-2 focus-visible:ring-lp-ring"
            >
              Đăng nhập
            </button>
            <button
              type="button"
              onClick={() => onOpenAuth('register')}
              className="inline-flex h-10 shrink-0 items-center justify-center rounded-md bg-lp-primary px-4 text-sm font-medium text-lp-primary-fg transition-colors hover:bg-lp-primary-hover"
            >
              Bắt đầu miễn phí
            </button>
          </div>

          <button
            type="button"
            aria-expanded={mobileOpen}
            aria-controls="mobile-nav"
            aria-label={mobileOpen ? 'Đóng menu' : 'Mở menu'}
            onClick={() => setMobileOpen((v) => !v)}
            className="ml-auto inline-flex h-10 w-10 items-center justify-center rounded-md border border-lp-border text-lp-fg transition-colors hover:bg-lp-muted lg:hidden"
          >
            {mobileOpen ? <X className="h-5 w-5" aria-hidden="true" /> : <Menu className="h-5 w-5" aria-hidden="true" />}
          </button>
        </div>

        {mobileOpen && (
          <div id="mobile-nav" className="animate-rp-fade border-t border-lp-border bg-lp-bg lg:hidden">
            <nav aria-label="Điều hướng di động" className="mx-auto w-full max-w-7xl px-5 py-4 sm:px-6">
              <ul className="flex flex-col">
                {NAV_LINKS.map((link) => (
                  <li key={link.href}>
                    <a
                      href={link.href}
                      onClick={() => setMobileOpen(false)}
                      className="block rounded-md px-2 py-3 text-base font-medium text-lp-fg transition-colors hover:bg-lp-muted"
                    >
                      {link.label}
                    </a>
                  </li>
                ))}
              </ul>
              <div className="mt-3 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setMobileOpen(false);
                    onOpenAuth('login');
                  }}
                  className="inline-flex h-10 items-center justify-center rounded-md border border-lp-border px-4 text-sm font-medium text-lp-fg hover:bg-lp-muted"
                >
                  Đăng nhập
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMobileOpen(false);
                    onOpenAuth('register');
                  }}
                  className="inline-flex h-10 items-center justify-center rounded-md bg-lp-primary px-4 text-sm font-medium text-lp-primary-fg hover:bg-lp-primary-hover"
                >
                  Bắt đầu miễn phí
                </button>
              </div>
            </nav>
          </div>
        )}
      </header>

      <main id="main">
        {/* HERO */}
        <section className="pt-14 sm:pt-20">
          <div className="mx-auto w-full max-w-7xl px-5 sm:px-6 lg:px-8">
            <div className="mx-auto flex max-w-4xl flex-col items-center text-center">
              <PlatformPicker value={platform} onChange={setPlatform} />

              <h1 className="font-lp-display mt-7 text-balance text-[2.25rem] leading-[1.12] font-semibold tracking-[-0.02em] text-lp-fg sm:text-6xl sm:leading-[1.08] lg:text-[4.35rem]">
                <span className="block">Soi 3–5 đối thủ. Tìm hàng Win.</span>
                <span className="block">Lấy ngay kịch bản bán.</span>
              </h1>

              <div className="mt-8 flex -space-x-2" aria-hidden="true">
                {HERO_BADGES.map((badge) => {
                  const Icon = badge.icon;
                  return (
                    <span
                      key={badge.label}
                      className="flex h-9 w-9 items-center justify-center rounded-full border border-lp-border bg-lp-card text-lp-fg/75 ring-2 ring-lp-bg"
                    >
                      <Icon className="h-4 w-4" />
                    </span>
                  );
                })}
              </div>
              <span className="sr-only">{HERO_BADGES.map((b) => b.label).join(', ')}</span>
            </div>

            <div className="mx-auto mt-10 max-w-5xl sm:mt-12">
              <HeroAppFrame platform={platform} />
            </div>

            <div className="mx-auto mt-14 max-w-2xl text-center sm:mt-16">
              <p className="text-pretty text-base leading-relaxed text-lp-muted-fg sm:text-lg">
                Quét đánh giá Shopee &amp; TikTok Shop, tự lọc review nhận xu để tìm đúng tử huyệt thị trường — nhận ngay <strong className="font-semibold text-lp-fg">3 góc ảnh bìa Shopee</strong>, <strong className="font-semibold text-lp-fg">3 hook video TikTok 3 giây</strong> và kế hoạch chẩn đoán lỗi giảm hoàn hàng.
              </p>
              <div className="mt-7 flex flex-col items-center justify-center gap-3 sm:flex-row">
                <button
                  type="button"
                  onClick={() => onOpenAuth('register')}
                  className="inline-flex h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-md bg-lp-primary px-6 text-base font-medium text-lp-primary-fg transition-colors hover:bg-lp-primary-hover sm:w-auto"
                >
                  <span>Bắt đầu miễn phí 0đ</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </button>
                {onOpenPublicDemo && (
                  <button
                    type="button"
                    onClick={onOpenPublicDemo}
                    className="inline-flex h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-md border border-lp-border bg-lp-card px-5 text-sm font-semibold text-lp-fg transition-colors hover:border-lp-neutral-mark hover:bg-lp-muted sm:w-auto"
                  >
                    <ExternalLink className="h-4 w-4 text-lp-link" aria-hidden="true" />
                    <span>Xem thử 1 báo cáo đối thủ thật (không cần đăng nhập)</span>
                  </button>
                )}
              </div>
              <p className="mt-5 text-sm text-lp-muted-fg">
                Không cần thẻ tín dụng · <span className="font-lp-mono tabular-nums">3</span> lượt phân tích miễn phí / 7 ngày · Hoặc{' '}
                <a href="#bang-gia" className="font-semibold text-lp-link underline-offset-4 hover:underline">
                  Gói Lẻ 99.000đ / 30 lượt (dùng 6 tháng)
                </a>
              </p>
            </div>

            <div className="mx-auto mt-12 grid max-w-5xl gap-4 sm:grid-cols-3">
              {PERSONA_CARDS.map((card) => {
                const Icon = card.icon;
                return (
                  <div
                    key={card.audience}
                    className="rounded-xl border border-lp-border bg-lp-card p-5 text-left"
                  >
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-lp-accent px-2.5 py-1 text-xs font-semibold text-lp-accent-fg">
                      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                      {card.audience}
                    </span>
                    <h2 className="mt-3 text-base font-semibold leading-snug text-lp-fg">
                      {card.headline}
                    </h2>
                    <p className="mt-1.5 text-sm leading-relaxed text-lp-muted-fg">{card.detail}</p>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="mt-16 border-y border-lp-border sm:mt-20">
            <div className="relative flex overflow-hidden py-5 [mask-image:linear-gradient(to_right,transparent,#000_6%,#000_94%,transparent)] sm:py-6">
              <div className="animate-rp-marquee flex w-max motion-reduce:w-full motion-reduce:justify-center">
                <MarqueeRow />
                <MarqueeRow duplicate hidden />
              </div>
            </div>
          </div>
        </section>

        {/* PRODUCT SHOWCASE */}
        <section id="tinh-nang" className="scroll-mt-24 py-24 sm:py-28 lg:py-36">
          <div className="mx-auto w-full max-w-7xl px-5 sm:px-6 lg:px-8">
            <div className="mx-auto max-w-3xl text-center">
              <h2 className="font-lp-display text-balance text-4xl leading-[1.12] font-semibold tracking-[-0.02em] text-lp-fg sm:text-5xl sm:leading-[1.1] lg:text-[3.75rem]">
                Từ tìm hàng Win đến tối ưu đơn hoàn — trên 1 nền tảng.
              </h2>
              <p className="mx-auto mt-5 max-w-2xl text-pretty text-base leading-relaxed text-lp-muted-fg sm:text-lg">
                Bốn công cụ dùng chung một kho đánh giá đã lọc rác: quét 3–5 đối thủ lấy ảnh bìa &amp; hook TikTok, chẩn đoán lỗi shop mình, đo giảm lỗi Trước – Sau và viết lại SEO.
              </p>
            </div>

            <div className="mt-10 overflow-x-auto sm:mt-12 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              <div
                role="tablist"
                aria-label="Công cụ phân tích"
                className="mx-auto flex w-fit gap-7 border-b border-lp-border sm:gap-10"
              >
                {SHOWCASE_TABS.map((tab, index) => {
                  const selected = tab.id === activeTabId;
                  return (
                    <button
                      key={tab.id}
                      ref={(el) => {
                        tabRefs.current[index] = el;
                      }}
                      id={`tab-${tab.id}`}
                      type="button"
                      role="tab"
                      aria-selected={selected}
                      aria-controls={`panel-${tab.id}`}
                      tabIndex={selected ? 0 : -1}
                      onClick={() => setActiveTabId(tab.id)}
                      onKeyDown={(e) => handleTabKeyDown(e, index)}
                      className={`-mb-px shrink-0 border-b-2 pb-3.5 text-base font-medium whitespace-nowrap transition-colors outline-none ${
                        selected
                          ? 'border-lp-link text-lp-link'
                          : 'border-transparent text-lp-muted-fg hover:text-lp-fg'
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div
              id={`panel-${activeTab.id}`}
              role="tabpanel"
              aria-labelledby={`tab-${activeTab.id}`}
              key={activeTab.id}
              className="animate-rp-fade mt-8 sm:mt-10"
            >
              <div className="grid overflow-hidden rounded-2xl border border-lp-border bg-lp-card lg:grid-cols-[minmax(0,0.82fr)_minmax(0,1.18fr)]">
                <div className="flex flex-col p-7 sm:p-10 lg:p-12">
                  <div className="flex items-center gap-3">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-lp-accent text-lp-accent-fg">
                      <ActiveTabIcon className="h-5 w-5" aria-hidden="true" />
                    </span>
                    <p className="text-sm font-semibold text-lp-fg">{activeTab.label}</p>
                  </div>
                  <h3 className="font-lp-display mt-5 text-balance text-2xl leading-tight font-medium tracking-[-0.015em] text-lp-fg sm:text-3xl">
                    {activeTab.title}
                  </h3>
                  <p className="mt-4 text-pretty text-base leading-relaxed text-lp-muted-fg">
                    {activeTab.description}
                  </p>
                  <ul className="mt-7 flex flex-col gap-3">
                    {activeTab.bullets.map((bullet) => (
                      <li key={bullet} className="flex items-start gap-2.5 text-sm leading-relaxed text-lp-fg">
                        <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-lp-accent text-lp-accent-fg">
                          <Check className="h-3 w-3" strokeWidth={3} aria-hidden="true" />
                        </span>
                        {bullet}
                      </li>
                    ))}
                  </ul>
                  <button
                    type="button"
                    onClick={() => onOpenAuth('register')}
                    className="mt-9 inline-flex w-fit items-center gap-1.5 rounded-sm text-sm font-medium text-lp-link underline-offset-4 transition-colors hover:underline"
                  >
                    Bắt đầu với gói 0đ
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>

                <div className="min-w-0 border-t border-lp-border bg-lp-muted p-3 sm:p-5 lg:border-t-0 lg:border-l lg:p-7">
                  <div className="canvas-light overflow-hidden rounded-xl shadow-[0_18px_44px_-24px_rgba(15,23,42,0.18)]">
                    {activeTab.id === 'diagnosis' && <DiagnosisPreview />}
                    {activeTab.id === 'competitor' && <CompetitorPreview />}
                    {activeTab.id === 'progress' && (
                      <ProgressPreview onOpenOptimizer={openOptimizerFromPhoto} />
                    )}
                    {activeTab.id === 'optimizer' && <OptimizerPreview />}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* FEATURE DEEP DIVE */}
        <section id="cach-hoat-dong" className="scroll-mt-24 py-24 sm:py-28 lg:py-36">
          <div className="mx-auto w-full max-w-7xl px-5 sm:px-6 lg:px-8">
            <div className="max-w-3xl">
              <h2 className="font-lp-display text-balance text-4xl leading-[1.12] font-semibold tracking-[-0.02em] text-lp-fg sm:text-5xl sm:leading-[1.1] lg:text-[3.75rem]">
                Lọc rác trước, rồi mới phân tích.
              </h2>
              <p className="mt-5 max-w-xl text-pretty text-base leading-relaxed text-lp-muted-fg sm:text-lg">
                Bình luận nhận xu làm sai lệch mọi con số. ReviewPulse loại chúng trước khi đếm, và ghi lại lý do để bạn tự kiểm chứng.
              </p>
            </div>

            <div className="mt-12 grid gap-12 lg:mt-16 lg:grid-cols-12 lg:gap-10">
              <div className="lg:col-span-8">
                <div className="rounded-2xl border border-lp-border bg-lp-card p-2.5 sm:p-4 lg:p-5">
                  <div className="canvas-light">
                    <SpamFilterPreview />
                  </div>
                </div>
                <h3 className="font-lp-display mt-6 text-balance text-xl leading-snug font-medium tracking-[-0.01em] text-lp-fg sm:text-2xl">
                  Bình luận nhận xu không còn làm nhiễu báo cáo
                </h3>
                <p className="mt-2.5 max-w-xl text-pretty text-base leading-relaxed text-lp-muted-fg">
                  Mỗi review bị loại đều ghi rõ lý do — nhận xu, quá ngắn hay trùng lặp — và bạn vẫn mở lại xem từng bình luận gốc được.
                </p>
              </div>

              <div className="flex flex-col lg:col-span-4">
                <div className="flex flex-1 rounded-2xl border border-lp-border bg-lp-card p-4 sm:p-6">
                  <div className="canvas-light flex w-full">
                    <EvidencePreview />
                  </div>
                </div>
                <h3 className="font-lp-display mt-6 text-balance text-xl leading-snug font-medium tracking-[-0.01em] text-lp-fg sm:text-2xl">
                  Mỗi con số dẫn tới lời khách viết
                </h3>
                <p className="mt-2.5 text-pretty text-base leading-relaxed text-lp-muted-fg">
                  Chọn một nhóm lỗi là thấy ngay những đánh giá thật đã tạo ra nó, kèm phân loại, sàn và ngày đăng.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* 3 STEPS */}
        <section className="pb-24 sm:pb-28 lg:pb-36" aria-label="Ba bước từ dữ liệu đánh giá đến báo cáo">
          <div className="mx-auto w-full max-w-7xl px-5 sm:px-6 lg:px-8">
            <div className="grid gap-10 sm:grid-cols-3 sm:gap-6">
              {WORKFLOW_STEPS.map((step, index) => (
                <div key={step.title}>
                  <div className="relative flex aspect-[4/3] items-center justify-center overflow-hidden rounded-xl border border-lp-border bg-lp-card p-6 sm:p-7">
                    <span className="font-lp-mono absolute top-4 left-4 text-xs tracking-wide text-lp-muted-fg">
                      Bước {index + 1}
                    </span>
                    <div className="canvas-light w-full max-w-[260px]">{step.visual}</div>
                  </div>
                  <h3 className="mt-6 text-lg font-semibold tracking-[-0.015em] text-lp-fg">
                    {step.title}
                  </h3>
                  <p className="mt-2 text-pretty text-base leading-relaxed text-lp-muted-fg">
                    {step.description}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* STATEMENT */}
        <section className="pb-24 sm:pb-28 lg:pb-36" aria-label="Nguyên tắc minh bạch dữ liệu">
          <div className="mx-auto w-full max-w-7xl px-5 sm:px-6 lg:px-8">
            <div className="grid gap-8 rounded-2xl border border-lp-border bg-lp-card p-8 sm:p-10 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.6fr)] lg:gap-14 lg:p-14">
              <div className="flex items-center gap-3.5 lg:items-start">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-lp-accent text-lp-accent-fg">
                  <ShieldCheck className="h-5 w-5" aria-hidden="true" />
                </span>
                <div>
                  <p className="text-base font-semibold text-lp-fg">Minh bạch dữ liệu</p>
                  <p className="mt-0.5 text-sm text-lp-muted-fg">Nguyên tắc của ReviewPulse</p>
                </div>
              </div>

              <blockquote className="font-lp-display text-pretty text-xl leading-snug font-medium tracking-[-0.01em] text-lp-fg sm:text-2xl">
                “Mọi kết luận trong báo cáo đều trỏ về một đánh giá thật, kèm phân loại và ngày đăng. Không có điểm số tự bịa, không có ‘10.000+ shop đã tin dùng’ — chỉ có dữ liệu từ chính gian hàng của bạn.”
              </blockquote>
            </div>
          </div>
        </section>

        {/* PRICING */}
        <section id="bang-gia" className="scroll-mt-24 py-24 sm:py-28 lg:py-36">
          <div className="mx-auto w-full max-w-7xl px-5 sm:px-6 lg:px-8">
            <div className="mx-auto max-w-2xl text-center">
              <h2 className="font-lp-display text-balance text-4xl leading-[1.12] font-semibold tracking-[-0.02em] text-lp-fg sm:text-5xl sm:leading-[1.1] lg:text-[3.5rem]">
                Bắt đầu từ <span className="font-lp-mono">0đ</span>, hoặc Gói Lẻ{' '}
                <span className="font-lp-mono">99k</span> dùng 6 tháng.
              </h2>
              <p className="mx-auto mt-5 max-w-xl text-pretty text-base leading-relaxed text-lp-muted-fg sm:text-lg">
                Không bắt buộc thuê bao tháng: mua Gói Lẻ 30 lượt dùng trong 180 ngày hoặc chọn Pro/Business nếu shop bạn quét hằng ngày. Thanh toán VietQR, không tự động trừ thẻ.
              </p>
            </div>

            <div className="mt-12 grid gap-5 md:grid-cols-2 xl:grid-cols-4 lg:mt-16">
              {PRICING_PLANS.map((plan) => (
                <div
                  key={plan.id}
                  className={`flex flex-col rounded-2xl border bg-lp-card p-6 sm:p-7 ${
                    plan.featured
                      ? 'border-lp-primary/70 ring-1 ring-lp-primary/20 shadow-[0_24px_60px_-32px_rgba(30,64,175,0.28)]'
                      : 'border-lp-border transition-colors hover:border-lp-neutral-mark'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-lg font-semibold text-lp-fg">{plan.name}</h3>
                    {plan.badge && (
                      <span className="rounded-full bg-lp-accent px-2.5 py-0.5 text-xs font-medium text-lp-accent-fg">
                        {plan.badge}
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-sm text-lp-muted-fg">{plan.blurb}</p>

                  <p className="mt-6 flex flex-wrap items-baseline gap-1.5">
                    <span className="font-lp-mono text-3xl leading-none font-semibold tracking-tight tabular-nums text-lp-fg sm:text-4xl">
                      {plan.price}
                    </span>
                    <span className="text-sm text-lp-muted-fg">{plan.period}</span>
                  </p>

                  <ul className="mt-7 flex flex-1 flex-col gap-3 border-t border-lp-border pt-6">
                    {plan.features.map((feat) => (
                      <li
                        key={feat.label}
                        className="flex items-start gap-2.5 text-sm leading-relaxed text-lp-fg"
                      >
                        <Check
                          className="mt-1 h-4 w-4 shrink-0 text-lp-link"
                          strokeWidth={2.5}
                          aria-hidden="true"
                        />
                        <span>
                          <span className="font-lp-mono tabular-nums">{feat.value}</span> {feat.label}
                        </span>
                      </li>
                    ))}
                  </ul>

                  <button
                    type="button"
                    onClick={() => onOpenAuth('register')}
                    className={`mt-8 inline-flex h-10 w-full items-center justify-center rounded-md px-4 text-sm font-medium transition-colors ${
                      plan.featured
                        ? 'bg-lp-primary text-lp-primary-fg hover:bg-lp-primary-hover'
                        : 'border border-lp-border bg-transparent text-lp-fg hover:border-lp-neutral-mark hover:bg-lp-muted'
                    }`}
                  >
                    {plan.cta}
                  </button>
                </div>
              ))}
            </div>

            <p className="mx-auto mt-8 flex max-w-3xl flex-wrap items-center justify-center gap-x-2 gap-y-1 text-center text-sm text-lp-muted-fg">
              <QrCode className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>
                Thanh toán chuyển khoản VietQR · Gói Lẻ 99k không mất lượt theo tháng (HSD 180 ngày) · Pro lên Business tự động quy đổi ngày dư.
              </span>
            </p>
          </div>
        </section>

        {/* FAQ */}
        <section id="hoi-dap" className="scroll-mt-24 border-t border-lp-border py-24 sm:py-28 lg:py-32">
          <div className="mx-auto w-full max-w-7xl px-5 sm:px-6 lg:px-8">
            <div className="mx-auto max-w-2xl text-center">
              <h2 className="font-lp-display text-balance text-3xl leading-tight font-semibold tracking-[-0.015em] text-lp-fg sm:text-5xl">
                Hỏi đáp nhanh
              </h2>
              <p className="mx-auto mt-4 text-pretty text-base leading-relaxed text-lp-muted-fg sm:text-lg">
                Những điều gian hàng thường hỏi trước khi bắt đầu.
              </p>
            </div>

            <div className="mx-auto mt-10 max-w-3xl sm:mt-12">
              <div className="divide-y divide-lp-border overflow-hidden rounded-2xl border border-lp-border bg-lp-card">
                {FAQS.map((faq, index) => {
                  const isOpen = openFaqIndex === index;
                  return (
                    <div key={faq.question}>
                      <h3>
                        <button
                          type="button"
                          id={`faq-trigger-${index}`}
                          aria-expanded={isOpen}
                          aria-controls={`faq-panel-${index}`}
                          onClick={() => setOpenFaqIndex(isOpen ? null : index)}
                          className="flex w-full items-start justify-between gap-4 px-5 py-5 text-left text-base font-medium text-lp-fg transition-colors hover:bg-lp-muted/60 sm:px-7"
                        >
                          {faq.question}
                          <Plus
                            className={`mt-1 h-4 w-4 shrink-0 text-lp-muted-fg transition-transform duration-200 ${
                              isOpen ? 'rotate-45' : ''
                            }`}
                            aria-hidden="true"
                          />
                        </button>
                      </h3>
                      <div
                        id={`faq-panel-${index}`}
                        role="region"
                        aria-labelledby={`faq-trigger-${index}`}
                        aria-hidden={!isOpen}
                        className={`grid transition-[grid-template-rows] duration-300 ease-out ${
                          isOpen ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'
                        }`}
                      >
                        <div className="overflow-hidden">
                          <p className="px-5 pb-6 text-base leading-relaxed text-lp-muted-fg sm:px-7">
                            {faq.answer}
                          </p>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </section>

        {/* CLOSING CTA */}
        <section className="pb-24 sm:pb-28 lg:pb-36">
          <div className="mx-auto w-full max-w-7xl px-5 sm:px-6 lg:px-8">
            <div className="mx-auto max-w-3xl text-center">
              <h2 className="font-lp-display text-balance text-4xl leading-[1.12] font-semibold tracking-[-0.02em] text-lp-fg sm:text-5xl sm:leading-[1.1] lg:text-6xl">
                Soi tử huyệt đối thủ &amp; chốt kịch bản bán ngay hôm nay.
              </h2>
              <p className="mx-auto mt-5 max-w-xl text-pretty text-base leading-relaxed text-lp-muted-fg sm:text-lg">
                Bắt đầu với <span className="font-lp-mono tabular-nums">3</span> lượt phân tích miễn phí mỗi 7 ngày — hoặc chọn Gói Lẻ <span className="font-lp-mono tabular-nums">99.000đ</span> / 30 lượt dùng linh hoạt 6 tháng.
              </p>
              <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row sm:gap-5">
                <button
                  type="button"
                  onClick={() => onOpenAuth('register')}
                  className="inline-flex h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-md bg-lp-primary px-6 text-base font-medium text-lp-primary-fg transition-colors hover:bg-lp-primary-hover sm:w-auto"
                >
                  <span>Bắt đầu miễn phí 0đ</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </button>
                {onOpenPublicDemo ? (
                  <button
                    type="button"
                    onClick={onOpenPublicDemo}
                    className="inline-flex h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-md border border-lp-border bg-lp-card px-5 text-sm font-semibold text-lp-fg transition-colors hover:bg-lp-muted sm:w-auto"
                  >
                    <ExternalLink className="h-4 w-4 text-lp-link" aria-hidden="true" />
                    <span>Xem báo cáo công khai mẫu</span>
                  </button>
                ) : (
                  <a
                    href="#bang-gia"
                    className="inline-flex items-center justify-center rounded-sm text-sm font-medium text-lp-muted-fg underline-offset-4 transition-colors hover:text-lp-fg hover:underline"
                  >
                    Xem bảng giá
                  </a>
                )}
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* FOOTER */}
      <footer className="border-t border-lp-border bg-lp-bg">
        <div className="mx-auto w-full max-w-7xl px-5 py-14 sm:px-6 sm:py-16 lg:px-8">
          <div className="grid gap-10 md:grid-cols-2 lg:grid-cols-[1.5fr_1fr_1fr_1fr]">
            <div>
              <BrandMark />
              <p className="mt-4 max-w-xs text-pretty text-sm leading-relaxed text-lp-muted-fg">
                Nền tảng phân tích đánh giá và tối ưu gian hàng Shopee &amp; TikTok Shop tại Việt Nam.
              </p>
            </div>

            <nav aria-label="Sản phẩm">
              <p className="text-sm font-semibold text-lp-fg">Sản phẩm</p>
              <ul className="mt-4 flex flex-col gap-3">
                {['Chẩn đoán lỗi', 'Soi gộp 3–5 đối thủ', 'Theo dõi Trước – Sau', 'Tối ưu SEO & CSKH'].map(
                  (label) => (
                    <li key={label}>
                      <a href="#tinh-nang" className="text-sm text-lp-muted-fg transition-colors hover:text-lp-fg">
                        {label}
                      </a>
                    </li>
                  ),
                )}
              </ul>
            </nav>

            <nav aria-label="Giải pháp">
              <p className="text-sm font-semibold text-lp-fg">Giải pháp</p>
              <ul className="mt-4 flex flex-col gap-3">
                {['Chủ shop Shopee & TikTok', 'Team tìm hàng nhập', 'KOC / Affiliate & Agency'].map((label) => (
                  <li key={label}>
                    <a href="#bang-gia" className="text-sm text-lp-muted-fg transition-colors hover:text-lp-fg">
                      {label}
                    </a>
                  </li>
                ))}
              </ul>
            </nav>

            <nav aria-label="Tài khoản">
              <p className="text-sm font-semibold text-lp-fg">Tài khoản</p>
              <ul className="mt-4 flex flex-col gap-3">
                <li>
                  <button
                    type="button"
                    onClick={() => onOpenAuth('login')}
                    className="text-sm text-lp-muted-fg transition-colors hover:text-lp-fg"
                  >
                    Đăng nhập
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => onOpenAuth('register')}
                    className="text-sm text-lp-muted-fg transition-colors hover:text-lp-fg"
                  >
                    Bắt đầu miễn phí
                  </button>
                </li>
                <li>
                  <a href="#bang-gia" className="text-sm text-lp-muted-fg transition-colors hover:text-lp-fg">
                    Bảng giá
                  </a>
                </li>
                <li>
                  <a href="#hoi-dap" className="text-sm text-lp-muted-fg transition-colors hover:text-lp-fg">
                    Hỏi đáp
                  </a>
                </li>
              </ul>
            </nav>
          </div>

          <div className="mt-14 flex flex-col gap-2 border-t border-lp-border pt-6 text-sm text-lp-muted-fg sm:flex-row sm:items-center sm:justify-between">
            <p>© 2026 ReviewPulse VN · reviewpulse.ap.vn</p>
            <p>Shopee · TikTok Shop · AI tiếng Việt</p>
          </div>
        </div>
      </footer>
    </div>
  );
}
