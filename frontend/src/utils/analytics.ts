import type { AnalysisResult, EnrichedReview } from '../types';

export type NavTab =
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
  | 'account'
  | 'admin';

export type PlatformId = 'Shopee' | 'TikTok Shop' | 'Lazada' | 'Tiki' | 'Đa sàn';

export interface SavedReportItem {
  id: string;
  savedAt: string;
  productTitle: string;
  platform: PlatformId;
  healthScore: number;
  result: AnalysisResult;
}

export interface RatingBucket {
  star: number;
  label: string;
  count: number;
  percentage: number;
}

export interface VariantRiskItem {
  variant: string;
  total: number;
  negativeCount: number;
  negativePct: number;
  topIssue: string;
}

export interface CskhTemplate {
  category: string;
  issueCount: number;
  replyShopee: string;
  listingBullet: string;
}

export function detectPlatform(url?: string, title?: string): PlatformId {
  const hay = `${url ?? ''} ${title ?? ''}`.toLowerCase();
  if (hay.includes('shopee')) return 'Shopee';
  if (hay.includes('tiktok')) return 'TikTok Shop';
  if (hay.includes('lazada')) return 'Lazada';
  if (hay.includes('tiki')) return 'Tiki';
  return 'Đa sàn';
}

export function computeHealthScore(result: AnalysisResult): {
  score: number;
  label: string;
  tone: 'positive' | 'info' | 'warning' | 'danger';
} {
  const negPct = result.kpis.negative_pct;
  const topPainPct = result.kpis.top_pain_point_pct;
  const rated = result.reviews.filter((r) => typeof r.rating === 'number' && r.rating >= 1 && r.rating <= 5);
  const avgStar =
    rated.length > 0
      ? rated.reduce((sum, r) => sum + (r.rating ?? 0), 0) / rated.length
      : null;

  // Deterministic 0-100 product health score
  let score = 100 - negPct * 1.15 - Math.max(0, topPainPct - 15) * 0.45;
  if (avgStar !== null) {
    const starScore = (avgStar / 5) * 100;
    score = score * 0.65 + starScore * 0.35;
  }
  const clamped = Math.max(12, Math.min(99, Math.round(score)));

  if (clamped >= 80) return { score: clamped, label: 'Sức khỏe tốt', tone: 'positive' };
  if (clamped >= 62) return { score: clamped, label: 'Ổn định — cần tối ưu', tone: 'info' };
  if (clamped >= 45) return { score: clamped, label: 'Cảnh báo lỗi lặp lại', tone: 'warning' };
  return { score: clamped, label: 'Rủi ro cao / Dễ hoàn hàng', tone: 'danger' };
}

export function computeAverageStar(reviews: EnrichedReview[]): number | null {
  const rated = reviews.filter((r) => typeof r.rating === 'number' && r.rating >= 1 && r.rating <= 5);
  if (rated.length === 0) return null;
  const sum = rated.reduce((acc, r) => acc + (r.rating ?? 0), 0);
  return Number((sum / rated.length).toFixed(2));
}

export function computeRatingBreakdown(reviews: EnrichedReview[], population?: Record<string, number>): RatingBucket[] {
  const counts: Record<string, number> = population ?? {};
  if (!population) {
    for (const { rating } of reviews) {
      if (rating != null && rating >= 1 && rating <= 5) counts[rating] = (counts[rating] ?? 0) + 1;
    }
  }
  const stars = [5, 4, 3, 2, 1];
  const total = stars.reduce((sum, star) => sum + (counts[star] ?? 0), 0);
  return stars.map((star) => {
    const count = counts[star] ?? 0;
    return {
      star,
      label: `${star} sao`,
      count,
      percentage: total > 0 ? Number(((count / total) * 100).toFixed(1)) : 0,
    };
  });
}

export function computeVariantRisk(reviews: EnrichedReview[]): VariantRiskItem[] {
  const map = new Map<
    string,
    { total: number; negativeCount: number; issueCounts: Map<string, number> }
  >();

  for (const r of reviews) {
    const key = r.variant?.trim();
    if (!key) continue;
    const entry = map.get(key) ?? {
      total: 0,
      negativeCount: 0,
      issueCounts: new Map<string, number>(),
    };
    entry.total += 1;
    if (r.sentiment === 'negative' || (r.rating !== null && r.rating <= 2)) {
      entry.negativeCount += 1;
      for (const cat of r.categories) {
        entry.issueCounts.set(cat, (entry.issueCounts.get(cat) ?? 0) + 1);
      }
    }
    map.set(key, entry);
  }

  return Array.from(map.entries())
    .map(([variant, stat]) => {
      let topIssue = 'Chưa ghi nhận lỗi nổi bật';
      let maxCount = 0;
      stat.issueCounts.forEach((cnt, cat) => {
        if (cnt > maxCount) {
          maxCount = cnt;
          topIssue = cat;
        }
      });
      return {
        variant,
        total: stat.total,
        negativeCount: stat.negativeCount,
        negativePct: stat.total > 0 ? Number(((stat.negativeCount / stat.total) * 100).toFixed(1)) : 0,
        topIssue,
      };
    })
    .sort((a, b) => b.negativeCount - a.negativeCount || b.total - a.total)
    .slice(0, 6);
}

export function buildCskhTemplates(result: AnalysisResult): CskhTemplate[] {
  const mapTemplates: Record<string, { reply: string; bullet: string }> = {
    'Đóng gói & Bảo quản': {
      reply:
        'Chào bạn, shop chân thành xin lỗi vì hộp hàng bị móp/chưa chỉn chu trong quá trình vận chuyển. Shop đã ghi nhận phản hồi để nâng cấp thêm lớp chống sốc và sẵn sàng hỗ trợ đổi mới 1-1 miễn phí nếu sản phẩm bên trong bị ảnh hưởng. Bạn nhắn tin giúp shop mã đơn để xử lý ngay trong 2 giờ nhé!',
      bullet: 'Đóng gói 2 lớp chống sốc + hộp carton cứng riêng, bảo hành đổi mới 100% nếu móp méo khi vận chuyển.',
    },
    'Chất lượng sản phẩm': {
      reply:
        'Shop rất tiếc vì trải nghiệm sản phẩm chưa đạt kỳ vọng của bạn. Toàn bộ lô hàng mới đều được shop kiểm tra QC 2 bước trước khi xuất kho. Với đơn hàng hiện tại, shop xin hỗ trợ đổi sản phẩm mới hoặc hoàn tiền nhanh qua Shopee — bạn nhắn tin trực tiếp để đội ngũ CSKH xử lý ngay nhé!',
      bullet: 'Kiểm tra QC từng sản phẩm trước khi đóng gói — cam kết đúng thông số kỹ thuật, đổi trả miễn phí 15 ngày.',
    },
    'Kích cỡ / Form dáng': {
      reply:
        'Cảm ơn bạn đã góp ý về form/kích thước sản phẩm! Do dáng form hơi gọn so với thông thường, shop sẵn sàng hỗ trợ bạn đổi sang size phù hợp hơn hoàn toàn miễn phí chiều gửi lại. Bạn nhắn chiều cao/cân nặng vào khung chat để shop tư vấn và lên đơn đổi nhanh cho bạn nhé.',
      bullet: 'Lưu ý chọn size: Form hơi ôm — khách thích mặc thoải mái nên tăng 1 size (hỗ trợ đổi size tận nhà miễn phí).',
    },
    'Mô tả không đúng thực tế': {
      reply:
        'Shop xin lỗi bạn vì màu sắc/chi tiết thực tế chưa hoàn toàn giống kỳ vọng từ ảnh chụp. Shop đã bổ sung thêm ảnh chụp ánh sáng thường và cam kết hỗ trợ hoàn trả miễn phí nếu sản phẩm chưa qua sử dụng. Bạn nhắn vào khung chat để shop hỗ trợ ngay nhé!',
      bullet: 'Ảnh chụp ánh sáng tự nhiên bằng điện thoại thường (màu sắc thực tế có thể chênh 3-5% tùy màn hình).',
    },
    'Giao hàng & Vận chuyển': {
      reply:
        'Shop thành thật xin lỗi vì đơn vị vận chuyển giao chậm hơn dự kiến khiến bạn phải chờ đợi. Shop đã gửi khiếu nại lên hãng vận chuyển để cải thiện tốc độ giao khu vực của bạn và xin gửi tặng voucher giảm giá cho đơn kế tiếp thay lời xin lỗi ạ.',
      bullet: 'Xác nhận và bàn giao đơn vị vận chuyển trong ngày (trước 16h), hỗ trợ giao Hỏa Tốc nội thành.',
    },
    'Tư vấn & CSKH': {
      reply:
        'Shop xin lỗi bạn rất nhiều vì phản hồi tin nhắn chậm trong khung giờ cao điểm. Shop đã bổ sung nhân sự trực chat 8h-22h mỗi ngày và đã kiểm tra lại yêu cầu của bạn để xử lý ưu tiên ngay bây giờ. Rất mong bạn cho shop cơ hội khắc phục ạ!',
      bullet: 'Đội ngũ CSKH trực phản hồi dưới 15 phút, hướng dẫn sử dụng chi tiết ngay sau khi nhận hàng.',
    },
    'Giá cả': {
      reply:
        'Cảm ơn bạn đã chia sẻ thẳng thắn về mức giá. Mức giá của shop đã bao gồm chính sách kiểm tra kỹ từng sản phẩm, phụ kiện đầy đủ và bảo hành đổi mới 1-1. Bạn nhớ bấm theo dõi shop để nhận mã giảm giá riêng cho khách hàng thân thiết ở đơn sau nhé!',
      bullet: 'Giá đi kèm trọn bộ phụ kiện chuẩn + bảo hành lỗi 1 đổi 1 (không bán hàng cắt giảm linh kiện).',
    },
  };

  return result.pain_points.slice(0, 4).map((p) => {
    const preset = mapTemplates[p.category] ?? {
      reply: `Shop chân thành xin lỗi về vấn đề "${p.category}" bạn gặp phải. Shop đã tiếp nhận góp ý để cải thiện ngay và sẵn sàng hỗ trợ đổi/trả miễn phí cho đơn hàng của bạn. Bạn vui lòng nhắn tin vào khung chat để shop xử lý ưu tiên trong hôm nay nhé!`,
      bullet: `Cam kết minh bạch về ${p.category.toLowerCase()} — hỗ trợ kiểm tra và đổi mới nhanh chóng nếu không đúng mô tả.`,
    };
    return {
      category: p.category,
      issueCount: p.count,
      replyShopee: preset.reply,
      listingBullet: preset.bullet,
    };
  });
}

export function reportItem(result: AnalysisResult, savedAt = new Date().toISOString()): SavedReportItem {
  const productTitle = result.product_title?.trim() || 'Báo cáo phân tích sản phẩm';
  return {
    id: result.session_id || 'current',
    savedAt,
    productTitle,
    platform: detectPlatform(result.source_url, productTitle),
    healthScore: computeHealthScore(result).score,
    result,
  };
}

export interface ProductTrackGroup {
  key: string;
  matchType: 'url' | 'title';
  productTitle: string;
  platform: PlatformId;
  sourceUrl: string;
  scans: SavedReportItem[]; // sorted chronologically: oldest -> newest
  healthDelta: number;
  negDelta: number;
}

export function canonicalProductKey(
  sourceUrl?: string,
  productTitle?: string,
): { key: string; matchType: 'url' | 'title' } {
  const rawUrl = (sourceUrl ?? '').trim();
  if (rawUrl) {
    try {
      const parsed = new URL(rawUrl);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
        const path = parsed.pathname;
        if (host === 'shopee.vn') {
          const m = path.match(/-i\.(\d+)\.(\d+)\/?$/) || path.match(/^\/product\/(\d+)\/(\d+)\/?$/);
          if (m) return { key: `url:shopee:${m[1]}:${m[2]}`, matchType: 'url' };
        }
        if (host === 'tiktok.com' || host === 'shop.tiktok.com') {
          const m = path.match(/^\/(?:view\/product|shop\/product|product)\/(\d+)/);
          if (m) return { key: `url:tiktok:${m[1]}`, matchType: 'url' };
        }
        if (host === 'lazada.vn') {
          const m = path.match(/-i(\d+)/);
          if (m) return { key: `url:lazada:${m[1]}`, matchType: 'url' };
        }
        if (host === 'tiki.vn') {
          const m = path.match(/-p(\d+)\.html$/);
          if (m) return { key: `url:tiki:${m[1]}`, matchType: 'url' };
        }
        return { key: `url:${host}${path.replace(/\/$/, '')}`, matchType: 'url' };
      }
    } catch {
      // Fall through to title normalization
    }
  }
  const normalizedTitle = (productTitle ?? '')
    .toLowerCase()
    .replace(/\.(csv|xlsx|xls)$/i, '')
    .replace(/\b20\d{2}[-_/]\d{1,2}[-_/]\d{1,2}\b/g, '')
    .replace(/\b(?:lan|lần|dot|đợt)\s*\d+\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
  return { key: `title:${normalizedTitle || 'untitled'}`, matchType: 'title' };
}

export function groupReportsByProduct(reports: SavedReportItem[]): ProductTrackGroup[] {
  const map = new Map<string, { matchType: 'url' | 'title'; scans: SavedReportItem[] }>();
  for (const item of reports) {
    const { key, matchType } = canonicalProductKey(item.result.source_url, item.productTitle);
    const entry = map.get(key);
    if (entry) {
      entry.scans.push(item);
    } else {
      map.set(key, { matchType, scans: [item] });
    }
  }

  const groups: ProductTrackGroup[] = [];
  for (const [key, { matchType, scans }] of map.entries()) {
    const chronological = [...scans].sort(
      (a, b) => new Date(a.savedAt).getTime() - new Date(b.savedAt).getTime(),
    );
    const first = chronological[0];
    const latest = chronological[chronological.length - 1];
    groups.push({
      key,
      matchType,
      productTitle: latest.productTitle,
      platform: latest.platform,
      sourceUrl: latest.result.source_url || first.result.source_url || '',
      scans: chronological,
      healthDelta: latest.healthScore - first.healthScore,
      negDelta: Number(
        (latest.result.kpis.negative_pct - first.result.kpis.negative_pct).toFixed(1),
      ),
    });
  }

  groups.sort((a, b) => {
    const aMulti = a.scans.length >= 2 ? 1 : 0;
    const bMulti = b.scans.length >= 2 ? 1 : 0;
    if (aMulti !== bMulti) return bMulti - aMulti;
    const aTime = new Date(a.scans[a.scans.length - 1].savedAt).getTime();
    const bTime = new Date(b.scans[b.scans.length - 1].savedAt).getTime();
    return bTime - aTime;
  });

  return groups;
}

export interface SourcingVerdict {
  level: 'import' | 'caution' | 'avoid';
  label: string;
  reason: string;
  productDefectPct: number;
  opsDefectPct: number;
  missingLowStars: boolean;
}

const CORE_PRODUCT_CATS = new Set(['Chất lượng sản phẩm', 'Kích cỡ / Form dáng']);
const OPS_LISTING_CATS = new Set([
  'Đóng gói & Bảo quản',
  'Mô tả không đúng thực tế',
  'Giao hàng & Vận chuyển',
  'Tư vấn & CSKH',
]);

export function computeSourcingVerdict(result: AnalysisResult): SourcingVerdict {
  const valid = Math.max(1, result.kpis.valid_reviews);
  let coreHits = 0;
  let opsHits = 0;
  let lowStarCount = 0;

  for (const rev of result.reviews) {
    if (rev.rating !== null && rev.rating <= 3) lowStarCount += 1;
    if (rev.sentiment === 'negative' || rev.sentiment === 'neutral') {
      if (rev.categories.some((c) => CORE_PRODUCT_CATS.has(c))) coreHits += 1;
      if (rev.categories.some((c) => OPS_LISTING_CATS.has(c))) opsHits += 1;
    }
  }

  const productDefectPct = Number(((coreHits / valid) * 100).toFixed(1));
  const opsDefectPct = Number(((opsHits / valid) * 100).toFixed(1));
  const negPct = result.kpis.negative_pct;
  const missingLowStars = lowStarCount === 0 && result.kpis.negative_count === 0;

  if (productDefectPct >= 25 || negPct >= 40) {
    return {
      level: 'avoid',
      label: 'Tránh nhập',
      reason: `Lỗi gốc sản phẩm/size chiếm ${productDefectPct}% và tỷ lệ tiêu cực ${negPct.toFixed(1)}% — rủi ro hoàn hàng rất cao nếu nhập nguyên mẫu hiện tại.`,
      productDefectPct,
      opsDefectPct,
      missingLowStars,
    };
  }

  if (negPct >= 15 || productDefectPct >= 12 || opsDefectPct >= 15) {
    const focus =
      productDefectPct >= opsDefectPct
        ? 'lỗi gốc từ xưởng/chất liệu/form size'
        : 'lỗi đóng gói, mô tả hoặc vận hành kho (có thể sửa nhanh)';
    return {
      level: 'caution',
      label: 'Cẩn trọng — cần sửa xưởng',
      reason: `Lỗi tập trung ở ${focus} (lỗi gốc ${productDefectPct}% · đóng gói/mô tả ${opsDefectPct}%). Cần test mẫu & chốt lại quy cách trước khi nhập lô lớn.`,
      productDefectPct,
      opsDefectPct,
      missingLowStars,
    };
  }

  return {
    level: 'import',
    label: 'Nên nhập',
    reason: missingLowStars
      ? 'Mẫu hiện tại chưa có đánh giá 1–3 sao nên tạm thời chưa ghi nhận lỗi — hãy quét thêm tab 1–3 sao để chắc chắn trước khi nhập lớn.'
      : `Lỗi gốc sản phẩm (${productDefectPct}%) và tỷ lệ tiêu cực (${negPct.toFixed(1)}%) ở mức thấp — đủ điều kiện nhập test và đẩy quảng cáo.`,
    productDefectPct,
    opsDefectPct,
    missingLowStars,
  };
}

export interface ReturnLossEstimate {
  monthlyOrders: number;
  avgFeeVnd: number;
  returnRatePct: number;
  estimatedReturns: number;
  monthlyLossVnd: number;
  potentialSavingVnd: number;
}

export function estimateMonthlyReturnLoss(
  monthlyOrders: number,
  avgFeeVnd: number,
  returnRatePct: number,
): ReturnLossEstimate {
  const safeOrders = Math.max(0, Math.round(Number.isFinite(monthlyOrders) ? monthlyOrders : 0));
  const safeFee = Math.max(0, Math.round(Number.isFinite(avgFeeVnd) ? avgFeeVnd : 0));
  const safeRate = Math.max(0, Math.min(100, Number.isFinite(returnRatePct) ? returnRatePct : 0));
  const estimatedReturns = Math.round((safeOrders * safeRate) / 100);
  const monthlyLossVnd = estimatedReturns * safeFee;
  return {
    monthlyOrders: safeOrders,
    avgFeeVnd: safeFee,
    returnRatePct: Number(safeRate.toFixed(1)),
    estimatedReturns,
    monthlyLossVnd,
    potentialSavingVnd: Math.round(monthlyLossVnd * 0.5),
  };
}

export function buildZaloActionSummary(result: AnalysisResult): string {
  const title = result.product_title?.trim() || 'Sản phẩm đang kiểm tra';
  const health = computeHealthScore(result);
  const verdict = computeSourcingVerdict(result);
  const variants = computeVariantRisk(result.reviews).filter((v) => v.negativeCount > 0);
  const recs = result.action_report.recommendations;

  const warehouseLines: string[] = [];
  const cskhLines: string[] = [];
  const listingLines: string[] = [];

  for (const rec of recs) {
    const areaLower = `${rec.area} ${rec.title}`.toLowerCase();
    const bullet = `- [${rec.priority}] ${rec.title}: ${rec.concrete_action.split(/[.!?]\s+/)[0]}.`;
    if (/(cskh|tư vấn|chăm sóc|chat|phản hồi|khiếu nại)/.test(areaLower)) {
      cskhLines.push(bullet);
    } else if (/(mô tả|seo|ảnh|hình ảnh|nội dung|tiêu đề|định vị|giá)/.test(areaLower)) {
      listingLines.push(bullet);
    } else {
      warehouseLines.push(bullet);
    }
  }

  if (variants[0]) {
    warehouseLines.unshift(
      `- Phân loại rủi ro cao nhất: "${variants[0].variant}" (${variants[0].negativeCount}/${variants[0].total} đánh giá tiêu cực — lỗi chính: ${variants[0].topIssue}).`,
    );
  }
  if (warehouseLines.length === 0) {
    warehouseLines.push(
      `- Kiểm tra QC lô hàng theo lỗi #1: ${result.kpis.top_pain_point} (${result.kpis.top_pain_point_pct.toFixed(1)}%).`,
    );
  }
  if (cskhLines.length === 0) {
    cskhLines.push(
      `- Chủ động nhắn xác nhận phân loại/size với khách trước khi đóng đơn và phản hồi sớm các đánh giá 1–2 sao về ${result.kpis.top_pain_point.toLowerCase()}.`,
    );
  }
  if (listingLines.length === 0) {
    const topPraise = result.praise_points[0]?.category;
    listingLines.push(
      `- Bổ sung ảnh chụp thật, thông số rõ ràng để chặn hiểu nhầm về ${result.kpis.top_pain_point.toLowerCase()}${
        topPraise ? ` và nhấn mạnh điểm mạnh "${topPraise}" ngay ảnh bìa.` : '.'
      }`,
    );
  }

  return [
    `[GIAO VIỆC VẬN HÀNH] ${title}`,
    `Điểm sức khỏe: ${health.score}/100 | Tiêu cực: ${result.kpis.negative_pct.toFixed(1)}% (${result.kpis.negative_count}/${result.kpis.valid_reviews} review) | Đánh giá: ${verdict.label}`,
    '',
    '1. KHO / XƯỞNG CẦN SỬA:',
    ...warehouseLines.slice(0, 3),
    '',
    '2. CSKH CẦN LƯU Ý:',
    ...cskhLines.slice(0, 3),
    '',
    '3. MÔ TẢ / ẢNH CẦN BỔ SUNG:',
    ...listingLines.slice(0, 3),
  ].join('\n');
}

export interface PreShipQcItem {
  id: string;
  tag: string;
  task: string;
}

export function buildPreShipQcChecklist(result: AnalysisResult): PreShipQcItem[] {
  const items: PreShipQcItem[] = [];
  const painCats = new Set(result.pain_points.map((p) => p.category));
  const topVariant = computeVariantRisk(result.reviews).find((v) => v.negativeCount > 0);

  if (topVariant) {
    items.push({
      id: 'qc-sku',
      tag: `SKU rủi ro: ${topVariant.variant}`,
      task: `Kiểm tra kỹ gấp đôi phân loại "${topVariant.variant}" (đang có ${topVariant.negativePct}% tiêu cực, lỗi chính: ${topVariant.topIssue}) trước khi dán vận đơn.`,
    });
  }
  if (painCats.has('Chất lượng sản phẩm')) {
    items.push({
      id: 'qc-quality',
      tag: 'Chất lượng hàng',
      task: 'Soi kỹ bề mặt sản phẩm (đường may, chỉ thừa, vết bẩn/ố, nứt vỡ, hoạt động cơ bản) dưới đèn sáng trước khi cho vào túi.',
    });
  }
  if (painCats.has('Đóng gói & Bảo quản')) {
    items.push({
      id: 'qc-pack',
      tag: 'Đóng gói chống sốc',
      task: 'Bọc đủ lớp xốp nổ/chống sốc và dùng hộp carton cứng cho đơn giao xa; kiểm tra kín băng keo, không rách túi hay bám mùi ẩm.',
    });
  }
  if (painCats.has('Kích cỡ / Form dáng')) {
    items.push({
      id: 'qc-size',
      tag: 'Kiểm size / tem nhãn',
      task: 'Đối chiếu đúng tem size/kích thước thực tế trên sản phẩm với phiếu in đơn hàng (tránh gắn nhầm tem hoặc giao lệch size).',
    });
  }
  if (painCats.has('Giao hàng & Vận chuyển')) {
    items.push({
      id: 'qc-ship',
      tag: 'Đối soát 2 bước',
      task: 'Kiểm đếm đủ số lượng, phụ kiện/quà tặng đi kèm và quay video đóng gói rõ mã vận đơn để có bằng chứng đối soát với ĐVVC.',
    });
  }
  if (painCats.has('Mô tả không đúng thực tế')) {
    items.push({
      id: 'qc-match',
      tag: 'Đúng màu / phân loại',
      task: 'Kiểm tra đúng mã màu, kiểu dáng và phiên bản giống phân loại khách đã chọn trên đơn trước khi niêm phong.',
    });
  }

  if (items.length < 3) {
    items.push(
      {
        id: 'qc-default-1',
        tag: 'Kiểm ngoại quan',
        task: 'Kiểm tra nhanh ngoại quan sạch sẽ, không móp méo hay thiếu phụ kiện trước khi đóng túi.',
      },
      {
        id: 'qc-default-2',
        tag: 'Đối chiếu phiếu đơn',
        task: 'So khớp đúng phân loại màu/size và số lượng trên phiếu in đơn hàng trước khi bàn giao shipper.',
      },
      {
        id: 'qc-default-3',
        tag: 'Video đóng gói',
        task: 'Quay video ngắn lúc gói đơn rõ mã vận đơn để bảo vệ shop khi phát sinh khiếu nại vận chuyển.',
      },
    );
  }
  return items.slice(0, 6);
}

export interface PreShipChatScript {
  id: string;
  title: string;
  trigger: string;
  message: string;
}

export function buildPreShipChatScripts(result: AnalysisResult): PreShipChatScript[] {
  const title = result.product_title?.trim() || 'sản phẩm';
  const painCats = new Set(result.pain_points.map((p) => p.category));
  const scripts: PreShipChatScript[] = [];

  if (painCats.has('Kích cỡ / Form dáng')) {
    scripts.push({
      id: 'chat-size',
      title: 'Xác nhận lại Size / Form trước khi đóng đơn',
      trigger: 'Gửi ngay khi đơn có phân loại size (chặn hoàn vì chật/rộng)',
      message: `Chào bạn, shop đã nhận đơn "${title}" của bạn rồi ạ! Vì mẫu này khách hay phân vân về form dáng, bạn cho shop xin nhanh chiều cao + cân nặng để kho kiểm tra đúng size vừa nhất trước khi bàn giao shipper nhé. Nếu bạn đã chọn chuẩn theo bảng size thì bỏ qua tin nhắn này, kho sẽ đóng gửi ngay ạ!`,
    });
  }

  if (painCats.has('Mô tả không đúng thực tế') || painCats.has('Giao hàng & Vận chuyển')) {
    scripts.push({
      id: 'chat-variant',
      title: 'Xác nhận đúng Màu sắc / Phân loại & Phụ kiện',
      trigger: 'Gửi trước khi in vận đơn (chặn hoàn vì đặt nhầm màu/nhầm mẫu)',
      message: `Chào bạn, cảm ơn bạn đã đặt "${title}" tại shop! Trước khi kho đóng gói gửi đi, shop xin xác nhận lại đúng phân loại/màu sắc bạn đã đặt trong đơn hàng (màu chụp ánh sáng thường có thể chênh nhẹ tùy màn hình). Nếu cần đổi phân loại hoặc có lưu ý riêng, bạn nhắn lại shop ngay trong hôm nay để kho hỗ trợ chuẩn nhất nhé!`,
    });
  }

  scripts.push({
    id: 'chat-unbox',
    title: 'Nhắc kiểm tra & quay video mở hộp (phòng rủi ro vận chuyển)',
    trigger: 'Gửi tự động khi đơn chuyển trạng thái Đang chuẩn bị hàng',
    message: `Chào bạn, đơn "${title}" của bạn đang được kho kiểm tra kỹ và bọc chống sốc cẩn thận trước khi giao cho đơn vị vận chuyển. Khi nhận hàng, bạn nhớ quay lại một đoạn video ngắn lúc mở hộp nhé — nếu có bất kỳ vấn đề nào về ngoại quan hay sản phẩm, nhắn ngay cho shop để CSKH xử lý ưu tiên trong ngày cho bạn ạ!`,
  });

  return scripts;
}
