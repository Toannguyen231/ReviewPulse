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
    images: list[str] = Field(default_factory=list)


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
    images: list[str] = Field(default_factory=list, max_length=6)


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
    sku_tag: Literal["", "own_shop", "competitor", "research"] = ""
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

ResponsibilityOwner = Literal[
    "Chất lượng hàng / QC",
    "Đóng gói & Soạn đơn",
    "Vận chuyển & Chống sốc",
    "Ảnh không hợp lệ / Spam",
    "Cần kiểm tra thêm",
]

RESPONSIBILITY_OWNERS: tuple[str, ...] = (
    "Chất lượng hàng / QC",
    "Đóng gói & Soạn đơn",
    "Vận chuyển & Chống sốc",
    "Ảnh không hợp lệ / Spam",
    "Cần kiểm tra thêm",
)


class VisionDefectLLMItem(BaseModel):
    image_name: str = Field(description="Mã ảnh được phân tích (ví dụ: anh_1.jpg)")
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
    responsibility: ResponsibilityOwner = Field(
        description=(
            "Khâu ưu tiên rà soát trước dựa trên dấu hiệu nhìn thấy (không quy kết tuyệt đối): "
            "'Chất lượng hàng / QC' (dấu hiệu lỗi vật liệu/đường may/ố bẩn cần rà nguồn hàng & khâu kiểm hàng trước khi gói), "
            "'Đóng gói & Soạn đơn' (dấu hiệu bọc sơ sài/thiếu chống sốc/sai phân loại cần rà quy trình kho), "
            "'Vận chuyển & Chống sốc' (dấu hiệu móp nát/va đập mạnh/rò rỉ cần đối chiếu video đóng gói để xem do bọc mỏng hay ĐVVC), "
            "'Ảnh không hợp lệ / Spam' (ảnh trần nhà/sàn nhà/màn hình đen/meme/sai sản phẩm không chứng minh được lỗi), "
            "hoặc 'Cần kiểm tra thêm' (ảnh quá mờ/tối chưa đủ căn cứ)."
        )
    )
    is_relevant_evidence: bool = Field(
        description="True nếu ảnh thật sự chụp sản phẩm hoặc bao bì liên quan đơn hàng; False nếu ảnh rác/không liên quan/spam nhận xu/màn hình đen."
    )
    visual_evidence: str = Field(
        description="Mô tả ngắn gọn, sắc nét 2-3 câu về đúng chi tiết trực quan nhìn thấy rõ trên ảnh (không suy diễn điều không thấy)"
    )
    suggested_fix: str = Field(
        description="Hành động khắc phục cụ thể 2-3 câu nhắm đúng khâu chịu trách nhiệm (QC xưởng / quy cách đóng gói / làm việc với ĐVVC / quy trình đối soát)"
    )
    public_reply: str = Field(
        description=(
            "Mẫu phản hồi công khai (2-4 câu) để chủ shop copy dán ngay dưới đánh giá 1-2 sao trên Shopee/TikTok Shop: "
            "lịch sự, chuyên nghiệp, đúng lỗi trong ảnh nhằm giữ niềm tin với khách mới đọc đánh giá. "
            "Nếu ảnh không hợp lệ/không khớp sản phẩm thì khéo léo ghi nhận và mời khách nhắn mã đơn để đối soát. "
            "Tuyệt đối KHÔNG tự bịa mức bồi thường, giảm giá, voucher hay số ngày đổi trả cụ thể."
        )
    )
    internal_zalo_note: str = Field(
        description=(
            "Tin nhắn nội bộ cực ngắn gọn (2-3 dòng, có tag [QC / HÀNG] / [KHO ĐÓNG GÓI] / [VẬN CHUYỂN] / [CSKH - ĐỐI SOÁT]) "
            "để chủ shop copy dán thẳng vào nhóm Zalo vận hành để kiểm tra đúng khâu liên quan."
        )
    )
    dispute_hint: str = Field(
        description=(
            "Gợi ý cơ sở đối soát/khiếu nại sàn hoặc đơn vị vận chuyển nếu ảnh không hợp lệ/spam hoặc lỗi va đập vận chuyển "
            "(để chuỗi rỗng '' nếu là lỗi nội bộ từ xưởng/kho của shop)."
        )
    )
    confidence_note: str = Field(
        description="Ghi chú ngắn 1 câu về độ nét/góc chụp của ảnh và phần cần kiểm tra thêm trên thực tế"
    )


class VisionDefectFinding(VisionDefectLLMItem):
    source_url: str = ""
    review_comment: str = ""
    rating: int | None = None
    variant: str = ""


class VisionBatchLLMOutput(BaseModel):
    overall_verdict: str = Field(
        description="Kết luận điều hành ngắn gọn, sắc bén (3-4 câu): nhóm lỗi nổi bật, trách nhiệm chính thuộc khâu nào và việc cần làm ngay trong hôm nay"
    )
    batch_zalo_summary: str = Field(
        description="Bản tin tổng hợp 3-5 dòng để chủ shop copy gửi 1 lần vào nhóm Zalo vận hành (tóm tắt bộ ảnh, phân bổ trách nhiệm và đầu việc ưu tiên)"
    )
    findings: list[VisionDefectLLMItem]


class VisionBatchOutput(BaseModel):
    overall_verdict: str
    batch_zalo_summary: str = ""
    findings: list[VisionDefectFinding]


class VisionAnalyzeResponse(BaseModel):
    mode: Literal["gemini_live", "demo_mock"]
    mode_note: str = ""
    model_name: str
    overall_verdict: str
    batch_zalo_summary: str = ""
    defect_counts: dict[str, int]
    responsibility_counts: dict[str, int] = Field(default_factory=dict)
    irrelevant_count: int = 0
    findings: list[VisionDefectFinding]


class VisionUrlItem(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    url: str = Field(min_length=10, max_length=512)
    comment: str = Field(default="", max_length=1500)
    rating: int | None = Field(default=None, ge=1, le=5)
    variant: str = Field(default="", max_length=150)


class VisionAnalyzeUrlsRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    product_title: str = Field(default="", max_length=500)
    items: list[VisionUrlItem] = Field(min_length=1, max_length=6)


# --- Multi-Competitor Market Gap & Sales Playbook ---


class MarketAnalyzeRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    session_ids: list[str] = Field(min_length=2, max_length=5)
    niche_name: str = Field(default="", max_length=200)
    target_channel: Literal["Shopee", "TikTok Shop", "Cả hai sàn"] = "Cả hai sàn"


class MarketCompetitorSummary(BaseModel):
    session_id: str
    product_title: str
    source_url: str = ""
    total_reviews: int
    valid_reviews: int
    negative_pct: float
    health_score: int
    top_pain_point: str
    top_pain_point_pct: float


class MarketCategoryCell(BaseModel):
    session_id: str
    product_title: str
    count: int
    percentage: float


class MarketPainRow(BaseModel):
    category: str
    affected_competitors: int
    total_competitors: int
    total_mentions: int
    market_pct: float
    max_competitor_pct: float
    quotes: list[str]
    per_competitor: list[MarketCategoryCell]


class MarketPraiseRow(BaseModel):
    category: str
    affected_competitors: int
    total_competitors: int
    total_mentions: int
    market_pct: float
    quotes: list[str]


class MarketCoverAngle(BaseModel):
    slide_slot: str = Field(
        default="",
        description="Vị trí slide gợi ý trên bộ ảnh Shopee (ví dụ: Ảnh 1 · Ảnh bìa kéo CTR, Ảnh 2 · Bảng thông số chặn hoàn, Ảnh 3 · Test chất liệu thật, Ảnh 4 · Quy cách đóng gói & QC)",
    )
    headline: str = Field(
        description="Tiêu đề ngắn gọn (5-10 từ) đặt nổi bật trên ảnh bìa hoặc ảnh phụ Shopee để đánh thẳng vào nỗi đau phổ biến của đối thủ"
    )
    sub_headline: str = Field(
        default="",
        description="Dòng chữ phụ ngắn (8-14 từ) đặt ngay dưới tiêu đề chính để tăng niềm tin bằng thông số thực tế",
    )
    attacked_pain: str = Field(
        description="Nhóm lỗi ngành hàng mà góc ảnh bìa này giải quyết"
    )
    visual_proof_idea: str = Field(
        description="Ý tưởng chụp/dựng ảnh chứng minh thực tế đặt cạnh tiêu đề (1-2 câu cụ thể, dễ làm)"
    )
    designer_brief: str = Field(
        default="",
        description="Chỉ dẫn bố cục & thông số bắt buộc phải đưa lên ảnh để giao thẳng cho Designer thực hiện (1-2 câu cụ thể)",
    )


class MarketVideoHook(BaseModel):
    angle_tag: str = Field(
        description="Nhãn góc quay ngắn gọn (ví dụ: Đánh thẳng nỗi đau / Test thật cận cảnh / So sánh chi tiết)"
    )
    hook_3s: str = Field(
        description="Câu mở đầu 3 giây đầu tiên cho video TikTok Shop / Reels / Ads đánh trúng điều khách đang sợ khi mua ở shop khác"
    )
    on_screen_text: str = Field(
        default="",
        description="Chữ nổi ngắn (5-9 từ) gắn trên màn hình 3 giây đầu để giữ chân người xem tắt tiếng",
    )
    body_outline: str = Field(
        description="Kịch bản triển khai cảnh 4-22s: quay cận cái gì và chứng minh ra sao để đập tan nỗi lo khách từng gặp ở đối thủ"
    )
    cta_line: str = Field(
        default="",
        description="Lời kêu gọi chốt đơn giây 23-35s tự nhiên gắn với lợi thế sản phẩm (KHÔNG bịa mã giảm giá hay cam kết ngoài dữ liệu)",
    )
    compliance_note: str = Field(
        default="",
        description="Lưu ý tuân thủ kiểm duyệt TikTok Shop / Shopee Ads (tránh từ cấm tuyệt đối như 100%, tốt nhất, vĩnh viễn, chữa dứt...)",
    )
    target_pain: str = Field(
        description="Nhóm lỗi ngành hàng làm chất liệu cho hook này"
    )


class MarketRootCauseItem(BaseModel):
    parent_category: str = Field(
        description="Nhóm lỗi cha trong 7 nhóm chuẩn"
    )
    sub_issue: str = Field(
        description="Tên nguyên nhân gốc cụ thể rút từ trích dẫn khách hàng (ví dụ: Vải mỏng hơn định lượng công bố, Bo cổ bai dão sau lần giặt đầu)"
    )
    severity: Literal["Chí mạng", "Cao", "Trung bình"] = Field(
        description="Mức độ ảnh hưởng tới tỷ lệ hoàn hàng & điểm sao"
    )
    customer_language: str = Field(
        description="Cụm từ nguyên văn / ngôn ngữ đời thường khách Việt hay dùng để đưa thẳng vào tiêu đề Ads, SEO & kịch bản"
    )
    business_impact: str = Field(
        description="Tác động thực tế tới tỷ lệ hoàn đơn, CTR hoặc chi phí Ads (1 câu sắc nét)"
    )


class LiveObjectionCard(BaseModel):
    customer_objection: str = Field(
        description="Câu hỏi khó hoặc nghi ngờ khách hay bình luận trực tiếp trên Livestream / Inbox (rút từ lỗi 1-2 sao đối thủ)"
    )
    source_pain: str = Field(
        description="Nhóm lỗi đối thủ làm phát sinh nghi ngờ này"
    )
    host_reply_script: str = Field(
        description="Lời đáp mẫu 2-3 câu tự nhiên cho Host Live / CSKH đọc ngay để gỡ rào cản mua hàng (KHÔNG bịa chính sách ngoài dữ liệu)"
    )
    live_demo_action: str = Field(
        description="Thao tác tay Host phải làm ngay trước camera để chứng minh trực quan (ví dụ: cân áo trên cân tiểu ly, kéo bo cổ, giơ thước đo)"
    )


class AgencyActionSprint(BaseModel):
    phase: str = Field(
        description="Giai đoạn triển khai (ví dụ: Tuần 1 · Khóa máu hoàn đơn, Tuần 2 · Chuẩn hóa bộ ảnh & SEO, Tuần 3-4 · Bùng nổ Video Ads & Livestream)"
    )
    owner_team: str = Field(
        description="Bộ phận phụ trách (ví dụ: Kho / Sourcing & QC, Design & SEO Sàn, Creative / KOC / Ads, Livestream & CSKH)"
    )
    deliverables: str = Field(
        description="Đầu việc cụ thể bàn giao trong giai đoạn này (2-3 câu thực chiến, không viết lý thuyết)"
    )
    target_kpi: str = Field(
        description="Chỉ số đo lường hiệu quả thực tế để báo cáo chủ shop/Brand (1 câu ngắn gọn)"
    )


class MarketPlaybookLLMOutput(BaseModel):
    market_summary: str = Field(
        description="Phân tích điều hành 3-4 câu về bức tranh chung của nhóm đối thủ: đâu là lỗi hệ thống cả thị trường đang vướng và cơ hội lớn nhất để vượt lên"
    )
    root_cause_clusters: list[MarketRootCauseItem] = Field(
        default_factory=list,
        description="4-6 cụm nguyên nhân gốc cụ thể tách sâu từ 7 nhóm lỗi lớn kèm ngôn ngữ nguyên văn khách hay dùng (VOC) và tác động kinh doanh",
    )
    product_sourcing_checklist: list[str] = Field(
        description="4-6 tiêu chí cụ thể cần kiểm tra khi nhập hàng, chọn xưởng hoặc đóng gói để không dính các lỗi hệ thống của đối thủ (mỗi ý 1-2 câu)"
    )
    shopee_cover_angles: list[MarketCoverAngle] = Field(
        description="4 góc thiết kế bộ ảnh Shopee theo từng vị trí slide (Ảnh 1 Bìa, Ảnh 2 Thông số/Size, Ảnh 3 Test thật, Ảnh 4 Đóng gói/QC) kèm brief cho Designer"
    )
    tiktok_video_hooks: list[MarketVideoHook] = Field(
        description="3-4 kịch bản video ngắn 35s hoàn chỉnh (Hook 3s + chữ nổi màn hình + cảnh chứng minh 4-22s + CTA 23-35s + lưu ý tránh từ cấm Ads)"
    )
    live_objection_battlecard: list[LiveObjectionCard] = Field(
        default_factory=list,
        description="4 câu xử lý từ chối khó trên Livestream / CSKH rút thẳng từ lỗi 1-2 sao đối thủ kèm thao tác chứng minh trực tiếp trước camera",
    )
    execution_roadmap: list[AgencyActionSprint] = Field(
        default_factory=list,
        description="3-4 mốc lộ trình triển khai 30 ngày phân rõ phòng ban (Kho/QC, Design/SEO, Creative/Ads, Live/CSKH) và KPI kiểm chứng",
    )
    positioning_tip: str = Field(
        description="2-3 câu gợi ý định vị thông điệp bán hàng khác biệt so với nhóm đối thủ này (KHÔNG tự bịa giá bán hay % giảm giá)"
    )


class MarketAnalyzeResponse(BaseModel):
    report_id: str = ""
    mode: Literal["gemini_live", "demo_mock"]
    mode_note: str = ""
    model_name: str
    niche_name: str
    target_channel: Literal["Shopee", "TikTok Shop", "Cả hai sàn"]
    competitor_count: int
    total_reviews: int
    total_valid_reviews: int
    total_spam_filtered: int
    avg_negative_pct: float
    competitors: list[MarketCompetitorSummary]
    market_pains: list[MarketPainRow]
    market_praises: list[MarketPraiseRow]
    playbook: MarketPlaybookLLMOutput


# --- Public Read-Only Share Links (/share/<token>) ---

PublicShareKind = Literal["session", "market"]


class ShareToggleInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    regenerate: bool = False


class ShareStatusResponse(BaseModel):
    shared: bool
    kind: PublicShareKind
    target_id: str
    share_token: str = ""
    share_path: str = ""
    view_count: int = 0
    created_at: str = ""


class PublicReviewItem(BaseModel):
    rating: int | None = None
    created_at: str = ""
    variant: str = ""
    comment: str
    sentiment: SentimentKey
    categories: list[str]
    key_quote: str
    summary_point: str = ""


class PublicSessionReport(BaseModel):
    product_title: str
    source_url: str = ""
    marketplace_rating: float | None = None
    marketplace_rating_count: str = ""
    rating_counts: dict[str, int] = Field(default_factory=dict)
    mode: Literal["gemini_live", "demo_mock"]
    kpis: KpiSummary
    pain_points: list[CategoryStat]
    praise_points: list[CategoryStat]
    sentiments: list[SentimentStat]
    action_report: ActionReportOutput
    reviews: list[PublicReviewItem]
    trends: TrendAnalysis = Field(default_factory=TrendAnalysis)


class PublicMarketCompetitor(BaseModel):
    key: str
    product_title: str
    source_url: str = ""
    total_reviews: int
    valid_reviews: int
    negative_pct: float
    health_score: int
    top_pain_point: str
    top_pain_point_pct: float


class PublicMarketCategoryCell(BaseModel):
    key: str
    product_title: str
    count: int
    percentage: float


class PublicMarketPainRow(BaseModel):
    category: str
    affected_competitors: int
    total_competitors: int
    total_mentions: int
    market_pct: float
    max_competitor_pct: float
    quotes: list[str]
    per_competitor: list[PublicMarketCategoryCell]


class PublicMarketReport(BaseModel):
    niche_name: str
    target_channel: Literal["Shopee", "TikTok Shop", "Cả hai sàn"]
    competitor_count: int
    total_reviews: int
    total_valid_reviews: int
    total_spam_filtered: int
    avg_negative_pct: float
    competitors: list[PublicMarketCompetitor]
    market_pains: list[PublicMarketPainRow]
    market_praises: list[MarketPraiseRow]
    playbook: MarketPlaybookLLMOutput


class PublicShareResponse(BaseModel):
    share_token: str
    kind: PublicShareKind
    is_demo: bool = False
    shared_at: str
    view_count: int = 0
    session_report: PublicSessionReport | None = None
    market_report: PublicMarketReport | None = None


# --- Shop alert settings and logs ---

DEFAULT_URGENT_KEYWORDS: list[str] = [
    "hàng giả",
    "vỡ",
    "rách",
    "thiếu hàng",
    "khác ảnh",
]

SkuTag = Literal["", "own_shop", "competitor", "research"]


class SessionTagInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    sku_tag: SkuTag


class AlertConfigInput(BaseModel):
    enabled: bool = False
    channel: Literal["telegram", "webhook"] = "telegram"
    telegram_bot_token: str = Field(default="", max_length=150)
    telegram_chat_id: str = Field(default="", max_length=32)
    webhook_url: str = Field(default="", max_length=512)
    negative_pct_threshold: float = Field(default=25.0, ge=0.0, le=100.0)
    min_negative_reviews: int = Field(default=3, ge=1, le=500)
    urgent_keywords: list[str] = Field(
        default_factory=lambda: list(DEFAULT_URGENT_KEYWORDS),
        max_length=25,
    )


class AlertLogItem(BaseModel):
    id: int
    created_at: str
    session_id: str
    product_title: str
    channel: str
    status: str
    summary_text: str


class MonitoredProductItem(BaseModel):
    product_key: str
    product_title: str
    source_url: str = ""
    seen_count: int = 0
    last_checked_at: str = ""
    last_new_count: int = 0
    last_alert_count: int = 0
    last_status: str = ""
    last_note: str = ""


class MonitorReviewItem(BaseModel):
    model_config = ConfigDict(extra="ignore", str_strip_whitespace=True)

    review_id: str = Field(default="", max_length=120)
    rating: int | None = Field(default=None, ge=1, le=5)
    comment: str = Field(default="", max_length=3000)
    author: str = Field(default="", max_length=120)
    created_at: str = Field(default="", max_length=64)
    variant: str = Field(default="", max_length=200)


class MonitorCheckRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    product_key: str = Field(min_length=3, max_length=256)
    product_title: str = Field(default="", max_length=500)
    source_url: str = Field(default="", max_length=1000)
    reviews: list[MonitorReviewItem] = Field(default_factory=list, max_length=300)
    blocked: bool = False
    baseline_only: bool = False


class MonitorCheckResponse(BaseModel):
    status: Literal[
        "baseline_saved",
        "ok_no_new",
        "ok_no_risk",
        "alerted",
        "alert_skipped_unconfigured",
        "alert_failed",
        "blocked",
    ]
    product_key: str
    total_received: int
    new_reviews_count: int
    new_low_star_count: int
    new_urgent_count: int
    alert_sent: bool
    detail: str


class AlertConfigResponse(BaseModel):
    enabled: bool
    channel: Literal["telegram", "webhook"]
    has_telegram_token: bool
    telegram_bot_token_masked: str
    telegram_chat_id: str
    webhook_url: str
    negative_pct_threshold: float
    min_negative_reviews: int
    urgent_keywords: list[str] = Field(default_factory=lambda: list(DEFAULT_URGENT_KEYWORDS))
    logs: list[AlertLogItem]
    monitored_products: list[MonitoredProductItem] = Field(default_factory=list)


class AlertTestRequest(BaseModel):
    session_id: str = ""
    dry_run: bool = True


# --- In-App Customer Support & Report Assistant ---

AssistantTabTarget = Literal[
    "overview",
    "ingest",
    "compare",
    "progress",
    "vision",
    "optimizer",
    "alerts",
    "history",
    "extension",
    "billing",
    "account",
]


AssistantContextTab = Literal[
    "overview",
    "ingest",
    "compare",
    "progress",
    "vision",
    "optimizer",
    "alerts",
    "history",
    "extension",
    "billing",
    "account",
    "admin",
]


class AssistantChatTurn(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    role: Literal["user", "assistant"]
    content: str = Field(min_length=1, max_length=400)


class AssistantChatRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    message: str = Field(min_length=1, max_length=800)
    active_tab: AssistantContextTab = "overview"
    session_id: str = Field(default="", max_length=64, pattern=r"^[A-Za-z0-9_-]{0,64}$")
    history: list[AssistantChatTurn] = Field(default_factory=list, max_length=6)


class AssistantActionItem(BaseModel):
    label: str
    tab: AssistantTabTarget


class AssistantLLMOutput(BaseModel):
    reply: str = Field(
        description=(
            "Câu trả lời tiếng Việt ngắn gọn, rõ ràng, thực chiến cho chủ shop Shopee/TikTok Shop "
            "(tối đa 160 từ, gạch đầu dòng ngắn gọn khi liệt kê, KHÔNG dùng emoji)."
        )
    )
    suggested_tabs: list[AssistantTabTarget] = Field(
        default_factory=list,
        description="Tối đa 2 mã tab phù hợp nhất để người dùng bấm chuyển nhanh nếu câu hỏi liên quan tính năng trên web.",
    )
    follow_up_prompts: list[str] = Field(
        default_factory=list,
        description="2 câu hỏi gợi ý tiếp theo rất ngắn (dưới 55 ký tự) phù hợp ngữ cảnh hiện tại.",
    )


class AssistantChatResponse(BaseModel):
    reply: str
    mode: Literal["gemini_live", "guide_fallback"]
    suggested_actions: list[AssistantActionItem] = Field(default_factory=list)
    follow_up_prompts: list[str] = Field(default_factory=list)
    remaining_today: int
    daily_limit: int


# --- Shop subscriptions and owner operations ---

PlanId = Literal["free", "pro", "business"]
OrderTarget = Literal["pro", "business", "credit_pack"]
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
    credit_pack_price_vnd: int = Field(default=99000, ge=10000, le=50_000_000)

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
    target_plan: OrderTarget
    amount_vnd: int
    months: int
    credits_granted: int = 0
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
    target_plan: OrderTarget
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
    credit_balance: int = 0
    credit_expires_at: int = 0
    payments_enabled: bool
    checkout_available: bool
    bank_id: str
    account_no: str
    account_name: str
    pro_price_vnd: int
    business_price_vnd: int
    credit_pack_price_vnd: int = 99000
    credit_pack_credits: int = 30
    credit_pack_days: int = 180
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
    credit_pack_users: int = 0
    credit_pack_revenue_vnd: int = 0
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
    credit_balance: int = 0
    credit_expires_at: int = 0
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
    add_credits: int | None = Field(default=None, ge=-10_000, le=10_000)
    credit_days: int = Field(default=180, ge=1, le=3650)
    is_active: bool | None = None
    reset_daily_quota: bool = False
    admin_note: str | None = Field(default=None, max_length=300)

    @model_validator(mode="after")
    def nonempty_update(self) -> "AdminUpdateUserInput":
        if (
            self.plan is None
            and (self.add_credits is None or self.add_credits == 0)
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


PromoKind = Literal["gift_plan", "gift_credits", "discount_pct"]
PromoTarget = Literal["pro", "business", "credit_pack", "any"]
BannerTone = Literal["info", "promo", "warning"]


class PromoCodeCreateInput(BillingInput):
    code: str = Field(min_length=3, max_length=32, pattern=r"^[A-Za-z0-9_-]{3,32}$")
    kind: PromoKind
    target_plan: PromoTarget = "pro"
    duration_days: int = Field(default=7, ge=1, le=365)
    credit_amount: int = Field(default=0, ge=0, le=10_000)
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
            self.credit_amount = 0
        elif self.kind == "gift_credits":
            if not 1 <= self.credit_amount <= 10_000:
                raise ValueError("Giftcode cộng lượt cần số lượt từ 1 đến 10.000.")
            self.target_plan = "credit_pack"
            self.discount_pct = 0
        else:
            if not 5 <= self.discount_pct <= 90:
                raise ValueError("Mã giảm giá cần mức giảm từ 5% đến 90%.")
            self.credit_amount = 0
        return self


class PromoCodeToggleInput(BillingInput):
    is_active: bool


class PromoCodeItem(BaseModel):
    code: str
    kind: PromoKind
    target_plan: PromoTarget
    duration_days: int
    credit_amount: int = 0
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
    target_plan: PromoTarget
    duration_days: int
    credit_amount: int = 0
    discount_pct: int
    description: str


class RedeemCodeResponse(BaseModel):
    code: str
    kind: Literal["gift_plan", "gift_credits"] = "gift_plan"
    activated_plan: Literal["free", "pro", "business"] = "free"
    duration_days: int = 0
    plan_expires_at: int = 0
    credits_added: int = 0
    credit_balance: int = 0
    credit_expires_at: int = 0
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
    credit_balance: int = 0
    credit_expires_at: int = 0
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
