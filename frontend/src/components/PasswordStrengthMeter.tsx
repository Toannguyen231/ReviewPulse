import { Check, Wand2, X } from 'lucide-react';
import type { PasswordEvaluation } from '../utils/password';

interface PasswordStrengthMeterProps {
  evaluation: PasswordEvaluation;
  passwordLength: number;
  onGenerate?: () => void;
  disabled?: boolean;
}

const BAR_ACTIVE_COLOR: Record<PasswordEvaluation['tone'], string> = {
  slate: 'bg-slate-200',
  red: 'bg-red-500',
  amber: 'bg-amber-500',
  blue: 'bg-blue-600',
  emerald: 'bg-emerald-600',
};

const LABEL_COLOR: Record<PasswordEvaluation['tone'], string> = {
  slate: 'text-slate-500',
  red: 'text-red-700',
  amber: 'text-amber-700',
  blue: 'text-blue-700',
  emerald: 'text-emerald-700',
};

export function PasswordStrengthMeter({
  evaluation,
  passwordLength,
  onGenerate,
  disabled = false,
}: PasswordStrengthMeterProps) {
  const items = [
    { key: 'length', ok: evaluation.checks.length, label: '12+ ký tự' },
    { key: 'case', ok: evaluation.checks.upperAndLower, label: 'Chữ HOA & thường' },
    { key: 'digit', ok: evaluation.checks.digit, label: 'Chữ số (0–9)' },
    { key: 'special', ok: evaluation.checks.special, label: 'Ký tự đặc biệt (!@#$)' },
  ];

  return (
    <div
      id="password-hint"
      className="rounded-xl border border-slate-200 bg-slate-50/80 p-3 text-xs"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="font-semibold text-slate-700">Độ mạnh:</span>
          <span className={`font-bold ${LABEL_COLOR[evaluation.tone]}`}>
            {evaluation.label}
          </span>
          <span className="font-mono-num text-[11px] text-slate-400">
            ({passwordLength}/12+)
          </span>
        </div>

        {onGenerate && (
          <button
            type="button"
            disabled={disabled}
            onClick={onGenerate}
            className="inline-flex items-center gap-1 rounded-md border border-blue-200 bg-white px-2 py-0.5 text-[11px] font-semibold text-[var(--color-primary)] transition-colors hover:bg-blue-50 disabled:opacity-50"
          >
            <Wand2 className="h-3 w-3" aria-hidden="true" />
            <span>Tạo mật khẩu mạnh</span>
          </button>
        )}
      </div>

      {/* 4-segment progress bar */}
      <div className="mt-2 grid grid-cols-4 gap-1.5" aria-hidden="true">
        {[1, 2, 3, 4].map((step) => (
          <span
            key={step}
            className={`h-1.5 rounded-full transition-colors duration-200 ${
              evaluation.score >= step ? BAR_ACTIVE_COLOR[evaluation.tone] : 'bg-slate-200'
            }`}
          />
        ))}
      </div>

      {/* 2x2 compact criteria checklist */}
      <ul className="mt-2.5 grid grid-cols-2 gap-x-3 gap-y-1 text-[11px]">
        {items.map((item) => (
          <li
            key={item.key}
            className={`flex items-center gap-1.5 ${
              item.ok ? 'font-medium text-emerald-700' : 'text-slate-500'
            }`}
          >
            {item.ok ? (
              <Check className="h-3.5 w-3.5 shrink-0 text-emerald-600" aria-hidden="true" />
            ) : (
              <X className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
            )}
            <span>{item.label}</span>
          </li>
        ))}
      </ul>

      {passwordLength > 0 && (!evaluation.checks.noWeakPattern || !evaluation.checks.noEmailMatch) && (
        <p className="mt-2 rounded-md bg-red-50 px-2 py-1 text-[11px] font-medium text-red-700">
          {!evaluation.checks.noEmailMatch
            ? 'Không nên chứa tên email đăng nhập trong mật khẩu.'
            : 'Tránh chuỗi dễ đoán (123456, qwerty, password) hoặc lặp 4 ký tự liên tiếp.'}
        </p>
      )}
    </div>
  );
}
