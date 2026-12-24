import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { message } from 'antd';
import { QRCodeSVG } from 'qrcode.react';
import { Mail, Lock, Eye, EyeOff, ChevronRight, ArrowLeft, KeyRound, Copy, Download, Info, X, CheckCircle2, CircleHelp } from 'lucide-react';
import gnLogoMark from '../../assets/gn-logo-mark.png';
import LoginSideArt from '../../components/auth/LoginSideArt.jsx';
import LoginNetworkBg from '../../components/auth/LoginNetworkBg.jsx';
import { api } from '../../services/api.js';
import { mfaErrorKind, NOTICES } from '../../services/session.js';
import OtpInput from '../../components/auth/OtpInput.jsx';
import { AuthenticatorArt, EmailCodeArt, ShieldArt } from '../../components/auth/Art.jsx';
import { MethodTile } from '../../components/auth/MfaBrandIcons.jsx';
import { useSecondsUntil } from '../../hooks/useSecondsUntil.js';
import { codeDeadline, formatClock, sendsLeftText, sendsUsedUp } from '../../utils/otpTimer.js';

// The support form is a page of the landing site.
const LANDING_URL = import.meta.env.VITE_LANDING_URL || (import.meta.env.DEV ? 'http://localhost:5173' : 'https://getnera.in');

const YEAR = new Date().getFullYear();
const cn = (...parts) => parts.filter(Boolean).join(' ');

// Seconds until another email code may be requested.
const useCountdown = () => {
  const [left, setLeft] = useState(0);
  useEffect(() => {
    if (left <= 0) return undefined;
    const t = setTimeout(() => setLeft((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [left]);
  return [left, setLeft];
};

// Three white dots that hop one after another, like a chat typing indicator.
const Spinner = () => (
  <span role="status" aria-label="Loading" className="inline-flex items-center gap-[5px]">
    <style>{'@keyframes gn-btn-dot{0%,80%,100%{transform:translateY(0);opacity:.55}40%{transform:translateY(-5px);opacity:1}}'}</style>
    {[0, 150, 300].map((d) => (
      <span key={d} className="h-[7px] w-[7px] rounded-full bg-white" style={{ animation: `gn-btn-dot 900ms ease-in-out ${d}ms infinite` }} />
    ))}
  </span>
);

const PrimaryButton = ({ children, className, ...props }) => (
  <button
    {...props}
    className={cn('flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#15803d] text-[15px] font-semibold text-white shadow-sm transition-colors hover:bg-[#166534] disabled:cursor-not-allowed disabled:opacity-50 aria-busy:cursor-wait aria-busy:opacity-100', className)}
  >
    {children}
  </button>
);

// "Forgot password" progress lives in sessionStorage: a refresh stays on the
// same step, closing the tab (or the X) clears it.
const FORGOT_KEY = 'gnForgot';
const readForgot = () => {
  try {
    const saved = JSON.parse(sessionStorage.getItem(FORGOT_KEY) || 'null');
    if (!saved?.step) return null;
    if (saved.step === 'forgot-new' && !(saved.tokenExp > Date.now())) return { step: 'forgot-email', email: saved.email || '' };
    return saved;
  } catch { return null; }
};

const LinkButton = ({ children, className, ...props }) => (
  <button type="button" {...props} className={cn('inline-flex cursor-pointer items-center gap-1.5 text-[13px] hover:underline disabled:cursor-default disabled:text-slate-400 disabled:no-underline', className)}>
    {children}
  </button>
);

const MethodCard = ({ icon: Icon, tone, tile, title, text, onClick, disabled }) => (
  <button
    type="button"
    onClick={onClick}
    disabled={disabled}
    className="group flex w-full cursor-pointer items-center gap-3.5 rounded-2xl border border-slate-200 bg-white px-4 py-3 text-left shadow-sm transition-all hover:-translate-y-0.5 hover:border-[#25b463]/60 hover:shadow-md disabled:pointer-events-none disabled:opacity-60"
  >
    {tile ? <MethodTile method={tile} size={44} /> : <span className={cn('flex h-12 w-12 shrink-0 items-center justify-center rounded-xl', tone)}><Icon size={22} /></span>}
    <span className="min-w-0 flex-1">
      <span className="block font-semibold leading-snug text-slate-900">{title}</span>
      <span className="mt-0.5 block text-[13px] leading-snug text-slate-500">{text}</span>
    </span>
    <ChevronRight size={18} className="text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:text-[#15803d]" />
  </button>
);

// Time left on a WhatsApp code.
const CodeTimer = ({ left, sent }) => {
  if (!sent) return null;
  return (
    <p role="timer" className={cn('m-0 text-center text-[13px]', left ? 'text-slate-600' : 'font-semibold text-red-600')}>
      {left ? <>Code expires in <b className="tabular-nums">{formatClock(left)}</b></> : 'This code has expired.'}
    </p>
  );
};

const Field = ({ label, htmlFor, extra, children }) => (
  <div className="flex flex-col gap-2">
    <div className="flex items-center justify-between">
      <label htmlFor={htmlFor} className="text-[13px] font-semibold text-slate-700">{label}</label>
      {extra}
    </div>
    {children}
  </div>
);

const inputClass = 'h-11 w-full rounded-xl border border-slate-200 bg-white pl-10 pr-3 text-[15px] text-[#0d1b14] outline-none transition focus:border-[#25b463] focus:ring-4 focus:ring-[#25b463]/15';

// Customer sign-in: password, then the second step: the default method's
// code (app, email or WhatsApp), with a switch to any other method that is on,
// or a recovery code. Accounts that must use two-step verification set a
// method up here first.
export function LoginScreen({ login, completeSession, authLoading, initialNotice }) {
  const [savedForgot] = useState(readForgot);
  const [values, setValues] = useState({ email: '', password: '' });
  const [showPassword, setShowPassword] = useState(false);
  const [notice, setNotice] = useState(initialNotice || '');
  const [step, setStep] = useState(savedForgot?.step || 'password'); // password | choose | verify | setup-choose | setup-email | setup-whatsapp-number | setup-whatsapp | setup-totp | codes
  const [busy, setBusy] = useState(false);
  const [mfaToken, setMfaToken] = useState('');
  const [methods, setMethods] = useState([]);
  const [method, setMethod] = useState('totp');
  const [emailHint, setEmailHint] = useState('');
  const [whatsappHint, setWhatsappHint] = useState('');
  const [whatsappAvailable, setWhatsappAvailable] = useState(false);
  // Email codes are offered at setup only when the server allows them (MFA_EXTRA_METHODS_ENABLED).
  const [emailSetupAvailable, setEmailSetupAvailable] = useState(false);
  const [phone, setPhone] = useState('');
  const [setup, setSetup] = useState(null);
  const [code, setCode] = useState('');
  const [invalid, setInvalid] = useState(false);
  const [useRecovery, setUseRecovery] = useState(false);
  const [recoveryCodes, setRecoveryCodes] = useState([]);
  const [pending, setPending] = useState(null);
  const [resendIn, setResendIn] = useCountdown();
  const [forgot, setForgot] = useState({ email: savedForgot?.email || '', token: savedForgot?.token || '', tokenExp: savedForgot?.tokenExp || 0 });
  const [newPass, setNewPass] = useState({ password: '', confirm: '' });
  const [showNew, setShowNew] = useState(false);

  useEffect(() => {
    if (step.startsWith('forgot') && step !== 'forgot-done') sessionStorage.setItem(FORGOT_KEY, JSON.stringify({ step, ...forgot, resendUntil: Date.now() + resendIn * 1000 }));
    else sessionStorage.removeItem(FORGOT_KEY);
  }, [step, forgot]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const left = Math.ceil(((savedForgot?.resendUntil || 0) - Date.now()) / 1000);
    if (left > 0) setResendIn(left);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const openForgot = () => { setForgot({ email: values.email, token: '', tokenExp: 0 }); setCode(''); setNotice(''); setStep('forgot-email'); };
  const closeForgot = () => {
    sessionStorage.removeItem(FORGOT_KEY);
    setForgot({ email: '', token: '', tokenExp: 0 });
    setNewPass({ password: '', confirm: '' });
    setCode('');
    setStep('password');
  };
  const sendResetCode = async (e) => {
    e?.preventDefault();
    setBusy(true);
    try {
      const res = await api.post('/auth/password/forgot-code', { email: forgot.email.trim(), audience: 'app' });
      setResendIn(res.resend_after || 60);
      setCode('');
      setStep('forgot-code');
      message.success('If this email has a Getnera account, a code is on its way.');
    } catch (err) {
      message.error(err.userMessage || 'The code could not be sent. Try again.');
    } finally {
      setBusy(false);
    }
  };
  const verifyResetCode = async (value = code) => {
    if (busy) return;
    setBusy(true);
    try {
      const res = await api.post('/auth/password/verify-code', { email: forgot.email.trim(), code: value });
      setForgot((f) => ({ ...f, token: res.token, tokenExp: Date.now() + (res.expires_in || 600) * 1000 }));
      setCode('');
      setStep('forgot-new');
    } catch (err) {
      setInvalid(true);
      setCode('');
      setTimeout(() => setInvalid(false), 400);
      const left = err.response?.data?.attempts_left;
      message.error(left > 0 ? `Wrong code. ${left} ${left === 1 ? 'try' : 'tries'} left.` : 'The code is wrong or has expired. Ask for a new one.');
    } finally {
      setBusy(false);
    }
  };
  const saveNewPassword = async (e) => {
    e.preventDefault();
    if (newPass.password !== newPass.confirm) { message.error('The two passwords do not match'); return; }
    setBusy(true);
    try {
      await api.post('/auth/password/reset', { token: forgot.token, password: newPass.password });
      setValues((v) => ({ ...v, email: forgot.email.trim(), password: '' }));
      setNewPass({ password: '', confirm: '' });
      setForgot({ email: '', token: '', tokenExp: 0 });
      setStep('forgot-done');
    } catch (err) {
      if (err.status === 410) {
        message.error('This reset expired. Ask for a new code.');
        setForgot((f) => ({ ...f, token: '', tokenExp: 0 }));
        setStep('forgot-email');
      } else {
        message.error(err.detail || err.userMessage || 'The password could not be changed');
      }
    } finally {
      setBusy(false);
    }
  };
  // WhatsApp codes: when the code on screen ends (0: none sent) and what is
  // left of today's sign-in codes.
  const [waDeadline, setWaDeadline] = useState(0);
  const [waStatus, setWaStatus] = useState(null);
  const [waSetupDeadline, setWaSetupDeadline] = useState(0);
  const waLeft = useSecondsUntil(waDeadline);
  const waSetupLeft = useSecondsUntil(waSetupDeadline);

  const showWaStatus = (status) => {
    if (!status) return;
    setWaStatus(status);
    setWaDeadline(codeDeadline(status));
  };

  useEffect(() => { document.title = 'Getnera | AI WhatsApp CRM for Businesses'; }, []);

  const restart = (text = '') => {
    setStep('password');
    setMfaToken('');
    setSetup(null);
    setCode('');
    setUseRecovery(false);
    setMethods([]);
    setWaDeadline(0);
    setWaStatus(null);
    setWaSetupDeadline(0);
    setNotice(text);
  };

  const finish = (data) => {
    if (!completeSession(data)) message.error('Sign-in could not be completed. Please try again.');
  };

  const onError = (err, fallback) => {
    const kind = mfaErrorKind(err);
    if (kind === 'expired') return restart(NOTICES.signInStepExpired);
    if (kind === 'invalid_code') {
      setInvalid(true);
      setCode('');
      setTimeout(() => setInvalid(false), 400);
      return message.error('That code is not valid. Try again.');
    }
    return message.error(err?.message || fallback);
  };

  // Sends a code by email or WhatsApp, for the login step or for setup.
  const sendCode = async (channel, purpose = 'login', token = mfaToken) => {
    setBusy(true);
    try {
      const res = channel === 'whatsapp'
        ? (purpose === 'setup' ? await api.startWhatsappSetup(phone, token) : await api.sendMfaWhatsapp(token))
        : (purpose === 'setup' ? await api.startEmailSetup(token) : await api.sendMfaEmail(token));
      if (channel === 'whatsapp') setWhatsappHint(res.sent_to || whatsappHint);
      else setEmailHint(res.sent_to || emailHint);
      if (channel === 'whatsapp') {
        if (purpose === 'setup') setWaSetupDeadline(codeDeadline(res));
        else showWaStatus(res.whatsapp_status);
      }
      setResendIn(res.resend_after || 45);
      message.success(`Code sent to ${res.sent_to}`);
      return true;
    } catch (err) {
      const status = err?.response?.data?.whatsapp_status;
      showWaStatus(status);
      // The code that failed to go out replaced the one before it.
      if (err?.code === 'WHATSAPP_SEND_FAILED') setWaDeadline(0);
      // Today's codes are used up: the code screen explains what else works.
      if (err?.code === 'WHATSAPP_DAILY_LIMIT') { message.warning(err.message); return true; }
      if (err?.code === 'OTP_RESEND_WAIT') { message.info(err.message); return true; }
      onError(err, 'The code could not be sent');
      return false;
    } finally {
      setBusy(false);
    }
  };

  const onSubmit = async (e) => {
    e.preventDefault();
    setNotice('');
    const result = await login(values.email.trim(), values.password);
    if (result.ok) return;
    if (!result.mfa) {
      message.error(result.error || 'Invalid email or password');
      return;
    }
    const info = result.mfaInfo || {};
    setMfaToken(result.mfaToken);
    setEmailHint(info.email_hint || '');
    setWhatsappHint(info.whatsapp_hint || '');
    setWhatsappAvailable(Boolean(info.whatsapp_available));
    setEmailSetupAvailable(info.email_setup_available === true);
    setCode('');
    setWaStatus(info.whatsapp_status || null);
    setWaDeadline(codeDeadline(info.whatsapp_status));
    if (result.mfa === 'setup') {
      setStep('setup-choose');
      return;
    }
    const list = info.methods || [];
    setMethods(list);
    setStep('verify');
    // Only a recovery code works (for example WhatsApp codes are switched off).
    if (info.recovery_only || !list.length) {
      setUseRecovery(true);
      return;
    }
    const first = list.includes(info.default_method) ? info.default_method : list[0];
    setMethod(first);
    const delivery = first === 'email' ? [info.email, info.email_error] : first === 'whatsapp' ? [info.whatsapp, info.whatsapp_error] : [];
    if (delivery[0]) setResendIn(delivery[0].resend_after || 45);
    if (delivery[1]) message.error(delivery[1]);
  };

  const chooseMethod = async (picked) => {
    setMethod(picked);
    setCode('');
    setUseRecovery(false);
    // A WhatsApp code that is still valid is not sent again (3 a day).
    const stillValid = picked === 'whatsapp' && waDeadline > Date.now();
    if ((picked === 'email' || picked === 'whatsapp') && !stillValid && !(await sendCode(picked, 'login'))) return;
    setStep('verify');
  };

  const verify = async (value = code) => {
    if (busy) return;
    setBusy(true);
    try {
      const data = await api.verifyMfa(mfaToken, useRecovery ? { recoveryCode: value.trim() } : { code: value.replace(/\s/g, ''), method });
      finish(data);
    } catch (err) {
      onError(err, 'Verification failed');
    } finally {
      setBusy(false);
    }
  };

  const startSetup = async (picked) => {
    setCode('');
    if (picked === 'email') {
      if (await sendCode('email', 'setup')) setStep('setup-email');
      return;
    }
    if (picked === 'whatsapp') {
      setStep('setup-whatsapp-number');
      return;
    }
    setBusy(true);
    try {
      setSetup(await api.startMfaSetup(mfaToken));
      setStep('setup-totp');
    } catch (err) {
      onError(err, 'Could not start the setup');
    } finally {
      setBusy(false);
    }
  };

  const confirmSetup = async (value = code) => {
    if (busy) return;
    setBusy(true);
    try {
      const clean = value.replace(/\s/g, '');
      const data = step === 'setup-email' ? await api.confirmEmailSetup(clean, mfaToken)
        : step === 'setup-whatsapp' ? await api.confirmWhatsappSetup(clean, mfaToken)
          : await api.confirmMfaSetup(clean, mfaToken);
      if (data.recovery_codes?.length) {
        setRecoveryCodes(data.recovery_codes);
        setPending(data);
        setStep('codes');
      } else {
        finish(data);
      }
    } catch (err) {
      onError(err, 'Verification failed');
    } finally {
      setBusy(false);
    }
  };

  const copy = (text, label) => navigator.clipboard?.writeText(text).then(() => message.success(`${label} copied`)).catch(() => {});
  const download = () => {
    const blob = new Blob([`Getnera recovery codes (${values.email})\nEach code works once.\n\n${recoveryCodes.join('\n')}\n`], { type: 'text/plain' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'getnera-recovery-codes.txt';
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const art = {
    choose: <ShieldArt className="h-24 w-auto" />,
    verify: useRecovery ? <ShieldArt className="h-24 w-auto" /> : method === 'email' ? <EmailCodeArt className="h-24 w-auto" /> : method === 'whatsapp' ? <MethodTile method="whatsapp" size={72} /> : <AuthenticatorArt className="h-24 w-auto" />,
    'setup-choose': <ShieldArt className="h-24 w-auto" />,
    'setup-email': <EmailCodeArt className="h-24 w-auto" />,
    'setup-whatsapp-number': <MethodTile method="whatsapp" size={72} />,
    'setup-whatsapp': <MethodTile method="whatsapp" size={72} />,
    codes: <ShieldArt className="h-24 w-auto" />,
    'forgot-email': <EmailCodeArt className="h-24 w-auto" />,
    'forgot-code': <EmailCodeArt className="h-24 w-auto" />,
    'forgot-new': <ShieldArt className="h-24 w-auto" />,
    'forgot-done': <ShieldArt className="h-24 w-auto" />,
  }[step];

  const heading = {
    password: ['Welcome back', 'Sign in to your Getnera workspace.'],
    choose: ['Verify it’s you', 'Choose how you want to get your sign-in code.'],
    verify: useRecovery
      ? ['Use a recovery code', 'Enter one of the recovery codes you saved when you set up two-step verification.']
      : method === 'email'
        ? ['Check your email', `We sent a 6-digit code to ${emailHint || 'your email'}.`]
        : method === 'whatsapp'
          ? ['Check WhatsApp', waDeadline ? `We sent a 6-digit code to your WhatsApp ${whatsappHint || 'number'}.` : 'Ask for a code, or use another method.']
          : ['Authenticator code', 'Open Google Authenticator (or your authenticator app) and enter the 6-digit code for Getnera.'],
    'setup-choose': ['Protect your account', 'Your account needs two-step verification. Pick a method to finish signing in.'],
    'setup-email': ['Check your email', `Enter the 6-digit code we sent to ${emailHint || 'your email'} to turn on email verification.`],
    'setup-whatsapp-number': ['Your WhatsApp number', 'We send a 6-digit code to it to check it is yours.'],
    'setup-whatsapp': ['Check WhatsApp', `Enter the 6-digit code we sent to ${whatsappHint || 'your WhatsApp'} to turn on WhatsApp verification.`],
    'setup-totp': ['Set up the authenticator app', 'Scan the QR code with Google Authenticator, Microsoft Authenticator or Authy.'],
    codes: ['Save your recovery codes', 'If you lose your phone or email access, each code lets you sign in once.'],
    'forgot-email': ['Forgot your password?', 'Enter your workspace email. We will email you a 6-digit code.'],
    'forgot-code': ['Check your email', `If ${forgot.email || 'that email'} has a Getnera account, we sent a 6-digit code to it. Paste it below.`],
    'forgot-new': ['Choose a new password', 'Use at least 10 characters. You will be signed out on other devices.'],
    'forgot-done': ['Password changed', 'Sign in with your new password.'],
  }[step];

  const back = <LinkButton onClick={() => restart()} className="text-slate-500"><ArrowLeft size={14} /> Back to sign in</LinkButton>;
  const waVerify = step === 'verify' && method === 'whatsapp' && !useRecovery;
  const waUsedUp = sendsUsedUp(waStatus);
  const resend = (channel, purpose) => (
    <LinkButton disabled={resendIn > 0 || busy || (channel === 'whatsapp' && purpose === 'login' && waUsedUp)} onClick={() => sendCode(channel, purpose)} className="text-[#15803d]">
      {resendIn > 0 && !(channel === 'whatsapp' && purpose === 'login' && waUsedUp) ? `Resend code in ${resendIn}s` : 'Didn’t get it? Resend code'}
    </LinkButton>
  );

  return (
    <div className="default-theme-page relative flex min-h-[100svh] w-full flex-col overflow-x-hidden bg-[#fbfcfb] text-[#0d1b14]" style={{ fontFamily: "'Inter', system-ui, sans-serif", colorScheme: 'light' }}>
      <LoginNetworkBg />
      <LoginSideArt />

      {/* Top-left Getnera brand mark, top-right help */}
      <header className="relative z-10 flex items-center justify-between gap-3 px-5 pt-5 sm:px-10 sm:pt-7 lg:px-16 lg:pt-[clamp(8px,calc(12svh-66px),28px)]">
        <div className="inline-flex items-center gap-2.5">
          <img src={gnLogoMark} alt="" className="h-7 w-auto sm:h-8" />
          <span className="text-xl font-extrabold tracking-tight text-[#0d1b14]">Getnera</span>
        </div>
        <a href={`${LANDING_URL}/customer-support`} className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl border border-[#0d1b14]/15 bg-white px-3 text-[13px] font-semibold text-[#0d1b14] no-underline shadow-sm transition-colors hover:border-[#15803d] hover:text-[#15803d]">
          <CircleHelp size={16} aria-hidden="true" /> Need help?
        </a>
      </header>

      {/* Left-aligned login column */}
      <main className="relative z-10 flex flex-1 items-center px-5 py-5 sm:px-10 sm:py-8 lg:w-[58%] lg:px-16 lg:py-[clamp(8px,calc(15svh-88px),32px)]">
        <div className="mx-auto w-full max-w-[440px]">
          {step === 'password' && (
            <div className="mb-5 sm:mb-6 lg:mb-[clamp(10px,calc(10svh-54px),24px)]">
              <h1 className="m-0 text-[32px] font-extrabold leading-tight tracking-tight text-[#0d1b14] sm:text-[44px]">
                Welcome back! <span className="gn-wave inline-block">👋</span>
              </h1>
              <p className="mt-2 hidden max-w-[400px] text-[15px] leading-relaxed text-slate-500 sm:block">Sign in to your Getnera workspace and manage your leads, conversations, and automations.</p>
              <style>{'@keyframes gn-wave{0%,60%,100%{transform:rotate(0)}10%,30%{transform:rotate(16deg)}20%,40%{transform:rotate(-8deg)}} .gn-wave{transform-origin:70% 70%;animation:gn-wave 2.4s ease-in-out .6s infinite} @media (prefers-reduced-motion: reduce){.gn-wave{animation:none}}'}</style>
            </div>
          )}

          <div className="relative w-full rounded-2xl border border-[#0d1b14]/10 bg-white p-5 shadow-[0_20px_50px_-24px_rgba(13,27,20,0.16)] sm:p-8 lg:py-[clamp(16px,calc(12svh-60px),32px)]">
            {step.startsWith('forgot') && (
              <button type="button" onClick={closeForgot} aria-label="Close and go back to sign in" className="absolute right-3 top-3 flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700">
                <X size={16} />
              </button>
            )}
            {art && <div className="mb-3 flex justify-center">{art}</div>}
            {step === 'password' ? (
              <>
                <h2 className="m-0 text-xl font-bold tracking-tight text-[#0d1b14]">Sign in to Getnera</h2>
                <p className="mt-1 text-sm text-slate-500">Enter your workspace email and password.</p>
              </>
            ) : (
              <>
                <h1 className={cn('m-0 font-sans text-2xl font-extrabold tracking-tight text-[#0d1b14]', art && 'text-center')}>{heading[0]}</h1>
                <p className={cn('mt-1.5 text-sm text-slate-500', art && 'text-center')}>{heading[1]}</p>
              </>
            )}

            {notice && (
              <div className="mt-5 flex items-start gap-2 rounded-xl border border-[#25b463]/25 bg-[#ecfdf5] px-3 py-2.5 text-[13px] text-[#0d1b14]">
                <Info size={16} className="mt-0.5 shrink-0 text-[#15803d]" /> {notice}
              </div>
            )}

          <div className="mt-6">
            {step === 'password' && (
              <form onSubmit={onSubmit} className="flex flex-col gap-5">
                <Field label="Email" htmlFor="email">
                  <div className="relative">
                    <Mail size={17} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                    <input id="email" type="email" autoComplete="email" required placeholder="you@company.com" value={values.email} onChange={(e) => setValues((v) => ({ ...v, email: e.target.value }))} className={inputClass} />
                  </div>
                </Field>
                <Field label="Password" htmlFor="password" extra={<button type="button" onClick={openForgot} className="cursor-pointer text-[13px] font-medium text-[#15803d] hover:underline">Forgot password?</button>}>
                  <div className="relative">
                    <Lock size={17} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                    <input id="password" type={showPassword ? 'text' : 'password'} autoComplete="current-password" required placeholder="Enter your password" value={values.password} onChange={(e) => setValues((v) => ({ ...v, password: e.target.value }))} className={cn(inputClass, 'pr-11')} />
                    <button type="button" tabIndex={-1} onClick={() => setShowPassword((v) => !v)} aria-label={showPassword ? 'Hide password' : 'Show password'} title={showPassword ? 'Hide password' : 'Show password'} className="absolute right-2 top-1/2 flex h-8 w-8 -translate-y-1/2 cursor-pointer items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700">
                      {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                    </button>
                  </div>
                </Field>
                <PrimaryButton type="submit" disabled={authLoading} aria-busy={authLoading} className="mt-2">
                  {authLoading ? <Spinner /> : 'Sign in'}
                </PrimaryButton>
              </form>
            )}

            {step === 'choose' && (
              <div className="flex flex-col gap-3">
                {methods.includes('totp') && <MethodCard tile="totp" title="Authenticator app" text="Use the code from Google Authenticator" onClick={() => chooseMethod('totp')} disabled={busy} />}
                {methods.includes('email') && <MethodCard tile="email" title="Email code" text={`Send a code to ${emailHint}`} onClick={() => chooseMethod('email')} disabled={busy} />}
                {methods.includes('whatsapp') && <MethodCard tile="whatsapp" title="WhatsApp code" text={`Send a code to ${whatsappHint || 'your WhatsApp'}`} onClick={() => chooseMethod('whatsapp')} disabled={busy} />}
                <div className="mt-2 flex justify-center">{back}</div>
              </div>
            )}

            {step === 'verify' && (
              <form onSubmit={(e) => { e.preventDefault(); verify(); }} className="flex flex-col gap-5">
                {useRecovery ? (
                  <input autoFocus placeholder="XXXXX-XXXXX" value={code} onChange={(e) => setCode(e.target.value)} className="h-12 w-full rounded-xl border border-slate-200 bg-white text-center font-mono text-lg tracking-widest outline-none focus:border-[#25b463] focus:ring-4 focus:ring-[#25b463]/15" />
                ) : (
                  <OtpInput value={code} onChange={setCode} onComplete={verify} invalid={invalid} disabled={busy} />
                )}
                {waVerify && (
                  <div className="flex flex-col gap-2">
                    <CodeTimer left={waLeft} sent={Boolean(waDeadline)} />
                    {!waUsedUp && sendsLeftText(waStatus) && <p className="m-0 text-center text-xs text-slate-500">{sendsLeftText(waStatus)}</p>}
                    {waUsedUp && (
                      <div role="alert" className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-[13px] text-amber-800">
                        <b>{sendsLeftText(waStatus)}</b>{' '}
                        {waLeft > 0 ? 'You can still enter the last code before it expires. ' : ''}
                        {methods.length > 1 ? 'Use another method or a recovery code.' : 'Use a recovery code.'}{' '}
                        New WhatsApp codes are available after midnight (India time). No recovery codes? Contact Getnera support.
                      </div>
                    )}
                  </div>
                )}
                <PrimaryButton type="submit" disabled={busy || (useRecovery ? !code.trim() : code.length !== 6)}>
                  {busy ? <Spinner /> : 'Verify and sign in'}
                </PrimaryButton>
                <div className="flex flex-col items-center gap-2">
                  {(method === 'email' || method === 'whatsapp') && !useRecovery && resend(method, 'login')}
                  {methods.length > 1 && !useRecovery && (
                    <LinkButton onClick={() => { setStep('choose'); setCode(''); }} className="text-slate-600">
                      Use another method
                    </LinkButton>
                  )}
                  {methods.length > 0 && (
                    <LinkButton onClick={() => { setUseRecovery((v) => !v); setCode(''); }} className="text-slate-500">
                      <KeyRound size={14} /> {useRecovery ? 'Use a verification code instead' : 'Lost access? Use a recovery code'}
                    </LinkButton>
                  )}
                  {back}
                </div>
              </form>
            )}

            {step === 'setup-choose' && (
              <div className="flex flex-col gap-3">
                <MethodCard tile="totp" title="Authenticator app (recommended)" text="Google Authenticator, Microsoft Authenticator or Authy" onClick={() => startSetup('totp')} disabled={busy} />
                {emailSetupAvailable && <MethodCard tile="email" title="Email code" text={`Get a code at ${emailHint || 'your email'} each sign-in`} onClick={() => startSetup('email')} disabled={busy} />}
                {whatsappAvailable && <MethodCard tile="whatsapp" title="WhatsApp code" text="Get a code on WhatsApp each sign-in" onClick={() => startSetup('whatsapp')} disabled={busy} />}
                <p className="mt-1 text-center text-xs text-slate-400">You can change this later in Settings.</p>
                <div className="flex justify-center">{back}</div>
              </div>
            )}

            {step === 'setup-email' && (
              <form onSubmit={(e) => { e.preventDefault(); confirmSetup(); }} className="flex flex-col gap-5">
                <OtpInput value={code} onChange={setCode} onComplete={confirmSetup} invalid={invalid} disabled={busy} />
                <PrimaryButton type="submit" disabled={busy || code.length !== 6}>
                  {busy ? <Spinner /> : 'Turn on and sign in'}
                </PrimaryButton>
                <div className="flex flex-col items-center gap-2">
                  {resend('email', 'setup')}
                  <LinkButton onClick={() => { setStep('setup-choose'); setCode(''); }} className="text-slate-600">Choose another method</LinkButton>
                </div>
              </form>
            )}

            {step === 'setup-whatsapp-number' && (
              <form onSubmit={async (e) => { e.preventDefault(); if (await sendCode('whatsapp', 'setup')) setStep('setup-whatsapp'); }} className="flex flex-col gap-5">
                <Field label="WhatsApp number (with country code)" htmlFor="wa-phone">
                  <input id="wa-phone" type="tel" autoComplete="tel" autoFocus placeholder="+91 98765 43210" value={phone} onChange={(e) => setPhone(e.target.value)} className={cn(inputClass, 'pl-3')} />
                </Field>
                <PrimaryButton type="submit" disabled={busy || phone.replace(/\D/g, '').length < 10}>
                  {busy ? <Spinner /> : 'Send code'}
                </PrimaryButton>
                <div className="flex justify-center">
                  <LinkButton onClick={() => { setStep('setup-choose'); setCode(''); }} className="text-slate-600">Choose another method</LinkButton>
                </div>
              </form>
            )}

            {step === 'setup-whatsapp' && (
              <form onSubmit={(e) => { e.preventDefault(); confirmSetup(); }} className="flex flex-col gap-5">
                <OtpInput value={code} onChange={setCode} onComplete={confirmSetup} invalid={invalid} disabled={busy} />
                <CodeTimer left={waSetupLeft} sent={Boolean(waSetupDeadline)} />
                <PrimaryButton type="submit" disabled={busy || code.length !== 6}>
                  {busy ? <Spinner /> : 'Turn on and sign in'}
                </PrimaryButton>
                <div className="flex flex-col items-center gap-2">
                  {resend('whatsapp', 'setup')}
                  <LinkButton onClick={() => { setStep('setup-whatsapp-number'); setCode(''); }} className="text-slate-600">Change the number</LinkButton>
                </div>
              </form>
            )}

            {step === 'setup-totp' && setup && (
              <form onSubmit={(e) => { e.preventDefault(); confirmSetup(); }} className="flex flex-col gap-5">
                <ol className="flex flex-col gap-2 text-[13px] text-slate-600">
                  {['Open the app and tap + (add an account).', 'Scan this QR code, or type the key below.', 'Enter the 6-digit code the app shows.'].map((t, i) => (
                    <li key={t} className="flex items-start gap-2.5">
                      <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#ecfdf5] text-[11px] font-bold text-[#15803d]">{i + 1}</span>{t}
                    </li>
                  ))}
                </ol>
                <div className="flex justify-center">
                  <div className="rounded-2xl border border-slate-200 bg-white p-3 shadow-sm"><QRCodeSVG value={setup.otpauth_url} size={148} /></div>
                </div>
                <div className="flex items-center gap-2 rounded-lg bg-slate-100 px-3 py-2">
                  <code className="min-w-0 flex-1 truncate text-xs">{setup.secret}</code>
                  <button type="button" onClick={() => copy(setup.secret, 'Key')} aria-label="Copy key" className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-slate-500 hover:bg-white"><Copy size={14} /></button>
                </div>
                <OtpInput value={code} onChange={setCode} onComplete={confirmSetup} invalid={invalid} disabled={busy} autoFocus={false} />
                <PrimaryButton type="submit" disabled={busy || code.length !== 6}>
                  {busy ? <Spinner /> : 'Turn on and sign in'}
                </PrimaryButton>
                <div className="flex justify-center">
                  <LinkButton onClick={() => { setStep('setup-choose'); setCode(''); }} className="text-slate-600">Choose another method</LinkButton>
                </div>
              </form>
            )}

            {step === 'forgot-email' && (
              <form onSubmit={sendResetCode} className="flex flex-col gap-5">
                <Field label="Email" htmlFor="forgot-email">
                  <div className="relative">
                    <Mail size={17} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                    <input id="forgot-email" type="email" autoComplete="email" autoFocus required placeholder="you@company.com" value={forgot.email} onChange={(e) => setForgot((f) => ({ ...f, email: e.target.value }))} className={inputClass} />
                  </div>
                </Field>
                <PrimaryButton type="submit" disabled={busy || !forgot.email.trim()} aria-busy={busy}>{busy ? <Spinner /> : 'Send code'}</PrimaryButton>
              </form>
            )}

            {step === 'forgot-code' && (
              <form onSubmit={(e) => { e.preventDefault(); verifyResetCode(); }} className="flex flex-col gap-5">
                <OtpInput value={code} onChange={setCode} onComplete={verifyResetCode} invalid={invalid} disabled={busy} />
                <PrimaryButton type="submit" disabled={busy || code.length !== 6} aria-busy={busy}>{busy ? <Spinner /> : 'Verify code'}</PrimaryButton>
                <div className="flex flex-col items-center gap-2">
                  <LinkButton disabled={resendIn > 0 || busy} onClick={() => sendResetCode()} className="text-[#15803d]">
                    {resendIn > 0 ? `Resend code in ${resendIn}s` : 'Didn’t get it? Resend code'}
                  </LinkButton>
                  <LinkButton onClick={() => { setCode(''); setStep('forgot-email'); }} className="text-slate-600">Use a different email</LinkButton>
                </div>
              </form>
            )}

            {step === 'forgot-new' && (
              <form onSubmit={saveNewPassword} className="flex flex-col gap-5">
                {[['new-password', 'New password', 'password', 'At least 10 characters'], ['confirm-password', 'Confirm new password', 'confirm', 'Type it again']].map(([id, label, key, ph], i) => (
                  <Field key={id} label={label} htmlFor={id}>
                    <div className="relative">
                      <Lock size={17} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                      <input id={id} type={showNew ? 'text' : 'password'} autoComplete="new-password" autoFocus={i === 0} required placeholder={ph} value={newPass[key]} onChange={(e) => setNewPass((p) => ({ ...p, [key]: e.target.value }))} className={cn(inputClass, 'pr-11')} />
                      {i === 0 && (
                        <button type="button" tabIndex={-1} onClick={() => setShowNew((v) => !v)} aria-label={showNew ? 'Hide password' : 'Show password'} className="absolute right-2 top-1/2 flex h-8 w-8 -translate-y-1/2 cursor-pointer items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700">
                          {showNew ? <EyeOff size={17} /> : <Eye size={17} />}
                        </button>
                      )}
                    </div>
                  </Field>
                ))}
                {newPass.confirm && newPass.confirm !== newPass.password && <p className="-mt-3 text-xs text-red-600">The two passwords do not match.</p>}
                <PrimaryButton type="submit" disabled={busy || !newPass.password || newPass.password !== newPass.confirm} aria-busy={busy}>{busy ? <Spinner /> : 'Save new password'}</PrimaryButton>
              </form>
            )}

            {step === 'forgot-done' && (
              <div className="flex flex-col items-center gap-4">
                <CheckCircle2 size={40} className="text-[#15803d]" />
                <PrimaryButton type="button" onClick={closeForgot}>Back to sign in</PrimaryButton>
              </div>
            )}

            {step === 'codes' && (
              <div className="flex flex-col gap-4">
                <div className="grid grid-cols-2 gap-2 rounded-2xl border border-dashed border-slate-300 bg-slate-50 p-4 font-mono text-sm">
                  {recoveryCodes.map((c) => <span key={c} className="text-center">{c}</span>)}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button type="button" onClick={() => copy(recoveryCodes.join('\n'), 'Recovery codes')} className="flex h-10 cursor-pointer items-center justify-center gap-2 rounded-xl border border-slate-200 text-sm font-medium hover:bg-slate-50"><Copy size={15} /> Copy</button>
                  <button type="button" onClick={download} className="flex h-10 cursor-pointer items-center justify-center gap-2 rounded-xl border border-slate-200 text-sm font-medium hover:bg-slate-50"><Download size={15} /> Download</button>
                </div>
                <PrimaryButton type="button" onClick={() => finish(pending)}>I have saved them, continue</PrimaryButton>
              </div>
            )}
            </div>
          </div>

          <div className="mt-4 flex items-center justify-center gap-2.5 text-[12.5px] font-medium text-slate-500">
            <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 3l7 3v5c0 4.5-3 8.3-7 10-4-1.7-7-5.5-7-10V6z" /><path d="M9 12l2 2 4-4" /></svg>
            <span>Secure</span>
            <span className="text-slate-300">|</span>
            <span>Encrypted</span>
            <span className="text-slate-300">|</span>
            <span>2-step verification</span>
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-center gap-x-2 gap-y-1 whitespace-nowrap text-xs text-slate-500 sm:mt-5 sm:justify-start">
            <span>© {YEAR} Afra Ventures Private Limited</span>
            <span className="text-slate-300">|</span>
            <Link to="/privacy-policy" className="hover:text-[#0d1b14]">Privacy</Link>
            <span className="text-slate-300">|</span>
            <Link to="/terms-and-conditions" className="hover:text-[#0d1b14]">Terms</Link>
            <span className="text-slate-300">|</span>
            <Link to="/data-deletion" className="hover:text-[#0d1b14]">Data deletion</Link>
          </div>
        </div>
      </main>
    </div>
  );
}
