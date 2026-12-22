import type { AnalysisResult, EnrichedReview } from '../types';

export type NavTab =
  | 'overview'
  | 'ingest'
  | 'compare'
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
