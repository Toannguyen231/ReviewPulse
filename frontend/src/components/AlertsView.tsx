import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  BellRing,
  CheckCircle2,
  Database,
  Loader2,
  Play,
  Save,
  Send,
  Trash2,
} from 'lucide-react';
import { fetchAlertConfig, resetAlertConfig, saveAlertConfig, triggerTestAlert } from '../api';
import type { AlertConfigResponse, AlertTestResponse } from '../types';
import { useUiFeedback } from './UiFeedback';

interface AlertsViewProps {
  activeSessionId?: string;
}

const LOG_STATUS_STYLE: Record<string, string> = {
  sent: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  simulated: 'bg-blue-50 text-[var(--color-primary)] border-blue-200',
  failed: 'bg-red-50 text-red-700 border-red-200',
};

const LOG_STATUS_LABEL: Record<string, string> = {
  sent: 'Đã gửi thật',
  simulated: 'Mô phỏng',
  failed: 'Thất bại',
};

export function AlertsView({ activeSessionId }: AlertsViewProps) {
  const { confirm, toast } = useUiFeedback();
  const [config, setConfig] = useState<AlertConfigResponse | null>(null);
  const [enabled, setEnabled] = useState(false);
  const [channel, setChannel] = useState<'telegram' | 'webhook'>('telegram');
  const [tokenInput, setTokenInput] = useState('');
  const [chatId, setChatId] = useState('');
  const [webhookUrl, setWebhookUrl] = useState('');
  const [negThreshold, setNegThreshold] = useState(25);
  const [minNegReviews, setMinNegReviews] = useState(3);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testingMode, setTestingMode] = useState<'dry' | 'live' | null>(null);
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'error' | 'info'; text: string } | null>(null);
  const [previewResult, setPreviewResult] = useState<AlertTestResponse | null>(null);

  const loadConfig = async () => {
    setLoading(true);
    try {
      const data = await fetchAlertConfig();
      setConfig(data);
      setEnabled(data.enabled);
      setChannel(data.channel);
      setTokenInput(data.has_telegram_token ? data.telegram_bot_token_masked : '');
      setChatId(data.telegram_chat_id);
      setWebhookUrl(data.webhook_url);
      setNegThreshold(data.negative_pct_threshold);
      setMinNegReviews(data.min_negative_reviews);
    } catch (err) {
      setFeedback({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Không tải được cấu hình của shop.',
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadConfig();
  }, []);

  const handleSave = async () => {
    setSaving(true);
    setFeedback(null);
    try {
      const updated = await saveAlertConfig({
        enabled,
        channel,
        telegram_bot_token: tokenInput.trim(),
        telegram_chat_id: chatId.trim(),
        webhook_url: webhookUrl.trim(),
        negative_pct_threshold: negThreshold,
        min_negative_reviews: minNegReviews,
      });
      setConfig(updated);
      setTokenInput(updated.has_telegram_token ? updated.telegram_bot_token_masked : '');
      setFeedback({
        tone: 'success',
        text: 'Đã lưu cấu hình cảnh báo của shop.',
      });
      toast.success('Đã lưu cấu hình cảnh báo', `Kênh hiện tại: ${channel === 'telegram' ? 'Telegram Bot' : 'HTTPS Webhook'}`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Không thể lưu cấu hình cảnh báo.';
      setFeedback({
        tone: 'error',
        text: msg,
      });
      toast.error('Không thể lưu cấu hình', msg);
    } finally {
      setSaving(false);
    }
  };

  const handleReset = async () => {
    const accepted = await confirm({
      tone: 'danger',
      title: 'Đặt lại cấu hình Telegram & Webhook',
      description:
        'Xóa token Bot Telegram, Chat ID và URL Webhook đã lưu của shop? Lịch sử nhật ký các bản tin đã gửi vẫn được giữ nguyên.',
      confirmLabel: 'Xóa cấu hình kênh',
      cancelLabel: 'Giữ nguyên',
    });
    if (!accepted) return;
    setSaving(true);
    setFeedback(null);
    try {
      await resetAlertConfig();
      setPreviewResult(null);
      await loadConfig();
      setFeedback({ tone: 'success', text: 'Đã xóa cấu hình cảnh báo của shop.' });
      toast.success('Đã đặt lại cấu hình kênh cảnh báo');
    } catch {
      setFeedback({ tone: 'error', text: 'Không thể xóa cấu hình cảnh báo.' });
      toast.error('Không thể xóa cấu hình cảnh báo');
    } finally {
      setSaving(false);
    }
  };

  const handleTest = async (dryRun: boolean) => {
    if (!dryRun) {
      const accepted = await confirm({
        tone: 'primary',
        title: 'Gửi bản tin cảnh báo thật',
        description:
          'Hệ thống sẽ gửi trực tiếp một bản tin tóm tắt điểm yếu sản phẩm tới kênh Telegram hoặc Webhook bạn đã lưu.',
        details: [
          {
            label: 'Kênh nhận tin',
            value: channel === 'telegram' ? 'Telegram Bot' : 'HTTPS Webhook',
          },
          {
            label: 'Ngưỡng cảnh báo đang đặt',
            value: `Tiêu cực >= ${negThreshold}% (tối thiểu ${minNegReviews} đánh giá)`,
          },
        ],
        confirmLabel: 'Gửi tin kiểm tra ngay',
        cancelLabel: 'Hủy',
      });
      if (!accepted) return;
    }
    setTestingMode(dryRun ? 'dry' : 'live');
    setFeedback(null);
    try {
      const res = await triggerTestAlert(activeSessionId ?? '', dryRun);
      setPreviewResult(res);
      setFeedback({
        tone: res.status === 'failed' ? 'error' : res.status === 'sent' ? 'success' : 'info',
        text: res.detail,
      });
      if (res.status === 'failed') toast.error('Gửi thử thất bại', res.detail);
      else if (res.status === 'sent') toast.success('Đã gửi bản tin cảnh báo thật!', res.detail);
      else toast.info('Đã tạo bản tin mô phỏng', res.detail);
      await loadConfig();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Lỗi khi chạy thử bản tin cảnh báo.';
      setFeedback({
        tone: 'error',
        text: msg,
      });
      toast.error('Không thể chạy thử cảnh báo', msg);
    } finally {
      setTestingMode(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* Shop alert settings */}
      <section className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
        <div className="flex items-start gap-3">
          <span className="rounded-lg bg-emerald-50 p-2.5 text-emerald-700">
            <Database className="h-5 w-5" aria-hidden="true" />
          </span>
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              Cảnh báo đánh giá 1–2 sao
            </h2>
            <p className="mt-0.5 text-xs text-slate-600">
              Ngưỡng cảnh báo, kênh nhận tin và nhật ký chỉ áp dụng cho tài khoản shop đang đăng nhập.
            </p>
          </div>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-[11px] font-semibold text-emerald-800">
          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Theo tài khoản shop</span>
        </span>
      </section>

      {feedback && (
        <div
          className={`flex items-center gap-2 rounded-xl border px-4 py-3 text-xs font-medium ${
            feedback.tone === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : feedback.tone === 'error'
                ? 'border-red-200 bg-red-50 text-red-700'
                : 'border-blue-200 bg-blue-50 text-[var(--color-heading)]'
          }`}
        >
          {feedback.tone === 'error' ? (
            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
          ) : (
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Main Config Grid */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5 lg:col-span-7">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <BellRing className="h-4 w-4 text-[var(--color-primary)]" aria-hidden="true" />
              <h3 className="text-sm font-bold text-slate-900">Cấu hình kênh cảnh báo</h3>
            </div>
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-slate-800">
              <input
                type="checkbox"
                checked={enabled}
                onChange={(e) => setEnabled(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-[var(--color-primary)]"
              />
              <span>Bật tự động cảnh báo khi phân tích xong</span>
            </label>
          </div>

          {loading ? (
            <div className="py-8 text-center text-xs text-slate-500">
              Đang tải cấu hình…
            </div>
          ) : (
            <div className="space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="alert-channel"
                    className="mb-1 block text-xs font-semibold text-slate-700"
                  >
                    Kênh gửi thông báo
                  </label>
                  <select
                    id="alert-channel"
                    value={channel}
                    onChange={(e) => setChannel(e.target.value as 'telegram' | 'webhook')}
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-900"
                  >
                    <option value="telegram">Telegram Bot (Khuyên dùng)</option>
                    <option value="webhook">Kết nối nâng cao — Webhook HTTPS (Discord / Zalo / n8n)</option>
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label
                      htmlFor="alert-threshold"
                      className="mb-1 block text-xs font-semibold text-slate-700"
                    >
                      Ngưỡng tiêu cực (%)
                    </label>
                    <input
                      id="alert-threshold"
                      type="number"
                      min={0}
                      max={100}
                      value={negThreshold}
                      onChange={(e) => setNegThreshold(Number(e.target.value))}
                      className="font-mono-num w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="alert-min-neg"
                      className="mb-1 block text-xs font-semibold text-slate-700"
                    >
                      Tối thiểu (review)
                    </label>
                    <input
                      id="alert-min-neg"
                      type="number"
                      min={1}
                      max={500}
                      value={minNegReviews}
                      onChange={(e) => setMinNegReviews(Number(e.target.value))}
                      className="font-mono-num w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900"
                    />
                  </div>
                </div>
              </div>

              {channel === 'telegram' ? (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="tg-token"
                      className="mb-1 block text-xs font-semibold text-slate-700"
                    >
                      Telegram Bot Token {config?.has_telegram_token ? '(đã lưu bảo mật)' : ''}
                    </label>
                    <input
                      id="tg-token"
                      type="password"
                      value={tokenInput}
                      onChange={(e) => setTokenInput(e.target.value)}
                      placeholder="123456:ABC-DEF..."
                      className="font-mono-num w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="tg-chat-id"
                      className="mb-1 block text-xs font-semibold text-slate-700"
                    >
                      Telegram Chat ID
                    </label>
                    <input
                      id="tg-chat-id"
                      type="text"
                      value={chatId}
                      onChange={(e) => setChatId(e.target.value)}
                      placeholder="-100123456789 hoặc 987654321"
                      className="font-mono-num w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900"
                    />
                  </div>
                </div>
              ) : (
                <div>
                  <label
                    htmlFor="webhook-url"
                    className="mb-1 block text-xs font-semibold text-slate-700"
                  >
                    Đường dẫn Webhook nâng cao (chỉ nhận liên kết HTTPS công khai)
                  </label>
                  <input
                    id="webhook-url"
                    type="url"
                    value={webhookUrl}
                    onChange={(e) => setWebhookUrl(e.target.value)}
                    placeholder="https://discord.com/api/webhooks/..."
                    className="font-mono-num w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900"
                  />
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleSave}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[var(--color-primary)] px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-900 disabled:opacity-60"
                >
                  {saving ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Save className="h-3.5 w-3.5" />
                  )}
                  <span>Lưu cấu hình</span>
                </button>
                <button type="button" onClick={handleReset} disabled={saving || testingMode !== null}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:opacity-60">
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Xóa cấu hình
                </button>
                <button
                  type="button"
                  disabled={testingMode !== null}
                  onClick={() => handleTest(true)}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3.5 py-2 text-xs font-semibold text-[var(--color-primary)] hover:bg-blue-100 disabled:opacity-60"
                >
                  {testingMode === 'dry' ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Play className="h-3.5 w-3.5" />
                  )}
                  <span>Xem trước bản tin</span>
                </button>
                <button
                  type="button"
                  disabled={testingMode !== null}
                  onClick={() => handleTest(false)}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[var(--color-accent)] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[var(--color-accent-hover)] disabled:opacity-60"
                >
                  {testingMode === 'live' ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Send className="h-3.5 w-3.5" />
                  )}
                  <span>Gửi thử qua Bot thật</span>
                </button>
              </div>
            </div>
          )}
        </section>

        {/* Guide & Live Preview */}
        <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5 lg:col-span-5">
          <h3 className="text-sm font-bold text-slate-900">
            Hướng dẫn tạo Bot Telegram trong 2 phút
          </h3>
          <ol className="list-decimal space-y-1.5 pl-4 text-xs leading-relaxed text-slate-600">
            <li>Mở Telegram, tìm <span className="font-mono-num font-semibold text-slate-800">@BotFather</span> và gửi lệnh <span className="font-mono-num">/newbot</span> để lấy Bot Token.</li>
            <li>Nhắn 1 tin bất kỳ cho Bot mới tạo (hoặc thêm Bot vào nhóm vận hành shop).</li>
            <li>Lấy Chat ID qua <span className="font-mono-num font-semibold text-slate-800">@userinfobot</span>, dán vào form bên cạnh rồi bấm <strong>Lưu cấu hình</strong>.</li>
          </ol>

          <div className="border-t border-slate-100 pt-3">
            <p className="mb-1.5 text-xs font-semibold text-slate-700">
              Xem trước bản tin cảnh báo sẽ gửi:
            </p>
            {previewResult?.preview_message ? (
              <pre className="max-h-52 overflow-auto whitespace-pre-wrap rounded-lg border border-slate-200 bg-slate-900 p-3 font-mono text-[11px] leading-relaxed text-slate-100">
                {previewResult.preview_message}
              </pre>
            ) : (
              <div className="rounded-lg border border-dashed border-slate-200 bg-slate-50 p-4 text-center text-xs text-slate-500">
                Chọn <strong>Xem trước bản tin</strong> để kiểm tra nội dung từ báo cáo hiện tại mà chưa gửi qua kênh cảnh báo.
              </div>
            )}
          </div>
        </section>
      </div>

      {/* Alert History Table */}
      <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5">
        <h3 className="mb-3 text-sm font-bold text-slate-900">
          Nhật ký cảnh báo đã lưu ({config?.logs.length ?? 0})
        </h3>
        {!config?.logs.length ? (
          <p className="rounded-lg border border-dashed border-slate-200 bg-slate-50 py-6 text-center text-xs text-slate-500">
            Shop chưa có bản ghi cảnh báo nào.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500 uppercase">
                  <th className="px-3 py-2">Thời gian</th>
                  <th className="px-3 py-2">Sản phẩm</th>
                  <th className="px-3 py-2">Kênh</th>
                  <th className="px-3 py-2">Trạng thái</th>
                  <th className="px-3 py-2">Tóm tắt</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {config.logs.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50">
                    <td className="font-mono-num whitespace-nowrap px-3 py-2.5 text-slate-500">
                      {new Date(log.created_at).toLocaleString('vi-VN', {
                        day: '2-digit',
                        month: '2-digit',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </td>
                    <td className="max-w-[180px] truncate px-3 py-2.5 font-semibold text-slate-800">
                      {log.product_title}
                    </td>
                    <td className="px-3 py-2.5 uppercase text-slate-600">{log.channel}</td>
                    <td className="px-3 py-2.5">
                      <span
                        className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
                          LOG_STATUS_STYLE[log.status] ?? LOG_STATUS_STYLE.simulated
                        }`}
                      >
                        {LOG_STATUS_LABEL[log.status] ?? log.status}
                      </span>
                    </td>
                    <td className="max-w-[360px] truncate px-3 py-2.5 text-slate-600" title={log.summary_text}>
                      {log.summary_text.replace(/\n/g, ' | ')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
