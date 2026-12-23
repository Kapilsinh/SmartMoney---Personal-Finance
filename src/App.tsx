/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import {
  ArrowLeftRight,
  BarChart3,
  Bell,
  Briefcase,
  Building2,
  Calculator,
  CalendarClock,
  CalendarDays,
  Eye,
  EyeOff,
  HandCoins,
  Home,
  Landmark,
  Lock,
  LogOut,
  Menu,
  Moon,
  NotebookPen,
  PieChart,
  Plus,
  Settings,
  ShieldCheck,
  Sun,
  Target,
  TrendingUp,
  Trophy,
  X,
} from 'lucide-react';
import { AuthScreen, type AuthenticatedUser } from './components/AuthScreen';
import { BankManagementView } from './components/BankManagementView';
import { BillsView } from './components/BillsView';
import { BudgetView } from './components/BudgetView';
import { CalculatorsView } from './components/CalculatorsView';
import { DashboardHome } from './components/DashboardHome';
import { GoalsView } from './components/GoalsView';
import { InsuranceView } from './components/InsuranceView';
import { InvestmentsView } from './components/InvestmentsView';
import { LendingBorrowingView } from './components/LendingBorrowingView';
import { LoansView } from './components/LoansView';
import { MonthlyCreditView } from './components/MonthlyCreditView';
import { MoreHubView } from './components/MoreHubView';
import { NotesView } from './components/NotesView';
import { OnboardingWizard, type OnboardingPayload } from './components/OnboardingWizard';
import { OfflineIndicator, PWAInstallButton } from './components/PWAInstallButton';
import { PettyCashView } from './components/PettyCashView';
import { PinLockScreen } from './components/PinLockScreen';
import { ReportsView } from './components/ReportsView';
import { SavingsChallengesView } from './components/SavingsChallengesView';
import { SettingsView } from './components/SettingsView';
import { TransactionsView, type QueuedSmsRecord } from './components/TransactionsView';
import { auth, authFetch, logOut } from './lib/firebase';
import {
  createBlankDatabase,
  loadDatabase,
  refreshSmartNotifications,
  saveDatabase,
} from './services/storage';
import type {
  BankAccount,
  CryptoHolding,
  FinancialGoal,
  InvestmentReturnsCache,
  InvestmentSnapshot,
  Loan,
  MonthlyBudget,
  MutualFund,
  NoteRecord,
  PrimaryTab,
  SIPRecord,
  SecondaryView,
  SmartMoneyDatabase,
  StockHolding,
  Transaction,
} from './types/finance';
import { formatDateDDMMYYYY, formatMonthLabel, getCurrentMonthKey } from './utils/formatters';

const PRIMARY_NAV: { id: PrimaryTab; label: string; icon: typeof Home }[] = [
  { id: 'home', label: 'Dashboard', icon: Home },
  { id: 'transactions', label: 'Transactions', icon: ArrowLeftRight },
  { id: 'budget', label: 'Budget', icon: PieChart },
  { id: 'investments', label: 'Investments', icon: TrendingUp },
  { id: 'loans', label: 'Loans', icon: Landmark },
  { id: 'reports', label: 'Reports', icon: BarChart3 },
];

const TOOLS_NAV: { id: Exclude<SecondaryView, null | 'more'>; label: string; icon: typeof Target }[] = [
  { id: 'banks', label: 'Bank Management', icon: Building2 },
  { id: 'bills', label: 'Bills & Reminders', icon: CalendarClock },
  { id: 'monthly_credit', label: 'Daily Credit (Khata)', icon: CalendarDays },
  { id: 'insurance', label: 'Insurance', icon: ShieldCheck },
  { id: 'lending', label: 'Lending & Borrowing', icon: HandCoins },
  { id: 'goals', label: 'Financial Goals', icon: Target },
  { id: 'challenges', label: 'Savings Challenges', icon: Trophy },
  { id: 'notes', label: 'Notes & Journal', icon: NotebookPen },
  { id: 'petty_cash', label: 'Petty Cash & Claims', icon: Briefcase },
  { id: 'calculators', label: 'Calculators', icon: Calculator },
  { id: 'settings', label: 'Settings', icon: Settings },
];

interface BootstrapResponse {
  profile: {
    id: string;
    email: string;
    fullName: string;
    avatarUrl?: string | null;
    theme: 'light' | 'dark';
    visualStyle: 'nothing' | 'classic';
    privacyMaskBalances: boolean;
    pinEnabled: boolean;
    onboardingCompleted: boolean;
  };
  data: Partial<SmartMoneyDatabase>;
  counts: Record<string, number>;
}

function hydrateDbFromBootstrap(
  base: SmartMoneyDatabase,
  res: BootstrapResponse
): SmartMoneyDatabase {
  const user0 = base.users[0];
  return refreshSmartNotifications({
    ...base,
    isDemoData: false,
    users: [
      {
        ...user0,
        id: res.profile.id,
        name: res.profile.fullName || user0.name,
        email: res.profile.email || user0.email,
        avatarUrl: res.profile.avatarUrl || user0.avatarUrl,
        theme: res.profile.theme === 'dark' ? 'dark' : 'light',
        visualStyle: res.profile.visualStyle === 'classic' ? 'classic' : 'nothing',
        privacyMaskBalances: Boolean(res.profile.privacyMaskBalances),
        pinEnabled: Boolean(res.profile.pinEnabled),
        updatedAt: new Date().toISOString(),
      },
    ],
    bankAccounts: Array.isArray(res.data.bankAccounts) ? res.data.bankAccounts : [],
    transactions: Array.isArray(res.data.transactions) ? res.data.transactions : [],
    mutualFunds: Array.isArray(res.data.mutualFunds) ? res.data.mutualFunds : [],
    sipRecords: Array.isArray(res.data.sipRecords) ? res.data.sipRecords : [],
    stockHoldings: Array.isArray(res.data.stockHoldings) ? res.data.stockHoldings : [],
    cryptoHoldings: Array.isArray(res.data.cryptoHoldings) ? res.data.cryptoHoldings : [],
    loans: Array.isArray(res.data.loans) ? res.data.loans : [],
    financialGoals: Array.isArray(res.data.financialGoals) ? res.data.financialGoals : [],
    notes: Array.isArray(res.data.notes) ? res.data.notes : [],
    insurancePolicies: Array.isArray(res.data.insurancePolicies) ? res.data.insurancePolicies : [],
    recurringBills: Array.isArray(res.data.recurringBills) ? res.data.recurringBills : [],
    lendingRecords: Array.isArray(res.data.lendingRecords) ? res.data.lendingRecords : [],
    creditKhataItems: Array.isArray(res.data.creditKhataItems) ? res.data.creditKhataItems : [],
    creditKhataEntries: Array.isArray(res.data.creditKhataEntries)
      ? res.data.creditKhataEntries
      : [],
    creditKhataSettlements: Array.isArray(res.data.creditKhataSettlements)
      ? res.data.creditKhataSettlements
      : [],
    savingsChallenges: Array.isArray(res.data.savingsChallenges) ? res.data.savingsChallenges : [],
    monthlyBudgets:
      Array.isArray(res.data.monthlyBudgets) && res.data.monthlyBudgets.length > 0
        ? res.data.monthlyBudgets
        : base.monthlyBudgets,
    notifications: Array.isArray(res.data.notifications) ? res.data.notifications : [],
  });
}

function summarizeLocalDatabase(localDb: SmartMoneyDatabase): { hasData: boolean; text: string } {
  const parts: string[] = [];
  if (localDb.bankAccounts.length > 0) parts.push(`${localDb.bankAccounts.length} account(s)`);
  if (localDb.transactions.length > 0) parts.push(`${localDb.transactions.length} transaction(s)`);
  if (localDb.mutualFunds.length > 0) parts.push(`${localDb.mutualFunds.length} mutual fund(s)`);
  if ((localDb.stockHoldings || []).length > 0)
    parts.push(`${(localDb.stockHoldings || []).length} stock/ETF(s)`);
  if ((localDb.cryptoHoldings || []).length > 0)
    parts.push(`${(localDb.cryptoHoldings || []).length} crypto holding(s)`);
  if (localDb.loans.length > 0) parts.push(`${localDb.loans.length} loan(s)`);
  if (localDb.financialGoals.length > 0) parts.push(`${localDb.financialGoals.length} goal(s)`);
  if ((localDb.notes || []).length > 0) parts.push(`${(localDb.notes || []).length} note(s)`);
  if ((localDb.insurancePolicies || []).length > 0)
    parts.push(`${(localDb.insurancePolicies || []).length} policy(ies)`);
  if ((localDb.recurringBills || []).length > 0)
    parts.push(`${(localDb.recurringBills || []).length} bill(s)`);
  return {
    hasData: parts.length > 0,
    text: parts.length > 0 ? `Found locally: ${parts.join(', ')}.` : '',
  };
}

export default function App() {
  const localSnapshotRef = useRef<SmartMoneyDatabase>(loadDatabase());
  const [db, setDb] = useState<SmartMoneyDatabase>(() =>
    refreshSmartNotifications(localSnapshotRef.current)
  );
  const [activeTab, setActiveTab] = useState<PrimaryTab>('home');
  const [secondaryView, setSecondaryView] = useState<SecondaryView>(null);
  const [selectedMonth, setSelectedMonth] = useState<string>(getCurrentMonthKey());

  const [authChecking, setAuthChecking] = useState(true);
  const [authToken, setAuthToken] = useState<string>('');
  const [authUser, setAuthUser] = useState<AuthenticatedUser | null>(null);
  const [needsOnboarding, setNeedsOnboarding] = useState(false);
  const [onboardingSaving, setOnboardingSaving] = useState(false);
  const [onboardingError, setOnboardingError] = useState('');
  const [bootstrapError, setBootstrapError] = useState('');
  const [cloudReady, setCloudReady] = useState(false);

  const [unlocked, setUnlocked] = useState<boolean>(() => {
    const initial = localSnapshotRef.current;
    return !(initial.users[0]?.pinEnabled && initial.users[0]?.pinHash);
  });
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [pendingQueuedSms, setPendingQueuedSms] = useState<QueuedSmsRecord[]>([]);
  const [sharedSmsText, setSharedSmsText] = useState<string>(() => {
    if (typeof window === 'undefined') return '';
    const params = new URLSearchParams(window.location.search);
    const shared = (params.get('shared_sms') || params.get('text') || '').trim();
    if (shared) {
      params.delete('shared_sms');
      params.delete('text');
      params.delete('title');
      const qs = params.toString();
      const nextUrl = `${window.location.pathname}${qs ? `?${qs}` : ''}${window.location.hash}`;
      window.history.replaceState({}, '', nextUrl);
    }
    return shared;
  });

  const syncTimerRef = useRef<number | null>(null);
  const user = db.users[0];
  const theme = user?.theme || 'light';
  const visualStyle = user?.visualStyle || 'nothing';
  const masked = Boolean(user?.privacyMaskBalances);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
  }, [theme]);

  useEffect(() => {
    document.documentElement.classList.toggle('style-nothing', visualStyle === 'nothing');
  }, [visualStyle]);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileMenuOpen(false);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [mobileMenuOpen]);

  const loadBootstrapForSignedInUser = useCallback(async () => {
    setBootstrapError('');
    try {
      const res = await authFetch('/api/pf360/bootstrap');
      const payload = await res.json();
      if (!res.ok) {
        throw new Error(payload?.error || 'Unable to load your PostgreSQL account.');
      }
      const typed = payload as BootstrapResponse;
      if (!typed.profile.onboardingCompleted) {
        setNeedsOnboarding(true);
        setCloudReady(false);
      } else {
        const base = createBlankDatabase(
          typed.profile.theme,
          typed.profile.visualStyle,
          { name: typed.profile.fullName, email: typed.profile.email }
        );
        const hydrated = hydrateDbFromBootstrap(base, typed);
        setDb(hydrated);
        saveDatabase(hydrated);
        setNeedsOnboarding(false);
        setCloudReady(true);
      }
    } catch (err) {
      setBootstrapError(
        err instanceof Error ? err.message : 'Unable to connect to your account database.'
      );
    }
  }, []);

  // Listen to Firebase Auth session state & keep ID token refreshed
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      if (!fbUser) {
        setAuthUser(null);
        setAuthToken('');
        setCloudReady(false);
        setNeedsOnboarding(false);
        setAuthChecking(false);
        return;
      }
      try {
        const token = await fbUser.getIdToken();
        setAuthToken(token);
        setAuthUser({
          id: fbUser.uid,
          name: fbUser.displayName || fbUser.email?.split('@')[0] || 'Personal Finance 360 User',
          email: fbUser.email || '',
          avatarUrl: fbUser.photoURL || undefined,
          provider: 'firebase',
        });
        await loadBootstrapForSignedInUser();
      } finally {
        setAuthChecking(false);
      }
    });
    return () => unsub();
  }, [loadBootstrapForSignedInUser]);

  // Periodically refresh Firebase ID token before expiry
  useEffect(() => {
    if (!authUser) return;
    const id = window.setInterval(async () => {
      if (auth.currentUser) {
        const fresh = await auth.currentUser.getIdToken();
        setAuthToken(fresh);
      }
    }, 45 * 60 * 1000);
    return () => window.clearInterval(id);
  }, [authUser]);

  const scheduleCloudSync = useCallback(
    (snapshot: SmartMoneyDatabase) => {
      if (!cloudReady || !auth.currentUser) return;
      if (syncTimerRef.current) {
        window.clearTimeout(syncTimerRef.current);
      }
      syncTimerRef.current = window.setTimeout(async () => {
        try {
          await authFetch('/api/pf360/sync-state', {
            method: 'POST',
            body: JSON.stringify(snapshot),
          });
        } catch {
          // Local cache remains intact; next mutation will retry sync
        }
      }, 900);
    },
    [cloudReady]
  );

  const refreshPendingSms = useCallback(async (): Promise<QueuedSmsRecord[]> => {
    if (!auth.currentUser) return [];
    try {
      const res = await authFetch('/api/sms/pending');
      if (!res.ok) return [];
      const data = await res.json();
      const msgs = Array.isArray(data?.messages) ? (data.messages as QueuedSmsRecord[]) : [];
      setPendingQueuedSms(msgs);
      return msgs;
    } catch {
      return [];
    }
  }, []);

  const handleAckQueuedSms = useCallback(async (ids: string[]) => {
    if (!auth.currentUser || ids.length === 0) return;
    try {
      await authFetch('/api/sms/ack', {
        method: 'POST',
        body: JSON.stringify({ ids }),
      });
      setPendingQueuedSms((prev) => prev.filter((item) => !ids.includes(item.id)));
    } catch {
      // Ignore transient network error
    }
  }, []);

  useEffect(() => {
    if (!authToken || !authUser || !cloudReady) return;
    refreshPendingSms();
  }, [authToken, authUser, cloudReady, refreshPendingSms]);

  useEffect(() => {
    if (sharedSmsText && authToken && authUser && unlocked && cloudReady) {
      setSecondaryView(null);
      setActiveTab('transactions');
    }
  }, [sharedSmsText, authToken, authUser, unlocked, cloudReady]);

  const handleClearSharedSms = useCallback(() => {
    setSharedSmsText('');
  }, []);

  const updateDb = useCallback(
    (updater: (prev: SmartMoneyDatabase) => SmartMoneyDatabase) => {
      setDb((prev) => {
        const updated = refreshSmartNotifications(updater(prev));
        saveDatabase(updated);
        scheduleCloudSync(updated);
        return updated;
      });
    },
    [scheduleCloudSync]
  );

  const availableMonths = useMemo(() => {
    const set = new Set<string>([getCurrentMonthKey()]);
    db.transactions.forEach((t) => set.add(t.date.slice(0, 7)));
    db.monthlyBudgets.forEach((b) => set.add(b.monthKey));
    return Array.from(set).sort().reverse();
  }, [db.transactions, db.monthlyBudgets]);

  const unreadNotifications = useMemo(
    () => db.notifications.filter((n) => !n.isRead),
    [db.notifications]
  );

  const localSummary = useMemo(() => summarizeLocalDatabase(localSnapshotRef.current), []);

  const handleAuthenticated = async (token: string, signedInUser: AuthenticatedUser) => {
    setAuthToken(token);
    setAuthUser(signedInUser);
    setAuthChecking(true);
    await loadBootstrapForSignedInUser();
    setAuthChecking(false);
  };

  const handleCompleteOnboarding = async (payload: OnboardingPayload) => {
    setOnboardingSaving(true);
    setOnboardingError('');
    try {
      const res = await authFetch('/api/pf360/onboarding', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      let data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Could not save onboarding setup.');

      if (payload.migrateLocalData) {
        const migRes = await authFetch('/api/pf360/migrate-local', {
          method: 'POST',
          body: JSON.stringify(localSnapshotRef.current),
        });
        const migData = await migRes.json();
        if (!migRes.ok) throw new Error(migData?.error || 'Local migration failed.');
        data = migData;
      }

      const typed = data as BootstrapResponse;
      const base = createBlankDatabase(payload.theme, payload.visualStyle, {
        name: payload.fullName,
        email: typed.profile.email,
      });
      const hydrated = hydrateDbFromBootstrap(base, typed);
      setDb(hydrated);
      saveDatabase(hydrated);
      setNeedsOnboarding(false);
      setCloudReady(true);
    } catch (err) {
      setOnboardingError(
        err instanceof Error ? err.message : 'Unable to finish onboarding. Please try again.'
      );
    } finally {
      setOnboardingSaving(false);
    }
  };

  const handleSignOut = async () => {
    try {
      await logOut();
    } catch {
      // Ignore sign-out errors
    }
    setAuthToken('');
    setAuthUser(null);
    setCloudReady(false);
    setNeedsOnboarding(false);
    setPendingQueuedSms([]);
    setSecondaryView(null);
    setActiveTab('home');
  };

  if (authChecking) {
    return (
      <div className="min-h-screen app-shell-bg bg-slate-50 dark:bg-slate-950 flex items-center justify-center p-6 text-sm text-slate-500 dark:text-slate-400">
        Loading Personal Finance 360...
      </div>
    );
  }

  if (!authToken || !authUser) {
    return <AuthScreen onAuthenticated={handleAuthenticated} />;
  }

  if (bootstrapError) {
    return (
      <div className="min-h-screen app-shell-bg bg-slate-50 dark:bg-slate-950 flex flex-col items-center justify-center p-6 text-center space-y-4">
        <div className="max-w-md nd-card bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-3">
          <h1 className="text-base font-bold text-slate-900 dark:text-slate-100">
            Could not load your account
          </h1>
          <p className="text-xs text-rose-600 dark:text-rose-400">{bootstrapError}</p>
          <div className="flex items-center justify-center gap-2 pt-2">
            <button
              type="button"
              onClick={loadBootstrapForSignedInUser}
              className="px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold"
            >
              Retry
            </button>
            <button
              type="button"
              onClick={handleSignOut}
              className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-medium"
            >
              Sign Out
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (needsOnboarding) {
    return (
      <OnboardingWizard
        defaultName={authUser.name}
        email={authUser.email}
        hasLocalData={localSummary.hasData}
        localSummaryText={localSummary.text}
        initialTheme={theme}
        initialVisualStyle={visualStyle}
        saving={onboardingSaving}
        error={onboardingError}
        onComplete={handleCompleteOnboarding}
      />
    );
  }

  if (!unlocked && user?.pinEnabled && user?.pinHash) {
    return (
      <PinLockScreen
        expectedPinHash={user.pinHash}
        biometricEnabled={user.biometricLabelEnabled}
        userName={user.name}
        onUnlock={() => setUnlocked(true)}
      />
    );
  }

  const handleSelectTab = (tab: PrimaryTab) => {
    setSecondaryView(null);
    setActiveTab(tab);
    setMobileMenuOpen(false);
  };

  const handleSelectSecondary = (view: SecondaryView) => {
    setSecondaryView(view);
    setMobileMenuOpen(false);
  };

  const handleToggleTheme = () => {
    const nextTheme = theme === 'dark' ? 'light' : 'dark';
    updateDb((prev) => ({
      ...prev,
      users: prev.users.map((u, i) =>
        i === 0 ? { ...u, theme: nextTheme, updatedAt: new Date().toISOString() } : u
      ),
    }));
  };

  const handleToggleVisualStyle = () => {
    const nextStyle = visualStyle === 'nothing' ? 'classic' : 'nothing';
    updateDb((prev) => ({
      ...prev,
      users: prev.users.map((u, i) =>
        i === 0 ? { ...u, visualStyle: nextStyle, updatedAt: new Date().toISOString() } : u
      ),
    }));
  };

  const handleToggleMask = () => {
    updateDb((prev) => ({
      ...prev,
      users: prev.users.map((u, i) =>
        i === 0
          ? {
              ...u,
              privacyMaskBalances: !u.privacyMaskBalances,
              updatedAt: new Date().toISOString(),
            }
          : u
      ),
    }));
  };

  const handleSaveBudget = (budget: MonthlyBudget) => {
    updateDb((prev) => {
      const exists = prev.monthlyBudgets.some((b) => b.monthKey === budget.monthKey);
      return {
        ...prev,
        isDemoData: false,
        monthlyBudgets: exists
          ? prev.monthlyBudgets.map((b) => (b.monthKey === budget.monthKey ? budget : b))
          : [...prev.monthlyBudgets, budget],
      };
    });
  };

  const txBalanceDelta = (
    acc: BankAccount,
    txType: 'debit' | 'credit',
    amount: number,
    sign: 1 | -1
  ): number => {
    const amt = Number(amount) || 0;
    if (!amt) return 0;
    const isCard = acc.accountType === 'credit_card';
    const base = txType === 'debit' ? (isCard ? amt : -amt) : isCard ? -amt : amt;
    return base * sign;
  };

  const applyAccountDeltas = (
    accounts: BankAccount[],
    txList: Transaction[],
    sign: 1 | -1,
    now: string
  ): BankAccount[] => {
    if (txList.length === 0) return accounts;
    return accounts.map((acc) => {
      let delta = 0;
      for (const tx of txList) {
        if (tx.accountId === acc.id) {
          delta += txBalanceDelta(acc, tx.type, tx.amount, sign);
        }
      }
      if (delta === 0) return acc;
      return {
        ...acc,
        balance: Math.round((acc.balance + delta) * 100) / 100,
        updatedAt: now,
      };
    });
  };

  const handleAddTransactions = (txs: Transaction[]) => {
    const now = new Date().toISOString();
    updateDb((prev) => ({
      ...prev,
      isDemoData: false,
      transactions: [...txs, ...prev.transactions],
      bankAccounts: applyAccountDeltas(prev.bankAccounts, txs, 1, now),
    }));
  };

  const handleUpdateTransaction = (tx: Transaction) => {
    const now = new Date().toISOString();
    updateDb((prev) => {
      const oldTx = prev.transactions.find((item) => item.id === tx.id);
      const afterReverse = oldTx
        ? applyAccountDeltas(prev.bankAccounts, [oldTx], -1, now)
        : prev.bankAccounts;
      const afterApply = applyAccountDeltas(afterReverse, [tx], 1, now);
      return {
        ...prev,
        transactions: prev.transactions.map((item) => (item.id === tx.id ? tx : item)),
        bankAccounts: afterApply,
      };
    });
  };

  const handleDeleteTransaction = (id: string) => {
    const now = new Date().toISOString();
    updateDb((prev) => {
      const removed = prev.transactions.filter((item) => item.id === id);
      return {
        ...prev,
        transactions: prev.transactions.filter((item) => item.id !== id),
        bankAccounts: applyAccountDeltas(prev.bankAccounts, removed, -1, now),
      };
    });
  };

  const handleBulkDeleteTransactions = (ids: string[]) => {
    const idSet = new Set(ids);
    const now = new Date().toISOString();
    updateDb((prev) => {
      const removed = prev.transactions.filter((item) => idSet.has(item.id));
      return {
        ...prev,
        transactions: prev.transactions.filter((item) => !idSet.has(item.id)),
        bankAccounts: applyAccountDeltas(prev.bankAccounts, removed, -1, now),
      };
    });
  };

  const handleWipeSmsImports = () => {
    const now = new Date().toISOString();
    updateDb((prev) => {
      const removed = prev.transactions.filter((t) => t.source === 'sms_import');
      return {
        ...prev,
        transactions: prev.transactions.filter((t) => t.source !== 'sms_import'),
        bankAccounts: applyAccountDeltas(prev.bankAccounts, removed, -1, now),
      };
    });
  };

  const handleSaveFundsAndSnapshot = (
    updatedFunds: MutualFund[],
    snapshot: InvestmentSnapshot,
    newSips: SIPRecord[]
  ) => {
    updateDb((prev) => ({
      ...prev,
      isDemoData: false,
      mutualFunds: updatedFunds,
      investmentSnapshots: [...prev.investmentSnapshots, snapshot],
      sipRecords: [...prev.sipRecords, ...newSips],
    }));
  };

  const handleUpdateMutualFunds = (updatedFunds: MutualFund[]) => {
    updateDb((prev) => ({
      ...prev,
      mutualFunds: updatedFunds,
    }));
  };

  const handleUpdateStockHoldings = (updatedHoldings: StockHolding[]) => {
    updateDb((prev) => ({
      ...prev,
      isDemoData: false,
      stockHoldings: updatedHoldings,
    }));
  };

  const handleUpdateCryptoHoldings = (updatedHoldings: CryptoHolding[]) => {
    updateDb((prev) => ({
      ...prev,
      isDemoData: false,
      cryptoHoldings: updatedHoldings,
    }));
  };

  const handleUpdateInvestmentReturnsCache = (cache: InvestmentReturnsCache) => {
    updateDb((prev) => ({
      ...prev,
      investmentReturnsCache: cache,
    }));
  };

  const handleDeleteFund = (fundId: string) => {
    updateDb((prev) => ({
      ...prev,
      mutualFunds: prev.mutualFunds.filter((f) => f.id !== fundId),
      sipRecords: prev.sipRecords.filter((s) => s.fundId !== fundId),
    }));
  };

  const handleToggleSipMonth = (sipId: string, monthKey: string) => {
    updateDb((prev) => ({
      ...prev,
      sipRecords: prev.sipRecords.map((s) => {
        if (s.id !== sipId) return s;
        const exists = s.executedMonths.includes(monthKey);
        return {
          ...s,
          executedMonths: exists
            ? s.executedMonths.filter((m) => m !== monthKey)
            : [...s.executedMonths, monthKey],
          updatedAt: new Date().toISOString(),
        };
      }),
    }));
  };

  const handleAddLoan = (loan: Loan) => {
    updateDb((prev) => ({
      ...prev,
      isDemoData: false,
      loans: [...prev.loans, loan],
    }));
  };

  const handleUpdateLoan = (loan: Loan) => {
    updateDb((prev) => ({
      ...prev,
      loans: prev.loans.map((l) => (l.id === loan.id ? loan : l)),
    }));
  };

  const handleDeleteLoan = (loanId: string) => {
    updateDb((prev) => ({
      ...prev,
      loans: prev.loans.filter((l) => l.id !== loanId),
    }));
  };

  const handleAddGoal = (goal: FinancialGoal) => {
    updateDb((prev) => ({
      ...prev,
      isDemoData: false,
      financialGoals: [...prev.financialGoals, goal],
    }));
  };

  const handleUpdateGoal = (goal: FinancialGoal) => {
    updateDb((prev) => ({
      ...prev,
      financialGoals: prev.financialGoals.map((g) => (g.id === goal.id ? goal : g)),
    }));
  };

  const handleDeleteGoal = (id: string) => {
    updateDb((prev) => ({
      ...prev,
      financialGoals: prev.financialGoals.filter((g) => g.id !== id),
    }));
  };

  const handleAddNote = (note: NoteRecord) => {
    updateDb((prev) => ({
      ...prev,
      isDemoData: false,
      notes: [note, ...(prev.notes || [])],
    }));
  };

  const handleUpdateNote = (note: NoteRecord) => {
    updateDb((prev) => ({
      ...prev,
      notes: (prev.notes || []).map((n) => (n.id === note.id ? note : n)),
    }));
  };

  const handleDeleteNote = (id: string) => {
    updateDb((prev) => ({
      ...prev,
      notes: (prev.notes || []).filter((n) => n.id !== id),
    }));
  };

  const handleMarkAllRead = () => {
    updateDb((prev) => ({
      ...prev,
      notifications: prev.notifications.map((n) => ({ ...n, isRead: true })),
    }));
  };

  const handleStartFreshBlank = async () => {
    const blank = createBlankDatabase(theme, visualStyle, {
      name: authUser.name,
      email: authUser.email,
    });
    try {
      await authFetch('/api/pf360/account-data', { method: 'DELETE' });
    } catch {
      // Continue clearing local state
    }
    saveDatabase(blank);
    setDb(blank);
  };

  const renderSidebarContent = (isDrawer: boolean) => (
    <>
      <div className="h-16 px-4 flex items-center justify-between gap-2 border-b border-slate-900/5 dark:border-white/10 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <img
            src="/assets/aistudio/file_00000000221082a7873383060d41970e_39036b99.png"
            alt="SmartMoney logo"
            className="w-9 h-9 rounded-xl object-contain shrink-0 shadow-xs"
          />
          <span className="font-display text-sm font-extrabold tracking-tight text-slate-900 dark:text-slate-100 truncate">
            Personal Finance 360
          </span>
        </div>
        <div className="flex items-center gap-1">
          {user?.pinEnabled && (
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                setUnlocked(false);
              }}
              title="Lock App"
              className="p-2 rounded-xl bg-white/80 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-800"
            >
              <Lock className="w-4 h-4" />
            </button>
          )}
          {isDrawer && (
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              aria-label="Close navigation menu"
              className="p-2 rounded-xl bg-white/80 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-800"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      <nav
        aria-label="Main Navigation"
        className="flex-1 px-3 py-4 space-y-1 overflow-y-auto"
      >
        <div className="px-3 pb-1.5 text-[11px] font-medium text-slate-400">
          Finance
        </div>
        {PRIMARY_NAV.map((item) => {
          const Icon = item.icon;
          const isActive = !secondaryView && activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleSelectTab(item.id)}
              className={`w-full flex items-center gap-3 px-4 py-2.5 rounded-full text-sm transition-all whitespace-nowrap ${
                isActive
                  ? 'nd-nav-active font-semibold'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-white/75 dark:hover:bg-slate-800/60 hover:text-slate-900 dark:hover:text-white font-medium'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              {item.label}
            </button>
          );
        })}

        <div className="px-3 pt-5 pb-1.5 text-[11px] font-medium text-slate-400">
          Tools
        </div>
        {TOOLS_NAV.map((item) => {
          const Icon = item.icon;
          const isActive = secondaryView === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleSelectSecondary(item.id)}
              className={`w-full flex items-center gap-3 px-4 py-2.5 rounded-full text-sm transition-all whitespace-nowrap ${
                isActive
                  ? 'nd-nav-active font-semibold'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-white/75 dark:hover:bg-slate-800/60 hover:text-slate-900 dark:hover:text-white font-medium'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              {item.label}
            </button>
          );
        })}
      </nav>

      <div className="p-4 border-t border-slate-100 dark:border-slate-800 space-y-2 shrink-0">
        <button
          type="button"
          onClick={() => handleSelectSecondary('settings')}
          className="w-full flex items-center gap-3 p-2 rounded-xl hover:bg-slate-50 dark:hover:bg-slate-800/60 text-left transition-colors"
        >
          <img
            src={
              authUser.avatarUrl ||
              user?.avatarUrl ||
              '/src/assets/images/avatar_smartmoney_user_1797438874823.jpg'
            }
            alt={authUser.name}
            referrerPolicy="no-referrer"
            className="w-9 h-9 rounded-xl object-cover border border-slate-200 dark:border-slate-700 shrink-0"
          />
          <div className="min-w-0">
            <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
              {authUser.name}
            </div>
            <div className="text-[11px] text-slate-500 truncate">{authUser.email}</div>
          </div>
        </button>
        <button
          type="button"
          onClick={() => {
            setMobileMenuOpen(false);
            handleSignOut();
          }}
          className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/60 hover:text-rose-600 dark:hover:text-rose-400 transition-colors"
        >
          <LogOut className="w-3.5 h-3.5" />
          Sign Out
        </button>
      </div>
    </>
  );

  return (
    <div className="min-h-screen app-shell-bg bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex">
      {/* Desktop Fixed Left Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 lg:left-0 bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 z-30">
        {renderSidebarContent(false)}
      </aside>

      {/* Mobile / Tablet Left Slide-In Drawer */}
      {mobileMenuOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-slate-950/40 backdrop-blur-[1px]"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <aside
            aria-label="Left Navigation Drawer"
            className="relative w-72 max-w-[82vw] h-full flex flex-col bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 shadow-2xl z-10"
          >
            {renderSidebarContent(true)}
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0 pb-8">
        {/* Top App Bar */}
        <header className="sticky top-0 z-30 h-16 px-4 sm:px-6 flex items-center justify-between gap-3 border-b">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 rounded-2xl bg-white/85 dark:bg-slate-800/80 text-slate-800 dark:text-slate-100 shadow-xs shrink-0"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="lg:hidden flex items-center gap-2 shrink-0">
              <img
                src="/assets/aistudio/file_00000000221082a7873383060d41970e_39036b99.png"
                alt="SmartMoney logo"
                className="w-7 h-7 rounded-lg object-contain shrink-0"
              />
              <span className="font-display text-sm font-extrabold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap">
                PF 360
              </span>
            </div>
            <select
              aria-label="Select Financial Month"
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value)}
              className="px-3.5 py-2 rounded-full border border-white/80 dark:border-slate-700 bg-white/85 dark:bg-slate-800/85 shadow-xs text-xs font-semibold text-slate-800 dark:text-slate-100"
            >
              {availableMonths.map((mk) => (
                <option key={mk} value={mk}>
                  {formatMonthLabel(mk)}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallButton />

            <button
              type="button"
              onClick={() => handleSelectTab('transactions')}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#111318] hover:bg-slate-800 dark:bg-slate-100 dark:hover:bg-white text-white dark:text-[#111318] text-xs font-semibold whitespace-nowrap shrink-0 shadow-xs transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Quick Add</span>
            </button>

            <button
              type="button"
              onClick={handleToggleMask}
              className="p-2.5 rounded-2xl bg-white/85 dark:bg-slate-800/85 text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800 shadow-xs transition-colors"
              title={masked ? 'Show balances' : 'Hide balances'}
            >
              {masked ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={handleToggleTheme}
              className="p-2.5 rounded-2xl bg-white/85 dark:bg-slate-800/85 text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800 shadow-xs transition-colors"
              title="Toggle theme"
            >
              {theme === 'dark' ? (
                <Sun className="w-4 h-4 text-amber-400" />
              ) : (
                <Moon className="w-4 h-4" />
              )}
            </button>

            {/* Notifications Trigger */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setNotificationsOpen(!notificationsOpen)}
                className="relative p-2.5 rounded-2xl bg-white/85 dark:bg-slate-800/85 text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800 shadow-xs transition-colors"
                title="Alerts & Reminders"
              >
                <Bell className="w-4 h-4" />
                {unreadNotifications.length > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[17px] h-[17px] px-1 rounded-full bg-[#111318] dark:bg-[#fae46e] text-white dark:text-[#111318] text-[10px] font-bold flex items-center justify-center tabular-nums shadow-xs">
                    {unreadNotifications.length}
                  </span>
                )}
              </button>

              {notificationsOpen && (
                <div className="absolute right-0 mt-2 w-80 sm:w-96 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-lg p-4 z-50">
                  <div className="flex items-center justify-between pb-2.5 border-b border-slate-100 dark:border-slate-800">
                    <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
                      Financial Alerts ({unreadNotifications.length} unread)
                    </span>
                    <button
                      type="button"
                      onClick={handleMarkAllRead}
                      className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400 hover:underline"
                    >
                      Mark all read
                    </button>
                  </div>
                  <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                    {db.notifications.length === 0 ? (
                      <p className="py-6 text-center text-xs text-slate-500">
                        No alerts right now.
                      </p>
                    ) : (
                      db.notifications.map((n) => (
                        <button
                          key={n.id}
                          type="button"
                          onClick={() => {
                            if (n.actionSecondary) {
                              handleSelectSecondary(n.actionSecondary);
                            } else if (n.actionTab) {
                              handleSelectTab(n.actionTab);
                            }
                            setNotificationsOpen(false);
                          }}
                          className="w-full text-left py-2.5 hover:bg-slate-50 dark:hover:bg-slate-800/50 px-1 rounded-lg transition-colors"
                        >
                          <div className="flex items-center justify-between text-xs">
                            <span
                              className={`font-semibold ${
                                n.isRead
                                  ? 'text-slate-500 dark:text-slate-400'
                                  : 'text-slate-900 dark:text-slate-100'
                              }`}
                            >
                              {n.title}
                            </span>
                            <span className="text-[10px] text-slate-400 tabular-nums">
                              {formatDateDDMMYYYY(n.date)}
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                            {n.message}
                          </p>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Main Viewport */}
        <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 py-5 sm:py-6">
          {secondaryView === 'more' && (
            <MoreHubView onSelectSecondary={handleSelectSecondary} />
          )}

          {secondaryView === 'banks' && (
            <BankManagementView db={db} masked={masked} onUpdateDatabase={updateDb} />
          )}

          {secondaryView === 'bills' && (
            <BillsView db={db} masked={masked} onUpdateDatabase={updateDb} />
          )}

          {secondaryView === 'monthly_credit' && (
            <MonthlyCreditView db={db} masked={masked} onUpdateDatabase={updateDb} />
          )}

          {secondaryView === 'challenges' && (
            <SavingsChallengesView db={db} masked={masked} onUpdateDatabase={updateDb} />
          )}

          {secondaryView === 'insurance' && (
            <InsuranceView db={db} masked={masked} onUpdateDatabase={updateDb} />
          )}

          {secondaryView === 'lending' && (
            <LendingBorrowingView db={db} masked={masked} onUpdateDatabase={updateDb} />
          )}

          {secondaryView === 'petty_cash' && (
            <PettyCashView db={db} masked={masked} onUpdateDatabase={updateDb} />
          )}

          {secondaryView === 'calculators' && <CalculatorsView />}

          {secondaryView === 'goals' && (
            <GoalsView
              db={db}
              masked={masked}
              onAddGoal={handleAddGoal}
              onUpdateGoal={handleUpdateGoal}
              onDeleteGoal={handleDeleteGoal}
            />
          )}

          {secondaryView === 'notes' && (
            <NotesView
              db={db}
              masked={masked}
              onAddNote={handleAddNote}
              onUpdateNote={handleUpdateNote}
              onDeleteNote={handleDeleteNote}
              onNavigateTab={handleSelectTab}
              onNavigateSecondary={handleSelectSecondary}
            />
          )}

          {secondaryView === 'settings' && (
            <SettingsView
              db={db}
              masked={masked}
              authToken={authToken}
              authEmail={authUser.email}
              onSignOut={handleSignOut}
              onUpdateDatabase={updateDb}
              onToggleTheme={handleToggleTheme}
              onToggleVisualStyle={handleToggleVisualStyle}
              onToggleMask={handleToggleMask}
              onStartFreshBlank={handleStartFreshBlank}
            />
          )}

          {!secondaryView && activeTab === 'home' && (
            <DashboardHome
              db={db}
              selectedMonth={selectedMonth}
              masked={masked}
              onNavigateTab={handleSelectTab}
              onNavigateSecondary={handleSelectSecondary}
              onSaveBudget={handleSaveBudget}
            />
          )}

          {!secondaryView && activeTab === 'transactions' && (
            <TransactionsView
              db={db}
              selectedMonth={selectedMonth}
              masked={masked}
              authToken={authToken}
              sharedSmsText={sharedSmsText}
              onClearSharedSms={handleClearSharedSms}
              pendingQueuedSms={pendingQueuedSms}
              onRefreshPendingSms={refreshPendingSms}
              onAckQueuedSms={handleAckQueuedSms}
              onAddTransactions={handleAddTransactions}
              onUpdateTransaction={handleUpdateTransaction}
              onDeleteTransaction={handleDeleteTransaction}
              onBulkDeleteTransactions={handleBulkDeleteTransactions}
              onWipeSmsImports={handleWipeSmsImports}
            />
          )}

          {!secondaryView && activeTab === 'budget' && (
            <BudgetView
              db={db}
              selectedMonth={selectedMonth}
              masked={masked}
              onSaveBudget={handleSaveBudget}
            />
          )}

          {!secondaryView && activeTab === 'investments' && (
            <InvestmentsView
              db={db}
              masked={masked}
              authToken={authToken}
              onSaveFundsAndSnapshot={handleSaveFundsAndSnapshot}
              onUpdateMutualFunds={handleUpdateMutualFunds}
              onUpdateStockHoldings={handleUpdateStockHoldings}
              onUpdateCryptoHoldings={handleUpdateCryptoHoldings}
              onUpdateInvestmentReturnsCache={handleUpdateInvestmentReturnsCache}
              onDeleteFund={handleDeleteFund}
              onToggleSipMonth={handleToggleSipMonth}
              onOpenCalculators={() => handleSelectSecondary('calculators')}
            />
          )}

          {!secondaryView && activeTab === 'loans' && (
            <LoansView
              db={db}
              masked={masked}
              onAddLoan={handleAddLoan}
              onUpdateLoan={handleUpdateLoan}
              onDeleteLoan={handleDeleteLoan}
            />
          )}

          {!secondaryView && activeTab === 'reports' && (
            <ReportsView db={db} selectedMonth={selectedMonth} masked={masked} />
          )}
        </main>
      </div>

      <OfflineIndicator />
    </div>
  );
}
