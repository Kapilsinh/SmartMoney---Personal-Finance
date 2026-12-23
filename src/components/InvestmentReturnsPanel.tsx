import { useMemo, useState } from 'react';
import { ArrowDownRight, ArrowUpRight, RefreshCw, TrendingUp } from 'lucide-react';
import type { ReturnPeriodKey, SmartMoneyDatabase } from '../types/finance';
import { formatINR, formatINRCompact } from '../utils/formatters';
import {
  computePortfolioPeriodReturns,
  formatSignedPct,
  RETURN_PERIODS,
  type ReturnAssetBucket,
} from '../utils/returnsMath';

interface InvestmentReturnsPanelProps {
  db: SmartMoneyDatabase;
  masked: boolean;
  refreshing: boolean;
  notice: string;
  error: string;
  activeBucket?: 'all' | ReturnAssetBucket;
  onBucketChange?: (bucket: 'all' | ReturnAssetBucket) => void;
  onRefresh: () => void;
}

function formatTimeLabel(iso: string | null): string {
  if (!iso) return 'Not synced yet';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Not synced yet';
  return d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
}

function getToneClass(val: number | null): string {
  if (val === null || !Number.isFinite(val)) return 'text-slate-400 dark:text-slate-500';
  if (val > 0) return 'text-emerald-700 dark:text-emerald-400';
  if (val < 0) return 'text-rose-600 dark:text-rose-400';
  return 'text-slate-600 dark:text-slate-300';
}

export function InvestmentReturnsPanel({
  db,
  masked,
  refreshing,
  notice,
  error,
  activeBucket,
  onBucketChange,
  onRefresh,
}: InvestmentReturnsPanelProps) {
  const [selectedPeriod, setSelectedPeriod] = useState<ReturnPeriodKey>('1m');
  const [chartMetric, setChartMetric] = useState<'pct' | 'inr'>('pct');
  const [localBucketFilter, setLocalBucketFilter] = useState<'all' | ReturnAssetBucket>('all');
  const [sortByPeriod, setSortByPeriod] = useState<'desc' | 'asc'>('desc');

  const bucketFilter = activeBucket ?? localBucketFilter;
  const setBucketFilter = (next: 'all' | ReturnAssetBucket) => {
    setLocalBucketFilter(next);
    onBucketChange?.(next);
  };

  const summary = useMemo(() => computePortfolioPeriodReturns(db), [db]);

  const scopedPeriods = useMemo(
    () =>
      bucketFilter === 'all'
        ? summary.byPeriod
        : summary.byBucket[bucketFilter].periods,
    [summary, bucketFilter]
  );

  const scopedLabel =
    bucketFilter === 'all'
      ? 'All Investments'
      : summary.byBucket[bucketFilter].label;

  const scopedCount =
    bucketFilter === 'all'
      ? summary.totalHoldingsCount
      : summary.byBucket[bucketFilter].count;

  const activePeriodMeta =
    RETURN_PERIODS.find((p) => p.key === selectedPeriod) || RETURN_PERIODS[2];

  const chartMaxAbs = useMemo(() => {
    const vals = RETURN_PERIODS.map((p) => {
      const m = scopedPeriods[p.key];
      const raw = chartMetric === 'pct' ? m.pct : m.changeInr;
      return raw !== null && Number.isFinite(raw) ? Math.abs(raw) : 0;
    });
    return Math.max(1, ...vals);
  }, [scopedPeriods, chartMetric]);

  const filteredHoldings = useMemo(() => {
    const base =
      bucketFilter === 'all'
        ? summary.holdings
        : summary.holdings.filter((h) => h.bucket === bucketFilter);

    return [...base].sort((a, b) => {
      const va = a.periods[selectedPeriod].pct;
      const vb = b.periods[selectedPeriod].pct;
      if (va === null && vb === null) return b.currentValue - a.currentValue;
      if (va === null) return 1;
      if (vb === null) return -1;
      return sortByPeriod === 'desc' ? vb - va : va - vb;
    });
  }, [summary.holdings, bucketFilter, selectedPeriod, sortByPeriod]);

  const hasSnapshotFallback = RETURN_PERIODS.some(
    (p) => scopedPeriods[p.key].isSnapshotFallback
  );

  const bucketOptions: { key: 'all' | ReturnAssetBucket; label: string; count: number }[] = [
    { key: 'all', label: 'All', count: summary.totalHoldingsCount },
    { key: 'mutual_fund', label: 'Mutual Funds', count: summary.byBucket.mutual_fund.count },
    { key: 'stock_etf', label: 'Stocks / ETF', count: summary.byBucket.stock_etf.count },
    { key: 'crypto', label: 'Crypto', count: summary.byBucket.crypto.count },
  ];

  return (
    <div className="space-y-4">
      {/* Header Controls */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm sm:text-base font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-emerald-600" />
              ROI by Change Period — {scopedLabel}
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              1D · 1W · 1M · 6M · 1Y · Synced {formatTimeLabel(summary.lastFetchedAt)}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center gap-0.5 p-0.5 bg-slate-100 dark:bg-slate-800 rounded-lg text-[11px]">
              {bucketOptions.map((opt) => (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => setBucketFilter(opt.key)}
                  className={`px-2.5 py-1 rounded-md font-medium whitespace-nowrap transition-colors ${
                    bucketFilter === opt.key
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                  }`}
                >
                  {opt.label} ({opt.count})
                </button>
              ))}
            </div>
            <button
              type="button"
              disabled={refreshing || summary.totalHoldingsCount === 0}
              onClick={onRefresh}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold disabled:opacity-40 shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              {refreshing ? 'Refreshing...' : 'Refresh'}
            </button>
          </div>
        </div>

        {notice && (
          <div className="text-xs text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 rounded-xl px-4 py-2.5">
            {notice}
          </div>
        )}

        {error && (
          <div className="text-xs text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 rounded-xl px-4 py-2.5">
            {error}
          </div>
        )}

        {scopedCount === 0 ? (
          <div className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
            No {scopedLabel.toLowerCase()} holdings added yet.
          </div>
        ) : (
          <>
            {/* 5-Period Clickable Summary Strip */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
              {RETURN_PERIODS.map((p) => {
                const metric = scopedPeriods[p.key];
                const isSelected = selectedPeriod === p.key;
                const isPositive = metric.pct !== null && metric.pct > 0;
                const isNegative = metric.pct !== null && metric.pct < 0;

                return (
                  <button
                    key={p.key}
                    type="button"
                    onClick={() => setSelectedPeriod(p.key)}
                    className={`text-left p-4 rounded-xl border transition-colors ${
                      isSelected
                        ? 'border-emerald-600 bg-emerald-50/60 dark:bg-emerald-950/25 dark:border-emerald-500'
                        : 'border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/30 hover:border-slate-300 dark:hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      <span>{p.label}</span>
                      <span className="font-mono">{p.shortLabel}</span>
                    </div>
                    <div
                      className={`mt-1.5 text-lg font-bold font-mono tabular-nums flex items-center gap-1 ${getToneClass(
                        metric.pct
                      )}`}
                    >
                      {isPositive && <ArrowUpRight className="w-4 h-4 shrink-0" />}
                      {isNegative && <ArrowDownRight className="w-4 h-4 shrink-0" />}
                      <span>{formatSignedPct(metric.pct)}</span>
                    </div>
                    <div
                      className={`mt-0.5 text-xs font-mono tabular-nums font-medium ${getToneClass(
                        metric.changeInr
                      )}`}
                    >
                      {metric.changeInr !== null
                        ? `${metric.changeInr > 0 ? '+' : ''}${formatINRCompact(metric.changeInr, masked)}`
                        : '—'}
                    </div>
                    <div className="mt-1.5 text-[10px] text-slate-400 dark:text-slate-500 tabular-nums">
                      {metric.coveredCount > 0
                        ? metric.isSnapshotFallback
                          ? 'From snapshots'
                          : `${metric.coveredCount}/${metric.totalCount} tracked`
                        : 'No history yet'}
                    </div>
                  </button>
                );
              })}
            </div>

            {hasSnapshotFallback && (
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Some period metrics are estimated from saved portfolio snapshots because linked live market history is not yet available for all holdings.
              </p>
            )}
          </>
        )}
      </section>

      {summary.totalHoldingsCount > 0 && (
        <>
          {/* Visual Change Comparison Chart + Asset Class Matrix */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <section className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Period Change Comparison
                  </h4>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Net ROI shift across 1D to 1Y horizons
                  </p>
                </div>
                <div className="flex items-center gap-1 p-0.5 bg-slate-100 dark:bg-slate-800 rounded-lg text-[11px]">
                  <button
                    type="button"
                    onClick={() => setChartMetric('pct')}
                    className={`px-2 py-1 rounded-md font-medium ${
                      chartMetric === 'pct'
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    %
                  </button>
                  <button
                    type="button"
                    onClick={() => setChartMetric('inr')}
                    className={`px-2 py-1 rounded-md font-medium ${
                      chartMetric === 'inr'
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    ₹
                  </button>
                </div>
              </div>

              <div className="space-y-3 pt-1">
                {RETURN_PERIODS.map((p) => {
                  const m = scopedPeriods[p.key];
                  const val = chartMetric === 'pct' ? m.pct : m.changeInr;
                  const widthPct =
                    val !== null && Number.isFinite(val)
                      ? Math.min(100, (Math.abs(val) / chartMaxAbs) * 100)
                      : 0;
                  const isPos = val !== null && val >= 0;

                  return (
                    <button
                      key={p.key}
                      type="button"
                      onClick={() => setSelectedPeriod(p.key)}
                      className="w-full text-left space-y-1 group"
                    >
                      <div className="flex items-center justify-between text-xs">
                        <span
                          className={`font-medium ${
                            selectedPeriod === p.key
                              ? 'text-slate-900 dark:text-slate-100'
                              : 'text-slate-600 dark:text-slate-400 group-hover:text-slate-900 dark:group-hover:text-slate-100'
                          }`}
                        >
                          {p.label} ({p.shortLabel})
                        </span>
                        <span className={`font-mono tabular-nums font-semibold ${getToneClass(val)}`}>
                          {chartMetric === 'pct'
                            ? formatSignedPct(val)
                            : val !== null
                              ? `${val > 0 ? '+' : ''}${formatINR(val, false, masked)}`
                              : '—'}
                        </span>
                      </div>
                      <div className="grid grid-cols-2 items-center h-2.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                        <div className="flex justify-end h-full border-r border-slate-300 dark:border-slate-600">
                          {val !== null && val < 0 && (
                            <div
                              className="h-full bg-rose-500 rounded-l-full transition-all duration-200"
                              style={{ width: `${widthPct}%` }}
                            />
                          )}
                        </div>
                        <div className="flex justify-start h-full">
                          {val !== null && isPos && val > 0 && (
                            <div
                              className="h-full bg-emerald-600 rounded-r-full transition-all duration-200"
                              style={{ width: `${widthPct}%` }}
                            />
                          )}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Asset Class Return Matrix */}
            <section className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-4">
              <div>
                <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Returns by Asset Class
                </h4>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Weighted return percentage across each portfolio segment
                </p>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                      <th className="py-2 pr-3 font-medium">Asset Class</th>
                      <th className="py-2 px-2 font-medium text-right">Value</th>
                      {RETURN_PERIODS.map((p) => (
                        <th
                          key={p.key}
                          className={`py-2 px-2 font-medium text-right whitespace-nowrap ${
                            selectedPeriod === p.key ? 'text-emerald-700 dark:text-emerald-400 font-semibold' : ''
                          }`}
                        >
                          {p.shortLabel}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono tabular-nums">
                    {(['mutual_fund', 'stock_etf', 'crypto'] as ReturnAssetBucket[]).map((bucket) => {
                      const row = summary.byBucket[bucket];
                      const isRowActive = bucketFilter === bucket;
                      return (
                        <tr
                          key={bucket}
                          onClick={() => setBucketFilter(isRowActive ? 'all' : bucket)}
                          className={`cursor-pointer transition-colors ${
                            isRowActive
                              ? 'bg-emerald-50/60 dark:bg-emerald-950/20'
                              : 'hover:bg-slate-50/70 dark:hover:bg-slate-800/30'
                          } ${row.count === 0 ? 'opacity-50' : ''}`}
                        >
                          <td className="py-2.5 pr-3 font-sans font-medium text-slate-800 dark:text-slate-200 whitespace-nowrap">
                            {row.label} ({row.count})
                          </td>
                          <td className="py-3 px-2 text-right text-slate-700 dark:text-slate-300">
                            {formatINRCompact(row.currentValue, masked)}
                          </td>
                          {RETURN_PERIODS.map((p) => (
                            <td
                              key={p.key}
                              className={`py-3 px-2 text-right font-semibold ${getToneClass(
                                row.periods[p.key].pct
                              )}`}
                            >
                              {formatSignedPct(row.periods[p.key].pct)}
                            </td>
                          ))}
                        </tr>
                      );
                    })}
                    <tr className="border-t border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/30">
                      <td className="py-3 pr-3 font-sans font-bold text-slate-900 dark:text-slate-100">
                        Total Portfolio
                      </td>
                      <td className="py-3 px-2 text-right font-bold text-slate-900 dark:text-slate-100">
                        {formatINRCompact(summary.totalCurrentValue, masked)}
                      </td>
                      {RETURN_PERIODS.map((p) => (
                        <td
                          key={p.key}
                          className={`py-3 px-2 text-right font-bold ${getToneClass(
                            summary.byPeriod[p.key].pct
                          )}`}
                        >
                          {formatSignedPct(summary.byPeriod[p.key].pct)}
                        </td>
                      ))}
                    </tr>
                  </tbody>
                </table>
              </div>
            </section>
          </div>

          {/* Holding-Wise Breakdown Table */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Holding-Wise Period Returns (Sorted by {activePeriodMeta.label} Change)
                </h4>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Click any column header period above to inspect exact ₹ value shift
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <select
                  value={bucketFilter}
                  onChange={(e) => setBucketFilter(e.target.value as 'all' | ReturnAssetBucket)}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  <option value="all">All Assets ({summary.totalHoldingsCount})</option>
                  <option value="mutual_fund">Mutual Funds ({summary.byBucket.mutual_fund.count})</option>
                  <option value="stock_etf">Stocks &amp; ETFs ({summary.byBucket.stock_etf.count})</option>
                  <option value="crypto">Crypto ({summary.byBucket.crypto.count})</option>
                </select>
                <button
                  type="button"
                  onClick={() => setSortByPeriod((s) => (s === 'desc' ? 'asc' : 'desc'))}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-medium text-slate-700 dark:text-slate-300"
                >
                  {activePeriodMeta.shortLabel}: {sortByPeriod === 'desc' ? 'High → Low' : 'Low → High'}
                </button>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                    <th className="py-2 pr-3 font-medium">Holding</th>
                    <th className="py-2 px-2 font-medium text-right">Current Value</th>
                    <th className="py-2 px-2 font-medium text-right whitespace-nowrap">
                      {activePeriodMeta.shortLabel} Change (₹)
                    </th>
                    {RETURN_PERIODS.map((p) => (
                      <th
                        key={p.key}
                        className={`py-2 px-2 font-medium text-right whitespace-nowrap cursor-pointer ${
                          selectedPeriod === p.key ? 'text-emerald-700 dark:text-emerald-400 font-semibold' : ''
                        }`}
                        onClick={() => setSelectedPeriod(p.key)}
                      >
                        {p.shortLabel}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono tabular-nums">
                  {filteredHoldings.map((h) => {
                    const activeChange = h.periods[selectedPeriod];
                    return (
                      <tr key={h.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                        <td className="py-3 pr-3 font-sans max-w-[260px]">
                          <div className="font-medium text-slate-900 dark:text-slate-100 truncate">
                            {h.name}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                            {h.bucketLabel} · {h.subtitle}
                          </div>
                        </td>
                        <td className="py-3 px-2 text-right font-semibold text-slate-900 dark:text-slate-100">
                          {formatINR(h.currentValue, false, masked)}
                        </td>
                        <td
                          className={`py-3 px-2 text-right font-semibold ${getToneClass(
                            activeChange.changeInr
                          )}`}
                        >
                          {activeChange.changeInr !== null
                            ? `${activeChange.changeInr > 0 ? '+' : ''}${formatINR(activeChange.changeInr, false, masked)}`
                            : '—'}
                        </td>
                        {RETURN_PERIODS.map((p) => (
                          <td
                            key={p.key}
                            className={`py-3 px-2 text-right font-medium ${getToneClass(
                              h.periods[p.key].pct
                            )}`}
                          >
                            {formatSignedPct(h.periods[p.key].pct)}
                          </td>
                        ))}
                      </tr>
                    );
                  })}
                  {filteredHoldings.length === 0 && (
                    <tr>
                      <td colSpan={8} className="py-8 text-center font-sans text-slate-500">
                        No holdings match this asset filter.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
