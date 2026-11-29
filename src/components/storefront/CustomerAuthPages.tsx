import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  KeyRound,
  LogOut,
  Mail,
  RefreshCw,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { navigateTo } from '../../lib/router';
import { StorefrontLayout } from './StorefrontLayout';

interface CustomerAuthPagesProps {
  mode: 'login' | 'signup' | 'forgot-password';
}

export function CustomerAuthPages({ mode }: CustomerAuthPagesProps) {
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

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [resetSent, setResetSent] = useState(false);

  useEffect(() => {
    clearAuthError();
    setResetSent(false);
  }, [mode, clearAuthError]);

  useEffect(() => {
    if (user && user.emailVerified && profile) {
      navigateTo('/account', { replace: true });
    }
  }, [user, profile]);

  if (user && !user.emailVerified) {
    return (
      <StorefrontLayout>
        <div className="max-w-md mx-auto px-4 py-14">
          <div className="bg-white border border-[#E5E7EB] rounded-3xl p-8 shadow-xs">
            <div className="w-11 h-11 rounded-2xl bg-[#E9F8EF] text-[#087A45] flex items-center justify-center mb-4">
              <Mail className="w-5 h-5" />
            </div>
            <h1 className="font-display text-xl font-bold text-[#17251D]">Verify Your Email</h1>
            <p className="text-sm text-[#64748B] mt-2 leading-relaxed">
              We sent a verification link to{' '}
              <span className="font-semibold text-[#17251D]">{user.email}</span>. Verify your email
              to continue to checkout and order tracking.
            </p>
            <div className="mt-6 space-y-2.5">
              <button
                type="button"
                disabled={submitting}
                onClick={async () => {
                  setSubmitting(true);
                  try {
                    const ok = await refreshAuthUser();
                    if (ok) {
                      notify('success', 'Email verified', 'Welcome to Freshly Smart Groceries.');
                    } else {
                      notify('info', 'Pending verification', 'Click the link in your inbox, then tap Continue.');
                    }
                  } finally {
                    setSubmitting(false);
                  }
                }}
                className="w-full inline-flex items-center justify-center gap-2 py-3 rounded-xl bg-[#087A45] hover:bg-[#075B35] text-white text-sm font-semibold"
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
                    notify('success', 'Sent', 'Check your inbox or spam folder.');
                  } catch (err) {
                    notify('error', 'Failed', err instanceof Error ? err.message : 'Try again');
                  } finally {
                    setSubmitting(false);
                  }
                }}
                className="w-full py-2.5 rounded-xl border border-[#E5E7EB] text-xs font-semibold text-[#17251D] hover:bg-[#F5F3ED]"
              >
                Resend Verification Email
              </button>
              <button
                type="button"
                onClick={() => void logout()}
                className="w-full inline-flex items-center justify-center gap-1.5 py-2 text-xs text-[#64748B] hover:text-[#17251D]"
              >
                <LogOut className="w-3.5 h-3.5" />
                Sign Out
              </button>
            </div>
          </div>
        </div>
      </StorefrontLayout>
    );
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    clearAuthError();
    if (!email.trim()) return;

    setSubmitting(true);
    try {
      if (mode === 'forgot-password') {
        await sendPasswordReset(email);
        setResetSent(true);
        notify('success', 'Reset link sent', 'Check your email inbox to reset your password.');
      } else if (mode === 'login') {
        await signInWithEmail(email, password);
      } else {
        if (!name.trim()) {
          notify('error', 'Full name required', 'Please enter your name.');
          return;
        }
        await signUpWithEmail(name, email, password);
        notify('success', 'Account created', 'Check your inbox to verify your email.');
      }
    } catch {
      // authError handles messaging
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <StorefrontLayout>
      <div className="max-w-md mx-auto px-4 py-12 sm:py-16">
        <div className="bg-white border border-[#E5E7EB] rounded-3xl p-8 shadow-[0_14px_38px_rgba(23,37,29,0.04)]">
          <h1 className="font-display text-2xl font-bold text-[#17251D]">
            {mode === 'login'
              ? 'Welcome Back'
              : mode === 'signup'
              ? 'Create Your Account'
              : 'Reset Password'}
          </h1>
          <p className="text-sm text-[#64748B] mt-1">
            {mode === 'login'
              ? 'Sign in to access your saved cart, wishlist, and order updates.'
              : mode === 'signup'
              ? 'Shop fresher groceries with one-tap reordering and order tracking.'
              : 'Enter your email address and we will send a password reset link.'}
          </p>

          {authError && (
            <div className="mt-5 p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
              <span>{authError}</span>
            </div>
          )}

          {resetSent && mode === 'forgot-password' && (
            <div className="mt-5 p-3.5 rounded-xl bg-[#E9F8EF] border border-[#087A45]/20 text-xs text-[#075B35] flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-[#087A45] shrink-0 mt-0.5" />
              <span>Password reset email sent to {email}. Check your inbox.</span>
            </div>
          )}

          {mode !== 'forgot-password' && (
            <>
              <button
                type="button"
                disabled={submitting}
                onClick={async () => {
                  setSubmitting(true);
                  try {
                    await signInWithGoogle();
                  } catch {
                    // handled
                  } finally {
                    setSubmitting(false);
                  }
                }}
                className="mt-6 w-full inline-flex items-center justify-center gap-2.5 py-2.5 px-4 rounded-xl border border-[#E5E7EB] bg-white hover:bg-[#F5F3ED] text-sm font-medium text-[#17251D] transition-colors"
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
                  <div className="w-full border-t border-[#E5E7EB]" />
                </div>
                <div className="relative flex justify-center text-xs">
                  <span className="bg-white px-3 text-[#64748B]">or continue with email</span>
                </div>
              </div>
            </>
          )}

          <form onSubmit={handleSubmit} className="space-y-4 mt-4">
            {mode === 'signup' && (
              <div>
                <label className="block text-xs font-medium text-[#17251D] mb-1">Full Name</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Your full name"
                  className="w-full px-3.5 py-2.5 text-sm border border-[#E5E7EB] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#087A45]/20 focus:border-[#087A45]"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-[#17251D] mb-1">Email Address</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full px-3.5 py-2.5 text-sm border border-[#E5E7EB] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#087A45]/20 focus:border-[#087A45]"
              />
            </div>

            {mode !== 'forgot-password' && (
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-medium text-[#17251D]">Password</label>
                  {mode === 'login' && (
                    <button
                      type="button"
                      onClick={() => navigateTo('/forgot-password')}
                      className="text-xs font-medium text-[#087A45] hover:underline"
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
                  className="w-full px-3.5 py-2.5 text-sm border border-[#E5E7EB] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#087A45]/20 focus:border-[#087A45]"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full inline-flex items-center justify-center gap-2 py-3 rounded-xl bg-[#087A45] hover:bg-[#075B35] disabled:opacity-60 text-white text-sm font-semibold transition-colors"
            >
              <KeyRound className="w-4 h-4" />
              {submitting
                ? 'Please wait...'
                : mode === 'login'
                ? 'Sign In'
                : mode === 'signup'
                ? 'Create Account'
                : 'Send Reset Link'}
            </button>
          </form>

          <div className="mt-6 pt-5 border-t border-[#E5E7EB] text-center text-xs text-[#64748B] space-y-2">
            {mode === 'login' && (
              <p>
                New to Freshly Smart Groceries?{' '}
                <button
                  type="button"
                  onClick={() => navigateTo('/signup')}
                  className="font-semibold text-[#087A45] hover:underline"
                >
                  Create an account
                </button>
              </p>
            )}
            {mode === 'signup' && (
              <p>
                Already have an account?{' '}
                <button
                  type="button"
                  onClick={() => navigateTo('/login')}
                  className="font-semibold text-[#087A45] hover:underline"
                >
                  Sign In
                </button>
              </p>
            )}
            {mode === 'forgot-password' && (
              <p>
                Remembered your password?{' '}
                <button
                  type="button"
                  onClick={() => navigateTo('/login')}
                  className="font-semibold text-[#087A45] hover:underline"
                >
                  Back to Sign In
                </button>
              </p>
            )}
          </div>
        </div>
      </div>
    </StorefrontLayout>
  );
}
