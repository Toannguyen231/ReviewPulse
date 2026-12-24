(() => {
  if (!globalThis.reviewPulseProductPage?.(window.location.href)) {
    throw new Error('Chỉ bật thanh gom trên trang chi tiết sản phẩm được hỗ trợ.');
  }
  const HOST_ID = 'reviewpulse-floating-host';
  const cmd = window.__reviewPulseCommand;
  delete window.__reviewPulseCommand;
  const scope = cmd?.scope;
  const product = reviewPulseProductKey(window.location.href);
  let checkpoint = null;

  function sendBg(payload) {
    if (reviewPulseProductKey(window.location.href) !== product) {
      return Promise.resolve({ ok: false, error: 'Đã rời trang sản phẩm. Hãy mở lại tiện ích trên sản phẩm cần phân tích.' });
    }
    return new Promise((resolve) => {
      try {
        chrome.runtime.sendMessage({ sourceUrl: window.location.href, jobId: checkpoint?.id, ...payload, scope }, (resp) => {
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

  const isVisibleElement = globalThis.reviewPulseVisible;
  function hasBlockingGate() {
    return reviewPulseProductKey(window.location.href) !== product || reviewPulseVerificationVisible();
  }

  function currentFilter() {
    const nodes = document.querySelectorAll('.product-rating-overview__filter--active, [data-rp-review-filter][aria-pressed="true"], .mod-reviews [role="tab"][aria-selected="true"]');
    return [...nodes].filter(isVisibleElement).map(el => el.textContent.replace(/\s*\([^)]*\)/g, '').trim()).sort().join(' / ').slice(0, 500);
  }

  function getReviewSignature(reviews) {
    if (!reviews || reviews.length === 0) return '';
    return JSON.stringify(reviews.map(r => r.review_id || [r.author, r.comment, r.rating]));
  }

  function reviewPager() {
    const containers = document.querySelectorAll('.product-ratings, .mod-reviews, [data-rp-reviews], [data-e2e="product-review"], [class*="review-list" i], #module_product_review, [class*="customer-reviews" i]');
    for (const root of containers) {
      if (!isVisibleElement(root)) continue;
      const pager = [...root.querySelectorAll('.shopee-page-controller, .pager, [class*="pagination" i], [data-rp-pager], nav[aria-label*="trang" i]')].find(isVisibleElement);
      if (!pager) continue;
      const next = [...pager.querySelectorAll('button.shopee-icon-button--right, [aria-label*="next" i], [aria-label*="trang sau" i], [aria-label*="trang tiếp" i], button.next, a.next, [class*="pagination-next" i]')].find(isVisibleElement);
      const active = pager.querySelector('[aria-current="page"], .shopee-button-solid--primary, .next-current, .active');
      const page = Number(active?.textContent?.trim()) || null;
      if (next) {
        const last = next.matches(':disabled, [disabled], [aria-disabled="true"], [class*="disabled" i]') ||
          Boolean(next.closest('[aria-disabled="true"], li.disabled'));
        return { next, last, page, root };
      }
      if (page) return { page, next: null, last: false, root };
    }
    return { page: null, next: null, last: false };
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
        .star-warn {
          font-size: 11px;
          line-height: 1.4;
          color: #92400e;
          background: #fffbeb;
          border: 1px solid #fcd34d;
          border-radius: 7px;
          padding: 6px 8px;
        }
        .empty-fallback {
          font-size: 11px;
          line-height: 1.45;
          color: #1e3a8a;
          background: #eff6ff;
          border: 1px solid #93c5fd;
          border-radius: 7px;
          padding: 7px 8px;
          display: flex;
          flex-direction: column;
          gap: 6px;
        }
        .btn-sel {
          background: #ffffff;
          border-color: #93c5fd;
          color: #1e3a8a;
          padding: 5px 8px;
          font-size: 11.5px;
        }
        .btn-sel:hover:not(:disabled) { background: #dbeafe; }
        .photo-pill {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 6px;
          font-size: 11px;
          font-weight: 600;
          color: #1e3a8a;
          background: #eff6ff;
          border: 1px solid #bfdbfe;
          border-radius: 7px;
          padding: 5px 8px;
        }
        .photo-num {
          font-family: 'Fira Code', ui-monospace, monospace;
          font-variant-numeric: tabular-nums;
          font-weight: 700;
          color: #b45309;
        }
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

          <div id="rp-photo-pill" class="photo-pill hidden">
            <span>Ảnh đánh giá gom tự động</span>
            <span id="rp-photo-text" class="photo-num">0 ảnh</span>
          </div>

          <div class="autopage-row">
            <select id="rp-pages" class="select" aria-label="Số trang tự lật">
              <option value="quick" selected>Phân tích nhanh</option>
              <option value="all">Gom toàn bộ</option>
              <optgroup label="Số trang cố định">
                <option value="3">3 trang</option>
                <option value="5">5 trang</option>
                <option value="8">8 trang</option>
                <option value="10">10 trang</option>
              </optgroup>
            </select>
            <button type="button" id="rp-autopage" class="btn btn-auto">Tự lật trang</button>
            <button type="button" id="rp-stop" class="btn btn-stop hidden">Dừng</button>
          </div>

          <div id="rp-status" class="status">Sẵn sàng. Hãy bấm lọc 1 Sao / 2 Sao / 3 Sao trên trang để tự gom.</div>

          <div id="rp-star-hint" class="star-warn hidden" role="note">
            Mới chỉ gom được đánh giá 4–5 sao. Hãy bấm sang tab <strong>1 Sao / 2 Sao / 3 Sao</strong> trên trang để AI soi đủ lỗi sản phẩm.
          </div>

          <div id="rp-empty-fallback" class="empty-fallback hidden" role="note">
            <span>
              <strong>Chưa thấy bình luận (0 review):</strong> (1) Cuộn xuống mục <strong>Đánh giá</strong> để sàn tải bình luận; hoặc (2) <strong>Bôi đen danh sách bình luận</strong> rồi bấm nút dưới (dự phòng khi sàn đổi giao diện).
            </span>
            <button type="button" id="rp-capture-sel" class="btn btn-sel">Gom vùng đang bôi đen</button>
          </div>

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
    let closed = false;
    let analyzing = false;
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
      const s = summary || { total: 0, low: 0, mid: 0, high: 0, imageCount: 0, lowImageCount: 0 };
      $('rp-total').textContent = String(s.total);
      $('rp-low').textContent = String(s.low);
      $('rp-mid').textContent = String(s.mid);
      $('rp-high').textContent = String(s.high);
      $('rp-analyze').textContent = `Phân tích ngay (${s.total})`;
      $('rp-pill-text').textContent = `ReviewPulse (${s.total})`;
      const onlyHighStars = s.total > 0 && s.low === 0 && s.mid === 0;
      $('rp-star-hint').classList.toggle('hidden', !onlyHighStars);
      if (s.total > 0) {
        $('rp-empty-fallback').classList.add('hidden');
      }
      const totalImgs = Number(s.imageCount || 0);
      const lowImgs = Number(s.lowImageCount || 0);
      const photoPill = $('rp-photo-pill');
      photoPill.classList.toggle('hidden', totalImgs === 0);
      if (totalImgs > 0) {
        $('rp-photo-text').textContent =
          lowImgs > 0 ? `${totalImgs} ảnh (${lowImgs} ảnh 1–2★)` : `${totalImgs} ảnh`;
      }
    }

    function updateLiveUI() {
      $('rp-dot').classList.toggle('off', !liveEnabled);
      $('rp-live-text').textContent = liveEnabled ? 'Tự động hút: ĐANG BẬT' : 'Tự động hút: TẠM DỪNG';
      $('rp-toggle-live').textContent = liveEnabled ? 'Tạm dừng' : 'Bật lại';
    }

    async function captureCurrent(sourceLabel = '', extractedPage = null, cursor = null, allowSelection = false) {
      if (hasBlockingGate() || isCapturing || typeof window.__reviewPulseExtract !== 'function') return null;
      isCapturing = true;
      try {
        const extracted = extractedPage || window.__reviewPulseExtract({ ignoreSelection: !allowSelection });
        if (!extracted || !extracted.reviews || extracted.reviews.length === 0) {
          if (Number($('rp-total').textContent || 0) === 0) {
            $('rp-empty-fallback').classList.remove('hidden');
            if (allowSelection) {
              setStatus(
                'Chưa có bình luận nào được bôi đen (hoặc quá ngắn). Hãy cuộn xuống mục Đánh giá hoặc dùng chuột quét chọn danh sách bình luận rồi bấm lại.',
                'err',
              );
            } else {
              setStatus(
                'Chưa thấy đánh giá (0 review). Hãy cuộn xuống mục Đánh giá, hoặc bôi đen bình luận rồi bấm "Gom vùng đang bôi đen".',
                '',
              );
            }
          }
          return { added: 0, total: 0, reviews: [] };
        }
        const resp = await sendBg({
          type: 'RP_ADD_REVIEWS',
          productTitle: extracted.productTitle,
          sourceUrl: extracted.sourceUrl,
          marketplaceRating: extracted.marketplaceRating,
          marketplaceRatingCount: extracted.marketplaceRatingCount,
          reviews: extracted.reviews,
          cursor,
        });
        if (resp && resp.ok) {
          checkpoint = resp.checkpoint || null;
          updateCounters(resp.starSummary);
          if (resp.added > 0) {
            const modeTag = extracted.extractionMode === 'selection' ? 'bôi đen dự phòng' : sourceLabel;
            setStatus(
              `+${resp.added} review mới${modeTag ? ` (${modeTag})` : ''}. Tổng giỏ: ${resp.total}.`,
              'ok',
            );
          } else if (allowSelection) {
            setStatus(`Các bình luận đang bôi đen đã có trong giỏ (tổng ${resp.total} review).`, 'ok');
          }
          return { added: resp.added, total: resp.total, reviews: extracted.reviews };
        }
        if (resp && resp.error) {
          throw new Error(resp.error);
        }
        return null;
      } finally {
        isCapturing = false;
      }
    }

    function showResume() {
      $('rp-autopage').textContent = checkpoint ? 'Tiếp tục' : 'Tự lật trang';
      $('rp-pages').disabled = Boolean(checkpoint);
      if (checkpoint) $('rp-pages').value = checkpoint.mode || 'all';
    }

    const ready = sendBg({ type: 'RP_GET_STATE' }).then(resp => {
      if (!resp.ok) throw new Error(resp.error);
      checkpoint = resp.checkpoint;
      updateCounters(resp.starSummary);
      showResume();
      if (checkpoint) {
        liveEnabled = false;
        updateLiveUI();
        setStatus(`Đã lưu ${resp.starSummary.total} đánh giá qua ${checkpoint.pages} trang. Mở lại trang đánh giá ${checkpoint.page || 'đang dừng'} rồi bấm Tiếp tục.`);
      }
    });

    async function resumeCollection() {
      const response = await sendBg({ type: 'RP_RESUME_COLLECTION', filter: currentFilter() });
      if (!response.ok) throw new Error(response.error);
      checkpoint = response.checkpoint;
    }

    async function handleAnalyze(fromRun = false) {
      if (closed || analyzing || (isPaging && !fromRun) || hasBlockingGate()) return;
      analyzing = true;
      $('rp-analyze').disabled = true;
      try {
        if (!fromRun && checkpoint) await resumeCollection();
        if (!fromRun && !checkpoint) await captureCurrent('thủ công', null, null, true);
        if (hasBlockingGate() || closed || stopRequested) throw new Error('Đã dừng. Giỏ đánh giá vẫn được giữ.');
        if (Number($('rp-total').textContent || 0) === 0) {
          $('rp-empty-fallback').classList.remove('hidden');
          throw new Error(
            'Giỏ đánh giá đang trống (0 review). Hãy cuộn xuống mục Đánh giá để sàn tải xong, hoặc bôi đen danh sách bình luận rồi bấm "Gom vùng đang bôi đen".',
          );
        }
        setStatus('Đang phân tích giỏ đánh giá...');
        const resp = await sendBg({ type: 'RP_ANALYZE_BUFFER', finished: fromRun });
        if (!resp.ok) throw new Error(resp.error);
        checkpoint = null;
        showResume();
        updateCounters(resp.starSummary);
        setStatus(`Đã phân tích ${resp.result.kpis.total_reviews} đánh giá.`, 'ok');
      } catch (err) {
        setStatus(err.message, 'err');
      } finally {
        analyzing = false;
        $('rp-analyze').disabled = false;
      }
    }

    function checkRunning() {
      if (stopRequested || closed) throw new Error('Đã dừng theo yêu cầu. Giỏ đánh giá vẫn được giữ.');
      if (hasBlockingGate()) throw new Error('Đã dừng và giữ giỏ. Hãy tự hoàn tất xác minh rồi quay lại cùng sản phẩm để tiếp tục.');
      if (typeof checkpoint?.filter === 'string' && currentFilter() !== checkpoint.filter) {
        throw new Error('Bộ lọc đã đổi. Hãy chọn lại ' + (checkpoint.filter || 'bộ lọc ban đầu') + ' rồi tiếp tục.');
      }
    }

    async function followPage(button, signature) {
      button.scrollIntoView({ block: 'center' });
      checkRunning();
      button.click();
      let changed = false;
      for (let poll = 0; poll < 24; poll++) {
        await sleep(350);
        checkRunning();
        const next = window.__reviewPulseExtract({ ignoreSelection: true });
        const nextSignature = getReviewSignature(next.reviews);
        if (nextSignature && nextSignature !== signature) {
          changed = true;
          break;
        }
      }
      if (!changed) throw new Error('Trang kế chưa tải xong. Giỏ đã được giữ, hãy kiểm tra mục đánh giá rồi tiếp tục.');
      await sleep(500);
    }

    async function runAutoPagination(maxPages, analyzeAfter) {
      if (isPaging || analyzing || closed) return;
      isPaging = true;
      stopRequested = false;
      liveEnabled = false;
      updateLiveUI();
      clearTimeout(captureTimer);
      $('rp-autopage').classList.add('hidden');
      $('rp-stop').classList.remove('hidden');
      for (const id of ['rp-analyze', 'rp-clear', 'rp-toggle-live']) $(id).disabled = true;
      try {
        await ready;
        checkRunning();
        const mode = checkpoint ? (checkpoint.mode || 'all') : maxPages;
        const persistent = mode === 'all' || mode === 'quick';
        if (checkpoint) await resumeCollection();
        else if (persistent) {
          const start = await sendBg({ type: 'RP_START_COLLECTION', jobId: crypto.randomUUID(), mode, filter: currentFilter() });
          if (!start.ok) throw new Error(start.error);
          checkpoint = start.checkpoint;
        }
        if (checkpoint?.submitting) {
          await handleAnalyze(true);
          return;
        }
        const seen = new Set();
        let pages = checkpoint?.pages || 0;
        let resuming = Boolean(pages);
        const revisited = new Set();
        for (;;) {
          checkRunning();
          const extracted = window.__reviewPulseExtract({ ignoreSelection: true });
          const signature = getReviewSignature(extracted.reviews);
          if (!signature) {
            $('rp-empty-fallback').classList.remove('hidden');
            throw new Error(
              'Chưa đọc được đánh giá (0 review). Hãy cuộn xuống mục Đánh giá rồi bấm Tiếp tục, hoặc bôi đen danh sách bình luận rồi bấm "Gom vùng đang bôi đen".',
            );
          }
          const pager = reviewPager();
          const samePage = resuming && (signature === checkpoint.signature ||
            (!checkpoint.signatureVersion && checkpoint.signature === JSON.stringify(extracted.reviews.map(r => [r.author, r.comment, r.rating]))));
          if (resuming && !samePage && !(pager.page && checkpoint.page && pager.page === checkpoint.page + 1)) {
            if (revisited.has(signature)) throw new Error('Không thể trở lại trang đã lưu. Hãy chọn trang và bộ lọc cũ rồi tiếp tục.');
            revisited.add(signature);
            const buttons = pager.root?.querySelectorAll('.shopee-page-controller button, .pager button, [class*="pagination"] button, [class*="pagination"] a') || [];
            const saved = [...buttons].find(button => button.textContent?.trim() === String(checkpoint.page)
              && isVisibleElement(button) && !button.matches(':disabled, [aria-disabled="true"]'));
            // A reopened tab often starts on page 1 and only shows nearby page numbers.
            // Seek without writing or advancing the durable cursor until it matches.
            const canSeek = !pager.last && (!pager.page || !checkpoint.page || pager.page < checkpoint.page);
            const button = (pager.page !== checkpoint.page && saved) || (canSeek && pager.next);
            if (button) {
              setStatus(`Đang trở lại trang đã lưu ${checkpoint.page || ''}. Giỏ vẫn giữ nguyên.`);
              await followPage(button, signature);
              continue;
            }
            throw new Error(`Hãy mở lại đúng trang đánh giá ${checkpoint.page || 'vừa gom'} và bộ lọc cũ rồi bấm Tiếp tục.`);
          }
          resuming = false;
          if (seen.has(signature)) throw new Error('Sàn quay lại trang đã gom. Đã tạm dừng và giữ giỏ.');
          seen.add(signature);
          if (!samePage) {
            pages += 1;
            const cap = await captureCurrent('trang ' + pages, extracted, { pages, signature, signatureVersion: 2, firstPage: checkpoint?.firstPage ?? (pages === 1 ? pager.page : null), page: pager.page });
            if (!cap?.reviews.length) throw new Error('Chưa lưu được trang hiện tại. Hãy tiếp tục để thử lại.');
          }
          checkRunning();
          if (mode === 'quick' && Number($('rp-total').textContent) >= checkpoint.target) break;
          if (!persistent && pages >= Number(maxPages)) break;
          if (pager.last) {
            // The next control can be temporarily disabled while a page is loading.
            await sleep(800);
            checkRunning();
            if (reviewPager().last && getReviewSignature(window.__reviewPulseExtract({ ignoreSelection: true }).reviews) === signature) break;
            throw new Error('Trạng thái trang cuối vừa thay đổi. Hãy kiểm tra rồi bấm Tiếp tục.');
          }
          if (!pager.next) {
            throw new Error('Chưa xác định được nút trang kế. Nếu đây là trang cuối, bấm Phân tích ngay để gửi giỏ đã gom.');
          }
          await followPage(pager.next, signature);
        }
        checkRunning();
        if (persistent || analyzeAfter) await handleAnalyze(true);
        else setStatus(`Đã gom ${pages} trang.`, 'ok');
      } catch (err) {
        setStatus(err.message, 'err');
      } finally {
        isPaging = false;
        stopRequested = false;
        showResume();
        $('rp-autopage').classList.remove('hidden');
        $('rp-stop').classList.add('hidden');
        for (const id of ['rp-analyze', 'rp-clear', 'rp-toggle-live']) $(id).disabled = false;
      }
    }

    function scheduleAutoCapture() {
      if (!liveEnabled || checkpoint || isPaging || analyzing || hasBlockingGate()) return;
      if (captureTimer) clearTimeout(captureTimer);
      captureTimer = setTimeout(() => {
        if (liveEnabled && !isPaging && !analyzing && !checkpoint) captureCurrent('tự động').catch(err => setStatus(err.message, 'err'));
      }, 450);
    }

    observer = new MutationObserver((mutations) => {
      if (!liveEnabled || checkpoint || isPaging || analyzing || hasBlockingGate()) return;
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
        if (!checkpoint) captureCurrent('bật lại').catch(err => setStatus(err.message, 'err'));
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
      closed = true;
      stopRequested = true;
      if (observer) observer.disconnect();
      if (captureTimer) clearTimeout(captureTimer);
      host.remove();
      delete window.__reviewPulseWidget;
    }
    $('rp-close').addEventListener('click', closeWidget);

    $('rp-autopage').addEventListener('click', () => {
      const n = $('rp-pages').value;
      runAutoPagination(n, false);
    });

    $('rp-stop').addEventListener('click', () => {
      stopRequested = true;
      setStatus('Đang dừng lật trang...', '');
    });

    $('rp-analyze').addEventListener('click', () => handleAnalyze());

    $('rp-capture-sel').addEventListener('click', () => {
      captureCurrent('bôi đen', null, null, true).catch((err) => setStatus(err.message, 'err'));
    });

    $('rp-clear').addEventListener('click', async () => {
      const resp = await sendBg({ type: 'RP_CLEAR_BUFFER' });
      if (resp && resp.ok) {
        updateCounters(resp.starSummary);
        checkpoint = null;
        showResume();
        setStatus('Đã xóa giỏ gom tạm.', '');
      } else {
        setStatus(resp?.error || 'Hãy mở popup tiện ích ReviewPulse VN để xóa lượt gom cũ.', 'err');
      }
    });

    const api = {
      scope, product,
      close: closeWidget,
      show() {
        $('rp-pill').style.display = 'none';
        $('rp-card').classList.remove('hidden');
        ready.then(() => { if (!checkpoint && !isPaging && liveEnabled) scheduleAutoCapture(); }).catch(err => setStatus(err.message, 'err'));
      },
      autopage(maxPages, analyzeAfter) {
        $('rp-pill').style.display = 'none';
        $('rp-card').classList.remove('hidden');
        $('rp-pages').value = String(maxPages || 5);
        return runAutoPagination(maxPages || 5, Boolean(analyzeAfter));
      },
    };

    window.__reviewPulseWidget = api;

    return api;
  }

  const previous = window.__reviewPulseWidget;
  if (previous && (previous.scope !== scope || previous.product !== product)) previous.close();
  const widget = window.__reviewPulseWidget || createWidget();

  if (cmd && cmd.action === 'autopage') {
    widget.autopage(cmd.maxPages || 5, Boolean(cmd.analyzeAfter));
  } else {
    widget.show();
  }
})();
