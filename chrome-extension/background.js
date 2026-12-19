importScripts('settings.js');

function computeStarSummary(reviews) {
  let low = 0;
  let mid = 0;
  let high = 0;
  for (const r of reviews) {
    const rating = Number(r.rating);
    if (rating >= 1 && rating <= 2) low += 1;
    else if (rating === 3) mid += 1;
    else if (rating >= 4 && rating <= 5) high += 1;
  }
  return { total: reviews.length, low, mid, high };
}

function mergeReviews(existing, incoming) {
  const seen = new Set(
    existing.map((r) => `${(r.author || '').trim()}|${(r.comment || '').trim().toLowerCase()}`),
  );
  const merged = [...existing];
  let added = 0;
  for (const r of incoming || []) {
    const comment = (r.comment || '').trim();
    if (!comment) continue;
    const key = `${(r.author || '').trim()}|${comment.toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    merged.push({ ...r, comment });
    added += 1;
  }
  return { merged, added };
}

async function readStoredState() {
  const settings = await chrome.storage.local.get(['backendUrl', 'dashboardUrl', 'autoOpenDashboard']);
  const backendUrl = settings.backendUrl || DEFAULT_SETTINGS.backendUrl;
  const dashboardUrl = settings.dashboardUrl || DEFAULT_SETTINGS.dashboardUrl;
  const { auth } = await chrome.storage.session.get('auth');
  const active = auth && auth.backendUrl === backendUrl && auth.dashboardUrl === dashboardUrl
    && auth.expires_at * 1000 > Date.now();
  const scope = active ? auth.scope : null;
  const bundle = scope ? (await chrome.storage.session.get(scope))[scope] : null;
  const bufferedReviews = bundle?.bufferedReviews || [];
  return {
    backendUrl, dashboardUrl, scope,
    autoOpenDashboard: settings.autoOpenDashboard ?? DEFAULT_SETTINGS.autoOpenDashboard,
    email: active ? auth.user.email : '',
    token: active ? auth.access_token : '',
    bufferedReviews,
    bufferTitle: bundle?.bufferTitle || '',
    bufferSourceUrl: bundle?.bufferSourceUrl || '',
    lastResult: bundle?.lastResult || null,
    starSummary: computeStarSummary(bufferedReviews),
  };
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || !msg.type) return false;

  (async () => {
    try {
      const st = await readStoredState();
      if (msg.type === 'RP_GET_STATE' && !sender.tab) {
        const { backendUrl, dashboardUrl, autoOpenDashboard, email, scope, starSummary, lastResult } = st;
        sendResponse({ ok: true, backendUrl, dashboardUrl, autoOpenDashboard, email, scope, starSummary, lastResult });
        return;
      }
      if (!st.token || msg.scope !== st.scope) {
        throw new Error('Hãy đăng nhập và mở lại thanh gom từ tiện ích của shop.');
      }
      if (msg.type === 'RP_GET_STATE') {
        sendResponse({ ok: true, starSummary: st.starSummary });
        return;
      }
      if (msg.type === 'RP_ADD_REVIEWS') {
        const incoming = Array.isArray(msg.reviews) ? msg.reviews : [];
        const { merged, added } = mergeReviews(st.bufferedReviews, incoming);
        const bufferTitle = st.bufferTitle || msg.productTitle || '';
        const bufferSourceUrl = st.bufferSourceUrl || msg.sourceUrl || '';
        await chrome.storage.session.set({
          [st.scope]: { bufferedReviews: merged, bufferTitle, bufferSourceUrl, lastResult: st.lastResult },
        });
        sendResponse({
          ok: true,
          added,
          total: merged.length,
          starSummary: computeStarSummary(merged),
          bufferTitle,
          bufferSourceUrl,
        });
        return;
      }

      if (msg.type === 'RP_CLEAR_BUFFER') {
        await chrome.storage.session.set({ [st.scope]: { lastResult: st.lastResult } });
        sendResponse({
          ok: true,
          total: 0,
          starSummary: { total: 0, low: 0, mid: 0, high: 0 },
        });
        return;
      }

      if (msg.type === 'RP_ANALYZE_BUFFER') {
        const backendUrl = normalizeBaseUrl(st.backendUrl, DEFAULT_SETTINGS.backendUrl);
        const dashboardUrl = normalizeBaseUrl(st.dashboardUrl, DEFAULT_SETTINGS.dashboardUrl);
        if (!(await chrome.permissions.contains(backendPermission(backendUrl)))) {
          throw new Error('Hãy mở Cấu hình và lưu lại để cấp quyền truy cập Backend.');
        }
        const { merged } = mergeReviews(st.bufferedReviews, msg.reviews || []);
        if (merged.length === 0) {
          sendResponse({
            ok: false,
            error:
              'Chưa có bình luận nào để phân tích. Hãy cuộn xuống mục Đánh giá hoặc bấm lọc 1 Sao / 2 Sao trước.',
          });
          return;
        }

        const productTitle = msg.productTitle || st.bufferTitle || 'Trang sản phẩm TMĐT';
        const sourceUrl = msg.sourceUrl || st.bufferSourceUrl || '';

        const resp = await fetch(`${backendUrl}/api/analyze/extension`, {
          method: 'POST',
          redirect: 'error',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${st.token}` },
          body: JSON.stringify({
            product_title: productTitle,
            source_url: sourceUrl,
            reviews: merged,
          }),
        });

        if (resp.status === 401) {
          throw new Error('Phiên đã hết hạn. Hãy đăng xuất rồi đăng nhập lại trong tiện ích.');
        }
        if (!resp.ok) {
          let errMsg = `Lỗi từ backend (HTTP ${resp.status}).`;
          try {
            const errJson = await resp.json();
            if (errJson.detail) errMsg = errJson.detail;
          } catch {
            // Keep default message
          }
          sendResponse({ ok: false, error: errMsg });
          return;
        }

        const result = await resp.json();
        if ((await readStoredState()).scope !== st.scope) {
          throw new Error('Tài khoản đã thay đổi trong khi phân tích.');
        }
        await chrome.storage.session.set({ [st.scope]: { lastResult: result } });

        const sessionUrl = dashboardSessionUrl(dashboardUrl, result.session_id);

        const shouldAutoOpen =
          typeof msg.autoOpen === 'boolean' ? msg.autoOpen : st.autoOpenDashboard;
        if (shouldAutoOpen && sessionUrl) {
          chrome.tabs.create({ url: sessionUrl });
        }

        sendResponse({
          ok: true,
          result: sender.tab ? { kpis: { total_reviews: result.kpis.total_reviews,
            spam_filtered_count: result.kpis.spam_filtered_count } } : result,
          sessionUrl: sender.tab ? undefined : sessionUrl,
          starSummary: { total: 0, low: 0, mid: 0, high: 0 },
        });
        return;
      }

      sendResponse({ ok: false, error: `Loại yêu cầu không hợp lệ: ${msg.type}` });
    } catch (err) {
      sendResponse({
        ok: false,
        error:
          (err && err.message) ||
          'Không thể kết nối ReviewPulse VN. Hãy kiểm tra Backend URL.',
      });
    }
  })();

  return true;
});
