// Run with node --test tests/extension.test.cjs. No installed browser or network needed.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const manifest = require('../chrome-extension/manifest.json');
const read = (file) => fs.readFileSync(path.join(__dirname, '../chrome-extension', file), 'utf8');

function extension() {
  const stored = {};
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
    return { ok: true, json: async () => ({ session_id: 'demo+1', ai_configured: false }) };
  };
  const worker = vm.createContext({ chrome, URL, fetch });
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
      listener({ scope: session.auth?.scope, ...msg }, sender, resolve)),
    save: (backend, dashboard) => {
      fields['backend-url'].value = backend;
      fields['dashboard-url'].value = dashboard;
      return fields['settings-panel'].submit({ preventDefault() {} });
    },
  };
}

test('Popup defaults and blank fields use local services', async () => {
  const ext = extension();
  await ext.init();
  assert.equal(ext.fields['backend-url'].value, 'http://127.0.0.1:8000');
  assert.equal(ext.fields['dashboard-url'].value, 'http://localhost:5173');
  await ext.save('', '');
  assert.equal(ext.stored.backendUrl, 'http://127.0.0.1:8000');
  assert.equal(ext.stored.dashboardUrl, 'http://localhost:5173');
  assert.equal(ext.calls[0].url, 'http://127.0.0.1:8000/api/health');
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
