"""Pydantic schemas for ReviewPulse VN (API responses + Gemini Structured Outputs)."""

from __future__ import annotations

from uuid import UUID
from typing import Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field, PrivateAttr, SecretStr, model_validator

ISSUE_CATEGORIES: list[str] = [
    "Chất lượng sản phẩm",
    "Kích cỡ / Form dáng",
    "Đóng gói & Bảo quản",
    "Mô tả không đúng thực tế",
    "Giao hàng & Vận chuyển",
    "Tư vấn & CSKH",
    "Giá cả",
    "Khác",
]

SentimentKey = Literal["positive", "neutral", "negative"]


class ClassifiedItem(BaseModel):
    _missing_from_response: bool = PrivateAttr(default=False)
    review_id: str = Field(description="Mã review gốc (ví dụ: R001)")
    sentiment: SentimentKey = Field(
        description="Cảm xúc chính: positive, neutral hoặc negative"
    )
    categories: list[str] = Field(
        description=(
            "Danh sách 1-2 nhóm vấn đề/khen chuẩn thuộc đúng các nhãn: "
            "Chất lượng sản phẩm, Kích cỡ / Form dáng, Đóng gói & Bảo quản, "
            "Mô tả không đúng thực tế, Giao hàng & Vận chuyển, Tư vấn & CSKH, "
            "Giá cả, Khác"
        )
    )
    key_quote: str = Field(
        description="Trích dẫn ngắn nguyên văn nổi bật nhất từ bình luận gốc (tối đa 160 ký tự)"
    )
    summary_point: str = Field(
        description="Tóm tắt ngắn ý chính bằng tiếng Việt (tối đa 12 từ)"
    )


class BatchClassificationOutput(BaseModel):
    items: list[ClassifiedItem]


class ActionRecommendation(BaseModel):
    priority: Literal["Cao", "Trung bình"]
    area: str = Field(description="Hạng mục cần xử lý (vd: Chất lượng sản phẩm, Đóng gói, Mô tả SEO, Phân loại/SKU, Quy trình CSKH)")
    title: str = Field(description="Tiêu đề hành động rõ ràng, hướng tới kết quả cụ thể")
    concrete_action: str = Field(
        description=(
            "Kế hoạch thực thi chi tiết (3-5 câu, tối thiểu ~60-120 từ): chỉ rõ nguyên nhân gốc rễ dựa trên dữ liệu, "
            "từng bước chủ shop/kho/CSKH cần làm ngay, cách kiểm tra sau khi sửa và rủi ro nếu bỏ qua"
        )
    )
    copywriting_fix: str = Field(
        description=(
            "Mẫu câu chữ đầy đủ, dùng được ngay để dán vào mô tả sản phẩm, ảnh bìa hoặc kịch bản trả lời đánh giá/tin nhắn khách "
            "(2-4 câu tự nhiên, lịch sự, không tự bịa chính sách hoàn tiền/giảm giá/thời gian giao hàng cụ thể)"
        )
    )


class ActionReportOutput(BaseModel):
    top_weaknesses_summary: list[str] = Field(
        description=(
            "4-5 phân tích chuyên sâu về điểm yếu nghiêm trọng nhất dựa trên đúng số liệu thống kê thực tế "
            "(mỗi ý 2-3 câu: nêu rõ số lượt & %, biểu hiện cụ thể kèm trích dẫn nguyên văn từ khách, và tác động tới tỷ lệ chuyển đổi/hoàn hàng)"
        )
    )
    top_strengths_summary: list[str] = Field(
        description=(
            "4-5 phân tích chi tiết lý do khách khen/chốt đơn nhiều nhất dựa trên dữ liệu thật "
            "(mỗi ý 2-3 câu: nêu số lượt & %, từ khóa/điểm mạnh thực tế khách nhắc lại, và cách khai thác điểm mạnh này vào ảnh bìa/quảng cáo)"
        )
    )
    recommendations: list[ActionRecommendation] = Field(
        description="4-6 đề xuất hành động chuyên sâu, cụ thể, có thể triển khai ngay cho sản phẩm, đóng gói, mô tả và CSKH"
    )


class KpiSummary(BaseModel):
    total_reviews: int
    valid_reviews: int
    spam_filtered_count: int
    spam_filtered_pct: float
    negative_count: int
    negative_pct: float
    top_pain_point: str
    top_pain_point_count: int
    top_pain_point_pct: float


class CategoryStat(BaseModel):
    category: str
    count: int
    percentage: float
    quotes: list[str]


class SentimentStat(BaseModel):
    key: SentimentKey
    label: str
    count: int
    percentage: float


class EnrichedReview(BaseModel):
    review_id: str
    rating: int | None = None
    created_at: str = ""
    author: str = ""
    variant: str = ""
    comment: str
    sentiment: SentimentKey
    categories: list[str]
    key_quote: str
    summary_point: str = ""


class FilteredSpamItem(BaseModel):
    review_id: str
    rating: int | None = None
    comment: str
    reason: str


class ExtensionReviewItem(BaseModel):
    review_id: str | None = Field(default=None, max_length=200)
    rating: int | None = None
    created_at: str = ""
    author: str = ""
    variant: str = ""
    comment: str


MAX_EXTENSION_ROWS = 10_000


class CollectionDetails(BaseModel):
    collection_mode: Literal["quick", "all"] | None = None
    collection_filter: str = Field(default="", max_length=500)
    first_page: int | None = Field(default=None, ge=1)
    last_page: int | None = Field(default=None, ge=1)
    collection_finished: bool | None = None
    marketplace_rating: float | None = Field(default=None, ge=0.0, le=5.0)
    marketplace_rating_count: str = Field(default="", max_length=60)


class ExtensionAnalyzeRequest(CollectionDetails):
    collection_id: UUID | None = None
    product_title: str = Field(default="", max_length=500)
    source_url: str = Field(default="", max_length=2048)
    reviews: list[ExtensionReviewItem] = Field(max_length=MAX_EXTENSION_ROWS)


class TrendPoint(BaseModel):
    period: str
    start_date: str
    total_valid: int
    negative_count: int
    negative_pct: float
    category_counts: dict[str, int] = Field(default_factory=dict)
    category_pcts: dict[str, float] = Field(default_factory=dict)


class TrendAnalysis(BaseModel):
    has_dates: bool = False
    parsed_date_count: int = 0
    weekly: list[TrendPoint] = Field(default_factory=list)
    monthly: list[TrendPoint] = Field(default_factory=list)
    spike_alerts: list[str] = Field(default_factory=list)


class AnalysisResult(CollectionDetails):
    gemini_reviews: int | None = None
    rating_counts: dict[str, int] = Field(default_factory=dict)
    session_id: str = ""
    product_title: str = ""
    source_url: str = ""
    mode: Literal["gemini_live", "demo_mock"]
    mode_note: str
    model_name: str
    batch_count: int
    batch_size: int
    kpis: KpiSummary
    pain_points: list[CategoryStat]
    praise_points: list[CategoryStat]
    sentiments: list[SentimentStat]
    action_report: ActionReportOutput
    reviews: list[EnrichedReview]
    filtered_spam: list[FilteredSpamItem]
    trends: TrendAnalysis = Field(default_factory=TrendAnalysis)


# --- AI Listing Rewriter ---


class ListingRewriteRequest(BaseModel):
    session_id: str = ""
    product_title: str = Field(default="", max_length=500)
    current_description: str = Field(default="", max_length=100000)
    target_platform: Literal["Shopee", "TikTok Shop"] = "Shopee"
    top_pain_points: list[str] = Field(default_factory=list, max_length=10)
    top_praise_points: list[str] = Field(default_factory=list, max_length=10)


class ListingFaqItem(BaseModel):
    question: str = Field(description="Câu hỏi khách hay thắc mắc trước khi chốt đơn")
    answer: str = Field(description="Câu trả lời rõ ràng, minh bạch để dập tắt lo ngại")


class ListingRewriteLLMOutput(BaseModel):
    critique_points: list[str] = Field(
        description="4-6 phân tích chi tiết điểm yếu của mô tả hiện tại khiến khách hiểu nhầm, ngại chốt đơn hoặc đánh giá thấp (mỗi ý 2-3 câu rõ ràng)"
    )
    optimized_title: str = Field(
        description="Tiêu đề chuẩn SEO sàn TMĐT đầy đủ từ khóa tìm kiếm chính, dưới 120 ký tự"
    )
    hook_bullets: list[str] = Field(
        description="5-6 gạch đầu dòng bán hàng thuyết phục (mỗi dòng 1-2 câu chi tiết) giải quyết trực tiếp nỗi lo và nhấn mạnh điểm mạnh thật"
    )
    full_description: str = Field(
        description=(
            "Toàn bộ phần mô tả sản phẩm hoàn chỉnh, trình bày mạch lạc nhiều phần rõ ràng (Tổng quan giá trị, "
            "Thông số & chất liệu cần đối chiếu, Điểm nổi bật theo phản hồi thật, Lưu ý trước khi đặt hàng, Hướng dẫn bảo quản & hỗ trợ), "
            "dài khoảng 250-450 từ, sẵn sàng sao chép lên sàn"
        )
    )
    faq_items: list[ListingFaqItem] = Field(
        description="4-5 cặp câu hỏi - trả lời thường gặp (FAQ) chuyên sâu để gỡ bỏ rào cản trước khi mua"
    )


class ListingRewriteOutput(ListingRewriteLLMOutput):
    before_score: int
    after_score: int


class ListingRewriteResponse(BaseModel):
    mode: Literal["gemini_live", "demo_mock"]
    mode_note: str = ""
    model_name: str
    rewrite: ListingRewriteOutput


# --- Multimodal Vision Defect Analysis ---


class VisionDefectFinding(BaseModel):
    image_name: str = Field(description="Tên file ảnh được phân tích")
    detected_category: str = Field(
        description=(
            "Nhóm lỗi thuộc đúng các nhãn chuẩn: Chất lượng sản phẩm, Kích cỡ / Form dáng, "
            "Đóng gói & Bảo quản, Mô tả không đúng thực tế, Giao hàng & Vận chuyển, "
            "Tư vấn & CSKH, Giá cả, Khác"
        )
    )
    severity: Literal["Nghiêm trọng", "Trung bình", "Nhẹ / Bình thường"] = Field(
        description="Mức độ nghiêm trọng của lỗi nhìn thấy"
    )
    visual_evidence: str = Field(
        description="Mô tả chi tiết, khách quan từng dấu hiệu trực quan quan sát được trên ảnh (2-4 câu, chỉ nêu điều nhìn thấy rõ)"
    )
    suggested_fix: str = Field(
        description="Đề xuất xử lý cụ thể, nhiều bước cho kho, quy trình QC, bao bì hoặc kịch bản phản hồi CSKH (2-4 câu)"
    )
    confidence_note: str = Field(
        description="Ghi chú về độ nét/góc chụp của ảnh, phần đã xác minh được và phần cần kiểm tra thêm trên thực tế"
    )


class VisionBatchOutput(BaseModel):
    overall_verdict: str = Field(
        description="Kết luận tổng quan chi tiết (3-5 câu) về tình trạng lỗi qua bộ ảnh, nhóm rủi ro chính và ưu tiên kiểm tra ngay"
    )
    findings: list[VisionDefectFinding]


class VisionAnalyzeResponse(BaseModel):
    mode: Literal["gemini_live", "demo_mock"]
    mode_note: str = ""
    model_name: str
    overall_verdict: str
    defect_counts: dict[str, int]
    findings: list[VisionDefectFinding]


# --- Shop alert settings and logs ---


class AlertConfigInput(BaseModel):
    enabled: bool = False
    channel: Literal["telegram", "webhook"] = "telegram"
    telegram_bot_token: str = Field(default="", max_length=150)
    telegram_chat_id: str = Field(default="", max_length=32)
    webhook_url: str = Field(default="", max_length=512)
    negative_pct_threshold: float = Field(default=25.0, ge=0.0, le=100.0)
    min_negative_reviews: int = Field(default=3, ge=1, le=500)


class AlertLogItem(BaseModel):
    id: int
    created_at: str
    session_id: str
    product_title: str
    channel: str
    status: str
    summary_text: str


class AlertConfigResponse(BaseModel):
    enabled: bool
    channel: Literal["telegram", "webhook"]
    has_telegram_token: bool
    telegram_bot_token_masked: str
    telegram_chat_id: str
    webhook_url: str
    negative_pct_threshold: float
    min_negative_reviews: int
    logs: list[AlertLogItem]


class AlertTestRequest(BaseModel):
    session_id: str = ""
    dry_run: bool = True


# --- Shop subscriptions and owner operations ---

PlanId = Literal["free", "pro", "business"]
UserRole = Literal["user", "admin"]
OrderStatus = Literal["pending", "approved", "rejected"]


class BillingInput(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True, strict=True)


class BillingSettingsInput(BillingInput):
    payments_enabled: bool
    bank_id: str = Field(max_length=20, pattern=r"^([A-Za-z0-9]{2,20})?$")
    account_no: str = Field(max_length=32, pattern=r"^([A-Za-z0-9]{4,32})?$")
    account_name: str = Field(max_length=80)
    pro_price_vnd: int = Field(ge=10000, le=50_000_000)
    business_price_vnd: int = Field(ge=10000, le=100_000_000)

    @model_validator(mode="after")
    def validate_prices_and_recipient(self) -> "BillingSettingsInput":
        if self.business_price_vnd <= self.pro_price_vnd:
            raise ValueError("Giá Business phải cao hơn giá Pro.")
        if self.payments_enabled or self.account_no or self.account_name:
            if not (self.bank_id and self.account_no and len(self.account_name) >= 3):
                raise ValueError("Thiếu thông tin tài khoản nhận tiền.")
            if not all(c.isalnum() or c in " .-/&()'" for c in self.account_name):
                raise ValueError("Tên tài khoản không hợp lệ.")
        self.bank_id = self.bank_id.upper()
        return self


class BillingOrderItem(BaseModel):
    order_code: str
    user_id: str
    user_email: str
    target_plan: Literal["pro", "business"]
    amount_vnd: int
    months: int
    status: OrderStatus
    created_at: str
    processed_at: str = ""
    note: str = ""
    bank_id: str = ""
    account_no: str = ""
    account_name: str = ""
    promo_code: str = ""
    discount_vnd: int = 0


class AdminOrderItem(BillingOrderItem):
    transaction_ref: str | None = None


class CreateBillingOrderInput(BillingInput):
    target_plan: Literal["pro", "business"]
    months: int = Field(default=1, ge=1, le=12)
    expected_amount_vnd: int = Field(gt=0, le=1_200_000_000)
    promo_code: str = Field(default="", max_length=32, pattern=r"^([A-Za-z0-9_-]{3,32})?$")

    @model_validator(mode="after")
    def normalize_promo(self) -> "CreateBillingOrderInput":
        self.promo_code = self.promo_code.upper()
        return self


class BillingOverviewResponse(BaseModel):
    current_plan: PlanId
    plan_expires_at: int
    payments_enabled: bool
    checkout_available: bool
    bank_id: str
    account_no: str
    account_name: str
    pro_price_vnd: int
    business_price_vnd: int
    plans: dict[PlanId, dict[str, int]]
    term_days: int
    orders: list[BillingOrderItem]


class AdminDailyPoint(BaseModel):
    date: str
    iso_date: str
    revenue_vnd: int
    new_users: int
    new_reports: int


class AdminOverviewResponse(BaseModel):
    total_users: int
    active_paid_users: int
    pro_users: int
    business_users: int
    pending_orders: int
    pending_amount_vnd: int = 0
    approved_revenue_vnd: int
    estimated_mrr_vnd: int
    total_reports: int
    ai_calls_today: int
    new_users_7d: int = 0
    active_promos: int = 0
    ai_configured: bool
    smtp_configured: bool
    google_oauth_configured: bool
    registration_open: bool = True
    banner_enabled: bool = False
    project_budget: dict[str, int]
    daily_series: list[AdminDailyPoint] = Field(default_factory=list)


class AdminUserItem(BaseModel):
    id: str
    email: str
    role: UserRole
    plan: PlanId
    plan_expires_at: int
    is_active: bool
    created_at: str
    report_count: int
    last_report_at: str = ""
    admin_note: str = ""
    analysis_used_today: int
    tools_used_today: int
    has_google: bool = False
    active_sessions: int = 0


class AdminCreateUserInput(BillingInput):
    email: str = Field(min_length=5, max_length=254)
    password: str = Field(min_length=12, max_length=128)
    plan: PlanId = "free"
    duration_days: int = Field(default=30, ge=1, le=3650)
    admin_note: str = Field(default="", max_length=300)


class AdminResetPasswordInput(BillingInput):
    new_password: str = Field(min_length=12, max_length=128)


class AdminUserReportItem(BaseModel):
    session_id: str
    created_at: str
    product_title: str
    source_url: str = ""
    mode: str
    total_reviews: int
    valid_reviews: int
    negative_pct: float
    top_pain_point: str


class AdminUserDetailResponse(BaseModel):
    user: AdminUserItem
    reports: list[AdminUserReportItem] = Field(default_factory=list)
    orders: list[AdminOrderItem] = Field(default_factory=list)


class AdminUpdateUserInput(BillingInput):
    plan: PlanId | None = None
    duration_days: int = Field(default=30, ge=1, le=3650)
    is_active: bool | None = None
    reset_daily_quota: bool = False
    admin_note: str | None = Field(default=None, max_length=300)

    @model_validator(mode="after")
    def nonempty_update(self) -> "AdminUpdateUserInput":
        if (
            self.plan is None
            and self.is_active is None
            and not self.reset_daily_quota
            and self.admin_note is None
        ):
            raise ValueError("Thiếu thao tác quản trị.")
        return self


class AdminProcessOrderInput(BillingInput):
    action: Literal["approve", "reject"]
    note: str = Field(default="", max_length=300)
    transaction_ref: str = Field(default="", pattern=r"^([A-Za-z0-9_./-]{4,100})?$")
    confirmed_amount_vnd: int | None = Field(default=None, gt=0, le=1_200_000_000)

    @model_validator(mode="after")
    def require_confirmation(self) -> "AdminProcessOrderInput":
        if self.action == "approve":
            if not self.transaction_ref or self.confirmed_amount_vnd is None:
                raise ValueError("Cần mã giao dịch và số tiền thực nhận.")
            self.transaction_ref = self.transaction_ref.upper()
        elif not self.note or self.transaction_ref or self.confirmed_amount_vnd is not None:
            raise ValueError("Cần nhập lý do từ chối.")
        return self


class AdminAuditItem(BaseModel):
    id: int
    created_at: str
    actor_email: str
    action: str
    target: str
    detail: str


PromoKind = Literal["gift_plan", "discount_pct"]
BannerTone = Literal["info", "promo", "warning"]


class PromoCodeCreateInput(BillingInput):
    code: str = Field(min_length=3, max_length=32, pattern=r"^[A-Za-z0-9_-]{3,32}$")
    kind: PromoKind
    target_plan: Literal["pro", "business", "any"] = "pro"
    duration_days: int = Field(default=7, ge=1, le=365)
    discount_pct: int = Field(default=0, ge=0, le=90)
    max_uses: int = Field(default=50, ge=1, le=100_000)
    valid_days: int = Field(default=30, ge=0, le=3650)
    description: str = Field(default="", max_length=160)

    @model_validator(mode="after")
    def validate_promo_rules(self) -> "PromoCodeCreateInput":
        self.code = self.code.upper()
        if self.kind == "gift_plan":
            if self.target_plan not in ("pro", "business"):
                raise ValueError("Giftcode kích hoạt gói cần chọn gói Pro hoặc Business.")
            self.discount_pct = 0
        else:
            if not 5 <= self.discount_pct <= 90:
                raise ValueError("Mã giảm giá cần mức giảm từ 5% đến 90%.")
        return self


class PromoCodeToggleInput(BillingInput):
    is_active: bool


class PromoCodeItem(BaseModel):
    code: str
    kind: PromoKind
    target_plan: Literal["pro", "business", "any"]
    duration_days: int
    discount_pct: int
    max_uses: int
    used_count: int
    expires_at: int
    is_active: bool
    description: str
    created_at: str


class RedeemCodeInput(BillingInput):
    code: str = Field(min_length=3, max_length=32, pattern=r"^[A-Za-z0-9_-]{3,32}$")

    @model_validator(mode="after")
    def normalize_code(self) -> "RedeemCodeInput":
        self.code = self.code.upper()
        return self


class PromoPreviewResponse(BaseModel):
    code: str
    kind: PromoKind
    target_plan: Literal["pro", "business", "any"]
    duration_days: int
    discount_pct: int
    description: str


class RedeemCodeResponse(BaseModel):
    code: str
    activated_plan: Literal["pro", "business"]
    duration_days: int
    plan_expires_at: int
    message: str


class SystemAnnouncementResponse(BaseModel):
    enabled: bool
    tone: BannerTone = "info"
    title: str = ""
    message: str = ""


class AdminSystemSettings(BillingInput):
    registration_open: bool = True
    daily_gemini_limit: int = Field(default=-1, ge=-1, le=1_000_000)
    banner_enabled: bool = False
    banner_tone: BannerTone = "info"
    banner_title: str = Field(default="", max_length=90)
    banner_message: str = Field(default="", max_length=280)

    @model_validator(mode="after")
    def validate_banner(self) -> "AdminSystemSettings":
        if self.banner_enabled and not self.banner_message:
            raise ValueError("Vui lòng nhập nội dung thông báo trước khi bật thanh thông báo.")
        return self


PlatformChoice = Literal["Shopee", "TikTok Shop", "Lazada", "Tiki", "Đa sàn"]


class AccountInput(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    @model_validator(mode="after")
    def reject_control_characters(self) -> "AccountInput":
        for name in type(self).model_fields:
            value = getattr(self, name)
            if isinstance(value, str) and any(ord(ch) < 32 or ord(ch) == 127 for ch in value):
                raise ValueError("Thông tin không được chứa ký tự điều khiển.")
        return self


class AccountProfileResponse(BaseModel):
    id: str
    email: str
    display_name: str
    primary_platform: PlatformChoice
    industry: str
    contact_phone: str
    created_at: str
    role: Literal["user", "admin"]
    plan: Literal["free", "pro", "business"]
    plan_expires_at: int
    auth_provider: Literal["password", "google"]
    reports_count: int
    active_sessions_count: int
    extension_sessions_count: int
    alerts_enabled: bool
    has_approved_orders: bool


class AccountProfileUpdateInput(AccountInput):
    display_name: str = Field(default="", max_length=80)
    primary_platform: PlatformChoice = "Shopee"
    industry: str = Field(default="", max_length=60)
    contact_phone: str = Field(default="", max_length=20, pattern=r"^$|^[0-9+\-\s()]{8,20}$")


class ChangePasswordInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    current_password: SecretStr
    new_password: SecretStr


class ActiveSessionItem(BaseModel):
    session_ref: str
    scope: Literal["dashboard", "extension"]
    device_label: str
    created_at: int
    expires_at: int
    is_current: bool


class RevokeSessionInput(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    session_ref: str = Field(min_length=16, max_length=64, pattern=r"^[a-f0-9]+$")


class DeleteAccountInput(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    confirm_email: EmailStr
    current_password: SecretStr | None = None
