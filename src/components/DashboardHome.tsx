import { useMemo, useState } from 'react';
import {
  ArrowDownRight,
  ArrowUpRight,
  Camera,
  CheckCircle2,
  Landmark,
  MessageSquareText,
  Pencil,
  Plus,
  ShieldAlert,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import type {
  MonthlyBudget,
  PrimaryTab,
  SecondaryView,
  SmartMoneyDatabase,
} from '../types/finance';
import {
  computeDashboardKPIs,
  generateLoanMetrics,
  isPettyCashAccountTransaction,
} from '../utils/financeMath';
import {
  formatDateDDMMYYYY,
  formatINR,
  formatINRCompact,
  formatMonthLabel,
} from '../utils/formatters';
import {
  computePortfolioPeriodReturns,
  formatSignedPct,
  RETURN_PERIODS,
  type ReturnAssetBucket,
} from '../utils/returnsMath';
import { BarComparisonChart, DonutChart, TrendLineChart } from './Charts';
import {
  SafeToSpendDashboard,
  SuperAppHubDashboard,
  WealthTrackerDashboard,
} from './DashboardVariations';
import { MoMComparisonWidget } from './MoMComparisonWidget';

type DashboardVariation = 'safe_to_spend' | 'wealth_tracker' | 'super_app' | 'classic';
const VARIATION_STORAGE_KEY = 'pf360_dashboard_variation';

const VARIATION_OPTIONS: Array<{ id: DashboardVariation; label: string }> = [
  { id: 'safe_to_spend', label: 'A · Safe-to-Spend' },
  { id: 'wealth_tracker', label: 'B · Wealth Tracker' },
  { id: 'super_app', label: 'C · Super-App Hub' },
  { id: 'classic', label: 'Classic' },
];

interface DashboardHomeProps {
  db: SmartMoneyDatabase;
  selectedMonth: string;
  masked: boolean;
  onNavigateTab: (tab: PrimaryTab) => void;
  onNavigateSecondary: (view: SecondaryView) => void;
  onSaveBudget: (budget: MonthlyBudget) => void;
}

const CHART_COLORS = [
  '#059669',
  '#0284c7',
  '#d97706',
  '#4f46e5',
  '#db2777',
  '#64748b',
];

export function DashboardHome({
  db,
  selectedMonth,
  masked,
  onNavigateTab,
  onNavigateSecondary,
  onSaveBudget,
}: DashboardHomeProps) {
  const [editingBudget, setEditingBudget] = useState(false);
  const [roiBucket, setRoiBucket] = useState<'all' | ReturnAssetBucket>('all');
  const [variation, setVariation] = useState<DashboardVariation>(() => {
    if (typeof window === 'undefined') return 'safe_to_spend';
    const saved = window.localStorage.getItem(VARIATION_STORAGE_KEY);
    if (
      saved === 'safe_to_spend' ||
      saved === 'wealth_tracker' ||
      saved === 'super_app' ||
      saved === 'classic'
    ) {
      return saved;
    }
    return 'safe_to_spend';
  });

  const handleSelectVariation = (next: DashboardVariation) => {
    setVariation(next);
    try {
      window.localStorage.setItem(VARIATION_STORAGE_KEY, next);
    } catch {
      // ignore storage quota errors
    }
  };

  const kpis = useMemo(
    () => computeDashboardKPIs(db, selectedMonth),
    [db, selectedMonth]
  );

  const activeBudget = useMemo(() => {
    return (
      db.monthlyBudgets.find((b) => b.monthKey === selectedMonth) ||
      db.monthlyBudgets[0]
    );
  }, [db.monthlyBudgets, selectedMonth]);

  const [draftIncome, setDraftIncome] = useState<number>(
    activeBudget?.plannedIncome ?? 0
  );
  const [draftAllocations, setDraftAllocations] = useState<
    Record<string, number>
  >(() => {
    const map: Record<string, number> = {};
    db.expenseCategories.forEach((c) => {
      const existing = activeBudget?.allocations.find(
        (a) => a.category === c.name
      );
      map[c.name] = existing ? existing.plannedAmount : c.monthlyDefaultBudget;
    });
    return map;
  });

  const openBudgetEditor = () => {
    setDraftIncome(activeBudget?.plannedIncome ?? 0);
    const map: Record<string, number> = {};
    db.expenseCategories.forEach((c) => {
      const existing = activeBudget?.allocations.find(
        (a) => a.category === c.name
      );
      map[c.name] = existing ? existing.plannedAmount : 0;
    });
    setDraftAllocations(map);
    setEditingBudget(true);
  };

  const handleSaveBudget = () => {
    const now = new Date().toISOString();
    const updated: MonthlyBudget = {
      id: activeBudget?.id || `bgt_${selectedMonth}`,
      userId: db.users[0]?.id || 'usr_local_owner',
      monthKey: selectedMonth,
      plannedIncome: Math.max(0, Number(draftIncome) || 0),
      allocations: Object.entries(draftAllocations).map(
        ([category, plannedAmount]) => ({
          category,
          plannedAmount: Math.max(0, Number(plannedAmount) || 0),
        })
      ),
      createdAt: activeBudget?.createdAt || now,
      updatedAt: now,
    };
    onSaveBudget(updated);
    setEditingBudget(false);
  };

  // Monthly Category Spending Breakdown (excludes petty cash float expenses)
  const categoryBreakdown = useMemo(() => {
    const monthDebits = db.transactions.filter(
      (t) =>
        t.date.startsWith(selectedMonth) &&
        t.type === 'debit' &&
        !isPettyCashAccountTransaction(t, db.bankAccounts)
    );
    const spentByCat = new Map<string, number>();
    monthDebits.forEach((t) => {
      spentByCat.set(t.category, (spentByCat.get(t.category) || 0) + t.amount);
    });

    const allCats = new Set<string>([
      ...spentByCat.keys(),
      ...(activeBudget?.allocations
        .filter((a) => a.plannedAmount > 0)
        .map((a) => a.category) || []),
    ]);

    return Array.from(allCats)
      .map((cat) => {
        const spent = spentByCat.get(cat) || 0;
        const planned =
          activeBudget?.allocations.find((a) => a.category === cat)
            ?.plannedAmount || 0;
        return { category: cat, spent, planned };
      })
      .sort((a, b) => Math.max(b.spent, b.planned) - Math.max(a.spent, a.planned));
  }, [db.transactions, db.bankAccounts, selectedMonth, activeBudget]);

  const donutSlices = useMemo(() => {
    const top = categoryBreakdown
      .filter((c) => c.spent > 0)
      .slice(0, 5)
      .map((c, idx) => ({
        label: c.category,
        value: c.spent,
        color: CHART_COLORS[idx % CHART_COLORS.length],
      }));
    const rest = categoryBreakdown
      .filter((c) => c.spent > 0)
      .slice(5)
      .reduce((sum, c) => sum + c.spent, 0);
    if (rest > 0) {
      top.push({ label: 'Other Categories', value: rest, color: '#94a3b8' });
    }
    return top;
  }, [categoryBreakdown]);

  // 3-month Cash Flow Bar Comparison
  const cashFlowBars = useMemo(() => {
    const months = Array.from(
      new Set(db.transactions.map((t) => t.date.slice(0, 7)))
    )
      .sort()
      .slice(-4);

    return months.map((mk) => {
      const mTxs = db.transactions.filter(
        (t) => t.date.startsWith(mk) && !isPettyCashAccountTransaction(t, db.bankAccounts)
      );
      const inc = mTxs
        .filter((t) => t.type === 'credit')
        .reduce((s, t) => s + t.amount, 0);
      const exp = mTxs
        .filter((t) => t.type === 'debit' && t.category !== 'Investment / SIP')
        .reduce((s, t) => s + t.amount, 0);
      const sip = mTxs
        .filter((t) => t.type === 'debit' && t.category === 'Investment / SIP')
        .reduce((s, t) => s + t.amount, 0);
      return {
        label: formatMonthLabel(mk),
        series: [
          { name: 'Income', value: inc, color: '#059669' },
          { name: 'Expenses', value: exp, color: '#dc2626' },
          { name: 'SIP', value: sip, color: '#0284c7' },
        ],
      };
    });
  }, [db.transactions, db.bankAccounts]);

  // Investment snapshot trend
  const mfTrendPoints = useMemo(() => {
    return [...db.investmentSnapshots]
      .sort((a, b) => a.date.localeCompare(b.date))
      .slice(-6)
      .map((s) => ({
        label: formatMonthLabel(s.monthKey),
        primary: s.totalValue,
        secondary: s.totalInvested,
      }));
  }, [db.investmentSnapshots]);

  const periodReturns = useMemo(() => computePortfolioPeriodReturns(db), [db]);

  // Aggregate Loan Tenure Info
  const loanSummary = useMemo(() => {
    let maxRemainingEmis = 0;
    let nextDue = '';
    for (const loan of db.loans) {
      const m = generateLoanMetrics(loan);
      if (m.remainingEmis > maxRemainingEmis) {
        maxRemainingEmis = m.remainingEmis;
      }
      if (!nextDue || (m.nextEmiDate && m.nextEmiDate < nextDue)) {
        nextDue = m.nextEmiDate;
      }
    }
    return { maxRemainingEmis, nextDue };
  }, [db.loans]);

  const draftAllocatedTotal = Object.values(draftAllocations).reduce(
    (s, v) => s + (Number(v) || 0),
    0
  );

  const financialScore = useMemo(() => {
    // Deterministic score from real database ratios (0-100)
    if (kpis.monthlyIncome <= 0 && kpis.totalInvestmentValue <= 0 && kpis.cashBalance <= 0) {
      return 0;
    }
    const savingsScore = Math.min(40, Math.max(0, (kpis.savingsRatioPct / 30) * 40));
    const debtScore =
      kpis.debtToIncomePct <= 20
        ? 30
        : kpis.debtToIncomePct <= 35
          ? 22
          : kpis.debtToIncomePct <= 50
            ? 12
            : 4;
    const budgetScore =
      kpis.budgetAllocated <= 0
        ? 15
        : kpis.budgetUtilizationPct <= 90
          ? 30
          : kpis.budgetUtilizationPct <= 100
            ? 20
            : 8;
    return Math.round(Math.min(100, Math.max(0, savingsScore + debtScore + budgetScore)));
  }, [kpis]);

  const scoreLabel =
    financialScore >= 80
      ? 'Excellent'
      : financialScore >= 60
        ? 'Good'
        : financialScore >= 40
          ? 'Fair'
          : 'Starting';

  const filledSegments = Math.round((financialScore / 100) * 14);

  return (
    <div className="space-y-5">
      {/* Dashboard Variation Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          className="inline-flex flex-wrap items-center gap-1 p-1 rounded-full bg-white/75 dark:bg-slate-900/70 border border-white/85 dark:border-slate-700/70 shadow-xs"
          role="tablist"
          aria-label="Dashboard layout variations"
        >
          {VARIATION_OPTIONS.map((opt) => {
            const active = variation === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => handleSelectVariation(opt.id)}
                className={`px-3.5 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 transition-all ${
                  active
                    ? 'nd-nav-active'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      {variation === 'safe_to_spend' && (
        <SafeToSpendDashboard
          db={db}
          selectedMonth={selectedMonth}
          masked={masked}
          onNavigateTab={onNavigateTab}
          onNavigateSecondary={onNavigateSecondary}
        />
      )}

      {variation === 'wealth_tracker' && (
        <WealthTrackerDashboard
          db={db}
          selectedMonth={selectedMonth}
          masked={masked}
          onNavigateTab={onNavigateTab}
          onNavigateSecondary={onNavigateSecondary}
        />
      )}

      {variation === 'super_app' && (
        <SuperAppHubDashboard
          db={db}
          selectedMonth={selectedMonth}
          masked={masked}
          onNavigateTab={onNavigateTab}
          onNavigateSecondary={onNavigateSecondary}
        />
      )}

      {variation === 'classic' && (
      <>
      {/* Signature Iridescent Frosted Sky-Glass Balance Hero */}
      <section className="sky-hero-card p-6 sm:p-8">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
          <div className="space-y-3">
            <div className="flex items-center gap-2.5 text-xs font-medium text-slate-600 dark:text-slate-300">
              <span className="w-8 h-8 rounded-full bg-white/85 dark:bg-white/10 flex items-center justify-center shadow-xs shrink-0">
                <Wallet className="w-4 h-4 text-slate-900 dark:text-slate-100" />
              </span>
              <span>My Net Worth</span>
              <span aria-hidden="true">·</span>
              <span>{formatMonthLabel(selectedMonth)}</span>
              <span aria-hidden="true">·</span>
              <span>INR</span>
            </div>

            <div className="flex flex-wrap items-baseline gap-3">
              <h2 className="font-display text-4xl sm:text-5xl font-extrabold tracking-tight text-[#111318] dark:text-white tabular-nums">
                {formatINR(kpis.estimatedNetWorth, false, masked)}
              </h2>
              <span
                className={`inline-flex items-center gap-1.5 text-xs font-semibold ${
                  kpis.monthlySavings >= 0
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-rose-600 dark:text-rose-400'
                }`}
              >
                {kpis.monthlySavings >= 0 ? (
                  <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
                ) : (
                  <ArrowDownRight className="w-3.5 h-3.5 shrink-0" />
                )}
                {kpis.savingsRatioPct}% savings rate this month
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600 dark:text-slate-300 tabular-nums">
              <span>
                Liquid Bank{' '}
                <strong className="text-slate-900 dark:text-white">
                  {formatINR(kpis.cashBalance, false, masked)}
                </strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                Mutual Funds{' '}
                <strong className="text-emerald-700 dark:text-emerald-400">
                  {formatINR(kpis.mutualFundValue, false, masked)}
                </strong>
              </span>
              {kpis.stockEtfValue > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>
                    Stocks/ETFs{' '}
                    <strong className="text-emerald-700 dark:text-emerald-400">
                      {formatINR(kpis.stockEtfValue, false, masked)}
                    </strong>
                  </span>
                </>
              )}
              {kpis.cryptoValue > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>
                    Crypto{' '}
                    <strong className="text-emerald-700 dark:text-emerald-400">
                      {formatINR(kpis.cryptoValue, false, masked)}
                    </strong>
                  </span>
                </>
              )}
              <span aria-hidden="true">·</span>
              <span>
                Loans{' '}
                <strong className="text-rose-700 dark:text-rose-400">
                  {formatINR(kpis.totalOutstandingLoans, false, masked)}
                </strong>
              </span>
              {(kpis.pettyCashBalance > 0 || kpis.pendingReimbursements > 0) && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>
                    Petty Cash{' '}
                    <strong className="text-sky-700 dark:text-sky-400">
                      {formatINR(kpis.pettyCashBalance, false, masked)}
                    </strong>
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    Claims{' '}
                    <strong className="text-amber-700 dark:text-amber-400">
                      {formatINR(kpis.pendingReimbursements, false, masked)}
                    </strong>
                  </span>
                </>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => onNavigateTab('transactions')}
              className="inline-flex items-center gap-2 px-5 py-3 rounded-full bg-[#111318] hover:bg-slate-800 dark:bg-slate-100 dark:hover:bg-white text-white dark:text-[#111318] text-xs font-semibold transition-colors whitespace-nowrap shrink-0 shadow-sm"
            >
              <Plus className="w-4 h-4" />
              Add / Import SMS
            </button>
            <button
              type="button"
              onClick={() => onNavigateTab('investments')}
              className="inline-flex items-center gap-2 px-5 py-3 rounded-full bg-white/90 hover:bg-white dark:bg-slate-800/90 dark:hover:bg-slate-800 text-slate-900 dark:text-slate-100 text-xs font-semibold border border-white dark:border-white/10 transition-colors whitespace-nowrap shrink-0 shadow-xs"
            >
              <Camera className="w-4 h-4" />
              Scan MF
            </button>
          </div>
        </div>
      </section>

      {/* Segmented Financial Score + Paired Income / Outcome / Portfolio Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <section className="lg:col-span-5 nd-card p-5 sm:p-6 flex flex-col justify-between gap-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Financial Score
            </span>
            <span
              className={`text-xs font-semibold ${
                financialScore >= 80
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : financialScore >= 60
                    ? 'text-sky-700 dark:text-sky-400'
                    : 'text-amber-700 dark:text-amber-400'
              }`}
            >
              {scoreLabel}
            </span>
          </div>

          <div className="flex items-baseline justify-between gap-3">
            <div className="font-display tabular-nums">
              <span className="text-3xl font-extrabold text-[#111318] dark:text-white">
                {financialScore}
              </span>
              <span className="text-sm font-medium text-slate-400 ml-0.5">/100</span>
            </div>
            <span className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
              Savings {kpis.savingsRatioPct}% · EMI {kpis.debtToIncomePct}%
            </span>
          </div>

          <div
            className="grid grid-cols-14 gap-1.5"
            aria-label={`Financial score ${financialScore} out of 100`}
          >
            {Array.from({ length: 14 }).map((_, i) => (
              <span
                key={i}
                className={`h-2 rounded-full transition-colors ${
                  i < filledSegments
                    ? 'bg-[#111318] dark:bg-[#fae46e]'
                    : 'bg-slate-200 dark:bg-slate-700/70'
                }`}
              />
            ))}
          </div>
        </section>

        <div className="lg:col-span-7 grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="nd-card p-4 flex flex-col justify-between gap-2.5 bg-white/90 dark:bg-slate-900/85 border border-black/5 dark:border-white/10 rounded-[24px]">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">Income</span>
              <span className="w-7 h-7 rounded-full bg-slate-100 dark:bg-slate-800 flex items-center justify-center shrink-0">
                <ArrowUpRight className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
              </span>
            </div>
            <div className="text-lg font-extrabold text-[#111318] dark:text-white tabular-nums truncate">
              {formatINRCompact(kpis.monthlyIncome, masked)}
            </div>
          </div>

          <div className="nd-card p-4 flex flex-col justify-between gap-2.5 bg-white/90 dark:bg-slate-900/85 border border-black/5 dark:border-white/10 rounded-[24px]">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">Outcome</span>
              <span className="w-7 h-7 rounded-full bg-slate-100 dark:bg-slate-800 flex items-center justify-center shrink-0">
                <ArrowDownRight className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />
              </span>
            </div>
            <div className="text-lg font-extrabold text-[#111318] dark:text-white tabular-nums truncate">
              {formatINRCompact(kpis.monthlyExpenses, masked)}
            </div>
          </div>

          <div className="nd-card p-4 flex flex-col justify-between gap-2.5 bg-white/90 dark:bg-slate-900/85 border border-black/5 dark:border-white/10 rounded-[24px]">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">Savings</span>
              <span className="w-7 h-7 rounded-full bg-[#fae46e]/70 flex items-center justify-center shrink-0">
                <TrendingUp className="w-3.5 h-3.5 text-[#111318]" />
              </span>
            </div>
            <div
              className={`text-lg font-extrabold tabular-nums truncate ${
                kpis.monthlySavings >= 0
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : 'text-rose-600 dark:text-rose-400'
              }`}
            >
              {formatINRCompact(kpis.monthlySavings, masked)}
            </div>
          </div>

          <div className="nd-card p-4 flex flex-col justify-between gap-2.5 bg-white/90 dark:bg-slate-900/85 border border-black/5 dark:border-white/10 rounded-[24px]">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">SIP / Wealth</span>
              <span className="w-7 h-7 rounded-full bg-sky-100 dark:bg-sky-900/40 flex items-center justify-center shrink-0">
                <Wallet className="w-3.5 h-3.5 text-sky-700 dark:text-sky-400" />
              </span>
            </div>
            <div className="text-lg font-extrabold text-[#111318] dark:text-white tabular-nums truncate">
              {formatINRCompact(kpis.totalInvestmentValue, masked)}
            </div>
          </div>
        </div>
      </div>

      {/* Cash Flow & Category Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6">
          <div className="flex items-center justify-between gap-4 mb-4">
            <div>
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Monthly Cash Flow
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Income vs Expenses vs SIP Investments across recent months
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('reports')}
              className="text-xs font-medium text-emerald-700 dark:text-emerald-400 hover:underline whitespace-nowrap shrink-0"
            >
              Full Report
            </button>
          </div>
          <BarComparisonChart data={cashFlowBars} masked={masked} />
        </section>

        <section className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6">
          <div className="flex items-center justify-between gap-4 mb-4">
            <div>
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Expense Distribution
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {formatMonthLabel(selectedMonth)} category share
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('transactions')}
              className="text-xs font-medium text-emerald-700 dark:text-emerald-400 hover:underline whitespace-nowrap shrink-0"
            >
              View Ledger
            </button>
          </div>
          <DonutChart
            slices={donutSlices}
            centerLabel="Total Outflow"
            centerValue={formatINRCompact(
              kpis.monthlyExpenses + kpis.monthlyInvestments,
              masked
            )}
            masked={masked}
          />
        </section>
      </div>

      {/* Month-over-Month Comparative Spending Analysis */}
      <MoMComparisonWidget
        db={db}
        selectedMonth={selectedMonth}
        masked={masked}
        onViewTransactions={() => onNavigateTab('transactions')}
      />

      {/* Budget Overview (Planned vs Actual) & Financial Health */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div>
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Monthly Budget Overview
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Planned Income: {formatINR(activeBudget?.plannedIncome || 0, false, masked)} · Allocated:{' '}
                {formatINR(kpis.budgetAllocated, false, masked)} · Remaining:{' '}
                <span
                  className={
                    kpis.budgetRemaining >= 0
                      ? 'text-emerald-700 dark:text-emerald-400 font-medium'
                      : 'text-rose-600 dark:text-rose-400 font-medium'
                  }
                >
                  {formatINR(kpis.budgetRemaining, false, masked)}
                </span>
              </p>
            </div>
            <button
              type="button"
              onClick={openBudgetEditor}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-medium text-slate-800 dark:text-slate-200 transition-colors whitespace-nowrap shrink-0"
            >
              <Pencil className="w-3.5 h-3.5" />
              Customize Budget
            </button>
          </div>

          {/* Utilization Meter */}
          <div className="mb-5">
            <div className="flex items-center justify-between text-xs mb-1.5">
              <span className="text-slate-600 dark:text-slate-400">
                Budget Utilization ({kpis.budgetUtilizationPct}%)
              </span>
              <span className="font-mono tabular-nums text-slate-800 dark:text-slate-200 font-medium">
                {formatINR(kpis.monthlyExpenses + kpis.monthlyInvestments, false, masked)} /{' '}
                {formatINR(kpis.budgetAllocated, false, masked)}
              </span>
            </div>
            <div className="w-full h-2.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
              <div
                className={`h-full rounded-full transition-all ${
                  kpis.budgetUtilizationPct > 100
                    ? 'bg-rose-600'
                    : kpis.budgetUtilizationPct > 85
                      ? 'bg-amber-500'
                      : 'bg-emerald-600'
                }`}
                style={{ width: `${Math.min(100, Math.max(0, kpis.budgetUtilizationPct))}%` }}
              />
            </div>
          </div>

          <div className="space-y-3 max-h-72 overflow-y-auto pr-1">
            {categoryBreakdown.map((item) => {
              const pct =
                item.planned > 0
                  ? Math.round((item.spent / item.planned) * 100)
                  : item.spent > 0
                    ? 100
                    : 0;
              const isOver = item.planned > 0 && item.spent > item.planned;
              return (
                <div key={item.category} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                      {item.category}
                      {isOver && (
                        <span className="text-rose-600 dark:text-rose-400 font-semibold">
                          · Over budget
                        </span>
                      )}
                    </span>
                    <span className="font-mono tabular-nums text-slate-600 dark:text-slate-400">
                      <strong className="text-slate-900 dark:text-slate-100">
                        {formatINR(item.spent, false, masked)}
                      </strong>{' '}
                      / {item.planned > 0 ? formatINR(item.planned, false, masked) : 'Unbudgeted'}
                    </span>
                  </div>
                  <div className="w-full h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div
                      className={`h-full rounded-full ${
                        isOver ? 'bg-rose-600' : 'bg-emerald-600/80'
                      }`}
                      style={{ width: `${Math.min(100, pct)}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Financial Health Ratios */}
        <section className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Financial Health Ratios
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Computed from actual monthly inflows, outflows & reserves
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigateSecondary('goals')}
                className="text-xs font-medium text-emerald-700 dark:text-emerald-400 hover:underline whitespace-nowrap shrink-0"
              >
                Goals & SIPs
              </button>
            </div>

            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              <div className="py-3 flex items-center justify-between text-sm">
                <div>
                  <div className="font-medium text-slate-800 dark:text-slate-200">Savings Ratio</div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">Target ≥ 20% of income</div>
                </div>
                <div className="text-right font-mono tabular-nums">
                  <div className="font-bold text-slate-900 dark:text-slate-100">
                    {kpis.savingsRatioPct}%
                  </div>
                  <div
                    className={`text-[11px] ${
                      kpis.savingsRatioPct >= 20
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-amber-600 dark:text-amber-400'
                    }`}
                  >
                    {kpis.savingsRatioPct >= 20 ? 'Healthy' : 'Needs boost'}
                  </div>
                </div>
              </div>

              <div className="py-3 flex items-center justify-between text-sm">
                <div>
                  <div className="font-medium text-slate-800 dark:text-slate-200">Expense-to-Income</div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">Includes EMIs & living costs</div>
                </div>
                <div className="text-right font-mono tabular-nums">
                  <div className="font-bold text-slate-900 dark:text-slate-100">
                    {kpis.expenseToIncomePct}%
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    {kpis.expenseToIncomePct <= 65 ? 'Controlled' : 'High burn'}
                  </div>
                </div>
              </div>

              <div className="py-3 flex items-center justify-between text-sm">
                <div>
                  <div className="font-medium text-slate-800 dark:text-slate-200">Debt-to-Income (EMI)</div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">Recommended ≤ 35%</div>
                </div>
                <div className="text-right font-mono tabular-nums">
                  <div className="font-bold text-slate-900 dark:text-slate-100">
                    {kpis.debtToIncomePct}%
                  </div>
                  <div
                    className={`text-[11px] ${
                      kpis.debtToIncomePct <= 35
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-rose-600 dark:text-rose-400'
                    }`}
                  >
                    {kpis.debtToIncomePct <= 35 ? 'Safe range' : 'Elevated EMI'}
                  </div>
                </div>
              </div>

              <div className="py-3 flex items-center justify-between text-sm">
                <div>
                  <div className="font-medium text-slate-800 dark:text-slate-200">SIP Allocation</div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">Monthly equity & debt SIPs</div>
                </div>
                <div className="text-right font-mono tabular-nums">
                  <div className="font-bold text-slate-900 dark:text-slate-100">
                    {kpis.investmentAllocationPct}%
                  </div>
                  <div className="text-[11px] text-sky-600 dark:text-sky-400">
                    {formatINR(kpis.monthlySipCommitment, false, masked)}/mo
                  </div>
                </div>
              </div>

              <div className="py-3 flex items-center justify-between text-sm">
                <div>
                  <div className="font-medium text-slate-800 dark:text-slate-200">Emergency Fund Coverage</div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">Liquid bank + debt funds</div>
                </div>
                <div className="text-right font-mono tabular-nums">
                  <div className="font-bold text-slate-900 dark:text-slate-100">
                    {kpis.emergencyFundMonths} mos
                  </div>
                  <div
                    className={`text-[11px] ${
                      kpis.emergencyFundMonths >= 6
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-amber-600 dark:text-amber-400'
                    }`}
                  >
                    {kpis.emergencyFundMonths >= 6 ? '6+ mos covered' : 'Target: 6 mos'}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>
      </div>

      {/* Investment Growth & Loan Summary */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6">
          <div className="flex items-center justify-between gap-4 mb-4">
            <div>
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-emerald-600" />
                Investment Portfolio Growth
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Invested: {formatINR(kpis.totalInvested, false, masked)} · Value:{' '}
                {formatINR(kpis.totalInvestmentValue, false, masked)} · Gain:{' '}
                <span
                  className={`font-medium ${
                    kpis.totalInvestmentGain >= 0
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-rose-600 dark:text-rose-400'
                  }`}
                >
                  {kpis.totalInvestmentGain >= 0 ? '+' : ''}
                  {formatINR(kpis.totalInvestmentGain, false, masked)} ({kpis.totalInvestmentReturnPct}%)
                </span>
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('investments')}
              className="text-xs font-medium text-emerald-700 dark:text-emerald-400 hover:underline whitespace-nowrap shrink-0"
            >
              Manage Portfolio
            </button>
          </div>

          {periodReturns.totalHoldingsCount > 0 && (
            <div className="mb-4 pb-3 border-b border-slate-100 dark:border-slate-800 space-y-2">
              <div className="inline-flex items-center gap-0.5 p-0.5 bg-slate-100 dark:bg-slate-800 rounded-lg text-[10px]">
                {(
                  [
                    { key: 'all', label: 'All' },
                    { key: 'mutual_fund', label: 'MF' },
                    { key: 'stock_etf', label: 'Stocks/ETF' },
                    { key: 'crypto', label: 'Crypto' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => setRoiBucket(opt.key)}
                    className={`px-2 py-0.5 rounded-md font-medium whitespace-nowrap transition-colors ${
                      roiBucket === opt.key
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-5 gap-2">
                {RETURN_PERIODS.map((p) => {
                  const m =
                    roiBucket === 'all'
                      ? periodReturns.byPeriod[p.key]
                      : periodReturns.byBucket[roiBucket].periods[p.key];
                  const tone =
                    m.pct === null
                      ? 'text-slate-400 dark:text-slate-500'
                      : m.pct > 0
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : m.pct < 0
                          ? 'text-rose-600 dark:text-rose-400'
                          : 'text-slate-600 dark:text-slate-300';
                  return (
                    <button
                      key={p.key}
                      type="button"
                      onClick={() => onNavigateTab('investments')}
                      className="text-left rounded-lg px-2 py-1.5 hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors"
                    >
                      <div className="text-[10px] font-medium text-slate-500 dark:text-slate-400">
                        {p.label}
                      </div>
                      <div className={`text-xs font-bold font-mono tabular-nums mt-0.5 ${tone}`}>
                        {formatSignedPct(m.pct)}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <TrendLineChart
            points={mfTrendPoints}
            primaryLabel="Market Value"
            secondaryLabel="Invested Capital"
            masked={masked}
          />
        </section>

        <section className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <Landmark className="w-4 h-4 text-slate-600 dark:text-slate-300" />
                Loan & EMI Summary
              </h3>
              <button
                type="button"
                onClick={() => onNavigateTab('loans')}
                className="text-xs font-medium text-emerald-700 dark:text-emerald-400 hover:underline whitespace-nowrap shrink-0"
              >
                Amortization
              </button>
            </div>

            <div className="grid grid-cols-2 gap-4 py-3 border-y border-slate-100 dark:border-slate-800">
              <div>
                <div className="text-xs text-slate-500 dark:text-slate-400">Outstanding Principal</div>
                <div className="text-lg font-bold text-slate-900 dark:text-slate-100 tabular-nums mt-0.5">
                  {formatINR(kpis.totalOutstandingLoans, false, masked)}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500 dark:text-slate-400">Monthly EMI Total</div>
                <div className="text-lg font-bold text-slate-900 dark:text-slate-100 tabular-nums mt-0.5">
                  {formatINR(kpis.monthlyEmiCommitment, false, masked)}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500 dark:text-slate-400">Principal Repaid</div>
                <div className="text-base font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums mt-0.5">
                  {formatINR(kpis.totalLoanPrincipalRepaid, false, masked)}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500 dark:text-slate-400">Max Remaining Tenure</div>
                <div className="text-base font-semibold text-slate-900 dark:text-slate-100 tabular-nums mt-0.5">
                  {loanSummary.maxRemainingEmis} months
                </div>
              </div>
            </div>

            <div className="mt-4 space-y-2.5">
              {db.loans.map((loan) => {
                const m = generateLoanMetrics(loan);
                const repaidPct =
                  loan.principalAmount > 0
                    ? Math.round((m.principalRepaid / loan.principalAmount) * 100)
                    : 0;
                return (
                  <div key={loan.id} className="text-xs space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="font-medium text-slate-800 dark:text-slate-200 truncate">
                        {loan.name}
                      </span>
                      <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400 shrink-0 ml-2">
                        Next: {formatDateDDMMYYYY(m.nextEmiDate)}
                      </span>
                    </div>
                    <div className="w-full h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div
                        className="h-full bg-sky-600 rounded-full"
                        style={{ width: `${repaidPct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
              {db.loans.length === 0 && (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  No active loans recorded.
                </p>
              )}
            </div>
          </div>

          {/* Pending SMS Alert & Petty Cash Claims Reminder */}
          <div className="mt-5 pt-4 border-t border-slate-100 dark:border-slate-800 space-y-2 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-slate-600 dark:text-slate-400 flex items-center gap-1.5">
                <MessageSquareText className="w-3.5 h-3.5 text-amber-600" />
                {db.transactions.filter((t) => !t.isReconciled).length} SMS alerts awaiting review
              </span>
              <button
                type="button"
                onClick={() => onNavigateTab('transactions')}
                className="font-medium text-slate-900 dark:text-slate-100 hover:underline"
              >
                Reconcile
              </button>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-600 dark:text-slate-400 flex items-center gap-1.5">
                <Wallet className="w-3.5 h-3.5 text-sky-600" />
                Petty Cash: {formatINR(kpis.pettyCashBalance, false, masked)} · Pending Claims:{' '}
                {formatINR(kpis.pendingReimbursements, false, masked)}
              </span>
              <button
                type="button"
                onClick={() => onNavigateSecondary('petty_cash')}
                className="font-medium text-emerald-700 dark:text-emerald-400 hover:underline"
              >
                Petty Cash &amp; Claims
              </button>
            </div>
          </div>
        </section>
      </div>

      {/* Budget Customization Modal */}
      {editingBudget && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="w-full sm:max-w-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-t-3xl sm:rounded-2xl p-6 max-h-[90vh] flex flex-col">
            <div className="flex items-center justify-between pb-4 border-b border-slate-200 dark:border-slate-800">
              <div>
                <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                  Customize Monthly Budget ({formatMonthLabel(selectedMonth)})
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Adjust planned monthly income and category allocations in INR
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingBudget(false)}
                className="text-xs font-medium text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 px-2 py-1"
              >
                Close
              </button>
            </div>

            <div className="overflow-y-auto py-4 space-y-4 flex-1">
              <div className="bg-slate-50 dark:bg-slate-800/60 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Planned Monthly Income (₹)
                  </label>
                  <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Allocated: {formatINR(draftAllocatedTotal)} · Remaining:{' '}
                    {formatINR(draftIncome - draftAllocatedTotal)}
                  </div>
                </div>
                <input
                  type="number"
                  value={draftIncome}
                  onChange={(e) => setDraftIncome(Number(e.target.value))}
                  className="w-full sm:w-44 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-mono tabular-nums text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {db.expenseCategories.map((cat) => (
                  <div
                    key={cat.id}
                    className="flex items-center justify-between gap-2 p-2.5 rounded-xl border border-slate-200 dark:border-slate-800"
                  >
                    <label className="text-xs font-medium text-slate-700 dark:text-slate-300 truncate">
                      {cat.name}
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={draftAllocations[cat.name] ?? 0}
                      onChange={(e) =>
                        setDraftAllocations((prev) => ({
                          ...prev,
                          [cat.name]: Number(e.target.value),
                        }))
                      }
                      className="w-28 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono tabular-nums text-right text-slate-900 dark:text-slate-100"
                    />
                  </div>
                ))}
              </div>
            </div>

            <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
              <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                {draftAllocatedTotal > draftIncome ? (
                  <>
                    <ShieldAlert className="w-4 h-4 text-amber-600" />
                    Allocations exceed planned income
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                    Balanced plan ({Math.round(((draftIncome - draftAllocatedTotal) / Math.max(1, draftIncome)) * 100)}% savings)
                  </>
                )}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setEditingBudget(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleSaveBudget}
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
                >
                  Save Budget
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
      </>
      )}
    </div>
  );
}
