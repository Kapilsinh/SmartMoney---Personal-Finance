import { useMemo } from 'react';
import { BarComparisonChart, DonutChart, TrendLineChart } from './Charts';
import {
  addDaysISO,
  type ComputedGamification,
  type GameSettings,
  inferDifficulty,
  inferRewardXp,
} from '../data/gameCatalog';
import type { SavingsChallengeRecord } from '../types/finance';
import { formatDateDDMMYYYY, formatINR } from '../utils/formatters';

interface SavingsGameReportProps {
  challenges: SavingsChallengeRecord[];
  stats: ComputedGamification;
  settings: GameSettings;
  todayISO: string;
  masked: boolean;
}

function getLastNMonths(count: number, todayIso: string): Array<{ key: string; label: string }> {
  const [y, m] = todayIso.slice(0, 7).split('-').map(Number);
  const base = new Date(y, (m || 1) - 1, 1);
  const out: Array<{ key: string; label: string }> = [];
  for (let i = count - 1; i >= 0; i -= 1) {
    const d = new Date(base.getFullYear(), base.getMonth() - i, 1);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    const label = d.toLocaleDateString('en-IN', { month: 'short' });
    out.push({ key, label });
  }
  return out;
}

export function SavingsGameReport({
  challenges,
  stats,
  settings,
  todayISO,
  masked,
}: SavingsGameReportProps) {
  // 1. Cumulative Savings Growth curve
  const savingsGrowthPoints = useMemo(() => {
    const byDate = new Map<string, number>();
    for (const c of challenges) {
      for (const d of c.deposits) {
        if (!d.amount) continue;
        byDate.set(d.date, (byDate.get(d.date) || 0) + d.amount);
      }
    }
    const sorted = Array.from(byDate.entries()).sort((a, b) => a[0].localeCompare(b[0]));
    let cumulative = 0;
    return sorted.map(([date, val]) => {
      cumulative += val;
      return {
        label: date.slice(5),
        primary: Math.round(cumulative),
      };
    });
  }, [challenges]);

  // 2. Monthly Comparison (last 6 months saved vs target)
  const monthlyComparisonData = useMemo(() => {
    const months = getLastNMonths(6, todayISO);
    const byMonth = new Map<string, number>();
    for (const c of challenges) {
      for (const d of c.deposits) {
        const mk = d.date.slice(0, 7);
        byMonth.set(mk, (byMonth.get(mk) || 0) + (d.amount || 0));
      }
    }
    return months.map((m) => ({
      label: m.label,
      series: [
        { name: 'Saved', value: Math.round(byMonth.get(m.key) || 0), color: '#4f46e5' },
        { name: 'Target', value: Math.round(settings.monthlyTarget), color: '#cbd5e1' },
      ],
    }));
  }, [challenges, settings.monthlyTarget, todayISO]);

  // 3. Daily Activity (last 14 days)
  const dailyActivityData = useMemo(() => {
    const byDate = new Map<string, number>();
    for (const c of challenges) {
      for (const d of c.deposits) {
        byDate.set(d.date, (byDate.get(d.date) || 0) + (d.amount || 0));
      }
    }
    const days: Array<{ date: string; label: string; amount: number }> = [];
    for (let i = 13; i >= 0; i -= 1) {
      const iso = addDaysISO(todayISO, -i);
      days.push({
        date: iso,
        label: iso.slice(8),
        amount: Math.round(byDate.get(iso) || 0),
      });
    }
    return days;
  }, [challenges, todayISO]);

  const maxDailyAmt = Math.max(1, ...dailyActivityData.map((d) => d.amount));

  // 4. XP History curve
  const xpTrendPoints = useMemo(() => {
    const byDate = new Map<string, number>();
    for (const pt of stats.xpTimeline) {
      byDate.set(pt.date, pt.cumulativeXp);
    }
    return Array.from(byDate.entries())
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([date, cumXp]) => ({
        label: date.slice(5),
        primary: cumXp,
      }));
  }, [stats.xpTimeline]);

  // 5. Challenge Success Donut slices
  const successSlices = useMemo(
    () => [
      { label: 'Completed', value: stats.completedCount, color: '#10b981' },
      { label: 'Active', value: stats.activeCount, color: '#4f46e5' },
      { label: 'Grace Day', value: stats.graceCount, color: '#f59e0b' },
      { label: 'Paused', value: stats.pausedCount, color: '#64748b' },
      { label: 'Cancelled', value: stats.cancelledCount, color: '#f43f5e' },
    ],
    [stats]
  );

  // 6. Pending Reduction summary
  const totalTargetAll = useMemo(
    () =>
      challenges
        .filter((c) => c.status !== 'cancelled')
        .reduce((sum, c) => sum + (c.targetAmount || 0), 0),
    [challenges]
  );
  const totalSavedNonCancelled = useMemo(
    () =>
      challenges
        .filter((c) => c.status !== 'cancelled')
        .reduce((sum, c) => sum + (c.savedAmount || 0), 0),
    [challenges]
  );
  const pendingReductionPct =
    totalTargetAll > 0 ? Math.min(100, (totalSavedNonCancelled / totalTargetAll) * 100) : 0;

  const successRate =
    challenges.length > 0
      ? Math.round(
          (stats.completedCount / Math.max(1, stats.completedCount + stats.cancelledCount)) * 100
        )
      : 0;

  if (challenges.length === 0) {
    return (
      <div className="nd-card p-8 text-center space-y-2">
        <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
          No analytics data yet
        </h3>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Start a savings game and record your first save to unlock growth charts, monthly comparisons, XP history, and pending reduction metrics.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* KPI Headline Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="nd-card p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Savings Growth</div>
          <div className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1">
            {formatINR(stats.totalSaved, false, masked)}
          </div>
          <div className="text-xs text-emerald-600 dark:text-emerald-400 mt-0.5">
            +{formatINR(stats.thisMonthSaved, false, masked)} this month
          </div>
        </div>
        <div className="nd-card p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Pending Reduction</div>
          <div className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1">
            {pendingReductionPct.toFixed(1)}%
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {formatINR(stats.activePendingTotal, false, masked)} still pending
          </div>
        </div>
        <div className="nd-card p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Challenge Success</div>
          <div className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1">
            {stats.completedCount + stats.cancelledCount > 0 ? `${successRate}%` : '—'}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {stats.completedCount} won · {stats.activeCount + stats.graceCount} active
          </div>
        </div>
        <div className="nd-card p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Total XP Earned</div>
          <div className="text-xl font-bold font-mono tabular-nums text-indigo-600 dark:text-indigo-400 mt-1">
            {stats.totalXp.toLocaleString('en-IN')} XP
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Level {stats.levelInfo.level} · {stats.levelInfo.title}
          </div>
        </div>
      </div>

      {/* Savings Growth + Challenge Success */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 nd-card p-5 space-y-3">
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
              Savings Growth
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Cumulative INR saved across all challenges over time
            </p>
          </div>
          <TrendLineChart
            points={savingsGrowthPoints}
            primaryLabel="Total Saved"
            primaryColor="#4f46e5"
            masked={masked}
          />
        </div>

        <div className="lg:col-span-5 nd-card p-5 space-y-3">
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
              Challenge Success
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Breakdown by current challenge status
            </p>
          </div>
          <DonutChart
            slices={successSlices}
            centerLabel="Games"
            centerValue={`${challenges.length}`}
            masked={false}
          />
        </div>
      </div>

      {/* Monthly Comparison + Daily Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 nd-card p-5 space-y-3">
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
              Monthly Comparison
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Actual saved vs monthly target ({formatINR(settings.monthlyTarget, false, masked)}) over the last 6 months
            </p>
          </div>
          <BarComparisonChart data={monthlyComparisonData} masked={masked} height={185} />
        </div>

        <div className="lg:col-span-5 nd-card p-5 space-y-3">
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
              Daily Activity (Last 14 Days)
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Daily deposit amounts across all active games
            </p>
          </div>
          <div className="grid grid-cols-14 gap-1 items-end h-[152px] pt-4 border-b border-slate-200 dark:border-slate-800">
            {dailyActivityData.map((day) => {
              const hPct = day.amount > 0 ? Math.max(8, Math.round((day.amount / maxDailyAmt) * 100)) : 3;
              const isToday = day.date === todayISO;
              return (
                <div
                  key={day.date}
                  className="h-full flex flex-col justify-end items-center gap-1"
                  title={`${formatDateDDMMYYYY(day.date)}: ${formatINR(day.amount, false, masked)}`}
                >
                  <div
                    className={`w-full rounded-t-sm transition-opacity ${
                      day.amount > 0
                        ? isToday
                          ? 'bg-indigo-600 dark:bg-indigo-400'
                          : 'bg-emerald-500 dark:bg-emerald-400'
                        : 'bg-slate-200 dark:bg-slate-800'
                    }`}
                    style={{ height: `${hPct}%` }}
                  />
                  <span
                    className={`text-[9px] font-mono tabular-nums ${
                      isToday
                        ? 'font-bold text-indigo-600 dark:text-indigo-400'
                        : 'text-slate-400'
                    }`}
                  >
                    {day.label}
                  </span>
                </div>
              );
            })}
          </div>
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>
              Active days: {dailyActivityData.filter((d) => d.amount > 0).length} / 14
            </span>
            <span className="font-mono tabular-nums">
              14d total:{' '}
              {formatINR(
                dailyActivityData.reduce((s, d) => s + d.amount, 0),
                false,
                masked
              )}
            </span>
          </div>
        </div>
      </div>

      {/* XP History + Pending Reduction Progress */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-6 nd-card p-5 space-y-3">
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">XP History</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Cumulative experience points earned from deposits &amp; completions
            </p>
          </div>
          {xpTrendPoints.length === 0 ? (
            <div className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">
              Complete a deposit or mission to start your XP curve.
            </div>
          ) : (
            <div className="space-y-3">
              <div className="h-[152px] flex items-end gap-1.5 pt-4 border-b border-slate-200 dark:border-slate-800">
                {xpTrendPoints.slice(-16).map((pt) => {
                  const maxXp = Math.max(1, ...xpTrendPoints.map((x) => x.primary));
                  const pct = Math.max(8, Math.round((pt.primary / maxXp) * 100));
                  return (
                    <div
                      key={pt.label}
                      className="flex-1 h-full flex flex-col justify-end items-center gap-1"
                      title={`${pt.label}: ${pt.primary} XP`}
                    >
                      <div
                        className="w-full max-w-[26px] rounded-t-md bg-indigo-500/85 dark:bg-indigo-400/85"
                        style={{ height: `${pct}%` }}
                      />
                      <span className="text-[9px] font-mono tabular-nums text-slate-400 truncate max-w-full">
                        {pt.label}
                      </span>
                    </div>
                  );
                })}
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center justify-between">
                <span>Latest cumulative XP</span>
                <span className="font-mono font-semibold tabular-nums text-indigo-600 dark:text-indigo-400">
                  {xpTrendPoints[xpTrendPoints.length - 1].primary.toLocaleString('en-IN')} XP
                </span>
              </div>
            </div>
          )}
        </div>

        <div className="lg:col-span-6 nd-card p-5 space-y-4">
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
              Goal Progress &amp; Pending Reduction
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Total target {formatINR(totalTargetAll, false, masked)} · Saved{' '}
              {formatINR(totalSavedNonCancelled, false, masked)} · Pending{' '}
              {formatINR(Math.max(0, totalTargetAll - totalSavedNonCancelled), false, masked)}
            </p>
          </div>
          <div className="space-y-3 max-h-56 overflow-y-auto pr-1">
            {challenges.map((c) => {
              const pct =
                c.targetAmount > 0
                  ? Math.min(100, (c.savedAmount / c.targetAmount) * 100)
                  : 0;
              const pending = Math.max(0, c.targetAmount - c.savedAmount);
              return (
                <div key={c.id} className="space-y-1">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-medium text-slate-800 dark:text-slate-200 truncate">
                      {c.title}
                    </span>
                    <span className="font-mono tabular-nums text-slate-600 dark:text-slate-400 shrink-0">
                      {pct.toFixed(0)}% · {formatINR(pending, false, masked)} left
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-200/80 dark:bg-slate-800 overflow-hidden">
                    <div
                      className={`h-full rounded-full ${
                        c.status === 'completed'
                          ? 'bg-emerald-500'
                          : c.status === 'cancelled'
                          ? 'bg-rose-400'
                          : c.status === 'paused'
                          ? 'bg-slate-400'
                          : 'bg-indigo-600 dark:bg-indigo-500'
                      }`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Game Performance Table */}
      <div className="nd-card p-5 space-y-3">
        <div>
          <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
            Game Performance
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Comparison of progress, pending amount, difficulty, and XP reward across every game
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                <th className="py-2 pr-3 font-medium">Game</th>
                <th className="py-2 px-3 font-medium">Status</th>
                <th className="py-2 px-3 font-medium">Difficulty</th>
                <th className="py-2 px-3 font-medium text-right">Saved</th>
                <th className="py-2 px-3 font-medium text-right">Target</th>
                <th className="py-2 px-3 font-medium text-right">Pending</th>
                <th className="py-2 px-3 font-medium text-right">Reward XP</th>
                <th className="py-2 pl-3 font-medium text-right">Done</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/70">
              {challenges.map((c) => {
                const pending = Math.max(0, c.targetAmount - c.savedAmount);
                const pct =
                  c.targetAmount > 0
                    ? Math.min(100, Math.round((c.savedAmount / c.targetAmount) * 100))
                    : 0;
                const diff = inferDifficulty(c);
                return (
                  <tr key={c.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                    <td className="py-2.5 pr-3 font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                      {c.title}
                    </td>
                    <td className="py-2.5 px-3 capitalize text-slate-600 dark:text-slate-300 whitespace-nowrap">
                      {c.status === 'grace' ? 'Grace Day' : c.status}
                    </td>
                    <td className="py-2.5 px-3 capitalize text-slate-600 dark:text-slate-300 whitespace-nowrap">
                      {diff}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                      {formatINR(c.savedAmount, false, masked)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                      {formatINR(c.targetAmount, false, masked)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-400">
                      {formatINR(pending, false, masked)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-indigo-600 dark:text-indigo-400">
                      {inferRewardXp(c).toLocaleString('en-IN')}
                    </td>
                    <td className="py-2.5 pl-3 text-right font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                      {pct}%
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
