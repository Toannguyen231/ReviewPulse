// Run with node --test tests/extension.test.cjs. No installed browser or network needed.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const manifest = require('../chrome-extension/manifest.json');
const read = (file) => fs.readFileSync(path.join(__dirname, '../chrome-extension', file), 'utf8');

function extension(stored = {}) {
  const session = {};
  const granted = new Set(manifest.host_permissions);
  const requests = [];
  const calls = [];
  const opened = [];
  let listener;
  const chrome = {
    storage: { session: {
      get: async () => ({ ...session }),
      set: async (data) => Object.assign(session, data),
      clear: async () => Object.keys(session).forEach((key) => delete session[key]),
    }, local: {
      get: async () => ({ ...stored }),
      set: async (data) => Object.assign(stored, data),
      remove: async (key) => { delete stored[key]; },
      setAccessLevel: async ({ accessLevel }) => assert.equal(accessLevel, 'TRUSTED_CONTEXTS'),
    } },
    runtime: {
      onMessage: { addListener: (fn) => { listener = fn; } },
      sendMessage: (msg, reply) => listener(msg, {}, reply),
    },
    permissions: {
      contains: async ({ origins }) => granted.has(origins[0]),
      request: async ({ origins }) => {
        requests.push(...origins);
        if (origins[0] === 'https://denied.example.com/*') return false;
        granted.add(origins[0]);
        return true;
      },
      remove: async ({ origins }) => granted.delete(origins[0]),
    },
    tabs: { create: ({ url }) => opened.push(url), query: async () => [] },
  };
  const fetch = async (url, options) => {
    calls.push({ url, options });
    if (url.endsWith('/api/quota')) return { ok: true, json: async () => ({ max_reviews: 4 }) };
    if (url.endsWith('/auth/extension-exchange')) {
      const code = JSON.parse(options.body).code;
      if (code === 'ABCD-2345') {
        return { ok: true, json: async () => ({
          access_token: 'session-google@gmail.com', expires_at: Date.now() / 1000 + 600,
          user: { id: 'google-id', email: 'google@gmail.com' },
        }) };
      }
      return { ok: false, status: 401, json: async () => ({ detail: 'Invalid code' }) };
    }
    if (url.endsWith('/auth/login')) {
      const email = JSON.parse(options.body).email;
      return { ok: true, json: async () => ({
        access_token: 'session-' + email, expires_at: Date.now() / 1000 + 600, user: { id: email, email },
      }) };
    }
    return { ok: true, json: async () => ({ session_id: 'demo+1', ai_configured: false, kpis: { total_reviews: 1, spam_filtered_count: 0 } }) };
  };
  const worker = vm.createContext({ chrome, URL, fetch, Blob });
  worker.importScripts = (name) => vm.runInContext(read(name), worker);
  vm.runInContext(read(manifest.background.service_worker), worker);
  const fields = {};
  for (const [, id] of read('popup.html').matchAll(/id="([^"]+)"/g)) {
    fields[id] = {
      classList: { add() {}, toggle() {} },
      focus() {}, setAttribute() {}, removeAttribute() {},
      addEventListener(event, fn) { this[event] = fn; },
    };
  }
  const document = {
    getElementById: (id) => fields[id],
    addEventListener(event, fn) { this[event] = fn; },
  };
  const popup = vm.createContext({ chrome, URL, fetch, document, crypto: require('node:crypto') });
  for (const [, name] of read('popup.html').matchAll(/<script src="([^"]+)"/g)) {
    vm.runInContext(read(name), popup);
  }
  return {
    stored, session, granted, calls, requests, opened, fields,
    login: (email = 'shop@example.com') => {
      fields.email.value = email;
      fields.password.value = 'testing-password';
      return fields['shop-login'].submit({ preventDefault() {} });
    },
    init: () => document.DOMContentLoaded(),
    send: (msg, sender = {}) => new Promise((resolve) =>
      listener({ scope: (session.auth || stored.rememberedAuth)?.scope, ...msg }, sender, resolve)),
    save: (backend, dashboard) => {
      fields['backend-url'].value = backend;
      fields['dashboard-url'].value = dashboard;
      return fields['settings-panel'].submit({ preventDefault() {} });
    },
  };
}

test('Popup defaults and blank fields use production ReviewPulse services', async () => {
  const ext = extension();
  await ext.init();
  assert.equal(ext.fields['backend-url'].value, 'https://reviewpulse-al3u.onrender.com');
  assert.equal(ext.fields['dashboard-url'].value, 'https://review-pulse-rho.vercel.app');
  await ext.save('', '');
  assert.equal(ext.stored.backendUrl, 'https://reviewpulse-al3u.onrender.com');
  assert.equal(ext.stored.dashboardUrl, 'https://review-pulse-rho.vercel.app');
  assert.equal(ext.calls[0].url, 'https://reviewpulse-al3u.onrender.com/api/health');
});

test('Only grant the API host, persist the pair and open the matching session', async () => {
  const ext = extension();
  await ext.init();
  assert.ok(manifest.optional_host_permissions.includes('https://*/*'));
  assert.ok(!manifest.host_permissions.includes('https://*/*'));
  await ext.save(' https://api.example.com/ ', 'https://shop.example.com/');
  assert.deepEqual(ext.requests, ['https://api.example.com/*']);
  const state = await ext.send({ type: 'RP_GET_STATE' });
  assert.equal(state.backendUrl, 'https://api.example.com');
  assert.equal(state.dashboardUrl, 'https://shop.example.com');
  assert.equal(ext.calls.at(-1).url, 'https://api.example.com/api/health');
  await ext.login();
  const result = await ext.send({ type: 'RP_ANALYZE_BUFFER', reviews: [{ comment: 'Vải đẹp' }] });
  assert.equal(result.ok, true);
  assert.equal(ext.calls.at(-1).url, 'https://api.example.com/api/analyze/extension');
  assert.equal(ext.calls.at(-1).options.redirect, 'error');
  assert.equal(ext.calls.at(-1).options.headers.Authorization, 'Bearer session-shop@example.com');
  assert.deepEqual(ext.opened, ['https://shop.example.com/?session=demo%2B1']);
  await ext.save('', '');
  assert.equal(ext.granted.has('https://api.example.com/*'), false);
  assert.deepEqual(ext.session, {});
});

test('Invalid URLs and denied permissions keep the previous settings', async () => {
  const ext = extension();
  await ext.init();
  await ext.save('https://api.example.com', 'https://shop.example.com');
  for (const invalid of ['http://remote.example.com', 'https://*.example.com',
    'https://api.example.com/api', 'https://user:pass@example.com', 'javascript:alert(1)']) {
    await ext.save(invalid, '');
    await ext.save('', invalid);
  }
  await ext.save('https://denied.example.com', '');
  assert.deepEqual(ext.requests, ['https://api.example.com/*', 'https://denied.example.com/*']);
  assert.equal(ext.stored.backendUrl, 'https://api.example.com');
  assert.equal(ext.stored.dashboardUrl, 'https://shop.example.com');
  assert.ok(ext.fields['settings-error'].textContent);
});

test('Revoked access blocks sending reviews and keeps the buffer', async () => {
  const ext = extension();
  await ext.init();
  await ext.login();
  await ext.send({ type: 'RP_ADD_REVIEWS', reviews: [{comment: 'Vải đẹp'}] });
  ext.granted.clear();
  const count = ext.calls.length;
  const result = await ext.send({ type: 'RP_ANALYZE_BUFFER' });
  assert.equal(result.ok, false);
  assert.equal(ext.calls.length, count);
  assert.equal((await ext.send({ type: 'RP_GET_STATE' })).starSummary.total, 1);
});

test('A new login cannot use the prior shop’s buffer, widget or result', async () => {
  const ext = extension();
  await ext.init();
  assert.equal((await ext.send({ type: 'RP_ANALYZE_BUFFER' })).ok, false);
  await ext.login();
  const scope = ext.session.auth.scope;
  await ext.send({ type: 'RP_ADD_REVIEWS', reviews: [{comment: 'Private review'}] });
  const widgetState = await ext.send({ type: 'RP_GET_STATE' }, { tab: {} });
  assert.equal(widgetState.token, undefined);
  assert.equal(widgetState.email, undefined);
  assert.equal(widgetState.bufferedReviews, undefined);
  assert.equal(widgetState.starSummary.total, 1);
  assert.equal(ext.fields.password.value, '');
  assert.deepEqual(ext.stored, {});
  await ext.fields['logout-button'].click();
  assert.deepEqual(ext.session, {});
  await ext.login('second@example.com');
  const fresh = await ext.send({ type: 'RP_GET_STATE' });
  assert.equal(fresh.starSummary.total, 0);
  assert.equal(fresh.lastResult, null);
  assert.equal(fresh.token, undefined);
  assert.equal((await ext.send({ type: 'RP_ANALYZE_BUFFER', scope }, { tab: {} })).ok, false);
  ext.session.auth.expires_at = 0;
  assert.equal((await ext.send({ type: 'RP_GET_STATE' })).scope, null);
});

test('Google users can pair the extension using a one-time Dashboard pairing code', async () => {
  const ext = extension();
  await ext.init();
  ext.fields['pair-code'].value = 'ABCD-2345';
  await ext.fields['pair-button'].click();
  assert.equal(ext.session.auth.user.email, 'google@gmail.com');
  assert.equal(ext.fields['pair-code'].value, '');
  const state = await ext.send({ type: 'RP_GET_STATE' });
  assert.equal(state.email, 'google@gmail.com');
});

test('Remembered extension login survives a browser restart and is removed on logout', async () => {
  const ext = extension();
  await ext.init();
  ext.fields['remember-device'].checked = true;
  await ext.login();
  assert.equal(JSON.parse(ext.calls.find(c => c.url.endsWith('/login')).options.body).remember_device, true);
  delete ext.session.auth; // Simulate loss of Chrome's session storage on restart.
  assert.equal((await ext.send({ type: 'RP_GET_STATE' })).email, 'shop@example.com');
  await ext.fields['logout-button'].click();
  assert.equal((await ext.send({ type: 'RP_GET_STATE' })).scope, null);
  assert.equal(ext.stored.rememberedAuth, undefined);
  assert.equal(ext.calls.at(-1).url.endsWith('/logout'), true);
});

// Exercise the shipped widget, popup authentication and background worker together.
function productTab(ext, site) {
  const controls = new Map();
  const element = () => ({
    nodeType: 1, style: {}, classList: { toggle() {}, add() {}, remove() {} },
    addEventListener() {}, remove() {}, appendChild() {},
    getBoundingClientRect: () => ({ width: 20, height: 20 }),
  });
  const shadow = { getElementById(id) {
    if (!controls.has(id)) controls.set(id, element());
    return controls.get(id);
  } };
  const root = { ...element(),
    querySelector: () => ({ textContent: String(site.page) }),
    querySelectorAll: () => site.missing ? [] : [{
      ...element(), scrollIntoView() {}, matches: () => site.page === site.end,
      closest: () => null, click() {
        if (site.page === site.blockAt) site.gate = true;
        else site.page++;
      },
    }],
  };
  const document = {
    body: element(), createElement: () => ({ ...element(), attachShadow: () => shadow }),
    getElementById: () => null,
    querySelectorAll: sel => sel.includes('.product-ratings') ? [{ ...element(), querySelectorAll: () => [root] }]
      : sel.includes('filter--active') && site.filter ? [{ ...element(), textContent: site.filter }]
        : (site.gate && sel.includes('iframe') ? [element()] : []),
  };
  const url = 'https://shopee.vn/product/45/67';
  const window = {
    location: { href: url }, getComputedStyle: () => ({}),
    __reviewPulseCommand: { scope: (ext.session.auth || ext.stored.rememberedAuth).scope, action: 'show' },
    __reviewPulseExtract: () => {
      assert.equal(site.gate, false, 'must not read review data during verification');
      return { sourceUrl: url, reviews: site.rows?.(site.page) || [{ author: 'shopper', comment: 'review ' + site.page }] };
    },
  };
  const context = vm.createContext({
    document, window, URL, crypto: require('node:crypto'), setTimeout: setImmediate,
    clearTimeout: clearImmediate, MutationObserver: class { observe() {} disconnect() {} },
    chrome: { runtime: { sendMessage: (msg, cb) => ext.send(msg, { tab: { id: site.tab || 7 }, url }).then(cb) } },
  });
  vm.runInContext(read('page_guard.js'), context);
  vm.runInContext(read('collector_widget.js'), context);
  return { widget: window.__reviewPulseWidget, status: () => controls.get('rp-status').textContent };
}

test('Collect through page 14, pause at verification, restore the widget and analyze exactly once', async () => {
  const ext = extension();
  await ext.init();
  await ext.login();
  const site = { page: 1, end: 14, gate: false, blockAt: 11, filter: '1 Sao (30)' };
  const first = productTab(ext, site);
  await first.widget.autopage('all', true);
  assert.match(first.status(), /xác minh/);
  assert.equal((await ext.send({ type: 'RP_GET_STATE' })).starSummary.total, 11);
  const analyses = () => ext.calls.filter(c => c.url.endsWith('/analyze/extension'));
  assert.equal(analyses().length, 0);
  first.widget.close();
  site.gate = false;
  site.blockAt = null;
  site.page = 1;
  site.tab = 71;
  const restarted = extension(ext.stored);
  await restarted.init();
  await restarted.login('another@example.com');
  assert.equal((await restarted.send({ type: 'RP_GET_STATE' })).starSummary.total, 0);
  await restarted.login();
  assert.equal((await restarted.send({ type: 'RP_GET_STATE' })).starSummary.total, 11);
  const restored = productTab(restarted, site);
  site.filter = '5 Sao (20)';
  await restored.widget.autopage('all', true);
  assert.match(restored.status(), /Bộ lọc đã đổi/);
  assert.equal((await restarted.send({ type: 'RP_GET_STATE' })).starSummary.total, 11);
  site.filter = '1 Sao (31)';
  await restored.widget.autopage('all', true);
  assert.match(restored.status(), /Đã phân tích/);
  const completed = restarted.calls.filter(c => c.url.endsWith('/analyze/extension'));
  assert.equal(completed.length, 1);
  const rows = JSON.parse(completed[0].options.body).reviews;
  assert.deepEqual(rows.map(r => r.comment), Array.from({ length: 14 }, (_, i) => 'review ' + (i + 1)));
  assert.equal((await ext.send({ type: 'RP_GET_STATE' })).starSummary.total, 0);
});

test('A later marketplace ID upgrades an existing review while distinct IDs remain separate', async () => {
  const ext = extension();
  await ext.init();
  await ext.login();
  const row = { author: 'Khách', comment: 'Giao hàng nhanh', rating: 5 };
  const add = review => ext.send({ type: 'RP_ADD_REVIEWS', reviews: [review] });
  assert.equal((await add(row)).total, 1);
  assert.equal((await add({ ...row, review_id: 'A' })).total, 1);
  assert.equal((await add({ ...row, review_id: 'B' })).total, 2);
  assert.equal((await add({ ...row, review_id: 'A', comment: 'Đã sửa đánh giá' })).total, 2);
});

test('Unknown review pager keeps the collection available without sending it', async () => {
  const ext = extension();
  await ext.init();
  await ext.login();
  const tab = productTab(ext, { page: 1, end: 5, missing: true, gate: false });
  await tab.widget.autopage('all', true);
  assert.match(tab.status(), /Chưa xác định/);
  assert.equal((await ext.send({ type: 'RP_GET_STATE' })).starSummary.total, 1);
  assert.equal(ext.calls.some(c => c.url.endsWith('/analyze/extension')), false);
});

test('Quick mode persists the original target and counts unique reviews across overlapping pages', async () => {
  const first = extension();
  await first.init();
  first.fields['remember-device'].checked = true;
  await first.login();
  const row = n => ({ review_id: String(n), comment: 'review ' + n });
  const site = { page: 1, end: 20, gate: false, blockAt: 1, rows: p => [row(p), row(p + 1), row(p + 2)] };
  const tab = productTab(first, site);
  await tab.widget.autopage('quick', true);
  assert.match(tab.status(), /xác minh/);
  tab.widget.close();
  site.gate = false;
  site.blockAt = null;
  site.tab = 55;
  const restart = extension(first.stored);
  await restart.init();
  await productTab(restart, site).widget.autopage('quick', true);
  assert.equal(site.page, 2);
  const analyses = restart.calls.filter(c => c.url.endsWith('/analyze/extension'));
  assert.equal(analyses.length, 1);
  const payload = JSON.parse(analyses[0].options.body);
  assert.equal(payload.collection_mode, 'quick');
  assert.deepEqual(payload.reviews.map(r => r.review_id), ['1', '2', '3', '4']);
  assert.equal(restart.calls.filter(c => c.url.endsWith('/api/quota')).length, 0);
});

test('Popup shows clear button for a 0-review checkpoint from another product and resets cleanly', async () => {
  const ext = extension();
  await ext.init();
  await ext.login();
  const clearClasses = new Map();
  ext.fields['btn-clear-buffer'].classList = {
    add(c) { clearClasses.set(c, true); },
    toggle(c, force) { clearClasses.set(c, Boolean(force)); },
  };
  const resumeClasses = new Map();
  ext.fields['resume-product'].classList = {
    add(c) { resumeClasses.set(c, true); },
    toggle(c, force) { resumeClasses.set(c, Boolean(force)); },
  };

  // Start a collection on product A without any reviews yet
  const started = await ext.send(
    { type: 'RP_START_COLLECTION', jobId: 'job-a', mode: 'all', filter: '', sourceUrl: 'https://shopee.vn/product/1/2' },
    { tab: { id: 10 }, url: 'https://shopee.vn/product/1/2' },
  );
  assert.equal(started.ok, true);

  // Content script from product B cannot clear product A's checkpoint
  const blocked = await ext.send(
    { type: 'RP_CLEAR_BUFFER', sourceUrl: 'https://shopee.vn/product/9/9' },
    { tab: { id: 20 }, url: 'https://shopee.vn/product/9/9' },
  );
  assert.equal(blocked.ok, false);

  // Opening the Popup with 0 reviews + active checkpoint MUST show the Clear button
  await ext.init();
  assert.equal(clearClasses.get('hidden'), false);
  assert.equal(resumeClasses.get('hidden'), false);

  // Clicking Clear in Popup clears the stuck checkpoint and hides resume-product
  await ext.fields['btn-clear-buffer'].click();
  assert.equal(resumeClasses.get('hidden'), true);
  assert.equal(clearClasses.get('hidden'), true);
  assert.equal((await ext.send({ type: 'RP_GET_STATE' })).resume, null);
});

test('Marketplace rating and total count flow from collected buffer to analysis API', async () => {
  const ext = extension();
  await ext.init();
  await ext.login();
  const added = await ext.send(
    {
      type: 'RP_ADD_REVIEWS',
      productTitle: 'Thảm tập yoga JUSTFIT',
      sourceUrl: 'https://shopee.vn/product/10/20',
      marketplaceRating: 4.9,
      marketplaceRatingCount: '19,9k',
      reviews: [{ rating: 1, comment: 'Đóng gói rách vỏ hộp' }],
    },
    { tab: { id: 30 }, url: 'https://shopee.vn/product/10/20' },
  );
  assert.equal(added.ok, true);
  const res = await ext.send({ type: 'RP_ANALYZE_BUFFER' });
  assert.equal(res.ok, true);
  const apiCall = ext.calls.find((c) => c.url.endsWith('/api/analyze/extension'));
  const payload = JSON.parse(apiCall.options.body);
  assert.equal(payload.marketplace_rating, 4.9);
  assert.equal(payload.marketplace_rating_count, '19,9k');
});

test('Extractor drops glued Shopee star-only stubs and preserves block-spaced comments + dates', () => {
  const makeText = (value) => ({ nodeType: 3, nodeValue: value, textContent: value, childNodes: [] });
  const makeEl = (tag, children = [], attrs = {}) => {
    const node = {
      nodeType: 1,
      tagName: tag.toUpperCase(),
      childNodes: children,
      attrs: { ...attrs },
      removed: false,
      get textContent() {
        return this.childNodes.map((c) => c.textContent).join('');
      },
      get innerText() {
        return this.childNodes.map((c) => c.textContent).join('\n');
      },
      getAttribute(name) { return this.attrs[name] ?? null; },
      querySelector() { return null; },
      querySelectorAll() { return []; },
      closest(sel) { return sel.includes('data-cmtid') && this.attrs['data-cmtid'] ? this : null; },
      contains(other) { return other === this || this.childNodes.some((c) => c.contains?.(other)); },
      getBoundingClientRect: () => ({ width: 300, height: 100 }),
      remove() { this.removed = true; },
      cloneNode() {
        const cloneChildren = this.childNodes.map((c) => (c.cloneNode ? c.cloneNode(true) : { ...c }));
        return makeEl(tag, cloneChildren, this.attrs);
      },
    };
    return node;
  };

  // Card 1: glued star-only review (username + date with zero buyer text)
  const stubCard = makeEl('div', [
    makeEl('a', [makeText('nancy1293')]),
    makeEl('div', [makeText('2025-07-18 11:20')]),
  ], { 'data-cmtid': 'stub-1', 'data-rating': '5' });

  // Card 2: single glued text node star-only review
  const gluedStubCard = makeEl('div', [
    makeText('phuongduc20012026-07-21'),
  ], { 'data-cmtid': 'stub-2', 'data-rating': '5' });

  // Card 3: real Shopee review with hashed classes, glued username+date, variant line & multiple blocks
  const realCard = makeEl('div', [
    makeEl('div', [makeText('onnhdng2362025-07-09 09:33 | Phân loại hàng: Xanh 20mm')]),
    makeEl('div', [makeText('Đúng với mô tả: sai loại')]),
    makeEl('div', [makeText('Hôi và chất lượng rất tệ, shop giao sai mẫu')]),
  ], { 'data-cmtid': 'real-1', 'data-rating': '1' });

  const document = {
    title: 'Thảm Tập Yoga 20mm',
    getElementById: () => null,
    querySelector: () => null,
    querySelectorAll: (sel) => (sel === '[data-cmtid]' ? [stubCard, gluedStubCard, realCard] : []),
  };
  const window = {
    location: { href: 'https://shopee.vn/product/123/456' },
    getComputedStyle: () => ({ display: 'block', visibility: 'visible', opacity: '1' }),
    getSelection: () => ({ toString: () => '' }),
  };
  const ctx = vm.createContext({ document, window, URL });
  ctx.globalThis = ctx;
  vm.runInContext(read('page_guard.js'), ctx);
  const extracted = vm.runInContext(read('extractor.js'), ctx);

  assert.equal(extracted.reviews.length, 1);
  assert.equal(extracted.reviews[0].review_id, 'real-1');
  assert.equal(extracted.reviews[0].rating, 1);
  assert.equal(extracted.reviews[0].created_at, '2025-07-09');
  assert.equal(extracted.reviews[0].variant, 'Xanh 20mm');
  assert.equal(
    extracted.reviews[0].comment,
    'Đúng với mô tả: sai loại. Hôi và chất lượng rất tệ, shop giao sai mẫu',
  );
});
