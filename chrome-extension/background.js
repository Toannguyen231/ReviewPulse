importScripts('settings.js');
importScripts('page_guard.js');

const WATCHLIST_ALARM_NAME = 'rp-watchlist-check';
const WATCHLIST_STARTUP_ALARM = 'rp-watchlist-startup';
const MAX_WATCHLIST_ITEMS = 5;
const DEFAULT_WATCHLIST = {
  enabled: true,
  intervalMinutes: 240,
  lastRunAt: 0,
  items: [],
};

let watchlistRunning = false;

function enforceTrustedLocalStorage() {
  chrome.storage.local.setAccessLevel?.({ accessLevel: 'TRUSTED_CONTEXTS' })?.catch?.(() => {});
}
enforceTrustedLocalStorage();
chrome.runtime.onStartup?.addListener?.(() => {
  enforceTrustedLocalStorage();
  void syncWatchlistAlarmFromStorage();
  chrome.alarms?.create?.(WATCHLIST_STARTUP_ALARM, { delayInMinutes: 2 });
});
chrome.runtime.onInstalled?.addListener?.(() => {
  enforceTrustedLocalStorage();
  void syncWatchlistAlarmFromStorage();
});

async function getWatchlistKey(st) {
  if (!st.userId || !st.backendUrl) return null;
  return 'watchlist:' + JSON.stringify([st.backendUrl, st.userId]);
}

async function readWatchlist(st) {
  const key = await getWatchlistKey(st);
  if (!key) return { ...DEFAULT_WATCHLIST, items: [] };
  const stored = (await chrome.storage.local.get(key))[key];
  if (!stored || typeof stored !== 'object') return { ...DEFAULT_WATCHLIST, items: [] };
  return {
    enabled: stored.enabled !== false,
    intervalMinutes: [120, 240, 360, 720].includes(Number(stored.intervalMinutes))
      ? Number(stored.intervalMinutes)
      : 240,
    lastRunAt: Number(stored.lastRunAt) || 0,
    items: Array.isArray(stored.items) ? stored.items.slice(0, MAX_WATCHLIST_ITEMS) : [],
  };
}

async function saveWatchlist(st, wl) {
  const key = await getWatchlistKey(st);
  if (!key) return wl;
  const clean = {
    enabled: wl.enabled !== false,
    intervalMinutes: [120, 240, 360, 720].includes(Number(wl.intervalMinutes))
      ? Number(wl.intervalMinutes)
      : 240,
    lastRunAt: Number(wl.lastRunAt) || 0,
    items: Array.isArray(wl.items) ? wl.items.slice(0, MAX_WATCHLIST_ITEMS) : [],
  };
  await chrome.storage.local.setAccessLevel?.({ accessLevel: 'TRUSTED_CONTEXTS' })?.catch?.(() => {});
  await chrome.storage.local.set({ [key]: clean });
  await syncWatchlistAlarm(clean);
  return clean;
}

async function syncWatchlistAlarm(wl) {
  if (!chrome.alarms) return;
  if (!wl || !wl.enabled || !Array.isArray(wl.items) || wl.items.length === 0) {
    await chrome.alarms.clear(WATCHLIST_ALARM_NAME);
    return;
  }
  const periodInMinutes = Math.max(60, Number(wl.intervalMinutes) || 240);
  await chrome.alarms.create(WATCHLIST_ALARM_NAME, { periodInMinutes });
}

async function syncWatchlistAlarmFromStorage() {
  try {
    const st = await readStoredState();
    const wl = await readWatchlist(st);
    await syncWatchlistAlarm(wl);
  } catch {
    // Ignore transient startup storage errors
  }
}

function waitForTabComplete(tabId, timeoutMs = 20000) {
  return new Promise((resolve) => {
    let settled = false;
    const done = (ok) => {
      if (settled) return;
      settled = true;
      chrome.tabs.onUpdated.removeListener(onUpdated);
      chrome.tabs.onRemoved.removeListener(onRemoved);
      clearTimeout(timer);
      resolve(ok);
    };
    const onUpdated = (id, changeInfo) => {
      if (id === tabId && changeInfo.status === 'complete') done(true);
    };
    const onRemoved = (id) => {
      if (id === tabId) done(false);
    };
    chrome.tabs.onUpdated.addListener(onUpdated);
    chrome.tabs.onRemoved.addListener(onRemoved);
    const timer = setTimeout(() => done(true), timeoutMs);
  });
}

async function scrapeBackgroundProductUrl(url) {
  let tabId = null;
  try {
    const tab = await chrome.tabs.create({ url, active: false });
    tabId = tab?.id ?? null;
    if (!tabId) return { blocked: false, reviews: [], error: 'Không tạo được tab nền.' };
    const loaded = await waitForTabComplete(tabId, 20000);
    if (!loaded) return { blocked: false, reviews: [], error: 'Tab nền đã đóng trước khi tải xong.' };

    await chrome.scripting.executeScript({
      target: { tabId },
      files: ['page_guard.js', 'extractor.js'],
    });
    const results = await chrome.scripting.executeScript({
      target: { tabId },
      files: ['monitor_scraper.js'],
    });
    return results?.[0]?.result || { blocked: false, reviews: [] };
  } catch (err) {
    return { blocked: false, reviews: [], error: (err && err.message) || 'Không đọc được trang sản phẩm.' };
  } finally {
    if (tabId !== null) {
      await chrome.tabs.remove(tabId).catch(() => {});
    }
  }
}

async function submitMonitorCheck(st, payload) {
  const resp = await fetch(`${st.backendUrl}/api/alerts/monitor-check`, {
    method: 'POST',
    redirect: 'error',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${st.token}`,
    },
    body: JSON.stringify(payload),
  });
  if (resp.status === 401) {
    throw new Error('Phiên đăng nhập đã hết hạn. Hãy đăng nhập lại trong tiện ích.');
  }
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    throw new Error(data.detail || `Lỗi kiểm tra định kỳ (HTTP ${resp.status}).`);
  }
  return data;
}

async function runWatchlistCycle({ force = false, onlyKey = null } = {}) {
  if (watchlistRunning) {
    return { ok: false, error: 'Đang có lượt kiểm tra định kỳ chạy ngầm. Hãy đợi vài giây.' };
  }
  watchlistRunning = true;
  try {
    const st = await readStoredState();
    if (!st.token) {
      return { ok: false, error: 'Chưa đăng nhập tài khoản shop (hãy bật Ghi nhớ 7 ngày để tự quét liên tục).' };
    }
    if (!(await chrome.permissions.contains(backendPermission(st.backendUrl)))) {
      return { ok: false, error: 'Chưa cấp quyền kết nối Backend.' };
    }

    const wl = await readWatchlist(st);
    if (!wl.items.length) {
      return { ok: true, checked: 0, alerted: 0, watchlist: wl, message: 'Chưa ghim sản phẩm nào.' };
    }
    if (!force && !wl.enabled) {
      return { ok: true, checked: 0, alerted: 0, watchlist: wl, message: 'Tự quét định kỳ đang tắt.' };
    }

    const targets = onlyKey ? wl.items.filter((it) => it.key === onlyKey) : wl.items;
    let checked = 0;
    let alerted = 0;

    for (const item of targets) {
      const origin = (() => {
        try {
          return new URL(item.url).origin;
        } catch {
          return '';
        }
      })();
      if (!origin || !(await chrome.permissions.contains({ origins: [`${origin}/*`] }))) {
        item.lastCheckedAt = Date.now();
        item.lastStatus = 'no_permission';
        item.lastNote = 'Thiếu quyền truy cập sàn. Hãy ghim lại sản phẩm để cấp quyền.';
        continue;
      }

      const scraped = await scrapeBackgroundProductUrl(item.url);
      if (scraped.error) {
        item.lastCheckedAt = Date.now();
        item.lastStatus = 'error';
        item.lastNote = scraped.error;
        continue;
      }

      try {
        const apiRes = await submitMonitorCheck(st, {
          product_key: item.key,
          product_title: scraped.productTitle || item.title,
          source_url: item.url,
          reviews: Array.isArray(scraped.reviews) ? scraped.reviews : [],
          blocked: Boolean(scraped.blocked),
          baseline_only: false,
        });
        checked += 1;
        item.title = scraped.productTitle || item.title;
        item.lastCheckedAt = Date.now();
        item.lastStatus = apiRes.status;
        item.lastNote = apiRes.detail;
        item.lastNewCount = apiRes.new_reviews_count || 0;
        if (apiRes.alert_sent) {
          alerted += 1;
          item.alertSentCount = (item.alertSentCount || 0) + 1;
          chrome.notifications?.create?.(`rp-alert-${Date.now()}`, {
            type: 'basic',
            iconUrl: 'icons/icon128.png',
            title: 'ReviewPulse VN · Phát hiện đánh giá rủi ro mới',
            message: `${item.title.slice(0, 70)} — ${apiRes.detail}`,
            priority: 2,
          });
        }
      } catch (err) {
        item.lastCheckedAt = Date.now();
        item.lastStatus = 'error';
        item.lastNote = (err && err.message) || 'Không gửi được kết quả kiểm tra.';
      }

      // Gentle pause between background tabs
      if (targets.length > 1) {
        await new Promise((r) => setTimeout(r, 1500));
      }
    }

    wl.lastRunAt = Date.now();
    const updated = await saveWatchlist(st, wl);
    return {
      ok: true,
      checked,
      alerted,
      watchlist: updated,
      message:
        alerted > 0
          ? `Đã kiểm tra ${checked} sản phẩm · Bắn ${alerted} cảnh báo mới qua Telegram.`
          : `Đã kiểm tra ${checked} sản phẩm · Chưa có đánh giá rủi ro mới.`,
    };
  } finally {
    watchlistRunning = false;
  }
}

chrome.alarms?.onAlarm?.addListener?.((alarm) => {
  if (!alarm) return;
  if (alarm.name === WATCHLIST_ALARM_NAME) {
    void runWatchlistCycle({ force: false });
  } else if (alarm.name === WATCHLIST_STARTUP_ALARM) {
    void (async () => {
      const st = await readStoredState();
      const wl = await readWatchlist(st);
      if (!wl.enabled || !wl.items.length) return;
      const elapsedMs = Date.now() - (wl.lastRunAt || 0);
      if (elapsedMs >= wl.intervalMinutes * 60 * 1000) {
        await runWatchlistCycle({ force: false });
      }
    })();
  }
});

function computeStarSummary(reviews) {
  let low = 0;
  let mid = 0;
  let high = 0;
  let imageCount = 0;
  let lowImageCount = 0;
  for (const r of reviews) {
    const rating = Number(r.rating);
    const imgs = Array.isArray(r.images) ? r.images.length : 0;
    imageCount += imgs;
    if (rating >= 1 && rating <= 2) {
      low += 1;
      lowImageCount += imgs;
    } else if (rating === 3) {
      mid += 1;
    } else if (rating >= 4 && rating <= 5) {
      high += 1;
    }
  }
  return { total: reviews.length, low, mid, high, imageCount, lowImageCount };
}

function mergeImageLists(a, b) {
  const out = [];
  const seen = new Set();
  for (const list of [a, b]) {
    if (!Array.isArray(list)) continue;
    for (const url of list) {
      if (typeof url !== 'string' || !url || seen.has(url)) continue;
      seen.add(url);
      out.push(url);
      if (out.length >= 4) return out;
    }
  }
  return out;
}

function mergeReviews(existing, incoming, limit = Infinity) {
  const merged = [...existing];
  const ids = new Map();
  existing.forEach((row, index) => {
    if (row.review_id) ids.set(row.review_id, index);
  });
  const byContent = new Map(existing.map((row, index) => [reviewPulseContentKey(row), index]));
  let added = 0;
  for (const row of incoming || []) {
    const comment = (row.comment || '').trim();
    if (!comment) continue;
    const incomingImgs = mergeImageLists(row.images, null);
    if (row.review_id && ids.has(row.review_id)) {
      const idx = ids.get(row.review_id);
      if (incomingImgs.length > 0) {
        const combined = mergeImageLists(merged[idx].images, incomingImgs);
        if (combined.length > (merged[idx].images?.length || 0)) {
          merged[idx] = { ...merged[idx], images: combined };
        }
      }
      continue;
    }
    const key = reviewPulseContentKey(row);
    const index = byContent.get(key);
    if (index !== undefined && (!row.review_id || !merged[index].review_id)) {
      const combined = mergeImageLists(merged[index].images, incomingImgs);
      const nextImages = combined.length > 0 ? { images: combined } : {};
      if (row.review_id) {
        // A later rendering may expose the marketplace ID or lazy-loaded photos for an existing review.
        merged[index] = { ...merged[index], review_id: row.review_id, ...nextImages };
        ids.set(row.review_id, index);
      } else if (combined.length > (merged[index].images?.length || 0)) {
        merged[index] = { ...merged[index], images: combined };
      }
      continue;
    }
    if (merged.length >= limit) break;
    if (row.review_id) ids.set(row.review_id, merged.length);
    byContent.set(key, merged.length);
    merged.push({ ...row, comment, ...(incomingImgs.length > 0 ? { images: incomingImgs } : {}) });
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
    userId: active ? auth.user.id : '',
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
        const watchlist = await readWatchlist(st);
        sendResponse({ ok: true, backendUrl, dashboardUrl, autoOpenDashboard, email, scope, starSummary, lastResult, resume, watchlist, watchlistRunning });
        return;
      }
      if (!st.token || msg.scope !== st.scope) {
        throw new Error('Hãy đăng nhập và mở lại thanh gom từ tiện ích của shop.');
      }
      if (!sender.tab && msg.type === 'RP_WATCHLIST_PIN') {
        const rawUrl = String(msg.sourceUrl || '').trim();
        const prodKey = reviewPulseProductKey(rawUrl);
        if (!prodKey) throw new Error('Chỉ hỗ trợ ghim trang chi tiết sản phẩm Shopee, TikTok Shop, Lazada hoặc Tiki.');
        const wl = await readWatchlist(st);
        const existingIdx = wl.items.findIndex((it) => it.key === prodKey);
        if (existingIdx === -1 && wl.items.length >= MAX_WATCHLIST_ITEMS) {
          throw new Error(`Tối đa theo dõi cùng lúc ${MAX_WATCHLIST_ITEMS} sản phẩm. Hãy gỡ bớt 1 sản phẩm trước.`);
        }
        const parsedUrl = new URL(rawUrl);
        const cleanUrl = parsedUrl.origin + parsedUrl.pathname;
        const title = String(msg.productTitle || 'Sản phẩm đang theo dõi').trim().slice(0, 240);
        let statusNote = 'Đã ghim theo dõi định kỳ.';
        let statusCode = 'baseline_saved';
        if (await chrome.permissions.contains(backendPermission(st.backendUrl))) {
          const baseline = await submitMonitorCheck(st, {
            product_key: prodKey,
            product_title: title,
            source_url: cleanUrl,
            reviews: Array.isArray(msg.reviews) ? msg.reviews.slice(0, 200) : [],
            blocked: false,
            baseline_only: true,
          });
          statusCode = baseline.status;
          statusNote = baseline.detail;
        }
        const nextItem = {
          key: prodKey,
          title,
          url: cleanUrl,
          host: parsedUrl.hostname.replace(/^www\./, ''),
          addedAt: existingIdx >= 0 ? wl.items[existingIdx].addedAt : Date.now(),
          lastCheckedAt: Date.now(),
          lastStatus: statusCode,
          lastNote: statusNote,
          lastNewCount: 0,
          alertSentCount: existingIdx >= 0 ? (wl.items[existingIdx].alertSentCount || 0) : 0,
        };
        if (existingIdx >= 0) wl.items[existingIdx] = nextItem;
        else wl.items.unshift(nextItem);
        wl.enabled = true;
        const saved = await saveWatchlist(st, wl);
        sendResponse({ ok: true, watchlist: saved, message: statusNote });
        return;
      }
      if (!sender.tab && msg.type === 'RP_WATCHLIST_UNPIN') {
        const keyToRemove = String(msg.productKey || '').trim();
        const wl = await readWatchlist(st);
        wl.items = wl.items.filter((it) => it.key !== keyToRemove);
        const saved = await saveWatchlist(st, wl);
        if (keyToRemove && (await chrome.permissions.contains(backendPermission(st.backendUrl)))) {
          await fetch(`${st.backendUrl}/api/alerts/watchlist?product_key=${encodeURIComponent(keyToRemove)}`, {
            method: 'DELETE',
            redirect: 'error',
            headers: { Authorization: `Bearer ${st.token}` },
          }).catch(() => {});
        }
        sendResponse({ ok: true, watchlist: saved });
        return;
      }
      if (!sender.tab && msg.type === 'RP_WATCHLIST_CONFIG') {
        const wl = await readWatchlist(st);
        if (typeof msg.enabled === 'boolean') wl.enabled = msg.enabled;
        if (msg.intervalMinutes !== undefined) wl.intervalMinutes = Number(msg.intervalMinutes);
        const saved = await saveWatchlist(st, wl);
        sendResponse({ ok: true, watchlist: saved });
        return;
      }
      if (!sender.tab && msg.type === 'RP_WATCHLIST_RUN_NOW') {
        const res = await runWatchlistCycle({ force: true, onlyKey: msg.productKey || null });
        sendResponse(res);
        return;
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
          starSummary: { total: 0, low: 0, mid: 0, high: 0, imageCount: 0, lowImageCount: 0 },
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
          starSummary: { total: 0, low: 0, mid: 0, high: 0, imageCount: 0, lowImageCount: 0 },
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
