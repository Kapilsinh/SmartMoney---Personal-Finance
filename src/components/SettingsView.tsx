import { useState } from 'react';
import {
  Building2,
  DatabaseBackup,
  Download,
  Lock,
  Moon,
  Plus,
  Sun,
  Trash2,
  Upload,
} from 'lucide-react';
import type { BankAccount, SmartMoneyDatabase } from '../types/finance';
import { normalizeDatabase } from '../services/storage';
import { createId, formatINR, hashPin } from '../utils/formatters';

interface SettingsViewProps {
  db: SmartMoneyDatabase;
  masked: boolean;
  authToken: string;
  authEmail: string;
  onSignOut: () => void;
  onUpdateDatabase: (updater: (prev: SmartMoneyDatabase) => SmartMoneyDatabase) => void;
  onToggleTheme: () => void;
  onToggleVisualStyle?: () => void;
  onToggleMask: () => void;
  onStartFreshBlank: () => void;
}

export function SettingsView({
  db,
  masked,
  authToken,
  authEmail,
  onSignOut,
  onUpdateDatabase,
  onToggleTheme,
  onToggleVisualStyle,
  onToggleMask,
  onStartFreshBlank,
}: SettingsViewProps) {
  const user = db.users[0];
  const [profileName, setProfileName] = useState(user?.name || '');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [passwordStatus, setPasswordStatus] = useState('');
  const [newPin, setNewPin] = useState('');
  const [pinStatus, setPinStatus] = useState('');

  // Bank Account Form
  const [bankName, setBankName] = useState('');
  const [nickname, setNickname] = useState('');
  const [last4, setLast4] = useState('');
  const [accType, setAccType] = useState<BankAccount['accountType']>('savings');
  const [accScope, setAccScope] = useState<'personal' | 'professional'>('personal');
  const [balance, setBalance] = useState('');

  // Custom Category
  const [newCat, setNewCat] = useState('');
  const [backupMessage, setBackupMessage] = useState('');

  const handleSaveProfile = (e: React.FormEvent) => {
    e.preventDefault();
    if (!profileName.trim()) return;
    onUpdateDatabase((prev) => ({
      ...prev,
      users: prev.users.map((u, i) =>
        i === 0 ? { ...u, name: profileName.trim(), updatedAt: new Date().toISOString() } : u
      ),
    }));
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordStatus('');
    if (newPassword.length < 8) {
      setPasswordStatus('New password must be at least 8 characters.');
      return;
    }
    try {
      const res = await fetch('/api/auth/change-password', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      const data = await res.json();
      if (!res.ok) {
        setPasswordStatus(data.error || 'Could not update password.');
        return;
      }
      setCurrentPassword('');
      setNewPassword('');
      setPasswordStatus('Account password updated successfully.');
    } catch {
      setPasswordStatus('Network error updating password.');
    }
  };

  const handleSetPin = async () => {
    if (!/^\d{4}$/.test(newPin)) {
      setPinStatus('Enter a 4-digit numeric PIN.');
      return;
    }
    const hashed = await hashPin(newPin);
    onUpdateDatabase((prev) => ({
      ...prev,
      users: prev.users.map((u, i) =>
        i === 0 ? { ...u, pinHash: hashed, pinEnabled: true, updatedAt: new Date().toISOString() } : u
      ),
    }));
    setNewPin('');
    setPinStatus('4-digit security PIN enabled.');
  };

  const handleDisablePin = () => {
    onUpdateDatabase((prev) => ({
      ...prev,
      users: prev.users.map((u, i) =>
        i === 0 ? { ...u, pinHash: null, pinEnabled: false, updatedAt: new Date().toISOString() } : u
      ),
    }));
    setPinStatus('PIN lock disabled.');
  };

  const handleAddAccount = (e: React.FormEvent) => {
    e.preventDefault();
    const resolvedLast4 =
      accType === 'petty_cash' && !/^\d{4}$/.test(last4) ? 'CASH' : last4;
    if (!bankName.trim() || !nickname.trim() || (!/^\d{4}$/.test(resolvedLast4) && resolvedLast4 !== 'CASH')) {
      return;
    }
    const now = new Date().toISOString();
    const resolvedScope =
      accType === 'petty_cash' ? 'professional' : accScope;
    const acct: BankAccount = {
      id: createId('acc'),
      userId: user?.id || 'usr_local_owner',
      bankName: bankName.trim(),
      nickname: nickname.trim(),
      accountLast4: resolvedLast4,
      accountType: accType,
      accountScope: resolvedScope,
      balance: Number(balance) || 0,
      smsSenderHints: [bankName.trim().split(' ')[0].toUpperCase()],
      createdAt: now,
      updatedAt: now,
    };
    onUpdateDatabase((prev) => ({
      ...prev,
      bankAccounts: [...prev.bankAccounts, acct],
    }));
    setBankName('');
    setNickname('');
    setLast4('');
    setBalance('');
  };

  const handleAddCategory = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newCat.trim();
    if (!trimmed) return;
    if (db.expenseCategories.some((c) => c.name.toLowerCase() === trimmed.toLowerCase())) {
      return;
    }
    onUpdateDatabase((prev) => ({
      ...prev,
      expenseCategories: [
        ...prev.expenseCategories,
        {
          id: createId('cat'),
          userId: user?.id || 'usr_local_owner',
          name: trimmed,
          isDefault: false,
          monthlyDefaultBudget: 0,
          createdAt: new Date().toISOString(),
        },
      ],
    }));
    setNewCat('');
  };

  const handleExportJsonBackup = () => {
    const blob = new Blob([JSON.stringify(db, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `smartmoney_backup_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setBackupMessage('Encrypted-ready JSON backup downloaded.');
  };

  const handleRestoreJsonBackup = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || '')) as Partial<SmartMoneyDatabase>;
        if (!parsed || !Array.isArray(parsed.users) || !Array.isArray(parsed.transactions)) {
          setBackupMessage('Invalid SmartMoney backup file.');
          return;
        }
        onUpdateDatabase(() => normalizeDatabase(parsed));
        setBackupMessage('Database restored successfully from backup.');
      } catch {
        setBackupMessage('Could not parse JSON backup file.');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100">
          Profile, Accounts & Security Settings
        </h2>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
          Manage bank accounts, categories, theme, PIN lock, and local data backup/restore
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Profile, Theme & Security */}
        <section className="lg:col-span-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-5">
          <div className="flex items-center gap-4">
            <img
              src={user?.avatarUrl || '/src/assets/images/avatar_smartmoney_user_1797438874823.jpg'}
              alt={user?.name || 'User'}
              className="w-14 h-14 rounded-2xl object-cover border border-slate-200 dark:border-slate-700"
            />
            <form onSubmit={handleSaveProfile} className="flex-1 flex items-center gap-2">
              <input
                type="text"
                value={profileName}
                onChange={(e) => setProfileName(e.target.value)}
                className="flex-1 px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-medium"
              />
              <button
                type="submit"
                className="px-3.5 py-2 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold"
              >
                Save Name
              </button>
            </form>
          </div>

          <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                  Appearance Theme
                </div>
                <div className="text-xs text-slate-500">
                  Switch Expressive Aesthetics between vibrant Light and Dark modes
                </div>
              </div>
              <button
                type="button"
                onClick={onToggleTheme}
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium"
              >
                {user?.theme === 'dark' ? (
                  <>
                    <Sun className="w-4 h-4 text-amber-500" /> Light Mode
                  </>
                ) : (
                  <>
                    <Moon className="w-4 h-4 text-slate-600" /> Dark Mode
                  </>
                )}
              </button>
            </div>

            {/* Visual style is unified under the Expressive Aesthetics theme */}

            <div className="flex items-center justify-between">
              <div>
                <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                  Privacy Balance Masking
                </div>
                <div className="text-xs text-slate-500">
                  Hide INR rupee amounts across screens
                </div>
              </div>
              <button
                type="button"
                onClick={onToggleMask}
                className={`px-3.5 py-2 rounded-xl text-xs font-semibold border ${
                  masked
                    ? 'bg-emerald-600 text-white border-emerald-600'
                    : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                }`}
              >
                {masked ? 'Balances Hidden' : 'Mask Balances'}
              </button>
            </div>
          </div>

          {/* Security PIN */}
          <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <Lock className="w-4 h-4 text-emerald-600" />
                App Security Lock (4-Digit PIN)
              </h3>
              <span className="text-xs text-slate-500">
                {user?.pinEnabled ? 'Active' : 'Disabled'}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="password"
                maxLength={4}
                inputMode="numeric"
                placeholder="4-digit PIN"
                value={newPin}
                onChange={(e) => setNewPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                className="w-36 px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono"
              />
              <button
                type="button"
                onClick={handleSetPin}
                className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
              >
                {user?.pinEnabled ? 'Update PIN' : 'Enable PIN'}
              </button>
              {user?.pinEnabled && (
                <button
                  type="button"
                  onClick={handleDisablePin}
                  className="px-3 py-2 rounded-xl border border-rose-200 dark:border-rose-900 text-rose-600 text-xs font-medium"
                >
                  Disable PIN
                </button>
              )}
            </div>
            {pinStatus && (
              <p className="text-xs text-emerald-700 dark:text-emerald-400">{pinStatus}</p>
            )}
          </div>

          {/* Account Password & Session */}
          <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Account Password & Session
                </h3>
                <p className="text-xs text-slate-500">Signed in as {authEmail}</p>
              </div>
              <button
                type="button"
                onClick={onSignOut}
                className="px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                Sign Out
              </button>
            </div>
            <form onSubmit={handleChangePassword} className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <input
                type="password"
                required
                placeholder="Current password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
              />
              <input
                type="password"
                required
                placeholder="New password (8+ chars)"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
              />
              <button
                type="submit"
                className="px-3.5 py-2 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold"
              >
                Update Password
              </button>
            </form>
            {passwordStatus && (
              <p className="text-xs text-emerald-700 dark:text-emerald-400">{passwordStatus}</p>
            )}
          </div>
        </section>

        {/* Bank Accounts */}
        <section className="lg:col-span-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-4">
          <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <Building2 className="w-4 h-4 text-sky-600" />
            Linked Bank Accounts & Cards
          </h3>

          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {db.bankAccounts.map((acc) => (
              <div key={acc.id} className="py-3 flex items-center justify-between gap-3 text-xs">
                <div>
                  <div className="font-semibold text-slate-900 dark:text-slate-100">
                    {acc.nickname} · {acc.bankName}
                  </div>
                  <div className="text-slate-500 mt-0.5">
                    {acc.accountLast4 === 'CASH' ? 'Petty Cash Box' : `••••${acc.accountLast4}`} ·{' '}
                    {acc.accountType.replace('_', ' ')} ·{' '}
                    <span
                      className={
                        acc.accountType === 'petty_cash' || acc.accountScope === 'professional'
                          ? 'text-sky-700 dark:text-sky-400 font-medium'
                          : 'text-emerald-700 dark:text-emerald-400 font-medium'
                      }
                    >
                      {acc.accountType === 'petty_cash' || acc.accountScope === 'professional'
                        ? 'Petty Cash / Work'
                        : 'Personal'}
                    </span>
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <span className="font-mono tabular-nums font-bold text-sm">
                    {formatINR(acc.balance, false, masked)}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateDatabase((prev) => ({
                        ...prev,
                        bankAccounts: prev.bankAccounts.filter((a) => a.id !== acc.id),
                      }))
                    }
                    className="p-1 text-slate-400 hover:text-rose-600"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          <form
            onSubmit={handleAddAccount}
            className="pt-3 border-t border-slate-100 dark:border-slate-800 grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs"
          >
            <input
              type="text"
              required
              placeholder={accType === 'petty_cash' ? 'Org / Office Name' : 'Bank Name'}
              value={bankName}
              onChange={(e) => setBankName(e.target.value)}
              className="px-2.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
            <input
              type="text"
              required
              placeholder="Nickname (e.g. Office Petty Cash)"
              value={nickname}
              onChange={(e) => setNickname(e.target.value)}
              className="px-2.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
            <input
              type="text"
              required={accType !== 'petty_cash'}
              maxLength={4}
              placeholder={accType === 'petty_cash' ? 'Code / CASH' : 'Last 4 digits'}
              value={last4}
              onChange={(e) =>
                setLast4(
                  accType === 'petty_cash'
                    ? e.target.value.slice(0, 4).toUpperCase()
                    : e.target.value.replace(/\D/g, '').slice(0, 4)
                )
              }
              className="px-2.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
            />
            <select
              value={accType}
              onChange={(e) => {
                const nextType = e.target.value as BankAccount['accountType'];
                setAccType(nextType);
                if (nextType === 'petty_cash') setAccScope('professional');
              }}
              className="px-2.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              <option value="savings">Personal Savings</option>
              <option value="current">Current Account</option>
              <option value="credit_card">Credit Card</option>
              <option value="petty_cash">Petty Cash / Office Float</option>
            </select>
            <select
              value={accType === 'petty_cash' ? 'professional' : accScope}
              onChange={(e) => setAccScope(e.target.value as 'personal' | 'professional')}
              disabled={accType === 'petty_cash'}
              className="px-2.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 disabled:opacity-60"
            >
              <option value="personal">Personal Account</option>
              <option value="professional">Professional / Work</option>
            </select>
            <div className="flex gap-2">
              <input
                type="number"
                placeholder="Balance (₹)"
                value={balance}
                onChange={(e) => setBalance(e.target.value)}
                className="flex-1 min-w-0 px-2.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
              />
              <button
                type="submit"
                className="px-3 py-2 rounded-xl bg-emerald-600 text-white font-semibold inline-flex items-center justify-center gap-1 shrink-0"
              >
                <Plus className="w-3.5 h-3.5" /> Add
              </button>
            </div>
          </form>
        </section>

        {/* Expense Categories */}
        <section className="lg:col-span-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-4">
          <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Expense Categories ({db.expenseCategories.length})
          </h3>
          <div className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
            {db.expenseCategories.map((c) => c.name).join(' · ')}
          </div>
          <form onSubmit={handleAddCategory} className="flex gap-2 pt-2">
            <input
              type="text"
              placeholder="Add custom expense category..."
              value={newCat}
              onChange={(e) => setNewCat(e.target.value)}
              className="flex-1 px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
            />
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold"
            >
              Add Category
            </button>
          </form>
        </section>

        {/* Data Backup, Restore & Reset */}
        <section className="lg:col-span-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-4">
          <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <DatabaseBackup className="w-4 h-4 text-emerald-600" />
            Data Backup, Restore & Privacy Controls
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Your data stays locally on your device. Export a full JSON backup anytime, or clear all local records.
          </p>

          <div className="flex flex-wrap gap-2.5 text-xs">
            <button
              type="button"
              onClick={handleExportJsonBackup}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 font-semibold"
            >
              <Download className="w-3.5 h-3.5" />
              Download JSON Backup
            </button>

            <label className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 font-medium cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800">
              <Upload className="w-3.5 h-3.5" />
              Restore Backup
              <input
                type="file"
                accept="application/json"
                onChange={handleRestoreJsonBackup}
                className="hidden"
              />
            </label>

            <button
              type="button"
              onClick={onStartFreshBlank}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-rose-300 dark:border-rose-900 text-rose-600 font-medium hover:bg-rose-50 dark:hover:bg-rose-950/30"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Clear All Local Data
            </button>
          </div>

          {backupMessage && (
            <p className="text-xs text-emerald-700 dark:text-emerald-400">{backupMessage}</p>
          )}
        </section>
      </div>
    </div>
  );
}
