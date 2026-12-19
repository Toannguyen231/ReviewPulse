(() => {
  const HOST_ID = 'reviewpulse-floating-host';
  const cmd = window.__reviewPulseCommand;
  delete window.__reviewPulseCommand;
  const scope = cmd?.scope;

  function sendBg(payload) {
    return new Promise((resolve) => {
      try {
        chrome.runtime.sendMessage({ ...payload, scope }, (resp) => {
          if (chrome.runtime.lastError) {
            resolve({ ok: false, error: chrome.runtime.lastError.message });
            return;
          }
          resolve(resp || { ok: false, error: 'Không nhận được phản hồi từ extension.' });
        });
      } catch (err) {
        resolve({ ok: false, error: (err && err.message) || 'Lỗi gửi tin nhắn nội bộ.' });
      }
    });
  }

  function isVisibleElement(el) {
    if (!el || el.nodeType !== 1) return false;
    const style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') {
      return false;
    }
    const rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  }

  function hasBlockingGate() {
    if (/\/buyer\/login|\/account\/signin/i.test(window.location.href)) {
      return true;
    }
    const dialogs = document.querySelectorAll('[role="dialog"], .shopee-popup, .captcha-container, [class*="verify-modal"]');
    for (const d of dialogs) {
      if (!isVisibleElement(d)) continue;
      const txt = (d.textContent || '').toLowerCase();
      if (
        /(xác minh|captcha|đăng nhập để tiếp tục|kéo mảnh ghép|chọn tất cả hình)/.test(txt)
      ) {
        return true;
      }
    }
    return false;
  }

  function getReviewSignature(reviews) {
    if (!reviews || reviews.length === 0) return '';
    const first = (reviews[0].comment || '').slice(0, 60);
    const last = (reviews[reviews.length - 1].comment || '').slice(0, 60);
    return `${reviews.length}|${first}|${last}`;
  }

  function findNextPageButton() {
    const selectors = [
      '.product-ratings button.shopee-icon-button--right:not([disabled])',
      '.shopee-page-controller button.shopee-icon-button--right:not([disabled])',
      '.pager button.active + button:not([disabled])',
      '.shopee-page-controller .shopee-button-solid--primary + button:not(.shopee-icon-button--right):not([disabled])',
      '[aria-label*="Next" i]:not([disabled])',
      '[aria-label*="Trang sau" i]:not([disabled])',
      '[aria-label*="Trang tiếp" i]:not([disabled])',
      '[class*="pagination"] [class*="next"]:not([disabled]):not([aria-disabled="true"]):not([class*="disabled"])',
    ];
    for (const sel of selectors) {
      const nodes = document.querySelectorAll(sel);
      for (const node of nodes) {
        if (isVisibleElement(node)) {
          return node;
        }
      }
    }
    return null;
  }

  function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  function createWidget() {
    const existing = document.getElementById(HOST_ID);
    if (existing) existing.remove();

    const host = document.createElement('div');
    host.id = HOST_ID;
    host.style.position = 'fixed';
    host.style.right = '18px';
    host.style.bottom = '18px';
    host.style.zIndex = '2147483647';
    document.body.appendChild(host);

    const shadow = host.attachShadow({ mode: 'open' });
    shadow.innerHTML = `
      <style>
        :host {
          all: initial;
          font-family: 'Fira Sans', 'Segoe UI', system-ui, -apple-system, sans-serif;
        }
        .card {
          width: 332px;
          background: #ffffff;
          border: 1px solid #bfdbfe;
          border-radius: 12px;
          box-shadow: 0 12px 30px rgba(15, 23, 42, 0.16);
          overflow: hidden;
          color: #0f172a;
          font-size: 12.5px;
          line-height: 1.4;
        }
        .pill {
          display: none;
          align-items: center;
          gap: 8px;
          background: #1e40af;
          color: #fff;
          border: none;
          border-radius: 999px;
          padding: 9px 14px;
          font-family: inherit;
          font-size: 12.5px;
          font-weight: 600;
          box-shadow: 0 8px 20px rgba(30, 64, 175, 0.35);
          cursor: pointer;
        }
        .header {
          display: flex;
          align-items: center;
          justify-content: space-between;
          background: #1e40af;
          color: #ffffff;
          padding: 9px 12px;
        }
        .title-wrap {
          display: flex;
          align-items: center;
          gap: 7px;
          font-weight: 700;
          font-size: 13px;
        }
        .hdr-actions {
          display: flex;
          align-items: center;
          gap: 4px;
        }
        .hdr-btn {
          width: 24px;
          height: 24px;
          border-radius: 6px;
          border: none;
          background: rgba(255, 255, 255, 0.15);
          color: #fff;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          cursor: pointer;
          padding: 0;
        }
        .hdr-btn:hover {
          background: rgba(255, 255, 255, 0.28);
        }
        .body {
          padding: 10px 12px 12px;
          display: flex;
          flex-direction: column;
          gap: 9px;
        }
        .toggle-row {
          display: flex;
          align-items: center;
          justify-content: space-between;
          background: #f8fafc;
          border: 1px solid #dbeafe;
          border-radius: 8px;
          padding: 6px 9px;
          font-size: 11.5px;
          font-weight: 600;
        }
        .toggle-label {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          color: #1e3a8a;
        }
        .dot {
          width: 8px;
          height: 8px;
          border-radius: 999px;
          background: #15803d;
        }
        .dot.off {
          background: #94a3b8;
        }
        .switch-btn {
          border: 1px solid #cbd5e1;
          background: #ffffff;
          color: #0f172a;
          font-family: inherit;
          font-size: 11px;
          font-weight: 600;
          padding: 3px 8px;
          border-radius: 6px;
          cursor: pointer;
        }
        .counts-grid {
          display: grid;
          grid-template-columns: repeat(4, 1fr);
          gap: 5px;
        }
        .cnt-box {
          background: #f8fafc;
          border: 1px solid #e2e8f0;
          border-radius: 7px;
          padding: 5px 4px;
          text-align: center;
        }
        .cnt-num {
          display: block;
          font-family: 'Fira Code', ui-monospace, monospace;
          font-variant-numeric: tabular-nums;
          font-size: 15px;
          font-weight: 700;
          color: #1e3a8a;
        }
        .cnt-num.low { color: #dc2626; }
        .cnt-num.mid { color: #475569; }
        .cnt-num.high { color: #15803d; }
        .cnt-lbl {
          display: block;
          font-size: 10px;
          color: #475569;
        }
        .autopage-row {
          display: flex;
          gap: 6px;
          align-items: center;
        }
        .select {
          flex: 1;
          padding: 6px 8px;
          border-radius: 7px;
          border: 1px solid #dbeafe;
          background: #f8fafc;
          color: #0f172a;
          font-family: inherit;
          font-size: 11.5px;
          font-weight: 500;
        }
        .btn {
          border: 1px solid transparent;
          border-radius: 8px;
          padding: 7px 10px;
          font-family: inherit;
          font-size: 12px;
          font-weight: 600;
          cursor: pointer;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 5px;
          transition: background 150ms ease, opacity 150ms ease;
        }
        .btn:disabled { opacity: 0.6; cursor: not-allowed; }
        .btn-auto {
          background: #eff6ff;
          border-color: #93c5fd;
          color: #1e3a8a;
          white-space: nowrap;
        }
        .btn-auto:hover:not(:disabled) { background: #dbeafe; }
        .btn-stop {
          background: #fef2f2;
          border-color: #fca5a5;
          color: #991b1b;
          white-space: nowrap;
        }
        .status {
          font-size: 11.5px;
          color: #334155;
          background: #f1f5f9;
          border-radius: 6px;
          padding: 6px 8px;
          min-height: 28px;
        }
        .status.ok { background: #f0fdf4; color: #166534; }
        .status.err { background: #fef2f2; color: #991b1b; }
        .footer-actions {
          display: flex;
          gap: 6px;
        }
        .btn-analyze {
          flex: 1;
          background: #d97706;
          color: #ffffff;
        }
        .btn-analyze:hover:not(:disabled) { background: #b45309; }
        .btn-clear {
          background: #fff;
          border-color: #fecaca;
          color: #991b1b;
        }
        .btn-clear:hover:not(:disabled) { background: #fef2f2; }
        .hint {
          font-size: 10.5px;
          color: #64748b;
          text-align: center;
        }
        .hidden { display: none !important; }
      </style>

      <button type="button" id="rp-pill" class="pill" title="Mở thanh hút đánh giá ReviewPulse VN">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
          <path d="M3 3v18h18"/><path d="M18 17V9"/><path d="M13 17V5"/><path d="M8 17v-3"/>
        </svg>
        <span id="rp-pill-text">ReviewPulse (0)</span>
      </button>

      <div id="rp-card" class="card" role="region" aria-label="Thanh hút đánh giá ReviewPulse VN">
        <div class="header">
          <div class="title-wrap">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
              <path d="M3 3v18h18"/><path d="M18 17V9"/><path d="M13 17V5"/><path d="M8 17v-3"/>
            </svg>
            <span>ReviewPulse Live</span>
          </div>
          <div class="hdr-actions">
            <button type="button" id="rp-min" class="hdr-btn" title="Thu gọn" aria-label="Thu gọn">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="5" y1="12" x2="19" y2="12"/></svg>
            </button>
            <button type="button" id="rp-close" class="hdr-btn" title="Đóng thanh hút" aria-label="Đóng">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
            </button>
          </div>
        </div>

        <div class="body">
          <div class="toggle-row">
            <span class="toggle-label">
              <span id="rp-dot" class="dot"></span>
              <span id="rp-live-text">Tự động hút: ĐANG BẬT</span>
            </span>
            <button type="button" id="rp-toggle-live" class="switch-btn">Tạm dừng</button>
          </div>

          <div class="counts-grid">
            <div class="cnt-box">
              <span id="rp-total" class="cnt-num">0</span>
              <span class="cnt-lbl">Tổng gom</span>
            </div>
            <div class="cnt-box">
              <span id="rp-low" class="cnt-num low">0</span>
              <span class="cnt-lbl">1-2 sao</span>
            </div>
            <div class="cnt-box">
              <span id="rp-mid" class="cnt-num mid">0</span>
              <span class="cnt-lbl">3 sao</span>
            </div>
            <div class="cnt-box">
              <span id="rp-high" class="cnt-num high">0</span>
              <span class="cnt-lbl">4-5 sao</span>
            </div>
          </div>

          <div class="autopage-row">
            <select id="rp-pages" class="select" aria-label="Số trang tự lật">
              <option value="3">Tự lật 3 trang</option>
              <option value="5" selected>Tự lật 5 trang</option>
              <option value="8">Tự lật 8 trang</option>
              <option value="10">Tự lật 10 trang</option>
            </select>
            <button type="button" id="rp-autopage" class="btn btn-auto">Tự lật trang</button>
            <button type="button" id="rp-stop" class="btn btn-stop hidden">Dừng</button>
          </div>

          <div id="rp-status" class="status">Sẵn sàng. Hãy bấm lọc 1 Sao / 2 Sao / 3 Sao trên trang để tự hút.</div>

          <div class="footer-actions">
            <button type="button" id="rp-analyze" class="btn btn-analyze">Phân tích ngay (0)</button>
            <button type="button" id="rp-clear" class="btn btn-clear">Xóa</button>
          </div>

          <div class="hint">Gợi ý: Gom 1-2 sao + 3 sao + 5 sao để AI phân tích chuẩn nhất.</div>
        </div>
      </div>
    `;

    const $ = (id) => shadow.getElementById(id);

    let liveEnabled = true;
    let isPaging = false;
    let stopRequested = false;
    let captureTimer = null;
    let isCapturing = false;
    let observer = null;

    function setStatus(msg, kind = '') {
      const el = $('rp-status');
      el.textContent = msg;
      el.className = 'status' + (kind ? ` ${kind}` : '');
    }

    function updateCounters(summary) {
      const s = summary || { total: 0, low: 0, mid: 0, high: 0 };
      $('rp-total').textContent = String(s.total);
      $('rp-low').textContent = String(s.low);
      $('rp-mid').textContent = String(s.mid);
      $('rp-high').textContent = String(s.high);
      $('rp-analyze').textContent = `Phân tích ngay (${s.total})`;
      $('rp-pill-text').textContent = `ReviewPulse (${s.total})`;
    }

    function updateLiveUI() {
      $('rp-dot').classList.toggle('off', !liveEnabled);
      $('rp-live-text').textContent = liveEnabled ? 'Tự động hút: ĐANG BẬT' : 'Tự động hút: TẠM DỪNG';
      $('rp-toggle-live').textContent = liveEnabled ? 'Tạm dừng' : 'Bật lại';
    }

    async function captureCurrent(sourceLabel = '') {
      if (isCapturing || typeof window.__reviewPulseExtract !== 'function') return null;
      isCapturing = true;
      try {
        const extracted = window.__reviewPulseExtract({ ignoreSelection: true });
        if (!extracted || !extracted.reviews || extracted.reviews.length === 0) {
          return { added: 0, total: 0, reviews: [] };
        }
        const resp = await sendBg({
          type: 'RP_ADD_REVIEWS',
          productTitle: extracted.productTitle,
          sourceUrl: extracted.sourceUrl,
          reviews: extracted.reviews,
        });
        if (resp && resp.ok) {
          updateCounters(resp.starSummary);
          if (resp.added > 0) {
            setStatus(
              `+${resp.added} review mới${sourceLabel ? ` (${sourceLabel})` : ''}. Tổng giỏ: ${resp.total}.`,
              'ok',
            );
          }
          return { added: resp.added, total: resp.total, reviews: extracted.reviews };
        }
        if (resp && resp.error) {
          setStatus(resp.error, 'err');
        }
        return null;
      } finally {
        isCapturing = false;
      }
    }

    async function syncState() {
      const resp = await sendBg({ type: 'RP_GET_STATE' });
      if (resp && resp.ok) {
        updateCounters(resp.starSummary);
      }
    }

    async function handleAnalyze() {
      $('rp-analyze').disabled = true;
      setStatus('Đang gửi dữ liệu sang backend ReviewPulse VN...', '');
      try {
        await captureCurrent();
        const resp = await sendBg({ type: 'RP_ANALYZE_BUFFER', autoOpen: true });
        if (!resp || !resp.ok) {
          setStatus((resp && resp.error) || 'Không thể phân tích dữ liệu.', 'err');
          return;
        }
        updateCounters(resp.starSummary);
        setStatus(
          `Đã phân tích ${resp.result.kpis.total_reviews} review (lọc ${resp.result.kpis.spam_filtered_count} rác). Đang mở Dashboard!`,
          'ok',
        );
      } finally {
        $('rp-analyze').disabled = false;
      }
    }

    async function runAutoPagination(maxPages = 5, analyzeAfter = false) {
      if (isPaging) return;
      isPaging = true;
      stopRequested = false;
      $('rp-autopage').classList.add('hidden');
      $('rp-stop').classList.remove('hidden');

      let pagesDone = 0;
      let totalAddedThisRun = 0;

      try {
        for (let step = 1; step <= maxPages; step += 1) {
          if (stopRequested) {
            setStatus(`Đã dừng theo yêu cầu tại trang ${step - 1}.`, '');
            break;
          }
          if (hasBlockingGate()) {
            setStatus('Phát hiện màn hình đăng nhập hoặc xác minh. Đã dừng tự động, giữ nguyên dữ liệu đã gom.', 'err');
            break;
          }

          setStatus(`Đang gom trang ${step}/${maxPages}...`, '');
          const cap = await captureCurrent(`trang ${step}`);
          pagesDone = step;
          if (cap && cap.added > 0) totalAddedThisRun += cap.added;

          if (step === maxPages || stopRequested) break;

          const nextBtn = findNextPageButton();
          if (!nextBtn) {
            setStatus(
              `Đã gom hết trang cuối (quét ${pagesDone} trang, +${totalAddedThisRun} review mới).`,
              'ok',
            );
            break;
          }

          const prevSig = getReviewSignature(cap ? cap.reviews : []);
          nextBtn.scrollIntoView({ behavior: 'smooth', block: 'center' });
          await sleep(220);
          nextBtn.click();

          setStatus(`Đang chờ trang ${step + 1}/${maxPages} tải xong...`, '');
          let changed = false;
          const startedAt = Date.now();
          while (Date.now() - startedAt < 3800) {
            if (stopRequested || hasBlockingGate()) break;
            await sleep(350);
            const probe =
              typeof window.__reviewPulseExtract === 'function'
                ? window.__reviewPulseExtract({ ignoreSelection: true })
                : null;
            const curSig = getReviewSignature(probe ? probe.reviews : []);
            if (curSig && curSig !== prevSig) {
              changed = true;
              break;
            }
          }

          if (!changed) {
            if (hasBlockingGate()) {
              setStatus('Phát hiện yêu cầu đăng nhập/xác minh. Đã dừng tự động.', 'err');
            } else {
              setStatus(
                `Trang không đổi sau khi chuyển (đã gom ${pagesDone} trang, +${totalAddedThisRun} review mới).`,
                'ok',
              );
            }
            break;
          }
          await sleep(700);
        }

        if (!stopRequested) {
          const st = await sendBg({ type: 'RP_GET_STATE' });
          const grandTotal = (st && st.starSummary && st.starSummary.total) || 0;
          setStatus(
            `Hoàn tất lật ${pagesDone} trang (+${totalAddedThisRun} mới). Tổng giỏ: ${grandTotal} review.`,
            'ok',
          );
          if (analyzeAfter && grandTotal > 0) {
            await handleAnalyze();
          }
        }
      } finally {
        isPaging = false;
        stopRequested = false;
        $('rp-autopage').classList.remove('hidden');
        $('rp-stop').classList.add('hidden');
      }
    }

    function scheduleAutoCapture() {
      if (!liveEnabled || isPaging) return;
      if (captureTimer) clearTimeout(captureTimer);
      captureTimer = setTimeout(() => {
        captureCurrent('tự động');
      }, 450);
    }

    observer = new MutationObserver((mutations) => {
      if (!liveEnabled || isPaging) return;
      const relevant = mutations.some(
        (m) => m.target !== host && !host.contains(m.target),
      );
      if (relevant) scheduleAutoCapture();
    });
    observer.observe(document.body, { childList: true, subtree: true });

    $('rp-toggle-live').addEventListener('click', () => {
      liveEnabled = !liveEnabled;
      updateLiveUI();
      if (liveEnabled) {
        captureCurrent('bật lại');
      } else {
        setStatus('Đã tạm dừng tự động hút.', '');
      }
    });

    $('rp-min').addEventListener('click', () => {
      $('rp-card').classList.add('hidden');
      $('rp-pill').style.display = 'inline-flex';
    });

    $('rp-pill').addEventListener('click', () => {
      $('rp-pill').style.display = 'none';
      $('rp-card').classList.remove('hidden');
    });

    function closeWidget() {
      stopRequested = true;
      if (observer) observer.disconnect();
      if (captureTimer) clearTimeout(captureTimer);
      host.remove();
      delete window.__reviewPulseWidget;
    }
    $('rp-close').addEventListener('click', closeWidget);

    $('rp-autopage').addEventListener('click', () => {
      const n = parseInt($('rp-pages').value, 10) || 5;
      runAutoPagination(n, false);
    });

    $('rp-stop').addEventListener('click', () => {
      stopRequested = true;
      setStatus('Đang dừng lật trang...', '');
    });

    $('rp-analyze').addEventListener('click', handleAnalyze);

    $('rp-clear').addEventListener('click', async () => {
      const resp = await sendBg({ type: 'RP_CLEAR_BUFFER' });
      if (resp && resp.ok) {
        updateCounters(resp.starSummary);
        setStatus('Đã xóa giỏ gom tạm.', '');
      }
    });

    const api = {
      scope,
      close: closeWidget,
      show() {
        $('rp-pill').style.display = 'none';
        $('rp-card').classList.remove('hidden');
        syncState();
        captureCurrent('hiện tại');
      },
      autopage(maxPages, analyzeAfter) {
        $('rp-pill').style.display = 'none';
        $('rp-card').classList.remove('hidden');
        $('rp-pages').value = String(maxPages || 5);
        runAutoPagination(maxPages || 5, Boolean(analyzeAfter));
      },
    };

    window.__reviewPulseWidget = api;
    syncState().then(() => captureCurrent('trang hiện tại'));
    return api;
  }

  if (window.__reviewPulseWidget?.scope !== scope) window.__reviewPulseWidget?.close();
  const widget = window.__reviewPulseWidget || createWidget();

  if (cmd && cmd.action === 'autopage') {
    widget.autopage(cmd.maxPages || 5, Boolean(cmd.analyzeAfter));
  } else {
    widget.show();
  }
})();
