import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  FileUp,
  FilterX,
  KeyRound,
  MessageSquarePlus,
  Plus,
  RefreshCw,
  Repeat,
  Search,
  Share2,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type {
  SmartMoneyDatabase,
  Transaction,
  TransactionChannel,
} from '../types/finance';
import {
  detectRecurringAndAnomalies,
  getTransactionAccountScope,
  isPettyCashOrProfessionalAccount,
} from '../utils/financeMath';
import { createId, formatDateDDMMYYYY, formatINR, getTodayISO } from '../utils/formatters';
import {
  applyCanonicalDeduplication,
  auditLedgerDuplicatesAndReminders,
  buildCanonicalSmsHash,
  buildRawSmsHash,
  classifyNonTransactionSms,
  normalizeReferenceId,
  parseBankSmsBatch,
  parseMessagesBackupFile,
  parseQueuedSmsMessages,
  type ParsedSmsCandidate,
} from '../utils/smsParser';

export interface QueuedSmsRecord {
  id: string;
  sender: string;
  body: string;
  receivedAt: string;
}

interface TransactionsViewProps {
  db: SmartMoneyDatabase;
  selectedMonth: string;
  masked: boolean;
  authToken: string;
  sharedSmsText?: string;
  onClearSharedSms?: () => void;
  pendingQueuedSms?: QueuedSmsRecord[];
  onRefreshPendingSms?: () => Promise<QueuedSmsRecord[]>;
  onAckQueuedSms?: (ids: string[]) => Promise<void>;
  onAddTransactions: (txs: Transaction[]) => void;
  onUpdateTransaction: (tx: Transaction) => void;
  onDeleteTransaction: (id: string) => void;
  onBulkDeleteTransactions?: (ids: string[]) => void;
  onWipeSmsImports: () => void;
}

const SAMPLE_SMS_BATCH = `HDFC Bank: Rs.2,450.00 debited from A/c XX4821 on 16-12-2026 via UPI to VPA bigbasket@okaxis Ref 435190821. Avl Bal Rs.1,46,050.
ICICI Credit Card XX7732 spent Rs.1,890.00 at ZOMATO ONLINE on 16-12-2026 20:15.
Reminder: HDFC Credit Card XX7732 Total Amt Due Rs.12,400 by 25-12-2026. Ignore if already paid.
Dear Customer, 482910 is your OTP for HDFC NetBanking login. Do not share this OTP with anyone.
SBI: Your A/c XX9104 is credited with Rs.4,500.00 on 15-12-2026 via IMPS from Freelance Design Client Ref 9912031.`;

const CHANNELS: TransactionChannel[] = [
  'UPI',
  'NEFT',
  'IMPS',
  'CREDIT_CARD',
  'BANK_TRANSFER',
  'POS',
  'ATM',
  'MANUAL',
];

export function TransactionsView({
  db,
  selectedMonth,
  masked,
  authToken,
  sharedSmsText,
  onClearSharedSms,
  pendingQueuedSms = [],
  onRefreshPendingSms,
  onAckQueuedSms,
  onAddTransactions,
  onUpdateTransaction,
  onDeleteTransaction,
  onBulkDeleteTransactions,
  onWipeSmsImports,
}: TransactionsViewProps) {
  const [activePanel, setActivePanel] = useState<'ledger' | 'sms' | 'manual'>('ledger');
  const [searchQuery, setSearchQuery] = useState('');
  const [filterType, setFilterType] = useState<'all' | 'debit' | 'credit'>('all');
  const [filterScope, setFilterScope] = useState<'all' | 'personal' | 'professional' | 'pending_claim'>('all');
  const [filterReconciled, setFilterReconciled] = useState<'all' | 'unreconciled'>('all');
  const [filterMonthOnly, setFilterMonthOnly] = useState(true);
  const [cleanupOpen, setCleanupOpen] = useState(false);

  // SMS Import State
  const [smsText, setSmsText] = useState('');
  const [smsCandidates, setSmsCandidates] = useState<ParsedSmsCandidate[]>([]);
  const [showSkippedDetails, setShowSkippedDetails] = useState(false);
  const [aiParsing, setAiParsing] = useState(false);
  const [smsError, setSmsError] = useState('');
  const [smsNotice, setSmsNotice] = useState('');
  const [smsPermissionAck, setSmsPermissionAck] = useState(true);
  const [syncSetupOpen, setSyncSetupOpen] = useState(false);
  const [syncKeyConfigured, setSyncKeyConfigured] = useState(false);
  const [generatedSyncKey, setGeneratedSyncKey] = useState('');
  const [syncBusy, setSyncBusy] = useState(false);
  const [copiedField, setCopiedField] = useState('');
  const backupFileRef = useRef<HTMLInputElement>(null);

  // Manual Entry State
  const [manualType, setManualType] = useState<'debit' | 'credit'>('debit');
  const [manualAmount, setManualAmount] = useState('');
  const [manualMerchant, setManualMerchant] = useState('');
  const [manualCategory, setManualCategory] = useState(
    db.expenseCategories[0]?.name || 'Other Expenses'
  );
  const [manualChannel, setManualChannel] = useState<TransactionChannel>('UPI');
  const [manualAccountId, setManualAccountId] = useState(db.bankAccounts[0]?.id || '');
  const [manualDate, setManualDate] = useState(getTodayISO());
  const [manualDesc, setManualDesc] = useState('');
  const [manualUsage, setManualUsage] = useState<'personal' | 'petty_cash' | 'claimable'>('personal');

  // Inline Editing
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editCategory, setEditCategory] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [editAccountId, setEditAccountId] = useState('');
  const [editScope, setEditScope] = useState<'personal' | 'professional'>('personal');
  const [editReimburseStatus, setEditReimburseStatus] = useState<'none' | 'pending' | 'reimbursed'>('none');

  // Handle SMS shared from Android Google Messages via PWA Share Target
  useEffect(() => {
    if (!sharedSmsText || !sharedSmsText.trim()) return;
    setActivePanel('sms');
    setSmsError('');
    setSmsText(sharedSmsText);
    const parsed = parseBankSmsBatch(sharedSmsText, db.bankAccounts, db.transactions);
    setSmsCandidates(parsed);
    setSmsNotice('Received shared SMS from Messages app. Review and confirm below.');
    onClearSharedSms?.();
  }, [sharedSmsText, db.bankAccounts, db.transactions, onClearSharedSms]);

  // Check if user already configured an Android Sync Key
  useEffect(() => {
    if (activePanel !== 'sms' || !authToken) return;
    let active = true;
    fetch('/api/sms/sync-key/status', {
      headers: { Authorization: `Bearer ${authToken}` },
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (active && data) {
          setSyncKeyConfigured(Boolean(data.configured));
        }
      })
      .catch(() => {
        // Ignore transient fetch failure
      });
    return () => {
      active = false;
    };
  }, [activePanel, authToken]);

  const { recurring, unusualIds } = useMemo(
    () => detectRecurringAndAnomalies(db.transactions),
    [db.transactions]
  );

  const ledgerAuditIssues = useMemo(
    () => auditLedgerDuplicatesAndReminders(db.transactions),
    [db.transactions]
  );

  const validSmsCandidates = useMemo(
    () => smsCandidates.filter((c) => !c.isRejectedSensitive && !c.isDuplicate),
    [smsCandidates]
  );

  const skippedSmsCandidates = useMemo(
    () => smsCandidates.filter((c) => c.isRejectedSensitive || c.isDuplicate),
    [smsCandidates]
  );

  const filteredTransactions = useMemo(() => {
    return db.transactions
      .filter((t) => (filterMonthOnly ? t.date.startsWith(selectedMonth) : true))
      .filter((t) => (filterType === 'all' ? true : t.type === filterType))
      .filter((t) => {
        if (filterScope === 'all') return true;
        if (filterScope === 'pending_claim') return t.reimbursementStatus === 'pending';
        return getTransactionAccountScope(t, db.bankAccounts) === filterScope;
      })
      .filter((t) => (filterReconciled === 'unreconciled' ? !t.isReconciled : true))
      .filter((t) => {
        if (!searchQuery.trim()) return true;
        const q = searchQuery.toLowerCase();
        return (
          t.merchant.toLowerCase().includes(q) ||
          t.category.toLowerCase().includes(q) ||
          t.description.toLowerCase().includes(q) ||
          t.channel.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => `${b.date} ${b.time}`.localeCompare(`${a.date} ${a.time}`));
  }, [db.transactions, db.bankAccounts, filterMonthOnly, selectedMonth, filterType, filterScope, filterReconciled, searchQuery]);

  const handleParseSmsLocal = () => {
    setSmsError('');
    setSmsNotice('');
    if (!smsText.trim()) {
      setSmsError('Paste or forward at least one bank transaction SMS message.');
      return;
    }
    const parsed = parseBankSmsBatch(smsText, db.bankAccounts, db.transactions);
    setSmsCandidates(parsed);
  };

  const handleFetchSyncedQueue = async () => {
    setSmsError('');
    setSmsNotice('');
    setSyncBusy(true);
    try {
      const latest = onRefreshPendingSms ? await onRefreshPendingSms() : pendingQueuedSms;
      if (!latest || latest.length === 0) {
        setSmsNotice('No new forwarded SMS waiting in your Android sync inbox right now.');
        return;
      }
      const parsed = parseQueuedSmsMessages(latest, db.bankAccounts, db.transactions);
      setSmsCandidates(parsed);
      setSmsNotice(`Fetched ${latest.length} synced SMS message(s) from your Android queue.`);
    } catch {
      setSmsError('Could not fetch synced SMS queue. Please verify your connection.');
    } finally {
      setSyncBusy(false);
    }
  };

  const handleGenerateSyncKey = async () => {
    setSmsError('');
    setSyncBusy(true);
    try {
      const res = await fetch('/api/sms/sync-key', {
        method: 'POST',
        headers: { Authorization: `Bearer ${authToken}` },
      });
      const data = await res.json();
      if (!res.ok) {
        setSmsError(data.error || 'Failed to generate Android Sync Key.');
        return;
      }
      setGeneratedSyncKey(data.syncKey || '');
      setSyncKeyConfigured(true);
      setSmsNotice('Generated new Android Sync Key. Copy it now — it is only displayed once.');
    } catch {
      setSmsError('Network error generating Android Sync Key.');
    } finally {
      setSyncBusy(false);
    }
  };

  const handleCopyText = async (label: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(label);
      setTimeout(() => setCopiedField(''), 2000);
    } catch {
      setSmsError('Clipboard permission blocked; please copy the value manually.');
    }
  };

  const handleMessagesBackupUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setSmsError('');
    setSmsNotice('');
    try {
      const content = await file.text();
      const result = parseMessagesBackupFile(
        content,
        file.name,
        db.bankAccounts,
        db.transactions
      );
      setSmsCandidates(result.candidates);
      setShowSkippedDetails(false);
      setSmsNotice(
        `Scanned ${result.totalMessagesScanned} message(s) from ${file.name} · Found ${result.candidates.filter((c) => !c.isDuplicate).length} new bank transaction(s) · Skipped ${result.skippedReminderCount} reminder(s), ${result.skippedDuplicateCount} duplicate(s), ${result.skippedNonFinancialCount} personal/non-tx · Blocked ${result.blockedSensitiveCount} OTP/PIN message(s).`
      );
    } catch (err) {
      setSmsError(err instanceof Error ? err.message : 'Unable to read Messages backup file.');
    } finally {
      e.target.value = '';
    }
  };

  const handleParseSmsWithAI = async () => {
    setSmsError('');
    setSmsNotice('');
    if (!smsText.trim()) {
      setSmsError('Paste or forward at least one bank SMS message first.');
      return;
    }
    setAiParsing(true);
    try {
      const lines = smsText
        .split(/\n+/)
        .map((s) => s.trim())
        .filter((s) => s.length > 10);
      const res = await fetch('/api/ai/parse-sms', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ smsList: lines }),
      });
      const data = await res.json();
      if (!res.ok) {
        setSmsError(data.error || 'AI SMS parsing failed.');
        setAiParsing(false);
        return;
      }

      const localFallback = parseBankSmsBatch(smsText, db.bankAccounts, db.transactions);
      const mapped: ParsedSmsCandidate[] = (data.transactions || []).map(
        (item: {
          originalIndex: number;
          isSensitiveOrSpam: boolean;
          type: 'debit' | 'credit';
          amount: number;
          date?: string;
          time?: string;
          bankName?: string;
          accountLast4?: string;
          channel?: TransactionChannel;
          merchant: string;
          category: string;
          isSalary?: boolean;
          referenceId?: string;
        }, idx: number) => {
          const lineText = lines[(item.originalIndex || idx + 1) - 1] || lines[idx] || '';
          const fallback = localFallback[idx];
          const preCheck = lineText ? classifyNonTransactionSms(lineText) : null;
          const acct =
            db.bankAccounts.find((a) => a.accountLast4 === item.accountLast4) ||
            db.bankAccounts[0];
          const date = /^\d{4}-\d{2}-\d{2}$/.test(item.date || '')
            ? (item.date as string)
            : getTodayISO();
          const normRef = normalizeReferenceId(item.referenceId);
          const type: 'debit' | 'credit' = item.type === 'credit' ? 'credit' : 'debit';
          const amount = Number(item.amount) || 0;
          const merchant = item.merchant || 'Merchant';
          const smsHash = buildCanonicalSmsHash(type, amount, date, normRef, merchant, acct?.id);

          const isRejected = Boolean(item.isSensitiveOrSpam) || Boolean(preCheck) || amount <= 0;
          return {
            id: createId('cand'),
            rawMasked:
              preCheck?.skipCategory === 'sensitive' || item.isSensitiveOrSpam
                ? 'Blocked or filtered reminder/spam message'
                : fallback?.rawMasked || lineText.slice(0, 140) || '',
            isRejectedSensitive: isRejected,
            skipCategory: preCheck?.skipCategory || (item.isSensitiveOrSpam ? 'reminder_or_due' : amount <= 0 ? 'failed_or_non_tx' : undefined),
            rejectionReason: preCheck?.reason
              ? preCheck.reason
              : item.isSensitiveOrSpam
                ? 'Skipped: payment reminder, OTP, or non-transaction alert.'
                : amount <= 0
                  ? 'No valid amount'
                  : undefined,
            isDuplicate: false,
            type,
            amount,
            date,
            time: item.time || '10:30',
            accountId: acct?.id || '',
            bankLabel: acct
              ? `${acct.bankName} (••${acct.accountLast4})`
              : item.bankName || 'Primary Account',
            channel: item.channel || 'UPI',
            merchant,
            category: item.category || 'Other Expenses',
            isSalary: Boolean(item.isSalary),
            referenceId: normRef,
            smsHash,
            rawHash: lineText ? buildRawSmsHash(lineText) : undefined,
          };
        }
      );
      setSmsCandidates(applyCanonicalDeduplication(mapped, db.transactions));
      setShowSkippedDetails(false);
    } catch {
      setSmsError('Network error reaching AI SMS parser.');
    } finally {
      setAiParsing(false);
    }
  };

  const handleImportCandidates = async () => {
    const now = new Date().toISOString();
    const userId = db.users[0]?.id || 'usr_local_owner';
    const ready = smsCandidates.filter((c) => !c.isRejectedSensitive && !c.isDuplicate);
    const ackIds = smsCandidates.map((c) => c.queuedId).filter((id): id is string => Boolean(id));

    if (ready.length > 0) {
      const newTxs: Transaction[] = ready.map((c) => ({
        id: createId('tx'),
        userId,
        accountId: c.accountId || db.bankAccounts[0]?.id || '',
        type: c.type,
        amount: c.amount,
        date: c.date,
        time: c.time,
        channel: c.channel,
        merchant: c.merchant,
        description: c.isSalary ? 'Salary Credit (SMS Import)' : `Imported via SMS (${c.channel})`,
        category: c.category,
        source: 'sms_import',
        isReconciled: false,
        smsHash: c.smsHash,
        sanitizedSmsText: c.rawMasked,
        referenceId: c.referenceId,
        isSalary: c.isSalary,
        createdAt: now,
        updatedAt: now,
      }));

      onAddTransactions(newTxs);
    }

    if (ackIds.length > 0 && onAckQueuedSms) {
      await onAckQueuedSms(ackIds);
    }

    setSmsCandidates([]);
    setSmsText('');
    setSmsNotice('');
    setActivePanel('ledger');
  };

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Number(manualAmount);
    if (!amt || amt <= 0 || !manualMerchant.trim()) return;
    const now = new Date().toISOString();
    const selectedAcct = db.bankAccounts.find((a) => a.id === manualAccountId);
    const derivedScope: 'personal' | 'professional' =
      manualUsage === 'petty_cash' || manualUsage === 'claimable' || isPettyCashOrProfessionalAccount(selectedAcct)
        ? 'professional'
        : 'personal';
    const reimbursementStatus: 'none' | 'pending' =
      manualType === 'debit' && manualUsage === 'claimable' ? 'pending' : 'none';

    const tx: Transaction = {
      id: createId('tx'),
      userId: db.users[0]?.id || 'usr_local_owner',
      accountId: manualAccountId || db.bankAccounts[0]?.id || '',
      type: manualType,
      amount: amt,
      date: manualDate,
      time: new Date().toTimeString().slice(0, 5),
      channel: manualChannel,
      merchant: manualMerchant.trim(),
      description: manualDesc.trim() || `${manualType === 'credit' ? 'Income' : 'Expense'} entry`,
      category: manualCategory,
      source: 'manual',
      isReconciled: true,
      isSalary: manualType === 'credit' && manualCategory === 'Other Expenses',
      accountScope: derivedScope,
      reimbursementStatus,
      createdAt: now,
      updatedAt: now,
    };
    onAddTransactions([tx]);
    setManualAmount('');
    setManualMerchant('');
    setManualDesc('');
    setManualUsage('personal');
    setActivePanel('ledger');
  };

  const getAccountLabel = (accountId: string) => {
    const acc = db.bankAccounts.find((a) => a.id === accountId);
    if (!acc) return 'Cash / Personal';
    return acc.accountLast4 === 'CASH' ? acc.nickname : `${acc.nickname} (••${acc.accountLast4})`;
  };

  return (
    <div className="space-y-6">
      {/* Segmented Workspace Mode Switch */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100">
            Transactions & Bank SMS Tracking
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            SMS alerts are provisional notifications until reconciled against your bank statement.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-800 rounded-xl self-start">
          <button
            type="button"
            onClick={() => setActivePanel('ledger')}
            className={`px-3.5 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              activePanel === 'ledger'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            Ledger ({filteredTransactions.length})
          </button>
          <button
            type="button"
            onClick={() => setActivePanel('sms')}
            className={`px-3.5 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 ${
              activePanel === 'sms'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            <MessageSquarePlus className="w-3.5 h-3.5" />
            Import SMS
            {pendingQueuedSms.length > 0 && (
              <span className="ml-0.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
                ({pendingQueuedSms.length})
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setActivePanel('manual')}
            className={`px-3.5 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 ${
              activePanel === 'manual'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            <Plus className="w-3.5 h-3.5" />
            Manual Entry
          </button>
        </div>
      </div>

      {/* PANEL: SMS IMPORT WORKFLOW */}
      {activePanel === 'sms' && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-4 border-b border-slate-100 dark:border-slate-800">
            <div>
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-emerald-600" />
                Messages App Auto-Sync & SMS Importer
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-2xl">
                Browsers sandbox private SMS databases directly, so SmartMoney gives you 3 automated ways to pull bank alerts from your Messages app while stripping OTPs, PINs, and CVVs automatically.
              </p>
            </div>
            <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 shrink-0 cursor-pointer">
              <input
                type="checkbox"
                checked={smsPermissionAck}
                onChange={(e) => setSmsPermissionAck(e.target.checked)}
                className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
              />
              Explicit SMS processing consent
            </label>
          </div>

          {/* 3-Path Messages Integration Cards */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-3.5">
            {/* Path 1: Android Messages Auto-Forward Queue */}
            <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 flex flex-col justify-between gap-3">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 inline-flex items-center gap-1.5">
                    <Smartphone className="w-3.5 h-3.5 text-emerald-600" />
                    Auto-Synced Inbox
                  </span>
                  <span className="text-[11px] font-mono tabular-nums font-semibold text-emerald-700 dark:text-emerald-400">
                    {pendingQueuedSms.length} pending
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1.5 leading-relaxed">
                  Automatically pull bank SMS forwarded in the background from your Android phone via Tasker, MacroDroid, or SMS Forwarder.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={!smsPermissionAck || syncBusy}
                  onClick={handleFetchSyncedQueue}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold disabled:opacity-40"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${syncBusy ? 'animate-spin' : ''}`} />
                  Fetch Synced SMS
                </button>
                <button
                  type="button"
                  onClick={() => setSyncSetupOpen((v) => !v)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-900"
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  {syncSetupOpen ? 'Hide Setup' : 'Setup Auto-Sync'}
                </button>
              </div>
            </div>

            {/* Path 2: Bulk Messages Backup Upload */}
            <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 flex flex-col justify-between gap-3">
              <div>
                <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 inline-flex items-center gap-1.5">
                  <FileUp className="w-3.5 h-3.5 text-sky-600" />
                  Messages Backup Import
                </span>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1.5 leading-relaxed">
                  Import full SMS history at once using an Android <strong>SMS Backup &amp; Restore</strong> XML export, or CSV, JSON, or TXT file.
                </p>
              </div>
              <div>
                <input
                  ref={backupFileRef}
                  type="file"
                  accept=".xml,.csv,.txt,.json,text/xml,application/xml,text/csv,application/json,text/plain"
                  onChange={handleMessagesBackupUpload}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={!smsPermissionAck}
                  onClick={() => backupFileRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold disabled:opacity-40"
                >
                  <FileUp className="w-3.5 h-3.5" />
                  Upload .XML / .CSV / .JSON
                </button>
              </div>
            </div>

            {/* Path 3: Direct Google Messages Share Target */}
            <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 flex flex-col justify-between gap-3">
              <div>
                <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 inline-flex items-center gap-1.5">
                  <Share2 className="w-3.5 h-3.5 text-violet-600" />
                  Share from Google Messages
                </span>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1.5 leading-relaxed">
                  Install SmartMoney from the top bar (&ldquo;Install App&rdquo;). In Google Messages, long-press any bank SMS and tap <strong>Share → SmartMoney</strong> to auto-parse it.
                </p>
              </div>
              <span className="text-[11px] font-medium text-slate-600 dark:text-slate-400">
                Web Share Target active on installed Android PWA
              </span>
            </div>
          </div>

          {/* Collapsible Android Auto-Sync Key & Webhook Config */}
          {syncSetupOpen && (
            <div className="p-4 rounded-xl border border-emerald-200 dark:border-emerald-900/70 bg-emerald-50/50 dark:bg-emerald-950/20 space-y-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="font-semibold text-slate-900 dark:text-slate-100">
                    Background SMS Auto-Forwarding Setup (Android → SmartMoney)
                  </div>
                  <div className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">
                    Status: {syncKeyConfigured ? 'Device Sync Key active (hashed on server)' : 'Not configured yet'}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={syncBusy}
                  onClick={handleGenerateSyncKey}
                  className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold"
                >
                  {syncKeyConfigured ? 'Rotate Sync Key' : 'Generate Sync Key'}
                </button>
              </div>

              {generatedSyncKey && (
                <div className="p-3 rounded-lg bg-white dark:bg-slate-900 border border-emerald-300 dark:border-emerald-800 flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                      New Android Sync Key (copy now — shown once):
                    </div>
                    <code className="text-[11px] font-mono text-slate-900 dark:text-slate-100 break-all">
                      {generatedSyncKey}
                    </code>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleCopyText('key', generatedSyncKey)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-medium"
                  >
                    <Copy className="w-3 h-3" />
                    {copiedField === 'key' ? 'Copied' : 'Copy Key'}
                  </button>
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-[11px]">
                <div className="p-3 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-slate-700 dark:text-slate-300">
                      POST Webhook URL
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        handleCopyText(
                          'url',
                          `${typeof window !== 'undefined' ? window.location.origin : ''}/api/sms/ingest`
                        )
                      }
                      className="text-emerald-700 dark:text-emerald-400 font-medium hover:underline"
                    >
                      {copiedField === 'url' ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                  <code className="block font-mono text-slate-800 dark:text-slate-200 break-all">
                    {typeof window !== 'undefined' ? `${window.location.origin}/api/sms/ingest` : '/api/sms/ingest'}
                  </code>
                  <div className="text-slate-500 dark:text-slate-400 pt-1">
                    Header: <code>x-smartmoney-sync-key: &lt;YOUR_SYNC_KEY&gt;</code>
                  </div>
                </div>

                <div className="p-3 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-slate-700 dark:text-slate-300">
                      Tasker / MacroDroid JSON Payload
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        handleCopyText(
                          'payload',
                          '{"sender":"%SMSRF","body":"%SMSRB"}'
                        )
                      }
                      className="text-emerald-700 dark:text-emerald-400 font-medium hover:underline"
                    >
                      {copiedField === 'payload' ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                  <code className="block font-mono text-slate-800 dark:text-slate-200 break-all">
                    {'{"sender":"%SMSRF","body":"%SMSRB"}'}
                  </code>
                  <div className="text-slate-500 dark:text-slate-400 pt-1">
                    Trigger on SMS Received matching <code>*Rs*|*INR*|*credited*|*debited*</code>
                  </div>
                </div>
              </div>
            </div>
          )}

          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
              <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                Or Paste Bank / UPI / Credit Card SMS Messages Directly
              </label>
              <button
                type="button"
                onClick={() => setSmsText(SAMPLE_SMS_BATCH)}
                className="text-xs font-medium text-emerald-700 dark:text-emerald-400 hover:underline"
              >
                Load Sample Indian Bank SMS
              </button>
            </div>
            <textarea
              rows={4}
              value={smsText}
              onChange={(e) => setSmsText(e.target.value)}
              placeholder="e.g. HDFC Bank: Rs.1,250.00 debited from A/c XX4821 on 16-12-2026 via UPI to VPA swiggy@axisbank Ref 435190..."
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-3 text-xs font-mono text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>

          {smsNotice && (
            <div className="text-xs text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 rounded-xl p-3">
              {smsNotice}
            </div>
          )}

          {smsError && (
            <div className="text-xs text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 rounded-xl p-3">
              {smsError}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={!smsPermissionAck}
              onClick={handleParseSmsLocal}
              className="px-4 py-2.5 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold disabled:opacity-40 transition-colors"
            >
              Parse SMS Locally
            </button>
            <button
              type="button"
              disabled={!smsPermissionAck || aiParsing}
              onClick={handleParseSmsWithAI}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold disabled:opacity-40 transition-colors"
            >
              <Sparkles className="w-3.5 h-3.5" />
              {aiParsing ? 'Parsing with Gemini AI...' : 'Smart Parse with Gemini AI'}
            </button>
            <button
              type="button"
              onClick={onWipeSmsImports}
              className="ml-auto inline-flex items-center gap-1.5 text-xs font-medium text-rose-600 dark:text-rose-400 hover:underline"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Delete All Imported SMS Data
            </button>
          </div>

          {smsCandidates.length > 0 && (
            <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Valid New SMS Transactions ({validSmsCandidates.length})
                  </h4>
                  {skippedSmsCandidates.length > 0 && (
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                      Filtered out {skippedSmsCandidates.filter((c) => c.skipCategory === 'reminder_or_due').length} reminder(s) ·{' '}
                      {skippedSmsCandidates.filter((c) => c.isDuplicate).length} duplicate(s) ·{' '}
                      {skippedSmsCandidates.filter((c) => c.skipCategory === 'sensitive' || c.skipCategory === 'failed_or_non_tx').length} non-tx/blocked
                    </p>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  {skippedSmsCandidates.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setShowSkippedDetails((v) => !v)}
                      className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      {showSkippedDetails ? (
                        <ChevronUp className="w-3.5 h-3.5" />
                      ) : (
                        <ChevronDown className="w-3.5 h-3.5" />
                      )}
                      {showSkippedDetails ? 'Hide Skipped' : `Review Skipped (${skippedSmsCandidates.length})`}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleImportCandidates}
                    disabled={validSmsCandidates.length === 0 && !smsCandidates.some((c) => Boolean(c.queuedId))}
                    className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold disabled:opacity-40"
                  >
                    {validSmsCandidates.length > 0
                      ? `Confirm & Save ${validSmsCandidates.length} Valid Item${validSmsCandidates.length === 1 ? '' : 's'}`
                      : 'Clear Checked Queue'}
                  </button>
                </div>
              </div>

              {validSmsCandidates.length === 0 && (
                <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-300">
                  No new completed transactions to import — all scanned messages were reminders, non-transactions, or already saved duplicates.
                </div>
              )}

              <div className="space-y-2.5">
                {validSmsCandidates.map((cand) => (
                  <div
                    key={cand.id}
                    className="p-3.5 rounded-xl border text-xs bg-slate-50 dark:bg-slate-800/50 border-slate-200 dark:border-slate-700"
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-center">
                      <div className="sm:col-span-4">
                        <input
                          type="text"
                          value={cand.merchant}
                          onChange={(e) => {
                            const val = e.target.value;
                            setSmsCandidates((prev) =>
                              prev.map((item) =>
                                item.id === cand.id ? { ...item, merchant: val } : item
                              )
                            );
                          }}
                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-semibold text-slate-900 dark:text-slate-100"
                        />
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                          {formatDateDDMMYYYY(cand.date)} · {cand.channel} · {cand.bankLabel}
                          {cand.referenceId && ` · Ref ${cand.referenceId}`}
                        </div>
                      </div>
                      <div className="sm:col-span-4">
                        <select
                          value={cand.category}
                          onChange={(e) => {
                            const val = e.target.value;
                            setSmsCandidates((prev) =>
                              prev.map((item) =>
                                item.id === cand.id ? { ...item, category: val } : item
                              )
                            );
                          }}
                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200"
                        >
                          {db.expenseCategories.map((cat) => (
                            <option key={cat.id} value={cat.name}>
                              {cat.name}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="sm:col-span-2 font-mono tabular-nums font-bold text-right text-sm">
                        <span
                          className={
                            cand.type === 'credit'
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-slate-900 dark:text-slate-100'
                          }
                        >
                          {cand.type === 'credit' ? '+' : '-'}
                          {formatINR(cand.amount, false, masked)}
                        </span>
                      </div>
                      <div className="sm:col-span-2 text-right">
                        <button
                          type="button"
                          onClick={() =>
                            setSmsCandidates((prev) => prev.filter((item) => item.id !== cand.id))
                          }
                          className="text-slate-500 hover:text-rose-600"
                        >
                          Remove
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              {showSkippedDetails && skippedSmsCandidates.length > 0 && (
                <div className="pt-2 space-y-2">
                  <div className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                    Excluded Reminders, Duplicates &amp; Non-Transaction Alerts ({skippedSmsCandidates.length})
                  </div>
                  {skippedSmsCandidates.map((cand) => (
                    <div
                      key={cand.id}
                      className={`p-3 rounded-xl border text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
                        cand.isDuplicate
                          ? 'bg-amber-50/70 dark:bg-amber-950/30 border-amber-200 dark:border-amber-900'
                          : 'bg-rose-50/60 dark:bg-rose-950/20 border-rose-200 dark:border-rose-900/70'
                      }`}
                    >
                      <div className="min-w-0">
                        <div
                          className={`font-semibold ${
                            cand.isDuplicate
                              ? 'text-amber-800 dark:text-amber-300'
                              : 'text-rose-700 dark:text-rose-400'
                          }`}
                        >
                          {cand.rejectionReason}
                        </div>
                        <div className="text-[11px] text-slate-600 dark:text-slate-400 truncate mt-0.5">
                          {cand.rawMasked}
                        </div>
                      </div>
                      {cand.amount > 0 && (
                        <span className="font-mono tabular-nums font-semibold text-slate-700 dark:text-slate-300 shrink-0">
                          {formatINR(cand.amount, false, masked)}
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {/* PANEL: MANUAL ENTRY */}
      {activePanel === 'manual' && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6">
          <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100 mb-4">
            Add Manual Income or Expense
          </h3>
          <form onSubmit={handleManualSubmit} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Entry Type
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setManualType('debit')}
                  className={`py-2 rounded-xl text-xs font-semibold border ${
                    manualType === 'debit'
                      ? 'bg-slate-900 text-white border-slate-900 dark:bg-slate-100 dark:text-slate-900'
                      : 'border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-400'
                  }`}
                >
                  Expense (Debit)
                </button>
                <button
                  type="button"
                  onClick={() => setManualType('credit')}
                  className={`py-2 rounded-xl text-xs font-semibold border ${
                    manualType === 'credit'
                      ? 'bg-emerald-600 text-white border-emerald-600'
                      : 'border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-400'
                  }`}
                >
                  Income (Credit)
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Amount (₹)
              </label>
              <input
                type="number"
                required
                min={1}
                step="any"
                value={manualAmount}
                onChange={(e) => setManualAmount(e.target.value)}
                placeholder="e.g. 2500"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono tabular-nums text-slate-900 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Merchant / Source
              </label>
              <input
                type="text"
                required
                value={manualMerchant}
                onChange={(e) => setManualMerchant(e.target.value)}
                placeholder="e.g. DMart / Salary"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Category
              </label>
              <select
                value={manualCategory}
                onChange={(e) => setManualCategory(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
              >
                {db.expenseCategories.map((c) => (
                  <option key={c.id} value={c.name}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Account &amp; Payment Channel
              </label>
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={manualAccountId}
                  onChange={(e) => {
                    const id = e.target.value;
                    setManualAccountId(id);
                    const picked = db.bankAccounts.find((a) => a.id === id);
                    if (picked?.accountType === 'petty_cash') {
                      setManualUsage('petty_cash');
                    }
                  }}
                  className="px-2.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
                >
                  {db.bankAccounts.length === 0 ? (
                    <option value="">Personal Cash / Unassigned</option>
                  ) : (
                    db.bankAccounts.map((acc) => (
                      <option key={acc.id} value={acc.id}>
                        {acc.nickname} (
                        {acc.accountType === 'petty_cash' ? 'Cash' : acc.accountType.replace('_', ' ')} ·{' '}
                        {formatINR(acc.balance, false, masked)})
                      </option>
                    ))
                  )}
                </select>
                <select
                  value={manualChannel}
                  onChange={(e) => setManualChannel(e.target.value as TransactionChannel)}
                  className="px-2.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
                >
                  {CHANNELS.map((ch) => (
                    <option key={ch} value={ch}>
                      {ch}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Usage &amp; Reimbursement Tag
              </label>
              <select
                value={manualUsage}
                onChange={(e) =>
                  setManualUsage(e.target.value as 'personal' | 'petty_cash' | 'claimable')
                }
                disabled={manualType === 'credit'}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100 disabled:opacity-50"
              >
                <option value="personal">Personal Account Expense</option>
                <option value="claimable">Paid from Personal Account → Claim Reimbursement</option>
                <option value="petty_cash">Petty Cash Float / Office Expense</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Date &amp; Notes
              </label>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="date"
                  value={manualDate}
                  onChange={(e) => setManualDate(e.target.value)}
                  className="px-2.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
                />
                <input
                  type="text"
                  value={manualDesc}
                  onChange={(e) => setManualDesc(e.target.value)}
                  placeholder="Optional note / voucher"
                  className="px-2.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>

            <div className="sm:col-span-2 lg:col-span-3 flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setActivePanel('ledger')}
                className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
              >
                Save Transaction
              </button>
            </div>
          </form>
        </section>
      )}

      {/* Smart Recurring & Anomaly Detection Summary */}
      {recurring.length > 0 && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <Repeat className="w-4 h-4 text-sky-600" />
              Detected Recurring Payments & Subscriptions
            </h3>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              Auto-identified from transaction patterns
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {recurring.slice(0, 4).map((item) => (
              <div
                key={item.merchant}
                className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800"
              >
                <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                  {item.merchant}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  {item.category} · {item.isSubscriptionCandidate ? 'Subscription' : 'Recurring'}
                </div>
                <div className="mt-1.5 text-sm font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                  {formatINR(item.averageAmount, false, masked)}/mo
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* LEDGER TABLE & FILTERS */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 mb-4">
          <div className="relative flex-1 max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search merchant, category, UPI..."
              className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setFilterMonthOnly(!filterMonthOnly)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium border ${
                filterMonthOnly
                  ? 'bg-slate-900 text-white border-slate-900 dark:bg-slate-100 dark:text-slate-900'
                  : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400'
              }`}
            >
              {filterMonthOnly ? 'Selected Month' : 'All Months'}
            </button>

            <select
              value={filterType}
              onChange={(e) => setFilterType(e.target.value as 'all' | 'debit' | 'credit')}
              className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-700 dark:text-slate-300"
            >
              <option value="all">All Types</option>
              <option value="debit">Debits Only</option>
              <option value="credit">Credits Only</option>
            </select>

            <select
              value={filterScope}
              onChange={(e) =>
                setFilterScope(
                  e.target.value as 'all' | 'personal' | 'professional' | 'pending_claim'
                )
              }
              className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-700 dark:text-slate-300"
            >
              <option value="all">All Accounts</option>
              <option value="personal">Personal Account</option>
              <option value="professional">Petty Cash &amp; Work</option>
              <option value="pending_claim">Pending Reimbursement</option>
            </select>

            <button
              type="button"
              onClick={() =>
                setFilterReconciled(filterReconciled === 'all' ? 'unreconciled' : 'all')
              }
              className={`px-3 py-1.5 rounded-lg text-xs font-medium border ${
                filterReconciled === 'unreconciled'
                  ? 'bg-amber-600 text-white border-amber-600'
                  : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400'
              }`}
            >
              {filterReconciled === 'unreconciled' ? 'Showing Unreconciled' : 'Filter Unreconciled'}
            </button>

            <button
              type="button"
              onClick={() => setCleanupOpen((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border ${
                ledgerAuditIssues.length > 0
                  ? 'border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-400 bg-rose-50/70 dark:bg-rose-950/30'
                  : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400'
              }`}
            >
              <FilterX className="w-3.5 h-3.5" />
              Clean Duplicates/Reminders
              {ledgerAuditIssues.length > 0 && (
                <span className="font-mono tabular-nums font-bold">
                  ({ledgerAuditIssues.length})
                </span>
              )}
            </button>
          </div>
        </div>

        {cleanupOpen && (
          <div className="mb-5 p-4 rounded-xl border border-amber-200 dark:border-amber-900 bg-amber-50/60 dark:bg-amber-950/20 space-y-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="font-semibold text-slate-900 dark:text-slate-100">
                  Saved Ledger Audit: Duplicates &amp; Payment Reminders ({ledgerAuditIssues.length})
                </h4>
                <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">
                  Reconciled and earliest transactions are preserved; only redundant copies or SMS reminders are flagged below.
                </p>
              </div>
              {ledgerAuditIssues.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    const ids = ledgerAuditIssues.map((i) => i.transactionId);
                    if (onBulkDeleteTransactions) {
                      onBulkDeleteTransactions(ids);
                    } else {
                      ids.forEach((id) => onDeleteTransaction(id));
                    }
                    setCleanupOpen(false);
                  }}
                  className="px-3.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-semibold"
                >
                  Remove All Flagged ({ledgerAuditIssues.length})
                </button>
              )}
            </div>

            {ledgerAuditIssues.length === 0 ? (
              <div className="text-emerald-700 dark:text-emerald-400 font-medium">
                No duplicate transactions or payment reminders detected in your saved ledger.
              </div>
            ) : (
              <div className="divide-y divide-amber-200/70 dark:divide-amber-900/60 max-h-64 overflow-y-auto">
                {ledgerAuditIssues.map((issue) => (
                  <div
                    key={issue.transactionId}
                    className="py-2.5 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {issue.transaction.merchant} ·{' '}
                        <span className="font-mono tabular-nums">
                          {formatINR(issue.transaction.amount, false, masked)}
                        </span>
                      </div>
                      <div className="text-[11px] text-amber-800 dark:text-amber-300 mt-0.5">
                        {issue.issueType === 'reminder' ? 'Payment Reminder' : 'Duplicate'} ·{' '}
                        {issue.reason}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onDeleteTransaction(issue.transactionId)}
                      className="px-2.5 py-1 rounded-lg border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 shrink-0"
                    >
                      Delete
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {filteredTransactions.length === 0 ? (
          <div className="py-12 text-center">
            <p className="text-sm text-slate-500 dark:text-slate-400">
              No transactions match your current filter.
            </p>
            <button
              type="button"
              onClick={() => setActivePanel('manual')}
              className="mt-3 px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold"
            >
              Add First Transaction
            </button>
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {filteredTransactions.map((tx) => {
              const isEditing = editingId === tx.id;
              const isUnusual = unusualIds.has(tx.id);
              return (
                <div
                  key={tx.id}
                  className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/30 px-2 rounded-xl transition-colors"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {tx.merchant}
                      </span>
                      {tx.isSalary && (
                        <span className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                          · Salary Income
                        </span>
                      )}
                      {isUnusual && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-700 dark:text-amber-400">
                          <AlertTriangle className="w-3 h-3" /> High Spend Flag
                        </span>
                      )}
                    </div>

                    {isEditing ? (
                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        <select
                          value={editCategory}
                          onChange={(e) => setEditCategory(e.target.value)}
                          className="px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                        >
                          {db.expenseCategories.map((c) => (
                            <option key={c.id} value={c.name}>
                              {c.name}
                            </option>
                          ))}
                        </select>
                        {db.bankAccounts.length > 0 && (
                          <select
                            value={editAccountId}
                            onChange={(e) => setEditAccountId(e.target.value)}
                            className="px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                          >
                            <option value="">Default Account</option>
                            {db.bankAccounts.map((a) => (
                              <option key={a.id} value={a.id}>
                                {a.nickname}
                              </option>
                            ))}
                          </select>
                        )}
                        <select
                          value={editScope}
                          onChange={(e) =>
                            setEditScope(e.target.value as 'personal' | 'professional')
                          }
                          className="px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                        >
                          <option value="personal">Personal</option>
                          <option value="professional">Petty Cash / Work</option>
                        </select>
                        {tx.type === 'debit' && (
                          <select
                            value={editReimburseStatus}
                            onChange={(e) =>
                              setEditReimburseStatus(
                                e.target.value as 'none' | 'pending' | 'reimbursed'
                              )
                            }
                            className="px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                          >
                            <option value="none">No Claim</option>
                            <option value="pending">Pending Reimbursement</option>
                            <option value="reimbursed">Reimbursed</option>
                          </select>
                        )}
                        <input
                          type="text"
                          value={editDesc}
                          onChange={(e) => setEditDesc(e.target.value)}
                          className="px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs flex-1 min-w-[140px]"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            onUpdateTransaction({
                              ...tx,
                              accountId: editAccountId,
                              category: editCategory,
                              description: editDesc,
                              accountScope: editScope,
                              reimbursementStatus: editReimburseStatus,
                              reimbursedDate:
                                editReimburseStatus === 'reimbursed'
                                  ? tx.reimbursedDate || getTodayISO()
                                  : undefined,
                              updatedAt: new Date().toISOString(),
                            });
                            setEditingId(null);
                          }}
                          className="px-3 py-1 rounded-lg bg-emerald-600 text-white text-xs font-medium"
                        >
                          Save
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                          className="px-2 py-1 text-xs text-slate-500"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400">
                        <span>{formatDateDDMMYYYY(tx.date)}</span>
                        <span aria-hidden="true">·</span>
                        <span>{tx.category}</span>
                        <span aria-hidden="true">·</span>
                        <span>{tx.channel}</span>
                        <span aria-hidden="true">·</span>
                        <span>{getAccountLabel(tx.accountId)}</span>
                        {getTransactionAccountScope(tx, db.bankAccounts) === 'professional' && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-sky-700 dark:text-sky-400 font-medium">
                              Work / Petty Cash
                            </span>
                          </>
                        )}
                        {tx.reimbursementStatus === 'pending' && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-amber-700 dark:text-amber-400 font-medium">
                              Pending Reimbursement
                            </span>
                          </>
                        )}
                        {tx.reimbursementStatus === 'reimbursed' && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-emerald-700 dark:text-emerald-400 font-medium">
                              Reimbursed
                            </span>
                          </>
                        )}
                        <span aria-hidden="true">·</span>
                        <span
                          className={
                            tx.isReconciled
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-amber-600 dark:text-amber-400 font-medium'
                          }
                        >
                          {tx.isReconciled ? 'Reconciled' : 'SMS Provisional'}
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="flex items-center justify-between sm:justify-end gap-4 shrink-0">
                    <div
                      className={`text-sm font-bold font-mono tabular-nums ${
                        tx.type === 'credit'
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-slate-900 dark:text-slate-100'
                      }`}
                    >
                      {tx.type === 'credit' ? '+' : '-'}
                      {formatINR(tx.amount, false, masked)}
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateTransaction({
                            ...tx,
                            isReconciled: !tx.isReconciled,
                            updatedAt: new Date().toISOString(),
                          })
                        }
                        title={tx.isReconciled ? 'Mark provisional' : 'Mark reconciled'}
                        className={`p-1.5 rounded-lg border transition-colors ${
                          tx.isReconciled
                            ? 'border-emerald-200 dark:border-emerald-900 text-emerald-700 dark:text-emerald-400 bg-emerald-50/50 dark:bg-emerald-950/30'
                            : 'border-amber-300 dark:border-amber-800 text-amber-700 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/40'
                        }`}
                      >
                        {tx.isReconciled ? (
                          <CheckCircle2 className="w-3.5 h-3.5" />
                        ) : (
                          <Check className="w-3.5 h-3.5" />
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setEditingId(tx.id);
                          setEditCategory(tx.category);
                          setEditDesc(tx.description);
                          setEditAccountId(tx.accountId);
                          setEditScope(getTransactionAccountScope(tx, db.bankAccounts));
                          setEditReimburseStatus(tx.reimbursementStatus || 'none');
                        }}
                        className="px-2 py-1 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        Edit
                      </button>

                      <button
                        type="button"
                        onClick={() => onDeleteTransaction(tx.id)}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600"
                        title="Delete transaction"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
