(() => {
  const REVIEW_SELECTORS = [
    '[data-rp-review]',
    '.shopee-product-rating',
    '[class*="product-rating__main"]',
    '[data-cmtid]',
    '[data-e2e*="review-item"]',
    '[class*="review-comment"]',
    '.mod-reviews .item',
    '[itemprop="review"]',
    '[class*="review-item"]',
    '[class*="ReviewItem"]',
  ];

  const NOISE_PATTERNS = [
    /^phản hồi của người bán/i,
    /^phản hồi của shop/i,
    /^hữu ích\b/i,
    /^báo cáo\b/i,
    /^xem thêm\b/i,
  ];

  const DATE_TIME_RE = /\b20\d{2}-\d{2}-\d{2}(?:\s+\d{2}:\d{2})?\b/g;
  const DATE_ISO_RE = /\b(20\d{2}-\d{2}-\d{2})\b/;
  const DATE_VN_RE = /\b(\d{1,2}[/-]\d{1,2}[/-]20\d{2})\b/;
  const VIDEO_DURATION_RE = /\b\d{1,2}:\d{2}\b/g;
  const VARIANT_RE = /Phân loại(?:\s+hàng)?\s*:\s*([^\n|]+)/i;
  const ARIA_RATING_RE = /\b([1-5])\s*(?:sao|star|\/\s*5|trên\s*5)/i;

  function cleanText(raw) {
    return (raw || '').replace(/\s+/g, ' ').trim();
  }

  function isVisible(el) {
    if (!el || el.nodeType !== 1) return false;
    const host = document.getElementById('reviewpulse-floating-host');
    if (host && host.contains(el)) return false;
    const style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') {
      return false;
    }
    const rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  }

  function getProductTitle() {
    const rpTitle = document.querySelector('#product-title');
    if (rpTitle && cleanText(rpTitle.textContent)) {
      return cleanText(rpTitle.textContent);
    }
    const h1 = document.querySelector('h1');
    if (h1 && cleanText(h1.textContent).length >= 5) {
      return cleanText(h1.textContent).slice(0, 140);
    }
    const og = document.querySelector('meta[property="og:title"]');
    if (og && og.content) {
      return cleanText(og.content).slice(0, 140);
    }
    return cleanText(document.title).slice(0, 140);
  }

  function extractRating(el) {
    const attrVal = el.getAttribute('data-rating') || el.getAttribute('data-star');
    if (attrVal) {
      const n = parseInt(attrVal, 10);
      if (n >= 1 && n <= 5) return n;
    }

    const itemprop = el.querySelector('[itemprop="ratingValue"]');
    if (itemprop) {
      const raw = itemprop.getAttribute('content') || itemprop.textContent || '';
      const n = parseInt(raw.trim(), 10);
      if (n >= 1 && n <= 5) return n;
    }

    const ariaNodes = el.querySelectorAll('[aria-label]');
    for (const node of ariaNodes) {
      const m = (node.getAttribute('aria-label') || '').match(ARIA_RATING_RE);
      if (m) return parseInt(m[1], 10);
    }

    const filledSelectors = [
      '.icon-rating-solid--active',
      '.icon-rating-solid',
      'svg[data-star-filled="true"]',
      '[class*="star-filled"]',
      'svg.fill-amber-500',
    ];
    for (const sel of filledSelectors) {
      const count = el.querySelectorAll(sel).length;
      if (count >= 1 && count <= 5) return count;
    }

    return null;
  }

  function extractCommentFromCard(card) {
    const explicit = card.querySelector(
      '[data-rp-comment], [itemprop="reviewBody"], [class*="rating__content"], [class*="comment-text"]',
    );
    if (explicit && cleanText(explicit.textContent)) {
      return cleanText(explicit.textContent);
    }

    const clone = card.cloneNode(true);
    const removeSelectors = [
      '[data-rp-seller-reply]',
      '[class*="seller-reply"]',
      '[class*="shop-reply"]',
      '[class*="rating__actions"]',
      '[class*="image-list"]',
      '[class*="media-list"]',
      '[class*="video-upload"]',
      '[class*="product-rating__tags"]',
      '[data-rp-author]',
      '[data-rp-date]',
      '[data-rp-variant]',
      'button',
      'svg',
      'script',
      'style',
      '.stars',
      '[class*="rating-star"]',
      '[class*="author"]',
      '[class*="time"]',
      '[class*="variation"]',
      '[class*="like-count"]',
      '[class*="helpful"]',
    ];
    for (const sel of removeSelectors) {
      clone.querySelectorAll(sel).forEach((node) => node.remove());
    }

    clone.querySelectorAll('div, p, span').forEach((node) => {
      const txt = cleanText(node.textContent);
      if (txt && NOISE_PATTERNS.some((re) => re.test(txt))) {
        node.remove();
      }
    });

    let text = cleanText(clone.textContent);
    text = text
      .replace(VARIANT_RE, '')
      .replace(DATE_TIME_RE, '')
      .replace(DATE_VN_RE, '')
      .replace(VIDEO_DURATION_RE, '')
      .replace(/\|\s*/g, ' ')
      .replace(/\s+\d{1,3}$/, '')
      .trim();
    return cleanText(text);
  }

  function parseCard(card) {
    const comment = extractCommentFromCard(card);
    if (!comment) return null;

    const fullText = cleanText(card.textContent);
    const authorEl = card.querySelector(
      '[data-rp-author], [class*="author-name"], [class*="username"]',
    );
    const dateEl = card.querySelector(
      '[data-rp-date], [class*="rating__time"], [class*="review-date"]',
    );
    const variantEl = card.querySelector('[data-rp-variant], [class*="variation"]');

    let createdAt = dateEl ? cleanText(dateEl.textContent) : '';
    if (!createdAt) {
      const isoMatch = fullText.match(DATE_ISO_RE);
      const vnMatch = fullText.match(DATE_VN_RE);
      createdAt = isoMatch ? isoMatch[1] : vnMatch ? vnMatch[1] : '';
    }

    let variant = variantEl ? cleanText(variantEl.textContent) : '';
    if (!variant) {
      const vm = (card.innerText || card.textContent || '').match(VARIANT_RE);
      variant = vm ? cleanText(vm[1]) : '';
    }

    return {
      rating: extractRating(card),
      author: authorEl ? cleanText(authorEl.textContent) : '',
      created_at: createdAt,
      variant,
      comment,
    };
  }

  function keepInnermost(elements) {
    const unique = Array.from(new Set(elements));
    return unique.filter((el) => !unique.some((other) => other !== el && el.contains(other)));
  }

  function extractFromSelection() {
    const sel = window.getSelection();
    const raw = sel ? sel.toString().trim() : '';
    if (raw.length < 20) return null;
    const lines = raw
      .split(/\n+/)
      .map((l) => cleanText(l))
      .filter((l) => l.length > 0);
    if (lines.length === 0) return null;
    return lines.map((line) => ({
      rating: null,
      author: '',
      created_at: '',
      variant: '',
      comment: line,
    }));
  }

  function extractStructured() {
    const matched = [];
    for (const sel of REVIEW_SELECTORS) {
      try {
        document.querySelectorAll(sel).forEach((el) => {
          if (isVisible(el)) matched.push(el);
        });
      } catch {
        // Ignore unsupported selector edge cases
      }
    }
    if (matched.length === 0) return [];
    const cards = keepInnermost(matched);
    const reviews = [];
    const seen = new Set();
    for (const card of cards) {
      const parsed = parseCard(card);
      if (!parsed || !parsed.comment) continue;
      const key = `${parsed.author}|${parsed.comment.toLowerCase()}`;
      if (seen.has(key)) continue;
      seen.add(key);
      reviews.push(parsed);
    }
    return reviews;
  }

  function extractHeuristic() {
    const headingNodes = Array.from(document.querySelectorAll('h1, h2, h3, h4, section > div'));
    const anchor = headingNodes.find(
      (n) =>
        /(đánh giá|nhận xét|bình luận|reviews)/i.test(cleanText(n.textContent)) &&
        cleanText(n.textContent).length < 80,
    );
    const root = (anchor && anchor.closest('section, main, article, div')) || document.body;
    const candidates = root.querySelectorAll('p, article, li');
    const reviews = [];
    const seen = new Set();
    for (const node of candidates) {
      if (!isVisible(node)) continue;
      const txt = cleanText(node.textContent);
      if (txt.length < 15 || txt.length > 800) continue;
      if (NOISE_PATTERNS.some((re) => re.test(txt))) continue;
      const key = txt.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      reviews.push({
        rating: null,
        author: '',
        created_at: '',
        variant: '',
        comment: txt,
      });
      if (reviews.length >= 60) break;
    }
    return reviews;
  }

  function extractPageReviews(options = {}) {
    const ignoreSelection = Boolean(options && options.ignoreSelection);
    if (!ignoreSelection) {
      const selectionReviews = extractFromSelection();
      if (selectionReviews && selectionReviews.length > 0) {
        return {
          productTitle: getProductTitle(),
          sourceUrl: window.location.href,
          extractionMode: 'selection',
          reviews: selectionReviews,
        };
      }
    }

    const structuredReviews = extractStructured();
    if (structuredReviews.length > 0) {
      return {
        productTitle: getProductTitle(),
        sourceUrl: window.location.href,
        extractionMode: 'structured',
        reviews: structuredReviews,
      };
    }

    const heuristicReviews = extractHeuristic();
    return {
      productTitle: getProductTitle(),
      sourceUrl: window.location.href,
      extractionMode: 'heuristic',
      reviews: heuristicReviews,
    };
  }

  window.__reviewPulseExtract = extractPageReviews;
  return extractPageReviews();
})();
