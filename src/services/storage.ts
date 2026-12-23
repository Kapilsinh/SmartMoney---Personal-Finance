import {
  DEFAULT_EXPENSE_CATEGORIES,
  type SmartMoneyDatabase,
} from '../types/finance';
import { getCurrentMonthKey, getTodayISO } from '../utils/formatters';
import { computeDashboardKPIs, detectRecurringAndAnomalies } from '../utils/financeMath';

const STORAGE_KEY = 'smartmoney_db_v1';

export function normalizeDatabase(parsed: Partial<SmartMoneyDatabase>): SmartMoneyDatabase {
  const base = createBlankDatabase(
    parsed.users?.[0]?.theme === 'dark' ? 'dark' : 'light',
    parsed.users?.[0]?.visualStyle === 'classic' ? 'classic' : 'nothing'
  );
  const users =
    Array.isArray(parsed.users) && parsed.users.length > 0
      ? parsed.users.map((u, idx) =>
          idx === 0 && !u.visualStyle ? { ...u, visualStyle: 'nothing' as const } : u
        )
      : base.users;

  return {
    schemaVersion: typeof parsed.schemaVersion === 'number' ? parsed.schemaVersion : 1,
    isDemoData: Boolean(parsed.isDemoData),
    users,
    bankAccounts: Array.isArray(parsed.bankAccounts) ? parsed.bankAccounts : [],
    expenseCategories:
      Array.isArray(parsed.expenseCategories) && parsed.expenseCategories.length > 0
        ? parsed.expenseCategories
        : base.expenseCategories,
    monthlyBudgets:
      Array.isArray(parsed.monthlyBudgets) && parsed.monthlyBudgets.length > 0
        ? parsed.monthlyBudgets
        : base.monthlyBudgets,
    incomeRecords: Array.isArray(parsed.incomeRecords) ? parsed.incomeRecords : [],
    transactions: Array.isArray(parsed.transactions) ? parsed.transactions : [],
    mutualFunds: Array.isArray(parsed.mutualFunds) ? parsed.mutualFunds : [],
    stockHoldings: Array.isArray(parsed.stockHoldings) ? parsed.stockHoldings : [],
    cryptoHoldings: Array.isArray(parsed.cryptoHoldings) ? parsed.cryptoHoldings : [],
    investmentReturnsCache:
      parsed.investmentReturnsCache &&
      typeof parsed.investmentReturnsCache === 'object' &&
      parsed.investmentReturnsCache.items &&
      typeof parsed.investmentReturnsCache.items === 'object'
        ? parsed.investmentReturnsCache
        : undefined,
    investmentSnapshots: Array.isArray(parsed.investmentSnapshots)
      ? parsed.investmentSnapshots
      : [],
    sipRecords: Array.isArray(parsed.sipRecords) ? parsed.sipRecords : [],
    loans: Array.isArray(parsed.loans) ? parsed.loans : [],
    emiRecords: Array.isArray(parsed.emiRecords) ? parsed.emiRecords : [],
    financialGoals: Array.isArray(parsed.financialGoals) ? parsed.financialGoals : [],
    notes: Array.isArray(parsed.notes)
      ? parsed.notes.map((n) => ({
          ...n,
          tags: Array.isArray(n.tags) ? n.tags : [],
          checklist: Array.isArray(n.checklist) ? n.checklist : [],
          category: n.category || 'General',
          scope: n.scope === 'professional' ? 'professional' : 'personal',
          priority: n.priority === 'high' || n.priority === 'low' ? n.priority : 'normal',
          tone:
            n.tone === 'emerald' || n.tone === 'amber' || n.tone === 'rose' || n.tone === 'sky'
              ? n.tone
              : 'default',
          isPinned: Boolean(n.isPinned),
          isArchived: Boolean(n.isArchived),
          isPrivate: Boolean(n.isPrivate),
        }))
      : [],
    insurancePolicies: Array.isArray(parsed.insurancePolicies) ? parsed.insurancePolicies : [],
    recurringBills: Array.isArray(parsed.recurringBills) ? parsed.recurringBills : [],
    lendingRecords: Array.isArray(parsed.lendingRecords) ? parsed.lendingRecords : [],
    creditKhataItems: Array.isArray(parsed.creditKhataItems) ? parsed.creditKhataItems : [],
    creditKhataEntries: Array.isArray(parsed.creditKhataEntries) ? parsed.creditKhataEntries : [],
    creditKhataSettlements: Array.isArray(parsed.creditKhataSettlements)
      ? parsed.creditKhataSettlements
      : [],
    savingsChallenges: Array.isArray(parsed.savingsChallenges) ? parsed.savingsChallenges : [],
    notifications: Array.isArray(parsed.notifications) ? parsed.notifications : [],
    monthlyReports: Array.isArray(parsed.monthlyReports) ? parsed.monthlyReports : [],
  };
}

export function loadDatabase(): SmartMoneyDatabase {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const blank = createBlankDatabase();
      saveDatabase(blank);
      return blank;
    }
    const parsed = JSON.parse(raw) as SmartMoneyDatabase;
    if (!parsed || !Array.isArray(parsed.users) || parsed.users.length === 0) {
      const blank = createBlankDatabase();
      saveDatabase(blank);
      return blank;
    }
    if (parsed.isDemoData) {
      const existingTheme = parsed.users[0]?.theme || 'light';
      const existingStyle = parsed.users[0]?.visualStyle || 'nothing';
      const blank = createBlankDatabase(existingTheme, existingStyle);
      saveDatabase(blank);
      return blank;
    }
    return normalizeDatabase(parsed);
  } catch {
    return createBlankDatabase();
  }
}

export function saveDatabase(db: SmartMoneyDatabase): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
  } catch {
    // Storage quota exceeded - silently avoid crashing UI
  }
}

export function createBlankDatabase(
  existingTheme: 'light' | 'dark' = 'light',
  existingVisualStyle: 'nothing' | 'classic' = 'nothing',
  userProfile?: { name?: string; email?: string }
): SmartMoneyDatabase {
  const now = new Date().toISOString();
  const userId = 'usr_local_owner';
  const curMonth = getCurrentMonthKey();

  return {
    schemaVersion: 1,
    isDemoData: false,
    users: [
      {
        id: userId,
        name: userProfile?.name?.trim() || 'SmartMoney User',
        email: userProfile?.email?.trim() || '',
        avatarUrl: '/src/assets/images/avatar_smartmoney_user_1797438874823.jpg',
        currency: 'INR',
        pinHash: null,
        pinEnabled: false,
        biometricLabelEnabled: false,
        privacyMaskBalances: false,
        theme: existingTheme,
        visualStyle: existingVisualStyle,
        createdAt: now,
        updatedAt: now,
      },
    ],
    bankAccounts: [],
    expenseCategories: DEFAULT_EXPENSE_CATEGORIES.map((name, idx) => ({
      id: `cat_${idx + 1}`,
      userId,
      name,
      isDefault: true,
      monthlyDefaultBudget: 0,
      createdAt: now,
    })),
    monthlyBudgets: [
      {
        id: `bgt_${curMonth}`,
        userId,
        monthKey: curMonth,
        plannedIncome: 0,
        allocations: DEFAULT_EXPENSE_CATEGORIES.map((category) => ({
          category,
          plannedAmount: 0,
        })),
        createdAt: now,
        updatedAt: now,
      },
    ],
    incomeRecords: [],
    transactions: [],
    mutualFunds: [],
    stockHoldings: [],
    cryptoHoldings: [],
    investmentSnapshots: [],
    sipRecords: [],
    loans: [],
    emiRecords: [],
    financialGoals: [],
    notes: [],
    insurancePolicies: [],
    recurringBills: [],
    lendingRecords: [],
    creditKhataItems: [],
    creditKhataEntries: [],
    creditKhataSettlements: [],
    savingsChallenges: [],
    notifications: [],
    monthlyReports: [],
  };
}

export function refreshSmartNotifications(db: SmartMoneyDatabase): SmartMoneyDatabase {
  const curMonth = getCurrentMonthKey();
  const today = getTodayISO();
  const userId = db.users[0]?.id || 'usr_local_owner';
  const kpis = computeDashboardKPIs(db, curMonth);
  const { unusualIds } = detectRecurringAndAnomalies(db.transactions);

  const generated = [...db.notifications.filter((n) => n.isRead)];
  const existingTitles = new Set(generated.map((n) => n.title));

  const addIfMissing = (
    id: string,
    type: SmartMoneyDatabase['notifications'][number]['type'],
    title: string,
    message: string,
    severity: SmartMoneyDatabase['notifications'][number]['severity'],
    actionTab?: SmartMoneyDatabase['notifications'][number]['actionTab'],
    actionSecondary?: SmartMoneyDatabase['notifications'][number]['actionSecondary']
  ) => {
    if (existingTitles.has(title)) return;
    existingTitles.add(title);
    generated.unshift({
      id,
      userId,
      type,
      title,
      message,
      severity,
      date: today,
      isRead: false,
      actionTab,
      actionSecondary,
      createdAt: new Date().toISOString(),
    });
  };

  if (kpis.budgetAllocated > 0 && kpis.budgetUtilizationPct >= 90) {
    addIfMissing(
      `notif_budget_${curMonth}`,
      'budget_alert',
      kpis.budgetUtilizationPct > 100
        ? `Monthly Budget Exceeded (${kpis.budgetUtilizationPct}%)`
        : `Monthly Budget at ${kpis.budgetUtilizationPct}% Utilization`,
      `You have spent ₹${Math.round(kpis.monthlyExpenses + kpis.monthlyInvestments).toLocaleString('en-IN')} against your ₹${Math.round(kpis.budgetAllocated).toLocaleString('en-IN')} plan.`,
      kpis.budgetUtilizationPct > 100 ? 'alert' : 'warning',
      'home'
    );
  }

  const unreconciledCount = db.transactions.filter((t) => t.source === 'sms_import' && !t.isReconciled).length;
  if (unreconciledCount > 0) {
    addIfMissing(
      'notif_sms_reconcile',
      'daily_summary',
      `${unreconciledCount} SMS Alerts Pending Verification`,
      'SMS alerts are provisional until reviewed. Verify categories or reconcile against your bank statement.',
      'info',
      'transactions'
    );
  }

  if (unusualIds.size > 0) {
    addIfMissing(
      `notif_unusual_${unusualIds.size}`,
      'unusual_spend',
      `${unusualIds.size} Unusually High Transaction Detected`,
      'One or more expenses are significantly above your usual category median.',
      'warning',
      'transactions'
    );
  }

  const pendingSips = db.sipRecords.filter(
    (s) => s.status === 'active' && !s.executedMonths.includes(curMonth)
  );
  if (pendingSips.length > 0) {
    const totalPending = pendingSips.reduce((sum, s) => sum + s.monthlyAmount, 0);
    addIfMissing(
      `notif_sip_${curMonth}`,
      'sip_reminder',
      `SIP Execution Pending: ₹${totalPending.toLocaleString('en-IN')}`,
      `${pendingSips.map((s) => s.schemeName).slice(0, 2).join(', ')} pending confirmation for ${curMonth}.`,
      'warning',
      'investments'
    );
  }

  const dayOfMonth = new Date().getDate();
  for (const loan of db.loans) {
    if (loan.emiDay >= dayOfMonth && loan.emiDay - dayOfMonth <= 5) {
      addIfMissing(
        `notif_emi_${loan.id}_${curMonth}`,
        'emi_reminder',
        `Upcoming EMI: ${loan.name}`,
        `₹${loan.emiAmount.toLocaleString('en-IN')} due on ${String(loan.emiDay).padStart(2, '0')}-${curMonth.split('-')[1]}-${curMonth.split('-')[0]}.`,
        'info',
        'loans'
      );
    }
  }

  if (kpis.pendingReimbursementCount > 0) {
    addIfMissing(
      `notif_reimburse_${kpis.pendingReimbursementCount}`,
      'daily_summary',
      `₹${Math.round(kpis.pendingReimbursements).toLocaleString('en-IN')} Pending Reimbursement`,
      `${kpis.pendingReimbursementCount} work expense(s) paid from your Personal Account are awaiting settlement.`,
      'warning',
      undefined,
      'petty_cash'
    );
  }

  const dueNotes = (db.notes || []).filter(
    (n) => !n.isArchived && n.reminderDate && n.reminderDate <= today
  );
  if (dueNotes.length > 0) {
    const first = dueNotes[0];
    addIfMissing(
      `notif_notes_due_${today}_${dueNotes.length}`,
      'note_reminder',
      dueNotes.length === 1
        ? `Note Reminder: ${first.title || 'Untitled Note'}`
        : `${dueNotes.length} Note Reminders Due`,
      dueNotes.length === 1
        ? `${first.category} · Due ${(first.reminderDate || today).split('-').reverse().join('-')}`
        : `Including: ${dueNotes
            .slice(0, 2)
            .map((n) => n.title || 'Untitled')
            .join(', ')}`,
      dueNotes.some((n) => n.priority === 'high') ? 'alert' : 'warning',
      undefined,
      'notes'
    );
  }

  const todayDate = new Date(`${today}T00:00:00`);
  const dueBills = (db.recurringBills || []).filter((b) => {
    if (b.status !== 'active' || !b.nextDueDate) return false;
    const target = new Date(`${b.nextDueDate.slice(0, 10)}T00:00:00`);
    if (Number.isNaN(target.getTime())) return false;
    const days = Math.round((target.getTime() - todayDate.getTime()) / (1000 * 60 * 60 * 24));
    return days <= 7;
  });
  if (dueBills.length > 0) {
    const first = dueBills[0];
    const hasOverdue = dueBills.some((b) => b.nextDueDate.slice(0, 10) < today);
    const totalDue = dueBills.reduce((sum, b) => sum + (Number(b.amount) || 0), 0);
    addIfMissing(
      `notif_bills_due_${today}_${dueBills.length}`,
      'bill_reminder',
      dueBills.length === 1
        ? `${hasOverdue ? 'Overdue Bill' : 'Upcoming Bill'}: ${first.name}`
        : `${dueBills.length} Bills Due Soon (₹${Math.round(totalDue).toLocaleString('en-IN')})`,
      dueBills.length === 1
        ? `${first.category} · ₹${Math.round(first.amount).toLocaleString('en-IN')} due ${first.nextDueDate.split('-').reverse().join('-')}`
        : `Including: ${dueBills
            .slice(0, 2)
            .map((b) => b.name)
            .join(', ')}`,
      hasOverdue ? 'alert' : 'warning',
      undefined,
      'bills'
    );
  }

  return {
    ...db,
    notifications: generated.slice(0, 25),
  };
}
