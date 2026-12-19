import { useState } from 'react';
import {
  Check,
  CheckCircle2,
  Chrome,
  Copy,
  KeyRound,
  Layers,
  Loader2,
  ShieldCheck,
} from 'lucide-react';
import { createExtensionPairCode } from '../api';
import { useUiFeedback } from './UiFeedback';

export function ExtensionGuideView() {
  const { toast } = useUiFeedback();
  const [pairCode, setPairCode] = useState<string | null>(null);
  const [generating, setGenerating] = useState(false);
  const [copied, setCopied] = useState(false);
  const [pairError, setPairError] = useState<string | null>(null);

  const handleGenerateCode = async () => {
    setGenerating(true);
    setPairError(null);
    setCopied(false);
    try {
      const res = await createExtensionPairCode();
      setPairCode(res.code);
      toast.success('Đã tạo mã kết nối 1 lần', `Mã ${res.code} có hiệu lực trong 3 phút.`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Không thể tạo mã kết nối Extension.';
      setPairError(msg);
      toast.error('Không thể tạo mã kết nối', msg);
    } finally {
      setGenerating(false);
    }
  };

  const handleCopyCode = async () => {
    if (!pairCode) return;
    try {
      await navigator.clipboard.writeText(pairCode);
      setCopied(true);
      toast.success('Đã sao chép mã kết nối Extension', pairCode);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      toast.warning('Không thể tự động sao chép', pairCode);
    }
  };

  const steps = [
    {
      step: '01',
      title: 'Cài đặt Extension trên Chrome / Edge',
      desc: 'Mở chrome://extensions → bật Developer mode → bấm Load unpacked → chọn thư mục chrome-extension trong dự án reviewpulse-vn.',
    },
    {
      step: '02',
      title: 'Kết nối Backend & Đăng nhập nhanh',
      desc: 'Mở Popup → đăng nhập bằng Email/Mật khẩu HOẶC dán Mã kết nối nhanh 8 ký tự tạo ở khung bên dưới (tiện cho tài khoản đăng nhập bằng Google).',
    },
    {
      step: '03',
      title: 'Mở trang sản phẩm Shopee & bật Thanh gom nổi',
      desc: 'Kéo xuống mục Đánh giá sản phẩm, bấm icon ReviewPulse VN → chọn "Bật Thanh Hút Tự Động" để tự động gom review khi bạn bấm qua tab 1 Sao, 2 Sao, 3 Sao.',
    },
    {
      step: '04',
      title: 'Gom nhiều trang an toàn & gửi 1-click về Dashboard',
      desc: 'Dùng nút "Tự lật & Phân tích" (3–10 trang) hoặc tự bấm chuyển trang thủ công, sau đó gửi thẳng 30–80 review về Dashboard này.',
    },
  ];

  return (
    <div className="space-y-5">
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-[var(--color-primary)]">
              <Chrome className="h-6 w-6" aria-hidden="true" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base font-bold text-slate-900">
                  ReviewPulse VN Chrome Extension (v1.1)
                </h2>
                <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                  Manifest V3
                </span>
              </div>
              <p className="mt-1 max-w-2xl text-xs text-slate-600 sm:text-sm">
                Giúp chủ shop không cần ngồi copy tay file CSV/Excel — đọc trực tiếp đánh giá đang hiển thị trên Shopee / TikTok Shop và gửi về hệ thống phân tích trong 1 lần bấm.
              </p>
            </div>
          </div>
        </div>

        <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
          {steps.map((item) => (
            <div
              key={item.step}
              className="rounded-xl border border-slate-200 bg-slate-50/70 p-4"
            >
              <span className="font-mono-num inline-flex h-7 w-7 items-center justify-center rounded-lg bg-blue-100 text-xs font-bold text-[var(--color-primary)]">
                {item.step}
              </span>
              <h3 className="mt-3 text-sm font-bold text-slate-900">{item.title}</h3>
              <p className="mt-1 text-xs leading-relaxed text-slate-600">{item.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Quick 1-Time Pairing Code for Google / Passwordless Extension Login */}
      <section className="rounded-xl border border-blue-200 bg-blue-50/50 p-5 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <span className="rounded-lg bg-blue-100 p-2.5 text-[var(--color-primary)]">
              <KeyRound className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Mã đăng nhập nhanh cho Chrome Extension (hỗ trợ tài khoản Google)
              </h3>
              <p className="mt-0.5 max-w-2xl text-xs text-slate-600">
                Nếu bạn đăng nhập Dashboard bằng nút Google (không dùng mật khẩu), hãy bấm tạo mã dùng 1 lần dưới đây (hiệu lực 3 phút) rồi dán vào mục <strong>Mã kết nối nhanh</strong> trong Popup tiện ích.
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={generating}
            onClick={handleGenerateCode}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[var(--color-primary)] px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-900 disabled:opacity-60 sm:text-sm"
          >
            {generating ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <KeyRound className="h-4 w-4" aria-hidden="true" />
            )}
            <span>Tạo mã kết nối (3 phút)</span>
          </button>
        </div>

        {pairCode && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-blue-200 bg-white px-4 py-3">
            <div>
              <span className="text-xs font-medium text-slate-500">Mã kết nối 1 lần của bạn:</span>
              <p className="font-mono-num mt-0.5 text-lg font-extrabold tracking-widest text-[var(--color-primary)]">
                {pairCode}
              </p>
            </div>
            <button
              type="button"
              onClick={handleCopyCode}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-blue-50 hover:text-[var(--color-primary)]"
            >
              {copied ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-600" />
                  <span className="text-emerald-700">Đã sao chép</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  <span>Sao chép mã</span>
                </>
              )}
            </button>
          </div>
        )}

        {pairError && (
          <p className="mt-3 text-xs font-medium text-red-700">{pairError}</p>
        )}
      </section>

      <section className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="mb-2 flex items-center gap-2 text-[var(--color-primary)]">
            <Layers className="h-4 w-4" aria-hidden="true" />
            <h3 className="text-sm font-bold text-slate-900">Tính năng đã tích hợp sẵn ở v1.1</h3>
          </div>
          <ul className="space-y-2 text-xs text-slate-600">
            <li className="flex items-start gap-2">
              <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
              <span>Thanh gom nổi (Shadow DOM) tự bắt review mới khi chuyển tab 1-2-3 sao hoặc chuyển trang.</span>
            </li>
            <li className="flex items-start gap-2">
              <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
              <span>Hiển thị bộ đếm thời gian thực theo từng nhóm sao (1-2 sao / 3 sao / 4-5 sao).</span>
            </li>
            <li className="flex items-start gap-2">
              <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
              <span>Bộ lọc &quot;nhận xu&quot; thông minh: giữ lại đánh giá dài có giá trị, chỉ loại câu cày xu rỗng.</span>
            </li>
          </ul>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="mb-2 flex items-center gap-2 text-emerald-700">
            <ShieldCheck className="h-4 w-4" aria-hidden="true" />
            <h3 className="text-sm font-bold text-slate-900">Nguyên tắc an toàn tài khoản</h3>
          </div>
          <ul className="space-y-2 text-xs text-slate-600">
            <li className="flex items-start gap-2">
              <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
              <span>Chỉ đọc nội dung đánh giá đang hiển thị công khai trên tab trình duyệt bạn đang mở.</span>
            </li>
            <li className="flex items-start gap-2">
              <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
              <span>Tự động dừng ngay nếu phát hiện trang yêu cầu đăng nhập hoặc xác minh bảo mật.</span>
            </li>
            <li className="flex items-start gap-2">
              <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
              <span>Không thu thập cookie, mật khẩu hay gửi dữ liệu ra máy chủ bên thứ ba ngoài API của bạn.</span>
            </li>
          </ul>
        </div>
      </section>
    </div>
  );
}
