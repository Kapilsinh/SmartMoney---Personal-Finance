import { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowDownLeft,
  ArrowUpRight,
  CalendarClock,
  CheckCircle2,
  Download,
  HandCoins,
  Pencil,
  Phone,
  Plus,
  Search,
  Trash2,
  UserRound,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import type {
  LendingDirection,
  LendingInterestType,
  LendingPartyRelation,
  LendingRecord,
  LendingRepayment,
  LendingStatus,
  SmartMoneyDatabase,
} from '../types/finance';
import { createId, formatDateDDMMYYYY, formatINR, formatINRCompact, getTodayISO } from '../utils/formatters';
import { DonutChart } from './Charts';

interface LendingBorrowingViewProps {
  db: SmartMoneyDatabase;
  masked: boolean;
  onUpdateDatabase: (updater: (prev: SmartMoneyDatabase) => SmartMoneyDatabase) => void;
}

const RELATIONS: LendingPartyRelation[] = [
  'Friend',
  'Family',
  'Business Partner',
  'Client',
  'Colleague',
  'Employee',
  'Private Lender',
  'Other',
];

const REPAYMENT_MODES: LendingRepayment['mode'][] = [
  'UPI',
  'Bank Transfer',
  'Cash',
  'Cheque',
  'Other',
];

function daysBetween(fromISO: string, toISO: string): number {
  const from = new Date(`${fromISO}T00:00:00`);
  const to = new Date(`${toISO}T00:00:00`);
  if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) return 0;
  return Math.round((to.getTime() - from.getTime()) / (1000 * 60 * 60 * 24));
}

function computeAccruedInterest(record: LendingRecord, asOfISO: string): number {
  if (record.interestType === 'none' || !record.interestRatePct || record.interestRatePct <= 0) {
    return 0;
  }
  const endISO =
    record.status === 'settled' && record.repayments.length > 0
      ? record.repayments
          .map((r) => r.date)
          .sort()
          .slice(-1)[0]
      : asOfISO;
  const elapsedDays = Math.max(0, daysBetween(record.startDate, endISO));
  const years = elapsedDays / 365;
  const rate = record.interestRatePct / 100;
  if (years <= 0) return 0;
  if (record.interestType === 'compound') {
    return Math.round(record.principalAmount * (Math.pow(1 + rate, years) - 1));
  }
  return Math.round(record.principalAmount * rate * years);
}

function computeRecordMetrics(record: LendingRecord, todayISO: string) {
  const accruedInterest = computeAccruedInterest(record, todayISO);
  const totalDue = record.principalAmount + accruedInterest;
  const principalOutstanding = Math.max(0, Math.round((record.principalAmount - record.paidAmount) * 100) / 100);
  const totalOutstanding = Math.max(0, Math.round((totalDue - record.paidAmount) * 100) / 100);
  const progressPct = totalDue > 0 ? Math.min(100, Math.round((record.paidAmount / totalDue) * 100)) : 0;
  const dueDiffDays =
    record.dueDate && record.status !== 'settled' ? daysBetween(todayISO, record.dueDate) : null;
  const isOverdue = dueDiffDays !== null && dueDiffDays < 0;
  const isDueSoon = dueDiffDays !== null && dueDiffDays >= 0 && dueDiffDays <= 7;
  return {
    accruedInterest,
    totalDue,
    principalOutstanding,
    totalOutstanding,
    progressPct,
    dueDiffDays,
    isOverdue,
    isDueSoon,
  };
}

function deriveStatus(paidAmount: number, principalAmount: number, totalDue: number): LendingStatus {
  if (paidAmount >= Math.max(principalAmount, totalDue) - 0.5 && principalAmount > 0) {
    return 'settled';
  }
  if (paidAmount > 0) return 'partial';
  return 'active';
}

interface PersonAggregate {
  key: string;
  personName: string;
  relation: LendingPartyRelation;
  contactPhone?: string;
  totalLentPrincipal: number;
  totalLentOutstanding: number;
  totalBorrowedPrincipal: number;
  totalBorrowedOutstanding: number;
  netOutstanding: number; // positive = they owe you, negative = you owe them
  activeCount: number;
  settledCount: number;
  overdueCount: number;
  entryCount: number;
  records: LendingRecord[];
}

export function LendingBorrowingView({
  db,
  masked,
  onUpdateDatabase,
}: LendingBorrowingViewProps) {
  const userId = db.users[0]?.id || 'usr_local_owner';
  const todayISO = getTodayISO();
  const records = useMemo(() => db.lendingRecords || [], [db.lendingRecords]);

  const [activeTab, setActiveTab] = useState<'all' | 'lent' | 'borrowed' | 'people'>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'partial' | 'overdue' | 'settled'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [statusBanner, setStatusBanner] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [expandedHistoryId, setExpandedHistoryId] = useState<string | null>(null);

  // Add / Edit entry modal state
  const [showEntryModal, setShowEntryModal] = useState(false);
  const [editingRecord, setEditingRecord] = useState<LendingRecord | null>(null);
  const [formDirection, setFormDirection] = useState<LendingDirection>('lent');
  const [formPerson, setFormPerson] = useState('');
  const [formRelation, setFormRelation] = useState<LendingPartyRelation>('Friend');
  const [formPhone, setFormPhone] = useState('');
  const [formAmount, setFormAmount] = useState('');
  const [formInterestType, setFormInterestType] = useState<LendingInterestType>('none');
  const [formInterestRate, setFormInterestRate] = useState('0');
  const [formStartDate, setFormStartDate] = useState(todayISO);
  const [formDueDate, setFormDueDate] = useState('');
  const [formPurpose, setFormPurpose] = useState('');
  const [formAccountId, setFormAccountId] = useState('');
  const [formAdjustAccountOnCreate, setFormAdjustAccountOnCreate] = useState(false);
  const [formNotes, setFormNotes] = useState('');
  const [formError, setFormError] = useState('');

  // Repayment modal state
  const [repayingRecord, setRepayingRecord] = useState<LendingRecord | null>(null);
  const [repayAmount, setRepayAmount] = useState('');
  const [repayDate, setRepayDate] = useState(todayISO);
  const [repayMode, setRepayMode] = useState<LendingRepayment['mode']>('UPI');
  const [repayNote, setRepayNote] = useState('');
  const [repayUpdateAccount, setRepayUpdateAccount] = useState(false);
  const [repayAccountId, setRepayAccountId] = useState('');
  const [repayError, setRepayError] = useState('');

  const summary = useMemo(() => {
    let lentOutstanding = 0;
    let lentPrincipal = 0;
    let lentInterest = 0;
    let lentActiveCount = 0;

    let borrowedOutstanding = 0;
    let borrowedPrincipal = 0;
    let borrowedInterest = 0;
    let borrowedActiveCount = 0;

    let overdueCount = 0;
    let overdueAmount = 0;
    let dueSoonCount = 0;
    let settledTotal = 0;
    let settledCount = 0;

    for (const r of records) {
      const m = computeRecordMetrics(r, todayISO);
      if (r.status === 'settled') {
        settledTotal += r.paidAmount || r.principalAmount;
        settledCount += 1;
        continue;
      }
      if (m.isOverdue) {
        overdueCount += 1;
        overdueAmount += m.totalOutstanding;
      } else if (m.isDueSoon) {
        dueSoonCount += 1;
      }
      if (r.direction === 'lent') {
        lentOutstanding += m.totalOutstanding;
        lentPrincipal += m.principalOutstanding;
        lentInterest += m.accruedInterest;
        lentActiveCount += 1;
      } else {
        borrowedOutstanding += m.totalOutstanding;
        borrowedPrincipal += m.principalOutstanding;
        borrowedInterest += m.accruedInterest;
        borrowedActiveCount += 1;
      }
    }

    return {
      lentOutstanding,
      lentPrincipal,
      lentInterest,
      lentActiveCount,
      borrowedOutstanding,
      borrowedPrincipal,
      borrowedInterest,
      borrowedActiveCount,
      netPosition: lentOutstanding - borrowedOutstanding,
      overdueCount,
      overdueAmount,
      dueSoonCount,
      settledTotal,
      settledCount,
    };
  }, [records, todayISO]);

  const peopleList = useMemo<PersonAggregate[]>(() => {
    const map = new Map<string, PersonAggregate>();
    for (const r of records) {
      const key = r.personName.trim().toLowerCase();
      const m = computeRecordMetrics(r, todayISO);
      const existing = map.get(key) || {
        key,
        personName: r.personName.trim(),
        relation: r.relation,
        contactPhone: r.contactPhone,
        totalLentPrincipal: 0,
        totalLentOutstanding: 0,
        totalBorrowedPrincipal: 0,
        totalBorrowedOutstanding: 0,
        netOutstanding: 0,
        activeCount: 0,
        settledCount: 0,
        overdueCount: 0,
        entryCount: 0,
        records: [],
      };
      if (!existing.contactPhone && r.contactPhone) {
        existing.contactPhone = r.contactPhone;
      }
      existing.entryCount += 1;
      existing.records.push(r);

      if (r.direction === 'lent') {
        existing.totalLentPrincipal += r.principalAmount;
        if (r.status !== 'settled') existing.totalLentOutstanding += m.totalOutstanding;
      } else {
        existing.totalBorrowedPrincipal += r.principalAmount;
        if (r.status !== 'settled') existing.totalBorrowedOutstanding += m.totalOutstanding;
      }
      if (r.status === 'settled') existing.settledCount += 1;
      else existing.activeCount += 1;
      if (m.isOverdue) existing.overdueCount += 1;
      existing.netOutstanding = existing.totalLentOutstanding - existing.totalBorrowedOutstanding;
      map.set(key, existing);
    }
    return Array.from(map.values()).sort(
      (a, b) => Math.abs(b.netOutstanding) - Math.abs(a.netOutstanding)
    );
  }, [records, todayISO]);

  const filteredRecords = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return records
      .filter((r) => {
        if (activeTab === 'lent' && r.direction !== 'lent') return false;
        if (activeTab === 'borrowed' && r.direction !== 'borrowed') return false;
        const m = computeRecordMetrics(r, todayISO);
        if (statusFilter === 'active' && r.status !== 'active') return false;
        if (statusFilter === 'partial' && r.status !== 'partial') return false;
        if (statusFilter === 'settled' && r.status !== 'settled') return false;
        if (statusFilter === 'overdue' && !m.isOverdue) return false;
        if (q) {
          const hay = `${r.personName} ${r.relation} ${r.contactPhone || ''} ${r.purpose || ''} ${r.notes || ''}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (a.status === 'settled' && b.status !== 'settled') return 1;
        if (a.status !== 'settled' && b.status === 'settled') return -1;
        const ma = computeRecordMetrics(a, todayISO);
        const mb = computeRecordMetrics(b, todayISO);
        if (ma.isOverdue && !mb.isOverdue) return -1;
        if (!ma.isOverdue && mb.isOverdue) return 1;
        return (a.dueDate || '9999-12-31').localeCompare(b.dueDate || '9999-12-31');
      });
  }, [records, activeTab, statusFilter, searchQuery, todayISO]);

  const filteredPeople = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return peopleList;
    return peopleList.filter((p) => {
      const hay = `${p.personName} ${p.relation} ${p.contactPhone || ''}`.toLowerCase();
      return hay.includes(q);
    });
  }, [peopleList, searchQuery]);

  const getAccountLabel = (accountId?: string) => {
    if (!accountId) return '';
    const acc = db.bankAccounts.find((a) => a.id === accountId);
    return acc ? acc.nickname : '';
  };

  const openAddModal = (
    direction: LendingDirection,
    prefillPerson?: { personName: string; relation: LendingPartyRelation; contactPhone?: string }
  ) => {
    setEditingRecord(null);
    setFormDirection(direction);
    setFormPerson(prefillPerson?.personName || '');
    setFormRelation(prefillPerson?.relation || 'Friend');
    setFormPhone(prefillPerson?.contactPhone || '');
    setFormAmount('');
    setFormInterestType('none');
    setFormInterestRate('0');
    setFormStartDate(todayISO);
    setFormDueDate('');
    setFormPurpose('');
    setFormAccountId(db.bankAccounts[0]?.id || '');
    setFormAdjustAccountOnCreate(db.bankAccounts.length > 0);
    setFormNotes('');
    setFormError('');
    setShowEntryModal(true);
  };

  const openEditModal = (record: LendingRecord) => {
    setEditingRecord(record);
    setFormDirection(record.direction);
    setFormPerson(record.personName);
    setFormRelation(record.relation);
    setFormPhone(record.contactPhone || '');
    setFormAmount(String(record.principalAmount));
    setFormInterestType(record.interestType);
    setFormInterestRate(String(record.interestRatePct || 0));
    setFormStartDate(record.startDate);
    setFormDueDate(record.dueDate || '');
    setFormPurpose(record.purpose || '');
    setFormAccountId(record.accountId || '');
    setFormAdjustAccountOnCreate(false);
    setFormNotes(record.notes || '');
    setFormError('');
    setShowEntryModal(true);
  };

  const handleSaveEntry = (e: React.FormEvent) => {
    e.preventDefault();
    const person = formPerson.trim();
    const amt = Number(formAmount);
    if (!person) {
      setFormError('Please enter the person or party name.');
      return;
    }
    if (!Number.isFinite(amt) || amt <= 0) {
      setFormError('Enter a valid principal amount greater than 0.');
      return;
    }
    const rate = formInterestType === 'none' ? 0 : Math.max(0, Number(formInterestRate) || 0);
    const now = new Date().toISOString();

    if (editingRecord) {
      const tempRecord: LendingRecord = {
        ...editingRecord,
        direction: formDirection,
        personName: person,
        relation: formRelation,
        contactPhone: formPhone.trim() || undefined,
        principalAmount: Math.round(amt * 100) / 100,
        interestType: formInterestType,
        interestRatePct: rate,
        startDate: formStartDate || todayISO,
        dueDate: formDueDate || undefined,
        purpose: formPurpose.trim() || undefined,
        accountId: formAccountId || undefined,
        notes: formNotes.trim() || undefined,
        updatedAt: now,
      };
      const accrued = computeAccruedInterest(tempRecord, todayISO);
      tempRecord.status = deriveStatus(tempRecord.paidAmount, tempRecord.principalAmount, tempRecord.principalAmount + accrued);

      onUpdateDatabase((prev) => ({
        ...prev,
        isDemoData: false,
        lendingRecords: (prev.lendingRecords || []).map((item) =>
          item.id === editingRecord.id ? tempRecord : item
        ),
      }));
      setStatusBanner(`Updated ${formDirection === 'lent' ? 'lending' : 'borrowing'} record for ${person}.`);
    } else {
      const newRecord: LendingRecord = {
        id: createId('lend'),
        userId,
        direction: formDirection,
        personName: person,
        relation: formRelation,
        contactPhone: formPhone.trim() || undefined,
        purpose: formPurpose.trim() || undefined,
        principalAmount: Math.round(amt * 100) / 100,
        interestRatePct: rate,
        interestType: formInterestType,
        startDate: formStartDate || todayISO,
        dueDate: formDueDate || undefined,
        repayments: [],
        paidAmount: 0,
        status: 'active',
        accountId: formAccountId || undefined,
        notes: formNotes.trim() || undefined,
        createdAt: now,
        updatedAt: now,
      };

      onUpdateDatabase((prev) => ({
        ...prev,
        isDemoData: false,
        lendingRecords: [newRecord, ...(prev.lendingRecords || [])],
        bankAccounts:
          formAdjustAccountOnCreate && formAccountId
            ? prev.bankAccounts.map((acc) => {
                if (acc.id !== formAccountId) return acc;
                const isCard = acc.accountType === 'credit_card';
                const delta =
                  formDirection === 'lent'
                    ? isCard
                      ? amt
                      : -amt
                    : isCard
                      ? -amt
                      : amt;
                return {
                  ...acc,
                  balance: Math.round((acc.balance + delta) * 100) / 100,
                  updatedAt: now,
                };
              })
            : prev.bankAccounts,
      }));
      setStatusBanner(
        `Added ${formDirection === 'lent' ? 'lent' : 'borrowed'} entry of ${formatINR(amt)} with ${person}.`
      );
    }

    setShowEntryModal(false);
  };

  const openRepayModal = (record: LendingRecord) => {
    const m = computeRecordMetrics(record, todayISO);
    setRepayingRecord(record);
    setRepayAmount(String(m.totalOutstanding > 0 ? m.totalOutstanding : ''));
    setRepayDate(todayISO);
    setRepayMode('UPI');
    setRepayNote('');
    setRepayAccountId(record.accountId || db.bankAccounts[0]?.id || '');
    setRepayUpdateAccount(db.bankAccounts.length > 0);
    setRepayError('');
  };

  const handleSaveRepayment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!repayingRecord) return;
    const amt = Number(repayAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      setRepayError('Enter a valid repayment amount greater than 0.');
      return;
    }

    const repayment: LendingRepayment = {
      id: createId('rep'),
      date: repayDate || todayISO,
      amount: Math.round(amt * 100) / 100,
      mode: repayMode,
      note: repayNote.trim() || undefined,
    };
    const now = new Date().toISOString();

    onUpdateDatabase((prev) => ({
      ...prev,
      isDemoData: false,
      lendingRecords: (prev.lendingRecords || []).map((item) => {
        if (item.id !== repayingRecord.id) return item;
        const nextRepayments = [...item.repayments, repayment];
        const nextPaid = Math.round(nextRepayments.reduce((s, x) => s + x.amount, 0) * 100) / 100;
        const accrued = computeAccruedInterest(
          { ...item, repayments: nextRepayments, paidAmount: nextPaid },
          todayISO
        );
        return {
          ...item,
          repayments: nextRepayments,
          paidAmount: nextPaid,
          status: deriveStatus(nextPaid, item.principalAmount, item.principalAmount + accrued),
          updatedAt: now,
        };
      }),
      bankAccounts:
        repayUpdateAccount && repayAccountId
          ? prev.bankAccounts.map((acc) => {
              if (acc.id !== repayAccountId) return acc;
              const isCard = acc.accountType === 'credit_card';
              // Recovering lent money credits your account; repaying borrowed money debits it.
              const delta =
                repayingRecord.direction === 'lent'
                  ? isCard
                    ? -amt
                    : amt
                  : isCard
                    ? amt
                    : -amt;
              return {
                ...acc,
                balance: Math.round((acc.balance + delta) * 100) / 100,
                updatedAt: now,
              };
            })
          : prev.bankAccounts,
    }));

    setStatusBanner(
      `Recorded ${formatINR(amt)} ${repayingRecord.direction === 'lent' ? 'received from' : 'paid to'} ${repayingRecord.personName}.`
    );
    setRepayingRecord(null);
  };

  const handleQuickSettle = (record: LendingRecord) => {
    const m = computeRecordMetrics(record, todayISO);
    if (m.totalOutstanding <= 0) return;
    const repayment: LendingRepayment = {
      id: createId('rep'),
      date: todayISO,
      amount: m.totalOutstanding,
      mode: 'UPI',
      note: 'Final settlement',
    };
    const now = new Date().toISOString();
    onUpdateDatabase((prev) => ({
      ...prev,
      isDemoData: false,
      lendingRecords: (prev.lendingRecords || []).map((item) => {
        if (item.id !== record.id) return item;
        const nextRepayments = [...item.repayments, repayment];
        const nextPaid = Math.round(nextRepayments.reduce((s, x) => s + x.amount, 0) * 100) / 100;
        return {
          ...item,
          repayments: nextRepayments,
          paidAmount: nextPaid,
          status: 'settled',
          updatedAt: now,
        };
      }),
    }));
    setStatusBanner(`Marked ${record.personName}'s balance as fully settled.`);
  };

  const handleDeleteRepayment = (record: LendingRecord, repId: string) => {
    const now = new Date().toISOString();
    onUpdateDatabase((prev) => ({
      ...prev,
      isDemoData: false,
      lendingRecords: (prev.lendingRecords || []).map((item) => {
        if (item.id !== record.id) return item;
        const nextRepayments = item.repayments.filter((r) => r.id !== repId);
        const nextPaid = Math.round(nextRepayments.reduce((s, x) => s + x.amount, 0) * 100) / 100;
        const accrued = computeAccruedInterest(
          { ...item, repayments: nextRepayments, paidAmount: nextPaid, status: 'active' },
          todayISO
        );
        return {
          ...item,
          repayments: nextRepayments,
          paidAmount: nextPaid,
          status: deriveStatus(nextPaid, item.principalAmount, item.principalAmount + accrued),
          updatedAt: now,
        };
      }),
    }));
  };

  const handleDeleteRecord = (record: LendingRecord) => {
    onUpdateDatabase((prev) => ({
      ...prev,
      isDemoData: false,
      lendingRecords: (prev.lendingRecords || []).filter((item) => item.id !== record.id),
    }));
    setConfirmDeleteId(null);
    setStatusBanner(`Removed record for ${record.personName}.`);
  };

  const handleExportCsv = () => {
    const rows = [
      [
        'Direction',
        'Person',
        'Relation',
        'Phone',
        'Purpose',
        'Principal (INR)',
        'Interest Type',
        'Rate (% p.a.)',
        'Accrued Interest (INR)',
        'Paid (INR)',
        'Outstanding (INR)',
        'Start Date',
        'Due Date',
        'Status',
        'Notes',
      ],
      ...records.map((r) => {
        const m = computeRecordMetrics(r, todayISO);
        return [
          r.direction === 'lent' ? 'Lent (Receivable)' : 'Borrowed (Payable)',
          `"${r.personName.replace(/"/g, '""')}"`,
          `"${r.relation}"`,
          `"${(r.contactPhone || '').replace(/"/g, '""')}"`,
          `"${(r.purpose || '').replace(/"/g, '""')}"`,
          String(r.principalAmount),
          r.interestType,
          String(r.interestRatePct || 0),
          String(m.accruedInterest),
          String(r.paidAmount),
          String(m.totalOutstanding),
          formatDateDDMMYYYY(r.startDate),
          r.dueDate ? formatDateDDMMYYYY(r.dueDate) : '',
          r.status,
          `"${(r.notes || '').replace(/"/g, '""')}"`,
        ];
      }),
    ];
    const csv = rows.map((r) => r.join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `smartmoney_lending_borrowing_${todayISO}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <HandCoins className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
            Lending &amp; Borrowing
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Manage money and capital lent out or borrowed person-by-person, with interest, due dates, and partial repayments
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => openAddModal('lent')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shrink-0"
          >
            <ArrowUpRight className="w-3.5 h-3.5" />
            Lend Money
          </button>
          <button
            type="button"
            onClick={() => openAddModal('borrowed')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold shrink-0"
          >
            <ArrowDownLeft className="w-3.5 h-3.5" />
            Borrow Money
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={records.length === 0}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold disabled:opacity-40 shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
        </div>
      </div>

      {statusBanner && (
        <div className="text-xs text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 rounded-xl px-4 py-3 flex items-center justify-between gap-2">
          <span>{statusBanner}</span>
          <button
            type="button"
            onClick={() => setStatusBanner('')}
            className="font-semibold hover:underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Hero Summary Card */}
      <section className="sky-hero-card rounded-[28px] p-5 sm:p-6 border border-white/60 dark:border-white/10 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <div className="text-xs font-medium text-slate-600 dark:text-slate-300">
              Net Person-to-Person Capital Position
            </div>
            <div
              className={`mt-1 text-3xl sm:text-4xl font-bold font-mono tabular-nums tracking-tight ${
                summary.netPosition > 0
                  ? 'text-emerald-700 dark:text-emerald-300'
                  : summary.netPosition < 0
                    ? 'text-rose-700 dark:text-rose-300'
                    : 'text-slate-900 dark:text-white'
              }`}
            >
              {summary.netPosition > 0 ? '+' : ''}
              {formatINR(summary.netPosition, false, masked)}
            </div>
            <div className="text-xs text-slate-600 dark:text-slate-300 mt-1">
              {summary.netPosition > 0
                ? 'Net receivable — others owe you more than you owe'
                : summary.netPosition < 0
                  ? 'Net payable — you owe more than others owe you'
                  : 'Balanced — no net open balance across people'}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs">
            <div className="px-3 py-1.5 rounded-full bg-white/70 dark:bg-slate-900/60 border border-white/80 dark:border-slate-700 font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
              {peopleList.length} {peopleList.length === 1 ? 'Person' : 'People'}
            </div>
            {summary.overdueCount > 0 && (
              <div className="px-3 py-1.5 rounded-full bg-rose-100/90 dark:bg-rose-950/70 text-rose-700 dark:text-rose-300 font-semibold inline-flex items-center gap-1.5">
                <AlertCircle className="w-3.5 h-3.5" />
                {summary.overdueCount} Overdue ({formatINRCompact(summary.overdueAmount, masked)})
              </div>
            )}
          </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="rounded-2xl bg-white/75 dark:bg-slate-900/70 border border-white/80 dark:border-slate-800 p-4">
            <div className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400 flex items-center gap-1">
              <ArrowUpRight className="w-3.5 h-3.5" />
              Lent (To Receive)
            </div>
            <div className="mt-1 text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-white">
              {formatINR(summary.lentOutstanding, false, masked)}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
              {summary.lentActiveCount} open
              {summary.lentInterest > 0 ? ` · +${formatINRCompact(summary.lentInterest, masked)} int.` : ''}
            </div>
          </div>

          <div className="rounded-2xl bg-white/75 dark:bg-slate-900/70 border border-white/80 dark:border-slate-800 p-4">
            <div className="text-[11px] font-medium text-rose-700 dark:text-rose-400 flex items-center gap-1">
              <ArrowDownLeft className="w-3.5 h-3.5" />
              Borrowed (To Pay)
            </div>
            <div className="mt-1 text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-white">
              {formatINR(summary.borrowedOutstanding, false, masked)}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
              {summary.borrowedActiveCount} open
              {summary.borrowedInterest > 0 ? ` · +${formatINRCompact(summary.borrowedInterest, masked)} int.` : ''}
            </div>
          </div>

          <div className="rounded-2xl bg-white/75 dark:bg-slate-900/70 border border-white/80 dark:border-slate-800 p-4">
            <div className="text-[11px] font-medium text-amber-700 dark:text-amber-400 flex items-center gap-1">
              <CalendarClock className="w-3.5 h-3.5" />
              Due Soon / Overdue
            </div>
            <div className="mt-1 text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-white">
              {summary.overdueCount + summary.dueSoonCount}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              {summary.overdueCount} overdue · {summary.dueSoonCount} within 7d
            </div>
          </div>

          <div className="rounded-2xl bg-white/75 dark:bg-slate-900/70 border border-white/80 dark:border-slate-800 p-4">
            <div className="text-[11px] font-medium text-sky-700 dark:text-sky-400 flex items-center gap-1">
              <CheckCircle2 className="w-3.5 h-3.5" />
              Settled Total
            </div>
            <div className="mt-1 text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-white">
              {formatINR(summary.settledTotal, false, masked)}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              {summary.settledCount} closed deal(s)
            </div>
          </div>
        </div>
      </section>

      {/* Breakdown + Top People Overview */}
      {records.length > 0 && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <section className="lg:col-span-5 nd-card bg-white/85 dark:bg-slate-900/85 border border-slate-200/80 dark:border-slate-800 rounded-[26px] p-5 space-y-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Capital Exposure Mix
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Open receivables vs payables vs settled volume
              </p>
            </div>
            <DonutChart
              slices={[
                { label: 'Lent (Open)', value: summary.lentOutstanding, color: '#059669' },
                { label: 'Borrowed (Open)', value: summary.borrowedOutstanding, color: '#e11d48' },
                { label: 'Settled', value: summary.settledTotal, color: '#0284c7' },
              ]}
              centerLabel="Gross Volume"
              centerValue={formatINRCompact(
                summary.lentOutstanding + summary.borrowedOutstanding + summary.settledTotal,
                masked
              )}
              masked={masked}
            />
          </section>

          <section className="lg:col-span-7 nd-card bg-white/85 dark:bg-slate-900/85 border border-slate-200/80 dark:border-slate-800 rounded-[26px] p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  Top Person Balances
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Highest open balances across friends, family, and business contacts
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveTab('people')}
                className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline"
              >
                View All ({peopleList.length})
              </button>
            </div>

            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {peopleList.slice(0, 5).map((p) => (
                <div key={p.key} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div
                      className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 font-bold text-xs ${
                        p.netOutstanding > 0
                          ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                          : p.netOutstanding < 0
                            ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                            : 'bg-slate-200/70 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {p.personName.slice(0, 2).toUpperCase()}
                    </div>
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {p.personName}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        {p.relation} · {p.activeCount} active, {p.settledCount} settled
                      </div>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div
                      className={`font-mono tabular-nums font-bold ${
                        p.netOutstanding > 0
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : p.netOutstanding < 0
                            ? 'text-rose-700 dark:text-rose-400'
                            : 'text-slate-500'
                      }`}
                    >
                      {p.netOutstanding > 0 ? '+' : ''}
                      {formatINR(p.netOutstanding, false, masked)}
                    </div>
                    <div className="text-[10px] text-slate-500 dark:text-slate-400">
                      {p.netOutstanding > 0
                        ? 'Owes you'
                        : p.netOutstanding < 0
                          ? 'You owe'
                          : 'Settled'}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* Main Ledger / Person Management Section */}
      <section className="nd-card bg-white/85 dark:bg-slate-900/85 border border-slate-200/80 dark:border-slate-800 rounded-[26px] p-5 sm:p-6 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl overflow-x-auto">
            {(
              [
                { id: 'all', label: `All (${records.length})` },
                { id: 'lent', label: `Lent Out (${records.filter((r) => r.direction === 'lent').length})` },
                {
                  id: 'borrowed',
                  label: `Borrowed (${records.filter((r) => r.direction === 'borrowed').length})`,
                },
                { id: 'people', label: `By Person (${peopleList.length})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
                  activeTab === tab.id
                    ? 'nd-nav-active shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 sm:flex-initial">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search person, phone, purpose..."
                className="w-full sm:w-56 pl-8 pr-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
              />
            </div>

            {activeTab !== 'people' && (
              <select
                value={statusFilter}
                onChange={(e) =>
                  setStatusFilter(
                    e.target.value as 'all' | 'active' | 'partial' | 'overdue' | 'settled'
                  )
                }
                className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-medium"
              >
                <option value="all">All Status</option>
                <option value="active">Active</option>
                <option value="partial">Partial</option>
                <option value="overdue">Overdue</option>
                <option value="settled">Settled</option>
              </select>
            )}
          </div>
        </div>

        {/* By Person View */}
        {activeTab === 'people' ? (
          filteredPeople.length === 0 ? (
            <div className="py-12 text-center space-y-2">
              <Users className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto" />
              <div className="text-sm font-semibold text-slate-700 dark:text-slate-300">
                No people recorded yet
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Add a lending or borrowing entry to track balances person by person.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {filteredPeople.map((p) => (
                <div
                  key={p.key}
                  className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 p-4 space-y-3"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-10 h-10 rounded-full bg-indigo-500/12 text-indigo-700 dark:text-indigo-300 flex items-center justify-center font-bold text-sm shrink-0">
                        <UserRound className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                          {p.personName}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-2">
                          <span>{p.relation}</span>
                          {p.contactPhone && (
                            <span className="inline-flex items-center gap-1 font-mono">
                              <Phone className="w-2.5 h-2.5" />
                              {p.contactPhone}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <div
                        className={`text-sm font-bold font-mono tabular-nums ${
                          p.netOutstanding > 0
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : p.netOutstanding < 0
                              ? 'text-rose-700 dark:text-rose-400'
                              : 'text-slate-500'
                        }`}
                      >
                        {p.netOutstanding > 0 ? '+' : ''}
                        {formatINR(p.netOutstanding, false, masked)}
                      </div>
                      <div className="text-[10px] font-medium text-slate-500 dark:text-slate-400">
                        {p.netOutstanding > 0
                          ? 'Owes you'
                          : p.netOutstanding < 0
                            ? 'You owe'
                            : 'All Settled'}
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-[11px]">
                    <div className="rounded-xl bg-white dark:bg-slate-950/60 border border-slate-200/70 dark:border-slate-800 px-3 py-2">
                      <div className="text-slate-500 dark:text-slate-400">Lent Open</div>
                      <div className="font-mono tabular-nums font-bold text-emerald-700 dark:text-emerald-400 mt-0.5">
                        {formatINR(p.totalLentOutstanding, false, masked)}
                      </div>
                    </div>
                    <div className="rounded-xl bg-white dark:bg-slate-950/60 border border-slate-200/70 dark:border-slate-800 px-3 py-2">
                      <div className="text-slate-500 dark:text-slate-400">Borrowed Open</div>
                      <div className="font-mono tabular-nums font-bold text-rose-700 dark:text-rose-400 mt-0.5">
                        {formatINR(p.totalBorrowedOutstanding, false, masked)}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-200/60 dark:border-slate-800 text-[11px]">
                    <span className="text-slate-500 dark:text-slate-400">
                      {p.activeCount} active · {p.settledCount} settled
                      {p.overdueCount > 0 && (
                        <span className="text-rose-600 dark:text-rose-400 font-semibold">
                          {' '}· {p.overdueCount} overdue
                        </span>
                      )}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          openAddModal('lent', {
                            personName: p.personName,
                            relation: p.relation,
                            contactPhone: p.contactPhone,
                          })
                        }
                        className="px-2.5 py-1 rounded-lg bg-emerald-600/12 text-emerald-700 dark:text-emerald-300 font-semibold hover:bg-emerald-600/20"
                      >
                        + Lend
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          openAddModal('borrowed', {
                            personName: p.personName,
                            relation: p.relation,
                            contactPhone: p.contactPhone,
                          })
                        }
                        className="px-2.5 py-1 rounded-lg bg-rose-600/12 text-rose-700 dark:text-rose-300 font-semibold hover:bg-rose-600/20"
                      >
                        + Borrow
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setSearchQuery(p.personName);
                          setActiveTab('all');
                        }}
                        className="px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 font-medium hover:border-indigo-400"
                      >
                        Ledger
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )
        ) : filteredRecords.length === 0 ? (
          <div className="py-12 text-center space-y-3">
            <HandCoins className="w-9 h-9 text-slate-300 dark:text-slate-600 mx-auto" />
            <div>
              <div className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                {records.length === 0
                  ? 'No lending or borrowing records yet'
                  : 'No records match your current filter'}
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Track money lent to friends, family, or business partners and capital borrowed from private lenders.
              </p>
            </div>
            {records.length === 0 && (
              <div className="flex items-center justify-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => openAddModal('lent')}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Record Lent Money
                </button>
                <button
                  type="button"
                  onClick={() => openAddModal('borrowed')}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-rose-600 text-white text-xs font-semibold hover:bg-rose-700"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Record Borrowed Money
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {filteredRecords.map((r) => {
              const m = computeRecordMetrics(r, todayISO);
              const isLent = r.direction === 'lent';
              const showHistory = expandedHistoryId === r.id;

              return (
                <div key={r.id} className="py-4 space-y-3 text-xs">
                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                    <div className="flex items-start gap-3 min-w-0">
                      <div
                        className={`w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 ${
                          isLent
                            ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-400'
                            : 'bg-rose-500/12 text-rose-700 dark:text-rose-400'
                        }`}
                      >
                        {isLent ? (
                          <ArrowUpRight className="w-5 h-5" />
                        ) : (
                          <ArrowDownLeft className="w-5 h-5" />
                        )}
                      </div>

                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-bold text-slate-900 dark:text-slate-100">
                            {r.personName}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                              isLent
                                ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                                : 'bg-rose-500/12 text-rose-700 dark:text-rose-300'
                            }`}
                          >
                            {isLent ? 'Lent Out' : 'Borrowed'}
                          </span>
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                            {r.relation}
                          </span>
                          {r.status === 'settled' ? (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-sky-500/12 text-sky-700 dark:text-sky-300">
                              Settled
                            </span>
                          ) : m.isOverdue ? (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-rose-500/15 text-rose-700 dark:text-rose-300">
                              Overdue {Math.abs(m.dueDiffDays || 0)}d
                            </span>
                          ) : m.isDueSoon ? (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-500/15 text-amber-700 dark:text-amber-300">
                              Due in {m.dueDiffDays}d
                            </span>
                          ) : r.status === 'partial' ? (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-indigo-500/12 text-indigo-700 dark:text-indigo-300">
                              Partial ({m.progressPct}%)
                            </span>
                          ) : null}
                        </div>

                        <div className="text-[11px] text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          <span>Start: {formatDateDDMMYYYY(r.startDate)}</span>
                          {r.dueDate && <span>· Due: {formatDateDDMMYYYY(r.dueDate)}</span>}
                          {r.interestType !== 'none' && r.interestRatePct > 0 && (
                            <span className="text-indigo-600 dark:text-indigo-400 font-medium">
                              · {r.interestRatePct}% p.a. ({r.interestType})
                            </span>
                          )}
                          {r.contactPhone && (
                            <span className="font-mono">· {r.contactPhone}</span>
                          )}
                          {r.accountId && getAccountLabel(r.accountId) && (
                            <span className="inline-flex items-center gap-1">
                              · <Wallet className="w-2.5 h-2.5" /> {getAccountLabel(r.accountId)}
                            </span>
                          )}
                        </div>

                        {(r.purpose || r.notes) && (
                          <div className="text-[11px] text-slate-600 dark:text-slate-300">
                            {r.purpose && <span className="font-medium">{r.purpose}</span>}
                            {r.purpose && r.notes && <span> · </span>}
                            {r.notes && <span className="italic text-slate-500 dark:text-slate-400">{r.notes}</span>}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-col sm:items-end gap-2 shrink-0">
                      <div className="text-left sm:text-right">
                        <div className="text-base font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                          {r.status === 'settled'
                            ? formatINR(r.paidAmount || r.principalAmount, false, masked)
                            : formatINR(m.totalOutstanding, false, masked)}
                        </div>
                        <div className="text-[10px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                          Principal {formatINR(r.principalAmount, false, masked)}
                          {m.accruedInterest > 0
                            ? ` + Int ${formatINR(m.accruedInterest, false, masked)}`
                            : ''}
                          {r.paidAmount > 0 ? ` · Paid ${formatINR(r.paidAmount, false, masked)}` : ''}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        {r.status !== 'settled' && (
                          <>
                            <button
                              type="button"
                              onClick={() => openRepayModal(r)}
                              className="px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-semibold"
                            >
                              {isLent ? 'Record Receipt' : 'Record Payment'}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleQuickSettle(r)}
                              className="px-2.5 py-1 rounded-lg border border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 font-medium"
                            >
                              Settle
                            </button>
                          </>
                        )}
                        {r.repayments.length > 0 && (
                          <button
                            type="button"
                            onClick={() => setExpandedHistoryId(showHistory ? null : r.id)}
                            className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 font-medium"
                          >
                            {showHistory ? 'Hide Log' : `Log (${r.repayments.length})`}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => openEditModal(r)}
                          className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-indigo-400"
                          title="Edit record"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        {confirmDeleteId === r.id ? (
                          <span className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-rose-50 dark:bg-rose-950/50 text-[11px]">
                            <button
                              type="button"
                              onClick={() => handleDeleteRecord(r)}
                              className="font-semibold text-rose-600 dark:text-rose-400"
                            >
                              Confirm
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="text-slate-500"
                            >
                              Cancel
                            </button>
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(r.id)}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600"
                            title="Delete record"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Repayment Progress Bar */}
                  <div className="space-y-1">
                    <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all ${
                          r.status === 'settled'
                            ? 'bg-sky-500'
                            : isLent
                              ? 'bg-emerald-500'
                              : 'bg-rose-500'
                        }`}
                        style={{ width: `${m.progressPct}%` }}
                      />
                    </div>
                  </div>

                  {/* Expandable Repayment History */}
                  {showHistory && r.repayments.length > 0 && (
                    <div className="rounded-xl bg-slate-50 dark:bg-slate-950/50 border border-slate-200/70 dark:border-slate-800 p-3 space-y-1.5">
                      <div className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                        Repayment History
                      </div>
                      {r.repayments.map((rep) => (
                        <div
                          key={rep.id}
                          className="flex items-center justify-between gap-2 text-[11px] py-1 border-b border-slate-200/50 dark:border-slate-800 last:border-b-0"
                        >
                          <div className="min-w-0 text-slate-600 dark:text-slate-300">
                            <span className="font-mono">{formatDateDDMMYYYY(rep.date)}</span> ·{' '}
                            <span>{rep.mode}</span>
                            {rep.note && <span className="italic text-slate-500"> · {rep.note}</span>}
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <span className="font-mono tabular-nums font-bold text-slate-900 dark:text-slate-100">
                              {formatINR(rep.amount, false, masked)}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleDeleteRepayment(r, rep.id)}
                              className="text-slate-400 hover:text-rose-600"
                              title="Remove repayment entry"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Add / Edit Modal */}
      {showEntryModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/55 backdrop-blur-sm">
          <form
            onSubmit={handleSaveEntry}
            className="w-full max-w-2xl max-h-[90vh] overflow-y-auto sky-accent-surface border border-slate-200 dark:border-slate-700 rounded-[28px] p-6 space-y-4 shadow-2xl text-xs"
          >
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  {editingRecord
                    ? 'Edit Lending / Borrowing Entry'
                    : formDirection === 'lent'
                      ? 'Lend Money / Capital'
                      : 'Borrow Money / Capital'}
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Track party details, principal, interest terms, and expected repayment date
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowEntryModal(false)}
                className="p-1.5 rounded-full text-slate-500 hover:bg-slate-200/70 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl">
              <button
                type="button"
                onClick={() => setFormDirection('lent')}
                className={`py-2 rounded-lg font-semibold flex items-center justify-center gap-1.5 transition-colors ${
                  formDirection === 'lent'
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                <ArrowUpRight className="w-3.5 h-3.5" />
                I Lent Money (Receivable)
              </button>
              <button
                type="button"
                onClick={() => setFormDirection('borrowed')}
                className={`py-2 rounded-lg font-semibold flex items-center justify-center gap-1.5 transition-colors ${
                  formDirection === 'borrowed'
                    ? 'bg-rose-600 text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                <ArrowDownLeft className="w-3.5 h-3.5" />
                I Borrowed Money (Payable)
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Person / Party Name *
                </label>
                <input
                  type="text"
                  required
                  list="lending-people-list"
                  value={formPerson}
                  onChange={(e) => {
                    const v = e.target.value;
                    setFormPerson(v);
                    const match = peopleList.find((p) => p.personName.toLowerCase() === v.trim().toLowerCase());
                    if (match && !editingRecord) {
                      setFormRelation(match.relation);
                      if (match.contactPhone) setFormPhone(match.contactPhone);
                    }
                  }}
                  placeholder="e.g. Rahul Patel"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
                <datalist id="lending-people-list">
                  {peopleList.map((p) => (
                    <option key={p.key} value={p.personName} />
                  ))}
                </datalist>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Relation / Type
                </label>
                <select
                  value={formRelation}
                  onChange={(e) => setFormRelation(e.target.value as LendingPartyRelation)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  {RELATIONS.map((rel) => (
                    <option key={rel} value={rel}>
                      {rel}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Phone / Contact
                </label>
                <input
                  type="text"
                  value={formPhone}
                  onChange={(e) => setFormPhone(e.target.value)}
                  placeholder="Optional phone or email"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Principal Amount (₹) *
                </label>
                <input
                  type="number"
                  required
                  min={1}
                  step="any"
                  value={formAmount}
                  onChange={(e) => setFormAmount(e.target.value)}
                  placeholder="50000"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Interest Type
                </label>
                <select
                  value={formInterestType}
                  onChange={(e) => setFormInterestType(e.target.value as LendingInterestType)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  <option value="none">Interest-Free (0%)</option>
                  <option value="simple">Simple Interest</option>
                  <option value="compound">Compound Annual</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Interest Rate (% p.a.)
                </label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  step="any"
                  disabled={formInterestType === 'none'}
                  value={formInterestType === 'none' ? '0' : formInterestRate}
                  onChange={(e) => setFormInterestRate(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono disabled:opacity-50"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Start Date *
                </label>
                <input
                  type="date"
                  required
                  value={formStartDate}
                  onChange={(e) => setFormStartDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Due / Return Date
                </label>
                <input
                  type="date"
                  value={formDueDate}
                  onChange={(e) => setFormDueDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Linked Bank Account
                </label>
                <select
                  value={formAccountId}
                  onChange={(e) => setFormAccountId(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  <option value="">None / Cash</option>
                  {db.bankAccounts.map((acc) => (
                    <option key={acc.id} value={acc.id}>
                      {acc.nickname} ({formatINR(acc.balance, false, masked)})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {!editingRecord && formAccountId && (
              <label className="flex items-center gap-2 text-[11px] text-slate-600 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={formAdjustAccountOnCreate}
                  onChange={(e) => setFormAdjustAccountOnCreate(e.target.checked)}
                  className="rounded border-slate-300 text-indigo-600"
                />
                {formDirection === 'lent'
                  ? 'Also deduct this amount from the selected bank account balance'
                  : 'Also add this amount to the selected bank account balance'}
              </label>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Purpose / Capital Reason
                </label>
                <input
                  type="text"
                  value={formPurpose}
                  onChange={(e) => setFormPurpose(e.target.value)}
                  placeholder="e.g. Working capital, medical help, advance"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Notes / Terms / Remark
                </label>
                <input
                  type="text"
                  value={formNotes}
                  onChange={(e) => setFormNotes(e.target.value)}
                  placeholder="Repayment schedule, agreement, reminder..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
            </div>

            {formError && (
              <p className="text-xs font-medium text-rose-600 dark:text-rose-400">{formError}</p>
            )}

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200/70 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setShowEntryModal(false)}
                className="px-4 py-2 rounded-full text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-5 py-2 rounded-full text-xs font-semibold nd-nav-active"
              >
                {editingRecord ? 'Save Changes' : 'Add Entry'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Repayment Modal */}
      {repayingRecord && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/55 backdrop-blur-sm">
          <form
            onSubmit={handleSaveRepayment}
            className="w-full max-w-md sky-accent-surface border border-slate-200 dark:border-slate-700 rounded-[28px] p-6 space-y-4 shadow-2xl text-xs"
          >
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  {repayingRecord.direction === 'lent'
                    ? 'Record Money Received'
                    : 'Record Money Repaid'}
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {repayingRecord.personName} · Outstanding{' '}
                  {formatINR(
                    computeRecordMetrics(repayingRecord, todayISO).totalOutstanding,
                    false,
                    masked
                  )}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRepayingRecord(null)}
                className="p-1.5 rounded-full text-slate-500 hover:bg-slate-200/70 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Amount (₹) *
                </label>
                <input
                  type="number"
                  required
                  min={0.01}
                  step="any"
                  value={repayAmount}
                  onChange={(e) => setRepayAmount(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Date *
                </label>
                <input
                  type="date"
                  required
                  value={repayDate}
                  onChange={(e) => setRepayDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Payment Mode
                </label>
                <select
                  value={repayMode}
                  onChange={(e) => setRepayMode(e.target.value as LendingRepayment['mode'])}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  {REPAYMENT_MODES.map((mode) => (
                    <option key={mode} value={mode}>
                      {mode}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Note / Reference
                </label>
                <input
                  type="text"
                  value={repayNote}
                  onChange={(e) => setRepayNote(e.target.value)}
                  placeholder="UTR / receipt note"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
            </div>

            {db.bankAccounts.length > 0 && (
              <div className="space-y-2 pt-1">
                <label className="flex items-center gap-2 text-[11px] text-slate-600 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={repayUpdateAccount}
                    onChange={(e) => setRepayUpdateAccount(e.target.checked)}
                    className="rounded border-slate-300 text-indigo-600"
                  />
                  {repayingRecord.direction === 'lent'
                    ? 'Credit this receipt to a bank account'
                    : 'Debit this payment from a bank account'}
                </label>
                {repayUpdateAccount && (
                  <select
                    value={repayAccountId}
                    onChange={(e) => setRepayAccountId(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  >
                    {db.bankAccounts.map((acc) => (
                      <option key={acc.id} value={acc.id}>
                        {acc.nickname} ({formatINR(acc.balance, false, masked)})
                      </option>
                    ))}
                  </select>
                )}
              </div>
            )}

            {repayError && (
              <p className="text-xs font-medium text-rose-600 dark:text-rose-400">{repayError}</p>
            )}

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200/70 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setRepayingRecord(null)}
                className="px-4 py-2 rounded-full text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-5 py-2 rounded-full text-xs font-semibold nd-nav-active"
              >
                Save Repayment
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
