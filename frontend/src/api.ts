import type {
  AccountProfile,
  AccountProfileUpdateInput,
  ActiveSessionItem,
  AdminAuditEntry,
  AdminCreateUserInput,
  AdminOverviewResponse,
  AdminSystemSettings,
  OrderDecision,
  AdminUpdateUserInput,
  AdminUserDetailResponse,
  AdminUserItem,
  AlertConfigInput,
  AlertConfigResponse,
  AlertTestResponse,
  AnalysisResult,
  AnalyzePayload,
  AssistantChatResponse,
  AssistantChatTurn,
  BillingOrderItem,
  BillingOverviewResponse,
  BillingSettingsInput,
  HealthResponse,
  ListingRewriteRequest,
  ListingRewriteResponse,
  MarketAnalyzeRequest,
  MarketAnalyzeResponse,
  OrderTarget,
  PlanId,
  PromoCodeCreateInput,
  PromoCodeItem,
  PromoPreviewResponse,
  PublicShareKind,
  PublicShareResponse,
  RedeemCodeResponse,
  SessionSummaryItem,
  ShareStatusResponse,
  SkuTag,
  StreamProgressState,
  SystemAnnouncementResponse,
  UserRole,
  VisionAnalyzeResponse,
  VisionAnalyzeUrlsRequest,
} from './types';

export const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL ?? '').trim().replace(/\/+$/, '');

export interface Shop {
  id: string;
  email: string;
  display_name?: string;
  role?: UserRole;
  plan?: PlanId;
  plan_expires_at?: number;
  credit_balance?: number;
  credit_expires_at?: number;
}

export interface LoginSession {
  access_token: string;
  expires_at: number;
  user: Shop;
}

const sessionKey = `reviewpulse.auth.v2:${API_BASE_URL}`;
export const sessionExpired = 'reviewpulse:expired';
export const sessionUpdated = 'reviewpulse:session-updated';
export const quotaChanged = 'reviewpulse:quota-changed';
export const adminStateChanged = 'reviewpulse:admin-updated';

export interface Allowance {
  limit: number;
  used: number;
  remaining: number;
}

export interface DailyQuota {
  max_reviews?: number;
  gemini_available?: boolean;
  plan?: PlanId;
  plan_expires_at?: number;
  credit_balance?: number;
  credit_expires_at?: number;
  reset_period?: 'daily' | 'weekly';
  analysis: Allowance;
  tools: Allowance;
  resets_at: string;
}

export function savedSession(): LoginSession | null {
  try {
    const saved = JSON.parse(sessionStorage.getItem(sessionKey) || 'null');
    return saved?.access_token && saved.expires_at * 1000 > Date.now() ? saved : null;
  } catch {
    return null;
  }
}

let current = savedSession();

export function updateSession(session: LoginSession | null) {
  current = session;
  if (session) sessionStorage.setItem(sessionKey, JSON.stringify(session));
  else sessionStorage.removeItem(sessionKey);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(sessionUpdated));
  }
}

export function patchSessionUser(patch: Partial<Shop>) {
  if (!current) return;
  updateSession({
    ...current,
    user: { ...current.user, ...patch },
  });
}

async function apiFetch(path: string, options?: RequestInit): Promise<Response> {
  const token = current?.access_token;
  const headers = new Headers(options?.headers);
  if (token) headers.set('Authorization', `Bearer ${token}`);
  const response = await fetch(`${API_BASE_URL}/api${path}`, {
    ...options, headers, cache: 'no-store', redirect: 'error',
  });
  if (response.status === 401 && token && token === current?.access_token) {
    updateSession(null);
    window.dispatchEvent(new Event(sessionExpired));
  }
  return response;
}

export async function fetchQuota(signal: AbortSignal): Promise<DailyQuota> {
  const response = await apiFetch('/quota', { signal });
  if (!response.ok) throw new Error('Không tải được số lượt AI.');
  return response.json();
}

// A stream may reserve its turn after headers arrive. Refresh only once it settles.
function withQuotaRefresh<Args extends unknown[], T>(request: (...args: Args) => Promise<T>) {
  return (...args: Args) => {
    const token = current?.access_token;
    return request(...args).finally(() => {
      if (token && token === current?.access_token) window.dispatchEvent(new Event(quotaChanged));
    });
  };
}

export interface AuthProviders {
  google_enabled: boolean;
  google_client_id: string;
  smtp_configured: boolean;
  require_signup_otp: boolean;
  email_delivery_enabled: boolean;
  email_signup_enabled: boolean;
  signup_by_invitation: boolean;
  registration_open?: boolean;
}

export interface SendOtpResult {
  sent: boolean;
  expires_in: number;
  message: string;
}

export interface ExtensionPairCode {
  code: string;
  expires_in: number;
}

export async function fetchAuthProviders(): Promise<AuthProviders> {
  const response = await apiFetch('/auth/providers');
  if (!response.ok) {
    throw new Error('Không thể tải cấu hình đăng nhập từ máy chủ.');
  }
  return response.json() as Promise<AuthProviders>;
}

export async function authenticate(
  mode: 'login' | 'register',
  email: string,
  password: string,
  otpCode = '',
  profile?: Partial<AccountProfileUpdateInput>,
) {
  const payload =
    mode === 'register'
      ? {
          email: email.trim(),
          password,
          otp_code: otpCode.trim(),
          ...(profile
            ? {
                display_name: (profile.display_name ?? '').trim(),
                primary_platform: profile.primary_platform ?? 'Shopee',
                industry: (profile.industry ?? '').trim(),
                contact_phone: (profile.contact_phone ?? '').trim(),
              }
            : {}),
        }
      : { email: email.trim(), password };
  const response = await apiFetch(`/auth/${mode}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(typeof body.detail === 'string' ? body.detail : 'Không thể xác thực tài khoản.');
  }
  return response.json() as Promise<LoginSession>;
}

export async function authenticateWithGoogle(credential: string): Promise<LoginSession> {
  const response = await apiFetch('/auth/google', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ credential }),
  });
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(
      typeof body.detail === 'string' ? body.detail : 'Không thể đăng nhập bằng Google.',
    );
  }
  return response.json() as Promise<LoginSession>;
}

export async function sendEmailOtp(
  email: string,
  purpose: 'register' | 'reset',
): Promise<SendOtpResult> {
  const response = await apiFetch('/auth/send-otp', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: email.trim(), purpose }),
  });
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(
      typeof body.detail === 'string' ? body.detail : 'Không thể gửi mã xác thực OTP.',
    );
  }
  return response.json() as Promise<SendOtpResult>;
}

export async function resetPasswordWithOtp(
  email: string,
  otpCode: string,
  newPassword: string,
): Promise<LoginSession> {
  const response = await apiFetch('/auth/reset-password', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: email.trim(),
      otp_code: otpCode.trim(),
      new_password: newPassword,
    }),
  });
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(
      typeof body.detail === 'string' ? body.detail : 'Không thể đặt lại mật khẩu.',
    );
  }
  return response.json() as Promise<LoginSession>;
}

export async function createExtensionPairCode(): Promise<ExtensionPairCode> {
  const response = await apiFetch('/auth/extension-code', { method: 'POST' });
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(
      typeof body.detail === 'string' ? body.detail : 'Không thể tạo mã kết nối Extension.',
    );
  }
  return response.json() as Promise<ExtensionPairCode>;
}

export async function verifySession(): Promise<Shop> {
  const response = await apiFetch('/auth/me');
  if (!response.ok) throw new Error('Không thể xác thực phiên đăng nhập.');
  return response.json() as Promise<Shop>;
}

export async function logout() {
  const response = await apiFetch('/auth/logout', { method: 'POST' });
  if (!response.ok && response.status !== 401) throw new Error('Không thể kết thúc phiên trên máy chủ.');
}

function buildFormData(payload: AnalyzePayload): FormData {
  const form = new FormData();
  if (payload.kind === 'file') {
    form.append('file', payload.file);
  } else {
    form.append('raw_text', payload.rawText);
  }
  const cleanTitle = payload.productTitle?.trim();
  if (cleanTitle) {
    form.append('product_title', cleanTitle);
  }
  return form;
}

export async function fetchHealth(): Promise<HealthResponse> {
  const res = await apiFetch('/health');
  if (!res.ok) {
    throw new Error('Không thể kết nối tới máy chủ hệ thống.');
  }
  return res.json() as Promise<HealthResponse>;
}

export async function fetchSessionResult(sessionId: string): Promise<AnalysisResult> {
  const res = await apiFetch(`/sessions/${encodeURIComponent(sessionId)}`);
  if (!res.ok) {
    let message = 'Không tìm thấy báo cáo phân tích này hoặc báo cáo đã bị xóa.';
    try {
      const errJson = (await res.json()) as { detail?: string };
      if (errJson.detail) {
        message = errJson.detail;
      }
    } catch {
      // Keep friendly Vietnamese fallback message
    }
    throw new Error(message);
  }
  return res.json() as Promise<AnalysisResult>;
}

export const runAnalysisStream = withQuotaRefresh(async (
  payload: AnalyzePayload,
  onProgress: (state: StreamProgressState) => void,
): Promise<AnalysisResult> => {
  const res = await apiFetch('/analyze/stream', {
    method: 'POST',
    body: buildFormData(payload),
  });

  if (!res.ok) {
    let message = 'Yêu cầu phân tích thất bại. Vui lòng thử lại.';
    try {
      const errJson = (await res.json()) as { detail?: string };
      if (errJson.detail) {
        message = errJson.detail;
      }
    } catch {
      // Keep friendly Vietnamese fallback message
    }
    throw new Error(message);
  }

  if (!res.body) {
    throw new Error('Trình duyệt không hỗ trợ luồng tiến độ trực tiếp.');
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';
  let finalResult: AnalysisResult | null = null;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const lines = buffer.split('\n');
    buffer = lines.pop() ?? '';

    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line) continue;
      let evt: {
        type: 'progress' | 'result' | 'error';
        step?: string;
        progress?: number;
        message?: string;
        batch_index?: number;
        batch_total?: number;
        data?: AnalysisResult;
      };
      try {
        evt = JSON.parse(line);
      } catch {
        throw new Error('Kết nối bị gián đoạn khi đang nhận dữ liệu phân tích. Vui lòng thử lại.');
      }

      if (evt.type === 'error') {
        throw new Error(evt.message ?? 'Có lỗi xảy ra trong quá trình phân tích.');
      }

      if (evt.type === 'progress') {
        onProgress({
          step: evt.step ?? 'processing',
          progress: evt.progress ?? 10,
          message: evt.message ?? 'Đang xử lý dữ liệu...',
          batchIndex: evt.batch_index,
          batchTotal: evt.batch_total,
        });
      }

      if (evt.type === 'result' && evt.data) {
        onProgress({
          step: 'done',
          progress: 100,
          message: evt.message ?? 'Hoàn tất phân tích!',
        });
        finalResult = evt.data;
      }
    }
  }

  if (buffer.trim()) {
    let lastEvt: {
      type: string;
      message?: string;
      data?: AnalysisResult;
    };
    try {
      lastEvt = JSON.parse(buffer.trim());
    } catch {
      throw new Error('Kết nối bị gián đoạn trước khi hoàn tất phân tích. Vui lòng thử lại.');
    }
    if (lastEvt.type === 'result' && lastEvt.data) {
      finalResult = lastEvt.data;
    } else if (lastEvt.type === 'error') {
      throw new Error(lastEvt.message ?? 'Có lỗi xảy ra khi phân tích.');
    }
  }

  if (!finalResult) {
    throw new Error('Không nhận được kết quả phân tích từ máy chủ.');
  }

  return finalResult;
});

function escapeCsvCell(value: string | number | null | undefined): string {
  const raw = String(value ?? '');
  // Spreadsheet programs can evaluate formulas even when a cell is quoted.
  const str = /^[\s\u0000-\u001f]*[=+\-@＝＋－＠]|^[\t\r\n]/u.test(raw) ? "'" + raw : raw;
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function downloadCsvReport(result: AnalysisResult): void {
  const header = [
    'Mã review',
    'Số sao',
    'Ngày',
    'Phân loại hàng',
    'Cảm xúc',
    'Nhóm vấn đề / khen',
    'Trích dẫn nổi bật',
    'Nguyên văn bình luận',
  ];
  const sentimentLabel: Record<string, string> = {
    positive: 'Tích cực',
    neutral: 'Trung tính',
    negative: 'Tiêu cực',
  };

  const rows = result.reviews.map((r) => [
    r.review_id,
    r.rating ?? '',
    r.created_at,
    r.variant,
    sentimentLabel[r.sentiment] ?? r.sentiment,
    r.categories.join('; '),
    r.key_quote,
    r.comment,
  ]);

  const csvBody = [header, ...rows]
    .map((line) => line.map(escapeCsvCell).join(','))
    .join('\r\n');

  // UTF-8 BOM ensures Vietnamese characters display cleanly in Microsoft Excel on Windows
  const blob = new Blob([`\uFEFF${csvBody}`], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'reviewpulse-vn-bao-cao.csv';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function downloadMarkdownReport(result: AnalysisResult): void {
  const lines: string[] = [
    '# Báo Cáo Phân Tích ReviewPulse VN',
    '',
    `- **Chế độ phân tích:** ${result.mode === 'gemini_live' ? 'Trợ lý AI chuyên sâu' : 'Phân tích tiêu chuẩn'}`,
    `- **Tổng đánh giá nạp vào:** ${result.kpis.total_reviews}`,
    `- **Đánh giá hợp lệ sau lọc:** ${result.kpis.valid_reviews}`,
    `- **Đánh giá rác đã lọc:** ${result.kpis.spam_filtered_count} (${result.kpis.spam_filtered_pct}%)`,
    `- **Đánh giá tiêu cực:** ${result.kpis.negative_count} (${result.kpis.negative_pct}%)`,
    `- **Lỗi nghiêm trọng nhất:** ${result.kpis.top_pain_point} (${result.kpis.top_pain_point_count} lượt - ${result.kpis.top_pain_point_pct}%)`,
    '',
    '## 1. Thống kê nhóm vấn đề khách phàn nàn (Hệ thống tổng hợp chính xác)',
    '',
    '| Nhóm vấn đề | Số lượt | Tỷ lệ trên review hợp lệ |',
    '| --- | ---: | ---: |',
    ...result.pain_points.map(
      (p) => `| ${p.category} | ${p.count} | ${p.percentage}% |`,
    ),
    '',
    '## 2. Điểm yếu chính của sản phẩm / đối thủ',
    '',
    ...result.action_report.top_weaknesses_summary.map((s) => `- ${s}`),
    '',
    '## 3. Lý do khách khen / quyết định mua',
    '',
    ...result.action_report.top_strengths_summary.map((s) => `- ${s}`),
    '',
    '## 4. Đề xuất hành động & Sửa mô tả chốt đơn',
    '',
  ];

  result.action_report.recommendations.forEach((rec, idx) => {
    lines.push(`### ${idx + 1}. [${rec.priority}] ${rec.title} (${rec.area})`);
    lines.push(`- **Việc cần làm:** ${rec.concrete_action}`);
    lines.push(`- **Gợi ý câu chữ mô tả / CSKH:** "${rec.copywriting_fix}"`);
    lines.push('');
  });

  const blob = new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'reviewpulse-vn-bao-cao.md';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export async function fetchSessionsList(): Promise<SessionSummaryItem[]> {
  const res = await apiFetch('/sessions');
  if (!res.ok) {
    throw new Error('Không thể tải lịch sử của shop.');
  }
  return res.json() as Promise<SessionSummaryItem[]>;
}

export async function deleteSessionApi(sessionId: string): Promise<void> {
  const res = await apiFetch(`/sessions/${encodeURIComponent(sessionId)}`, {
    method: 'DELETE',
  });
  if (!res.ok) {
    throw new Error('Không thể xóa phiên phân tích khỏi cơ sở dữ liệu.');
  }
}

export async function updateSessionTagApi(
  sessionId: string,
  skuTag: SkuTag,
): Promise<{ session_id: string; sku_tag: SkuTag }> {
  const res = await apiFetch(`/sessions/${encodeURIComponent(sessionId)}/tag`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ sku_tag: skuTag }),
  });
  if (!res.ok) {
    throw new Error('Không thể cập nhật nhãn phân loại cho SKU này.');
  }
  return res.json() as Promise<{ session_id: string; sku_tag: SkuTag }>;
}

export const requestListingRewrite = withQuotaRefresh(async (
  payload: ListingRewriteRequest,
): Promise<ListingRewriteResponse> => {
  const res = await apiFetch('/listing/rewrite', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    let message = 'Không thể chấm điểm và viết lại mô tả sản phẩm.';
    try {
      const errJson = (await res.json()) as { detail?: string };
      if (errJson.detail) message = errJson.detail;
    } catch {
      // Keep fallback message
    }
    throw new Error(message);
  }
  return res.json() as Promise<ListingRewriteResponse>;
});

export const analyzeMarketGap = withQuotaRefresh(async (
  payload: MarketAnalyzeRequest,
): Promise<MarketAnalyzeResponse> => {
  const res = await apiFetch('/market/analyze', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    let message = 'Không thể tổng hợp bản đồ tử huyệt ngành hàng.';
    try {
      const errJson = (await res.json()) as { detail?: string };
      if (errJson.detail) message = errJson.detail;
    } catch {
      // Keep fallback message
    }
    throw new Error(message);
  }
  return res.json() as Promise<MarketAnalyzeResponse>;
});

export function downloadMarketPlaybookMarkdown(data: MarketAnalyzeResponse): void {
  const pb = data.playbook;
  const lines: string[] = [
    `# Bản Đồ Tử Huyệt Ngành Hàng & Bộ Brief Agency: ${data.niche_name}`,
    '',
    `- **Kênh ưu tiên:** ${data.target_channel}`,
    `- **Số đối thủ phân tích:** ${data.competitor_count} sản phẩm`,
    `- **Tổng đánh giá hợp lệ:** ${data.total_valid_reviews} / ${data.total_reviews} (đã lọc ${data.total_spam_filtered} bình luận rác)`,
    `- **Tỷ lệ tiêu cực toàn thị trường:** ${data.avg_negative_pct.toFixed(1)}%`,
    '',
    '## 1. Nhận định thị trường',
    pb.market_summary,
    '',
    '## 2. Bản đồ lỗi hệ thống trên nhóm đối thủ',
    '| Nhóm lỗi | Số đối thủ dính | Tổng lượt | Tỷ lệ chung |',
    '| --- | :---: | ---: | ---: |',
    ...data.market_pains.map(
      (p) =>
        `| ${p.category} | ${p.affected_competitors}/${p.total_competitors} | ${p.total_mentions} | ${p.market_pct.toFixed(1)}% |`,
    ),
    '',
  ];

  if (pb.root_cause_clusters && pb.root_cause_clusters.length > 0) {
    lines.push(
      '## 3. Phân rã nguyên nhân gốc & Ngôn ngữ khách hàng (VOC Bank)',
      ...pb.root_cause_clusters.flatMap((rc, idx) => [
        `### ${idx + 1}. [${rc.severity}] ${rc.sub_issue} *(${rc.parent_category})*`,
        `- **Ngôn ngữ khách dùng:** ${rc.customer_language}`,
        `- **Tác động kinh doanh:** ${rc.business_impact}`,
        '',
      ]),
    );
  }

  lines.push(
    '## 4. Checklist nhập hàng & QC tránh giẫm vết xe đổ đối thủ',
    ...pb.product_sourcing_checklist.map((item) => `- ${item}`),
    '',
    '## 5. Bộ Brief Ảnh bìa & Ảnh phụ Shopee cho Designer',
    ...pb.shopee_cover_angles.flatMap((c, idx) => [
      `### ${idx + 1}. ${c.slide_slot ? `${c.slide_slot} — ` : ''}${c.headline} *(Xử lý lỗi: ${c.attacked_pain})*`,
      ...(c.sub_headline ? [`- **Dòng phụ:** ${c.sub_headline}`] : []),
      `- **Ý tưởng chứng minh trực quan:** ${c.visual_proof_idea}`,
      ...(c.designer_brief ? [`- **Brief giao Designer:** ${c.designer_brief}`] : []),
      '',
    ]),
    '## 6. Kịch bản Video 35s TikTok Shop / Reels / GMV Max',
    ...pb.tiktok_video_hooks.flatMap((h, idx) => [
      `### ${idx + 1}. [${h.angle_tag}] *(Đánh vào: ${h.target_pain})*`,
      `- **Hook 0–3s:** "${h.hook_3s}"`,
      ...(h.on_screen_text ? [`- **Text nổi màn hình:** ${h.on_screen_text}`] : []),
      `- **Cảnh chứng minh 4–22s:** ${h.body_outline}`,
      ...(h.cta_line ? [`- **CTA 23–35s:** ${h.cta_line}`] : []),
      ...(h.compliance_note ? [`- **Lưu ý kiểm duyệt Ads:** ${h.compliance_note}`] : []),
      '',
    ]),
  );

  if (pb.live_objection_battlecard && pb.live_objection_battlecard.length > 0) {
    lines.push(
      '## 7. Livestream & CSKH Objection Battlecard',
      ...pb.live_objection_battlecard.flatMap((card, idx) => [
        `### ${idx + 1}. Khách hỏi: "${card.customer_objection}" *(${card.source_pain})*`,
        `- **Lời đáp Host Live / CSKH:** ${card.host_reply_script}`,
        `- **Thao tác chứng minh trên camera:** ${card.live_demo_action}`,
        '',
      ]),
    );
  }

  if (pb.execution_roadmap && pb.execution_roadmap.length > 0) {
    lines.push(
      '## 8. Lộ trình triển khai 30 ngày (Agency Execution Roadmap)',
      ...pb.execution_roadmap.flatMap((sp, idx) => [
        `### ${idx + 1}. ${sp.phase} — *Phụ trách: ${sp.owner_team}*`,
        `- **Đầu việc bàn giao:** ${sp.deliverables}`,
        `- **KPI mục tiêu:** ${sp.target_kpi}`,
        '',
      ]),
    );
  }

  lines.push('## Định vị bán hàng khác biệt', pb.positioning_tip);

  const blob = new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'reviewpulse-agency-brief-tu-huyet-nganh-hang.md';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export const analyzeVisionImages = withQuotaRefresh(async (
  formData: FormData,
): Promise<VisionAnalyzeResponse> => {
  const res = await apiFetch('/vision/analyze', {
    method: 'POST',
    body: formData,
  });
  if (!res.ok) {
    let message = 'Không thể phân tích ảnh review. Vui lòng kiểm tra định dạng ảnh.';
    try {
      const errJson = (await res.json()) as { detail?: string };
      if (errJson.detail) message = errJson.detail;
    } catch {
      // Keep fallback message
    }
    throw new Error(message);
  }
  return res.json() as Promise<VisionAnalyzeResponse>;
});

export const analyzeVisionUrls = withQuotaRefresh(async (
  payload: VisionAnalyzeUrlsRequest,
): Promise<VisionAnalyzeResponse> => {
  const res = await apiFetch('/vision/analyze-urls', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    let message = 'Không thể soi ảnh đánh giá đã gom từ sàn.';
    try {
      const errJson = (await res.json()) as { detail?: string };
      if (errJson.detail) message = errJson.detail;
    } catch {
      // Keep fallback message
    }
    throw new Error(message);
  }
  return res.json() as Promise<VisionAnalyzeResponse>;
});

export async function fetchAlertConfig(): Promise<AlertConfigResponse> {
  const res = await apiFetch('/alerts/config');
  if (!res.ok) {
    throw new Error('Không thể tải cấu hình cảnh báo của shop.');
  }
  return res.json() as Promise<AlertConfigResponse>;
}

export async function resetAlertConfig(): Promise<AlertConfigResponse> {
  const res = await apiFetch('/alerts/config', { method: 'DELETE' });
  if (!res.ok) throw new Error('Không thể xóa cấu hình cảnh báo.');
  return res.json() as Promise<AlertConfigResponse>;
}

export async function removeMonitoredProductApi(productKey: string): Promise<AlertConfigResponse> {
  const res = await apiFetch(`/alerts/watchlist?product_key=${encodeURIComponent(productKey)}`, {
    method: 'DELETE',
  });
  if (!res.ok) throw new Error('Không thể gỡ sản phẩm khỏi danh sách theo dõi.');
  return res.json() as Promise<AlertConfigResponse>;
}

export async function sendAssistantChatApi(payload: {
  message: string;
  active_tab: string;
  session_id?: string;
  history: AssistantChatTurn[];
}): Promise<AssistantChatResponse> {
  const res = await apiFetch('/assistant/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      message: payload.message,
      active_tab: payload.active_tab,
      session_id: payload.session_id ?? '',
      history: payload.history.slice(-6),
    }),
  });
  if (!res.ok) {
    let message = 'Trợ lý tạm bận. Vui lòng thử lại sau vài giây.';
    try {
      const errJson = (await res.json()) as { detail?: string };
      if (errJson.detail) message = errJson.detail;
    } catch {
      // Keep fallback message
    }
    throw new Error(message);
  }
  return res.json() as Promise<AssistantChatResponse>;
}

export async function saveAlertConfig(
  payload: AlertConfigInput,
): Promise<AlertConfigResponse> {
  const res = await apiFetch('/alerts/config', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(typeof body.detail === 'string' ? body.detail : 'Không thể lưu cấu hình cảnh báo.');
  }
  return res.json() as Promise<AlertConfigResponse>;
}

export async function triggerTestAlert(
  sessionId: string,
  dryRun: boolean,
): Promise<AlertTestResponse> {
  const res = await apiFetch('/alerts/test', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ session_id: sessionId, dry_run: dryRun }),
  });
  if (!res.ok) {
    let message = 'Không thể chạy thử cảnh báo Bot.';
    try {
      const errJson = (await res.json()) as { detail?: string };
      if (errJson.detail) message = errJson.detail;
    } catch {
      // Keep fallback message
    }
    throw new Error(message);
  }
  return res.json() as Promise<AlertTestResponse>;
}

// --- Billing & Subscription Plans ---

export async function fetchSystemAnnouncement(): Promise<SystemAnnouncementResponse> {
  const res = await apiFetch('/system/announcement');
  if (!res.ok) return { enabled: false, tone: 'info', title: '', message: '' };
  return res.json() as Promise<SystemAnnouncementResponse>;
}

export async function fetchBillingOverview(): Promise<BillingOverviewResponse> {
  const res = await apiFetch('/billing/overview');
  if (!res.ok) throw new Error('Không thể tải thông tin gói cước.');
  return res.json() as Promise<BillingOverviewResponse>;
}

export async function createUpgradeOrder(
  targetPlan: OrderTarget,
  months: number,
  expectedAmount: number,
  promoCode = '',
): Promise<BillingOrderItem> {
  const res = await apiFetch('/billing/orders', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      target_plan: targetPlan,
      months,
      expected_amount_vnd: expectedAmount,
      promo_code: promoCode.trim().toUpperCase(),
    }),
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(typeof body.detail === 'string' ? body.detail : 'Không thể tạo đơn nâng cấp.');
  }
  return res.json() as Promise<BillingOrderItem>;
}

export async function previewPromoCode(code: string): Promise<PromoPreviewResponse> {
  const res = await apiFetch('/billing/preview-code', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code: code.trim().toUpperCase() }),
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(typeof body.detail === 'string' ? body.detail : 'Mã ưu đãi không hợp lệ.');
  }
  return res.json() as Promise<PromoPreviewResponse>;
}

export async function redeemGiftCode(code: string): Promise<RedeemCodeResponse> {
  const res = await apiFetch('/billing/redeem-code', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code: code.trim().toUpperCase() }),
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(typeof body.detail === 'string' ? body.detail : 'Không thể kích hoạt mã ưu đãi.');
  }
  window.dispatchEvent(new Event(quotaChanged));
  return res.json() as Promise<RedeemCodeResponse>;
}

// --- Admin Portal APIs ---

export async function fetchAdminAudit(): Promise<AdminAuditEntry[]> {
  const res = await apiFetch('/admin/audit');
  if (!res.ok) throw new Error('Không thể tải nhật ký quản trị.');
  return res.json();
}

export async function fetchAdminOverview(): Promise<AdminOverviewResponse> {
  const res = await apiFetch('/admin/overview');
  if (!res.ok) throw new Error('Không có quyền truy cập hoặc không tải được tổng quan Admin.');
  return res.json() as Promise<AdminOverviewResponse>;
}

export async function fetchAdminUsers(
  search = '',
  planFilter: '' | 'free' | 'pro' | 'business' | 'locked' = '',
  sortBy: 'newest' | 'usage' | 'reports' = 'newest',
): Promise<AdminUserItem[]> {
  const params = new URLSearchParams();
  if (search.trim()) params.set('search', search.trim());
  if (planFilter) params.set('plan_filter', planFilter);
  if (sortBy !== 'newest') params.set('sort_by', sortBy);
  const qs = params.toString();
  const res = await apiFetch(`/admin/users${qs ? `?${qs}` : ''}`);
  if (!res.ok) throw new Error('Không thể tải danh sách người dùng.');
  return res.json() as Promise<AdminUserItem[]>;
}

export async function adminCreateUser(
  payload: AdminCreateUserInput,
): Promise<AdminUserItem> {
  const res = await apiFetch('/admin/users', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(typeof body.detail === 'string' ? body.detail : 'Không thể tạo tài khoản shop mới.');
  }
  window.dispatchEvent(new Event(adminStateChanged));
  return res.json() as Promise<AdminUserItem>;
}

export async function fetchAdminUserDetail(userId: string): Promise<AdminUserDetailResponse> {
  const res = await apiFetch(`/admin/users/${encodeURIComponent(userId)}/detail`);
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(typeof body.detail === 'string' ? body.detail : 'Không thể tải hồ sơ chi tiết shop.');
  }
  return res.json() as Promise<AdminUserDetailResponse>;
}

export async function adminUpdateUser(
  userId: string,
  payload: AdminUpdateUserInput,
): Promise<void> {
  const res = await apiFetch(`/admin/users/${encodeURIComponent(userId)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(typeof body.detail === 'string' ? body.detail : 'Không thể cập nhật người dùng.');
  }
  window.dispatchEvent(new Event(quotaChanged));
  window.dispatchEvent(new Event(adminStateChanged));
}

export async function adminResetUserPassword(
  userId: string,
  newPassword: string,
): Promise<void> {
  const res = await apiFetch(`/admin/users/${encodeURIComponent(userId)}/reset-password`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ new_password: newPassword }),
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(typeof body.detail === 'string' ? body.detail : 'Không thể đặt lại mật khẩu cho shop.');
  }
  window.dispatchEvent(new Event(adminStateChanged));
}

export async function adminRevokeUserSessions(
  userId: string,
): Promise<{ revoked_sessions: number }> {
  const res = await apiFetch(`/admin/users/${encodeURIComponent(userId)}/revoke-sessions`, {
    method: 'POST',
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(typeof body.detail === 'string' ? body.detail : 'Không thể đăng xuất ép buộc shop.');
  }
  window.dispatchEvent(new Event(adminStateChanged));
  return res.json() as Promise<{ revoked_sessions: number }>;
}

export async function adminDeleteUserReport(userId: string, sessionId: string): Promise<void> {
  const res = await apiFetch(
    `/admin/users/${encodeURIComponent(userId)}/reports/${encodeURIComponent(sessionId)}`,
    { method: 'DELETE' },
  );
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(typeof body.detail === 'string' ? body.detail : 'Không thể xóa báo cáo của shop.');
  }
  window.dispatchEvent(new Event(adminStateChanged));
}

export async function adminDeleteUser(userId: string): Promise<void> {
  const res = await apiFetch(`/admin/users/${encodeURIComponent(userId)}`, {
    method: 'DELETE',
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(typeof body.detail === 'string' ? body.detail : 'Không thể xóa tài khoản shop.');
  }
  window.dispatchEvent(new Event(adminStateChanged));
}

export async function fetchAdminOrders(status = ''): Promise<BillingOrderItem[]> {
  const q = status ? `?status=${encodeURIComponent(status)}` : '';
  const res = await apiFetch(`/admin/orders${q}`);
  if (!res.ok) throw new Error('Không thể tải danh sách đơn thanh toán.');
  return res.json() as Promise<BillingOrderItem[]>;
}

export async function adminProcessOrder(
  orderCode: string,
  decision: OrderDecision,
): Promise<BillingOrderItem> {
  const res = await apiFetch(`/admin/orders/${encodeURIComponent(orderCode)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(decision),
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(typeof body.detail === 'string' ? body.detail : 'Không thể xử lý đơn thanh toán.');
  }
  window.dispatchEvent(new Event(quotaChanged));
  window.dispatchEvent(new Event(adminStateChanged));
  return res.json() as Promise<BillingOrderItem>;
}

export async function adminSaveBillingSettings(
  payload: BillingSettingsInput,
): Promise<BillingSettingsInput> {
  const res = await apiFetch('/admin/billing-settings', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(typeof body.detail === 'string' ? body.detail : 'Kiểm tra thông tin ngân hàng và bảng giá.');
  }
  window.dispatchEvent(new Event(adminStateChanged));
  return res.json() as Promise<BillingSettingsInput>;
}

export async function fetchAdminPromos(): Promise<PromoCodeItem[]> {
  const res = await apiFetch('/admin/promos');
  if (!res.ok) throw new Error('Không thể tải danh sách mã ưu đãi.');
  return res.json() as Promise<PromoCodeItem[]>;
}

export async function adminCreatePromo(payload: PromoCodeCreateInput): Promise<PromoCodeItem> {
  const res = await apiFetch('/admin/promos', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(typeof body.detail === 'string' ? body.detail : 'Không thể tạo mã ưu đãi.');
  }
  window.dispatchEvent(new Event(adminStateChanged));
  return res.json() as Promise<PromoCodeItem>;
}

export async function adminTogglePromo(code: string, isActive: boolean): Promise<PromoCodeItem> {
  const res = await apiFetch(`/admin/promos/${encodeURIComponent(code)}/toggle`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ is_active: isActive }),
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(typeof body.detail === 'string' ? body.detail : 'Không thể cập nhật trạng thái mã.');
  }
  window.dispatchEvent(new Event(adminStateChanged));
  return res.json() as Promise<PromoCodeItem>;
}

export async function fetchAdminSystemSettings(): Promise<AdminSystemSettings> {
  const res = await apiFetch('/admin/system-settings');
  if (!res.ok) throw new Error('Không thể tải cấu hình vận hành hệ thống.');
  return res.json() as Promise<AdminSystemSettings>;
}

export async function adminSaveSystemSettings(
  payload: AdminSystemSettings,
): Promise<AdminSystemSettings> {
  const res = await apiFetch('/admin/system-settings', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(typeof body.detail === 'string' ? body.detail : 'Không thể lưu cấu hình vận hành.');
  }
  window.dispatchEvent(new Event(quotaChanged));
  window.dispatchEvent(new Event(adminStateChanged));
  return res.json() as Promise<AdminSystemSettings>;
}

function triggerCsvDownload(filename: string, header: string[], rows: Array<Array<string | number | null | undefined>>) {
  const csvBody = [header, ...rows]
    .map((line) => line.map(escapeCsvCell).join(','))
    .join('\r\n');
  const blob = new Blob([`\uFEFF${csvBody}`], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function downloadAdminUsersCsv(users: AdminUserItem[]): void {
  const header = [
    'Email shop',
    'Vai trò',
    'Gói hiện tại',
    'Lượt mua lẻ còn lại',
    'Hết hạn lượt lẻ (ISO)',
    'Trạng thái',
    'Hết hạn gói (ISO)',
    'Số báo cáo đã lưu',
    'Lượt phân tích hôm nay',
    'Lượt công cụ hôm nay',
    'Báo cáo gần nhất',
    'Ngày tạo tài khoản',
    'Ghi chú CSKH',
  ];
  const rows = users.map((u) => [
    u.email,
    u.role,
    u.plan.toUpperCase(),
    u.credit_balance ?? 0,
    (u.credit_expires_at ?? 0) > 0
      ? new Date((u.credit_expires_at ?? 0) * 1000).toISOString()
      : '',
    u.is_active ? 'Đang hoạt động' : 'Đã khóa',
    u.plan_expires_at > 0 ? new Date(u.plan_expires_at * 1000).toISOString() : '',
    u.report_count,
    u.analysis_used_today,
    u.tools_used_today,
    u.last_report_at,
    u.created_at,
    u.admin_note,
  ]);
  triggerCsvDownload('reviewpulse-danh-sach-shop.csv', header, rows);
}

export function downloadAdminOrdersCsv(orders: BillingOrderItem[]): void {
  const header = [
    'Mã đơn',
    'Email shop',
    'Loại gói',
    'Số tháng / gói',
    'Số lượt lẻ cộng',
    'Số tiền (VNĐ)',
    'Mã ưu đãi',
    'Giảm giá (VNĐ)',
    'Trạng thái',
    'Mã GD ngân hàng',
    'Ngày tạo',
    'Ngày đối soát',
    'Ghi chú',
  ];
  const rows = orders.map((o) => [
    o.order_code,
    o.user_email,
    o.target_plan === 'credit_pack' ? 'CREDIT_PACK' : o.target_plan.toUpperCase(),
    o.months,
    o.credits_granted ?? 0,
    o.amount_vnd,
    o.promo_code ?? '',
    o.discount_vnd ?? 0,
    o.status,
    o.transaction_ref ?? '',
    o.created_at,
    o.processed_at,
    o.note,
  ]);
  triggerCsvDownload('reviewpulse-sao-ke-don-hang.csv', header, rows);
}

async function readApiError(response: Response, fallback: string): Promise<string> {
  const body = await response.json().catch(() => ({}));
  return typeof body?.detail === 'string' && body.detail.trim() ? body.detail : fallback;
}

export async function fetchAccountProfile(): Promise<AccountProfile> {
  const response = await apiFetch('/account/profile');
  if (!response.ok) {
    throw new Error(await readApiError(response, 'Không thể tải hồ sơ tài khoản.'));
  }
  return response.json() as Promise<AccountProfile>;
}

export async function updateAccountProfile(
  payload: AccountProfileUpdateInput,
): Promise<AccountProfile> {
  const response = await apiFetch('/account/profile', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    throw new Error(await readApiError(response, 'Không thể cập nhật hồ sơ shop.'));
  }
  return response.json() as Promise<AccountProfile>;
}

export async function changeAccountPassword(
  currentPassword: string,
  newPassword: string,
): Promise<LoginSession> {
  const response = await apiFetch('/account/change-password', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      current_password: currentPassword,
      new_password: newPassword,
    }),
  });
  if (!response.ok) {
    throw new Error(await readApiError(response, 'Không thể đổi mật khẩu.'));
  }
  return response.json() as Promise<LoginSession>;
}

export async function fetchAccountSessions(): Promise<ActiveSessionItem[]> {
  const response = await apiFetch('/account/sessions');
  if (!response.ok) {
    throw new Error(await readApiError(response, 'Không thể tải danh sách phiên đăng nhập.'));
  }
  return response.json() as Promise<ActiveSessionItem[]>;
}

export async function revokeAccountSession(sessionRef: string): Promise<void> {
  const response = await apiFetch('/account/sessions/revoke', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ session_ref: sessionRef }),
  });
  if (!response.ok) {
    throw new Error(await readApiError(response, 'Không thể thu hồi phiên đăng nhập.'));
  }
}

export async function revokeOtherAccountSessions(): Promise<{ revoked_sessions: number }> {
  const response = await apiFetch('/account/sessions/revoke-others', {
    method: 'POST',
  });
  if (!response.ok) {
    throw new Error(await readApiError(response, 'Không thể đăng xuất các thiết bị khác.'));
  }
  return response.json() as Promise<{ revoked_sessions: number }>;
}

export async function downloadAccountDataExport(): Promise<void> {
  const response = await apiFetch('/account/export');
  if (!response.ok) {
    throw new Error(await readApiError(response, 'Không thể xuất dữ liệu tài khoản.'));
  }
  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'reviewpulse-account-data.json';
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export async function clearAllAccountReports(): Promise<{ deleted_reports: number }> {
  const response = await apiFetch('/account/reports', { method: 'DELETE' });
  if (!response.ok) {
    throw new Error(await readApiError(response, 'Không thể xóa kho báo cáo.'));
  }
  return response.json() as Promise<{ deleted_reports: number }>;
}

export function buildPublicShareUrl(sharePath: string): string {
  const clean = sharePath.startsWith('/') ? sharePath : `/${sharePath}`;
  if (typeof window === 'undefined') return `https://reviewpulse.ap.vn${clean}`;
  return `${window.location.origin}${clean}`;
}

export async function fetchShareStatus(
  kind: PublicShareKind,
  targetId: string,
): Promise<ShareStatusResponse> {
  const response = await apiFetch(`/shares/${kind}/${encodeURIComponent(targetId)}`);
  if (!response.ok) {
    throw new Error(await readApiError(response, 'Không thể kiểm tra trạng thái chia sẻ báo cáo.'));
  }
  return response.json() as Promise<ShareStatusResponse>;
}

export async function enablePublicShare(
  kind: PublicShareKind,
  targetId: string,
  regenerate = false,
): Promise<ShareStatusResponse> {
  const response = await apiFetch(`/shares/${kind}/${encodeURIComponent(targetId)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ regenerate }),
  });
  if (!response.ok) {
    throw new Error(await readApiError(response, 'Không thể tạo liên kết chia sẻ công khai.'));
  }
  return response.json() as Promise<ShareStatusResponse>;
}

export async function disablePublicShare(
  kind: PublicShareKind,
  targetId: string,
): Promise<ShareStatusResponse> {
  const response = await apiFetch(`/shares/${kind}/${encodeURIComponent(targetId)}`, {
    method: 'DELETE',
  });
  if (!response.ok) {
    throw new Error(await readApiError(response, 'Không thể tắt chia sẻ công khai.'));
  }
  return response.json() as Promise<ShareStatusResponse>;
}

export async function fetchPublicShare(
  token: string,
  signal?: AbortSignal,
): Promise<PublicShareResponse> {
  const endpoint =
    token === 'demo'
      ? `${API_BASE_URL}/api/public/demo`
      : `${API_BASE_URL}/api/public/share/${encodeURIComponent(token)}`;
  const response = await fetch(endpoint, {
    cache: 'no-store',
    redirect: 'error',
    signal,
  });
  if (!response.ok) {
    throw new Error(
      await readApiError(
        response,
        'Liên kết báo cáo công khai không tồn tại hoặc đã bị chủ shop tắt chia sẻ.',
      ),
    );
  }
  return response.json() as Promise<PublicShareResponse>;
}

export async function deleteOwnAccount(
  confirmEmail: string,
  currentPassword?: string,
): Promise<void> {
  const payload: { confirm_email: string; current_password?: string } = {
    confirm_email: confirmEmail.trim(),
  };
  if (currentPassword) {
    payload.current_password = currentPassword;
  }
  const response = await apiFetch('/account/delete', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    throw new Error(await readApiError(response, 'Không thể xóa tài khoản.'));
  }
}
