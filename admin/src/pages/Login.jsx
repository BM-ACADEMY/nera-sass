import React, { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { FiMail, FiCopy, FiArrowLeft, FiChevronRight, FiKey, FiDownload, FiX, FiCheckCircle } from 'react-icons/fi';
import gnLogoMark from '@/assets/gn-logo-mark.png';
import LoginSideArt from '@/components/security/LoginSideArt';
import LoginNetworkBg from '@/components/security/LoginNetworkBg';
import { useLocation, useNavigate } from 'react-router-dom';
import { QRCodeSVG } from 'qrcode.react';
import axiosClient from '../api/axiosClient';
import { collectClientHints } from '../api/sessionFormat';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Spinner } from '@/components/ui/spinner';
import OtpInput from '@/components/security/OtpInput';
import PasswordInput from '@/components/security/PasswordInput';
import { AuthenticatorArt, EmailCodeArt, ShieldArt } from '@/components/security/Art';
import { MethodTile } from '@/components/security/MfaBrandIcons';
import { cn } from '@/lib/utils';

const YEAR = new Date().getFullYear();

// Three white dots that hop one after another, like a chat typing indicator.
const GnDots = () => (
  <span role="status" aria-label="Loading" className="inline-flex items-center gap-[5px]">
    <style>{'@keyframes gn-btn-dot{0%,80%,100%{transform:translateY(0);opacity:.55}40%{transform:translateY(-5px);opacity:1}}'}</style>
    {[0, 150, 300].map((d) => (
      <span key={d} className="h-[7px] w-[7px] rounded-full bg-white" style={{ animation: `gn-btn-dot 900ms ease-in-out ${d}ms infinite` }} />
    ))}
  </span>
);

// Counts down the seconds until another email code may be requested.
const useCountdown = () => {
  const [left, setLeft] = useState(0);
  useEffect(() => {
    if (left <= 0) return undefined;
    const t = setTimeout(() => setLeft((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [left]);
  return [left, setLeft];
};

// "Forgot password" progress is kept in sessionStorage, so a refresh stays on
// the same step; closing the tab (or the X) clears it.
const FORGOT_KEY = 'gnAdminForgot';
const readForgot = () => {
  try {
    const saved = JSON.parse(sessionStorage.getItem(FORGOT_KEY) || 'null');
    if (!saved?.step) return null;
    // The reset token lives 10 minutes; after that start again at the email step.
    if (saved.step === 'forgot-new' && !(saved.tokenExp > Date.now())) return { step: 'forgot-email', email: saved.email || '' };
    return saved;
  } catch { return null; }
};

const MethodCard = ({ tile, title, text, onClick, disabled }) => (
  <button
    type="button"
    onClick={onClick}
    disabled={disabled}
    className="group flex w-full cursor-pointer items-center gap-4 rounded-2xl border border-slate-200 bg-white p-4 text-left shadow-sm transition-all hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-md disabled:pointer-events-none disabled:opacity-60"
  >
    <MethodTile method={tile} size={44} />
    <span className="min-w-0 flex-1">
      <span className="block font-semibold text-slate-900">{title}</span>
      <span className="block text-[13px] text-slate-500">{text}</span>
    </span>
    <FiChevronRight className="text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:text-primary" />
  </button>
);

// Sign-in: password, then the second step: the default method's code (app,
// email or WhatsApp) with a switch to any other method that is on, or a
// recovery code. Admins without a method set one up here before the first
// session.
const Login = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const savedForgot = React.useMemo(readForgot, []);
  // Why the last login ended (axiosClient.js), shown once.
  useEffect(() => {
    const notice = sessionStorage.getItem('adminNotice');
    if (!notice) return;
    sessionStorage.removeItem('adminNotice');
    toast.error(notice);
  }, []);
  const [values, setValues] = useState({ email: location.state?.email || '', password: '' });
  const [step, setStep] = useState(savedForgot?.step || 'password'); // password | choose | verify | setup-choose | setup-email | setup-whatsapp-number | setup-whatsapp | setup-totp | codes
  const [loading, setLoading] = useState(false);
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

  // Keep the forgot-password step in sessionStorage while the flow is open.
  useEffect(() => {
    if (step.startsWith('forgot') && step !== 'forgot-done') sessionStorage.setItem(FORGOT_KEY, JSON.stringify({ step, ...forgot, resendUntil: Date.now() + resendIn * 1000 }));
    else sessionStorage.removeItem(FORGOT_KEY);
  }, [step, forgot]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const left = Math.ceil(((savedForgot?.resendUntil || 0) - Date.now()) / 1000);
    if (left > 0) setResendIn(left);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const openForgot = () => {
    setForgot({ email: values.email, token: '', tokenExp: 0 });
    setCode('');
    setStep('forgot-email');
  };
  const closeForgot = () => {
    sessionStorage.removeItem(FORGOT_KEY);
    setForgot({ email: '', token: '', tokenExp: 0 });
    setNewPass({ password: '', confirm: '' });
    setCode('');
    setStep('password');
  };

  const sendResetCode = async (e) => {
    e?.preventDefault();
    setLoading(true);
    try {
      const res = await axiosClient.post('/auth/password/forgot-code', { email: forgot.email.trim() });
      setResendIn(res.data.resend_after || 60);
      setCode('');
      setStep('forgot-code');
      toast.success('If this is a staff account, a code is on its way.');
    } catch (err) {
      toast.error(err.response?.data?.error || 'The code could not be sent. Try again.');
    } finally {
      setLoading(false);
    }
  };

  const verifyResetCode = async (value = code) => {
    if (loading) return;
    setLoading(true);
    try {
      const res = await axiosClient.post('/auth/password/verify-code', { email: forgot.email.trim(), code: value });
      setForgot((f) => ({ ...f, token: res.data.token, tokenExp: Date.now() + (res.data.expires_in || 600) * 1000 }));
      setCode('');
      setStep('forgot-new');
    } catch (err) {
      setInvalid(true);
      setCode('');
      setTimeout(() => setInvalid(false), 400);
      const left = err.response?.data?.attempts_left;
      toast.error(left > 0 ? `Wrong code. ${left} ${left === 1 ? 'try' : 'tries'} left.` : (err.response?.data?.error || 'The code is wrong or has expired'));
    } finally {
      setLoading(false);
    }
  };

  const saveNewPassword = async (e) => {
    e.preventDefault();
    if (newPass.password !== newPass.confirm) { toast.error('The two passwords do not match'); return; }
    setLoading(true);
    try {
      await axiosClient.post('/auth/password/reset', { token: forgot.token, password: newPass.password });
      setValues((v) => ({ ...v, email: forgot.email.trim(), password: '' }));
      setNewPass({ password: '', confirm: '' });
      setForgot({ email: '', token: '', tokenExp: 0 });
      setStep('forgot-done');
    } catch (err) {
      if (err.response?.status === 410) {
        toast.error('This reset expired. Ask for a new code.');
        setForgot((f) => ({ ...f, token: '', tokenExp: 0 }));
        setStep('forgot-email');
      } else {
        toast.error(err.response?.data?.error || 'The password could not be changed');
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { document.title = 'Sign in · Getnera Admin'; }, []);

  const handleChange = (e) => setValues((v) => ({ ...v, [e.target.name]: e.target.value }));

  const finish = (data) => {
    if (!(data.user?.is_platform_staff || data.user?.staff_role)) {
      toast.error('Access restricted to platform staff. Customer accounts sign in at app.getnera.in.');
      restart();
      return;
    }
    localStorage.setItem('adminToken', data.token);
    navigate('/dashboard');
  };

  function restart() {
    setStep('password');
    setMfaToken('');
    setSetup(null);
    setCode('');
    setUseRecovery(false);
    setMethods([]);
  }

  const expired = (err) => err.response?.status === 401 && err.response?.data?.code !== 'INVALID_MFA_CODE';
  const onError = (err, fallback) => {
    if (expired(err)) {
      toast.error('This sign-in expired. Enter your password again.');
      restart();
      return;
    }
    if (err.response?.data?.code === 'INVALID_MFA_CODE') {
      setInvalid(true);
      setCode('');
      setTimeout(() => setInvalid(false), 400);
    }
    toast.error(err.response?.data?.error || fallback);
  };

  // Sends a code by email or WhatsApp, for the login step or for setup.
  const sendCode = async (channel, purpose = 'login') => {
    setLoading(true);
    try {
      const url = purpose === 'setup' ? `/auth/mfa/${channel}/setup` : `/auth/mfa/${channel}/send`;
      const res = await axiosClient.post(url, channel === 'whatsapp' && purpose === 'setup' ? { mfa_token: mfaToken, phone } : { mfa_token: mfaToken });
      if (channel === 'whatsapp') setWhatsappHint(res.data.sent_to || whatsappHint);
      else setEmailHint(res.data.sent_to || emailHint);
      setResendIn(res.data.resend_after || 45);
      toast.success(`Code sent to ${res.data.sent_to}`);
      return true;
    } catch (err) {
      if (err.response?.data?.code === 'OTP_RESEND_WAIT') {
        toast.info(err.response.data.error);
        return true;
      }
      onError(err, 'The code could not be sent');
      return false;
    } finally {
      setLoading(false);
    }
  };

  const onSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    try {
      // client_hints: device model / platform for My sessions (Chromium only).
      const res = await axiosClient.post('/auth/login', { ...values, client_hints: (await collectClientHints()) || undefined });
      const data = res.data;
      if (data.token) {
        finish(data);
      } else if (data.mfa_required) {
        const list = data.methods || [];
        setMfaToken(data.mfa_token);
        setMethods(list);
        setEmailHint(data.email_hint || '');
        setWhatsappHint(data.whatsapp_hint || '');
        setCode('');
        setStep('verify');
        if (data.recovery_only || !list.length) {
          // Only a recovery code works (for example WhatsApp codes are switched off).
          setUseRecovery(true);
        } else {
          const first = list.includes(data.default_method) ? data.default_method : list[0];
          setMethod(first);
          const delivery = first === 'email' ? [data.email, data.email_error] : first === 'whatsapp' ? [data.whatsapp, data.whatsapp_error] : [];
          if (delivery[0]) setResendIn(delivery[0].resend_after || 45);
          if (delivery[1]) toast.error(delivery[1]);
        }
      } else if (data.mfa_setup_required) {
        setMfaToken(data.mfa_token);
        setEmailHint(data.email_hint || '');
        setWhatsappAvailable(Boolean(data.whatsapp_available));
        setEmailSetupAvailable(data.email_setup_available === true);
        setStep('setup-choose');
      } else {
        toast.error('Authentication response missing session token');
      }
    } catch (err) {
      toast.error(err.response?.data?.error || 'Failed to sign in');
    } finally {
      setLoading(false);
    }
  };

  const chooseMethod = async (picked) => {
    setMethod(picked);
    setCode('');
    setUseRecovery(false);
    if ((picked === 'email' || picked === 'whatsapp') && !(await sendCode(picked))) return;
    setStep('verify');
  };

  const verify = async (value = code) => {
    if (loading) return;
    setLoading(true);
    try {
      const body = useRecovery
        ? { mfa_token: mfaToken, recovery_code: value.trim() }
        : { mfa_token: mfaToken, method, code: value.replace(/\s/g, '') };
      const res = await axiosClient.post('/auth/mfa/verify', { ...body, client_hints: (await collectClientHints()) || undefined });
      finish(res.data);
    } catch (err) {
      onError(err, 'Invalid verification code');
    } finally {
      setLoading(false);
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
    setLoading(true);
    try {
      const s = await axiosClient.post('/auth/mfa/setup', { mfa_token: mfaToken });
      setSetup(s.data);
      setStep('setup-totp');
    } catch (err) {
      onError(err, 'Could not start the setup');
    } finally {
      setLoading(false);
    }
  };

  const confirmSetup = async (value = code) => {
    if (loading) return;
    setLoading(true);
    try {
      const url = step === 'setup-email' ? '/auth/mfa/email/setup/confirm' : step === 'setup-whatsapp' ? '/auth/mfa/whatsapp/setup/confirm' : '/auth/mfa/setup/confirm';
      const res = await axiosClient.post(url, { mfa_token: mfaToken, code: value.replace(/\s/g, '') });
      if (res.data.recovery_codes?.length) {
        setRecoveryCodes(res.data.recovery_codes);
        setPending(res.data);
        setStep('codes');
      } else {
        finish(res.data);
      }
    } catch (err) {
      onError(err, 'Invalid verification code');
    } finally {
      setLoading(false);
    }
  };

  const copy = (text, label) => {
    navigator.clipboard?.writeText(text).then(() => toast.success(`${label} copied`)).catch(() => {});
  };
  const download = () => {
    const blob = new Blob([`Getnera Admin recovery codes (${values.email})\nEach code works once.\n\n${recoveryCodes.join('\n')}\n`], { type: 'text/plain' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'getnera-recovery-codes.txt';
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const art = {
    password: null,
    choose: <ShieldArt />,
    verify: useRecovery ? <ShieldArt /> : method === 'email' ? <EmailCodeArt /> : method === 'whatsapp' ? <MethodTile method="whatsapp" size={72} /> : <AuthenticatorArt />,
    'setup-choose': <ShieldArt />,
    'setup-email': <EmailCodeArt />,
    'setup-whatsapp-number': <MethodTile method="whatsapp" size={72} />,
    'setup-whatsapp': <MethodTile method="whatsapp" size={72} />,
    'setup-totp': null,
    codes: <ShieldArt />,
    'forgot-email': <EmailCodeArt />,
    'forgot-code': <EmailCodeArt />,
    'forgot-new': <ShieldArt />,
    'forgot-done': <ShieldArt />,
  }[step];

  const heading = {
    password: ['Welcome back', 'Sign in to the Getnera admin panel.'],
    choose: ['Verify it’s you', 'Choose how you want to get your sign-in code.'],
    verify: useRecovery
      ? ['Use a recovery code', 'Enter one of the recovery codes you saved when you set up two-step verification.']
      : method === 'email'
        ? ['Check your email', `We sent a 6-digit code to ${emailHint || 'your email'}.`]
        : method === 'whatsapp'
          ? ['Check WhatsApp', `We sent a 6-digit code to your WhatsApp ${whatsappHint || 'number'}.`]
          : ['Authenticator code', 'Open Google Authenticator (or your authenticator app) and enter the 6-digit code for Getnera.'],
    'setup-choose': ['Protect your account', 'Admin accounts need two-step verification. Pick a method to finish signing in.'],
    'setup-email': ['Check your email', `Enter the 6-digit code we sent to ${emailHint || 'your email'} to turn on email verification.`],
    'setup-whatsapp-number': ['Your WhatsApp number', 'We send a 6-digit code to it to check it is yours.'],
    'setup-whatsapp': ['Check WhatsApp', `Enter the 6-digit code we sent to ${whatsappHint || 'your WhatsApp'} to turn on WhatsApp verification.`],
    'setup-totp': ['Set up the authenticator app', 'Scan the QR code with Google Authenticator, Microsoft Authenticator or Authy.'],
    codes: ['Save your recovery codes', 'If you lose your phone or email access, each code lets you sign in once.'],
    'forgot-email': ['Forgot your password?', 'Enter your admin email. We will email you a 6-digit code.'],
    'forgot-code': ['Check your email', `If ${forgot.email || 'that email'} is a staff account, we sent a 6-digit code to it. Paste it below.`],
    'forgot-new': ['Choose a new password', 'Use at least 10 characters. You will be signed out on other devices.'],
    'forgot-done': ['Password changed', 'Sign in with your new password.'],
  }[step];

  const back = (
    <Button type="button" variant="ghost" size="sm" className="text-slate-500" onClick={restart}><FiArrowLeft /> Back to sign in</Button>
  );

  return (
    <div className="default-theme-page relative flex min-h-[100svh] w-full flex-col overflow-x-hidden bg-[#fbfcfb] text-[#0d1b14]" style={{ fontFamily: "'Inter', system-ui, sans-serif", colorScheme: 'light' }}>
      <LoginNetworkBg />
      <LoginSideArt />

      {/* Top-left Getnera brand mark */}
      <header className="relative z-10 px-5 pt-5 sm:px-10 sm:pt-7 lg:px-16">
        <div className="inline-flex items-center gap-2.5">
          <img src={gnLogoMark} alt="" className="h-7 w-auto sm:h-8" />
          <span className="text-xl font-extrabold tracking-tight text-[#0d1b14]">Getnera <span className="font-medium text-slate-400">Admin</span></span>
        </div>
      </header>

      <main className="relative z-10 flex flex-1 items-center px-5 py-5 sm:px-10 sm:py-8 lg:w-[58%] lg:px-16">
        <div className="mx-auto w-full max-w-[440px]">
          {step === 'password' && (
            <div className="mb-5 sm:mb-6">
              <h1 className="m-0 text-[32px] font-extrabold leading-tight tracking-tight text-[#0d1b14] sm:text-[44px]">
                Welcome back! <span className="gn-wave inline-block">👋</span>
              </h1>
              <p className="mt-2 hidden max-w-[400px] text-[15px] leading-relaxed text-slate-500 sm:block">Sign in to the Getnera admin panel to manage workspaces, numbers and customers.</p>
              <style>{'@keyframes gn-wave{0%,60%,100%{transform:rotate(0)}10%,30%{transform:rotate(16deg)}20%,40%{transform:rotate(-8deg)}} .gn-wave{transform-origin:70% 70%;animation:gn-wave 2.4s ease-in-out .6s infinite} @media (prefers-reduced-motion: reduce){.gn-wave{animation:none}}'}</style>
            </div>
          )}

        <div className="relative w-full rounded-2xl border border-[#0d1b14]/10 bg-white p-5 shadow-[0_20px_50px_-24px_rgba(13,27,20,0.16)] sm:p-8">
          {step.startsWith('forgot') && (
            <button type="button" onClick={closeForgot} aria-label="Close and go back to sign in" className="absolute top-3 right-3 flex size-8 cursor-pointer items-center justify-center rounded-full text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700">
              <FiX className="size-4" />
            </button>
          )}
          {art && <div className="mb-4 flex justify-center">{art}</div>}
          {step === 'password' ? (
            <h2 className="m-0 text-xl font-bold tracking-tight text-[#0d1b14]">Sign in to Getnera Admin</h2>
          ) : (
            <h1 className={cn('text-2xl font-extrabold tracking-tight text-slate-900', art && 'text-center')}>{heading[0]}</h1>
          )}
          <p className={cn('mt-1.5 text-sm text-slate-500', art && 'text-center')}>{step === 'password' ? 'Enter your admin email and password.' : heading[1]}</p>

          <div className="mt-6">
            {step === 'password' && (
              <form onSubmit={onSubmit} className="flex flex-col gap-5">
                <div className="flex flex-col gap-2">
                  <Label htmlFor="email">Email</Label>
                  <div className="relative">
                    <FiMail className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted-foreground" />
                    <Input id="email" name="email" type="email" autoComplete="email" required placeholder="you@company.com" value={values.email} onChange={handleChange} className="h-11 pl-9" />
                  </div>
                </div>
                <div className="flex flex-col gap-2">
                  <div className="flex items-center justify-between">
                    <Label htmlFor="password">Password</Label>
                    <button type="button" onClick={openForgot} className="cursor-pointer text-[13px] font-medium text-[#15803d] hover:underline">Forgot password?</button>
                  </div>
                  <PasswordInput id="password" name="password" autoComplete="current-password" required placeholder="Enter your password" value={values.password} onChange={handleChange} className="h-11" />
                </div>
                <Button type="submit" size="lg" disabled={loading} aria-busy={loading} className="mt-2 h-11 w-full rounded-xl bg-[#15803d] text-[15px] font-semibold text-white hover:bg-[#166534] aria-busy:opacity-100">
                  {loading ? <GnDots /> : 'Sign in'}
                </Button>
              </form>
            )}

            {step === 'forgot-email' && (
              <form onSubmit={sendResetCode} className="flex flex-col gap-5">
                <div className="flex flex-col gap-2">
                  <Label htmlFor="forgot-email">Email</Label>
                  <div className="relative">
                    <FiMail className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted-foreground" />
                    <Input id="forgot-email" type="email" autoComplete="email" autoFocus required placeholder="you@company.com" value={forgot.email} onChange={(e) => setForgot((f) => ({ ...f, email: e.target.value }))} className="h-11 pl-9" />
                  </div>
                </div>
                <Button type="submit" size="lg" disabled={loading || !forgot.email.trim()} className="h-11 w-full rounded-xl bg-[#15803d] font-semibold text-white hover:bg-[#166534]">
                  {loading ? <GnDots /> : 'Send code'}
                </Button>
              </form>
            )}

            {step === 'forgot-code' && (
              <form onSubmit={(e) => { e.preventDefault(); verifyResetCode(); }} className="flex flex-col gap-5">
                <OtpInput value={code} onChange={setCode} onComplete={verifyResetCode} invalid={invalid} disabled={loading} />
                <Button type="submit" size="lg" disabled={loading || code.length !== 6} className="h-11 w-full rounded-xl bg-[#15803d] font-semibold text-white hover:bg-[#166534]">
                  {loading ? <GnDots /> : 'Verify code'}
                </Button>
                <div className="flex flex-col items-center gap-2 text-[13px]">
                  <button type="button" disabled={resendIn > 0 || loading} onClick={() => sendResetCode()} className="cursor-pointer text-primary hover:underline disabled:cursor-default disabled:text-slate-400 disabled:no-underline">
                    {resendIn > 0 ? `Resend code in ${resendIn}s` : 'Didn’t get it? Resend code'}
                  </button>
                  <button type="button" onClick={() => { setCode(''); setStep('forgot-email'); }} className="cursor-pointer text-slate-600 hover:underline">Use a different email</button>
                </div>
              </form>
            )}

            {step === 'forgot-new' && (
              <form onSubmit={saveNewPassword} className="flex flex-col gap-5">
                <div className="flex flex-col gap-2">
                  <Label htmlFor="new-password">New password</Label>
                  <PasswordInput id="new-password" autoComplete="new-password" autoFocus required placeholder="At least 10 characters" value={newPass.password} onChange={(e) => setNewPass((p) => ({ ...p, password: e.target.value }))} className="h-11" />
                </div>
                <div className="flex flex-col gap-2">
                  <Label htmlFor="confirm-password">Confirm new password</Label>
                  <PasswordInput id="confirm-password" autoComplete="new-password" required placeholder="Type it again" value={newPass.confirm} onChange={(e) => setNewPass((p) => ({ ...p, confirm: e.target.value }))} className="h-11" />
                  {newPass.confirm && newPass.confirm !== newPass.password && <p className="text-xs text-red-600">The two passwords do not match.</p>}
                </div>
                <Button type="submit" size="lg" disabled={loading || !newPass.password || newPass.password !== newPass.confirm} className="h-11 w-full rounded-xl bg-[#15803d] font-semibold text-white hover:bg-[#166534]">
                  {loading ? <GnDots /> : 'Save new password'}
                </Button>
              </form>
            )}

            {step === 'forgot-done' && (
              <div className="flex flex-col items-center gap-4">
                <FiCheckCircle className="size-10 text-[#15803d]" />
                <Button type="button" size="lg" onClick={closeForgot} className="h-11 w-full rounded-xl bg-[#15803d] font-semibold text-white hover:bg-[#166534]">Back to sign in</Button>
              </div>
            )}

            {step === 'choose' && (
              <div className="flex flex-col gap-3">
                {methods.includes('totp') && <MethodCard tile="totp" title="Authenticator app" text="Use the code from Google Authenticator" onClick={() => chooseMethod('totp')} disabled={loading} />}
                {methods.includes('email') && <MethodCard tile="email" title="Email code" text={`Send a code to ${emailHint}`} onClick={() => chooseMethod('email')} disabled={loading} />}
                {methods.includes('whatsapp') && <MethodCard tile="whatsapp" title="WhatsApp code" text={`Send a code to ${whatsappHint || 'your WhatsApp'}`} onClick={() => chooseMethod('whatsapp')} disabled={loading} />}
                <div className="mt-2 flex justify-center">{back}</div>
              </div>
            )}

            {step === 'verify' && (
              <form onSubmit={(e) => { e.preventDefault(); verify(); }} className="flex flex-col gap-5">
                {useRecovery ? (
                  <Input autoFocus placeholder="XXXXX-XXXXX" value={code} onChange={(e) => setCode(e.target.value)} className="h-12 text-center font-mono text-lg tracking-widest" />
                ) : (
                  <OtpInput value={code} onChange={setCode} onComplete={verify} invalid={invalid} disabled={loading} />
                )}
                <Button type="submit" size="lg" disabled={loading || (useRecovery ? !code.trim() : code.length !== 6)} className="h-11 w-full font-semibold">
                  {loading ? <><Spinner /> Checking…</> : 'Verify and sign in'}
                </Button>
                <div className="flex flex-col items-center gap-2 text-[13px]">
                  {(method === 'email' || method === 'whatsapp') && !useRecovery && (
                    <button type="button" disabled={resendIn > 0 || loading} onClick={() => sendCode(method)} className="cursor-pointer text-primary hover:underline disabled:cursor-default disabled:text-slate-400 disabled:no-underline">
                      {resendIn > 0 ? `Resend code in ${resendIn}s` : 'Didn’t get it? Resend code'}
                    </button>
                  )}
                  {methods.length > 1 && !useRecovery && (
                    <button type="button" onClick={() => { setStep('choose'); setCode(''); }} className="cursor-pointer text-slate-600 hover:underline">
                      Use another method
                    </button>
                  )}
                  {methods.length > 0 && (
                    <button type="button" onClick={() => { setUseRecovery((v) => !v); setCode(''); }} className="inline-flex cursor-pointer items-center gap-1.5 text-slate-500 hover:underline">
                      <FiKey className="size-3.5" /> {useRecovery ? 'Use a verification code instead' : 'Lost access? Use a recovery code'}
                    </button>
                  )}
                  {back}
                </div>
              </form>
            )}

            {step === 'setup-choose' && (
              <div className="flex flex-col gap-3">
                <MethodCard tile="totp" title="Authenticator app (recommended)" text="Google Authenticator, Microsoft Authenticator or Authy" onClick={() => startSetup('totp')} disabled={loading} />
                {emailSetupAvailable && <MethodCard tile="email" title="Email code" text={`Get a code at ${emailHint} each sign-in`} onClick={() => startSetup('email')} disabled={loading} />}
                {whatsappAvailable && <MethodCard tile="whatsapp" title="WhatsApp code" text="Get a code on WhatsApp each sign-in" onClick={() => startSetup('whatsapp')} disabled={loading} />}
                <p className="mt-1 text-center text-xs text-slate-400">You can add other methods later in Settings → Two-step verification.</p>
                <div className="flex justify-center">{back}</div>
              </div>
            )}

            {step === 'setup-email' && (
              <form onSubmit={(e) => { e.preventDefault(); confirmSetup(); }} className="flex flex-col gap-5">
                <OtpInput value={code} onChange={setCode} onComplete={confirmSetup} invalid={invalid} disabled={loading} />
                <Button type="submit" size="lg" disabled={loading || code.length !== 6} className="h-11 w-full font-semibold">
                  {loading ? <><Spinner /> Checking…</> : 'Turn on and sign in'}
                </Button>
                <div className="flex flex-col items-center gap-2 text-[13px]">
                  <button type="button" disabled={resendIn > 0 || loading} onClick={() => sendCode('email', 'setup')} className="cursor-pointer text-primary hover:underline disabled:cursor-default disabled:text-slate-400 disabled:no-underline">
                    {resendIn > 0 ? `Resend code in ${resendIn}s` : 'Didn’t get it? Resend code'}
                  </button>
                  <button type="button" onClick={() => { setStep('setup-choose'); setCode(''); }} className="cursor-pointer text-slate-600 hover:underline">Choose another method</button>
                </div>
              </form>
            )}

            {step === 'setup-whatsapp-number' && (
              <form onSubmit={async (e) => { e.preventDefault(); if (await sendCode('whatsapp', 'setup')) setStep('setup-whatsapp'); }} className="flex flex-col gap-5">
                <div className="flex flex-col gap-2">
                  <Label htmlFor="wa-phone">WhatsApp number (with country code)</Label>
                  <Input id="wa-phone" type="tel" autoComplete="tel" autoFocus placeholder="+91 98765 43210" value={phone} onChange={(e) => setPhone(e.target.value)} className="h-11" />
                </div>
                <Button type="submit" size="lg" disabled={loading || phone.replace(/\D/g, '').length < 10} className="h-11 w-full font-semibold">
                  {loading ? <><Spinner /> Sending…</> : 'Send code'}
                </Button>
                <div className="flex justify-center">
                  <button type="button" onClick={() => { setStep('setup-choose'); setCode(''); }} className="cursor-pointer text-[13px] text-slate-600 hover:underline">Choose another method</button>
                </div>
              </form>
            )}

            {step === 'setup-whatsapp' && (
              <form onSubmit={(e) => { e.preventDefault(); confirmSetup(); }} className="flex flex-col gap-5">
                <OtpInput value={code} onChange={setCode} onComplete={confirmSetup} invalid={invalid} disabled={loading} />
                <Button type="submit" size="lg" disabled={loading || code.length !== 6} className="h-11 w-full font-semibold">
                  {loading ? <><Spinner /> Checking…</> : 'Turn on and sign in'}
                </Button>
                <div className="flex flex-col items-center gap-2 text-[13px]">
                  <button type="button" disabled={resendIn > 0 || loading} onClick={() => sendCode('whatsapp', 'setup')} className="cursor-pointer text-primary hover:underline disabled:cursor-default disabled:text-slate-400 disabled:no-underline">
                    {resendIn > 0 ? `Resend code in ${resendIn}s` : 'Didn’t get it? Resend code'}
                  </button>
                  <button type="button" onClick={() => { setStep('setup-whatsapp-number'); setCode(''); }} className="cursor-pointer text-slate-600 hover:underline">Change the number</button>
                </div>
              </form>
            )}

            {step === 'setup-totp' && setup && (
              <form onSubmit={(e) => { e.preventDefault(); confirmSetup(); }} className="flex flex-col gap-5">
                <ol className="flex flex-col gap-2 text-[13px] text-slate-600">
                  {['Open the app and tap + (add an account).', 'Scan this QR code, or type the key below.', 'Enter the 6-digit code the app shows.'].map((t, i) => (
                    <li key={t} className="flex items-start gap-2.5">
                      <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-primary/10 text-[11px] font-bold text-primary">{i + 1}</span>{t}
                    </li>
                  ))}
                </ol>
                <div className="flex justify-center">
                  <div className="rounded-2xl border border-slate-200 bg-white p-3 shadow-sm"><QRCodeSVG value={setup.otpauth_url} size={168} /></div>
                </div>
                <div className="flex items-center gap-2 rounded-lg bg-slate-100 px-3 py-2">
                  <code className="min-w-0 flex-1 truncate text-xs">{setup.secret}</code>
                  <Button type="button" variant="ghost" size="icon" className="size-7" onClick={() => copy(setup.secret, 'Key')} aria-label="Copy key"><FiCopy /></Button>
                </div>
                <OtpInput value={code} onChange={setCode} onComplete={confirmSetup} invalid={invalid} disabled={loading} autoFocus={false} />
                <Button type="submit" size="lg" disabled={loading || code.length !== 6} className="h-11 w-full font-semibold">
                  {loading ? <><Spinner /> Checking…</> : 'Turn on and sign in'}
                </Button>
                <div className="flex justify-center">
                  <button type="button" onClick={() => { setStep('setup-choose'); setCode(''); }} className="cursor-pointer text-[13px] text-slate-600 hover:underline">Choose another method</button>
                </div>
              </form>
            )}

            {step === 'codes' && (
              <div className="flex flex-col gap-4">
                <div className="grid grid-cols-2 gap-2 rounded-2xl border border-dashed border-slate-300 bg-slate-50 p-4 font-mono text-sm">
                  {recoveryCodes.map((c) => <span key={c} className="text-center">{c}</span>)}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <Button type="button" variant="outline" onClick={() => copy(recoveryCodes.join('\n'), 'Recovery codes')}><FiCopy /> Copy</Button>
                  <Button type="button" variant="outline" onClick={download}><FiDownload /> Download</Button>
                </div>
                <Button type="button" size="lg" className="h-11 w-full font-semibold" onClick={() => finish(pending)}>I have saved them, continue</Button>
              </div>
            )}
          </div>
        </div>

        <p className="mt-4 text-center text-xs text-slate-500 sm:mt-5 sm:text-left">
          Getnera Admin · © {YEAR} Afra Ventures Private Limited
        </p>
        </div>
      </main>
    </div>
  );
};

export default Login;
