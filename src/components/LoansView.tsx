import { useMemo, useState } from 'react';
import {
  Calculator,
  CheckCircle2,
  Landmark,
  Plus,
  Scale,
  Trash2,
} from 'lucide-react';
import type { Loan, LoanType, SmartMoneyDatabase } from '../types/finance';
import {
  calculateMonthlyEMI,
  comparePrepaymentVsInvestment,
  generateLoanMetrics,
} from '../utils/financeMath';
import { createId, formatDateDDMMYYYY, formatINR, getTodayISO } from '../utils/formatters';
import { DonutChart } from './Charts';

interface LoansViewProps {
  db: SmartMoneyDatabase;
  masked: boolean;
  onAddLoan: (loan: Loan) => void;
  onUpdateLoan: (loan: Loan) => void;
  onDeleteLoan: (loanId: string) => void;
}

const LOAN_TYPES: LoanType[] = [
  'Home Loan',
  'Car Loan',
  'Personal Loan',
  'Other Liability',
];

export function LoansView({
  db,
  masked,
  onAddLoan,
  onUpdateLoan,
  onDeleteLoan,
}: LoansViewProps) {
  const [subTab, setSubTab] = useState<'active' | 'calculator' | 'compare'>('active');
  const [selectedLoanId, setSelectedLoanId] = useState<string>(db.loans[0]?.id || '');

  // Add Loan Form
  const [showAddLoan, setShowAddLoan] = useState(false);
  const [lName, setLName] = useState('');
  const [lType, setLType] = useState<LoanType>('Home Loan');
  const [lLender, setLLender] = useState('');
  const [lPrincipal, setLPrincipal] = useState('1500000');
  const [lRate, setLRate] = useState('8.6');
  const [lTenure, setLTenure] = useState('180');
  const [lEmisPaid, setLEmisPaid] = useState('0');
  const [lStartDate, setLStartDate] = useState(getTodayISO());

  // Standalone EMI Calculator
  const [calcPrincipal, setCalcPrincipal] = useState(2500000);
  const [calcRate, setCalcRate] = useState(8.75);
  const [calcTenureYears, setCalcTenureYears] = useState(15);

  // Prepayment vs Investment Simulator
  const [extraMonthly, setExtraMonthly] = useState(5000);
  const [lumpsumPrepay, setLumpsumPrepay] = useState(50000);
  const [expectedSipReturn, setExpectedSipReturn] = useState(12);

  // Record quick prepayment
  const [prepayInput, setPrepayInput] = useState('');

  const selectedLoan = useMemo(
    () => db.loans.find((l) => l.id === selectedLoanId) || db.loans[0] || null,
    [db.loans, selectedLoanId]
  );

  const selectedMetrics = useMemo(
    () => (selectedLoan ? generateLoanMetrics(selectedLoan) : null),
    [selectedLoan]
  );

  const totals = useMemo(() => {
    let outstanding = 0;
    let monthlyEmi = 0;
    let repaid = 0;
    let remainingInterest = 0;
    db.loans.forEach((loan) => {
      const m = generateLoanMetrics(loan);
      outstanding += m.outstandingPrincipal;
      repaid += m.principalRepaid;
      remainingInterest += m.remainingInterest;
      if (m.remainingEmis > 0) monthlyEmi += m.emi;
    });
    return { outstanding, monthlyEmi, repaid, remainingInterest };
  }, [db.loans]);

  const calcResult = useMemo(() => {
    const months = calcTenureYears * 12;
    const emi = calculateMonthlyEMI(calcPrincipal, calcRate, months);
    const totalPayable = emi * months;
    const totalInterest = Math.max(0, totalPayable - calcPrincipal);
    return { emi, totalPayable, totalInterest, months };
  }, [calcPrincipal, calcRate, calcTenureYears]);

  const comparison = useMemo(() => {
    if (!selectedLoan) return null;
    return comparePrepaymentVsInvestment(
      selectedLoan,
      extraMonthly,
      lumpsumPrepay,
      expectedSipReturn
    );
  }, [selectedLoan, extraMonthly, lumpsumPrepay, expectedSipReturn]);

  // Matched SMS EMI transactions for the selected loan
  const matchedSmsCount = useMemo(() => {
    if (!selectedLoan) return 0;
    return db.transactions.filter(
      (t) =>
        t.type === 'debit' &&
        (t.linkedLoanId === selectedLoan.id ||
          ((t.category === 'Home Loan EMI' || t.category === 'Vehicle EMI') &&
            Math.abs(t.amount - selectedLoan.emiAmount) <= 500))
    ).length;
  }, [db.transactions, selectedLoan]);

  const handleCreateLoan = (e: React.FormEvent) => {
    e.preventDefault();
    const p = Number(lPrincipal);
    const r = Number(lRate);
    const n = Number(lTenure);
    if (!lName.trim() || p <= 0 || n <= 0) return;

    const emi = calculateMonthlyEMI(p, r, n);
    const now = new Date().toISOString();
    const newLoan: Loan = {
      id: createId('loan'),
      userId: db.users[0]?.id || 'usr_local_owner',
      name: lName.trim(),
      loanType: lType,
      lender: lLender.trim() || 'Bank',
      principalAmount: p,
      interestRateAnnual: r,
      tenureMonths: n,
      emiAmount: emi,
      startDate: lStartDate,
      emisPaid: Math.max(0, Number(lEmisPaid) || 0),
      outstandingPrincipal: p,
      prepaymentsTotal: 0,
      emiDay: Number(lStartDate.split('-')[2]) || 5,
      accountId: db.bankAccounts[0]?.id || '',
      autoMatchSms: true,
      createdAt: now,
      updatedAt: now,
    };

    const m = generateLoanMetrics(newLoan);
    newLoan.outstandingPrincipal = m.outstandingPrincipal;

    onAddLoan(newLoan);
    setSelectedLoanId(newLoan.id);
    setShowAddLoan(false);
    setLName('');
  };

  const handleRecordPrepayment = () => {
    if (!selectedLoan) return;
    const amt = Number(prepayInput);
    if (!amt || amt <= 0) return;
    const updated: Loan = {
      ...selectedLoan,
      prepaymentsTotal: selectedLoan.prepaymentsTotal + amt,
      updatedAt: new Date().toISOString(),
    };
    const m = generateLoanMetrics(updated);
    updated.outstandingPrincipal = m.outstandingPrincipal;
    onUpdateLoan(updated);
    setPrepayInput('');
  };

  const handleIncrementEmiPaid = () => {
    if (!selectedLoan || !selectedMetrics || selectedMetrics.remainingEmis <= 0) return;
    const updated: Loan = {
      ...selectedLoan,
      emisPaid: selectedLoan.emisPaid + 1,
      updatedAt: new Date().toISOString(),
    };
    const m = generateLoanMetrics(updated);
    updated.outstandingPrincipal = m.outstandingPrincipal;
    onUpdateLoan(updated);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100">
            Loans, EMIs & Amortization
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Track Home, Car, and Personal loans with exact amortization and prepayment simulations
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-800 rounded-xl self-start">
          <button
            type="button"
            onClick={() => setSubTab('active')}
            className={`px-3.5 py-2 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 ${
              subTab === 'active'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Active Loans ({db.loans.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('compare')}
            className={`px-3.5 py-2 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 ${
              subTab === 'compare'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <Scale className="w-3.5 h-3.5" />
            Prepay vs Invest
          </button>
          <button
            type="button"
            onClick={() => setSubTab('calculator')}
            className={`px-3.5 py-2 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 ${
              subTab === 'calculator'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <Calculator className="w-3.5 h-3.5" />
            EMI Calculator
          </button>
        </div>
      </div>

      {/* Totals KPI Strip */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 grid grid-cols-2 sm:grid-cols-4 gap-4">
        <div>
          <div className="text-xs text-slate-500 dark:text-slate-400">Total Outstanding</div>
          <div className="mt-1 text-lg font-bold font-mono tabular-nums text-rose-700 dark:text-rose-400">
            {formatINR(totals.outstanding, false, masked)}
          </div>
        </div>
        <div>
          <div className="text-xs text-slate-500 dark:text-slate-400">Monthly EMI Commitment</div>
          <div className="mt-1 text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
            {formatINR(totals.monthlyEmi, false, masked)}
          </div>
        </div>
        <div>
          <div className="text-xs text-slate-500 dark:text-slate-400">Principal Repaid</div>
          <div className="mt-1 text-lg font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
            {formatINR(totals.repaid, false, masked)}
          </div>
        </div>
        <div>
          <div className="text-xs text-slate-500 dark:text-slate-400">Remaining Interest</div>
          <div className="mt-1 text-lg font-bold font-mono tabular-nums text-amber-700 dark:text-amber-400">
            {formatINR(totals.remainingInterest, false, masked)}
          </div>
        </div>
      </section>

      {/* ACTIVE LOANS & AMORTIZATION */}
      {subTab === 'active' && (
        <div className="space-y-6">
          <div className="flex items-center justify-between">
            <div className="flex flex-wrap gap-2">
              {db.loans.map((loan) => (
                <button
                  key={loan.id}
                  type="button"
                  onClick={() => setSelectedLoanId(loan.id)}
                  className={`px-3.5 py-2 rounded-xl text-xs font-medium border transition-colors ${
                    selectedLoan?.id === loan.id
                      ? 'bg-slate-900 text-white border-slate-900 dark:bg-slate-100 dark:text-slate-900'
                      : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  {loan.name}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setShowAddLoan(!showAddLoan)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Loan
            </button>
          </div>

          {showAddLoan && (
            <form
              onSubmit={handleCreateLoan}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs"
            >
              <input
                type="text"
                required
                placeholder="Loan Name (e.g. Home Loan)"
                value={lName}
                onChange={(e) => setLName(e.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
              <select
                value={lType}
                onChange={(e) => setLType(e.target.value as LoanType)}
                className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                {LOAN_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
              <input
                type="text"
                placeholder="Lender Bank"
                value={lLender}
                onChange={(e) => setLLender(e.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
              <input
                type="date"
                value={lStartDate}
                onChange={(e) => setLStartDate(e.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
              <div>
                <label className="text-slate-500 block mb-1">Principal (₹)</label>
                <input
                  type="number"
                  required
                  value={lPrincipal}
                  onChange={(e) => setLPrincipal(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                />
              </div>
              <div>
                <label className="text-slate-500 block mb-1">Interest Rate (% p.a.)</label>
                <input
                  type="number"
                  step="0.05"
                  required
                  value={lRate}
                  onChange={(e) => setLRate(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                />
              </div>
              <div>
                <label className="text-slate-500 block mb-1">Tenure (Months)</label>
                <input
                  type="number"
                  required
                  value={lTenure}
                  onChange={(e) => setLTenure(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                />
              </div>
              <div>
                <label className="text-slate-500 block mb-1">EMIs Already Paid</label>
                <input
                  type="number"
                  value={lEmisPaid}
                  onChange={(e) => setLEmisPaid(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                />
              </div>
              <div className="sm:col-span-2 lg:col-span-4 flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddLoan(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-emerald-600 text-white font-semibold"
                >
                  Save Loan
                </button>
              </div>
            </form>
          )}

          {selectedLoan && selectedMetrics ? (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <section className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {selectedLoan.loanType} · {selectedLoan.lender}
                    </div>
                    <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100 mt-0.5">
                      {selectedLoan.name}
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => onDeleteLoan(selectedLoan.id)}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600"
                    title="Delete loan"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>

                <DonutChart
                  slices={[
                    {
                      label: 'Principal Repaid',
                      value: selectedMetrics.principalRepaid,
                      color: '#059669',
                    },
                    {
                      label: 'Outstanding Principal',
                      value: selectedMetrics.outstandingPrincipal,
                      color: '#0284c7',
                    },
                    {
                      label: 'Remaining Interest',
                      value: selectedMetrics.remainingInterest,
                      color: '#d97706',
                    },
                  ]}
                  centerLabel="Monthly EMI"
                  centerValue={formatINR(selectedMetrics.emi, false, masked)}
                  masked={masked}
                />

                <div className="grid grid-cols-2 gap-3 text-xs pt-2 border-t border-slate-100 dark:border-slate-800">
                  <div>
                    <span className="text-slate-500">Interest Rate</span>
                    <div className="font-mono font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                      {selectedLoan.interestRateAnnual}% p.a.
                    </div>
                  </div>
                  <div>
                    <span className="text-slate-500">EMIs Paid / Remaining</span>
                    <div className="font-mono font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                      {selectedLoan.emisPaid} / {selectedMetrics.remainingEmis} left
                    </div>
                  </div>
                  <div>
                    <span className="text-slate-500">Next EMI Due</span>
                    <div className="font-mono font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                      {formatDateDDMMYYYY(selectedMetrics.nextEmiDate)}
                    </div>
                  </div>
                  <div>
                    <span className="text-slate-500">Est. Closure Date</span>
                    <div className="font-mono font-semibold text-emerald-700 dark:text-emerald-400 mt-0.5">
                      {formatDateDDMMYYYY(selectedMetrics.estimatedClosureDate)}
                    </div>
                  </div>
                </div>

                <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-3 text-xs">
                  <div className="flex items-center justify-between text-slate-600 dark:text-slate-400">
                    <span className="flex items-center gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                      {matchedSmsCount} SMS EMI debit(s) matched in ledger
                    </span>
                    <button
                      type="button"
                      onClick={handleIncrementEmiPaid}
                      className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 font-medium text-slate-900 dark:text-slate-100"
                    >
                      Mark 1 EMI Paid
                    </button>
                  </div>

                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      placeholder="Prepayment amount (₹)"
                      value={prepayInput}
                      onChange={(e) => setPrepayInput(e.target.value)}
                      className="flex-1 px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                    />
                    <button
                      type="button"
                      onClick={handleRecordPrepayment}
                      className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold"
                    >
                      Record Prepay
                    </button>
                  </div>
                </div>
              </section>

              <section className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6">
                <div className="flex items-center justify-between mb-4">
                  <div>
                    <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                      Amortization Schedule
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      Showing upcoming & recent installments ({selectedMetrics.schedule.length} total months)
                    </p>
                  </div>
                </div>

                <div className="overflow-x-auto max-h-[430px] overflow-y-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead className="sticky top-0 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                      <tr>
                        <th className="py-2 pr-3 font-medium">#</th>
                        <th className="py-2 px-2 font-medium">Date</th>
                        <th className="py-2 px-2 font-medium text-right">EMI</th>
                        <th className="py-2 px-2 font-medium text-right">Principal</th>
                        <th className="py-2 px-2 font-medium text-right">Interest</th>
                        <th className="py-2 px-2 font-medium text-right">Balance</th>
                        <th className="py-2 pl-2 font-medium text-right">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono tabular-nums">
                      {selectedMetrics.schedule
                        .slice(
                          Math.max(0, selectedLoan.emisPaid - 3),
                          selectedLoan.emisPaid + 24
                        )
                        .map((row) => (
                          <tr key={row.installmentNo} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                            <td className="py-2 pr-3 text-slate-500">{row.installmentNo}</td>
                            <td className="py-2 px-2 text-slate-700 dark:text-slate-300 font-sans">
                              {formatDateDDMMYYYY(row.date)}
                            </td>
                            <td className="py-2 px-2 text-right">{formatINR(row.emi, false, masked)}</td>
                            <td className="py-2 px-2 text-right text-emerald-700 dark:text-emerald-400">
                              {formatINR(row.principal, false, masked)}
                            </td>
                            <td className="py-2 px-2 text-right text-amber-700 dark:text-amber-400">
                              {formatINR(row.interest, false, masked)}
                            </td>
                            <td className="py-2 px-2 text-right font-semibold">
                              {formatINR(row.closingBalance, false, masked)}
                            </td>
                            <td className="py-2 pl-2 text-right font-sans">
                              <span
                                className={
                                  row.isPaid
                                    ? 'text-emerald-700 dark:text-emerald-400 font-medium'
                                    : 'text-slate-500 dark:text-slate-400'
                                }
                              >
                                {row.isPaid ? 'Paid' : 'Upcoming'}
                              </span>
                            </td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                </div>
              </section>
            </div>
          ) : (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-10 text-center">
              <Landmark className="w-8 h-8 text-slate-400 mx-auto mb-2" />
              <p className="text-sm text-slate-600 dark:text-slate-400">
                No active loans tracked. Add your Home, Car, or Personal loan to generate schedules.
              </p>
            </div>
          )}
        </div>
      )}

      {/* PREPAYMENT VS INVESTMENT SIMULATOR */}
      {subTab === 'compare' && selectedLoan && comparison && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-6">
          <div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Loan Prepayment vs Mutual Fund Investment Comparator
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Compare using surplus cash to prepay <strong>{selectedLoan.name}</strong> ({selectedLoan.interestRateAnnual}% p.a.) vs investing in a Mutual Fund SIP
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
            <div>
              <label className="text-slate-500 block mb-1">Extra Monthly Surplus (₹)</label>
              <input
                type="number"
                min={0}
                step={500}
                value={extraMonthly}
                onChange={(e) => setExtraMonthly(Math.max(0, Number(e.target.value)))}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
              />
            </div>
            <div>
              <label className="text-slate-500 block mb-1">One-Time Lumpsum (₹)</label>
              <input
                type="number"
                min={0}
                step={5000}
                value={lumpsumPrepay}
                onChange={(e) => setLumpsumPrepay(Math.max(0, Number(e.target.value)))}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
              />
            </div>
            <div>
              <label className="text-slate-500 block mb-1">Expected MF Return (% CAGR)</label>
              <input
                type="number"
                min={1}
                max={25}
                step={0.5}
                value={expectedSipReturn}
                onChange={(e) => setExpectedSipReturn(Math.max(1, Number(e.target.value)))}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 space-y-2">
              <div className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                Scenario A: Prepay Loan
              </div>
              <div className="text-2xl font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                {formatINR(comparison.interestSaved, false, masked)} saved
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                Tenure reduced by <strong>{comparison.monthsSaved} months</strong> (from{' '}
                {comparison.baselineRemainingMonths} to {comparison.prepayRemainingMonths} EMIs)
              </div>
            </div>

            <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 space-y-2">
              <div className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                Scenario B: Invest Surplus @ {expectedSipReturn}% CAGR
              </div>
              <div className="text-2xl font-bold font-mono tabular-nums text-sky-700 dark:text-sky-400">
                +{formatINR(comparison.estimatedInvestmentGain, false, masked)} gain
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                Projected corpus: {formatINR(comparison.estimatedInvestmentCorpus, false, masked)}{' '}
                (pre-tax estimate over {comparison.baselineRemainingMonths} months)
              </div>
            </div>
          </div>

          <p className="text-xs text-slate-700 dark:text-slate-300 bg-slate-50 dark:bg-slate-800/40 rounded-xl p-4 border border-slate-200 dark:border-slate-800">
            {comparison.recommendation}
          </p>
        </section>
      )}

      {/* STANDALONE EMI CALCULATOR */}
      {subTab === 'calculator' && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
          <div className="lg:col-span-6 space-y-4 text-xs">
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Interactive Loan EMI Calculator
            </h3>
            <div>
              <div className="flex justify-between mb-1">
                <span className="text-slate-600 dark:text-slate-400">Loan Amount</span>
                <span className="font-mono font-semibold">{formatINR(calcPrincipal)}</span>
              </div>
              <input
                type="range"
                min={100000}
                max={10000000}
                step={50000}
                value={calcPrincipal}
                onChange={(e) => setCalcPrincipal(Number(e.target.value))}
                className="w-full accent-emerald-600"
              />
            </div>

            <div>
              <div className="flex justify-between mb-1">
                <span className="text-slate-600 dark:text-slate-400">Interest Rate (% p.a.)</span>
                <span className="font-mono font-semibold">{calcRate}%</span>
              </div>
              <input
                type="range"
                min={6}
                max={18}
                step={0.1}
                value={calcRate}
                onChange={(e) => setCalcRate(Number(e.target.value))}
                className="w-full accent-emerald-600"
              />
            </div>

            <div>
              <div className="flex justify-between mb-1">
                <span className="text-slate-600 dark:text-slate-400">Tenure (Years)</span>
                <span className="font-mono font-semibold">
                  {calcTenureYears} yrs ({calcResult.months} EMIs)
                </span>
              </div>
              <input
                type="range"
                min={1}
                max={30}
                step={1}
                value={calcTenureYears}
                onChange={(e) => setCalcTenureYears(Number(e.target.value))}
                className="w-full accent-emerald-600"
              />
            </div>

            <div className="grid grid-cols-3 gap-3 pt-3 border-t border-slate-100 dark:border-slate-800">
              <div>
                <div className="text-slate-500">Monthly EMI</div>
                <div className="text-base font-bold font-mono text-slate-900 dark:text-slate-100 mt-0.5">
                  {formatINR(calcResult.emi)}
                </div>
              </div>
              <div>
                <div className="text-slate-500">Total Interest</div>
                <div className="text-base font-bold font-mono text-amber-700 dark:text-amber-400 mt-0.5">
                  {formatINR(calcResult.totalInterest)}
                </div>
              </div>
              <div>
                <div className="text-slate-500">Total Payable</div>
                <div className="text-base font-bold font-mono text-slate-900 dark:text-slate-100 mt-0.5">
                  {formatINR(calcResult.totalPayable)}
                </div>
              </div>
            </div>
          </div>

          <div className="lg:col-span-6">
            <DonutChart
              slices={[
                { label: 'Principal Amount', value: calcPrincipal, color: '#059669' },
                { label: 'Total Interest', value: calcResult.totalInterest, color: '#d97706' },
              ]}
              centerLabel="Monthly EMI"
              centerValue={formatINR(calcResult.emi)}
            />
          </div>
        </section>
      )}
    </div>
  );
}
