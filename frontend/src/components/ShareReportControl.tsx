import { useCallback, useEffect, useState } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  Eye,
  Globe,
  Link2Off,
  Loader2,
  Share2,
} from 'lucide-react';
import {
  buildPublicShareUrl,
  disablePublicShare,
  enablePublicShare,
  fetchShareStatus,
} from '../api';
import type { PublicShareKind, ShareStatusResponse } from '../types';
import { useUiFeedback } from './UiFeedback';

interface ShareReportControlProps {
  kind: PublicShareKind;
  targetId?: string;
  compact?: boolean;
}

export function ShareReportControl({
  kind,
  targetId,
  compact = false,
}: ShareReportControlProps) {
  const { confirm, toast } = useUiFeedback();
  const [status, setStatus] = useState<ShareStatusResponse | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  const cleanId = (targetId ?? '').trim();

  useEffect(() => {
    if (!cleanId) {
      setStatus(null);
      return;
    }
    let active = true;
    fetchShareStatus(kind, cleanId)
      .then((res) => {
        if (active) setStatus(res);
      })
      .catch(() => {
        if (active) setStatus(null);
      });
    return () => {
      active = false;
    };
  }, [kind, cleanId]);

  const copyShareLink = useCallback(
    async (sharePath: string) => {
      const url = buildPublicShareUrl(sharePath);
      try {
        await navigator.clipboard.writeText(url);
        setCopied(true);
        toast.success(
          'Đã tạo & sao chép link chia sẻ công khai!',
          'Người nhận xem trực tiếp không cần đăng nhập. Email và cấu hình riêng của shop luôn được ẩn hoàn toàn.',
        );
        window.setTimeout(() => setCopied(false), 2200);
      } catch {
        toast.info('Link báo cáo công khai đã sẵn sàng', url);
      }
    },
    [toast],
  );

  if (!cleanId) return null;

  const handleEnableAndCopy = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const res = await enablePublicShare(kind, cleanId, false);
      setStatus(res);
      if (res.share_path) {
        await copyShareLink(res.share_path);
      }
    } catch (err) {
      toast.error(
        'Không thể tạo link chia sẻ',
        err instanceof Error ? err.message : 'Vui lòng thử lại sau.',
      );
    } finally {
      setBusy(false);
    }
  };

  const handleDisable = async () => {
    if (busy) return;
    const accepted = await confirm({
      tone: 'warning',
      title: 'Tắt chia sẻ công khai báo cáo này?',
      description:
        'Liên kết công khai hiện tại sẽ ngừng hoạt động ngay lập tức. Mọi người mở lại link cũ sẽ thấy thông báo báo cáo không khả dụng.',
      confirmLabel: 'Tắt chia sẻ ngay',
      cancelLabel: 'Giữ link công khai',
    });
    if (!accepted) return;
    setBusy(true);
    try {
      const res = await disablePublicShare(kind, cleanId);
      setStatus(res);
      toast.success('Đã tắt chia sẻ công khai', 'Liên kết cũ đã được thu hồi ngay lập tức.');
    } catch (err) {
      toast.error(
        'Không thể tắt chia sẻ',
        err instanceof Error ? err.message : 'Vui lòng thử lại.',
      );
    } finally {
      setBusy(false);
    }
  };

  const isShared = Boolean(status?.shared && status.share_path);
  const fullUrl = isShared && status ? buildPublicShareUrl(status.share_path) : '';

  return (
    <div className={compact ? 'inline-flex flex-wrap items-center gap-1.5' : 'w-full'}>
      {!isShared ? (
        <button
          type="button"
          disabled={busy}
          onClick={() => void handleEnableAndCopy()}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-xs font-semibold text-[var(--color-primary)] transition-colors hover:bg-blue-100 disabled:opacity-60"
        >
          {busy ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
          ) : (
            <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
          )}
          <span>Tạo &amp; Copy link chia sẻ công khai</span>
        </button>
      ) : (
        <div
          className={`flex flex-wrap items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-xs ${
            compact ? '' : 'w-full justify-between'
          }`}
        >
          <div className="flex min-w-0 items-center gap-2">
            <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-600 px-2 py-0.5 text-[10px] font-bold text-white">
              <Globe className="h-3 w-3" aria-hidden="true" />
              <span>Đang công khai</span>
            </span>
            <span
              title={fullUrl}
              className="font-mono-num max-w-[220px] truncate font-medium text-emerald-950 sm:max-w-[320px]"
            >
              {fullUrl}
            </span>
            {typeof status?.view_count === 'number' && status.view_count > 0 && (
              <span className="font-mono-num hidden items-center gap-1 text-[11px] font-semibold text-emerald-800 sm:inline-flex">
                <Eye className="h-3 w-3" aria-hidden="true" />
                {status.view_count} lượt xem
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              disabled={busy}
              onClick={() => status?.share_path && void copyShareLink(status.share_path)}
              className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-emerald-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-emerald-900 transition-colors hover:bg-emerald-100"
            >
              {copied ? (
                <Check className="h-3 w-3 text-emerald-700" aria-hidden="true" />
              ) : (
                <Copy className="h-3 w-3" aria-hidden="true" />
              )}
              <span>{copied ? 'Đã chép link' : 'Copy link'}</span>
            </button>
            <a
              href={status?.share_path || '#'}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 transition-colors hover:bg-slate-50"
            >
              <span>Xem thử</span>
              <ExternalLink className="h-3 w-3" aria-hidden="true" />
            </a>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleDisable()}
              className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-red-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-red-700 transition-colors hover:bg-red-50 disabled:opacity-60"
            >
              <Link2Off className="h-3 w-3" aria-hidden="true" />
              <span>Tắt chia sẻ</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
