import { useMemo, useState } from 'react';
import { Download, FileSpreadsheet, FileText } from 'lucide-react';
import type { SmartMoneyDatabase } from '../types/finance';
import {
  exportReportToExcel,
  exportReportToPDF,
  type ReportExportKind,
} from '../utils/exports';
import {
  computeDashboardKPIs,
  generateLoanMetrics,
  isPettyCashAccountTransaction,
} from '../utils/financeMath';
import {
  formatDateDDMMYYYY,
  formatINR,
  formatMonthLabel,
} from '../utils/formatters';
import {
  computePortfolioPeriodReturns,
  formatSignedPct,
  RETURN_PERIODS,
} from '../utils/returnsMath';
import { BarComparisonChart } from './Charts';

interface ReportsViewProps {
  db: SmartMoneyDatabase;
  selectedMonth: string;
  masked: boolean;
}

type ReportTab =
  | 'monthly'
  | 'daily'
  | 'weekly'
  | 'annual'
  | 'category'
  | 'investment'
  | 'loan'
  | 'networth';

const REPORT_TABS: { id: ReportTab; label: string; exportKind: ReportExportKind }[] = [
  { id: 'monthly', label: 'Monthly Statement', exportKind: 'monthly_statement' },
  { id: 'daily', label: 'Daily Expenses', exportKind: 'category_expenses' },
  { id: 'weekly', label: 'Weekly Expenses', exportKind: 'category_expenses' },
  { id: 'annual', label: 'Annual Statement', exportKind: 'monthly_statement' },
  { id: 'category', label: 'Category Report', exportKind: 'category_expenses' },
  { id: 'investment', label: 'Investment Report', exportKind: 'investment_portfolio' },
  { id: 'loan', label: 'Loan Repayment', exportKind: 'loan_repayment' },
  { id: 'networth', label: 'Net Worth Report', exportKind: 'net_worth' },
];

export function ReportsView({ db, selectedMonth, masked }: ReportsViewProps) {
  const [activeReport, setActiveReport] = useState<ReportTab>('monthly');
  const kpis = useMemo(
    () => computeDashboardKPIs(db, selectedMonth),
    [db, selectedMonth]
  );
  const periodReturns = useMemo(() => computePortfolioPeriodReturns(db), [db]);

  const selectedYear = selectedMonth.slice(0, 4);

  const personalTransactions = useMemo(
    () => db.transactions.filter((t) => !isPettyCashAccountTransaction(t, db.bankAccounts)),
    [db.transactions, db.bankAccounts]
  );

  const dailyRows = useMemo(() => {
    const map = new Map<string, { total: number; count: number; topMerchant: string }>();
    personalTransactions
      .filter((t) => t.type === 'debit' && t.date.startsWith(selectedMonth))
      .forEach((t) => {
        const cur = map.get(t.date) || { total: 0, count: 0, topMerchant: t.merchant };
        cur.total += t.amount;
        cur.count += 1;
        map.set(t.date, cur);
      });
    return Array.from(map.entries())
      .map(([date, info]) => ({ date, ...info }))
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [personalTransactions, selectedMonth]);

  const weeklyRows = useMemo(() => {
    const weeks = [0, 0, 0, 0, 0];
    const counts = [0, 0, 0, 0, 0];
    personalTransactions
      .filter((t) => t.type === 'debit' && t.date.startsWith(selectedMonth))
      .forEach((t) => {
        const day = Number(t.date.split('-')[2]) || 1;
        const wk = Math.min(4, Math.floor((day - 1) / 7));
        weeks[wk] += t.amount;
        counts[wk] += 1;
      });
    return weeks.map((total, idx) => ({
      label: `Week ${idx + 1} (Days ${idx * 7 + 1}-${Math.min(31, (idx + 1) * 7)})`,
      shortLabel: `Wk ${idx + 1}`,
      total,
      count: counts[idx],
    }));
  }, [personalTransactions, selectedMonth]);

  const annualRows = useMemo(() => {
    const months = Array.from(
      new Set(
        personalTransactions
          .filter((t) => t.date.startsWith(selectedYear))
          .map((t) => t.date.slice(0, 7))
      )
    ).sort();
    return months.map((mk) => {
      const mTxs = personalTransactions.filter((t) => t.date.startsWith(mk));
      const income = mTxs.filter((t) => t.type === 'credit').reduce((s, t) => s + t.amount, 0);
      const sip = mTxs
        .filter((t) => t.type === 'debit' && t.category === 'Investment / SIP')
        .reduce((s, t) => s + t.amount, 0);
      const expenses = mTxs
        .filter((t) => t.type === 'debit' && t.category !== 'Investment / SIP')
        .reduce((s, t) => s + t.amount, 0);
      return {
        monthKey: mk,
        label: formatMonthLabel(mk),
        income,
        expenses,
        sip,
        savings: income - expenses - sip,
      };
    });
  }, [personalTransactions, selectedYear]);

  const categoryRows = useMemo(() => {
    const map = new Map<string, { amount: number; count: number }>();
    const monthDebits = personalTransactions.filter(
      (t) => t.type === 'debit' && t.date.startsWith(selectedMonth)
    );
    const total = monthDebits.reduce((s, t) => s + t.amount, 0) || 1;
    monthDebits.forEach((t) => {
      const cur = map.get(t.category) || { amount: 0, count: 0 };
      cur.amount += t.amount;
      cur.count += 1;
      map.set(t.category, cur);
    });
    return Array.from(map.entries())
      .map(([category, info]) => ({
        category,
        amount: info.amount,
        count: info.count,
        sharePct: Math.round((info.amount / total) * 100),
      }))
      .sort((a, b) => b.amount - a.amount);
  }, [personalTransactions, selectedMonth]);

  const currentExportKind =
    REPORT_TABS.find((t) => t.id === activeReport)?.exportKind || 'monthly_statement';

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100">
            Analytics & Financial Reports
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Period: {formatMonthLabel(selectedMonth)} · Export statements as PDF or Excel (.xlsx)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => exportReportToPDF(db, selectedMonth, currentExportKind)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold hover:opacity-90 transition-opacity whitespace-nowrap shrink-0"
          >
            <FileText className="w-3.5 h-3.5" />
            Export PDF
          </button>
          <button
            type="button"
            onClick={() => exportReportToExcel(db, selectedMonth, currentExportKind)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            Export Excel
          </button>
        </div>
      </div>

      {/* Report Type Selector */}
      <div className="flex flex-wrap gap-1.5 p-1.5 bg-slate-200/70 dark:bg-slate-800 rounded-xl">
        {REPORT_TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveReport(tab.id)}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              activeReport === tab.id
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* REPORT CONTENT */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6">
        {activeReport === 'monthly' && (
          <div className="space-y-5">
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Monthly Financial Statement — {formatMonthLabel(selectedMonth)}
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50">
              <div>
                <div className="text-xs text-slate-500">Total Income</div>
                <div className="text-base font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400 mt-0.5">
                  {formatINR(kpis.monthlyIncome, false, masked)}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500">Living & EMI Expenses</div>
                <div className="text-base font-bold font-mono tabular-nums text-rose-700 dark:text-rose-400 mt-0.5">
                  {formatINR(kpis.monthlyExpenses, false, masked)}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500">SIP Investments</div>
                <div className="text-base font-bold font-mono tabular-nums text-sky-700 dark:text-sky-400 mt-0.5">
                  {formatINR(kpis.monthlyInvestments, false, masked)}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500">Surplus / Cash Saved</div>
                <div className="text-base font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
                  {formatINR(kpis.monthlySavings, false, masked)}
                </div>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                    <th className="py-2 pr-3 font-medium">Category</th>
                    <th className="py-2 px-3 font-medium text-right">Txns</th>
                    <th className="py-2 px-3 font-medium text-right">Total Spent</th>
                    <th className="py-2 pl-3 font-medium text-right">Share</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {categoryRows.map((row) => (
                    <tr key={row.category}>
                      <td className="py-2.5 pr-3 font-medium text-slate-800 dark:text-slate-200">
                        {row.category}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-500">
                        {row.count}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold">
                        {formatINR(row.amount, false, masked)}
                      </td>
                      <td className="py-2.5 pl-3 text-right font-mono tabular-nums text-slate-500">
                        {row.sharePct}%
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {activeReport === 'daily' && (
          <div className="space-y-4">
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Daily Expense Report — {formatMonthLabel(selectedMonth)}
            </h3>
            {dailyRows.length === 0 ? (
              <p className="text-xs text-slate-500">No expenses recorded in this month.</p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                {dailyRows.map((d) => (
                  <div key={d.date} className="py-3 flex items-center justify-between">
                    <div>
                      <div className="font-semibold text-slate-900 dark:text-slate-100">
                        {formatDateDDMMYYYY(d.date)}
                      </div>
                      <div className="text-slate-500 mt-0.5">
                        {d.count} transaction(s) · Top: {d.topMerchant}
                      </div>
                    </div>
                    <div className="font-mono tabular-nums font-bold text-slate-900 dark:text-slate-100">
                      {formatINR(d.total, false, masked)}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {activeReport === 'weekly' && (
          <div className="space-y-5">
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Weekly Expense Breakdown — {formatMonthLabel(selectedMonth)}
            </h3>
            <BarComparisonChart
              data={weeklyRows.map((w) => ({
                label: w.shortLabel,
                series: [{ name: 'Weekly Spend', value: w.total, color: '#0284c7' }],
              }))}
              masked={masked}
            />
            <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {weeklyRows.map((w) => (
                <div key={w.label} className="py-2.5 flex items-center justify-between">
                  <span className="text-slate-700 dark:text-slate-300">
                    {w.label} ({w.count} txns)
                  </span>
                  <span className="font-mono tabular-nums font-semibold">
                    {formatINR(w.total, false, masked)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {activeReport === 'annual' && (
          <div className="space-y-5">
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Annual Financial Statement — {selectedYear}
            </h3>
            <BarComparisonChart
              data={annualRows.map((r) => ({
                label: r.label,
                series: [
                  { name: 'Income', value: r.income, color: '#059669' },
                  { name: 'Expenses', value: r.expenses, color: '#dc2626' },
                  { name: 'SIP', value: r.sip, color: '#0284c7' },
                ],
              }))}
              masked={masked}
            />
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                    <th className="py-2 pr-3 font-medium">Month</th>
                    <th className="py-2 px-3 font-medium text-right">Income</th>
                    <th className="py-2 px-3 font-medium text-right">Expenses</th>
                    <th className="py-2 px-3 font-medium text-right">SIP</th>
                    <th className="py-2 pl-3 font-medium text-right">Net Savings</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono tabular-nums">
                  {annualRows.map((r) => (
                    <tr key={r.monthKey}>
                      <td className="py-2.5 pr-3 font-sans font-medium">{r.label}</td>
                      <td className="py-2.5 px-3 text-right text-emerald-700 dark:text-emerald-400">
                        {formatINR(r.income, false, masked)}
                      </td>
                      <td className="py-2.5 px-3 text-right text-rose-600 dark:text-rose-400">
                        {formatINR(r.expenses, false, masked)}
                      </td>
                      <td className="py-2.5 px-3 text-right text-sky-600 dark:text-sky-400">
                        {formatINR(r.sip, false, masked)}
                      </td>
                      <td className="py-2.5 pl-3 text-right font-semibold">
                        {formatINR(r.savings, false, masked)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {activeReport === 'category' && (
          <div className="space-y-4">
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Category-Wise Expense Report — {formatMonthLabel(selectedMonth)}
            </h3>
            <div className="space-y-3">
              {categoryRows.map((c) => (
                <div key={c.category} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-800 dark:text-slate-200">
                      {c.category} ({c.count} txns)
                    </span>
                    <span className="font-mono tabular-nums font-semibold">
                      {formatINR(c.amount, false, masked)} ({c.sharePct}%)
                    </span>
                  </div>
                  <div className="w-full h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div
                      className="h-full bg-emerald-600 rounded-full"
                      style={{ width: `${c.sharePct}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {activeReport === 'investment' && (
          <div className="space-y-6">
            {periodReturns.totalHoldingsCount > 0 && (
              <div className="space-y-3">
                <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Portfolio Return by Change Period (1D · 1W · 1M · 6M · 1Y)
                </h3>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50">
                  {RETURN_PERIODS.map((p) => {
                    const m = periodReturns.byPeriod[p.key];
                    const tone =
                      m.pct === null
                        ? 'text-slate-400'
                        : m.pct > 0
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : m.pct < 0
                            ? 'text-rose-600 dark:text-rose-400'
                            : 'text-slate-700 dark:text-slate-300';
                    return (
                      <div key={p.key}>
                        <div className="text-xs text-slate-500">
                          {p.label} ({p.shortLabel})
                        </div>
                        <div className={`text-base font-bold font-mono tabular-nums mt-0.5 ${tone}`}>
                          {formatSignedPct(m.pct)}
                        </div>
                        <div className={`text-[11px] font-mono tabular-nums ${tone}`}>
                          {m.changeInr !== null
                            ? `${m.changeInr > 0 ? '+' : ''}${formatINR(m.changeInr, false, masked)}`
                            : '—'}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="space-y-3">
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Mutual Fund Performance
              </h3>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                      <th className="py-2 pr-3 font-medium">Scheme</th>
                      <th className="py-2 px-3 font-medium">Platform</th>
                      <th className="py-2 px-3 font-medium text-right">Invested</th>
                      <th className="py-2 px-3 font-medium text-right">Value</th>
                      <th className="py-2 pl-3 font-medium text-right">Gain</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono tabular-nums">
                    {db.mutualFunds.length === 0 && (
                      <tr>
                        <td colSpan={5} className="py-4 text-center font-sans text-slate-500">
                          No mutual funds recorded.
                        </td>
                      </tr>
                    )}
                    {db.mutualFunds.map((f) => {
                      const gain = f.currentValue - f.investedAmount;
                      return (
                        <tr key={f.id}>
                          <td className="py-2.5 pr-3 font-sans font-medium">{f.schemeName}</td>
                          <td className="py-2.5 px-3 font-sans text-slate-500">{f.platform}</td>
                          <td className="py-2.5 px-3 text-right">{formatINR(f.investedAmount, false, masked)}</td>
                          <td className="py-2.5 px-3 text-right font-semibold">
                            {formatINR(f.currentValue, false, masked)}
                          </td>
                          <td
                            className={`py-2.5 pl-3 text-right font-semibold ${
                              gain >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-600'
                            }`}
                          >
                            {gain >= 0 ? '+' : ''}
                            {formatINR(gain, false, masked)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="space-y-3 pt-4 border-t border-slate-100 dark:border-slate-800">
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Indian Stocks &amp; ETFs (NSE / BSE)
              </h3>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                      <th className="py-2 pr-3 font-medium">Ticker &amp; Name</th>
                      <th className="py-2 px-3 font-medium">Type · Broker</th>
                      <th className="py-2 px-3 font-medium text-right">Qty</th>
                      <th className="py-2 px-3 font-medium text-right">Invested</th>
                      <th className="py-2 px-3 font-medium text-right">Live Value</th>
                      <th className="py-2 pl-3 font-medium text-right">P&amp;L</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono tabular-nums">
                    {(db.stockHoldings || []).length === 0 && (
                      <tr>
                        <td colSpan={6} className="py-4 text-center font-sans text-slate-500">
                          No Indian stocks or ETFs recorded.
                        </td>
                      </tr>
                    )}
                    {(db.stockHoldings || []).map((s) => {
                      const inv = s.quantity * s.avgBuyPrice;
                      const val = s.quantity * s.currentPrice;
                      const gain = val - inv;
                      return (
                        <tr key={s.id}>
                          <td className="py-2.5 pr-3 font-sans font-medium">
                            {s.symbol} · {s.name}
                          </td>
                          <td className="py-2.5 px-3 font-sans text-slate-500">
                            {s.instrumentType} · {s.platform}
                          </td>
                          <td className="py-2.5 px-3 text-right">{s.quantity}</td>
                          <td className="py-2.5 px-3 text-right">{formatINR(inv, false, masked)}</td>
                          <td className="py-2.5 px-3 text-right font-semibold">
                            {formatINR(val, false, masked)}
                          </td>
                          <td
                            className={`py-2.5 pl-3 text-right font-semibold ${
                              gain >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-600'
                            }`}
                          >
                            {gain >= 0 ? '+' : ''}
                            {formatINR(gain, false, masked)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="space-y-3 pt-4 border-t border-slate-100 dark:border-slate-800">
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Crypto Currency Portfolio (Top 100)
              </h3>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                      <th className="py-2 pr-3 font-medium">Coin</th>
                      <th className="py-2 px-3 font-medium">Rank · Platform</th>
                      <th className="py-2 px-3 font-medium text-right">Qty</th>
                      <th className="py-2 px-3 font-medium text-right">Invested</th>
                      <th className="py-2 px-3 font-medium text-right">Live Value</th>
                      <th className="py-2 pl-3 font-medium text-right">P&amp;L</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono tabular-nums">
                    {(db.cryptoHoldings || []).length === 0 && (
                      <tr>
                        <td colSpan={6} className="py-4 text-center font-sans text-slate-500">
                          No crypto holdings recorded.
                        </td>
                      </tr>
                    )}
                    {(db.cryptoHoldings || []).map((c) => {
                      const inv = c.quantity * c.avgBuyPrice;
                      const val = c.quantity * c.currentPrice;
                      const gain = val - inv;
                      return (
                        <tr key={c.id}>
                          <td className="py-2.5 pr-3 font-sans font-medium">
                            {c.name} ({c.symbol})
                          </td>
                          <td className="py-2.5 px-3 font-sans text-slate-500">
                            #{c.marketCapRank} · {c.platform}
                          </td>
                          <td className="py-2.5 px-3 text-right">{c.quantity}</td>
                          <td className="py-2.5 px-3 text-right">{formatINR(inv, false, masked)}</td>
                          <td className="py-2.5 px-3 text-right font-semibold">
                            {formatINR(val, false, masked)}
                          </td>
                          <td
                            className={`py-2.5 pl-3 text-right font-semibold ${
                              gain >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-600'
                            }`}
                          >
                            {gain >= 0 ? '+' : ''}
                            {formatINR(gain, false, masked)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {activeReport === 'loan' && (
          <div className="space-y-4">
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Loan Repayment & Liability Report
            </h3>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                    <th className="py-2 pr-3 font-medium">Loan</th>
                    <th className="py-2 px-3 font-medium text-right">EMI</th>
                    <th className="py-2 px-3 font-medium text-right">Repaid</th>
                    <th className="py-2 px-3 font-medium text-right">Outstanding</th>
                    <th className="py-2 pl-3 font-medium text-right">Closure</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono tabular-nums">
                  {db.loans.map((l) => {
                    const m = generateLoanMetrics(l);
                    return (
                      <tr key={l.id}>
                        <td className="py-2.5 pr-3 font-sans font-medium">{l.name}</td>
                        <td className="py-2.5 px-3 text-right">{formatINR(m.emi, false, masked)}</td>
                        <td className="py-2.5 px-3 text-right text-emerald-700 dark:text-emerald-400">
                          {formatINR(m.principalRepaid, false, masked)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-semibold">
                          {formatINR(m.outstandingPrincipal, false, masked)}
                        </td>
                        <td className="py-2.5 pl-3 text-right font-sans">
                          {formatDateDDMMYYYY(m.estimatedClosureDate)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {activeReport === 'networth' && (
          <div className="space-y-4">
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Consolidated Net Worth Statement
            </h3>
            <div className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
              <div className="py-3 flex items-center justify-between">
                <span className="text-slate-600 dark:text-slate-400">Liquid Bank & Cash Assets</span>
                <span className="font-mono tabular-nums font-semibold">
                  {formatINR(kpis.cashBalance, false, masked)}
                </span>
              </div>
              <div className="py-3 flex items-center justify-between">
                <span className="text-slate-600 dark:text-slate-400">Mutual Fund Portfolio Value</span>
                <span className="font-mono tabular-nums font-semibold text-emerald-700 dark:text-emerald-400">
                  {formatINR(kpis.mutualFundValue, false, masked)}
                </span>
              </div>
              <div className="py-3 flex items-center justify-between">
                <span className="text-slate-600 dark:text-slate-400">Indian Stocks &amp; ETFs Value</span>
                <span className="font-mono tabular-nums font-semibold text-emerald-700 dark:text-emerald-400">
                  {formatINR(kpis.stockEtfValue, false, masked)}
                </span>
              </div>
              <div className="py-3 flex items-center justify-between">
                <span className="text-slate-600 dark:text-slate-400">Crypto Currency Value (Top 100)</span>
                <span className="font-mono tabular-nums font-semibold text-emerald-700 dark:text-emerald-400">
                  {formatINR(kpis.cryptoValue, false, masked)}
                </span>
              </div>
              <div className="py-3 flex items-center justify-between">
                <span className="text-slate-600 dark:text-slate-400">Total Outstanding Loan Liabilities</span>
                <span className="font-mono tabular-nums font-semibold text-rose-600 dark:text-rose-400">
                  -{formatINR(kpis.totalOutstandingLoans, false, masked)}
                </span>
              </div>
              <div className="py-4 flex items-center justify-between text-base font-bold">
                <span className="text-slate-900 dark:text-slate-100">Estimated Net Worth</span>
                <span className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
                  {formatINR(kpis.estimatedNetWorth, false, masked)}
                </span>
              </div>
            </div>
            <div className="pt-2 flex items-center gap-2 text-xs text-slate-500">
              <Download className="w-3.5 h-3.5" />
              Use Export PDF or Export Excel above to archive this statement.
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
