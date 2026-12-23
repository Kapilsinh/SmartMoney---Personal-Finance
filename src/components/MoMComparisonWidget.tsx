import { useMemo, useState } from 'react';
import {
  ArrowDownRight,
  ArrowUpRight,
  CalendarRange,
  Minus,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import type { SmartMoneyDatabase } from '../types/finance';
import { isPettyCashAccountTransaction } from '../utils/financeMath';
import {
  formatINR,
  formatINRCompact,
  formatMonthLabel,
} from '../utils/formatters';

interface MoMComparisonWidgetProps {
  db: SmartMoneyDatabase;
  selectedMonth: string;
  masked: boolean;
  onViewTransactions?: () => void;
}

type CategoryFilter = 'movers' | 'increased' | 'decreased' | 'all';

function getPreviousMonthKey(monthKey: string): string {
  const [y, m] = monthKey.split('-').map(Number);
  if (!y || !m) return monthKey;
  const d = new Date(y, m - 2, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function getDaysInMonth(monthKey: string): number {
  const [y, m] = monthKey.split('-').map(Number);
  if (!y || !m) return 30;
  return new Date(y, m, 0).getDate();
}

export function MoMComparisonWidget({
  db,
  selectedMonth,
  masked,
  onViewTransactions,
}: MoMComparisonWidgetProps) {
  const [filter, setFilter] = useState<CategoryFilter>('movers');
  const [customCompareMonth, setCustomCompareMonth] = useState<string>('');

  const availableCompareMonths = useMemo(() => {
    const set = new Set<string>();
    db.transactions.forEach((t) => {
      const mk = t.date.slice(0, 7);
      if (mk && mk !== selectedMonth) set.add(mk);
    });
    const prevCalendar = getPreviousMonthKey(selectedMonth);
    set.add(prevCalendar);
    return Array.from(set).sort().reverse();
  }, [db.transactions, selectedMonth]);

  const compareMonth = useMemo(() => {
    if (
      customCompareMonth &&
      customCompareMonth !== selectedMonth &&
      availableCompareMonths.includes(customCompareMonth)
    ) {
      return customCompareMonth;
    }
    const strictPrev = getPreviousMonthKey(selectedMonth);
    const hasPrevData = db.transactions.some(
      (t) =>
        t.date.startsWith(strictPrev) &&
        !isPettyCashAccountTransaction(t, db.bankAccounts)
    );
    if (hasPrevData) return strictPrev;
    const latestEarlier = availableCompareMonths.find((mk) => mk < selectedMonth);
    return latestEarlier || strictPrev;
  }, [
    customCompareMonth,
    selectedMonth,
    availableCompareMonths,
    db.transactions,
    db.bankAccounts,
  ]);

  const analysis = useMemo(() => {
    const computeMonthTotals = (mk: string) => {
      const txs = db.transactions.filter(
        (t) =>
          t.date.startsWith(mk) && !isPettyCashAccountTransaction(t, db.bankAccounts)
      );
      const income = txs
        .filter((t) => t.type === 'credit')
        .reduce((s, t) => s + t.amount, 0);
      const spendingTxs = txs.filter(
        (t) => t.type === 'debit' && t.category !== 'Investment / SIP'
      );
      const spending = spendingTxs.reduce((s, t) => s + t.amount, 0);
      const sip = txs
        .filter((t) => t.type === 'debit' && t.category === 'Investment / SIP')
        .reduce((s, t) => s + t.amount, 0);

      const byCategory = new Map<string, number>();
      spendingTxs.forEach((t) => {
        byCategory.set(t.category, (byCategory.get(t.category) || 0) + t.amount);
      });

      const daysInMo = getDaysInMonth(mk);
      const avgDaily = spending / daysInMo;
      const netSavings = income - spending - sip;
      return { income, spending, sip, avgDaily, netSavings, byCategory, txCount: txs.length };
    };

    const curr = computeMonthTotals(selectedMonth);
    const prev = computeMonthTotals(compareMonth);

    const calcPct = (c: number, p: number): number | null => {
      if (p <= 0) return c > 0 ? 100 : 0;
      return Number((((c - p) / p) * 100).toFixed(1));
    };

    const allCategories = new Set<string>([
      ...curr.byCategory.keys(),
      ...prev.byCategory.keys(),
    ]);

    const categoryRows = Array.from(allCategories)
      .map((category) => {
        const currentAmt = curr.byCategory.get(category) || 0;
        const previousAmt = prev.byCategory.get(category) || 0;
        const delta = currentAmt - previousAmt;
        const pct = calcPct(currentAmt, previousAmt);
        return { category, currentAmt, previousAmt, delta, pct };
      })
      .sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta));

    const maxCatValue = Math.max(
      1,
      ...categoryRows.flatMap((r) => [r.currentAmt, r.previousAmt])
    );

    const biggestIncrease = categoryRows.find((r) => r.delta > 0) || null;
    const biggestDecrease = [...categoryRows]
      .filter((r) => r.delta < 0)
      .sort((a, b) => a.delta - b.delta)[0] || null;

    return {
      curr,
      prev,
      spendDelta: curr.spending - prev.spending,
      spendPct: calcPct(curr.spending, prev.spending),
      dailyDelta: curr.avgDaily - prev.avgDaily,
      dailyPct: calcPct(curr.avgDaily, prev.avgDaily),
      savingsDelta: curr.netSavings - prev.netSavings,
      sipDelta: curr.sip - prev.sip,
      sipPct: calcPct(curr.sip, prev.sip),
      categoryRows,
      maxCatValue,
      biggestIncrease,
      biggestDecrease,
      hasCompareData: prev.txCount > 0,
    };
  }, [db.transactions, db.bankAccounts, selectedMonth, compareMonth]);

  const visibleRows = useMemo(() => {
    const rows = analysis.categoryRows;
    if (filter === 'increased') return rows.filter((r) => r.delta > 0);
    if (filter === 'decreased') return rows.filter((r) => r.delta < 0);
    if (filter === 'all') return rows;
    return rows.slice(0, 6);
  }, [analysis.categoryRows, filter]);

  const renderDeltaBadge = (
    delta: number,
    pct: number | null,
    goodWhenPositive = false
  ) => {
    if (delta === 0) {
      return (
        <span className="inline-flex items-center gap-0.5 text-[11px] font-medium text-slate-500 dark:text-slate-400 tabular-nums">
          <Minus className="w-3 h-3" />
          0%
        </span>
      );
    }
    const isUp = delta > 0;
    const isGood = goodWhenPositive ? isUp : !isUp;
    return (
      <span
        className={`inline-flex items-center gap-0.5 text-[11px] font-semibold tabular-nums ${
          isGood
            ? 'text-emerald-700 dark:text-emerald-400'
            : 'text-rose-600 dark:text-rose-400'
        }`}
      >
        {isUp ? (
          <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
        ) : (
          <ArrowDownRight className="w-3.5 h-3.5 shrink-0" />
        )}
        {isUp ? '+' : ''}
        {pct !== null ? `${pct}%` : formatINRCompact(delta, masked)}
      </span>
    );
  };

  return (
    <section className="nd-card p-5 sm:p-6 space-y-5">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-bold text-[#111318] dark:text-white flex items-center gap-2">
            <CalendarRange className="w-4 h-4 text-sky-600 dark:text-sky-400" />
            Month-over-Month Spending Analysis
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Comparing <strong className="text-slate-800 dark:text-slate-200">{formatMonthLabel(selectedMonth)}</strong>{' '}
            vs{' '}
            <strong className="text-slate-800 dark:text-slate-200">{formatMonthLabel(compareMonth)}</strong>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Comparison month"
            value={compareMonth}
            onChange={(e) => setCustomCompareMonth(e.target.value)}
            className="px-3 py-1.5 rounded-full bg-white/90 dark:bg-slate-800/90 border border-black/10 dark:border-white/10 text-xs font-medium text-slate-800 dark:text-slate-200 shadow-xs"
          >
            {availableCompareMonths.map((mk) => (
              <option key={mk} value={mk}>
                vs {formatMonthLabel(mk)}
              </option>
            ))}
          </select>

          {onViewTransactions && (
            <button
              type="button"
              onClick={onViewTransactions}
              className="text-xs font-semibold text-sky-700 dark:text-sky-400 hover:underline whitespace-nowrap shrink-0 px-2"
            >
              View Ledger
            </button>
          )}
        </div>
      </div>

      {/* 4 Headline MoM KPI Tiles */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-2xl bg-slate-50/90 dark:bg-slate-800/50 border border-black/5 dark:border-white/8 p-3.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Total Spend
            </span>
            {renderDeltaBadge(analysis.spendDelta, analysis.spendPct, false)}
          </div>
          <div className="text-lg font-extrabold text-[#111318] dark:text-white tabular-nums mt-1">
            {formatINRCompact(analysis.curr.spending, masked)}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
            Prev: {formatINRCompact(analysis.prev.spending, masked)}
          </div>
        </div>

        <div className="rounded-2xl bg-slate-50/90 dark:bg-slate-800/50 border border-black/5 dark:border-white/8 p-3.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Avg Daily Spend
            </span>
            {renderDeltaBadge(analysis.dailyDelta, analysis.dailyPct, false)}
          </div>
          <div className="text-lg font-extrabold text-[#111318] dark:text-white tabular-nums mt-1">
            {formatINR(analysis.curr.avgDaily, false, masked)}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
            Prev: {formatINR(analysis.prev.avgDaily, false, masked)}
          </div>
        </div>

        <div className="rounded-2xl bg-slate-50/90 dark:bg-slate-800/50 border border-black/5 dark:border-white/8 p-3.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Net Savings Shift
            </span>
            {renderDeltaBadge(
              analysis.savingsDelta,
              analysis.prev.netSavings !== 0
                ? Number(
                    (
                      (analysis.savingsDelta / Math.abs(analysis.prev.netSavings)) *
                      100
                    ).toFixed(1)
                  )
                : null,
              true
            )}
          </div>
          <div className="text-lg font-extrabold text-[#111318] dark:text-white tabular-nums mt-1">
            {formatINRCompact(analysis.curr.netSavings, masked)}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
            Prev: {formatINRCompact(analysis.prev.netSavings, masked)}
          </div>
        </div>

        <div className="rounded-2xl bg-slate-50/90 dark:bg-slate-800/50 border border-black/5 dark:border-white/8 p-3.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              SIP / Investing
            </span>
            {renderDeltaBadge(analysis.sipDelta, analysis.sipPct, true)}
          </div>
          <div className="text-lg font-extrabold text-[#111318] dark:text-white tabular-nums mt-1">
            {formatINRCompact(analysis.curr.sip, masked)}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
            Prev: {formatINRCompact(analysis.prev.sip, masked)}
          </div>
        </div>
      </div>

      {/* Deterministic Highlight Strip */}
      {analysis.hasCompareData &&
        (analysis.biggestIncrease || analysis.biggestDecrease) && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
            {analysis.biggestIncrease && (
              <div className="flex items-center justify-between gap-3 rounded-2xl bg-rose-50/80 dark:bg-rose-950/25 border border-rose-200/70 dark:border-rose-900/40 px-4 py-2.5">
                <div className="flex items-center gap-2 min-w-0">
                  <TrendingUp className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
                  <span className="text-slate-700 dark:text-slate-300 truncate">
                    Top increase:{' '}
                    <strong className="text-slate-900 dark:text-white">
                      {analysis.biggestIncrease.category}
                    </strong>
                  </span>
                </div>
                <span className="font-semibold text-rose-700 dark:text-rose-400 tabular-nums whitespace-nowrap shrink-0">
                  +{formatINR(analysis.biggestIncrease.delta, false, masked)}
                </span>
              </div>
            )}

            {analysis.biggestDecrease && (
              <div className="flex items-center justify-between gap-3 rounded-2xl bg-emerald-50/80 dark:bg-emerald-950/25 border border-emerald-200/70 dark:border-emerald-900/40 px-4 py-2.5">
                <div className="flex items-center gap-2 min-w-0">
                  <TrendingDown className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span className="text-slate-700 dark:text-slate-300 truncate">
                    Top saving:{' '}
                    <strong className="text-slate-900 dark:text-white">
                      {analysis.biggestDecrease.category}
                    </strong>
                  </span>
                </div>
                <span className="font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums whitespace-nowrap shrink-0">
                  {formatINR(analysis.biggestDecrease.delta, false, masked)}
                </span>
              </div>
            )}
          </div>
        )}

      {/* Filter Tabs + Paired Category Bars */}
      {!analysis.hasCompareData ? (
        <div className="rounded-2xl bg-slate-50/80 dark:bg-slate-800/40 border border-dashed border-slate-200 dark:border-slate-700 py-8 px-4 text-center">
          <p className="text-xs text-slate-600 dark:text-slate-400">
            No recorded transactions found in{' '}
            <strong>{formatMonthLabel(compareMonth)}</strong> yet. Add or import
            another month&apos;s statements to unlock category-by-category trends.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1 p-1 rounded-full bg-slate-100/90 dark:bg-slate-800/70">
              {(
                [
                  { id: 'movers', label: 'Top Movers' },
                  { id: 'increased', label: 'Increased' },
                  { id: 'decreased', label: 'Decreased' },
                  { id: 'all', label: 'All' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilter(tab.id)}
                  className={`px-3 py-1 rounded-full text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    filter === tab.id
                      ? 'bg-[#111318] text-white dark:bg-slate-100 dark:text-[#111318]'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-3 text-[11px] text-slate-500 dark:text-slate-400">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2 rounded-xs bg-[#111318] dark:bg-sky-400" />
                {formatMonthLabel(selectedMonth)}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2 rounded-xs bg-slate-300 dark:bg-slate-600" />
                {formatMonthLabel(compareMonth)}
              </span>
            </div>
          </div>

          {visibleRows.length === 0 ? (
            <p className="py-4 text-center text-xs text-slate-500 dark:text-slate-400">
              No categories match this filter between the selected months.
            </p>
          ) : (
            <div className="space-y-3">
              {visibleRows.map((row) => {
                const currWidth = Math.max(
                  row.currentAmt > 0 ? 3 : 0,
                  Math.round((row.currentAmt / analysis.maxCatValue) * 100)
                );
                const prevWidth = Math.max(
                  row.previousAmt > 0 ? 3 : 0,
                  Math.round((row.previousAmt / analysis.maxCatValue) * 100)
                );

                return (
                  <div key={row.category} className="space-y-1.5">
                    <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs">
                      <span className="font-semibold text-slate-800 dark:text-slate-100 truncate">
                        {row.category}
                      </span>
                      <div className="flex items-center gap-3 tabular-nums shrink-0">
                        <span className="text-slate-500 dark:text-slate-400 text-[11px]">
                          {formatINRCompact(row.previousAmt, masked)} →{' '}
                          <strong className="text-slate-900 dark:text-white">
                            {formatINRCompact(row.currentAmt, masked)}
                          </strong>
                        </span>
                        <span
                          className={`text-[11px] font-semibold min-w-[68px] text-right ${
                            row.delta > 0
                              ? 'text-rose-600 dark:text-rose-400'
                              : row.delta < 0
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-slate-500'
                          }`}
                        >
                          {row.delta > 0 ? '+' : ''}
                          {formatINRCompact(row.delta, masked)}
                          {row.pct !== null && row.delta !== 0
                            ? ` (${row.delta > 0 ? '+' : ''}${Math.round(row.pct)}%)`
                            : ''}
                        </span>
                      </div>
                    </div>

                    <div className="space-y-1">
                      <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all duration-300 ${
                            row.delta > 0
                              ? 'bg-[#111318] dark:bg-sky-400'
                              : 'bg-emerald-600 dark:bg-emerald-400'
                          }`}
                          style={{ width: `${currWidth}%` }}
                        />
                      </div>
                      <div className="h-1.5 rounded-full bg-slate-100/70 dark:bg-slate-800/50 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-slate-300 dark:bg-slate-600 transition-all duration-300"
                          style={{ width: `${prevWidth}%` }}
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
