export interface PasswordEvaluation {
  valid: boolean;
  score: 0 | 1 | 2 | 3 | 4;
  label: string;
  tone: 'slate' | 'red' | 'amber' | 'blue' | 'emerald';
  checks: {
    length: boolean;
    upperAndLower: boolean;
    digit: boolean;
    special: boolean;
    noWeakPattern: boolean;
    noEmailMatch: boolean;
  };
  firstError: string;
}

const WEAK_FRAGMENTS = [
  '123456',
  '654321',
  'qwerty',
  'asdfgh',
  'zxcvbn',
  'password',
  'matkhau',
  'reviewpulse',
  'admin123',
  'iloveyou',
];

export function evaluatePasswordStrength(password: string, email = ''): PasswordEvaluation {
  const trimmedMatch = password.length > 0 && password === password.trim();
  const length = password.length >= 12 && password.length <= 128 && trimmedMatch;
  const hasUpper = /[A-Z]/.test(password);
  const hasLower = /[a-z]/.test(password);
  const upperAndLower = hasUpper && hasLower;
  const digit = /\d/.test(password);
  const special = /[^A-Za-z0-9\s]/.test(password);

  const lowered = password.toLowerCase();
  const hasRepeats = /(.)\1{3,}/.test(lowered);
  const hasCommon = WEAK_FRAGMENTS.some((frag) => lowered.includes(frag));
  const noWeakPattern = !hasRepeats && !hasCommon;

  const localPart = (email.split('@')[0] ?? '').trim().toLowerCase().replace(/[^a-z0-9]/g, '');
  const cleanedPw = lowered.replace(/[^a-z0-9]/g, '');
  const noEmailMatch = localPart.length < 4 || !cleanedPw.includes(localPart);

  const checks = {
    length,
    upperAndLower,
    digit,
    special,
    noWeakPattern,
    noEmailMatch,
  };

  let firstError = '';
  if (!length) {
    firstError = 'Mật khẩu cần từ 12 đến 128 ký tự và không có khoảng trắng ở đầu/cuối.';
  } else if (!upperAndLower || !digit || !special) {
    firstError = 'Cần đủ chữ HOA, chữ thường, chữ số và ký tự đặc biệt (!@#$%).';
  } else if (!noWeakPattern) {
    firstError = 'Tránh 4 ký tự lặp liên tiếp hoặc chuỗi phổ biến (123456, password, qwerty...).';
  } else if (!noEmailMatch) {
    firstError = 'Mật khẩu không được chứa tên email đăng nhập của bạn.';
  }

  const valid =
    length && upperAndLower && digit && special && noWeakPattern && noEmailMatch;

  if (!password) {
    return { valid: false, score: 0, label: 'Chưa nhập', tone: 'slate', checks, firstError };
  }

  let rawPoints = 0;
  if (length) rawPoints += 1;
  if (upperAndLower) rawPoints += 1;
  if (digit) rawPoints += 1;
  if (special) rawPoints += 1;

  if (!noWeakPattern || !noEmailMatch) {
    return {
      valid: false,
      score: Math.min(2, Math.max(1, rawPoints - 1)) as 1 | 2,
      label: 'Yếu (dễ đoán)',
      tone: 'red',
      checks,
      firstError,
    };
  }

  if (valid && password.length >= 14) {
    return { valid: true, score: 4, label: 'Rất mạnh', tone: 'emerald', checks, firstError: '' };
  }
  if (valid) {
    return { valid: true, score: 4, label: 'Mạnh', tone: 'emerald', checks, firstError: '' };
  }
  if (rawPoints >= 3) {
    return { valid: false, score: 3, label: 'Khá — thiếu tiêu chí', tone: 'blue', checks, firstError };
  }
  if (rawPoints === 2) {
    return { valid: false, score: 2, label: 'Trung bình', tone: 'amber', checks, firstError };
  }
  return { valid: false, score: 1, label: 'Yếu', tone: 'red', checks, firstError };
}

export function generateStrongPassword(length = 16): string {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghijkmnopqrstuvwxyz';
  const digits = '23456789';
  const specials = '!@#$%&*?+-';
  const all = upper + lower + digits + specials;

  const pick = (charset: string) => {
    const buf = new Uint32Array(1);
    crypto.getRandomValues(buf);
    return charset[buf[0] % charset.length];
  };

  const chars = [pick(upper), pick(lower), pick(digits), pick(specials)];
  while (chars.length < length) {
    chars.push(pick(all));
  }

  // Fisher-Yates shuffle using Web Crypto
  for (let i = chars.length - 1; i > 0; i -= 1) {
    const buf = new Uint32Array(1);
    crypto.getRandomValues(buf);
    const j = buf[0] % (i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join('');
}
