import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  CalendarClock,
  Car,
  Check,
  Copy,
  Film,
  GraduationCap,
  HeartPulse,
  Home,
  Landmark,
  Lightbulb,
  QrCode,
  Receipt,
  Send,
  ShieldCheck,
  ShoppingBag,
  Smartphone,
  Target,
  TrendingUp,
  Users,
  Utensils,
  Wallet,
  X,
  Zap,
  Plane,
  Calculator,
  NotebookPen,
  Briefcase,
} from 'lucide-react';
import type {
  PrimaryTab,
  SecondaryView,
  SmartMoneyDatabase,
  Transaction,
} from '../types/finance';
import {
  computeDashboardKPIs,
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
import { BarComparisonChart, DonutChart } from './Charts';

interface VariationCommonProps {
  db: SmartMoneyDatabase;
  selectedMonth: string;
  masked: boolean;
  onNavigateTab: (tab: PrimaryTab) => void;
  onNavigateSecondary: (view: SecondaryView) => void;
}

function getDaysRemainingInMonth(monthKey: string): { totalDays: number; daysLeft: number; dayElapsed: number } {
  const [yStr, mStr] = monthKey.split('-');
  const y = Number(yStr) || new Date().getFullYear();
  const m = (Number(mStr) || new Date().getMonth() + 1) - 1;
  const totalDays = new Date(y, m + 1, 0).getDate();
  const now = new Date();
  if (now.getFullYear() === y && now.getMonth() === m) {
    const dayElapsed = now.getDate();
    return { totalDays, dayElapsed, daysLeft: Math.max(1, totalDays - dayElapsed + 1) };
  }
  const targetStart = new Date(y, m, 1);
  if (targetStart < now) {
    return { totalDays, dayElapsed: totalDays, daysLeft: 1 };
  }
  return { totalDays, dayElapsed: 0, daysLeft: totalDays };
}

function getMerchantIcon(tx: Transaction) {
  const hay = `${tx.category} ${tx.merchant}`.toLowerCase();
  if (hay.includes('food') || hay.includes('restaurant') || hay.includes('swiggy') || hay.includes('zomato')) {
    return { icon: Utensils, bg: 'bg-orange-500/12', text: 'text-orange-600 dark:text-orange-400' };
  }
  if (hay.includes('grocery') || hay.includes('shop') || hay.includes('amazon') || hay.includes('flipkart')) {
    return { icon: ShoppingBag, bg: 'bg-pink-500/12', text: 'text-pink-600 dark:text-pink-400' };
  }
  if (hay.includes('electric') || hay.includes('bill') || hay.includes('gas') || hay.includes('water')) {
    return { icon: Zap, bg: 'bg-amber-500/12', text: 'text-amber-600 dark:text-amber-400' };
  }
  if (hay.includes('fuel') || hay.includes('petrol') || hay.includes('vehicle') || hay.includes('car') || hay.includes('uber')) {
    return { icon: Car, bg: 'bg-sky-500/12', text: 'text-sky-600 dark:text-sky-400' };
  }
  if (hay.includes('rent') || hay.includes('home') || hay.includes('maintenance')) {
    return { icon: Home, bg: 'bg-emerald-500/12', text: 'text-emerald-600 dark:text-emerald-400' };
  }
  if (hay.includes('mobile') || hay.includes('internet') || hay.includes('broadband') || hay.includes('recharge')) {
    return { icon: Smartphone, bg: 'bg-indigo-500/12', text: 'text-indigo-600 dark:text-indigo-400' };
  }
  if (hay.includes('medical') || hay.includes('health') || hay.includes('hospital') || hay.includes('pharmacy')) {
    return { icon: HeartPulse, bg: 'bg-rose-500/12', text: 'text-rose-600 dark:text-rose-400' };
  }
  if (hay.includes('education') || hay.includes('school') || hay.includes('tuition')) {
    return { icon: GraduationCap, bg: 'bg-teal-500/12', text: 'text-teal-600 dark:text-teal-400' };
  }
  if (hay.includes('travel') || hay.includes('flight') || hay.includes('hotel')) {
    return { icon: Plane, bg: 'bg-cyan-500/12', text: 'text-cyan-600 dark:text-cyan-400' };
  }
  if (hay.includes('entertain') || hay.includes('ott') || hay.includes('movie') || hay.includes('netflix')) {
    return { icon: Film, bg: 'bg-purple-500/12', text: 'text-purple-600 dark:text-purple-400' };
  }
  if (hay.includes('sip') || hay.includes('invest') || hay.includes('mutual') || hay.includes('stock')) {
    return { icon: TrendingUp, bg: 'bg-emerald-500/12', text: 'text-emerald-600 dark:text-emerald-400' };
  }
  if (hay.includes('emi') || hay.includes('loan')) {
    return { icon: Landmark, bg: 'bg-blue-500/12', text: 'text-blue-600 dark:text-blue-400' };
  }
  return { icon: Receipt, bg: 'bg-slate-500/12', text: 'text-slate-600 dark:text-slate-300' };
}

/* ============================================================================
   VARIATION A — Minimalist & Calm ("Safe-to-Spend")
   ============================================================================ */
export function SafeToSpendDashboard({
  db,
  selectedMonth,
  masked,
  onNavigateTab,
  onNavigateSecondary,
}: VariationCommonProps) {
  const [paceMode, setPaceMode] = useState<'daily' | 'monthly'>('daily');

  const kpis = useMemo(() => computeDashboardKPIs(db, selectedMonth), [db, selectedMonth]);
  const { totalDays, daysLeft, dayElapsed } = useMemo(
    () => getDaysRemainingInMonth(selectedMonth),
    [selectedMonth]
  );

  const activeBillsMonthly = useMemo(() => {
    return (db.recurringBills || [])
      .filter((b) => b.status === 'active')
      .reduce((sum, b) => {
        const amt = Number(b.amount) || 0;
        if (b.frequency === 'quarterly') return sum + amt / 3;
        if (b.frequency === 'annual') return sum + amt / 12;
        return sum + amt;
      }, 0);
  }, [db.recurringBills]);

  const spendingEnvelope = useMemo(() => {
    if (kpis.budgetAllocated > 0) return kpis.budgetAllocated;
    return Math.max(0, kpis.monthlyIncome - kpis.monthlyEmiCommitment - activeBillsMonthly);
  }, [kpis.budgetAllocated, kpis.monthlyIncome, kpis.monthlyEmiCommitment, activeBillsMonthly]);

  const spentSoFar = kpis.monthlyExpenses + (kpis.budgetAllocated > 0 ? kpis.monthlyInvestments : 0);
  const monthlySafeToSpend = Math.max(0, spendingEnvelope - spentSoFar);
  const isOverspent = spendingEnvelope > 0 && spentSoFar > spendingEnvelope;
  const overspentAmount = Math.max(0, spentSoFar - spendingEnvelope);
  const dailySafeToSpend = monthlySafeToSpend / Math.max(1, daysLeft);

  const usedPct =
    spendingEnvelope > 0 ? Math.min(100, Math.round((spentSoFar / spendingEnvelope) * 100)) : 0;
  const barTone =
    isOverspent || usedPct >= 95
      ? 'bg-rose-500'
      : usedPct >= 75
      ? 'bg-amber-500'
      : 'bg-emerald-500';

  const heroValue = paceMode === 'daily' ? dailySafeToSpend : monthlySafeToSpend;

  return (
    <div className="max-w-4xl mx-auto space-y-8 py-2">
      {/* Calm Single-Metric Hero */}
      <section className="sky-hero-card px-7 py-10 sm:px-12 sm:py-14 text-center space-y-6">
        <div className="inline-flex items-center p-1 rounded-full bg-white/75 dark:bg-slate-900/65 border border-white/80 dark:border-slate-700/70">
          <button
            type="button"
            onClick={() => setPaceMode('daily')}
            className={`px-4 py-1.5 rounded-full text-xs font-semibold transition-all ${
              paceMode === 'daily'
                ? 'nd-nav-active'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            Daily pace
          </button>
          <button
            type="button"
            onClick={() => setPaceMode('monthly')}
            className={`px-4 py-1.5 rounded-full text-xs font-semibold transition-all ${
              paceMode === 'monthly'
                ? 'nd-nav-active'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            Monthly left
          </button>
        </div>

        <div className="space-y-2">
          <p className="text-sm font-medium text-slate-600 dark:text-slate-300">
            {isOverspent
              ? `Over plan in ${formatMonthLabel(selectedMonth)}`
              : paceMode === 'daily'
              ? `Safe to spend today · ${daysLeft} day${daysLeft === 1 ? '' : 's'} remaining`
              : `Safe to spend in ${formatMonthLabel(selectedMonth)}`}
          </p>
          <h2
            className={`font-display text-5xl sm:text-6xl font-extrabold tracking-tight tabular-nums ${
              isOverspent
                ? 'text-rose-600 dark:text-rose-400'
                : 'text-[#141226] dark:text-white'
            }`}
          >
            {isOverspent
              ? `-${formatINR(overspentAmount, false, masked)}`
              : formatINR(heroValue, false, masked)}
          </h2>
          {spendingEnvelope <= 0 && (
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto pt-1">
              Set a monthly budget or record income to calculate your calm daily spending allowance.
            </p>
          )}
        </div>

        {/* Simple Progress Bar */}
        <div className="max-w-lg mx-auto space-y-2.5 pt-2">
          <div className="w-full h-3 rounded-full bg-white/80 dark:bg-slate-800/80 overflow-hidden shadow-inner">
            <div
              className={`h-full rounded-full transition-all duration-300 ${barTone}`}
              style={{ width: `${usedPct}%` }}
            />
          </div>
          <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-300 tabular-nums">
            <span>
              Spent <strong className="text-slate-900 dark:text-white">{formatINR(spentSoFar, false, masked)}</strong>
            </span>
            <span className="font-semibold">{usedPct}% used</span>
            <span>
              Of <strong className="text-slate-900 dark:text-white">{formatINR(spendingEnvelope, false, masked)}</strong>
            </span>
          </div>
        </div>
      </section>

      {/* Three Calm Supporting Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
        <div className="nd-card p-6 space-y-1.5 text-center sm:text-left">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Liquid cash available
          </div>
          <div className="font-display text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
            {formatINR(kpis.cashBalance, false, masked)}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400">
            Day {dayElapsed} of {totalDays}
          </div>
        </div>

        <div className="nd-card p-6 space-y-1.5 text-center sm:text-left">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Bills &amp; EMIs set aside
          </div>
          <div className="font-display text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
            {formatINR(kpis.monthlyEmiCommitment + activeBillsMonthly, false, masked)}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400">
            Monthly recurring obligations
          </div>
        </div>

        <div className="nd-card p-6 space-y-1.5 text-center sm:text-left">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Saved this month
          </div>
          <div
            className={`font-display text-2xl font-bold tabular-nums ${
              kpis.monthlySavings >= 0
                ? 'text-emerald-600 dark:text-emerald-400'
                : 'text-rose-600 dark:text-rose-400'
            }`}
          >
            {formatINR(kpis.monthlySavings, false, masked)}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400">
            {kpis.savingsRatioPct}% savings rate
          </div>
        </div>
      </div>

      {/* Gentle Quick Actions */}
      <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
        <button
          type="button"
          onClick={() => onNavigateTab('transactions')}
          className="px-6 py-3 rounded-full text-sm font-semibold nd-nav-active"
        >
          Log an expense
        </button>
        <button
          type="button"
          onClick={() => onNavigateTab('budget')}
          className="px-6 py-3 rounded-full text-sm font-semibold bg-white/85 dark:bg-slate-900/80 border border-slate-200/80 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:border-indigo-400"
        >
          Adjust monthly budget
        </button>
        <button
          type="button"
          onClick={() => onNavigateSecondary('bills')}
          className="px-6 py-3 rounded-full text-sm font-semibold bg-white/85 dark:bg-slate-900/80 border border-slate-200/80 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:border-indigo-400"
        >
          Check upcoming bills
        </button>
      </div>
    </div>
  );
}

/* ============================================================================
   VARIATION B — Data-Rich & Analytical ("Wealth Tracker")
   ============================================================================ */
function SparklineChart({
  values,
  positive,
}: {
  values: number[];
  positive: boolean;
}) {
  if (values.length < 2) {
    return (
      <div className="h-16 flex items-center text-[11px] text-slate-400">
        Add monthly snapshots or transactions to plot net worth trend
      </div>
    );
  }
  const width = 320;
  const height = 64;
  const pad = 4;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = Math.max(1, max - min);
  const pts = values.map((v, i) => {
    const x = pad + (i / (values.length - 1)) * (width - pad * 2);
    const y = height - pad - ((v - min) / range) * (height - pad * 2);
    return { x, y };
  });
  const linePath = pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  const areaPath = `${linePath} L${pts[pts.length - 1].x.toFixed(1)},${height} L${pts[0].x.toFixed(1)},${height} Z`;
  const stroke = positive ? '#10b981' : '#f43f5e';
  const fill = positive ? 'rgba(16, 185, 129, 0.16)' : 'rgba(244, 63, 94, 0.14)';

  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-16 overflow-visible">
      <path d={areaPath} fill={fill} />
      <path
        d={linePath}
        fill="none"
        stroke={stroke}
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle
        cx={pts[pts.length - 1].x}
        cy={pts[pts.length - 1].y}
        r="3.5"
        fill={stroke}
      />
    </svg>
  );
}

export function WealthTrackerDashboard({
  db,
  selectedMonth,
  masked,
  onNavigateTab,
}: VariationCommonProps) {
  const kpis = useMemo(() => computeDashboardKPIs(db, selectedMonth), [db, selectedMonth]);
  const periodReturns = useMemo(() => computePortfolioPeriodReturns(db), [db]);

  const totalAssets = kpis.cashBalance + kpis.totalInvestmentValue;

  // Sparkline points derived from real snapshots or monthly transaction cashflow
  const sparkline = useMemo(() => {
    const snaps = [...db.investmentSnapshots]
      .sort((a, b) => a.date.localeCompare(b.date))
      .slice(-10);
    if (snaps.length >= 2) {
      const vals = snaps.map((s) => s.totalValue + kpis.cashBalance - kpis.totalOutstandingLoans);
      const first = vals[0];
      const last = vals[vals.length - 1];
      const deltaPct = first !== 0 ? ((last - first) / Math.abs(first)) * 100 : 0;
      return { values: vals, deltaPct };
    }
    const months = Array.from(new Set(db.transactions.map((t) => t.date.slice(0, 7))))
      .sort()
      .slice(-6);
    if (months.length >= 2) {
      let cumulative = 0;
      const vals = months.map((mk) => {
        const mTxs = db.transactions.filter(
          (t) => t.date.startsWith(mk) && !isPettyCashAccountTransaction(t, db.bankAccounts)
        );
        const net = mTxs.reduce((s, t) => s + (t.type === 'credit' ? t.amount : -t.amount), 0);
        cumulative += net;
        return cumulative;
      });
      const deltaPct =
        vals[0] !== 0 ? ((vals[vals.length - 1] - vals[0]) / Math.abs(vals[0])) * 100 : 0;
      return { values: vals, deltaPct };
    }
    return { values: [] as number[], deltaPct: kpis.totalInvestmentReturnPct };
  }, [db.investmentSnapshots, db.transactions, db.bankAccounts, kpis]);

  const assetSlices = useMemo(
    () =>
      [
        { label: 'Liquid Cash', value: Math.max(0, kpis.cashBalance), color: '#0ea5e9' },
        { label: 'Mutual Funds', value: Math.max(0, kpis.mutualFundValue), color: '#10b981' },
        { label: 'Stocks / ETFs', value: Math.max(0, kpis.stockEtfValue), color: '#6366f1' },
        { label: 'Crypto', value: Math.max(0, kpis.cryptoValue), color: '#f59e0b' },
      ].filter((s) => s.value > 0),
    [kpis]
  );

  const cashFlowBars = useMemo(() => {
    const months = Array.from(new Set(db.transactions.map((t) => t.date.slice(0, 7))))
      .sort()
      .slice(-4);
    return months.map((mk) => {
      const mTxs = db.transactions.filter(
        (t) => t.date.startsWith(mk) && !isPettyCashAccountTransaction(t, db.bankAccounts)
      );
      return {
        label: formatMonthLabel(mk),
        series: [
          {
            name: 'Income',
            value: mTxs.filter((t) => t.type === 'credit').reduce((s, t) => s + t.amount, 0),
            color: '#10b981',
          },
          {
            name: 'Expenses',
            value: mTxs
              .filter((t) => t.type === 'debit' && t.category !== 'Investment / SIP')
              .reduce((s, t) => s + t.amount, 0),
            color: '#f43f5e',
          },
        ],
      };
    });
  }, [db.transactions, db.bankAccounts]);

  const topCategories = useMemo(() => {
    const map = new Map<string, number>();
    db.transactions
      .filter(
        (t) =>
          t.date.startsWith(selectedMonth) &&
          t.type === 'debit' &&
          !isPettyCashAccountTransaction(t, db.bankAccounts)
      )
      .forEach((t) => map.set(t.category, (map.get(t.category) || 0) + t.amount));
    const total = Array.from(map.values()).reduce((s, v) => s + v, 0);
    return Array.from(map.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([category, amount]) => ({
        category,
        amount,
        sharePct: total > 0 ? Math.round((amount / total) * 100) : 0,
      }));
  }, [db.transactions, db.bankAccounts, selectedMonth]);

  const buckets: Array<{ id: 'all' | ReturnAssetBucket; label: string }> = [
    { id: 'all', label: 'Total Portfolio' },
    { id: 'mutual_fund', label: 'Mutual Funds' },
    { id: 'stock_etf', label: 'Stocks / ETFs' },
    { id: 'crypto', label: 'Crypto' },
  ];

  const positiveSpark = sparkline.deltaPct >= 0;

  return (
    <div className="space-y-4">
      {/* Dense Net Worth + Sparkline Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <section className="lg:col-span-5 sky-hero-card p-5 flex flex-col justify-between gap-3">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                Net Worth · {formatMonthLabel(selectedMonth)}
              </div>
              <div className="font-display text-3xl sm:text-4xl font-extrabold text-[#141226] dark:text-white font-mono tabular-nums mt-1">
                {formatINR(kpis.estimatedNetWorth, false, masked)}
              </div>
            </div>
            <span
              className={`inline-flex items-center gap-0.5 text-xs font-mono font-bold px-2.5 py-1 rounded-full ${
                positiveSpark
                  ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                  : 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
              }`}
            >
              {positiveSpark ? (
                <ArrowUpRight className="w-3.5 h-3.5" />
              ) : (
                <ArrowDownRight className="w-3.5 h-3.5" />
              )}
              {formatSignedPct(sparkline.deltaPct)}
            </span>
          </div>

          <SparklineChart values={sparkline.values} positive={positiveSpark} />

          <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-300 border-t border-slate-900/10 dark:border-white/10 pt-2.5">
            <span>Assets {formatINRCompact(totalAssets, masked)}</span>
            <span className="text-rose-600 dark:text-rose-400">
              Debt -{formatINRCompact(kpis.totalOutstandingLoans, masked)}
            </span>
          </div>
        </section>

        {/* Compact 6-Tile KPI Matrix */}
        <div className="lg:col-span-7 grid grid-cols-2 sm:grid-cols-3 gap-3">
          {[
            {
              label: 'Total Investments',
              val: formatINRCompact(kpis.totalInvestmentValue, masked),
              delta: kpis.totalInvestmentReturnPct,
              sub: `Gain ${formatINRCompact(kpis.totalInvestmentGain, masked)}`,
            },
            {
              label: 'Monthly Income',
              val: formatINRCompact(kpis.monthlyIncome, masked),
              delta: null,
              sub: `EMI ratio ${kpis.debtToIncomePct}%`,
            },
            {
              label: 'Monthly Savings',
              val: formatINRCompact(kpis.monthlySavings, masked),
              delta: kpis.savingsRatioPct,
              sub: 'Savings ratio',
            },
            {
              label: 'Monthly Expenses',
              val: formatINRCompact(kpis.monthlyExpenses, masked),
              delta: kpis.expenseToIncomePct > 0 ? -kpis.expenseToIncomePct : 0,
              sub: 'Of income',
            },
            {
              label: 'Emergency Runway',
              val: `${kpis.emergencyFundMonths} mo`,
              delta: null,
              sub: `Cash ${formatINRCompact(kpis.cashBalance, masked)}`,
            },
            {
              label: 'Monthly SIP / EMI',
              val: formatINRCompact(kpis.monthlySipCommitment, masked),
              delta: null,
              sub: `EMI ${formatINRCompact(kpis.monthlyEmiCommitment, masked)}`,
            },
          ].map((tile) => (
            <div key={tile.label} className="nd-card p-4 flex flex-col justify-between gap-1.5">
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400 truncate">
                {tile.label}
              </div>
              <div className="flex items-baseline justify-between gap-1.5">
                <span className="font-mono text-lg font-extrabold text-slate-900 dark:text-white tabular-nums">
                  {tile.val}
                </span>
                {tile.delta !== null && (
                  <span
                    className={`inline-flex items-center text-[10px] font-mono font-bold ${
                      tile.delta >= 0
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-rose-600 dark:text-rose-400'
                    }`}
                  >
                    {tile.delta >= 0 ? (
                      <ArrowUpRight className="w-3 h-3" />
                    ) : (
                      <ArrowDownRight className="w-3 h-3" />
                    )}
                    {Math.abs(tile.delta).toFixed(1)}%
                  </span>
                )}
              </div>
              <div className="text-[10px] font-mono text-slate-400 truncate">{tile.sub}</div>
            </div>
          ))}
        </div>
      </div>

      {/* Asset Allocation + Period Returns Table */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-5 nd-card p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              Asset Allocation
            </h3>
            <button
              type="button"
              onClick={() => onNavigateTab('investments')}
              className="text-[11px] font-semibold text-indigo-600 dark:text-indigo-400 hover:underline"
            >
              Holdings →
            </button>
          </div>
          <DonutChart
            slices={assetSlices}
            centerLabel="Total Assets"
            centerValue={formatINRCompact(totalAssets, masked)}
            masked={masked}
          />
        </div>

        <div className="lg:col-span-7 nd-card p-5 space-y-3 overflow-x-auto">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              Performance by Period
            </h3>
            <span className="text-[11px] font-mono text-slate-400">Weighted ROI (%)</span>
          </div>

          <table className="w-full text-left text-xs min-w-[440px]">
            <thead>
              <tr className="border-b border-slate-100 dark:border-slate-800 text-[10px] uppercase tracking-wider text-slate-400">
                <th className="py-2 pr-3 font-semibold">Asset Class</th>
                {RETURN_PERIODS.map((p) => (
                  <th key={p.key} className="py-2 px-2 text-right font-semibold">
                    {p.shortLabel}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
              {buckets.map((b) => {
                const row =
                  b.id === 'all'
                    ? periodReturns.byPeriod
                    : periodReturns.byBucket[b.id]?.periods;
                return (
                  <tr key={b.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="py-2.5 pr-3 font-semibold text-slate-900 dark:text-slate-100">
                      {b.label}
                    </td>
                    {RETURN_PERIODS.map((p) => {
                      const pct = row?.[p.key]?.pct ?? null;
                      return (
                        <td
                          key={p.key}
                          className={`py-2.5 px-2 text-right font-mono tabular-nums font-semibold ${
                            pct === null
                              ? 'text-slate-400'
                              : pct >= 0
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-rose-600 dark:text-rose-400'
                          }`}
                        >
                          {pct === null ? '—' : formatSignedPct(pct)}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Cash Flow Chart + Top Expense Categories Table */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-7 nd-card p-5 space-y-3">
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
            Income vs Expenses
          </h3>
          <BarComparisonChart data={cashFlowBars} masked={masked} />
        </div>

        <div className="lg:col-span-5 nd-card p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              Top Categories ({formatMonthLabel(selectedMonth)})
            </h3>
            <button
              type="button"
              onClick={() => onNavigateTab('reports')}
              className="text-[11px] font-semibold text-indigo-600 dark:text-indigo-400 hover:underline"
            >
              Reports →
            </button>
          </div>
          {topCategories.length === 0 ? (
            <p className="text-xs text-slate-400 py-8 text-center">
              No spending recorded for this month yet.
            </p>
          ) : (
            <div className="space-y-2.5">
              {topCategories.map((c) => (
                <div key={c.category} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-800 dark:text-slate-200 truncate">
                      {c.category}
                    </span>
                    <span className="font-mono tabular-nums text-slate-900 dark:text-white font-semibold">
                      {formatINR(c.amount, false, masked)}{' '}
                      <span className="text-slate-400 font-normal">({c.sharePct}%)</span>
                    </span>
                  </div>
                  <div className="h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-indigo-500"
                      style={{ width: `${Math.max(4, c.sharePct)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/* ============================================================================
   VARIATION C — Action-First & Utilitarian ("Super-App Hub")
   ============================================================================ */
export function SuperAppHubDashboard({
  db,
  selectedMonth,
  masked,
  onNavigateTab,
  onNavigateSecondary,
}: VariationCommonProps) {
  const [scanOpen, setScanOpen] = useState(false);
  const [qrInput, setQrInput] = useState('');
  const [splitOpen, setSplitOpen] = useState(false);
  const [splitTotal, setSplitTotal] = useState('1200');
  const [splitPeople, setSplitPeople] = useState('3');
  const [splitTipPct, setSplitTipPct] = useState('0');
  const [copiedMsg, setCopiedMsg] = useState('');

  const kpis = useMemo(() => computeDashboardKPIs(db, selectedMonth), [db, selectedMonth]);

  const recentTxs = useMemo(() => {
    return [...db.transactions]
      .sort((a, b) => {
        const d = (b.date || '').localeCompare(a.date || '');
        if (d !== 0) return d;
        return (b.time || '').localeCompare(a.time || '');
      })
      .slice(0, 7);
  }, [db.transactions]);

  const parsedUpi = useMemo(() => {
    const raw = qrInput.trim();
    if (!raw) return null;
    if (raw.toLowerCase().startsWith('upi://pay')) {
      try {
        const url = new URL(raw);
        return {
          pa: url.searchParams.get('pa') || '',
          pn: url.searchParams.get('pn') || '',
          am: url.searchParams.get('am') || '',
          tn: url.searchParams.get('tn') || '',
        };
      } catch {
        return null;
      }
    }
    if (raw.includes('@')) {
      return { pa: raw, pn: raw.split('@')[0], am: '', tn: '' };
    }
    return null;
  }, [qrInput]);

  const splitResult = useMemo(() => {
    const base = Math.max(0, Number(splitTotal) || 0);
    const people = Math.max(1, Math.round(Number(splitPeople) || 1));
    const tip = Math.max(0, Number(splitTipPct) || 0);
    const totalWithTip = base * (1 + tip / 100);
    return {
      totalWithTip,
      tipAmount: totalWithTip - base,
      perPerson: totalWithTip / people,
      people,
    };
  }, [splitTotal, splitPeople, splitTipPct]);

  const copyText = (text: string, label: string) => {
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedMsg(label);
    window.setTimeout(() => setCopiedMsg((prev) => (prev === label ? '' : prev)), 2500);
  };

  // Deterministic Smart Insight Cards from real DB state
  const insights = useMemo(() => {
    const cards: Array<{
      id: string;
      title: string;
      detail: string;
      actionLabel: string;
      tone: string;
      onClick: () => void;
    }> = [];

    const today = new Date().toISOString().slice(0, 10);
    const activeBills = (db.recurringBills || []).filter((b) => b.status === 'active');
    const dueSoon = activeBills.filter((b) => {
      if (!b.nextDueDate) return false;
      const diff = Math.round(
        (new Date(`${b.nextDueDate.slice(0, 10)}T00:00:00`).getTime() -
          new Date(`${today}T00:00:00`).getTime()) /
          (1000 * 60 * 60 * 24)
      );
      return diff <= 7;
    });
    if (dueSoon.length > 0) {
      const dueAmt = dueSoon.reduce((s, b) => s + (Number(b.amount) || 0), 0);
      cards.push({
        id: 'bills_due',
        title: `${dueSoon.length} bill${dueSoon.length > 1 ? 's' : ''} due within 7 days`,
        detail: `${formatINR(dueAmt, false, masked)} total upcoming`,
        actionLabel: 'Pay Bills',
        tone: 'bg-amber-500/10 border-amber-500/25 text-amber-700 dark:text-amber-300',
        onClick: () => onNavigateSecondary('bills'),
      });
    }

    if (kpis.pendingReimbursementCount > 0) {
      cards.push({
        id: 'reimburse',
        title: `${kpis.pendingReimbursementCount} work claim${kpis.pendingReimbursementCount > 1 ? 's' : ''} pending`,
        detail: `${formatINR(kpis.pendingReimbursements, false, masked)} awaiting settlement`,
        actionLabel: 'Review Claims',
        tone: 'bg-indigo-500/10 border-indigo-500/25 text-indigo-700 dark:text-indigo-300',
        onClick: () => onNavigateSecondary('petty_cash'),
      });
    }

    if (kpis.budgetAllocated > 0 && kpis.budgetUtilizationPct >= 80) {
      cards.push({
        id: 'budget_pace',
        title: `Budget at ${kpis.budgetUtilizationPct}% used`,
        detail: `${formatINR(Math.max(0, kpis.budgetRemaining), false, masked)} left this month`,
        actionLabel: 'Open Budget',
        tone:
          kpis.budgetUtilizationPct > 100
            ? 'bg-rose-500/10 border-rose-500/25 text-rose-700 dark:text-rose-300'
            : 'bg-sky-500/10 border-sky-500/25 text-sky-700 dark:text-sky-300',
        onClick: () => onNavigateTab('budget'),
      });
    }

    const unreconciled = db.transactions.filter((t) => !t.isReconciled).length;
    if (unreconciled > 0) {
      cards.push({
        id: 'recon',
        title: `${unreconciled} unreconciled bank entr${unreconciled > 1 ? 'ies' : 'y'}`,
        detail: 'Match against your bank statement for accurate balance',
        actionLabel: 'Reconcile',
        tone: 'bg-emerald-500/10 border-emerald-500/25 text-emerald-700 dark:text-emerald-300',
        onClick: () => onNavigateSecondary('banks'),
      });
    }

    if (cards.length === 0) {
      cards.push({
        id: 'all_good',
        title: 'Everything is on track',
        detail: `Savings rate: ${kpis.savingsRatioPct}% · Runway: ${kpis.emergencyFundMonths} months`,
        actionLabel: 'View Reports',
        tone: 'bg-emerald-500/10 border-emerald-500/25 text-emerald-700 dark:text-emerald-300',
        onClick: () => onNavigateTab('reports'),
      });
    }

    return cards.slice(0, 3);
  }, [db, kpis, masked, onNavigateTab, onNavigateSecondary]);

  return (
    <div className="space-y-5">
      {/* Compact Wallet Balance + 4 Primary Quick Actions */}
      <section className="sky-hero-card p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-xs font-medium text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
              <Wallet className="w-3.5 h-3.5" />
              Available Balance
            </div>
            <div className="font-display text-3xl sm:text-4xl font-extrabold text-[#141226] dark:text-white font-mono tabular-nums mt-0.5">
              {formatINR(kpis.cashBalance, false, masked)}
            </div>
          </div>
          <div className="text-right">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">Net Worth</div>
            <div className="font-mono font-bold text-sm text-slate-900 dark:text-white tabular-nums">
              {formatINRCompact(kpis.estimatedNetWorth, masked)}
            </div>
          </div>
        </div>

        {/* 4 Prominent Quick-Action Buttons */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <button
            type="button"
            onClick={() => setScanOpen(true)}
            className="flex flex-col items-center justify-center gap-2 rounded-2xl nd-nav-active py-4 px-3 text-xs font-semibold hover:opacity-95"
          >
            <QrCode className="w-6 h-6" />
            <span>Scan QR</span>
          </button>

          <button
            type="button"
            onClick={() => onNavigateSecondary('banks')}
            className="flex flex-col items-center justify-center gap-2 rounded-2xl bg-white/85 dark:bg-slate-900/75 border border-white dark:border-slate-700/70 text-slate-900 dark:text-slate-100 py-4 px-3 text-xs font-semibold hover:border-indigo-400"
          >
            <Send className="w-6 h-6 text-indigo-600 dark:text-indigo-400" />
            <span>Send Money</span>
          </button>

          <button
            type="button"
            onClick={() => onNavigateSecondary('bills')}
            className="flex flex-col items-center justify-center gap-2 rounded-2xl bg-white/85 dark:bg-slate-900/75 border border-white dark:border-slate-700/70 text-slate-900 dark:text-slate-100 py-4 px-3 text-xs font-semibold hover:border-amber-400"
          >
            <CalendarClock className="w-6 h-6 text-amber-600 dark:text-amber-400" />
            <span>Pay Bills</span>
          </button>

          <button
            type="button"
            onClick={() => setSplitOpen(true)}
            className="flex flex-col items-center justify-center gap-2 rounded-2xl bg-white/85 dark:bg-slate-900/75 border border-white dark:border-slate-700/70 text-slate-900 dark:text-slate-100 py-4 px-3 text-xs font-semibold hover:border-emerald-400"
          >
            <Users className="w-6 h-6 text-emerald-600 dark:text-emerald-400" />
            <span>Split Expense</span>
          </button>
        </div>

        {/* Compact Secondary Shortcuts */}
        <div className="flex flex-wrap items-center gap-2 pt-1">
          {[
            { label: 'Insurance', icon: ShieldCheck, onClick: () => onNavigateSecondary('insurance') },
            { label: 'Goals', icon: Target, onClick: () => onNavigateSecondary('goals') },
            { label: 'Calculators', icon: Calculator, onClick: () => onNavigateSecondary('calculators') },
            { label: 'Notes', icon: NotebookPen, onClick: () => onNavigateSecondary('notes') },
            { label: 'Claims', icon: Briefcase, onClick: () => onNavigateSecondary('petty_cash') },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.label}
                type="button"
                onClick={item.onClick}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] font-semibold bg-white/70 dark:bg-slate-900/60 text-slate-700 dark:text-slate-300 border border-white/80 dark:border-slate-700/70 hover:bg-white dark:hover:bg-slate-800"
              >
                <Icon className="w-3.5 h-3.5" />
                {item.label}
              </button>
            );
          })}
        </div>
      </section>

      {copiedMsg && (
        <div className="rounded-2xl bg-emerald-500/12 border border-emerald-500/30 px-4 py-2 text-xs font-medium text-emerald-800 dark:text-emerald-300 flex items-center gap-2">
          <Check className="w-4 h-4 shrink-0" />
          <span>{copiedMsg}</span>
        </div>
      )}

      {/* Smart Insight Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
        {insights.map((card) => (
          <button
            key={card.id}
            type="button"
            onClick={card.onClick}
            className={`text-left rounded-[22px] border p-4 space-y-2 transition-transform hover:-translate-y-0.5 ${card.tone}`}
          >
            <div className="flex items-center gap-2 text-xs font-bold">
              {card.id === 'bills_due' ? (
                <AlertTriangle className="w-4 h-4 shrink-0" />
              ) : (
                <Lightbulb className="w-4 h-4 shrink-0" />
              )}
              <span className="truncate">{card.title}</span>
            </div>
            <p className="text-[11px] opacity-85 leading-snug">{card.detail}</p>
            <div className="text-[11px] font-semibold underline underline-offset-2">
              {card.actionLabel} →
            </div>
          </button>
        ))}
      </div>

      {/* Recent Transaction Feed with Merchant Icons */}
      <div className="nd-card p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
            Recent Activity
          </h3>
          <button
            type="button"
            onClick={() => onNavigateTab('transactions')}
            className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline"
          >
            View all →
          </button>
        </div>

        {recentTxs.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400 py-8 text-center">
            No transactions recorded yet. Use Send Money or Transactions to log activity.
          </p>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
            {recentTxs.map((tx) => {
              const visual = getMerchantIcon(tx);
              const Icon = visual.icon;
              return (
                <div
                  key={tx.id}
                  className="flex items-center justify-between gap-3 py-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={`w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 ${visual.bg}`}
                    >
                      <Icon className={`w-5 h-5 ${visual.text}`} />
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {tx.merchant || tx.category}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        {tx.category} · {tx.channel.replace('_', ' ')} ·{' '}
                        {formatDateDDMMYYYY(tx.date)}
                      </div>
                    </div>
                  </div>
                  <div
                    className={`font-mono text-sm font-bold tabular-nums shrink-0 ${
                      tx.type === 'credit'
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-slate-900 dark:text-slate-100'
                    }`}
                  >
                    {tx.type === 'credit' ? '+' : '-'}
                    {formatINR(tx.amount, false, masked)}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Scan QR / Parse UPI Modal */}
      {scanOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-sm">
          <div className="w-full max-w-md sky-accent-surface border border-slate-200 dark:border-slate-700 rounded-[28px] p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <QrCode className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  Scan / Decode UPI QR
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setScanOpen(false)}
                className="p-1.5 rounded-full text-slate-500 hover:bg-slate-200/70 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-slate-600 dark:text-slate-300">
              Paste a UPI QR link (`upi://pay?pa=...`) or UPI ID (`name@bank`) to inspect payee details and jump directly to Bank Management UPI logging.
            </p>

            <input
              type="text"
              value={qrInput}
              onChange={(e) => setQrInput(e.target.value)}
              placeholder="upi://pay?pa=merchant@okaxis&pn=Shop&am=450"
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-xs font-mono text-slate-900 dark:text-slate-100"
              autoFocus
            />

            {parsedUpi && (
              <div className="rounded-2xl bg-white/80 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-700 p-3.5 space-y-1 text-xs">
                <div className="font-bold text-slate-900 dark:text-white">
                  {parsedUpi.pn || 'UPI Payee'}
                </div>
                <div className="font-mono text-slate-600 dark:text-slate-300">
                  VPA: {parsedUpi.pa}
                </div>
                {parsedUpi.am && (
                  <div className="font-mono font-bold text-emerald-600 dark:text-emerald-400">
                    Amount: ₹{parsedUpi.am}
                  </div>
                )}
                {parsedUpi.tn && <div className="text-slate-500">Note: {parsedUpi.tn}</div>}
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setScanOpen(false)}
                className="px-4 py-2 rounded-full text-xs font-medium text-slate-600 dark:text-slate-300"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => {
                  setScanOpen(false);
                  onNavigateSecondary('banks');
                }}
                className="px-5 py-2 rounded-full text-xs font-semibold nd-nav-active"
              >
                Open UPI Tracker
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Split Expense Calculator Modal */}
      {splitOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-sm">
          <div className="w-full max-w-md sky-accent-surface border border-slate-200 dark:border-slate-700 rounded-[28px] p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Users className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  Split Expense
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSplitOpen(false)}
                className="p-1.5 rounded-full text-slate-500 hover:bg-slate-200/70 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Bill (₹)
                </label>
                <input
                  type="number"
                  min="0"
                  value={splitTotal}
                  onChange={(e) => setSplitTotal(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs font-mono text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                  People
                </label>
                <input
                  type="number"
                  min="1"
                  max="50"
                  value={splitPeople}
                  onChange={(e) => setSplitPeople(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs font-mono text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Tip (%)
                </label>
                <input
                  type="number"
                  min="0"
                  max="50"
                  value={splitTipPct}
                  onChange={(e) => setSplitTipPct(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs font-mono text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>

            <div className="rounded-2xl bg-white/85 dark:bg-slate-900/85 border border-slate-200 dark:border-slate-700 p-4 text-center space-y-1">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Each person pays</div>
              <div className="font-display text-3xl font-extrabold font-mono text-emerald-600 dark:text-emerald-400 tabular-nums">
                {formatINR(splitResult.perPerson, true, false)}
              </div>
              <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                Total {formatINR(splitResult.totalWithTip, true, false)} (incl. tip{' '}
                {formatINR(splitResult.tipAmount, true, false)})
              </div>
            </div>

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() =>
                  copyText(
                    `Split bill: ${formatINR(splitResult.totalWithTip, true, false)} ÷ ${splitResult.people} = ${formatINR(splitResult.perPerson, true, false)} per person.`,
                    'Split summary copied to clipboard.'
                  )
                }
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200"
              >
                <Copy className="w-3.5 h-3.5" />
                Copy Summary
              </button>
              <button
                type="button"
                onClick={() => setSplitOpen(false)}
                className="px-5 py-2 rounded-full text-xs font-semibold nd-nav-active"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
