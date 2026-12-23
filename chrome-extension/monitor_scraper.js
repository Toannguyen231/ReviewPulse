// Background tab scraper for scheduled Watchlist checks.
// Strictly stops if any verification/CAPTCHA/login modal appears — never bypasses anti-bot checks.
(async () => {
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  if (!globalThis.reviewPulseProductPage?.(window.location.href)) {
    return { blocked: false, reviews: [], productTitle: document.title || '', sourceUrl: window.location.href };
  }

  if (globalThis.reviewPulseVerificationVisible?.()) {
    return { blocked: true, reviews: [], productTitle: document.title || '', sourceUrl: window.location.href };
  }

  function scrollToReviews() {
    const anchor = document.querySelector(
      '.product-ratings, .mod-reviews, [data-rp-reviews], [data-e2e="product-review"], [class*="review-list" i], #module_product_review, [class*="customer-reviews" i]',
    );
    if (anchor) {
      anchor.scrollIntoView({ behavior: 'instant', block: 'start' });
      return true;
    }
    const maxY = Math.max(document.body?.scrollHeight || 0, document.documentElement?.scrollHeight || 0);
    if (maxY > 0) {
      window.scrollTo(0, Math.round(maxY * 0.62));
    }
    return false;
  }

  function mergeInto(map, list) {
    for (const row of list || []) {
      if (!row || !row.comment) continue;
      const key = globalThis.reviewPulseReviewKey ? globalThis.reviewPulseReviewKey(row) : row.comment;
      if (!map.has(key)) {
        map.set(key, {
          review_id: row.review_id || '',
          rating: typeof row.rating === 'number' ? row.rating : null,
          comment: String(row.comment || '').slice(0, 3000),
          author: String(row.author || '').slice(0, 120),
          created_at: String(row.created_at || '').slice(0, 64),
          variant: String(row.variant || '').slice(0, 200),
        });
      }
    }
  }

  const collected = new Map();
  let productTitle = document.title || '';
  const sourceUrl = window.location.href;

  // Step 1: Scroll progressively and wait up to ~6.5s for lazy-loaded review DOM
  const scrollSteps = [0.35, 0.58, 0.72, 0.82];
  for (let attempt = 0; attempt < 8; attempt += 1) {
    if (globalThis.reviewPulseVerificationVisible?.()) {
      return { blocked: true, reviews: [], productTitle, sourceUrl };
    }
    if (!scrollToReviews()) {
      const ratio = scrollSteps[Math.min(attempt, scrollSteps.length - 1)];
      const maxY = Math.max(document.body?.scrollHeight || 0, document.documentElement?.scrollHeight || 0);
      window.scrollTo(0, Math.round(maxY * ratio));
    }
    await sleep(800);

    const extracted = globalThis.__reviewPulseExtract?.({ ignoreSelection: true });
    if (extracted?.blocked) {
      return { blocked: true, reviews: [], productTitle: extracted.productTitle || productTitle, sourceUrl };
    }
    if (extracted?.productTitle) productTitle = extracted.productTitle;
    if (extracted?.reviews?.length > 0) {
      mergeInto(collected, extracted.reviews);
      break;
    }
  }

  // Step 2: Gently inspect "1 Sao" and "2 Sao" filter tabs if present so new low-star reviews are never missed
  const root =
    document.querySelector(
      '.product-ratings, .mod-reviews, [data-rp-reviews], [data-e2e="product-review"], #module_product_review',
    ) || document;
  const filterCandidates = [
    ...root.querySelectorAll(
      '.product-rating-overview__filter, [data-rp-review-filter], [role="tab"], button',
    ),
  ].filter((el) => globalThis.reviewPulseVisible?.(el));

  for (const starPattern of [/^\s*1\s*sao\b/i, /^\s*2\s*sao\b/i]) {
    if (globalThis.reviewPulseVerificationVisible?.()) {
      return { blocked: true, reviews: [], productTitle, sourceUrl };
    }
    const chip = filterCandidates.find((el) => {
      const text = (el.textContent || '').replace(/\s+/g, ' ').trim();
      return text.length <= 28 && starPattern.test(text) && !/\(\s*0\s*\)/.test(text);
    });
    if (!chip) continue;
    try {
      chip.click();
      await sleep(1400);
      const extracted = globalThis.__reviewPulseExtract?.({ ignoreSelection: true });
      if (extracted?.blocked) {
        return { blocked: true, reviews: [], productTitle, sourceUrl };
      }
      if (extracted?.reviews?.length > 0) {
        mergeInto(collected, extracted.reviews);
      }
    } catch {
      // Ignore transient DOM click errors on dynamic SPAs
    }
  }

  return {
    blocked: false,
    productTitle,
    sourceUrl,
    reviews: Array.from(collected.values()).slice(0, 200),
  };
})();
