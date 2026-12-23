import type { BankAccount, Loan, SmartMoneyDatabase, Transaction } from '../types/finance';

export function isPettyCashOrProfessionalAccount(acc?: BankAccount): boolean {
  if (!acc) return false;
  return acc.accountType === 'petty_cash' || acc.accountScope === 'professional';
}

export function getTransactionAccountScope(
  tx: Transaction,
  accounts: BankAccount[]
): 'personal' | 'professional' {
  if (tx.accountScope === 'personal' || tx.accountScope === 'professional') {
    return tx.accountScope;
  }
  const acc = accounts.find((a) => a.id === tx.accountId);
  return isPettyCashOrProfessionalAccount(acc) ? 'professional' : 'personal';
}

export interface AmortizationRow {
  installmentNo: number;
  date: string; // YYYY-MM-DD
  openingBalance: number;
  emi: number;
  principal: number;
  interest: number;
  prepayment: number;
  closingBalance: number;
  isPaid: boolean;
}

export interface LoanSummaryMetrics {
  emi: number;
  outstandingPrincipal: number;
  principalRepaid: number;
  totalInterestPayable: number;
  interestPaidSoFar: number;
  remainingInterest: number;
  remainingEmis: number;
  estimatedClosureDate: string;
  nextEmiDate: string;
  schedule: AmortizationRow[];
}

export function calculateMonthlyEMI(
  principal: number,
  annualRatePct: number,
  tenureMonths: number
): number {
  if (principal <= 0 || tenureMonths <= 0) return 0;
  const r = annualRatePct / 12 / 100;
  if (r === 0) return Math.round(principal / tenureMonths);
  const factor = Math.pow(1 + r, tenureMonths);
  return Math.round((principal * r * factor) / (factor - 1));
}

function addMonthsISO(isoDate: string, monthsToAdd: number, targetDay?: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const base = new Date(y || 2025, (m || 1) - 1 + monthsToAdd, 1);
  const lastDay = new Date(base.getFullYear(), base.getMonth() + 1, 0).getDate();
  const day = Math.min(targetDay || d || 5, lastDay);
  const mm = String(base.getMonth() + 1).padStart(2, '0');
  const dd = String(day).padStart(2, '0');
  return `${base.getFullYear()}-${mm}-${dd}`;
}

export function generateLoanMetrics(
  loan: Loan,
  extraMonthlyPrepayment = 0,
  lumpsumPrepayment = 0
): LoanSummaryMetrics {
  const r = loan.interestRateAnnual / 12 / 100;
  const computedEmi =
    loan.emiAmount > 0
      ? loan.emiAmount
      : calculateMonthlyEMI(loan.principalAmount, loan.interestRateAnnual, loan.tenureMonths);

  const schedule: AmortizationRow[] = [];
  let balance = loan.principalAmount;
  let totalInterest = 0;
  let interestPaidSoFar = 0;
  let principalRepaid = 0;

  const maxIterations = Math.max(loan.tenureMonths * 2, 480);

  for (let i = 1; i <= maxIterations && balance > 0.5; i += 1) {
    const isPaid = i <= loan.emisPaid;
    const opening = balance;
    const interest = Math.round(opening * r);
    const basePrincipal = Math.min(opening, Math.max(0, computedEmi - interest));
    const emiActual = Math.min(opening + interest, computedEmi);

    let prepayment = 0;
    if (!isPaid) {
      if (i === loan.emisPaid + 1 && lumpsumPrepayment > 0) {
        prepayment += Math.min(opening - basePrincipal, lumpsumPrepayment);
      }
      if (extraMonthlyPrepayment > 0) {
        prepayment += Math.min(opening - basePrincipal - prepayment, extraMonthlyPrepayment);
      }
    } else if (i === loan.emisPaid && loan.prepaymentsTotal > 0) {
      prepayment = Math.min(opening - basePrincipal, loan.prepaymentsTotal);
    }

    const closing = Math.max(0, Math.round(opening - basePrincipal - prepayment));
    const rowDate = addMonthsISO(loan.startDate, i - 1, loan.emiDay);

    schedule.push({
      installmentNo: i,
      date: rowDate,
      openingBalance: Math.round(opening),
      emi: Math.round(emiActual),
      principal: Math.round(basePrincipal),
      interest,
      prepayment: Math.round(prepayment),
      closingBalance: closing,
      isPaid,
    });

    totalInterest += interest;
    if (isPaid) {
      interestPaidSoFar += interest;
      principalRepaid += basePrincipal + prepayment;
    }
    balance = closing;
  }

  const paidRows = schedule.filter((row) => row.isPaid);
  const unpaidRows = schedule.filter((row) => !row.isPaid);

  const outstandingPrincipal =
    unpaidRows.length > 0
      ? unpaidRows[0].openingBalance
      : paidRows.length > 0
        ? paidRows[paidRows.length - 1].closingBalance
        : loan.outstandingPrincipal;

  const lastRow = schedule[schedule.length - 1];
  const nextRow = unpaidRows[0];

  return {
    emi: computedEmi,
    outstandingPrincipal: Math.max(0, Math.round(outstandingPrincipal)),
    principalRepaid: Math.max(0, Math.round(loan.principalAmount - outstandingPrincipal)),
    totalInterestPayable: Math.round(totalInterest),
    interestPaidSoFar: Math.round(interestPaidSoFar),
    remainingInterest: Math.max(0, Math.round(totalInterest - interestPaidSoFar)),
    remainingEmis: unpaidRows.length,
    estimatedClosureDate: lastRow?.date || loan.startDate,
    nextEmiDate: nextRow?.date || lastRow?.date || loan.startDate,
    schedule,
  };
}

export interface PrepaymentComparisonResult {
  baselineRemainingInterest: number;
  baselineRemainingMonths: number;
  prepayRemainingInterest: number;
  prepayRemainingMonths: number;
  interestSaved: number;
  monthsSaved: number;
  estimatedInvestmentCorpus: number;
  estimatedInvestmentGain: number;
  totalCashOutflowExtra: number;
  recommendation: string;
}

export function comparePrepaymentVsInvestment(
  loan: Loan,
  extraMonthlyAmount: number,
  lumpsumAmount: number,
  expectedAnnualReturnPct: number
): PrepaymentComparisonResult {
  const baseline = generateLoanMetrics(loan, 0, 0);
  const withPrepay = generateLoanMetrics(loan, extraMonthlyAmount, lumpsumAmount);

  const interestSaved = Math.max(0, baseline.remainingInterest - withPrepay.remainingInterest);
  const monthsSaved = Math.max(0, baseline.remainingEmis - withPrepay.remainingEmis);

  const horizonMonths = Math.max(1, baseline.remainingEmis);
  const monthlyRate = expectedAnnualReturnPct / 12 / 100;

  let corpus = lumpsumAmount;
  for (let m = 1; m <= horizonMonths; m += 1) {
    corpus = (corpus + extraMonthlyAmount) * (1 + monthlyRate);
  }

  const totalExtraInvested = lumpsumAmount + extraMonthlyAmount * horizonMonths;
  const investmentGain = Math.max(0, Math.round(corpus - totalExtraInvested));

  let recommendation = '';
  if (expectedAnnualReturnPct > loan.interestRateAnnual + 1.5) {
    recommendation = `Expected investment CAGR (${expectedAnnualReturnPct}%) exceeds loan rate (${loan.interestRateAnnual}%). Investing could generate ${Math.round(investmentGain - interestSaved).toLocaleString('en-IN')} more wealth over the tenure, though prepayment guarantees risk-free debt freedom ${monthsSaved} months sooner.`;
  } else {
    recommendation = `Prepaying delivers a guaranteed ${loan.interestRateAnnual}% tax-free return by saving interest and eliminating debt ${monthsSaved} months early.`;
  }

  return {
    baselineRemainingInterest: baseline.remainingInterest,
    baselineRemainingMonths: baseline.remainingEmis,
    prepayRemainingInterest: withPrepay.remainingInterest,
    prepayRemainingMonths: withPrepay.remainingEmis,
    interestSaved,
    monthsSaved,
    estimatedInvestmentCorpus: Math.round(corpus),
    estimatedInvestmentGain: investmentGain,
    totalCashOutflowExtra: Math.round(totalExtraInvested),
    recommendation,
  };
}

export function calculateSteppedSIPProjection(
  monthlySip: number,
  annualReturnPct: number,
  years: number,
  annualStepUpPct = 0
): { totalInvested: number; estimatedCorpus: number; estimatedGain: number; yearlyPoints: { year: number; invested: number; value: number }[] } {
  const monthlyRate = annualReturnPct / 12 / 100;
  let currentSip = monthlySip;
  let corpus = 0;
  let totalInvested = 0;
  const yearlyPoints: { year: number; invested: number; value: number }[] = [];

  for (let yr = 1; yr <= years; yr += 1) {
    for (let m = 1; m <= 12; m += 1) {
      corpus = (corpus + currentSip) * (1 + monthlyRate);
      totalInvested += currentSip;
    }
    yearlyPoints.push({
      year: yr,
      invested: Math.round(totalInvested),
      value: Math.round(corpus),
    });
    currentSip = currentSip * (1 + annualStepUpPct / 100);
  }

  return {
    totalInvested: Math.round(totalInvested),
    estimatedCorpus: Math.round(corpus),
    estimatedGain: Math.max(0, Math.round(corpus - totalInvested)),
    yearlyPoints,
  };
}

export interface RecurringAlertInsight {
  merchant: string;
  occurrences: number;
  averageAmount: number;
  category: string;
  isSubscriptionCandidate: boolean;
}

export function detectRecurringAndAnomalies(transactions: Transaction[]): {
  recurring: RecurringAlertInsight[];
  unusualIds: Set<string>;
} {
  const debits = transactions.filter((t) => t.type === 'debit');
  const byMerchant = new Map<string, Transaction[]>();
  const byCategory = new Map<string, number[]>();

  for (const tx of debits) {
    const key = tx.merchant.trim().toLowerCase();
    const list = byMerchant.get(key) ?? [];
    list.push(tx);
    byMerchant.set(key, list);

    const catList = byCategory.get(tx.category) ?? [];
    catList.push(tx.amount);
    byCategory.set(tx.category, catList);
  }

  const recurring: RecurringAlertInsight[] = [];
  byMerchant.forEach((list) => {
    if (list.length >= 2) {
      const avg = Math.round(list.reduce((s, item) => s + item.amount, 0) / list.length);
      const isConsistent = list.every((t) => Math.abs(t.amount - avg) <= Math.max(150, avg * 0.15));
      if (isConsistent) {
        const subKeywords = ['netflix', 'spotify', 'prime', 'hotstar', 'youtube', 'icloud', 'gym', 'broadband', 'airtel', 'jio', 'sip', 'emi'];
        const isSub =
          subKeywords.some((k) => list[0].merchant.toLowerCase().includes(k)) ||
          list[0].category === 'Entertainment' ||
          list[0].category === 'Mobile & Internet';
        recurring.push({
          merchant: list[0].merchant,
          occurrences: list.length,
          averageAmount: avg,
          category: list[0].category,
          isSubscriptionCandidate: isSub,
        });
      }
    }
  });

  const unusualIds = new Set<string>();
  byCategory.forEach((amounts, category) => {
    if (amounts.length < 3 || category.includes('EMI') || category === 'Investment / SIP') return;
    const sorted = [...amounts].sort((a, b) => a - b);
    const median = sorted[Math.floor(sorted.length / 2)];
    for (const tx of debits) {
      if (tx.category === category && tx.amount > Math.max(median * 2.4, 8000)) {
        unusualIds.add(tx.id);
      }
    }
  });

  return { recurring, unusualIds };
}

export interface DashboardKPIs {
  monthKey: string;
  monthlyIncome: number;
  monthlyExpenses: number;
  monthlyInvestments: number;
  monthlyEmisPaid: number;
  monthlySavings: number;
  cashBalance: number;
  totalInvested: number;
  totalInvestmentValue: number;
  totalInvestmentGain: number;
  totalInvestmentReturnPct: number;
  mutualFundValue: number;
  stockEtfValue: number;
  cryptoValue: number;
  monthlySipCommitment: number;
  totalOutstandingLoans: number;
  totalLoanPrincipalRepaid: number;
  monthlyEmiCommitment: number;
  estimatedNetWorth: number;
  budgetAllocated: number;
  budgetRemaining: number;
  budgetUtilizationPct: number;
  savingsRatioPct: number;
  expenseToIncomePct: number;
  debtToIncomePct: number;
  investmentAllocationPct: number;
  emergencyFundMonths: number;
  pettyCashBalance: number;
  pendingReimbursements: number;
  pendingReimbursementCount: number;
  reimbursedTotal: number;
}

export function isPettyCashAccountTransaction(
  tx: Transaction,
  accounts: BankAccount[]
): boolean {
  const acc = accounts.find((a) => a.id === tx.accountId);
  return acc?.accountType === 'petty_cash';
}

export function computeDashboardKPIs(db: SmartMoneyDatabase, monthKey: string): DashboardKPIs {
  const monthTxs = db.transactions.filter((t) => t.date.startsWith(monthKey));
  const accountById = new Map(db.bankAccounts.map((a) => [a.id, a]));
  const isPettyCashFundedTx = (t: Transaction) => {
    const acc = accountById.get(t.accountId);
    return acc?.accountType === 'petty_cash';
  };

  const txCredits = monthTxs
    .filter((t) => t.type === 'credit' && !isPettyCashFundedTx(t))
    .reduce((sum, t) => sum + t.amount, 0);
  const manualIncome = db.incomeRecords
    .filter((inc) => inc.date.startsWith(monthKey))
    .reduce((sum, inc) => sum + inc.amount, 0);
  const monthlyIncome = Math.max(txCredits, manualIncome);

  const monthDebits = monthTxs.filter((t) => t.type === 'debit' && !isPettyCashFundedTx(t));
  const monthlyInvestments = monthDebits
    .filter((t) => t.category === 'Investment / SIP')
    .reduce((sum, t) => sum + t.amount, 0);
  const monthlyEmisPaid = monthDebits
    .filter((t) => t.category === 'Home Loan EMI' || t.category === 'Vehicle EMI')
    .reduce((sum, t) => sum + t.amount, 0);
  const monthlyExpenses = monthDebits
    .filter((t) => t.category !== 'Investment / SIP')
    .reduce((sum, t) => sum + t.amount, 0);

  const monthlySavings = monthlyIncome - monthlyExpenses - monthlyInvestments;

  const cashBalance = db.bankAccounts
    .filter((acc) => !isPettyCashOrProfessionalAccount(acc))
    .reduce(
      (sum, acc) => (acc.accountType === 'credit_card' ? sum - Math.abs(acc.balance) : sum + acc.balance),
      0
    );

  const pettyCashBalance = db.bankAccounts
    .filter((acc) => isPettyCashOrProfessionalAccount(acc))
    .reduce(
      (sum, acc) => (acc.accountType === 'credit_card' ? sum - Math.abs(acc.balance) : sum + acc.balance),
      0
    );

  const pendingClaims = db.transactions.filter(
    (t) => t.type === 'debit' && t.reimbursementStatus === 'pending'
  );
  const pendingReimbursements = pendingClaims.reduce((sum, t) => sum + t.amount, 0);
  const pendingReimbursementCount = pendingClaims.length;
  const reimbursedTotal = db.transactions
    .filter((t) => t.type === 'debit' && t.reimbursementStatus === 'reimbursed')
    .reduce((sum, t) => sum + t.amount, 0);

  const stockList = db.stockHoldings || [];
  const cryptoList = db.cryptoHoldings || [];
  const mfInvested = db.mutualFunds.reduce((sum, f) => sum + f.investedAmount, 0);
  const mfValue = db.mutualFunds.reduce((sum, f) => sum + f.currentValue, 0);
  const stocksInvested = stockList.reduce((sum, s) => sum + s.quantity * s.avgBuyPrice, 0);
  const stocksValue = stockList.reduce((sum, s) => sum + s.quantity * s.currentPrice, 0);
  const cryptoInvested = cryptoList.reduce((sum, c) => sum + c.quantity * c.avgBuyPrice, 0);
  const cryptoValue = cryptoList.reduce((sum, c) => sum + c.quantity * c.currentPrice, 0);

  const totalInvested = mfInvested + stocksInvested + cryptoInvested;
  const totalInvestmentValue = mfValue + stocksValue + cryptoValue;
  const totalInvestmentGain = totalInvestmentValue - totalInvested;
  const totalInvestmentReturnPct =
    totalInvested > 0 ? Number(((totalInvestmentGain / totalInvested) * 100).toFixed(2)) : 0;

  const monthlySipCommitment = db.sipRecords
    .filter((s) => s.status === 'active')
    .reduce((sum, s) => sum + s.monthlyAmount, 0);

  let totalOutstandingLoans = 0;
  let totalLoanPrincipalRepaid = 0;
  let monthlyEmiCommitment = 0;

  for (const loan of db.loans) {
    const metrics = generateLoanMetrics(loan);
    totalOutstandingLoans += metrics.outstandingPrincipal;
    totalLoanPrincipalRepaid += metrics.principalRepaid;
    if (metrics.remainingEmis > 0) {
      monthlyEmiCommitment += metrics.emi;
    }
  }

  const estimatedNetWorth = cashBalance + totalInvestmentValue - totalOutstandingLoans;

  const activeBudget =
    db.monthlyBudgets.find((b) => b.monthKey === monthKey) ?? db.monthlyBudgets[0];
  const budgetAllocated = activeBudget
    ? activeBudget.allocations.reduce((sum, a) => sum + a.plannedAmount, 0)
    : 0;

  const totalOutflowAllDebits = monthDebits.reduce((sum, t) => sum + t.amount, 0);
  const budgetRemaining = budgetAllocated - totalOutflowAllDebits;
  const budgetUtilizationPct =
    budgetAllocated > 0 ? Math.round((totalOutflowAllDebits / budgetAllocated) * 100) : 0;

  const denomIncome = monthlyIncome > 0 ? monthlyIncome : activeBudget?.plannedIncome || 1;
  const savingsRatioPct = Math.round(((monthlyIncome - monthlyExpenses) / denomIncome) * 100);
  const expenseToIncomePct = Math.round((monthlyExpenses / denomIncome) * 100);
  const debtToIncomePct = Math.round((monthlyEmiCommitment / denomIncome) * 100);
  const investmentAllocationPct = Math.round((monthlySipCommitment / denomIncome) * 100);

  const emergencyBucket =
    cashBalance +
    db.mutualFunds
      .filter((f) => f.assetClass === 'Debt')
      .reduce((s, f) => s + f.currentValue, 0);
  const monthlyBurn = Math.max(15000, monthlyExpenses || 40000);
  const emergencyFundMonths = Number((emergencyBucket / monthlyBurn).toFixed(1));

  return {
    monthKey,
    monthlyIncome,
    monthlyExpenses,
    monthlyInvestments,
    monthlyEmisPaid,
    monthlySavings,
    cashBalance,
    totalInvested,
    totalInvestmentValue,
    totalInvestmentGain,
    totalInvestmentReturnPct,
    mutualFundValue: mfValue,
    stockEtfValue: stocksValue,
    cryptoValue,
    monthlySipCommitment,
    totalOutstandingLoans,
    totalLoanPrincipalRepaid,
    monthlyEmiCommitment,
    estimatedNetWorth,
    budgetAllocated,
    budgetRemaining,
    budgetUtilizationPct,
    savingsRatioPct,
    expenseToIncomePct,
    debtToIncomePct,
    investmentAllocationPct,
    emergencyFundMonths,
    pettyCashBalance,
    pendingReimbursements,
    pendingReimbursementCount,
    reimbursedTotal,
  };
}
