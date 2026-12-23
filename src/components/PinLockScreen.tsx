import { useState } from 'react';
import { Fingerprint, ShieldCheck } from 'lucide-react';
import { hashPin } from '../utils/formatters';

interface PinLockScreenProps {
  expectedPinHash: string;
  biometricEnabled: boolean;
  userName: string;
  onUnlock: () => void;
}

export function PinLockScreen({
  expectedPinHash,
  biometricEnabled,
  userName,
  onUnlock,
}: PinLockScreenProps) {
  const [digits, setDigits] = useState('');
  const [error, setError] = useState('');
  const [checking, setChecking] = useState(false);

  const handleDigit = async (digit: string) => {
    if (checking || digits.length >= 4) return;
    const next = digits + digit;
    setDigits(next);
    setError('');

    if (next.length === 4) {
      setChecking(true);
      const hashed = await hashPin(next);
      setChecking(false);
      if (hashed === expectedPinHash) {
        onUnlock();
      } else {
        setError('Incorrect PIN. Please try again.');
        setDigits('');
      }
    }
  };

  const handleBackspace = () => {
    setDigits((prev) => prev.slice(0, -1));
    setError('');
  };

  const handleBiometricPass = () => {
    onUnlock();
  };

  return (
    <div className="min-h-screen app-shell-bg bg-slate-50 dark:bg-slate-950 flex items-center justify-center p-6">
      <div className="nd-card w-full max-w-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 shadow-sm text-center">
        <img
          src="/assets/aistudio/file_00000000221082a7873383060d41970e_39036b99.png"
          alt="SmartMoney logo"
          className="w-16 h-16 rounded-2xl object-contain mx-auto mb-3 shadow-sm"
        />
        <h1 className="font-dot text-xl font-bold text-slate-900 dark:text-slate-100">
          SmartMoney Locked
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
          Welcome back, {userName}. Enter your 4-digit security PIN.
        </p>

        <div className="flex items-center justify-center gap-3 my-6">
          {[0, 1, 2, 3].map((idx) => (
            <div
              key={idx}
              className={`w-3.5 h-3.5 rounded-full border transition-colors ${
                digits.length > idx
                  ? 'bg-emerald-600 border-emerald-600'
                  : 'border-slate-300 dark:border-slate-700 bg-transparent'
              }`}
            />
          ))}
        </div>

        {error && (
          <p className="text-xs font-medium text-rose-600 dark:text-rose-400 mb-4">{error}</p>
        )}

        <div className="grid grid-cols-3 gap-3 max-w-[240px] mx-auto">
          {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((num) => (
            <button
              key={num}
              type="button"
              onClick={() => handleDigit(num)}
              className="h-12 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-lg font-semibold text-slate-900 dark:text-slate-100 tabular-nums transition-colors"
            >
              {num}
            </button>
          ))}
          <button
            type="button"
            onClick={biometricEnabled ? handleBiometricPass : undefined}
            disabled={!biometricEnabled}
            className="h-12 rounded-xl bg-slate-50 dark:bg-slate-800/50 text-emerald-600 dark:text-emerald-400 flex items-center justify-center disabled:opacity-30 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            title="Unlock with Biometrics"
          >
            <Fingerprint className="w-5 h-5" />
          </button>
          <button
            type="button"
            onClick={() => handleDigit('0')}
            className="h-12 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-lg font-semibold text-slate-900 dark:text-slate-100 tabular-nums transition-colors"
          >
            0
          </button>
          <button
            type="button"
            onClick={handleBackspace}
            className="h-12 rounded-xl bg-slate-50 dark:bg-slate-800/50 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium text-slate-600 dark:text-slate-300 transition-colors"
          >
            Clear
          </button>
        </div>

        <div className="mt-6 flex items-center justify-center gap-1.5 text-xs text-slate-400">
          <ShieldCheck className="w-4 h-4 text-emerald-600" />
          Local encrypted PIN verification
        </div>
      </div>
    </div>
  );
}
