import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Ban,
  BookOpen,
  Check,
  Coins,
  Download,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Scissors,
  Shield,
  Shuffle,
  Sparkles,
  Trash2,
  Undo2,
  Wallet,
  X,
} from 'lucide-react';
import {
  CATEGORY_META,
  DEFAULT_WHEEL_SLICES,
  DIFFICULTY_META,
  findSmartCutCombo,
  inferCategory,
  inferDifficulty,
  inferRewardXp,
  inferRules,
} from '../data/gameCatalog';
import type {
  BankAccount,
  SavingsChallengeDeposit,
  SavingsChallengeRecord,
} from '../types/finance';
import { formatDateDDMMYYYY, formatINR } from '../utils/formatters';

interface SavingsGamePlayerProps {
  challenge: SavingsChallengeRecord;
  bankAccounts: BankAccount[];
  todayISO: string;
  currentMonthKey: string;
  masked: boolean;
  deductEnabled: boolean;
  deductAccountId: string;
  onChangeDeductEnabled: (val: boolean) => void;
  onChangeDeductAccountId: (id: string) => void;
  onBack: () => void;
  onDeposit: (
    challengeId: string,
    opts: {
      slotsCut: number[];
      amount: number;
      surplusDelta?: number;
      source: SavingsChallengeDeposit['source'];
      note?: string;
      date?: string;
    }
  ) => void;
  onUndoDeposit: (challengeId: string, depositId: string) => void;
  onToggleSlot: (challenge: SavingsChallengeRecord, slot: number) => void;
  onToggleNoSpendDay: (challenge: SavingsChallengeRecord, dayNum: number) => void;
  onPauseToggle: (challengeId: string) => void;
  onUseGraceDay: (challengeId: string) => void;
  onRenew: (challengeId: string) => void;
  onCancel: (challengeId: string) => void;
  onReset: (challengeId: string) => void;
  onDelete: (challengeId: string) => void;
  onExportCsv: (challenge: SavingsChallengeRecord) => void;
}

const WHEEL_COLORS = [
  '#4f46e5',
  '#10b981',
  '#f59e0b',
  '#ec4899',
  '#0ea5e9',
  '#8b5cf6',
  '#ff6b6b',
  '#14b8a6',
];

function getDayOfYear(date: Date = new Date()): number {
  const start = new Date(date.getFullYear(), 0, 0);
  return Math.max(1, Math.min(366, Math.floor((date.getTime() - start.getTime()) / 86_400_000)));
}

function getDaysInMonth(monthKey: string): number {
  const [y, m] = monthKey.split('-').map(Number);
  if (!y || !m) return 30;
  return new Date(y, m, 0).getDate();
}

function formatMonthTitle(monthKey: string): string {
  const [y, m] = monthKey.split('-').map(Number);
  if (!y || !m) return monthKey;
  return new Date(y, m - 1, 1).toLocaleDateString('en-IN', {
    month: 'long',
    year: 'numeric',
  });
}

function getMondayOffset(monthKey: string): number {
  const [y, m] = monthKey.split('-').map(Number);
  if (!y || !m) return 0;
  return (new Date(y, m - 1, 1).getDay() + 6) % 7;
}

function getSlotLabelPrefix(type: SavingsChallengeRecord['type']): string {
  if (type === 'weekly_52') return 'Wk';
  if (type === 'envelope_100') return 'Env';
  return 'Day';
}

function formatAccountOption(acc: BankAccount, masked: boolean): string {
  const kind = acc.accountType === 'petty_cash' ? 'Cash' : acc.accountType.replace('_', ' ');
  return `${acc.nickname} (${kind} · ${formatINR(acc.balance, false, masked)})`;
}

export function SavingsGamePlayer({
  challenge,
  bankAccounts,
  todayISO,
  currentMonthKey,
  masked,
  deductEnabled,
  deductAccountId,
  onChangeDeductEnabled,
  onChangeDeductAccountId,
  onBack,
  onDeposit,
  onUndoDeposit,
  onToggleSlot,
  onToggleNoSpendDay,
  onPauseToggle,
  onUseGraceDay,
  onRenew,
  onCancel,
  onReset,
  onDelete,
  onExportCsv,
}: SavingsGamePlayerProps) {
  const [showRules, setShowRules] = useState(false);
  const [confirmAction, setConfirmAction] = useState<'reset' | 'cancel' | 'delete' | null>(null);
  const [smartAmount, setSmartAmount] = useState('');
  const [smartNote, setSmartNote] = useState('');
  const [useSurplus, setUseSurplus] = useState(true);
  const [gridFilter, setGridFilter] = useState<'all' | 'remaining' | 'completed'>('all');
  const [jumpQuery, setJumpQuery] = useState('');

  // Round-Up quick calculator
  const [expenseAmt, setExpenseAmt] = useState('');
  const [roundUnit, setRoundUnit] = useState<10 | 50 | 100>(10);

  // Random envelope draw
  const [drawnEnvelope, setDrawnEnvelope] = useState<number | null>(null);
  const [isShuffling, setIsShuffling] = useState(false);
  const shuffleTimerRef = useRef<number | null>(null);

  // Spin wheel
  const [wheelRotation, setWheelRotation] = useState(0);
  const [isSpinning, setIsSpinning] = useState(false);
  const [landedAmount, setLandedAmount] = useState<number | null>(null);
  const wheelTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (shuffleTimerRef.current) window.clearTimeout(shuffleTimerRef.current);
      if (wheelTimerRef.current) window.clearTimeout(wheelTimerRef.current);
    };
  }, []);

  const category = inferCategory(challenge);
  const difficulty = inferDifficulty(challenge);
  const rewardXp = inferRewardXp(challenge);
  const rules = inferRules(challenge);
  const completedSet = useMemo(() => new Set(challenge.completedSlots), [challenge.completedSlots]);
  const pct =
    challenge.targetAmount > 0
      ? Math.min(100, (challenge.savedAmount / challenge.targetAmount) * 100)
      : 0;
  const pendingAmt = Math.max(0, challenge.targetAmount - challenge.savedAmount);
  const graceAllowed = challenge.graceDaysAllowed ?? 2;
  const graceUsed = challenge.graceDaysUsed ?? 0;
  const isPausedOrCancelled =
    challenge.status === 'paused' || challenge.status === 'cancelled';

  const hasSlotGrid =
    challenge.type === 'challenge_365' ||
    challenge.type === 'weekly_52' ||
    challenge.type === 'envelope_100' ||
    (challenge.type === 'custom' && challenge.totalSlots > 0);

  const availableSlots = useMemo(() => {
    if (!hasSlotGrid) return [];
    const list: number[] = [];
    for (let i = 1; i <= challenge.totalSlots; i += 1) {
      if (!completedSet.has(i)) list.push(i);
    }
    return list;
  }, [hasSlotGrid, challenge.totalSlots, completedSet]);

  const parsedSmartAmount = Math.max(0, Math.floor(Number(smartAmount) || 0));
  const effectiveSmartBudget =
    parsedSmartAmount + (useSurplus ? Math.floor(challenge.surplusBalance || 0) : 0);

  const smartMatch = useMemo(() => {
    if (!hasSlotGrid || effectiveSmartBudget <= 0) return null;
    if (challenge.type === 'custom') {
      const step = Math.max(1, challenge.unitStep);
      const count = Math.min(availableSlots.length, Math.floor(effectiveSmartBudget / step));
      const slots = availableSlots.slice(0, count);
      const coveredAmount = count * step;
      return {
        slots,
        coveredAmount,
        leftoverAmount: Math.max(0, effectiveSmartBudget - coveredAmount),
        mode: count > 0 ? ('greedy' as const) : ('none' as const),
      };
    }
    return findSmartCutCombo(availableSlots, challenge.unitStep, effectiveSmartBudget);
  }, [hasSlotGrid, challenge.type, availableSlots, challenge.unitStep, effectiveSmartBudget]);

  const visibleSlots = useMemo(() => {
    if (!hasSlotGrid) return [];
    const q = jumpQuery.trim();
    const list: number[] = [];
    for (let i = 1; i <= challenge.totalSlots; i += 1) {
      if (gridFilter === 'remaining' && completedSet.has(i)) continue;
      if (gridFilter === 'completed' && !completedSet.has(i)) continue;
      if (q && !String(i).includes(q)) continue;
      list.push(i);
    }
    return list;
  }, [hasSlotGrid, challenge.totalSlots, completedSet, gridFilter, jumpQuery]);

  const todaySlot =
    challenge.type === 'challenge_365' ? Math.min(challenge.totalSlots, getDayOfYear()) : null;

  const extraDaysShaved = challenge.deposits.reduce(
    (sum, d) => sum + Math.max(0, d.slotsCut.length - 1),
    0
  );

  const statusText =
    challenge.status === 'completed'
      ? 'Completed'
      : challenge.status === 'grace'
      ? 'Grace Day'
      : challenge.status === 'paused'
      ? 'Paused'
      : challenge.status === 'cancelled'
      ? 'Cancelled'
      : 'Active';

  const statusClass =
    challenge.status === 'completed'
      ? 'text-emerald-700 dark:text-emerald-400'
      : challenge.status === 'grace'
      ? 'text-amber-700 dark:text-amber-400'
      : challenge.status === 'cancelled'
      ? 'text-rose-700 dark:text-rose-400'
      : challenge.status === 'paused'
      ? 'text-slate-600 dark:text-slate-400'
      : 'text-indigo-700 dark:text-indigo-400';

  const handleApplySmartCut = (e: React.FormEvent) => {
    e.preventDefault();
    if (parsedSmartAmount <= 0 || isPausedOrCancelled || !smartMatch) return;
    const surplusUsed = useSurplus ? Math.floor(challenge.surplusBalance || 0) : 0;
    const surplusDelta = smartMatch.leftoverAmount - surplusUsed;
    onDeposit(challenge.id, {
      slotsCut: smartMatch.slots,
      amount: parsedSmartAmount,
      surplusDelta,
      source: 'smart_cut',
      note:
        smartNote.trim() ||
        (smartMatch.slots.length > 0
          ? `Smart cut: ${smartMatch.slots.map((s) => `${getSlotLabelPrefix(challenge.type)} ${s}`).join(' + ')}`
          : 'Added to carryover balance'),
    });
    setSmartAmount('');
    setSmartNote('');
  };

  const handleDrawEnvelope = () => {
    if (availableSlots.length === 0 || isShuffling || isPausedOrCancelled) return;
    setIsShuffling(true);
    let ticks = 0;
    const run = () => {
      setDrawnEnvelope(availableSlots[Math.floor(Math.random() * availableSlots.length)]);
      ticks += 1;
      if (ticks < 10) {
        shuffleTimerRef.current = window.setTimeout(run, 65 + ticks * 12);
      } else {
        setIsShuffling(false);
      }
    };
    run();
  };

  const handleConfirmDrawnEnvelope = () => {
    if (drawnEnvelope == null || isPausedOrCancelled) return;
    onDeposit(challenge.id, {
      slotsCut: [drawnEnvelope],
      amount: drawnEnvelope * challenge.unitStep,
      source: 'random_draw',
      note: `Random draw: Envelope #${drawnEnvelope}`,
    });
    setDrawnEnvelope(null);
  };

  const handleSpinWheel = () => {
    if (isSpinning || isPausedOrCancelled) return;
    const slices =
      challenge.wheelSlices && challenge.wheelSlices.length >= 2
        ? challenge.wheelSlices
        : DEFAULT_WHEEL_SLICES;
    const idx = Math.floor(Math.random() * slices.length);
    const sliceAngle = 360 / slices.length;
    const desiredMod = (360 - (idx + 0.5) * sliceAngle + 360) % 360;
    const currentMod = ((wheelRotation % 360) + 360) % 360;
    const delta = (desiredMod - currentMod + 360) % 360;
    setLandedAmount(null);
    setIsSpinning(true);
    setWheelRotation(wheelRotation + (5 + Math.floor(Math.random() * 2)) * 360 + delta);
    wheelTimerRef.current = window.setTimeout(() => {
      setIsSpinning(false);
      setLandedAmount(slices[idx]);
    }, 3200);
  };

  const handleSaveSpin = () => {
    if (!landedAmount || isPausedOrCancelled) return;
    onDeposit(challenge.id, {
      slotsCut: [],
      amount: landedAmount,
      source: 'spin_wheel',
      note: `Daily spin win: ₹${landedAmount}`,
    });
    setLandedAmount(null);
  };

  const parsedExpense = Math.max(0, Number(expenseAmt) || 0);
  const roundedUpDiff =
    parsedExpense > 0
      ? parsedExpense % roundUnit === 0
        ? roundUnit
        : roundUnit - (parsedExpense % roundUnit)
      : 0;

  const handleSaveRoundUp = (e: React.FormEvent) => {
    e.preventDefault();
    if (roundedUpDiff <= 0 || isPausedOrCancelled) return;
    onDeposit(challenge.id, {
      slotsCut: [],
      amount: Math.round(roundedUpDiff * 100) / 100,
      source: 'round_up',
      note: `Rounded ₹${parsedExpense} up to nearest ₹${roundUnit}`,
    });
    setExpenseAmt('');
  };

  return (
    <div className="nd-card p-5 sm:p-6 space-y-6">
      {/* Header Row */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1 min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline inline-flex items-center gap-1 mb-1"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back to Games
          </button>
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span className={`font-semibold ${statusClass}`}>{statusText}</span>
            <span aria-hidden="true">·</span>
            <span>{CATEGORY_META[category].label}</span>
            <span aria-hidden="true">·</span>
            <span className={DIFFICULTY_META[difficulty].colorClass}>
              {DIFFICULTY_META[difficulty].label}
            </span>
            <span aria-hidden="true">·</span>
            <span>{rewardXp.toLocaleString('en-IN')} XP reward</span>
            {extraDaysShaved > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span>{extraDaysShaved} extra cut ahead</span>
              </>
            )}
          </div>
          <h3 className="text-xl font-bold text-slate-900 dark:text-slate-100">{challenge.title}</h3>
          {challenge.description && (
            <p className="text-xs text-slate-600 dark:text-slate-400 max-w-2xl">
              {challenge.description}
            </p>
          )}
        </div>

        {/* Lifecycle Controls */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setShowRules((v) => !v)}
            className="px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <BookOpen className="w-3.5 h-3.5" />
            Rules
          </button>

          {challenge.status !== 'completed' && challenge.status !== 'cancelled' && (
            <>
              <button
                type="button"
                onClick={() => onPauseToggle(challenge.id)}
                className="px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                {challenge.status === 'paused' ? (
                  <>
                    <Play className="w-3.5 h-3.5" />
                    Resume
                  </>
                ) : (
                  <>
                    <Pause className="w-3.5 h-3.5" />
                    Pause
                  </>
                )}
              </button>
              <button
                type="button"
                disabled={graceUsed >= graceAllowed || challenge.status === 'paused'}
                onClick={() => onUseGraceDay(challenge.id)}
                className="px-3 py-1.5 rounded-lg text-xs font-medium border border-amber-300 dark:border-amber-800/70 text-amber-700 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/30 disabled:opacity-45 inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <Shield className="w-3.5 h-3.5" />
                Grace ({graceAllowed - graceUsed} left)
              </button>
            </>
          )}

          {(challenge.status === 'completed' || challenge.status === 'cancelled') && (
            <button
              type="button"
              onClick={() => onRenew(challenge.id)}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 text-white inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Renew Game
            </button>
          )}

          <button
            type="button"
            onClick={() => onExportCsv(challenge)}
            className="px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            CSV
          </button>

          {confirmAction ? (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  if (confirmAction === 'reset') onReset(challenge.id);
                  if (confirmAction === 'cancel') onCancel(challenge.id);
                  if (confirmAction === 'delete') onDelete(challenge.id);
                  setConfirmAction(null);
                }}
                className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-rose-600 text-white whitespace-nowrap"
              >
                Confirm {confirmAction}
              </button>
              <button
                type="button"
                onClick={() => setConfirmAction(null)}
                className="px-2.5 py-1.5 rounded-lg text-xs border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300"
              >
                No
              </button>
            </div>
          ) : (
            <>
              <button
                type="button"
                onClick={() => setConfirmAction('reset')}
                className="px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-1 whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset
              </button>
              {challenge.status !== 'completed' && challenge.status !== 'cancelled' && (
                <button
                  type="button"
                  onClick={() => setConfirmAction('cancel')}
                  className="px-3 py-1.5 rounded-lg text-xs font-medium border border-rose-200 dark:border-rose-900/60 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 inline-flex items-center gap-1 whitespace-nowrap"
                >
                  <Ban className="w-3.5 h-3.5" />
                  Cancel
                </button>
              )}
              <button
                type="button"
                onClick={() => setConfirmAction('delete')}
                aria-label="Delete game"
                className="p-1.5 rounded-lg border border-rose-200 dark:border-rose-900/60 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </>
          )}
        </div>
      </div>

      {/* Expandable Game Rules */}
      {showRules && (
        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/50 space-y-2">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-bold text-slate-900 dark:text-slate-100">Game Rules</h4>
            <button
              type="button"
              onClick={() => setShowRules(false)}
              className="text-slate-400 hover:text-slate-700"
              aria-label="Close rules"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <ul className="list-disc pl-5 text-xs text-slate-600 dark:text-slate-300 space-y-1">
            {rules.map((r, i) => (
              <li key={i}>{r}</li>
            ))}
          </ul>
        </div>
      )}

      {/* Progress Bar */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
              {formatINR(challenge.savedAmount, false, masked)}
            </span>
            <span className="text-sm font-mono tabular-nums text-slate-500 dark:text-slate-400">
              / {formatINR(challenge.targetAmount, false, masked)}
            </span>
          </div>
          <div className="text-xs font-mono tabular-nums text-slate-600 dark:text-slate-400">
            {pct.toFixed(1)}% · Pending {formatINR(pendingAmt, false, masked)}
            {challenge.totalSlots > 0
              ? ` · ${challenge.completedSlots.length}/${challenge.totalSlots} slots`
              : ''}
            {challenge.surplusBalance > 0
              ? ` · Carryover ${formatINR(challenge.surplusBalance, false, masked)}`
              : ''}
          </div>
        </div>
        <div className="h-3 rounded-full bg-slate-200/80 dark:bg-slate-800 overflow-hidden">
          <div
            className="h-full rounded-full bg-indigo-600 dark:bg-indigo-500 transition-all duration-300"
            style={{ width: `${pct}%` }}
          />
        </div>
      </div>

      {/* Paused / Cancelled Banner */}
      {isPausedOrCancelled && (
        <div className="px-4 py-3 rounded-xl border border-amber-500/30 bg-amber-500/10 text-xs text-amber-800 dark:text-amber-200 flex flex-wrap items-center justify-between gap-2">
          <span>
            This game is currently <strong>{challenge.status}</strong>.{' '}
            {challenge.status === 'paused'
              ? 'Resume to log new saves and earn XP.'
              : 'Renew to start a fresh run anytime.'}
          </span>
          {challenge.status === 'paused' ? (
            <button
              type="button"
              onClick={() => onPauseToggle(challenge.id)}
              className="px-3 py-1 rounded-lg bg-amber-600 text-white font-semibold"
            >
              Resume Game
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onRenew(challenge.id)}
              className="px-3 py-1 rounded-lg bg-indigo-600 text-white font-semibold"
            >
              Start Renewed Run
            </button>
          )}
        </div>
      )}

      {/* Optional Account Deduction Toggle */}
      {bankAccounts.length > 0 && (
        <div className="flex flex-wrap items-center gap-3 py-3 border-y border-slate-200/80 dark:border-slate-800">
          <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer whitespace-nowrap">
            <input
              type="checkbox"
              checked={deductEnabled}
              onChange={(e) => onChangeDeductEnabled(e.target.checked)}
              className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
            />
            <Wallet className="w-3.5 h-3.5 text-slate-500" />
            Deduct saved amount from bank / cash account
          </label>
          {deductEnabled && (
            <select
              value={deductAccountId}
              onChange={(e) => onChangeDeductAccountId(e.target.value)}
              className="px-3 py-1.5 rounded-lg text-xs border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200"
            >
              {bankAccounts.map((acc) => (
                <option key={acc.id} value={acc.id}>
                  {formatAccountOption(acc, masked)}
                </option>
              ))}
            </select>
          )}
        </div>
      )}

      {/* Smart Cut Input for Slot-Based Games */}
      {hasSlotGrid && (
        <form
          onSubmit={handleApplySmartCut}
          className="space-y-3 p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/40"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <Scissors className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
              Smart Cut — deposit more to cut extra {getSlotLabelPrefix(challenge.type).toLowerCase()}s &amp; finish fast
            </div>
            {todaySlot && !completedSet.has(todaySlot) && !isPausedOrCancelled && (
              <button
                type="button"
                onClick={() => onToggleSlot(challenge, todaySlot)}
                className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline whitespace-nowrap"
              >
                Cut today (Day {todaySlot} · {formatINR(todaySlot * challenge.unitStep, false, masked)})
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
            <input
              type="number"
              min="1"
              step="1"
              disabled={isPausedOrCancelled}
              value={smartAmount}
              onChange={(e) => setSmartAmount(e.target.value)}
              placeholder="Amount saved (e.g. 165 or 500)"
              className="sm:col-span-4 px-3 py-2 rounded-lg text-sm font-mono tabular-nums border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            />
            <input
              type="text"
              disabled={isPausedOrCancelled}
              value={smartNote}
              onChange={(e) => setSmartNote(e.target.value)}
              placeholder="Optional note (bonus, cashback...)"
              className="sm:col-span-5 px-3 py-2 rounded-lg text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            />
            <button
              type="submit"
              disabled={parsedSmartAmount <= 0 || isPausedOrCancelled}
              className="sm:col-span-3 px-4 py-2 rounded-lg text-sm font-semibold bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white whitespace-nowrap"
            >
              Save &amp; Cut
            </button>
          </div>

          {challenge.surplusBalance > 0 && (
            <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400 cursor-pointer">
              <input
                type="checkbox"
                checked={useSurplus}
                onChange={(e) => setUseSurplus(e.target.checked)}
                className="rounded border-slate-300 text-indigo-600"
              />
              Include carryover ({formatINR(challenge.surplusBalance, false, masked)})
            </label>
          )}

          {smartMatch && parsedSmartAmount > 0 && (
            <div className="text-xs text-slate-700 dark:text-slate-300">
              {smartMatch.slots.length > 0 ? (
                <>
                  Will cut{' '}
                  <span className="font-mono font-semibold text-indigo-600 dark:text-indigo-400">
                    {smartMatch.slots
                      .map((s) => `${getSlotLabelPrefix(challenge.type)} ${s}`)
                      .join(' + ')}
                  </span>{' '}
                  ({formatINR(smartMatch.coveredAmount, false, masked)})
                  {smartMatch.leftoverAmount > 0
                    ? ` · ${formatINR(smartMatch.leftoverAmount, false, masked)} carryover`
                    : ' · Exact match'}
                </>
              ) : (
                <>Saved as carryover until it matches an open slot.</>
              )}
            </div>
          )}
        </form>
      )}

      {/* Envelope Random Draw */}
      {challenge.type === 'envelope_100' && (
        <div className="flex flex-wrap items-center justify-between gap-4 p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white/60 dark:bg-slate-900/50">
          <div>
            <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Random Envelope Draw
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {availableSlots.length} envelopes left to seal.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            {drawnEnvelope !== null && (
              <>
                <span className="font-mono tabular-nums text-sm font-bold text-indigo-600 dark:text-indigo-400">
                  Envelope #{drawnEnvelope} ·{' '}
                  {formatINR(drawnEnvelope * challenge.unitStep, false, masked)}
                </span>
                {!isShuffling && (
                  <button
                    type="button"
                    disabled={isPausedOrCancelled}
                    onClick={handleConfirmDrawnEnvelope}
                    className="px-3.5 py-2 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white whitespace-nowrap"
                  >
                    Seal &amp; Save
                  </button>
                )}
              </>
            )}
            <button
              type="button"
              onClick={handleDrawEnvelope}
              disabled={availableSlots.length === 0 || isShuffling || isPausedOrCancelled}
              className="px-4 py-2 rounded-lg text-xs font-semibold bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 disabled:opacity-50 inline-flex items-center gap-2 whitespace-nowrap"
            >
              <Shuffle className="w-3.5 h-3.5" />
              {isShuffling ? 'Shuffling...' : 'Draw Random'}
            </button>
          </div>
        </div>
      )}

      {/* Round-Up Mini-Game */}
      {challenge.type === 'round_up' && (
        <form
          onSubmit={handleSaveRoundUp}
          className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/40 space-y-4"
        >
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
            <Coins className="w-4 h-4 text-amber-500" />
            Log a Spare Change Round-Up
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
            <input
              type="number"
              min="1"
              step="1"
              disabled={isPausedOrCancelled}
              value={expenseAmt}
              onChange={(e) => setExpenseAmt(e.target.value)}
              placeholder="Expense amount (e.g. 237)"
              className="sm:col-span-5 px-3 py-2 rounded-lg text-sm font-mono tabular-nums border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            />
            <div className="sm:col-span-4 flex items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-slate-800">
              {([10, 50, 100] as const).map((unit) => (
                <button
                  key={unit}
                  type="button"
                  onClick={() => setRoundUnit(unit)}
                  className={`flex-1 py-1.5 rounded-md text-xs font-mono font-semibold ${
                    roundUnit === unit
                      ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 shadow-sm'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  ₹{unit}
                </button>
              ))}
            </div>
            <button
              type="submit"
              disabled={roundedUpDiff <= 0 || isPausedOrCancelled}
              className="sm:col-span-3 px-4 py-2 rounded-lg text-sm font-semibold bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white whitespace-nowrap"
            >
              Save {roundedUpDiff > 0 ? `₹${roundedUpDiff}` : 'Diff'}
            </button>
          </div>
          {parsedExpense > 0 && (
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Rounding <span className="font-mono font-semibold">₹{parsedExpense}</span> up to the nearest{' '}
              <span className="font-mono font-semibold">₹{roundUnit}</span> saves{' '}
              <span className="font-mono font-semibold text-emerald-600 dark:text-emerald-400">
                ₹{roundedUpDiff}
              </span>
              .
            </p>
          )}
        </form>
      )}

      {/* Daily Spin & Save Wheel */}
      {challenge.type === 'spin_save' && (() => {
        const slices =
          challenge.wheelSlices && challenge.wheelSlices.length >= 2
            ? challenge.wheelSlices
            : DEFAULT_WHEEL_SLICES;
        const angle = 360 / slices.length;
        const r = 118;
        const cx = 130;
        const cy = 130;
        return (
          <div className="flex flex-col lg:flex-row items-center gap-8 py-2">
            <div className="relative flex flex-col items-center shrink-0">
              <div
                aria-hidden="true"
                className="w-0 h-0 border-l-[10px] border-l-transparent border-r-[10px] border-r-transparent border-t-[18px] border-t-slate-900 dark:border-t-white -mb-2 z-10"
              />
              <div className="relative w-[260px] h-[260px] rounded-full shadow-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
                <svg
                  viewBox="0 0 260 260"
                  className="w-full h-full"
                  style={{
                    transform: `rotate(${wheelRotation}deg)`,
                    transition: isSpinning
                      ? 'transform 3200ms cubic-bezier(0.12, 0.85, 0.16, 1)'
                      : 'none',
                  }}
                >
                  {slices.map((val, i) => {
                    const s = ((i * angle - 90) * Math.PI) / 180;
                    const e = (((i + 1) * angle - 90) * Math.PI) / 180;
                    const x1 = cx + r * Math.cos(s);
                    const y1 = cy + r * Math.sin(s);
                    const x2 = cx + r * Math.cos(e);
                    const y2 = cy + r * Math.sin(e);
                    const mid = (((i + 0.5) * angle - 90) * Math.PI) / 180;
                    const tx = cx + r * 0.64 * Math.cos(mid);
                    const ty = cy + r * 0.64 * Math.sin(mid);
                    return (
                      <g key={`${i}-${val}`}>
                        <path
                          d={`M ${cx} ${cy} L ${x1} ${y1} A ${r} ${r} 0 ${angle > 180 ? 1 : 0} 1 ${x2} ${y2} Z`}
                          fill={WHEEL_COLORS[i % WHEEL_COLORS.length]}
                          stroke="rgba(255,255,255,0.45)"
                          strokeWidth="1.5"
                        />
                        <text
                          x={tx}
                          y={ty}
                          fill="#fff"
                          fontSize="13"
                          fontWeight="700"
                          textAnchor="middle"
                          dominantBaseline="middle"
                          transform={`rotate(${(i + 0.5) * angle}, ${tx}, ${ty})`}
                        >
                          ₹{val}
                        </text>
                      </g>
                    );
                  })}
                  <circle cx={cx} cy={cy} r="22" fill="#0f172a" stroke="#fff" strokeWidth="3" />
                  <text x={cx} y={cy} fill="#fff" fontSize="10" fontWeight="700" textAnchor="middle" dominantBaseline="middle">
                    SAVE
                  </text>
                </svg>
              </div>
            </div>
            <div className="flex-1 w-full space-y-4">
              <div>
                <h4 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                  Spin to pick today&apos;s savings
                </h4>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  Slices: {slices.map((v) => `₹${v}`).join(' · ')}
                </p>
              </div>
              {landedAmount !== null ? (
                <div className="p-4 rounded-xl border border-emerald-500/30 bg-emerald-500/10 flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <div className="text-xs text-emerald-700 dark:text-emerald-300">Landed on</div>
                    <div className="text-2xl font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-300">
                      {formatINR(landedAmount, false, masked)}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleSpinWheel}
                      className="px-4 py-2 rounded-lg text-sm font-medium border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200"
                    >
                      Spin Again
                    </button>
                    <button
                      type="button"
                      disabled={isPausedOrCancelled}
                      onClick={handleSaveSpin}
                      className="px-4 py-2 rounded-lg text-sm font-semibold bg-emerald-600 hover:bg-emerald-700 text-white inline-flex items-center gap-1.5"
                    >
                      <Check className="w-4 h-4" />
                      Save Now
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={handleSpinWheel}
                  disabled={isSpinning || isPausedOrCancelled}
                  className="px-5 py-2.5 rounded-lg text-sm font-semibold bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white inline-flex items-center gap-2"
                >
                  <Sparkles className="w-4 h-4" />
                  {isSpinning ? 'Spinning...' : 'Spin Wheel'}
                </button>
              )}
            </div>
          </div>
        );
      })()}

      {/* No-Spend Calendar */}
      {challenge.type === 'no_spend' && (() => {
        const mk = challenge.monthKey || currentMonthKey;
        const daysInMonth = getDaysInMonth(mk);
        const offset = getMondayOffset(mk);
        const skipSet = new Set(challenge.skippedSlots || []);
        const weekDays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
        return (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span className="font-semibold text-sm text-slate-900 dark:text-slate-100">
                {formatMonthTitle(mk)}
              </span>
              <span>
                Tap day: Win ({formatINR(challenge.unitStep, false, masked)}) · Needed Spend · Clear
              </span>
            </div>
            <div className="grid grid-cols-7 gap-1.5 text-center text-[11px] font-medium text-slate-500">
              {weekDays.map((w) => (
                <div key={w}>{w}</div>
              ))}
            </div>
            <div className="grid grid-cols-7 gap-1.5">
              {Array.from({ length: offset }).map((_, i) => (
                <div key={`e-${i}`} />
              ))}
              {Array.from({ length: daysInMonth }, (_, i) => {
                const dayNum = i + 1;
                const iso = `${mk}-${String(dayNum).padStart(2, '0')}`;
                const isDone = completedSet.has(dayNum);
                const isSkip = skipSet.has(dayNum);
                const isToday = iso === todayISO;
                return (
                  <button
                    key={dayNum}
                    type="button"
                    disabled={isPausedOrCancelled}
                    onClick={() => onToggleNoSpendDay(challenge, dayNum)}
                    className={`min-h-[54px] rounded-xl border p-2 flex flex-col items-start justify-between text-left transition-colors ${
                      isDone
                        ? 'bg-emerald-600 border-emerald-600 text-white'
                        : isSkip
                        ? 'bg-amber-500/15 border-amber-500/40 text-amber-800 dark:text-amber-300'
                        : isToday
                        ? 'border-indigo-500 bg-indigo-500/10 text-slate-900 dark:text-slate-100'
                        : 'border-slate-200 dark:border-slate-800 bg-white/70 dark:bg-slate-900/60 text-slate-800 dark:text-slate-200 hover:border-indigo-400'
                    }`}
                  >
                    <span className="text-xs font-mono font-semibold tabular-nums">{dayNum}</span>
                    <span className="text-[10px] font-medium leading-tight">
                      {isDone ? 'Saved' : isSkip ? 'Spent' : isToday ? 'Today' : ''}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        );
      })()}

      {/* Numbered Slot Grid */}
      {hasSlotGrid && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800/80">
              {(['all', 'remaining', 'completed'] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setGridFilter(f)}
                  className={`px-3 py-1 rounded-md text-xs font-medium capitalize ${
                    gridFilter === f
                      ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 shadow-sm'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {f}
                </button>
              ))}
            </div>
            <input
              type="text"
              value={jumpQuery}
              onChange={(e) => setJumpQuery(e.target.value)}
              placeholder={`Search ${getSlotLabelPrefix(challenge.type)} #...`}
              className="px-3 py-1.5 rounded-lg text-xs border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 w-40"
            />
          </div>
          <div
            className={`grid gap-1.5 ${
              challenge.totalSlots <= 31
                ? 'grid-cols-5 sm:grid-cols-8 lg:grid-cols-10'
                : challenge.totalSlots <= 60
                ? 'grid-cols-4 sm:grid-cols-8 lg:grid-cols-13'
                : challenge.totalSlots <= 110
                ? 'grid-cols-5 sm:grid-cols-10'
                : 'grid-cols-7 sm:grid-cols-12 md:grid-cols-15 lg:grid-cols-20'
            }`}
          >
            {visibleSlots.map((slot) => {
              const isDone = completedSet.has(slot);
              const isToday = todaySlot === slot;
              const amt =
                challenge.type === 'custom' ? challenge.unitStep : slot * challenge.unitStep;
              return (
                <button
                  key={slot}
                  type="button"
                  disabled={isPausedOrCancelled}
                  title={`${getSlotLabelPrefix(challenge.type)} ${slot}: ${formatINR(amt, false, masked)}`}
                  onClick={() => onToggleSlot(challenge, slot)}
                  className={`rounded-lg font-mono tabular-nums text-[11px] font-semibold border transition-colors flex flex-col items-center justify-center ${
                    challenge.totalSlots > 120 ? 'h-9 px-1' : 'h-12 px-1'
                  } ${
                    isDone
                      ? 'bg-emerald-600 border-emerald-600 text-white line-through decoration-white/70'
                      : isToday
                      ? 'border-indigo-500 bg-indigo-500/15 text-indigo-700 dark:text-indigo-300'
                      : 'bg-white/80 dark:bg-slate-900/60 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:border-indigo-400'
                  }`}
                >
                  <span>{slot}</span>
                  {challenge.totalSlots <= 120 && (
                    <span className={`text-[9px] font-normal ${isDone ? 'text-emerald-100' : 'text-slate-500'}`}>
                      ₹{amt}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Deposit History & Undo */}
      <div className="space-y-2 pt-3 border-t border-slate-200/80 dark:border-slate-800">
        <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          Activity Log ({challenge.deposits.length})
        </div>
        {challenge.deposits.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400">
            No saves recorded yet. Tap any slot above or use Smart Cut to begin earning XP.
          </p>
        ) : (
          <div className="divide-y divide-slate-200/70 dark:divide-slate-800/80 max-h-60 overflow-y-auto">
            {challenge.deposits.slice(0, 25).map((dep) => (
              <div key={dep.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="min-w-0">
                  <div className="font-medium text-slate-900 dark:text-slate-100">
                    {dep.note || `Savings deposit`}
                  </div>
                  <div className="text-slate-500 dark:text-slate-400 mt-0.5">
                    {formatDateDDMMYYYY(dep.date)} · {dep.source.replace('_', ' ')}
                    {dep.xpEarned ? ` · +${dep.xpEarned} XP` : ''}
                    {dep.accountId ? ' · Account deducted' : ''}
                  </div>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <span className="font-mono font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
                    +{formatINR(dep.amount, false, masked)}
                  </span>
                  <button
                    type="button"
                    onClick={() => onUndoDeposit(challenge.id, dep.id)}
                    className="text-slate-500 hover:text-rose-600 inline-flex items-center gap-1"
                  >
                    <Undo2 className="w-3.5 h-3.5" />
                    Undo
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
