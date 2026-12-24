import { useEffect, useRef, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Chrome,
  Copy,
  Download,
  ExternalLink,
  KeyRound,
  Layers,
  Loader2,
  ShieldCheck,
} from 'lucide-react';
import { createExtensionPairCode } from '../api';
import { useUiFeedback } from './UiFeedback';

const EDGE_STORE_URL = (import.meta.env.VITE_EDGE_STORE_URL ?? '').trim();

export function ExtensionGuideView() {
  const { toast } = useUiFeedback();
  const [pairCode, setPairCode] = useState<string | null>(null);
  const [generating, setGenerating] = useState(false);
  const [copied, setCopied] = useState(false);
  const [pairError, setPairError] = useState<string | null>(null);
  const autoPairedRef = useRef(false);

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

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('pair') === '1' && !autoPairedRef.current) {
      autoPairedRef.current = true;
      window.history.replaceState(null, '', window.location.pathname);
      void handleGenerateCode();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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
      title: 'Chọn cách cài theo trình duyệt',
      desc: EDGE_STORE_URL
        ? 'Nếu dùng Microsoft Edge: bấm nút "Cài từ Edge Add-ons" (1 click). Nếu dùng Chrome / Cốc Cốc: bấm "Tải gói tiện ích (.zip)" rồi giải nén thành thư mục.'
        : 'Bấm "Tải gói tiện ích (.zip)" ở góc phải rồi giải nén ra một thư mục trên máy tính (hỗ trợ cả Microsoft Edge, Chrome và Cốc Cốc).',
    },
    {
      step: '02',
      title: 'Nạp tiện ích (khi cài bằng file .zip)',
      desc: 'Mở edge://extensions (trên Edge) hoặc chrome://extensions (trên Chrome / Cốc Cốc) → bật "Chế độ dành cho nhà phát triển" → bấm "Tải tiện ích đã giải nén" và chọn thư mục vừa giải nén.',
    },
    {
      step: '03',
      title: 'Kết nối tài khoản shop (1 lần)',
      desc: 'Bấm "Tạo mã kết nối" ở khung xanh bên dưới → mở biểu tượng ReviewPulse VN trên thanh công cụ trình duyệt → dán mã 8 ký tự vào là xong.',
    },
    {
      step: '04',
      title: 'Mở Shopee & gom đánh giá 1–5 sao',
      desc: 'Mở sản phẩm bất kỳ, kéo xuống mục Đánh giá → bấm "Mở Thanh Gom Đánh Giá". Lướt qua tab 1 Sao, 2 Sao, 3 Sao để gom đủ điểm yếu rồi bấm "Phân tích ngay".',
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
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-bold text-slate-900">
                  Tiện ích trình duyệt ReviewPulse VN (v2.4.1)
                </h2>
                <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                  Edge · Chrome · Cốc Cốc
                </span>
              </div>
              <p className="mt-1 max-w-2xl text-xs text-slate-600 sm:text-sm">
                Tự động gom đánh giá <strong>kèm ảnh 1–2 sao</strong> trên Shopee / TikTok Shop và <strong>ghim 3–5 sản phẩm để theo dõi định kỳ</strong>, bắn Telegram ngay khi có đánh giá 1–2 sao mới hoặc từ khóa cháy nhà (không tốn lượt AI).
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {EDGE_STORE_URL && (
              <a
                href={EDGE_STORE_URL}
                target="_blank"
                rel="noreferrer"
                className="inline-flex shrink-0 cursor-pointer items-center gap-2 rounded-lg bg-[var(--color-primary)] px-4 py-2.5 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-blue-900 sm:text-sm"
              >
                <ExternalLink className="h-4 w-4" aria-hidden="true" />
                <span>Cài từ Edge Add-ons</span>
              </a>
            )}
            <a
              href="/reviewpulse-extension.zip"
              download="reviewpulse-extension.zip"
              className={`inline-flex shrink-0 cursor-pointer items-center gap-2 rounded-lg px-4 py-2.5 text-xs font-semibold shadow-xs transition-colors sm:text-sm ${
                EDGE_STORE_URL
                  ? 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                  : 'bg-[var(--color-primary)] text-white hover:bg-blue-900'
              }`}
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              <span>Tải gói tiện ích (.zip) cho Chrome / Edge</span>
            </a>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
          <div className="rounded-xl border border-blue-200 bg-blue-50/50 p-3.5 text-xs leading-relaxed text-slate-700">
            <p className="font-bold text-[var(--color-heading)]">Dành cho trình duyệt Microsoft Edge</p>
            <ul className="mt-1.5 list-disc space-y-1 pl-4">
              <li>
                <strong>Cách nhanh nhất:</strong>{' '}
                {EDGE_STORE_URL
                  ? 'Bấm nút "Cài từ Edge Add-ons" ở góc trên → bấm "Nhận (Get)" là xong.'
                  : 'Cài trực tiếp từ cửa hàng Microsoft Edge Add-ons (đang cập nhật link), hoặc tải file .zip ở góc trên.'}
              </li>
              <li>
                <strong>Nếu cài bằng file .zip:</strong> Giải nén → mở{' '}
                <span className="font-mono-num font-semibold">edge://extensions</span> → bật{' '}
                <strong>Chế độ nhà phát triển</strong> (cột bên trái) → bấm{' '}
                <strong>Tải phần mở rộng đã giải nén</strong> và chọn thư mục vừa giải nén.
              </li>
            </ul>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 text-xs leading-relaxed text-slate-700">
            <p className="font-bold text-slate-900">Dành cho Google Chrome / Cốc Cốc / Brave</p>
            <ul className="mt-1.5 list-disc space-y-1 pl-4">
              <li>
                Bấm nút <strong>Tải gói tiện ích (.zip)</strong> ở góc trên và giải nén ra một thư mục trên máy tính.
              </li>
              <li>
                Mở <span className="font-mono-num font-semibold">chrome://extensions</span> → bật{' '}
                <strong>Chế độ dành cho nhà phát triển</strong> (góc trên bên phải) → bấm{' '}
                <strong>Tải tiện ích đã giải nén</strong> và chọn thư mục vừa giải nén.
              </li>
            </ul>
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
                Mã đăng nhập nhanh cho Tiện ích trình duyệt (hỗ trợ tài khoản Google)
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
            <h3 className="text-sm font-bold text-slate-900">Tính năng thu thập đánh giá</h3>
          </div>
          <ul className="space-y-2 text-xs text-slate-600">
            <li className="flex items-start gap-2">
              <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
              <span>Thanh gom nổi góc màn hình tự nhận đánh giá mới khi bạn chuyển qua tab 1–2–3 sao hoặc sang trang tiếp theo.</span>
            </li>
            <li className="flex items-start gap-2">
              <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
              <span>Hiển thị bộ đếm trực tiếp theo từng nhóm sao (1–2 sao / 3 sao / 4–5 sao) và nhắc ngay nếu bạn quên gom sao thấp.</span>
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
              <span>Không thu thập mật khẩu hay thông tin riêng tư của tài khoản Shopee / TikTok Shop của bạn.</span>
            </li>
          </ul>
        </div>
      </section>
    </div>
  );
}
