import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarClock,
  Check,
  CheckCircle2,
  CreditCard,
  Droplets,
  Flame,
  GraduationCap,
  Home,
  Landmark,
  Pause,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Trash2,
  Tv,
  Wifi,
  Wrench,
  X,
  Zap,
} from 'lucide-react';
import type {
  RecurringBill,
  RecurringBillCategory,
  RecurringBillFrequency,
  RecurringBillStatus,
  SmartMoneyDatabase,
  Transaction,
} from '../types/finance';
import {
  createId,
  formatDateDDMMYYYY,
  formatINR,
  getTodayISO,
} from '../utils/formatters';

interface BillsViewProps {
  db: SmartMoneyDatabase;
  masked: boolean;
  onUpdateDatabase: (updater: (prev: SmartMoneyDatabase) => SmartMoneyDatabase) => void;
}

type StatusFilter = 'all' | 'due_soon' | 'active' | 'paid' | 'paused' | 'autopay';

interface CategoryMeta {
  id: RecurringBillCategory;
  icon: typeof Zap;
  colorClass: string;
  bgClass: string;
  defaultFreq: RecurringBillFrequency;
  placeholder: string;
}

const BILL_CATEGORIES: CategoryMeta[] = [
  {
    id: 'Electricity',
    icon: Zap,
    colorClass: 'text-amber-600 dark:text-amber-400',
    bgClass: 'bg-amber-500/12',
    defaultFreq: 'monthly',
    placeholder: 'e.g. PGVCL / Tata Power Bill',
  },
  {
    id: 'Water',
    icon: Droplets,
    colorClass: 'text-sky-600 dark:text-sky-400',
    bgClass: 'bg-sky-500/12',
    defaultFreq: 'monthly',
    placeholder: 'e.g. Municipal Water Bill',
  },
  {
    id: 'Gas',
    icon: Flame,
    colorClass: 'text-orange-600 dark:text-orange-400',
    bgClass: 'bg-orange-500/12',
    defaultFreq: 'monthly',
    placeholder: 'e.g. PNG Piped Gas / LPG',
  },
  {
    id: 'Mobile',
    icon: Smartphone,
    colorClass: 'text-indigo-600 dark:text-indigo-400',
    bgClass: 'bg-indigo-500/12',
    defaultFreq: 'monthly',
    placeholder: 'e.g. Jio / Airtel Postpaid',
  },
  {
    id: 'Broadband',
    icon: Wifi,
    colorClass: 'text-cyan-600 dark:text-cyan-400',
    bgClass: 'bg-cyan-500/12',
    defaultFreq: 'monthly',
    placeholder: 'e.g. JioFiber / ACT Broadband',
  },
  {
    id: 'OTT',
    icon: Tv,
    colorClass: 'text-purple-600 dark:text-purple-400',
    bgClass: 'bg-purple-500/12',
    defaultFreq: 'monthly',
    placeholder: 'e.g. Netflix / Prime / Hotstar',
  },
  {
    id: 'School fees',
    icon: GraduationCap,
    colorClass: 'text-teal-600 dark:text-teal-400',
    bgClass: 'bg-teal-500/12',
    defaultFreq: 'quarterly',
    placeholder: 'e.g. Tuition / Term Fees',
  },
  {
    id: 'Rent',
    icon: Home,
    colorClass: 'text-emerald-600 dark:text-emerald-400',
    bgClass: 'bg-emerald-500/12',
    defaultFreq: 'monthly',
    placeholder: 'e.g. Apartment Monthly Rent',
  },
  {
    id: 'Maintenance',
    icon: Wrench,
    colorClass: 'text-slate-600 dark:text-slate-300',
    bgClass: 'bg-slate-500/12',
    defaultFreq: 'monthly',
    placeholder: 'e.g. Society Maintenance',
  },
  {
    id: 'Insurance',
    icon: ShieldCheck,
    colorClass: 'text-emerald-700 dark:text-emerald-400',
    bgClass: 'bg-emerald-500/12',
    defaultFreq: 'annual',
    placeholder: 'e.g. Term / Health Renewal',
  },
  {
    id: 'EMIs',
    icon: Landmark,
    colorClass: 'text-blue-600 dark:text-blue-400',
    bgClass: 'bg-blue-500/12',
    defaultFreq: 'monthly',
    placeholder: 'e.g. Home Loan / Car Loan EMI',
  },
  {
    id: 'Credit card payments',
    icon: CreditCard,
    colorClass: 'text-rose-600 dark:text-rose-400',
    bgClass: 'bg-rose-500/12',
    defaultFreq: 'monthly',
    placeholder: 'e.g. HDFC Millennia Card Bill',
  },
];

const CATEGORY_META_MAP = new Map<RecurringBillCategory, CategoryMeta>(
  BILL_CATEGORIES.map((c) => [c.id, c])
);

const FREQUENCY_LABELS: Record<RecurringBillFrequency, string> = {
  monthly: 'Monthly',
  quarterly: 'Quarterly',
  annual: 'Annual',
};

function toMonthlyEquivalent(amount: number, frequency: RecurringBillFrequency): number {
  const safe = Number(amount) || 0;
  if (frequency === 'quarterly') return safe / 3;
  if (frequency === 'annual') return safe / 12;
  return safe;
}

function daysUntilISO(isoDate: string): number | null {
  if (!isoDate) return null;
  const match = isoDate.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return null;
  const target = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((target.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
}

function nextDueForDay(dueDay: number): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth();
  const clampedToday = Math.min(dueDay, new Date(year, month + 1, 0).getDate());
  let candidate = new Date(year, month, clampedToday);
  const today = new Date(year, month, now.getDate());
  if (candidate < today) {
    const nextMonth = month + 1;
    const targetYear = year + Math.floor(nextMonth / 12);
    const targetMonth = nextMonth % 12;
    const clampedNext = Math.min(dueDay, new Date(targetYear, targetMonth + 1, 0).getDate());
    candidate = new Date(targetYear, targetMonth, clampedNext);
  }
  const mm = String(candidate.getMonth() + 1).padStart(2, '0');
  const dd = String(candidate.getDate()).padStart(2, '0');
  return `${candidate.getFullYear()}-${mm}-${dd}`;
}

function advanceDueDate(
  isoDate: string,
  frequency: RecurringBillFrequency,
  dueDay: number
): string {
  const match = isoDate.match(/^(\d{4})-(\d{2})-(\d{2})/);
  const base = match
    ? new Date(Number(match[1]), Number(match[2]) - 1, 1)
    : new Date(new Date().getFullYear(), new Date().getMonth(), 1);
  const monthsToAdd = frequency === 'annual' ? 12 : frequency === 'quarterly' ? 3 : 1;
  base.setMonth(base.getMonth() + monthsToAdd);
  const maxDay = new Date(base.getFullYear(), base.getMonth() + 1, 0).getDate();
  const day = Math.min(Math.max(1, dueDay || 1), maxDay);
  const mm = String(base.getMonth() + 1).padStart(2, '0');
  const dd = String(day).padStart(2, '0');
  return `${base.getFullYear()}-${mm}-${dd}`;
}

export function BillsView({ db, masked, onUpdateDatabase }: BillsViewProps) {
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [categoryFilter, setCategoryFilter] = useState<'all' | RecurringBillCategory>('all');
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState('');

  // Form state
  const [name, setName] = useState('');
  const [category, setCategory] = useState<RecurringBillCategory>('Electricity');
  const [amount, setAmount] = useState('');
  const [frequency, setFrequency] = useState<RecurringBillFrequency>('monthly');
  const [dueDay, setDueDay] = useState('5');
  const [nextDueDate, setNextDueDate] = useState(() => nextDueForDay(5));
  const [autoPay, setAutoPay] = useState(false);
  const [status, setStatus] = useState<RecurringBillStatus>('active');
  const [formError, setFormError] = useState('');

  // Quick pay & balance deduction modal state
  const [payingBill, setPayingBill] = useState<RecurringBill | null>(null);
  const [payAccountId, setPayAccountId] = useState('');
  const [payDate, setPayDate] = useState(() => getTodayISO());
  const [payDeductBalance, setPayDeductBalance] = useState(true);

  const bills = db.recurringBills || [];

  const showToast = (msg: string) => {
    setFeedback(msg);
    window.setTimeout(() => {
      setFeedback((prev) => (prev === msg ? '' : prev));
    }, 3200);
  };

  const metrics = useMemo(() => {
    let monthlyLoad = 0;
    let dueSoonCount = 0;
    let overdueCount = 0;
    let dueSoonAmount = 0;
    let autoPayCount = 0;
    let activeCount = 0;
    const countByCategory = new Map<RecurringBillCategory, number>();

    for (const b of bills) {
      countByCategory.set(b.category, (countByCategory.get(b.category) || 0) + 1);
      if (b.autoPay) autoPayCount += 1;
      if (b.status === 'active') {
        activeCount += 1;
        monthlyLoad += toMonthlyEquivalent(b.amount, b.frequency);
        const daysLeft = daysUntilISO(b.nextDueDate);
        if (daysLeft !== null && daysLeft < 0) {
          overdueCount += 1;
          dueSoonCount += 1;
          dueSoonAmount += Number(b.amount) || 0;
        } else if (daysLeft !== null && daysLeft <= 7) {
          dueSoonCount += 1;
          dueSoonAmount += Number(b.amount) || 0;
        }
      }
    }

    return {
      monthlyLoad,
      annualLoad: monthlyLoad * 12,
      dueSoonCount,
      overdueCount,
      dueSoonAmount,
      autoPayCount,
      activeCount,
      countByCategory,
    };
  }, [bills]);

  // Suggestions from existing Loans, Insurance Policies, and Credit Cards not yet tracked as bills
  const linkedSuggestions = useMemo(() => {
    const existingNames = new Set(bills.map((b) => b.name.trim().toLowerCase()));
    const suggestions: Array<{
      key: string;
      name: string;
      category: RecurringBillCategory;
      amount: number;
      frequency: RecurringBillFrequency;
      dueDay: number;
      nextDueDate: string;
      hint: string;
    }> = [];

    for (const loan of db.loans) {
      const label = `${loan.name} EMI`;
      if (!existingNames.has(label.toLowerCase()) && !existingNames.has(loan.name.toLowerCase())) {
        const day = Math.min(31, Math.max(1, Number(loan.emiDay) || 5));
        suggestions.push({
          key: `loan_${loan.id}`,
          name: label,
          category: 'EMIs',
          amount: Math.round(loan.emiAmount || 0),
          frequency: 'monthly',
          dueDay: day,
          nextDueDate: nextDueForDay(day),
          hint: `${loan.lender} · Loan EMI`,
        });
      }
    }

    for (const ins of db.insurancePolicies || []) {
      const label = `${ins.insurer} - ${ins.policyName}`;
      if (!existingNames.has(label.toLowerCase()) && !existingNames.has(ins.policyName.toLowerCase())) {
        const freq: RecurringBillFrequency =
          ins.premiumFrequency === 'quarterly'
            ? 'quarterly'
            : ins.premiumFrequency === 'monthly'
            ? 'monthly'
            : 'annual';
        const dMatch = ins.renewalDate.match(/^\d{4}-\d{2}-(\d{2})/);
        const day = dMatch ? Number(dMatch[1]) : 1;
        suggestions.push({
          key: `ins_${ins.id}`,
          name: label,
          category: 'Insurance',
          amount: Math.round(ins.premiumAmount || 0),
          frequency: freq,
          dueDay: day,
          nextDueDate: ins.renewalDate || nextDueForDay(day),
          hint: `${ins.policyType} Insurance`,
        });
      }
    }

    for (const card of db.bankAccounts.filter((a) => a.accountType === 'credit_card')) {
      const label = `${card.nickname} Bill`;
      if (!existingNames.has(label.toLowerCase()) && !existingNames.has(card.nickname.toLowerCase())) {
        suggestions.push({
          key: `cc_${card.id}`,
          name: label,
          category: 'Credit card payments',
          amount: Math.round(card.balance || 0),
          frequency: 'monthly',
          dueDay: 15,
          nextDueDate: nextDueForDay(15),
          hint: `${card.bankName} ••${card.accountLast4}`,
        });
      }
    }

    return suggestions.slice(0, 8);
  }, [bills, db.loans, db.insurancePolicies, db.bankAccounts]);

  const filteredBills = useMemo(() => {
    const list = bills.filter((b) => {
      if (categoryFilter !== 'all' && b.category !== categoryFilter) return false;
      if (statusFilter === 'active' && b.status !== 'active') return false;
      if (statusFilter === 'paid' && b.status !== 'paid') return false;
      if (statusFilter === 'paused' && b.status !== 'paused') return false;
      if (statusFilter === 'autopay' && !b.autoPay) return false;
      if (statusFilter === 'due_soon') {
        if (b.status !== 'active') return false;
        const d = daysUntilISO(b.nextDueDate);
        return d !== null && d <= 7;
      }
      return true;
    });
    return [...list].sort((a, b) => (a.nextDueDate || '').localeCompare(b.nextDueDate || ''));
  }, [bills, statusFilter, categoryFilter]);

  const resetForm = (presetCategory?: RecurringBillCategory) => {
    const cat = presetCategory || 'Electricity';
    const meta = CATEGORY_META_MAP.get(cat);
    setEditingId(null);
    setName('');
    setCategory(cat);
    setAmount('');
    setFrequency(meta?.defaultFreq || 'monthly');
    setDueDay('5');
    setNextDueDate(nextDueForDay(5));
    setAutoPay(false);
    setStatus('active');
    setFormError('');
  };

  const openAddForm = (presetCategory?: RecurringBillCategory) => {
    resetForm(presetCategory);
    setFormOpen(true);
  };

  const openEditForm = (b: RecurringBill) => {
    setEditingId(b.id);
    setName(b.name);
    setCategory(b.category);
    setAmount(String(b.amount ?? 0));
    setFrequency(b.frequency);
    setDueDay(String(b.dueDay || 1));
    setNextDueDate(b.nextDueDate || getTodayISO());
    setAutoPay(Boolean(b.autoPay));
    setStatus(b.status);
    setFormError('');
    setFormOpen(true);
  };

  const handleSaveBill = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim();
    if (!cleanName) {
      setFormError('Please enter a bill or payment name.');
      return;
    }
    const amt = Number(amount);
    if (!Number.isFinite(amt) || amt <= 0) {
      setFormError('Enter a valid amount greater than 0.');
      return;
    }
    const dayNum = Math.min(31, Math.max(1, Math.round(Number(dueDay) || 1)));
    const dueIso = nextDueDate || nextDueForDay(dayNum);
    const now = new Date().toISOString();

    onUpdateDatabase((prev) => {
      const userId = prev.users[0]?.id || 'user_primary';
      const existing = prev.recurringBills || [];
      if (editingId) {
        return {
          ...prev,
          recurringBills: existing.map((b) =>
            b.id === editingId
              ? {
                  ...b,
                  name: cleanName,
                  category,
                  amount: Math.round(amt * 100) / 100,
                  frequency,
                  dueDay: dayNum,
                  nextDueDate: dueIso,
                  autoPay,
                  status,
                  updatedAt: now,
                }
              : b
          ),
        };
      }

      const newBill: RecurringBill = {
        id: createId('bill'),
        userId,
        name: cleanName,
        category,
        amount: Math.round(amt * 100) / 100,
        frequency,
        dueDay: dayNum,
        nextDueDate: dueIso,
        autoPay,
        status,
        createdAt: now,
        updatedAt: now,
      };
      return {
        ...prev,
        recurringBills: [newBill, ...existing],
      };
    });

    showToast(editingId ? 'Bill reminder updated.' : 'Bill reminder added.');
    resetForm();
    setFormOpen(false);
  };

  const handleImportSuggestion = (sug: (typeof linkedSuggestions)[number]) => {
    const now = new Date().toISOString();
    onUpdateDatabase((prev) => {
      const userId = prev.users[0]?.id || 'user_primary';
      const newBill: RecurringBill = {
        id: createId('bill'),
        userId,
        name: sug.name,
        category: sug.category,
        amount: Math.max(0, sug.amount),
        frequency: sug.frequency,
        dueDay: sug.dueDay,
        nextDueDate: sug.nextDueDate,
        autoPay: sug.category === 'EMIs',
        status: 'active',
        createdAt: now,
        updatedAt: now,
      };
      return {
        ...prev,
        recurringBills: [newBill, ...(prev.recurringBills || [])],
      };
    });
    showToast(`Added "${sug.name}" to Bills & Reminders.`);
  };

  const mapBillCategoryToTxCategory = (cat: RecurringBillCategory): string => {
    switch (cat) {
      case 'Electricity':
      case 'Water':
      case 'Gas':
      case 'Maintenance':
        return 'Electricity / Gas / Bills';
      case 'Mobile':
      case 'Broadband':
        return 'Mobile & Internet';
      case 'Rent':
        return 'Rent';
      case 'EMIs':
      case 'Credit card payments':
        return 'EMI / Loan';
      case 'OTT':
        return 'Entertainment';
      case 'School fees':
        return 'Home Expenses';
      case 'Insurance':
        return 'Insurance';
      default:
        return 'Home Expenses';
    }
  };

  const handleMarkPaidAndAdvance = (bill: RecurringBill) => {
    if (db.bankAccounts.length === 0) {
      const now = new Date().toISOString();
      const nextIso = advanceDueDate(bill.nextDueDate || getTodayISO(), bill.frequency, bill.dueDay);
      onUpdateDatabase((prev) => ({
        ...prev,
        recurringBills: (prev.recurringBills || []).map((b) =>
          b.id === bill.id ? { ...b, nextDueDate: nextIso, status: 'active', updatedAt: now } : b
        ),
      }));
      showToast(`Marked "${bill.name}" paid. Next due: ${formatDateDDMMYYYY(nextIso)}.`);
      return;
    }
    setPayingBill(bill);
    setPayAccountId(db.bankAccounts[0]?.id || '');
    setPayDate(getTodayISO());
    setPayDeductBalance(true);
  };

  const handleConfirmPayBill = (e: React.FormEvent) => {
    e.preventDefault();
    if (!payingBill) return;
    const now = new Date().toISOString();
    const userId = db.users[0]?.id || 'usr_local_owner';
    const nextIso = advanceDueDate(
      payingBill.nextDueDate || getTodayISO(),
      payingBill.frequency,
      payingBill.dueDay
    );
    const shouldDeduct = payDeductBalance && Boolean(payAccountId) && payingBill.amount > 0;
    const newTx: Transaction | null = shouldDeduct
      ? {
          id: createId('tx'),
          userId,
          accountId: payAccountId,
          type: 'debit',
          amount: Math.round(payingBill.amount * 100) / 100,
          date: payDate || getTodayISO(),
          time: new Date().toTimeString().slice(0, 5),
          channel: 'BANK_TRANSFER',
          merchant: payingBill.name,
          description: `Bill payment: ${payingBill.category}`,
          category: mapBillCategoryToTxCategory(payingBill.category),
          source: 'manual',
          isReconciled: true,
          accountScope: 'personal',
          reimbursementStatus: 'none',
          createdAt: now,
          updatedAt: now,
        }
      : null;

    onUpdateDatabase((prev) => ({
      ...prev,
      isDemoData: false,
      recurringBills: (prev.recurringBills || []).map((b) =>
        b.id === payingBill.id
          ? { ...b, nextDueDate: nextIso, status: 'active', updatedAt: now }
          : b
      ),
      transactions: newTx ? [newTx, ...prev.transactions] : prev.transactions,
      bankAccounts: newTx
        ? prev.bankAccounts.map((acc) => {
            if (acc.id !== payAccountId) return acc;
            const isCard = acc.accountType === 'credit_card';
            const nextBal = isCard
              ? acc.balance + payingBill.amount
              : acc.balance - payingBill.amount;
            return { ...acc, balance: Math.round(nextBal * 100) / 100, updatedAt: now };
          })
        : prev.bankAccounts,
    }));

    showToast(
      `Marked "${payingBill.name}" paid${shouldDeduct ? ' & deducted from balance' : ''}. Next due: ${formatDateDDMMYYYY(nextIso)}.`
    );
    setPayingBill(null);
  };

  const handleTogglePause = (bill: RecurringBill) => {
    const now = new Date().toISOString();
    const nextStatus: RecurringBillStatus = bill.status === 'paused' ? 'active' : 'paused';
    onUpdateDatabase((prev) => ({
      ...prev,
      recurringBills: (prev.recurringBills || []).map((b) =>
        b.id === bill.id ? { ...b, status: nextStatus, updatedAt: now } : b
      ),
    }));
    showToast(nextStatus === 'paused' ? `"${bill.name}" paused.` : `"${bill.name}" resumed.`);
  };

  const handleDeleteBill = (id: string) => {
    onUpdateDatabase((prev) => ({
      ...prev,
      recurringBills: (prev.recurringBills || []).filter((b) => b.id !== id),
    }));
    setConfirmDeleteId(null);
    showToast('Bill reminder deleted.');
  };

  const selectedCategoryMeta = CATEGORY_META_MAP.get(category);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100">
            Bills &amp; Recurring Payments
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Track utilities, subscriptions, school fees, rent, maintenance, insurance, EMIs, and card bills
          </p>
        </div>

        <button
          type="button"
          onClick={() => openAddForm()}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold bg-[#111318] text-white dark:bg-slate-100 dark:text-slate-950 hover:opacity-90 transition-opacity self-start sm:self-auto"
        >
          <Plus className="w-3.5 h-3.5" />
          Add Bill Reminder
        </button>
      </div>

      {feedback && (
        <div className="rounded-2xl bg-emerald-500/12 border border-emerald-500/30 px-4 py-2.5 text-xs font-medium text-emerald-800 dark:text-emerald-300 flex items-center gap-2">
          <Check className="w-4 h-4 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

      {/* Hero Summary */}
      <section className="sky-hero-card rounded-[26px] p-6 sm:p-7">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300">
              <CalendarClock className="w-4 h-4 text-sky-600 dark:text-sky-400" />
              Monthly Bill Load
            </div>
            <div className="text-3xl sm:text-4xl font-extrabold text-slate-900 dark:text-white tracking-tight tabular-nums font-mono">
              {formatINR(metrics.monthlyLoad, false, masked)}
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              Projected annual spend:{' '}
              <span className="font-semibold font-mono tabular-nums text-slate-900 dark:text-white">
                {formatINR(metrics.annualLoad, false, masked)}
              </span>
            </p>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="rounded-2xl bg-white/75 dark:bg-slate-900/65 backdrop-blur border border-white/80 dark:border-slate-700/60 px-3.5 py-2.5">
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Due ≤7d
              </div>
              <div
                className={`text-sm font-bold font-mono tabular-nums mt-0.5 ${
                  metrics.overdueCount > 0
                    ? 'text-rose-600 dark:text-rose-400'
                    : metrics.dueSoonCount > 0
                    ? 'text-amber-600 dark:text-amber-400'
                    : 'text-emerald-600 dark:text-emerald-400'
                }`}
              >
                {metrics.dueSoonCount} ({formatINR(metrics.dueSoonAmount, false, masked)})
              </div>
            </div>
            <div className="rounded-2xl bg-white/75 dark:bg-slate-900/65 backdrop-blur border border-white/80 dark:border-slate-700/60 px-3.5 py-2.5">
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Overdue
              </div>
              <div
                className={`text-sm font-bold font-mono tabular-nums mt-0.5 ${
                  metrics.overdueCount > 0
                    ? 'text-rose-600 dark:text-rose-400'
                    : 'text-emerald-600 dark:text-emerald-400'
                }`}
              >
                {metrics.overdueCount}
              </div>
            </div>
            <div className="rounded-2xl bg-white/75 dark:bg-slate-900/65 backdrop-blur border border-white/80 dark:border-slate-700/60 px-3.5 py-2.5">
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Auto-Pay
              </div>
              <div className="text-sm font-bold text-sky-600 dark:text-sky-400 font-mono tabular-nums mt-0.5">
                {metrics.autoPayCount}
              </div>
            </div>
            <div className="rounded-2xl bg-white/75 dark:bg-slate-900/65 backdrop-blur border border-white/80 dark:border-slate-700/60 px-3.5 py-2.5">
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Active
              </div>
              <div className="text-sm font-bold text-slate-900 dark:text-white font-mono tabular-nums mt-0.5">
                {metrics.activeCount}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 12 Category Quick-Filter / Quick-Add Strip */}
      <div className="nd-card bg-white/85 dark:bg-slate-900/85 border border-slate-200/80 dark:border-slate-800 rounded-[26px] p-4 sm:p-5 space-y-3">
        <div className="flex items-center justify-between">
          <div className="text-xs font-bold text-slate-800 dark:text-slate-200">
            Bill Categories
          </div>
          {categoryFilter !== 'all' && (
            <button
              type="button"
              onClick={() => setCategoryFilter('all')}
              className="text-[11px] font-semibold text-sky-600 dark:text-sky-400 hover:underline"
            >
              Show all
            </button>
          )}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2">
          {BILL_CATEGORIES.map((cat) => {
            const Icon = cat.icon;
            const count = metrics.countByCategory.get(cat.id) || 0;
            const selected = categoryFilter === cat.id;
            return (
              <div
                key={cat.id}
                className={`group flex items-center justify-between gap-1 rounded-2xl border px-2.5 py-2 transition-colors ${
                  selected
                    ? 'bg-[#111318] text-white border-[#111318] dark:bg-slate-100 dark:text-slate-950'
                    : 'bg-slate-50/80 dark:bg-slate-800/50 text-slate-700 dark:text-slate-200 border-slate-200/70 dark:border-slate-700/70 hover:border-slate-400'
                }`}
              >
                <button
                  type="button"
                  onClick={() => setCategoryFilter(selected ? 'all' : cat.id)}
                  className="flex items-center gap-2 min-w-0 flex-1 text-left"
                >
                  <span
                    className={`w-7 h-7 rounded-xl flex items-center justify-center shrink-0 ${
                      selected ? 'bg-white/15 dark:bg-slate-900/10' : cat.bgClass
                    }`}
                  >
                    <Icon
                      className={`w-3.5 h-3.5 ${
                        selected ? 'text-white dark:text-slate-900' : cat.colorClass
                      }`}
                    />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-[11px] font-semibold truncate">{cat.id}</span>
                    <span
                      className={`block text-[10px] font-mono ${
                        selected ? 'text-white/70 dark:text-slate-600' : 'text-slate-400'
                      }`}
                    >
                      {count} tracked
                    </span>
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => openAddForm(cat.id)}
                  title={`Add ${cat.id} bill`}
                  className={`p-1 rounded-lg opacity-70 group-hover:opacity-100 transition-opacity ${
                    selected
                      ? 'hover:bg-white/20 dark:hover:bg-slate-900/10'
                      : 'hover:bg-slate-200 dark:hover:bg-slate-700'
                  }`}
                >
                  <Plus className="w-3 h-3" />
                </button>
              </div>
            );
          })}
        </div>
      </div>

      {/* Add / Edit Bill Form */}
      {formOpen && (
        <form
          onSubmit={handleSaveBill}
          className="nd-card bg-white/90 dark:bg-slate-900/90 border border-slate-200/80 dark:border-slate-800 rounded-[26px] p-5 sm:p-6 space-y-4"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              {editingId ? 'Edit Bill Reminder' : 'Add Bill / Recurring Payment'}
            </h3>
            <button
              type="button"
              onClick={() => {
                setFormOpen(false);
                resetForm();
              }}
              className="p-1.5 rounded-full text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              aria-label="Close form"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
            <div>
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                Category
              </label>
              <select
                value={category}
                onChange={(e) => {
                  const nextCat = e.target.value as RecurringBillCategory;
                  setCategory(nextCat);
                  if (!editingId) {
                    const meta = CATEGORY_META_MAP.get(nextCat);
                    if (meta) setFrequency(meta.defaultFreq);
                  }
                }}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
              >
                {BILL_CATEGORIES.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.id}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                Bill / Payment Name *
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={selectedCategoryMeta?.placeholder || 'e.g. Monthly Electricity'}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
                required
              />
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                Amount (₹) *
              </label>
              <input
                type="number"
                min="1"
                step="0.01"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="2500"
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs font-mono tabular-nums text-slate-900 dark:text-slate-100"
                required
              />
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                Frequency
              </label>
              <select
                value={frequency}
                onChange={(e) => setFrequency(e.target.value as RecurringBillFrequency)}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
              >
                <option value="monthly">Monthly</option>
                <option value="quarterly">Quarterly</option>
                <option value="annual">Annual</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                Due Day of Month (1–31)
              </label>
              <input
                type="number"
                min="1"
                max="31"
                value={dueDay}
                onChange={(e) => {
                  const val = e.target.value;
                  setDueDay(val);
                  const d = Number(val);
                  if (Number.isInteger(d) && d >= 1 && d <= 31 && !editingId) {
                    setNextDueDate(nextDueForDay(d));
                  }
                }}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs font-mono text-slate-900 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                Next Due Date *
              </label>
              <input
                type="date"
                value={nextDueDate}
                onChange={(e) => setNextDueDate(e.target.value)}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
                required
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex flex-wrap items-center gap-4">
              <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoPay}
                  onChange={(e) => setAutoPay(e.target.checked)}
                  className="rounded border-slate-300 text-sky-600 focus:ring-sky-500"
                />
                Auto-Pay / e-Mandate enabled
              </label>

              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as RecurringBillStatus)}
                className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100"
              >
                <option value="active">Active</option>
                <option value="paid">Paid</option>
                <option value="paused">Paused</option>
              </select>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setFormOpen(false);
                  resetForm();
                }}
                className="px-4 py-2 rounded-full text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-5 py-2 rounded-full text-xs font-semibold bg-[#111318] text-white dark:bg-slate-100 dark:text-slate-950 hover:opacity-90"
              >
                {editingId ? 'Save Changes' : 'Save Reminder'}
              </button>
            </div>
          </div>

          {formError && (
            <p className="text-xs font-medium text-rose-600 dark:text-rose-400">{formError}</p>
          )}
        </form>
      )}

      {/* Quick Sync Suggestions from Loans / Insurance / Credit Cards */}
      {linkedSuggestions.length > 0 && (
        <div className="nd-card bg-sky-500/6 dark:bg-sky-500/10 border border-sky-500/25 rounded-[26px] p-4 sm:p-5 space-y-3">
          <div className="flex items-center gap-2">
            <RefreshCw className="w-4 h-4 text-sky-600 dark:text-sky-400" />
            <div>
              <div className="text-xs font-bold text-slate-900 dark:text-slate-100">
                Quick-Add From Your Existing Loans, Insurance &amp; Cards
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                Add recurring reminders with one click
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {linkedSuggestions.map((sug) => (
              <div
                key={sug.key}
                className="flex items-center justify-between gap-2 rounded-2xl bg-white/85 dark:bg-slate-900/80 border border-slate-200/80 dark:border-slate-800 px-3.5 py-2.5"
              >
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                    {sug.name}
                  </div>
                  <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                    {sug.hint} · <span className="font-mono">{formatINR(sug.amount, false, masked)}</span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleImportSuggestion(sug)}
                  className="shrink-0 px-3 py-1 rounded-full text-[10px] font-semibold bg-[#111318] text-white dark:bg-slate-100 dark:text-slate-950 hover:opacity-90"
                >
                  + Track
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Status Filter Pills */}
      <div className="flex flex-wrap items-center gap-2">
        {(
          [
            { id: 'all', label: `All (${bills.length})` },
            { id: 'due_soon', label: `Due ≤7d / Overdue (${metrics.dueSoonCount})` },
            { id: 'active', label: `Active (${metrics.activeCount})` },
            { id: 'autopay', label: `Auto-Pay (${metrics.autoPayCount})` },
            { id: 'paid', label: 'Paid' },
            { id: 'paused', label: 'Paused' },
          ] as Array<{ id: StatusFilter; label: string }>
        ).map((pill) => (
          <button
            key={pill.id}
            type="button"
            onClick={() => setStatusFilter(pill.id)}
            className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition-colors ${
              statusFilter === pill.id
                ? 'bg-[#111318] text-white dark:bg-slate-100 dark:text-slate-950'
                : 'bg-white/75 dark:bg-slate-900/70 text-slate-600 dark:text-slate-300 border border-slate-200/80 dark:border-slate-700 hover:border-slate-400'
            }`}
          >
            {pill.label}
          </button>
        ))}
      </div>

      {/* Bills Cards */}
      {filteredBills.length === 0 ? (
        <div className="nd-card bg-white/85 dark:bg-slate-900/80 border border-slate-200/80 dark:border-slate-800 rounded-[26px] p-10 text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-sky-500/12 text-sky-600 dark:text-sky-400 flex items-center justify-center mx-auto">
            <CalendarClock className="w-6 h-6" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              {bills.length === 0 ? 'No bill reminders added yet' : 'No bills match your filter'}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-sm mx-auto">
              Add Electricity, Water, Gas, Mobile, Broadband, OTT, School fees, Rent, Maintenance, Insurance, EMIs, and Credit card payments to never miss a due date.
            </p>
          </div>
          {bills.length === 0 && (
            <button
              type="button"
              onClick={() => openAddForm()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold bg-[#111318] text-white dark:bg-slate-100 dark:text-slate-950 hover:opacity-90"
            >
              <Plus className="w-3.5 h-3.5" />
              Add First Bill
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filteredBills.map((bill) => {
            const meta = CATEGORY_META_MAP.get(bill.category) || BILL_CATEGORIES[0];
            const Icon = meta.icon;
            const daysLeft = daysUntilISO(bill.nextDueDate);
            const isPaused = bill.status === 'paused';
            const isOverdue = !isPaused && bill.status === 'active' && daysLeft !== null && daysLeft < 0;
            const isDueToday = !isPaused && bill.status === 'active' && daysLeft === 0;
            const isDueSoon =
              !isPaused && bill.status === 'active' && daysLeft !== null && daysLeft > 0 && daysLeft <= 7;
            const monthlyEq = toMonthlyEquivalent(bill.amount, bill.frequency);
            const isConfirmingDelete = confirmDeleteId === bill.id;

            return (
              <div
                key={bill.id}
                className={`nd-card bg-white/85 dark:bg-slate-900/85 border border-slate-200/80 dark:border-slate-800 rounded-[26px] p-5 space-y-4 flex flex-col justify-between ${
                  isPaused ? 'opacity-75' : ''
                }`}
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={`w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 ${meta.bgClass}`}
                      >
                        <Icon className={`w-5 h-5 ${meta.colorClass}`} />
                      </div>
                      <div className="min-w-0">
                        <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                          {bill.name}
                        </h3>
                        <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                          {bill.category} · {FREQUENCY_LABELS[bill.frequency]} · Day {bill.dueDay}
                        </div>
                      </div>
                    </div>

                    <span
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-semibold shrink-0 ${
                        isPaused
                          ? 'bg-slate-200/80 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
                          : bill.status === 'paid'
                          ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                          : isOverdue
                          ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                          : isDueToday || isDueSoon
                          ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                          : 'bg-sky-500/12 text-sky-700 dark:text-sky-300'
                      }`}
                    >
                      {isPaused ? (
                        'Paused'
                      ) : bill.status === 'paid' ? (
                        <>
                          <CheckCircle2 className="w-3 h-3" />
                          Paid
                        </>
                      ) : isOverdue ? (
                        <>
                          <AlertTriangle className="w-3 h-3" />
                          Overdue {Math.abs(daysLeft || 0)}d
                        </>
                      ) : isDueToday ? (
                        'Due Today'
                      ) : isDueSoon ? (
                        `Due in ${daysLeft}d`
                      ) : daysLeft !== null ? (
                        `In ${daysLeft}d`
                      ) : (
                        'Active'
                      )}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-3 rounded-2xl bg-slate-50/90 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800 p-3">
                    <div>
                      <div className="text-[10px] text-slate-400 uppercase tracking-wide">
                        Amount
                      </div>
                      <div className="text-lg font-extrabold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
                        {formatINR(bill.amount, false, masked)}
                      </div>
                      {bill.frequency !== 'monthly' && (
                        <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400">
                          {formatINR(monthlyEq, false, masked)} / mo eq.
                        </div>
                      )}
                    </div>
                    <div>
                      <div className="text-[10px] text-slate-400 uppercase tracking-wide">
                        Next Due Date
                      </div>
                      <div
                        className={`text-sm font-bold font-mono mt-1 ${
                          isOverdue
                            ? 'text-rose-600 dark:text-rose-400'
                            : isDueToday || isDueSoon
                            ? 'text-amber-600 dark:text-amber-400'
                            : 'text-slate-900 dark:text-slate-100'
                        }`}
                      >
                        {formatDateDDMMYYYY(bill.nextDueDate)}
                      </div>
                      {bill.autoPay && (
                        <span className="inline-block mt-1 px-2 py-0.5 rounded-full text-[9px] font-semibold bg-emerald-500/12 text-emerald-700 dark:text-emerald-300">
                          Auto-Pay
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => handleMarkPaidAndAdvance(bill)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] font-semibold bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20 transition-colors"
                  >
                    <CheckCircle2 className="w-3 h-3" />
                    Mark Paid &amp; Advance
                  </button>

                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => handleTogglePause(bill)}
                      title={isPaused ? 'Resume bill' : 'Pause bill'}
                      className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
                    >
                      {isPaused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
                    </button>

                    <button
                      type="button"
                      onClick={() => openEditForm(bill)}
                      className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      Edit
                    </button>

                    {isConfirmingDelete ? (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleDeleteBill(bill.id)}
                          className="px-2.5 py-1 rounded-full text-[11px] font-semibold bg-rose-600 text-white hover:bg-rose-700"
                        >
                          Yes
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="px-2.5 py-1 rounded-full text-[11px] font-medium bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"
                        >
                          No
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(bill.id)}
                        className="inline-flex items-center gap-1 text-xs font-medium text-rose-600 dark:text-rose-400 hover:opacity-80"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Delete
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Pay Bill & Deduct Balance Modal */}
      {payingBill && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/55 backdrop-blur-sm">
          <form
            onSubmit={handleConfirmPayBill}
            className="w-full max-w-md sky-accent-surface border border-slate-200 dark:border-slate-700 rounded-[28px] p-6 space-y-4 shadow-2xl text-xs"
          >
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  Pay Bill: {payingBill.name}
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {payingBill.category} · Amount {formatINR(payingBill.amount, false, masked)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPayingBill(null)}
                className="p-1.5 rounded-full text-slate-500 hover:bg-slate-200/70 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={payDeductBalance}
                onChange={(e) => setPayDeductBalance(e.target.checked)}
                className="rounded border-slate-300 text-emerald-600"
              />
              Deduct {formatINR(payingBill.amount, false, masked)} from bank / cash balance &amp; record transaction
            </label>

            {payDeductBalance && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Pay From Account
                  </label>
                  <select
                    value={payAccountId}
                    onChange={(e) => setPayAccountId(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  >
                    {db.bankAccounts.map((acc) => (
                      <option key={acc.id} value={acc.id}>
                        {acc.nickname} ({formatINR(acc.balance, false, masked)})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Payment Date
                  </label>
                  <input
                    type="date"
                    value={payDate}
                    onChange={(e) => setPayDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200/70 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setPayingBill(null)}
                className="px-4 py-2 rounded-full text-xs font-medium text-slate-600 dark:text-slate-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-5 py-2 rounded-full text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white"
              >
                Confirm Paid
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
