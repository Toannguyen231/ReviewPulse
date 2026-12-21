importScripts('settings.js');
importScripts('page_guard.js');

function enforceTrustedLocalStorage() {
  chrome.storage.local.setAccessLevel?.({ accessLevel: 'TRUSTED_CONTEXTS' })?.catch?.(() => {});
}
enforceTrustedLocalStorage();
chrome.runtime.onStartup?.addListener?.(enforceTrustedLocalStorage);
chrome.runtime.onInstalled?.addListener?.(enforceTrustedLocalStorage);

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

function mergeReviews(existing, incoming, limit = Infinity) {
  const merged = [...existing];
  const ids = new Set(existing.map(row => row.review_id).filter(Boolean));
  const byContent = new Map(existing.map((row, index) => [reviewPulseContentKey(row), index]));
  let added = 0;
  for (const row of incoming || []) {
    const comment = (row.comment || '').trim();
    if (!comment || (row.review_id && ids.has(row.review_id))) continue;
    const key = reviewPulseContentKey(row);
    const index = byContent.get(key);
    if (index !== undefined && (!row.review_id || !merged[index].review_id)) {
      if (row.review_id) {
        // A later rendering may expose the marketplace ID for an existing review.
        merged[index] = { ...merged[index], review_id: row.review_id };
        ids.add(row.review_id);
      }
      continue;
    }
    if (merged.length >= limit) break;
    if (row.review_id) ids.add(row.review_id);
    byContent.set(key, merged.length);
    merged.push({ ...row, comment });
    added++;
  }
  return { merged, added };
}

async function readStoredState() {
  const settings = await chrome.storage.local.get(['backendUrl', 'dashboardUrl', 'autoOpenDashboard']);
  let backendUrl = settings.backendUrl || DEFAULT_SETTINGS.backendUrl;
  let dashboardUrl = settings.dashboardUrl || DEFAULT_SETTINGS.dashboardUrl;
  try {
    backendUrl = normalizeBaseUrl(backendUrl, DEFAULT_SETTINGS.backendUrl);
  } catch {
    // Keep raw value so popup can prompt user to fix invalid saved URL
  }
  try {
    dashboardUrl = normalizeBaseUrl(dashboardUrl, DEFAULT_SETTINGS.dashboardUrl);
  } catch {
    // Keep raw value so popup can prompt user to fix invalid saved URL
  }
  const auth = await getShopSession();
  const active = auth && auth.backendUrl === backendUrl && auth.dashboardUrl === dashboardUrl
    && auth.expires_at * 1000 > Date.now();
  const scope = active ? auth.scope : null;
  const draftKey = active ? 'collection:' + JSON.stringify([backendUrl, dashboardUrl, auth.user.id]) : null;
  const sessionBundle = scope ? (await chrome.storage.session.get(scope))[scope] : null;
  const draft = draftKey ? (await chrome.storage.local.get(draftKey))[draftKey] : null;
  const bundle = draft || sessionBundle;
  const bufferedReviews = bundle?.bufferedReviews || [];
  return {
    backendUrl, dashboardUrl, scope, draftKey,
    autoOpenDashboard: settings.autoOpenDashboard ?? DEFAULT_SETTINGS.autoOpenDashboard,
    email: active ? auth.user.email : '',
    token: active ? auth.access_token : '',
    bufferedReviews,
    checkpoint: bundle?.checkpoint || null,
    bufferTitle: bundle?.bufferTitle || '',
    bufferSourceUrl: bundle?.bufferSourceUrl || '',
    bufferMarketplaceRating: bundle?.bufferMarketplaceRating ?? null,
    bufferMarketplaceRatingCount: bundle?.bufferMarketplaceRatingCount || '',
    lastResult: sessionBundle?.lastResult || null,
    starSummary: computeStarSummary(bufferedReviews),
  };
}

function analysisPayload(reviews, title, source, cursor, finished = false, marketMeta = {}) {
  return {
    reviews, product_title: title.slice(0, 500), source_url: source,
    collection_id: cursor?.id, collection_mode: cursor?.mode,
    collection_filter: cursor?.filter || '', first_page: cursor?.firstPage, last_page: cursor?.page,
    collection_finished: cursor ? (cursor.finished ?? finished) : null,
    marketplace_rating: typeof marketMeta.rating === 'number' ? marketMeta.rating : null,
    marketplace_rating_count: marketMeta.count || '',
  };
}

async function saveDraft(st, checkpoint, bufferedReviews, bufferTitle, bufferSourceUrl, marketMeta = null) {
  await chrome.storage.local.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' });
  const bufferMarketplaceRating = marketMeta?.rating ?? st.bufferMarketplaceRating ?? null;
  const bufferMarketplaceRatingCount = marketMeta?.count || st.bufferMarketplaceRatingCount || '';
  // One write commits reviews and cursor together, including across a Chrome restart.
  await chrome.storage.local.set({
    [st.draftKey]: {
      checkpoint, bufferedReviews, bufferTitle, bufferSourceUrl,
      bufferMarketplaceRating, bufferMarketplaceRatingCount,
    },
  });
}

let pending = Promise.resolve();
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || !msg.type) return false;

  pending = pending.then(async () => {
    try {
      const st = await readStoredState();
      if (msg.type === 'RP_GET_STATE' && !sender.tab) {
        const { backendUrl, dashboardUrl, autoOpenDashboard, email, scope, starSummary, lastResult } = st;
        const resume = st.checkpoint ? { page: st.checkpoint.page, filter: st.checkpoint.filter, mode: st.checkpoint.mode || 'all',
          product: st.checkpoint.product, sourceUrl: st.bufferSourceUrl } : null;
        sendResponse({ ok: true, backendUrl, dashboardUrl, autoOpenDashboard, email, scope, starSummary, lastResult, resume });
        return;
      }
      if (!st.token || msg.scope !== st.scope) {
        throw new Error('Hãy đăng nhập và mở lại thanh gom từ tiện ích của shop.');
      }
      const checkpoint = st.checkpoint;
      const product = reviewPulseProductKey(msg.sourceUrl || sender.url);
      if (msg.type === 'RP_GET_STATE') {
        sendResponse({ ok: true, starSummary: st.starSummary,
          checkpoint: checkpoint?.product === product ? checkpoint : null });
        return;
      }
      if (msg.jobId && !checkpoint && msg.type !== 'RP_START_COLLECTION') {
        throw new Error('Lượt gom đã kết thúc. Hãy mở lại thanh gom.');
      }
      if (msg.type === 'RP_RESUME_COLLECTION') {
        if (!checkpoint || !sender.tab || checkpoint.id !== msg.jobId || checkpoint.product !== product
            || (typeof checkpoint.filter === 'string' && checkpoint.filter !== msg.filter)) {
          throw new Error('Hãy mở đúng sản phẩm và chọn lại bộ lọc đánh giá đã lưu.');
        }
        const cursor = { ...checkpoint, tab: sender.tab.id, filter: msg.filter };
        await saveDraft(st, cursor, st.bufferedReviews, st.bufferTitle, st.bufferSourceUrl);
        sendResponse({ ok: true, checkpoint: cursor });
        return;
      }
      if (checkpoint && (msg.type !== 'RP_CLEAR_BUFFER' || sender.tab)) {
        if (checkpoint.id !== msg.jobId || checkpoint.product !== product || checkpoint.tab !== sender.tab?.id) {
          throw new Error('Đang có lượt gom ở sản phẩm khác. Mở popup tiện ích trên thanh công cụ để quay lại sản phẩm cũ hoặc bấm Xóa để bắt đầu lại.');
        }
      }
      if (product && st.bufferSourceUrl && product !== reviewPulseProductKey(st.bufferSourceUrl) && msg.type !== 'RP_CLEAR_BUFFER') {
        throw new Error('Giỏ đang chứa đánh giá của sản phẩm khác. Hãy xử lý giỏ trước khi gom sản phẩm mới.');
      }
      if (msg.type === 'RP_START_COLLECTION') {
        if (!product || !sender.tab || checkpoint) throw new Error('Không thể bắt đầu lượt gom mới.');
        const mode = msg.mode === 'quick' ? 'quick' : 'all';
        let target = null;
        if (mode === 'quick') {
          if (!(await chrome.permissions.contains(backendPermission(st.backendUrl)))) throw new Error('Hãy cấp quyền cho Backend.');
          const response = await fetch(st.backendUrl + '/api/quota', {
            redirect: 'error', cache: 'no-store', headers: { Authorization: 'Bearer ' + st.token },
          });
          if (!response.ok) throw new Error('Chưa đọc được hạn mức gói. Hãy kiểm tra kết nối và phiên đăng nhập.');
          target = (await response.json()).max_reviews;
          if (!Number.isSafeInteger(target) || target < 1) throw new Error('Hãy cập nhật Backend để dùng Phân tích nhanh.');
          if (st.bufferedReviews.length > target) throw new Error('Giỏ hiện tại lớn hơn mức gom nhanh. Chọn Gom toàn bộ hoặc xử lý giỏ hiện tại.');
        }
        const cursor = { id: msg.jobId, tab: sender.tab.id, product, mode, target, filter: msg.filter, pages: 0, signature: '', page: null };
        await saveDraft(st, cursor, st.bufferedReviews, st.bufferTitle, st.bufferSourceUrl || new URL(msg.sourceUrl).origin + new URL(msg.sourceUrl).pathname);
        sendResponse({ ok: true, checkpoint: cursor });
        return;
      }
      if (msg.type === 'RP_ADD_REVIEWS') {
        if (checkpoint?.submitting) throw new Error('Giỏ đã chốt. Bấm Tiếp tục để lấy kết quả phân tích.');
        const incoming = Array.isArray(msg.reviews) ? msg.reviews : [];
        const { merged, added } = mergeReviews(st.bufferedReviews, incoming, checkpoint?.target ?? Infinity);
        if (merged.length > 10000) throw new Error('Mỗi báo cáo hỗ trợ 10.000 đánh giá. Bấm Phân tích ngay để gửi giỏ đã lưu trước trang này.');
        const cursor = checkpoint && msg.cursor ? { ...checkpoint, ...msg.cursor } : checkpoint;
        const bufferTitle = st.bufferTitle || msg.productTitle || '';
        const bufferSourceUrl = st.bufferSourceUrl || (product ? new URL(msg.sourceUrl || sender.url).origin + new URL(msg.sourceUrl || sender.url).pathname : '');
        const bufferMarketplaceRating = st.bufferMarketplaceRating ?? (typeof msg.marketplaceRating === 'number' ? msg.marketplaceRating : null);
        const bufferMarketplaceRatingCount = st.bufferMarketplaceRatingCount || msg.marketplaceRatingCount || '';
        const marketMeta = { rating: bufferMarketplaceRating, count: bufferMarketplaceRatingCount };
        // The API accepts up to 6 MiB including JSON metadata.
        if (new Blob([JSON.stringify(analysisPayload(merged, bufferTitle, bufferSourceUrl, cursor, false, marketMeta))]).size > 6 * 1024 * 1024) {
          throw new Error('Giỏ đã chạm giới hạn dung lượng báo cáo. Bấm Phân tích ngay để gửi phần đã lưu.');
        }
        if (cursor) {
          await saveDraft(st, cursor, merged, bufferTitle, bufferSourceUrl, marketMeta);
        } else {
          await chrome.storage.session.set({
            [st.scope]: {
              bufferedReviews: merged, bufferTitle, bufferSourceUrl,
              bufferMarketplaceRating, bufferMarketplaceRatingCount,
              lastResult: st.lastResult,
            },
          });
        }
        sendResponse({
          ok: true,
          added,
          checkpoint: cursor,
          total: merged.length,
          starSummary: computeStarSummary(merged),
          bufferTitle,
          bufferSourceUrl,
        });
        return;
      }

      if (msg.type === 'RP_CLEAR_BUFFER') {
        await chrome.storage.session.set({ [st.scope]: { lastResult: st.lastResult } });
        await chrome.storage.local.remove(st.draftKey);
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
        const sourceUrl = st.bufferSourceUrl || msg.sourceUrl || '';
        const marketMeta = {
          rating: (typeof msg.marketplaceRating === 'number' ? msg.marketplaceRating : null) ?? st.bufferMarketplaceRating ?? null,
          count: msg.marketplaceRatingCount || st.bufferMarketplaceRatingCount || '',
        };

        if (checkpoint && !checkpoint.submitting) {
          await saveDraft(st, { ...checkpoint, submitting: true, finished: Boolean(msg.finished) }, merged, productTitle, sourceUrl, marketMeta);
        }
        const resp = await fetch(`${backendUrl}/api/analyze/extension`, {
          method: 'POST',
          redirect: 'error',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${st.token}` },
          body: JSON.stringify(analysisPayload(merged, productTitle, sourceUrl, checkpoint, Boolean(msg.finished), marketMeta)),
        });

        if (resp.status === 401) {
          throw new Error('Phiên đã hết hạn. Hãy đăng xuất rồi đăng nhập lại trong tiện ích.');
        }
        if (!resp.ok) {
          if (checkpoint && [400, 413, 422].includes(resp.status)) {
            await saveDraft(st, { ...checkpoint, submitting: false }, merged, productTitle, sourceUrl);
          }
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
        const { session_id, mode, kpis, pain_points } = result;
        const lastResult = { session_id, mode, kpis, pain_points: pain_points?.slice(0, 3) };
        await chrome.storage.session.set({ [st.scope]: { lastResult } });
        await chrome.storage.local.remove(st.draftKey);

        const sessionUrl = dashboardSessionUrl(dashboardUrl, result.session_id);

        const shouldAutoOpen =
          typeof msg.autoOpen === 'boolean' ? msg.autoOpen : st.autoOpenDashboard;
        if (shouldAutoOpen && sessionUrl) {
          chrome.tabs.create({ url: sessionUrl });
        }

        sendResponse({
          ok: true,
          result: sender.tab ? { kpis: { total_reviews: result.kpis.total_reviews,
            spam_filtered_count: result.kpis.spam_filtered_count } } : lastResult,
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
  });

  return true;
});
