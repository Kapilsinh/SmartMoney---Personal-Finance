import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  CalendarClock,
  Layers,
  Plus,
  RotateCcw,
  Sparkles,
  Trash2,
  TrendingUp,
  Zap,
} from 'lucide-react';
import type { FinancialGoal, SmartMoneyDatabase } from '../types/finance';
import { computeDashboardKPIs } from '../utils/financeMath';
import {
  createId,
  formatINR,
  formatINRCompact,
  getCurrentMonthKey,
} from '../utils/formatters';
import {
  compareGoalInvestmentPaths,
  computeBlendedReturnPct,
  computeFinancialIndependencePlan,
  computeQuickInsights,
  computeSensitivityImpact,
  formatDurationMonths,
  type GoalPathInputs,
  type LifeEventItem,
  type PathSimulationResult,
  type PostGoalPoint,
  type ProjectionYearPoint,
} from '../utils/goalPathMath';

interface GoalPathPlannerProps {
  db: SmartMoneyDatabase;
  masked: boolean;
  selectedGoalId: string | 'power_age' | 'custom';
  onSelectGoalId: (id: string | 'power_age' | 'custom') => void;
}

function monthsUntilDate(isoDate?: string): number | null {
  if (!isoDate) return null;
  const target = new Date(isoDate);
  if (Number.isNaN(target.getTime())) return null;
  const now = new Date();
  const diff =
    (target.getFullYear() - now.getFullYear()) * 12 +
    (target.getMonth() - now.getMonth());
  return Math.max(1, diff);
}

function StackedProjectionChart({
  series,
  masked,
  milestoneLabel,
}: {
  series: ProjectionYearPoint[];
  masked: boolean;
  milestoneLabel: string;
}) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  if (series.length < 2) {
    return (
      <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
        Adjust target corpus or monthly investment to visualize the compounding curve.
      </div>
    );
  }

  const width = 640;
  const height = 220;
  const padX = 36;
  const padTop = 26;
  const padBottom = 28;
  const maxVal = Math.max(1, ...series.map((p) => p.totalValue));

  const getX = (i: number) =>
    padX + (i / (series.length - 1)) * (width - padX * 2);
  const getY = (v: number) =>
    height - padBottom - (v / maxVal) * (height - padTop - padBottom);

  const totalPath = series
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${getX(i).toFixed(1)} ${getY(p.totalValue).toFixed(1)}`)
    .join(' ');
  const totalArea = `${totalPath} L ${getX(series.length - 1).toFixed(1)} ${(height - padBottom).toFixed(1)} L ${getX(0).toFixed(1)} ${(height - padBottom).toFixed(1)} Z`;

  const investedPath = series
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${getX(i).toFixed(1)} ${getY(p.invested).toFixed(1)}`)
    .join(' ');
  const investedArea = `${investedPath} L ${getX(series.length - 1).toFixed(1)} ${(height - padBottom).toFixed(1)} L ${getX(0).toFixed(1)} ${(height - padBottom).toFixed(1)} Z`;

  const active = hoverIdx !== null ? series[hoverIdx] : series[series.length - 1];
  const labelIndices = new Set<number>([0, series.length - 1]);
  if (series.length > 4) {
    labelIndices.add(Math.round((series.length - 1) * 0.25));
    labelIndices.add(Math.round((series.length - 1) * 0.5));
    labelIndices.add(Math.round((series.length - 1) * 0.75));
  }

  return (
    <div className="space-y-3">
      {/* Summary strip mirroring reference: Wealth / Principal / Returns */}
      <div className="grid grid-cols-3 gap-2.5">
        <div className="rounded-2xl bg-slate-50/90 dark:bg-slate-800/60 border border-black/5 dark:border-white/8 px-3 py-2.5">
          <div className="text-[11px] text-slate-500 dark:text-slate-400">
            Wealth at Age {active.age}
          </div>
          <div className="text-sm sm:text-base font-extrabold text-[#111318] dark:text-white tabular-nums mt-0.5">
            {formatINRCompact(active.totalValue, masked)}
          </div>
        </div>
        <div className="rounded-2xl bg-sky-50/90 dark:bg-sky-950/30 border border-sky-200/60 dark:border-sky-800/40 px-3 py-2.5">
          <div className="text-[11px] text-sky-700 dark:text-sky-300">Invested</div>
          <div className="text-sm sm:text-base font-extrabold text-sky-800 dark:text-sky-200 tabular-nums mt-0.5">
            {formatINRCompact(active.invested, masked)}
          </div>
        </div>
        <div className="rounded-2xl bg-indigo-50/90 dark:bg-indigo-950/30 border border-indigo-200/60 dark:border-indigo-800/40 px-3 py-2.5">
          <div className="text-[11px] text-indigo-700 dark:text-indigo-300">Returns</div>
          <div className="text-sm sm:text-base font-extrabold text-indigo-800 dark:text-indigo-200 tabular-nums mt-0.5">
            {formatINRCompact(active.returns, masked)}
          </div>
        </div>
      </div>

      <div className="relative">
        <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-56 overflow-visible">
          {/* Horizontal faint grid lines */}
          {[0.25, 0.5, 0.75, 1].map((frac) => {
            const y = height - padBottom - frac * (height - padTop - padBottom);
            return (
              <line
                key={frac}
                x1={padX}
                y1={y}
                x2={width - padX}
                y2={y}
                stroke="currentColor"
                strokeDasharray="3 4"
                className="text-slate-200 dark:text-slate-800"
              />
            );
          })}

          {/* Total Wealth (returns area) */}
          <path d={totalArea} fill="#3b5bfd" fillOpacity="0.24" />
          <path
            d={totalPath}
            fill="none"
            stroke="#2563eb"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {/* Invested principal stacked base */}
          <path d={investedArea} fill="#0ea5e9" fillOpacity="0.52" />
          <path d={investedPath} fill="none" stroke="#0284c7" strokeWidth="1.75" />

          {series.map((p, i) => {
            const cx = getX(i);
            const cy = getY(p.totalValue);
            const showLabel = labelIndices.has(i);
            const isHovered = hoverIdx === i;
            return (
              <g key={`${p.month}-${i}`}>
                {/* Invisible hover strip */}
                <rect
                  x={cx - (width / series.length) * 0.5}
                  y={padTop}
                  width={Math.max(12, width / series.length)}
                  height={height - padTop - padBottom}
                  fill="transparent"
                  className="cursor-pointer"
                  onMouseEnter={() => setHoverIdx(i)}
                  onMouseLeave={() => setHoverIdx(null)}
                />
                {(showLabel || isHovered) && (
                  <>
                    <circle
                      cx={cx}
                      cy={cy}
                      r={isHovered ? 5.5 : 3.5}
                      fill={isHovered ? '#111318' : '#2563eb'}
                      stroke="#ffffff"
                      strokeWidth="1.75"
                    />
                    <text
                      x={cx}
                      y={cy - 10}
                      textAnchor={
                        i === 0
                          ? 'start'
                          : i === series.length - 1
                            ? 'end'
                            : 'middle'
                      }
                      className="fill-slate-800 dark:fill-slate-200 text-[10px] font-bold"
                    >
                      {formatINRCompact(p.totalValue, masked)}
                    </text>
                    <text
                      x={cx}
                      y={height - 8}
                      textAnchor={
                        i === 0
                          ? 'start'
                          : i === series.length - 1
                            ? 'end'
                            : 'middle'
                      }
                      className="fill-slate-500 dark:fill-slate-400 text-[10px]"
                    >
                      {i === 0
                        ? 'Today'
                        : i === series.length - 1
                          ? milestoneLabel
                          : `Age ${Math.round(p.age)}`}
                    </text>
                  </>
                )}
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}

function PostGoalDrawdownChart({
  series,
  peakWealth,
  peakAge,
  endWealth,
  sustainedUntilAge,
  depleted,
  masked,
}: {
  series: PostGoalPoint[];
  peakWealth: number;
  peakAge: number;
  endWealth: number;
  sustainedUntilAge: number;
  depleted: boolean;
  masked: boolean;
}) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  if (series.length < 2) return null;

  const width = 640;
  const height = 220;
  const padX = 36;
  const padTop = 26;
  const padBottom = 28;
  const maxVal = Math.max(1, ...series.map((p) => p.corpus));

  const getX = (i: number) =>
    padX + (i / (series.length - 1)) * (width - padX * 2);
  const getY = (v: number) =>
    height - padBottom - (v / maxVal) * (height - padTop - padBottom);

  const linePath = series
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${getX(i).toFixed(1)} ${getY(p.corpus).toFixed(1)}`)
    .join(' ');
  const areaPath = `${linePath} L ${getX(series.length - 1).toFixed(1)} ${(height - padBottom).toFixed(1)} L ${getX(0).toFixed(1)} ${(height - padBottom).toFixed(1)} Z`;

  const labelIndices = new Set<number>([0, series.length - 1]);
  if (series.length > 4) {
    labelIndices.add(Math.round((series.length - 1) * 0.25));
    labelIndices.add(Math.round((series.length - 1) * 0.5));
    labelIndices.add(Math.round((series.length - 1) * 0.75));
  }

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-3 gap-2.5">
        <div className="rounded-2xl bg-slate-50/90 dark:bg-slate-800/60 border border-black/5 dark:border-white/8 px-3 py-2.5">
          <div className="text-[11px] text-slate-500 dark:text-slate-400">
            Peak Wealth (Age {peakAge})
          </div>
          <div className="text-sm sm:text-base font-extrabold text-[#111318] dark:text-white tabular-nums mt-0.5">
            {formatINRCompact(peakWealth, masked)}
          </div>
        </div>
        <div className="rounded-2xl bg-emerald-50/80 dark:bg-emerald-950/30 border border-emerald-200/60 dark:border-emerald-800/40 px-3 py-2.5">
          <div className="text-[11px] text-emerald-700 dark:text-emerald-300">
            Sustains Until
          </div>
          <div className="text-sm sm:text-base font-extrabold text-emerald-800 dark:text-emerald-200 tabular-nums mt-0.5">
            Age {sustainedUntilAge}
          </div>
        </div>
        <div
          className={`rounded-2xl border px-3 py-2.5 ${
            depleted
              ? 'bg-rose-50/80 dark:bg-rose-950/30 border-rose-200/60 dark:border-rose-800/40'
              : 'bg-sky-50/90 dark:bg-sky-950/30 border-sky-200/60 dark:border-sky-800/40'
          }`}
        >
          <div className="text-[11px] text-slate-600 dark:text-slate-300">
            Estate at Horizon
          </div>
          <div className="text-sm sm:text-base font-extrabold text-[#111318] dark:text-white tabular-nums mt-0.5">
            {formatINRCompact(endWealth, masked)}
          </div>
        </div>
      </div>

      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-56 overflow-visible">
        <path d={areaPath} fill={depleted ? '#f43f5e' : '#3b5bfd'} fillOpacity="0.22" />
        <path
          d={linePath}
          fill="none"
          stroke={depleted ? '#e11d48' : '#2563eb'}
          strokeWidth="2.5"
          strokeLinecap="round"
        />

        {series.map((p, i) => {
          const cx = getX(i);
          const cy = getY(p.corpus);
          const showLabel = labelIndices.has(i) || hoverIdx === i;
          return (
            <g key={`${p.age}-${i}`}>
              <rect
                x={cx - (width / series.length) * 0.5}
                y={padTop}
                width={Math.max(10, width / series.length)}
                height={height - padTop - padBottom}
                fill="transparent"
                className="cursor-pointer"
                onMouseEnter={() => setHoverIdx(i)}
                onMouseLeave={() => setHoverIdx(null)}
              />
              {showLabel && (
                <>
                  <circle
                    cx={cx}
                    cy={cy}
                    r={hoverIdx === i ? 5.5 : 3.5}
                    fill={hoverIdx === i ? '#111318' : depleted ? '#e11d48' : '#2563eb'}
                    stroke="#ffffff"
                    strokeWidth="1.75"
                  />
                  <text
                    x={cx}
                    y={Math.max(14, cy - 10)}
                    textAnchor={
                      i === 0 ? 'start' : i === series.length - 1 ? 'end' : 'middle'
                    }
                    className="fill-slate-800 dark:fill-slate-200 text-[10px] font-bold"
                  >
                    {formatINRCompact(p.corpus, masked)}
                  </text>
                  <text
                    x={cx}
                    y={height - 8}
                    textAnchor={
                      i === 0 ? 'start' : i === series.length - 1 ? 'end' : 'middle'
                    }
                    className="fill-slate-500 dark:fill-slate-400 text-[10px]"
                  >
                    Age {p.age}
                  </text>
                </>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

export function GoalPathPlanner({
  db,
  masked,
  selectedGoalId,
  onSelectGoalId,
}: GoalPathPlannerProps) {
  const kpis = useMemo(
    () => computeDashboardKPIs(db, getCurrentMonthKey()),
    [db]
  );

  const selectedGoal: FinancialGoal | undefined = useMemo(
    () => db.financialGoals.find((g) => g.id === selectedGoalId),
    [db.financialGoals, selectedGoalId]
  );

  const buildLiveDefaults = (goal?: FinancialGoal): GoalPathInputs => {
    const mfVal = kpis.mutualFundValue;
    const stockVal = kpis.stockEtfValue;
    const cryptoVal = kpis.cryptoValue;
    const hasGoalBalance = goal && goal.currentAmount > 0;
    const totalHoldings = mfVal + stockVal + cryptoVal;

    // When inspecting a specific goal, default starting balance to goal.currentAmount
    // proportioned across asset classes (or MF if empty); in Power Age mode use full portfolio.
    const existingMf =
      selectedGoalId === 'power_age'
        ? mfVal
        : hasGoalBalance
          ? totalHoldings > 0
            ? Math.round((goal.currentAmount * mfVal) / totalHoldings)
            : goal.currentAmount
          : mfVal;
    const existingStocks =
      selectedGoalId === 'power_age'
        ? stockVal
        : hasGoalBalance && totalHoldings > 0
          ? Math.round((goal.currentAmount * stockVal) / totalHoldings)
          : stockVal;
    const existingCrypto =
      selectedGoalId === 'power_age'
        ? cryptoVal
        : hasGoalBalance && totalHoldings > 0
          ? Math.round((goal.currentAmount * cryptoVal) / totalHoldings)
          : cryptoVal;

    const liveSip = Math.max(0, kpis.monthlySipCommitment);
    const goalMonthly = goal?.monthlyContribution || 0;
    const defaultMonthlyMf =
      selectedGoalId === 'power_age'
        ? liveSip > 0
          ? liveSip
          : 25000
        : goalMonthly > 0
          ? goalMonthly
          : liveSip > 0
            ? liveSip
            : 15000;

    return {
      currentAge: 32,
      horizonAge: 90,
      targetCorpus: goal ? goal.targetAmount : 15000000,
      targetMonths: goal ? monthsUntilDate(goal.targetDate) : null,
      existingMf: Math.max(0, Math.round(existingMf)),
      existingStocks: Math.max(0, Math.round(existingStocks)),
      existingCrypto: Math.max(0, Math.round(existingCrypto)),
      monthlyMfSip: Math.max(0, Math.round(defaultMonthlyMf)),
      monthlyStocks: Math.max(
        0,
        Math.round(selectedGoalId === 'power_age' && kpis.stockEtfValue > 0 ? 10000 : 0)
      ),
      monthlyCrypto: Math.max(
        0,
        Math.round(selectedGoalId === 'power_age' && kpis.cryptoValue > 0 ? 4000 : 0)
      ),
      mfReturnPct: 12,
      stocksReturnPct: 14,
      cryptoReturnPct: 18,
      annualStepUpPct: 10,
      inflationPct: 6,
      fixedMonthlyExpense: Math.max(
        15000,
        Math.round(Math.max(0, kpis.monthlyExpenses - kpis.monthlyEmisPaid) || 30000)
      ),
      monthlyEmi: Math.max(0, Math.round(kpis.monthlyEmiCommitment)),
      lifeEvents: [],
    };
  };

  const [inputs, setInputs] = useState<GoalPathInputs>(() =>
    buildLiveDefaults(selectedGoal)
  );
  const [chartPhase, setChartPhase] = useState<'till' | 'after'>('till');
  const [impactMode, setImpactMode] = useState<'wealth' | 'time'>('wealth');
  const [newEventLabel, setNewEventLabel] = useState('');
  const [newEventYears, setNewEventYears] = useState('5');
  const [newEventAmount, setNewEventAmount] = useState('-500000');

  // Re-sync target corpus / existing balance cleanly when switching goals or mode
  useEffect(() => {
    setInputs((prev) => {
      if (selectedGoalId === 'power_age') {
        const defaults = buildLiveDefaults(undefined);
        return {
          ...defaults,
          currentAge: prev.currentAge,
          horizonAge: prev.horizonAge,
          mfReturnPct: prev.mfReturnPct,
          stocksReturnPct: prev.stocksReturnPct,
          cryptoReturnPct: prev.cryptoReturnPct,
          annualStepUpPct: prev.annualStepUpPct,
          inflationPct: prev.inflationPct,
          lifeEvents: prev.lifeEvents,
        };
      }
      if (selectedGoal) {
        const defaults = buildLiveDefaults(selectedGoal);
        return {
          ...prev,
          targetCorpus: selectedGoal.targetAmount,
          targetMonths: monthsUntilDate(selectedGoal.targetDate),
          existingMf: defaults.existingMf,
          existingStocks: defaults.existingStocks,
          existingCrypto: defaults.existingCrypto,
          monthlyMfSip:
            selectedGoal.monthlyContribution > 0
              ? selectedGoal.monthlyContribution
              : prev.monthlyMfSip,
        };
      }
      return prev;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedGoalId]);

  const updateField = <K extends keyof GoalPathInputs>(
    key: K,
    value: GoalPathInputs[K]
  ) => {
    setInputs((prev) => ({ ...prev, [key]: value }));
  };

  const blendedReturnPct = useMemo(
    () => computeBlendedReturnPct(inputs),
    [inputs]
  );

  const fiPlan = useMemo(
    () => computeFinancialIndependencePlan(inputs),
    [inputs]
  );

  const effectiveInputs: GoalPathInputs = useMemo(() => {
    if (selectedGoalId === 'power_age') {
      return {
        ...inputs,
        targetCorpus: fiPlan.requiredCorpusAtPowerAge,
        targetMonths: fiPlan.monthsToPowerAge,
      };
    }
    return inputs;
  }, [inputs, selectedGoalId, fiPlan]);

  const paths: PathSimulationResult[] = useMemo(
    () => compareGoalInvestmentPaths(effectiveInputs),
    [effectiveInputs]
  );

  const blendedPath = paths[0];
  const totalExisting =
    inputs.existingMf + inputs.existingStocks + inputs.existingCrypto;
  const totalMonthly =
    inputs.monthlyMfSip + inputs.monthlyStocks + inputs.monthlyCrypto;

  const evalMonths = useMemo(() => {
    if (selectedGoalId === 'power_age') return fiPlan.monthsToPowerAge;
    if (blendedPath.monthsToTarget && blendedPath.monthsToTarget > 0) {
      return blendedPath.monthsToTarget;
    }
    if (effectiveInputs.targetMonths && effectiveInputs.targetMonths > 0) {
      return effectiveInputs.targetMonths;
    }
    return 120;
  }, [selectedGoalId, fiPlan.monthsToPowerAge, blendedPath.monthsToTarget, effectiveInputs.targetMonths]);

  const sensitivity = useMemo(
    () => computeSensitivityImpact(effectiveInputs, blendedReturnPct, evalMonths),
    [effectiveInputs, blendedReturnPct, evalMonths]
  );

  const insights = useMemo(
    () =>
      computeQuickInsights(
        effectiveInputs,
        blendedReturnPct,
        selectedGoalId === 'power_age'
          ? fiPlan.monthsToPowerAge
          : blendedPath.monthsToTarget,
        evalMonths
      ),
    [effectiveInputs, blendedReturnPct, selectedGoalId, fiPlan.monthsToPowerAge, blendedPath.monthsToTarget, evalMonths]
  );

  const handleAddLifeEvent = (e: React.FormEvent) => {
    e.preventDefault();
    const yr = Math.max(1, Math.min(55, Number(newEventYears) || 1));
    const amt = Number(newEventAmount);
    if (!newEventLabel.trim() || !Number.isFinite(amt) || amt === 0) return;
    const item: LifeEventItem = {
      id: createId('ev'),
      label: newEventLabel.trim(),
      inYears: yr,
      amount: amt,
    };
    updateField('lifeEvents', [...inputs.lifeEvents, item]);
    setNewEventLabel('');
  };

  const maxWealthBar = Math.max(
    1,
    ...sensitivity.wealthBars.map((b) => b.projectedWealth)
  );
  const maxTimeBar = Math.max(
    1,
    ...sensitivity.timeBars.map((b) => b.monthsToTarget || 0)
  );

  const activeSeriesTillTarget =
    selectedGoalId === 'power_age'
      ? fiPlan.accumulationSeries
      : blendedPath.yearlySeries;

  const isOnTrack =
    selectedGoalId !== 'power_age' &&
    effectiveInputs.targetMonths &&
    blendedPath.monthsToTarget !== null
      ? blendedPath.monthsToTarget <= effectiveInputs.targetMonths
      : null;

  return (
    <div id="goal-path-planner" className="space-y-5 pt-2">
      {/* Mode & Goal Selector Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <h3 className="text-lg font-extrabold text-[#111318] dark:text-white flex items-center gap-2">
            <Zap className="w-5 h-5 text-sky-600 dark:text-[#fae46e]" />
            Goal Achievement Path &amp; Time Simulator
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Compare Mutual Fund SIP, Stocks/ETF, and Crypto compounding timelines with annual step-ups and inflation check
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Choose goal or Power Age mode"
            value={selectedGoalId}
            onChange={(e) => onSelectGoalId(e.target.value)}
            className="px-3.5 py-2 rounded-full bg-white/90 dark:bg-slate-800/90 border border-black/10 dark:border-white/10 text-xs font-semibold text-slate-900 dark:text-slate-100 shadow-xs"
          >
            <option value="power_age">Financial Freedom (Power Age)</option>
            {db.financialGoals.map((g) => (
              <option key={g.id} value={g.id}>
                Goal: {g.name} ({formatINRCompact(g.targetAmount, masked)})
              </option>
            ))}
            <option value="custom">Custom Target Corpus</option>
          </select>

          <button
            type="button"
            onClick={() => setInputs(buildLiveDefaults(selectedGoal))}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-full bg-white/85 dark:bg-slate-800/85 border border-black/10 dark:border-white/10 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Sync Live Data
          </button>
        </div>
      </div>

      {/* Iridescent Hero Summary Card */}
      <section className="sky-hero-card p-6 sm:p-7">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-2.5 min-w-0">
            <div className="text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-300">
              {selectedGoalId === 'power_age'
                ? 'Projected Financial Freedom (Power Age)'
                : selectedGoal
                  ? `Path to ${selectedGoal.name}`
                  : 'Custom Target Path'}
            </div>

            <div className="flex flex-wrap items-baseline gap-3 font-display tabular-nums">
              <span className="text-4xl sm:text-5xl font-extrabold tracking-tight text-[#111318] dark:text-white">
                {selectedGoalId === 'power_age'
                  ? `Age ${fiPlan.powerAge}`
                  : formatDurationMonths(blendedPath.monthsToTarget)}
              </span>
              <span className="text-base sm:text-lg font-bold text-sky-700 dark:text-sky-300">
                {formatINRCompact(effectiveInputs.targetCorpus, masked)}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600 dark:text-slate-300 tabular-nums">
              <span>
                Starting{' '}
                <strong className="text-slate-900 dark:text-white">
                  {formatINRCompact(totalExisting, masked)}
                </strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                Monthly{' '}
                <strong className="text-slate-900 dark:text-white">
                  {formatINR(totalMonthly, false, masked)}/mo
                </strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                Blended{' '}
                <strong className="text-emerald-700 dark:text-emerald-400">
                  {blendedReturnPct}% p.a.
                </strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                Step-Up{' '}
                <strong className="text-slate-900 dark:text-white">
                  {inputs.annualStepUpPct}%/yr
                </strong>
              </span>
            </div>
          </div>

          <div className="flex flex-col sm:items-end gap-2 shrink-0">
            {selectedGoalId === 'power_age' ? (
              <div className="rounded-2xl bg-white/85 dark:bg-slate-900/75 border border-white dark:border-white/10 px-4 py-3 text-left sm:text-right">
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  Sustains Inflation-Adjusted Living
                </div>
                <div className="text-sm font-bold text-[#111318] dark:text-white tabular-nums mt-0.5">
                  Age {fiPlan.powerAge} → Age {fiPlan.postGoal.sustainedUntilAge}
                </div>
              </div>
            ) : (
              <div className="rounded-2xl bg-white/85 dark:bg-slate-900/75 border border-white dark:border-white/10 px-4 py-3 text-left sm:text-right">
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  {effectiveInputs.targetMonths
                    ? `Target Due (${formatDurationMonths(effectiveInputs.targetMonths)})`
                    : 'Completion Age'}
                </div>
                <div
                  className={`text-sm font-bold tabular-nums mt-0.5 ${
                    isOnTrack === null
                      ? 'text-[#111318] dark:text-white'
                      : isOnTrack
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-amber-700 dark:text-amber-400'
                  }`}
                >
                  {isOnTrack === null
                    ? blendedPath.projectedAge !== null
                      ? `Age ${blendedPath.projectedAge}`
                      : 'Increase SIP or horizon'
                    : isOnTrack
                      ? 'On Track!'
                      : `Need ${formatINR(blendedPath.requiredMonthlyForTargetDate || 0, false, masked)}/mo`}
                </div>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Quick One-Click "Try it" Insights */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {insights.map((ins) => (
          <div
            key={ins.id}
            className="nd-card px-4 py-3.5 flex items-center justify-between gap-3"
          >
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-[11px] font-bold text-sky-700 dark:text-sky-400">
                <Sparkles className="w-3.5 h-3.5 shrink-0" />
                {ins.title}
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5 truncate">
                {ins.detail}
                {ins.wealthDelta > 0 && (
                  <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                    {' '}
                    (+{formatINRCompact(ins.wealthDelta, masked)})
                  </span>
                )}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setInputs((prev) => ({ ...prev, ...ins.applyPatch }))}
              className="px-3 py-1.5 rounded-full bg-[#111318] hover:bg-slate-800 dark:bg-[#fae46e] dark:hover:bg-amber-300 text-white dark:text-[#111318] text-[11px] font-semibold whitespace-nowrap shrink-0 transition-colors"
            >
              Try it
            </button>
          </div>
        ))}
      </div>

      {/* 4-Path Strategy Comparison: Blended vs MF SIP vs Stocks/ETF vs Crypto */}
      <section className="nd-card p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h4 className="text-sm font-bold text-[#111318] dark:text-white flex items-center gap-2">
              <Layers className="w-4 h-4 text-sky-600 dark:text-sky-400" />
              Path Comparison by Investment Class
            </h4>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Same starting corpus ({formatINRCompact(totalExisting, masked)}) &amp; monthly investment ({formatINR(totalMonthly, false, masked)}/mo) across asset strategies
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {paths.map((p) => (
            <div
              key={p.key}
              className={`rounded-2xl p-4 border transition-colors ${
                p.key === 'blended'
                  ? 'bg-slate-900 dark:bg-slate-800 text-white border-slate-900 dark:border-white/20'
                  : 'bg-slate-50/90 dark:bg-slate-800/50 text-slate-900 dark:text-slate-100 border-black/5 dark:border-white/8'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold">{p.label}</span>
                <span
                  className={`text-[10px] font-semibold px-2 py-0.5 rounded-full whitespace-nowrap shrink-0 ${
                    p.key === 'blended'
                      ? 'bg-white/15 text-white'
                      : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-black/5 dark:border-white/10'
                  }`}
                >
                  {p.annualReturnPct}% p.a.
                </span>
              </div>

              <div className="mt-3 text-2xl font-extrabold tabular-nums">
                {formatDurationMonths(p.monthsToTarget)}
              </div>

              <div
                className={`text-[11px] mt-1 tabular-nums ${
                  p.key === 'blended'
                    ? 'text-slate-300'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                {p.projectedAge !== null ? `Completion Age ${p.projectedAge}` : 'Exceeds horizon'} · Risk: {p.riskLabel}
              </div>

              <div
                className={`mt-3 pt-3 border-t text-[11px] space-y-1 tabular-nums ${
                  p.key === 'blended'
                    ? 'border-white/15 text-slate-200'
                    : 'border-slate-200/80 dark:border-slate-700/60 text-slate-600 dark:text-slate-300'
                }`}
              >
                <div className="flex justify-between">
                  <span>Invested</span>
                  <strong>{formatINRCompact(p.investedAtTarget, masked)}</strong>
                </div>
                <div className="flex justify-between">
                  <span>Returns</span>
                  <strong>{formatINRCompact(p.returnsAtTarget, masked)}</strong>
                </div>
                {p.requiredMonthlyForTargetDate !== null && (
                  <div className="flex justify-between">
                    <span>Req. / mo</span>
                    <strong>{formatINRCompact(p.requiredMonthlyForTargetDate, masked)}</strong>
                  </div>
                )}
                {p.key === 'crypto' && (
                  <div className="pt-1 text-[10px] text-amber-600 dark:text-amber-400">
                    Range: {formatDurationMonths(p.upsideMonths ?? null)} (bull) to{' '}
                    {formatDurationMonths(p.conservativeMonths ?? null)} (bear)
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Wealth Projection + Sensitivity Bars Side-by-Side */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <section className="lg:col-span-7 nd-card p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h4 className="text-sm font-bold text-[#111318] dark:text-white flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                Wealth Projection
              </h4>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {chartPhase === 'till'
                  ? 'Accumulation curve: Invested Principal vs Compounded Returns'
                  : `Post-target drawdown covering inflation-adjusted living (${inputs.inflationPct}%/yr)`}
              </p>
            </div>

            <div className="flex items-center gap-1 p-1 rounded-full bg-slate-100/90 dark:bg-slate-800/70">
              <button
                type="button"
                onClick={() => setChartPhase('till')}
                className={`px-3 py-1 rounded-full text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  chartPhase === 'till'
                    ? 'bg-[#111318] text-white dark:bg-slate-100 dark:text-[#111318]'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                Till Target
              </button>
              <button
                type="button"
                onClick={() => setChartPhase('after')}
                className={`px-3 py-1 rounded-full text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  chartPhase === 'after'
                    ? 'bg-[#111318] text-white dark:bg-slate-100 dark:text-[#111318]'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                After Target
              </button>
            </div>
          </div>

          {chartPhase === 'till' ? (
            <StackedProjectionChart
              series={activeSeriesTillTarget}
              masked={masked}
              milestoneLabel={
                selectedGoalId === 'power_age'
                  ? `Age ${fiPlan.powerAge}`
                  : blendedPath.projectedAge !== null
                    ? `Age ${Math.round(blendedPath.projectedAge)}`
                    : 'Target'
              }
            />
          ) : (
            <PostGoalDrawdownChart
              series={fiPlan.postGoal.series}
              peakWealth={fiPlan.postGoal.peakWealth}
              peakAge={fiPlan.postGoal.peakAge}
              endWealth={fiPlan.postGoal.endWealth}
              sustainedUntilAge={fiPlan.postGoal.sustainedUntilAge}
              depleted={fiPlan.postGoal.depleted}
              masked={masked}
            />
          )}
        </section>

        {/* Impact of Key Factors (4-bar sensitivity chart matching reference) */}
        <section className="lg:col-span-5 nd-card p-5 sm:p-6 flex flex-col justify-between space-y-4">
          <div className="space-y-1">
            <h4 className="text-sm font-bold text-[#111318] dark:text-white flex items-center gap-2">
              <CalendarClock className="w-4 h-4 text-sky-600 dark:text-sky-400" />
              Impact of Key Factors
            </h4>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {impactMode === 'wealth'
                ? 'How changing monthly investment impacts wealth at target horizon'
                : 'How changing monthly investment accelerates your goal age'}
            </p>
          </div>

          <div className="grid grid-cols-4 gap-3 items-end h-52 pt-4 px-1">
            {(impactMode === 'wealth'
              ? sensitivity.wealthBars
              : sensitivity.timeBars
            ).map((bar) => {
              const heightPct =
                impactMode === 'wealth'
                  ? Math.max(22, Math.round((bar.projectedWealth / maxWealthBar) * 100))
                  : bar.monthsToTarget !== null
                    ? Math.max(22, Math.round((bar.monthsToTarget / maxTimeBar) * 100))
                    : 20;

              return (
                <div
                  key={bar.label}
                  className="h-full flex flex-col justify-end items-center gap-1.5"
                >
                  <div className="w-full flex-1 flex items-end justify-center">
                    <div
                      className={`w-full rounded-t-2xl rounded-b-lg flex flex-col justify-between items-center py-2.5 px-1 text-center transition-all duration-300 ${
                        bar.isCurrent
                          ? 'bg-[#2563eb] text-white shadow-sm'
                          : 'bg-sky-500/85 dark:bg-sky-500/75 text-white'
                      }`}
                      style={{ height: `${heightPct}%` }}
                    >
                      <span className="text-[11px] sm:text-xs font-extrabold tabular-nums leading-tight">
                        {impactMode === 'wealth'
                          ? formatINRCompact(bar.projectedWealth, masked)
                          : bar.projectedAge !== null
                            ? `Age ${bar.projectedAge}`
                            : 'N/A'}
                      </span>
                      <span className="text-[10px] font-semibold opacity-95 tabular-nums">
                        {formatINRCompact(bar.monthlyAmount, masked)}
                      </span>
                    </div>
                  </div>
                  <span
                    className={`text-[10px] font-semibold ${
                      bar.isCurrent
                        ? 'text-[#111318] dark:text-white'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {bar.label}
                  </span>
                </div>
              );
            })}
          </div>

          <div className="flex items-center justify-center gap-1 p-1 rounded-full bg-slate-100/90 dark:bg-slate-800/70">
            <button
              type="button"
              onClick={() => setImpactMode('wealth')}
              className={`flex-1 px-3 py-1.5 rounded-full text-[11px] font-semibold transition-colors whitespace-nowrap ${
                impactMode === 'wealth'
                  ? 'bg-[#111318] text-white dark:bg-slate-100 dark:text-[#111318]'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              Impact on Wealth
            </button>
            <button
              type="button"
              onClick={() => setImpactMode('time')}
              className={`flex-1 px-3 py-1.5 rounded-full text-[11px] font-semibold transition-colors whitespace-nowrap ${
                impactMode === 'time'
                  ? 'bg-[#111318] text-white dark:bg-slate-100 dark:text-[#111318]'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              Impact on Age
            </button>
          </div>
        </section>
      </div>

      {/* Editable Key Factors & Life Events */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <section className="lg:col-span-8 nd-card p-5 sm:p-6 space-y-4">
          <h4 className="text-sm font-bold text-[#111318] dark:text-white">
            Calculation Assumptions &amp; Allocation Inputs
          </h4>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 text-xs">
            {selectedGoalId !== 'power_age' && (
              <div>
                <label className="text-slate-500 dark:text-slate-400 block mb-1">
                  Target Corpus (₹)
                </label>
                <input
                  type="number"
                  min={1000}
                  value={inputs.targetCorpus}
                  onChange={(e) =>
                    updateField('targetCorpus', Math.max(0, Number(e.target.value) || 0))
                  }
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono tabular-nums"
                />
              </div>
            )}

            <div>
              <label className="text-slate-500 dark:text-slate-400 block mb-1">
                Current Age
              </label>
              <input
                type="number"
                min={18}
                max={75}
                value={inputs.currentAge}
                onChange={(e) =>
                  updateField('currentAge', Math.max(18, Math.min(75, Number(e.target.value) || 32)))
                }
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono tabular-nums"
              />
            </div>

            <div>
              <label className="text-slate-500 dark:text-slate-400 block mb-1">
                Horizon Age
              </label>
              <input
                type="number"
                min={inputs.currentAge + 5}
                max={105}
                value={inputs.horizonAge}
                onChange={(e) =>
                  updateField(
                    'horizonAge',
                    Math.max(inputs.currentAge + 5, Math.min(105, Number(e.target.value) || 90))
                  )
                }
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono tabular-nums"
              />
            </div>

            <div>
              <label className="text-slate-500 dark:text-slate-400 block mb-1">
                Annual Step-Up (%)
              </label>
              <input
                type="number"
                min={0}
                max={30}
                step={1}
                value={inputs.annualStepUpPct}
                onChange={(e) =>
                  updateField('annualStepUpPct', Math.max(0, Math.min(30, Number(e.target.value) || 0)))
                }
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono tabular-nums"
              />
            </div>

            <div>
              <label className="text-slate-500 dark:text-slate-400 block mb-1">
                Existing MF (₹)
              </label>
              <input
                type="number"
                min={0}
                value={inputs.existingMf}
                onChange={(e) =>
                  updateField('existingMf', Math.max(0, Number(e.target.value) || 0))
                }
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono tabular-nums"
              />
            </div>

            <div>
              <label className="text-slate-500 dark:text-slate-400 block mb-1">
                Monthly MF SIP (₹)
              </label>
              <input
                type="number"
                min={0}
                value={inputs.monthlyMfSip}
                onChange={(e) =>
                  updateField('monthlyMfSip', Math.max(0, Number(e.target.value) || 0))
                }
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono tabular-nums"
              />
            </div>

            <div>
              <label className="text-slate-500 dark:text-slate-400 block mb-1">
                MF Return (% p.a.)
              </label>
              <input
                type="number"
                min={0}
                max={30}
                step={0.5}
                value={inputs.mfReturnPct}
                onChange={(e) =>
                  updateField('mfReturnPct', Math.max(0, Math.min(30, Number(e.target.value) || 0)))
                }
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono tabular-nums"
              />
            </div>

            <div>
              <label className="text-slate-500 dark:text-slate-400 block mb-1">
                Inflation (% p.a.)
              </label>
              <input
                type="number"
                min={0}
                max={15}
                step={0.5}
                value={inputs.inflationPct}
                onChange={(e) =>
                  updateField('inflationPct', Math.max(0, Math.min(15, Number(e.target.value) || 0)))
                }
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono tabular-nums"
              />
            </div>

            <div>
              <label className="text-slate-500 dark:text-slate-400 block mb-1">
                Existing Stocks/ETF (₹)
              </label>
              <input
                type="number"
                min={0}
                value={inputs.existingStocks}
                onChange={(e) =>
                  updateField('existingStocks', Math.max(0, Number(e.target.value) || 0))
                }
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono tabular-nums"
              />
            </div>

            <div>
              <label className="text-slate-500 dark:text-slate-400 block mb-1">
                Monthly Stocks/ETF (₹)
              </label>
              <input
                type="number"
                min={0}
                value={inputs.monthlyStocks}
                onChange={(e) =>
                  updateField('monthlyStocks', Math.max(0, Number(e.target.value) || 0))
                }
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono tabular-nums"
              />
            </div>

            <div>
              <label className="text-slate-500 dark:text-slate-400 block mb-1">
                Stocks Return (% p.a.)
              </label>
              <input
                type="number"
                min={0}
                max={35}
                step={0.5}
                value={inputs.stocksReturnPct}
                onChange={(e) =>
                  updateField('stocksReturnPct', Math.max(0, Math.min(35, Number(e.target.value) || 0)))
                }
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono tabular-nums"
              />
            </div>

            <div>
              <label className="text-slate-500 dark:text-slate-400 block mb-1">
                Fixed Expenses (₹/mo)
              </label>
              <input
                type="number"
                min={0}
                value={inputs.fixedMonthlyExpense}
                onChange={(e) =>
                  updateField('fixedMonthlyExpense', Math.max(0, Number(e.target.value) || 0))
                }
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono tabular-nums"
              />
            </div>

            <div>
              <label className="text-slate-500 dark:text-slate-400 block mb-1">
                Existing Crypto (₹)
              </label>
              <input
                type="number"
                min={0}
                value={inputs.existingCrypto}
                onChange={(e) =>
                  updateField('existingCrypto', Math.max(0, Number(e.target.value) || 0))
                }
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono tabular-nums"
              />
            </div>

            <div>
              <label className="text-slate-500 dark:text-slate-400 block mb-1">
                Monthly Crypto (₹)
              </label>
              <input
                type="number"
                min={0}
                value={inputs.monthlyCrypto}
                onChange={(e) =>
                  updateField('monthlyCrypto', Math.max(0, Number(e.target.value) || 0))
                }
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono tabular-nums"
              />
            </div>

            <div>
              <label className="text-slate-500 dark:text-slate-400 block mb-1">
                Crypto Return (% p.a.)
              </label>
              <input
                type="number"
                min={0}
                max={60}
                step={0.5}
                value={inputs.cryptoReturnPct}
                onChange={(e) =>
                  updateField('cryptoReturnPct', Math.max(0, Math.min(60, Number(e.target.value) || 0)))
                }
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono tabular-nums"
              />
            </div>

            <div>
              <label className="text-slate-500 dark:text-slate-400 block mb-1">
                Active EMIs (₹/mo)
              </label>
              <input
                type="number"
                min={0}
                value={inputs.monthlyEmi}
                onChange={(e) =>
                  updateField('monthlyEmi', Math.max(0, Number(e.target.value) || 0))
                }
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono tabular-nums"
              />
            </div>
          </div>
        </section>

        {/* Key Life Events (One-time future milestones) */}
        <section className="lg:col-span-4 nd-card p-5 sm:p-6 flex flex-col justify-between space-y-4">
          <div className="space-y-3">
            <div>
              <h4 className="text-sm font-bold text-[#111318] dark:text-white">
                Key Life Events
              </h4>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Add future milestones (negative for outflow, positive for bonus)
              </p>
            </div>

            <form onSubmit={handleAddLifeEvent} className="space-y-2 text-xs">
              <input
                type="text"
                placeholder="e.g. Home Down Payment"
                value={newEventLabel}
                onChange={(e) => setNewEventLabel(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="number"
                  min={1}
                  max={50}
                  placeholder="In yrs"
                  value={newEventYears}
                  onChange={(e) => setNewEventYears(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono tabular-nums"
                />
                <input
                  type="number"
                  placeholder="Amount ₹"
                  value={newEventAmount}
                  onChange={(e) => setNewEventAmount(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono tabular-nums"
                />
              </div>
              <button
                type="submit"
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-full bg-[#111318] dark:bg-slate-100 text-white dark:text-[#111318] font-semibold text-xs hover:opacity-90 transition-opacity"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Life Event
              </button>
            </form>

            <div className="space-y-1.5 pt-1 max-h-40 overflow-y-auto">
              {inputs.lifeEvents.length === 0 ? (
                <p className="text-[11px] text-slate-400 text-center py-3">
                  No life events added yet.
                </p>
              ) : (
                inputs.lifeEvents.map((ev) => (
                  <div
                    key={ev.id}
                    className="flex items-center justify-between gap-2 rounded-xl bg-slate-50 dark:bg-slate-800/60 px-3 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-800 dark:text-slate-100 truncate">
                        {ev.label}
                      </div>
                      <div className="text-[10px] text-slate-500 flex items-center gap-1 tabular-nums">
                        Yr +{ev.inYears} (Age {inputs.currentAge + ev.inYears})
                        <ArrowRight className="w-2.5 h-2.5" />
                        <span
                          className={
                            ev.amount >= 0
                              ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                              : 'text-rose-600 dark:text-rose-400 font-semibold'
                          }
                        >
                          {ev.amount >= 0 ? '+' : ''}
                          {formatINRCompact(ev.amount, masked)}
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        updateField(
                          'lifeEvents',
                          inputs.lifeEvents.filter((item) => item.id !== ev.id)
                        )
                      }
                      className="p-1 text-slate-400 hover:text-rose-600"
                      aria-label={`Remove ${ev.label}`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>

          <p className="text-[10px] text-slate-400 leading-relaxed border-t border-slate-100 dark:border-slate-800 pt-2.5">
            Projections are illustrative estimates assuming monthly compounding and do not guarantee future returns. Crypto carries significantly higher volatility.
          </p>
        </section>
      </div>
    </div>
  );
}
