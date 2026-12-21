// Shared by the MV3 service worker and the popup. Only the API needs host access.
const DEFAULT_SETTINGS = {
  backendUrl: 'https://reviewpulse-al3u.onrender.com',
  dashboardUrl: 'https://review-pulse-rho.vercel.app',
  autoOpenDashboard: true,
};

function normalizeBaseUrl(value, fallback) {
  const input = (value || '').trim() || fallback;
  if (!/^https?:\/\/[^\s/?#@*\\]+\/*$/i.test(input)) {
    throw new Error('Chỉ nhập URL gốc, ví dụ https://shop.example.com, không kèm đường dẫn.');
  }
  let url;
  try {
    url = new URL(input);
  } catch {
    throw new Error('Hãy kiểm tra lại tên miền và cổng kết nối.');
  }
  if (url.hostname.includes('*')) throw new Error('Cần nhập một tên miền cụ thể.');
  if (url.protocol !== 'https:' && !['localhost', '127.0.0.1'].includes(url.hostname)) {
    throw new Error('Dùng HTTPS cho tên miền thật. HTTP chỉ dùng cho localhost hoặc 127.0.0.1.');
  }
  return url.origin;
}

async function getShopSession() {
  const { auth } = await chrome.storage.session.get('auth');
  if (auth) return auth;
  const { rememberedAuth } = await chrome.storage.local.get('rememberedAuth');
  return rememberedAuth || null;
}

function backendPermission(backendUrl) {
  return { origins: [`${backendUrl}/*`] };
}

function dashboardSessionUrl(dashboardUrl, sessionId) {
  const origin = normalizeBaseUrl(dashboardUrl, DEFAULT_SETTINGS.dashboardUrl);
  return sessionId ? `${origin}/?session=${encodeURIComponent(sessionId)}` : origin;
}
