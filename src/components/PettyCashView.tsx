import { useMemo, useState } from 'react';
import {
  Briefcase,
  Building2,
  Check,
  CheckCircle2,
  Download,
  Pencil,
  Plus,
  Receipt,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react';
import type { BankAccount, SmartMoneyDatabase, Transaction } from '../types/finance';
import {
  getTransactionAccountScope,
  isPettyCashOrProfessionalAccount,
} from '../utils/financeMath';
import { createId, formatDateDDMMYYYY, formatINR, formatINRCompact, getTodayISO } from '../utils/formatters';
import { DonutChart } from './Charts';

interface PettyCashViewProps {
  db: SmartMoneyDatabase;
  masked: boolean;
  onUpdateDatabase: (updater: (prev: SmartMoneyDatabase) => SmartMoneyDatabase) => void;
}

const PETTY_CASH_CATEGORIES = [
  'Travel',
  'Food & Restaurants',
  'Home Expenses',
  'Shopping',
  'Mobile & Internet',
  'Fuel',
  'Medical',
  'Other Expenses',
];

export function PettyCashView({ db, masked, onUpdateDatabase }: PettyCashViewProps) {
  const userId = db.users[0]?.id || 'usr_local_owner';
  const [activeTab, setActiveTab] = useState<'pending' | 'petty' | 'personal' | 'settled'>('pending');

  // Single petty cash account setup & edit state
  const [pettySetupName, setPettySetupName] = useState('Office Petty Cash');
  const [pettySetupOrg, setPettySetupOrg] = useState('Company Imprest');
  const [pettySetupOpeningBalance, setPettySetupOpeningBalance] = useState('0');
  const [isEditingPettyAccount, setIsEditingPettyAccount] = useState(false);
  const [editPettyName, setEditPettyName] = useState('');
  const [editPettyOrg, setEditPettyOrg] = useState('');
  const [editPettyOpeningBalance, setEditPettyOpeningBalance] = useState('0');

  // Quick expense logging state
  const [showExpenseForm, setShowExpenseForm] = useState(false);
  const [expenseMode, setExpenseMode] = useState<'claimable_personal' | 'petty_cash_float'>(
    'claimable_personal'
  );
  const [expMerchant, setExpMerchant] = useState('');
  const [expVendor, setExpVendor] = useState('');
  const [expAmount, setExpAmount] = useState('');
  const [expCategory, setExpCategory] = useState('Travel');
  const [expAccountId, setExpAccountId] = useState('');
  const [expDate, setExpDate] = useState(getTodayISO());
  const [expBillNumber, setExpBillNumber] = useState('');
  const [expBillDate, setExpBillDate] = useState(getTodayISO());
  const [expDescription, setExpDescription] = useState('');
  const [expRemark, setExpRemark] = useState('');

  // Petty cash ledger edit state
  const [editingTx, setEditingTx] = useState<Transaction | null>(null);
  const [editType, setEditType] = useState<'debit' | 'credit'>('debit');
  const [editAccountId, setEditAccountId] = useState('');
  const [editAmount, setEditAmount] = useState('');
  const [editMerchant, setEditMerchant] = useState('');
  const [editVendor, setEditVendor] = useState('');
  const [editCategory, setEditCategory] = useState('Other Expenses');
  const [editDate, setEditDate] = useState(getTodayISO());
  const [editBillNumber, setEditBillNumber] = useState('');
  const [editBillDate, setEditBillDate] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editRemark, setEditRemark] = useState('');
  const [editReimbursementStatus, setEditReimbursementStatus] = useState<
    'none' | 'pending' | 'reimbursed'
  >('none');
  const [editError, setEditError] = useState('');

  // Petty cash replenishment state
  const [showTopUpForm, setShowTopUpForm] = useState(false);
  const [topUpAmount, setTopUpAmount] = useState('');
  const [topUpNote, setTopUpNote] = useState('Petty cash replenishment');

  // Claim settlement selection state
  const [selectedClaimIds, setSelectedClaimIds] = useState<string[]>([]);
  const [settleIntoAccountId, setSettleIntoAccountId] = useState<string>('__default__');
  const [settleNote, setSettleNote] = useState('');
  const [statusMessage, setStatusMessage] = useState('');
  const [confirmDeleteAccountId, setConfirmDeleteAccountId] = useState<string | null>(null);

  const { pettyAccounts, personalAccounts } = useMemo(() => {
    const petty: BankAccount[] = [];
    const personal: BankAccount[] = [];
    for (const acc of db.bankAccounts) {
      if (isPettyCashOrProfessionalAccount(acc)) {
        petty.push(acc);
      } else {
        personal.push(acc);
      }
    }
    return { pettyAccounts: petty, personalAccounts: personal };
  }, [db.bankAccounts]);

  const primaryPettyAccount = pettyAccounts[0] || null;
  const extraPettyAccounts = pettyAccounts.slice(1);

  const primaryPettyTotals = useMemo(() => {
    if (!primaryPettyAccount) {
      return { debits: 0, credits: 0, openingBalance: 0 };
    }
    let debits = 0;
    let credits = 0;
    for (const tx of db.transactions) {
      if (tx.accountId !== primaryPettyAccount.id) continue;
      if (tx.type === 'debit') debits += Number(tx.amount) || 0;
      else credits += Number(tx.amount) || 0;
    }
    const isCard = primaryPettyAccount.accountType === 'credit_card';
    const openingBalance = Math.round(
      (isCard
        ? primaryPettyAccount.balance - debits + credits
        : primaryPettyAccount.balance + debits - credits) * 100
    ) / 100;
    return { debits, credits, openingBalance };
  }, [primaryPettyAccount, db.transactions]);

  const metrics = useMemo(() => {
    const pettyCashBalance = pettyAccounts.reduce(
      (s, a) => (a.accountType === 'credit_card' ? s - Math.abs(a.balance) : s + a.balance),
      0
    );
    const personalBalance = personalAccounts.reduce(
      (s, a) => (a.accountType === 'credit_card' ? s - Math.abs(a.balance) : s + a.balance),
      0
    );

    const pendingClaims = db.transactions
      .filter((t) => t.type === 'debit' && t.reimbursementStatus === 'pending')
      .sort((a, b) => b.date.localeCompare(a.date));

    const settledClaims = db.transactions
      .filter((t) => t.type === 'debit' && t.reimbursementStatus === 'reimbursed')
      .sort((a, b) => (b.reimbursedDate || b.date).localeCompare(a.reimbursedDate || a.date));

    const pettyAccountIds = new Set(pettyAccounts.map((a) => a.id));
    const pettyLedger = db.transactions
      .filter(
        (t) =>
          pettyAccountIds.has(t.accountId) ||
          (getTransactionAccountScope(t, db.bankAccounts) === 'professional' &&
            t.reimbursementStatus !== 'pending' &&
            t.reimbursementStatus !== 'reimbursed')
      )
      .sort((a, b) => `${b.date} ${b.time}`.localeCompare(`${a.date} ${a.time}`));

    const personalLedger = db.transactions
      .filter((t) => !pettyAccountIds.has(t.accountId))
      .sort((a, b) => `${b.date} ${b.time}`.localeCompare(`${a.date} ${a.time}`));

    const recentUntaggedPersonalDebits = personalLedger
      .filter((t) => t.type === 'debit' && (!t.reimbursementStatus || t.reimbursementStatus === 'none'))
      .slice(0, 6);

    const pettySpentTotal = pettyLedger
      .filter((t) => t.type === 'debit')
      .reduce((s, t) => s + t.amount, 0);
    const pettyReplenishedTotal = pettyLedger
      .filter((t) => t.type === 'credit')
      .reduce((s, t) => s + t.amount, 0);
    const pendingTotal = pendingClaims.reduce((s, t) => s + t.amount, 0);
    const settledTotal = settledClaims.reduce((s, t) => s + t.amount, 0);

    return {
      pettyCashBalance,
      personalBalance,
      pendingClaims,
      settledClaims,
      pettyLedger,
      personalLedger,
      recentUntaggedPersonalDebits,
      pettySpentTotal,
      pettyReplenishedTotal,
      pendingTotal,
      settledTotal,
    };
  }, [db.transactions, db.bankAccounts, pettyAccounts, personalAccounts]);

  const getAccountName = (accountId: string) => {
    const acc = db.bankAccounts.find((a) => a.id === accountId);
    if (!acc) return 'Personal Cash / Wallet';
    return acc.accountLast4 === 'CASH' ? acc.nickname : `${acc.nickname} (••${acc.accountLast4})`;
  };

  const handleCreatePettyAccount = (e: React.FormEvent) => {
    e.preventDefault();
    if (pettyAccounts.length > 0) {
      setStatusMessage('Only one petty cash account can be managed here.');
      return;
    }
    if (!pettySetupName.trim() || !pettySetupOrg.trim()) return;
    const opening = Number(pettySetupOpeningBalance);
    const openingBalance = Number.isFinite(opening) ? Math.round(opening * 100) / 100 : 0;
    const now = new Date().toISOString();
    const acc: BankAccount = {
      id: createId('acc'),
      userId,
      bankName: pettySetupOrg.trim(),
      nickname: pettySetupName.trim(),
      accountLast4: 'CASH',
      accountType: 'petty_cash',
      accountScope: 'professional',
      balance: openingBalance,
      smsSenderHints: [pettySetupOrg.trim().split(' ')[0].toUpperCase()],
      createdAt: now,
      updatedAt: now,
    };
    onUpdateDatabase((prev) => ({
      ...prev,
      isDemoData: false,
      bankAccounts: [...prev.bankAccounts, acc],
    }));
    setStatusMessage(
      `Created Petty Cash account "${acc.nickname}" with opening balance ${formatINR(openingBalance)}.`
    );
  };

  const handleOpenEditPettyAccount = () => {
    if (!primaryPettyAccount) return;
    setEditPettyName(primaryPettyAccount.nickname);
    setEditPettyOrg(primaryPettyAccount.bankName);
    setEditPettyOpeningBalance(String(primaryPettyTotals.openingBalance));
    setIsEditingPettyAccount(true);
  };

  const handleSavePettyAccount = (e: React.FormEvent) => {
    e.preventDefault();
    if (!primaryPettyAccount || !editPettyName.trim() || !editPettyOrg.trim()) return;
    const opening = Number(editPettyOpeningBalance);
    if (!Number.isFinite(opening)) return;
    const isCard = primaryPettyAccount.accountType === 'credit_card';
    const nextBalance = Math.round(
      (isCard
        ? opening + primaryPettyTotals.debits - primaryPettyTotals.credits
        : opening + primaryPettyTotals.credits - primaryPettyTotals.debits) * 100
    ) / 100;
    const now = new Date().toISOString();
    onUpdateDatabase((prev) => ({
      ...prev,
      isDemoData: false,
      bankAccounts: prev.bankAccounts.map((a) =>
        a.id === primaryPettyAccount.id
          ? {
              ...a,
              nickname: editPettyName.trim(),
              bankName: editPettyOrg.trim(),
              balance: nextBalance,
              updatedAt: now,
            }
          : a
      ),
    }));
    setIsEditingPettyAccount(false);
    setStatusMessage(
      `Updated "${editPettyName.trim()}" with opening balance ${formatINR(opening)}.`
    );
  };

  const handleMoveAccountToPersonal = (acc: BankAccount) => {
    const now = new Date().toISOString();
    onUpdateDatabase((prev) => ({
      ...prev,
      isDemoData: false,
      bankAccounts: prev.bankAccounts.map((a) =>
        a.id === acc.id
          ? {
              ...a,
              accountType: a.accountType === 'petty_cash' ? 'savings' : a.accountType,
              accountScope: 'personal',
              updatedAt: now,
            }
          : a
      ),
    }));
    setStatusMessage(`Moved "${acc.nickname}" to Personal Accounts.`);
  };

  const handleDeleteAccount = (acc: BankAccount) => {
    onUpdateDatabase((prev) => ({
      ...prev,
      isDemoData: false,
      bankAccounts: prev.bankAccounts.filter((a) => a.id !== acc.id),
    }));
    setConfirmDeleteAccountId(null);
    setStatusMessage(`Removed account "${acc.nickname}".`);
  };

  const handleAddWorkExpense = (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Number(expAmount);
    if (!amt || amt <= 0 || !expMerchant.trim()) return;

    const targetAccountId =
      expenseMode === 'petty_cash_float'
        ? primaryPettyAccount?.id || ''
        : personalAccounts.some((a) => a.id === expAccountId)
          ? expAccountId
          : personalAccounts[0]?.id || '';

    const now = new Date().toISOString();
    const cleanVendor = expVendor.trim();
    const cleanBillNo = expBillNumber.trim();
    const cleanBillDate = expBillDate || expDate;
    const cleanDesc = expDescription.trim();
    const cleanRemark = expRemark.trim();

    const tx: Transaction = {
      id: createId('tx'),
      userId,
      accountId: targetAccountId,
      type: 'debit',
      amount: amt,
      date: expDate,
      time: new Date().toTimeString().slice(0, 5),
      channel: expenseMode === 'petty_cash_float' ? 'MANUAL' : 'UPI',
      merchant: expMerchant.trim(),
      vendor: cleanVendor || undefined,
      description:
        cleanDesc ||
        (expenseMode === 'petty_cash_float'
          ? 'Petty Cash Office Expense'
          : 'Work expense paid via Personal Account (Claimable)'),
      category: expCategory,
      source: 'manual',
      isReconciled: true,
      referenceId: cleanBillNo || undefined,
      billNumber: cleanBillNo || undefined,
      billDate: cleanBillDate || undefined,
      remark: cleanRemark || undefined,
      accountScope: 'professional',
      reimbursementStatus: expenseMode === 'claimable_personal' ? 'pending' : 'none',
      createdAt: now,
      updatedAt: now,
    };

    onUpdateDatabase((prev) => ({
      ...prev,
      isDemoData: false,
      transactions: [tx, ...prev.transactions],
      bankAccounts: prev.bankAccounts.map((acc) => {
        if (acc.id !== targetAccountId) return acc;
        const nextBalance =
          acc.accountType === 'credit_card' ? acc.balance + amt : acc.balance - amt;
        return { ...acc, balance: nextBalance, updatedAt: now };
      }),
    }));

    setExpMerchant('');
    setExpVendor('');
    setExpAmount('');
    setExpBillNumber('');
    setExpBillDate(getTodayISO());
    setExpDescription('');
    setExpRemark('');
    setShowExpenseForm(false);
    setActiveTab(expenseMode === 'claimable_personal' ? 'pending' : 'petty');
    setStatusMessage(
      expenseMode === 'claimable_personal'
        ? `Logged ₹${amt.toLocaleString('en-IN')} claimable work expense under Pending Reimbursements.`
        : `Logged ₹${amt.toLocaleString('en-IN')} from Petty Cash float.`
    );
  };

  const handleOpenEdit = (tx: Transaction) => {
    setEditingTx(tx);
    setEditType(tx.type);
    setEditAccountId(tx.accountId);
    setEditAmount(String(tx.amount ?? 0));
    setEditMerchant(tx.merchant || '');
    setEditVendor(tx.vendor || '');
    setEditCategory(tx.category || 'Other Expenses');
    setEditDate(tx.date || getTodayISO());
    setEditBillNumber(tx.billNumber || tx.referenceId || '');
    setEditBillDate(tx.billDate || tx.date || '');
    setEditDescription(tx.description || '');
    setEditRemark(tx.remark || '');
    setEditReimbursementStatus(tx.reimbursementStatus || 'none');
    setEditError('');
  };

  const handleSaveEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTx) return;
    const nextAmt = Number(editAmount);
    if (!Number.isFinite(nextAmt) || nextAmt <= 0) {
      setEditError('Enter a valid amount greater than 0.');
      return;
    }
    const cleanMerchant = editMerchant.trim() || editVendor.trim();
    if (!cleanMerchant) {
      setEditError('Please enter a title or vendor name.');
      return;
    }

    const oldTx = editingTx;
    const cleanBillNo = editBillNumber.trim();
    const cleanBillDate = editBillDate.trim();
    const cleanVendor = editVendor.trim();
    const cleanDesc = editDescription.trim();
    const cleanRemark = editRemark.trim();
    const now = new Date().toISOString();

    const accountBalanceDelta = (
      acc: BankAccount,
      txType: 'debit' | 'credit',
      amount: number,
      sign: 1 | -1
    ) => {
      const isCard = acc.accountType === 'credit_card';
      const base =
        txType === 'debit'
          ? isCard
            ? amount
            : -amount
          : isCard
            ? -amount
            : amount;
      return base * sign;
    };

    onUpdateDatabase((prev) => ({
      ...prev,
      isDemoData: false,
      transactions: prev.transactions.map((t) =>
        t.id === oldTx.id
          ? {
              ...t,
              type: editType,
              accountId: editAccountId,
              amount: Math.round(nextAmt * 100) / 100,
              merchant: cleanMerchant,
              vendor: cleanVendor || undefined,
              category: editCategory || 'Other Expenses',
              date: editDate || oldTx.date,
              billNumber: cleanBillNo || undefined,
              referenceId: cleanBillNo || undefined,
              billDate: cleanBillDate || undefined,
              description: cleanDesc,
              remark: cleanRemark || undefined,
              reimbursementStatus: editReimbursementStatus,
              reimbursedDate:
                editReimbursementStatus === 'reimbursed'
                  ? t.reimbursedDate || getTodayISO()
                  : undefined,
              updatedAt: now,
            }
          : t
      ),
      bankAccounts: prev.bankAccounts.map((acc) => {
        let delta = 0;
        if (acc.id === oldTx.accountId) {
          delta += accountBalanceDelta(acc, oldTx.type, oldTx.amount, -1);
        }
        if (acc.id === editAccountId) {
          delta += accountBalanceDelta(acc, editType, nextAmt, 1);
        }
        if (delta === 0) return acc;
        return {
          ...acc,
          balance: Math.round((acc.balance + delta) * 100) / 100,
          updatedAt: now,
        };
      }),
    }));

    setEditingTx(null);
    setStatusMessage(`Updated ledger entry "${cleanMerchant}".`);
  };

  const handleReplenishPettyCash = (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Number(topUpAmount);
    const targetId = primaryPettyAccount?.id || '';
    if (!amt || amt <= 0 || !targetId) return;

    const now = new Date().toISOString();
    const tx: Transaction = {
      id: createId('tx'),
      userId,
      accountId: targetId,
      type: 'credit',
      amount: amt,
      date: getTodayISO(),
      time: new Date().toTimeString().slice(0, 5),
      channel: 'BANK_TRANSFER',
      merchant: 'Petty Cash Replenishment',
      description: topUpNote.trim() || 'Company imprest float top-up',
      category: 'Other Expenses',
      source: 'manual',
      isReconciled: true,
      accountScope: 'professional',
      reimbursementStatus: 'none',
      createdAt: now,
      updatedAt: now,
    };

    onUpdateDatabase((prev) => ({
      ...prev,
      isDemoData: false,
      transactions: [tx, ...prev.transactions],
      bankAccounts: prev.bankAccounts.map((acc) =>
        acc.id === targetId ? { ...acc, balance: acc.balance + amt, updatedAt: now } : acc
      ),
    }));

    setTopUpAmount('');
    setShowTopUpForm(false);
    setActiveTab('petty');
    setStatusMessage(`Replenished Petty Cash float by ${formatINR(amt)}.`);
  };

  const handleMarkTransactionClaim = (txId: string, nextStatus: 'none' | 'pending' | 'reimbursed') => {
    const today = getTodayISO();
    const now = new Date().toISOString();
    onUpdateDatabase((prev) => ({
      ...prev,
      transactions: prev.transactions.map((t) =>
        t.id === txId
          ? {
              ...t,
              accountScope: nextStatus === 'none' ? 'personal' : 'professional',
              reimbursementStatus: nextStatus,
              reimbursedDate: nextStatus === 'reimbursed' ? today : undefined,
              reimbursementNote:
                nextStatus === 'reimbursed' ? settleNote.trim() || 'Settled' : t.reimbursementNote,
              updatedAt: now,
            }
          : t
      ),
    }));
    setSelectedClaimIds((prev) => prev.filter((id) => id !== txId));
  };

  const handleSettleSelectedClaims = () => {
    if (selectedClaimIds.length === 0) return;
    const idSet = new Set(selectedClaimIds);
    const settledAmount = db.transactions
      .filter((t) => idSet.has(t.id))
      .reduce((sum, t) => sum + t.amount, 0);
    const targetCreditAcc =
      settleIntoAccountId === '__none__'
        ? ''
        : settleIntoAccountId === '__default__'
          ? personalAccounts[0]?.id || ''
          : personalAccounts.some((a) => a.id === settleIntoAccountId)
            ? settleIntoAccountId
            : personalAccounts[0]?.id || '';
    const today = getTodayISO();
    const now = new Date().toISOString();

    const settlementCreditTx: Transaction | null =
      targetCreditAcc && settledAmount > 0
        ? {
            id: createId('tx'),
            userId,
            accountId: targetCreditAcc,
            type: 'credit',
            amount: settledAmount,
            date: today,
            time: new Date().toTimeString().slice(0, 5),
            channel: 'BANK_TRANSFER',
            merchant: 'Expense Reimbursement Settlement',
            description:
              settleNote.trim() || `Reimbursement for ${selectedClaimIds.length} claim(s)`,
            category: 'Other Expenses',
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
      transactions: [
        ...(settlementCreditTx ? [settlementCreditTx] : []),
        ...prev.transactions.map((t) =>
          idSet.has(t.id)
            ? {
                ...t,
                reimbursementStatus: 'reimbursed' as const,
                reimbursedDate: today,
                reimbursementNote: settleNote.trim() || 'Settled in batch',
                updatedAt: now,
              }
            : t
        ),
      ],
      bankAccounts: prev.bankAccounts.map((acc) => {
        if (acc.id !== targetCreditAcc) return acc;
        const nextBalance =
          acc.accountType === 'credit_card'
            ? acc.balance - settledAmount
            : acc.balance + settledAmount;
        return { ...acc, balance: nextBalance, updatedAt: now };
      }),
    }));

    setSelectedClaimIds([]);
    setSettleNote('');
    setStatusMessage(
      `Settled ${idSet.size} claim(s) totaling ${formatINR(settledAmount)}${
        targetCreditAcc ? ' and credited your Personal Account balance.' : '.'
      }`
    );
  };

  const handleExportClaimsCsv = () => {
    const rows = [
      [
        'Entry Date',
        'Bill Number',
        'Bill Date',
        'Title',
        'Vendor',
        'Expense Description',
        'Remark',
        'Category',
        'Paid From',
        'Scope',
        'Amount (INR)',
        'Reimbursement Status',
        'Settled Date',
      ],
      ...db.transactions
        .filter(
          (t) =>
            getTransactionAccountScope(t, db.bankAccounts) === 'professional' ||
            t.reimbursementStatus === 'pending' ||
            t.reimbursementStatus === 'reimbursed'
        )
        .map((t) => [
          formatDateDDMMYYYY(t.date),
          `"${(t.billNumber || t.referenceId || '').replace(/"/g, '""')}"`,
          t.billDate ? formatDateDDMMYYYY(t.billDate) : '',
          `"${t.merchant.replace(/"/g, '""')}"`,
          `"${(t.vendor || '').replace(/"/g, '""')}"`,
          `"${(t.description || '').replace(/"/g, '""')}"`,
          `"${(t.remark || t.reimbursementNote || '').replace(/"/g, '""')}"`,
          `"${t.category.replace(/"/g, '""')}"`,
          `"${getAccountName(t.accountId).replace(/"/g, '""')}"`,
          getTransactionAccountScope(t, db.bankAccounts),
          String(t.amount),
          t.reimbursementStatus || 'none',
          t.reimbursedDate ? formatDateDDMMYYYY(t.reimbursedDate) : '',
        ]),
    ];
    const csv = rows.map((r) => r.join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `smartmoney_petty_cash_reimbursements_${getTodayISO()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const activeRows =
    activeTab === 'pending'
      ? metrics.pendingClaims
      : activeTab === 'petty'
        ? metrics.pettyLedger
        : activeTab === 'personal'
          ? metrics.personalLedger
          : metrics.settledClaims;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100">
            Petty Cash &amp; Personal Reimbursement Tracker
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Track company petty cash float separately from personal out-of-pocket spend for clear visibility &amp; fast reimbursement
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setShowExpenseForm((v) => !v);
              setShowTopUpForm(false);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            Log Work / Petty Cash Expense
          </button>
          {pettyAccounts.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setShowTopUpForm((v) => !v);
                setShowExpenseForm(false);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 shrink-0"
            >
              <RefreshCw className="w-3.5 h-3.5 text-sky-600" />
              Top Up Petty Cash
            </button>
          )}
          <button
            type="button"
            onClick={handleExportClaimsCsv}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            Export Claims CSV
          </button>
        </div>
      </div>

      {statusMessage && (
        <div className="text-xs text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 rounded-xl px-4 py-3 flex items-center justify-between gap-2">
          <span>{statusMessage}</span>
          <button
            type="button"
            onClick={() => setStatusMessage('')}
            className="text-emerald-700 dark:text-emerald-400 font-semibold"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* 4-Tile Visibility KPI Strip */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div>
          <div className="text-xs text-slate-500 dark:text-slate-400">Petty Cash Float Balance</div>
          <div className="mt-1 text-lg font-bold font-mono tabular-nums text-sky-700 dark:text-sky-400">
            {formatINR(metrics.pettyCashBalance, false, masked)}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
            {primaryPettyAccount
              ? `Opening ${formatINRCompact(primaryPettyTotals.openingBalance, masked)} · Spent ${formatINRCompact(metrics.pettySpentTotal, masked)}`
              : `No account · Spent ${formatINRCompact(metrics.pettySpentTotal, masked)}`}
          </div>
        </div>

        <div>
          <div className="text-xs text-slate-500 dark:text-slate-400">Personal Accounts Balance</div>
          <div className="mt-1 text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
            {formatINR(metrics.personalBalance, false, masked)}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            {personalAccounts.length} personal account(s) · Net worth safe
          </div>
        </div>

        <div>
          <div className="text-xs text-slate-500 dark:text-slate-400">
            Pending Reimbursement (Owed)
          </div>
          <div className="mt-1 text-lg font-bold font-mono tabular-nums text-amber-700 dark:text-amber-400">
            {formatINR(metrics.pendingTotal, false, masked)}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            {metrics.pendingClaims.length} personal-paid work claim(s)
          </div>
        </div>

        <div>
          <div className="text-xs text-slate-500 dark:text-slate-400">Reimbursed / Settled</div>
          <div className="mt-1 text-lg font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
            {formatINR(metrics.settledTotal, false, masked)}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            {metrics.settledClaims.length} settled claim(s)
          </div>
        </div>
      </section>

      {/* Single Petty Cash Account Setup (only shown when no petty cash account exists) */}
      {!primaryPettyAccount && (
        <section className="bg-white dark:bg-slate-900 border border-sky-200 dark:border-sky-900/70 rounded-2xl p-5 space-y-4">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Set Up Petty Cash Account
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Only one petty cash account is managed here. Enter its name and opening balance to start tracking expenses.
            </p>
          </div>

          <form onSubmit={handleCreatePettyAccount} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs items-end">
            <div>
              <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                Account Name *
              </label>
              <input
                type="text"
                required
                value={pettySetupName}
                onChange={(e) => setPettySetupName(e.target.value)}
                placeholder="Office Petty Cash"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                Office / Organization *
              </label>
              <input
                type="text"
                required
                value={pettySetupOrg}
                onChange={(e) => setPettySetupOrg(e.target.value)}
                placeholder="Company Imprest"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                Opening Balance (₹)
              </label>
              <input
                type="number"
                step="any"
                value={pettySetupOpeningBalance}
                onChange={(e) => setPettySetupOpeningBalance(e.target.value)}
                placeholder="0"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
              />
            </div>
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white font-semibold inline-flex items-center justify-center gap-1.5"
            >
              <Plus className="w-3.5 h-3.5" />
              Create Petty Cash Account
            </button>
          </form>
        </section>
      )}

      {/* Log Work / Petty Cash Expense Form */}
      {showExpenseForm && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Log Professional / Petty Cash Expense
            </h3>
            <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl">
              <button
                type="button"
                onClick={() => {
                  setExpenseMode('claimable_personal');
                  setExpAccountId('');
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                  expenseMode === 'claimable_personal'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                Paid via Personal (Claim Reimbursement)
              </button>
              <button
                type="button"
                onClick={() => {
                  setExpenseMode('petty_cash_float');
                  setExpAccountId('');
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                  expenseMode === 'petty_cash_float'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                Paid via Petty Cash Float
              </button>
            </div>
          </div>

          <form onSubmit={handleAddWorkExpense} className="space-y-3 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                  Expense Title *
                </label>
                <input
                  type="text"
                  required
                  value={expMerchant}
                  onChange={(e) => setExpMerchant(e.target.value)}
                  placeholder="e.g. Uber Client Visit, Courier"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                  Vendor
                </label>
                <input
                  type="text"
                  value={expVendor}
                  onChange={(e) => setExpVendor(e.target.value)}
                  placeholder="e.g. DTDC, Uber India, Reliance"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                  Amount (₹) *
                </label>
                <input
                  type="number"
                  required
                  min={1}
                  step="any"
                  value={expAmount}
                  onChange={(e) => setExpAmount(e.target.value)}
                  placeholder="0"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                  Bill Number
                </label>
                <input
                  type="text"
                  value={expBillNumber}
                  onChange={(e) => setExpBillNumber(e.target.value)}
                  placeholder="e.g. INV-2026-042"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                  Bill Date
                </label>
                <input
                  type="date"
                  value={expBillDate}
                  onChange={(e) => setExpBillDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                  Category
                </label>
                <select
                  value={expCategory}
                  onChange={(e) => setExpCategory(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  {PETTY_CASH_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                  Paid From Account
                </label>
                {expenseMode === 'petty_cash_float' ? (
                  <div className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 text-slate-700 dark:text-slate-200 font-medium truncate">
                    {primaryPettyAccount
                      ? `${primaryPettyAccount.nickname} (${formatINR(primaryPettyAccount.balance, false, masked)})`
                      : 'Set up your Petty Cash Account first'}
                  </div>
                ) : (
                  <select
                    value={expAccountId}
                    onChange={(e) => setExpAccountId(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  >
                    <option value="">
                      {personalAccounts[0]
                        ? `Default: ${personalAccounts[0].nickname}`
                        : 'Personal Cash / Account'}
                    </option>
                    {personalAccounts.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.nickname} ({formatINR(a.balance, false, masked)})
                      </option>
                    ))}
                  </select>
                )}
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                  Payment / Entry Date
                </label>
                <input
                  type="date"
                  value={expDate}
                  onChange={(e) => setExpDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                  Remark
                </label>
                <input
                  type="text"
                  value={expRemark}
                  onChange={(e) => setExpRemark(e.target.value)}
                  placeholder="e.g. Approved by manager / urgent"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-end">
              <div className="flex-1">
                <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                  Expense Description
                </label>
                <input
                  type="text"
                  value={expDescription}
                  onChange={(e) => setExpDescription(e.target.value)}
                  placeholder="Detailed description of items, purpose, or client visit"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <button
                type="submit"
                className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold shrink-0"
              >
                Save Expense
              </button>
            </div>
          </form>
        </section>
      )}

      {/* Replenish Petty Cash Form */}
      {showTopUpForm && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-3">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Replenish Petty Cash Float (Imprest Top-Up)
          </h3>
          <form onSubmit={handleReplenishPettyCash} className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs items-center">
            <div className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 text-slate-700 dark:text-slate-200 font-medium truncate">
              {primaryPettyAccount
                ? `${primaryPettyAccount.nickname} (${formatINR(primaryPettyAccount.balance, false, masked)})`
                : 'No petty cash account'}
            </div>
            <input
              type="number"
              required
              min={1}
              step="any"
              value={topUpAmount}
              onChange={(e) => setTopUpAmount(e.target.value)}
              placeholder="Top-up Amount (₹)"
              className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
            />
            <input
              type="text"
              value={topUpNote}
              onChange={(e) => setTopUpNote(e.target.value)}
              placeholder="Reference / Voucher Note"
              className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white font-semibold"
            >
              Add to Petty Cash Float
            </button>
          </form>
        </section>
      )}

      {/* Visibility Split: Accounts Summary + Quick Claim from Personal SMS/Transactions */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-4">
          <div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Petty Cash vs Personal Claims Mix
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Clear visibility between your single petty cash float and personal reimbursements
            </p>
          </div>

          <DonutChart
            slices={[
              { label: 'Petty Cash Spent', value: metrics.pettySpentTotal, color: '#0284c7' },
              { label: 'Pending Reimbursement', value: metrics.pendingTotal, color: '#d97706' },
              { label: 'Settled / Reimbursed', value: metrics.settledTotal, color: '#059669' },
            ]}
            centerLabel="Work Total"
            centerValue={formatINRCompact(
              metrics.pettySpentTotal + metrics.pendingTotal + metrics.settledTotal,
              masked
            )}
            masked={masked}
          />

          <div
            className={`pt-3 border-t border-slate-100 dark:border-slate-800 grid grid-cols-1 gap-3 text-xs ${
              pettyAccounts.length > 0 ? 'sm:grid-cols-2' : ''
            }`}
          >
            {primaryPettyAccount && (
              <div className="p-3 rounded-xl bg-sky-50/70 dark:bg-sky-950/30 border border-sky-200/60 dark:border-sky-900/60 space-y-2">
                <div className="flex items-center justify-between gap-2 font-semibold text-sky-700 dark:text-sky-400">
                  <span className="inline-flex items-center gap-1.5">
                    <Briefcase className="w-3.5 h-3.5" />
                    Petty Cash Account
                  </span>
                  <span className="font-mono tabular-nums text-[11px]">
                    {formatINR(primaryPettyAccount.balance, false, masked)}
                  </span>
                </div>

                {isEditingPettyAccount ? (
                  <form onSubmit={handleSavePettyAccount} className="space-y-2 pt-1">
                    <input
                      type="text"
                      required
                      value={editPettyName}
                      onChange={(e) => setEditPettyName(e.target.value)}
                      placeholder="Account Name"
                      className="w-full px-2.5 py-1.5 rounded-lg border border-sky-200 dark:border-sky-800 bg-white dark:bg-slate-950 text-[11px]"
                    />
                    <input
                      type="text"
                      required
                      value={editPettyOrg}
                      onChange={(e) => setEditPettyOrg(e.target.value)}
                      placeholder="Office / Organization"
                      className="w-full px-2.5 py-1.5 rounded-lg border border-sky-200 dark:border-sky-800 bg-white dark:bg-slate-950 text-[11px]"
                    />
                    <div>
                      <label className="block text-[10px] font-medium text-slate-500 dark:text-slate-400 mb-0.5">
                        Opening Balance (₹)
                      </label>
                      <input
                        type="number"
                        step="any"
                        required
                        value={editPettyOpeningBalance}
                        onChange={(e) => setEditPettyOpeningBalance(e.target.value)}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-sky-200 dark:border-sky-800 bg-white dark:bg-slate-950 font-mono text-[11px]"
                      />
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="submit"
                        className="px-2.5 py-1 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-[11px] font-semibold"
                      >
                        Save
                      </button>
                      <button
                        type="button"
                        onClick={() => setIsEditingPettyAccount(false)}
                        className="px-2.5 py-1 rounded-lg text-slate-500 hover:underline text-[11px]"
                      >
                        Cancel
                      </button>
                    </div>
                  </form>
                ) : (
                  <div className="space-y-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="truncate font-medium text-slate-800 dark:text-slate-200">
                          {primaryPettyAccount.nickname}
                        </div>
                        <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                          {primaryPettyAccount.bankName} · Opening{' '}
                          <span className="font-mono tabular-nums font-medium text-slate-700 dark:text-slate-300">
                            {formatINR(primaryPettyTotals.openingBalance, false, masked)}
                          </span>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={handleOpenEditPettyAccount}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-sky-200 dark:border-sky-800 bg-white/80 dark:bg-slate-900/60 text-[10px] font-medium text-sky-700 dark:text-sky-300 hover:border-sky-400 shrink-0"
                        title="Edit petty cash account & opening balance"
                      >
                        <Pencil className="w-2.5 h-2.5" />
                        Edit Opening
                      </button>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {primaryPettyAccount.accountType !== 'petty_cash' && (
                        <button
                          type="button"
                          onClick={() => handleMoveAccountToPersonal(primaryPettyAccount)}
                          className="text-[10px] font-medium text-emerald-700 dark:text-emerald-400 hover:underline"
                        >
                          Move to Personal
                        </button>
                      )}
                      {confirmDeleteAccountId === primaryPettyAccount.id ? (
                        <span className="inline-flex items-center gap-1.5 text-[10px]">
                          <button
                            type="button"
                            onClick={() => handleDeleteAccount(primaryPettyAccount)}
                            className="font-semibold text-rose-600 dark:text-rose-400 hover:underline"
                          >
                            Confirm Remove
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteAccountId(null)}
                            className="text-slate-500 hover:underline"
                          >
                            Cancel
                          </button>
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteAccountId(primaryPettyAccount.id)}
                          className="inline-flex items-center gap-0.5 text-[10px] text-slate-400 hover:text-rose-600 dark:hover:text-rose-400"
                          title={`Remove ${primaryPettyAccount.nickname}`}
                        >
                          <Trash2 className="w-2.5 h-2.5" />
                          Remove
                        </button>
                      )}
                    </div>
                  </div>
                )}

                {extraPettyAccounts.length > 0 && (
                  <div className="pt-2 border-t border-sky-200/70 dark:border-sky-900/60 space-y-1.5">
                    <p className="text-[10px] text-amber-700 dark:text-amber-400 font-medium">
                      Only one petty cash account should be active. Move or remove extra account(s):
                    </p>
                    {extraPettyAccounts.map((a) => (
                      <div key={a.id} className="flex items-start justify-between gap-2 text-[11px]">
                        <div className="min-w-0">
                          <div className="truncate font-medium text-slate-700 dark:text-slate-300">
                            {a.nickname}
                          </div>
                          <div className="flex flex-wrap items-center gap-2 mt-0.5">
                            <button
                              type="button"
                              onClick={() => handleMoveAccountToPersonal(a)}
                              className="text-[10px] font-medium text-emerald-700 dark:text-emerald-400 hover:underline"
                            >
                              Move to Personal
                            </button>
                            {confirmDeleteAccountId === a.id ? (
                              <span className="inline-flex items-center gap-1.5 text-[10px]">
                                <button
                                  type="button"
                                  onClick={() => handleDeleteAccount(a)}
                                  className="font-semibold text-rose-600 dark:text-rose-400 hover:underline"
                                >
                                  Confirm Remove
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteAccountId(null)}
                                  className="text-slate-500 hover:underline"
                                >
                                  Cancel
                                </button>
                              </span>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteAccountId(a.id)}
                                className="inline-flex items-center gap-0.5 text-[10px] text-slate-400 hover:text-rose-600 dark:hover:text-rose-400"
                              >
                                <Trash2 className="w-2.5 h-2.5" />
                                Remove
                              </button>
                            )}
                          </div>
                        </div>
                        <span className="font-mono tabular-nums font-semibold shrink-0">
                          {formatINR(a.balance, false, masked)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50">
              <div className="flex items-center gap-1.5 font-semibold text-emerald-700 dark:text-emerald-400">
                <Building2 className="w-3.5 h-3.5" />
                Personal Accounts
              </div>
              {personalAccounts.length === 0 ? (
                <p className="text-[11px] text-slate-500 mt-1">No personal bank/card linked yet.</p>
              ) : (
                <div className="mt-1.5 space-y-1">
                  {personalAccounts.map((a) => (
                    <div key={a.id} className="flex justify-between gap-2">
                      <span className="truncate text-slate-700 dark:text-slate-300">{a.nickname}</span>
                      <span className="font-mono tabular-nums font-semibold">
                        {formatINR(a.balance, false, masked)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </section>

        {/* Tag Existing Personal Account Transactions for Reimbursement */}
        <section className="lg:col-span-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-4">
          <div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Quick-Tag Personal Account Expenses for Reimbursement
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Paid for client travel, meals, or office supplies via your Personal Account or SMS import? Flag it here in 1 click.
            </p>
          </div>

          {metrics.recentUntaggedPersonalDebits.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
              No untagged personal expenses found. Log an expense above or import bank SMS to tag reimbursable items.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {metrics.recentUntaggedPersonalDebits.map((tx) => (
                <div key={tx.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {tx.merchant}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                      {formatDateDDMMYYYY(tx.date)} · {tx.category} · {getAccountName(tx.accountId)}
                    </div>
                  </div>
                  <div className="flex items-center gap-2.5 shrink-0">
                    <span className="font-mono tabular-nums font-bold text-slate-900 dark:text-slate-100">
                      {formatINR(tx.amount, false, masked)}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleMarkTransactionClaim(tx.id, 'pending')}
                      className="px-2.5 py-1 rounded-lg border border-amber-300 dark:border-amber-800 text-amber-700 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/40 font-medium"
                    >
                      Claim Reimbursement
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Claims & Account Ledgers */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl overflow-x-auto">
            <button
              type="button"
              onClick={() => setActiveTab('pending')}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap ${
                activeTab === 'pending'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Pending Claims ({metrics.pendingClaims.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('petty')}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap ${
                activeTab === 'petty'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Petty Cash Ledger ({metrics.pettyLedger.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('personal')}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap ${
                activeTab === 'personal'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Personal Account ({metrics.personalLedger.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('settled')}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap ${
                activeTab === 'settled'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Settled History ({metrics.settledClaims.length})
            </button>
          </div>

          {activeTab === 'pending' && selectedClaimIds.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              {personalAccounts.length > 0 && (
                <select
                  value={
                    settleIntoAccountId === '__none__'
                      ? '__none__'
                      : personalAccounts.some((a) => a.id === settleIntoAccountId)
                        ? settleIntoAccountId
                        : personalAccounts[0]?.id || '__none__'
                  }
                  onChange={(e) => setSettleIntoAccountId(e.target.value)}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  <option value="__none__">Do not credit account balance</option>
                  {personalAccounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      Credit to: {a.nickname}
                    </option>
                  ))}
                </select>
              )}
              <input
                type="text"
                value={settleNote}
                onChange={(e) => setSettleNote(e.target.value)}
                placeholder="Voucher / UTR note"
                className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 w-36"
              />
              <button
                type="button"
                onClick={handleSettleSelectedClaims}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                Settle Selected ({selectedClaimIds.length})
              </button>
            </div>
          )}
        </div>

        {activeRows.length === 0 ? (
          <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
            No entries in this view yet.
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {activeRows.map((tx) => {
              const isSelected = selectedClaimIds.includes(tx.id);
              return (
                <div
                  key={tx.id}
                  className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    {activeTab === 'pending' && (
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={(e) =>
                          setSelectedClaimIds((prev) =>
                            e.target.checked ? [...prev, tx.id] : prev.filter((id) => id !== tx.id)
                          )
                        }
                        className="mt-1 rounded border-slate-300 text-emerald-600"
                      />
                    )}
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                        <Receipt className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span className="truncate">{tx.merchant}</span>
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 space-y-0.5">
                        <div>
                          {formatDateDDMMYYYY(tx.date)} · {tx.category} · {getAccountName(tx.accountId)}
                          {tx.vendor && (
                            <span className="text-slate-700 dark:text-slate-300 font-medium">
                              {' '}· Vendor: {tx.vendor}
                            </span>
                          )}
                          {(tx.billNumber || tx.referenceId) && (
                            <span className="font-mono text-indigo-700 dark:text-indigo-300">
                              {' '}· Bill #{tx.billNumber || tx.referenceId}
                            </span>
                          )}
                          {tx.billDate && (
                            <span className="font-mono">
                              {' '}({formatDateDDMMYYYY(tx.billDate)})
                            </span>
                          )}
                          {tx.reimbursementStatus === 'pending' && (
                            <span className="text-amber-700 dark:text-amber-400 font-medium">
                              {' '}· Pending Reimbursement
                            </span>
                          )}
                          {tx.reimbursementStatus === 'reimbursed' && (
                            <span className="text-emerald-700 dark:text-emerald-400 font-medium">
                              {' '}· Reimbursed {tx.reimbursedDate ? `on ${formatDateDDMMYYYY(tx.reimbursedDate)}` : ''}
                            </span>
                          )}
                        </div>
                        {(tx.description || tx.remark) && (
                          <div className="text-[11px] text-slate-600 dark:text-slate-400">
                            {tx.description && <span>{tx.description}</span>}
                            {tx.description && tx.remark && <span aria-hidden="true"> · </span>}
                            {tx.remark && (
                              <span className="italic text-slate-500 dark:text-slate-300">
                                Remark: {tx.remark}
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                    <span
                      className={`text-sm font-bold font-mono tabular-nums ${
                        tx.type === 'credit'
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-slate-900 dark:text-slate-100'
                      }`}
                    >
                      {tx.type === 'credit' ? '+' : '-'}
                      {formatINR(tx.amount, false, masked)}
                    </span>

                    {activeTab === 'pending' && (
                      <button
                        type="button"
                        onClick={() => handleMarkTransactionClaim(tx.id, 'reimbursed')}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold"
                      >
                        <Check className="w-3 h-3" />
                        Mark Reimbursed
                      </button>
                    )}

                    {activeTab === 'personal' && tx.type === 'debit' && (
                      <button
                        type="button"
                        onClick={() =>
                          handleMarkTransactionClaim(
                            tx.id,
                            tx.reimbursementStatus === 'pending' ? 'none' : 'pending'
                          )
                        }
                        className={`px-2.5 py-1 rounded-lg border font-medium ${
                          tx.reimbursementStatus === 'pending'
                            ? 'border-amber-300 text-amber-700 dark:text-amber-400'
                            : 'border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        {tx.reimbursementStatus === 'pending' ? 'Remove Claim' : 'Claim Work'}
                      </button>
                    )}

                    {activeTab === 'settled' && (
                      <button
                        type="button"
                        onClick={() => handleMarkTransactionClaim(tx.id, 'pending')}
                        className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400"
                      >
                        Reopen Claim
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => handleOpenEdit(tx)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-indigo-400 hover:text-indigo-700 dark:hover:text-indigo-300 font-medium"
                      title="Edit ledger entry"
                    >
                      <Pencil className="w-3 h-3" />
                      Edit
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        const now = new Date().toISOString();
                        onUpdateDatabase((prev) => ({
                          ...prev,
                          transactions: prev.transactions.filter((item) => item.id !== tx.id),
                          bankAccounts: prev.bankAccounts.map((acc) => {
                            if (acc.id !== tx.accountId) return acc;
                            const isCreditCard = acc.accountType === 'credit_card';
                            const delta =
                              tx.type === 'debit'
                                ? isCreditCard
                                  ? -tx.amount
                                  : tx.amount
                                : isCreditCard
                                  ? tx.amount
                                  : -tx.amount;
                            return { ...acc, balance: acc.balance + delta, updatedAt: now };
                          }),
                        }));
                        setSelectedClaimIds((prev) => prev.filter((id) => id !== tx.id));
                      }}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600"
                      title="Delete entry"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Edit Petty Cash Ledger Entry Modal */}
      {editingTx && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/55 backdrop-blur-sm">
          <form
            onSubmit={handleSaveEdit}
            className="w-full max-w-2xl max-h-[90vh] overflow-y-auto sky-accent-surface border border-slate-200 dark:border-slate-700 rounded-[28px] p-6 space-y-4 shadow-2xl text-xs"
          >
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  Edit Petty Cash Ledger Entry
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Update bill number, bill date, vendor, remark, expense description, or account balance
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingTx(null)}
                className="p-1.5 rounded-full text-slate-500 hover:bg-slate-200/70 dark:hover:bg-slate-800"
                aria-label="Close edit modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Entry Type
                </label>
                <select
                  value={editType}
                  onChange={(e) => setEditType(e.target.value as 'debit' | 'credit')}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  <option value="debit">Expense (Debit)</option>
                  <option value="credit">Top-Up / Credit</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Amount (₹) *
                </label>
                <input
                  type="number"
                  required
                  min={0.01}
                  step="any"
                  value={editAmount}
                  onChange={(e) => setEditAmount(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Account
                </label>
                <select
                  value={editAccountId}
                  onChange={(e) => setEditAccountId(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  {db.bankAccounts.map((acc) => (
                    <option key={acc.id} value={acc.id}>
                      {acc.nickname} ({acc.accountType === 'petty_cash' ? 'Petty Cash' : acc.bankName})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Expense Title *
                </label>
                <input
                  type="text"
                  required
                  value={editMerchant}
                  onChange={(e) => setEditMerchant(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Vendor
                </label>
                <input
                  type="text"
                  value={editVendor}
                  onChange={(e) => setEditVendor(e.target.value)}
                  placeholder="Vendor / Supplier name"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Category
                </label>
                <select
                  value={editCategory}
                  onChange={(e) => setEditCategory(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  {PETTY_CASH_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                  {!PETTY_CASH_CATEGORIES.includes(editCategory) && (
                    <option value={editCategory}>{editCategory}</option>
                  )}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Bill Number
                </label>
                <input
                  type="text"
                  value={editBillNumber}
                  onChange={(e) => setEditBillNumber(e.target.value)}
                  placeholder="e.g. INV-2026-042"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Bill Date
                </label>
                <input
                  type="date"
                  value={editBillDate}
                  onChange={(e) => setEditBillDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Entry / Payment Date
                </label>
                <input
                  type="date"
                  value={editDate}
                  onChange={(e) => setEditDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Expense Description
                </label>
                <textarea
                  rows={2}
                  value={editDescription}
                  onChange={(e) => setEditDescription(e.target.value)}
                  placeholder="Describe the items, trip, or purpose of this expense"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Remark
                </label>
                <textarea
                  rows={2}
                  value={editRemark}
                  onChange={(e) => setEditRemark(e.target.value)}
                  placeholder="Internal remark, approval note, or audit comment"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-200/70 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <label className="text-[11px] font-medium text-slate-600 dark:text-slate-400">
                  Claim Status:
                </label>
                <select
                  value={editReimbursementStatus}
                  onChange={(e) =>
                    setEditReimbursementStatus(e.target.value as 'none' | 'pending' | 'reimbursed')
                  }
                  className="px-2.5 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  <option value="none">Petty Cash / Direct</option>
                  <option value="pending">Pending Reimbursement</option>
                  <option value="reimbursed">Reimbursed / Settled</option>
                </select>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setEditingTx(null)}
                  className="px-4 py-2 rounded-full text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-full text-xs font-semibold nd-nav-active"
                >
                  Save Changes
                </button>
              </div>
            </div>

            {editError && (
              <p className="text-xs font-medium text-rose-600 dark:text-rose-400">{editError}</p>
            )}
          </form>
        </div>
      )}
    </div>
  );
}
