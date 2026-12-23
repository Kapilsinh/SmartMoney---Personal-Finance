export interface LifeEventItem {
  id: string;
  label: string;
  inYears: number; // 1..60 years from now
  amount: number; // positive = inflow/bonus, negative = outflow/milestone cost
}

export interface GoalPathInputs {
  currentAge: number;
  horizonAge: number;
  targetCorpus: number;
  targetMonths?: number | null; // months until goal target date (optional)
  existingMf: number;
  existingStocks: number;
  existingCrypto: number;
  monthlyMfSip: number;
  monthlyStocks: number;
  monthlyCrypto: number;
  mfReturnPct: number;
  stocksReturnPct: number;
  cryptoReturnPct: number;
  annualStepUpPct: number;
  inflationPct: number;
  fixedMonthlyExpense: number;
  monthlyEmi: number;
  lifeEvents: LifeEventItem[];
}

export interface ProjectionYearPoint {
  year: number;
  age: number;
  month: number;
  invested: number;
  totalValue: number;
  returns: number;
  monthlyContribution: number;
}

export interface PathSimulationResult {
  key: 'blended' | 'mutual_fund' | 'stock_etf' | 'crypto';
  label: string;
  shortLabel: string;
  annualReturnPct: number;
  riskLabel: 'Low-Med' | 'Moderate' | 'High' | 'Very High';
  color: string;
  monthsToTarget: number | null;
  yearsToTarget: number | null;
  projectedAge: number | null;
  corpusAtTarget: number;
  investedAtTarget: number;
  returnsAtTarget: number;
  requiredMonthlyForTargetDate: number | null;
  yearlySeries: ProjectionYearPoint[];
  conservativeMonths?: number | null;
  upsideMonths?: number | null;
}

export interface PostGoalPoint {
  year: number;
  age: number;
  corpus: number;
  annualExpense: number;
}

export interface PostGoalResult {
  peakWealth: number;
  peakAge: number;
  endWealth: number;
  sustainedUntilAge: number;
  depleted: boolean;
  series: PostGoalPoint[];
}

export interface SensitivityBar {
  label: string;
  multiplier: number;
  monthlyAmount: number;
  projectedWealth: number;
  monthsToTarget: number | null;
  projectedAge: number | null;
  isCurrent: boolean;
}

export interface QuickInsight {
  id: string;
  title: string;
  detail: string;
  monthsSaved: number;
  wealthDelta: number;
  applyPatch: Partial<GoalPathInputs>;
}

/** Format duration in months as concise human string, e.g. "8y 11m" or "14 mos". */
export function formatDurationMonths(months: number | null): string {
  if (months === null || !Number.isFinite(months) || months < 0) {
    return 'Beyond horizon';
  }
  if (months === 0) return 'Achieved';
  const y = Math.floor(months / 12);
  const m = months % 12;
  if (y === 0) return `${m} mo${m === 1 ? '' : 's'}`;
  if (m === 0) return `${y} yr${y === 1 ? '' : 's'}`;
  return `${y}y ${m}m`;
}

/** Compute weighted blended return based on existing balances + monthly flows. */
export function computeBlendedReturnPct(inputs: GoalPathInputs): number {
  const weights = [
    {
      w: Math.max(0, inputs.existingMf) + Math.max(0, inputs.monthlyMfSip) * 12,
      r: inputs.mfReturnPct,
    },
    {
      w: Math.max(0, inputs.existingStocks) + Math.max(0, inputs.monthlyStocks) * 12,
      r: inputs.stocksReturnPct,
    },
    {
      w: Math.max(0, inputs.existingCrypto) + Math.max(0, inputs.monthlyCrypto) * 12,
      r: inputs.cryptoReturnPct,
    },
  ];
  const totalW = weights.reduce((s, item) => s + item.w, 0);
  if (totalW <= 0) return inputs.mfReturnPct;
  const weighted = weights.reduce((s, item) => s + item.w * item.r, 0) / totalW;
  return Number(weighted.toFixed(2));
}

function simulateSingleRate(
  initialPrincipal: number,
  startingMonthly: number,
  annualReturnPct: number,
  annualStepUpPct: number,
  targetCorpus: number,
  currentAge: number,
  maxMonths: number,
  lifeEvents: LifeEventItem[],
  stopAfterTargetMonths?: number
): {
  monthsToTarget: number | null;
  corpusAtStop: number;
  investedAtStop: number;
  returnsAtStop: number;
  yearlySeries: ProjectionYearPoint[];
} {
  const monthlyRate = annualReturnPct / 100 / 12;
  const eventMap = new Map<number, number>();
  for (const ev of lifeEvents) {
    const mIdx = Math.max(1, Math.round(ev.inYears * 12));
    eventMap.set(mIdx, (eventMap.get(mIdx) || 0) + ev.amount);
  }

  let balance = Math.max(0, initialPrincipal);
  let invested = Math.max(0, initialPrincipal);
  let currentSip = Math.max(0, startingMonthly);
  let monthsToTarget: number | null = targetCorpus > 0 && balance >= targetCorpus ? 0 : null;

  const yearlySeries: ProjectionYearPoint[] = [
    {
      year: 0,
      age: currentAge,
      month: 0,
      invested: Math.round(invested),
      totalValue: Math.round(balance),
      returns: Math.round(Math.max(0, balance - invested)),
      monthlyContribution: Math.round(currentSip),
    },
  ];

  const effectiveLimit = stopAfterTargetMonths
    ? Math.min(maxMonths, Math.max(1, stopAfterTargetMonths))
    : maxMonths;

  let corpusAtTarget = balance;
  let investedAtTarget = invested;
  let hitSnapshotTaken = monthsToTarget === 0;

  for (let m = 1; m <= effectiveLimit; m += 1) {
    balance = (balance + currentSip) * (1 + monthlyRate);
    invested += currentSip;

    const eventAmount = eventMap.get(m);
    if (eventAmount) {
      balance = Math.max(0, balance + eventAmount);
      if (eventAmount > 0) invested += eventAmount;
    }

    if (monthsToTarget === null && targetCorpus > 0 && balance >= targetCorpus) {
      monthsToTarget = m;
      corpusAtTarget = balance;
      investedAtTarget = invested;
      hitSnapshotTaken = true;
    }

    const isYearEnd = m % 12 === 0;
    const isFinalMonth = m === effectiveLimit;

    if (isYearEnd || isFinalMonth) {
      yearlySeries.push({
        year: Number((m / 12).toFixed(1)),
        age: Number((currentAge + m / 12).toFixed(1)),
        month: m,
        invested: Math.round(invested),
        totalValue: Math.round(balance),
        returns: Math.round(balance - invested),
        monthlyContribution: Math.round(currentSip),
      });
    }

    if (isYearEnd && annualStepUpPct > 0) {
      currentSip = currentSip * (1 + annualStepUpPct / 100);
    }

    // In open-ended target mode stop shortly after recording milestone
    if (!stopAfterTargetMonths && hitSnapshotTaken && m >= (monthsToTarget || 0) && isYearEnd) {
      break;
    }
  }

  const finalCorpus = hitSnapshotTaken && !stopAfterTargetMonths ? corpusAtTarget : balance;
  const finalInvested = hitSnapshotTaken && !stopAfterTargetMonths ? investedAtTarget : invested;

  return {
    monthsToTarget,
    corpusAtStop: Math.round(finalCorpus),
    investedAtStop: Math.round(finalInvested),
    returnsAtStop: Math.round(finalCorpus - finalInvested),
    yearlySeries,
  };
}

/** Binary search for required starting monthly investment to hit targetCorpus in exact months. */
export function solveRequiredMonthlyInvestment(
  initialPrincipal: number,
  targetCorpus: number,
  months: number,
  annualReturnPct: number,
  annualStepUpPct: number,
  lifeEvents: LifeEventItem[]
): number {
  if (months <= 0 || targetCorpus <= 0) return 0;
  const zeroCheck = simulateSingleRate(
    initialPrincipal,
    0,
    annualReturnPct,
    annualStepUpPct,
    targetCorpus,
    30,
    months,
    lifeEvents,
    months
  );
  if (zeroCheck.corpusAtStop >= targetCorpus) return 0;

  let lo = 0;
  let hi = Math.max(10000, targetCorpus / Math.max(1, months) * 2);
  for (let i = 0; i < 40; i += 1) {
    const mid = (lo + hi) / 2;
    const res = simulateSingleRate(
      initialPrincipal,
      mid,
      annualReturnPct,
      annualStepUpPct,
      targetCorpus,
      30,
      months,
      lifeEvents,
      months
    );
    if (res.corpusAtStop >= targetCorpus) {
      hi = mid;
    } else {
      lo = mid;
    }
  }
  return Math.ceil(hi / 100) * 100;
}

/**
 * Compare all 4 investment paths (Blended, Mutual Fund SIP, Stocks/ETF, Crypto)
 * using the same total starting corpus, monthly contribution, step-up, and life events.
 */
export function compareGoalInvestmentPaths(inputs: GoalPathInputs): PathSimulationResult[] {
  const totalExisting =
    Math.max(0, inputs.existingMf) +
    Math.max(0, inputs.existingStocks) +
    Math.max(0, inputs.existingCrypto);
  const totalMonthly =
    Math.max(0, inputs.monthlyMfSip) +
    Math.max(0, inputs.monthlyStocks) +
    Math.max(0, inputs.monthlyCrypto);
  const blendedRate = computeBlendedReturnPct(inputs);
  const maxMonths = Math.max(12, Math.min(720, Math.round((inputs.horizonAge - inputs.currentAge) * 12)));

  const configs: Array<{
    key: PathSimulationResult['key'];
    label: string;
    shortLabel: string;
    rate: number;
    riskLabel: PathSimulationResult['riskLabel'];
    color: string;
  }> = [
    {
      key: 'blended',
      label: 'Blended Portfolio Mix',
      shortLabel: 'Blended',
      rate: blendedRate,
      riskLabel: 'Moderate',
      color: '#111318',
    },
    {
      key: 'mutual_fund',
      label: 'Mutual Fund SIP',
      shortLabel: 'MF SIP',
      rate: inputs.mfReturnPct,
      riskLabel: 'Low-Med',
      color: '#0284c7',
    },
    {
      key: 'stock_etf',
      label: 'Stocks & ETFs',
      shortLabel: 'Stocks/ETF',
      rate: inputs.stocksReturnPct,
      riskLabel: 'High',
      color: '#059669',
    },
    {
      key: 'crypto',
      label: 'Crypto Allocation',
      shortLabel: 'Crypto',
      rate: inputs.cryptoReturnPct,
      riskLabel: 'Very High',
      color: '#7c3aed',
    },
  ];

  return configs.map((cfg) => {
    const sim = simulateSingleRate(
      totalExisting,
      totalMonthly,
      cfg.rate,
      inputs.annualStepUpPct,
      inputs.targetCorpus,
      inputs.currentAge,
      maxMonths,
      inputs.lifeEvents
    );

    const reqMonthly =
      inputs.targetMonths && inputs.targetMonths > 0
        ? solveRequiredMonthlyInvestment(
            totalExisting,
            inputs.targetCorpus,
            inputs.targetMonths,
            cfg.rate,
            inputs.annualStepUpPct,
            inputs.lifeEvents
          )
        : null;

    let conservativeMonths: number | null | undefined;
    let upsideMonths: number | null | undefined;
    if (cfg.key === 'crypto') {
      const lowRate = Math.max(0, cfg.rate - 10);
      const highRate = cfg.rate + 12;
      conservativeMonths = simulateSingleRate(
        totalExisting,
        totalMonthly,
        lowRate,
        inputs.annualStepUpPct,
        inputs.targetCorpus,
        inputs.currentAge,
        maxMonths,
        inputs.lifeEvents
      ).monthsToTarget;
      upsideMonths = simulateSingleRate(
        totalExisting,
        totalMonthly,
        highRate,
        inputs.annualStepUpPct,
        inputs.targetCorpus,
        inputs.currentAge,
        maxMonths,
        inputs.lifeEvents
      ).monthsToTarget;
    }

    return {
      key: cfg.key,
      label: cfg.label,
      shortLabel: cfg.shortLabel,
      annualReturnPct: cfg.rate,
      riskLabel: cfg.riskLabel,
      color: cfg.color,
      monthsToTarget: sim.monthsToTarget,
      yearsToTarget:
        sim.monthsToTarget !== null ? Number((sim.monthsToTarget / 12).toFixed(1)) : null,
      projectedAge:
        sim.monthsToTarget !== null
          ? Number((inputs.currentAge + sim.monthsToTarget / 12).toFixed(1))
          : null,
      corpusAtTarget: sim.corpusAtStop,
      investedAtTarget: sim.investedAtStop,
      returnsAtTarget: sim.returnsAtStop,
      requiredMonthlyForTargetDate: reqMonthly,
      yearlySeries: sim.yearlySeries,
      conservativeMonths,
      upsideMonths,
    };
  });
}

/** Simulate post-target wealth sustainability from startAge to horizonAge covering inflation-adjusted living expenses + EMIs. */
export function simulatePostGoalDrawdown(
  startingCorpus: number,
  startAge: number,
  horizonAge: number,
  annualReturnPct: number,
  inflationPct: number,
  monthlyExpenseToday: number,
  yearsFromNowAtStart: number,
  monthlyEmiToday: number
): PostGoalResult {
  const safeStartAge = Math.floor(startAge);
  const totalYears = Math.max(1, Math.round(horizonAge - safeStartAge));
  const monthlyRate = annualReturnPct / 100 / 12;
  const inflFactorAtStart = Math.pow(1 + inflationPct / 100, Math.max(0, yearsFromNowAtStart));
  let monthlyLiving = Math.max(0, monthlyExpenseToday) * inflFactorAtStart;
  const monthlyEmi = Math.max(0, monthlyEmiToday);

  let corpus = Math.max(0, startingCorpus);
  let peakWealth = corpus;
  let peakAge = safeStartAge;
  let sustainedUntilAge = horizonAge;
  let depleted = false;

  const series: PostGoalPoint[] = [
    {
      year: 0,
      age: safeStartAge,
      corpus: Math.round(corpus),
      annualExpense: Math.round((monthlyLiving + monthlyEmi) * 12),
    },
  ];

  for (let yr = 1; yr <= totalYears; yr += 1) {
    let annualWithdrawal = 0;
    for (let m = 1; m <= 12; m += 1) {
      // Assume EMIs gradually finish ~10 yrs into the horizon if still ongoing
      const activeEmi = yearsFromNowAtStart + yr <= 15 ? monthlyEmi : 0;
      const draw = monthlyLiving + activeEmi;
      annualWithdrawal += draw;
      corpus = Math.max(0, corpus * (1 + monthlyRate) - draw);
      if (!depleted && corpus <= 0) {
        depleted = true;
        sustainedUntilAge = Number((safeStartAge + yr - 1 + m / 12).toFixed(1));
      }
    }
    const age = safeStartAge + yr;
    if (corpus > peakWealth) {
      peakWealth = corpus;
      peakAge = age;
    }
    series.push({
      year: yr,
      age,
      corpus: Math.round(corpus),
      annualExpense: Math.round(annualWithdrawal),
    });
    monthlyLiving = monthlyLiving * (1 + inflationPct / 100);
  }

  return {
    peakWealth: Math.round(peakWealth),
    peakAge,
    endWealth: Math.round(corpus),
    sustainedUntilAge,
    depleted,
    series,
  };
}

/**
 * Compute Power Age (Financial Independence Age) — earliest age where accumulated wealth
 * sustains inflation-adjusted fixed expenses + active EMIs through horizonAge.
 */
export function computeFinancialIndependencePlan(inputs: GoalPathInputs): {
  powerAge: number;
  requiredCorpusAtPowerAge: number;
  monthsToPowerAge: number;
  totalInvested: number;
  totalReturns: number;
  accumulationSeries: ProjectionYearPoint[];
  postGoal: PostGoalResult;
} {
  const totalExisting =
    Math.max(0, inputs.existingMf) +
    Math.max(0, inputs.existingStocks) +
    Math.max(0, inputs.existingCrypto);
  const totalMonthly =
    Math.max(0, inputs.monthlyMfSip) +
    Math.max(0, inputs.monthlyStocks) +
    Math.max(0, inputs.monthlyCrypto);
  const blendedRate = computeBlendedReturnPct(inputs);
  const postRate = Math.max(6, Math.min(9, inputs.inflationPct + 2.5));
  const maxYears = Math.max(1, Math.min(50, Math.round(inputs.horizonAge - inputs.currentAge - 1)));

  let foundYears = maxYears;
  let foundCorpus = 0;
  let foundInvested = 0;
  let foundSeries: ProjectionYearPoint[] = [];
  let foundPost: PostGoalResult = simulatePostGoalDrawdown(
    0,
    inputs.currentAge + maxYears,
    inputs.horizonAge,
    postRate,
    inputs.inflationPct,
    inputs.fixedMonthlyExpense,
    maxYears,
    inputs.monthlyEmi
  );

  for (let yr = 1; yr <= maxYears; yr += 1) {
    const months = yr * 12;
    const acc = simulateSingleRate(
      totalExisting,
      totalMonthly,
      blendedRate,
      inputs.annualStepUpPct,
      Number.MAX_SAFE_INTEGER,
      inputs.currentAge,
      months,
      inputs.lifeEvents,
      months
    );
    const post = simulatePostGoalDrawdown(
      acc.corpusAtStop,
      inputs.currentAge + yr,
      inputs.horizonAge,
      postRate,
      inputs.inflationPct,
      inputs.fixedMonthlyExpense,
      yr,
      inputs.monthlyEmi
    );
    foundYears = yr;
    foundCorpus = acc.corpusAtStop;
    foundInvested = acc.investedAtStop;
    foundSeries = acc.yearlySeries;
    foundPost = post;
    if (!post.depleted && acc.corpusAtStop > 0) {
      break;
    }
  }

  return {
    powerAge: inputs.currentAge + foundYears,
    requiredCorpusAtPowerAge: foundCorpus,
    monthsToPowerAge: foundYears * 12,
    totalInvested: foundInvested,
    totalReturns: Math.max(0, foundCorpus - foundInvested),
    accumulationSeries: foundSeries,
    postGoal: foundPost,
  };
}

/** Generate 4-bar sensitivity datasets matching Impact on Wealth and Impact on Time/Age. */
export function computeSensitivityImpact(
  inputs: GoalPathInputs,
  activeRatePct: number,
  targetMonthsForWealth: number
): { wealthBars: SensitivityBar[]; timeBars: SensitivityBar[] } {
  const totalExisting =
    Math.max(0, inputs.existingMf) +
    Math.max(0, inputs.existingStocks) +
    Math.max(0, inputs.existingCrypto);
  const baseMonthly = Math.max(
    1000,
    Math.max(0, inputs.monthlyMfSip) +
      Math.max(0, inputs.monthlyStocks) +
      Math.max(0, inputs.monthlyCrypto)
  );
  const maxMonths = Math.max(12, Math.min(720, Math.round((inputs.horizonAge - inputs.currentAge) * 12)));
  const evalMonths = Math.max(12, Math.min(maxMonths, Math.round(targetMonthsForWealth)));

  const wealthMultipliers = [0.9, 1.0, 1.1, 1.2];
  const wealthBars: SensitivityBar[] = wealthMultipliers.map((mult) => {
    const monthly = Math.round(baseMonthly * mult);
    const sim = simulateSingleRate(
      totalExisting,
      monthly,
      activeRatePct,
      inputs.annualStepUpPct,
      inputs.targetCorpus,
      inputs.currentAge,
      evalMonths,
      inputs.lifeEvents,
      evalMonths
    );
    return {
      label: mult === 1 ? 'Current' : `${mult > 1 ? '+' : ''}${Math.round((mult - 1) * 100)}%`,
      multiplier: mult,
      monthlyAmount: monthly,
      projectedWealth: sim.corpusAtStop,
      monthsToTarget: sim.monthsToTarget,
      projectedAge:
        sim.monthsToTarget !== null
          ? Number((inputs.currentAge + sim.monthsToTarget / 12).toFixed(1))
          : null,
      isCurrent: mult === 1,
    };
  });

  const timeMultipliers = [0.8, 1.0, 1.2, 1.4];
  const timeBars: SensitivityBar[] = timeMultipliers.map((mult) => {
    const monthly = Math.round(baseMonthly * mult);
    const sim = simulateSingleRate(
      totalExisting,
      monthly,
      activeRatePct,
      inputs.annualStepUpPct,
      inputs.targetCorpus,
      inputs.currentAge,
      maxMonths,
      inputs.lifeEvents
    );
    return {
      label: mult === 1 ? 'Current' : `${mult > 1 ? '+' : ''}${Math.round((mult - 1) * 100)}%`,
      multiplier: mult,
      monthlyAmount: monthly,
      projectedWealth: sim.corpusAtStop,
      monthsToTarget: sim.monthsToTarget,
      projectedAge:
        sim.monthsToTarget !== null
          ? Math.round(inputs.currentAge + sim.monthsToTarget / 12)
          : null,
      isCurrent: mult === 1,
    };
  });

  return { wealthBars, timeBars };
}

/** Generate actionable "Try it" levers showing exact time saved / wealth gained. */
export function computeQuickInsights(
  inputs: GoalPathInputs,
  activeRatePct: number,
  baseMonthsToTarget: number | null,
  baseEvalMonths: number
): QuickInsight[] {
  const totalExisting =
    Math.max(0, inputs.existingMf) +
    Math.max(0, inputs.existingStocks) +
    Math.max(0, inputs.existingCrypto);
  const totalMonthly =
    Math.max(0, inputs.monthlyMfSip) +
    Math.max(0, inputs.monthlyStocks) +
    Math.max(0, inputs.monthlyCrypto);
  const maxMonths = Math.max(12, Math.min(720, Math.round((inputs.horizonAge - inputs.currentAge) * 12)));
  const evalM = Math.max(12, Math.min(maxMonths, Math.round(baseEvalMonths)));

  const baseEval = simulateSingleRate(
    totalExisting,
    totalMonthly,
    activeRatePct,
    inputs.annualStepUpPct,
    inputs.targetCorpus,
    inputs.currentAge,
    evalM,
    inputs.lifeEvents,
    evalM
  );

  const insights: QuickInsight[] = [];

  // Lever 1: +20% monthly investment
  const boostMonthly = totalMonthly * 1.2;
  const mSim = simulateSingleRate(
    totalExisting,
    boostMonthly,
    activeRatePct,
    inputs.annualStepUpPct,
    inputs.targetCorpus,
    inputs.currentAge,
    maxMonths,
    inputs.lifeEvents
  );
  const mWealth = simulateSingleRate(
    totalExisting,
    boostMonthly,
    activeRatePct,
    inputs.annualStepUpPct,
    inputs.targetCorpus,
    inputs.currentAge,
    evalM,
    inputs.lifeEvents,
    evalM
  );
  const mSaved =
    baseMonthsToTarget !== null && mSim.monthsToTarget !== null
      ? Math.max(0, baseMonthsToTarget - mSim.monthsToTarget)
      : 0;
  insights.push({
    id: 'boost_sip_20',
    title: 'Boost monthly investment by +20%',
    detail:
      mSaved > 0
        ? `Reaches target ${formatDurationMonths(mSaved)} sooner`
        : 'Accelerates compounding power across your horizon',
    monthsSaved: mSaved,
    wealthDelta: Math.max(0, mWealth.corpusAtStop - baseEval.corpusAtStop),
    applyPatch: {
      monthlyMfSip: Math.round(inputs.monthlyMfSip * 1.2),
      monthlyStocks: Math.round(inputs.monthlyStocks * 1.2),
      monthlyCrypto: Math.round(inputs.monthlyCrypto * 1.2),
    },
  });

  // Lever 2: +2% annual return optimization
  const rSim = simulateSingleRate(
    totalExisting,
    totalMonthly,
    activeRatePct + 2,
    inputs.annualStepUpPct,
    inputs.targetCorpus,
    inputs.currentAge,
    maxMonths,
    inputs.lifeEvents
  );
  const rWealth = simulateSingleRate(
    totalExisting,
    totalMonthly,
    activeRatePct + 2,
    inputs.annualStepUpPct,
    inputs.targetCorpus,
    inputs.currentAge,
    evalM,
    inputs.lifeEvents,
    evalM
  );
  const rSaved =
    baseMonthsToTarget !== null && rSim.monthsToTarget !== null
      ? Math.max(0, baseMonthsToTarget - rSim.monthsToTarget)
      : 0;
  insights.push({
    id: 'boost_return_2',
    title: 'Earn +2% higher p.a. returns',
    detail:
      rSaved > 0
        ? `Shaves ${formatDurationMonths(rSaved)} off your goal timeline`
        : 'Adds meaningful upside via equity/ETF tilt',
    monthsSaved: rSaved,
    wealthDelta: Math.max(0, rWealth.corpusAtStop - baseEval.corpusAtStop),
    applyPatch: {
      mfReturnPct: Math.min(20, inputs.mfReturnPct + 2),
      stocksReturnPct: Math.min(25, inputs.stocksReturnPct + 2),
      cryptoReturnPct: Math.min(40, inputs.cryptoReturnPct + 2),
    },
  });

  // Lever 3: +5% annual step-up
  const nextStepUp = Math.min(25, inputs.annualStepUpPct + 5);
  if (nextStepUp > inputs.annualStepUpPct) {
    const sSim = simulateSingleRate(
      totalExisting,
      totalMonthly,
      activeRatePct,
      nextStepUp,
      inputs.targetCorpus,
      inputs.currentAge,
      maxMonths,
      inputs.lifeEvents
    );
    const sWealth = simulateSingleRate(
      totalExisting,
      totalMonthly,
      activeRatePct,
      nextStepUp,
      inputs.targetCorpus,
      inputs.currentAge,
      evalM,
      inputs.lifeEvents,
      evalM
    );
    const sSaved =
      baseMonthsToTarget !== null && sSim.monthsToTarget !== null
        ? Math.max(0, baseMonthsToTarget - sSim.monthsToTarget)
        : 0;
    insights.push({
      id: 'boost_stepup_5',
      title: `Step up contributions to ${nextStepUp}%/yr`,
      detail:
        sSaved > 0
          ? `Brings goal forward by ${formatDurationMonths(sSaved)}`
          : 'Compounds salary hikes directly into wealth',
      monthsSaved: sSaved,
      wealthDelta: Math.max(0, sWealth.corpusAtStop - baseEval.corpusAtStop),
      applyPatch: {
        annualStepUpPct: nextStepUp,
      },
    });
  }

  return insights;
}
