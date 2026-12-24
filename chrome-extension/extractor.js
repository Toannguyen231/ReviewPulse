(() => {
  const REVIEW_SELECTORS = [
    '[data-rp-review]',
    '.shopee-product-rating',
    '[class*="shopee-product-rating__main"]',
    '[class*="product-rating__main"]',
    '[data-sqe="rating"]',
    '[data-cmtid]',
    '[data-e2e*="review-item"]',
    '[data-testid*="review"]',
    '[class*="review-list-item"]',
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

  const DATE_TIME_RE = /20[12]\d-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])(?:\s+\d{2}:\d{2})?(?!\d)/g;
  const DATE_ISO_RE = /(20[12]\d-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01]))(?!\d)/;
  const LEADING_USER_DATE_RE =
    /^\s*(?:(?:[A-Za-z0-9._*@\-]{2,48}\s+)|(?:[^\s]{1,48}?))?(20[12]\d-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01]))(?:\s+\d{2}:\d{2})?(?:\s*\|\s*)?/;
  const DATE_LINE_START_RE = /^20[12]\d-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])(?:\s+\d{2}:\d{2})?(?!\d)/;
  const DATE_VN_RE = /\b(\d{1,2}[/-]\d{1,2}[/-]20\d{2})\b/;
  const VIDEO_DURATION_RE = /\b\d{1,2}:\d{2}\b/g;
  const VARIANT_RE = /Phân loại(?:\s+hàng)?\s*:\s*([^\n|]+)/i;
  const ARIA_RATING_RE = /\b([1-5])\s*(?:sao|star|\/\s*5|trên\s*5)/i;
  const REVIEW_IMAGE_CDN_SUFFIXES = [
    'susercontent.com',
    'shopee.vn',
    'shopeemobile.com',
    'tiktokcdn.com',
    'tiktokcdn-us.com',
    'tiktokcdn-eu.com',
    'ibyteimg.com',
    'byteimg.com',
    'ttwstatic.com',
    'slatic.net',
    'lzdcdn.com',
    'lazcdn.com',
    'alicdn.com',
    'tikicdn.com',
  ];
  const IGNORED_IMG_ANCESTOR_SEL =
    '[class*="avatar" i], [class*="seller-reply" i], [class*="shop-reply" i], [data-rp-seller-reply], [class*="star" i], [class*="badge" i], [class*="icon" i], [class*="author" i]';
  const BLOCK_TAGS = new Set([
    'DIV', 'P', 'LI', 'BR', 'SECTION', 'ARTICLE', 'HEADER', 'FOOTER', 'TR', 'UL', 'OL',
    'H1', 'H2', 'H3', 'H4', 'H5', 'H6',
  ]);

  function cleanText(raw) {
    return (raw || '').replace(/\s+/g, ' ').trim();
  }

  function extractBlockText(node) {
    if (!node) return '';
    if (node.nodeType === 3) return node.nodeValue || '';
    if (node.nodeType !== 1) return '';
    const tag = (node.tagName || '').toUpperCase();
    if (tag === 'BR') return '\n';
    const children = node.childNodes;
    if (!children || children.length === 0) return node.textContent || '';
    let out = '';
    for (let i = 0; i < children.length; i += 1) {
      out += extractBlockText(children[i]);
    }
    return BLOCK_TAGS.has(tag) ? `\n${out}\n` : out;
  }

  function normalizeExtractedLines(rawText) {
    const rawLines = String(rawText || '')
      .split(/\r?\n+/)
      .map((line) => cleanText(line))
      .filter(Boolean);
    if (rawLines.length === 0) return '';

    // Drop a leading Shopee author line when followed immediately by a timestamp line
    let lines = rawLines;
    if (
      lines.length >= 2 &&
      DATE_LINE_START_RE.test(lines[1]) &&
      lines[0].length <= 45 &&
      !/[.!?:]/.test(lines[0])
    ) {
      lines = lines.slice(1);
    }

    const cleanedLines = [];
    for (let i = 0; i < lines.length; i += 1) {
      let line = lines[i];
      if (NOISE_PATTERNS.some((re) => re.test(line))) continue;
      if (i === 0) {
        line = line.replace(LEADING_USER_DATE_RE, '');
      }
      line = line
        .replace(VARIANT_RE, '')
        .replace(DATE_TIME_RE, '')
        .replace(DATE_VN_RE, '')
        .replace(VIDEO_DURATION_RE, '')
        .replace(/^\s*\|\s*|\s*\|\s*$/g, '')
        .replace(/\|\s*/g, ' ')
        .trim();
      line = cleanText(line);
      if (!line) continue;
      if (NOISE_PATTERNS.some((re) => re.test(line))) continue;
      if (/^\d{1,3}$/.test(line)) continue;
      cleanedLines.push(line);
    }

    if (cleanedLines.length === 0) return '';
    let combined = cleanedLines[0];
    for (let i = 1; i < cleanedLines.length; i += 1) {
      const sep = /[.!?;:…]$/.test(combined) ? ' ' : '. ';
      combined += sep + cleanedLines[i];
    }
    return cleanText(combined.replace(/\s+\d{1,3}$/, ''));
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

  function parseRatingNumber(raw) {
    if (raw === null || raw === undefined) return null;
    const m = String(raw).trim().replace(',', '.').match(/([1-5](?:\.\d{1,2})?)/);
    if (!m) return null;
    const val = parseFloat(m[1]);
    if (!Number.isFinite(val) || val < 0.5 || val > 5.0) return null;
    return Math.round(val * 100) / 100;
  }

  function formatRatingCount(raw) {
    if (raw === null || raw === undefined) return '';
    const txt = cleanText(String(raw)).replace(/đánh\s*giá/gi, '').trim();
    if (!txt) return '';
    if (/^\d+$/.test(txt)) {
      const n = parseInt(txt, 10);
      if (n <= 0) return '';
      if (n >= 1000) return `${(n / 1000).toFixed(1).replace(/\.0$/, '').replace('.', ',')}k`;
      return String(n);
    }
    const m = txt.match(/[\d.,]+\s*[kKmM]?/);
    return m ? cleanText(m[0]).slice(0, 40) : '';
  }

  function extractMarketplaceMeta() {
    let rating = null;
    let count = '';

    // 1. Shopee / Lazada / Tiki review overview & product header DOM selectors
    const scoreSelectors = [
      '.product-rating-overview__rating-score',
      '[class*="product-rating-overview"] [class*="rating-score"]',
      '.mod-reviews .score-average',
      '[data-rp-marketplace-rating]',
      '[class*="pdp-review-summary"] [class*="rating"]',
    ];
    for (const sel of scoreSelectors) {
      const node = document.querySelector(sel);
      if (node && isVisible(node)) {
        const parsed = parseRatingNumber(node.textContent);
        if (parsed !== null) {
          rating = parsed;
          break;
        }
      }
    }

    // Look for "4.6 trên 5" or "4.9 / 5" in visible rating summary blocks
    if (rating === null) {
      const overviewBlocks = document.querySelectorAll(
        '.product-rating-overview, [class*="rating-overview"], [class*="review-summary"], [class*="product-briefing"]',
      );
      for (const block of overviewBlocks) {
        if (!isVisible(block)) continue;
        const txt = cleanText(block.textContent);
        const m = txt.match(/\b([1-5](?:[.,]\d{1,2})?)\s*(?:trên\s*5|\/\s*5)\b/i);
        if (m) {
          rating = parseRatingNumber(m[1]);
          if (rating !== null) break;
        }
      }
    }

    // Count from Shopee / marketplace header (e.g. "19,9k Đánh Giá", "1.234 đánh giá")
    const countNodes = document.querySelectorAll(
      '[data-rp-marketplace-count], [class*="product-briefing"] button, [class*="product-briefing"] a, [class*="product-briefing"] div, [class*="review-summary"], .mod-reviews .count',
    );
    for (const node of countNodes) {
      if (!isVisible(node)) continue;
      const txt = cleanText(node.textContent);
      if (txt.length > 80) continue;
      const m = txt.match(/([\d.,]+\s*[kKmM]?)\s*đánh\s*giá\b/i);
      if (m) {
        count = formatRatingCount(m[1]);
        if (count) break;
      }
    }

    // 2. Microdata [itemprop="aggregateRating"]
    if (rating === null || !count) {
      const agg = document.querySelector('[itemprop="aggregateRating"]');
      if (agg) {
        if (rating === null) {
          const rv = agg.querySelector('[itemprop="ratingValue"]');
          rating = parseRatingNumber(rv?.getAttribute('content') || rv?.textContent);
        }
        if (!count) {
          const rc = agg.querySelector('[itemprop="ratingCount"], [itemprop="reviewCount"]');
          count = formatRatingCount(rc?.getAttribute('content') || rc?.textContent);
        }
      }
    }

    // 3. JSON-LD structured data (application/ld+json)
    if (rating === null || !count) {
      const scripts = document.querySelectorAll('script[type="application/ld+json"]');
      for (const s of scripts) {
        try {
          const parsed = JSON.parse(s.textContent || '');
          const items = Array.isArray(parsed) ? parsed : [parsed];
          for (const item of items) {
            const agg = item?.aggregateRating;
            if (!agg) continue;
            if (rating === null) rating = parseRatingNumber(agg.ratingValue);
            if (!count) count = formatRatingCount(agg.ratingCount ?? agg.reviewCount);
            if (rating !== null && count) break;
          }
        } catch {
          // Ignore malformed JSON-LD blocks
        }
        if (rating !== null && count) break;
      }
    }

    // 4. Fallback header scan near "Đánh Giá" for rating number (e.g. "4.9 ... 19,9k Đánh Giá")
    if (rating === null) {
      const headerEl = document.querySelector('[class*="product-briefing"], main');
      const txt = cleanText(headerEl?.textContent || '').slice(0, 1200);
      const m = txt.match(/\b([1-5][.,]\d)\s+([\d.,]+\s*[kKmM]?)\s*đánh\s*giá/i);
      if (m) {
        rating = parseRatingNumber(m[1]);
        if (!count) count = formatRatingCount(m[2]);
      }
    }

    return {
      marketplaceRating: rating,
      marketplaceRatingCount: count,
    };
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
    if (explicit) {
      const explicitText = normalizeExtractedLines(extractBlockText(explicit));
      if (explicitText) return explicitText;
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

    return normalizeExtractedLines(extractBlockText(clone));
  }

  function normalizeReviewImageUrl(rawUrl) {
    if (!rawUrl) return '';
    let value = String(rawUrl).trim().replace(/^['"]|['"]$/g, '');
    if (value.startsWith('//')) value = 'https:' + value;
    if (!value.startsWith('https://')) return '';
    try {
      const url = new URL(value);
      if (url.protocol !== 'https:' || url.username || url.password) return '';
      if (url.port && url.port !== '443') return '';
      const host = url.hostname.toLowerCase();
      const allowedHost = REVIEW_IMAGE_CDN_SUFFIXES.some(
        (suffix) => host === suffix || host.endsWith('.' + suffix),
      );
      if (!allowedHost) return '';
      const pathLower = url.pathname.toLowerCase();
      if (
        !url.pathname ||
        url.pathname === '/' ||
        /\.(?:svg|gif|ico)(?:$|\?)/.test(pathLower) ||
        /(?:avatar|emoji|badge|icon|logo|placeholder|default[-_]?user|play[-_]?btn)/.test(pathLower)
      ) {
        return '';
      }
      const clean = `${url.origin}${url.pathname}${url.search}`;
      return clean.length <= 512 ? clean : '';
    } catch {
      return '';
    }
  }

  function extractCssBackgroundUrl(bgValue) {
    if (!bgValue || bgValue === 'none') return '';
    const match = String(bgValue).match(/url\(\s*(['"]?)(https?:\/\/[^'")\s]+|\/\/[^'")\s]+)\1\s*\)/i);
    return match ? match[2] : '';
  }

  function extractReviewImages(card) {
    const urls = [];
    const seen = new Set();
    const pushUrl = (raw) => {
      if (urls.length >= 4) return;
      const clean = normalizeReviewImageUrl(raw);
      if (!clean || seen.has(clean)) return;
      seen.add(clean);
      urls.push(clean);
    };

    const isEligibleNode = (node) => {
      if (!node || node.nodeType !== 1) return false;
      if (node.closest(IGNORED_IMG_ANCESTOR_SEL)) return false;
      const rect = node.getBoundingClientRect();
      // Ignore tiny icons or collapsed elements when layout dimensions are available
      if ((rect.width > 0 || rect.height > 0) && (rect.width < 36 || rect.height < 36)) {
        return false;
      }
      return true;
    };

    // 1. Standard <img> review thumbnails (Shopee, TikTok Shop, Lazada, Tiki)
    card.querySelectorAll('img').forEach((img) => {
      if (urls.length >= 4 || !isEligibleNode(img)) return;
      if (img.naturalWidth > 0 && img.naturalWidth < 40 && img.naturalHeight > 0 && img.naturalHeight < 40) {
        return;
      }
      const candidates = [
        img.getAttribute('data-original'),
        img.getAttribute('data-src'),
        img.currentSrc,
        img.src,
      ];
      for (const c of candidates) {
        const clean = normalizeReviewImageUrl(c);
        if (clean) {
          pushUrl(clean);
          break;
        }
      }
    });

    // 2. CSS background-image thumbnails (common in Shopee .shopee-rating-media-list-image__content)
    if (urls.length < 4) {
      const bgNodes = card.querySelectorAll(
        '[style*="background-image"], [class*="rating-media-list"] [class*="image__content"], [class*="image-list"] [class*="image"], [class*="media-list"] [class*="image"], [data-rp-review-image]',
      );
      bgNodes.forEach((node) => {
        if (urls.length >= 4 || !isEligibleNode(node)) return;
        const inlineBg = node.style?.backgroundImage || node.getAttribute('style') || '';
        const bgUrl =
          extractCssBackgroundUrl(inlineBg) ||
          extractCssBackgroundUrl(window.getComputedStyle(node).backgroundImage);
        if (bgUrl) pushUrl(bgUrl);
      });
    }

    return urls;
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

    const identified = card.closest('[data-cmtid], [data-review-id], [data-rating-id]');
    const reviewId = identified?.getAttribute('data-cmtid') || identified?.getAttribute('data-review-id') || identified?.getAttribute('data-rating-id');
    const images = extractReviewImages(card);
    return {
      review_id: reviewId || undefined,
      rating: extractRating(card),
      author: authorEl ? cleanText(authorEl.textContent) : '',
      created_at: createdAt,
      variant,
      comment,
      ...(images.length > 0 ? { images } : {}),
    };
  }

  function keepInnermost(elements) {
    const unique = Array.from(new Set(elements));
    return unique.filter((el) => !unique.some((other) => other !== el && el.contains(other)));
  }

  function extractFromSelection() {
    const sel = window.getSelection();
    const raw = sel ? sel.toString().trim() : '';
    if (raw.length < 12) return null;
    const lines = raw
      .split(/\r?\n+/)
      .map((l) => cleanText(l))
      .filter((l) => l.length >= 3 && !NOISE_PATTERNS.some((re) => re.test(l)) && !/^\d{1,3}$/.test(l));
    if (lines.length === 0) return null;
    return lines.map((line) => {
      const starPrefix = line.match(/^\[\s*([1-5])\s*sao\s*\]\s*(.+)$/i);
      return {
        rating: starPrefix ? Number(starPrefix[1]) : null,
        author: '',
        created_at: '',
        variant: '',
        comment: starPrefix ? cleanText(starPrefix[2]) : line,
      };
    });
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
      const key = reviewPulseReviewKey(parsed);
      if (seen.has(key)) continue;
      seen.add(key);
      reviews.push(parsed);
    }
    return reviews;
  }

  function extractPageReviews(options = {}) {
    if (!globalThis.reviewPulseProductPage?.(window.location.href)) {
      throw new Error('Trang hiện tại không phải trang chi tiết sản phẩm được hỗ trợ.');
    }
    if (reviewPulseVerificationVisible()) {
      return { sourceUrl: window.location.href, reviews: [], blocked: true };
    }
    const marketMeta = extractMarketplaceMeta();
    const ignoreSelection = Boolean(options && options.ignoreSelection);
    if (!ignoreSelection) {
      const selectionReviews = extractFromSelection();
      if (selectionReviews && selectionReviews.length > 0) {
        return {
          productTitle: getProductTitle(),
          sourceUrl: window.location.href,
          ...marketMeta,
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
        ...marketMeta,
        extractionMode: 'structured',
        reviews: structuredReviews,
      };
    }

    return {
      productTitle: getProductTitle(),
      sourceUrl: window.location.href,
      ...marketMeta,
      extractionMode: 'structured',
      reviews: [],
      fallbackHint:
        'Chưa đọc được đánh giá trên trang (0 review). Cách 1: cuộn xuống mục Đánh giá để sàn tải bình luận. Cách 2 (dự phòng khi sàn đổi giao diện): dùng chuột bôi đen danh sách bình luận rồi bấm Gom.',
    };
  }

  window.__reviewPulseExtract = extractPageReviews;
  return extractPageReviews();
})();
