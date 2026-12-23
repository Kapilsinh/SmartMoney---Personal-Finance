import { useState } from 'react';
import { ArrowRight, Check, Database } from 'lucide-react';

export interface OnboardingPayload {
  fullName: string;
  monthlyIncomeTarget: number;
  monthlyBudgetTarget: number;
  theme: 'light' | 'dark';
  visualStyle: 'nothing' | 'classic';
  initialAccount: {
    bankName: string;
    nickname: string;
    accountType: 'savings' | 'current' | 'cash' | 'petty_cash';
    accountLast4: string;
    balance: number;
  } | null;
  acceptTerms: boolean;
  acceptAiConsent: boolean;
  migrateLocalData: boolean;
}

interface OnboardingWizardProps {
  defaultName: string;
  email: string;
  hasLocalData: boolean;
  localSummaryText: string;
  initialTheme: 'light' | 'dark';
  initialVisualStyle: 'nothing' | 'classic';
  saving: boolean;
  error: string;
  onComplete: (payload: OnboardingPayload) => void;
}

export function OnboardingWizard({
  defaultName,
  email,
  hasLocalData,
  localSummaryText,
  initialTheme,
  initialVisualStyle,
  saving,
  error,
  onComplete,
}: OnboardingWizardProps) {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [fullName, setFullName] = useState(defaultName);
  const [incomeTarget, setIncomeTarget] = useState('');
  const [budgetTarget, setBudgetTarget] = useState('');
  const [theme, setTheme] = useState<'light' | 'dark'>(initialTheme);
  const [visualStyle, setVisualStyle] = useState<'nothing' | 'classic'>(initialVisualStyle);

  const [addAccount, setAddAccount] = useState(true);
  const [bankName, setBankName] = useState('');
  const [nickname, setNickname] = useState('');
  const [accountType, setAccountType] = useState<'savings' | 'current' | 'cash' | 'petty_cash'>('savings');
  const [accountLast4, setAccountLast4] = useState('');
  const [balance, setBalance] = useState('');

  const [acceptTerms, setAcceptTerms] = useState(true);
  const [acceptAiConsent, setAcceptAiConsent] = useState(true);
  const [migrateLocalData, setMigrateLocalData] = useState(hasLocalData);

  const handleFinish = () => {
    onComplete({
      fullName: fullName.trim() || defaultName || 'Personal Finance 360 User',
      monthlyIncomeTarget: Math.max(0, Number(incomeTarget) || 0),
      monthlyBudgetTarget: Math.max(0, Number(budgetTarget) || 0),
      theme,
      visualStyle,
      initialAccount:
        addAccount && bankName.trim()
          ? {
              bankName: bankName.trim(),
              nickname: nickname.trim() || bankName.trim(),
              accountType,
              accountLast4: accountLast4.replace(/\D/g, '').slice(0, 4),
              balance: Number(balance) || 0,
            }
          : null,
      acceptTerms,
      acceptAiConsent,
      migrateLocalData: hasLocalData && migrateLocalData,
    });
  };

  return (
    <div className="min-h-screen app-shell-bg bg-slate-50 dark:bg-slate-950 flex flex-col items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-xl nd-card bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 sm:p-8 space-y-6">
        <div className="flex items-start gap-3.5">
          <img
            src="/assets/aistudio/file_00000000221082a7873383060d41970e_39036b99.png"
            alt="SmartMoney logo"
            className="w-11 h-11 rounded-xl object-contain shrink-0 mt-0.5"
          />
          <div className="space-y-1 min-w-0">
            <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Personal Finance 360 · Step {step} of 3
            </div>
            <h1 className="font-display font-dot text-xl font-bold text-slate-900 dark:text-slate-100">
              {step === 1 && 'Set up your profile & preferences'}
              {step === 2 && 'Add your first bank or cash account'}
              {step === 3 && 'Privacy, consent & data setup'}
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Signed in as {email} · Currency INR (₹) · Language English
            </p>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2">
          {[1, 2, 3].map((n) => (
            <div
              key={n}
              className={`h-1.5 rounded-full transition-colors ${
                step >= n ? 'bg-emerald-600' : 'bg-slate-200 dark:bg-slate-800'
              }`}
            />
          ))}
        </div>

        {step === 1 && (
          <div className="space-y-4 text-xs">
            <div>
              <label className="block text-slate-600 dark:text-slate-400 mb-1">Full Name</label>
              <input
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Your full name"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-slate-600 dark:text-slate-400 mb-1">
                  Monthly Income Target (₹ Optional)
                </label>
                <input
                  type="number"
                  min="0"
                  value={incomeTarget}
                  onChange={(e) => setIncomeTarget(e.target.value)}
                  placeholder="e.g. 120000"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="block text-slate-600 dark:text-slate-400 mb-1">
                  Monthly Budget Limit (₹ Optional)
                </label>
                <input
                  type="number"
                  min="0"
                  value={budgetTarget}
                  onChange={(e) => setBudgetTarget(e.target.value)}
                  placeholder="e.g. 60000"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono tabular-nums"
                />
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-slate-600 dark:text-slate-400 mb-1">Visual Style</label>
                <select
                  value={visualStyle}
                  onChange={(e) => setVisualStyle(e.target.value as 'nothing' | 'classic')}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  <option value="nothing">Nothing Dotted (Minimalist)</option>
                  <option value="classic">Classic Clean</option>
                </select>
              </div>
              <div>
                <label className="block text-slate-600 dark:text-slate-400 mb-1">Theme</label>
                <select
                  value={theme}
                  onChange={(e) => setTheme(e.target.value as 'light' | 'dark')}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  <option value="light">Light Mode</option>
                  <option value="dark">Dark Mode</option>
                </select>
              </div>
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-4 text-xs">
            <label className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={addAccount}
                onChange={(e) => setAddAccount(e.target.checked)}
                className="rounded border-slate-300"
              />
              Add an opening bank, cash, or petty cash account now (optional)
            </label>

            {addAccount && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-600 dark:text-slate-400 mb-1">
                    Bank / Institution
                  </label>
                  <input
                    type="text"
                    value={bankName}
                    onChange={(e) => setBankName(e.target.value)}
                    placeholder="e.g. HDFC Bank, SBI, Cash"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 dark:text-slate-400 mb-1">
                    Account Label
                  </label>
                  <input
                    type="text"
                    value={nickname}
                    onChange={(e) => setNickname(e.target.value)}
                    placeholder="e.g. Primary Salary"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 dark:text-slate-400 mb-1">
                    Account Type
                  </label>
                  <select
                    value={accountType}
                    onChange={(e) =>
                      setAccountType(
                        e.target.value as 'savings' | 'current' | 'cash' | 'petty_cash'
                      )
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  >
                    <option value="savings">Savings Account</option>
                    <option value="current">Current Account</option>
                    <option value="cash">Cash in Hand</option>
                    <option value="petty_cash">Petty Cash (Work)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-slate-600 dark:text-slate-400 mb-1">
                    Last 4 Digits (Optional)
                  </label>
                  <input
                    type="text"
                    maxLength={4}
                    value={accountLast4}
                    onChange={(e) => setAccountLast4(e.target.value.replace(/\D/g, ''))}
                    placeholder="e.g. 4821"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono tabular-nums"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-slate-600 dark:text-slate-400 mb-1">
                    Current Balance (₹)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    value={balance}
                    onChange={(e) => setBalance(e.target.value)}
                    placeholder="0"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono tabular-nums"
                  />
                </div>
              </div>
            )}

            <p className="text-[11px] text-slate-500">
              Personal Finance 360 never requests or stores bank passwords, OTPs, or UPI PINs.
            </p>
          </div>
        )}

        {step === 3 && (
          <div className="space-y-4 text-xs">
            {hasLocalData && (
              <div className="rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/70 dark:bg-emerald-950/30 p-4 space-y-2">
                <div className="flex items-center gap-2 font-semibold text-emerald-800 dark:text-emerald-300">
                  <Database className="w-4 h-4" />
                  Existing local records detected
                </div>
                <p className="text-[11px] text-emerald-700 dark:text-emerald-400">
                  {localSummaryText}
                </p>
                <label className="flex items-center gap-2 text-emerald-900 dark:text-emerald-200 pt-1">
                  <input
                    type="checkbox"
                    checked={migrateLocalData}
                    onChange={(e) => setMigrateLocalData(e.target.checked)}
                    className="rounded"
                  />
                  Import these existing records into my PostgreSQL account
                </label>
              </div>
            )}

            <label className="flex items-start gap-2.5 text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={acceptTerms}
                onChange={(e) => setAcceptTerms(e.target.checked)}
                className="mt-0.5 rounded"
              />
              <span>
                I understand my data is stored securely per user account and I can export or delete all records anytime in Settings.
              </span>
            </label>

            <label className="flex items-start gap-2.5 text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={acceptAiConsent}
                onChange={(e) => setAcceptAiConsent(e.target.checked)}
                className="mt-0.5 rounded"
              />
              <span>
                Allow the AI Financial Assistant to analyze my authorized financial summary when I ask questions or upload screenshots.
              </span>
            </label>
          </div>
        )}

        {error && (
          <div className="rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/30 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-300">
            {error}
          </div>
        )}

        <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800">
          <button
            type="button"
            onClick={() => setStep((s) => (s > 1 ? ((s - 1) as 1 | 2 | 3) : 1))}
            disabled={step === 1 || saving}
            className="px-4 py-2 rounded-xl text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40"
          >
            Back
          </button>

          {step < 3 ? (
            <button
              type="button"
              onClick={() => setStep((s) => ((s + 1) as 1 | 2 | 3))}
              className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
            >
              Continue
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          ) : (
            <button
              type="button"
              disabled={!acceptTerms || saving}
              onClick={handleFinish}
              className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold disabled:opacity-50"
            >
              <Check className="w-3.5 h-3.5" />
              {saving ? 'Setting up account...' : 'Enter Personal Finance 360'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
