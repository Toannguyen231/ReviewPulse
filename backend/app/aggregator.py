"""Pure Python aggregation module: AI NEVER counts numbers or percentages."""

from __future__ import annotations

from collections import Counter, defaultdict
from datetime import date, datetime, timedelta
import re
from typing import Any

from .schemas import ISSUE_CATEGORIES, AnalysisResult, ClassifiedItem, SentimentKey

_ISO_DATE_RE = re.compile(r"(\d{4})-(\d{2})-(\d{2})")
_VN_DATE_RE = re.compile(r"(\d{1,2})[/-](\d{1,2})[/-](\d{4})")


def _parse_review_date(raw: str) -> date | None:
    text = (raw or "").strip()
    if not text:
        return None
    m_iso = _ISO_DATE_RE.search(text)
    if m_iso:
        try:
            return date(int(m_iso.group(1)), int(m_iso.group(2)), int(m_iso.group(3)))
        except ValueError:
            pass
    m_vn = _VN_DATE_RE.search(text)
    if m_vn:
        try:
            return date(int(m_vn.group(3)), int(m_vn.group(2)), int(m_vn.group(1)))
        except ValueError:
            pass
    for fmt in ("%Y-%m-%d %H:%M:%S", "%Y-%m-%d %H:%M", "%d/%m/%Y %H:%M"):
        try:
            return datetime.strptime(text, fmt).date()
        except ValueError:
            continue
    return None


def _bucket_trend_points(
    dated_reviews: list[tuple[date, dict[str, Any]]],
    mode: str,
) -> list[dict[str, Any]]:
    buckets: dict[str, dict[str, Any]] = {}
    for d, review in dated_reviews:
        if mode == "weekly":
            monday = d - timedelta(days=d.weekday())
            sunday = monday + timedelta(days=6)
            start_key = monday.isoformat()
            period_label = f"{monday.strftime('%d/%m')} - {sunday.strftime('%d/%m')}"
        else:
            start_key = f"{d.year:04d}-{d.month:02d}-01"
            period_label = f"{d.month:02d}/{d.year}"

        entry = buckets.get(start_key)
        if entry is None:
            entry = {
                "period": period_label,
                "start_date": start_key,
                "total_valid": 0,
                "negative_count": 0,
                "cat_counter": Counter(),
            }
            buckets[start_key] = entry

        entry["total_valid"] += 1
        sentiment = review.get("sentiment")
        if sentiment == "negative":
            entry["negative_count"] += 1
        if sentiment in ("negative", "neutral"):
            for cat in review.get("categories", []):
                if sentiment == "neutral" and cat == "Khác":
                    continue
                entry["cat_counter"][cat] += 1

    points: list[dict[str, Any]] = []
    for start_key in sorted(buckets.keys()):
        entry = buckets[start_key]
        total = entry["total_valid"]
        cat_counts = dict(entry["cat_counter"])
        cat_pcts = {cat: _pct(cnt, total) for cat, cnt in cat_counts.items()}
        points.append(
            {
                "period": entry["period"],
                "start_date": entry["start_date"],
                "total_valid": total,
                "negative_count": entry["negative_count"],
                "negative_pct": _pct(entry["negative_count"], total),
                "category_counts": cat_counts,
                "category_pcts": cat_pcts,
            }
        )
    return points


def build_trend_analysis(enriched_reviews: list[dict[str, Any]]) -> dict[str, Any]:
    """Compute pure-Python weekly & monthly defect trends and spike alerts."""
    dated_reviews: list[tuple[date, dict[str, Any]]] = []
    for review in enriched_reviews:
        parsed = _parse_review_date(str(review.get("created_at", "")))
        if parsed is not None:
            dated_reviews.append((parsed, review))

    if len(dated_reviews) < 2:
        return {
            "has_dates": bool(dated_reviews),
            "parsed_date_count": len(dated_reviews),
            "weekly": [],
            "monthly": [],
            "spike_alerts": [],
        }

    weekly = _bucket_trend_points(dated_reviews, "weekly")
    monthly = _bucket_trend_points(dated_reviews, "monthly")

    spike_alerts: list[str] = []
    if len(weekly) >= 2 and weekly[-1]["total_valid"] >= 3:
        latest = weekly[-1]
        prior = [w for w in weekly[:-1] if w["total_valid"] >= 2]
        if prior:
            avg_neg_pct = sum(w["negative_pct"] for w in prior) / len(prior)
            neg_jump = round(latest["negative_pct"] - avg_neg_pct, 1)
            if neg_jump >= 12.0:
                spike_alerts.append(
                    f"Cảnh báo tăng đột biến: Tuần {latest['period']} có tỷ lệ tiêu cực "
                    f"{latest['negative_pct']}% (tăng +{neg_jump} điểm % so với trung bình "
                    f"{round(avg_neg_pct, 1)}% các tuần trước)."
                )

            for cat, count in latest["category_counts"].items():
                if count < 2:
                    continue
                latest_cat_pct = latest["category_pcts"].get(cat, 0.0)
                avg_cat_pct = sum(w["category_pcts"].get(cat, 0.0) for w in prior) / len(prior)
                cat_jump = round(latest_cat_pct - avg_cat_pct, 1)
                if cat_jump >= 15.0:
                    spike_alerts.append(
                        f"Nhóm lỗi \"{cat}\" tăng vọt trong tuần {latest['period']}: "
                        f"{count} lượt ({latest_cat_pct}%, tăng +{cat_jump} điểm % so với giai đoạn trước)."
                    )

    return {
        "has_dates": True,
        "parsed_date_count": len(dated_reviews),
        "weekly": weekly,
        "monthly": monthly,
        "spike_alerts": spike_alerts,
    }

SENTIMENT_LABELS: dict[SentimentKey, str] = {
    "positive": "Tích cực",
    "neutral": "Trung tính",
    "negative": "Tiêu cực",
}


def _pct(part: int, total: int) -> float:
    if total <= 0:
        return 0.0
    return round((part / total) * 100.0, 1)


def aggregate_results(
    total_input_count: int,
    valid_rows: list[dict[str, Any]],
    spam_rows: list[dict[str, Any]],
    classified_map: dict[str, ClassifiedItem],
) -> dict[str, Any]:
    """Compute exact counts and percentages purely in Python."""
    valid_count = len(valid_rows)
    spam_count = len(spam_rows)

    sentiment_counter: Counter[SentimentKey] = Counter()
    pain_counter: Counter[str] = Counter()
    pain_quotes: dict[str, list[str]] = defaultdict(list)
    praise_counter: Counter[str] = Counter()
    praise_quotes: dict[str, list[str]] = defaultdict(list)
    enriched_reviews: list[dict[str, Any]] = []

    for row in valid_rows:
        rid = str(row["review_id"])
        item = classified_map.get(rid)
        if item is None:
            continue

        sentiment: SentimentKey = item.sentiment
        sentiment_counter[sentiment] += 1

        # Clean categories against the canonical list
        clean_cats: list[str] = []
        for cat in item.categories:
            matched = cat if cat in ISSUE_CATEGORIES else "Khác"
            if matched not in clean_cats:
                clean_cats.append(matched)
        if not clean_cats:
            clean_cats = ["Khác"]

        quote = (item.key_quote or row["comment"]).strip()
        if len(quote) > 180:
            quote = quote[:177].rstrip() + "..."

        # Count pain points from negative reviews, and neutral reviews with concrete complaints
        if sentiment in ("negative", "neutral"):
            for cat in clean_cats:
                # Skip neutral "Khác" unless it's negative
                if sentiment == "neutral" and cat == "Khác":
                    continue
                pain_counter[cat] += 1
                if quote and quote not in pain_quotes[cat] and len(pain_quotes[cat]) < 3:
                    pain_quotes[cat].append(quote)

        # Count praise points from positive reviews
        if sentiment == "positive":
            for cat in clean_cats:
                praise_counter[cat] += 1
                if quote and quote not in praise_quotes[cat] and len(praise_quotes[cat]) < 3:
                    praise_quotes[cat].append(quote)

        enriched_reviews.append(
            {
                "review_id": rid,
                "rating": row.get("rating"),
                "created_at": row.get("created_at", ""),
                "author": row.get("author", ""),
                "variant": row.get("variant", ""),
                "comment": row["comment"],
                "sentiment": sentiment,
                "categories": clean_cats,
                "key_quote": quote,
                "summary_point": item.summary_point,
                "images": list(row.get("images") or []),
            }
        )

    negative_count = sentiment_counter.get("negative", 0)
    pain_total_mentions = sum(pain_counter.values())

    pain_points = [
        {
            "category": cat,
            "count": count,
            "percentage": _pct(count, valid_count),
            "quotes": pain_quotes[cat],
        }
        for cat, count in pain_counter.most_common()
    ]

    praise_points = [
        {
            "category": cat,
            "count": count,
            "percentage": _pct(count, valid_count),
            "quotes": praise_quotes[cat],
        }
        for cat, count in praise_counter.most_common()
    ]

    sentiments = [
        {
            "key": key,
            "label": SENTIMENT_LABELS[key],
            "count": sentiment_counter.get(key, 0),
            "percentage": _pct(sentiment_counter.get(key, 0), valid_count),
        }
        for key in ("positive", "neutral", "negative")
    ]

    actionable_pains = [p for p in pain_points if p["category"] != "Khác"]
    top_pain = actionable_pains[0] if actionable_pains else (pain_points[0] if pain_points else None)
    if top_pain is not None:
        top_pain_name = top_pain["category"]
        top_pain_count = top_pain["count"]
        top_pain_pct = top_pain["percentage"]
    else:
        top_pain_name = "Chưa ghi nhận lỗi nổi bật"
        top_pain_count = 0
        top_pain_pct = 0.0

    # Count star ratings and variant-level complaints purely in Python for richer AI context
    rating_counts_counter: Counter[str] = Counter()
    variant_stats: dict[str, dict[str, Any]] = {}
    for er in enriched_reviews:
        if er["rating"] is not None:
            rating_counts_counter[str(er["rating"])] += 1
        var_name = str(er.get("variant") or "").strip()
        if var_name:
            entry = variant_stats.setdefault(var_name, {"total": 0, "negative": 0, "cats": Counter()})
            entry["total"] += 1
            if er["sentiment"] == "negative":
                entry["negative"] += 1
                for c in er["categories"]:
                    entry["cats"][c] += 1

    variant_risks = [
        {
            "variant": name,
            "total": info["total"],
            "negative_count": info["negative"],
            "negative_pct": _pct(info["negative"], info["total"]),
            "top_issue": info["cats"].most_common(1)[0][0] if info["cats"] else "",
        }
        for name, info in variant_stats.items()
        if info["negative"] > 0
    ]
    variant_risks.sort(key=lambda item: (item["negative_count"], item["negative_pct"]), reverse=True)

    # Also compute share of total mentions for LLM prompt context
    pain_share_note = [
        {
            "category": p["category"],
            "count": p["count"],
            "pct_of_valid_reviews": p["percentage"],
            "pct_of_complaints": _pct(p["count"], pain_total_mentions),
            "sample_quotes": p["quotes"][:3],
        }
        for p in pain_points
    ]

    praise_context = [
        {
            "category": p["category"],
            "count": p["count"],
            "percentage": p["percentage"],
            "pct_of_valid_reviews": p["percentage"],
            "sample_quotes": p["quotes"][:3],
        }
        for p in praise_points[:5]
    ]

    kpis = {
        "total_reviews": total_input_count,
        "valid_reviews": valid_count,
        "spam_filtered_count": spam_count,
        "spam_filtered_pct": _pct(spam_count, total_input_count),
        "negative_count": negative_count,
        "negative_pct": _pct(negative_count, valid_count),
        "top_pain_point": top_pain_name,
        "top_pain_point_count": top_pain_count,
        "top_pain_point_pct": top_pain_pct,
    }

    return {
        "kpis": kpis,
        "pain_points": pain_points,
        "praise_points": praise_points,
        "sentiments": sentiments,
        "reviews": enriched_reviews,
        "filtered_spam": spam_rows,
        "trends": build_trend_analysis(enriched_reviews),
        "_report_context": {
            "total_reviews": total_input_count,
            "valid_reviews": valid_count,
            "spam_filtered_count": spam_count,
            "spam_filtered_pct": kpis["spam_filtered_pct"],
            "rating_counts": dict(sorted(rating_counts_counter.items())),
            "sentiments": sentiments,
            "pain_points": pain_share_note,
            "praise_points": praise_context,
            "variant_risks": variant_risks[:5],
        },
    }


def compute_health_score_py(result: AnalysisResult) -> int:
    """Deterministic 0-100 health score matching the frontend analytics utility."""
    neg_pct = float(result.kpis.negative_pct)
    top_pain_pct = float(result.kpis.top_pain_point_pct)
    rated = [
        int(r.rating)
        for r in result.reviews
        if r.rating is not None and 1 <= int(r.rating) <= 5
    ]
    avg_star = (sum(rated) / len(rated)) if rated else None
    score = 100.0 - neg_pct * 1.15 - max(0.0, top_pain_pct - 15.0) * 0.45
    if avg_star is not None:
        star_score = (avg_star / 5.0) * 100.0
        score = score * 0.65 + star_score * 0.35
    return max(12, min(99, int(round(score))))


def aggregate_market_sessions(sessions: list[AnalysisResult]) -> dict[str, Any]:
    """Pure Python cross-competitor aggregation across 2-5 saved product reports."""
    n = len(sessions)
    total_reviews = sum(s.kpis.total_reviews for s in sessions)
    total_valid = sum(s.kpis.valid_reviews for s in sessions)
    total_spam = sum(s.kpis.spam_filtered_count for s in sessions)
    total_negative = sum(s.kpis.negative_count for s in sessions)
    avg_negative_pct = _pct(total_negative, total_valid)

    competitors: list[dict[str, Any]] = []
    pain_by_cat: dict[str, dict[str, Any]] = {}
    praise_by_cat: dict[str, dict[str, Any]] = {}

    for idx, sess in enumerate(sessions, start=1):
        title = (sess.product_title or "").strip() or f"Đối thủ #{idx}"
        competitors.append(
            {
                "session_id": sess.session_id,
                "product_title": title,
                "source_url": sess.source_url,
                "total_reviews": sess.kpis.total_reviews,
                "valid_reviews": sess.kpis.valid_reviews,
                "negative_pct": sess.kpis.negative_pct,
                "health_score": compute_health_score_py(sess),
                "top_pain_point": sess.kpis.top_pain_point,
                "top_pain_point_pct": sess.kpis.top_pain_point_pct,
            }
        )

        for p in sess.pain_points:
            entry = pain_by_cat.setdefault(
                p.category,
                {
                    "affected": 0,
                    "mentions": 0,
                    "max_pct": 0.0,
                    "quotes": [],
                    "cells": {},
                },
            )
            if p.count > 0:
                entry["affected"] += 1
            entry["mentions"] += p.count
            entry["max_pct"] = max(entry["max_pct"], float(p.percentage))
            entry["cells"][sess.session_id] = {
                "session_id": sess.session_id,
                "product_title": title,
                "count": p.count,
                "percentage": float(p.percentage),
            }
            for q in p.quotes[:2]:
                clean_q = q.strip()
                if clean_q and clean_q not in entry["quotes"] and len(entry["quotes"]) < 4:
                    entry["quotes"].append(clean_q)

        for pr in sess.praise_points:
            entry = praise_by_cat.setdefault(
                pr.category,
                {
                    "affected": 0,
                    "mentions": 0,
                    "quotes": [],
                },
            )
            if pr.count > 0:
                entry["affected"] += 1
            entry["mentions"] += pr.count
            for q in pr.quotes[:2]:
                clean_q = q.strip()
                if clean_q and clean_q not in entry["quotes"] and len(entry["quotes"]) < 4:
                    entry["quotes"].append(clean_q)

    market_pains: list[dict[str, Any]] = []
    for cat, info in pain_by_cat.items():
        cells = []
        for comp in competitors:
            cell = info["cells"].get(
                comp["session_id"],
                {
                    "session_id": comp["session_id"],
                    "product_title": comp["product_title"],
                    "count": 0,
                    "percentage": 0.0,
                },
            )
            cells.append(cell)
        market_pains.append(
            {
                "category": cat,
                "affected_competitors": info["affected"],
                "total_competitors": n,
                "total_mentions": info["mentions"],
                "market_pct": _pct(info["mentions"], total_valid),
                "max_competitor_pct": round(info["max_pct"], 1),
                "quotes": info["quotes"],
                "per_competitor": cells,
            }
        )
    market_pains.sort(
        key=lambda row: (
            row["category"] != "Khác",
            row["affected_competitors"],
            row["total_mentions"],
            row["market_pct"],
        ),
        reverse=True,
    )

    market_praises: list[dict[str, Any]] = []
    for cat, info in praise_by_cat.items():
        market_praises.append(
            {
                "category": cat,
                "affected_competitors": info["affected"],
                "total_competitors": n,
                "total_mentions": info["mentions"],
                "market_pct": _pct(info["mentions"], total_valid),
                "quotes": info["quotes"],
            }
        )
    market_praises.sort(
        key=lambda row: (row["affected_competitors"], row["total_mentions"], row["market_pct"]),
        reverse=True,
    )

    return {
        "competitor_count": n,
        "total_reviews": total_reviews,
        "total_valid_reviews": total_valid,
        "total_spam_filtered": total_spam,
        "avg_negative_pct": avg_negative_pct,
        "competitors": competitors,
        "market_pains": market_pains,
        "market_praises": market_praises,
        "_llm_context": {
            "competitor_count": n,
            "total_reviews": total_reviews,
            "total_valid_reviews": total_valid,
            "total_spam_filtered": total_spam,
            "avg_negative_pct": avg_negative_pct,
            "competitors": [
                {
                    "product_title": c["product_title"],
                    "valid_reviews": c["valid_reviews"],
                    "negative_pct": c["negative_pct"],
                    "health_score": c["health_score"],
                    "top_pain_point": c["top_pain_point"],
                }
                for c in competitors
            ],
            "systemic_market_pains": [
                {
                    "category": p["category"],
                    "affected_competitors": f"{p['affected_competitors']}/{p['total_competitors']}",
                    "total_mentions": p["total_mentions"],
                    "market_pct": p["market_pct"],
                    "sample_quotes": p["quotes"][:4],
                }
                for p in market_pains[:6]
            ],
            "top_buying_triggers": [
                {
                    "category": p["category"],
                    "affected_competitors": f"{p['affected_competitors']}/{p['total_competitors']}",
                    "total_mentions": p["total_mentions"],
                    "market_pct": p["market_pct"],
                    "sample_quotes": p["quotes"][:2],
                }
                for p in market_praises[:4]
            ],
        },
    }
