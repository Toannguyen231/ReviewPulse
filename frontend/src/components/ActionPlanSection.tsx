import { useState } from 'react';
import { AlertOctagon, Check, Copy, Download, FileCode2, Lightbulb, Send, ThumbsUp } from 'lucide-react';
import { downloadCsvReport, downloadMarkdownReport } from '../api';
import type { AnalysisResult } from '../types';
import { buildZaloActionSummary } from '../utils/analytics';
import { useUiFeedback } from './UiFeedback';

interface ActionPlanSectionProps {
  result: AnalysisResult;
}

export function ActionPlanSection({ result }: ActionPlanSectionProps) {
  const { toast } = useUiFeedback();
  const [zaloCopied, setZaloCopied] = useState(false);
  const [copiedRecIdx, setCopiedRecIdx] = useState<number | null>(null);
  const { action_report: report, praise_points: praisePoints, pain_points: painPoints } = result;

  const handleCopyFix = async (idx: number, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedRecIdx(idx);
      toast.success('Đã sao chép gợi ý câu chữ');
      setTimeout(() => setCopiedRecIdx((prev) => (prev === idx ? null : prev)), 1800);
    } catch {
      toast.warning('Không thể tự động sao chép', 'Trình duyệt chặn quyền clipboard, hãy thử lại.');
    }
  };

  const handleCopyZalo = async () => {
    const summary = buildZaloActionSummary(result);
    try {
      await navigator.clipboard.writeText(summary);
      setZaloCopied(true);
      toast.success(
        'Đã sao chép bản giao việc gửi Zalo!',
        'Chia sẵn 3 phần: Kho/Xưởng — CSKH — Mô tả/Ảnh, dán thẳng vào nhóm Zalo là dùng ngay.',
      );
      setTimeout(() => setZaloCopied(false), 2000);
    } catch {
      toast.warning('Không thể tự động sao chép', 'Trình duyệt chặn quyền clipboard, hãy thử lại.');
    }
  };

  return (
    <section
      aria-label="Điểm yếu đối thủ và đề xuất hành động"
      className="rounded-xl border border-[var(--color-border)] bg-white p-4 shadow-sm sm:p-5"
    >
      <div className="mb-4 flex flex-col gap-3 border-b border-[var(--color-muted)] pb-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-base font-semibold text-[var(--color-heading)] sm:text-lg">
            Điểm Yếu Đối Thủ &amp; Đề Xuất Hành Động
          </h2>
          <p className="mt-0.5 text-xs text-[var(--color-text-muted)] sm:text-sm">
            Tổng hợp trực tiếp từ số liệu thống kê thực tế và câu chữ nguyên văn của khách hàng.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handleCopyZalo()}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[var(--color-primary)] px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition-colors duration-150 hover:bg-blue-900"
          >
            {zaloCopied ? (
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <Send className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>{zaloCopied ? 'Đã sao chép gửi Zalo' : 'Copy tóm tắt gửi Zalo'}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              downloadCsvReport(result);
              toast.success('Đã xuất báo cáo CSV', 'Tệp mở trực tiếp bằng Excel hiển thị chuẩn tiếng Việt.');
            }}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium text-slate-600 transition-colors duration-150 hover:bg-slate-50 hover:text-slate-900"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Xuất CSV</span>
          </button>
          <button
            type="button"
            onClick={() => {
              downloadMarkdownReport(result);
              toast.success('Đã xuất báo cáo Markdown (.md)');
            }}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium text-slate-600 transition-colors duration-150 hover:bg-slate-50 hover:text-slate-900"
          >
            <FileCode2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Xuất .md</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {/* Column 1: Top Weaknesses */}
        <div className="flex flex-col rounded-2xl border border-slate-200/90 border-t-2 border-t-red-500 bg-white p-5 shadow-2xs">
          <h3 className="mb-3 flex items-center gap-2 text-sm font-bold text-slate-900">
            <AlertOctagon className="h-4 w-4 shrink-0 text-[var(--color-destructive)]" aria-hidden="true" />
            <span>Khách đang chê gì nhất</span>
          </h3>
          <ul className="divide-y divide-slate-100 text-sm text-[var(--color-body)]">
            {report.top_weaknesses_summary.map((item, idx) => (
              <li
                key={idx}
                className="py-2.5 leading-relaxed first:pt-0 last:pb-0"
              >
                {item}
              </li>
            ))}
          </ul>
          {painPoints[0]?.quotes?.[0] && (
            <div className="mt-4 rounded-r-lg border-l-2 border-[var(--color-destructive)] bg-slate-50 px-3 py-2 text-xs text-[var(--color-text-muted)] italic">
              &ldquo;{painPoints[0].quotes[0]}&rdquo;
            </div>
          )}
        </div>

        {/* Column 2: Top Strengths */}
        <div className="flex flex-col rounded-2xl border border-slate-200/90 border-t-2 border-t-emerald-600 bg-white p-5 shadow-2xs">
          <h3 className="mb-3 flex items-center gap-2 text-sm font-bold text-slate-900">
            <ThumbsUp className="h-4 w-4 shrink-0 text-[var(--color-positive)]" aria-hidden="true" />
            <span>Khách khen / Mua vì lý do gì</span>
          </h3>
          <ul className="divide-y divide-slate-100 text-sm text-[var(--color-body)]">
            {report.top_strengths_summary.map((item, idx) => (
              <li
                key={idx}
                className="py-2.5 leading-relaxed first:pt-0 last:pb-0"
              >
                {item}
              </li>
            ))}
          </ul>
          {praisePoints[0]?.quotes?.[0] && (
            <div className="mt-4 rounded-r-lg border-l-2 border-[var(--color-positive)] bg-slate-50 px-3 py-2 text-xs text-[var(--color-text-muted)] italic">
              &ldquo;{praisePoints[0].quotes[0]}&rdquo;
            </div>
          )}
        </div>

        {/* Column 3: Concrete Actionable Recommendations */}
        <div className="flex flex-col rounded-2xl border border-slate-200/90 border-t-2 border-t-[var(--color-primary)] bg-white p-5 shadow-2xs">
          <h3 className="mb-3 flex items-center gap-2 text-sm font-bold text-slate-900">
            <Lightbulb className="h-4 w-4 shrink-0 text-[var(--color-accent)]" aria-hidden="true" />
            <span>Đề xuất sửa sản phẩm &amp; mô tả chốt đơn</span>
          </h3>
          <div className="space-y-3">
            {report.recommendations.map((rec, idx) => (
              <div
                key={idx}
                className="rounded-xl border border-slate-100 bg-slate-50/70 p-3.5"
              >
                <div className="mb-1.5 flex flex-wrap items-center gap-1.5">
                  <span
                    className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                      rec.priority === 'Cao'
                        ? 'bg-red-100 text-red-800'
                        : 'bg-amber-100 text-amber-900'
                    }`}
                  >
                    Ưu tiên {rec.priority}
                  </span>
                  <span className="text-[11px] font-medium text-[var(--color-text-muted)]">
                    {rec.area}
                  </span>
                </div>
                <p className="text-sm font-semibold text-slate-900">{rec.title}</p>
                <p className="mt-1 text-xs leading-relaxed text-slate-600">
                  {rec.concrete_action}
                </p>
                <div className="mt-2.5 rounded-r-lg border-l-2 border-amber-500 bg-white px-2.5 py-2 text-xs text-slate-800">
                  <div className="mb-1 flex items-center justify-between gap-2">
                    <span className="text-[10px] font-bold tracking-wider text-amber-800 uppercase">
                      Gợi ý mô tả / CSKH
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleCopyFix(idx, rec.copywriting_fix)}
                      className="inline-flex cursor-pointer items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-semibold text-slate-600 hover:bg-slate-100"
                    >
                      {copiedRecIdx === idx ? (
                        <Check className="h-3 w-3 text-emerald-700" aria-hidden="true" />
                      ) : (
                        <Copy className="h-3 w-3" aria-hidden="true" />
                      )}
                      <span>{copiedRecIdx === idx ? 'Đã chép' : 'Copy'}</span>
                    </button>
                  </div>
                  <p className="leading-relaxed">{rec.copywriting_fix}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
