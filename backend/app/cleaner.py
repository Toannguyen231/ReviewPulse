"""Pure Python parsing and spam/coin-farming review cleaner (0 AI tokens used)."""

from __future__ import annotations

import io
import re
from zipfile import BadZipFile, ZipFile
from pathlib import Path
from typing import Any

import pandas as pd

MAX_ROWS = 3000
MAX_COLUMNS = 64
MAX_UPLOAD = 5 * 1024 * 1024

COMMENT_ALIASES = [
    "comment",
    "bình luận",
    "binh luan",
    "nội dung",
    "noi dung",
    "noidung",
    "review",
    "content",
    "đánh giá",
    "danh gia",
    "feedback",
    "text",
    "nhan xet",
    "nhận xét",
]
RATING_ALIASES = [
    "rating",
    "số sao",
    "so sao",
    "sao",
    "star",
    "stars",
    "diem",
    "điểm",
    "score",
]
DATE_ALIASES = ["created_at", "ngày", "ngay", "date", "time", "thời gian", "ngay_danh_gia"]
AUTHOR_ALIASES = ["author", "người mua", "nguoi mua", "user", "username", "khach", "tên"]
VARIANT_ALIASES = ["variant", "phân loại", "phan loai", "sku", "loại hàng", "color_size"]
ID_ALIASES = ["review_id", "id", "ma", "mã"]

UNOPENED_SPAM_REGEX = re.compile(
    r"(chưa\s*mở\s*ra\s*xem|chua\s*mo\s*ra\s*xem|"
    r"chưa\s*(?:kịp\s*)?mặc\s*thử|chua\s*(?:kip\s*)?mac\s*thu|"
    r"chưa\s*(?:kịp\s*)?dùng\s*thử|chua\s*(?:kip\s*)?dung\s*thu|"
    r"chưa\s*khui|chua\s*khui|chưa\s*bóc\s*hàng|chua\s*boc\s*hang|"
    r"chưa\s*dùng\s*nhưng\s*vẫn\s*cho\s*5\s*sao)",
    re.IGNORECASE,
)

COIN_SPAM_REGEX = re.compile(
    r"(nhận\s*xu|nhan\s*xu|kiếm\s*xu|kiem\s*xu|lấy\s*\d*\s*xu|lay\s*\d*\s*xu|"
    r"săn\s*xu|san\s*xu|mang\s*tính\s*chất\s*minh\s*họa|mang\s*tinh\s*chat\s*minh\s*hoa|"
    r"hình\s*ảnh\s*(?:chỉ\s*)?mang\s*tính\s*chất|hinh\s*anh\s*(?:chi\s*)?mang\s*tinh\s*chat|"
    r"video\s*(?:chỉ\s*)?mang\s*tính\s*chất|video\s*(?:chi\s*)?mang\s*tinh\s*chat|"
    r"đánh\s*giá\s*(?:để\s*)?nhận\s*(?:xu|quà)?|danh\s*gia\s*(?:de\s*)?nhan)",
    re.IGNORECASE,
)

GENERIC_FILLER_REGEX = re.compile(
    r"^(?:sản phẩm ok|san pham ok|ok|tốt|tot|đẹp|dep|"
    r"giao hàng bình thường|giao hang binh thuong|giao hàng nhanh|giao hang nhanh|"
    r"chất lượng ổn|ổn|bình thường|shop nhiệt tình)$",
    re.IGNORECASE,
)

REPEATED_CHAR_REGEX = re.compile(r"(.)\1{4,}", re.IGNORECASE)
LEADING_RATING_REGEX = re.compile(
    r"^\s*(?:\[(\d)\s*(?:sao|\*)?\]|(\d)\s*(?:sao|\*)\s*[:\-|]|(\d)\s*\|)\s*(.+)$",
    re.IGNORECASE,
)


def _normalize_col_name(name: str) -> str:
    return re.sub(r"\s+", " ", str(name).strip().lower())


def _find_column(columns: list[str], aliases: list[str]) -> str | None:
    normalized = {_normalize_col_name(c): c for c in columns}
    for alias in aliases:
        if alias in normalized:
            return normalized[alias]
    for norm_col, orig_col in normalized.items():
        for alias in aliases:
            if alias in norm_col:
                return orig_col
    return None


def _safe_rating(value: Any) -> int | None:
    if value is None or (isinstance(value, float) and pd.isna(value)):
        return None
    text = str(value).strip()
    if not text:
        return None
    match = re.search(r"[1-5]", text)
    if match:
        return int(match.group(0))
    return None


def _clean_cell(value: Any) -> str:
    if value is None or (isinstance(value, float) and pd.isna(value)):
        return ""
    return str(value).strip()


def _dataframe_to_rows(df: pd.DataFrame) -> list[dict[str, Any]]:
    if len(df) > MAX_ROWS or not 1 <= len(df.columns) <= MAX_COLUMNS:
        raise ValueError("Mỗi tệp hỗ trợ tối đa 3.000 đánh giá và 64 cột.")
    columns = [str(c) for c in df.columns]
    df = df.copy()
    df.columns = columns

    comment_col = _find_column(columns, COMMENT_ALIASES)
    if comment_col is None:
        if len(columns) == 1:
            comment_col = columns[0]
        else:
            # Choose the column with the longest average text length
            best_col = columns[0]
            best_len = -1.0
            for c in columns:
                avg_len = df[c].dropna().astype(str).str.len().mean()
                if pd.notna(avg_len) and avg_len > best_len:
                    best_len = float(avg_len)
                    best_col = c
            comment_col = best_col

    rating_col = _find_column(columns, RATING_ALIASES)
    date_col = _find_column(columns, DATE_ALIASES)
    author_col = _find_column(columns, AUTHOR_ALIASES)
    variant_col = _find_column(columns, VARIANT_ALIASES)
    id_col = _find_column(columns, ID_ALIASES)

    rows: list[dict[str, Any]] = []
    for idx, record in df.iterrows():
        comment = _clean_cell(record[comment_col])
        review_id = _clean_cell(record[id_col]) if id_col else f"R{int(idx) + 1:03d}"
        if not review_id:
            review_id = f"R{int(idx) + 1:03d}"
        rows.append(
            {
                "review_id": review_id,
                "rating": _safe_rating(record[rating_col]) if rating_col else None,
                "created_at": _clean_cell(record[date_col]) if date_col else "",
                "author": _clean_cell(record[author_col]) if author_col else "",
                "variant": _clean_cell(record[variant_col]) if variant_col else "",
                "comment": comment,
            }
        )
    return rows


def parse_uploaded_bytes(filename: str, content: bytes) -> list[dict[str, Any]]:
    """Parse uploaded CSV or Excel bytes entirely in memory (safe for non-ASCII paths)."""
    ext = Path(filename).suffix.lower()
    if len(content) > MAX_UPLOAD:
        raise ValueError("Tệp đánh giá vượt quá 5 MB.")
    if ext == ".xlsx":
        try:
            with ZipFile(io.BytesIO(content)) as workbook:
                if (len(workbook.infolist()) > 500 or
                        sum(i.file_size for i in workbook.infolist()) > 32 * 1024 * 1024):
                    raise ValueError("Tệp Excel quá lớn sau khi giải nén. Vui lòng chuyển thành CSV.")
        except BadZipFile:
            raise ValueError("Tệp XLSX không hợp lệ.") from None
        df = pd.read_excel(io.BytesIO(content), nrows=MAX_ROWS + 1, engine="openpyxl")
        return _dataframe_to_rows(df)

    if ext == ".csv" or ext == "":
        for encoding in ("utf-8-sig", "utf-8", "cp1258", "latin1"):
            try:
                text = content.decode(encoding)
            except UnicodeDecodeError:
                continue
            try:
                df = pd.read_csv(io.StringIO(text), nrows=MAX_ROWS + 1)
            except (pd.errors.ParserError, pd.errors.EmptyDataError):
                raise ValueError("Không đọc được CSV. Kiểm tra tiêu đề và dấu phân cách.") from None
            return _dataframe_to_rows(df)
        raise ValueError("Hãy lưu tệp CSV ở định dạng UTF-8.")

    raise ValueError(
        f"Định dạng file '{ext}' chưa được hỗ trợ. Vui lòng dùng file .csv hoặc .xlsx."
    )


def parse_csv_path(csv_path: Path) -> list[dict[str, Any]]:
    """Read a local UTF-8 CSV file safely even when parent folders contain Unicode chars."""
    raw_bytes = csv_path.read_bytes()
    return parse_uploaded_bytes(csv_path.name, raw_bytes)


def parse_raw_text(raw_text: str) -> list[dict[str, Any]]:
    """Parse pasted lines of comments; optionally extract leading star ratings."""
    rows: list[dict[str, Any]] = []
    idx = 0
    for line in raw_text.splitlines():
        cleaned = line.strip()
        if not cleaned:
            continue
        idx += 1
        rating: int | None = None
        comment = cleaned
        match = LEADING_RATING_REGEX.match(cleaned)
        if match:
            star_str = match.group(1) or match.group(2) or match.group(3)
            rating = int(star_str) if star_str else None
            comment = match.group(4).strip()
        rows.append(
            {
                "review_id": f"R{idx:03d}",
                "rating": rating,
                "created_at": "",
                "author": "",
                "variant": "",
                "comment": comment,
            }
        )
    return rows


def _normalize_for_dedup(text: str) -> str:
    lowered = text.lower().strip()
    lowered = re.sub(r"[^\w\s]", "", lowered, flags=re.UNICODE)
    lowered = re.sub(r"\s+", " ", lowered)
    return lowered


def _has_substantive_feedback_beyond_coin_phrase(comment: str) -> bool:
    """Return True when a long review has real product feedback after stripping coin disclaimers."""
    if len(comment.strip()) < 85:
        return False

    clauses = re.split(r"[.!?;,\n]+", comment)
    kept_clauses: list[str] = []
    for clause in clauses:
        cleaned = clause.strip()
        if not cleaned:
            continue
        if COIN_SPAM_REGEX.search(cleaned):
            continue
        if GENERIC_FILLER_REGEX.match(cleaned):
            continue
        kept_clauses.append(cleaned)

    remaining = " ".join(kept_clauses).strip()
    remaining_alnum = re.sub(r"[\W_]+", "", remaining, flags=re.UNICODE)
    remaining_words = remaining.split()
    return len(remaining_alnum) >= 35 and len(remaining_words) >= 8


def filter_spam_reviews(
    raw_rows: list[dict[str, Any]],
) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    """Deterministically remove empty, too-short, gibberish, coin-farming, and duplicate reviews."""
    valid_rows: list[dict[str, Any]] = []
    spam_rows: list[dict[str, Any]] = []
    seen_normalized: set[str] = set()

    for row in raw_rows:
        comment = (row.get("comment") or "").strip()
        rid = str(row.get("review_id") or "")
        rating = row.get("rating")

        # Strip punctuation and spaces to evaluate real character length
        alnum_text = re.sub(r"[\W_]+", "", comment, flags=re.UNICODE)
        if len(alnum_text) < 8:
            spam_rows.append(
                {
                    "review_id": rid,
                    "rating": rating,
                    "comment": comment if comment else "(Trống)",
                    "reason": "Nội dung quá ngắn (< 8 ký tự)",
                }
            )
            continue

        # Detect repeated-character gibberish like "okkkkkkkkkk" or "aaaaaaaaaa"
        words = comment.split()
        if (REPEATED_CHAR_REGEX.search(comment) and len(words) < 3) or (
            len(words) == 1 and len(alnum_text) < 15
        ):
            spam_rows.append(
                {
                    "review_id": rid,
                    "rating": rating,
                    "comment": comment,
                    "reason": "Ký tự lặp vô nghĩa",
                }
            )
            continue

        # Always filter admissions of not having opened or tried the product
        if UNOPENED_SPAM_REGEX.search(comment):
            spam_rows.append(
                {
                    "review_id": rid,
                    "rating": rating,
                    "comment": comment,
                    "reason": "Bình luận cày xu (chưa sử dụng sản phẩm)",
                }
            )
            continue

        # Detect Shopee/TikTok Shop coin-farming comments, keeping long substantive feedback
        if COIN_SPAM_REGEX.search(comment) and not _has_substantive_feedback_beyond_coin_phrase(
            comment
        ):
            spam_rows.append(
                {
                    "review_id": rid,
                    "rating": rating,
                    "comment": comment,
                    "reason": "Bình luận cày xu / minh họa",
                }
            )
            continue

        # Exact normalized duplicate check
        norm_key = _normalize_for_dedup(comment)
        if norm_key in seen_normalized:
            spam_rows.append(
                {
                    "review_id": rid,
                    "rating": rating,
                    "comment": comment,
                    "reason": "Trùng lặp nội dung",
                }
            )
            continue

        seen_normalized.add(norm_key)
        valid_rows.append(row)

    return valid_rows, spam_rows
