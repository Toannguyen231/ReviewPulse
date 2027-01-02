import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  LockKeyhole,
  Mail,
  Phone,
  Send,
  ShieldCheck,
  Sparkles,
  Store,
  TrendingUp,
} from 'lucide-react';
import {
  authenticate,
  authenticateWithGoogle,
  fetchAuthProviders,
  logout,
  resetPasswordWithOtp,
  savedSession,
  sendEmailOtp,
  sessionExpired,
  sessionUpdated,
  updateSession,
  verifySession,
  type AuthProviders,
  type LoginSession,
  type Shop,
} from '../api';
import type { PlatformChoice } from '../types';
import { evaluatePasswordStrength, generateStrongPassword } from '../utils/password';
import { LandingPage } from './LandingPage';
import { PasswordStrengthMeter } from './PasswordStrengthMeter';
import { PublicReportView } from './PublicReportView';

const PLATFORM_CHOICES: PlatformChoice[] = ['Shopee', 'TikTok Shop', 'Lazada', 'Tiki', 'Đa sàn'];

const INDUSTRY_CHOICES = [
  'Thời trang & Phụ kiện',
  'Mỹ phẩm & Làm đẹp',
  'Gia dụng & Đời sống',
  'Điện tử & Phụ kiện',
  'Mẹ & Bé',
  'Thực phẩm & Đồ uống',
  'Sức khỏe & Thực phẩm chức năng',
  'Khác',
];

declare global {
  interface Window {
    google?: {
      accounts: {
        id: {
          initialize: (config: {
            client_id: string;
            callback: (response: { credential?: string }) => void;
          }) => void;
          renderButton: (
            parent: HTMLElement,
            options: {
              theme?: 'outline' | 'filled_blue' | 'filled_black';
              size?: 'large' | 'medium' | 'small';
              text?: 'signin_with' | 'signup_with' | 'continue_with';
              shape?: 'rectangular' | 'pill';
              width?: number;
              locale?: string;
            },
          ) => void;
        };
      };
    };
  }
}

interface AuthGateProps {
  children: (shop: Shop, signOut: () => void) => ReactNode;
}

type AuthMode = 'login' | 'register' | 'reset';
type GateView = 'landing' | 'auth';

function extractShareToken(pathname: string): string | null {
  const normalized = pathname.replace(/\/+$/, '');
  if (normalized === '/demo') return 'demo';
  const match = pathname.match(/^\/share\/([A-Za-z0-9_-]{8,80})\/?$/);
  return match ? match[1] : null;
}

function resolveInitialGate(): { view: GateView; mode: AuthMode } {
  const params = new URLSearchParams(window.location.search);
  const path = window.location.pathname.replace(/\/+$/, '');
  if (params.has('session')) return { view: 'auth', mode: 'login' };
  if (path === '/register') return { view: 'auth', mode: 'register' };
  if (path === '/login') return { view: 'auth', mode: 'login' };
  return { view: 'landing', mode: 'login' };
}

const PROVIDERS_CACHE_KEY = 'reviewpulse_auth_providers_v1';
const ENV_GOOGLE_CLIENT_ID = (import.meta.env.VITE_GOOGLE_CLIENT_ID ?? '').trim();

function readCachedProviders(): AuthProviders | null {
  try {
    const raw = window.localStorage.getItem(PROVIDERS_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<AuthProviders>;
    if (typeof parsed !== 'object' || parsed === null) return null;
    return {
      google_enabled: Boolean(parsed.google_enabled),
      google_client_id: String(parsed.google_client_id || ''),
      smtp_configured: Boolean(parsed.smtp_configured),
      require_signup_otp: Boolean(parsed.require_signup_otp),
      email_delivery_enabled: Boolean(parsed.email_delivery_enabled),
      email_signup_enabled: parsed.email_signup_enabled !== false,
      signup_by_invitation: Boolean(parsed.signup_by_invitation),
      registration_open: parsed.registration_open !== false,
    };
  } catch {
    return null;
  }
}

function writeCachedProviders(data: AuthProviders): void {
  try {
    window.localStorage.setItem(PROVIDERS_CACHE_KEY, JSON.stringify(data));
  } catch {
    // Ignore private mode / storage quota errors
  }
}

export function AuthGate({ children }: AuthGateProps) {
  const initialGate = resolveInitialGate();
  const [shareToken, setShareToken] = useState<string | null>(() =>
    extractShareToken(window.location.pathname),
  );
  const [session, setSession] = useState<LoginSession | null>(null);
  const [checking, setChecking] = useState(() => Boolean(savedSession()));
  const [providers, setProviders] = useState<AuthProviders | null>(() => readCachedProviders());
  const [providersLoading, setProvidersLoading] = useState(true);

  const [view, setView] = useState<GateView>(initialGate.view);
  const [mode, setMode] = useState<AuthMode>(initialGate.mode);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [primaryPlatform, setPrimaryPlatform] = useState<PlatformChoice>('Shopee');
  const [industry, setIndustry] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [agreedTerms, setAgreedTerms] = useState(true);
  const [otpCode, setOtpCode] = useState('');
  const [otpCooldown, setOtpCooldown] = useState(0);
  const [sendingOtp, setSendingOtp] = useState(false);

  const [visible, setVisible] = useState(false);
  const [pending, setPending] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [infoMessage, setInfoMessage] = useState('');

  const [googleFailed, setGoogleFailed] = useState(false);
  const [providersFailed, setProvidersFailed] = useState(false);
  const googleBtnRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let active = true;
    fetchAuthProviders()
      .then((p) => {
        if (!active) return;
        setProviders(p);
        setProvidersFailed(false);
        writeCachedProviders(p);
      })
      .catch(() => {
        if (active) setProvidersFailed(true);
      })
      .finally(() => {
        if (active) setProvidersLoading(false);
      });

    const expire = () => {
      setSession(null);
      setView('auth');
      setMode('login');
      setInfoMessage('');
      setPassword('');
      setOtpCode('');
      setVisible(false);
      setErrorMessage('Phiên đã hết hạn. Hãy đăng nhập lại để tiếp tục.');
    };
    const syncSession = () => {
      if (active) setSession(savedSession());
    };
    const handlePopState = () => {
      const token = extractShareToken(window.location.pathname);
      setShareToken(token);
      if (!token) {
        const next = resolveInitialGate();
        setView(next.view);
        setMode(next.mode);
      }
    };
    window.addEventListener(sessionExpired, expire);
    window.addEventListener(sessionUpdated, syncSession);
    window.addEventListener('popstate', handlePopState);
    const saved = savedSession();
    if (saved) {
      verifySession()
        .then((shop) => {
          if (active) setSession({ ...saved, user: shop });
        })
        .catch(() => {
          if (active) {
            updateSession(null);
            expire();
          }
        })
        .finally(() => {
          if (active) setChecking(false);
        });
    } else {
      updateSession(null);
      setChecking(false);
    }
    return () => {
      active = false;
      window.removeEventListener(sessionExpired, expire);
      window.removeEventListener(sessionUpdated, syncSession);
      window.removeEventListener('popstate', handlePopState);
    };
  }, []);

  useEffect(() => {
    if (!session) return;
    const MAX_TIMEOUT_MS = 2_147_483_647;
    let timer = 0;
    const scheduleExpiry = () => {
      const remaining = session.expires_at * 1000 - Date.now();
      if (remaining <= 0) {
        updateSession(null);
        window.dispatchEvent(new Event(sessionExpired));
        return;
      }
      timer = window.setTimeout(scheduleExpiry, Math.min(remaining, MAX_TIMEOUT_MS));
    };
    scheduleExpiry();
    return () => window.clearTimeout(timer);
  }, [session]);

  useEffect(() => {
    if (otpCooldown <= 0) return;
    const timer = window.setTimeout(() => setOtpCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => window.clearTimeout(timer);
  }, [otpCooldown]);

  // Load & render Google Identity Services button immediately when client_id is known (cached, env, or live API)
  const resolvedGoogleClientId = (
    providers?.google_client_id?.trim() ||
    (providers === null ? ENV_GOOGLE_CLIENT_ID : '')
  );

  useEffect(() => {
    if (session || checking || view !== 'auth') return;
    const clientId = resolvedGoogleClientId;
    if (!clientId || !googleBtnRef.current) return;

    let cancelled = false;

    const mountGoogleButton = () => {
      if (cancelled || !window.google?.accounts?.id || !googleBtnRef.current) return;
      window.google.accounts.id.initialize({
        client_id: clientId,
        callback: async (resp) => {
          if (cancelled || !resp.credential) return;
          setErrorMessage('');
          setInfoMessage('');
          setPending(true);
          try {
            const next = await authenticateWithGoogle(resp.credential);
            if (cancelled) return;
            setPassword('');
            setOtpCode('');
            setMode('login');
            normalizePostAuthPath();
            updateSession(next);
            setSession(next);
          } catch (err) {
            if (!cancelled) {
              setErrorMessage(
                err instanceof Error ? err.message : 'Đăng nhập Google thất bại. Vui lòng thử lại.',
              );
            }
          } finally {
            if (!cancelled) setPending(false);
          }
        },
      });
      googleBtnRef.current.innerHTML = '';
      const measured = googleBtnRef.current.clientWidth || 340;
      const btnWidth = Math.max(240, Math.min(400, measured));
      window.google.accounts.id.renderButton(googleBtnRef.current, {
        theme: 'outline',
        size: 'large',
        text: 'continue_with',
        shape: 'rectangular',
        width: btnWidth,
        locale: 'vi',
      });
    };

    const existingScript = document.getElementById('google-gsi-client') as HTMLScriptElement | null;
    if (window.google?.accounts?.id) {
      mountGoogleButton();
    } else if (existingScript) {
      existingScript.addEventListener('load', mountGoogleButton);
      return () => {
        cancelled = true;
        existingScript.removeEventListener('load', mountGoogleButton);
      };
    } else {
      const script = document.createElement('script');
      script.id = 'google-gsi-client';
      script.src = 'https://accounts.google.com/gsi/client';
      script.async = true;
      script.defer = true;
      script.onload = mountGoogleButton;
      script.onerror = () => {
        if (!cancelled) setGoogleFailed(true);
      };
      document.head.appendChild(script);
    }

    return () => {
      cancelled = true;
    };
  }, [resolvedGoogleClientId, session, checking, mode, view]);

  const normalizePostAuthPath = () => {
    const cleanPath = window.location.pathname.replace(/\/+$/, '');
    if (cleanPath === '/login' || cleanPath === '/register') {
      window.history.replaceState(null, '', `/${window.location.search}`);
    }
  };

  const openPublicDemo = () => {
    setShareToken('demo');
    if (window.location.pathname !== '/demo') {
      window.history.pushState(null, '', '/demo');
    }
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  const openAuth = (nextMode: 'login' | 'register') => {
    setShareToken(null);
    setView('auth');
    setMode(nextMode);
    setOtpCooldown(0);
    setPassword('');
    setConfirmPassword('');
    setOtpCode('');
    setErrorMessage('');
    setInfoMessage('');
    setVisible(false);
    const targetPath = nextMode === 'register' ? '/register' : '/login';
    if (window.location.pathname !== targetPath) {
      window.history.pushState(null, '', `${targetPath}${window.location.search}`);
    }
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  const openLanding = () => {
    setShareToken(null);
    setView('landing');
    setErrorMessage('');
    setInfoMessage('');
    if (window.location.pathname !== '/' || window.location.search) {
      window.history.pushState(null, '', '/');
    }
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  const switchMode = (nextMode: AuthMode) => {
    setMode(nextMode);
    setOtpCooldown(0);
    setPassword('');
    setConfirmPassword('');
    setOtpCode('');

    setErrorMessage('');
    setInfoMessage('');
    setVisible(false);
    if (nextMode === 'login' || nextMode === 'register') {
      const targetPath = nextMode === 'register' ? '/register' : '/login';
      if (window.location.pathname !== targetPath) {
        window.history.replaceState(null, '', `${targetPath}${window.location.search}`);
      }
    }
  };

  async function signOut() {
    const revoke = logout();
    updateSession(null);
    setSession(null);
    setView('auth');
    setVisible(false);
    setMode('login');
    setEmail('');
    setPassword('');
    setOtpCode('');

    setErrorMessage('');
    setInfoMessage('');
    window.history.replaceState(null, '', '/login');
    setPending(true);
    try {
      await revoke;
    } catch {
      setErrorMessage('Đã thoát trên tab này. Chưa xác nhận được việc thu hồi phiên trên máy chủ.');
    } finally {
      setPending(false);
    }
  }

  async function handleRequestOtp() {
    const trimmedEmail = email.trim();
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      setErrorMessage('Vui lòng nhập địa chỉ email hợp lệ trước khi nhận mã OTP.');
      return;
    }
    const purpose = mode === 'reset' ? 'reset' : 'register';
    setSendingOtp(true);
    setErrorMessage('');
    setInfoMessage('');

    try {
      const res = await sendEmailOtp(trimmedEmail, purpose);
      setInfoMessage(res.message);
      setOtpCooldown(45);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Không thể gửi mã OTP lúc này.',
      );
    } finally {
      setSendingOtp(false);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || sendingOtp) return;
    setErrorMessage('');
    setInfoMessage('');

    if (mode === 'register') {
      const cleanPhone = contactPhone.trim();
      if (cleanPhone && !/^[0-9+\-\s()]{8,20}$/.test(cleanPhone)) {
        setErrorMessage('Số điện thoại liên hệ không hợp lệ (chỉ gồm chữ số, 8–20 ký tự).');
        return;
      }
      if (password !== confirmPassword) {
        setErrorMessage('Mật khẩu nhập lại chưa khớp với mật khẩu đã đặt.');
        return;
      }
      if (!agreedTerms) {
        setErrorMessage('Vui lòng xác nhận đồng ý điều khoản sử dụng để tạo tài khoản.');
        return;
      }
    }

    if (mode !== 'login') {
      const check = evaluatePasswordStrength(password, email);
      if (!check.valid) {
        setErrorMessage(check.firstError || 'Mật khẩu chưa đạt chuẩn bảo mật.');
        return;
      }
    }

    setPending(true);

    try {
      if (mode === 'reset') {
        const next = await resetPasswordWithOtp(email, otpCode, password);
        normalizePostAuthPath();
        updateSession(next);
        setSession(next);
      } else if (mode === 'register') {
        const next = await authenticate('register', email, password, otpCode, {
          display_name: displayName.trim(),
          primary_platform: primaryPlatform,
          industry: industry.trim(),
          contact_phone: contactPhone.trim(),
        });
        normalizePostAuthPath();
        updateSession(next);
        setSession(next);
      } else {
        const next = await authenticate('login', email, password);
        normalizePostAuthPath();
        updateSession(next);
        setSession(next);
      }
      setPassword('');
      setConfirmPassword('');
      setOtpCode('');

      setVisible(false);
    } catch (error) {
      setErrorMessage(
        error instanceof Error && !(error instanceof TypeError)
          ? error.message
          : 'Không thể kết nối máy chủ. Vui lòng thử lại.',
      );
    } finally {
      setPending(false);
    }
  }

  if (shareToken) {
    return (
      <PublicReportView
        token={shareToken}
        isSignedIn={Boolean(session)}
        onStartFree={() => {
          if (session) {
            setShareToken(null);
            window.history.pushState(null, '', '/');
          } else {
            openAuth('register');
          }
        }}
        onGoHome={() => {
          if (session) {
            setShareToken(null);
            window.history.pushState(null, '', '/');
          } else {
            openLanding();
          }
        }}
      />
    );
  }

  if (checking) {
    return (
      <div
        role="status"
        className="flex min-h-screen flex-col items-center justify-center gap-3 bg-[var(--color-background)] p-6 text-center"
      >
        <img
          src="/logo-full.png"
          alt="ReviewPulse VN"
          className="h-9 w-auto object-contain"
        />
        <div className="inline-flex items-center gap-2 text-sm font-medium text-slate-600">
          <Loader2 className="h-4 w-4 animate-spin text-[var(--color-primary)]" aria-hidden="true" />
          <span>Đang xác thực phiên đăng nhập…</span>
        </div>
      </div>
    );
  }
  if (session) return children(session.user, signOut);

  if (view === 'landing') {
    return <LandingPage onOpenAuth={openAuth} onOpenPublicDemo={openPublicDemo} />;
  }

  const registering = mode === 'register';
  const resetting = mode === 'reset';
  const emailSignupAllowed =
    providers?.registration_open !== false && providers?.email_signup_enabled !== false;
  const googleEnabled = Boolean(
    resolvedGoogleClientId && (providers === null || providers.google_enabled),
  );
  const googlePendingInitialLoad = !googleEnabled && providers === null && providersLoading && !providersFailed;
  const otpRequiredOnSignup = Boolean(providers?.require_signup_otp);
  const passwordEval = evaluatePasswordStrength(password, email);

  const handleGeneratePassword = () => {
    const generated = generateStrongPassword(16);
    setPassword(generated);
    if (registering) setConfirmPassword(generated);
    setVisible(true);
    setErrorMessage('');
  };

  return (
    <main className="flex min-h-screen items-center bg-[var(--color-background)] px-4 py-8 lg:px-8">
      <div className="mx-auto grid w-full max-w-6xl grid-cols-1 gap-6 lg:grid-cols-12 lg:items-stretch lg:gap-8">
        {/* Left commercial SaaS showcase panel */}
        <section
          aria-label="Giới thiệu ReviewPulse VN"
          className={`hidden flex-col justify-between rounded-3xl border border-blue-100 bg-gradient-to-br from-white via-blue-50/45 to-slate-50 p-7 shadow-xs lg:flex ${
            registering ? 'lg:col-span-5' : 'lg:col-span-7'
          }`}
        >
          <div>
            <div className="flex items-center justify-between gap-3">
              <img
                src="/logo-full.png"
                alt="ReviewPulse VN"
                className="h-9 w-auto max-w-[200px] object-contain"
              />
              <button
                type="button"
                onClick={openLanding}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:border-blue-200 hover:bg-blue-50 hover:text-[var(--color-primary)]"
              >
                <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Trang giới thiệu</span>
              </button>
            </div>
            <h2
              className={`mt-6 leading-tight font-bold tracking-tight text-slate-900 ${
                registering ? 'text-2xl' : 'text-3xl'
              }`}
            >
              Tìm hàng Win từ nỗi đau đối thủ &amp; giảm hoàn hàng từ đánh giá thật
            </h2>
            <p className="mt-2.5 text-sm leading-relaxed text-slate-600">
              Dành cho chủ shop Shopee / TikTok Shop, team tìm hàng nhập và KOC/Affiliate: quét 3–5 đối thủ lấy ngay 3 góc ảnh bìa Shopee &amp; 3 hook TikTok 3 giây, đồng thời chẩn đoán lỗi 1–2 sao chính xác.
            </p>

            <div className="mt-5 overflow-hidden rounded-2xl border border-blue-100 bg-white p-2 shadow-xs">
              <img
                src="/auth-hero.jpg"
                alt="Minh họa hệ thống phân tích đánh giá và lọc bình luận ReviewPulse VN"
                className="aspect-video w-full rounded-xl object-cover"
              />
            </div>
          </div>

          <ul
            className={`mt-5 grid gap-2.5 ${
              registering ? 'grid-cols-1' : 'grid-cols-1 sm:grid-cols-3'
            }`}
          >
            <li
              className={`rounded-xl border border-slate-200/80 bg-white/90 p-3 ${
                registering ? 'flex items-start gap-3' : ''
              }`}
            >
              <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-[var(--color-primary)]" aria-hidden="true" />
              <div>
                <p className={`${registering ? '' : 'mt-2 '}text-xs font-bold text-slate-900`}>
                  Lọc bình luận nhận xu
                </p>
                <p className="mt-0.5 text-[11px] leading-relaxed text-slate-600">
                  Giữ lại nhận xét có giá trị, thống kê chính xác từng nhóm lỗi.
                </p>
              </div>
            </li>
            <li
              className={`rounded-xl border border-slate-200/80 bg-white/90 p-3 ${
                registering ? 'flex items-start gap-3' : ''
              }`}
            >
              <TrendingUp className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />
              <div>
                <p className={`${registering ? '' : 'mt-2 '}text-xs font-bold text-slate-900`}>
                  Soi gộp 3–5 đối thủ
                </p>
                <p className="mt-0.5 text-[11px] leading-relaxed text-slate-600">
                  Tìm tử huyệt ngành, xuất 3 góc ảnh bìa Shopee &amp; 3 hook TikTok 3 giây.
                </p>
              </div>
            </li>
            <li
              className={`rounded-xl border border-slate-200/80 bg-white/90 p-3 ${
                registering ? 'flex items-start gap-3' : ''
              }`}
            >
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
              <div>
                <p className={`${registering ? '' : 'mt-2 '}text-xs font-bold text-slate-900`}>
                  Kho dữ liệu riêng biệt
                </p>
                <p className="mt-0.5 text-[11px] leading-relaxed text-slate-600">
                  Mỗi shop có tài khoản, báo cáo và cảnh báo Telegram riêng tư.
                </p>
              </div>
            </li>
          </ul>
        </section>

        {/* Right elevated Auth card */}
        <div
          className={`mx-auto flex w-full flex-col ${
            registering ? 'max-w-2xl lg:col-span-7 lg:max-w-none' : 'max-w-[460px] lg:col-span-5 lg:max-w-none'
          }`}
        >
          <div className="mb-4 flex items-center justify-between lg:hidden">
            <button
              type="button"
              onClick={openLanding}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Quay lại trang giới thiệu</span>
            </button>
          </div>
          <div className="mb-6 flex flex-col items-center justify-center lg:hidden">
            <img
              src="/logo-full.png"
              alt="ReviewPulse VN"
              className="h-10 w-auto max-w-[240px] object-contain"
            />
            <p className="mt-1.5 text-center text-xs font-medium text-slate-600">
              Phân tích đánh giá &amp; soi điểm yếu đối thủ Shopee / TikTok Shop
            </p>
          </div>

          <section className="flex flex-1 flex-col justify-center rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-7">
            {/* Segmented Login / Register switcher */}
            {!resetting && (registering || emailSignupAllowed) && (
              <div
                role="tablist"
                aria-label="Chế độ tài khoản"
                className="mb-5 grid grid-cols-2 rounded-xl border border-slate-200 bg-slate-100/80 p-1"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={!registering}
                  disabled={pending || sendingOtp}
                  onClick={() => switchMode('login')}
                  className={`rounded-lg py-2 text-xs font-bold transition-all ${
                    !registering
                      ? 'bg-white text-[var(--color-primary)] shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Đăng nhập
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={registering}
                  disabled={pending || sendingOtp}
                  onClick={() => switchMode('register')}
                  className={`rounded-lg py-2 text-xs font-bold transition-all ${
                    registering
                      ? 'bg-white text-[var(--color-primary)] shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Tạo tài khoản shop
                </button>
              </div>
            )}

            <h1 className="text-2xl font-bold text-slate-900">
              {resetting
                ? 'Khôi phục mật khẩu'
                : registering
                  ? 'Khởi tạo hồ sơ gian hàng'
                  : 'Đăng nhập hệ thống'}
            </h1>
            <p className="mt-1.5 text-sm leading-5 text-slate-600">
              {new URLSearchParams(location.search).has('session')
                ? 'Dùng đúng tài khoản đã gửi đánh giá từ tiện ích trình duyệt để mở báo cáo này.'
                : resetting
                  ? 'Nhận mã xác thực 6 chữ số qua email để đặt lại mật khẩu mới.'
                  : registering
                    ? 'Thiết lập hồ sơ gian hàng để bắt đầu miễn phí 3 lượt phân tích / 7 ngày — hoặc nạp Gói Lẻ 99k/30 lượt dùng 6 tháng không thuê bao.'
                    : 'Mở kho báo cáo đánh giá, soi gộp 3–5 đối thủ và công cụ tối ưu của shop.'}
            </p>

            {providersFailed && (
              <p role="alert" className="mt-3 rounded-lg bg-amber-50 p-3 text-xs text-amber-900">
                Chưa kết nối được dịch vụ đăng nhập.{' '}
                <button type="button" className="cursor-pointer font-semibold underline" onClick={() => window.location.reload()}>Thử lại</button>
              </p>
            )}

            {providers?.registration_open === false && !resetting && (
              <p className="mt-3 rounded-lg bg-amber-50 p-3 text-xs text-amber-900">
                Hệ thống hiện tạm khóa đăng ký tài khoản mới. Các shop đã có tài khoản vẫn đăng nhập bình thường.
              </p>
            )}

            {providers?.registration_open !== false && providers?.signup_by_invitation && !resetting && (
              <p className="mt-3 rounded-lg bg-blue-50 p-3 text-xs text-blue-900">
                Đăng ký mới chỉ dành cho địa chỉ email được mời.
              </p>
            )}

            {!resetting && (googleEnabled || googlePendingInitialLoad) && (
              <div className="mt-4">
                {googlePendingInitialLoad ? (
                  <div
                    role="status"
                    className="flex h-10 w-full items-center justify-center gap-2 rounded-lg border border-slate-200 bg-slate-50 text-xs font-medium text-slate-500"
                  >
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--color-primary)]" aria-hidden="true" />
                    <span>Đang tải đăng nhập bằng Google...</span>
                  </div>
                ) : googleFailed ? (
                  <p role="alert" className="text-sm text-amber-800">
                    Không thể kết nối Google. Hãy kiểm tra mạng và tải lại trang.
                  </p>
                ) : (
                  <div className="flex min-h-[40px] w-full justify-center overflow-hidden" ref={googleBtnRef} />
                )}
                <div className="relative my-4 flex items-center justify-center">
                  <div className="absolute inset-0 flex items-center">
                    <div className="w-full border-t border-slate-200" />
                  </div>
                  <span className="relative bg-white px-3 text-xs font-medium text-slate-600">
                    hoặc dùng Email &amp; Mật khẩu
                  </span>
                </div>
              </div>
            )}

            <form onSubmit={submit} className="mt-4 space-y-3.5">
              {/* Email (+ OTP inline horizontally on desktop during signup) */}
              <div
                className={`grid grid-cols-1 gap-3.5 ${
                  registering && otpRequiredOnSignup ? 'sm:grid-cols-2' : ''
                }`}
              >
                <div>
                  <label htmlFor="shop-email" className="text-xs font-semibold text-slate-800 sm:text-sm">
                    Email của shop {registering && <span className="text-red-600">*</span>}
                  </label>
                  <div className="relative mt-1.5">
                    <Mail
                      className="absolute top-3 left-3 h-4 w-4 text-slate-500"
                      aria-hidden="true"
                    />
                    <input
                      type="email"
                      id="shop-email"
                      name="email"
                      required
                      value={email}
                      disabled={pending || sendingOtp}
                      onChange={(e) => {
                        setEmail(e.target.value);
                        setOtpCode('');
                        setInfoMessage('');
                      }}
                      placeholder="shop.cua.ban@gmail.com"
                      autoComplete="username"
                      maxLength={254}
                      className="w-full rounded-lg border border-slate-300 py-2.5 pr-3 pl-10 text-sm placeholder:text-slate-400"
                    />
                  </div>
                </div>

                {/* OTP Verification block (Register or Reset Password) */}
                {((registering && otpRequiredOnSignup) || resetting) && (
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <label htmlFor="shop-otp" className="text-xs font-semibold text-slate-800 sm:text-sm">
                        Mã xác thực (6 số)
                      </label>
                      <button
                        type="button"
                        disabled={pending || sendingOtp || otpCooldown > 0}
                        onClick={handleRequestOtp}
                        className="inline-flex cursor-pointer items-center gap-1 text-xs font-semibold text-[var(--color-primary)] hover:underline disabled:cursor-not-allowed disabled:text-slate-500 disabled:no-underline"
                      >
                        {sendingOtp ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                        ) : (
                          <Send className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                        <span>
                          {otpCooldown > 0
                            ? `Gửi lại (${otpCooldown}s)`
                            : 'Gửi mã OTP'}
                        </span>
                      </button>
                    </div>

                    <div className="relative mt-1.5">
                      <KeyRound
                        className="absolute top-3 left-3 h-4 w-4 text-slate-500"
                        aria-hidden="true"
                      />
                      <input
                        id="shop-otp"
                        type="text"
                        inputMode="numeric"
                        pattern="\d{6}"
                        maxLength={6}
                        required={resetting || otpRequiredOnSignup}
                        value={otpCode}
                        onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                        placeholder="Nhập 6 chữ số"
                        autoComplete="one-time-code"
                        className="font-mono-num w-full rounded-lg border border-slate-300 py-2.5 pr-3 pl-10 text-sm tracking-widest placeholder:text-slate-400"
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Password (+ Confirm Password side-by-side horizontally during signup) */}
              <div className={`grid grid-cols-1 gap-3.5 ${registering ? 'sm:grid-cols-2' : ''}`}>
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <label htmlFor="shop-password" className="text-xs font-semibold text-slate-800 sm:text-sm">
                      {resetting ? 'Mật khẩu mới' : 'Mật khẩu'} {registering && <span className="text-red-600">*</span>}
                    </label>
                    {mode === 'login' && providers?.email_delivery_enabled && (
                      <button
                        type="button"
                        disabled={pending || sendingOtp}
                        onClick={() => switchMode('reset')}
                        className="cursor-pointer text-xs font-semibold text-[var(--color-primary)] hover:underline"
                      >
                        Quên mật khẩu?
                      </button>
                    )}
                  </div>
                  <div className="relative mt-1.5">
                    <LockKeyhole
                      className="absolute top-3 left-3 h-4 w-4 text-slate-500"
                      aria-hidden="true"
                    />
                    <input
                      key={mode}
                      id="shop-password"
                      type={visible ? 'text' : 'password'}
                      name="password"
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder={mode === 'login' ? 'Nhập mật khẩu của bạn' : 'Tối thiểu 12 ký tự'}
                      autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                      minLength={mode === 'login' ? 1 : 12}
                      maxLength={128}
                      aria-describedby={mode !== 'login' ? 'password-hint' : undefined}
                      className="w-full rounded-lg border border-slate-300 px-10 py-2.5 text-sm placeholder:text-slate-400"
                    />
                    <button
                      type="button"
                      onClick={() => setVisible(!visible)}
                      className="absolute inset-y-0 right-0 grid w-10 cursor-pointer place-items-center rounded-lg text-slate-500 hover:text-blue-800"
                      aria-label={visible ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                    >
                      {visible ? <EyeOff size={17} aria-hidden="true" /> : <Eye size={17} aria-hidden="true" />}
                    </button>
                  </div>
                </div>

                {registering && (
                  <div>
                    <label htmlFor="shop-password-confirm" className="text-xs font-semibold text-slate-800 sm:text-sm">
                      Nhập lại mật khẩu <span className="text-red-600">*</span>
                    </label>
                    <div className="relative mt-1.5">
                      <LockKeyhole
                        className="absolute top-3 left-3 h-4 w-4 text-slate-500"
                        aria-hidden="true"
                      />
                      <input
                        id="shop-password-confirm"
                        type={visible ? 'text' : 'password'}
                        required
                        disabled={pending || sendingOtp}
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder="Nhập lại mật khẩu"
                        autoComplete="new-password"
                        minLength={12}
                        maxLength={128}
                        className="w-full rounded-lg border border-slate-300 py-2.5 pr-3 pl-10 text-sm placeholder:text-slate-400"
                      />
                    </div>
                    {confirmPassword.length > 0 && (
                      <p
                        className={`mt-1 text-[11px] font-medium ${
                          confirmPassword === password ? 'text-emerald-700' : 'text-red-700'
                        }`}
                      >
                        {confirmPassword === password ? 'Mật khẩu khớp' : 'Chưa khớp mật khẩu'}
                      </p>
                    )}
                  </div>
                )}
              </div>

              {mode !== 'login' && (
                <PasswordStrengthMeter
                  evaluation={passwordEval}
                  passwordLength={password.length}
                  onGenerate={handleGeneratePassword}
                  disabled={pending || sendingOtp}
                />
              )}

              {registering && (
                <details className="rp-disclosure group rounded-xl border border-slate-200/80 bg-slate-50/70 px-3.5 py-2.5">
                  <summary className="flex cursor-pointer items-center justify-between gap-2 text-xs font-semibold text-slate-700">
                    <span>Thông tin gian hàng (tùy chọn — có thể cập nhật sau)</span>
                    <span className="text-[11px] font-medium text-[var(--color-primary)] group-open:hidden">
                      Mở rộng
                    </span>
                    <span className="hidden text-[11px] font-medium text-slate-500 group-open:inline">
                      Thu gọn
                    </span>
                  </summary>
                  <div className="mt-3 grid grid-cols-1 gap-3 border-t border-slate-200/70 pt-3 sm:grid-cols-2">
                    <div>
                      <label htmlFor="shop-display-name" className="text-xs font-semibold text-slate-800">
                        Tên gian hàng / Họ và tên
                      </label>
                      <div className="relative mt-1">
                        <Store
                          className="absolute top-2.5 left-3 h-4 w-4 text-slate-500"
                          aria-hidden="true"
                        />
                        <input
                          id="shop-display-name"
                          type="text"
                          maxLength={80}
                          disabled={pending || sendingOtp}
                          value={displayName}
                          onChange={(e) => setDisplayName(e.target.value)}
                          placeholder="Thời Trang An Nhiên"
                          autoComplete="organization"
                          className="w-full rounded-lg border border-slate-300 bg-white py-2 pr-3 pl-9 text-sm placeholder:text-slate-400"
                        />
                      </div>
                    </div>

                    <div>
                      <label htmlFor="shop-phone" className="text-xs font-semibold text-slate-800">
                        Số điện thoại / Zalo
                      </label>
                      <div className="relative mt-1">
                        <Phone
                          className="absolute top-2.5 left-3 h-4 w-4 text-slate-500"
                          aria-hidden="true"
                        />
                        <input
                          id="shop-phone"
                          type="tel"
                          maxLength={20}
                          disabled={pending || sendingOtp}
                          value={contactPhone}
                          onChange={(e) => setContactPhone(e.target.value)}
                          placeholder="0901 234 567"
                          autoComplete="tel"
                          className="font-mono-num w-full rounded-lg border border-slate-300 bg-white py-2 pr-3 pl-9 text-sm placeholder:text-slate-400"
                        />
                      </div>
                    </div>

                    <div>
                      <label htmlFor="shop-platform" className="text-xs font-semibold text-slate-800">
                        Sàn bán hàng chính
                      </label>
                      <select
                        id="shop-platform"
                        disabled={pending || sendingOtp}
                        value={primaryPlatform}
                        onChange={(e) => setPrimaryPlatform(e.target.value as PlatformChoice)}
                        className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm text-slate-900"
                      >
                        {PLATFORM_CHOICES.map((p) => (
                          <option key={p} value={p}>
                            {p}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label htmlFor="shop-industry" className="text-xs font-semibold text-slate-800">
                        Ngành hàng chủ lực
                      </label>
                      <div className="relative mt-1">
                        <Building2
                          className="pointer-events-none absolute top-2.5 left-2.5 h-4 w-4 text-slate-400"
                          aria-hidden="true"
                        />
                        <select
                          id="shop-industry"
                          disabled={pending || sendingOtp}
                          value={industry}
                          onChange={(e) => setIndustry(e.target.value)}
                          className="w-full rounded-lg border border-slate-300 bg-white py-2 pr-2.5 pl-8 text-sm text-slate-900"
                        >
                          <option value="">Chọn ngành hàng (tùy chọn)</option>
                          {INDUSTRY_CHOICES.map((cat) => (
                            <option key={cat} value={cat}>
                              {cat}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  </div>
                </details>
              )}

              {registering && (
                <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2.5 text-xs leading-relaxed text-slate-600">
                  <input
                    type="checkbox"
                    checked={agreedTerms}
                    onChange={(e) => setAgreedTerms(e.target.checked)}
                    className="mt-0.5 h-4 w-4 shrink-0 rounded border-slate-300 text-[var(--color-primary)]"
                  />
                  <span>
                    Tôi xác nhận khởi tạo không gian phân tích dữ liệu hợp lệ cho gian hàng và đồng ý bảo mật thông tin đăng nhập.
                  </span>
                </label>
              )}

              {infoMessage && (
                <p
                  role="status"
                  className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs leading-relaxed text-emerald-900"
                >
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />
                  <span>{infoMessage}</span>
                </p>
              )}

              {errorMessage && (
                <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">
                  {errorMessage}
                </p>
              )}

              <button
                type="submit"
                disabled={pending || sendingOtp}
                className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-lg bg-[var(--color-primary)] px-4 py-3 text-sm font-semibold text-white transition-colors hover:bg-blue-900 disabled:opacity-60"
              >
                <span>
                  {resetting
                    ? 'Đặt lại mật khẩu & Đăng nhập'
                    : registering
                      ? 'Đăng ký tài khoản'
                      : 'Đăng nhập'}
                </span>
                {pending ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : <ArrowRight size={16} aria-hidden="true" />}
              </button>
            </form>

            {!resetting && (registering || emailSignupAllowed) && (
              <div className="mt-5 border-t border-slate-100 pt-4 text-center text-xs text-slate-600">
                {registering ? (
                  <>
                    Đã có tài khoản?{' '}
                    <button
                      type="button"
                      disabled={pending || sendingOtp}
                      onClick={() => switchMode('login')}
                      className="cursor-pointer font-semibold text-[var(--color-primary)] hover:underline"
                    >
                      Đăng nhập ngay
                    </button>
                  </>
                ) : (
                  <>
                    Chưa có tài khoản shop?{' '}
                    <button
                      type="button"
                      disabled={pending || sendingOtp}
                      onClick={() => switchMode('register')}
                      className="cursor-pointer font-semibold text-[var(--color-primary)] hover:underline"
                    >
                      Tạo tài khoản miễn phí
                    </button>
                  </>
                )}
              </div>
            )}

            {resetting && (
              <div className="mt-5 border-t border-slate-100 pt-4 text-center text-sm text-slate-600">
                <button
                  type="button"
                  disabled={pending || sendingOtp}
                  onClick={() => switchMode('login')}
                  className="inline-flex cursor-pointer items-center gap-1.5 font-semibold text-[var(--color-primary)] hover:underline"
                >
                  <ArrowLeft size={15} aria-hidden="true" />
                  <span>Quay lại màn hình Đăng nhập</span>
                </button>
              </div>
            )}
          </section>
        </div>
      </div>
    </main>
  );
}
