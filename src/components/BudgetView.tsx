import { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Save } from 'lucide-react';
import {
  DEFAULT_EXPENSE_CATEGORIES,
  type MonthlyBudget,
  type SmartMoneyDatabase,
} from '../types/finance';
import { createId, formatINR, formatMonthLabel } from '../utils/formatters';
import { isPettyCashAccountTransaction } from '../utils/financeMath';

interface BudgetViewProps {
  db: SmartMoneyDatabase;
  selectedMonth: string;
  masked: boolean;
  onSaveBudget: (budget: MonthlyBudget) => void;
}

function getThresholdLabel(pct: number): { label: string; className: string } {
  if (pct >= 100) return { label: 'Exceeded (100%+)', className: 'text-rose-700 dark:text-rose-400' };
  if (pct >= 90) return { label: 'Critical (90%+)', className: 'text-rose-600 dark:text-rose-400' };
  if (pct >= 75) return { label: 'Watch (75%+)', className: 'text-amber-600 dark:text-amber-400' };
  if (pct >= 50) return { label: 'Halfway (50%+)', className: 'text-sky-700 dark:text-sky-400' };
  return { label: 'On Track', className: 'text-emerald-700 dark:text-emerald-400' };
}

export function BudgetView({ db, selectedMonth, masked, onSaveBudget }: BudgetViewProps) {
  const existingBudget = useMemo(
    () => db.monthlyBudgets.find((b) => b.monthKey === selectedMonth),
    [db.monthlyBudgets, selectedMonth]
  );

  const [plannedIncome, setPlannedIncome] = useState(
    String(existingBudget?.plannedIncome || 0)
  );
  const [allocMap, setAllocMap] = useState<Record<string, string>>(() => {
    const map: Record<string, string> = {};
    DEFAULT_EXPENSE_CATEGORIES.forEach((cat) => {
      const found = existingBudget?.allocations.find((a) => a.category === cat);
      map[cat] = String(found?.plannedAmount || 0);
    });
    return map;
  });
  const [savedMsg, setSavedMsg] = useState('');

  // Actual spending per category (excluding petty cash float & internal transfers)
  const spentByCategory = useMemo(() => {
    const totals: Record<string, number> = {};
    db.transactions
      .filter(
        (t) =>
          t.type === 'debit' &&
          t.date.startsWith(selectedMonth) &&
          !isPettyCashAccountTransaction(t, db.bankAccounts)
      )
      .forEach((t) => {
        totals[t.category] = (totals[t.category] || 0) + t.amount;
      });
    return totals;
  }, [db.transactions, db.bankAccounts, selectedMonth]);

  const totalPlanned = useMemo(
    () => Object.values(allocMap).reduce((sum, v) => sum + Math.max(0, Number(v) || 0), 0),
    [allocMap]
  );
  const totalSpent = useMemo(
    () => Object.values(spentByCategory).reduce((sum, v) => sum + v, 0),
    [spentByCategory]
  );
  const overallPct = totalPlanned > 0 ? Math.round((totalSpent / totalPlanned) * 100) : 0;
  const remaining = totalPlanned - totalSpent;
  const overallStatus = getThresholdLabel(overallPct);

  const thresholdAlerts = useMemo(() => {
    const alerts: Array<{ category: string; pct: number; spent: number; planned: number }> = [];
    DEFAULT_EXPENSE_CATEGORIES.forEach((cat) => {
      const planned = Math.max(0, Number(allocMap[cat]) || 0);
      const spent = spentByCategory[cat] || 0;
      if (planned > 0) {
        const pct = Math.round((spent / planned) * 100);
        if (pct >= 50) alerts.push({ category: cat, pct, spent, planned });
      }
    });
    return alerts.sort((a, b) => b.pct - a.pct);
  }, [allocMap, spentByCategory]);

  const handleSave = () => {
    const budget: MonthlyBudget = {
      id: existingBudget?.id || createId('bgt'),
      userId: db.users[0]?.id || 'usr_local_owner',
      monthKey: selectedMonth,
      plannedIncome: Math.max(0, Number(plannedIncome) || 0),
      allocations: DEFAULT_EXPENSE_CATEGORIES.map((category) => ({
        category,
        plannedAmount: Math.max(0, Number(allocMap[category]) || 0),
      })),
      createdAt: existingBudget?.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    onSaveBudget(budget);
    setSavedMsg('Budget saved & synced');
    window.setTimeout(() => setSavedMsg(''), 2400);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100">
            Budget Planner — {formatMonthLabel(selectedMonth)}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Track planned vs actual spending with automatic 50%, 75%, 90%, and 100% threshold alerts
          </p>
        </div>
        <div className="flex items-center gap-2">
          {savedMsg && (
            <span className="inline-flex items-center gap-1 text-xs text-emerald-700 dark:text-emerald-400">
              <CheckCircle2 className="w-3.5 h-3.5" />
              {savedMsg}
            </span>
          )}
          <button
            type="button"
            onClick={handleSave}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold whitespace-nowrap"
          >
            <Save className="w-3.5 h-3.5" />
            Save Budget
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="nd-card bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
          <div className="text-[11px] text-slate-500">Total Planned</div>
          <div className="font-display font-dot text-xl font-bold text-slate-900 dark:text-slate-100 tabular-nums mt-1">
            {formatINR(totalPlanned, false, masked)}
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">Across categories</div>
        </div>
        <div className="nd-card bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
          <div className="text-[11px] text-slate-500">Actual Spent</div>
          <div className="font-display font-dot text-xl font-bold text-slate-900 dark:text-slate-100 tabular-nums mt-1">
            {formatINR(totalSpent, false, masked)}
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">Personal expenses only</div>
        </div>
        <div className="nd-card bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
          <div className="text-[11px] text-slate-500">Remaining</div>
          <div
            className={`font-display font-dot text-xl font-bold tabular-nums mt-1 ${
              remaining < 0
                ? 'text-rose-600 dark:text-rose-400'
                : 'text-emerald-700 dark:text-emerald-400'
            }`}
          >
            {formatINR(remaining, false, masked)}
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">Left this month</div>
        </div>
        <div className="nd-card bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
          <div className="text-[11px] text-slate-500">Utilization</div>
          <div className="font-display font-dot text-xl font-bold text-slate-900 dark:text-slate-100 tabular-nums mt-1">
            {totalPlanned > 0 ? `${overallPct}%` : '—'}
          </div>
          <div className={`text-[11px] font-medium mt-0.5 ${overallStatus.className}`}>
            {totalPlanned > 0 ? overallStatus.label : 'Set targets below'}
          </div>
        </div>
      </div>

      {/* Threshold Alerts */}
      {thresholdAlerts.length > 0 && (
        <section className="nd-card bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-2.5">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-slate-100">
            <AlertTriangle className="w-4 h-4 text-amber-500" />
            Active Threshold Alerts (50% · 75% · 90% · 100%)
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
            {thresholdAlerts.map((a) => {
              const status = getThresholdLabel(a.pct);
              return (
                <div key={a.category} className="py-2 flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <span className="font-medium text-slate-900 dark:text-slate-100">
                      {a.category}
                    </span>
                    <span className="text-slate-400 ml-2 tabular-nums">
                      {formatINR(a.spent, false, masked)} / {formatINR(a.planned, false, masked)}
                    </span>
                  </div>
                  <span className={`font-semibold tabular-nums whitespace-nowrap ${status.className}`}>
                    {a.pct}% · {status.label}
                  </span>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Planned Income */}
      <section className="nd-card bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Planned Monthly Income
          </h3>
          <p className="text-[11px] text-slate-500 mt-0.5">
            Used to estimate planned savings vs category budgets
          </p>
        </div>
        <input
          type="number"
          min="0"
          value={plannedIncome}
          onChange={(e) => setPlannedIncome(e.target.value)}
          className="w-full sm:w-48 px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm font-mono tabular-nums"
        />
      </section>

      {/* Category Table */}
      <section className="nd-card bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 dark:border-slate-800 text-[11px] text-slate-500">
              <tr>
                <th className="py-3 px-4 font-medium">Category</th>
                <th className="py-3 px-4 font-medium text-right">Planned (₹)</th>
                <th className="py-3 px-4 font-medium text-right">Actual Spent</th>
                <th className="py-3 px-4 font-medium text-right">Remaining</th>
                <th className="py-3 px-4 font-medium">Progress &amp; Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {DEFAULT_EXPENSE_CATEGORIES.map((cat) => {
                const planned = Math.max(0, Number(allocMap[cat]) || 0);
                const spent = spentByCategory[cat] || 0;
                const rem = planned - spent;
                const pct = planned > 0 ? Math.round((spent / planned) * 100) : 0;
                const status = getThresholdLabel(pct);
                return (
                  <tr key={cat} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/40">
                    <td className="py-2.5 px-4 font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                      {cat}
                    </td>
                    <td className="py-2.5 px-4 text-right">
                      <input
                        type="number"
                        min="0"
                        value={allocMap[cat] ?? '0'}
                        onChange={(e) =>
                          setAllocMap((prev) => ({ ...prev, [cat]: e.target.value }))
                        }
                        className="w-28 px-2 py-1 text-right rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono tabular-nums"
                      />
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                      {formatINR(spent, false, masked)}
                    </td>
                    <td
                      className={`py-2.5 px-4 text-right font-mono tabular-nums ${
                        rem < 0 ? 'text-rose-600 dark:text-rose-400' : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      {planned > 0 ? formatINR(rem, false, masked) : '—'}
                    </td>
                    <td className="py-2.5 px-4 min-w-[180px]">
                      {planned > 0 ? (
                        <div className="space-y-1">
                          <div className="flex items-center justify-between text-[11px]">
                            <span className="tabular-nums text-slate-500">{pct}%</span>
                            <span className={status.className}>{status.label}</span>
                          </div>
                          <div className="h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                            <div
                              className={`h-full transition-all duration-200 ${
                                pct >= 90
                                  ? 'bg-rose-500'
                                  : pct >= 75
                                    ? 'bg-amber-500'
                                    : 'bg-emerald-600'
                              }`}
                              style={{ width: `${Math.min(100, pct)}%` }}
                            />
                          </div>
                        </div>
                      ) : (
                        <span className="text-[11px] text-slate-400">No limit set</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
