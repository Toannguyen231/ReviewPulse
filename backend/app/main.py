"""FastAPI application for ReviewPulse VN (sync + NDJSON streaming progress)."""

from __future__ import annotations

import asyncio
import hmac
import json
import logging
import os
import time
import uuid
from contextlib import asynccontextmanager
from collections.abc import AsyncIterator
from pathlib import Path
from typing import Any, Literal

from fastapi import FastAPI, File, Form, HTTPException, Request, UploadFile
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, StreamingResponse
from pydantic import AnyHttpUrl

from .aggregator import aggregate_market_sessions, aggregate_results
from .ai_service import (
    BATCH_SIZE,
    PROJECT_ROOT,
    PUBLIC_AI_BRAND,
    PUBLIC_FALLBACK_BRAND,
    analyze_market_with_fallback,
    analyze_vision_with_fallback,
    build_sample_defect_case,
    classify_batch_with_fallback,
    generate_report_with_fallback,
    is_ai_configured,
    rewrite_listing_with_fallback,
    split_batches,
)
from .alerts import (
    _validate_safe_webhook_url,
    compute_monitor_review_hash,
    find_urgent_keyword_matches,
    find_urgent_matches_in_monitor_reviews,
    format_alert_digest,
    format_monitor_alert_digest,
    is_valid_telegram_chat_id,
    is_valid_telegram_token,
    send_monitor_alert,
    send_or_simulate_alert,
)
from .assistant import answer_support_chat, is_secret_or_injection_probe
from .auth import (
    CurrentAdmin,
    CurrentShop,
    TokenResponse,
    _validate_password_policy,
    hash_password_checked,
    issue_rotated_token_for_user,
    parse_device_label,
    router as auth_router,
    session_ref_for_jti,
    signing_key,
    validate_and_normalize_email,
    verify_password_constant_time,
)
from .cleaner import filter_spam_reviews, parse_csv_path, parse_raw_text, parse_uploaded_bytes
from .inputs import (
    BodyLimit,
    clean_image,
    fetch_safe_review_image,
    production,
    sanitize_review_image_list,
    sanitize_review_image_url,
    sanitize_upload_filename,
    source_link,
    test_inputs,
    validate_rows,
)
from .limits import (
    DailyQuota,
    LimitedShop,
    check_ip_limit,
    daily_quota,
    next_midnight_timestamp,
    plan_limits,
    project_budget,
    project_limit,
    reserve_ai,
)
from .mailer import get_google_client_id, is_email_delivery_enabled
from .sampling import prepare_sample, rating_counts, report_context
from .schemas import (
    DEFAULT_URGENT_KEYWORDS,
    MAX_EXTENSION_ROWS,
    AccountProfileResponse,
    AccountProfileUpdateInput,
    ActiveSessionItem,
    ChangePasswordInput,
    CollectionDetails,
    DeleteAccountInput,
    RevokeSessionInput,
    AdminAuditItem,
    AdminCreateUserInput,
    AdminOrderItem,
    AdminOverviewResponse,
    AdminProcessOrderInput,
    AdminResetPasswordInput,
    AdminSystemSettings,
    AdminUpdateUserInput,
    AdminUserDetailResponse,
    AdminUserItem,
    AlertConfigInput,
    AlertConfigResponse,
    AlertTestRequest,
    AnalysisResult,
    AssistantChatRequest,
    AssistantChatResponse,
    BillingOrderItem,
    BillingOverviewResponse,
    BillingSettingsInput,
    CreateBillingOrderInput,
    ExtensionAnalyzeRequest,
    ListingRewriteRequest,
    ListingRewriteResponse,
    MarketAnalyzeRequest,
    MarketAnalyzeResponse,
    MonitorCheckRequest,
    MonitorCheckResponse,
    OrderStatus,
    PromoCodeCreateInput,
    PromoCodeItem,
    PromoCodeToggleInput,
    PromoPreviewResponse,
    RedeemCodeInput,
    RedeemCodeResponse,
    SessionTagInput,
    SystemAnnouncementResponse,
    VisionAnalyzeResponse,
    VisionAnalyzeUrlsRequest,
)
from .storage import (
    BillingConflict,
    admin_audit_log,
    admin_create_promo_code,
    admin_create_user,
    admin_delete_user,
    admin_delete_user_report,
    admin_get_user_detail,
    admin_list_promo_codes,
    admin_list_users,
    admin_overview_stats,
    admin_reset_user_password,
    admin_revoke_user_sessions,
    admin_toggle_promo_code,
    admin_update_user,
    change_user_password,
    clear_user_reports,
    create_billing_order,
    delete_alert_settings,
    delete_monitored_product,
    delete_own_account,
    delete_session_db,
    export_user_account_data,
    get_account_profile,
    get_alert_settings_raw,
    get_monitored_product_raw,
    get_public_announcement,
    get_session_db,
    get_system_settings,
    get_user_auth_record,
    init_db,
    list_alert_logs,
    list_all_billing_orders,
    list_monitored_products,
    list_sessions_db,
    list_user_auth_sessions,
    mask_secret_token,
    preview_promo_code,
    process_billing_order,
    read_usage_count,
    redeem_gift_code,
    reserve_usage,
    revoke_other_auth_sessions,
    revoke_user_auth_session_by_ref,
    claim_collection,
    save_session_db,
    shop_billing,
    update_account_profile,
    update_alert_settings,
    update_billing_settings,
    update_session_tag_db,
    update_system_settings,
    upsert_monitored_product,
)

SAMPLE_CSV_PATH: Path = PROJECT_ROOT / "sample_shopee_reviews.csv"
logger = logging.getLogger(__name__)

ALLOWED_IMAGE_MIMES = {"image/png", "image/jpeg", "image/webp"}
MAX_VISION_FILES = 6
MAX_VISION_FILE_BYTES = 5 * 1024 * 1024


def _save_session(user_id: str, result: AnalysisResult) -> AnalysisResult:
    saved = result.model_copy(update={"session_id": result.session_id or uuid.uuid4().hex})
    save_session_db(user_id, saved)
    try:
        cfg = get_alert_settings_raw(user_id)
        if cfg["enabled"]:
            urgent_matches = find_urgent_keyword_matches(
                saved, cfg.get("urgent_keywords", DEFAULT_URGENT_KEYWORDS)
            )
            threshold_hit = (
                saved.kpis.negative_pct >= cfg["negative_pct_threshold"]
                and saved.kpis.negative_count >= cfg["min_negative_reviews"]
            )
            if threshold_hit or urgent_matches:
                send_or_simulate_alert(
                    user_id, saved, cfg, dry_run=False, urgent_matches=urgent_matches
                )
    except Exception as exc:
        logger.warning("Automatic alert failed for session %s (%s)", saved.session_id, type(exc).__name__)
    return saved


def _owned_session(user_id: str, session_id: str) -> AnalysisResult:
    result = get_session_db(user_id, session_id)
    if result is None:
        raise HTTPException(404, "Không tìm thấy báo cáo.")
    # Older reports may contain the private model identifier or dev jargon in metadata fields.
    if result.mode == "gemini_live":
        result.model_name = PUBLIC_AI_BRAND
        result.mode_note = _build_mode_note(True, None)
    else:
        result.model_name = PUBLIC_FALLBACK_BRAND
        lower_note = result.mode_note.lower()
        if "gemini-" in lower_note or "demo" in lower_note or "python" in lower_note:
            result.mode_note = "Báo cáo đã lưu dùng bộ phân tích tiêu chuẩn."
    result.source_url = source_link(result.source_url)
    return result


@asynccontextmanager
async def lifespan(_: FastAPI):
    signing_key()
    if production():
        if not os.getenv("DATABASE_URL", "").strip():
            raise RuntimeError("Production yêu cầu DATABASE_URL của PostgreSQL.")
        origins = get_allowed_origins()
        if not origins or not all(origin.startswith("https://") for origin in origins):
            raise RuntimeError("Production yêu cầu ALLOWED_ORIGINS gồm các địa chỉ HTTPS.")
    await asyncio.to_thread(init_db)
    yield


def get_allowed_origins() -> list[str]:
    """Use local Vite defaults only when no allowlist was configured."""
    raw = os.getenv("ALLOWED_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173")
    origins: list[str] = []
    for entry in raw.split(","):
        value = entry.strip().rstrip("/")
        if not value:
            continue
        try:
            url = AnyHttpUrl(value)
        except ValueError:
            raise ValueError("ALLOWED_ORIGINS cần danh sách URL HTTP(S) cách nhau bằng dấu phẩy.") from None
        if (
            "*" in value
            or url.username is not None
            or url.password is not None
            or url.path != "/"
            or url.query is not None
            or url.fragment is not None
        ):
            raise ValueError("ALLOWED_ORIGINS chỉ nhận origin cụ thể, ví dụ https://shop.example.com.")
        origin = str(url).rstrip("/")
        if origin not in origins:
            origins.append(origin)
    return origins


app = FastAPI(
    lifespan=lifespan,
    title="ReviewPulse VN API",
    description="Phân tích đánh giá và quản lý báo cáo riêng cho từng shop.",
    openapi_url=None if production() else "/openapi.json",
    version="2.1.0",
)

app.include_router(auth_router)


@app.exception_handler(RequestValidationError)
async def validation_error(request: Request, exc: RequestValidationError):
    # Avoid echoing submitted passwords or bot credentials.
    if request.url.path.startswith("/api/auth/"):
        return JSONResponse({"detail": "Vui lòng kiểm tra địa chỉ email và mật khẩu."}, status_code=422)
    if request.url.path.startswith("/api/account/"):
        return JSONResponse({"detail": "Thông tin tài khoản không hợp lệ. Vui lòng kiểm tra lại."}, status_code=422)
    if request.url.path.startswith("/api/alerts/"):
        return JSONResponse({"detail": "Cấu hình cảnh báo không hợp lệ."}, status_code=422)
    if request.url.path.startswith(("/api/admin/", "/api/billing/")):
        return JSONResponse({"detail": "Kiểm tra thông tin tài khoản, giá và dữ liệu giao dịch."}, status_code=422)
    return JSONResponse({"detail": "Dữ liệu đầu vào không hợp lệ hoặc quá dài."}, status_code=422)


@app.middleware("http")
async def protect_api(request: Request, call_next):
    try:
        if request.method == "POST":
            await asyncio.to_thread(check_ip_limit, request)
    except HTTPException as exc:
        response = JSONResponse({"detail": exc.detail}, status_code=exc.status_code, headers=exc.headers)
    else:
        response = await call_next(request)
    if request.url.path.startswith("/api/"):
        response.headers["Cache-Control"] = "no-store"
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["X-Frame-Options"] = "DENY"
        response.headers["Referrer-Policy"] = "no-referrer"
        response.headers["Content-Security-Policy"] = "default-src 'none'; frame-ancestors 'none'"
        if production():
            response.headers["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains"
    return response


app.add_middleware(BodyLimit)
app.add_middleware(
    CORSMiddleware,
    allow_origins=get_allowed_origins(),
    allow_methods=["GET", "POST", "DELETE"],
    allow_headers=["Content-Type", "Authorization"],
    expose_headers=["Retry-After"],
)


def _load_input_rows(
    file: UploadFile | None,
    file_bytes: bytes | None,
    raw_text: str | None,
    use_sample: bool,
) -> list[dict[str, Any]]:
    if use_sample:
        if not test_inputs() or not SAMPLE_CSV_PATH.exists():
            raise HTTPException(400, "Vui lòng cung cấp đánh giá cần phân tích.")
        return parse_csv_path(SAMPLE_CSV_PATH)

    if file is not None and file_bytes:
        try:
            return validate_rows(parse_uploaded_bytes(file.filename or "upload.csv", file_bytes))
        except HTTPException:
            raise
        except Exception:
            raise HTTPException(400, "Kiểm tra CSV/XLSX, tối đa 5 MB, 3.000 đánh giá và 64 cột.") from None

    if raw_text and raw_text.strip():
        if len(raw_text) > 1_000_000:
            raise HTTPException(413, "Mỗi lần dán tối đa 1.000.000 ký tự.")
        return validate_rows(parse_raw_text(raw_text))

    raise HTTPException(
        status_code=400,
        detail="Vui lòng tải tệp CSV/XLSX hoặc dán danh sách bình luận.",
    )


def _reserve_analysis(user_id: str, rows: list[dict[str, Any]]) -> str | None:
    if not rows:
        return "Không có đánh giá phù hợp với giới hạn ký tự của mẫu. Hệ thống đã tự động thống kê toàn bộ dữ liệu."
    chars = sum(len(str(row["review_id"])) + len(row["comment"]) for row in rows)
    return reserve_ai(user_id, "analysis", chars=chars, reviews=len(rows))


def _build_mode_note(used_live: bool, demo_reason: str | None) -> str:
    if used_live:
        return (
            f"Đang phân tích trực tiếp bằng {PUBLIC_AI_BRAND}. "
            "Toàn bộ số lượng và tỷ lệ % được hệ thống thống kê tự động chính xác."
        )
    return demo_reason or "Gemini tạm gián đoạn. Đã tính một lượt và chuyển sang bộ phân tích tiêu chuẩn."


@app.get("/api/quota")
def get_quota(shop: CurrentShop) -> DailyQuota:
    return daily_quota(shop.id)


@app.get("/api/health")
def health_check() -> dict[str, Any]:
    return {
        "status": "ok",
        "ai_configured": is_ai_configured(),
        "model": PUBLIC_AI_BRAND,
        "sample_available": test_inputs() and SAMPLE_CSV_PATH.exists(),
    }


@app.get("/api/sample-preview")
def sample_preview() -> dict[str, Any]:
    if not test_inputs() or not SAMPLE_CSV_PATH.exists():
        raise HTTPException(status_code=404, detail="Không tìm thấy tài nguyên.")
    rows = parse_csv_path(SAMPLE_CSV_PATH)
    return {
        "filename": SAMPLE_CSV_PATH.name,
        "total_rows": len(rows),
        "preview": rows[:5],
    }


def _run_sync_pipeline(
    user_id: str,
    raw_rows: list[dict[str, Any]],
    product_title: str = "",
    source_url: str = "",
    plan: str = "free",
    collection: CollectionDetails | None = None,
    session_id: str = "",
) -> AnalysisResult:
    if not raw_rows:
        raise HTTPException(status_code=400, detail="Không có dòng dữ liệu nào để phân tích.")

    valid_rows, spam_rows = filter_spam_reviews(raw_rows)
    if not valid_rows:
        raise HTTPException(
            status_code=400,
            detail=(
                f"Toàn bộ {len(raw_rows)} bình luận đều bị lọc là rác/quá ngắn/trùng lặp. "
                "Vui lòng bổ sung đánh giá có nội dung chi tiết hơn."
            ),
        )

    sample, classified_map = prepare_sample(valid_rows, plan)
    batches = split_batches(sample, BATCH_SIZE)
    gemini_reviews = 0
    demo_reason = _reserve_analysis(user_id, sample)
    used_live_all = demo_reason is None

    for batch in batches:
        items, used_live, _ = classify_batch_with_fallback(batch, force_demo=not used_live_all)
        if used_live:
            gemini_reviews += sum(not item._missing_from_response for item in items)
        else:
            used_live_all = False
        for item in items:
            classified_map[item.review_id] = item

    agg = aggregate_results(len(raw_rows), valid_rows, spam_rows, classified_map)
    action_report, report_live, _ = generate_report_with_fallback(
        report_context(agg, len(sample) < len(valid_rows)), use_live=used_live_all
    )
    used_live_all = used_live_all and report_live

    mode = "gemini_live" if used_live_all else "demo_mock"
    result = AnalysisResult(
        product_title=product_title,
        source_url=source_url,
        session_id=session_id,
        **(collection.model_dump(include=set(CollectionDetails.model_fields)) if collection else {}),
        rating_counts=rating_counts(raw_rows),
        gemini_reviews=gemini_reviews,
        mode=mode,
        mode_note=_build_mode_note(used_live_all, demo_reason),
        model_name=PUBLIC_AI_BRAND if used_live_all else PUBLIC_FALLBACK_BRAND,
        batch_count=len(batches),
        batch_size=BATCH_SIZE,
        kpis=agg["kpis"],
        pain_points=agg["pain_points"],
        praise_points=agg["praise_points"],
        sentiments=agg["sentiments"],
        action_report=action_report,
        reviews=agg["reviews"],
        filtered_spam=agg["filtered_spam"],
        trends=agg["trends"],
    )
    return _save_session(user_id, result)


@app.post("/api/analyze/sync", response_model=AnalysisResult)
async def analyze_sync(
    shop: LimitedShop,
    file: UploadFile | None = File(default=None),
    raw_text: str | None = Form(default=None),
    use_sample: bool = Form(default=False),
) -> AnalysisResult:
    file_bytes = await file.read() if file is not None else None
    raw_rows = await asyncio.to_thread(_load_input_rows, file, file_bytes, raw_text, use_sample)
    title = "Bộ dữ liệu mẫu 80 review Shopee" if use_sample else (file.filename or "" if file else "")
    return await asyncio.to_thread(_run_sync_pipeline, shop.id, raw_rows, product_title=title, plan=shop.plan)


@app.post("/api/analyze/extension", response_model=AnalysisResult)
def analyze_extension(req: ExtensionAnalyzeRequest, shop: LimitedShop) -> AnalysisResult:
    if not req.reviews:
        raise HTTPException(
            status_code=400,
            detail="Không tìm thấy bình luận nào trên trang hiện tại.",
        )

    raw_rows: list[dict[str, Any]] = []
    for idx, item in enumerate(req.reviews, start=1):
        rid = (item.review_id or "").strip() or f"R{idx:03d}"
        rating: int | None = None
        if item.rating is not None and 1 <= item.rating <= 5:
            rating = int(item.rating)
        raw_rows.append(
            {
                "review_id": rid,
                "rating": rating,
                "created_at": (item.created_at or "").strip(),
                "author": (item.author or "").strip(),
                "variant": (item.variant or "").strip(),
                "comment": (item.comment or "").strip(),
                "images": sanitize_review_image_list(item.images, limit=4),
            }
        )

    rows = validate_rows(raw_rows, MAX_EXTENSION_ROWS)

    def analyze(session_id: str = "") -> AnalysisResult:
        return _run_sync_pipeline(
            shop.id, rows, req.product_title.strip(), source_link(req.source_url),
            plan=shop.plan, collection=req, session_id=session_id,
        )

    if req.collection_id is None:
        return analyze()
    session_id = uuid.uuid5(uuid.NAMESPACE_URL, f"reviewpulse/{shop.id}/{req.collection_id}").hex
    with claim_collection(session_id) as claimed:
        existing = get_session_db(shop.id, session_id)
        if existing is not None:
            return existing
        if not claimed:
            raise HTTPException(409, "Lượt gom này đang được phân tích. Hãy thử lại sau khi báo cáo hoàn tất.")
        return analyze(session_id)


@app.get("/api/sessions")
def list_sessions(shop: CurrentShop) -> list[dict[str, Any]]:
    rows = list_sessions_db(shop.id)
    for item in rows:
        item["source_url"] = source_link(item["source_url"])
    return rows


@app.get("/api/sessions/{session_id}", response_model=AnalysisResult)
def get_session(session_id: str, shop: CurrentShop) -> AnalysisResult:
    return _owned_session(shop.id, session_id)


@app.delete("/api/sessions/{session_id}")
def delete_session(session_id: str, shop: CurrentShop) -> dict[str, Any]:
    if not delete_session_db(shop.id, session_id):
        raise HTTPException(404, "Không tìm thấy báo cáo.")
    return {"deleted": True, "session_id": session_id}


@app.post("/api/sessions/{session_id}/tag")
def update_session_tag(
    session_id: str, inp: SessionTagInput, shop: CurrentShop
) -> dict[str, Any]:
    if not update_session_tag_db(shop.id, session_id, inp.sku_tag):
        raise HTTPException(404, "Không tìm thấy báo cáo.")
    return {"session_id": session_id, "sku_tag": inp.sku_tag}


@app.post("/api/listing/rewrite", response_model=ListingRewriteResponse)
def rewrite_listing(req: ListingRewriteRequest, shop: LimitedShop) -> ListingRewriteResponse:
    enriched_req = req.model_copy()
    if req.session_id.strip():
        sess = _owned_session(shop.id, req.session_id.strip())
        if not enriched_req.product_title.strip():
            enriched_req.product_title = sess.product_title
        if not enriched_req.top_pain_points:
            enriched_req.top_pain_points = [p.category for p in sess.pain_points[:3]]
        if not enriched_req.top_praise_points:
            enriched_req.top_praise_points = [p.category for p in sess.praise_points[:3]]
    if not any([enriched_req.product_title.strip(), enriched_req.current_description.strip(),
                enriched_req.top_pain_points, enriched_req.top_praise_points]):
        raise HTTPException(400, "Hãy nhập tên sản phẩm, mô tả hoặc chọn một báo cáo.")
    reason = reserve_ai(shop.id, "tools", chars=len(enriched_req.model_dump_json()))
    return rewrite_listing_with_fallback(enriched_req, demo_reason=reason)


@app.post("/api/market/analyze", response_model=MarketAnalyzeResponse)
def analyze_market_gap(req: MarketAnalyzeRequest, shop: LimitedShop) -> MarketAnalyzeResponse:
    unique_ids: list[str] = []
    for raw_id in req.session_ids:
        sid = raw_id.strip()
        if sid and sid not in unique_ids:
            unique_ids.append(sid)
    if len(unique_ids) < 2:
        raise HTTPException(400, "Vui lòng chọn ít nhất 2 báo cáo đối thủ khác nhau để soi gộp ngành hàng.")
    if len(unique_ids) > 5:
        raise HTTPException(400, "Mỗi lần soi gộp hỗ trợ tối đa 5 sản phẩm đối thủ.")

    sessions = [_owned_session(shop.id, sid) for sid in unique_ids]
    market_agg = aggregate_market_sessions(sessions)
    niche_name = req.niche_name.strip() or sessions[0].product_title.strip() or "Ngách sản phẩm"
    chars = len(json.dumps(market_agg["_llm_context"], ensure_ascii=False))
    reason = reserve_ai(shop.id, "tools", chars=chars)
    return analyze_market_with_fallback(
        niche_name=niche_name,
        target_channel=req.target_channel,
        market_agg=market_agg,
        demo_reason=reason,
    )


@app.post("/api/vision/analyze", response_model=VisionAnalyzeResponse)
async def vision_analyze(
    shop: LimitedShop,
    files: list[UploadFile] = File(default=[]),
    review_comments: str | None = Form(default=None),
    product_title: str | None = Form(default=None),
    sample_case: str | None = Form(default=None),
) -> VisionAnalyzeResponse:
    comment_text = (review_comments or "").strip()
    title_text = (product_title or "").strip()[:500]
    if len(comment_text) > 150_000:
        raise HTTPException(413, "Bình luận ảnh tối đa 150.000 ký tự.")
    images: list[dict[str, Any]] = []

    if sample_case and sample_case.strip():
        if not test_inputs():
            raise HTTPException(400, "Hãy chọn ảnh đánh giá của shop.")
        images, sample_comment = build_sample_defect_case(sample_case.strip())
        if not comment_text:
            comment_text = sample_comment
    else:
        valid_uploads = [f for f in files if f and (f.filename or f.content_type)]
        if not valid_uploads:
            raise HTTPException(
                status_code=400,
                detail="Vui lòng tải lên ít nhất 1 ảnh review (.png, .jpg, .webp).",
            )
        if len(valid_uploads) > MAX_VISION_FILES:
            raise HTTPException(
                status_code=400,
                detail=f"Mỗi lần chỉ hỗ trợ phân tích tối đa {MAX_VISION_FILES} ảnh review.",
            )

        for upload in valid_uploads:
            mime = (upload.content_type or "").lower().strip()
            ext = Path(upload.filename or "").suffix.lower()
            if mime not in ALLOWED_IMAGE_MIMES:
                if ext == ".png":
                    mime = "image/png"
                elif ext in (".jpg", ".jpeg"):
                    mime = "image/jpeg"
                elif ext == ".webp":
                    mime = "image/webp"
                else:
                    raise HTTPException(
                        status_code=400,
                        detail=f"File '{upload.filename}' không đúng định dạng ảnh hỗ trợ (.png, .jpg, .webp).",
                    )
            data = await upload.read(MAX_VISION_FILE_BYTES + 1)
            if not data:
                raise HTTPException(
                    status_code=400,
                    detail=f"File ảnh '{upload.filename}' đang bị rỗng.",
                )
            if len(data) > MAX_VISION_FILE_BYTES:
                raise HTTPException(
                    status_code=400,
                    detail=f"File ảnh '{upload.filename}' vượt quá dung lượng tối đa 5 MB.",
                )
            images.append(
                {
                    "name": f"anh_{len(images) + 1}.jpg",
                    "display_name": sanitize_upload_filename(upload.filename, len(images) + 1),
                    "mime_type": "image/jpeg",
                    "bytes": await asyncio.to_thread(clean_image, data),
                }
            )

    chars = len(title_text) + len(comment_text) + sum(len(image["name"]) for image in images)
    reason = await asyncio.to_thread(reserve_ai, shop.id, "tools", chars=chars)
    return await asyncio.to_thread(
        analyze_vision_with_fallback,
        images,
        comment_text,
        demo_reason=reason,
        product_title=title_text,
    )


@app.post("/api/vision/analyze-urls", response_model=VisionAnalyzeResponse)
async def vision_analyze_urls(
    req: VisionAnalyzeUrlsRequest,
    shop: LimitedShop,
) -> VisionAnalyzeResponse:
    items = req.items[:MAX_VISION_FILES]
    validated: list[tuple[str, Any]] = []
    for item in items:
        clean_url = sanitize_review_image_url(item.url)
        if not clean_url:
            raise HTTPException(
                400,
                "Chỉ hỗ trợ soi ảnh trực tiếp từ máy chủ ảnh chính thức của Shopee, TikTok Shop, Lazada hoặc Tiki.",
            )
        validated.append((clean_url, item))

    async def _download_and_clean(idx: int, clean_url: str, item: Any) -> dict[str, Any] | None:
        try:
            raw_bytes = await asyncio.to_thread(fetch_safe_review_image, clean_url, MAX_VISION_FILE_BYTES)
            cleaned = await asyncio.to_thread(clean_image, raw_bytes)
        except HTTPException:
            return None
        star_prefix = f"{item.rating}sao_" if item.rating else ""
        return {
            "name": f"anh_{idx}.jpg",
            "display_name": f"anh_{star_prefix}{idx}.jpg",
            "mime_type": "image/jpeg",
            "bytes": cleaned,
            "source_url": clean_url,
            "review_comment": item.comment,
            "rating": item.rating,
            "variant": item.variant,
        }

    downloaded = await asyncio.gather(
        *(_download_and_clean(idx, clean_url, item) for idx, (clean_url, item) in enumerate(validated, start=1))
    )
    images = [img for img in downloaded if img is not None]
    if not images:
        raise HTTPException(
            400,
            "Không tải được ảnh đánh giá từ sàn (link ảnh có thể đã hết hạn). Hãy tải ảnh về máy hoặc dán Ctrl + V trực tiếp.",
        )

    combined_comments = "\n".join(
        f"[{img['name']}] ({img['rating']} sao - {img['variant'] or 'Không rõ phân loại'}): {img['review_comment']}"
        for img in images
        if img.get("review_comment")
    )
    chars = len(req.product_title) + len(combined_comments) + sum(len(image["name"]) for image in images)
    reason = await asyncio.to_thread(reserve_ai, shop.id, "tools", chars=chars)
    return await asyncio.to_thread(
        analyze_vision_with_fallback,
        images,
        combined_comments,
        demo_reason=reason,
        product_title=req.product_title,
    )


def _build_alert_config_response(user_id: str) -> AlertConfigResponse:
    cfg = get_alert_settings_raw(user_id)
    logs = list_alert_logs(user_id, limit=15)
    monitored = list_monitored_products(user_id)
    raw_token = str(cfg.get("telegram_bot_token", ""))
    return AlertConfigResponse(
        enabled=bool(cfg.get("enabled", False)),
        channel=cfg.get("channel", "telegram"),
        has_telegram_token=bool(raw_token.strip()),
        telegram_bot_token_masked=mask_secret_token(raw_token),
        telegram_chat_id=str(cfg.get("telegram_chat_id", "")),
        webhook_url=str(cfg.get("webhook_url", "")),
        negative_pct_threshold=float(cfg.get("negative_pct_threshold", 25.0)),
        min_negative_reviews=int(cfg.get("min_negative_reviews", 3)),
        urgent_keywords=list(cfg.get("urgent_keywords", DEFAULT_URGENT_KEYWORDS)),
        logs=logs,
        monitored_products=monitored,
    )


@app.get("/api/alerts/config", response_model=AlertConfigResponse)
def get_alerts_config(shop: CurrentShop) -> AlertConfigResponse:
    return _build_alert_config_response(shop.id)


@app.post("/api/alerts/config", response_model=AlertConfigResponse)
def save_alerts_config(inp: AlertConfigInput, shop: CurrentShop) -> AlertConfigResponse:
    token_clean = inp.telegram_bot_token.strip()
    if token_clean and token_clean != "UNCHANGED" and not token_clean.startswith("***"):
        if not is_valid_telegram_token(token_clean):
            raise HTTPException(400, "Định dạng Telegram Bot Token không hợp lệ (ví dụ: 123456789:ABC...).")
    chat_clean = inp.telegram_chat_id.strip()
    if chat_clean and not is_valid_telegram_chat_id(chat_clean):
        raise HTTPException(400, "Telegram Chat ID chỉ được gồm chữ số (có thể bắt đầu bằng dấu - cho nhóm).")
    webhook_clean = inp.webhook_url.strip()
    if webhook_clean:
        ok, err_msg = _validate_safe_webhook_url(webhook_clean)
        if not ok:
            raise HTTPException(400, err_msg)
    update_alert_settings(shop.id, inp)
    return _build_alert_config_response(shop.id)


@app.delete("/api/alerts/config", response_model=AlertConfigResponse)
def reset_alerts_config(shop: CurrentShop) -> AlertConfigResponse:
    delete_alert_settings(shop.id)
    return _build_alert_config_response(shop.id)


@app.post("/api/alerts/monitor-check", response_model=MonitorCheckResponse)
def monitor_check_alert(req: MonitorCheckRequest, shop: CurrentShop) -> MonitorCheckResponse:
    """Lightweight incremental monitor check triggered by Chrome Extension Watchlist (0 AI quota)."""
    now = int(time.time())
    window_end = now - now % 300 + 300
    if not reserve_usage("monitor_check", shop.id, now, window_end, 60):
        raise HTTPException(
            429,
            "Quá nhiều lượt kiểm tra định kỳ trong 5 phút. Hệ thống sẽ thử lại ở chu kỳ sau.",
            headers={"Retry-After": str(window_end - now)},
        )

    product_key = req.product_key.strip()[:256]
    clean_url = source_link(req.source_url) if req.source_url else ""
    existing = get_monitored_product_raw(shop.id, product_key)
    existing_hashes: list[str] = list(existing["seen_hashes"]) if existing else []
    existing_set = set(existing_hashes)
    title = req.product_title.strip() or (existing["product_title"] if existing else "Sản phẩm đang theo dõi")

    if req.blocked:
        note = "Sàn yêu cầu đăng nhập hoặc xác minh — đã tạm bỏ qua lượt này."
        upsert_monitored_product(
            shop.id,
            product_key=product_key,
            product_title=title,
            source_url=clean_url,
            seen_hashes=existing_hashes,
            last_new_count=0,
            alert_increment=0,
            last_status="blocked",
            last_note=note,
        )
        return MonitorCheckResponse(
            status="blocked",
            product_key=product_key,
            total_received=0,
            new_reviews_count=0,
            new_low_star_count=0,
            new_urgent_count=0,
            alert_sent=False,
            detail=note,
        )

    # Deduplicate incoming reviews within this batch
    incoming_pairs: list[tuple[Any, str]] = []
    batch_seen: set[str] = set()
    for rev in req.reviews:
        if not rev.comment and not rev.review_id:
            continue
        h = compute_monitor_review_hash(rev)
        if h in batch_seen:
            continue
        batch_seen.add(h)
        incoming_pairs.append((rev, h))

    # First time pinning or explicit baseline sync: store seen hashes without alerting old reviews
    if existing is None or req.baseline_only:
        merged_hashes = list(existing_hashes)
        for _, h in incoming_pairs:
            if h not in existing_set:
                merged_hashes.append(h)
                existing_set.add(h)
        note = f"Đã lưu mốc ban đầu ({len(merged_hashes)} đánh giá). Lần quét sau sẽ chỉ báo review mới."
        upsert_monitored_product(
            shop.id,
            product_key=product_key,
            product_title=title,
            source_url=clean_url,
            seen_hashes=merged_hashes,
            last_new_count=0,
            alert_increment=0,
            last_status="baseline_saved",
            last_note=note,
        )
        return MonitorCheckResponse(
            status="baseline_saved",
            product_key=product_key,
            total_received=len(incoming_pairs),
            new_reviews_count=0,
            new_low_star_count=0,
            new_urgent_count=0,
            alert_sent=False,
            detail=note,
        )

    new_items = [rev for rev, h in incoming_pairs if h not in existing_set]
    merged_hashes = list(existing_hashes)
    for _, h in incoming_pairs:
        if h not in existing_set:
            merged_hashes.append(h)
            existing_set.add(h)

    if not new_items:
        note = "Không có đánh giá mới phát sinh."
        upsert_monitored_product(
            shop.id,
            product_key=product_key,
            product_title=title,
            source_url=clean_url,
            seen_hashes=merged_hashes,
            last_new_count=0,
            alert_increment=0,
            last_status="ok_no_new",
            last_note=note,
        )
        return MonitorCheckResponse(
            status="ok_no_new",
            product_key=product_key,
            total_received=len(incoming_pairs),
            new_reviews_count=0,
            new_low_star_count=0,
            new_urgent_count=0,
            alert_sent=False,
            detail=note,
        )

    cfg = get_alert_settings_raw(shop.id)
    new_low_star = [r for r in new_items if r.rating is not None and r.rating <= 2]
    urgent_matches = find_urgent_matches_in_monitor_reviews(
        new_items, cfg.get("urgent_keywords", DEFAULT_URGENT_KEYWORDS)
    )

    if not new_low_star and not urgent_matches:
        note = f"Có {len(new_items)} đánh giá mới, chưa có 1–2 sao hoặc từ khóa cháy nhà."
        upsert_monitored_product(
            shop.id,
            product_key=product_key,
            product_title=title,
            source_url=clean_url,
            seen_hashes=merged_hashes,
            last_new_count=len(new_items),
            alert_increment=0,
            last_status="ok_no_risk",
            last_note=note,
        )
        return MonitorCheckResponse(
            status="ok_no_risk",
            product_key=product_key,
            total_received=len(incoming_pairs),
            new_reviews_count=len(new_items),
            new_low_star_count=0,
            new_urgent_count=0,
            alert_sent=False,
            detail=note,
        )

    channel = cfg.get("channel", "telegram")
    is_configured = (
        bool(str(cfg.get("telegram_bot_token", "")).strip())
        and bool(str(cfg.get("telegram_chat_id", "")).strip())
    ) if channel == "telegram" else bool(str(cfg.get("webhook_url", "")).strip())

    digest = format_monitor_alert_digest(
        product_title=title,
        source_url=clean_url,
        new_low_star=new_low_star,
        urgent_matches=urgent_matches,
        total_new=len(new_items),
    )

    if not is_configured:
        note = (
            f"Phát hiện {len(new_low_star)} đánh giá 1–2 sao mới và {len(urgent_matches)} từ khóa khẩn, "
            "nhưng shop chưa cấu hình Telegram Bot / Webhook."
        )
        upsert_monitored_product(
            shop.id,
            product_key=product_key,
            product_title=title,
            source_url=clean_url,
            seen_hashes=merged_hashes,
            last_new_count=len(new_items),
            alert_increment=0,
            last_status="alert_skipped_unconfigured",
            last_note=note,
        )
        return MonitorCheckResponse(
            status="alert_skipped_unconfigured",
            product_key=product_key,
            total_received=len(incoming_pairs),
            new_reviews_count=len(new_items),
            new_low_star_count=len(new_low_star),
            new_urgent_count=len(urgent_matches),
            alert_sent=False,
            detail=note,
        )

    delivery_status, delivery_detail, _ = send_monitor_alert(shop.id, title, digest, cfg)
    alert_sent = delivery_status == "sent"
    status_code: Literal["alerted", "alert_failed"] = "alerted" if alert_sent else "alert_failed"
    note = (
        f"Đã bắn cảnh báo ({len(new_low_star)} review 1–2 sao, {len(urgent_matches)} từ khóa khẩn)."
        if alert_sent
        else f"Phát hiện review mới nhưng gửi cảnh báo thất bại: {delivery_detail}"
    )
    upsert_monitored_product(
        shop.id,
        product_key=product_key,
        product_title=title,
        source_url=clean_url,
        seen_hashes=merged_hashes,
        last_new_count=len(new_items),
        alert_increment=1 if alert_sent else 0,
        last_status=status_code,
        last_note=note,
    )
    return MonitorCheckResponse(
        status=status_code,
        product_key=product_key,
        total_received=len(incoming_pairs),
        new_reviews_count=len(new_items),
        new_low_star_count=len(new_low_star),
        new_urgent_count=len(urgent_matches),
        alert_sent=alert_sent,
        detail=note,
    )


@app.delete("/api/alerts/watchlist", response_model=AlertConfigResponse)
def remove_monitored_product(product_key: str, shop: CurrentShop) -> AlertConfigResponse:
    clean_key = (product_key or "").strip()[:256]
    if clean_key:
        delete_monitored_product(shop.id, clean_key)
    return _build_alert_config_response(shop.id)


ASSISTANT_DAILY_LIMITS: dict[str, int] = {
    "free": 20,
    "pro": 60,
    "business": 120,
}


@app.post("/api/assistant/chat", response_model=AssistantChatResponse)
async def assistant_chat(req: AssistantChatRequest, shop: CurrentShop) -> AssistantChatResponse:
    """In-app customer support & report-aware AI chatbot (separate quota from analysis/tools)."""
    now = int(time.time())
    burst_end = now - now % 300 + 300
    if not reserve_usage("assistant_burst", shop.id, now, burst_end, 15):
        raise HTTPException(
            429,
            "Bạn đang gửi tin nhắn quá nhanh. Vui lòng đợi ít phút rồi hỏi tiếp nhé.",
            headers={"Retry-After": str(burst_end - now)},
        )

    daily_limit = 120 if shop.role == "admin" else ASSISTANT_DAILY_LIMITS.get(shop.plan, 20)
    midnight = next_midnight_timestamp()
    if not reserve_usage("assistant_chat", shop.id, now, midnight, daily_limit):
        raise HTTPException(
            429,
            f"Shop đã dùng hết {daily_limit} câu hỏi Trợ lý hôm nay. Lượt hỏi sẽ cấp mới vào 00:00 (UTC+7).",
            headers={"Retry-After": str(max(60, midnight - now))},
        )

    used_today = read_usage_count("assistant_chat", shop.id, midnight)
    remaining_today = max(0, daily_limit - used_today)

    active_report = None
    sid = req.session_id.strip()
    if sid:
        active_report = await asyncio.to_thread(get_session_db, shop.id, sid)

    # Only consume global Gemini budget if AI is configured and the request is not a blocked probe
    allow_gemini = False
    if is_ai_configured() and not is_secret_or_injection_probe(req.message):
        try:
            cap = project_limit()
            allow_gemini = cap > 0 and reserve_usage("gemini_calls", "project", now, midnight, cap)
        except Exception:
            allow_gemini = False

    reply, mode, suggested_actions, follow_ups = await asyncio.to_thread(
        answer_support_chat,
        req,
        result=active_report,
        plan=shop.plan,
        allow_gemini=allow_gemini,
    )
    return AssistantChatResponse(
        reply=reply,
        mode=mode,  # type: ignore[arg-type]
        suggested_actions=suggested_actions,
        follow_up_prompts=follow_ups,
        remaining_today=remaining_today,
        daily_limit=daily_limit,
    )


@app.post("/api/alerts/test")
def test_alert(req: AlertTestRequest, shop: CurrentShop) -> dict[str, Any]:
    target = None
    if req.session_id.strip():
        target = _owned_session(shop.id, req.session_id.strip())
    else:
        recent = list_sessions_db(shop.id, limit=1)
        if recent:
            target = _owned_session(shop.id, recent[0]["session_id"])
    if target is None:
        if not test_inputs() or not SAMPLE_CSV_PATH.exists():
            raise HTTPException(
                status_code=400,
                detail="Chưa có phiên phân tích nào để tạo bản tin cảnh báo.",
            )
        sample_rows = parse_csv_path(SAMPLE_CSV_PATH)
        valid_rows, spam_rows = filter_spam_reviews(sample_rows)
        classified_map = {
            item.review_id: item
            for item in classify_batch_with_fallback(valid_rows, force_demo=True)[0]
        }
        agg = aggregate_results(len(sample_rows), valid_rows, spam_rows, classified_map)
        report, _, _ = generate_report_with_fallback(agg["_report_context"], use_live=False)
        target = AnalysisResult(
            session_id="alert-preview",
            product_title="Dữ liệu đánh giá kiểm thử kênh cảnh báo",
            mode="demo_mock",
            mode_note="Bản tin kiểm thử kết nối kênh cảnh báo.",
            model_name=PUBLIC_FALLBACK_BRAND,
            batch_count=1,
            batch_size=BATCH_SIZE,
            kpis=agg["kpis"],
            pain_points=agg["pain_points"],
            praise_points=agg["praise_points"],
            sentiments=agg["sentiments"],
            action_report=report,
            reviews=agg["reviews"],
            filtered_spam=agg["filtered_spam"],
            trends=agg["trends"],
        )

    cfg = get_alert_settings_raw(user_id=shop.id)
    urgent_matches = find_urgent_keyword_matches(
        target, cfg.get("urgent_keywords", DEFAULT_URGENT_KEYWORDS)
    )
    preview_message = format_alert_digest(target, urgent_matches=urgent_matches)
    status, detail, log_item = send_or_simulate_alert(
        shop.id,
        target,
        cfg,
        req.dry_run,
        urgent_matches=urgent_matches,
    )
    return {
        "status": status,
        "detail": detail,
        "preview_message": preview_message,
        "urgent_matches_count": len(urgent_matches),
        "log": log_item.model_dump(),
    }


@app.post("/api/analyze/stream")
async def analyze_stream(
    shop: LimitedShop,
    file: UploadFile | None = File(default=None),
    raw_text: str | None = Form(default=None),
    use_sample: bool = Form(default=False),
) -> StreamingResponse:
    file_bytes = await file.read() if file is not None else None
    raw_rows = await asyncio.to_thread(_load_input_rows, file, file_bytes, raw_text, use_sample)
    if not raw_rows:
        raise HTTPException(status_code=400, detail="Không có dòng dữ liệu nào để phân tích.")

    async def event_generator() -> AsyncIterator[str]:
        def emit(payload: dict[str, Any]) -> str:
            return json.dumps(payload, ensure_ascii=False) + "\n"

        try:
            yield emit(
                {
                    "type": "progress",
                    "step": "cleaning",
                    "progress": 15,
                    "message": f"Đang đọc {len(raw_rows)} đánh giá và tự động lọc bình luận rác / nhận xu...",
                }
            )

            valid_rows, spam_rows = await asyncio.to_thread(filter_spam_reviews, raw_rows)
            if not valid_rows:
                yield emit(
                    {
                        "type": "error",
                        "message": (
                            f"Toàn bộ {len(raw_rows)} bình luận đều bị lọc là rác/quá ngắn/trùng lặp. "
                            "Vui lòng bổ sung dữ liệu có nội dung chi tiết hơn."
                        ),
                    }
                )
                return

            sample, classified_map = await asyncio.to_thread(prepare_sample, valid_rows, shop.plan)
            batches = split_batches(sample, BATCH_SIZE)
            gemini_reviews = 0
            total_batches = len(batches)
            yield emit(
                {
                    "type": "progress",
                    "step": "cleaning_done",
                    "progress": 25,
                    "message": (
                        f"Đã lọc {len(spam_rows)}/{len(raw_rows)} bình luận rác. "
                        f"Giữ lại {len(valid_rows)} đánh giá hợp lệ, chọn mẫu {len(sample)} đánh giá trong hạn mức."
                    ),
                }
            )

            demo_reason = await asyncio.to_thread(_reserve_analysis, shop.id, sample)
            used_live_all = demo_reason is None

            for idx, batch in enumerate(batches, start=1):
                pct = 25 + int((idx / max(total_batches, 1)) * 55)
                label_engine = PUBLIC_AI_BRAND if used_live_all else PUBLIC_FALLBACK_BRAND
                yield emit(
                    {
                        "type": "progress",
                        "step": "batch",
                        "progress": pct - 8,
                        "batch_index": idx,
                        "batch_total": total_batches,
                        "message": f"Đang phân loại lô {idx}/{total_batches} ({len(batch)} bình luận) qua {label_engine}...",
                    }
                )
                items, used_live, _ = await asyncio.to_thread(
                    classify_batch_with_fallback, batch, not used_live_all
                )
                if used_live:
                    gemini_reviews += sum(not item._missing_from_response for item in items)
                else:
                    used_live_all = False
                for item in items:
                    classified_map[item.review_id] = item

            yield emit(
                {
                    "type": "progress",
                    "step": "counting",
                    "progress": 88,
                    "message": "Hệ thống đang tổng hợp số lượng và tính chính xác tỷ lệ % từng nhóm lỗi...",
                }
            )
            agg = await asyncio.to_thread(aggregate_results, len(raw_rows), valid_rows, spam_rows, classified_map)

            yield emit(
                {
                    "type": "progress",
                    "step": "report",
                    "progress": 95,
                    "message": "Đang tổng hợp báo cáo điểm yếu đối thủ & đề xuất hành động...",
                }
            )
            action_report, report_live, _ = await asyncio.to_thread(
                generate_report_with_fallback, report_context(agg, len(sample) < len(valid_rows)), used_live_all
            )
            used_live_all = used_live_all and report_live

            mode = "gemini_live" if used_live_all else "demo_mock"
            result = await asyncio.to_thread(
                _save_session, shop.id,
                AnalysisResult(
                    product_title="Dữ liệu đánh giá sản phẩm" if use_sample else (file.filename or "" if file else ""),
                    mode=mode,
                    mode_note=_build_mode_note(used_live_all, demo_reason),
                    model_name=PUBLIC_AI_BRAND if used_live_all else PUBLIC_FALLBACK_BRAND,
                    batch_count=total_batches,
                    gemini_reviews=gemini_reviews,
                    rating_counts=rating_counts(raw_rows),
                    batch_size=BATCH_SIZE,
                    kpis=agg["kpis"],
                    pain_points=agg["pain_points"],
                    praise_points=agg["praise_points"],
                    sentiments=agg["sentiments"],
                    action_report=action_report,
                    reviews=agg["reviews"],
                    filtered_spam=agg["filtered_spam"],
                    trends=agg["trends"],
                )
            )

            yield emit(
                {
                    "type": "result",
                    "progress": 100,
                    "message": "Hoàn tất phân tích!",
                    "data": result.model_dump(),
                }
            )
        except Exception as exc:
            logger.warning("Review analysis or storage failed (%s)", type(exc).__name__)
            yield emit({"type": "error", "message": "Không thể phân tích hoặc lưu báo cáo. Vui lòng thử lại."})

    return StreamingResponse(
        event_generator(),
        media_type="application/x-ndjson",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


# ---- Subscriptions and owner operations ----

@app.exception_handler(BillingConflict)
async def billing_conflict(_: Request, exc: BillingConflict):
    return JSONResponse({"detail": str(exc)}, status_code=409)


@app.get("/api/system/announcement", response_model=SystemAnnouncementResponse)
def system_announcement(_: CurrentShop) -> SystemAnnouncementResponse:
    return get_public_announcement()


@app.get("/api/account/profile", response_model=AccountProfileResponse)
def get_my_profile(shop: CurrentShop) -> dict[str, Any]:
    profile = get_account_profile(shop.id)
    if profile is None:
        raise HTTPException(404, "Không tìm thấy hồ sơ tài khoản.")
    return profile


@app.post("/api/account/profile", response_model=AccountProfileResponse)
def update_my_profile(inp: AccountProfileUpdateInput, shop: CurrentShop) -> dict[str, Any]:
    profile = update_account_profile(
        shop.id,
        display_name=inp.display_name,
        primary_platform=inp.primary_platform,
        industry=inp.industry,
        contact_phone=inp.contact_phone,
    )
    if profile is None:
        raise HTTPException(404, "Không tìm thấy hồ sơ tài khoản.")
    return profile


@app.post("/api/account/change-password", response_model=TokenResponse)
def change_my_password(
    inp: ChangePasswordInput, request: Request, shop: CurrentShop,
) -> TokenResponse:
    now = int(time.time())
    window_end = now - now % 300 + 300
    if not reserve_usage("acct_pwd", shop.id, now, window_end, 10):
        raise HTTPException(
            429,
            "Bạn đã thử đổi mật khẩu quá nhiều lần. Vui lòng thử lại sau ít phút.",
            headers={"Retry-After": str(window_end - now)},
        )
    record = get_user_auth_record(shop.id)
    if not record or not record.get("is_active", True):
        raise HTTPException(404, "Không tìm thấy tài khoản.")
    stored_hash = str(record.get("password_hash") or "")
    if record.get("google_sub") is not None or not stored_hash.startswith("$argon2"):
        raise HTTPException(400, "Tài khoản đăng nhập bằng Google không dùng mật khẩu riêng.")
    current_pw = inp.current_password.get_secret_value()
    new_pw = inp.new_password.get_secret_value()
    if not verify_password_constant_time(stored_hash, current_pw):
        raise HTTPException(401, "Mật khẩu hiện tại không đúng.")
    _validate_password_policy(new_pw, email=shop.email)
    if hmac.compare_digest(current_pw.encode("utf-8"), new_pw.encode("utf-8")):
        raise HTTPException(400, "Mật khẩu mới cần khác mật khẩu hiện tại.")
    new_hash = hash_password_checked(new_pw, email=shop.email)
    updated = change_user_password(shop.id, stored_hash, new_hash)
    if not updated:
        raise HTTPException(409, "Thông tin đăng nhập vừa thay đổi. Vui lòng đăng nhập lại.")
    return issue_rotated_token_for_user(
        updated,
        keep_admin=(shop.role == "admin"),
        device_label=parse_device_label(request.headers.get("user-agent")),
    )


@app.get("/api/account/sessions", response_model=list[ActiveSessionItem])
def get_my_sessions(shop: CurrentShop) -> list[ActiveSessionItem]:
    rows = list_user_auth_sessions(shop.id)
    return [
        ActiveSessionItem(
            session_ref=session_ref_for_jti(row["jti"]),
            scope=row["scope"],
            device_label=row["device_label"],
            created_at=row["created_at"],
            expires_at=row["expires_at"],
            is_current=hmac.compare_digest(row["jti"], shop.jti),
        )
        for row in rows
    ]


@app.post("/api/account/sessions/revoke")
def revoke_my_session(inp: RevokeSessionInput, shop: CurrentShop) -> dict[str, bool]:
    outcome = revoke_user_auth_session_by_ref(
        shop.id, inp.session_ref, session_ref_for_jti, current_jti=shop.jti,
    )
    if outcome == "current":
        raise HTTPException(400, "Không thể thu hồi phiên hiện tại tại đây. Hãy dùng nút Đăng xuất.")
    if outcome == "not_found":
        raise HTTPException(404, "Không tìm thấy phiên đăng nhập cần thu hồi.")
    return {"revoked": True}


@app.post("/api/account/sessions/revoke-others")
def revoke_my_other_sessions(shop: CurrentShop) -> dict[str, int]:
    return {"revoked_sessions": revoke_other_auth_sessions(shop.id, shop.jti)}


@app.get("/api/account/export")
def export_my_account(shop: CurrentShop) -> JSONResponse:
    data = export_user_account_data(shop.id)
    if data is None:
        raise HTTPException(404, "Không tìm thấy dữ liệu tài khoản.")
    return JSONResponse(
        content=data,
        headers={
            "Content-Disposition": 'attachment; filename="reviewpulse-account-data.json"',
            "Cache-Control": "no-store",
        },
    )


@app.delete("/api/account/reports")
def clear_my_reports(shop: CurrentShop) -> dict[str, int]:
    return {"deleted_reports": clear_user_reports(shop.id)}


@app.post("/api/account/delete")
def delete_my_account(inp: DeleteAccountInput, shop: CurrentShop) -> dict[str, bool]:
    now = int(time.time())
    window_end = now - now % 300 + 300
    if not reserve_usage("acct_del", shop.id, now, window_end, 5):
        raise HTTPException(
            429,
            "Quá nhiều yêu cầu xóa tài khoản. Vui lòng thử lại sau ít phút.",
            headers={"Retry-After": str(window_end - now)},
        )
    if inp.confirm_email.casefold() != shop.email.casefold():
        raise HTTPException(400, "Email xác nhận không khớp với tài khoản hiện tại.")
    record = get_user_auth_record(shop.id)
    if not record or not record.get("is_active", True):
        raise HTTPException(404, "Không tìm thấy tài khoản.")
    stored_hash = str(record.get("password_hash") or "")
    is_google = record.get("google_sub") is not None or not stored_hash.startswith("$argon2")
    if not is_google:
        provided_pw = inp.current_password.get_secret_value() if inp.current_password else ""
        if not provided_pw or not verify_password_constant_time(stored_hash, provided_pw):
            raise HTTPException(401, "Mật khẩu hiện tại không đúng.")
    if not delete_own_account(shop.id):
        raise HTTPException(404, "Không tìm thấy tài khoản cần xóa.")
    return {"deleted": True}


@app.get("/api/billing/overview", response_model=BillingOverviewResponse)
def billing_overview(shop: CurrentShop) -> BillingOverviewResponse:
    billing = shop_billing(shop.id, shop.role == "admin")
    return BillingOverviewResponse(
        current_plan=shop.plan,
        plan_expires_at=shop.plan_expires_at,
        plans={plan: plan_limits(plan) for plan in ("free", "pro", "business")},
        checkout_available=billing["payments_enabled"] and is_ai_configured() and project_limit() > 0,
        **billing,
    )


@app.post("/api/billing/orders", response_model=BillingOrderItem, status_code=201)
def create_order(inp: CreateBillingOrderInput, shop: CurrentShop) -> BillingOrderItem:
    if not is_ai_configured() or project_limit() == 0:
        raise BillingConflict("Chưa thể nhận đơn mới khi Gemini đang tạm dừng.")
    return create_billing_order(shop.id, inp)


@app.post("/api/billing/preview-code", response_model=PromoPreviewResponse)
def post_preview_promo_code(inp: RedeemCodeInput, shop: CurrentShop) -> PromoPreviewResponse:
    return preview_promo_code(shop.id, inp.code)


@app.post("/api/billing/redeem-code", response_model=RedeemCodeResponse)
def post_redeem_gift_code(inp: RedeemCodeInput, shop: CurrentShop) -> RedeemCodeResponse:
    return redeem_gift_code(shop.id, inp.code)


@app.get("/api/admin/overview", response_model=AdminOverviewResponse)
def get_admin_overview(_: CurrentAdmin) -> AdminOverviewResponse:
    return AdminOverviewResponse(
        **admin_overview_stats(next_midnight_timestamp()),
        project_budget=project_budget(),
        ai_configured=is_ai_configured(),
        smtp_configured=is_email_delivery_enabled(),
        google_oauth_configured=bool(get_google_client_id()),
    )


@app.get("/api/admin/users", response_model=list[AdminUserItem])
def get_admin_users(
    _: CurrentAdmin,
    search: str = "",
    plan_filter: Literal["", "free", "pro", "business", "locked"] = "",
    sort_by: Literal["newest", "usage", "reports"] = "newest",
) -> list[dict[str, Any]]:
    return admin_list_users(search, next_midnight_timestamp(), plan_filter=plan_filter, sort_by=sort_by)


@app.post("/api/admin/users", response_model=AdminUserItem, status_code=201)
def post_admin_create_user(inp: AdminCreateUserInput, admin: CurrentAdmin) -> dict[str, Any]:
    clean_email = validate_and_normalize_email(inp.email)
    pw_hash = hash_password_checked(inp.password, email=clean_email)
    return admin_create_user(
        admin.id,
        clean_email,
        pw_hash,
        plan=inp.plan,
        duration_days=inp.duration_days,
        admin_note=inp.admin_note,
        midnight_ts=next_midnight_timestamp(),
    )


@app.get("/api/admin/users/{target_user_id}/detail", response_model=AdminUserDetailResponse)
def get_admin_user_detail(target_user_id: str, _: CurrentAdmin) -> dict[str, Any]:
    detail = admin_get_user_detail(target_user_id, next_midnight_timestamp())
    if detail is None:
        raise HTTPException(404, "Không tìm thấy tài khoản shop.")
    return detail


@app.post("/api/admin/users/{target_user_id}")
def post_admin_update_user(
    target_user_id: str, inp: AdminUpdateUserInput, admin: CurrentAdmin,
) -> dict[str, bool]:
    if not admin_update_user(admin.id, target_user_id, inp):
        raise HTTPException(404, "Không tìm thấy người dùng cần cập nhật.")
    return {"updated": True}


@app.post("/api/admin/users/{target_user_id}/reset-password")
def post_admin_reset_password(
    target_user_id: str, inp: AdminResetPasswordInput, admin: CurrentAdmin,
) -> dict[str, bool]:
    pw_hash = hash_password_checked(inp.new_password)
    if not admin_reset_user_password(admin.id, target_user_id, pw_hash):
        raise HTTPException(404, "Không tìm thấy người dùng cần đặt lại mật khẩu.")
    return {"reset": True}


@app.post("/api/admin/users/{target_user_id}/revoke-sessions")
def post_admin_revoke_sessions(target_user_id: str, admin: CurrentAdmin) -> dict[str, int]:
    revoked = admin_revoke_user_sessions(admin.id, target_user_id)
    if revoked is None:
        raise HTTPException(404, "Không tìm thấy tài khoản shop.")
    return {"revoked_sessions": revoked}


@app.delete("/api/admin/users/{target_user_id}/reports/{session_id}")
def delete_admin_user_report(
    target_user_id: str, session_id: str, admin: CurrentAdmin,
) -> dict[str, bool]:
    if not admin_delete_user_report(admin.id, target_user_id, session_id):
        raise HTTPException(404, "Không tìm thấy báo cáo của shop.")
    return {"deleted": True}


@app.delete("/api/admin/users/{target_user_id}")
def delete_admin_user(target_user_id: str, admin: CurrentAdmin) -> dict[str, bool]:
    if not admin_delete_user(admin.id, target_user_id):
        raise HTTPException(404, "Không tìm thấy tài khoản shop cần xóa.")
    return {"deleted": True}


@app.get("/api/admin/orders", response_model=list[AdminOrderItem])
def get_admin_orders(_: CurrentAdmin, status: OrderStatus | Literal[""] = "") -> list[AdminOrderItem]:
    return list_all_billing_orders(status)


@app.post("/api/admin/orders/{order_code}", response_model=BillingOrderItem)
def post_admin_process_order(
    order_code: str, inp: AdminProcessOrderInput, admin: CurrentAdmin,
) -> BillingOrderItem:
    updated = process_billing_order(admin.id, order_code, inp)
    if updated is None:
        raise HTTPException(404, "Không tìm thấy mã đơn nâng cấp.")
    return updated


@app.post("/api/admin/billing-settings", response_model=BillingSettingsInput)
def post_admin_billing_settings(
    inp: BillingSettingsInput, admin: CurrentAdmin,
) -> dict[str, Any]:
    return update_billing_settings(admin.id, inp)


@app.get("/api/admin/promos", response_model=list[PromoCodeItem])
def get_admin_promos(_: CurrentAdmin) -> list[PromoCodeItem]:
    return admin_list_promo_codes()


@app.post("/api/admin/promos", response_model=PromoCodeItem, status_code=201)
def post_admin_create_promo(inp: PromoCodeCreateInput, admin: CurrentAdmin) -> PromoCodeItem:
    return admin_create_promo_code(admin.id, inp)


@app.post("/api/admin/promos/{code}/toggle", response_model=PromoCodeItem)
def post_admin_toggle_promo(
    code: str, inp: PromoCodeToggleInput, admin: CurrentAdmin,
) -> PromoCodeItem:
    updated = admin_toggle_promo_code(admin.id, code, inp.is_active)
    if updated is None:
        raise HTTPException(404, "Không tìm thấy mã ưu đãi.")
    return updated


@app.get("/api/admin/system-settings", response_model=AdminSystemSettings)
def get_admin_system_settings(_: CurrentAdmin) -> dict[str, Any]:
    return get_system_settings()


@app.post("/api/admin/system-settings", response_model=AdminSystemSettings)
def post_admin_system_settings(
    inp: AdminSystemSettings, admin: CurrentAdmin,
) -> dict[str, Any]:
    return update_system_settings(admin.id, inp)


@app.get("/api/admin/audit", response_model=list[AdminAuditItem])
def get_admin_audit(_: CurrentAdmin) -> list[dict[str, Any]]:
    return admin_audit_log()
