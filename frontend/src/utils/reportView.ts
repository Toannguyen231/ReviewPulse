import type { MarketPlaybook } from '../types';

export type PlaybookTabKey = 'video' | 'covers' | 'live_voc' | 'ops' | 'roi';

export interface PlaybookTabMeta {
  key: PlaybookTabKey;
  label: string;
  shortLabel: string;
  count: number | null;
}

export interface DepartmentBriefs {
  designer: string;
  video: string;
  live: string;
  ops: string;
}

export function buildPlaybookTabs(playbook: MarketPlaybook): PlaybookTabMeta[] {
  const videoCount = playbook.tiktok_video_hooks.length;
  const coverCount = playbook.shopee_cover_angles.length;
  const liveVocCount =
    (playbook.live_objection_battlecard?.length ?? 0) +
    (playbook.root_cause_clusters?.length ?? 0);
  const opsCount =
    playbook.product_sourcing_checklist.length +
    (playbook.execution_roadmap?.length ?? 0);

  const candidates: PlaybookTabMeta[] = [
    {
      key: 'video',
      label: 'Kịch bản Video 35s',
      shortLabel: 'Video 35s',
      count: videoCount,
    },
    {
      key: 'covers',
      label: 'Brief Ảnh Shopee',
      shortLabel: 'Ảnh Shopee',
      count: coverCount,
    },
    {
      key: 'live_voc',
      label: 'Live & VOC',
      shortLabel: 'Live & VOC',
      count: liveVocCount,
    },
    {
      key: 'ops',
      label: 'Kho & Lộ trình 30 ngày',
      shortLabel: 'Kho & 30 ngày',
      count: opsCount,
    },
    {
      key: 'roi',
      label: 'Tính ROI & Pitch',
      shortLabel: 'ROI & Pitch',
      count: null,
    },
  ];

  return candidates.filter((tab) => tab.count === null || tab.count > 0);
}

export function resolveActivePlaybookTab(
  tabs: PlaybookTabMeta[],
  requested: PlaybookTabKey,
): PlaybookTabKey {
  if (tabs.some((tab) => tab.key === requested)) {
    return requested;
  }
  return tabs[0]?.key ?? 'roi';
}

export function getNextTabKey<T extends string>(
  keys: readonly T[],
  current: T,
  key: string,
): T | null {
  if (keys.length === 0) return null;
  const currentIndex = keys.indexOf(current);
  const safeIndex = currentIndex >= 0 ? currentIndex : 0;

  if (key === 'ArrowRight') {
    return keys[(safeIndex + 1) % keys.length];
  }
  if (key === 'ArrowLeft') {
    return keys[(safeIndex - 1 + keys.length) % keys.length];
  }
  if (key === 'Home') {
    return keys[0];
  }
  if (key === 'End') {
    return keys[keys.length - 1];
  }
  return null;
}

export function buildDepartmentBriefs(params: {
  nicheName: string;
  targetChannel: string;
  competitorCount: number;
  totalValidReviews: number;
  playbook: MarketPlaybook;
}): DepartmentBriefs {
  const { nicheName, targetChannel, competitorCount, totalValidReviews, playbook } = params;
  const battlecard = playbook.live_objection_battlecard ?? [];
  const roadmap = playbook.execution_roadmap ?? [];

  const designer = [
    `[BRIEF THIẾT KẾ BỘ ẢNH SHOPEE — ${nicheName}]`,
    `Kênh: ${targetChannel} | Dựa trên ${totalValidReviews} đánh giá thật (${competitorCount} đối thủ)`,
    '',
    ...playbook.shopee_cover_angles.flatMap((c, i) => [
      `${c.slide_slot || `Slide ${i + 1}`} — Xử lý lỗi: ${c.attacked_pain}`,
      `- Tiêu đề chính: "${c.headline}"`,
      ...(c.sub_headline ? [`- Dòng phụ: ${c.sub_headline}`] : []),
      `- Ảnh chứng minh: ${c.visual_proof_idea}`,
      ...(c.designer_brief ? [`- Chỉ dẫn Designer: ${c.designer_brief}`] : []),
      '',
    ]),
  ].join('\n');

  const video = [
    `[BRIEF KỊCH BẢN VIDEO 35S — KOC / EDITOR / ADS — ${nicheName}]`,
    `Kênh: ${targetChannel}`,
    '',
    ...playbook.tiktok_video_hooks.flatMap((h, i) => [
      `Video #${i + 1}: [${h.angle_tag}] (Đánh vào: ${h.target_pain})`,
      `- Hook 0–3s: "${h.hook_3s}"`,
      ...(h.on_screen_text ? [`- Chữ nổi màn hình: ${h.on_screen_text}`] : []),
      `- Cảnh chứng minh 4–22s: ${h.body_outline}`,
      ...(h.cta_line ? [`- CTA 23–35s: ${h.cta_line}`] : []),
      ...(h.compliance_note ? [`- Lưu ý kiểm duyệt Ads: ${h.compliance_note}`] : []),
      '',
    ]),
  ].join('\n');

  const live = [
    `[BATTLECARD LIVESTREAM & CSKH — ${nicheName}]`,
    '',
    ...battlecard.flatMap((card, i) => [
      `Tình huống #${i + 1} (${card.source_pain}):`,
      `- Khách hỏi: "${card.customer_objection}"`,
      `- Lời đáp Host/CSKH: ${card.host_reply_script}`,
      `- Thao tác chứng minh trên Live: ${card.live_demo_action}`,
      '',
    ]),
  ].join('\n');

  const ops = [
    `[CHECKLIST KHO / QC & LỘ TRÌNH 30 NGÀY — ${nicheName}]`,
    '',
    '1. CHECKLIST KIỂM HÀNG & XƯỞNG:',
    ...playbook.product_sourcing_checklist.map((item, i) => `${i + 1}. ${item}`),
    '',
    ...(roadmap.length > 0
      ? [
          '2. LỘ TRÌNH TRIỂN KHAI 30 NGÀY:',
          ...roadmap.flatMap((sp) => [
            `- ${sp.phase} [Phụ trách: ${sp.owner_team}]`,
            `  Đầu việc: ${sp.deliverables}`,
            `  KPI: ${sp.target_kpi}`,
          ]),
        ]
      : []),
  ].join('\n');

  return { designer, video, live, ops };
}
