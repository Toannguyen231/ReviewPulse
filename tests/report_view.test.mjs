import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildDepartmentBriefs,
  buildPlaybookTabs,
  getNextTabKey,
  resolveActivePlaybookTab,
} from '../frontend/src/utils/reportView.ts';

function makeFullPlaybook() {
  return {
    market_summary: 'Tóm tắt ngành hàng áo thun nam.',
    positioning_tip: 'Đánh mạnh vào định lượng vải 250GSM không xù.',
    root_cause_clusters: [
      {
        parent_category: 'Chất liệu & Độ bền',
        sub_issue: 'Áo co rút cổ sau 2 lần giặt',
        severity: 'Chí mạng',
        customer_language: '"giặt xong cổ áo bị giãn như nùi giẻ"',
        business_impact: 'Tăng tỷ lệ hoàn và đánh giá 1 sao.',
      },
    ],
    product_sourcing_checklist: [
      'Kiểm tra đường may cổ áo rib 2cm',
      'Test giặt 3 nước không phai màu',
    ],
    shopee_cover_angles: [
      {
        slide_slot: 'Slide 1 (Ảnh bìa)',
        headline: 'Cotton 250GSM không nhão cổ',
        sub_headline: 'Bảo hành đổi mới 30 ngày',
        attacked_pain: 'Co rút & nhão cổ',
        visual_proof_idea: 'Chụp macro cổ rib và thước cân trọng lượng',
        designer_brief: 'Nền trắng sạch, chữ đậm tương phản cao',
      },
    ],
    tiktok_video_hooks: [
      {
        angle_tag: 'So sánh thực tế',
        hook_3s: 'Đừng mua áo thun 250GSM nếu chưa kéo thử cổ áo!',
        on_screen_text: 'TEST KÉO CỔ ÁO SAU 5 LẦN GIẶT',
        body_outline: 'Giặt và kéo thử trực tiếp trước camera',
        cta_line: 'Bấm giỏ hàng góc trái chọn size theo bảng cân nặng.',
        compliance_note: 'Tránh nói "tốt nhất thị trường".',
        target_pain: 'Co rút & nhão cổ',
      },
      {
        angle_tag: 'Kiểm định xưởng',
        hook_3s: 'Đây là lý do áo 99k giặt 2 lần là bỏ.',
        body_outline: 'Cân trực tiếp 2 mẫu áo lên cân tiểu ly',
        target_pain: 'Vải mỏng',
      },
    ],
    live_objection_battlecard: [
      {
        customer_objection: 'Mặc vào có bị nóng không shop?',
        source_pain: 'Bí nóng',
        host_reply_script: 'Vải cotton thoáng khí, dệt sợi thưa vừa phải.',
        live_demo_action: 'Soi đèn điện thoại qua mặt vải ngay trên sóng',
      },
    ],
    execution_roadmap: [
      {
        phase: 'Tuần 1: Chốt mẫu & Hình ảnh',
        owner_team: 'Design & Content',
        deliverables: '4 slide Shopee + 3 video test kéo cổ',
        target_kpi: 'CTR tăng tối thiểu 1.2x',
      },
    ],
  };
}

test('buildPlaybookTabs counts all 5 tabs accurately when full playbook is provided', () => {
  const tabs = buildPlaybookTabs(makeFullPlaybook());
  assert.deepEqual(
    tabs.map((t) => ({ key: t.key, count: t.count })),
    [
      { key: 'video', count: 2 },
      { key: 'covers', count: 1 },
      { key: 'live_voc', count: 2 },
      { key: 'ops', count: 3 },
      { key: 'roi', count: null },
    ],
  );
  assert.equal(tabs[0].label, 'Kịch bản Video 35s');
  assert.equal(tabs[0].shortLabel, 'Video 35s');
  assert.equal(tabs[1].label, 'Brief Ảnh Shopee');
  assert.equal(tabs[2].label, 'Live & VOC');
  assert.equal(tabs[3].label, 'Kho & Lộ trình 30 ngày');
  assert.equal(tabs[4].label, 'Tính ROI & Pitch');
});

test('buildPlaybookTabs handles missing optional arrays and omits empty data tabs while keeping roi', () => {
  const minimal = {
    market_summary: 'Tóm tắt ngắn',
    positioning_tip: 'Định vị rõ ràng',
    product_sourcing_checklist: [],
    shopee_cover_angles: [],
    tiktok_video_hooks: [],
  };
  const tabs = buildPlaybookTabs(minimal);
  assert.deepEqual(
    tabs.map((t) => t.key),
    ['roi'],
  );
  assert.equal(tabs[0].count, null);
});

test('resolveActivePlaybookTab falls back cleanly to first available tab when requested tab is absent', () => {
  const tabs = buildPlaybookTabs({
    market_summary: '',
    positioning_tip: '',
    product_sourcing_checklist: ['Check QC'],
    shopee_cover_angles: [],
    tiktok_video_hooks: [],
  });
  assert.equal(resolveActivePlaybookTab(tabs, 'video'), 'ops');
  assert.equal(resolveActivePlaybookTab(tabs, 'roi'), 'roi');
  assert.equal(resolveActivePlaybookTab([], 'video'), 'roi');
});

test('getNextTabKey wraps properly for ArrowRight, ArrowLeft, Home, End and returns null otherwise', () => {
  const keys = ['video', 'covers', 'live_voc', 'ops', 'roi'];
  assert.equal(getNextTabKey(keys, 'video', 'ArrowRight'), 'covers');
  assert.equal(getNextTabKey(keys, 'roi', 'ArrowRight'), 'video');
  assert.equal(getNextTabKey(keys, 'video', 'ArrowLeft'), 'roi');
  assert.equal(getNextTabKey(keys, 'covers', 'ArrowLeft'), 'video');
  assert.equal(getNextTabKey(keys, 'ops', 'Home'), 'video');
  assert.equal(getNextTabKey(keys, 'covers', 'End'), 'roi');
  assert.equal(getNextTabKey(keys, 'video', 'Enter'), null);
  assert.equal(getNextTabKey([], 'video', 'ArrowRight'), null);
});

test('buildDepartmentBriefs preserves 100% of fields across all 4 briefs and handles empty optional arrays', () => {
  const full = buildDepartmentBriefs({
    nicheName: 'Áo thun nam',
    targetChannel: 'Shopee & TikTok Shop',
    competitorCount: 4,
    totalValidReviews: 320,
    playbook: makeFullPlaybook(),
  });

  // Designer brief checks
  assert.match(full.designer, /Áo thun nam/);
  assert.match(full.designer, /320 đánh giá thật/);
  assert.match(full.designer, /4 đối thủ/);
  assert.match(full.designer, /Slide 1 \(Ảnh bìa\)/);
  assert.match(full.designer, /Cotton 250GSM không nhão cổ/);
  assert.match(full.designer, /Bảo hành đổi mới 30 ngày/);
  assert.match(full.designer, /Chụp macro cổ rib và thước cân trọng lượng/);
  assert.match(full.designer, /Nền trắng sạch, chữ đậm tương phản cao/);

  // Video brief checks
  assert.match(full.video, /So sánh thực tế/);
  assert.match(full.video, /Đừng mua áo thun 250GSM nếu chưa kéo thử cổ áo!/);
  assert.match(full.video, /TEST KÉO CỔ ÁO SAU 5 LẦN GIẶT/);
  assert.match(full.video, /Giặt và kéo thử trực tiếp trước camera/);
  assert.match(full.video, /Bấm giỏ hàng góc trái chọn size theo bảng cân nặng\./);
  assert.match(full.video, /Tránh nói "tốt nhất thị trường"\./);

  // Live brief checks
  assert.match(full.live, /Bí nóng/);
  assert.match(full.live, /Mặc vào có bị nóng không shop\?/);
  assert.match(full.live, /Vải cotton thoáng khí/);
  assert.match(full.live, /Soi đèn điện thoại qua mặt vải/);

  // Ops brief checks
  assert.match(full.ops, /1\. Kiểm tra đường may cổ áo rib 2cm/);
  assert.match(full.ops, /2\. Test giặt 3 nước không phai màu/);
  assert.match(full.ops, /Tuần 1: Chốt mẫu & Hình ảnh/);
  assert.match(full.ops, /Design & Content/);
  assert.match(full.ops, /CTR tăng tối thiểu 1\.2x/);

  // Empty optional arrays case
  const emptyOpt = buildDepartmentBriefs({
    nicheName: 'Sản phẩm test',
    targetChannel: 'Shopee',
    competitorCount: 2,
    totalValidReviews: 50,
    playbook: {
      market_summary: '',
      positioning_tip: '',
      product_sourcing_checklist: ['Mục 1'],
      shopee_cover_angles: [],
      tiktok_video_hooks: [],
    },
  });
  assert.equal(emptyOpt.live.includes('Tình huống #1'), false);
  assert.equal(emptyOpt.ops.includes('LỘ TRÌNH TRIỂN KHAI 30 NGÀY'), false);
  assert.match(emptyOpt.ops, /1\. Mục 1/);
});
