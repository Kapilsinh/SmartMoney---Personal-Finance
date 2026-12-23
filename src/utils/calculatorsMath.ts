export interface YearlyBreakdownRow {
  year: number;
  invested: number;
  interestOrGain: number;
  balance: number;
}

export interface SipResult {
  totalInvested: number;
  estimatedGain: number;
  maturityValue: number;
  inflationAdjustedValue: number;
  yearlySchedule: YearlyBreakdownRow[];
}

export function calcSip(
  monthlyAmount: number,
  annualReturnPct: number,
  years: number,
  inflationPct = 0
): SipResult {
  const sip = Math.max(0, monthlyAmount);
  const yrs = Math.max(1, Math.min(50, Math.round(years)));
  const r = Math.max(0, annualReturnPct) / 12 / 100;
  let balance = 0;
  let invested = 0;
  const yearlySchedule: YearlyBreakdownRow[] = [];

  for (let y = 1; y <= yrs; y += 1) {
    for (let m = 1; m <= 12; m += 1) {
      balance = (balance + sip) * (1 + r);
      invested += sip;
    }
    yearlySchedule.push({
      year: y,
      invested: Math.round(invested),
      interestOrGain: Math.max(0, Math.round(balance - invested)),
      balance: Math.round(balance),
    });
  }

  const maturityValue = Math.round(balance);
  const totalInvested = Math.round(invested);
  const inf = Math.max(0, inflationPct) / 100;
  const inflationAdjustedValue =
    inf > 0 ? Math.round(maturityValue / Math.pow(1 + inf, yrs)) : maturityValue;

  return {
    totalInvested,
    estimatedGain: Math.max(0, maturityValue - totalInvested),
    maturityValue,
    inflationAdjustedValue,
    yearlySchedule,
  };
}

export interface StepUpSipResult extends SipResult {
  finalMonthlySip: number;
  normalSipMaturity: number;
  stepUpAdvantage: number;
}

export function calcStepUpSip(
  initialMonthlySip: number,
  annualStepUpPct: number,
  annualReturnPct: number,
  years: number
): StepUpSipResult {
  const yrs = Math.max(1, Math.min(50, Math.round(years)));
  const r = Math.max(0, annualReturnPct) / 12 / 100;
  const step = Math.max(0, annualStepUpPct) / 100;
  let currentSip = Math.max(0, initialMonthlySip);
  let balance = 0;
  let invested = 0;
  const yearlySchedule: YearlyBreakdownRow[] = [];

  for (let y = 1; y <= yrs; y += 1) {
    for (let m = 1; m <= 12; m += 1) {
      balance = (balance + currentSip) * (1 + r);
      invested += currentSip;
    }
    yearlySchedule.push({
      year: y,
      invested: Math.round(invested),
      interestOrGain: Math.max(0, Math.round(balance - invested)),
      balance: Math.round(balance),
    });
    if (y < yrs) {
      currentSip = currentSip * (1 + step);
    }
  }

  const normal = calcSip(initialMonthlySip, annualReturnPct, yrs);
  const maturityValue = Math.round(balance);
  const totalInvested = Math.round(invested);

  return {
    totalInvested,
    estimatedGain: Math.max(0, maturityValue - totalInvested),
    maturityValue,
    inflationAdjustedValue: maturityValue,
    finalMonthlySip: Math.round(currentSip),
    normalSipMaturity: normal.maturityValue,
    stepUpAdvantage: Math.max(0, maturityValue - normal.maturityValue),
    yearlySchedule,
  };
}

export interface GoalSipPlannerResult {
  requiredMonthlySip: number;
  requiredLumpsumToday: number;
  totalSipInvested: number;
  estimatedWealthGain: number;
  inflationAdjustedTarget: number;
  yearlySchedule: YearlyBreakdownRow[];
}

export function calcGoalSipPlanner(
  targetCorpus: number,
  annualReturnPct: number,
  years: number,
  inflationPct = 0
): GoalSipPlannerResult {
  const yrs = Math.max(1, Math.min(50, Math.round(years)));
  const inf = Math.max(0, inflationPct) / 100;
  const effectiveTarget = Math.round(Math.max(0, targetCorpus) * Math.pow(1 + inf, yrs));
  const r = Math.max(0, annualReturnPct) / 12 / 100;
  const months = yrs * 12;

  let requiredMonthlySip = 0;
  if (r === 0) {
    requiredMonthlySip = effectiveTarget / months;
  } else {
    const factor = ((Math.pow(1 + r, months) - 1) / r) * (1 + r);
    requiredMonthlySip = factor > 0 ? effectiveTarget / factor : 0;
  }

  const annualRate = Math.max(0, annualReturnPct) / 100;
  const requiredLumpsumToday =
    annualRate > 0 ? Math.round(effectiveTarget / Math.pow(1 + annualRate, yrs)) : effectiveTarget;

  const sipProjection = calcSip(requiredMonthlySip, annualReturnPct, yrs);

  return {
    requiredMonthlySip: Math.round(requiredMonthlySip),
    requiredLumpsumToday,
    totalSipInvested: sipProjection.totalInvested,
    estimatedWealthGain: Math.max(0, effectiveTarget - sipProjection.totalInvested),
    inflationAdjustedTarget: effectiveTarget,
    yearlySchedule: sipProjection.yearlySchedule,
  };
}

export interface LumpsumResult {
  investedAmount: number;
  estimatedGain: number;
  maturityValue: number;
  inflationAdjustedValue: number;
  yearlySchedule: YearlyBreakdownRow[];
}

export function calcLumpsum(
  principal: number,
  annualReturnPct: number,
  years: number,
  inflationPct = 0
): LumpsumResult {
  const p = Math.max(0, principal);
  const yrs = Math.max(1, Math.min(50, Math.round(years)));
  const r = Math.max(0, annualReturnPct) / 100;
  const yearlySchedule: YearlyBreakdownRow[] = [];

  for (let y = 1; y <= yrs; y += 1) {
    const val = p * Math.pow(1 + r, y);
    yearlySchedule.push({
      year: y,
      invested: Math.round(p),
      interestOrGain: Math.max(0, Math.round(val - p)),
      balance: Math.round(val),
    });
  }

  const maturityValue = Math.round(p * Math.pow(1 + r, yrs));
  const inf = Math.max(0, inflationPct) / 100;
  const inflationAdjustedValue =
    inf > 0 ? Math.round(maturityValue / Math.pow(1 + inf, yrs)) : maturityValue;

  return {
    investedAmount: Math.round(p),
    estimatedGain: Math.max(0, maturityValue - Math.round(p)),
    maturityValue,
    inflationAdjustedValue,
    yearlySchedule,
  };
}

export interface SwpResult {
  initialCorpus: number;
  totalWithdrawn: number;
  finalBalance: number;
  totalInterestEarned: number;
  depletedAtMonth: number | null;
  yearlySchedule: {
    year: number;
    withdrawnThisYear: number;
    interestThisYear: number;
    closingBalance: number;
  }[];
}

export function calcSwp(
  corpus: number,
  monthlyWithdrawal: number,
  annualReturnPct: number,
  years: number
): SwpResult {
  const yrs = Math.max(1, Math.min(50, Math.round(years)));
  const r = Math.max(0, annualReturnPct) / 12 / 100;
  const withdrawal = Math.max(0, monthlyWithdrawal);
  let balance = Math.max(0, corpus);
  let totalWithdrawn = 0;
  let totalInterestEarned = 0;
  let depletedAtMonth: number | null = null;
  const yearlySchedule: SwpResult['yearlySchedule'] = [];

  for (let y = 1; y <= yrs; y += 1) {
    let yearWithdrawn = 0;
    let yearInterest = 0;
    for (let m = 1; m <= 12; m += 1) {
      if (balance <= 0) {
        if (depletedAtMonth === null) {
          depletedAtMonth = (y - 1) * 12 + m;
        }
        continue;
      }
      const actualWithdraw = Math.min(balance, withdrawal);
      balance -= actualWithdraw;
      totalWithdrawn += actualWithdraw;
      yearWithdrawn += actualWithdraw;

      const interest = balance * r;
      balance += interest;
      totalInterestEarned += interest;
      yearInterest += interest;

      if (balance <= 0.5 && depletedAtMonth === null) {
        balance = 0;
        depletedAtMonth = (y - 1) * 12 + m;
      }
    }
    yearlySchedule.push({
      year: y,
      withdrawnThisYear: Math.round(yearWithdrawn),
      interestThisYear: Math.round(yearInterest),
      closingBalance: Math.round(balance),
    });
  }

  return {
    initialCorpus: Math.round(Math.max(0, corpus)),
    totalWithdrawn: Math.round(totalWithdrawn),
    finalBalance: Math.round(balance),
    totalInterestEarned: Math.round(totalInterestEarned),
    depletedAtMonth,
    yearlySchedule,
  };
}

export interface SipLumpsumComboResult {
  totalInvested: number;
  lumpsumMaturity: number;
  sipMaturity: number;
  combinedMaturity: number;
  estimatedGain: number;
  yearlySchedule: YearlyBreakdownRow[];
}

export function calcSipLumpsumCombo(
  lumpsumAmount: number,
  monthlySip: number,
  annualReturnPct: number,
  years: number,
  annualStepUpPct = 0
): SipLumpsumComboResult {
  const l = calcLumpsum(lumpsumAmount, annualReturnPct, years);
  const s = calcStepUpSip(monthlySip, annualStepUpPct, annualReturnPct, years);

  const yearlySchedule: YearlyBreakdownRow[] = l.yearlySchedule.map((row, idx) => {
    const sipRow = s.yearlySchedule[idx];
    const invested = row.invested + (sipRow?.invested || 0);
    const balance = row.balance + (sipRow?.balance || 0);
    return {
      year: row.year,
      invested,
      interestOrGain: Math.max(0, balance - invested),
      balance,
    };
  });

  const totalInvested = l.investedAmount + s.totalInvested;
  const combinedMaturity = l.maturityValue + s.maturityValue;

  return {
    totalInvested,
    lumpsumMaturity: l.maturityValue,
    sipMaturity: s.maturityValue,
    combinedMaturity,
    estimatedGain: Math.max(0, combinedMaturity - totalInvested),
    yearlySchedule,
  };
}

export interface StpResult {
  initialCorpus: number;
  totalTransferred: number;
  sourceRemaining: number;
  targetEquityValue: number;
  combinedValue: number;
  totalGain: number;
  yearlySchedule: YearlyBreakdownRow[];
}

export function calcStp(
  initialLiquidCorpus: number,
  monthlyTransfer: number,
  sourceReturnPct: number,
  targetReturnPct: number,
  years: number
): StpResult {
  const yrs = Math.max(1, Math.min(40, Math.round(years)));
  let sourceBal = Math.max(0, initialLiquidCorpus);
  let targetBal = 0;
  let totalTransferred = 0;
  const rSource = Math.max(0, sourceReturnPct) / 12 / 100;
  const rTarget = Math.max(0, targetReturnPct) / 12 / 100;
  const transferAmt = Math.max(0, monthlyTransfer);
  const yearlySchedule: YearlyBreakdownRow[] = [];

  for (let y = 1; y <= yrs; y += 1) {
    for (let m = 1; m <= 12; m += 1) {
      const actualMove = Math.min(sourceBal, transferAmt);
      sourceBal = (sourceBal - actualMove) * (1 + rSource);
      targetBal = (targetBal + actualMove) * (1 + rTarget);
      totalTransferred += actualMove;
    }
    const combined = sourceBal + targetBal;
    yearlySchedule.push({
      year: y,
      invested: Math.round(initialLiquidCorpus),
      interestOrGain: Math.max(0, Math.round(combined - initialLiquidCorpus)),
      balance: Math.round(combined),
    });
  }

  const combinedValue = Math.round(sourceBal + targetBal);
  const initial = Math.round(Math.max(0, initialLiquidCorpus));

  return {
    initialCorpus: initial,
    totalTransferred: Math.round(totalTransferred),
    sourceRemaining: Math.round(sourceBal),
    targetEquityValue: Math.round(targetBal),
    combinedValue,
    totalGain: Math.max(0, combinedValue - initial),
    yearlySchedule,
  };
}

export interface EmiCalcResult {
  monthlyEmi: number;
  principal: number;
  totalInterest: number;
  totalPayment: number;
  interestSharePct: number;
  yearlySchedule: {
    year: number;
    principalPaid: number;
    interestPaid: number;
    closingBalance: number;
  }[];
}

export function calcEmi(
  principal: number,
  annualRatePct: number,
  tenureMonths: number
): EmiCalcResult {
  const p = Math.max(0, principal);
  const n = Math.max(1, Math.min(480, Math.round(tenureMonths)));
  const r = Math.max(0, annualRatePct) / 12 / 100;
  const emi =
    r === 0
      ? p / n
      : (p * r * Math.pow(1 + r, n)) / (Math.pow(1 + r, n) - 1);

  let balance = p;
  let totalInterest = 0;
  const yearlySchedule: EmiCalcResult['yearlySchedule'] = [];
  let yrPrincipal = 0;
  let yrInterest = 0;

  for (let m = 1; m <= n; m += 1) {
    const interest = balance * r;
    const principalPart = Math.min(balance, Math.max(0, emi - interest));
    balance = Math.max(0, balance - principalPart);
    totalInterest += interest;
    yrPrincipal += principalPart;
    yrInterest += interest;

    if (m % 12 === 0 || m === n) {
      yearlySchedule.push({
        year: Math.ceil(m / 12),
        principalPaid: Math.round(yrPrincipal),
        interestPaid: Math.round(yrInterest),
        closingBalance: Math.round(balance),
      });
      yrPrincipal = 0;
      yrInterest = 0;
    }
  }

  const totalPayment = Math.round(emi * n);
  const roundedInterest = Math.round(totalInterest);

  return {
    monthlyEmi: Math.round(emi),
    principal: Math.round(p),
    totalInterest: roundedInterest,
    totalPayment,
    interestSharePct: totalPayment > 0 ? Number(((roundedInterest / totalPayment) * 100).toFixed(1)) : 0,
    yearlySchedule,
  };
}

export interface DepositResult {
  totalDeposited: number;
  interestEarned: number;
  maturityValue: number;
  yearlySchedule: YearlyBreakdownRow[];
}

export function calcFd(
  principal: number,
  annualRatePct: number,
  years: number,
  compoundingPerYear = 4
): DepositResult {
  const p = Math.max(0, principal);
  const yrs = Math.max(0.25, Math.min(40, years));
  const r = Math.max(0, annualRatePct) / 100;
  const n = Math.max(1, compoundingPerYear);

  const wholeYears = Math.max(1, Math.ceil(yrs));
  const yearlySchedule: YearlyBreakdownRow[] = [];
  for (let y = 1; y <= wholeYears; y += 1) {
    const t = Math.min(y, yrs);
    const val = p * Math.pow(1 + r / n, n * t);
    yearlySchedule.push({
      year: y,
      invested: Math.round(p),
      interestOrGain: Math.max(0, Math.round(val - p)),
      balance: Math.round(val),
    });
  }

  const maturityValue = Math.round(p * Math.pow(1 + r / n, n * yrs));
  return {
    totalDeposited: Math.round(p),
    interestEarned: Math.max(0, maturityValue - Math.round(p)),
    maturityValue,
    yearlySchedule,
  };
}

export function calcRd(
  monthlyDeposit: number,
  annualRatePct: number,
  months: number
): DepositResult {
  const mAmt = Math.max(0, monthlyDeposit);
  const totalMonths = Math.max(3, Math.min(240, Math.round(months)));
  const r = Math.max(0, annualRatePct) / 100;

  // Standard Indian bank RD quarterly compounding formula per installment
  const computeAtMonth = (kMonths: number) => {
    let val = 0;
    for (let i = 0; i < kMonths; i += 1) {
      const remainingYears = (kMonths - i) / 12;
      val += mAmt * Math.pow(1 + r / 4, 4 * remainingYears);
    }
    return val;
  };

  const yearlySchedule: YearlyBreakdownRow[] = [];
  const totalYears = Math.ceil(totalMonths / 12);
  for (let y = 1; y <= totalYears; y += 1) {
    const mMark = Math.min(y * 12, totalMonths);
    const val = computeAtMonth(mMark);
    const dep = mAmt * mMark;
    yearlySchedule.push({
      year: y,
      invested: Math.round(dep),
      interestOrGain: Math.max(0, Math.round(val - dep)),
      balance: Math.round(val),
    });
  }

  const maturityValue = Math.round(computeAtMonth(totalMonths));
  const totalDeposited = Math.round(mAmt * totalMonths);

  return {
    totalDeposited,
    interestEarned: Math.max(0, maturityValue - totalDeposited),
    maturityValue,
    yearlySchedule,
  };
}

export function calcPpf(
  yearlyDeposit: number,
  annualRatePct = 7.1,
  years = 15
): DepositResult {
  const deposit = Math.max(0, yearlyDeposit);
  const yrs = Math.max(1, Math.min(50, Math.round(years)));
  const r = Math.max(0, annualRatePct) / 100;
  let balance = 0;
  let totalDeposited = 0;
  const yearlySchedule: YearlyBreakdownRow[] = [];

  for (let y = 1; y <= yrs; y += 1) {
    balance = (balance + deposit) * (1 + r);
    totalDeposited += deposit;
    yearlySchedule.push({
      year: y,
      invested: Math.round(totalDeposited),
      interestOrGain: Math.max(0, Math.round(balance - totalDeposited)),
      balance: Math.round(balance),
    });
  }

  const maturityValue = Math.round(balance);
  return {
    totalDeposited: Math.round(totalDeposited),
    interestEarned: Math.max(0, maturityValue - Math.round(totalDeposited)),
    maturityValue,
    yearlySchedule,
  };
}

export interface NpsResult {
  totalInvested: number;
  totalCorpus: number;
  wealthGain: number;
  lumpsumWithdrawal: number;
  annuityCorpus: number;
  estimatedMonthlyPension: number;
  yearlySchedule: YearlyBreakdownRow[];
}

export function calcNps(
  monthlyContribution: number,
  annualReturnPct: number,
  currentAge: number,
  retirementAge: number,
  annuityAllocationPct = 40,
  expectedAnnuityRatePct = 6.5
): NpsResult {
  const years = Math.max(1, Math.min(45, Math.round(retirementAge - currentAge)));
  const sip = calcSip(monthlyContribution, annualReturnPct, years);
  const annuityShare = Math.min(100, Math.max(40, annuityAllocationPct)) / 100;
  const annuityCorpus = Math.round(sip.maturityValue * annuityShare);
  const lumpsumWithdrawal = Math.max(0, sip.maturityValue - annuityCorpus);
  const estimatedMonthlyPension = Math.round(
    (annuityCorpus * (Math.max(0, expectedAnnuityRatePct) / 100)) / 12
  );

  return {
    totalInvested: sip.totalInvested,
    totalCorpus: sip.maturityValue,
    wealthGain: sip.estimatedGain,
    lumpsumWithdrawal,
    annuityCorpus,
    estimatedMonthlyPension,
    yearlySchedule: sip.yearlySchedule,
  };
}

export interface CagrInflationResult {
  cagrPct: number;
  absoluteReturnPct: number;
  multiple: number;
  futureInflationCost: number;
  purchasingPowerOfTodayValue: number;
}

export function calcCagrAndInflation(
  initialValue: number,
  finalValue: number,
  years: number,
  inflationPct = 6
): CagrInflationResult {
  const init = Math.max(1, initialValue);
  const fin = Math.max(0, finalValue);
  const yrs = Math.max(0.5, years);
  const inf = Math.max(0, inflationPct) / 100;

  const cagrPct = fin > 0 ? Number(((Math.pow(fin / init, 1 / yrs) - 1) * 100).toFixed(2)) : 0;
  const absoluteReturnPct = Number((((fin - init) / init) * 100).toFixed(2));
  const multiple = Number((fin / init).toFixed(2));
  const futureInflationCost = Math.round(init * Math.pow(1 + inf, yrs));
  const purchasingPowerOfTodayValue = Math.round(init / Math.pow(1 + inf, yrs));

  return {
    cagrPct,
    absoluteReturnPct,
    multiple,
    futureInflationCost,
    purchasingPowerOfTodayValue,
  };
}

export interface CompoundSimpleResult {
  principal: number;
  simpleInterest: number;
  simpleTotal: number;
  compoundInterest: number;
  compoundTotal: number;
  compoundingEdge: number;
  yearlySchedule: YearlyBreakdownRow[];
}

export function calcCompoundVsSimple(
  principal: number,
  annualRatePct: number,
  years: number,
  compoundingPerYear = 1
): CompoundSimpleResult {
  const p = Math.max(0, principal);
  const r = Math.max(0, annualRatePct) / 100;
  const yrs = Math.max(1, Math.min(50, Math.round(years)));
  const n = Math.max(1, compoundingPerYear);

  const simpleInterest = Math.round(p * r * yrs);
  const simpleTotal = Math.round(p + simpleInterest);
  const yearlySchedule: YearlyBreakdownRow[] = [];

  for (let y = 1; y <= yrs; y += 1) {
    const val = p * Math.pow(1 + r / n, n * y);
    yearlySchedule.push({
      year: y,
      invested: Math.round(p),
      interestOrGain: Math.max(0, Math.round(val - p)),
      balance: Math.round(val),
    });
  }

  const compoundTotal = Math.round(p * Math.pow(1 + r / n, n * yrs));
  const compoundInterest = Math.max(0, compoundTotal - Math.round(p));

  return {
    principal: Math.round(p),
    simpleInterest,
    simpleTotal,
    compoundInterest,
    compoundTotal,
    compoundingEdge: Math.max(0, compoundTotal - simpleTotal),
    yearlySchedule,
  };
}

export interface GstResult {
  baseAmount: number;
  gstAmount: number;
  cgst: number;
  sgst: number;
  totalAmount: number;
}

export function calcGst(
  amount: number,
  gstRatePct: number,
  mode: 'exclusive' | 'inclusive'
): GstResult {
  const amt = Math.max(0, amount);
  const rate = Math.max(0, gstRatePct) / 100;

  if (mode === 'exclusive') {
    const gstAmount = amt * rate;
    return {
      baseAmount: Math.round(amt),
      gstAmount: Math.round(gstAmount),
      cgst: Math.round(gstAmount / 2),
      sgst: Math.round(gstAmount / 2),
      totalAmount: Math.round(amt + gstAmount),
    };
  }

  const baseAmount = rate > 0 ? amt / (1 + rate) : amt;
  const gstAmount = amt - baseAmount;
  return {
    baseAmount: Math.round(baseAmount),
    gstAmount: Math.round(gstAmount),
    cgst: Math.round(gstAmount / 2),
    sgst: Math.round(gstAmount / 2),
    totalAmount: Math.round(amt),
  };
}

// ============================================================================
// Finology-Inspired Calculators (Cost of Delay, Crorepati, Retirement,
// Rule of 72, Rent vs Buy, Sukanya Samriddhi Yojana)
// ============================================================================

export interface CostOfDelayResult {
  startTodayCorpus: number;
  startTodayInvested: number;
  delayedCorpus: number;
  delayedInvested: number;
  costOfDelay: number;
  extraMonthlySipToCatchUp: number;
  delayComparison: {
    delayYears: number;
    corpus: number;
    loss: number;
  }[];
  yearlySchedule: {
    year: number;
    startTodayValue: number;
    delayedValue: number;
  }[];
}

export function calcCostOfDelay(
  monthlySip: number,
  annualReturnPct: number,
  totalYears: number,
  delayYears: number
): CostOfDelayResult {
  const sip = Math.max(0, monthlySip);
  const yrs = Math.max(2, Math.min(45, Math.round(totalYears)));
  const delay = Math.max(1, Math.min(yrs - 1, Math.round(delayYears)));
  const r = Math.max(0, annualReturnPct) / 12 / 100;

  const sim = (waitYears: number) => {
    let bal = 0;
    let inv = 0;
    const byYear: number[] = [];
    for (let y = 1; y <= yrs; y += 1) {
      const active = y > waitYears;
      for (let m = 1; m <= 12; m += 1) {
        bal = (bal + (active ? sip : 0)) * (1 + r);
        if (active) inv += sip;
      }
      byYear.push(Math.round(bal));
    }
    return { corpus: Math.round(bal), invested: Math.round(inv), byYear };
  };

  const today = sim(0);
  const delayed = sim(delay);

  const remainingMonths = (yrs - delay) * 12;
  let extraMonthlySipToCatchUp = 0;
  if (remainingMonths > 0) {
    const req =
      r === 0
        ? today.corpus / remainingMonths
        : today.corpus / (((Math.pow(1 + r, remainingMonths) - 1) / r) * (1 + r));
    extraMonthlySipToCatchUp = Math.max(0, Math.round(req - sip));
  }

  const delayMarks = [1, 2, 3, 5, 10].filter((d) => d < yrs);
  const delayComparison = delayMarks.map((d) => {
    const s = sim(d);
    return {
      delayYears: d,
      corpus: s.corpus,
      loss: Math.max(0, today.corpus - s.corpus),
    };
  });

  const yearlySchedule = today.byYear.map((v, idx) => ({
    year: idx + 1,
    startTodayValue: v,
    delayedValue: delayed.byYear[idx] ?? 0,
  }));

  return {
    startTodayCorpus: today.corpus,
    startTodayInvested: today.invested,
    delayedCorpus: delayed.corpus,
    delayedInvested: delayed.invested,
    costOfDelay: Math.max(0, today.corpus - delayed.corpus),
    extraMonthlySipToCatchUp,
    delayComparison,
    yearlySchedule,
  };
}

export interface CrorepatiResult {
  yearsToGoal: number;
  baseTarget: number;
  inflationAdjustedTarget: number;
  futureValueOfExisting: number;
  netGapTarget: number;
  requiredMonthlySip: number;
  requiredSipWithoutInflation: number;
  totalSipInvested: number;
  wealthGain: number;
  yearlySchedule: YearlyBreakdownRow[];
}

export function calcCrorepati(
  targetCrores: number,
  currentAge: number,
  targetAge: number,
  existingSavings: number,
  annualReturnPct: number,
  inflationPct = 6
): CrorepatiResult {
  const yrs = Math.max(1, Math.min(50, Math.round(targetAge - currentAge)));
  const baseTarget = Math.max(1000000, targetCrores * 10000000);
  const inf = Math.max(0, inflationPct) / 100;
  const rAnnual = Math.max(0, annualReturnPct) / 100;
  const rMonthly = rAnnual / 12;
  const months = yrs * 12;

  const inflationAdjustedTarget = Math.round(baseTarget * Math.pow(1 + inf, yrs));
  const futureValueOfExisting = Math.round(
    Math.max(0, existingSavings) * Math.pow(1 + rAnnual, yrs)
  );

  const solveSip = (goal: number) => {
    const gap = Math.max(0, goal - futureValueOfExisting);
    if (gap <= 0) return 0;
    if (rMonthly === 0) return gap / months;
    return gap / (((Math.pow(1 + rMonthly, months) - 1) / rMonthly) * (1 + rMonthly));
  };

  const requiredMonthlySip = Math.round(solveSip(inflationAdjustedTarget));
  const requiredSipWithoutInflation = Math.round(solveSip(baseTarget));

  let bal = Math.max(0, existingSavings);
  let inv = Math.max(0, existingSavings);
  const yearlySchedule: YearlyBreakdownRow[] = [];
  for (let y = 1; y <= yrs; y += 1) {
    for (let m = 1; m <= 12; m += 1) {
      bal = (bal + requiredMonthlySip) * (1 + rMonthly);
      inv += requiredMonthlySip;
    }
    yearlySchedule.push({
      year: y,
      invested: Math.round(inv),
      interestOrGain: Math.max(0, Math.round(bal - inv)),
      balance: Math.round(bal),
    });
  }

  return {
    yearsToGoal: yrs,
    baseTarget: Math.round(baseTarget),
    inflationAdjustedTarget,
    futureValueOfExisting,
    netGapTarget: Math.max(0, inflationAdjustedTarget - futureValueOfExisting),
    requiredMonthlySip,
    requiredSipWithoutInflation,
    totalSipInvested: Math.round(requiredMonthlySip * months),
    wealthGain: Math.max(0, Math.round(bal - inv)),
    yearlySchedule,
  };
}

export interface RetirementResult {
  yearsToRetire: number;
  retirementYears: number;
  monthlyExpenseAtRetirement: number;
  requiredCorpus: number;
  futureValueOfExisting: number;
  netGapCorpus: number;
  monthlySipNeeded: number;
  yearlySchedule: YearlyBreakdownRow[];
}

export function calcRetirement(
  currentAge: number,
  retireAge: number,
  lifeExpectancy: number,
  monthlyExpenseToday: number,
  inflationPct: number,
  preReturnPct: number,
  postReturnPct: number,
  existingSavings: number
): RetirementResult {
  const yearsToRetire = Math.max(1, Math.min(45, Math.round(retireAge - currentAge)));
  const retirementYears = Math.max(5, Math.min(45, Math.round(lifeExpectancy - retireAge)));
  const inf = Math.max(0, inflationPct) / 100;
  const rPreAnnual = Math.max(0, preReturnPct) / 100;
  const rPostAnnual = Math.max(0, postReturnPct) / 100;

  const monthlyExpenseAtRetirement = Math.round(
    Math.max(0, monthlyExpenseToday) * Math.pow(1 + inf, yearsToRetire)
  );
  const annualExpAtRetire = monthlyExpenseAtRetirement * 12;

  // Real rate of return during retirement (Fisher equation)
  const realRate = (1 + rPostAnnual) / (1 + inf) - 1;
  let requiredCorpus = 0;
  if (Math.abs(realRate) < 0.0001) {
    requiredCorpus = annualExpAtRetire * retirementYears;
  } else {
    requiredCorpus =
      annualExpAtRetire *
      ((1 - Math.pow(1 + realRate, -retirementYears)) / realRate) *
      (1 + realRate);
  }
  requiredCorpus = Math.round(Math.max(0, requiredCorpus));

  const futureValueOfExisting = Math.round(
    Math.max(0, existingSavings) * Math.pow(1 + rPreAnnual, yearsToRetire)
  );
  const netGapCorpus = Math.max(0, requiredCorpus - futureValueOfExisting);

  const rPreM = rPreAnnual / 12;
  const months = yearsToRetire * 12;
  const monthlySipNeeded =
    netGapCorpus <= 0
      ? 0
      : Math.round(
          rPreM === 0
            ? netGapCorpus / months
            : netGapCorpus / (((Math.pow(1 + rPreM, months) - 1) / rPreM) * (1 + rPreM))
        );

  let bal = Math.max(0, existingSavings);
  let inv = Math.max(0, existingSavings);
  const yearlySchedule: YearlyBreakdownRow[] = [];
  for (let y = 1; y <= yearsToRetire; y += 1) {
    for (let m = 1; m <= 12; m += 1) {
      bal = (bal + monthlySipNeeded) * (1 + rPreM);
      inv += monthlySipNeeded;
    }
    yearlySchedule.push({
      year: y,
      invested: Math.round(inv),
      interestOrGain: Math.max(0, Math.round(bal - inv)),
      balance: Math.round(bal),
    });
  }

  return {
    yearsToRetire,
    retirementYears,
    monthlyExpenseAtRetirement,
    requiredCorpus,
    futureValueOfExisting,
    netGapCorpus,
    monthlySipNeeded,
    yearlySchedule,
  };
}

export interface RuleOf72Result {
  ruleOf72Years: number;
  exactDoublingYears: number;
  exactQuadruplingYears: number;
  exactTenXYears: number;
  doubledValue: number;
  rateMatrix: {
    rate: number;
    yearsToDouble: number;
    yearsTo10x: number;
    valueIn15Y: number;
  }[];
}

export function calcRuleOf72(annualReturnPct: number, principal: number): RuleOf72Result {
  const r = Math.max(0.5, annualReturnPct);
  const p = Math.max(0, principal);
  const ruleOf72Years = Number((72 / r).toFixed(2));
  const exactDoublingYears = Number((Math.log(2) / Math.log(1 + r / 100)).toFixed(2));
  const exactQuadruplingYears = Number((Math.log(4) / Math.log(1 + r / 100)).toFixed(2));
  const exactTenXYears = Number((Math.log(10) / Math.log(1 + r / 100)).toFixed(2));

  const rateMatrix = [6, 8, 10, 12, 15, 18, 24].map((rate) => ({
    rate,
    yearsToDouble: Number((Math.log(2) / Math.log(1 + rate / 100)).toFixed(1)),
    yearsTo10x: Number((Math.log(10) / Math.log(1 + rate / 100)).toFixed(1)),
    valueIn15Y: Math.round(p * Math.pow(1 + rate / 100, 15)),
  }));

  return {
    ruleOf72Years,
    exactDoublingYears,
    exactQuadruplingYears,
    exactTenXYears,
    doubledValue: Math.round(p * 2),
    rateMatrix,
  };
}

export interface RentVsBuyResult {
  monthlyEmi: number;
  downPayment: number;
  buyPropertyValue: number;
  buyTotalPaid: number;
  buyNetWealth: number;
  rentTotalPaid: number;
  rentInvestmentCorpus: number;
  winner: 'buy' | 'rent' | 'tie';
  wealthDifference: number;
  yearlySchedule: {
    year: number;
    buyWealth: number;
    rentWealth: number;
  }[];
}

export function calcRentVsBuy(
  homePrice: number,
  downPaymentPct: number,
  loanRatePct: number,
  loanTenureYears: number,
  monthlyRent: number,
  rentEscalationPct: number,
  propertyAppreciationPct: number,
  investReturnPct: number,
  horizonYears: number
): RentVsBuyResult {
  const price = Math.max(500000, homePrice);
  const dpPct = Math.max(5, Math.min(80, downPaymentPct)) / 100;
  const downPayment = Math.round(price * dpPct);
  const loanAmt = Math.max(0, price - downPayment);
  const emiMonths = Math.max(12, Math.round(loanTenureYears * 12));
  const rLoanM = Math.max(0, loanRatePct) / 100 / 12;
  const emi =
    loanAmt <= 0
      ? 0
      : rLoanM === 0
        ? loanAmt / emiMonths
        : (loanAmt * rLoanM * Math.pow(1 + rLoanM, emiMonths)) /
          (Math.pow(1 + rLoanM, emiMonths) - 1);

  const yrs = Math.max(1, Math.min(40, Math.round(horizonYears)));
  const propGrowth = Math.max(0, propertyAppreciationPct) / 100;
  const rentGrowth = Math.max(0, rentEscalationPct) / 100;
  const rInvM = Math.max(0, investReturnPct) / 100 / 12;

  let loanBal = loanAmt;
  let buyInvSide = 0; // If rent ever exceeds EMI, buyer invests the surplus
  let rentInvCorpus = downPayment; // Renter invests the saved down payment
  let currRent = Math.max(0, monthlyRent);
  let totalRentPaid = 0;
  let totalBuyPaid = downPayment;
  let propVal = price;

  const yearlySchedule: RentVsBuyResult['yearlySchedule'] = [];

  for (let y = 1; y <= yrs; y += 1) {
    for (let m = 1; m <= 12; m += 1) {
      const mIdx = (y - 1) * 12 + m;
      const activeEmi = mIdx <= emiMonths && loanBal > 0 ? emi : 0;
      if (activeEmi > 0) {
        const interest = loanBal * rLoanM;
        const principal = Math.min(loanBal, activeEmi - interest);
        loanBal = Math.max(0, loanBal - principal);
      }
      totalBuyPaid += activeEmi;
      totalRentPaid += currRent;

      const diff = activeEmi - currRent;
      if (diff >= 0) {
        rentInvCorpus = (rentInvCorpus + diff) * (1 + rInvM);
        buyInvSide = buyInvSide * (1 + rInvM);
      } else {
        rentInvCorpus = rentInvCorpus * (1 + rInvM);
        buyInvSide = (buyInvSide + Math.abs(diff)) * (1 + rInvM);
      }
    }
    propVal = propVal * (1 + propGrowth);
    currRent = currRent * (1 + rentGrowth);

    yearlySchedule.push({
      year: y,
      buyWealth: Math.round(propVal - loanBal + buyInvSide),
      rentWealth: Math.round(rentInvCorpus),
    });
  }

  const buyNetWealth = Math.round(propVal - loanBal + buyInvSide);
  const rentInvestmentCorpus = Math.round(rentInvCorpus);
  const wealthDifference = Math.abs(buyNetWealth - rentInvestmentCorpus);
  const winner: RentVsBuyResult['winner'] =
    wealthDifference < 50000
      ? 'tie'
      : buyNetWealth > rentInvestmentCorpus
        ? 'buy'
        : 'rent';

  return {
    monthlyEmi: Math.round(emi),
    downPayment,
    buyPropertyValue: Math.round(propVal),
    buyTotalPaid: Math.round(totalBuyPaid),
    buyNetWealth,
    rentTotalPaid: Math.round(totalRentPaid),
    rentInvestmentCorpus,
    winner,
    wealthDifference,
    yearlySchedule,
  };
}

export interface SsyResult extends DepositResult {
  maturityAge: number;
  depositYears: number;
  maturityYears: number;
}

export function calcSsy(
  yearlyDeposit: number,
  girlCurrentAge: number,
  interestRatePct = 8.2
): SsyResult {
  const deposit = Math.max(250, Math.min(150000, yearlyDeposit));
  const r = Math.max(0, interestRatePct) / 100;
  const depositYears = 15;
  const maturityYears = 21;
  let balance = 0;
  let totalDeposited = 0;
  const yearlySchedule: YearlyBreakdownRow[] = [];

  for (let y = 1; y <= maturityYears; y += 1) {
    const contrib = y <= depositYears ? deposit : 0;
    balance = (balance + contrib) * (1 + r);
    totalDeposited += contrib;
    yearlySchedule.push({
      year: y,
      invested: Math.round(totalDeposited),
      interestOrGain: Math.max(0, Math.round(balance - totalDeposited)),
      balance: Math.round(balance),
    });
  }

  const maturityValue = Math.round(balance);
  return {
    totalDeposited: Math.round(totalDeposited),
    interestEarned: Math.max(0, maturityValue - Math.round(totalDeposited)),
    maturityValue,
    maturityAge: Math.round(girlCurrentAge + maturityYears),
    depositYears,
    maturityYears,
    yearlySchedule,
  };
}

