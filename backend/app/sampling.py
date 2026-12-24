"""Choose review text for Gemini independently of the population used for statistics."""

from collections import Counter, defaultdict, deque
from random import Random
from typing import Any

from .ai_service import classify_batch_demo
from .limits import plan_limits


def prepare_sample(rows: list[dict[str, Any]], plan: str, *, has_credits: bool = False):
    caps = plan_limits(plan, has_credits=has_credits)
    count_limit, remaining_chars = caps["max_reviews"], caps["max_chars"]

    def size(row):
        return len(str(row["review_id"])) + len(row["comment"])

    if len(rows) <= count_limit and sum(map(size, rows)) <= remaining_chars:
        return rows, {}

    # Rotate through star groups, including unrated reviews. Shuffle within each
    # group so a large collection does not always contribute its earliest page.
    groups = defaultdict(list)
    for row in rows:
        groups[row.get("rating")].append(row)
    rng = Random(0)
    queue = deque(groups.values())
    for group in queue:
        rng.shuffle(group)
    sample = []
    while queue and len(sample) < count_limit:
        group = queue.popleft()
        row = group.pop()
        cost = size(row)
        if cost <= remaining_chars:
            sample.append(row)
            remaining_chars -= cost
        if group:
            queue.append(group)
    chosen = {row["review_id"] for row in sample}
    local = classify_batch_demo([row for row in rows if row["review_id"] not in chosen])
    return sample, {item.review_id: item for item in local}


def rating_counts(rows):
    return dict(Counter(str(row.get("rating") or "unknown") for row in rows))


def report_context(aggregate, sampled: bool):
    context = aggregate["_report_context"]
    if not sampled:
        return context
    # Counts may cover rows outside the sample. Never send their raw quotes
    # back to Gemini via the report-generation prompt.
    return {
        **context,
        "pain_points": [{**item, "sample_quotes": []} for item in context["pain_points"]],
        "praise_points": [{**item, "sample_quotes": [], "quotes": []} for item in context["praise_points"]],
    }
