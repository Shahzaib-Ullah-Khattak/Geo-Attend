import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  KeyRound,
  Lock,
  MailCheck,
  QrCode,
  ShieldCheck,
  UserPlus,
} from 'lucide-react';
import type {
  AdminAccount,
  AuthStatusResponse,
  Language,
  StudentAccount,
  TeacherAccount,
  UserRole,
} from '../types/attendance';
import type { TranslationDict } from '../i18n/translations';
import { parseJsonSafe } from '../utils/http';

interface LoginPageProps {
  t: TranslationDict;
  lang: Language;
  onChangeLang: (lang: Language) => void;
  hasPendingQr: boolean;
  onAuthenticated: (
    role: UserRole,
    token: string,
    account: AdminAccount | TeacherAccount | StudentAccount
  ) => void;
}

interface PendingOtpChallenge {
  purpose: 'activate' | 'admin_setup';
  challengeId: string;
  email: string;
}

export function LoginPage({
  t,
  lang,
  onChangeLang,
  hasPendingQr,
  onAuthenticated,
}: LoginPageProps) {
  const [authStatus, setAuthStatus] = useState<AuthStatusResponse | null>(null);
  // Always open on the single unified Sign-In portal
  const [mode, setMode] = useState<'signin' | 'activate' | 'admin_setup'>('signin');

  // Sign-In state
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');

  // Create Account (Activate pre-registered Teacher/Student) state
  const [actEmail, setActEmail] = useState('');
  const [actCmsId, setActCmsId] = useState('');
  const [actUsername, setActUsername] = useState('');
  const [actPassword, setActPassword] = useState('');

  // First Admin Setup state
  const [adminName, setAdminName] = useState('');
  const [adminEmail, setAdminEmail] = useState('');
  const [adminPasskey, setAdminPasskey] = useState('');

  // OTP Verification Step state
  const [otpChallenge, setOtpChallenge] = useState<PendingOtpChallenge | null>(null);
  const [otpInput, setOtpInput] = useState('');

  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    fetch('/api/auth/status', {
      credentials: 'same-origin',
      headers: { Accept: 'application/json' },
    })
      .then(async (res) => {
        const { data, errorText } = await parseJsonSafe<AuthStatusResponse>(res);
        if (errorText || !res.ok || !data) {
          throw new Error(errorText || 'Status check failed');
        }
        return data;
      })
      .then((data: AuthStatusResponse) => {
        setAuthStatus(data);
      })
      .catch(() =>
        setAuthStatus({ hasActiveAdmin: false, envConfigured: false, serverMailConfigured: false })
      );
  }, []);

  const switchMode = (next: 'signin' | 'activate' | 'admin_setup') => {
    setMode(next);
    setOtpChallenge(null);
    setOtpInput('');
    setError(null);
  };

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ identifier: identifier.trim(), password }),
      });
      const { data, errorText } = await parseJsonSafe<{
        role: UserRole;
        token: string;
        account: AdminAccount | TeacherAccount | StudentAccount;
        error?: string;
      }>(res);
      if (errorText) {
        setError(errorText);
        return;
      }
      if (!res.ok || !data) {
        setError(data?.error || 'Sign-in failed.');
        return;
      }
      onAuthenticated(data.role, data.token, data.account);
    } catch {
      setError('Could not reach server. Please check your connection and try again.');
    } finally {
      setLoading(false);
    }
  };

  const sendActivateOtpRequest = async () => {
    setError(null);
    const emailTrimmed = actEmail.trim().toLowerCase();
    if (!emailTrimmed.endsWith('@iba-suk.edu.pk')) {
      setError('Email must end with @iba-suk.edu.pk.');
      return;
    }
    if (actCmsId.trim() && !/^\d{3}-\d{2}-\d{4}$/.test(actCmsId.trim())) {
      setError('CMS ID must follow 3-2-4 format (e.g. 023-24-0324).');
      return;
    }

    setLoading(true);
    try {
      const res = await fetch('/api/auth/activate/request-otp', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          email: emailTrimmed,
          cmsId: actCmsId.trim(),
          username: actUsername.trim(),
          password: actPassword,
        }),
      });
      const { data, errorText } = await parseJsonSafe<{
        challengeId?: string;
        email?: string;
        error?: string;
      }>(res);
      if (errorText) {
        setError(errorText);
        return;
      }
      if (!res.ok || !data?.challengeId) {
        setError(data?.error || 'Could not send verification OTP email.');
        return;
      }
      setOtpInput('');
      setOtpChallenge({
        purpose: 'activate',
        challengeId: data.challengeId,
        email: data.email || emailTrimmed,
      });
    } catch {
      setError('Could not reach server while sending verification OTP.');
    } finally {
      setLoading(false);
    }
  };

  const sendAdminClaimOtpRequest = async () => {
    setError(null);
    const emailTrimmed = adminEmail.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(emailTrimmed)) {
      setError('Please enter a valid email address.');
      return;
    }

    setLoading(true);
    try {
      const res = await fetch('/api/auth/admin/claim/request-otp', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          name: adminName.trim(),
          email: emailTrimmed,
          passkey: adminPasskey,
        }),
      });
      const { data, errorText } = await parseJsonSafe<{
        challengeId?: string;
        email?: string;
        error?: string;
      }>(res);
      if (errorText) {
        setError(errorText);
        return;
      }
      if (!res.ok || !data?.challengeId) {
        setError(data?.error || 'Could not send admin verification OTP email.');
        return;
      }
      setOtpInput('');
      setOtpChallenge({
        purpose: 'admin_setup',
        challengeId: data.challengeId,
        email: data.email || emailTrimmed,
      });
    } catch {
      setError('Could not reach server while sending admin OTP.');
    } finally {
      setLoading(false);
    }
  };

  const handleRequestActivateOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    await sendActivateOtpRequest();
  };

  const handleRequestAdminOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    await sendAdminClaimOtpRequest();
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!otpChallenge) return;
    setError(null);

    const code = otpInput.trim();
    if (!/^\d{6}$/.test(code)) {
      setError('Please enter the 6-digit OTP code from your email.');
      return;
    }

    setLoading(true);
    const endpoint =
      otpChallenge.purpose === 'admin_setup'
        ? '/api/auth/admin/claim/verify-otp'
        : '/api/auth/activate/verify-otp';

    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          challengeId: otpChallenge.challengeId,
          otp: code,
        }),
      });
      const { data, errorText } = await parseJsonSafe<{
        role: UserRole;
        token: string;
        account?: AdminAccount | TeacherAccount | StudentAccount;
        admin?: AdminAccount;
        error?: string;
      }>(res);
      if (errorText) {
        setError(errorText);
        return;
      }
      const account = data?.account || data?.admin;
      if (!res.ok || !data?.token || !account) {
        setError(data?.error || 'OTP verification failed.');
        return;
      }
      onAuthenticated(data.role, data.token, account);
    } catch {
      setError('Could not reach server while verifying OTP.');
    } finally {
      setLoading(false);
    }
  };

  const showAdminSetupTab = authStatus !== null && !authStatus.hasActiveAdmin;

  return (
    <div
      dir={lang === 'ur' ? 'rtl' : 'ltr'}
      className="min-h-screen bg-slate-50 text-slate-900 flex flex-col justify-between"
    >
      <header className="bg-white border-b border-slate-200">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          <span className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
            {t.brand}
          </span>
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg shrink-0">
            <button
              type="button"
              onClick={() => onChangeLang('en')}
              className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                lang === 'en'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              English
            </button>
            <button
              type="button"
              onClick={() => onChangeLang('ur')}
              className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                lang === 'ur'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              اردو
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-4 sm:px-6 py-10">
        <div className="max-w-5xl w-full grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-6 space-y-5">
            <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 text-balance">
              {t.heroTitle}
            </h1>
            <p className="text-sm sm:text-base text-slate-600 leading-relaxed">
              {t.heroSubtitle}
            </p>
            <div className="pt-2 border-t border-slate-200 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-slate-500">
              <span>
                {t.strictRadiusLabel}:{' '}
                <strong className="font-mono tabular-nums text-slate-800">
                  {t.strictRadiusValue}
                </strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                {t.verificationLabel}:{' '}
                <strong className="font-mono text-slate-800">
                  {t.verificationValue}
                </strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                {t.validationLabel}:{' '}
                <strong className="font-mono text-slate-800">
                  {t.validationValue}
                </strong>
              </span>
            </div>

            {hasPendingQr && (
              <div className="p-3.5 rounded-lg border border-emerald-200 bg-emerald-50 text-xs text-emerald-900 flex items-center gap-2.5">
                <QrCode className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>{t.pendingQrNotice}</span>
              </div>
            )}
          </div>

          <div className="lg:col-span-6">
            <div className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8 space-y-6">
              <div>
                <h2 className="text-xl font-bold text-slate-900">
                  {mode === 'signin'
                    ? t.loginPageTitle
                    : mode === 'activate'
                      ? t.createAccountTitle
                      : t.adminSetupTitle}
                </h2>
                <p className="text-xs text-slate-500 mt-1">
                  {mode === 'signin'
                    ? t.loginPageSubtitle
                    : mode === 'activate'
                      ? t.createAccountSubtitle
                      : t.adminSetupSubtitle}
                </p>
              </div>

              {/* Single Login Portal + Registration Tabs */}
              <div className="flex flex-wrap gap-1 p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => switchMode('signin')}
                  className={`flex-1 min-w-fit h-9 px-3 text-xs font-semibold rounded-md transition-colors inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer ${
                    mode === 'signin'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Lock className="w-3.5 h-3.5 shrink-0" />
                  <span>{t.loginTabSignIn}</span>
                </button>
                <button
                  type="button"
                  onClick={() => switchMode('activate')}
                  className={`flex-1 min-w-fit h-9 px-3 text-xs font-semibold rounded-md transition-colors inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer ${
                    mode === 'activate'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <UserPlus className="w-3.5 h-3.5 shrink-0" />
                  <span>{t.loginTabCreateAccount}</span>
                </button>
                {showAdminSetupTab && (
                  <button
                    type="button"
                    onClick={() => switchMode('admin_setup')}
                    className={`flex-1 min-w-fit h-9 px-3 text-xs font-semibold rounded-md transition-colors inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer ${
                      mode === 'admin_setup'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                    <span>{t.loginTabAdminSetup}</span>
                  </button>
                )}
              </div>

              {/* Mode 1: Unified Single Sign-In Portal */}
              {mode === 'signin' && (
                <form onSubmit={handleSignIn} className="space-y-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1.5">
                      {t.identifierLabel}
                    </label>
                    <input
                      type="text"
                      required
                      value={identifier}
                      onChange={(e) => setIdentifier(e.target.value)}
                      placeholder={t.identifierPlaceholder}
                      dir="ltr"
                      className="w-full h-11 px-3 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1.5">
                      {t.passwordLabel}
                    </label>
                    <input
                      type="password"
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••"
                      className="w-full h-11 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
                    />
                  </div>

                  {error && (
                    <p className="text-xs text-red-600" role="alert">
                      {error}
                    </p>
                  )}

                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full h-11 px-5 text-sm font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer disabled:opacity-60"
                  >
                    <Lock className="w-4 h-4 shrink-0" />
                    <span>{t.signInBtn}</span>
                  </button>
                </form>
              )}

              {/* Step 2: OTP Verification Screen (NO OTP shown on screen; user reads from real email inbox) */}
              {mode !== 'signin' && otpChallenge && otpChallenge.purpose === mode && (
                <form onSubmit={handleVerifyOtp} className="space-y-4">
                  <div className="p-3.5 rounded-lg border border-emerald-200 bg-emerald-50/70 space-y-1.5 text-xs">
                    <div className="flex items-center gap-2 font-semibold text-emerald-900">
                      <MailCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                      <span>
                        {t.otpSentNotice}{' '}
                        <span className="font-mono" dir="ltr">
                          {otpChallenge.email}
                        </span>
                      </span>
                    </div>
                    <p className="text-emerald-800 ps-6">{t.otpCheckInboxHint}</p>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1.5">
                      {t.otpCodeLabel}
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      pattern="\d{6}"
                      maxLength={6}
                      required
                      value={otpInput}
                      onChange={(e) => setOtpInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      placeholder={t.otpCodePlaceholder}
                      dir="ltr"
                      className="w-full h-12 px-3 text-center text-lg font-mono tracking-[0.4em] bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
                    />
                  </div>

                  {error && (
                    <p className="text-xs text-red-600" role="alert">
                      {error}
                    </p>
                  )}

                  <button
                    type="submit"
                    disabled={loading || otpInput.length !== 6}
                    className="w-full h-11 px-5 text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer disabled:opacity-50"
                  >
                    <KeyRound className="w-4 h-4 shrink-0" />
                    <span>{loading ? t.verifyingOtpBtn : t.verifyOtpBtn}</span>
                  </button>

                  <div className="flex items-center justify-between gap-2 pt-1 text-xs">
                    <button
                      type="button"
                      onClick={() => {
                        setOtpChallenge(null);
                        setOtpInput('');
                        setError(null);
                      }}
                      className="inline-flex items-center gap-1 text-slate-600 hover:text-slate-900 font-medium cursor-pointer"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" />
                      <span>{t.editDetailsBtn}</span>
                    </button>
                    <button
                      type="button"
                      disabled={loading}
                      onClick={() =>
                        otpChallenge.purpose === 'admin_setup'
                          ? sendAdminClaimOtpRequest()
                          : sendActivateOtpRequest()
                      }
                      className="text-emerald-700 hover:underline font-semibold cursor-pointer disabled:opacity-50"
                    >
                      {t.resendOtpBtn}
                    </button>
                  </div>
                </form>
              )}

              {/* Mode 2: Create Account (Step 1) */}
              {mode === 'activate' && (!otpChallenge || otpChallenge.purpose !== 'activate') && (
                <form onSubmit={handleRequestActivateOtp} className="space-y-4">
                  {showAdminSetupTab && (
                    <div className="p-3.5 rounded-lg border border-amber-200 bg-amber-50 space-y-2 text-xs text-amber-900">
                      <p>{t.noAdminYetNotice}</p>
                      <button
                        type="button"
                        onClick={() => switchMode('admin_setup')}
                        className="font-semibold underline hover:text-amber-950 cursor-pointer"
                      >
                        {t.goToAdminSetupBtn}
                      </button>
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1.5">
                      {t.officialEmailLabel}
                    </label>
                    <input
                      type="email"
                      required
                      value={actEmail}
                      onChange={(e) => setActEmail(e.target.value)}
                      placeholder={t.officialEmailPlaceholder}
                      dir="ltr"
                      className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-600"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1.5">
                      {t.cmsIdLabel}
                    </label>
                    <input
                      type="text"
                      value={actCmsId}
                      onChange={(e) => setActCmsId(e.target.value)}
                      placeholder={t.cmsIdPlaceholder}
                      dir="ltr"
                      className="w-full h-10 px-3 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-600"
                    />
                    <p className="text-[11px] text-slate-500 mt-1">{t.activateCmsHint}</p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1.5">
                        {t.chooseUsernameLabel}
                      </label>
                      <input
                        type="text"
                        required
                        minLength={3}
                        maxLength={40}
                        value={actUsername}
                        onChange={(e) => setActUsername(e.target.value)}
                        placeholder="ayesha.cs"
                        dir="ltr"
                        className="w-full h-10 px-3 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-600"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1.5">
                        {t.choosePasswordLabel}
                      </label>
                      <input
                        type="password"
                        required
                        minLength={4}
                        maxLength={80}
                        value={actPassword}
                        onChange={(e) => setActPassword(e.target.value)}
                        placeholder="••••••"
                        className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-600"
                      />
                    </div>
                  </div>

                  {error && (
                    <p className="text-xs text-red-600" role="alert">
                      {error}
                    </p>
                  )}

                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full h-11 px-5 text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer disabled:opacity-50"
                  >
                    <UserPlus className="w-4 h-4 shrink-0" />
                    <span>{loading ? t.sendingOtpBtn : t.sendOtpBtn}</span>
                  </button>
                </form>
              )}

              {/* Mode 3: First Admin Creation (Step 1) */}
              {mode === 'admin_setup' &&
                showAdminSetupTab &&
                (!otpChallenge || otpChallenge.purpose !== 'admin_setup') && (
                  <form onSubmit={handleRequestAdminOtp} className="space-y-4">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1.5">
                        {t.adminNameLabel}
                      </label>
                      <input
                        type="text"
                        required
                        minLength={2}
                        maxLength={80}
                        value={adminName}
                        onChange={(e) => setAdminName(e.target.value)}
                        placeholder="Dr. Muhammad Ali"
                        className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-600"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1.5">
                        {t.adminEmailLabel}
                      </label>
                      <input
                        type="email"
                        required
                        value={adminEmail}
                        onChange={(e) => setAdminEmail(e.target.value)}
                        placeholder="you@gmail.com or admin@iba-suk.edu.pk"
                        dir="ltr"
                        className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-600"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1.5">
                        {t.adminPasskeyLabel}
                      </label>
                      <input
                        type="password"
                        required
                        minLength={6}
                        maxLength={100}
                        value={adminPasskey}
                        onChange={(e) => setAdminPasskey(e.target.value)}
                        placeholder={t.adminPasscodePlaceholder}
                        className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-600"
                      />
                    </div>

                    {error && (
                      <p className="text-xs text-red-600" role="alert">
                        {error}
                      </p>
                    )}

                    <button
                      type="submit"
                      disabled={loading}
                      className="w-full h-11 px-5 text-sm font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer disabled:opacity-50"
                    >
                      <ShieldCheck className="w-4 h-4 shrink-0" />
                      <span>{loading ? t.sendingOtpBtn : t.adminClaimBtn}</span>
                    </button>
                  </form>
                )}
            </div>
          </div>
        </div>
      </main>

      <footer className="border-t border-slate-200 bg-white py-4 px-4 sm:px-6 text-xs text-slate-500">
        <div className="max-w-6xl mx-auto flex flex-wrap items-center justify-between gap-2">
          <span>GeoAttend · @iba-suk.edu.pk · 50m Geofenced QR Attendance</span>
          <span className="font-mono tabular-nums">WGS84 · Haversine 50.0 m</span>
        </div>
      </footer>
    </div>
  );
}
