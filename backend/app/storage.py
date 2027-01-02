"""Shop-owned persistence. Only the authenticated API supplies user_id."""

from __future__ import annotations

import hmac
import json
import os
import secrets
import sqlite3
import time
import uuid
from contextlib import closing, contextmanager
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Callable, Iterator, Literal, Sequence

import psycopg
from psycopg import sql
from psycopg.rows import dict_row

from .schemas import (
    DEFAULT_URGENT_KEYWORDS,
    AdminOrderItem,
    AdminProcessOrderInput,
    AdminSystemSettings,
    AdminUpdateUserInput,
    AlertConfigInput,
    AlertLogItem,
    AnalysisResult,
    BillingOrderItem,
    BillingSettingsInput,
    CreateBillingOrderInput,
    MarketAnalyzeResponse,
    MonitoredProductItem,
    PromoCodeCreateInput,
    PromoCodeItem,
    PromoPreviewResponse,
    RedeemCodeResponse,
    SystemAnnouncementResponse,
)

VIETNAM_TZ = timezone(timedelta(hours=7))

BACKEND_DIR = Path(__file__).resolve().parent.parent
MAX_STORED_SESSIONS = 100
MAX_STORED_MARKET_REPORTS = 30
POSTGRES_SCHEMA = "reviewpulse"
CREDIT_PACK_CREDITS = 30
CREDIT_PACK_TERM_DAYS = 180
DEFAULT_CREDIT_PACK_PRICE_VND = 99000


def configured_admin_id() -> str:
    """Only an explicitly selected, existing user ID can administer the service."""
    return os.getenv("ADMIN_USER_ID", "").strip()


def effective_user_plan(raw_plan: str, expires_at: int, now_ts: int | None = None) -> str:
    plan = raw_plan if raw_plan in ("free", "pro", "business") else "free"
    if plan == "free":
        return "free"
    now = int(time.time()) if now_ts is None else now_ts
    if expires_at <= now:
        return "free"
    return plan


def effective_credit_balance(
    raw_balance: int, expires_at: int, now_ts: int | None = None,
) -> tuple[int, int]:
    balance = int(raw_balance or 0)
    exp = int(expires_at or 0)
    if balance <= 0:
        return 0, 0
    now = int(time.time()) if now_ts is None else now_ts
    if exp > 0 and exp <= now:
        return 0, 0
    return balance, exp


def get_db_path() -> Path:
    override = os.getenv("REVIEWPULSE_DB_PATH", "").strip()
    path = Path(override) if override else BACKEND_DIR / "data" / "reviewpulse.db"
    path.parent.mkdir(parents=True, exist_ok=True)
    return path


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


class Database:
    """Both drivers use the same parameterized statements with different placeholders."""

    def __init__(self, conn: sqlite3.Connection | psycopg.Connection):
        self.conn = conn
        self.postgres = isinstance(conn, psycopg.Connection)

    def execute(self, statement: str, params: tuple = ()):
        if self.postgres:
            statement = statement.replace("?", "%s")
        return self.conn.execute(statement, params)


@contextmanager
def _connect() -> Iterator[Database]:
    url = os.getenv("DATABASE_URL", "").strip()
    if url:
        if not url.startswith(("postgresql://", "postgres://")):
            raise RuntimeError("DATABASE_URL phải là URL PostgreSQL.")
        # Compatible with transaction-pooling endpoints (Neon/Supabase).
        with psycopg.connect(url, row_factory=dict_row, connect_timeout=10, prepare_threshold=None) as conn:
            # Never create shop data in a schema exposed through Supabase's public Data API.
            conn.execute(sql.SQL("SET LOCAL search_path TO {}").format(sql.Identifier(POSTGRES_SCHEMA)))
            yield Database(conn)
    else:
        with closing(sqlite3.connect(get_db_path(), timeout=10.0)) as conn:
            conn.row_factory = sqlite3.Row
            conn.execute("PRAGMA foreign_keys = ON")
            with conn:
                yield Database(conn)


def _migrate_sqlite_check_constraints() -> None:
    """Upgrade legacy SQLite CHECK constraints on billing_orders and promo_codes safely."""
    url = os.getenv("DATABASE_URL", "").strip()
    if url:
        return
    db_path = get_db_path()
    if not db_path.exists():
        return
    with closing(sqlite3.connect(db_path, timeout=10.0)) as conn:
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA foreign_keys = OFF")
        with conn:
            conn.execute("BEGIN IMMEDIATE")
            bo_row = conn.execute(
                "SELECT sql FROM sqlite_master WHERE type='table' AND name='billing_orders'"
            ).fetchone()
            if bo_row and bo_row["sql"] and "'credit_pack'" not in bo_row["sql"]:
                cols = {c["name"] for c in conn.execute("PRAGMA table_info(billing_orders)").fetchall()}
                conn.execute("DROP INDEX IF EXISTS billing_orders_user")
                conn.execute("DROP INDEX IF EXISTS billing_orders_status")
                conn.execute("DROP INDEX IF EXISTS transfer_ref")
                conn.execute("ALTER TABLE billing_orders RENAME TO _legacy_billing_orders_v2")
                conn.execute("""
                    CREATE TABLE billing_orders (
                        order_code TEXT PRIMARY KEY,
                        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
                        user_email TEXT NOT NULL DEFAULT '',
                        target_plan TEXT NOT NULL CHECK (target_plan IN ('pro','business','credit_pack')),
                        amount_vnd INTEGER NOT NULL CHECK (amount_vnd > 0),
                        months INTEGER NOT NULL CHECK (months BETWEEN 1 AND 12),
                        credits_granted INTEGER NOT NULL DEFAULT 0,
                        status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
                        created_at TEXT NOT NULL,
                        processed_at TEXT NOT NULL DEFAULT '',
                        note TEXT NOT NULL DEFAULT '',
                        transaction_ref TEXT,
                        entitlement_expires_at BIGINT NOT NULL DEFAULT 0,
                        promo_code TEXT NOT NULL DEFAULT '',
                        discount_vnd INTEGER NOT NULL DEFAULT 0,
                        bank_id TEXT NOT NULL DEFAULT '',
                        account_no TEXT NOT NULL DEFAULT '',
                        account_name TEXT NOT NULL DEFAULT ''
                    )
                """)
                copy_cols = [
                    c for c in (
                        "order_code", "user_id", "user_email", "target_plan", "amount_vnd", "months",
                        "credits_granted", "status", "created_at", "processed_at", "note",
                        "transaction_ref", "entitlement_expires_at", "promo_code", "discount_vnd",
                        "bank_id", "account_no", "account_name",
                    )
                    if c in cols
                ]
                col_list = ", ".join(copy_cols)
                conn.execute(f"INSERT INTO billing_orders ({col_list}) SELECT {col_list} FROM _legacy_billing_orders_v2")
                conn.execute("DROP TABLE _legacy_billing_orders_v2")

            pc_row = conn.execute(
                "SELECT sql FROM sqlite_master WHERE type='table' AND name='promo_codes'"
            ).fetchone()
            if pc_row and pc_row["sql"] and "'gift_credits'" not in pc_row["sql"]:
                cols = {c["name"] for c in conn.execute("PRAGMA table_info(promo_codes)").fetchall()}
                conn.execute("ALTER TABLE promo_codes RENAME TO _legacy_promo_codes_v2")
                conn.execute("""
                    CREATE TABLE promo_codes (
                        code TEXT PRIMARY KEY,
                        kind TEXT NOT NULL CHECK (kind IN ('gift_plan','gift_credits','discount_pct')),
                        target_plan TEXT NOT NULL DEFAULT 'pro' CHECK (target_plan IN ('pro','business','credit_pack','any')),
                        duration_days INTEGER NOT NULL DEFAULT 7,
                        credit_amount INTEGER NOT NULL DEFAULT 0,
                        discount_pct INTEGER NOT NULL DEFAULT 0,
                        max_uses INTEGER NOT NULL DEFAULT 50,
                        used_count INTEGER NOT NULL DEFAULT 0,
                        expires_at BIGINT NOT NULL DEFAULT 0,
                        is_active INTEGER NOT NULL DEFAULT 1,
                        description TEXT NOT NULL DEFAULT '',
                        created_at TEXT NOT NULL
                    )
                """)
                copy_cols = [
                    c for c in (
                        "code", "kind", "target_plan", "duration_days", "credit_amount", "discount_pct",
                        "max_uses", "used_count", "expires_at", "is_active", "description", "created_at",
                    )
                    if c in cols
                ]
                col_list = ", ".join(copy_cols)
                conn.execute(f"INSERT INTO promo_codes ({col_list}) SELECT {col_list} FROM _legacy_promo_codes_v2")
                conn.execute("DROP TABLE _legacy_promo_codes_v2")


def init_db() -> None:
    """Run once at startup. Preserve unowned v2.0 SQLite data outside the live tables."""
    _migrate_sqlite_check_constraints()
    with _connect() as db:
        if db.postgres:
            db.execute("SELECT pg_advisory_xact_lock(748620934)")
            db.conn.execute(
                sql.SQL("CREATE SCHEMA IF NOT EXISTS {}").format(sql.Identifier(POSTGRES_SCHEMA))
            )
            identity = "BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY"
        else:
            db.execute("BEGIN IMMEDIATE")
            for table in ("analysis_sessions", "alert_settings", "alert_logs"):
                columns = db.execute(f"PRAGMA table_info({table})").fetchall()
                if columns and "user_id" not in {col["name"] for col in columns}:
                    db.execute(f"ALTER TABLE {table} RENAME TO legacy_{table}")
            identity = "INTEGER PRIMARY KEY AUTOINCREMENT"

        db.execute("""
            CREATE TABLE IF NOT EXISTS users (
                id TEXT PRIMARY KEY,
                email TEXT NOT NULL UNIQUE,
                password_hash TEXT NOT NULL,
                created_at TEXT NOT NULL,
                role TEXT NOT NULL DEFAULT 'user',
                plan TEXT NOT NULL DEFAULT 'free',
                plan_expires_at BIGINT NOT NULL DEFAULT 0,
                is_active INTEGER NOT NULL DEFAULT 1
            )
        """)
        if db.postgres:
            db.execute("ALTER TABLE users ADD COLUMN IF NOT EXISTS google_sub TEXT")
            db.execute("ALTER TABLE users ADD COLUMN IF NOT EXISTS role TEXT NOT NULL DEFAULT 'user'")
            db.execute("ALTER TABLE users ADD COLUMN IF NOT EXISTS plan TEXT NOT NULL DEFAULT 'free'")
            db.execute("ALTER TABLE users ADD COLUMN IF NOT EXISTS plan_expires_at BIGINT NOT NULL DEFAULT 0")
            db.execute("ALTER TABLE users ADD COLUMN IF NOT EXISTS is_active INTEGER NOT NULL DEFAULT 1")
            db.execute("ALTER TABLE users ADD COLUMN IF NOT EXISTS admin_note TEXT NOT NULL DEFAULT ''")
            db.execute("ALTER TABLE users ADD COLUMN IF NOT EXISTS display_name TEXT NOT NULL DEFAULT ''")
            db.execute("ALTER TABLE users ADD COLUMN IF NOT EXISTS primary_platform TEXT NOT NULL DEFAULT 'Shopee'")
            db.execute("ALTER TABLE users ADD COLUMN IF NOT EXISTS industry TEXT NOT NULL DEFAULT ''")
            db.execute("ALTER TABLE users ADD COLUMN IF NOT EXISTS contact_phone TEXT NOT NULL DEFAULT ''")
            db.execute("ALTER TABLE users ADD COLUMN IF NOT EXISTS credit_balance INTEGER NOT NULL DEFAULT 0")
            db.execute("ALTER TABLE users ADD COLUMN IF NOT EXISTS credit_expires_at BIGINT NOT NULL DEFAULT 0")
        else:
            existing_user_cols = {c["name"] for c in db.execute("PRAGMA table_info(users)").fetchall()}
            if "google_sub" not in existing_user_cols:
                db.execute("ALTER TABLE users ADD COLUMN google_sub TEXT")
            if "role" not in existing_user_cols:
                db.execute("ALTER TABLE users ADD COLUMN role TEXT NOT NULL DEFAULT 'user'")
            if "plan" not in existing_user_cols:
                db.execute("ALTER TABLE users ADD COLUMN plan TEXT NOT NULL DEFAULT 'free'")
            if "plan_expires_at" not in existing_user_cols:
                db.execute("ALTER TABLE users ADD COLUMN plan_expires_at BIGINT NOT NULL DEFAULT 0")
            if "is_active" not in existing_user_cols:
                db.execute("ALTER TABLE users ADD COLUMN is_active INTEGER NOT NULL DEFAULT 1")
            if "admin_note" not in existing_user_cols:
                db.execute("ALTER TABLE users ADD COLUMN admin_note TEXT NOT NULL DEFAULT ''")
            if "display_name" not in existing_user_cols:
                db.execute("ALTER TABLE users ADD COLUMN display_name TEXT NOT NULL DEFAULT ''")
            if "primary_platform" not in existing_user_cols:
                db.execute("ALTER TABLE users ADD COLUMN primary_platform TEXT NOT NULL DEFAULT 'Shopee'")
            if "industry" not in existing_user_cols:
                db.execute("ALTER TABLE users ADD COLUMN industry TEXT NOT NULL DEFAULT ''")
            if "contact_phone" not in existing_user_cols:
                db.execute("ALTER TABLE users ADD COLUMN contact_phone TEXT NOT NULL DEFAULT ''")
            if "credit_balance" not in existing_user_cols:
                db.execute("ALTER TABLE users ADD COLUMN credit_balance INTEGER NOT NULL DEFAULT 0")
            if "credit_expires_at" not in existing_user_cols:
                db.execute("ALTER TABLE users ADD COLUMN credit_expires_at BIGINT NOT NULL DEFAULT 0")

        db.execute("CREATE UNIQUE INDEX IF NOT EXISTS google_subject ON users(google_sub)")
        db.execute("""
            CREATE TABLE IF NOT EXISTS auth_sessions (
                jti TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                expires_at BIGINT NOT NULL,
                scope TEXT NOT NULL DEFAULT 'dashboard',
                device_label TEXT NOT NULL DEFAULT '',
                created_at BIGINT NOT NULL DEFAULT 0
            )
        """)
        if db.postgres:
            db.execute("ALTER TABLE auth_sessions ADD COLUMN IF NOT EXISTS scope TEXT NOT NULL DEFAULT 'dashboard'")
            db.execute("ALTER TABLE auth_sessions ADD COLUMN IF NOT EXISTS device_label TEXT NOT NULL DEFAULT ''")
            db.execute("ALTER TABLE auth_sessions ADD COLUMN IF NOT EXISTS created_at BIGINT NOT NULL DEFAULT 0")
        else:
            existing_sess_cols = {c["name"] for c in db.execute("PRAGMA table_info(auth_sessions)").fetchall()}
            if "scope" not in existing_sess_cols:
                db.execute("ALTER TABLE auth_sessions ADD COLUMN scope TEXT NOT NULL DEFAULT 'dashboard'")
            if "device_label" not in existing_sess_cols:
                db.execute("ALTER TABLE auth_sessions ADD COLUMN device_label TEXT NOT NULL DEFAULT ''")
            if "created_at" not in existing_sess_cols:
                db.execute("ALTER TABLE auth_sessions ADD COLUMN created_at BIGINT NOT NULL DEFAULT 0")
        db.execute("""
            CREATE TABLE IF NOT EXISTS collection_submissions (
                session_id TEXT PRIMARY KEY, lease TEXT NOT NULL, expires_at BIGINT NOT NULL
            )
        """)
        db.execute("CREATE INDEX IF NOT EXISTS auth_expiry ON auth_sessions(expires_at)")
        db.execute("CREATE INDEX IF NOT EXISTS auth_user_expiry ON auth_sessions(user_id, expires_at)")
        db.execute("CREATE INDEX IF NOT EXISTS users_created ON users(created_at DESC)")
        db.execute("""
            CREATE TABLE IF NOT EXISTS usage_counters (
                scope TEXT NOT NULL, subject TEXT NOT NULL,
                expires_at BIGINT NOT NULL, used INTEGER NOT NULL CHECK (used > 0),
                PRIMARY KEY (scope, subject, expires_at)
            )
        """)
        db.execute("CREATE INDEX IF NOT EXISTS usage_expiry ON usage_counters(expires_at)")
        db.execute("""
            CREATE TABLE IF NOT EXISTS analysis_sessions (
                session_id TEXT PRIMARY KEY,
                user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                created_at TEXT NOT NULL, product_title TEXT NOT NULL,
                source_url TEXT NOT NULL, mode TEXT NOT NULL,
                total_reviews INTEGER NOT NULL, valid_reviews INTEGER NOT NULL,
                negative_pct REAL NOT NULL, top_pain_point TEXT NOT NULL,
                payload_json TEXT NOT NULL,
                sku_tag TEXT NOT NULL DEFAULT ''
            )
        """)
        if db.postgres:
            db.execute("ALTER TABLE analysis_sessions ADD COLUMN IF NOT EXISTS sku_tag TEXT NOT NULL DEFAULT ''")
        else:
            existing_as_cols = {c["name"] for c in db.execute("PRAGMA table_info(analysis_sessions)").fetchall()}
            if "sku_tag" not in existing_as_cols:
                db.execute("ALTER TABLE analysis_sessions ADD COLUMN sku_tag TEXT NOT NULL DEFAULT ''")
        db.execute("""
            CREATE INDEX IF NOT EXISTS shop_reports
            ON analysis_sessions(user_id, created_at DESC, session_id DESC)
        """)
        db.execute("CREATE INDEX IF NOT EXISTS sessions_created ON analysis_sessions(created_at DESC)")
        db.execute("""
            CREATE TABLE IF NOT EXISTS alert_settings (
                user_id TEXT NOT NULL PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
                enabled INTEGER NOT NULL DEFAULT 0, channel TEXT NOT NULL DEFAULT 'telegram',
                telegram_bot_token TEXT NOT NULL DEFAULT '', telegram_chat_id TEXT NOT NULL DEFAULT '',
                webhook_url TEXT NOT NULL DEFAULT '', negative_pct_threshold REAL NOT NULL DEFAULT 25.0,
                min_negative_reviews INTEGER NOT NULL DEFAULT 3,
                urgent_keywords_json TEXT NOT NULL DEFAULT '',
                updated_at TEXT NOT NULL
            )
        """)
        if db.postgres:
            db.execute("ALTER TABLE alert_settings ADD COLUMN IF NOT EXISTS urgent_keywords_json TEXT NOT NULL DEFAULT ''")
        else:
            existing_al_cols = {c["name"] for c in db.execute("PRAGMA table_info(alert_settings)").fetchall()}
            if "urgent_keywords_json" not in existing_al_cols:
                db.execute("ALTER TABLE alert_settings ADD COLUMN urgent_keywords_json TEXT NOT NULL DEFAULT ''")
        db.execute(f"""
            CREATE TABLE IF NOT EXISTS alert_logs (
                id {identity},
                user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                created_at TEXT NOT NULL, session_id TEXT NOT NULL,
                product_title TEXT NOT NULL, channel TEXT NOT NULL,
                status TEXT NOT NULL, summary_text TEXT NOT NULL
            )
        """)
        db.execute("CREATE INDEX IF NOT EXISTS shop_alerts ON alert_logs(user_id, id DESC)")
        db.execute("""
            CREATE TABLE IF NOT EXISTS monitored_products (
                user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                product_key TEXT NOT NULL,
                product_title TEXT NOT NULL,
                source_url TEXT NOT NULL DEFAULT '',
                seen_hashes_json TEXT NOT NULL DEFAULT '[]',
                seen_count INTEGER NOT NULL DEFAULT 0,
                last_checked_at TEXT NOT NULL DEFAULT '',
                last_new_count INTEGER NOT NULL DEFAULT 0,
                last_alert_count INTEGER NOT NULL DEFAULT 0,
                last_status TEXT NOT NULL DEFAULT '',
                last_note TEXT NOT NULL DEFAULT '',
                created_at TEXT NOT NULL,
                PRIMARY KEY (user_id, product_key)
            )
        """)
        db.execute("CREATE INDEX IF NOT EXISTS shop_monitored ON monitored_products(user_id, last_checked_at DESC)")
        db.execute("""
            CREATE TABLE IF NOT EXISTS verification_codes (
                purpose TEXT NOT NULL,
                target TEXT NOT NULL,
                code_hash TEXT NOT NULL,
                user_id TEXT NOT NULL DEFAULT '',
                attempts INTEGER NOT NULL DEFAULT 0,
                expires_at BIGINT NOT NULL,
                PRIMARY KEY (purpose, target)
            )
        """)
        db.execute("CREATE INDEX IF NOT EXISTS verification_expiry ON verification_codes(expires_at)")
        db.execute("""
            CREATE TABLE IF NOT EXISTS market_reports (
                report_id TEXT PRIMARY KEY,
                user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                created_at TEXT NOT NULL,
                niche_name TEXT NOT NULL,
                target_channel TEXT NOT NULL,
                competitor_count INTEGER NOT NULL,
                payload_json TEXT NOT NULL
            )
        """)
        db.execute("""
            CREATE INDEX IF NOT EXISTS shop_market_reports
            ON market_reports(user_id, created_at DESC, report_id DESC)
        """)
        db.execute("""
            CREATE TABLE IF NOT EXISTS public_shares (
                share_token TEXT PRIMARY KEY,
                user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                kind TEXT NOT NULL CHECK (kind IN ('session', 'market')),
                target_id TEXT NOT NULL,
                is_active INTEGER NOT NULL DEFAULT 1,
                view_count INTEGER NOT NULL DEFAULT 0,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL,
                UNIQUE (user_id, kind, target_id)
            )
        """)
        db.execute("CREATE INDEX IF NOT EXISTS public_shares_owner ON public_shares(user_id, kind, target_id)")
        _init_billing(db, identity)


def _take(db: Database, scope: str, subject: str, expires_at: int, limit: int, units: int = 1) -> bool:
    if not 1 <= units <= limit:
        return False
    row = db.execute(
        """INSERT INTO usage_counters (scope, subject, expires_at, used) VALUES (?, ?, ?, ?)
           ON CONFLICT(scope, subject, expires_at) DO UPDATE SET used = usage_counters.used + excluded.used
           WHERE usage_counters.used <= ? RETURNING used""",
        (scope, subject, expires_at, units, limit - units),
    ).fetchone()
    return row is not None


def reserve_usage(scope: str, subject: str, now: int, expires_at: int, limit: int) -> bool:
    with _connect() as db:
        db.execute("DELETE FROM usage_counters WHERE scope = ? AND expires_at <= ?", (scope, now))
        return _take(db, scope, subject, expires_at, limit)


class _ProjectFull(Exception):
    pass


def reserve_ai_usage(
    scope: str,
    user_id: str,
    expires_at: int,
    limit: int,
    project_limit: int,
    calls: int,
    *,
    now_ts: int | None = None,
    allow_credits: bool = True,
    project_expires_at: int | None = None,
) -> str:
    """Admit the whole job or roll back both reservations, including across workers.

    Uses periodic shop quota first (weekly for Free, daily for Pro/Business); if exhausted
    and allow_credits is True, atomically deducts 1 unexpired credit from users.credit_balance
    inside the same transaction. Project-wide Gemini budget always tracks the daily window.
    Returns: 'admitted' (periodic quota), 'admitted_credit' (credit pack), 'shop', or 'project'.
    """
    now = int(time.time()) if now_ts is None else now_ts
    proj_exp = expires_at if project_expires_at is None else project_expires_at
    source = "admitted"
    try:
        with _billing_write() as db:
            if not _take(db, scope, user_id, expires_at, limit):
                if not allow_credits:
                    return "shop"
                deducted = db.execute(
                    """UPDATE users
                       SET credit_balance = credit_balance - 1
                       WHERE id = ? AND is_active = 1 AND credit_balance > 0
                         AND (credit_expires_at = 0 OR credit_expires_at > ?)
                       RETURNING credit_balance""",
                    (user_id, now),
                ).fetchone()
                if not deducted:
                    return "shop"
                source = "admitted_credit"
            if not _take(db, "gemini_calls", "project", proj_exp, project_limit, calls):
                raise _ProjectFull
    except _ProjectFull:
        return "project"
    return source


def refund_ai_usage(
    scope: str,
    user_id: str,
    expires_at: int,
    source: Literal["daily", "credit"],
    *,
    now_ts: int | None = None,
) -> bool:
    """Atomically return 1 reserved shop unit when an AI call fails before producing live output."""
    now = int(time.time()) if now_ts is None else now_ts
    with _billing_write() as db:
        if source == "credit":
            restored = db.execute(
                """UPDATE users
                   SET credit_balance = credit_balance + 1
                   WHERE id = ? AND is_active = 1
                     AND (credit_expires_at = 0 OR credit_expires_at > ?)""",
                (user_id, now),
            )
            return bool(restored.rowcount)
        row = db.execute(
            """SELECT used FROM usage_counters
               WHERE scope = ? AND subject = ? AND expires_at = ?"""
            + (" FOR UPDATE" if db.postgres else ""),
            (scope, user_id, expires_at),
        ).fetchone()
        if not row:
            return False
        used = int(row["used"] or 0)
        if used <= 1:
            db.execute(
                "DELETE FROM usage_counters WHERE scope = ? AND subject = ? AND expires_at = ?",
                (scope, user_id, expires_at),
            )
        else:
            db.execute(
                "UPDATE usage_counters SET used = used - 1 WHERE scope = ? AND subject = ? AND expires_at = ?",
                (scope, user_id, expires_at),
            )
        return True


def project_calls(expires_at: int) -> int:
    with _connect() as db:
        row = db.execute(
            """SELECT used FROM usage_counters
               WHERE scope='gemini_calls' AND subject='project' AND expires_at=?""",
            (expires_at,),
        ).fetchone()
        return row["used"] if row else 0


def read_daily_usage(user_id: str, expires_at: int) -> dict[str, int]:
    with _connect() as db:
        rows = db.execute(
            """SELECT scope, used FROM usage_counters
               WHERE scope IN ('analysis', 'tools') AND subject = ? AND expires_at = ?""",
            (user_id, expires_at),
        ).fetchall()
        return {row["scope"]: row["used"] for row in rows}


def read_usage_count(scope: str, subject: str, expires_at: int) -> int:
    with _connect() as db:
        row = db.execute(
            """SELECT used FROM usage_counters
               WHERE scope = ? AND subject = ? AND expires_at = ?""",
            (scope, subject, expires_at),
        ).fetchone()
        return int(row["used"]) if row else 0


def _normalize_user_row(row: Any) -> dict[str, Any]:
    data = dict(row)
    email = str(data["email"]).casefold()
    is_cfg_admin = bool(data["id"]) and str(data["id"]) == configured_admin_id()
    role = "admin" if is_cfg_admin else "user"
    raw_plan = str(data.get("plan") or "free")
    expires_at = 0 if is_cfg_admin else int(data.get("plan_expires_at") or 0)
    plan = "business" if is_cfg_admin else effective_user_plan(raw_plan, expires_at)
    credit_balance, credit_expires_at = (
        (0, 0)
        if is_cfg_admin
        else effective_credit_balance(
            int(data.get("credit_balance") or 0),
            int(data.get("credit_expires_at") or 0),
        )
    )
    return {
        "id": str(data["id"]),
        "email": email,
        "display_name": str(data.get("display_name") or ""),
        "password_hash": str(data.get("password_hash") or ""),
        "role": role,
        "plan": plan,
        "plan_expires_at": expires_at if plan != "free" else 0,
        "credit_balance": credit_balance,
        "credit_expires_at": credit_expires_at,
        "is_active": bool(data.get("is_active", 1)),
    }


def _inherit_identity_usage(
    db: Database, user_id: str, identity_hashes: Sequence[str],
) -> None:
    """Carry over active periodic usage counters from a previously self-deleted matching identity."""
    clean_hashes = [h for h in dict.fromkeys(identity_hashes) if h]
    if not clean_hashes:
        return
    now_ts = int(time.time())
    placeholders = ",".join("?" for _ in clean_hashes)
    rows = db.execute(
        f"""SELECT scope, expires_at, MAX(used) AS max_used
            FROM usage_counters
            WHERE subject IN ({placeholders})
              AND scope IN ('analysis', 'tools', 'assistant_chat')
              AND expires_at > ?
            GROUP BY scope, expires_at""",
        tuple(clean_hashes) + (now_ts,),
    ).fetchall()
    for row in rows:
        db.execute(
            """INSERT INTO usage_counters (scope, subject, expires_at, used)
               VALUES (?, ?, ?, ?)
               ON CONFLICT(scope, subject, expires_at) DO UPDATE SET
                   used = CASE WHEN usage_counters.used > excluded.used
                               THEN usage_counters.used ELSE excluded.used END""",
            (row["scope"], user_id, int(row["expires_at"]), int(row["max_used"])),
        )


def create_user(
    email: str,
    password_hash: str,
    *,
    display_name: str = "",
    primary_platform: str = "Shopee",
    industry: str = "",
    contact_phone: str = "",
    identity_hashes: Sequence[str] = (),
) -> dict[str, Any] | None:
    user_id = uuid.uuid4().hex
    safe_platform = (
        primary_platform
        if primary_platform in ("Shopee", "TikTok Shop", "Lazada", "Tiki", "Đa sàn")
        else "Shopee"
    )
    with _connect() as db:
        inserted = db.execute(
            """INSERT INTO users (
                   id, email, password_hash, created_at,
                   display_name, primary_platform, industry, contact_phone
               )
               VALUES (?, ?, ?, ?, ?, ?, ?, ?)
               ON CONFLICT(email) DO NOTHING""",
            (
                user_id,
                email,
                password_hash,
                _now(),
                display_name,
                safe_platform,
                industry,
                contact_phone,
            ),
        )
        if not inserted.rowcount:
            return None
        _inherit_identity_usage(db, user_id, identity_hashes)
        row = db.execute(
            """SELECT id, email, display_name, password_hash, role, plan, plan_expires_at,
                      credit_balance, credit_expires_at, is_active
               FROM users WHERE id = ?""",
            (user_id,),
        ).fetchone()
        return _normalize_user_row(row) if row else None


def find_user(email: str) -> dict[str, Any] | None:
    with _connect() as db:
        row = db.execute(
            """SELECT id, email, display_name, password_hash, role, plan, plan_expires_at,
                      credit_balance, credit_expires_at, is_active, google_sub
               FROM users WHERE email = ?""",
            (email,),
        ).fetchone()
        if not row:
            return None
        # Legacy Google-only accounts without a subject can prove ownership via their inbox.
        return {**_normalize_user_row(row), "allow_password_reset": row["google_sub"] is None}


def get_user_by_id(user_id: str) -> dict[str, Any] | None:
    with _connect() as db:
        row = db.execute(
            """SELECT id, email, display_name, password_hash, role, plan, plan_expires_at,
                      credit_balance, credit_expires_at, is_active
               FROM users WHERE id = ?""",
            (user_id,),
        ).fetchone()
        return _normalize_user_row(row) if row else None


def get_user_auth_record(user_id: str) -> dict[str, Any] | None:
    """Internal helper for credential verification inside authenticated account endpoints."""
    with _connect() as db:
        row = db.execute(
            """SELECT id, email, display_name, password_hash, role, plan, plan_expires_at,
                      credit_balance, credit_expires_at, is_active, google_sub
               FROM users WHERE id = ?""",
            (user_id,),
        ).fetchone()
        if not row:
            return None
        return {**_normalize_user_row(row), "google_sub": row["google_sub"]}


def find_or_create_oauth_user(
    email: str,
    subject: str,
    allow_signup: bool,
    *,
    identity_hashes: Sequence[str] = (),
) -> dict[str, Any] | None:
    """Google identifies users by subject. Never link a password account by matching email."""
    with _connect() as db:
        # Backfill google_sub for pre-migration Google-only accounts (!google-oauth-only cannot be registered via password).
        db.execute(
            """UPDATE users SET google_sub = ?
               WHERE email = ? AND password_hash = '!google-oauth-only' AND google_sub IS NULL
                 AND NOT EXISTS (SELECT 1 FROM users WHERE google_sub = ?)""",
            (subject, email, subject),
        )
        if allow_signup:
            new_id = uuid.uuid4().hex
            inserted = db.execute(
                """INSERT INTO users (id, email, password_hash, created_at, google_sub)
                   VALUES (?, ?, '!google-oauth-only', ?, ?) ON CONFLICT DO NOTHING""",
                (new_id, email, _now(), subject),
            )
            if inserted.rowcount:
                _inherit_identity_usage(db, new_id, identity_hashes)
        row = db.execute(
            """SELECT id, email, display_name, password_hash, role, plan, plan_expires_at,
                      credit_balance, credit_expires_at, is_active FROM users
               WHERE google_sub = ? AND email = ?""",
            (subject, email),
        ).fetchone()
        return _normalize_user_row(row) if row else None


def update_user_password(email: str, password_hash: str) -> dict[str, Any] | None:
    """Update credentials and invalidate all earlier JWT sessions and pending pair codes."""
    with _connect() as db:
        row = db.execute(
            """UPDATE users SET password_hash = ? WHERE email = ? AND is_active = 1 AND google_sub IS NULL
               RETURNING id, email, display_name, password_hash, role, plan, plan_expires_at,
                         credit_balance, credit_expires_at, is_active""",
            (password_hash, email),
        ).fetchone()
        if not row:
            return None
        db.execute("DELETE FROM auth_sessions WHERE user_id = ?", (row["id"],))
        db.execute("DELETE FROM verification_codes WHERE user_id = ?", (row["id"],))
        return _normalize_user_row(row)


def change_user_password(user_id: str, expected_old_hash: str, new_password_hash: str) -> dict[str, Any] | None:
    """Atomically rotate a password account's hash and revoke all earlier sessions & pair codes."""
    with _connect() as db:
        row = db.execute(
            """UPDATE users SET password_hash = ?
               WHERE id = ? AND is_active = 1 AND google_sub IS NULL AND password_hash = ?
               RETURNING id, email, display_name, password_hash, role, plan, plan_expires_at,
                         credit_balance, credit_expires_at, is_active""",
            (new_password_hash, user_id, expected_old_hash),
        ).fetchone()
        if not row:
            return None
        db.execute("DELETE FROM auth_sessions WHERE user_id = ?", (user_id,))
        db.execute("DELETE FROM verification_codes WHERE user_id = ?", (user_id,))
        return _normalize_user_row(row)


def store_verification_code(
    purpose: str,
    target: str,
    code_hash: str,
    expires_at: int,
    user_id: str = "",
) -> None:
    now = int(time.time())
    with _connect() as db:
        db.execute("DELETE FROM verification_codes WHERE expires_at <= ?", (now,))
        if purpose == "ext_pair":
            db.execute("DELETE FROM verification_codes WHERE purpose = 'ext_pair' AND user_id = ?", (user_id,))
        db.execute(
            """INSERT INTO verification_codes (purpose, target, code_hash, user_id, attempts, expires_at)
               VALUES (?, ?, ?, ?, 0, ?)
               ON CONFLICT(purpose, target) DO UPDATE SET
                   code_hash = excluded.code_hash,
                   user_id = excluded.user_id,
                   attempts = 0,
                   expires_at = excluded.expires_at""",
            (purpose, target, code_hash, user_id, expires_at),
        )


def revoke_otp_code(purpose: str, target: str, code_hash: str) -> None:
    with _connect() as db:
        db.execute(
            "DELETE FROM verification_codes WHERE purpose = ? AND target = ? AND code_hash = ?",
            (purpose, target, code_hash),
        )


def consume_otp_code(purpose: str, target: str, candidate_hash: str, max_attempts: int = 5) -> bool:
    """Claim an attempt under a write lock, including concurrent PostgreSQL requests."""
    with _connect() as db:
        row = db.execute(
            """UPDATE verification_codes SET attempts = attempts + 1
               WHERE purpose = ? AND target = ? AND attempts < ? AND expires_at > ?
               RETURNING code_hash, attempts""",
            (purpose, target, max_attempts, int(time.time())),
        ).fetchone()
        if not row:
            return False
        matched = hmac.compare_digest(str(row["code_hash"]), candidate_hash)
        if matched or row["attempts"] >= max_attempts:
            db.execute(
                "DELETE FROM verification_codes WHERE purpose = ? AND target = ?",
                (purpose, target),
            )
        return matched


def consume_extension_pair_code(code_hash: str) -> dict[str, Any] | None:
    """Consume a one-time Chrome Extension pairing code and return its owner shop."""
    now = int(time.time())
    with _connect() as db:
        db.execute("DELETE FROM verification_codes WHERE expires_at <= ?", (now,))
        row = db.execute(
            """DELETE FROM verification_codes
               WHERE purpose = 'ext_pair' AND target = ? AND expires_at > ?
               RETURNING user_id""",
            (code_hash, now),
        ).fetchone()
        if not row or not row["user_id"]:
            return None
        user = db.execute(
            """SELECT id, email, display_name, password_hash, role, plan, plan_expires_at,
                      credit_balance, credit_expires_at, is_active
               FROM users WHERE id = ?""",
            (row["user_id"],),
        ).fetchone()
        if not user:
            return None
        norm = _normalize_user_row(user)
        return norm if norm["is_active"] else None


def start_auth_session(
    user_id: str,
    jti: str,
    expires_at: int,
    expected_hash: str,
    *,
    scope: str = "dashboard",
    device_label: str = "",
) -> bool:
    """A pending sign-in must not survive a concurrent password reset or account lock."""
    now = int(time.time())
    safe_scope = "extension" if scope == "extension" else "dashboard"
    with _connect() as db:
        db.execute("DELETE FROM auth_sessions WHERE expires_at <= ?", (now,))
        row = db.execute(
            "SELECT password_hash FROM users WHERE id = ? AND is_active = 1"
            + (" FOR UPDATE" if db.postgres else ""),
            (user_id,),
        ).fetchone()
        if not row or row["password_hash"] != expected_hash:
            return False
        db.execute(
            """INSERT INTO auth_sessions (jti, user_id, expires_at, scope, device_label, created_at)
               VALUES (?, ?, ?, ?, ?, ?)""",
            (jti, user_id, expires_at, safe_scope, device_label[:64], now),
        )
        return True


def session_user(user_id: str, jti: str) -> dict[str, Any] | None:
    with _connect() as db:
        row = db.execute(
            """SELECT users.id, users.email, users.display_name, users.password_hash, users.role,
                      users.plan, users.plan_expires_at, users.credit_balance, users.credit_expires_at,
                      users.is_active
               FROM users JOIN auth_sessions ON users.id = auth_sessions.user_id
               WHERE users.id = ? AND auth_sessions.jti = ? AND auth_sessions.expires_at > ?""",
            (user_id, jti, int(time.time())),
        ).fetchone()
        if not row:
            return None
        norm = _normalize_user_row(row)
        return norm if norm["is_active"] else None


def session_email(user_id: str, jti: str) -> str | None:
    u = session_user(user_id, jti)
    return str(u["email"]) if u else None


def end_auth_session(user_id: str, jti: str) -> None:
    with _connect() as db:
        db.execute("DELETE FROM auth_sessions WHERE user_id = ? AND jti = ?", (user_id, jti))
        db.execute("DELETE FROM verification_codes WHERE user_id = ? AND purpose = 'ext_pair'", (user_id,))


def _account_profile_in_tx(db: Database, user_id: str) -> dict[str, Any] | None:
    now = int(time.time())
    row = db.execute(
        """SELECT id, email, display_name, primary_platform, industry, contact_phone,
                  created_at, role, plan, plan_expires_at, credit_balance, credit_expires_at,
                  is_active, google_sub, password_hash
           FROM users WHERE id = ?""",
        (user_id,),
    ).fetchone()
    if not row:
        return None
    norm = _normalize_user_row(row)
    if not norm["is_active"]:
        return None
    is_google = row["google_sub"] is not None or str(row["password_hash"]) == "!google-oauth-only"
    counts = db.execute(
        """SELECT
               (SELECT COUNT(*) FROM analysis_sessions WHERE user_id = ?) AS reports_count,
               (SELECT COUNT(*) FROM auth_sessions WHERE user_id = ? AND expires_at > ?) AS active_sessions_count,
               (SELECT COUNT(*) FROM auth_sessions WHERE user_id = ? AND scope = 'extension' AND expires_at > ?) AS extension_sessions_count,
               (SELECT COALESCE(enabled, 0) FROM alert_settings WHERE user_id = ?) AS alerts_enabled,
               (SELECT COUNT(*) FROM billing_orders WHERE user_id = ? AND status = 'approved') AS approved_orders_count""",
        (user_id, user_id, now, user_id, now, user_id, user_id),
    ).fetchone()
    platform = str(row["primary_platform"] or "Shopee")
    if platform not in ("Shopee", "TikTok Shop", "Lazada", "Tiki", "Đa sàn"):
        platform = "Shopee"
    return {
        "id": norm["id"],
        "email": norm["email"],
        "display_name": str(row["display_name"] or ""),
        "primary_platform": platform,
        "industry": str(row["industry"] or ""),
        "contact_phone": str(row["contact_phone"] or ""),
        "created_at": str(row["created_at"] or ""),
        "role": norm["role"],
        "plan": norm["plan"],
        "plan_expires_at": norm["plan_expires_at"],
        "credit_balance": norm["credit_balance"],
        "credit_expires_at": norm["credit_expires_at"],
        "auth_provider": "google" if is_google else "password",
        "reports_count": int(counts["reports_count"] or 0) if counts else 0,
        "active_sessions_count": int(counts["active_sessions_count"] or 0) if counts else 0,
        "extension_sessions_count": int(counts["extension_sessions_count"] or 0) if counts else 0,
        "alerts_enabled": bool(counts["alerts_enabled"]) if counts else False,
        "has_approved_orders": bool(counts and int(counts["approved_orders_count"] or 0) > 0),
    }


def get_account_profile(user_id: str) -> dict[str, Any] | None:
    with _connect() as db:
        return _account_profile_in_tx(db, user_id)


def update_account_profile(
    user_id: str,
    *,
    display_name: str,
    primary_platform: str,
    industry: str,
    contact_phone: str,
) -> dict[str, Any] | None:
    with _connect() as db:
        updated = db.execute(
            """UPDATE users
               SET display_name = ?, primary_platform = ?, industry = ?, contact_phone = ?
               WHERE id = ? AND is_active = 1""",
            (display_name, primary_platform, industry, contact_phone, user_id),
        )
        if not updated.rowcount:
            return None
        return _account_profile_in_tx(db, user_id)


def list_user_auth_sessions(user_id: str) -> list[dict[str, Any]]:
    now = int(time.time())
    with _connect() as db:
        db.execute("DELETE FROM auth_sessions WHERE user_id = ? AND expires_at <= ?", (user_id, now))
        rows = db.execute(
            """SELECT jti, scope, device_label, created_at, expires_at
               FROM auth_sessions
               WHERE user_id = ? AND expires_at > ?
               ORDER BY created_at DESC, expires_at DESC""",
            (user_id, now),
        ).fetchall()
        return [
            {
                "jti": str(r["jti"]),
                "scope": "extension" if r["scope"] == "extension" else "dashboard",
                "device_label": str(r["device_label"] or "Trình duyệt web"),
                "created_at": int(r["created_at"] or 0),
                "expires_at": int(r["expires_at"] or 0),
            }
            for r in rows
        ]


def revoke_user_auth_session_by_ref(
    user_id: str,
    target_ref: str,
    ref_fn: Callable[[str], str],
    *,
    current_jti: str,
) -> Literal["revoked", "current", "not_found"]:
    now = int(time.time())
    with _connect() as db:
        rows = db.execute(
            "SELECT jti FROM auth_sessions WHERE user_id = ? AND expires_at > ?",
            (user_id, now),
        ).fetchall()
        matched_jti = ""
        for row in rows:
            candidate = str(row["jti"])
            if hmac.compare_digest(ref_fn(candidate), target_ref):
                matched_jti = candidate
                break
        if not matched_jti:
            return "not_found"
        if hmac.compare_digest(matched_jti, current_jti):
            return "current"
        deleted = db.execute(
            "DELETE FROM auth_sessions WHERE user_id = ? AND jti = ?",
            (user_id, matched_jti),
        )
        return "revoked" if deleted.rowcount else "not_found"


def revoke_other_auth_sessions(user_id: str, current_jti: str) -> int:
    with _connect() as db:
        deleted = db.execute(
            "DELETE FROM auth_sessions WHERE user_id = ? AND jti <> ?",
            (user_id, current_jti),
        )
        db.execute("DELETE FROM verification_codes WHERE user_id = ? AND purpose = 'ext_pair'", (user_id,))
        return int(deleted.rowcount or 0)


def clear_user_reports(user_id: str) -> int:
    with _connect() as db:
        db.execute("DELETE FROM public_shares WHERE user_id = ?", (user_id,))
        db.execute("DELETE FROM market_reports WHERE user_id = ?", (user_id,))
        deleted = db.execute("DELETE FROM analysis_sessions WHERE user_id = ?", (user_id,))
        return int(deleted.rowcount or 0)


def export_user_account_data(user_id: str) -> dict[str, Any] | None:
    profile = get_account_profile(user_id)
    if not profile:
        return None
    raw_alert = get_alert_settings_raw(user_id)
    masked_alert = {
        "enabled": bool(raw_alert.get("enabled", False)),
        "channel": raw_alert.get("channel", "telegram"),
        "telegram_bot_token_masked": mask_secret_token(str(raw_alert.get("telegram_bot_token", ""))),
        "telegram_chat_id": str(raw_alert.get("telegram_chat_id", "")),
        "webhook_url": str(raw_alert.get("webhook_url", "")),
        "negative_pct_threshold": float(raw_alert.get("negative_pct_threshold", 25.0)),
        "min_negative_reviews": int(raw_alert.get("min_negative_reviews", 3)),
        "logs": [item.model_dump() for item in list_alert_logs(user_id, limit=50)],
    }
    return {
        "exported_at": _now(),
        "profile": profile,
        "reports": list_sessions_db(user_id, limit=MAX_STORED_SESSIONS),
        "alerts": masked_alert,
    }


def delete_own_account(user_id: str, *, identity_hashes: Sequence[str] = ()) -> bool:
    """Allow non-admin shops without approved accounting orders to permanently delete their own account."""
    with _billing_write() as db:
        user = _locked_user(db, user_id)
        if not user:
            return False
        if user["role"] == "admin":
            raise BillingConflict("Tài khoản Quản trị viên hệ thống được bảo vệ, không thể tự xóa.")
        approved = db.execute(
            "SELECT COUNT(*) AS cnt FROM billing_orders WHERE user_id = ? AND status = 'approved'",
            (user_id,),
        ).fetchone()
        if approved and int(approved["cnt"] or 0) > 0:
            raise BillingConflict(
                "Tài khoản đã có đơn thanh toán đã duyệt cần lưu trữ kế toán. "
                "Hãy xóa báo cáo hoặc liên hệ hỗ trợ để khóa tài khoản."
            )
        clean_hashes = [h for h in dict.fromkeys(identity_hashes) if h]
        if clean_hashes:
            now_ts = int(time.time())
            now_iso = _now()
            active_usage = db.execute(
                """SELECT scope, expires_at, used FROM usage_counters
                   WHERE subject = ?
                     AND scope IN ('analysis', 'tools', 'assistant_chat')
                     AND expires_at > ?""",
                (user_id, now_ts),
            ).fetchall()
            direct_promos = db.execute(
                "SELECT code FROM promo_redemptions WHERE user_id = ? AND order_code = ''",
                (user_id,),
            ).fetchall()
            for id_hash in clean_hashes:
                for urow in active_usage:
                    db.execute(
                        """INSERT INTO usage_counters (scope, subject, expires_at, used)
                           VALUES (?, ?, ?, ?)
                           ON CONFLICT(scope, subject, expires_at) DO UPDATE SET
                               used = CASE WHEN usage_counters.used > excluded.used
                                           THEN usage_counters.used ELSE excluded.used END""",
                        (urow["scope"], id_hash, int(urow["expires_at"]), int(urow["used"])),
                    )
                for prow in direct_promos:
                    db.execute(
                        """INSERT INTO identity_promo_claims (code, identity_hash, claimed_at)
                           VALUES (?, ?, ?) ON CONFLICT(code, identity_hash) DO NOTHING""",
                        (prow["code"], id_hash, now_iso),
                    )
        pending_promos = db.execute(
            "SELECT promo_code FROM billing_orders WHERE user_id = ? AND status = 'pending' AND promo_code <> ''",
            (user_id,),
        ).fetchall()
        for p in pending_promos:
            db.execute(
                "UPDATE promo_codes SET used_count = CASE WHEN used_count > 0 THEN used_count - 1 ELSE 0 END WHERE code = ?",
                (p["promo_code"],),
            )
        db.execute("DELETE FROM billing_orders WHERE user_id = ?", (user_id,))
        db.execute("DELETE FROM promo_redemptions WHERE user_id = ?", (user_id,))
        db.execute("DELETE FROM usage_counters WHERE subject = ?", (user_id,))
        db.execute("DELETE FROM verification_codes WHERE user_id = ? OR target = ?", (user_id, user["email"]))
        db.execute("DELETE FROM auth_sessions WHERE user_id = ?", (user_id,))
        db.execute("DELETE FROM public_shares WHERE user_id = ?", (user_id,))
        db.execute("DELETE FROM market_reports WHERE user_id = ?", (user_id,))
        db.execute("DELETE FROM alert_logs WHERE user_id = ?", (user_id,))
        db.execute("DELETE FROM alert_settings WHERE user_id = ?", (user_id,))
        db.execute("DELETE FROM analysis_sessions WHERE user_id = ?", (user_id,))
        db.execute("DELETE FROM users WHERE id = ?", (user_id,))
        return True


@contextmanager
def claim_collection(session_id: str) -> Iterator[bool]:
    """Serialize final submissions even when a browser reconnects to another worker."""
    lease = uuid.uuid4().hex
    now = int(time.time())
    with _connect() as db:
        db.execute("DELETE FROM collection_submissions WHERE expires_at <= ?", (now,))
        claimed = db.execute(
            """INSERT INTO collection_submissions (session_id, lease, expires_at)
               VALUES (?, ?, ?) ON CONFLICT DO NOTHING""", (session_id, lease, now + 900),
        ).rowcount == 1
    try:
        yield claimed
    finally:
        if claimed:
            with _connect() as db:
                db.execute("DELETE FROM collection_submissions WHERE session_id = ? AND lease = ?", (session_id, lease))


def save_session_db(user_id: str, result: AnalysisResult) -> None:
    kpis = result.kpis
    with _connect() as db:
        if db.postgres:
            # Serialize retention only within this shop, including concurrent streams.
            db.execute("SELECT id FROM users WHERE id = ? FOR UPDATE", (user_id,))
        db.execute(
            """INSERT INTO analysis_sessions (
                user_id, session_id, created_at, product_title, source_url, mode,
                total_reviews, valid_reviews, negative_pct, top_pain_point, payload_json
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
            (user_id, result.session_id, _now(), result.product_title or "Phiên phân tích không tên",
             result.source_url or "", result.mode, kpis.total_reviews, kpis.valid_reviews,
             kpis.negative_pct, kpis.top_pain_point, result.model_dump_json()),
        )
        db.execute(
            """DELETE FROM analysis_sessions WHERE user_id = ? AND session_id NOT IN (
                SELECT session_id FROM analysis_sessions WHERE user_id = ?
                ORDER BY created_at DESC, session_id DESC LIMIT ?
            )""",
            (user_id, user_id, MAX_STORED_SESSIONS),
        )


def list_sessions_db(user_id: str, limit: int = MAX_STORED_SESSIONS) -> list[dict[str, Any]]:
    with _connect() as db:
        rows = db.execute(
            """SELECT session_id, created_at, product_title, source_url, mode,
                      total_reviews, valid_reviews, negative_pct, top_pain_point, sku_tag
               FROM analysis_sessions WHERE user_id = ?
               ORDER BY created_at DESC, session_id DESC LIMIT ?""",
            (user_id, limit),
        ).fetchall()
        return [dict(row) for row in rows]


def get_session_db(user_id: str, session_id: str) -> AnalysisResult | None:
    with _connect() as db:
        row = db.execute(
            "SELECT payload_json, sku_tag FROM analysis_sessions WHERE user_id = ? AND session_id = ?",
            (user_id, session_id),
        ).fetchone()
        if not row:
            return None
        parsed = AnalysisResult.model_validate_json(row["payload_json"])
        tag = str(row["sku_tag"] or "")
        if tag in ("", "own_shop", "competitor", "research"):
            parsed.sku_tag = tag  # type: ignore[assignment]
        return parsed


def update_session_tag_db(user_id: str, session_id: str, sku_tag: str) -> bool:
    safe_tag = sku_tag if sku_tag in ("", "own_shop", "competitor", "research") else ""
    with _connect() as db:
        return db.execute(
            "UPDATE analysis_sessions SET sku_tag = ? WHERE user_id = ? AND session_id = ?",
            (safe_tag, user_id, session_id),
        ).rowcount > 0


def delete_session_db(user_id: str, session_id: str) -> bool:
    with _connect() as db:
        db.execute(
            "DELETE FROM public_shares WHERE user_id = ? AND kind = 'session' AND target_id = ?",
            (user_id, session_id),
        )
        return db.execute(
            "DELETE FROM analysis_sessions WHERE user_id = ? AND session_id = ?",
            (user_id, session_id),
        ).rowcount > 0


def mask_secret_token(token: str) -> str:
    clean = token.strip()
    if not clean:
        return ""
    return "***" if len(clean) <= 6 else f"***{clean[-4:]}"


def normalize_urgent_keywords(raw: list[str] | None) -> list[str]:
    if raw is None:
        return list(DEFAULT_URGENT_KEYWORDS)
    cleaned: list[str] = []
    seen: set[str] = set()
    for item in raw:
        val = " ".join(str(item or "").strip().split())
        if not val or any(ord(ch) < 32 for ch in val):
            continue
        val = val[:40]
        key = val.lower()
        if key in seen:
            continue
        seen.add(key)
        cleaned.append(val)
        if len(cleaned) >= 25:
            break
    return cleaned


def get_alert_settings_raw(user_id: str) -> dict[str, Any]:
    with _connect() as db:
        row = db.execute(
            """SELECT enabled, channel, telegram_bot_token, telegram_chat_id,
                      webhook_url, negative_pct_threshold, min_negative_reviews,
                      urgent_keywords_json
               FROM alert_settings WHERE user_id = ?""",
            (user_id,),
        ).fetchone()
        if not row:
            return AlertConfigInput().model_dump()
        raw_kw = str(row["urgent_keywords_json"] or "").strip()
        if not raw_kw:
            keywords = list(DEFAULT_URGENT_KEYWORDS)
        else:
            try:
                parsed = json.loads(raw_kw)
                keywords = normalize_urgent_keywords(parsed if isinstance(parsed, list) else [])
            except (ValueError, TypeError):
                keywords = list(DEFAULT_URGENT_KEYWORDS)
        return {
            **dict(row),
            "enabled": bool(row["enabled"]),
            "urgent_keywords": keywords,
        }


def update_alert_settings(user_id: str, inp: AlertConfigInput) -> None:
    token = inp.telegram_bot_token.strip()
    keep = token == "UNCHANGED" or token.startswith("***")
    kw_json = json.dumps(normalize_urgent_keywords(inp.urgent_keywords), ensure_ascii=False)
    with _connect() as db:
        db.execute(
            """INSERT INTO alert_settings (
                user_id, enabled, channel, telegram_bot_token, telegram_chat_id,
                webhook_url, negative_pct_threshold, min_negative_reviews,
                urgent_keywords_json, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(user_id) DO UPDATE SET
                enabled = excluded.enabled, channel = excluded.channel,
                telegram_bot_token = CASE WHEN ? THEN alert_settings.telegram_bot_token
                                          ELSE excluded.telegram_bot_token END,
                telegram_chat_id = excluded.telegram_chat_id, webhook_url = excluded.webhook_url,
                negative_pct_threshold = excluded.negative_pct_threshold,
                min_negative_reviews = excluded.min_negative_reviews,
                urgent_keywords_json = excluded.urgent_keywords_json,
                updated_at = excluded.updated_at""",
            (user_id, int(inp.enabled), inp.channel, "" if keep else token,
             inp.telegram_chat_id.strip(), inp.webhook_url.strip(),
             max(0.0, min(100.0, inp.negative_pct_threshold)),
             max(1, min(1000, inp.min_negative_reviews)),
             kw_json, _now(), keep),
        )


def delete_alert_settings(user_id: str) -> None:
    with _connect() as db:
        db.execute("DELETE FROM alert_settings WHERE user_id = ?", (user_id,))


def add_alert_log(
    user_id: str, session_id: str, product_title: str, channel: str, status: str, summary_text: str,
) -> AlertLogItem:
    with _connect() as db:
        row = db.execute(
            """INSERT INTO alert_logs (
                user_id, created_at, session_id, product_title, channel, status, summary_text
            ) VALUES (?, ?, ?, ?, ?, ?, ?)
            RETURNING id, created_at, session_id, product_title, channel, status, summary_text""",
            (user_id, _now(), session_id or "", product_title or "Báo cáo phân tích",
             channel, status, summary_text[:1000]),
        ).fetchone()
        return AlertLogItem(**dict(row))


def list_alert_logs(user_id: str, limit: int = 15) -> list[AlertLogItem]:
    with _connect() as db:
        rows = db.execute(
            """SELECT id, created_at, session_id, product_title, channel, status, summary_text
               FROM alert_logs WHERE user_id = ? ORDER BY id DESC LIMIT ?""",
            (user_id, limit),
        ).fetchall()
        return [AlertLogItem(**dict(row)) for row in rows]


MAX_MONITORED_PRODUCTS = 10
MAX_SEEN_HASHES_PER_PRODUCT = 600


def get_monitored_product_raw(user_id: str, product_key: str) -> dict[str, Any] | None:
    with _connect() as db:
        row = db.execute(
            """SELECT product_key, product_title, source_url, seen_hashes_json, seen_count,
                      last_checked_at, last_new_count, last_alert_count, last_status, last_note, created_at
               FROM monitored_products WHERE user_id = ? AND product_key = ?""",
            (user_id, product_key),
        ).fetchone()
        if not row:
            return None
        data = dict(row)
        try:
            parsed = json.loads(str(data.get("seen_hashes_json") or "[]"))
            data["seen_hashes"] = [str(x) for x in parsed if isinstance(x, str)] if isinstance(parsed, list) else []
        except (ValueError, TypeError):
            data["seen_hashes"] = []
        return data


def upsert_monitored_product(
    user_id: str,
    *,
    product_key: str,
    product_title: str,
    source_url: str,
    seen_hashes: list[str],
    last_new_count: int,
    alert_increment: int,
    last_status: str,
    last_note: str,
) -> None:
    trimmed_hashes = seen_hashes[-MAX_SEEN_HASHES_PER_PRODUCT:]
    hashes_json = json.dumps(trimmed_hashes, ensure_ascii=False)
    now_iso = _now()
    with _connect() as db:
        db.execute(
            """INSERT INTO monitored_products (
                user_id, product_key, product_title, source_url, seen_hashes_json,
                seen_count, last_checked_at, last_new_count, last_alert_count,
                last_status, last_note, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(user_id, product_key) DO UPDATE SET
                product_title = CASE WHEN excluded.product_title <> '' THEN excluded.product_title
                                     ELSE monitored_products.product_title END,
                source_url = CASE WHEN excluded.source_url <> '' THEN excluded.source_url
                                  ELSE monitored_products.source_url END,
                seen_hashes_json = excluded.seen_hashes_json,
                seen_count = excluded.seen_count,
                last_checked_at = excluded.last_checked_at,
                last_new_count = excluded.last_new_count,
                last_alert_count = monitored_products.last_alert_count + excluded.last_alert_count,
                last_status = excluded.last_status,
                last_note = excluded.last_note""",
            (
                user_id,
                product_key[:256],
                (product_title or "Sản phẩm đang theo dõi")[:500],
                (source_url or "")[:1000],
                hashes_json,
                len(trimmed_hashes),
                now_iso,
                max(0, int(last_new_count)),
                max(0, int(alert_increment)),
                last_status[:40],
                last_note[:300],
                now_iso,
            ),
        )
        # Keep watchlist bounded per shop
        db.execute(
            """DELETE FROM monitored_products WHERE user_id = ? AND product_key NOT IN (
                SELECT product_key FROM monitored_products WHERE user_id = ?
                ORDER BY last_checked_at DESC, created_at DESC LIMIT ?
            )""",
            (user_id, user_id, MAX_MONITORED_PRODUCTS),
        )


def list_monitored_products(user_id: str) -> list[MonitoredProductItem]:
    with _connect() as db:
        rows = db.execute(
            """SELECT product_key, product_title, source_url, seen_count,
                      last_checked_at, last_new_count, last_alert_count,
                      last_status, last_note
               FROM monitored_products
               WHERE user_id = ?
               ORDER BY last_checked_at DESC, created_at DESC
               LIMIT ?""",
            (user_id, MAX_MONITORED_PRODUCTS),
        ).fetchall()
        return [MonitoredProductItem(**dict(row)) for row in rows]


def delete_monitored_product(user_id: str, product_key: str) -> bool:
    with _connect() as db:
        return db.execute(
            "DELETE FROM monitored_products WHERE user_id = ? AND product_key = ?",
            (user_id, product_key),
        ).rowcount > 0


# ---- Explicit transfer instructions and manual owner reconciliation ----

BILLING_TERM_DAYS = 30
_BANK_FIELDS = ("bank_id", "account_no", "account_name")


class BillingConflict(ValueError):
    """Safe, user-facing message when a payment or staff mutation is no longer valid."""


def _init_billing(db: Database, identity: str) -> None:
    db.execute("""
        CREATE TABLE IF NOT EXISTS billing_settings (
            id INTEGER PRIMARY KEY CHECK (id = 1),
            bank_id TEXT NOT NULL DEFAULT '',
            account_no TEXT NOT NULL DEFAULT '',
            account_name TEXT NOT NULL DEFAULT '',
            pro_price_vnd INTEGER NOT NULL DEFAULT 199000,
            business_price_vnd INTEGER NOT NULL DEFAULT 499000,
            credit_pack_price_vnd INTEGER NOT NULL DEFAULT 99000,
            updated_at TEXT NOT NULL
        )
    """)
    db.execute("""
        CREATE TABLE IF NOT EXISTS billing_orders (
            order_code TEXT PRIMARY KEY,
            user_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
            user_email TEXT NOT NULL,
            target_plan TEXT NOT NULL CHECK (target_plan IN ('pro','business','credit_pack')),
            amount_vnd INTEGER NOT NULL CHECK (amount_vnd > 0),
            months INTEGER NOT NULL CHECK (months BETWEEN 1 AND 12),
            credits_granted INTEGER NOT NULL DEFAULT 0,
            status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
            created_at TEXT NOT NULL,
            processed_at TEXT NOT NULL DEFAULT '',
            note TEXT NOT NULL DEFAULT ''
        )
    """)
    # Upgrade early installations without activating any prior bank recipient.
    migrations = {
        "billing_settings": {
            "payments_enabled": "INTEGER NOT NULL DEFAULT 0",
            "credit_pack_price_vnd": f"INTEGER NOT NULL DEFAULT {DEFAULT_CREDIT_PACK_PRICE_VND}",
        },
        "billing_orders": {
            "credits_granted": "INTEGER NOT NULL DEFAULT 0",
            "transaction_ref": "TEXT",
            "entitlement_expires_at": "BIGINT NOT NULL DEFAULT 0",
            "promo_code": "TEXT NOT NULL DEFAULT ''",
            "discount_vnd": "INTEGER NOT NULL DEFAULT 0",
            **{key: "TEXT NOT NULL DEFAULT ''" for key in _BANK_FIELDS},
        },
    }
    for table, columns in migrations.items():
        if db.postgres:
            existing = {row["column_name"] for row in db.execute(
                """SELECT column_name FROM information_schema.columns
                   WHERE table_schema = ? AND table_name = ?""", (POSTGRES_SCHEMA, table)
            )}
        else:
            existing = {row["name"] for row in db.execute(f"PRAGMA table_info({table})")}
        for key, definition in columns.items():
            if key not in existing:
                db.execute(f"ALTER TABLE {table} ADD COLUMN {key} {definition}")
    db.execute(
        """INSERT INTO billing_settings (
               id,bank_id,account_no,account_name,pro_price_vnd,business_price_vnd,credit_pack_price_vnd,updated_at
           )
           VALUES (1,'','','',199000,499000,?,?) ON CONFLICT(id) DO NOTHING""",
        (DEFAULT_CREDIT_PACK_PRICE_VND, _now()),
    )
    db.execute("""UPDATE billing_settings SET account_name = ''
                  WHERE account_no = '' AND account_name <> '' AND payments_enabled = 0""")
    db.execute("CREATE INDEX IF NOT EXISTS billing_orders_user ON billing_orders(user_id, created_at DESC)")
    db.execute("CREATE INDEX IF NOT EXISTS billing_orders_status ON billing_orders(status, created_at DESC)")
    db.execute("CREATE UNIQUE INDEX IF NOT EXISTS transfer_ref ON billing_orders(transaction_ref)")
    db.execute(f"""
        CREATE TABLE IF NOT EXISTS admin_audit (
            id {identity}, created_at TEXT NOT NULL, actor_id TEXT NOT NULL,
            actor_email TEXT NOT NULL, action TEXT NOT NULL, target TEXT NOT NULL, detail TEXT NOT NULL
        )
    """)
    db.execute("""
        CREATE TABLE IF NOT EXISTS system_settings (
            id INTEGER PRIMARY KEY CHECK (id = 1),
            registration_open INTEGER NOT NULL DEFAULT 1,
            daily_gemini_limit INTEGER NOT NULL DEFAULT -1,
            banner_enabled INTEGER NOT NULL DEFAULT 0,
            banner_tone TEXT NOT NULL DEFAULT 'info' CHECK (banner_tone IN ('info','promo','warning')),
            banner_title TEXT NOT NULL DEFAULT '',
            banner_message TEXT NOT NULL DEFAULT '',
            updated_at TEXT NOT NULL
        )
    """)
    db.execute(
        """INSERT INTO system_settings (id, updated_at)
           VALUES (1, ?) ON CONFLICT(id) DO NOTHING""",
        (_now(),),
    )
    db.execute("""
        CREATE TABLE IF NOT EXISTS promo_codes (
            code TEXT PRIMARY KEY,
            kind TEXT NOT NULL CHECK (kind IN ('gift_plan','gift_credits','discount_pct')),
            target_plan TEXT NOT NULL DEFAULT 'pro' CHECK (target_plan IN ('pro','business','credit_pack','any')),
            duration_days INTEGER NOT NULL DEFAULT 7,
            credit_amount INTEGER NOT NULL DEFAULT 0,
            discount_pct INTEGER NOT NULL DEFAULT 0,
            max_uses INTEGER NOT NULL DEFAULT 50,
            used_count INTEGER NOT NULL DEFAULT 0,
            expires_at BIGINT NOT NULL DEFAULT 0,
            is_active INTEGER NOT NULL DEFAULT 1,
            description TEXT NOT NULL DEFAULT '',
            created_at TEXT NOT NULL
        )
    """)
    if db.postgres:
        db.execute("ALTER TABLE promo_codes ADD COLUMN IF NOT EXISTS credit_amount INTEGER NOT NULL DEFAULT 0")
        # Relax legacy PostgreSQL CHECK constraints when upgrading from v2 -> v3
        for tbl, keyword, cname, expr in (
            ("billing_orders", "credit_pack", "billing_orders_target_plan_v3_check", "target_plan IN ('pro','business','credit_pack')"),
            ("promo_codes", "gift_credits", "promo_codes_kind_v3_check", "kind IN ('gift_plan','gift_credits','discount_pct')"),
            ("promo_codes", "credit_pack", "promo_codes_target_plan_v3_check", "target_plan IN ('pro','business','credit_pack','any')"),
        ):
            constraints = db.execute(
                """SELECT c.conname, pg_get_constraintdef(c.oid) AS def
                   FROM pg_constraint c
                   JOIN pg_class t ON t.oid = c.conrelid
                   JOIN pg_namespace n ON n.oid = t.relnamespace
                   WHERE n.nspname = ? AND t.relname = ? AND c.contype = 'c'""",
                (POSTGRES_SCHEMA, tbl),
            ).fetchall()
            col_name = "kind" if "kind" in expr else "target_plan"
            has_new = any(keyword in str(r["def"]) and col_name in str(r["def"]) for r in constraints)
            if not has_new:
                for r in constraints:
                    cdef = str(r["def"])
                    if col_name in cdef and keyword not in cdef:
                        db.conn.execute(
                            sql.SQL("ALTER TABLE {} DROP CONSTRAINT IF EXISTS {}").format(
                                sql.Identifier(tbl), sql.Identifier(str(r["conname"]))
                            )
                        )
                db.conn.execute(
                    sql.SQL("ALTER TABLE {} ADD CONSTRAINT {} CHECK (" + expr + ")").format(
                        sql.Identifier(tbl), sql.Identifier(cname)
                    )
                )
    else:
        existing_pc = {row["name"] for row in db.execute("PRAGMA table_info(promo_codes)")}
        if "credit_amount" not in existing_pc:
            db.execute("ALTER TABLE promo_codes ADD COLUMN credit_amount INTEGER NOT NULL DEFAULT 0")
    db.execute("""
        CREATE TABLE IF NOT EXISTS promo_redemptions (
            code TEXT NOT NULL REFERENCES promo_codes(code) ON DELETE CASCADE,
            user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            redeemed_at TEXT NOT NULL,
            order_code TEXT NOT NULL DEFAULT '',
            PRIMARY KEY (code, user_id)
        )
    """)
    db.execute("""
        CREATE TABLE IF NOT EXISTS identity_promo_claims (
            code TEXT NOT NULL REFERENCES promo_codes(code) ON DELETE CASCADE,
            identity_hash TEXT NOT NULL,
            claimed_at TEXT NOT NULL,
            PRIMARY KEY (code, identity_hash)
        )
    """)


@contextmanager
def _billing_write() -> Iterator[Database]:
    with _connect() as db:
        if not db.postgres:
            db.execute("BEGIN IMMEDIATE")
        yield db


def _locked_user(db: Database, user_id: str) -> dict[str, Any] | None:
    row = db.execute(
        """SELECT id, email, plan, plan_expires_at, credit_balance, credit_expires_at, is_active
           FROM users WHERE id = ?"""
        + (" FOR UPDATE" if db.postgres else ""), (user_id,),
    ).fetchone()
    return _normalize_user_row(row) if row else None


def _audit(db: Database, actor_id: str, action: str, target: str, detail: str) -> None:
    # Keep operational metadata only. Never persist bank details, transaction refs or free-text notes here.
    if actor_id != configured_admin_id():
        raise BillingConflict("Quyền quản trị đã thay đổi. Vui lòng đăng nhập lại.")
    written = db.execute(
        """INSERT INTO admin_audit (created_at,actor_id,actor_email,action,target,detail)
           SELECT ?,id,email,?,?,? FROM users WHERE id = ? AND is_active = 1""",
        (_now(), action, target, detail, actor_id),
    )
    if written.rowcount != 1:
        raise BillingConflict("Tài khoản quản trị không còn hoạt động.")


def admin_audit_log() -> list[dict[str, Any]]:
    with _connect() as db:
        rows = db.execute(
            """SELECT id,created_at,actor_email,action,target,detail
               FROM admin_audit ORDER BY id DESC LIMIT 100"""
        ).fetchall()
        return [dict(row) for row in rows]


def _billing_settings(db: Database, lock: bool = False) -> dict[str, Any]:
    row = db.execute(
        """SELECT bank_id,account_no,account_name,pro_price_vnd,business_price_vnd,
                  credit_pack_price_vnd,payments_enabled
           FROM billing_settings WHERE id = 1"""
        + (" FOR UPDATE" if lock and db.postgres else ""),
    ).fetchone()
    return {
        **dict(row),
        "credit_pack_price_vnd": int(row["credit_pack_price_vnd"] or DEFAULT_CREDIT_PACK_PRICE_VND),
        "payments_enabled": bool(row["payments_enabled"]),
    }


def update_billing_settings(actor_id: str, inp: BillingSettingsInput) -> dict[str, Any]:
    with _billing_write() as db:
        previous = _billing_settings(db, lock=True)
        changed = any(previous[k] != getattr(inp, k) for k in _BANK_FIELDS)
        if changed and db.execute(
            "SELECT 1 FROM billing_orders WHERE status='pending' AND account_no <> '' LIMIT 1"
        ).fetchone():
            raise BillingConflict("Hãy đối soát các đơn đang chờ trước khi đổi tài khoản nhận tiền.")
        db.execute(
            """UPDATE billing_settings SET bank_id=?, account_no=?, account_name=?,
               pro_price_vnd=?, business_price_vnd=?, credit_pack_price_vnd=?,
               payments_enabled=?, updated_at=? WHERE id=1""",
            (inp.bank_id, inp.account_no, inp.account_name, inp.pro_price_vnd,
             inp.business_price_vnd, inp.credit_pack_price_vnd, int(inp.payments_enabled), _now()),
        )
        detail = (
            f"{'Bật' if inp.payments_enabled else 'Tắt'} nhận tiền. "
            f"Gói Lẻ {inp.credit_pack_price_vnd} đ, Pro {inp.pro_price_vnd} đ, Business {inp.business_price_vnd} đ."
        )
        if changed:
            detail += " Đã đổi thông tin người nhận."
        _audit(db, actor_id, "Cấu hình thanh toán", "Hệ thống", detail)
        return _billing_settings(db)


def _order_item(row: Any, *, show_bank: bool = True) -> BillingOrderItem:
    data = dict(row)
    data["credits_granted"] = int(data.get("credits_granted") or 0)
    if not show_bank:
        data.update(dict.fromkeys(_BANK_FIELDS, ""))
    return BillingOrderItem(**data)


def shop_billing(user_id: str, is_admin: bool) -> dict[str, Any]:
    with _connect() as db:
        settings = _billing_settings(db)
        if not settings["payments_enabled"] and not is_admin:
            settings.update(dict.fromkeys(_BANK_FIELDS, ""))
        rows = db.execute(
            """SELECT * FROM billing_orders WHERE user_id = ?
               ORDER BY CASE WHEN status='pending' THEN 0 ELSE 1 END, created_at DESC LIMIT 15""",
            (user_id,),
        ).fetchall()
        return {
            **settings,
            "term_days": BILLING_TERM_DAYS,
            "credit_pack_credits": CREDIT_PACK_CREDITS,
            "credit_pack_days": CREDIT_PACK_TERM_DAYS,
            "orders": [_order_item(r, show_bank=settings["payments_enabled"] and r["status"] == "pending")
                       for r in rows],
        }


_PLAN_RANK = {"free": 0, "pro": 1, "business": 2}


def _check_plan_change(user: dict[str, Any], target_plan: str) -> None:
    if not user["is_active"] or user["role"] == "admin":
        raise BillingConflict("Tài khoản này không thể nhận gói trả phí.")
    if target_plan == "credit_pack":
        return
    if user["plan"] != "free":
        if not user["plan_expires_at"]:
            raise BillingConflict("Tài khoản đã có gói không giới hạn thời hạn.")
        if _PLAN_RANK.get(target_plan, 0) < _PLAN_RANK.get(user["plan"], 0):
            raise BillingConflict("Bạn đang dùng gói cao hơn còn hiệu lực. Chỉ có thể gia hạn cùng gói hoặc nâng cấp.")


def create_billing_order(
    user_id: str,
    inp: CreateBillingOrderInput,
    *,
    identity_hashes: Sequence[str] = (),
) -> BillingOrderItem:
    with _billing_write() as db:
        settings = _billing_settings(db, lock=True)
        if not settings["payments_enabled"] or not all(settings[key] for key in _BANK_FIELDS):
            raise BillingConflict("Hệ thống đang tạm dừng nhận thanh toán.")
        # Lock the shop first so simultaneous submissions cannot open multiple payment requests.
        user = _locked_user(db, user_id)
        if not user:
            raise BillingConflict("Tài khoản không tồn tại.")
        _check_plan_change(user, inp.target_plan)
        pending = db.execute(
            """SELECT * FROM billing_orders WHERE user_id=? AND status='pending'
               ORDER BY created_at DESC LIMIT 1""", (user_id,),
        ).fetchone()
        if pending:
            if (
                pending["target_plan"] == inp.target_plan
                and pending["months"] == inp.months
                and pending["amount_vnd"] == inp.expected_amount_vnd
                and (pending["promo_code"] or "") == inp.promo_code
                and pending["account_no"]
            ):
                return _order_item(pending)
            raise BillingConflict("Bạn đã có đơn chờ xử lý. Hãy kiểm tra đơn hiện tại.")

        if inp.target_plan == "credit_pack":
            base_amount = settings["credit_pack_price_vnd"] * inp.months
            credits_granted = CREDIT_PACK_CREDITS * inp.months
        else:
            base_amount = settings[f"{inp.target_plan}_price_vnd"] * inp.months
            credits_granted = 0

        discount_vnd = 0
        promo_code = inp.promo_code.strip().upper()
        if promo_code:
            promo = _validate_promo_row(
                db, user_id, promo_code, lock=True, identity_hashes=identity_hashes
            )
            if promo["kind"] != "discount_pct":
                raise BillingConflict("Đây là mã kích hoạt trực tiếp. Hãy dùng ở ô Kích hoạt Giftcode.")
            if promo["target_plan"] not in ("any", inp.target_plan):
                target_label = "GÓI LẺ" if promo["target_plan"] == "credit_pack" else promo["target_plan"].upper()
                raise BillingConflict(f"Mã {promo_code} chỉ áp dụng cho gói {target_label}.")
            raw_discount = (base_amount * int(promo["discount_pct"])) // 100
            amount = max(10_000, base_amount - raw_discount)
            discount_vnd = max(0, base_amount - amount)
        else:
            amount = base_amount

        if amount != inp.expected_amount_vnd:
            raise BillingConflict("Bảng giá hoặc mã giảm giá đã thay đổi. Hãy tải lại và kiểm tra tổng tiền.")

        code = "RP" + uuid.uuid4().hex[:16].upper()
        if promo_code:
            claimed = db.execute(
                """INSERT INTO promo_redemptions (code, user_id, redeemed_at, order_code)
                   VALUES (?, ?, ?, ?) ON CONFLICT(code, user_id) DO NOTHING""",
                (promo_code, user_id, _now(), code),
            )
            if not claimed.rowcount:
                raise BillingConflict("Shop của bạn đã sử dụng mã ưu đãi này rồi.")
            taken = db.execute(
                """UPDATE promo_codes SET used_count = used_count + 1
                   WHERE code = ? AND is_active = 1 AND used_count < max_uses""",
                (promo_code,),
            )
            if not taken.rowcount:
                raise BillingConflict("Mã ưu đãi vừa hết lượt sử dụng.")

        row = db.execute(
            """INSERT INTO billing_orders (order_code,user_id,user_email,target_plan,amount_vnd,
                   months,credits_granted,created_at,bank_id,account_no,account_name,promo_code,discount_vnd)
               VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?) RETURNING *""",
            (code, user_id, user["email"], inp.target_plan, amount, inp.months, credits_granted, _now(),
             settings["bank_id"], settings["account_no"], settings["account_name"], promo_code, discount_vnd),
        ).fetchone()
        return _order_item(row)


def list_all_billing_orders(status_filter: str = "", limit: int = 100) -> list[AdminOrderItem]:
    with _connect() as db:
        rows = db.execute(
            """SELECT * FROM billing_orders WHERE (? = '' OR status = ?)
               ORDER BY created_at DESC LIMIT ?""", (status_filter, status_filter, limit),
        ).fetchall()
        return [AdminOrderItem(**{**dict(row), "credits_granted": int(row["credits_granted"] or 0)}) for row in rows]


def process_billing_order(
    actor_id: str, order_code: str, inp: AdminProcessOrderInput,
) -> BillingOrderItem | None:
    """A bank reference can fund precisely one order. Order, entitlement and audit commit together."""
    with _billing_write() as db:
        row = db.execute(
            "SELECT * FROM billing_orders WHERE order_code = ?" + (" FOR UPDATE" if db.postgres else ""),
            (order_code.strip().upper(),),
        ).fetchone()
        if not row:
            return None

        status = "approved" if inp.action == "approve" else "rejected"
        if status == "approved" and inp.confirmed_amount_vnd != row["amount_vnd"]:
            raise BillingConflict("Số tiền thực nhận không khớp với đơn.")
        if row["status"] != "pending":
            if row["status"] == status and (
                (status == "approved" and row["transaction_ref"] == inp.transaction_ref)
                or (status == "rejected" and row["note"] == inp.note)
            ):
                return _order_item(row)
            raise BillingConflict("Đơn đã được xử lý. Vui lòng tải lại danh sách.")

        expiry = 0
        new_credit_bal = 0
        credits_to_add = 0
        is_credit_pack = row["target_plan"] == "credit_pack"
        if status == "approved":
            user = _locked_user(db, row["user_id"])
            if not user or row["user_id"] == actor_id:
                raise BillingConflict("Không thể cấp gói cho tài khoản này.")
            _check_plan_change(user, row["target_plan"])
            now_ts = int(time.time())
            if is_credit_pack:
                credits_to_add = int(row["credits_granted"] or 0) or (int(row["months"]) * CREDIT_PACK_CREDITS)
                cur_bal, cur_exp = effective_credit_balance(
                    user["credit_balance"], user["credit_expires_at"], now_ts,
                )
                new_credit_bal = cur_bal + credits_to_add
                expiry = max(cur_exp, now_ts + CREDIT_PACK_TERM_DAYS * 86400)
            else:
                added_sec = row["months"] * BILLING_TERM_DAYS * 86400
                if user["plan"] == "pro" and row["target_plan"] == "business" and user["plan_expires_at"] > now_ts:
                    settings = _billing_settings(db)
                    remaining_sec = max(0, user["plan_expires_at"] - now_ts)
                    ratio = min(1.0, settings["pro_price_vnd"] / max(1, settings["business_price_vnd"]))
                    expiry = now_ts + int(round(remaining_sec * ratio)) + added_sec
                else:
                    expiry = max(now_ts, user["plan_expires_at"]) + added_sec

        try:
            updated = db.execute(
                """UPDATE billing_orders SET status=?, processed_at=?, note=?, transaction_ref=?,
                       entitlement_expires_at=? WHERE order_code=? AND status='pending' RETURNING *""",
                (status, _now(), inp.note, inp.transaction_ref or None, expiry, row["order_code"]),
            ).fetchone()
        except (sqlite3.IntegrityError, psycopg.errors.UniqueViolation) as exc:
            raise BillingConflict("Mã giao dịch đã được dùng để xác nhận đơn khác.") from exc
        if not updated:
            raise BillingConflict("Đơn đã được xử lý.")
        if status == "approved":
            if is_credit_pack:
                db.execute(
                    "UPDATE users SET credit_balance=?, credit_expires_at=? WHERE id=?",
                    (new_credit_bal, expiry, row["user_id"]),
                )
            else:
                db.execute(
                    "UPDATE users SET plan=?, plan_expires_at=? WHERE id=?",
                    (row["target_plan"], expiry, row["user_id"]),
                )
        elif row["promo_code"]:
            released = db.execute(
                "DELETE FROM promo_redemptions WHERE code=? AND user_id=? AND order_code=?",
                (row["promo_code"], row["user_id"], row["order_code"]),
            )
            if released.rowcount:
                db.execute(
                    """UPDATE promo_codes SET used_count = CASE WHEN used_count > 0 THEN used_count - 1 ELSE 0 END
                       WHERE code=?""",
                    (row["promo_code"],),
                )
        action = "Xác nhận thanh toán" if status == "approved" else "Từ chối đơn"
        audit_detail = (
            f"Gói Lẻ +{credits_to_add or (int(row['months']) * CREDIT_PACK_CREDITS)} lượt ({row['months']} gói), {row['amount_vnd']} đ."
            if is_credit_pack
            else f"{row['target_plan'].upper()}, {row['months']} kỳ, {row['amount_vnd']} đ."
        )
        _audit(db, actor_id, action, row["order_code"], audit_detail)
        return _order_item(updated)


def _escape_like(raw: str) -> str:
    return raw.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


def admin_list_users(
    search: str,
    midnight_ts: int,
    limit: int = 100,
    plan_filter: str = "",
    sort_by: str = "newest",
) -> list[dict[str, Any]]:
    # Only aggregated counts. No credentials or shop report text belongs in this view.
    now_ts = int(time.time())
    owner_id = configured_admin_id()
    like_term = f"%{_escape_like(search.strip().casefold())}%"
    where_clauses = ["u.email LIKE ? ESCAPE '\\'"]
    params: list[Any] = [now_ts, midnight_ts, midnight_ts, like_term]

    if plan_filter == "locked":
        where_clauses.append("u.is_active = 0")
    elif plan_filter in ("pro", "business"):
        where_clauses.append("u.id <> ? AND u.plan = ? AND u.plan_expires_at > ?")
        params.extend([owner_id, plan_filter, now_ts])
    elif plan_filter == "free":
        where_clauses.append("u.id <> ? AND (u.plan = 'free' OR u.plan_expires_at <= ?)")
        params.extend([owner_id, now_ts])

    order_sql = "u.created_at DESC"
    if sort_by == "usage":
        order_sql = "(COALESCE(a.used,0) + COALESCE(t.used,0)) DESC, report_count DESC, u.created_at DESC"
    elif sort_by == "reports":
        order_sql = "report_count DESC, u.created_at DESC"

    params.append(limit)
    with _connect() as db:
        rows = db.execute(
            f"""SELECT u.id, u.email, u.plan, u.plan_expires_at, u.credit_balance, u.credit_expires_at,
                       u.is_active, u.created_at,
                       COALESCE(u.admin_note, '') AS admin_note,
                       CASE WHEN COALESCE(u.google_sub, '') <> '' THEN 1 ELSE 0 END AS has_google,
                       (SELECT COUNT(*) FROM auth_sessions se WHERE se.user_id=u.id AND se.expires_at>?) AS active_sessions,
                       (SELECT COUNT(*) FROM analysis_sessions s WHERE s.user_id=u.id) AS report_count,
                       COALESCE((SELECT MAX(s.created_at) FROM analysis_sessions s WHERE s.user_id=u.id), '') AS last_report_at,
                       COALESCE(a.used,0) AS analysis_used_today, COALESCE(t.used,0) AS tools_used_today
                FROM users u
                LEFT JOIN usage_counters a ON a.subject=u.id AND a.scope='analysis' AND a.expires_at=?
                LEFT JOIN usage_counters t ON t.subject=u.id AND t.scope='tools' AND t.expires_at=?
                WHERE {' AND '.join(where_clauses)}
                ORDER BY {order_sql}
                LIMIT ?""",
            tuple(params),
        ).fetchall()
        users = []
        for row in rows:
            norm = _normalize_user_row(row)
            users.append(
                {
                    **dict(row),
                    "has_google": bool(row["has_google"]),
                    "active_sessions": int(row["active_sessions"] or 0),
                    **{
                        field: norm[field]
                        for field in ("role", "plan", "plan_expires_at", "credit_balance", "credit_expires_at", "is_active")
                    },
                }
            )
        return users


def admin_update_user(actor_id: str, target_id: str, inp: AdminUpdateUserInput) -> bool:
    with _billing_write() as db:
        user = _locked_user(db, target_id)
        if not user:
            return False
        if target_id == actor_id or user["role"] == "admin":
            raise BillingConflict("Không thể thay đổi tài khoản chủ hệ thống tại đây.")
        changes = []
        now_ts = int(time.time())
        if inp.plan is not None:
            if db.execute(
                "SELECT 1 FROM billing_orders WHERE user_id=? AND status='pending' LIMIT 1", (target_id,)
            ).fetchone():
                raise BillingConflict("Hãy đối soát đơn chờ của shop trước khi đổi gói thủ công.")
            expiry = 0 if inp.plan == "free" else now_ts + inp.duration_days * 86400
            db.execute("UPDATE users SET plan=?, plan_expires_at=? WHERE id=?",
                       (inp.plan, expiry, target_id))
            change = f"{user['plan'].upper()} → {inp.plan.upper()}"
            changes.append(change + (f" ({inp.duration_days} ngày)" if expiry else ""))
        if inp.add_credits is not None and inp.add_credits != 0:
            cur_bal, cur_exp = effective_credit_balance(
                user["credit_balance"], user["credit_expires_at"], now_ts,
            )
            new_bal = max(0, cur_bal + inp.add_credits)
            if new_bal == 0:
                new_exp = 0
            elif inp.add_credits > 0:
                new_exp = max(cur_exp, now_ts + inp.credit_days * 86400)
            else:
                new_exp = cur_exp
            db.execute(
                "UPDATE users SET credit_balance=?, credit_expires_at=? WHERE id=?",
                (new_bal, new_exp, target_id),
            )
            sign = "+" if inp.add_credits > 0 else ""
            changes.append(f"Lượt lẻ {sign}{inp.add_credits} (số dư: {new_bal})")
        if inp.is_active is not None:
            db.execute("UPDATE users SET is_active=? WHERE id=?", (int(inp.is_active), target_id))
            if not inp.is_active:
                db.execute("DELETE FROM auth_sessions WHERE user_id=?", (target_id,))
                db.execute("DELETE FROM verification_codes WHERE user_id=?", (target_id,))
            changes.append("Mở khóa" if inp.is_active else "Khóa và thu hồi phiên")
        if inp.reset_daily_quota:
            db.execute(
                "DELETE FROM usage_counters WHERE scope IN ('analysis', 'tools') AND subject=?",
                (target_id,),
            )
            changes.append("Đặt lại hạn mức ngày")
        if inp.admin_note is not None:
            db.execute("UPDATE users SET admin_note=? WHERE id=?", (inp.admin_note, target_id))
            changes.append("Cập nhật ghi chú CSKH")
        _audit(db, actor_id, "Cập nhật shop", user["email"], ". ".join(changes))
        return True


def admin_create_user(
    actor_id: str,
    email: str,
    password_hash: str,
    plan: str = "free",
    duration_days: int = 30,
    admin_note: str = "",
    midnight_ts: int = 0,
) -> dict[str, Any]:
    clean_email = email.strip().casefold()
    expiry = 0 if plan == "free" else int(time.time()) + duration_days * 86400
    user_id = uuid.uuid4().hex
    created_at = _now()
    with _billing_write() as db:
        try:
            db.execute(
                """INSERT INTO users (id, email, password_hash, created_at, role, plan, plan_expires_at, is_active, admin_note)
                   VALUES (?, ?, ?, ?, 'user', ?, ?, 1, ?)""",
                (user_id, clean_email, password_hash, created_at, plan, expiry, admin_note.strip()),
            )
        except (sqlite3.IntegrityError, psycopg.errors.UniqueViolation) as exc:
            raise BillingConflict("Email này đã tồn tại trong hệ thống.") from exc
        detail = f"Gói khởi tạo: {plan.upper()}" + (f" ({duration_days} ngày)" if expiry else "")
        _audit(db, actor_id, "Tạo tài khoản shop", clean_email, detail)
    return {
        "id": user_id,
        "email": clean_email,
        "role": "user",
        "plan": plan,
        "plan_expires_at": expiry,
        "credit_balance": 0,
        "credit_expires_at": 0,
        "is_active": True,
        "created_at": created_at,
        "report_count": 0,
        "last_report_at": "",
        "admin_note": admin_note.strip(),
        "analysis_used_today": 0,
        "tools_used_today": 0,
        "has_google": False,
        "active_sessions": 0,
    }


def admin_get_user_detail(target_id: str, midnight_ts: int) -> dict[str, Any] | None:
    now_ts = int(time.time())
    with _connect() as db:
        row = db.execute(
            """SELECT u.id, u.email, u.plan, u.plan_expires_at, u.credit_balance, u.credit_expires_at,
                      u.is_active, u.created_at,
                      COALESCE(u.admin_note, '') AS admin_note,
                      CASE WHEN COALESCE(u.google_sub, '') <> '' THEN 1 ELSE 0 END AS has_google,
                      (SELECT COUNT(*) FROM auth_sessions se WHERE se.user_id=u.id AND se.expires_at>?) AS active_sessions,
                      (SELECT COUNT(*) FROM analysis_sessions s WHERE s.user_id=u.id) AS report_count,
                      COALESCE((SELECT MAX(s.created_at) FROM analysis_sessions s WHERE s.user_id=u.id), '') AS last_report_at,
                      COALESCE(a.used,0) AS analysis_used_today, COALESCE(t.used,0) AS tools_used_today
               FROM users u
               LEFT JOIN usage_counters a ON a.subject=u.id AND a.scope='analysis' AND a.expires_at=?
               LEFT JOIN usage_counters t ON t.subject=u.id AND t.scope='tools' AND t.expires_at=?
               WHERE u.id = ?""",
            (now_ts, midnight_ts, midnight_ts, target_id),
        ).fetchone()
        if not row:
            return None
        norm = _normalize_user_row(row)
        user_item = {
            **dict(row),
            "has_google": bool(row["has_google"]),
            "active_sessions": int(row["active_sessions"] or 0),
            **{
                field: norm[field]
                for field in ("role", "plan", "plan_expires_at", "credit_balance", "credit_expires_at", "is_active")
            },
        }
        reports = [
            dict(r)
            for r in db.execute(
                """SELECT session_id, created_at, product_title, source_url, mode,
                          total_reviews, valid_reviews, negative_pct, top_pain_point
                   FROM analysis_sessions WHERE user_id = ?
                   ORDER BY created_at DESC, session_id DESC LIMIT 50""",
                (target_id,),
            ).fetchall()
        ]
        orders = [
            AdminOrderItem(**dict(r))
            for r in db.execute(
                "SELECT * FROM billing_orders WHERE user_id = ? ORDER BY created_at DESC LIMIT 30",
                (target_id,),
            ).fetchall()
        ]
        return {"user": user_item, "reports": reports, "orders": orders}


def admin_reset_user_password(actor_id: str, target_id: str, new_password_hash: str) -> bool:
    with _billing_write() as db:
        user = _locked_user(db, target_id)
        if not user:
            return False
        if target_id == actor_id or user["role"] == "admin":
            raise BillingConflict("Không thể đặt lại mật khẩu tài khoản chủ hệ thống tại đây.")
        db.execute("UPDATE users SET password_hash = ? WHERE id = ?", (new_password_hash, target_id))
        db.execute("DELETE FROM auth_sessions WHERE user_id = ?", (target_id,))
        db.execute("DELETE FROM verification_codes WHERE user_id = ?", (target_id,))
        _audit(db, actor_id, "Đặt lại mật khẩu shop", user["email"], "Cập nhật mật khẩu mới và thu hồi phiên cũ.")
        return True


def admin_revoke_user_sessions(actor_id: str, target_id: str) -> int | None:
    with _billing_write() as db:
        user = _locked_user(db, target_id)
        if not user:
            return None
        if target_id == actor_id or user["role"] == "admin":
            raise BillingConflict("Không thể thu hồi phiên tài khoản chủ hệ thống tại đây.")
        cur = db.execute("DELETE FROM auth_sessions WHERE user_id = ?", (target_id,))
        db.execute("DELETE FROM verification_codes WHERE user_id = ?", (target_id,))
        revoked = int(cur.rowcount or 0)
        _audit(db, actor_id, "Đăng xuất ép buộc shop", user["email"], f"Đã ngắt {revoked} phiên hoạt động.")
        return revoked


def admin_delete_user_report(actor_id: str, target_id: str, session_id: str) -> bool:
    with _billing_write() as db:
        user = _locked_user(db, target_id)
        if not user:
            return False
        row = db.execute(
            "SELECT product_title FROM analysis_sessions WHERE user_id = ? AND session_id = ?",
            (target_id, session_id),
        ).fetchone()
        if not row:
            return False
        db.execute(
            "DELETE FROM public_shares WHERE user_id = ? AND kind = 'session' AND target_id = ?",
            (target_id, session_id),
        )
        db.execute("DELETE FROM analysis_sessions WHERE user_id = ? AND session_id = ?", (target_id, session_id))
        _audit(
            db,
            actor_id,
            "Xóa báo cáo của shop",
            user["email"],
            f"Đã xóa phiên {session_id[:8]} ({str(row['product_title'])[:60]}).",
        )
        return True


def admin_delete_user(actor_id: str, target_id: str) -> bool:
    with _billing_write() as db:
        user = _locked_user(db, target_id)
        if not user:
            return False
        if target_id == actor_id or user["role"] == "admin":
            raise BillingConflict("Không thể xóa tài khoản chủ hệ thống.")
        approved = db.execute(
            "SELECT COUNT(*) AS cnt FROM billing_orders WHERE user_id = ? AND status = 'approved'",
            (target_id,),
        ).fetchone()
        if approved and int(approved["cnt"] or 0) > 0:
            raise BillingConflict(
                "Tài khoản đã có đơn thanh toán đã duyệt (dữ liệu kế toán). "
                "Hãy dùng nút Khóa tài khoản thay vì xóa để bảo toàn báo cáo doanh thu."
            )
        # Clean up non-approved orders & refund any discount promo usage tied to pending orders
        pending_promos = db.execute(
            "SELECT promo_code FROM billing_orders WHERE user_id = ? AND status = 'pending' AND promo_code <> ''",
            (target_id,),
        ).fetchall()
        for p in pending_promos:
            db.execute(
                "UPDATE promo_codes SET used_count = CASE WHEN used_count > 0 THEN used_count - 1 ELSE 0 END WHERE code = ?",
                (p["promo_code"],),
            )
        db.execute("DELETE FROM billing_orders WHERE user_id = ?", (target_id,))
        db.execute("DELETE FROM promo_redemptions WHERE user_id = ?", (target_id,))
        db.execute("DELETE FROM usage_counters WHERE subject = ?", (target_id,))
        db.execute("DELETE FROM verification_codes WHERE user_id = ? OR target = ?", (target_id, user["email"]))
        db.execute("DELETE FROM auth_sessions WHERE user_id = ?", (target_id,))
        db.execute("DELETE FROM public_shares WHERE user_id = ?", (target_id,))
        db.execute("DELETE FROM market_reports WHERE user_id = ?", (target_id,))
        db.execute("DELETE FROM alert_logs WHERE user_id = ?", (target_id,))
        db.execute("DELETE FROM alert_settings WHERE user_id = ?", (target_id,))
        db.execute("DELETE FROM analysis_sessions WHERE user_id = ?", (target_id,))
        db.execute("DELETE FROM users WHERE id = ?", (target_id,))
        _audit(db, actor_id, "Xóa tài khoản shop", user["email"], "Đã xóa vĩnh viễn tài khoản và toàn bộ dữ liệu liên quan.")
        return True


def _vn_day_key(iso_text: str) -> str:
    if not iso_text:
        return ""
    try:
        dt = datetime.fromisoformat(iso_text.replace("Z", "+00:00"))
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt.astimezone(VIETNAM_TZ).strftime("%Y-%m-%d")
    except ValueError:
        return ""


def admin_overview_stats(midnight_ts: int) -> dict[str, Any]:
    # Active payments must match the shop's current entitlement. Exclude grants and the owner.
    with _connect() as db:
        owner_id = configured_admin_id()
        now_ts = int(time.time())
        params = (owner_id, now_ts)
        paid = db.execute(
            """SELECT u.plan, COUNT(*) AS shops, SUM(o.amount_vnd / o.months) AS monthly
               FROM users u
               JOIN billing_orders o ON o.order_code = (
                   SELECT bo.order_code FROM billing_orders bo
                   WHERE bo.user_id = u.id
                     AND bo.status = 'approved'
                     AND bo.target_plan = u.plan
                     AND bo.entitlement_expires_at > ?
                   ORDER BY bo.entitlement_expires_at DESC, bo.processed_at DESC
                   LIMIT 1
               )
               WHERE u.id <> ? AND u.is_active = 1 AND u.plan_expires_at > ?
               GROUP BY u.plan""",
            (now_ts, owner_id, now_ts),
        ).fetchall()

        now_vn = datetime.now(VIETNAM_TZ)
        start_14d_vn = (now_vn - timedelta(days=13)).replace(hour=0, minute=0, second=0, microsecond=0)
        cutoff_14d_utc = start_14d_vn.astimezone(timezone.utc).isoformat()
        cutoff_7d_utc = (now_vn - timedelta(days=7)).astimezone(timezone.utc).isoformat()

        stats = db.execute(
            """SELECT (SELECT COUNT(*) FROM users WHERE id<>?) AS total_users,
                      (SELECT COUNT(*) FROM users WHERE id<>? AND created_at>=?) AS new_users_7d,
                      (SELECT COUNT(*) FROM users WHERE id<>? AND is_active=1 AND credit_balance>0
                          AND (credit_expires_at=0 OR credit_expires_at>?)) AS credit_pack_users,
                      (SELECT COUNT(*) FROM analysis_sessions) AS total_reports,
                      (SELECT COUNT(*) FROM billing_orders WHERE status='pending') AS pending_orders,
                      (SELECT COALESCE(SUM(amount_vnd),0) FROM billing_orders
                          WHERE status='pending') AS pending_amount_vnd,
                      (SELECT COALESCE(SUM(amount_vnd),0) FROM billing_orders
                          WHERE status='approved') AS approved_revenue_vnd,
                      (SELECT COALESCE(SUM(amount_vnd),0) FROM billing_orders
                          WHERE status='approved' AND target_plan='credit_pack') AS credit_pack_revenue_vnd,
                      (SELECT COUNT(*) FROM promo_codes
                          WHERE is_active=1 AND used_count<max_uses AND (expires_at=0 OR expires_at>?)) AS active_promos,
                      (SELECT COALESCE(SUM(used),0) FROM usage_counters
                          WHERE scope IN ('analysis','tools') AND expires_at=?) AS ai_calls_today""",
            (owner_id, owner_id, cutoff_7d_utc, owner_id, now_ts, now_ts, midnight_ts),
        ).fetchone()

        sys_cfg = _system_settings_row(db)

        # Build 14-day daily time-series in Vietnam timezone (UTC+7) identically across SQLite & Postgres
        buckets: dict[str, dict[str, Any]] = {}
        for offset in range(14):
            day = start_14d_vn + timedelta(days=offset)
            iso_key = day.strftime("%Y-%m-%d")
            buckets[iso_key] = {
                "date": day.strftime("%d/%m"),
                "iso_date": iso_key,
                "revenue_vnd": 0,
                "new_users": 0,
                "new_reports": 0,
            }

        for r in db.execute(
            "SELECT created_at FROM users WHERE id<>? AND created_at>=?",
            (owner_id, cutoff_14d_utc),
        ).fetchall():
            k = _vn_day_key(str(r["created_at"]))
            if k in buckets:
                buckets[k]["new_users"] += 1

        for r in db.execute(
            "SELECT created_at FROM analysis_sessions WHERE created_at>=?",
            (cutoff_14d_utc,),
        ).fetchall():
            k = _vn_day_key(str(r["created_at"]))
            if k in buckets:
                buckets[k]["new_reports"] += 1

        for r in db.execute(
            "SELECT processed_at, created_at, amount_vnd FROM billing_orders WHERE status='approved' AND processed_at>=?",
            (cutoff_14d_utc,),
        ).fetchall():
            k = _vn_day_key(str(r["processed_at"] or r["created_at"]))
            if k in buckets:
                buckets[k]["revenue_vnd"] += int(r["amount_vnd"])

        paid_counts = {row["plan"]: int(row["shops"]) for row in paid}
        return {
            **dict(stats),
            "pro_users": paid_counts.get("pro", 0),
            "business_users": paid_counts.get("business", 0),
            "active_paid_users": sum(paid_counts.values()),
            "estimated_mrr_vnd": sum(int(row["monthly"]) for row in paid),
            "registration_open": bool(sys_cfg["registration_open"]),
            "banner_enabled": bool(sys_cfg["banner_enabled"]),
            "daily_series": list(buckets.values()),
        }


# ---- Super-Admin System Controls & Promo / Giftcode Engine ----


def _system_settings_row(db: Database) -> dict[str, Any]:
    row = db.execute(
        """SELECT registration_open, daily_gemini_limit, banner_enabled,
                  banner_tone, banner_title, banner_message
           FROM system_settings WHERE id = 1"""
    ).fetchone()
    if not row:
        return {
            "registration_open": True,
            "daily_gemini_limit": -1,
            "banner_enabled": False,
            "banner_tone": "info",
            "banner_title": "",
            "banner_message": "",
        }
    return {
        **dict(row),
        "registration_open": bool(row["registration_open"]),
        "daily_gemini_limit": int(row["daily_gemini_limit"]),
        "banner_enabled": bool(row["banner_enabled"]),
    }


def get_system_settings() -> dict[str, Any]:
    with _connect() as db:
        return _system_settings_row(db)


def is_registration_open() -> bool:
    try:
        return bool(get_system_settings()["registration_open"])
    except Exception:
        return True


def runtime_gemini_limit_override() -> int:
    try:
        return int(get_system_settings()["daily_gemini_limit"])
    except Exception:
        return -1


def get_public_announcement() -> SystemAnnouncementResponse:
    cfg = get_system_settings()
    if not cfg["banner_enabled"] or not str(cfg["banner_message"]).strip():
        return SystemAnnouncementResponse(enabled=False)
    return SystemAnnouncementResponse(
        enabled=True,
        tone=cfg["banner_tone"],
        title=str(cfg["banner_title"]),
        message=str(cfg["banner_message"]),
    )


def update_system_settings(actor_id: str, inp: AdminSystemSettings) -> dict[str, Any]:
    with _billing_write() as db:
        db.execute(
            """UPDATE system_settings SET
                   registration_open=?, daily_gemini_limit=?, banner_enabled=?,
                   banner_tone=?, banner_title=?, banner_message=?, updated_at=?
               WHERE id=1""",
            (
                int(inp.registration_open),
                int(inp.daily_gemini_limit),
                int(inp.banner_enabled),
                inp.banner_tone,
                inp.banner_title,
                inp.banner_message,
                _now(),
            ),
        )
        limit_note = "mặc định hệ thống" if inp.daily_gemini_limit < 0 else f"{inp.daily_gemini_limit} lượt/ngày"
        detail = (
            f"Đăng ký: {'Mở' if inp.registration_open else 'Khóa'}. "
            f"Trần Gemini: {limit_note}. "
            f"Banner: {'Bật' if inp.banner_enabled else 'Tắt'}."
        )
        _audit(db, actor_id, "Cấu hình vận hành", "Hệ thống", detail)
        return _system_settings_row(db)


def _promo_item(row: Any) -> PromoCodeItem:
    data = dict(row)
    data["is_active"] = bool(data["is_active"])
    data["credit_amount"] = int(data.get("credit_amount") or 0)
    return PromoCodeItem(**data)


def admin_list_promo_codes(limit: int = 100) -> list[PromoCodeItem]:
    with _connect() as db:
        rows = db.execute(
            "SELECT * FROM promo_codes ORDER BY created_at DESC LIMIT ?",
            (limit,),
        ).fetchall()
        return [_promo_item(r) for r in rows]


def admin_create_promo_code(actor_id: str, inp: PromoCodeCreateInput) -> PromoCodeItem:
    expires_at = 0 if inp.valid_days == 0 else int(time.time()) + inp.valid_days * 86400
    with _billing_write() as db:
        try:
            row = db.execute(
                """INSERT INTO promo_codes (
                       code, kind, target_plan, duration_days, credit_amount, discount_pct,
                       max_uses, used_count, expires_at, is_active, description, created_at
                   ) VALUES (?,?,?,?,?,?,?,0,?,1,?,?) RETURNING *""",
                (
                    inp.code,
                    inp.kind,
                    inp.target_plan,
                    inp.duration_days,
                    inp.credit_amount,
                    inp.discount_pct,
                    inp.max_uses,
                    expires_at,
                    inp.description,
                    _now(),
                ),
            ).fetchone()
        except (sqlite3.IntegrityError, psycopg.errors.UniqueViolation) as exc:
            raise BillingConflict(f"Mã {inp.code} đã tồn tại. Vui lòng chọn mã khác.") from exc
        if inp.kind == "gift_plan":
            summary = f"Giftcode {inp.target_plan.upper()} {inp.duration_days} ngày"
        elif inp.kind == "gift_credits":
            summary = f"Giftcode +{inp.credit_amount} lượt (hạn {inp.duration_days} ngày)"
        else:
            summary = f"Giảm {inp.discount_pct}% ({inp.target_plan.upper()})"
        _audit(db, actor_id, "Tạo mã ưu đãi", inp.code, f"{summary}, tối đa {inp.max_uses} lượt.")
        return _promo_item(row)


def admin_toggle_promo_code(actor_id: str, code: str, is_active: bool) -> PromoCodeItem | None:
    clean = code.strip().upper()
    with _billing_write() as db:
        row = db.execute(
            "UPDATE promo_codes SET is_active=? WHERE code=? RETURNING *",
            (int(is_active), clean),
        ).fetchone()
        if not row:
            return None
        _audit(
            db,
            actor_id,
            "Cập nhật mã ưu đãi",
            clean,
            "Mở kích hoạt lại" if is_active else "Tạm khóa mã",
        )
        return _promo_item(row)


def _validate_promo_row(
    db: Database,
    user_id: str,
    code: str,
    *,
    lock: bool = False,
    identity_hashes: Sequence[str] = (),
) -> dict[str, Any]:
    now = int(time.time())
    row = db.execute(
        "SELECT * FROM promo_codes WHERE code = ?" + (" FOR UPDATE" if lock and db.postgres else ""),
        (code,),
    ).fetchone()
    if not row or not row["is_active"]:
        raise BillingConflict("Mã ưu đãi không tồn tại hoặc đã tạm ngưng.")
    if int(row["expires_at"]) > 0 and int(row["expires_at"]) <= now:
        raise BillingConflict("Mã ưu đãi đã hết hạn chương trình.")
    if int(row["used_count"]) >= int(row["max_uses"]):
        raise BillingConflict("Mã ưu đãi đã hết lượt sử dụng.")
    already = db.execute(
        "SELECT 1 FROM promo_redemptions WHERE code = ? AND user_id = ?",
        (code, user_id),
    ).fetchone()
    if already:
        raise BillingConflict("Shop của bạn đã sử dụng mã ưu đãi này rồi.")
    clean_hashes = [h for h in dict.fromkeys(identity_hashes) if h]
    if clean_hashes:
        placeholders = ",".join("?" for _ in clean_hashes)
        claimed_prev = db.execute(
            f"SELECT 1 FROM identity_promo_claims WHERE code = ? AND identity_hash IN ({placeholders}) LIMIT 1",
            (code,) + tuple(clean_hashes),
        ).fetchone()
        if claimed_prev:
            raise BillingConflict("Shop của bạn đã sử dụng mã ưu đãi này rồi.")
    return dict(row)


def preview_promo_code(
    user_id: str, raw_code: str, *, identity_hashes: Sequence[str] = (),
) -> PromoPreviewResponse:
    code = raw_code.strip().upper()
    with _connect() as db:
        row = _validate_promo_row(
            db, user_id, code, lock=False, identity_hashes=identity_hashes
        )
        return PromoPreviewResponse(
            code=str(row["code"]),
            kind=row["kind"],
            target_plan=row["target_plan"],
            duration_days=int(row["duration_days"]),
            credit_amount=int(row.get("credit_amount") or 0),
            discount_pct=int(row["discount_pct"]),
            description=str(row["description"]),
        )


def redeem_gift_code(
    user_id: str, raw_code: str, *, identity_hashes: Sequence[str] = (),
) -> RedeemCodeResponse:
    code = raw_code.strip().upper()
    with _billing_write() as db:
        user = _locked_user(db, user_id)
        if not user or not user["is_active"]:
            raise BillingConflict("Tài khoản không khả dụng.")
        if user["role"] == "admin":
            raise BillingConflict("Tài khoản Quản trị viên đã có đặc quyền gói cao nhất.")
        promo = _validate_promo_row(
            db, user_id, code, lock=True, identity_hashes=identity_hashes
        )
        if promo["kind"] == "discount_pct":
            raise BillingConflict("Đây là mã giảm giá chuyển khoản. Hãy áp dụng khi tạo đơn nâng cấp bên dưới.")

        now = int(time.time())

        if promo["kind"] == "gift_credits":
            credit_amount = int(promo.get("credit_amount") or 0)
            days = int(promo["duration_days"] or CREDIT_PACK_TERM_DAYS)
            if credit_amount <= 0:
                raise BillingConflict("Cấu hình lượt tặng của mã không hợp lệ.")
            claimed = db.execute(
                """INSERT INTO promo_redemptions (code, user_id, redeemed_at, order_code)
                   VALUES (?, ?, ?, '') ON CONFLICT(code, user_id) DO NOTHING""",
                (code, user_id, _now()),
            )
            if not claimed.rowcount:
                raise BillingConflict("Shop của bạn đã sử dụng mã ưu đãi này rồi.")
            taken = db.execute(
                """UPDATE promo_codes SET used_count = used_count + 1
                   WHERE code = ? AND is_active = 1 AND used_count < max_uses""",
                (code,),
            )
            if not taken.rowcount:
                raise BillingConflict("Mã ưu đãi vừa hết lượt sử dụng.")
            cur_bal, cur_exp = effective_credit_balance(
                user["credit_balance"], user["credit_expires_at"], now,
            )
            new_bal = cur_bal + credit_amount
            new_exp = max(cur_exp, now + days * 86400)
            db.execute(
                "UPDATE users SET credit_balance = ?, credit_expires_at = ? WHERE id = ?",
                (new_bal, new_exp, user_id),
            )
            return RedeemCodeResponse(
                code=code,
                kind="gift_credits",
                activated_plan=user["plan"],  # type: ignore[arg-type]
                duration_days=days,
                plan_expires_at=user["plan_expires_at"],
                credits_added=credit_amount,
                credit_balance=new_bal,
                credit_expires_at=new_exp,
                message=f"Đã cộng +{credit_amount} lượt phân tích & công cụ (hạn {days} ngày) thành công!",
            )

        if promo["kind"] != "gift_plan":
            raise BillingConflict("Loại mã ưu đãi không hợp lệ.")

        if db.execute(
            "SELECT 1 FROM billing_orders WHERE user_id = ? AND status = 'pending' LIMIT 1",
            (user_id,),
        ).fetchone():
            raise BillingConflict("Shop đang có đơn nâng cấp chờ đối soát. Hãy hoàn tất hoặc hủy đơn đó trước khi dùng mã kích hoạt.")

        target_plan: str = promo["target_plan"]
        if target_plan not in ("pro", "business"):
            raise BillingConflict("Cấu hình gói của mã không hợp lệ.")
        if user["plan"] == "business" and target_plan == "pro" and user["plan_expires_at"] > now:
            raise BillingConflict("Shop đang sử dụng gói Business cao hơn gói của mã kích hoạt này.")
        if user["plan"] == "pro" and target_plan == "business" and user["plan_expires_at"] > now:
            raise BillingConflict("Shop đang còn thời hạn gói Pro. Để không bị mất ngày gói hiện tại, hãy chờ hết hạn hoặc liên hệ quản trị viên hỗ trợ nâng gói.")

        days = int(promo["duration_days"])
        base_ts = user["plan_expires_at"] if (user["plan"] == target_plan and user["plan_expires_at"] > now) else now
        new_expiry = base_ts + days * 86400

        claimed = db.execute(
            """INSERT INTO promo_redemptions (code, user_id, redeemed_at, order_code)
               VALUES (?, ?, ?, '') ON CONFLICT(code, user_id) DO NOTHING""",
            (code, user_id, _now()),
        )
        if not claimed.rowcount:
            raise BillingConflict("Shop của bạn đã sử dụng mã ưu đãi này rồi.")
        taken = db.execute(
            """UPDATE promo_codes SET used_count = used_count + 1
               WHERE code = ? AND is_active = 1 AND used_count < max_uses""",
            (code,),
        )
        if not taken.rowcount:
            raise BillingConflict("Mã ưu đãi vừa hết lượt sử dụng.")

        db.execute(
            "UPDATE users SET plan = ?, plan_expires_at = ? WHERE id = ?",
            (target_plan, new_expiry, user_id),
        )
        return RedeemCodeResponse(
            code=code,
            kind="gift_plan",
            activated_plan=target_plan,  # type: ignore[arg-type]
            duration_days=days,
            plan_expires_at=new_expiry,
            credit_balance=user["credit_balance"],
            credit_expires_at=user["credit_expires_at"],
            message=f"Đã kích hoạt gói {target_plan.upper()} ({days} ngày) thành công!",
        )


# ---- Persisted Market Research Reports & Public Read-Only Share Links ----


def save_market_report_db(user_id: str, result: MarketAnalyzeResponse) -> str:
    report_id = result.report_id or uuid.uuid4().hex
    stored = result.model_copy(update={"report_id": report_id})
    with _connect() as db:
        if db.postgres:
            db.execute("SELECT id FROM users WHERE id = ? FOR UPDATE", (user_id,))
        db.execute(
            """INSERT INTO market_reports (
                   report_id, user_id, created_at, niche_name, target_channel,
                   competitor_count, payload_json
               ) VALUES (?, ?, ?, ?, ?, ?, ?)""",
            (
                report_id,
                user_id,
                _now(),
                stored.niche_name[:200],
                stored.target_channel,
                int(stored.competitor_count),
                stored.model_dump_json(),
            ),
        )
        # Evict oldest market reports beyond retention cap along with any orphaned shares
        evicted = db.execute(
            """SELECT report_id FROM market_reports WHERE user_id = ? AND report_id NOT IN (
                   SELECT report_id FROM market_reports WHERE user_id = ?
                   ORDER BY created_at DESC, report_id DESC LIMIT ?
               )""",
            (user_id, user_id, MAX_STORED_MARKET_REPORTS),
        ).fetchall()
        for row in evicted:
            db.execute(
                "DELETE FROM public_shares WHERE user_id = ? AND kind = 'market' AND target_id = ?",
                (user_id, row["report_id"]),
            )
            db.execute(
                "DELETE FROM market_reports WHERE user_id = ? AND report_id = ?",
                (user_id, row["report_id"]),
            )
    return report_id


def _resolve_share_target_owner(
    db: Database,
    actor_id: str,
    kind: Literal["session", "market"],
    target_id: str,
    *,
    is_admin: bool = False,
) -> str | None:
    """Return owner user_id if the target report exists and actor is owner (or Admin)."""
    table = "analysis_sessions" if kind == "session" else "market_reports"
    id_col = "session_id" if kind == "session" else "report_id"
    if is_admin:
        row = db.execute(f"SELECT user_id FROM {table} WHERE {id_col} = ?", (target_id,)).fetchone()
    else:
        row = db.execute(
            f"SELECT user_id FROM {table} WHERE user_id = ? AND {id_col} = ?",
            (actor_id, target_id),
        ).fetchone()
    return str(row["user_id"]) if row else None


def get_public_share_status(
    actor_id: str,
    kind: Literal["session", "market"],
    target_id: str,
    *,
    is_admin: bool = False,
) -> dict[str, Any] | None:
    with _connect() as db:
        owner_id = _resolve_share_target_owner(db, actor_id, kind, target_id, is_admin=is_admin)
        if not owner_id:
            return None
        row = db.execute(
            """SELECT share_token, is_active, view_count, created_at
               FROM public_shares
               WHERE user_id = ? AND kind = ? AND target_id = ? AND is_active = 1""",
            (owner_id, kind, target_id),
        ).fetchone()
        if not row:
            return {
                "shared": False,
                "kind": kind,
                "target_id": target_id,
                "share_token": "",
                "share_path": "",
                "view_count": 0,
                "created_at": "",
            }
        token = str(row["share_token"])
        return {
            "shared": True,
            "kind": kind,
            "target_id": target_id,
            "share_token": token,
            "share_path": f"/share/{token}",
            "view_count": int(row["view_count"] or 0),
            "created_at": str(row["created_at"] or ""),
        }


def create_public_share(
    actor_id: str,
    kind: Literal["session", "market"],
    target_id: str,
    *,
    regenerate: bool = False,
    is_admin: bool = False,
) -> dict[str, Any] | None:
    with _billing_write() as db:
        owner_id = _resolve_share_target_owner(db, actor_id, kind, target_id, is_admin=is_admin)
        if not owner_id:
            return None
        existing = db.execute(
            """SELECT share_token, is_active, view_count, created_at
               FROM public_shares
               WHERE user_id = ? AND kind = ? AND target_id = ?""",
            (owner_id, kind, target_id),
        ).fetchone()
        if existing and bool(existing["is_active"]) and not regenerate:
            token = str(existing["share_token"])
            return {
                "shared": True,
                "kind": kind,
                "target_id": target_id,
                "share_token": token,
                "share_path": f"/share/{token}",
                "view_count": int(existing["view_count"] or 0),
                "created_at": str(existing["created_at"] or ""),
            }
        if existing:
            db.execute(
                "DELETE FROM public_shares WHERE user_id = ? AND kind = ? AND target_id = ?",
                (owner_id, kind, target_id),
            )
        token = "rp_" + secrets.token_urlsafe(22)
        now_iso = _now()
        db.execute(
            """INSERT INTO public_shares (
                   share_token, user_id, kind, target_id, is_active, view_count, created_at, updated_at
               ) VALUES (?, ?, ?, ?, 1, 0, ?, ?)""",
            (token, owner_id, kind, target_id, now_iso, now_iso),
        )
        return {
            "shared": True,
            "kind": kind,
            "target_id": target_id,
            "share_token": token,
            "share_path": f"/share/{token}",
            "view_count": 0,
            "created_at": now_iso,
        }


def revoke_public_share(
    actor_id: str,
    kind: Literal["session", "market"],
    target_id: str,
    *,
    is_admin: bool = False,
) -> bool | None:
    """Return None if report not found / unauthorized, True if revoked, False if wasn't shared."""
    with _billing_write() as db:
        owner_id = _resolve_share_target_owner(db, actor_id, kind, target_id, is_admin=is_admin)
        if not owner_id:
            return None
        deleted = db.execute(
            "DELETE FROM public_shares WHERE user_id = ? AND kind = ? AND target_id = ?",
            (owner_id, kind, target_id),
        )
        return bool(deleted.rowcount)


def read_public_share_record(share_token: str) -> dict[str, Any] | None:
    """Read an active public share and its underlying report payload without exposing owner metadata."""
    with _billing_write() as db:
        share = db.execute(
            """SELECT share_token, user_id, kind, target_id, view_count, created_at
               FROM public_shares
               WHERE share_token = ? AND is_active = 1""",
            (share_token,),
        ).fetchone()
        if not share:
            return None
        kind = str(share["kind"])
        owner_id = str(share["user_id"])
        target_id = str(share["target_id"])
        if kind == "session":
            rep = db.execute(
                "SELECT payload_json FROM analysis_sessions WHERE user_id = ? AND session_id = ?",
                (owner_id, target_id),
            ).fetchone()
        else:
            rep = db.execute(
                "SELECT payload_json FROM market_reports WHERE user_id = ? AND report_id = ?",
                (owner_id, target_id),
            ).fetchone()
        if not rep:
            return None
        updated = db.execute(
            """UPDATE public_shares SET view_count = view_count + 1, updated_at = ?
               WHERE share_token = ? AND is_active = 1
               RETURNING view_count""",
            (_now(), share_token),
        ).fetchone()
        views = int(updated["view_count"]) if updated else int(share["view_count"] or 0) + 1
        return {
            "share_token": str(share["share_token"]),
            "kind": kind,
            "shared_at": str(share["created_at"] or ""),
            "view_count": views,
            "payload_json": str(rep["payload_json"]),
        }
