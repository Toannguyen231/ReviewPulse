import { useState } from 'react';
import { AlertOctagon, Check, Download, FileCode2, Lightbulb, Send, ThumbsUp } from 'lucide-react';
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
  const { action_report: report, praise_points: praisePoints, pain_points: painPoints } = result;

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
        <div className="flex flex-col rounded-xl border border-red-200 bg-red-50/40 p-4">
          <h3 className="mb-3 flex items-center gap-2 text-sm font-bold text-red-900">
            <AlertOctagon className="h-4.5 w-4.5 shrink-0 text-[var(--color-destructive)]" aria-hidden="true" />
            <span>Khách đang chê gì nhất</span>
          </h3>
          <ul className="space-y-2.5 text-sm text-[var(--color-body)]">
            {report.top_weaknesses_summary.map((item, idx) => (
              <li
                key={idx}
                className="rounded-lg border border-red-100 bg-white px-3 py-2.5 leading-relaxed shadow-2xs"
              >
                {item}
              </li>
            ))}
          </ul>
          {painPoints[0]?.quotes?.[0] && (
            <div className="mt-3 rounded-lg border-l-2 border-[var(--color-destructive)] bg-white/80 px-3 py-2 text-xs text-[var(--color-text-muted)] italic">
              Trích dẫn tiêu biểu: &ldquo;{painPoints[0].quotes[0]}&rdquo;
            </div>
          )}
        </div>

        {/* Column 2: Top Strengths */}
        <div className="flex flex-col rounded-xl border border-green-200 bg-green-50/40 p-4">
          <h3 className="mb-3 flex items-center gap-2 text-sm font-bold text-green-900">
            <ThumbsUp className="h-4.5 w-4.5 shrink-0 text-[var(--color-positive)]" aria-hidden="true" />
            <span>Khách khen / Mua vì lý do gì</span>
          </h3>
          <ul className="space-y-2.5 text-sm text-[var(--color-body)]">
            {report.top_strengths_summary.map((item, idx) => (
              <li
                key={idx}
                className="rounded-lg border border-green-100 bg-white px-3 py-2.5 leading-relaxed shadow-2xs"
              >
                {item}
              </li>
            ))}
          </ul>
          {praisePoints[0]?.quotes?.[0] && (
            <div className="mt-3 rounded-lg border-l-2 border-[var(--color-positive)] bg-white/80 px-3 py-2 text-xs text-[var(--color-text-muted)] italic">
              Trích dẫn tiêu biểu: &ldquo;{praisePoints[0].quotes[0]}&rdquo;
            </div>
          )}
        </div>

        {/* Column 3: Concrete Actionable Recommendations */}
        <div className="flex flex-col rounded-xl border border-blue-200 bg-blue-50/40 p-4">
          <h3 className="mb-3 flex items-center gap-2 text-sm font-bold text-[var(--color-heading)]">
            <Lightbulb className="h-4.5 w-4.5 shrink-0 text-[var(--color-accent)]" aria-hidden="true" />
            <span>Đề xuất sửa sản phẩm &amp; mô tả chốt đơn</span>
          </h3>
          <div className="space-y-3">
            {report.recommendations.map((rec, idx) => (
              <div
                key={idx}
                className="rounded-lg border border-[var(--color-border)] bg-white p-3 shadow-2xs"
              >
                <div className="mb-1.5 flex flex-wrap items-center gap-1.5">
                  <span
                    className={`rounded px-1.5 py-0.5 text-[11px] font-semibold ${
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
                <p className="text-sm font-semibold text-[var(--color-heading)]">{rec.title}</p>
                <p className="mt-1 text-xs leading-relaxed text-[var(--color-body)]">
                  {rec.concrete_action}
                </p>
                <div className="mt-2 rounded-md border border-amber-200 bg-amber-50/70 px-2.5 py-1.5 text-xs text-amber-950">
                  <span className="font-semibold">Gợi ý mô tả / CSKH:</span> {rec.copywriting_fix}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
