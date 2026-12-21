let currentTab = null;
let lastSessionUrl = '';
const state = {
  ...DEFAULT_SETTINGS,
  starSummary: { total: 0, low: 0, mid: 0, high: 0 },
};

const el = (id) => document.getElementById(id);

function sendBg(payload) {
  return new Promise((resolve) => {
    chrome.runtime.sendMessage({ ...payload, scope: state.scope }, (resp) => {
      if (chrome.runtime.lastError) {
        resolve({ ok: false, error: chrome.runtime.lastError.message });
        return;
      }
      resolve(resp || { ok: false, error: 'Không nhận được phản hồi từ extension.' });
    });
  });
}

function showFeedback(message, kind = 'info') {
  const box = el('feedback-box');
  box.textContent = message;
  box.className = 'feedback';
  if (kind === 'error') box.classList.add('feedback-error');
  if (kind === 'success') box.classList.add('feedback-success');
}

function clearFeedback() {
  el('feedback-box').classList.add('hidden');
}

function updateBufferUI(summary) {
  if (summary) state.starSummary = summary;
  const count = state.starSummary.total || 0;
  el('collect-label').textContent = `Gom thêm trang này (đang có ${count} đánh giá)`;
  el('btn-clear-buffer').classList.toggle('hidden', count === 0 && !state.resume);
}

async function loadState() {
  const resp = await sendBg({ type: 'RP_GET_STATE' });
  if (!resp || !resp.ok) return;
  if (!('scope' in resp)) {
    el('shop-login').classList.remove('hidden');
    showFeedback(
      'Tiện ích vừa cập nhật mã nguồn mới. Hãy mở chrome://extensions và bấm nút Reload (⟳) ở thẻ ReviewPulse VN!',
      'error',
    );
    return;
  }
  state.backendUrl = resp.backendUrl;
  state.dashboardUrl = resp.dashboardUrl;
  state.autoOpenDashboard = resp.autoOpenDashboard;
  state.scope = resp.scope;
  state.resume = resp.resume;
  const resume = el('resume-product');
  resume.classList.toggle('hidden', !state.resume);
  if (state.resume) {
    const filter = state.resume.filter ? ' · ' + state.resume.filter : '';
    resume.textContent = 'Mở sản phẩm đang gom · ' + resp.starSummary.total + ' đánh giá' +
      (state.resume.page ? ' · trang ' + state.resume.page : '') + filter;
    el('auto-pages-count').value = state.resume.mode;
  }
  el('shop-login').classList.toggle('hidden', Boolean(resp.scope));
  el('shop-account').classList.toggle('hidden', !resp.scope);
  el('shop-actions').classList.toggle('hidden', !resp.scope);
  el('shop-email').textContent = resp.email;
  el('login-host').textContent = `Đăng nhập vào ${state.backendUrl}`;
  el('result-card').classList.add('hidden');
  lastSessionUrl = '';

  el('backend-url').value = state.backendUrl;
  el('dashboard-url').value = state.dashboardUrl;
  el('auto-open-dashboard').checked = state.autoOpenDashboard;
  updateBufferUI(resp.starSummary);

  try {
    state.backendUrl = normalizeBaseUrl(state.backendUrl, DEFAULT_SETTINGS.backendUrl);
    state.dashboardUrl = normalizeBaseUrl(state.dashboardUrl, DEFAULT_SETTINGS.dashboardUrl);
    if (resp.lastResult) renderMiniResult(resp.lastResult);
  } catch (err) {
    // Older versions accepted arbitrary URLs. Let the user correct them before use.
    setSettingsOpen(true);
    el('settings-error').textContent = err.message;
  }
}

async function saveShopSession(auth, remember) {
  const previous = await getShopSession();
  // Reauthentication by the same shop keeps its in-progress collection in this browser session.
  const sameShop = previous?.user.id === auth.user.id && previous.backendUrl === auth.backendUrl
    && previous.dashboardUrl === auth.dashboardUrl;
  auth.scope = sameShop ? previous.scope : crypto.randomUUID();
  if (!sameShop) await chrome.storage.session.clear();
  await chrome.storage.local.remove('rememberedAuth');
  if (remember) {
    await chrome.storage.local.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' });
    await chrome.storage.local.set({ rememberedAuth: auth });
  }
  await chrome.storage.session.set({ auth });
}

async function loginShop(event) {
  event.preventDefault();
  const error = el('login-error');
  const button = el('login-button');
  button.disabled = true;
  error.textContent = '';
  try {
    const backendUrl = normalizeBaseUrl(state.backendUrl, DEFAULT_SETTINGS.backendUrl);
    const dashboardUrl = normalizeBaseUrl(state.dashboardUrl, DEFAULT_SETTINGS.dashboardUrl);
    if (!(await chrome.permissions.contains(backendPermission(backendUrl)))) {
      throw new Error('Hãy lưu lại cấu hình để cấp quyền cho Backend.');
    }
    const response = await fetch(`${backendUrl}/api/auth/login`, {
      method: 'POST', redirect: 'error', cache: 'no-store',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: el('email').value.trim(), password: el('password').value, for_extension: true, remember_device: el('remember-device').checked }),
    });
    if (!response.ok) throw new Error('Không thể đăng nhập. Hãy kiểm tra email và mật khẩu.');
    const { access_token, expires_at, user } = await response.json();
    if (!access_token || !user?.id || !expires_at || state.backendUrl !== backendUrl) {
      throw new Error('Hãy kiểm tra địa chỉ Backend.');
    }
    await saveShopSession({ access_token, expires_at, user, backendUrl, dashboardUrl }, el('remember-device').checked);
    el('email').value = '';
    await loadState();
  } catch (err) {
    error.textContent = err.message;
  } finally {
    el('password').value = '';
    button.disabled = false;
  }
}

async function pairWithCode() {
  const error = el('login-error');
  const button = el('pair-button');
  const input = el('pair-code');
  const rawCode = String(input.value || '').trim();
  if (!rawCode) {
    error.textContent = 'Hãy dán mã kết nối 8 ký tự lấy từ tab Chrome Extension trên Dashboard.';
    return;
  }
  button.disabled = true;
  error.textContent = '';
  try {
    const backendUrl = normalizeBaseUrl(state.backendUrl, DEFAULT_SETTINGS.backendUrl);
    const dashboardUrl = normalizeBaseUrl(state.dashboardUrl, DEFAULT_SETTINGS.dashboardUrl);
    if (!(await chrome.permissions.contains(backendPermission(backendUrl)))) {
      throw new Error('Hãy lưu lại cấu hình để cấp quyền cho Backend.');
    }
    const response = await fetch(`${backendUrl}/api/auth/extension-exchange`, {
      method: 'POST',
      redirect: 'error',
      cache: 'no-store',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: rawCode, remember_device: el('remember-device').checked }),
    });
    if (!response.ok) {
      throw new Error('Mã kết nối không đúng hoặc đã hết hạn (3 phút).');
    }
    const { access_token, expires_at, user } = await response.json();
    if (!access_token || !user?.id || !expires_at || state.backendUrl !== backendUrl) {
      throw new Error('Hãy kiểm tra địa chỉ Backend.');
    }
    await saveShopSession({ access_token, expires_at, user, backendUrl, dashboardUrl }, el('remember-device').checked);
    input.value = '';
    await loadState();
    if (!state.scope) {
      throw new Error(
        'Chưa đồng bộ được phiên tiện ích. Hãy mở chrome://extensions bấm nút Reload (⟳) ở thẻ ReviewPulse VN rồi thử lại.',
      );
    }
    showFeedback(`Đã kết nối tài khoản ${user.email}!`, 'success');
  } catch (err) {
    error.textContent = err.message;
  } finally {
    button.disabled = false;
  }
}

async function logoutShop() {
  const auth = await getShopSession();
  await chrome.storage.local.remove('rememberedAuth');
  await chrome.storage.session.clear();
  await loadState();
  if (auth && auth.backendUrl === state.backendUrl) {
    try {
      const response = await fetch(`${auth.backendUrl}/api/auth/logout`, {
        method: 'POST', redirect: 'error', headers: { Authorization: `Bearer ${auth.access_token}` },
      });
      if (!response.ok && response.status !== 401) throw new Error();
    } catch {
      showFeedback('Đã đăng xuất cục bộ. Chưa thu hồi được phiên trên máy chủ.', 'error');
    }
  }
}

function setSettingsOpen(open) {
  el('settings-panel').classList.toggle('hidden', !open);
  el('toggle-settings').setAttribute('aria-expanded', String(open));
  if (open) el('backend-url').focus();
}

async function saveSettings(event) {
  event.preventDefault();
  const button = el('save-settings');
  const error = el('settings-error');
  error.textContent = '';
  clearFeedback();
  el('backend-url').removeAttribute('aria-invalid');
  el('dashboard-url').removeAttribute('aria-invalid');
  let field = el('backend-url');
  button.disabled = true;
  try {
    const backendUrl = normalizeBaseUrl(field.value, DEFAULT_SETTINGS.backendUrl);
    field = el('dashboard-url');
    const dashboardUrl = normalizeBaseUrl(field.value, DEFAULT_SETTINGS.dashboardUrl);

    // Request only this host, while Chrome still has the submit gesture.
    field = el('backend-url');
    const granted = await chrome.permissions.request(backendPermission(backendUrl));
    if (!granted) throw new Error('Chưa được cấp quyền cho Backend. Cấu hình cũ vẫn được giữ.');

    const previous = state.backendUrl;
    const changed = previous !== backendUrl || state.dashboardUrl !== dashboardUrl;
    if (changed) await logoutShop();
    await chrome.storage.local.set({ backendUrl, dashboardUrl });
    await loadState();
    setSettingsOpen(false);
    el('toggle-settings').focus();
    showFeedback('Đã lưu cấu hình kết nối.', 'success');
    void checkBackendHealth();
    if (
      previous !== backendUrl &&
      previous !== DEFAULT_SETTINGS.backendUrl &&
      previous.startsWith('https://')
    ) {
      // A revoked or previously invalid permission needs no further action.
      await chrome.permissions.remove(backendPermission(previous)).catch(() => {});
    }
  } catch (err) {
    field.setAttribute('aria-invalid', 'true');
    field.focus();
    error.textContent = err.message || 'Chưa lưu được cấu hình. Hãy kiểm tra quyền truy cập.';
  } finally {
    button.disabled = false;
  }
}

async function checkBackendHealth() {
  const current = state.backendUrl;
  const bar = el('status-bar');
  const txt = el('status-text');
  bar.className = 'status-bar status-loading';
  txt.textContent = 'Đang kiểm tra kết nối máy chủ...';

  try {
    const backendUrl = normalizeBaseUrl(current, DEFAULT_SETTINGS.backendUrl);
    if (!(await chrome.permissions.contains(backendPermission(backendUrl)))) {
      if (current !== state.backendUrl) return;
      bar.className = 'status-bar status-offline';
      txt.textContent = 'Mở Cấu hình và lưu lại để cấp quyền kết nối máy chủ.';
      return;
    }
    const resp = await fetch(`${backendUrl}/api/health`, { redirect: 'error' });
    if (!resp.ok) throw new Error('HTTP ' + resp.status);
    const data = await resp.json();
    if (current !== state.backendUrl) return;
    if (data.ai_configured) {
      bar.className = 'status-bar status-live';
      txt.textContent = 'Sẵn sàng · Gemini';
    } else {
      bar.className = 'status-bar status-demo';
      txt.textContent = 'Sẵn sàng - Bộ phân tích tiêu chuẩn';
    }
  } catch {
    if (current !== state.backendUrl) return;
    bar.className = 'status-bar status-offline';
    txt.textContent = `Chưa kết nối được máy chủ (${state.backendUrl})`;
  }
}

async function inspectCurrentTab() {
  const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
  currentTab = tabs[0] || null;
  if (!currentTab) {
    el('tab-title').textContent = 'Không xác định được tab';
    el('tab-host').textContent = '-';
    return;
  }
  el('tab-title').textContent = currentTab.title || 'Trang không có tiêu đề';
  try {
    const u = new URL(currentTab.url || '');
    el('tab-host').textContent = u.host || u.protocol;
  } catch {
    el('tab-host').textContent = '-';
  }
  const supported = globalThis.reviewPulseProductPage(currentTab.url || '');
  for (const id of ['btn-live-widget', 'btn-autopage', 'btn-collect', 'btn-analyze']) {
    el(id).disabled = !supported;
  }
  if (!supported) {
    showFeedback('Hãy mở trang chi tiết sản phẩm Shopee, Lazada, Tiki hoặc TikTok Shop. Trang hiện tại không hỗ trợ quét.', 'info');
  }
}

function ensureReadableTab() {
  if (!currentTab || !currentTab.id) {
    throw new Error('Không tìm thấy tab đang mở.');
  }
  if (!globalThis.reviewPulseProductPage(currentTab.url || '')) {
    throw new Error('Chỉ quét trang chi tiết sản phẩm được hỗ trợ. Hãy mở một sản phẩm có đánh giá.');
  }
  const url = currentTab.url || '';
  if (
    url.startsWith('chrome://') ||
    url.startsWith('edge://') ||
    url.startsWith('chrome-extension://')
  ) {
    throw new Error(
      'Không thể đọc trang hệ thống của trình duyệt. Hãy mở trang sản phẩm có đánh giá.',
    );
  }
}

async function runExtractorOnActiveTab() {
  ensureReadableTab();
  const results = await chrome.scripting.executeScript({
    target: { tabId: currentTab.id },
    files: ['page_guard.js', 'extractor.js'],
  });
  const payload = results && results[0] ? results[0].result : null;
  if (payload?.blocked) throw new Error('Hãy tự hoàn tất xác minh trên sàn rồi tiếp tục. Giỏ đánh giá vẫn được giữ.');
  if (!payload) {
    throw new Error('Không thể quét nội dung trang hiện tại.');
  }
  return payload;
}

async function launchFloatingWidget(command) {
  ensureReadableTab();
  await chrome.scripting.executeScript({
    target: { tabId: currentTab.id },
    files: ['page_guard.js', 'extractor.js'],
  });
  await chrome.scripting.executeScript({
    target: { tabId: currentTab.id },
    func: (cmd) => {
      window.__reviewPulseCommand = cmd;
    },
    args: [{ ...command, scope: state.scope }],
  });
  await chrome.scripting.executeScript({
    target: { tabId: currentTab.id },
    files: ['collector_widget.js'],
  });
  window.close();
}

function renderMiniResult(result) {
  const card = el('result-card');
  card.classList.remove('hidden');
  el('result-mode').textContent = result.mode === 'gemini_live' ? 'Gemini' : 'Tiêu chuẩn';
  el('kpi-valid').textContent = String(result.kpis.valid_reviews);
  el('kpi-spam').textContent = `${result.kpis.spam_filtered_count} (${result.kpis.spam_filtered_pct}%)`;
  el('kpi-neg').textContent = `${result.kpis.negative_pct}%`;
  el('kpi-top').textContent = result.kpis.top_pain_point;

  const list = el('top-pains-list');
  list.innerHTML = '';
  const top3 = (result.pain_points || []).slice(0, 3);
  for (const p of top3) {
    const li = document.createElement('li');
    const nameSpan = document.createElement('span');
    nameSpan.textContent = p.category;
    const numSpan = document.createElement('span');
    numSpan.className = 'num';
    numSpan.textContent = `${p.count} (${p.percentage}%)`;
    li.appendChild(nameSpan);
    li.appendChild(numSpan);
    list.appendChild(li);
  }

  lastSessionUrl = dashboardSessionUrl(state.dashboardUrl, result.session_id);
}

async function handleCollectPage() {
  clearFeedback();
  el('btn-collect').disabled = true;
  try {
    const extracted = await runExtractorOnActiveTab();
    if (!extracted.reviews || extracted.reviews.length === 0) {
      showFeedback(
        'Chưa tìm thấy bình luận trên trang này. Hãy cuộn xuống mục Đánh giá hoặc bôi đen danh sách bình luận rồi thử lại.',
        'error',
      );
      return;
    }
    const resp = await sendBg({
      type: 'RP_ADD_REVIEWS',
      productTitle: extracted.productTitle,
      sourceUrl: extracted.sourceUrl,
      marketplaceRating: extracted.marketplaceRating,
      marketplaceRatingCount: extracted.marketplaceRatingCount,
      reviews: extracted.reviews,
    });
    if (!resp.ok) throw new Error(resp.error || 'Không thể lưu review vào giỏ tạm.');
    updateBufferUI(resp.starSummary);
    showFeedback(
      `Đã gom thêm ${resp.added} bình luận mới (${extracted.extractionMode}). Tổng giỏ tạm: ${resp.total} review.`,
      'success',
    );
  } catch (err) {
    showFeedback(err.message || 'Không thể gom đánh giá trên trang này.', 'error');
  } finally {
    el('btn-collect').disabled = false;
  }
}

async function handleClearBuffer() {
  const resp = await sendBg({ type: 'RP_CLEAR_BUFFER' });
  if (resp && resp.ok) {
    state.resume = null;
    el('resume-product').classList.add('hidden');
    updateBufferUI(resp.starSummary);
    showFeedback('Đã xóa toàn bộ giỏ gom tạm và lượt gom cũ.', 'info');
  } else if (resp && resp.error) {
    showFeedback(resp.error, 'error');
  }
}

async function handleAnalyzeOneClick() {
  clearFeedback();
  const btn = el('btn-analyze');
  btn.disabled = true;
  showFeedback('Đang quét đánh giá đang hiển thị trên trang...', 'info');

  try {
    const extracted = await runExtractorOnActiveTab();
    showFeedback('Đang gửi dữ liệu về backend ReviewPulse VN...', 'info');
    const resp = await sendBg({
      type: 'RP_ANALYZE_BUFFER',
      productTitle: extracted.productTitle,
      sourceUrl: extracted.sourceUrl,
      marketplaceRating: extracted.marketplaceRating,
      marketplaceRatingCount: extracted.marketplaceRatingCount,
      reviews: extracted.reviews || [],
      autoOpen: state.autoOpenDashboard,
    });
    if (!resp.ok) throw new Error(resp.error || 'Phân tích thất bại.');
    updateBufferUI(resp.starSummary);
    renderMiniResult(resp.result);
    showFeedback(
      `Phân tích xong ${resp.result.kpis.total_reviews} review (lọc ${resp.result.kpis.spam_filtered_count} rác).`,
      'success',
    );
  } catch (err) {
    showFeedback(err.message || 'Không thể kết nối backend ReviewPulse VN.', 'error');
  } finally {
    btn.disabled = false;
  }
}

document.addEventListener('DOMContentLoaded', async () => {
  await loadState();
  // The settings panel must remain usable even when the old API is unreachable.
  void checkBackendHealth();
  void inspectCurrentTab();

  el('toggle-settings').addEventListener('click', () => {
    setSettingsOpen(el('settings-panel').classList.contains('hidden'));
  });

  el('settings-panel').addEventListener('submit', saveSettings);
  el('shop-login').addEventListener('submit', loginShop);
  el('pair-button').addEventListener('click', pairWithCode);
  el('pair-code').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      void pairWithCode();
    }
  });
  el('resume-product').addEventListener('click', () => {
    const url = state.resume?.sourceUrl;
    if (reviewPulseProductPage(url)) chrome.tabs.create({ url });
  });
  el('logout-button').addEventListener('click', logoutShop);
  el('open-app').addEventListener('click', () => {
    const url = normalizeBaseUrl(state.dashboardUrl, DEFAULT_SETTINGS.dashboardUrl);
    chrome.tabs.create({ url: `${url}/?tab=extension&pair=1` });
  });

  el('auto-open-dashboard').addEventListener('change', async (e) => {
    state.autoOpenDashboard = Boolean(e.target.checked);
    await chrome.storage.local.set({ autoOpenDashboard: state.autoOpenDashboard });
  });

  el('btn-live-widget').addEventListener('click', async () => {
    try {
      await launchFloatingWidget({ action: 'show' });
    } catch (err) {
      showFeedback(err.message || 'Không thể bật thanh hút trên trang này.', 'error');
    }
  });

  el('btn-autopage').addEventListener('click', async () => {
    const maxPages = el('auto-pages-count').value;
    try {
      await launchFloatingWidget({
        action: 'autopage',
        maxPages,
        analyzeAfter: true,
      });
    } catch (err) {
      showFeedback(err.message || 'Không thể tự lật trang trên tab này.', 'error');
    }
  });

  el('btn-collect').addEventListener('click', handleCollectPage);
  el('btn-clear-buffer').addEventListener('click', handleClearBuffer);
  el('btn-analyze').addEventListener('click', handleAnalyzeOneClick);

  el('btn-open-dashboard').addEventListener('click', () => {
    if (lastSessionUrl) {
      chrome.tabs.create({ url: lastSessionUrl });
    }
  });
});
