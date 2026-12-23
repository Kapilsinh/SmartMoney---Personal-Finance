import { useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { signInWithGoogle } from '../lib/firebase';

export interface AuthenticatedUser {
  id: string;
  name: string;
  email: string;
  avatarUrl?: string;
  provider: 'firebase';
}

interface AuthScreenProps {
  onAuthenticated: (token: string, user: AuthenticatedUser) => void;
}

export function AuthScreen({ onAuthenticated }: AuthScreenProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleGoogleSignIn = async () => {
    setError('');
    setLoading(true);
    try {
      const cred = await signInWithGoogle();
      const token = await cred.user.getIdToken();
      onAuthenticated(token, {
        id: cred.user.uid,
        name: cred.user.displayName || cred.user.email?.split('@')[0] || 'Personal Finance 360 User',
        email: cred.user.email || '',
        avatarUrl: cred.user.photoURL || undefined,
        provider: 'firebase',
      });
    } catch (err: unknown) {
      const code =
        err && typeof err === 'object' && 'code' in err ? String((err as { code?: string }).code) : '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        setError('Sign-in was cancelled. Click below to try again.');
      } else if (code === 'auth/popup-blocked') {
        setError('Popup was blocked by your browser. Please allow popups for this site and retry.');
      } else {
        setError(
          err instanceof Error
            ? err.message
            : 'Unable to sign in right now. Please try again.'
        );
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen app-shell-bg bg-slate-50 dark:bg-slate-950 flex flex-col items-center justify-center p-6">
      <div className="w-full max-w-md nd-card bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-8 space-y-6">
        <div className="space-y-3 text-center">
          <img
            src="/assets/aistudio/file_00000000221082a7873383060d41970e_39036b99.png"
            alt="SmartMoney – Personal Budget & Investment Tracker"
            className="w-20 h-20 rounded-2xl object-contain mx-auto shadow-sm"
          />
          <h1 className="font-display font-dot text-2xl font-extrabold tracking-tight text-slate-900 dark:text-slate-100">
            Personal Finance 360
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
            Private, multi-user personal &amp; family wealth management for India. Track income, expenses, budgets, mutual funds, stocks, crypto, loans, notes, and net worth in one place.
          </p>
        </div>

        <div className="space-y-2 pt-1 text-[11px] text-slate-500 dark:text-slate-400 border-y border-slate-100 dark:border-slate-800 py-4">
          <div className="flex items-start gap-2.5">
            <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
            <span>
              Secured with Google Sign-In and strict per-user database isolation. We never ask for or store banking passwords, OTPs, or UPI PINs.
            </span>
          </div>
        </div>

        {error && (
          <div className="rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/30 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-300">
            {error}
          </div>
        )}

        <button
          type="button"
          onClick={handleGoogleSignIn}
          disabled={loading}
          className="w-full inline-flex items-center justify-center gap-3 px-5 py-3 rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:hover:bg-white text-white dark:text-slate-900 text-sm font-semibold transition-colors disabled:opacity-60"
        >
          <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
            <path
              fill="currentColor"
              d="M21.35 11.1h-9.18v2.73h5.51c-.24 1.27-.96 2.35-2.04 3.07v2.55h3.3c1.93-1.78 3.04-4.4 3.04-7.5 0-.6-.05-1.18-.15-1.74z"
            />
            <path
              fill="currentColor"
              d="M12.17 21c2.76 0 5.08-.91 6.77-2.48l-3.3-2.55c-.92.62-2.09.99-3.47.99-2.67 0-4.93-1.8-5.74-4.22H3.03v2.64A10.2 10.2 0 0 0 12.17 21z"
            />
            <path
              fill="currentColor"
              d="M6.43 12.74a6.1 6.1 0 0 1 0-3.88V6.22H3.03a10.2 10.2 0 0 0 0 9.16l3.4-2.64z"
            />
            <path
              fill="currentColor"
              d="M12.17 4.64c1.5 0 2.85.52 3.91 1.53l2.93-2.93C17.24 1.6 14.92.6 12.17.6A10.2 10.2 0 0 0 3.03 6.22l3.4 2.64c.81-2.42 3.07-4.22 5.74-4.22z"
            />
          </svg>
          {loading ? 'Signing in...' : 'Continue with Google'}
        </button>

        <p className="text-center text-[11px] text-slate-400">
          INR default · English · Hosted PostgreSQL storage
        </p>
      </div>
    </div>
  );
}
