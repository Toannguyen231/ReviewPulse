import { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  Bot,
  Check,
  Copy,
  Loader2,
  MessageSquare,
  RotateCcw,
  Send,
  Sparkles,
  X,
} from 'lucide-react';
import { sendAssistantChatApi } from '../api';
import type { AssistantActionItem, AssistantChatTurn } from '../types';
import type { NavTab } from '../utils/analytics';

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  actions?: AssistantActionItem[];
  followUps?: string[];
  isError?: boolean;
}

interface SupportChatWidgetProps {
  activeTab: NavTab;
  activeSessionId?: string;
  activeProductTitle?: string;
  onNavigateTab: (tab: NavTab) => void;
}

const STARTER_PROMPTS_NO_REPORT = [
  'Tôi mới dùng, nên bắt đầu từ đâu?',
  'Cách cài tiện ích quét Shopee / TikTok',
  'Bật cảnh báo Telegram định kỳ thế nào?',
  'Gói Pro 199k có gì hơn Miễn phí?',
];

const STARTER_PROMPTS_WITH_REPORT = [
  'Sản phẩm này cần sửa gấp 3 việc gì trước?',
  'Viết tin nhắn báo kho xử lý lỗi chính',
  'Cách cài tiện ích theo dõi định kỳ',
  'Đánh giá rủi ro nhập thêm lô hàng này',
];

export function SupportChatWidget({
  activeTab,
  activeSessionId,
  activeProductTitle,
  onNavigateTab,
}: SupportChatWidgetProps) {
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [quotaInfo, setQuotaInfo] = useState<{ remaining: number; limit: number } | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const scrollEndRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const starterPrompts = activeSessionId
    ? STARTER_PROMPTS_WITH_REPORT
    : STARTER_PROMPTS_NO_REPORT;

  useEffect(() => {
    if (open) {
      scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' });
      setTimeout(() => inputRef.current?.focus(), 60);
    }
  }, [open, messages.length, sending]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open]);

  const handleCopyReply = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId((curr) => (curr === id ? null : curr)), 1800);
    } catch {
      // Clipboard blocked
    }
  };

  const handleSend = async (rawMessage?: string) => {
    const text = (rawMessage ?? input).trim();
    if (!text || sending) return;

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      content: text,
    };

    const historyTurns: AssistantChatTurn[] = messages
      .filter((m) => !m.isError)
      .slice(-6)
      .map((m) => ({ role: m.role, content: m.content.slice(0, 400) }));

    setMessages((prev) => [...prev, userMsg]);
    if (rawMessage === undefined) setInput('');
    setSending(true);

    try {
      const res = await sendAssistantChatApi({
        message: text,
        active_tab: activeTab,
        session_id: activeSessionId,
        history: historyTurns,
      });
      setQuotaInfo({ remaining: res.remaining_today, limit: res.daily_limit });
      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          content: res.reply,
          actions: res.suggested_actions,
          followUps: res.follow_up_prompts,
        },
      ]);
    } catch (err) {
      const errText =
        err instanceof Error ? err.message : 'Không thể kết nối trợ lý lúc này. Vui lòng thử lại.';
      setMessages((prev) => [
        ...prev,
        {
          id: `e-${Date.now()}`,
          role: 'assistant',
          content: errText,
          isError: true,
        },
      ]);
    } finally {
      setSending(false);
    }
  };

  const handleReset = () => {
    setMessages([]);
    setInput('');
  };

  const handleActionClick = (tab: NavTab) => {
    onNavigateTab(tab);
    if (window.innerWidth < 640) {
      setOpen(false);
    }
  };

  return (
    <div className="rp-no-print fixed right-4 bottom-4 z-40 flex flex-col items-end sm:right-5 sm:bottom-5">
      {open && (
        <section
          aria-label="Trợ lý hỗ trợ khách hàng ReviewPulse VN"
          className="mb-3 flex h-[520px] max-h-[calc(100vh-6rem)] w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl sm:w-[392px]"
        >
          {/* Header */}
          <div className="flex items-center justify-between gap-2 bg-[var(--color-primary)] px-4 py-3 text-white">
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/15">
                <Bot className="h-4.5 w-4.5 text-white" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <p className="text-sm font-bold leading-tight">Trợ lý ReviewPulse</p>
                <p className="truncate text-[11px] text-blue-100">
                  {activeProductTitle
                    ? `Đang hỗ trợ: ${activeProductTitle}`
                    : 'Hướng dẫn dùng & tư vấn bán hàng 24/7'}
                </p>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-1">
              {messages.length > 0 && (
                <button
                  type="button"
                  onClick={handleReset}
                  title="Bắt đầu cuộc trò chuyện mới"
                  aria-label="Làm mới cuộc trò chuyện"
                  className="cursor-pointer rounded-lg p-1.5 text-blue-100 transition-colors hover:bg-white/15 hover:text-white"
                >
                  <RotateCcw className="h-4 w-4" aria-hidden="true" />
                </button>
              )}
              <button
                type="button"
                onClick={() => setOpen(false)}
                title="Thu gọn trợ lý"
                aria-label="Đóng cửa sổ trợ lý"
                className="cursor-pointer rounded-lg p-1.5 text-blue-100 transition-colors hover:bg-white/15 hover:text-white"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* Messages */}
          <div className="flex-1 space-y-3 overflow-y-auto bg-slate-50/75 p-3.5">
            {/* Initial Greeting Bubble */}
            <div className="rounded-xl border border-slate-200 bg-white p-3 text-xs leading-relaxed text-slate-700 shadow-2xs">
              <div className="mb-1 flex items-center gap-1.5 font-bold text-slate-900">
                <Sparkles className="h-3.5 w-3.5 text-[var(--color-primary)]" aria-hidden="true" />
                <span>Chào bạn, mình có thể hỗ trợ gì?</span>
              </div>
              <p>
                Hỏi mình cách dùng bất kỳ tính năng nào (cài tiện ích Shopee/TikTok, bật báo Telegram, nâng cấp VietQR)
                {activeProductTitle
                  ? ' hoặc hỏi trực tiếp cách xử lý lỗi trên sản phẩm bạn đang mở.'
                  : ' hoặc bấm 1 gợi ý nhanh bên dưới.'}
              </p>
            </div>

            {messages.length === 0 && (
              <div className="flex flex-wrap gap-1.5">
                {starterPrompts.map((q) => (
                  <button
                    key={q}
                    type="button"
                    disabled={sending}
                    onClick={() => void handleSend(q)}
                    className="cursor-pointer rounded-lg border border-blue-200 bg-white px-2.5 py-1.5 text-left text-xs font-medium text-[var(--color-primary)] transition-colors hover:border-blue-300 hover:bg-blue-50 disabled:opacity-60"
                  >
                    {q}
                  </button>
                ))}
              </div>
            )}

            {messages.map((msg, idx) => {
              const isLatestAssistant =
                msg.role === 'assistant' && idx === messages.length - 1 && !sending;
              return (
                <div
                  key={msg.id}
                  className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
                >
                  <div
                    className={`max-w-[90%] rounded-xl px-3 py-2.5 text-xs leading-relaxed whitespace-pre-line ${
                      msg.role === 'user'
                        ? 'bg-[var(--color-primary)] text-white shadow-xs'
                        : msg.isError
                          ? 'border border-red-200 bg-red-50 text-red-800'
                          : 'border border-slate-200 bg-white text-slate-800 shadow-2xs'
                    }`}
                  >
                    {msg.content}

                    {msg.role === 'assistant' && !msg.isError && (
                      <div className="mt-2 flex items-center justify-end border-t border-slate-100 pt-1.5">
                        <button
                          type="button"
                          onClick={() => void handleCopyReply(msg.id, msg.content)}
                          className="inline-flex cursor-pointer items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-800"
                        >
                          {copiedId === msg.id ? (
                            <>
                              <Check className="h-3 w-3 text-emerald-600" aria-hidden="true" />
                              <span className="text-emerald-700">Đã sao chép</span>
                            </>
                          ) : (
                            <>
                              <Copy className="h-3 w-3" aria-hidden="true" />
                              <span>Sao chép</span>
                            </>
                          )}
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Quick Navigation Actions */}
                  {msg.actions && msg.actions.length > 0 && (
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      {msg.actions.map((act) => (
                        <button
                          key={`${msg.id}-${act.tab}`}
                          type="button"
                          onClick={() => handleActionClick(act.tab)}
                          className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1 text-[11px] font-semibold text-[var(--color-primary)] transition-colors hover:bg-blue-100"
                        >
                          <span>{act.label}</span>
                          <ArrowRight className="h-3 w-3" aria-hidden="true" />
                        </button>
                      ))}
                    </div>
                  )}

                  {/* Follow-up prompt suggestions on the latest assistant message */}
                  {isLatestAssistant && msg.followUps && msg.followUps.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {msg.followUps.map((fq) => (
                        <button
                          key={`${msg.id}-fq-${fq}`}
                          type="button"
                          onClick={() => void handleSend(fq)}
                          className="cursor-pointer rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-600 transition-colors hover:border-blue-300 hover:text-[var(--color-primary)]"
                        >
                          {fq}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}

            {sending && (
              <div className="flex items-start">
                <div className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-500 shadow-2xs">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--color-primary)]" aria-hidden="true" />
                  <span>Đang trả lời...</span>
                </div>
              </div>
            )}

            <div ref={scrollEndRef} />
          </div>

          {/* Input Bar */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleSend();
            }}
            className="border-t border-slate-200 bg-white p-2.5"
          >
            <div className="flex items-center gap-2">
              <input
                ref={inputRef}
                type="text"
                value={input}
                maxLength={800}
                disabled={sending}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Nhập câu hỏi về cách dùng hoặc sản phẩm..."
                aria-label="Nhập câu hỏi cho trợ lý ReviewPulse"
                className="flex-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[var(--color-primary)] focus:bg-white focus:outline-none"
              />
              <button
                type="submit"
                disabled={sending || !input.trim()}
                aria-label="Gửi câu hỏi"
                className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg bg-[var(--color-primary)] text-white transition-colors hover:bg-blue-900 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Send className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
            <p className="mt-1.5 text-center text-[10.5px] text-slate-400">
              {quotaInfo
                ? `Còn ${quotaInfo.remaining}/${quotaInfo.limit} câu hỏi hôm nay · Không trừ lượt phân tích`
                : 'Hỏi đáp miễn phí theo gói · Không trừ lượt phân tích báo cáo'}
            </p>
          </form>
        </section>
      )}

      {/* Compact Floating Toggle Button (never occludes right-aligned metrics or save buttons) */}
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        title={open ? 'Thu gọn trợ lý hỗ trợ' : 'Trợ lý hỗ trợ ReviewPulse'}
        aria-label={open ? 'Thu gọn trợ lý hỗ trợ' : 'Mở trợ lý hỗ trợ khách hàng'}
        className="inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-full bg-[var(--color-primary)] text-white shadow-lg ring-2 ring-white/90 transition-all hover:bg-blue-900 hover:shadow-xl"
      >
        {open ? (
          <X className="h-5 w-5 shrink-0" aria-hidden="true" />
        ) : (
          <MessageSquare className="h-5 w-5 shrink-0" aria-hidden="true" />
        )}
      </button>
    </div>
  );
}
