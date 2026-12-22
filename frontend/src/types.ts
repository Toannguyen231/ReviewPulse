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

export interface VisionDefectFinding {
  image_name: string;
  detected_category: string;
  severity: 'Nghiêm trọng' | 'Trung bình' | 'Nhẹ / Bình thường';
  visual_evidence: string;
  suggested_fix: string;
  confidence_note: string;
}

export interface VisionAnalyzeResponse {
  mode: 'gemini_live' | 'demo_mock';
  mode_note: string;
  overall_verdict: string;
  defect_counts: Record<string, number>;
  findings: VisionDefectFinding[];
}

export interface AlertConfigInput {
  enabled: boolean;
  channel: 'telegram' | 'webhook';
  telegram_bot_token: string;
  telegram_chat_id: string;
  webhook_url: string;
  negative_pct_threshold: number;
  min_negative_reviews: number;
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

export interface AlertConfigResponse {
  enabled: boolean;
  channel: 'telegram' | 'webhook';
  has_telegram_token: boolean;
  telegram_bot_token_masked: string;
  telegram_chat_id: string;
  webhook_url: string;
  negative_pct_threshold: number;
  min_negative_reviews: number;
  logs: AlertLogItem[];
}

export interface AlertTestResponse {
  status: string;
  detail: string;
  preview_message: string;
  log: AlertLogItem;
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
  | { kind: 'file'; file: File }
  | { kind: 'text'; rawText: string };

export type PlanId = 'free' | 'pro' | 'business';
export type UserRole = 'user' | 'admin';
export type OrderStatus = 'pending' | 'approved' | 'rejected';
export type PromoKind = 'gift_plan' | 'discount_pct';
export type BannerTone = 'info' | 'promo' | 'warning';

export interface BillingSettingsInput {
  payments_enabled: boolean;
  bank_id: string;
  account_no: string;
  account_name: string;
  pro_price_vnd: number;
  business_price_vnd: number;
}

export interface BillingOrderItem {
  order_code: string;
  user_id: string;
  user_email: string;
  target_plan: 'pro' | 'business';
  amount_vnd: number;
  months: number;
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
  is_active?: boolean;
  reset_daily_quota?: boolean;
  admin_note?: string;
}

export interface PromoCodeCreateInput {
  code: string;
  kind: PromoKind;
  target_plan: 'pro' | 'business' | 'any';
  duration_days: number;
  discount_pct: number;
  max_uses: number;
  valid_days: number;
  description: string;
}

export interface PromoCodeItem {
  code: string;
  kind: PromoKind;
  target_plan: 'pro' | 'business' | 'any';
  duration_days: number;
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
  target_plan: 'pro' | 'business' | 'any';
  duration_days: number;
  discount_pct: number;
  description: string;
}

export interface RedeemCodeResponse {
  code: string;
  activated_plan: 'pro' | 'business';
  duration_days: number;
  plan_expires_at: number;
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
