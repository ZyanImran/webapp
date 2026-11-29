import React, { useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  KeyRound,
  LogOut,
  Mail,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { isFirebaseConfigured } from '../../lib/firebase';
import { navigateTo } from '../../lib/router';

export function LoginView() {
  const {
    user,
    profile,
    authError,
    clearAuthError,
    signInWithGoogle,
    signInWithEmail,
    signUpWithEmail,
    sendPasswordReset,
    resendVerificationEmail,
    refreshAuthUser,
    logout,
  } = useAuth();
  const { notify } = useToast();

  const [mode, setMode] = useState<'login' | 'signup' | 'reset'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [resetSent, setResetSent] = useState(false);

  if (!isFirebaseConfigured) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="max-w-lg w-full bg-white border border-slate-200 rounded-xl p-8 shadow-sm">
          <div className="w-12 h-12 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center mb-4">
            <AlertCircle className="w-6 h-6" />
          </div>
          <h1 className="text-xl font-bold text-slate-900">Firebase Configuration Required</h1>
          <p className="text-sm text-slate-600 mt-2 leading-relaxed">
            No valid Firebase project configuration was found in{' '}
            <code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">
              firebase-applet-config.json
            </code>
            . Configure your Firebase project credentials, enable Google or Email/Password
            Authentication, and deploy <code className="font-mono text-xs">firestore.rules</code>{' '}
            before signing in.
          </p>
        </div>
      </div>
    );
  }

  // Case: Signed in via Email/Password but email not verified yet
  if (user && !user.emailVerified) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white border border-slate-200 rounded-xl p-8 shadow-sm">
          <div className="w-11 h-11 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center mb-4">
            <Mail className="w-5 h-5" />
          </div>
          <h1 className="text-lg font-bold text-slate-900">Verify Your Email Address</h1>
          <p className="text-sm text-slate-600 mt-2 leading-relaxed">
            A verification link was sent to{' '}
            <span className="font-medium text-slate-900">{user.email}</span>. Security rules
            require a verified email before accessing store inventory or POS records.
          </p>
          {authError && (
            <div className="mt-4 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
              <span>{authError}</span>
            </div>
          )}
          <div className="mt-6 flex flex-col gap-2.5">
            <button
              type="button"
              disabled={submitting}
              onClick={async () => {
                setSubmitting(true);
                try {
                  const verified = await refreshAuthUser();
                  if (verified) {
                    notify('success', 'Email verified', 'Welcome to the dashboard.');
                  } else {
                    notify('info', 'Not verified yet', 'Click the link in your inbox, then check again.');
                  }
                } catch (err) {
                  notify(
                    'error',
                    'Verification check failed',
                    err instanceof Error ? err.message : 'Please check your connection and try again.'
                  );
                } finally {
                  setSubmitting(false);
                }
              }}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors whitespace-nowrap"
            >
              <RefreshCw className="w-4 h-4" />
              I Verified My Email — Continue
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={async () => {
                setSubmitting(true);
                try {
                  await resendVerificationEmail();
                  notify('success', 'Verification sent', 'Please check your inbox and spam folder.');
                } catch (err) {
                  notify('error', 'Could not resend', err instanceof Error ? err.message : 'Try again later');
                } finally {
                  setSubmitting(false);
                }
              }}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap"
            >
              Resend Verification Email
            </button>
            <button
              type="button"
              onClick={() => void logout()}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-slate-600 hover:text-slate-900 rounded-lg transition-colors whitespace-nowrap"
            >
              <LogOut className="w-4 h-4" />
              Sign Out
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Case: Signed in & verified, but deactivated by an Admin
  if (user && profile && !profile.isActive) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white border border-slate-200 rounded-xl p-8 shadow-sm">
          <div className="w-11 h-11 rounded-xl bg-red-50 text-red-600 flex items-center justify-center mb-4">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <h1 className="text-lg font-bold text-slate-900">Staff Account Inactive</h1>
          <p className="text-sm text-slate-600 mt-2 leading-relaxed">
            Your staff account ({profile.email}) is currently disabled. Contact a shop administrator
            to reactivate access.
          </p>
          <button
            type="button"
            onClick={() => void logout()}
            className="mt-6 w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors"
          >
            <LogOut className="w-4 h-4" />
            Sign Out
          </button>
        </div>
      </div>
    );
  }

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    clearAuthError();

    if (mode === 'reset') {
      if (!email.trim()) {
        notify('error', 'Email required', 'Enter your staff account email.');
        return;
      }
      setSubmitting(true);
      try {
        await sendPasswordReset(email);
        setResetSent(true);
        notify('success', 'Reset link sent', 'Check your inbox to reset your password.');
      } catch {
        // Error surfaced via authError state
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (!email.trim() || !password) {
      notify('error', 'Missing credentials', 'Enter both email and password.');
      return;
    }
    if (mode === 'signup' && !name.trim()) {
      notify('error', 'Full name required', 'Enter your staff display name.');
      return;
    }
    if (password.length < 6) {
      notify('error', 'Weak password', 'Password must be at least 6 characters.');
      return;
    }

    setSubmitting(true);
    try {
      if (mode === 'login') {
        await signInWithEmail(email, password);
      } else {
        await signUpWithEmail(name, email, password);
        notify('success', 'Account created', 'Check your inbox to verify your email address.');
      }
    } catch {
      // Error surfaced via authError state
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col lg:flex-row">
      {/* Left Brand Column */}
      <div className="lg:w-5/12 bg-emerald-900 text-white p-8 lg:p-12 flex flex-col justify-between">
        <div className="flex items-center gap-3">
          <img
            src="/src/assets/images/grocery_shop_logo_1795655564420.jpg"
            alt="Smart Grocery Shop Logo"
            referrerPolicy="no-referrer"
            className="w-10 h-10 rounded-lg object-cover bg-white p-0.5"
          />
          <span className="text-lg font-bold tracking-tight">Smart Grocery Suite</span>
        </div>

        <div className="my-10 lg:my-0 max-w-md">
          <h1 className="text-3xl font-bold tracking-tight leading-tight text-balance">
            Real-time POS, inventory ledger, and financial control for modern grocery retail.
          </h1>
          <p className="text-emerald-100/85 text-sm mt-4 leading-relaxed">
            Built on Cloud Firestore transactions to prevent overselling, track supplier payables,
            and enforce strict role-based permissions across Admins, Managers, and Cashiers.
          </p>

          <div className="mt-8 grid grid-cols-1 gap-3 text-sm text-emerald-50">
            <div className="flex items-center gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-300 shrink-0" />
              <span>Atomic POS stock deduction &amp; PDF/print invoicing</span>
            </div>
            <div className="flex items-center gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-300 shrink-0" />
              <span>Multi-item supplier purchases &amp; immutable stock logs</span>
            </div>
            <div className="flex items-center gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-300 shrink-0" />
              <span>Gross profit analytics &amp; CSV reporting in BDT (৳)</span>
            </div>
          </div>
        </div>

        <div className="text-xs text-emerald-200/70">
          Timezone: Asia/Dhaka · Default Currency: Bangladeshi Taka (৳ BDT)
        </div>
      </div>

      {/* Right Auth Form Column */}
      <div className="flex-1 flex items-center justify-center p-6 sm:p-10">
        <div className="max-w-md w-full bg-white border border-slate-200 rounded-xl p-8 shadow-sm">
          <button
            type="button"
            onClick={() => navigateTo('/')}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 hover:text-emerald-800 mb-4"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back to Storefront
          </button>

          <div className="mb-6">
            <h2 className="text-xl font-bold text-slate-900">
              {mode === 'login'
                ? 'Staff Sign In'
                : mode === 'signup'
                ? 'Create Staff Account'
                : 'Reset Staff Password'}
            </h2>
            <p className="text-sm text-slate-500 mt-1">
              {mode === 'login'
                ? 'Sign in with your authorized staff account to continue.'
                : mode === 'signup'
                ? 'Staff accounts must be pre-invited by an Admin in Settings; uninvited signups default to Storefront Customer access.'
                : 'Enter your staff email address to receive a password reset link.'}
            </p>
          </div>

          {authError && (
            <div className="mb-5 p-3.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800 flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
              <span>{authError}</span>
            </div>
          )}

          {resetSent && mode === 'reset' && (
            <div className="mb-5 p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-start gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              <span>Password reset email sent to {email}.</span>
            </div>
          )}

          {/* Primary Google Sign-In */}
          <button
            type="button"
            disabled={submitting}
            onClick={async () => {
              setSubmitting(true);
              try {
                await signInWithGoogle();
              } catch {
                // handled in authError
              } finally {
                setSubmitting(false);
              }
            }}
            className="w-full inline-flex items-center justify-center gap-2.5 px-4 py-2.5 text-sm font-medium text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap"
          >
            <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#4285F4"
                d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
              />
              <path
                fill="#34A853"
                d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
              />
              <path
                fill="#FBBC05"
                d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
              />
              <path
                fill="#EA4335"
                d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
              />
            </svg>
            Continue with Google
          </button>

          <div className="relative my-6">
            <div className="absolute inset-0 flex items-center">
              <div className="w-full border-t border-slate-200" />
            </div>
            <div className="relative flex justify-center text-xs">
              <span className="bg-white px-3 text-slate-400">or with email &amp; password</span>
            </div>
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg mb-5">
            <button
              type="button"
              onClick={() => {
                clearAuthError();
                setResetSent(false);
                setMode('login');
              }}
              className={`flex-1 py-1.5 text-xs font-medium rounded-md transition-colors ${
                mode === 'login'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                clearAuthError();
                setResetSent(false);
                setMode('signup');
              }}
              className={`flex-1 py-1.5 text-xs font-medium rounded-md transition-colors ${
                mode === 'signup'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Register Staff
            </button>
          </div>

          <form onSubmit={handleEmailSubmit} className="space-y-4">
            {mode === 'signup' && (
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Full Name
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Tariqul Islam"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Email Address
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="staff@shop.com"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
              />
            </div>

            {mode !== 'reset' && (
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-medium text-slate-700">
                    Password
                  </label>
                  {mode === 'login' && (
                    <button
                      type="button"
                      onClick={() => {
                        clearAuthError();
                        setResetSent(false);
                        setMode('reset');
                      }}
                      className="text-xs font-medium text-emerald-700 hover:underline"
                    >
                      Forgot password?
                    </button>
                  )}
                </div>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Minimum 6 characters"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
            >
              <KeyRound className="w-4 h-4" />
              {submitting
                ? 'Authenticating...'
                : mode === 'login'
                ? 'Sign In with Email'
                : mode === 'signup'
                ? 'Create Staff Account'
                : 'Send Reset Email'}
            </button>
          </form>

          <p className="mt-5 text-[11px] text-slate-400 leading-relaxed">
            Note: Google Sign-In is pre-enabled. To use Email/Password sign-in, ensure the
            Email/Password provider is enabled in Firebase Console → Authentication → Sign-in method.
          </p>
        </div>
      </div>
    </div>
  );
}
