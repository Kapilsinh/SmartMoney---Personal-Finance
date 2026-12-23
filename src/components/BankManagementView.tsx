import { useMemo, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Briefcase,
  Building2,
  Check,
  CheckCircle2,
  Circle,
  CreditCard,
  History,
  Landmark,
  Pencil,
  Plus,
  Scale,
  Search,
  Smartphone,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';
import {
  DEFAULT_EXPENSE_CATEGORIES,
  type BankAccount,
  type SmartMoneyDatabase,
  type Transaction,
  type TransactionChannel,
} from '../types/finance';
import {
  createId,
  formatDateDDMMYYYY,
  formatINR,
  getTodayISO,
} from '../utils/formatters';

interface BankManagementViewProps {
  db: SmartMoneyDatabase;
  masked: boolean;
  onUpdateDatabase: (updater: (prev: SmartMoneyDatabase) => SmartMoneyDatabase) => void;
}

type BankTab = 'accounts' | 'history' | 'reconciliation' | 'upi';
type AccountFilter = 'all' | 'liquid' | 'credit_card' | 'petty_cash';
type AccountType = BankAccount['accountType'];
type AccountScope = 'personal' | 'professional';

const INDIAN_BANKS = [
  'HDFC Bank',
  'ICICI Bank',
  'State Bank of India',
  'Axis Bank',
  'Kotak Mahindra',
  'IDFC First',
  'Canara Bank',
  'PNB',
  'IndusInd',
  'Federal Bank',
];

const QUICK_BANK_CHIPS = ['HDFC Bank', 'ICICI Bank', 'SBI', 'Axis Bank', 'Kotak', 'IDFC First'];

const ACCOUNT_TYPE_LABELS: Record<AccountType, string> = {
  savings: 'Savings',
  current: 'Current',
  credit_card: 'Credit Card',
  petty_cash: 'Petty Cash',
};

const CHANNELS: TransactionChannel[] = [
  'UPI',
  'NEFT',
  'IMPS',
  'BANK_TRANSFER',
  'POS',
  'ATM',
  'CREDIT_CARD',
  'MANUAL',
];

function getAccountTypeIcon(type: AccountType) {
  switch (type) {
    case 'credit_card':
      return CreditCard;
    case 'petty_cash':
      return Briefcase;
    case 'current':
      return Landmark;
    default:
      return Building2;
  }
}

function getChannelBadgeClass(channel: TransactionChannel) {
  if (channel === 'UPI') {
    return 'bg-sky-500/15 text-sky-700 dark:text-sky-300 border border-sky-500/25';
  }
  if (channel === 'NEFT' || channel === 'IMPS' || channel === 'BANK_TRANSFER') {
    return 'bg-indigo-500/12 text-indigo-700 dark:text-indigo-300 border border-indigo-500/20';
  }
  if (channel === 'CREDIT_CARD') {
    return 'bg-rose-500/12 text-rose-700 dark:text-rose-300 border border-rose-500/20';
  }
  return 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200/70 dark:border-slate-700';
}

export function BankManagementView({
  db,
  masked,
  onUpdateDatabase,
}: BankManagementViewProps) {
  const [activeTab, setActiveTab] = useState<BankTab>('accounts');
  const [filter, setFilter] = useState<AccountFilter>('all');
  const [formOpen, setFormOpen] = useState(false);
  const [transferOpen, setTransferOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [quickBalanceId, setQuickBalanceId] = useState<string | null>(null);
  const [quickBalanceValue, setQuickBalanceValue] = useState('');
  const [feedback, setFeedback] = useState<string>('');

  // Account form state
  const [bankName, setBankName] = useState('');
  const [nickname, setNickname] = useState('');
  const [accountLast4, setAccountLast4] = useState('');
  const [accountType, setAccountType] = useState<AccountType>('savings');
  const [accountScope, setAccountScope] = useState<AccountScope>('personal');
  const [balance, setBalance] = useState('');
  const [smsSenderHints, setSmsSenderHints] = useState('');
  const [formError, setFormError] = useState('');

  // Internal transfer state
  const [fromAccountId, setFromAccountId] = useState('');
  const [toAccountId, setToAccountId] = useState('');
  const [transferAmount, setTransferAmount] = useState('');
  const [transferDate, setTransferDate] = useState(getTodayISO());
  const [transferNote, setTransferNote] = useState('');
  const [recordTransactions, setRecordTransactions] = useState(true);
  const [transferError, setTransferError] = useState('');

  // Transaction History state
  const [histAccountId, setHistAccountId] = useState<string>('all');
  const [histType, setHistType] = useState<'all' | 'credit' | 'debit'>('all');
  const [histChannel, setHistChannel] = useState<'all' | TransactionChannel>('all');
  const [histReconciled, setHistReconciled] = useState<'all' | 'reconciled' | 'unreconciled'>('all');
  const [histSearch, setHistSearch] = useState('');

  // Balance Reconciliation state
  const [reconAccountId, setReconAccountId] = useState<string>(() => db.bankAccounts[0]?.id || '');
  const [statementDate, setStatementDate] = useState<string>(getTodayISO());
  const [statementBalanceInput, setStatementBalanceInput] = useState<string>('');
  const [reconNote, setReconNote] = useState<string>('');

  // UPI Transactions state
  const [upiAccountId, setUpiAccountId] = useState<string>('all');
  const [upiSearch, setUpiSearch] = useState('');
  const [upiFormOpen, setUpiFormOpen] = useState(false);
  const [upiDirection, setUpiDirection] = useState<'debit' | 'credit'>('debit');
  const [upiAmount, setUpiAmount] = useState('');
  const [upiMerchant, setUpiMerchant] = useState('');
  const [upiCategory, setUpiCategory] = useState<string>('Other Expenses');
  const [upiRef, setUpiRef] = useState('');
  const [upiDate, setUpiDate] = useState(getTodayISO());
  const [upiFormAccountId, setUpiFormAccountId] = useState<string>('');
  const [upiNote, setUpiNote] = useState('');
  const [upiError, setUpiError] = useState('');

  const showToast = (msg: string) => {
    setFeedback(msg);
    window.setTimeout(() => {
      setFeedback((prev) => (prev === msg ? '' : prev));
    }, 3400);
  };

  const accounts = db.bankAccounts;
  const accountById = useMemo(() => new Map(accounts.map((a) => [a.id, a])), [accounts]);

  const effectiveReconAccountId = useMemo(() => {
    if (reconAccountId && accountById.has(reconAccountId)) return reconAccountId;
    return accounts[0]?.id || '';
  }, [reconAccountId, accountById, accounts]);

  const reconAccount = effectiveReconAccountId ? accountById.get(effectiveReconAccountId) : undefined;

  const summary = useMemo(() => {
    let liquidBalance = 0;
    let creditCardDues = 0;
    let pettyCashBalance = 0;

    for (const acc of accounts) {
      const bal = Number(acc.balance) || 0;
      if (acc.accountType === 'credit_card') {
        creditCardDues += bal;
      } else if (acc.accountType === 'petty_cash' || acc.accountScope === 'professional') {
        pettyCashBalance += bal;
      } else {
        liquidBalance += bal;
      }
    }

    const unreconciledCount = db.transactions.filter((t) => !t.isReconciled).length;
    const upiCount = db.transactions.filter((t) => t.channel === 'UPI').length;

    return {
      liquidBalance,
      creditCardDues,
      pettyCashBalance,
      netCashPosition: liquidBalance - creditCardDues,
      totalCount: accounts.length,
      unreconciledCount,
      upiCount,
    };
  }, [accounts, db.transactions]);

  const txStatsByAccount = useMemo(() => {
    const map = new Map<
      string,
      { inflow: number; outflow: number; txCount: number; unreconciledCount: number; lastTxDate: string }
    >();
    for (const tx of db.transactions) {
      const existing = map.get(tx.accountId) || {
        inflow: 0,
        outflow: 0,
        txCount: 0,
        unreconciledCount: 0,
        lastTxDate: '',
      };
      if (tx.type === 'credit') {
        existing.inflow += Number(tx.amount) || 0;
      } else {
        existing.outflow += Number(tx.amount) || 0;
      }
      existing.txCount += 1;
      if (!tx.isReconciled) existing.unreconciledCount += 1;
      if (!existing.lastTxDate || tx.date > existing.lastTxDate) {
        existing.lastTxDate = tx.date;
      }
      map.set(tx.accountId, existing);
    }
    return map;
  }, [db.transactions]);

  const filteredAccounts = useMemo(() => {
    return accounts.filter((acc) => {
      if (filter === 'all') return true;
      if (filter === 'liquid') {
        return (
          (acc.accountType === 'savings' || acc.accountType === 'current') &&
          acc.accountScope !== 'professional'
        );
      }
      if (filter === 'credit_card') return acc.accountType === 'credit_card';
      return acc.accountType === 'petty_cash' || acc.accountScope === 'professional';
    });
  }, [accounts, filter]);

  // Sorted transactions newest-first
  const sortedTransactions = useMemo(() => {
    return [...db.transactions].sort((a, b) => {
      const dateCmp = (b.date || '').localeCompare(a.date || '');
      if (dateCmp !== 0) return dateCmp;
      return (b.time || '').localeCompare(a.time || '');
    });
  }, [db.transactions]);

  // History filtered list + running totals
  const historyFiltered = useMemo(() => {
    const q = histSearch.trim().toLowerCase();
    return sortedTransactions.filter((tx) => {
      if (histAccountId !== 'all' && tx.accountId !== histAccountId) return false;
      if (histType !== 'all' && tx.type !== histType) return false;
      if (histChannel !== 'all' && tx.channel !== histChannel) return false;
      if (histReconciled === 'reconciled' && !tx.isReconciled) return false;
      if (histReconciled === 'unreconciled' && tx.isReconciled) return false;
      if (q) {
        const hay = `${tx.merchant} ${tx.description} ${tx.category} ${tx.referenceId || ''} ${tx.channel}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [sortedTransactions, histAccountId, histType, histChannel, histReconciled, histSearch]);

  const historyTotals = useMemo(() => {
    let credits = 0;
    let debits = 0;
    for (const tx of historyFiltered) {
      if (tx.type === 'credit') credits += Number(tx.amount) || 0;
      else debits += Number(tx.amount) || 0;
    }
    return { credits, debits, net: credits - debits, count: historyFiltered.length };
  }, [historyFiltered]);

  // Reconciliation metrics for selected account
  const reconData = useMemo(() => {
    if (!reconAccount) {
      return {
        txs: [] as Transaction[],
        unreconciled: [] as Transaction[],
        reconciledCredits: 0,
        reconciledDebits: 0,
        unreconciledNet: 0,
        bookBalance: 0,
        statementBalance: null as number | null,
        variance: 0,
      };
    }

    const txs = sortedTransactions.filter(
      (tx) => tx.accountId === reconAccount.id && (!statementDate || tx.date <= statementDate)
    );
    const unreconciled = txs.filter((tx) => !tx.isReconciled);
    let reconciledCredits = 0;
    let reconciledDebits = 0;
    let unreconciledCredits = 0;
    let unreconciledDebits = 0;

    for (const tx of txs) {
      const amt = Number(tx.amount) || 0;
      if (tx.isReconciled) {
        if (tx.type === 'credit') reconciledCredits += amt;
        else reconciledDebits += amt;
      } else {
        if (tx.type === 'credit') unreconciledCredits += amt;
        else unreconciledDebits += amt;
      }
    }

    const bookBalance = Number(reconAccount.balance) || 0;
    const parsedStmt = statementBalanceInput.trim() === '' ? null : Number(statementBalanceInput);
    const statementBalance = parsedStmt !== null && Number.isFinite(parsedStmt) ? parsedStmt : null;
    // For credit cards, statement balance is outstanding due; variance = statement - book
    const variance =
      statementBalance !== null
        ? Math.round((statementBalance - bookBalance) * 100) / 100
        : 0;

    return {
      txs,
      unreconciled,
      reconciledCredits,
      reconciledDebits,
      unreconciledNet: unreconciledCredits - unreconciledDebits,
      bookBalance,
      statementBalance,
      variance,
    };
  }, [reconAccount, sortedTransactions, statementDate, statementBalanceInput]);

  // UPI transactions list + summary + top merchants
  const upiData = useMemo(() => {
    const q = upiSearch.trim().toLowerCase();
    const allUpi = sortedTransactions.filter((tx) => tx.channel === 'UPI');
    const filtered = allUpi.filter((tx) => {
      if (upiAccountId !== 'all' && tx.accountId !== upiAccountId) return false;
      if (q) {
        const hay = `${tx.merchant} ${tx.description} ${tx.category} ${tx.referenceId || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    let inflow = 0;
    let outflow = 0;
    const merchantSpend = new Map<string, number>();

    for (const tx of filtered) {
      const amt = Number(tx.amount) || 0;
      if (tx.type === 'credit') {
        inflow += amt;
      } else {
        outflow += amt;
        const key = (tx.merchant || 'UPI Payment').trim();
        merchantSpend.set(key, (merchantSpend.get(key) || 0) + amt);
      }
    }

    const topMerchants = [...merchantSpend.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([name, amount]) => ({
        name,
        amount,
        sharePct: outflow > 0 ? Math.round((amount / outflow) * 100) : 0,
      }));

    return {
      filtered,
      inflow,
      outflow,
      net: inflow - outflow,
      count: filtered.length,
      topMerchants,
    };
  }, [sortedTransactions, upiAccountId, upiSearch]);

  const resetForm = () => {
    setEditingId(null);
    setBankName('');
    setNickname('');
    setAccountLast4('');
    setAccountType('savings');
    setAccountScope('personal');
    setBalance('');
    setSmsSenderHints('');
    setFormError('');
  };

  const openAddForm = () => {
    resetForm();
    setTransferOpen(false);
    setActiveTab('accounts');
    setFormOpen(true);
  };

  const openEditForm = (acc: BankAccount) => {
    setEditingId(acc.id);
    setBankName(acc.bankName);
    setNickname(acc.nickname);
    setAccountLast4(acc.accountLast4);
    setAccountType(acc.accountType);
    setAccountScope(acc.accountType === 'petty_cash' ? 'professional' : acc.accountScope || 'personal');
    setBalance(String(acc.balance ?? 0));
    setSmsSenderHints((acc.smsSenderHints || []).join(', '));
    setFormError('');
    setTransferOpen(false);
    setActiveTab('accounts');
    setFormOpen(true);
  };

  const openTransferPanel = () => {
    setFormOpen(false);
    setTransferError('');
    setActiveTab('accounts');
    if (accounts.length >= 2) {
      if (!fromAccountId || !accounts.some((a) => a.id === fromAccountId)) {
        setFromAccountId(accounts[0].id);
      }
      if (
        !toAccountId ||
        toAccountId === fromAccountId ||
        !accounts.some((a) => a.id === toAccountId)
      ) {
        const second = accounts.find((a) => a.id !== (fromAccountId || accounts[0].id));
        if (second) setToAccountId(second.id);
      }
    }
    setTransferOpen(true);
  };

  const jumpToAccountHistory = (accId: string) => {
    setHistAccountId(accId);
    setActiveTab('history');
  };

  const jumpToAccountReconcile = (accId: string) => {
    setReconAccountId(accId);
    setStatementBalanceInput('');
    setActiveTab('reconciliation');
  };

  const handleSaveAccount = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanBank = bankName.trim();
    if (!cleanBank) {
      setFormError('Please enter a bank or organization name.');
      return;
    }

    const effectiveScope: AccountScope =
      accountType === 'petty_cash' ? 'professional' : accountScope;
    const rawLast4 = accountLast4.trim().toUpperCase();
    const cleanLast4 =
      accountType === 'petty_cash' && !rawLast4
        ? 'CASH'
        : rawLast4.slice(-4) || '0000';
    const parsedBalance = Number(balance);
    if (!Number.isFinite(parsedBalance) || parsedBalance < 0) {
      setFormError('Enter a valid non-negative balance.');
      return;
    }

    const hints = smsSenderHints
      .split(',')
      .map((s) => s.trim().toUpperCase())
      .filter(Boolean);
    const cleanNickname =
      nickname.trim() || `${cleanBank} ${ACCOUNT_TYPE_LABELS[accountType]}`;
    const now = new Date().toISOString();

    onUpdateDatabase((prev) => {
      const userId = prev.users[0]?.id || 'user_primary';
      if (editingId) {
        return {
          ...prev,
          bankAccounts: prev.bankAccounts.map((acc) =>
            acc.id === editingId
              ? {
                  ...acc,
                  bankName: cleanBank,
                  nickname: cleanNickname,
                  accountLast4: cleanLast4,
                  accountType,
                  accountScope: effectiveScope,
                  balance: Math.round(parsedBalance * 100) / 100,
                  smsSenderHints: hints,
                  updatedAt: now,
                }
              : acc
          ),
        };
      }

      const newAcc: BankAccount = {
        id: createId('acc'),
        userId,
        bankName: cleanBank,
        nickname: cleanNickname,
        accountLast4: cleanLast4,
        accountType,
        accountScope: effectiveScope,
        balance: Math.round(parsedBalance * 100) / 100,
        smsSenderHints: hints,
        createdAt: now,
        updatedAt: now,
      };
      return {
        ...prev,
        bankAccounts: [newAcc, ...prev.bankAccounts],
      };
    });

    showToast(editingId ? 'Account updated.' : 'Bank account added.');
    resetForm();
    setFormOpen(false);
  };

  const handleSaveQuickBalance = (id: string) => {
    const parsed = Number(quickBalanceValue);
    if (!Number.isFinite(parsed) || parsed < 0) {
      return;
    }
    const now = new Date().toISOString();
    onUpdateDatabase((prev) => ({
      ...prev,
      bankAccounts: prev.bankAccounts.map((acc) =>
        acc.id === id
          ? { ...acc, balance: Math.round(parsed * 100) / 100, updatedAt: now }
          : acc
      ),
    }));
    setQuickBalanceId(null);
    setQuickBalanceValue('');
    showToast('Balance updated.');
  };

  const handleDeleteAccount = (id: string) => {
    onUpdateDatabase((prev) => ({
      ...prev,
      bankAccounts: prev.bankAccounts.filter((acc) => acc.id !== id),
    }));
    setConfirmDeleteId(null);
    showToast('Account removed.');
  };

  const handleTransfer = (e: React.FormEvent) => {
    e.preventDefault();
    const amount = Number(transferAmount);
    if (!fromAccountId || !toAccountId) {
      setTransferError('Select both source and destination accounts.');
      return;
    }
    if (fromAccountId === toAccountId) {
      setTransferError('Source and destination accounts must be different.');
      return;
    }
    if (!Number.isFinite(amount) || amount <= 0) {
      setTransferError('Enter a transfer amount greater than 0.');
      return;
    }

    const fromAcc = accounts.find((a) => a.id === fromAccountId);
    const toAcc = accounts.find((a) => a.id === toAccountId);
    if (!fromAcc || !toAcc) {
      setTransferError('Selected account not found.');
      return;
    }

    const now = new Date().toISOString();
    const dateIso = transferDate || getTodayISO();
    const timeStr = new Date().toTimeString().slice(0, 5);
    const noteText = transferNote.trim();

    onUpdateDatabase((prev) => {
      const userId = prev.users[0]?.id || 'user_primary';
      const updatedAccounts = prev.bankAccounts.map((acc) => {
        if (acc.id === fromAccountId) {
          const delta = acc.accountType === 'credit_card' ? amount : -amount;
          return {
            ...acc,
            balance: Math.max(0, Math.round((acc.balance + delta) * 100) / 100),
            updatedAt: now,
          };
        }
        if (acc.id === toAccountId) {
          const delta = acc.accountType === 'credit_card' ? -amount : amount;
          return {
            ...acc,
            balance: Math.max(0, Math.round((acc.balance + delta) * 100) / 100),
            updatedAt: now,
          };
        }
        return acc;
      });

      let nextTransactions = prev.transactions;
      if (recordTransactions) {
        const refId = `TRF-${Date.now().toString(36).toUpperCase()}`;
        const debitTx: Transaction = {
          id: createId('tx'),
          userId,
          accountId: fromAcc.id,
          type: 'debit',
          amount,
          date: dateIso,
          time: timeStr,
          channel: 'BANK_TRANSFER',
          merchant: toAcc.nickname,
          description: noteText || `Transfer to ${toAcc.bankName} (••${toAcc.accountLast4})`,
          category: toAcc.accountType === 'credit_card' ? 'Bank Charges' : 'Other Expenses',
          source: 'manual',
          isReconciled: true,
          referenceId: refId,
          accountScope:
            fromAcc.accountType === 'petty_cash' || fromAcc.accountScope === 'professional'
              ? 'professional'
              : 'personal',
          createdAt: now,
          updatedAt: now,
        };
        const creditTx: Transaction = {
          id: createId('tx'),
          userId,
          accountId: toAcc.id,
          type: 'credit',
          amount,
          date: dateIso,
          time: timeStr,
          channel: 'BANK_TRANSFER',
          merchant: fromAcc.nickname,
          description: noteText || `Transfer from ${fromAcc.bankName} (••${fromAcc.accountLast4})`,
          category: toAcc.accountType === 'credit_card' ? 'Bank Charges' : 'Other Expenses',
          source: 'manual',
          isReconciled: true,
          referenceId: refId,
          accountScope:
            toAcc.accountType === 'petty_cash' || toAcc.accountScope === 'professional'
              ? 'professional'
              : 'personal',
          createdAt: now,
          updatedAt: now,
        };
        nextTransactions = [debitTx, creditTx, ...prev.transactions];
      }

      return {
        ...prev,
        bankAccounts: updatedAccounts,
        transactions: nextTransactions,
      };
    });

    setTransferAmount('');
    setTransferNote('');
    setTransferError('');
    setTransferOpen(false);
    showToast(
      `Transferred ${formatINR(amount, false, masked)} from ${fromAcc.nickname} to ${toAcc.nickname}.`
    );
  };

  const handleToggleReconciled = (txId: string) => {
    const now = new Date().toISOString();
    onUpdateDatabase((prev) => ({
      ...prev,
      transactions: prev.transactions.map((tx) =>
        tx.id === txId ? { ...tx, isReconciled: !tx.isReconciled, updatedAt: now } : tx
      ),
    }));
  };

  const handleMarkAllReconciled = () => {
    if (!reconAccount || reconData.unreconciled.length === 0) return;
    const ids = new Set(reconData.unreconciled.map((t) => t.id));
    const now = new Date().toISOString();
    onUpdateDatabase((prev) => ({
      ...prev,
      transactions: prev.transactions.map((tx) =>
        ids.has(tx.id) ? { ...tx, isReconciled: true, updatedAt: now } : tx
      ),
    }));
    showToast(`Marked ${ids.size} transaction(s) as reconciled for ${reconAccount.nickname}.`);
  };

  const handlePostReconciliationAdjustment = () => {
    if (!reconAccount || reconData.statementBalance === null) return;
    const diff = reconData.variance;
    if (Math.abs(diff) < 0.01) {
      handleMarkAllReconciled();
      return;
    }

    const absDiff = Math.abs(diff);
    const isCard = reconAccount.accountType === 'credit_card';
    // For standard bank accounts: statement > book => credit adjustment
    // For credit cards: statement due > book due => debit adjustment (extra charge)
    const txType: 'credit' | 'debit' = isCard
      ? diff > 0
        ? 'debit'
        : 'credit'
      : diff > 0
      ? 'credit'
      : 'debit';

    const now = new Date().toISOString();
    const dateIso = statementDate || getTodayISO();
    const timeStr = new Date().toTimeString().slice(0, 5);
    const unreconciledIds = new Set(reconData.unreconciled.map((t) => t.id));

    onUpdateDatabase((prev) => {
      const userId = prev.users[0]?.id || 'user_primary';
      const adjTx: Transaction = {
        id: createId('tx'),
        userId,
        accountId: reconAccount.id,
        type: txType,
        amount: absDiff,
        date: dateIso,
        time: timeStr,
        channel: 'MANUAL',
        merchant: 'Reconciliation Adjustment',
        description:
          reconNote.trim() ||
          `Balance reconciliation to statement (${formatINR(reconData.statementBalance!, false, false)})`,
        category: txType === 'debit' ? 'Bank Charges' : 'Other Expenses',
        source: 'manual',
        isReconciled: true,
        referenceId: `REC-${Date.now().toString(36).toUpperCase()}`,
        accountScope:
          reconAccount.accountType === 'petty_cash' || reconAccount.accountScope === 'professional'
            ? 'professional'
            : 'personal',
        createdAt: now,
        updatedAt: now,
      };

      return {
        ...prev,
        bankAccounts: prev.bankAccounts.map((acc) =>
          acc.id === reconAccount.id
            ? {
                ...acc,
                balance: Math.max(0, Math.round(reconData.statementBalance! * 100) / 100),
                updatedAt: now,
              }
            : acc
        ),
        transactions: [
          adjTx,
          ...prev.transactions.map((tx) =>
            unreconciledIds.has(tx.id) ? { ...tx, isReconciled: true, updatedAt: now } : tx
          ),
        ],
      };
    });

    setReconNote('');
    setStatementBalanceInput('');
    showToast(
      `Reconciled ${reconAccount.nickname} with ${formatINR(absDiff, false, masked)} adjustment.`
    );
  };

  const handleLogUpiTransaction = (e: React.FormEvent) => {
    e.preventDefault();
    const targetAccId = upiFormAccountId || accounts[0]?.id || '';
    const targetAcc = accountById.get(targetAccId);
    if (!targetAcc) {
      setUpiError('Please add a bank account before logging a UPI transaction.');
      return;
    }
    const amt = Number(upiAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      setUpiError('Enter a valid amount greater than 0.');
      return;
    }
    const cleanMerchant = upiMerchant.trim();
    if (!cleanMerchant) {
      setUpiError('Enter a payee / VPA name (e.g. merchant@okaxis).');
      return;
    }

    const now = new Date().toISOString();
    const dateIso = upiDate || getTodayISO();
    const timeStr = new Date().toTimeString().slice(0, 5);

    onUpdateDatabase((prev) => {
      const userId = prev.users[0]?.id || 'user_primary';
      const newTx: Transaction = {
        id: createId('tx'),
        userId,
        accountId: targetAcc.id,
        type: upiDirection,
        amount: Math.round(amt * 100) / 100,
        date: dateIso,
        time: timeStr,
        channel: 'UPI',
        merchant: cleanMerchant,
        description: upiNote.trim() || `UPI ${upiDirection === 'credit' ? 'from' : 'to'} ${cleanMerchant}`,
        category: upiCategory || 'Other Expenses',
        source: 'manual',
        isReconciled: false,
        referenceId: upiRef.trim() || `UPI${Date.now().toString().slice(-8)}`,
        accountScope:
          targetAcc.accountType === 'petty_cash' || targetAcc.accountScope === 'professional'
            ? 'professional'
            : 'personal',
        createdAt: now,
        updatedAt: now,
      };

      const updatedAccounts = prev.bankAccounts.map((acc) => {
        if (acc.id !== targetAcc.id) return acc;
        const delta =
          acc.accountType === 'credit_card'
            ? upiDirection === 'debit'
              ? amt
              : -amt
            : upiDirection === 'credit'
            ? amt
            : -amt;
        return {
          ...acc,
          balance: Math.max(0, Math.round((acc.balance + delta) * 100) / 100),
          updatedAt: now,
        };
      });

      return {
        ...prev,
        bankAccounts: updatedAccounts,
        transactions: [newTx, ...prev.transactions],
      };
    });

    setUpiAmount('');
    setUpiMerchant('');
    setUpiRef('');
    setUpiNote('');
    setUpiError('');
    setUpiFormOpen(false);
    showToast(`UPI ${upiDirection === 'credit' ? 'inflow' : 'payment'} logged to ${targetAcc.nickname}.`);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100">
            Bank Management
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Balances, transaction history, balance reconciliation, and UPI activity
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {accounts.length >= 2 && (
            <button
              type="button"
              onClick={openTransferPanel}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-semibold bg-white/85 dark:bg-slate-900/80 border border-slate-200/80 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:border-slate-400 transition-colors"
            >
              <ArrowLeftRight className="w-3.5 h-3.5" />
              Transfer
            </button>
          )}
          <button
            type="button"
            onClick={openAddForm}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold bg-[#111318] text-white dark:bg-slate-100 dark:text-slate-950 hover:opacity-90 transition-opacity"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Account
          </button>
        </div>
      </div>

      {feedback && (
        <div className="rounded-2xl bg-emerald-500/12 border border-emerald-500/30 px-4 py-2.5 text-xs font-medium text-emerald-800 dark:text-emerald-300 flex items-center gap-2">
          <Check className="w-4 h-4 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

      {/* Hero Card — Balances Overview */}
      <section className="sky-hero-card rounded-[26px] p-6 sm:p-7 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300">
              <Wallet className="w-4 h-4 text-sky-600 dark:text-sky-400" />
              Total Liquid Balance
            </div>
            <div className="text-3xl sm:text-4xl font-extrabold text-slate-900 dark:text-white tracking-tight tabular-nums font-mono">
              {formatINR(summary.liquidBalance, false, masked)}
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              Net cash after credit card dues:{' '}
              <span className="font-semibold font-mono tabular-nums text-slate-900 dark:text-white">
                {formatINR(summary.netCashPosition, false, masked)}
              </span>
            </p>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="rounded-2xl bg-white/75 dark:bg-slate-900/65 backdrop-blur border border-white/80 dark:border-slate-700/60 px-3.5 py-2.5">
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Card Dues
              </div>
              <div className="text-sm font-bold text-rose-600 dark:text-rose-400 font-mono tabular-nums mt-0.5">
                {formatINR(summary.creditCardDues, false, masked)}
              </div>
            </div>
            <div className="rounded-2xl bg-white/75 dark:bg-slate-900/65 backdrop-blur border border-white/80 dark:border-slate-700/60 px-3.5 py-2.5">
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Petty Cash
              </div>
              <div className="text-sm font-bold text-slate-900 dark:text-white font-mono tabular-nums mt-0.5">
                {formatINR(summary.pettyCashBalance, false, masked)}
              </div>
            </div>
            <div className="rounded-2xl bg-white/75 dark:bg-slate-900/65 backdrop-blur border border-white/80 dark:border-slate-700/60 px-3.5 py-2.5">
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Unreconciled
              </div>
              <div
                className={`text-sm font-bold font-mono tabular-nums mt-0.5 ${
                  summary.unreconciledCount > 0
                    ? 'text-amber-600 dark:text-amber-400'
                    : 'text-emerald-600 dark:text-emerald-400'
                }`}
              >
                {summary.unreconciledCount}
              </div>
            </div>
            <div className="rounded-2xl bg-white/75 dark:bg-slate-900/65 backdrop-blur border border-white/80 dark:border-slate-700/60 px-3.5 py-2.5">
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                UPI Txns
              </div>
              <div className="text-sm font-bold text-sky-600 dark:text-sky-400 font-mono tabular-nums mt-0.5">
                {summary.upiCount}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Feature Tabs */}
      <div className="flex flex-wrap items-center gap-2">
        {(
          [
            { id: 'accounts', label: `Balances (${summary.totalCount})`, icon: Wallet },
            { id: 'history', label: `Transaction History (${db.transactions.length})`, icon: History },
            {
              id: 'reconciliation',
              label: `Reconciliation${summary.unreconciledCount > 0 ? ` (${summary.unreconciledCount})` : ''}`,
              icon: Scale,
            },
            { id: 'upi', label: `UPI Transactions (${summary.upiCount})`, icon: Smartphone },
          ] as Array<{ id: BankTab; label: string; icon: typeof Wallet }>
        ).map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold transition-colors ${
                active
                  ? 'bg-[#111318] text-white dark:bg-slate-100 dark:text-slate-950'
                  : 'bg-white/80 dark:bg-slate-900/75 text-slate-600 dark:text-slate-300 border border-slate-200/80 dark:border-slate-700 hover:border-slate-400'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* =========================== TAB 1: BALANCES / ACCOUNTS =========================== */}
      {activeTab === 'accounts' && (
        <div className="space-y-5">
          {/* Add / Edit Account Form */}
          {formOpen && (
            <form
              onSubmit={handleSaveAccount}
              className="nd-card bg-white/90 dark:bg-slate-900/90 border border-slate-200/80 dark:border-slate-800 rounded-[26px] p-5 sm:p-6 space-y-4"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  {editingId ? 'Edit Bank Account' : 'Add Bank Account'}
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

              <div className="flex flex-wrap gap-1.5">
                {QUICK_BANK_CHIPS.map((chip) => (
                  <button
                    key={chip}
                    type="button"
                    onClick={() => setBankName(chip)}
                    className={`px-3 py-1 rounded-full text-[11px] font-medium border transition-colors ${
                      bankName === chip
                        ? 'bg-[#111318] text-white border-[#111318] dark:bg-slate-100 dark:text-slate-950'
                        : 'bg-slate-50 dark:bg-slate-800/70 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-slate-400'
                    }`}
                  >
                    {chip}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Bank / Organization *
                  </label>
                  <input
                    type="text"
                    list="indian-banks-list"
                    value={bankName}
                    onChange={(e) => setBankName(e.target.value)}
                    placeholder="e.g. HDFC Bank"
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500/40"
                    required
                  />
                  <datalist id="indian-banks-list">
                    {INDIAN_BANKS.map((bank) => (
                      <option key={bank} value={bank} />
                    ))}
                  </datalist>
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Nickname
                  </label>
                  <input
                    type="text"
                    value={nickname}
                    onChange={(e) => setNickname(e.target.value)}
                    placeholder="e.g. Salary Account"
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500/40"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Last 4 Digits {accountType === 'petty_cash' ? '(or Code)' : ''}
                  </label>
                  <input
                    type="text"
                    maxLength={8}
                    value={accountLast4}
                    onChange={(e) => setAccountLast4(e.target.value)}
                    placeholder={accountType === 'petty_cash' ? 'CASH' : '4321'}
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs font-mono text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500/40"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Account Type
                  </label>
                  <select
                    value={accountType}
                    onChange={(e) => {
                      const nextType = e.target.value as AccountType;
                      setAccountType(nextType);
                      if (nextType === 'petty_cash') setAccountScope('professional');
                    }}
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500/40"
                  >
                    <option value="savings">Savings</option>
                    <option value="current">Current</option>
                    <option value="credit_card">Credit Card</option>
                    <option value="petty_cash">Petty Cash / Office Float</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Scope
                  </label>
                  <select
                    value={accountType === 'petty_cash' ? 'professional' : accountScope}
                    onChange={(e) => setAccountScope(e.target.value as AccountScope)}
                    disabled={accountType === 'petty_cash'}
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 disabled:opacity-60 focus:outline-none focus:ring-2 focus:ring-sky-500/40"
                  >
                    <option value="personal">Personal</option>
                    <option value="professional">Professional / Work</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                    {accountType === 'credit_card' ? 'Current Due (₹) *' : 'Current Balance (₹) *'}
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={balance}
                    onChange={(e) => setBalance(e.target.value)}
                    placeholder="0"
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs font-mono tabular-nums text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500/40"
                    required
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                  SMS Sender Hints (comma-separated, used when parsing bank SMS)
                </label>
                <input
                  type="text"
                  value={smsSenderHints}
                  onChange={(e) => setSmsSenderHints(e.target.value)}
                  placeholder="e.g. HDFCBK, AD-HDFCBK, VM-HDFCBK"
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs font-mono text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500/40"
                />
              </div>

              {formError && (
                <p className="text-xs font-medium text-rose-600 dark:text-rose-400">{formError}</p>
              )}

              <div className="flex items-center justify-end gap-2 pt-1">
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
                  {editingId ? 'Save Changes' : 'Add Account'}
                </button>
              </div>
            </form>
          )}

          {/* Internal Transfer Panel */}
          {transferOpen && accounts.length >= 2 && (
            <form
              onSubmit={handleTransfer}
              className="nd-card bg-white/90 dark:bg-slate-900/90 border border-slate-200/80 dark:border-slate-800 rounded-[26px] p-5 sm:p-6 space-y-4"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <ArrowLeftRight className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                  <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    Internal Transfer
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setTransferOpen(false)}
                  className="p-1.5 rounded-full text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                  aria-label="Close transfer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                    From Account
                  </label>
                  <select
                    value={fromAccountId}
                    onChange={(e) => setFromAccountId(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
                  >
                    {accounts.map((acc) => (
                      <option key={acc.id} value={acc.id}>
                        {acc.nickname} (••{acc.accountLast4})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                    To Account
                  </label>
                  <select
                    value={toAccountId}
                    onChange={(e) => setToAccountId(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
                  >
                    {accounts.map((acc) => (
                      <option key={acc.id} value={acc.id}>
                        {acc.nickname} (••{acc.accountLast4})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Amount (₹) *
                  </label>
                  <input
                    type="number"
                    min="1"
                    step="0.01"
                    value={transferAmount}
                    onChange={(e) => setTransferAmount(e.target.value)}
                    placeholder="5000"
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs font-mono tabular-nums text-slate-900 dark:text-slate-100"
                    required
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Date
                  </label>
                  <input
                    type="date"
                    value={transferDate}
                    onChange={(e) => setTransferDate(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 items-center">
                <input
                  type="text"
                  value={transferNote}
                  onChange={(e) => setTransferNote(e.target.value)}
                  placeholder="Optional note (e.g. Monthly card payment)"
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
                />
                <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={recordTransactions}
                    onChange={(e) => setRecordTransactions(e.target.checked)}
                    className="rounded border-slate-300 text-sky-600 focus:ring-sky-500"
                  />
                  Record matched debit/credit entries in Transactions
                </label>
              </div>

              {transferError && (
                <p className="text-xs font-medium text-rose-600 dark:text-rose-400">{transferError}</p>
              )}

              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setTransferOpen(false)}
                  className="px-4 py-2 rounded-full text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-full text-xs font-semibold bg-[#111318] text-white dark:bg-slate-100 dark:text-slate-950 hover:opacity-90"
                >
                  Complete Transfer
                </button>
              </div>
            </form>
          )}

          {/* Account Type Filter Pills */}
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                { id: 'all', label: `All (${accounts.length})` },
                { id: 'liquid', label: 'Savings / Current' },
                { id: 'credit_card', label: 'Credit Cards' },
                { id: 'petty_cash', label: 'Petty Cash / Work' },
              ] as Array<{ id: AccountFilter; label: string }>
            ).map((pill) => (
              <button
                key={pill.id}
                type="button"
                onClick={() => setFilter(pill.id)}
                className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition-colors ${
                  filter === pill.id
                    ? 'bg-sky-600 text-white'
                    : 'bg-white/75 dark:bg-slate-900/70 text-slate-600 dark:text-slate-300 border border-slate-200/80 dark:border-slate-700 hover:border-slate-400'
                }`}
              >
                {pill.label}
              </button>
            ))}
          </div>

          {/* Account Cards */}
          {filteredAccounts.length === 0 ? (
            <div className="nd-card bg-white/85 dark:bg-slate-900/80 border border-slate-200/80 dark:border-slate-800 rounded-[26px] p-10 text-center space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-sky-500/12 text-sky-600 dark:text-sky-400 flex items-center justify-center mx-auto">
                <Building2 className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  {accounts.length === 0 ? 'No bank accounts added yet' : 'No accounts match this filter'}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-sm mx-auto">
                  Add your savings accounts, credit cards, or petty cash float to track balances, reconciliation, and UPI activity.
                </p>
              </div>
              {accounts.length === 0 && (
                <button
                  type="button"
                  onClick={openAddForm}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold bg-[#111318] text-white dark:bg-slate-100 dark:text-slate-950 hover:opacity-90"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add First Account
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {filteredAccounts.map((acc) => {
                const Icon = getAccountTypeIcon(acc.accountType);
                const isCard = acc.accountType === 'credit_card';
                const isWork = acc.accountType === 'petty_cash' || acc.accountScope === 'professional';
                const stats = txStatsByAccount.get(acc.id);
                const isQuickEditing = quickBalanceId === acc.id;
                const isConfirmingDelete = confirmDeleteId === acc.id;

                return (
                  <div
                    key={acc.id}
                    className="nd-card bg-white/85 dark:bg-slate-900/85 border border-slate-200/80 dark:border-slate-800 rounded-[26px] p-5 space-y-4 flex flex-col justify-between"
                  >
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <div
                            className={`w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 ${
                              isCard
                                ? 'bg-rose-500/12 text-rose-600 dark:text-rose-400'
                                : isWork
                                ? 'bg-amber-500/12 text-amber-600 dark:text-amber-400'
                                : 'bg-sky-500/12 text-sky-600 dark:text-sky-400'
                            }`}
                          >
                            <Icon className="w-5 h-5" />
                          </div>
                          <div className="min-w-0">
                            <div className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                              {acc.nickname}
                            </div>
                            <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                              {acc.bankName} · <span className="font-mono">•••• {acc.accountLast4}</span>
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <span className="px-2.5 py-0.5 rounded-full text-[10px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                            {ACCOUNT_TYPE_LABELS[acc.accountType]}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                              isWork
                                ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                                : 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                            }`}
                          >
                            {isWork ? 'Work' : 'Personal'}
                          </span>
                        </div>
                      </div>

                      {/* Balance */}
                      <div className="flex items-end justify-between gap-2 pt-1">
                        <div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            {isCard ? 'Outstanding Due' : 'Available Balance'}
                          </div>
                          {isQuickEditing ? (
                            <div className="flex items-center gap-1.5 mt-1">
                              <input
                                type="number"
                                min="0"
                                step="0.01"
                                value={quickBalanceValue}
                                onChange={(e) => setQuickBalanceValue(e.target.value)}
                                className="w-32 rounded-lg border border-sky-400 bg-white dark:bg-slate-950 px-2.5 py-1 text-sm font-mono tabular-nums text-slate-900 dark:text-slate-100 focus:outline-none"
                                autoFocus
                              />
                              <button
                                type="button"
                                onClick={() => handleSaveQuickBalance(acc.id)}
                                className="p-1.5 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700"
                                aria-label="Save balance"
                              >
                                <Check className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setQuickBalanceId(null);
                                  setQuickBalanceValue('');
                                }}
                                className="p-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"
                                aria-label="Cancel balance edit"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ) : (
                            <div
                              className={`text-2xl font-extrabold font-mono tabular-nums tracking-tight ${
                                isCard
                                  ? 'text-rose-600 dark:text-rose-400'
                                  : 'text-slate-900 dark:text-slate-100'
                              }`}
                            >
                              {formatINR(acc.balance, false, masked)}
                            </div>
                          )}
                        </div>

                        {!isQuickEditing && (
                          <button
                            type="button"
                            onClick={() => {
                              setQuickBalanceId(acc.id);
                              setQuickBalanceValue(String(acc.balance ?? 0));
                            }}
                            className="text-[11px] font-semibold text-sky-600 dark:text-sky-400 hover:underline"
                          >
                            Quick update
                          </button>
                        )}
                      </div>

                      {/* Live Transaction Metrics */}
                      <div className="grid grid-cols-3 gap-2 rounded-2xl bg-slate-50/90 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800 px-3 py-2.5 text-[11px]">
                        <div>
                          <div className="text-slate-400">Inflow</div>
                          <div className="font-mono tabular-nums font-semibold text-emerald-600 dark:text-emerald-400 mt-0.5">
                            {formatINR(stats?.inflow || 0, false, masked)}
                          </div>
                        </div>
                        <div>
                          <div className="text-slate-400">Outflow</div>
                          <div className="font-mono tabular-nums font-semibold text-rose-600 dark:text-rose-400 mt-0.5">
                            {formatINR(stats?.outflow || 0, false, masked)}
                          </div>
                        </div>
                        <div>
                          <div className="text-slate-400">Txns</div>
                          <div className="font-mono tabular-nums font-semibold text-slate-800 dark:text-slate-200 mt-0.5">
                            {stats?.txCount || 0}
                            {stats?.unreconciledCount ? (
                              <span className="ml-1 text-[9px] font-semibold text-amber-600 dark:text-amber-400">
                                ({stats.unreconciledCount} open)
                              </span>
                            ) : null}
                            {stats?.lastTxDate && (
                              <span className="block text-[9px] font-normal text-slate-400">
                                {formatDateDDMMYYYY(stats.lastTxDate)}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* SMS Sender Hints */}
                      {acc.smsSenderHints && acc.smsSenderHints.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-[10px] font-medium text-slate-400">SMS:</span>
                          {acc.smsSenderHints.map((hint) => (
                            <span
                              key={hint}
                              className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 font-mono text-[10px] text-slate-600 dark:text-slate-300"
                            >
                              {hint}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Actions */}
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                      <div className="flex items-center gap-3">
                        <button
                          type="button"
                          onClick={() => jumpToAccountHistory(acc.id)}
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-sky-600 dark:text-sky-400 hover:underline"
                        >
                          <History className="w-3.5 h-3.5" />
                          History
                        </button>
                        <button
                          type="button"
                          onClick={() => jumpToAccountReconcile(acc.id)}
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 hover:underline"
                        >
                          <Scale className="w-3.5 h-3.5" />
                          Reconcile
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditForm(acc)}
                          className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
                        >
                          <Pencil className="w-3 h-3" />
                          Edit
                        </button>
                      </div>

                      {isConfirmingDelete ? (
                        <div className="flex items-center gap-2">
                          <span className="text-[11px] font-medium text-rose-600 dark:text-rose-400">
                            Remove?
                          </span>
                          <button
                            type="button"
                            onClick={() => handleDeleteAccount(acc.id)}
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
                          onClick={() => setConfirmDeleteId(acc.id)}
                          className="inline-flex items-center gap-1 text-[11px] font-medium text-rose-600 dark:text-rose-400 hover:opacity-80"
                        >
                          <Trash2 className="w-3 h-3" />
                          Delete
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* =========================== TAB 2: TRANSACTION HISTORY =========================== */}
      {activeTab === 'history' && (
        <div className="space-y-4">
          {/* Filters */}
          <div className="nd-card bg-white/85 dark:bg-slate-900/85 border border-slate-200/80 dark:border-slate-800 rounded-[26px] p-4 sm:p-5 space-y-3.5">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              <div className="relative lg:col-span-2">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={histSearch}
                  onChange={(e) => setHistSearch(e.target.value)}
                  placeholder="Search merchant, description, UTR/ref..."
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 pl-8 pr-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500/40"
                />
              </div>

              <select
                value={histAccountId}
                onChange={(e) => setHistAccountId(e.target.value)}
                className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
              >
                <option value="all">All Accounts</option>
                {accounts.map((acc) => (
                  <option key={acc.id} value={acc.id}>
                    {acc.nickname} (••{acc.accountLast4})
                  </option>
                ))}
              </select>

              <select
                value={histChannel}
                onChange={(e) => setHistChannel(e.target.value as 'all' | TransactionChannel)}
                className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
              >
                <option value="all">All Channels</option>
                {CHANNELS.map((ch) => (
                  <option key={ch} value={ch}>
                    {ch.replace('_', ' ')}
                  </option>
                ))}
              </select>

              <select
                value={histReconciled}
                onChange={(e) =>
                  setHistReconciled(e.target.value as 'all' | 'reconciled' | 'unreconciled')
                }
                className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
              >
                <option value="all">All Status</option>
                <option value="reconciled">Reconciled</option>
                <option value="unreconciled">Unreconciled</option>
              </select>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="flex items-center gap-1.5">
                {(['all', 'credit', 'debit'] as const).map((typeOpt) => (
                  <button
                    key={typeOpt}
                    type="button"
                    onClick={() => setHistType(typeOpt)}
                    className={`px-3 py-1 rounded-full text-[11px] font-semibold capitalize transition-colors ${
                      histType === typeOpt
                        ? 'bg-[#111318] text-white dark:bg-slate-100 dark:text-slate-950'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {typeOpt === 'all' ? 'All' : typeOpt === 'credit' ? 'Credits' : 'Debits'}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-4 text-[11px] font-mono tabular-nums">
                <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                  +{formatINR(historyTotals.credits, false, masked)}
                </span>
                <span className="text-rose-600 dark:text-rose-400 font-semibold">
                  -{formatINR(historyTotals.debits, false, masked)}
                </span>
                <span className="text-slate-700 dark:text-slate-200 font-bold">
                  Net: {formatINR(historyTotals.net, false, masked)}
                </span>
                <span className="text-slate-400">{historyTotals.count} rows</span>
              </div>
            </div>
          </div>

          {/* Transaction List */}
          <div className="nd-card bg-white/85 dark:bg-slate-900/85 border border-slate-200/80 dark:border-slate-800 rounded-[26px] overflow-hidden">
            {historyFiltered.length === 0 ? (
              <div className="p-10 text-center space-y-2">
                <History className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto" />
                <div className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                  No matching bank transactions
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Adjust your filters or add transactions from the Transactions or UPI tab.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-100 dark:border-slate-800 text-[10px] uppercase tracking-wider text-slate-400">
                      <th className="py-3 px-4 font-semibold">Date</th>
                      <th className="py-3 px-4 font-semibold">Merchant / Details</th>
                      <th className="py-3 px-4 font-semibold">Account</th>
                      <th className="py-3 px-4 font-semibold">Channel</th>
                      <th className="py-3 px-4 font-semibold text-right">Amount</th>
                      <th className="py-3 px-4 font-semibold text-center">Reconciled</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                    {historyFiltered.map((tx) => {
                      const acc = accountById.get(tx.accountId);
                      return (
                        <tr
                          key={tx.id}
                          className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                        >
                          <td className="py-3 px-4 whitespace-nowrap font-mono text-[11px] text-slate-600 dark:text-slate-300">
                            {formatDateDDMMYYYY(tx.date)}
                            {tx.time && (
                              <span className="block text-[10px] text-slate-400">{tx.time}</span>
                            )}
                          </td>
                          <td className="py-3 px-4 min-w-[180px]">
                            <div className="font-semibold text-slate-900 dark:text-slate-100 truncate max-w-[260px]">
                              {tx.merchant || tx.category}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate max-w-[260px]">
                              {tx.description || tx.category}
                              {tx.referenceId && (
                                <span className="ml-1.5 font-mono text-[10px] text-slate-400">
                                  Ref: {tx.referenceId}
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap text-[11px] text-slate-600 dark:text-slate-300">
                            {acc ? (
                              <>
                                <span className="font-medium">{acc.nickname}</span>
                                <span className="block text-[10px] font-mono text-slate-400">
                                  ••{acc.accountLast4}
                                </span>
                              </>
                            ) : (
                              <span className="text-slate-400">Unlinked</span>
                            )}
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap">
                            <span
                              className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-semibold ${getChannelBadgeClass(
                                tx.channel
                              )}`}
                            >
                              {tx.channel.replace('_', ' ')}
                            </span>
                          </td>
                          <td
                            className={`py-3 px-4 whitespace-nowrap text-right font-mono tabular-nums font-bold ${
                              tx.type === 'credit'
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-rose-600 dark:text-rose-400'
                            }`}
                          >
                            {tx.type === 'credit' ? '+' : '-'}
                            {formatINR(tx.amount, false, masked)}
                          </td>
                          <td className="py-3 px-4 text-center">
                            <button
                              type="button"
                              onClick={() => handleToggleReconciled(tx.id)}
                              title={tx.isReconciled ? 'Mark unreconciled' : 'Mark reconciled'}
                              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-semibold transition-colors ${
                                tx.isReconciled
                                  ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20'
                                  : 'bg-amber-500/12 text-amber-700 dark:text-amber-300 hover:bg-amber-500/20'
                              }`}
                            >
                              {tx.isReconciled ? (
                                <>
                                  <CheckCircle2 className="w-3 h-3" />
                                  Yes
                                </>
                              ) : (
                                <>
                                  <Circle className="w-3 h-3" />
                                  Open
                                </>
                              )}
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* =========================== TAB 3: BALANCE RECONCILIATION =========================== */}
      {activeTab === 'reconciliation' && (
        <div className="space-y-4">
          {accounts.length === 0 ? (
            <div className="nd-card bg-white/85 dark:bg-slate-900/80 border border-slate-200/80 dark:border-slate-800 rounded-[26px] p-10 text-center space-y-3">
              <Scale className="w-8 h-8 text-sky-500 mx-auto" />
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Add a bank account to reconcile balances
              </h3>
              <button
                type="button"
                onClick={openAddForm}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold bg-[#111318] text-white dark:bg-slate-100 dark:text-slate-950"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Account
              </button>
            </div>
          ) : (
            <>
              <div className="nd-card bg-white/85 dark:bg-slate-900/85 border border-slate-200/80 dark:border-slate-800 rounded-[26px] p-5 sm:p-6 space-y-5">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                      Account to Reconcile
                    </label>
                    <select
                      value={effectiveReconAccountId}
                      onChange={(e) => {
                        setReconAccountId(e.target.value);
                        setStatementBalanceInput('');
                      }}
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
                    >
                      {accounts.map((acc) => (
                        <option key={acc.id} value={acc.id}>
                          {acc.nickname} (••{acc.accountLast4})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                      Statement Date
                    </label>
                    <input
                      type="date"
                      value={statementDate}
                      onChange={(e) => setStatementDate(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                      {reconAccount?.accountType === 'credit_card'
                        ? 'Statement Due Balance (₹)'
                        : 'Bank Statement Closing Balance (₹)'}
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={statementBalanceInput}
                      onChange={(e) => setStatementBalanceInput(e.target.value)}
                      placeholder={String(reconData.bookBalance)}
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs font-mono tabular-nums text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500/40"
                    />
                  </div>
                </div>

                {/* Comparison Summary */}
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                  <div className="rounded-2xl bg-slate-50/90 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800 p-3.5">
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">Book Balance</div>
                    <div className="text-lg font-extrabold font-mono tabular-nums text-slate-900 dark:text-white mt-0.5">
                      {formatINR(reconData.bookBalance, false, masked)}
                    </div>
                  </div>

                  <div className="rounded-2xl bg-slate-50/90 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800 p-3.5">
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">Statement Balance</div>
                    <div className="text-lg font-extrabold font-mono tabular-nums text-sky-600 dark:text-sky-400 mt-0.5">
                      {reconData.statementBalance !== null
                        ? formatINR(reconData.statementBalance, false, masked)
                        : 'Enter above'}
                    </div>
                  </div>

                  <div className="rounded-2xl bg-slate-50/90 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800 p-3.5">
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">Variance</div>
                    <div
                      className={`text-lg font-extrabold font-mono tabular-nums mt-0.5 ${
                        reconData.statementBalance === null
                          ? 'text-slate-400'
                          : Math.abs(reconData.variance) < 0.01
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : reconData.variance > 0
                          ? 'text-sky-600 dark:text-sky-400'
                          : 'text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      {reconData.statementBalance === null
                        ? '—'
                        : Math.abs(reconData.variance) < 0.01
                        ? 'Matched'
                        : `${reconData.variance > 0 ? '+' : ''}${formatINR(
                            reconData.variance,
                            false,
                            masked
                          )}`}
                    </div>
                  </div>

                  <div className="rounded-2xl bg-slate-50/90 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800 p-3.5">
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">Open Items</div>
                    <div className="text-lg font-extrabold font-mono tabular-nums text-amber-600 dark:text-amber-400 mt-0.5">
                      {reconData.unreconciled.length}
                    </div>
                    <div className="text-[10px] font-mono text-slate-400">
                      Net: {formatINR(reconData.unreconciledNet, false, masked)}
                    </div>
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center gap-3 justify-between pt-1">
                  <input
                    type="text"
                    value={reconNote}
                    onChange={(e) => setReconNote(e.target.value)}
                    placeholder="Optional reconciliation note (e.g. Monthly bank interest or fee)"
                    className="flex-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
                  />
                  <div className="flex flex-wrap items-center gap-2">
                    {reconData.unreconciled.length > 0 && (
                      <button
                        type="button"
                        onClick={handleMarkAllReconciled}
                        className="px-4 py-2 rounded-full text-xs font-semibold bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20 transition-colors"
                      >
                        Mark All Matched ({reconData.unreconciled.length})
                      </button>
                    )}
                    {reconData.statementBalance !== null && (
                      <button
                        type="button"
                        onClick={handlePostReconciliationAdjustment}
                        className="px-4 py-2 rounded-full text-xs font-semibold bg-[#111318] text-white dark:bg-slate-100 dark:text-slate-950 hover:opacity-90"
                      >
                        {Math.abs(reconData.variance) < 0.01
                          ? 'Confirm & Reconcile'
                          : 'Post Adjustment & Reconcile'}
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* Unreconciled Checklist */}
              <div className="nd-card bg-white/85 dark:bg-slate-900/85 border border-slate-200/80 dark:border-slate-800 rounded-[26px] p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                      Transactions Up to {formatDateDDMMYYYY(statementDate)}
                    </h3>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Check off entries as you verify them against your bank statement
                    </p>
                  </div>
                  <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                    Cleared: +{formatINR(reconData.reconciledCredits, false, masked)} / -
                    {formatINR(reconData.reconciledDebits, false, masked)}
                  </div>
                </div>

                {reconData.txs.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400 py-6 text-center">
                    No transactions recorded for this account up to the selected statement date.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[420px] overflow-y-auto">
                    {reconData.txs.map((tx) => (
                      <div
                        key={tx.id}
                        className="flex items-center justify-between gap-3 py-2.5"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <button
                            type="button"
                            onClick={() => handleToggleReconciled(tx.id)}
                            className={`shrink-0 transition-colors ${
                              tx.isReconciled
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-slate-300 dark:text-slate-600 hover:text-amber-500'
                            }`}
                            aria-label="Toggle reconciled"
                          >
                            {tx.isReconciled ? (
                              <CheckCircle2 className="w-5 h-5" />
                            ) : (
                              <Circle className="w-5 h-5" />
                            )}
                          </button>
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                              {tx.merchant || tx.category}
                            </div>
                            <div className="text-[10px] text-slate-500 dark:text-slate-400 flex items-center gap-2">
                              <span className="font-mono">{formatDateDDMMYYYY(tx.date)}</span>
                              <span className="uppercase">{tx.channel}</span>
                              {tx.referenceId && (
                                <span className="font-mono truncate">Ref: {tx.referenceId}</span>
                              )}
                            </div>
                          </div>
                        </div>

                        <div
                          className={`text-xs font-bold font-mono tabular-nums shrink-0 ${
                            tx.type === 'credit'
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-rose-600 dark:text-rose-400'
                          }`}
                        >
                          {tx.type === 'credit' ? '+' : '-'}
                          {formatINR(tx.amount, false, masked)}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      )}

      {/* =========================== TAB 4: UPI TRANSACTIONS =========================== */}
      {activeTab === 'upi' && (
        <div className="space-y-4">
          {/* UPI Metrics Row */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <div className="nd-card bg-white/85 dark:bg-slate-900/85 border border-slate-200/80 dark:border-slate-800 rounded-[26px] p-4 flex items-center justify-between">
              <div>
                <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  UPI Received
                </div>
                <div className="text-xl font-extrabold font-mono tabular-nums text-emerald-600 dark:text-emerald-400 mt-0.5">
                  {formatINR(upiData.inflow, false, masked)}
                </div>
              </div>
              <div className="w-10 h-10 rounded-2xl bg-emerald-500/12 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
                <ArrowDownLeft className="w-5 h-5" />
              </div>
            </div>

            <div className="nd-card bg-white/85 dark:bg-slate-900/85 border border-slate-200/80 dark:border-slate-800 rounded-[26px] p-4 flex items-center justify-between">
              <div>
                <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  UPI Sent
                </div>
                <div className="text-xl font-extrabold font-mono tabular-nums text-rose-600 dark:text-rose-400 mt-0.5">
                  {formatINR(upiData.outflow, false, masked)}
                </div>
              </div>
              <div className="w-10 h-10 rounded-2xl bg-rose-500/12 text-rose-600 dark:text-rose-400 flex items-center justify-center">
                <ArrowUpRight className="w-5 h-5" />
              </div>
            </div>

            <div className="nd-card bg-white/85 dark:bg-slate-900/85 border border-slate-200/80 dark:border-slate-800 rounded-[26px] p-4 flex items-center justify-between">
              <div>
                <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  Net UPI Flow ({upiData.count})
                </div>
                <div className="text-xl font-extrabold font-mono tabular-nums text-slate-900 dark:text-white mt-0.5">
                  {formatINR(upiData.net, false, masked)}
                </div>
              </div>
              <div className="w-10 h-10 rounded-2xl bg-sky-500/12 text-sky-600 dark:text-sky-400 flex items-center justify-center">
                <Smartphone className="w-5 h-5" />
              </div>
            </div>
          </div>

          {/* Action / Filter Bar */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 flex-1">
              <div className="relative flex-1 min-w-[200px] max-w-sm">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={upiSearch}
                  onChange={(e) => setUpiSearch(e.target.value)}
                  placeholder="Search VPA, merchant, UTR..."
                  className="w-full rounded-full border border-slate-200 dark:border-slate-700 bg-white/85 dark:bg-slate-900/85 pl-8 pr-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500/40"
                />
              </div>

              <select
                value={upiAccountId}
                onChange={(e) => setUpiAccountId(e.target.value)}
                className="rounded-full border border-slate-200 dark:border-slate-700 bg-white/85 dark:bg-slate-900/85 px-3.5 py-2 text-xs text-slate-900 dark:text-slate-100"
              >
                <option value="all">All Accounts</option>
                {accounts.map((acc) => (
                  <option key={acc.id} value={acc.id}>
                    {acc.nickname} (••{acc.accountLast4})
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              onClick={() => {
                setUpiError('');
                if (!upiFormAccountId && accounts[0]) setUpiFormAccountId(accounts[0].id);
                setUpiFormOpen((prev) => !prev);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold bg-[#111318] text-white dark:bg-slate-100 dark:text-slate-950 hover:opacity-90 self-start sm:self-auto"
            >
              <Plus className="w-3.5 h-3.5" />
              Log UPI Transaction
            </button>
          </div>

          {/* Quick UPI Form */}
          {upiFormOpen && (
            <form
              onSubmit={handleLogUpiTransaction}
              className="nd-card bg-white/90 dark:bg-slate-900/90 border border-slate-200/80 dark:border-slate-800 rounded-[26px] p-5 space-y-4"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  Log UPI Transaction
                </h3>
                <button
                  type="button"
                  onClick={() => setUpiFormOpen(false)}
                  className="p-1.5 rounded-full text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setUpiDirection('debit')}
                  className={`px-3.5 py-1.5 rounded-full text-xs font-semibold ${
                    upiDirection === 'debit'
                      ? 'bg-rose-600 text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  UPI Sent (Debit)
                </button>
                <button
                  type="button"
                  onClick={() => setUpiDirection('credit')}
                  className={`px-3.5 py-1.5 rounded-full text-xs font-semibold ${
                    upiDirection === 'credit'
                      ? 'bg-emerald-600 text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  UPI Received (Credit)
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Amount (₹) *
                  </label>
                  <input
                    type="number"
                    min="0.01"
                    step="0.01"
                    value={upiAmount}
                    onChange={(e) => setUpiAmount(e.target.value)}
                    placeholder="450"
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs font-mono tabular-nums text-slate-900 dark:text-slate-100"
                    required
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Payee / UPI ID *
                  </label>
                  <input
                    type="text"
                    value={upiMerchant}
                    onChange={(e) => setUpiMerchant(e.target.value)}
                    placeholder="e.g. zomato@hdfcbank"
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
                    required
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Linked Account
                  </label>
                  <select
                    value={upiFormAccountId || accounts[0]?.id || ''}
                    onChange={(e) => setUpiFormAccountId(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
                  >
                    {accounts.map((acc) => (
                      <option key={acc.id} value={acc.id}>
                        {acc.nickname} (••{acc.accountLast4})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Category
                  </label>
                  <select
                    value={upiCategory}
                    onChange={(e) => setUpiCategory(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
                  >
                    {DEFAULT_EXPENSE_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                    UTR / Reference ID
                  </label>
                  <input
                    type="text"
                    value={upiRef}
                    onChange={(e) => setUpiRef(e.target.value)}
                    placeholder="12-digit UTR number"
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs font-mono text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Date
                  </label>
                  <input
                    type="date"
                    value={upiDate}
                    onChange={(e) => setUpiDate(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              <input
                type="text"
                value={upiNote}
                onChange={(e) => setUpiNote(e.target.value)}
                placeholder="Optional note"
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
              />

              {upiError && (
                <p className="text-xs font-medium text-rose-600 dark:text-rose-400">{upiError}</p>
              )}

              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setUpiFormOpen(false)}
                  className="px-4 py-2 rounded-full text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-full text-xs font-semibold bg-[#111318] text-white dark:bg-slate-100 dark:text-slate-950 hover:opacity-90"
                >
                  Save UPI Entry
                </button>
              </div>
            </form>
          )}

          {/* Top UPI Payees */}
          {upiData.topMerchants.length > 0 && (
            <div className="nd-card bg-white/85 dark:bg-slate-900/85 border border-slate-200/80 dark:border-slate-800 rounded-[26px] p-5 space-y-3">
              <div className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Top UPI Payees
              </div>
              <div className="space-y-2.5">
                {upiData.topMerchants.map((m) => (
                  <div key={m.name} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-slate-800 dark:text-slate-200 truncate">
                        {m.name}
                      </span>
                      <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                        {formatINR(m.amount, false, masked)}{' '}
                        <span className="text-slate-400 font-normal">({m.sharePct}%)</span>
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-sky-500 transition-all"
                        style={{ width: `${Math.max(4, m.sharePct)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* UPI Transactions Table */}
          <div className="nd-card bg-white/85 dark:bg-slate-900/85 border border-slate-200/80 dark:border-slate-800 rounded-[26px] overflow-hidden">
            {upiData.filtered.length === 0 ? (
              <div className="p-10 text-center space-y-2">
                <Smartphone className="w-8 h-8 text-sky-400/70 mx-auto" />
                <div className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                  No UPI transactions found
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto">
                  Log a UPI payment or receipt above, or import bank SMS alerts in Transactions to populate this ledger automatically.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-100 dark:border-slate-800 text-[10px] uppercase tracking-wider text-slate-400">
                      <th className="py-3 px-4 font-semibold">Date</th>
                      <th className="py-3 px-4 font-semibold">Payee / VPA</th>
                      <th className="py-3 px-4 font-semibold">Account</th>
                      <th className="py-3 px-4 font-semibold">UTR / Ref</th>
                      <th className="py-3 px-4 font-semibold text-right">Amount</th>
                      <th className="py-3 px-4 font-semibold text-center">Reconciled</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                    {upiData.filtered.map((tx) => {
                      const acc = accountById.get(tx.accountId);
                      return (
                        <tr
                          key={tx.id}
                          className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                        >
                          <td className="py-3 px-4 whitespace-nowrap font-mono text-[11px] text-slate-600 dark:text-slate-300">
                            {formatDateDDMMYYYY(tx.date)}
                            {tx.time && (
                              <span className="block text-[10px] text-slate-400">{tx.time}</span>
                            )}
                          </td>
                          <td className="py-3 px-4 min-w-[170px]">
                            <div className="font-semibold text-slate-900 dark:text-slate-100 truncate max-w-[240px]">
                              {tx.merchant || 'UPI Payment'}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate max-w-[240px]">
                              {tx.category}
                            </div>
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap text-[11px] text-slate-600 dark:text-slate-300">
                            {acc ? `${acc.nickname} ••${acc.accountLast4}` : 'Unlinked'}
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap font-mono text-[11px] text-slate-500 dark:text-slate-400">
                            {tx.referenceId || '—'}
                          </td>
                          <td
                            className={`py-3 px-4 whitespace-nowrap text-right font-mono tabular-nums font-bold ${
                              tx.type === 'credit'
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-rose-600 dark:text-rose-400'
                            }`}
                          >
                            {tx.type === 'credit' ? '+' : '-'}
                            {formatINR(tx.amount, false, masked)}
                          </td>
                          <td className="py-3 px-4 text-center">
                            <button
                              type="button"
                              onClick={() => handleToggleReconciled(tx.id)}
                              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-semibold transition-colors ${
                                tx.isReconciled
                                  ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                                  : 'bg-amber-500/12 text-amber-700 dark:text-amber-300'
                              }`}
                            >
                              {tx.isReconciled ? (
                                <>
                                  <CheckCircle2 className="w-3 h-3" />
                                  Yes
                                </>
                              ) : (
                                <>
                                  <Circle className="w-3 h-3" />
                                  Open
                                </>
                              )}
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
