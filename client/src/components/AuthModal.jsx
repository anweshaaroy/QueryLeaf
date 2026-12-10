import { useEffect, useRef, useState } from 'react';
import {
  X,
  Leaf,
  Loader2,
  AlertCircle,
  ShieldCheck,
  KeyRound,
  Copy,
  Check,
  Mail,
  Lock,
  User,
  Eye,
  EyeOff,
} from 'lucide-react';
import {
  loginUser,
  registerUser,
  resetPassword,
  googleLogin,
  extractErrorMessage,
} from '../services/api.js';

const GOOGLE_CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID || '';

export default function AuthModal({
  isOpen,
  onClose,
  onAuthSuccess,
  googleAuthEnabled = false,
}) {
  const [mode, setMode] = useState('login'); // 'login' | 'register' | 'reset'
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [recoveryCode, setRecoveryCode] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [issuedRecovery, setIssuedRecovery] = useState(null); // { code, title, pendingResult }
  const [copiedRecovery, setCopiedRecovery] = useState(false);

  const googleBtnRef = useRef(null);
  const showGoogleBtn = Boolean(GOOGLE_CLIENT_ID && googleAuthEnabled && mode !== 'reset' && !issuedRecovery);

  useEffect(() => {
    if (!isOpen || !showGoogleBtn || !googleBtnRef.current) return;

    const renderGoogle = () => {
      if (!window.google?.accounts?.id || !googleBtnRef.current) return;
      window.google.accounts.id.initialize({
        client_id: GOOGLE_CLIENT_ID,
        callback: async (resp) => {
          if (!resp?.credential) return;
          setLoading(true);
          setError(null);
          try {
            const result = await googleLogin(resp.credential);
            onAuthSuccess(result);
            onClose();
          } catch (err) {
            setError(extractErrorMessage(err, 'Google Sign-In failed.'));
          } finally {
            setLoading(false);
          }
        },
      });
      googleBtnRef.current.innerHTML = '';
      window.google.accounts.id.renderButton(googleBtnRef.current, {
        theme: 'filled_black',
        size: 'large',
        width: '100%',
        text: mode === 'register' ? 'signup_with' : 'signin_with',
      });
    };

    if (window.google?.accounts?.id) {
      renderGoogle();
      return;
    }

    const existingScript = document.getElementById('google-gsi-script');
    if (!existingScript) {
      const script = document.createElement('script');
      script.id = 'google-gsi-script';
      script.src = 'https://accounts.google.com/gsi/client';
      script.async = true;
      script.defer = true;
      script.onload = renderGoogle;
      document.head.appendChild(script);
    } else {
      existingScript.addEventListener('load', renderGoogle);
      return () => existingScript.removeEventListener('load', renderGoogle);
    }
  }, [isOpen, showGoogleBtn, mode, onAuthSuccess, onClose]);

  if (!isOpen) return null;

  const resetForm = () => {
    setName('');
    setEmail('');
    setPassword('');
    setRecoveryCode('');
    setError(null);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      if (mode === 'reset') {
        const res = await resetPassword({
          email,
          recoveryCode,
          newPassword: password,
        });
        setIssuedRecovery({
          code: res.newRecoveryCode,
          title: 'Password Reset Successful',
          subtitle: 'Save your rotated Recovery Key below, then sign in with your new password.',
          pendingResult: null,
        });
        resetForm();
        return;
      }

      const result =
        mode === 'register'
          ? await registerUser({ name, email, password })
          : await loginUser({ email, password });

      if (mode === 'register' && result.recoveryCode) {
        setIssuedRecovery({
          code: result.recoveryCode,
          title: 'Account Created! Save Recovery Key',
          subtitle: 'Keep this 1-time Recovery Key safe in case you ever forget your password.',
          pendingResult: result,
        });
        resetForm();
        return;
      }

      resetForm();
      onAuthSuccess(result);
      onClose();
    } catch (err) {
      setError(extractErrorMessage(err, 'Authentication failed.'));
    } finally {
      setLoading(false);
    }
  };

  const handleCopyRecovery = async () => {
    if (!issuedRecovery?.code) return;
    try {
      await navigator.clipboard.writeText(issuedRecovery.code);
      setCopiedRecovery(true);
      setTimeout(() => setCopiedRecovery(false), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleFinishRecoveryScreen = () => {
    const pending = issuedRecovery?.pendingResult;
    setIssuedRecovery(null);
    if (pending) {
      onAuthSuccess(pending);
      onClose();
    } else {
      setMode('login');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Account Authentication"
    >
      <div className="w-full max-w-md overflow-hidden rounded-2xl border border-slate-800 bg-slate-900 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-800 px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-400 ring-1 ring-emerald-500/30">
              <Leaf className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-100">
                {issuedRecovery
                  ? issuedRecovery.title
                  : mode === 'login'
                    ? 'Sign In to QueryLeaf'
                    : mode === 'register'
                      ? 'Create QueryLeaf Account'
                      : 'Reset Password'}
              </h3>
              <p className="text-xs text-slate-400">
                {issuedRecovery
                  ? 'Zero-SMTP self-service account recovery'
                  : 'Save your PDFs & chat history permanently'}
              </p>
            </div>
          </div>
          {!issuedRecovery && (
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-slate-200"
              aria-label="Close modal"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        {issuedRecovery ? (
          <div className="space-y-4 p-5">
            <p className="text-xs leading-relaxed text-slate-300">{issuedRecovery.subtitle}</p>
            <div className="flex items-center justify-between rounded-xl border border-emerald-500/40 bg-slate-950 px-4 py-3">
              <code className="font-mono text-base font-bold tracking-wider text-emerald-300">
                {issuedRecovery.code}
              </code>
              <button
                type="button"
                onClick={handleCopyRecovery}
                className="inline-flex items-center gap-1 rounded-lg bg-emerald-500/15 px-2.5 py-1.5 text-xs font-medium text-emerald-300 hover:bg-emerald-500/25"
              >
                {copiedRecovery ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                {copiedRecovery ? 'Copied' : 'Copy'}
              </button>
            </div>
            <button
              type="button"
              onClick={handleFinishRecoveryScreen}
              className="w-full rounded-xl bg-emerald-500 py-2.5 text-sm font-semibold text-slate-950 hover:bg-emerald-400"
            >
              {issuedRecovery.pendingResult ? 'Continue to Workspace' : 'Back to Sign In'}
            </button>
          </div>
        ) : (
          <>
            {/* Mode Switcher */}
            <div className="grid grid-cols-3 gap-1.5 border-b border-slate-800 bg-slate-950/40 px-5 py-2.5">
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setError(null);
                }}
                className={`rounded-lg py-1.5 text-xs font-semibold transition ${
                  mode === 'login'
                    ? 'bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/40'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('register');
                  setError(null);
                }}
                className={`rounded-lg py-1.5 text-xs font-semibold transition ${
                  mode === 'register'
                    ? 'bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/40'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Register
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('reset');
                  setError(null);
                }}
                className={`rounded-lg py-1.5 text-xs font-semibold transition ${
                  mode === 'reset'
                    ? 'bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/40'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Forgot?
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4 p-5">
              {mode !== 'reset' && (
                <div className="flex items-start gap-2 rounded-xl border border-emerald-500/20 bg-emerald-500/10 p-3 text-[11px] leading-relaxed text-emerald-200">
                  <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                  <span>
                    Any PDFs and chats currently in your Guest workspace will automatically transfer to your account.
                  </span>
                </div>
              )}

              {showGoogleBtn && (
                <div className="space-y-3">
                  <div ref={googleBtnRef} className="flex justify-center" />
                  <div className="relative flex items-center py-1">
                    <div className="flex-grow border-t border-slate-800" />
                    <span className="mx-3 text-[10px] font-semibold tracking-wider text-slate-500 uppercase">
                      or with email
                    </span>
                    <div className="flex-grow border-t border-slate-800" />
                  </div>
                </div>
              )}

              {mode === 'register' && (
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-300">Full Name</label>
                  <div className="relative">
                    <User className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-500" />
                    <input
                      type="text"
                      required
                      minLength={2}
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Anwesha Roy"
                      className="w-full rounded-xl border border-slate-700 bg-slate-950 py-2.5 pr-3.5 pl-10 text-sm text-slate-100 placeholder-slate-500 focus:border-emerald-500 focus:outline-none"
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-300">Email Address</label>
                <div className="relative">
                  <Mail className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-500" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 py-2.5 pr-3.5 pl-10 text-sm text-slate-100 placeholder-slate-500 focus:border-emerald-500 focus:outline-none"
                  />
                </div>
              </div>

              {mode === 'reset' && (
                <div>
                  <label className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-slate-300">
                    <KeyRound className="h-3.5 w-3.5 text-emerald-400" />
                    Recovery Key
                  </label>
                  <input
                    type="text"
                    required
                    value={recoveryCode}
                    onChange={(e) => setRecoveryCode(e.target.value)}
                    placeholder="XXXX-XXXX-XXXX"
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 font-mono text-sm text-slate-100 uppercase placeholder-slate-500 focus:border-emerald-500 focus:outline-none"
                  />
                </div>
              )}

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-300">
                  {mode === 'reset' ? 'New Password' : 'Password'}
                </label>
                <div className="relative">
                  <Lock className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-500" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="At least 6 characters"
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 py-2.5 pr-10 pl-10 text-sm text-slate-100 placeholder-slate-500 focus:border-emerald-500 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute top-1/2 right-3 -translate-y-1/2 rounded p-1 text-slate-400 hover:text-slate-200"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              {error && (
                <div className="flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-300">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
                  <span>{error}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 py-3 text-sm font-semibold text-slate-950 shadow-lg shadow-emerald-500/15 transition hover:bg-emerald-400 disabled:opacity-50"
              >
                {loading && <Loader2 className="h-4 w-4 animate-spin" />}
                {mode === 'login'
                  ? 'Sign In'
                  : mode === 'register'
                    ? 'Create Account'
                    : 'Reset Password'}
              </button>

              <p className="border-t border-slate-800/80 pt-3 text-center text-[11px] text-slate-500">
                Secured with bcrypt hashing &amp; HttpOnly JWT session cookies
              </p>
            </form>
          </>
        )}
      </div>
    </div>
  );
}
