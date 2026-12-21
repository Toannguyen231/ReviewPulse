// Marketplace IDs survive edits to the displayed text. Some sites only provide visible fields.
globalThis.reviewPulseContentKey = function (row) {
  const normalized = value => String(value ?? '').normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase();
  const date = String(row.created_at || '').match(/\b(?:\d{4}[-/]\d{1,2}[-/]\d{1,2}|\d{1,2}[-/]\d{1,2}[-/]\d{4})\b/)?.[0] || '';
  return JSON.stringify([row.author, row.comment, row.rating, date, row.variant].map(normalized));
};

globalThis.reviewPulseReviewKey = row => row.review_id ? 'id:' + row.review_id : reviewPulseContentKey(row);

// Marketplace links may change their slug or tracking query after verification.
globalThis.reviewPulseProductKey = function (value) {
  if (!globalThis.reviewPulseProductPage(value)) return '';
  const url = new URL(value);
  const host = url.hostname.replace(/^www\./, '');
  const path = url.pathname;
  if (host === 'shopee.vn') {
    const ids = path.match(/-i\.(\d+)\.(\d+)\/?$/) || path.match(/^\/product\/(\d+)\/(\d+)\/?$/);
    return host + '/' + ids[1] + '/' + ids[2];
  }
  return host + path.replace(/\/$/, '');
};

// URL checks are repeated inside the page so SPA navigation cannot bypass the popup.
globalThis.reviewPulseProductPage = function (value) {
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.username || url.password) return false;
    const host = url.hostname.toLowerCase();
    const path = url.pathname;
    if (host === 'shopee.vn' || host === 'www.shopee.vn') {
      return /-i\.\d+\.\d+\/?$/.test(path) || /^\/product\/\d+\/\d+\/?$/.test(path);
    }
    if (host === 'tiki.vn' || host === 'www.tiki.vn') {
      return /-p\d+\.html$/.test(path);
    }
    if (host === 'lazada.vn' || host === 'www.lazada.vn') {
      return /^\/products\/.+-i\d+.*\.html$/.test(path);
    }
    if (host === 'shop.tiktok.com' || host === 'www.tiktok.com' || host === 'tiktok.com') {
      return /^\/(?:view\/product|shop\/product|product)\/\d+(?:\/|$)/.test(path);
    }
  } catch {
    return false;
  }
  return false;
};

globalThis.reviewPulseVisible = function (el) {
  if (!el || el.nodeType !== 1) return false;
  const style = window.getComputedStyle(el);
  if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') {
    return false;
  }
  const rect = el.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0;
};

globalThis.reviewPulseVerificationVisible = function () {
  if ([...document.querySelectorAll('.captcha-container, [class*="verify-modal"], iframe[src*="captcha" i], iframe[title*="captcha" i]')].some(reviewPulseVisible)) return true;
  const dialogs = document.querySelectorAll('[role="dialog"], .shopee-popup, .captcha-container, [class*="verify-modal"]');
  for (const d of dialogs) {
    if (!reviewPulseVisible(d)) continue;
    const txt = (d.textContent || '').toLowerCase();
    if (
      /(xác minh|captcha|đăng nhập để tiếp tục|kéo mảnh ghép|chọn tất cả hình)/.test(txt)
    ) {
      return true;
    }
  }
  return false;
};
