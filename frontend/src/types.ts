export type SentimentKey = 'positive' | 'neutral' | 'negative';

export interface KpiSummary {
  total_reviews: number;
  valid_reviews: number;
  spam_filtered_count: number;
  spam_filtered_pct: number;
  negative_count: number;
  negative_pct: number;
  top_pain_point: string;
  top_pain_point_count: number;
  top_pain_point_pct: number;
}

export interface CategoryStat {
  category: string;
  count: number;
  percentage: number;
  quotes: string[];
}

export interface SentimentStat {
  key: SentimentKey;
  label: string;
  count: number;
  percentage: number;
}

export interface ActionRecommendation {
  priority: 'Cao' | 'Trung bình';
  area: string;
  title: string;
  concrete_action: string;
  copywriting_fix: string;
}

export interface ActionReportOutput {
  top_weaknesses_summary: string[];
  top_strengths_summary: string[];
  recommendations: ActionRecommendation[];
}

export interface EnrichedReview {
  review_id: string;
  rating: number | null;
  created_at: string;
  author: string;
  variant: string;
  comment: string;
  sentiment: SentimentKey;
  categories: string[];
  key_quote: string;
  summary_point: string;
  images?: string[];
}

export interface FilteredSpamItem {
  review_id: string;
  rating: number | null;
  comment: string;
  reason: string;
}

export interface TrendPoint {
  period: string;
  start_date: string;
  total_valid: number;
  negative_count: number;
  negative_pct: number;
  category_counts: Record<string, number>;
  category_pcts: Record<string, number>;
}

export interface TrendAnalysis {
  has_dates: boolean;
  parsed_date_count: number;
  weekly: TrendPoint[];
  monthly: TrendPoint[];
  spike_alerts: string[];
}

export type SkuTag = '' | 'own_shop' | 'competitor' | 'research';

export interface AnalysisResult {
  gemini_reviews?: number | null;
  collection_mode?: "quick" | "all" | null;
  collection_filter?: string;
  collection_finished?: boolean | null;
  first_page?: number | null;
  last_page?: number | null;
  marketplace_rating?: number | null;
  marketplace_rating_count?: string;
  rating_counts?: Record<string, number>;
  session_id?: string;
  product_title?: string;
  source_url?: string;
  sku_tag?: SkuTag;
  mode: 'gemini_live' | 'demo_mock';
  mode_note: string;
  batch_count: number;
  batch_size: number;
  kpis: KpiSummary;
  pain_points: CategoryStat[];
  praise_points: CategoryStat[];
  sentiments: SentimentStat[];
  action_report: ActionReportOutput;
  reviews: EnrichedReview[];
  filtered_spam: FilteredSpamItem[];
  trends?: TrendAnalysis;
}

export interface SessionSummaryItem {
  session_id: string;
  created_at: string;
  product_title: string;
  source_url: string;
  mode: string;
  total_reviews: number;
  valid_reviews: number;
  negative_pct: number;
  top_pain_point: string;
  sku_tag?: SkuTag;
}

export interface ListingRewriteRequest {
  session_id?: string;
  product_title: string;
  current_description: string;
  target_platform: 'Shopee' | 'TikTok Shop';
  top_pain_points: string[];
  top_praise_points: string[];
}

export interface ListingFaqItem {
  question: string;
  answer: string;
}

export interface ListingRewriteOutput {
  before_score: number;
  after_score: number;
  critique_points: string[];
  optimized_title: string;
  hook_bullets: string[];
  full_description: string;
  faq_items: ListingFaqItem[];
}

export interface ListingRewriteResponse {
  mode: 'gemini_live' | 'demo_mock';
  mode_note: string;
  rewrite: ListingRewriteOutput;
}

export type ResponsibilityOwner =
  | 'Chất lượng hàng / QC'
  | 'Đóng gói & Soạn đơn'
  | 'Vận chuyển & Chống sốc'
  | 'Ảnh không hợp lệ / Spam'
  | 'Cần kiểm tra thêm';

export interface VisionDefectFinding {
  image_name: string;
  detected_category: string;
  severity: 'Nghiêm trọng' | 'Trung bình' | 'Nhẹ / Bình thường';
  responsibility: ResponsibilityOwner;
  is_relevant_evidence: boolean;
  visual_evidence: string;
  suggested_fix: string;
  public_reply: string;
  internal_zalo_note: string;
  dispute_hint: string;
  confidence_note: string;
  source_url?: string;
  review_comment?: string;
  rating?: number | null;
  variant?: string;
}

export interface VisionAnalyzeResponse {
  mode: 'gemini_live' | 'demo_mock';
  mode_note: string;
  overall_verdict: string;
  batch_zalo_summary: string;
  defect_counts: Record<string, number>;
  responsibility_counts: Record<string, number>;
  irrelevant_count: number;
  findings: VisionDefectFinding[];
}

export interface VisionUrlItem {
  url: string;
  comment?: string;
  rating?: number | null;
  variant?: string;
}

export interface VisionAnalyzeUrlsRequest {
  product_title?: string;
  items: VisionUrlItem[];
}

export type MarketTargetChannel = 'Shopee' | 'TikTok Shop' | 'Cả hai sàn';

export interface MarketAnalyzeRequest {
  session_ids: string[];
  niche_name?: string;
  target_channel?: MarketTargetChannel;
}

export interface MarketCompetitorSummary {
  session_id: string;
  product_title: string;
  source_url: string;
  total_reviews: number;
  valid_reviews: number;
  negative_pct: number;
  health_score: number;
  top_pain_point: string;
  top_pain_point_pct: number;
}

export interface MarketCategoryCell {
  session_id: string;
  product_title: string;
  count: number;
  percentage: number;
}

export interface MarketPainRow {
  category: string;
  affected_competitors: number;
  total_competitors: number;
  total_mentions: number;
  market_pct: number;
  max_competitor_pct: number;
  quotes: string[];
  per_competitor: MarketCategoryCell[];
}

export interface MarketPraiseRow {
  category: string;
  affected_competitors: number;
  total_competitors: number;
  total_mentions: number;
  market_pct: number;
  quotes: string[];
}

export interface MarketCoverAngle {
  slide_slot?: string;
  headline: string;
  sub_headline?: string;
  attacked_pain: string;
  visual_proof_idea: string;
  designer_brief?: string;
}

export interface MarketVideoHook {
  angle_tag: string;
  hook_3s: string;
  on_screen_text?: string;
  body_outline: string;
  cta_line?: string;
  compliance_note?: string;
  target_pain: string;
}

export interface MarketRootCauseItem {
  parent_category: string;
  sub_issue: string;
  severity: 'Chí mạng' | 'Cao' | 'Trung bình';
  customer_language: string;
  business_impact: string;
}

export interface LiveObjectionCard {
  customer_objection: string;
  source_pain: string;
  host_reply_script: string;
  live_demo_action: string;
}

export interface AgencyActionSprint {
  phase: string;
  owner_team: string;
  deliverables: string;
  target_kpi: string;
}

export interface MarketPlaybook {
  market_summary: string;
  root_cause_clusters?: MarketRootCauseItem[];
  product_sourcing_checklist: string[];
  shopee_cover_angles: MarketCoverAngle[];
  tiktok_video_hooks: MarketVideoHook[];
  live_objection_battlecard?: LiveObjectionCard[];
  execution_roadmap?: AgencyActionSprint[];
  positioning_tip: string;
}

export interface MarketAnalyzeResponse {
  report_id?: string;
  mode: 'gemini_live' | 'demo_mock';
  mode_note: string;
  model_name: string;
  niche_name: string;
  target_channel: MarketTargetChannel;
  competitor_count: number;
  total_reviews: number;
  total_valid_reviews: number;
  total_spam_filtered: number;
  avg_negative_pct: number;
  competitors: MarketCompetitorSummary[];
  market_pains: MarketPainRow[];
  market_praises: MarketPraiseRow[];
  playbook: MarketPlaybook;
}

export type PublicShareKind = 'session' | 'market';

export interface ShareStatusResponse {
  shared: boolean;
  kind: PublicShareKind;
  target_id: string;
  share_token: string;
  share_path: string;
  view_count: number;
  created_at: string;
}

export interface PublicReviewItem {
  rating: number | null;
  created_at: string;
  variant: string;
  comment: string;
  sentiment: SentimentKey;
  categories: string[];
  key_quote: string;
  summary_point: string;
}

export interface PublicSessionReport {
  product_title: string;
  source_url: string;
  marketplace_rating?: number | null;
  marketplace_rating_count?: string;
  rating_counts?: Record<string, number>;
  mode: 'gemini_live' | 'demo_mock';
  kpis: KpiSummary;
  pain_points: CategoryStat[];
  praise_points: CategoryStat[];
  sentiments: SentimentStat[];
  action_report: ActionReportOutput;
  reviews: PublicReviewItem[];
  trends?: TrendAnalysis;
}

export interface PublicMarketCompetitor {
  key: string;
  product_title: string;
  source_url: string;
  total_reviews: number;
  valid_reviews: number;
  negative_pct: number;
  health_score: number;
  top_pain_point: string;
  top_pain_point_pct: number;
}

export interface PublicMarketCategoryCell {
  key: string;
  product_title: string;
  count: number;
  percentage: number;
}

export interface PublicMarketPainRow {
  category: string;
  affected_competitors: number;
  total_competitors: number;
  total_mentions: number;
  market_pct: number;
  max_competitor_pct: number;
  quotes: string[];
  per_competitor: PublicMarketCategoryCell[];
}

export interface PublicMarketReport {
  niche_name: string;
  target_channel: MarketTargetChannel;
  competitor_count: number;
  total_reviews: number;
  total_valid_reviews: number;
  total_spam_filtered: number;
  avg_negative_pct: number;
  competitors: PublicMarketCompetitor[];
  market_pains: PublicMarketPainRow[];
  market_praises: MarketPraiseRow[];
  playbook: MarketPlaybook;
}

export interface PublicShareResponse {
  share_token: string;
  kind: PublicShareKind;
  is_demo: boolean;
  shared_at: string;
  view_count: number;
  session_report?: PublicSessionReport | null;
  market_report?: PublicMarketReport | null;
}

export interface AlertConfigInput {
  enabled: boolean;
  channel: 'telegram' | 'webhook';
  telegram_bot_token: string;
  telegram_chat_id: string;
  webhook_url: string;
  negative_pct_threshold: number;
  min_negative_reviews: number;
  urgent_keywords?: string[];
}

export interface AlertLogItem {
  id: number;
  created_at: string;
  session_id: string;
  product_title: string;
  channel: string;
  status: string;
  summary_text: string;
}

export interface MonitoredProductItem {
  product_key: string;
  product_title: string;
  source_url: string;
  seen_count: number;
  last_checked_at: string;
  last_new_count: number;
  last_alert_count: number;
  last_status: string;
  last_note: string;
}

export interface AlertConfigResponse {
  enabled: boolean;
  channel: 'telegram' | 'webhook';
  has_telegram_token: boolean;
  telegram_bot_token_masked: string;
  telegram_chat_id: string;
  webhook_url: string;
  negative_pct_threshold: number;
  min_negative_reviews: number;
  urgent_keywords: string[];
  logs: AlertLogItem[];
  monitored_products?: MonitoredProductItem[];
}

export interface AlertTestResponse {
  status: string;
  detail: string;
  preview_message: string;
  log: AlertLogItem;
}

export interface AssistantChatTurn {
  role: 'user' | 'assistant';
  content: string;
}

export interface AssistantActionItem {
  label: string;
  tab:
    | 'overview'
    | 'ingest'
    | 'compare'
    | 'progress'
    | 'vision'
    | 'optimizer'
    | 'alerts'
    | 'history'
    | 'extension'
    | 'billing'
    | 'account';
}

export interface AssistantChatResponse {
  reply: string;
  mode: 'gemini_live' | 'guide_fallback';
  suggested_actions: AssistantActionItem[];
  follow_up_prompts: string[];
  remaining_today: number;
  daily_limit: number;
}

export interface HealthResponse {
  status: string;
  ai_configured: boolean;
}

export interface StreamProgressState {
  step: string;
  progress: number;
  message: string;
  batchIndex?: number;
  batchTotal?: number;
}

export type AnalyzePayload =
  | { kind: 'file'; file: File; productTitle?: string }
  | { kind: 'text'; rawText: string; productTitle?: string };

export type PlanId = 'free' | 'pro' | 'business';
export type OrderTarget = 'pro' | 'business' | 'credit_pack';
export type UserRole = 'user' | 'admin';
export type OrderStatus = 'pending' | 'approved' | 'rejected';
export type PromoKind = 'gift_plan' | 'gift_credits' | 'discount_pct';
export type PromoTarget = 'pro' | 'business' | 'credit_pack' | 'any';
export type BannerTone = 'info' | 'promo' | 'warning';

export interface BillingSettingsInput {
  payments_enabled: boolean;
  bank_id: string;
  account_no: string;
  account_name: string;
  pro_price_vnd: number;
  business_price_vnd: number;
  credit_pack_price_vnd: number;
}

export interface BillingOrderItem {
  order_code: string;
  user_id: string;
  user_email: string;
  target_plan: OrderTarget;
  amount_vnd: number;
  months: number;
  credits_granted?: number;
  status: OrderStatus;
  created_at: string;
  processed_at: string;
  note: string;
  bank_id: string;
  account_no: string;
  account_name: string;
  promo_code?: string;
  discount_vnd?: number;
  transaction_ref?: string | null;
}

export interface BillingOverviewResponse extends BillingSettingsInput {
  current_plan: PlanId;
  plan_expires_at: number;
  credit_balance: number;
  credit_expires_at: number;
  credit_pack_credits: number;
  credit_pack_days: number;
  checkout_available: boolean;
  plans: Record<PlanId, {analysis: number; tools: number; max_reviews: number; max_chars: number}>;
  term_days: number;
  orders: BillingOrderItem[];
}

export interface AdminDailyPoint {
  date: string;
  iso_date: string;
  revenue_vnd: number;
  new_users: number;
  new_reports: number;
}

export interface AdminOverviewResponse {
  total_users: number;
  active_paid_users: number;
  pro_users: number;
  business_users: number;
  credit_pack_users?: number;
  credit_pack_revenue_vnd?: number;
  pending_orders: number;
  pending_amount_vnd: number;
  approved_revenue_vnd: number;
  estimated_mrr_vnd: number;
  total_reports: number;
  ai_calls_today: number;
  new_users_7d: number;
  active_promos: number;
  project_budget: {limit: number; used: number; remaining: number};
  ai_configured: boolean;
  smtp_configured: boolean;
  google_oauth_configured: boolean;
  registration_open: boolean;
  banner_enabled: boolean;
  daily_series: AdminDailyPoint[];
}

export interface AdminUserItem {
  id: string;
  email: string;
  role: UserRole;
  plan: PlanId;
  plan_expires_at: number;
  credit_balance?: number;
  credit_expires_at?: number;
  is_active: boolean;
  created_at: string;
  report_count: number;
  last_report_at: string;
  admin_note: string;
  analysis_used_today: number;
  tools_used_today: number;
  has_google?: boolean;
  active_sessions?: number;
}

export interface AdminCreateUserInput {
  email: string;
  password: string;
  plan: PlanId;
  duration_days: number;
  admin_note: string;
}

export interface AdminUserReportItem {
  session_id: string;
  created_at: string;
  product_title: string;
  source_url: string;
  mode: string;
  total_reviews: number;
  valid_reviews: number;
  negative_pct: number;
  top_pain_point: string;
  sku_tag?: SkuTag;
}

export interface AdminUserDetailResponse {
  user: AdminUserItem;
  reports: AdminUserReportItem[];
  orders: BillingOrderItem[];
}

export interface AdminAuditEntry {
  id: number;
  created_at: string;
  actor_email: string;
  action: string;
  target: string;
  detail: string;
}

export type OrderDecision =
  | { action: 'approve'; transaction_ref: string; confirmed_amount_vnd: number }
  | { action: 'reject'; note: string };

export interface AdminUpdateUserInput {
  plan?: PlanId;
  duration_days?: number;
  add_credits?: number;
  credit_days?: number;
  is_active?: boolean;
  reset_daily_quota?: boolean;
  admin_note?: string;
}

export interface PromoCodeCreateInput {
  code: string;
  kind: PromoKind;
  target_plan: PromoTarget;
  duration_days: number;
  credit_amount?: number;
  discount_pct: number;
  max_uses: number;
  valid_days: number;
  description: string;
}

export interface PromoCodeItem {
  code: string;
  kind: PromoKind;
  target_plan: PromoTarget;
  duration_days: number;
  credit_amount?: number;
  discount_pct: number;
  max_uses: number;
  used_count: number;
  expires_at: number;
  is_active: boolean;
  description: string;
  created_at: string;
}

export interface PromoPreviewResponse {
  code: string;
  kind: PromoKind;
  target_plan: PromoTarget;
  duration_days: number;
  credit_amount?: number;
  discount_pct: number;
  description: string;
}

export interface RedeemCodeResponse {
  code: string;
  kind?: 'gift_plan' | 'gift_credits';
  activated_plan: PlanId;
  duration_days: number;
  plan_expires_at: number;
  credits_added?: number;
  credit_balance?: number;
  credit_expires_at?: number;
  message: string;
}

export interface SystemAnnouncementResponse {
  enabled: boolean;
  tone: BannerTone;
  title: string;
  message: string;
}

export interface AdminSystemSettings {
  registration_open: boolean;
  daily_gemini_limit: number;
  banner_enabled: boolean;
  banner_tone: BannerTone;
  banner_title: string;
  banner_message: string;
}

export type AccountSection = 'profile' | 'security' | 'data';

export type PlatformChoice = 'Shopee' | 'TikTok Shop' | 'Lazada' | 'Tiki' | 'Đa sàn';

export interface AccountProfile {
  id: string;
  email: string;
  display_name: string;
  primary_platform: PlatformChoice;
  industry: string;
  contact_phone: string;
  created_at: string;
  role: UserRole;
  plan: PlanId;
  plan_expires_at: number;
  credit_balance?: number;
  credit_expires_at?: number;
  auth_provider: 'password' | 'google';
  reports_count: number;
  active_sessions_count: number;
  extension_sessions_count: number;
  alerts_enabled: boolean;
  has_approved_orders: boolean;
}

export interface AccountProfileUpdateInput {
  display_name: string;
  primary_platform: PlatformChoice;
  industry: string;
  contact_phone: string;
}

export interface ActiveSessionItem {
  session_ref: string;
  scope: 'dashboard' | 'extension';
  device_label: string;
  created_at: number;
  expires_at: number;
  is_current: boolean;
}
