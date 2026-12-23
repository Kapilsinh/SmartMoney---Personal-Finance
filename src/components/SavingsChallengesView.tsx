import { useEffect, useMemo, useState } from 'react';
import {
  Award,
  BarChart3,
  Calendar,
  Check,
  Coffee,
  Coins,
  Crown,
  Flame,
  Gamepad2,
  Home,
  Layers,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Shield,
  SlidersHorizontal,
  Sparkles,
  Target,
  TrendingUp,
  Trophy,
  User,
  Wand2,
  X,
  Zap,
} from 'lucide-react';
import { DonutChart } from './Charts';
import { SavingsGamePlayer } from './SavingsGamePlayer';
import { SavingsGameReport } from './SavingsGameReport';
import {
  CATEGORY_META,
  computeDepositXp,
  computeGamificationStats,
  computeMissions,
  buildSmartSuggestions,
  DEFAULT_WHEEL_SLICES,
  DIFFICULTY_META,
  GAME_LIBRARY,
  getMonthKey,
  inferCategory,
  inferDifficulty,
  inferRewardXp,
  LEVEL_TABLE,
  loadGameSettings,
  saveGameSettings,
  triangularSum,
  type GameIconKey,
  type GameSettings,
  type GameTemplate,
} from '../data/gameCatalog';
import type {
  SavingsChallengeCategory,
  SavingsChallengeDeposit,
  SavingsChallengeDifficulty,
  SavingsChallengeRecord,
  SavingsChallengeType,
  SmartMoneyDatabase,
  Transaction,
} from '../types/finance';
import { formatDateDDMMYYYY, formatINR, getTodayISO } from '../utils/formatters';

interface SavingsChallengesViewProps {
  db: SmartMoneyDatabase;
  masked: boolean;
  onUpdateDatabase: (updater: (prev: SmartMoneyDatabase) => SmartMoneyDatabase) => void;
}

type HubTab = 'home' | 'games' | 'rewards' | 'report' | 'profile';

function createId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

function renderGameIcon(iconKey: GameIconKey | string | undefined, className = 'w-5 h-5') {
  switch (iconKey) {
    case 'calendar':
      return <Calendar className={className} />;
    case 'flame':
      return <Flame className={className} />;
    case 'coins':
      return <Coins className={className} />;
    case 'sparkles':
      return <Sparkles className={className} />;
    case 'trending':
      return <TrendingUp className={className} />;
    case 'layers':
      return <Layers className={className} />;
    case 'target':
      return <Target className={className} />;
    case 'shield':
      return <Shield className={className} />;
    case 'coffee':
      return <Coffee className={className} />;
    case 'zap':
      return <Zap className={className} />;
    case 'crown':
      return <Crown className={className} />;
    case 'sliders':
      return <SlidersHorizontal className={className} />;
    default:
      return <Award className={className} />;
  }
}

function getDaysInMonth(monthKey: string): number {
  const [y, m] = monthKey.split('-').map(Number);
  if (!y || !m) return 30;
  return new Date(y, m, 0).getDate();
}

function getMondayOffset(monthKey: string): number {
  const [y, m] = monthKey.split('-').map(Number);
  if (!y || !m) return 0;
  return (new Date(y, m - 1, 1).getDay() + 6) % 7;
}

export function SavingsChallengesView({
  db,
  masked,
  onUpdateDatabase,
}: SavingsChallengesViewProps) {
  const todayISO = getTodayISO();
  const currentMonthKey = getMonthKey();
  const challenges = useMemo(() => db.savingsChallenges || [], [db.savingsChallenges]);
  const bankAccounts = useMemo(() => db.bankAccounts || [], [db.bankAccounts]);
  const userProfile = db.users[0];
  const userId = userProfile?.id || 'usr_local_owner';

  const [tab, setTab] = useState<HubTab>('home');
  const [activeGameId, setActiveGameId] = useState<string | null>(null);
  const [statusBanner, setStatusBanner] = useState('');

  // Settings
  const [settings, setSettings] = useState<GameSettings>(() => loadGameSettings());
  const updateSettings = (patch: Partial<GameSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      saveGameSettings(next);
      return next;
    });
  };

  // Optional bank/cash deduction state for active player
  const [deductEnabled, setDeductEnabled] = useState<boolean>(settings.defaultDeductEnabled);
  const [deductAccountId, setDeductAccountId] = useState<string>(
    settings.defaultAccountId || bankAccounts[0]?.id || ''
  );

  useEffect(() => {
    if (!deductAccountId && bankAccounts.length > 0) {
      setDeductAccountId(bankAccounts[0].id);
    }
  }, [bankAccounts, deductAccountId]);

  useEffect(() => {
    if (!statusBanner) return;
    const t = window.setTimeout(() => setStatusBanner(''), 4200);
    return () => window.clearTimeout(t);
  }, [statusBanner]);

  // Sub-filters
  const [missionPeriod, setMissionPeriod] = useState<'daily' | 'weekly' | 'monthly'>('daily');
  const [libraryCategory, setLibraryCategory] = useState<'all' | SavingsChallengeCategory>('all');
  const [libraryDifficulty, setLibraryDifficulty] = useState<'all' | SavingsChallengeDifficulty>('all');
  const [badgeFilter, setBadgeFilter] = useState<'all' | 'earned' | 'locked'>('all');
  const [profileMonth, setProfileMonth] = useState(currentMonthKey);

  // Modals: Custom Challenge & Smart Challenge Generator
  const [showCustomModal, setShowCustomModal] = useState(false);
  const [showGeneratorModal, setShowGeneratorModal] = useState(false);

  // Custom Challenge state
  const [custTitle, setCustTitle] = useState('');
  const [custDesc, setCustDesc] = useState('');
  const [custType, setCustType] = useState<SavingsChallengeType>('custom');
  const [custCategory, setCustCategory] = useState<SavingsChallengeCategory>('daily');
  const [custDifficulty, setCustDifficulty] = useState<SavingsChallengeDifficulty>(
    settings.defaultDifficulty
  );
  const [custSlots, setCustSlots] = useState(30);
  const [custStep, setCustStep] = useState(100);
  const [custTarget, setCustTarget] = useState(3000);
  const [custXp, setCustXp] = useState(400);
  const [custRules, setCustRules] = useState('Save once every day.\nUse a grace day only if needed.');
  const [custAutoRenew, setCustAutoRenew] = useState(settings.autoRenewMonthly);

  // Smart Challenge Generator state
  const [genGoalAmt, setGenGoalAmt] = useState(10000);
  const [genDays, setGenDays] = useState(30);
  const [genDifficulty, setGenDifficulty] = useState<SavingsChallengeDifficulty>('medium');
  const [genFocus, setGenFocus] = useState<SavingsChallengeCategory>('daily');

  // Computed gamification metrics
  const stats = useMemo(
    () => computeGamificationStats(challenges, settings, todayISO),
    [challenges, settings, todayISO]
  );
  const missions = useMemo(
    () => computeMissions(challenges, stats, settings, todayISO),
    [challenges, stats, settings, todayISO]
  );
  const suggestions = useMemo(
    () => buildSmartSuggestions(db, stats, settings, todayISO),
    [db, stats, settings, todayISO]
  );

  const activeGame = useMemo(
    () => challenges.find((c) => c.id === activeGameId) || null,
    [challenges, activeGameId]
  );

  const activeGamesList = useMemo(
    () => challenges.filter((c) => c.status === 'active' || c.status === 'grace' || c.status === 'paused'),
    [challenges]
  );

  const nextPlayableGame = useMemo(
    () => challenges.find((c) => c.status === 'active' || c.status === 'grace') || null,
    [challenges]
  );

  const nextMission = useMemo(
    () => missions.find((m) => !m.done) || missions[0],
    [missions]
  );

  // Filtered library templates
  const filteredTemplates = useMemo(
    () =>
      GAME_LIBRARY.filter((tpl) => {
        if (libraryCategory !== 'all' && tpl.category !== libraryCategory) return false;
        if (libraryDifficulty !== 'all' && tpl.difficulty !== libraryDifficulty) return false;
        return true;
      }),
    [libraryCategory, libraryDifficulty]
  );

  // Launch a game from a library template
  const handleStartTemplate = (tpl: GameTemplate) => {
    const now = new Date().toISOString();
    const record: SavingsChallengeRecord = {
      id: createId('chg'),
      userId,
      type: tpl.type,
      category: tpl.category,
      difficulty: tpl.difficulty,
      iconKey: tpl.iconKey,
      title: tpl.title,
      description: tpl.description,
      rules: tpl.rules,
      rewardXp: tpl.rewardXp,
      estimatedDays: tpl.estimatedDays,
      totalSlots: tpl.totalSlots,
      unitStep: tpl.unitStep,
      targetAmount: tpl.targetAmount,
      monthKey: tpl.type === 'no_spend' ? currentMonthKey : undefined,
      wheelSlices: tpl.wheelSlices ? [...tpl.wheelSlices] : undefined,
      completedSlots: [],
      skippedSlots: [],
      graceDates: [],
      graceDaysAllowed: settings.graceDaysDefault,
      graceDaysUsed: 0,
      surplusBalance: 0,
      defaultAccountId: settings.defaultAccountId || undefined,
      autoRenew: Boolean(tpl.autoRenewDefault ?? settings.autoRenewMonthly),
      startDate: todayISO,
      savedAmount: 0,
      deposits: [],
      status: 'active',
      createdAt: now,
      updatedAt: now,
    };

    onUpdateDatabase((prev) => ({
      ...prev,
      isDemoData: false,
      savingsChallenges: [record, ...(prev.savingsChallenges || [])],
    }));

    setActiveGameId(record.id);
    setTab('games');
    setStatusBanner(`Started "${record.title}" (+${tpl.rewardXp} XP on completion).`);
  };

  // Launch custom challenge
  const handleCreateCustom = (e: React.FormEvent) => {
    e.preventDefault();
    const title = custTitle.trim() || 'Custom Savings Challenge';
    const now = new Date().toISOString();
    const slots =
      custType === 'spin_save' || custType === 'round_up'
        ? 0
        : Math.max(1, Math.min(366, Math.trunc(custSlots) || 30));
    const step = Math.max(1, Math.round(custStep) || 1);
    const target =
      custType === 'challenge_365' || custType === 'weekly_52' || custType === 'envelope_100'
        ? triangularSum(slots) * step
        : custType === 'no_spend' || custType === 'custom'
        ? slots * step
        : Math.max(500, Math.round(custTarget) || 3000);

    const record: SavingsChallengeRecord = {
      id: createId('chg'),
      userId,
      type: custType,
      category: custCategory,
      difficulty: custDifficulty,
      iconKey: 'sliders',
      title,
      description: custDesc.trim() || `Save ${formatINR(target, false, masked)} on your own terms.`,
      rules: custRules
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean),
      rewardXp: Math.max(100, Math.round(custXp) || 300),
      estimatedDays: Math.max(7, slots || 30),
      totalSlots: slots,
      unitStep: step,
      targetAmount: target,
      monthKey: custType === 'no_spend' ? currentMonthKey : undefined,
      wheelSlices: custType === 'spin_save' ? [...DEFAULT_WHEEL_SLICES] : undefined,
      completedSlots: [],
      skippedSlots: [],
      graceDates: [],
      graceDaysAllowed: settings.graceDaysDefault,
      graceDaysUsed: 0,
      surplusBalance: 0,
      defaultAccountId: settings.defaultAccountId || undefined,
      autoRenew: custAutoRenew,
      startDate: todayISO,
      savedAmount: 0,
      deposits: [],
      status: 'active',
      createdAt: now,
      updatedAt: now,
    };

    onUpdateDatabase((prev) => ({
      ...prev,
      isDemoData: false,
      savingsChallenges: [record, ...(prev.savingsChallenges || [])],
    }));

    setShowCustomModal(false);
    setCustTitle('');
    setCustDesc('');
    setActiveGameId(record.id);
    setTab('games');
    setStatusBanner(`Created custom challenge "${title}".`);
  };

  // Smart Challenge Generator computation
  const generatedPlan = useMemo(() => {
    const goal = Math.max(500, Math.round(genGoalAmt) || 10000);
    const days = Math.max(7, Math.min(365, Math.round(genDays) || 30));
    const perDay = Math.ceil(goal / days);
    const slots = Math.min(days, genFocus === 'monthly' ? Math.min(30, days) : days);
    const step = Math.max(10, Math.ceil(goal / slots / 10) * 10);
    const actualTarget = slots * step;
    const diffMult = DIFFICULTY_META[genDifficulty].xpBonus;
    const rewardXp = Math.round((250 + actualTarget / 20) * diffMult);
    const type: SavingsChallengeType =
      genFocus === 'spending_control' ? 'no_spend' : days >= 200 ? 'challenge_365' : 'custom';

    return {
      title:
        genFocus === 'spending_control'
          ? `${days}-Day Control Sprint`
          : `Smart ₹${Math.round(actualTarget).toLocaleString('en-IN')} Plan`,
      type,
      category: genFocus,
      difficulty: genDifficulty,
      slots: type === 'challenge_365' ? Math.min(365, days) : slots,
      step: type === 'challenge_365' ? Math.max(1, Math.round(goal / triangularSum(Math.min(365, days)))) : step,
      targetAmount:
        type === 'challenge_365'
          ? triangularSum(Math.min(365, days)) *
            Math.max(1, Math.round(goal / triangularSum(Math.min(365, days))))
          : actualTarget,
      perDay,
      rewardXp,
      estimatedDays: days,
    };
  }, [genGoalAmt, genDays, genDifficulty, genFocus]);

  const handleLaunchGenerated = () => {
    const now = new Date().toISOString();
    const record: SavingsChallengeRecord = {
      id: createId('chg'),
      userId,
      type: generatedPlan.type,
      category: generatedPlan.category,
      difficulty: generatedPlan.difficulty,
      iconKey: generatedPlan.category === 'spending_control' ? 'shield' : 'target',
      title: generatedPlan.title,
      description: `Generated plan: save ~₹${generatedPlan.perDay}/day over ${generatedPlan.estimatedDays} days.`,
      rules: [
        `Aim for roughly ₹${generatedPlan.perDay} per day to hit your goal on schedule.`,
        'Use Smart Cut anytime you deposit extra to clear future slots early.',
        'Grace Days are available if an unexpected expense comes up.',
      ],
      rewardXp: generatedPlan.rewardXp,
      estimatedDays: generatedPlan.estimatedDays,
      totalSlots: generatedPlan.slots,
      unitStep: generatedPlan.step,
      targetAmount: generatedPlan.targetAmount,
      monthKey: generatedPlan.type === 'no_spend' ? currentMonthKey : undefined,
      completedSlots: [],
      skippedSlots: [],
      graceDates: [],
      graceDaysAllowed: settings.graceDaysDefault,
      graceDaysUsed: 0,
      surplusBalance: 0,
      autoRenew: settings.autoRenewMonthly,
      startDate: todayISO,
      savedAmount: 0,
      deposits: [],
      status: 'active',
      createdAt: now,
      updatedAt: now,
    };

    onUpdateDatabase((prev) => ({
      ...prev,
      isDemoData: false,
      savingsChallenges: [record, ...(prev.savingsChallenges || [])],
    }));

    setShowGeneratorModal(false);
    setActiveGameId(record.id);
    setTab('games');
    setStatusBanner(`Launched generated plan "${record.title}".`);
  };

  // Core Deposit handler (with XP + optional bank/cash deduction + auto-complete)
  const handleDeposit = (
    challengeId: string,
    opts: {
      slotsCut: number[];
      amount: number;
      surplusDelta?: number;
      source: SavingsChallengeDeposit['source'];
      note?: string;
      date?: string;
    }
  ) => {
    const amt = Math.round(opts.amount * 100) / 100;
    if (amt <= 0 && opts.slotsCut.length === 0) return;

    const now = new Date().toISOString();
    const txDate = opts.date || todayISO;
    const useAcct = deductEnabled && deductAccountId && amt > 0;
    const linkedTxId = useAcct ? createId('tx') : undefined;
    let earnedXpMsg = 0;

    onUpdateDatabase((prev) => {
      const target = (prev.savingsChallenges || []).find((c) => c.id === challengeId);
      if (!target) return prev;

      const diff = inferDifficulty(target);
      const xpEarned = computeDepositXp(
        amt,
        opts.slotsCut.length,
        diff,
        settings.xpMultiplier
      );
      earnedXpMsg = xpEarned;

      const nextCompleted = Array.from(
        new Set([...target.completedSlots, ...opts.slotsCut])
      ).sort((a, b) => a - b);
      const nextSkipped = (target.skippedSlots || []).filter(
        (d) => !opts.slotsCut.includes(d)
      );
      const nextSurplus = Math.max(
        0,
        Math.round((target.surplusBalance + (opts.surplusDelta || 0)) * 100) / 100
      );

      const deposit: SavingsChallengeDeposit = {
        id: createId('chgdep'),
        date: txDate,
        amount: amt,
        slotsCut: opts.slotsCut,
        note: opts.note?.trim() || undefined,
        accountId: useAcct ? deductAccountId : undefined,
        linkedTxId,
        xpEarned,
        source: opts.source,
        createdAt: now,
      };
      const nextSaved = Math.round((target.savedAmount + amt) * 100) / 100;
      const isComplete =
        target.type === 'spin_save' || target.type === 'round_up'
          ? nextSaved >= target.targetAmount && target.targetAmount > 0
          : target.totalSlots > 0 && nextCompleted.length >= target.totalSlots;

      const nextChallenges = (prev.savingsChallenges || []).map((c) =>
        c.id === challengeId
          ? {
              ...c,
              completedSlots: nextCompleted,
              skippedSlots: nextSkipped,
              surplusBalance: nextSurplus,
              savedAmount: nextSaved,
              deposits: [deposit, ...c.deposits],
              status: isComplete ? ('completed' as const) : ('active' as const),
              completedAt: isComplete ? c.completedAt || now : undefined,
              updatedAt: now,
            }
          : c
      );

      let nextAccounts = prev.bankAccounts;
      let nextTransactions = prev.transactions;
      if (useAcct && linkedTxId) {
        const acct = prev.bankAccounts.find((a) => a.id === deductAccountId);
        if (acct) {
          const isCard = acct.accountType === 'credit_card';
          const delta = isCard ? amt : -amt;
          nextAccounts = prev.bankAccounts.map((a) =>
            a.id === acct.id
              ? { ...a, balance: Math.round((a.balance + delta) * 100) / 100, updatedAt: now }
              : a
          );
          const newTx: Transaction = {
            id: linkedTxId,
            userId,
            accountId: acct.id,
            type: 'debit',
            amount: amt,
            date: txDate,
            time: now.slice(11, 16),
            channel: 'MANUAL',
            merchant: target.title,
            description: opts.note?.trim() || 'Savings challenge deposit',
            category: 'Investment / SIP',
            source: 'manual',
            isReconciled: true,
            accountScope: 'personal',
            createdAt: now,
            updatedAt: now,
          };
          nextTransactions = [newTx, ...prev.transactions];
        }
      }

      return {
        ...prev,
        isDemoData: false,
        savingsChallenges: nextChallenges,
        bankAccounts: nextAccounts,
        transactions: nextTransactions,
      };
    });

    setStatusBanner(
      `Saved ${formatINR(amt, false, masked)}${earnedXpMsg ? ` · +${earnedXpMsg} XP` : ''}`
    );
  };

  const handleUndoDeposit = (challengeId: string, depositId: string) => {
    const now = new Date().toISOString();
    onUpdateDatabase((prev) => {
      const target = (prev.savingsChallenges || []).find((c) => c.id === challengeId);
      if (!target) return prev;
      const dep = target.deposits.find((d) => d.id === depositId);
      if (!dep) return prev;

      const remainingDeposits = target.deposits.filter((d) => d.id !== depositId);
      const cutSet = new Set(dep.slotsCut);
      const remainingSlots = target.completedSlots.filter((s) => {
        if (!cutSet.has(s)) return true;
        return remainingDeposits.some((d) => d.slotsCut.includes(s));
      });
      const slotValue = dep.slotsCut.reduce(
        (sum, s) => sum + (target.type === 'custom' ? target.unitStep : s * target.unitStep),
        0
      );
      const surplusContribution =
        target.type === 'challenge_365' ||
        target.type === 'weekly_52' ||
        target.type === 'envelope_100'
          ? dep.amount - slotValue
          : 0;
      const nextSaved = Math.max(0, Math.round((target.savedAmount - dep.amount) * 100) / 100);
      const isComplete =
        target.type === 'spin_save' || target.type === 'round_up'
          ? nextSaved >= target.targetAmount && target.targetAmount > 0
          : target.totalSlots > 0 && remainingSlots.length >= target.totalSlots;

      let nextAccounts = prev.bankAccounts;
      let nextTransactions = prev.transactions;
      if (dep.linkedTxId) {
        const linkedTx = prev.transactions.find((t) => t.id === dep.linkedTxId);
        if (linkedTx) {
          nextTransactions = prev.transactions.filter((t) => t.id !== dep.linkedTxId);
          nextAccounts = prev.bankAccounts.map((a) => {
            if (a.id !== linkedTx.accountId) return a;
            const isCard = a.accountType === 'credit_card';
            const reverseDelta = isCard ? -linkedTx.amount : linkedTx.amount;
            return {
              ...a,
              balance: Math.round((a.balance + reverseDelta) * 100) / 100,
              updatedAt: now,
            };
          });
        }
      }

      return {
        ...prev,
        savingsChallenges: (prev.savingsChallenges || []).map((c) =>
          c.id === challengeId
            ? {
                ...c,
                completedSlots: remainingSlots,
                surplusBalance: Math.max(
                  0,
                  Math.round((c.surplusBalance - surplusContribution) * 100) / 100
                ),
                savedAmount: nextSaved,
                deposits: remainingDeposits,
                status: isComplete ? ('completed' as const) : ('active' as const),
                completedAt: isComplete ? c.completedAt : undefined,
                updatedAt: now,
              }
            : c
        ),
        bankAccounts: nextAccounts,
        transactions: nextTransactions,
      };
    });
    setStatusBanner('Undid deposit and restored balance/slot.');
  };

  const handleToggleSlot = (challenge: SavingsChallengeRecord, slot: number) => {
    if (challenge.completedSlots.includes(slot)) {
      const singleDep = challenge.deposits.find(
        (d) => d.slotsCut.length === 1 && d.slotsCut[0] === slot
      );
      if (singleDep) {
        handleUndoDeposit(challenge.id, singleDep.id);
        return;
      }
      const refund = challenge.type === 'custom' ? challenge.unitStep : slot * challenge.unitStep;
      const now = new Date().toISOString();
      onUpdateDatabase((prev) => ({
        ...prev,
        savingsChallenges: (prev.savingsChallenges || []).map((c) =>
          c.id === challenge.id
            ? {
                ...c,
                completedSlots: c.completedSlots.filter((s) => s !== slot),
                savedAmount: Math.max(0, Math.round((c.savedAmount - refund) * 100) / 100),
                status: 'active',
                completedAt: undefined,
                updatedAt: now,
              }
            : c
        ),
      }));
      setStatusBanner(`Reopened slot #${slot}.`);
      return;
    }

    const amt = challenge.type === 'custom' ? challenge.unitStep : slot * challenge.unitStep;
    handleDeposit(challenge.id, {
      slotsCut: [slot],
      amount: amt,
      source: 'manual',
      note: `${challenge.type === 'weekly_52' ? 'Week' : challenge.type === 'envelope_100' ? 'Envelope' : 'Day'} #${slot}`,
    });
  };

  const handleToggleNoSpendDay = (challenge: SavingsChallengeRecord, dayNum: number) => {
    const mk = challenge.monthKey || currentMonthKey;
    const iso = `${mk}-${String(dayNum).padStart(2, '0')}`;
    const isDone = challenge.completedSlots.includes(dayNum);
    const isSkip = (challenge.skippedSlots || []).includes(dayNum);
    const now = new Date().toISOString();

    if (!isDone && !isSkip) {
      handleDeposit(challenge.id, {
        slotsCut: [dayNum],
        amount: challenge.unitStep,
        source: 'calendar',
        date: iso,
        note: `No-spend win (${formatDateDDMMYYYY(iso)})`,
      });
    } else if (isDone) {
      const existingDep = challenge.deposits.find(
        (d) => d.slotsCut.length === 1 && d.slotsCut[0] === dayNum
      );
      if (existingDep) handleUndoDeposit(challenge.id, existingDep.id);
      onUpdateDatabase((prev) => ({
        ...prev,
        savingsChallenges: (prev.savingsChallenges || []).map((c) =>
          c.id === challenge.id
            ? {
                ...c,
                completedSlots: c.completedSlots.filter((d) => d !== dayNum),
                skippedSlots: Array.from(new Set([...(c.skippedSlots || []), dayNum])).sort(
                  (a, b) => a - b
                ),
                updatedAt: now,
              }
            : c
        ),
      }));
      setStatusBanner(`Marked Day ${dayNum} as Needed Spend.`);
    } else {
      onUpdateDatabase((prev) => ({
        ...prev,
        savingsChallenges: (prev.savingsChallenges || []).map((c) =>
          c.id === challenge.id
            ? {
                ...c,
                skippedSlots: (c.skippedSlots || []).filter((d) => d !== dayNum),
                updatedAt: now,
              }
            : c
        ),
      }));
    }
  };

  // Lifecycle handlers
  const handlePauseToggle = (id: string) => {
    const now = new Date().toISOString();
    onUpdateDatabase((prev) => ({
      ...prev,
      savingsChallenges: (prev.savingsChallenges || []).map((c) => {
        if (c.id !== id) return c;
        const pausing = c.status !== 'paused';
        return {
          ...c,
          status: pausing ? 'paused' : 'active',
          pausedAt: pausing ? now : undefined,
          updatedAt: now,
        };
      }),
    }));
    setStatusBanner('Updated game status.');
  };

  const handleUseGraceDay = (id: string) => {
    const now = new Date().toISOString();
    onUpdateDatabase((prev) => ({
      ...prev,
      savingsChallenges: (prev.savingsChallenges || []).map((c) => {
        if (c.id !== id) return c;
        const allowed = c.graceDaysAllowed ?? settings.graceDaysDefault;
        const used = c.graceDaysUsed ?? 0;
        if (used >= allowed) return c;
        const nextDates = Array.from(new Set([...(c.graceDates || []), todayISO]));
        return {
          ...c,
          graceDaysUsed: used + 1,
          graceDates: nextDates,
          status: 'grace',
          updatedAt: now,
        };
      }),
    }));
    setStatusBanner('Grace Day activated — your streak is protected for today!');
  };

  const handleRenew = (id: string) => {
    const source = challenges.find((c) => c.id === id);
    if (!source) return;
    const now = new Date().toISOString();
    const renewed: SavingsChallengeRecord = {
      ...source,
      id: createId('chg'),
      monthKey: source.type === 'no_spend' ? currentMonthKey : source.monthKey,
      completedSlots: [],
      skippedSlots: [],
      graceDates: [],
      graceDaysUsed: 0,
      surplusBalance: 0,
      savedAmount: 0,
      deposits: [],
      startDate: todayISO,
      status: 'active',
      pausedAt: undefined,
      cancelledAt: undefined,
      completedAt: undefined,
      createdAt: now,
      updatedAt: now,
    };
    onUpdateDatabase((prev) => ({
      ...prev,
      savingsChallenges: [renewed, ...(prev.savingsChallenges || [])],
    }));
    setActiveGameId(renewed.id);
    setTab('games');
    setStatusBanner(`Renewed "${source.title}" for a fresh run!`);
  };

  const handleCancel = (id: string) => {
    const now = new Date().toISOString();
    onUpdateDatabase((prev) => ({
      ...prev,
      savingsChallenges: (prev.savingsChallenges || []).map((c) =>
        c.id === id ? { ...c, status: 'cancelled', cancelledAt: now, updatedAt: now } : c
      ),
    }));
    setStatusBanner('Challenge cancelled and saved to Game History.');
  };

  const handleReset = (id: string) => {
    const now = new Date().toISOString();
    onUpdateDatabase((prev) => ({
      ...prev,
      savingsChallenges: (prev.savingsChallenges || []).map((c) =>
        c.id === id
          ? {
              ...c,
              completedSlots: [],
              skippedSlots: [],
              graceDates: [],
              graceDaysUsed: 0,
              surplusBalance: 0,
              savedAmount: 0,
              deposits: [],
              status: 'active',
              pausedAt: undefined,
              cancelledAt: undefined,
              completedAt: undefined,
              updatedAt: now,
            }
          : c
      ),
    }));
    setStatusBanner('Challenge reset to Day 1.');
  };

  const handleDelete = (id: string) => {
    onUpdateDatabase((prev) => ({
      ...prev,
      savingsChallenges: (prev.savingsChallenges || []).filter((c) => c.id !== id),
    }));
    if (activeGameId === id) setActiveGameId(null);
    setStatusBanner('Challenge deleted.');
  };

  const handleExportCsv = (challenge: SavingsChallengeRecord) => {
    const header = ['Date', 'Amount (INR)', 'Slots Cut', 'XP Earned', 'Source', 'Note'];
    const rows = challenge.deposits.map((d) => [
      d.date,
      String(d.amount),
      d.slotsCut.join(' '),
      String(d.xpEarned || 0),
      d.source,
      `"${(d.note || '').replace(/"/g, '""')}"`,
    ]);
    const csv = [header.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${challenge.title.toLowerCase().replace(/[^a-z0-9]+/g, '_')}_${todayISO}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  // Profile Progress Calendar map (date -> { totalAmt, isGrace })
  const calendarMap = useMemo(() => {
    const map = new Map<string, { amount: number; isGrace: boolean }>();
    for (const c of challenges) {
      for (const d of c.deposits) {
        const cur = map.get(d.date) || { amount: 0, isGrace: false };
        map.set(d.date, { amount: cur.amount + (d.amount || 0), isGrace: cur.isGrace });
      }
      for (const gd of c.graceDates || []) {
        const cur = map.get(gd) || { amount: 0, isGrace: false };
        map.set(gd, { amount: cur.amount, isGrace: true });
      }
    }
    return map;
  }, [challenges]);

  const monthSlices = useMemo(
    () => [
      { label: 'Saved', value: Math.round(stats.thisMonthSaved), color: '#10b981' },
      { label: 'Pending', value: Math.round(stats.pendingForMonth), color: '#e2e8f0' },
    ],
    [stats.thisMonthSaved, stats.pendingForMonth]
  );

  const visibleMissions = useMemo(
    () => missions.filter((m) => m.period === missionPeriod),
    [missions, missionPeriod]
  );

  const visibleBadges = useMemo(
    () =>
      stats.badges.filter((b) => {
        if (badgeFilter === 'earned') return b.earned;
        if (badgeFilter === 'locked') return !b.earned;
        return true;
      }),
    [stats.badges, badgeFilter]
  );

  return (
    <div className="space-y-6">
      {/* Header + 5-tab Sub-Navigation */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-slate-900 dark:text-slate-100">
            Savings Games &amp; Challenges
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-0.5">
            Level {stats.levelInfo.level} · {stats.levelInfo.title} ·{' '}
            <span className="font-mono tabular-nums">
              {stats.totalXp.toLocaleString('en-IN')} XP
            </span>{' '}
            · {stats.currentStreak} day streak
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setShowGeneratorModal(true)}
            className="px-3.5 py-2 rounded-lg text-xs font-semibold border border-indigo-300 dark:border-indigo-700 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Wand2 className="w-3.5 h-3.5" />
            Smart Generator
          </button>
          <button
            type="button"
            onClick={() => setShowCustomModal(true)}
            className="px-3.5 py-2 rounded-lg text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 text-white inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            Custom Challenge
          </button>
        </div>
      </div>

      {/* Primary Hub Navigation: Home | Games | Rewards | Report | Profile */}
      <nav
        aria-label="Savings Games sections"
        className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800/80 overflow-x-auto"
      >
        {(
          [
            { id: 'home', label: 'Home', icon: Home },
            { id: 'games', label: 'Games', icon: Gamepad2 },
            { id: 'rewards', label: 'Rewards', icon: Trophy },
            { id: 'report', label: 'Report', icon: BarChart3 },
            { id: 'profile', label: 'Profile', icon: User },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setTab(item.id);
                if (item.id !== 'games') setActiveGameId(null);
              }}
              className={`flex-1 min-w-[90px] px-3 py-2 rounded-lg text-xs font-semibold transition-colors inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 ${
                active
                  ? 'bg-white dark:bg-slate-950 text-indigo-600 dark:text-indigo-400 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {item.label}
            </button>
          );
        })}
      </nav>

      {/* Inline Toast Notice */}
      {statusBanner && (
        <div
          role="status"
          className="px-4 py-2.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200 text-sm font-medium flex items-center justify-between gap-3"
        >
          <span>{statusBanner}</span>
          <button
            type="button"
            onClick={() => setStatusBanner('')}
            aria-label="Dismiss"
            className="text-emerald-700 dark:text-emerald-300"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* ================= TAB 1: HOME (GAMIFICATION DASHBOARD) ================= */}
      {tab === 'home' && (
        <div className="space-y-6">
          {/* 4-Column KPI Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="nd-card p-4 space-y-1.5">
              <div className="text-xs text-slate-500 dark:text-slate-400">Total XP Points</div>
              <div className="text-2xl font-bold font-mono tabular-nums text-indigo-600 dark:text-indigo-400">
                {stats.totalXp.toLocaleString('en-IN')}
              </div>
              <div className="space-y-1">
                <div className="h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-indigo-600 dark:bg-indigo-400"
                    style={{ width: `${stats.levelInfo.progressPct}%` }}
                  />
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  {stats.levelInfo.nextLevel
                    ? `${stats.levelInfo.xpToNext} XP to Lv ${stats.levelInfo.nextLevel}`
                    : 'Max level reached'}
                </div>
              </div>
            </div>

            <div className="nd-card p-4 space-y-1">
              <div className="text-xs text-slate-500 dark:text-slate-400">Savings Streak</div>
              <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                <Flame className="w-5 h-5 text-amber-500" />
                {stats.currentStreak}d
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                Best streak: {stats.bestStreak} days
              </div>
            </div>

            <div className="nd-card p-4 space-y-1">
              <div className="text-xs text-slate-500 dark:text-slate-400">Games Completed</div>
              <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                {stats.completedCount}
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                {stats.activeCount + stats.graceCount} active right now
              </div>
            </div>

            <div className="nd-card p-4 space-y-1">
              <div className="text-xs text-slate-500 dark:text-slate-400">Badges Earned</div>
              <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                <Trophy className="w-5 h-5 text-emerald-500" />
                {stats.earnedBadgesCount} / {stats.badges.length}
              </div>
              <button
                type="button"
                onClick={() => setTab('rewards')}
                className="text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline"
              >
                View collection →
              </button>
            </div>
          </div>

          {/* This Month's Savings Chart + Next Game & Next Mission */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
            <div className="lg:col-span-6 nd-card p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                    This Month&apos;s Savings
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Target {formatINR(settings.monthlyTarget, false, masked)} · Pending{' '}
                    {formatINR(stats.pendingForMonth, false, masked)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setTab('profile')}
                  className="text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline whitespace-nowrap"
                >
                  Edit target
                </button>
              </div>
              <DonutChart
                slices={monthSlices}
                centerLabel="Completed"
                centerValue={`${stats.monthProgressPct.toFixed(0)}%`}
                masked={masked}
              />
            </div>

            <div className="lg:col-span-6 flex flex-col gap-4">
              {/* Next Game Card */}
              <div className="nd-card p-5 flex-1 flex flex-col justify-between gap-4">
                <div className="space-y-1">
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    {nextPlayableGame ? 'Next Game to Play' : 'Start Your First Game'}
                  </div>
                  <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                    {nextPlayableGame ? nextPlayableGame.title : '365-Day Smart Cut'}
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    {nextPlayableGame
                      ? `${formatINR(nextPlayableGame.savedAmount, false, masked)} saved of ${formatINR(nextPlayableGame.targetAmount, false, masked)} · ${inferRewardXp(nextPlayableGame)} XP reward`
                      : 'Save ₹1 on day 1 up to ₹365 on day 365. Deposit extra anytime to cut bigger days and finish fast.'}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      if (nextPlayableGame) {
                        setActiveGameId(nextPlayableGame.id);
                        setTab('games');
                      } else {
                        handleStartTemplate(GAME_LIBRARY[0]);
                      }
                    }}
                    className="px-4 py-2 rounded-lg text-sm font-semibold bg-indigo-600 hover:bg-indigo-700 text-white inline-flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <Play className="w-3.5 h-3.5" />
                    {nextPlayableGame ? 'Play Game' : 'Start 365-Day Challenge'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveGameId(null);
                      setTab('games');
                    }}
                    className="px-4 py-2 rounded-lg text-sm font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
                  >
                    Browse Library
                  </button>
                </div>
              </div>

              {/* Next Mission Spotlight */}
              {nextMission && (
                <div className="nd-card p-5 space-y-2.5">
                  <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <span className="capitalize">Next {nextMission.period} Mission</span>
                    <span className="font-mono font-semibold text-indigo-600 dark:text-indigo-400">
                      +{nextMission.xpReward} XP
                    </span>
                  </div>
                  <div className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    {nextMission.title}
                  </div>
                  <div className="h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-emerald-500"
                      style={{
                        width: `${Math.min(100, (nextMission.progress / Math.max(1, nextMission.target)) * 100)}%`,
                      }}
                    />
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Daily / Weekly / Monthly Missions */}
          <div className="nd-card p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">Missions</h3>
              <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800/80">
                {(['daily', 'weekly', 'monthly'] as const).map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setMissionPeriod(p)}
                    className={`px-3 py-1 rounded-md text-xs font-medium capitalize ${
                      missionPeriod === p
                        ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 shadow-sm'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {p}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {visibleMissions.map((m) => {
                const pct = Math.min(100, Math.round((m.progress / Math.max(1, m.target)) * 100));
                return (
                  <div
                    key={m.id}
                    className={`p-4 rounded-xl border space-y-2.5 ${
                      m.done
                        ? 'border-emerald-500/40 bg-emerald-500/5'
                        : 'border-slate-200 dark:border-slate-800 bg-white/60 dark:bg-slate-900/40'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {m.title}
                      </div>
                      {m.done ? (
                        <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      ) : (
                        <span className="text-[11px] font-mono font-semibold text-indigo-600 dark:text-indigo-400 shrink-0">
                          +{m.xpReward} XP
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400">{m.description}</p>
                    <div className="space-y-1">
                      <div className="h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                        <div
                          className={`h-full rounded-full ${
                            m.done ? 'bg-emerald-500' : 'bg-indigo-600 dark:bg-indigo-400'
                          }`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 flex justify-between">
                        <span>
                          {m.progress.toLocaleString('en-IN')} / {m.target.toLocaleString('en-IN')}
                        </span>
                        <span>{m.done ? 'Completed' : `${pct}%`}</span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Smart Savings Suggestions */}
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                Smart Savings Suggestions
              </h3>
              <button
                type="button"
                onClick={() => setShowGeneratorModal(true)}
                className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline whitespace-nowrap"
              >
                Open Smart Generator →
              </button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {suggestions.map((sug) => (
                <div key={sug.id} className="nd-card p-5 flex flex-col justify-between gap-3">
                  <div className="space-y-1">
                    <div className="text-sm font-bold text-slate-900 dark:text-slate-100">
                      {sug.title}
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                      {sug.reason}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      if (sug.openGenerator) {
                        setShowGeneratorModal(true);
                      } else if (sug.templateId) {
                        const tpl = GAME_LIBRARY.find((t) => t.id === sug.templateId);
                        if (tpl) handleStartTemplate(tpl);
                      }
                    }}
                    className="self-start text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline"
                  >
                    {sug.actionLabel} →
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ================= TAB 2: GAMES (LIBRARY + PLAYER) ================= */}
      {tab === 'games' &&
        (activeGame ? (
          <SavingsGamePlayer
            challenge={activeGame}
            bankAccounts={bankAccounts}
            todayISO={todayISO}
            currentMonthKey={currentMonthKey}
            masked={masked}
            deductEnabled={deductEnabled}
            deductAccountId={deductAccountId}
            onChangeDeductEnabled={setDeductEnabled}
            onChangeDeductAccountId={setDeductAccountId}
            onBack={() => setActiveGameId(null)}
            onDeposit={handleDeposit}
            onUndoDeposit={handleUndoDeposit}
            onToggleSlot={handleToggleSlot}
            onToggleNoSpendDay={handleToggleNoSpendDay}
            onPauseToggle={handlePauseToggle}
            onUseGraceDay={handleUseGraceDay}
            onRenew={handleRenew}
            onCancel={handleCancel}
            onReset={handleReset}
            onDelete={handleDelete}
            onExportCsv={handleExportCsv}
          />
        ) : (
          <div className="space-y-6">
            {/* My Games Strip */}
            {activeGamesList.length > 0 && (
              <div className="space-y-3">
                <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  My Active Games ({activeGamesList.length})
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {activeGamesList.map((c) => {
                    const pct =
                      c.targetAmount > 0
                        ? Math.min(100, Math.round((c.savedAmount / c.targetAmount) * 100))
                        : 0;
                    const diff = inferDifficulty(c);
                    return (
                      <div key={c.id} className="nd-card p-5 flex flex-col justify-between gap-4">
                        <div className="space-y-2.5">
                          <div className="flex items-start justify-between gap-2">
                            <div className="p-2 rounded-xl bg-indigo-500/10 text-indigo-600 dark:text-indigo-400">
                              {renderGameIcon(c.iconKey, 'w-5 h-5')}
                            </div>
                            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                              {c.status === 'grace'
                                ? 'Grace Day'
                                : c.status === 'paused'
                                ? 'Paused'
                                : 'Active'}{' '}
                              · <span className={DIFFICULTY_META[diff].colorClass}>{DIFFICULTY_META[diff].label}</span>
                            </div>
                          </div>
                          <div>
                            <div className="text-base font-bold text-slate-900 dark:text-slate-100">
                              {c.title}
                            </div>
                            <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-mono tabular-nums">
                              {formatINR(c.savedAmount, false, masked)} /{' '}
                              {formatINR(c.targetAmount, false, masked)} ({pct}%)
                            </div>
                          </div>
                          <div className="h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                            <div
                              className={`h-full rounded-full ${
                                c.status === 'paused'
                                  ? 'bg-slate-400'
                                  : c.status === 'grace'
                                  ? 'bg-amber-500'
                                  : 'bg-indigo-600 dark:bg-indigo-500'
                              }`}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>

                        <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-200/70 dark:border-slate-800/70">
                          <button
                            type="button"
                            onClick={() => setActiveGameId(c.id)}
                            className="px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 text-white inline-flex items-center gap-1.5 whitespace-nowrap"
                          >
                            <Play className="w-3.5 h-3.5" />
                            Continue Game
                          </button>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => handlePauseToggle(c.id)}
                              title={c.status === 'paused' ? 'Resume' : 'Pause'}
                              className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                            >
                              {c.status === 'paused' ? (
                                <Play className="w-3.5 h-3.5" />
                              ) : (
                                <Pause className="w-3.5 h-3.5" />
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRenew(c.id)}
                              title="Renew game"
                              className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                            >
                              <RefreshCw className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Game Library Filter Toolbar */}
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800/80">
                  {(
                    [
                      { id: 'all', label: 'All Games' },
                      { id: 'daily', label: 'Daily Games' },
                      { id: 'monthly', label: 'Monthly Games' },
                      { id: 'spending_control', label: 'Spending Control' },
                      { id: 'advanced', label: 'Advanced Games' },
                    ] as const
                  ).map((cat) => (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setLibraryCategory(cat.id)}
                      className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap ${
                        libraryCategory === cat.id
                          ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 shadow-sm'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                      }`}
                    >
                      {cat.label}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800/80">
                  {(['all', 'easy', 'medium', 'hard'] as const).map((diff) => (
                    <button
                      key={diff}
                      type="button"
                      onClick={() => setLibraryDifficulty(diff)}
                      className={`px-2.5 py-1 rounded-md text-xs font-medium capitalize whitespace-nowrap ${
                        libraryDifficulty === diff
                          ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 shadow-sm'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      {diff}
                    </button>
                  ))}
                </div>
              </div>

              {/* Game Library Grid */}
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {filteredTemplates.map((tpl) => {
                  const existing = challenges.find(
                    (c) =>
                      c.title === tpl.title &&
                      (c.status === 'active' || c.status === 'grace' || c.status === 'paused')
                  );
                  return (
                    <div key={tpl.id} className="nd-card p-5 flex flex-col justify-between gap-4">
                      <div className="space-y-2.5">
                        <div className="flex items-start justify-between gap-2">
                          <div className="p-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-indigo-600 dark:text-indigo-400">
                            {renderGameIcon(tpl.iconKey, 'w-5 h-5')}
                          </div>
                          <div className="text-right text-[11px] text-slate-500 dark:text-slate-400">
                            <span className={`font-semibold ${DIFFICULTY_META[tpl.difficulty].colorClass}`}>
                              {DIFFICULTY_META[tpl.difficulty].label}
                            </span>
                            <span aria-hidden="true"> · </span>
                            <span>{tpl.estimatedDays}d</span>
                          </div>
                        </div>

                        <div>
                          <div className="text-base font-bold text-slate-900 dark:text-slate-100">
                            {tpl.title}
                          </div>
                          <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 leading-relaxed">
                            {tpl.description}
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 text-xs font-mono tabular-nums text-slate-700 dark:text-slate-300 border-t border-slate-200/70 dark:border-slate-800/70">
                          <span>Target: {formatINR(tpl.targetAmount, false, masked)}</span>
                          <span className="text-indigo-600 dark:text-indigo-400">
                            +{tpl.rewardXp.toLocaleString('en-IN')} XP
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        {existing ? (
                          <button
                            type="button"
                            onClick={() => setActiveGameId(existing.id)}
                            className="flex-1 px-4 py-2 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white whitespace-nowrap"
                          >
                            Continue Game
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleStartTemplate(tpl)}
                            className="flex-1 px-4 py-2 rounded-lg text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 text-white whitespace-nowrap"
                          >
                            Start Game
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        ))}

      {/* ================= TAB 3: REWARDS (ACHIEVEMENT COLLECTION) ================= */}
      {tab === 'rewards' && (
        <div className="space-y-6">
          {/* Level-Up Progress Card */}
          <div className="nd-card p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <div className="text-xs text-slate-500 dark:text-slate-400">Current Rank</div>
                <h3 className="text-2xl font-bold text-slate-900 dark:text-slate-100 mt-0.5">
                  Level {stats.levelInfo.level} · {stats.levelInfo.title}
                </h3>
              </div>
              <div className="text-right font-mono tabular-nums">
                <div className="text-2xl font-bold text-indigo-600 dark:text-indigo-400">
                  {stats.totalXp.toLocaleString('en-IN')} XP
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  {stats.levelInfo.nextLevel
                    ? `${stats.levelInfo.xpToNext.toLocaleString('en-IN')} XP to ${stats.levelInfo.nextTitle}`
                    : 'Top Rank Unlocked'}
                </div>
              </div>
            </div>
            <div className="h-3 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
              <div
                className="h-full rounded-full bg-indigo-600 dark:bg-indigo-500 transition-all duration-300"
                style={{ width: `${stats.levelInfo.progressPct}%` }}
              />
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 pt-2">
              {LEVEL_TABLE.map((lvl) => {
                const unlocked = stats.totalXp >= lvl.minXp;
                return (
                  <div
                    key={lvl.level}
                    className={`p-2.5 rounded-lg border text-xs ${
                      unlocked
                        ? 'border-indigo-500/40 bg-indigo-500/10 text-slate-900 dark:text-slate-100'
                        : 'border-slate-200 dark:border-slate-800 text-slate-400 opacity-65'
                    }`}
                  >
                    <div className="font-mono font-bold">Lv {lvl.level}</div>
                    <div className="truncate font-medium">{lvl.title}</div>
                    <div className="text-[10px] font-mono tabular-nums opacity-75">
                      {lvl.minXp.toLocaleString('en-IN')} XP
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Achievement Badges Collection */}
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  Achievement Badges ({stats.earnedBadgesCount} / {stats.badges.length})
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Unlock badges through streaks, smart cuts, savings milestones, and challenge finishes.
                </p>
              </div>
              <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800/80">
                {(['all', 'earned', 'locked'] as const).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setBadgeFilter(f)}
                    className={`px-3 py-1 rounded-md text-xs font-medium capitalize ${
                      badgeFilter === f
                        ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 shadow-sm'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {f}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {visibleBadges.map((b) => {
                const pct = Math.min(100, Math.round((b.progress / Math.max(1, b.target)) * 100));
                return (
                  <div
                    key={b.id}
                    className={`nd-card p-4 space-y-2.5 ${
                      b.earned ? 'border-emerald-500/40' : 'opacity-70'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div
                        className={`p-2 rounded-lg ${
                          b.earned
                            ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-400'
                        }`}
                      >
                        {b.earned ? <Trophy className="w-4 h-4" /> : <Award className="w-4 h-4" />}
                      </div>
                      <span className="text-[11px] font-mono font-semibold text-indigo-600 dark:text-indigo-400">
                        +{b.xpBonus} XP
                      </span>
                    </div>
                    <div>
                      <div className="text-sm font-bold text-slate-900 dark:text-slate-100">
                        {b.label}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                        {b.category} · {b.earned ? 'Unlocked' : `${pct}%`}
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
                        {b.description}
                      </p>
                    </div>
                    <div className="h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                      <div
                        className={`h-full rounded-full ${
                          b.earned ? 'bg-emerald-500' : 'bg-indigo-600 dark:bg-indigo-400'
                        }`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* ================= TAB 4: REPORT (SAVINGS ANALYTICS) ================= */}
      {tab === 'report' && (
        <SavingsGameReport
          challenges={challenges}
          stats={stats}
          settings={settings}
          todayISO={todayISO}
          masked={masked}
        />
      )}

      {/* ================= TAB 5: PROFILE (CALENDAR + HISTORY + SETTINGS) ================= */}
      {tab === 'profile' && (
        <div className="space-y-6">
          {/* Player Identity Card */}
          <div className="nd-card p-6 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              <div className="w-14 h-14 rounded-2xl bg-indigo-600 text-white flex items-center justify-center text-xl font-bold shrink-0">
                {(userProfile?.name || 'S').charAt(0).toUpperCase()}
              </div>
              <div>
                <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                  {userProfile?.name || 'Saver Player'}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Level {stats.levelInfo.level} · {stats.levelInfo.title} ·{' '}
                  {stats.totalXp.toLocaleString('en-IN')} XP · {stats.earnedBadgesCount} badges
                </p>
              </div>
            </div>
            <div className="grid grid-cols-3 gap-5 text-center font-mono tabular-nums">
              <div>
                <div className="text-lg font-bold text-slate-900 dark:text-slate-100">
                  {formatINR(stats.totalSaved, false, masked)}
                </div>
                <div className="text-[11px] font-sans text-slate-500 dark:text-slate-400">
                  Lifetime Saved
                </div>
              </div>
              <div>
                <div className="text-lg font-bold text-slate-900 dark:text-slate-100">
                  {stats.bestStreak}d
                </div>
                <div className="text-[11px] font-sans text-slate-500 dark:text-slate-400">
                  Best Streak
                </div>
              </div>
              <div>
                <div className="text-lg font-bold text-slate-900 dark:text-slate-100">
                  {stats.completedCount}
                </div>
                <div className="text-[11px] font-sans text-slate-500 dark:text-slate-400">
                  Games Won
                </div>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Progress Calendar */}
            <div className="lg:col-span-7 nd-card p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                    Progress Calendar
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Green = saved · Amber = grace day protected
                  </p>
                </div>
                <input
                  type="month"
                  value={profileMonth}
                  onChange={(e) => setProfileMonth(e.target.value)}
                  className="px-2.5 py-1.5 rounded-lg text-xs border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="grid grid-cols-7 gap-1.5 text-center text-[11px] font-medium text-slate-500">
                {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((w) => (
                  <div key={w}>{w}</div>
                ))}
              </div>
              <div className="grid grid-cols-7 gap-1.5">
                {Array.from({ length: getMondayOffset(profileMonth) }).map((_, i) => (
                  <div key={`pe-${i}`} />
                ))}
                {Array.from({ length: getDaysInMonth(profileMonth) }, (_, i) => {
                  const day = i + 1;
                  const iso = `${profileMonth}-${String(day).padStart(2, '0')}`;
                  const cell = calendarMap.get(iso);
                  const savedAmt = cell?.amount || 0;
                  const isGrace = Boolean(cell?.isGrace);
                  const isToday = iso === todayISO;

                  return (
                    <div
                      key={iso}
                      title={`${formatDateDDMMYYYY(iso)}${
                        savedAmt > 0 ? `: ${formatINR(savedAmt, false, masked)}` : isGrace ? ': Grace Day' : ': No activity'
                      }`}
                      className={`min-h-[48px] rounded-lg border p-1.5 flex flex-col justify-between text-left ${
                        savedAmt >= 500
                          ? 'bg-emerald-600 border-emerald-600 text-white'
                          : savedAmt > 0
                          ? 'bg-emerald-500/25 border-emerald-500/40 text-emerald-900 dark:text-emerald-200'
                          : isGrace
                          ? 'bg-amber-500/20 border-amber-500/40 text-amber-800 dark:text-amber-200'
                          : isToday
                          ? 'border-indigo-500 bg-indigo-500/10 text-slate-900 dark:text-slate-100'
                          : 'border-slate-200 dark:border-slate-800 text-slate-500'
                      }`}
                    >
                      <span className="text-[11px] font-mono font-semibold tabular-nums">{day}</span>
                      {savedAmt > 0 ? (
                        <span className="text-[9px] font-mono truncate">
                          ₹{Math.round(savedAmt)}
                        </span>
                      ) : isGrace ? (
                        <span className="text-[9px] font-medium">Grace</span>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Game Settings */}
            <div className="lg:col-span-5 nd-card p-5 space-y-4">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  Game Settings
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Customize targets, grace days, XP pace, and renewal defaults
                </p>
              </div>

              <div className="space-y-3 text-xs">
                <div>
                  <label className="block text-slate-600 dark:text-slate-400 font-medium mb-1">
                    Monthly Savings Target (₹)
                  </label>
                  <input
                    type="number"
                    min="500"
                    step="500"
                    value={settings.monthlyTarget}
                    onChange={(e) =>
                      updateSettings({ monthlyTarget: Math.max(500, Number(e.target.value) || 500) })
                    }
                    className="w-full px-3 py-2 rounded-lg text-sm font-mono tabular-nums border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-slate-600 dark:text-slate-400 font-medium mb-1">
                      Default Grace Days
                    </label>
                    <input
                      type="number"
                      min="0"
                      max="10"
                      value={settings.graceDaysDefault}
                      onChange={(e) =>
                        updateSettings({
                          graceDaysDefault: Math.max(0, Math.min(10, Number(e.target.value) || 0)),
                        })
                      }
                      className="w-full px-3 py-2 rounded-lg text-sm font-mono tabular-nums border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-600 dark:text-slate-400 font-medium mb-1">
                      Default Difficulty
                    </label>
                    <select
                      value={settings.defaultDifficulty}
                      onChange={(e) =>
                        updateSettings({
                          defaultDifficulty: e.target.value as SavingsChallengeDifficulty,
                        })
                      }
                      className="w-full px-2.5 py-2 rounded-lg text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                    >
                      <option value="easy">Easy</option>
                      <option value="medium">Medium</option>
                      <option value="hard">Hard</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-slate-600 dark:text-slate-400 font-medium mb-1">
                    XP Multiplier
                  </label>
                  <select
                    value={settings.xpMultiplier}
                    onChange={(e) =>
                      updateSettings({ xpMultiplier: Number(e.target.value) })
                    }
                    className="w-full px-3 py-2 rounded-lg text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  >
                    <option value={1}>1.0× Standard</option>
                    <option value={1.25}>1.25× Streak Boost</option>
                    <option value={1.5}>1.5× Hardcore Saver</option>
                  </select>
                </div>

                <label className="flex items-center gap-2 pt-1 cursor-pointer text-slate-700 dark:text-slate-300">
                  <input
                    type="checkbox"
                    checked={settings.autoRenewMonthly}
                    onChange={(e) => updateSettings({ autoRenewMonthly: e.target.checked })}
                    className="rounded border-slate-300 text-indigo-600"
                  />
                  Auto-renew monthly games by default
                </label>

                <label className="flex items-center gap-2 cursor-pointer text-slate-700 dark:text-slate-300">
                  <input
                    type="checkbox"
                    checked={settings.defaultDeductEnabled}
                    onChange={(e) => {
                      updateSettings({ defaultDeductEnabled: e.target.checked });
                      setDeductEnabled(e.target.checked);
                    }}
                    className="rounded border-slate-300 text-indigo-600"
                  />
                  Deduct saves from linked bank/cash account by default
                </label>

                {bankAccounts.length > 0 && (
                  <select
                    value={settings.defaultAccountId}
                    onChange={(e) => {
                      updateSettings({ defaultAccountId: e.target.value });
                      setDeductAccountId(e.target.value);
                    }}
                    className="w-full px-3 py-2 rounded-lg text-xs border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  >
                    <option value="">No default account</option>
                    {bankAccounts.map((acc) => (
                      <option key={acc.id} value={acc.id}>
                        {acc.nickname} ({formatINR(acc.balance, false, masked)})
                      </option>
                    ))}
                  </select>
                )}
              </div>
            </div>
          </div>

          {/* Game History */}
          <div className="nd-card p-5 space-y-3">
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
              Game History ({challenges.length})
            </h3>
            {challenges.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Your active, completed, paused, and cancelled challenges will appear here.
              </p>
            ) : (
              <div className="divide-y divide-slate-200/70 dark:divide-slate-800/70">
                {challenges.map((c) => {
                  const pct =
                    c.targetAmount > 0
                      ? Math.min(100, Math.round((c.savedAmount / c.targetAmount) * 100))
                      : 0;
                  return (
                    <div
                      key={c.id}
                      className="py-3 flex flex-wrap items-center justify-between gap-3 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-semibold text-slate-900 dark:text-slate-100">
                          {c.title}
                        </div>
                        <div className="text-slate-500 dark:text-slate-400 mt-0.5">
                          {CATEGORY_META[inferCategory(c)].label} · Started{' '}
                          {formatDateDDMMYYYY(c.startDate)} ·{' '}
                          <span className="capitalize">{c.status === 'grace' ? 'Grace Day' : c.status}</span>
                        </div>
                      </div>
                      <div className="flex items-center gap-3 shrink-0">
                        <span className="font-mono tabular-nums text-slate-700 dark:text-slate-300">
                          {formatINR(c.savedAmount, false, masked)} ({pct}%)
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setActiveGameId(c.id);
                            setTab('games');
                          }}
                          className="text-indigo-600 dark:text-indigo-400 font-semibold hover:underline"
                        >
                          Open
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ================= MODAL: SMART CHALLENGE GENERATOR ================= */}
      {showGeneratorModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Smart Challenge Generator"
        >
          <div className="w-full max-w-lg rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5 shadow-2xl">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Wand2 className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
                <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                  Smart Challenge Generator
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowGeneratorModal(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block text-slate-600 dark:text-slate-400 font-medium mb-1">
                  Target Amount (₹)
                </label>
                <input
                  type="number"
                  min="500"
                  step="500"
                  value={genGoalAmt}
                  onChange={(e) => setGenGoalAmt(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-lg text-sm font-mono tabular-nums border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-slate-600 dark:text-slate-400 font-medium mb-1">
                  Duration (days)
                </label>
                <input
                  type="number"
                  min="7"
                  max="365"
                  value={genDays}
                  onChange={(e) => setGenDays(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-lg text-sm font-mono tabular-nums border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-slate-600 dark:text-slate-400 font-medium mb-1">
                  Focus Area
                </label>
                <select
                  value={genFocus}
                  onChange={(e) => setGenFocus(e.target.value as SavingsChallengeCategory)}
                  className="w-full px-2.5 py-2 rounded-lg text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                >
                  <option value="daily">Daily Habit</option>
                  <option value="monthly">Monthly Sprint</option>
                  <option value="spending_control">Spending Control</option>
                  <option value="advanced">Advanced Marathon</option>
                </select>
              </div>
              <div>
                <label className="block text-slate-600 dark:text-slate-400 font-medium mb-1">
                  Difficulty
                </label>
                <select
                  value={genDifficulty}
                  onChange={(e) => setGenDifficulty(e.target.value as SavingsChallengeDifficulty)}
                  className="w-full px-2.5 py-2 rounded-lg text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                >
                  <option value="easy">Easy</option>
                  <option value="medium">Medium</option>
                  <option value="hard">Hard</option>
                </select>
              </div>
            </div>

            <div className="p-4 rounded-xl border border-indigo-500/30 bg-indigo-500/10 space-y-2 text-xs">
              <div className="font-bold text-sm text-slate-900 dark:text-slate-100">
                Recommended: {generatedPlan.title}
              </div>
              <div className="grid grid-cols-2 gap-2 font-mono tabular-nums text-slate-700 dark:text-slate-200">
                <span>Goal: {formatINR(generatedPlan.targetAmount, false, masked)}</span>
                <span>~{formatINR(generatedPlan.perDay, false, masked)} / day</span>
                <span>{generatedPlan.slots} slots · ₹{generatedPlan.step} step</span>
                <span className="text-indigo-600 dark:text-indigo-400">
                  +{generatedPlan.rewardXp.toLocaleString('en-IN')} XP
                </span>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowGeneratorModal(false)}
                className="px-4 py-2 rounded-lg text-sm font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleLaunchGenerated}
                className="px-4 py-2 rounded-lg text-sm font-semibold bg-indigo-600 hover:bg-indigo-700 text-white"
              >
                Launch Generated Plan
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ================= MODAL: CUSTOM CHALLENGE ================= */}
      {showCustomModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Create Custom Challenge"
        >
          <form
            onSubmit={handleCreateCustom}
            className="w-full max-w-lg rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4 max-h-[90vh] overflow-y-auto shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                Create Custom Challenge
              </h3>
              <button
                type="button"
                onClick={() => setShowCustomModal(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block text-slate-600 dark:text-slate-400 font-medium mb-1">
                  Game Name
                </label>
                <input
                  required
                  type="text"
                  value={custTitle}
                  onChange={(e) => setCustTitle(e.target.value)}
                  placeholder="e.g. Festival Shopping Fund"
                  className="w-full px-3 py-2 rounded-lg text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </div>

              <div>
                <label className="block text-slate-600 dark:text-slate-400 font-medium mb-1">
                  Description
                </label>
                <input
                  type="text"
                  value={custDesc}
                  onChange={(e) => setCustDesc(e.target.value)}
                  placeholder="Short motivation or goal"
                  className="w-full px-3 py-2 rounded-lg text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-slate-600 dark:text-slate-400 font-medium mb-1">
                    Type
                  </label>
                  <select
                    value={custType}
                    onChange={(e) => setCustType(e.target.value as SavingsChallengeType)}
                    className="w-full px-2 py-2 rounded-lg text-xs border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  >
                    <option value="custom">Fixed Checkpoints</option>
                    <option value="challenge_365">365-Day Smart Cut</option>
                    <option value="weekly_52">52-Week Escalator</option>
                    <option value="envelope_100">Envelope Draw</option>
                    <option value="no_spend">No-Spend Calendar</option>
                    <option value="spin_save">Spin &amp; Save</option>
                    <option value="round_up">Round-Up Pot</option>
                  </select>
                </div>
                <div>
                  <label className="block text-slate-600 dark:text-slate-400 font-medium mb-1">
                    Category
                  </label>
                  <select
                    value={custCategory}
                    onChange={(e) => setCustCategory(e.target.value as SavingsChallengeCategory)}
                    className="w-full px-2 py-2 rounded-lg text-xs border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  >
                    <option value="daily">Daily</option>
                    <option value="monthly">Monthly</option>
                    <option value="spending_control">Control</option>
                    <option value="advanced">Advanced</option>
                  </select>
                </div>
                <div>
                  <label className="block text-slate-600 dark:text-slate-400 font-medium mb-1">
                    Difficulty
                  </label>
                  <select
                    value={custDifficulty}
                    onChange={(e) => setCustDifficulty(e.target.value as SavingsChallengeDifficulty)}
                    className="w-full px-2 py-2 rounded-lg text-xs border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  >
                    <option value="easy">Easy</option>
                    <option value="medium">Medium</option>
                    <option value="hard">Hard</option>
                  </select>
                </div>
              </div>

              {custType === 'spin_save' || custType === 'round_up' ? (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-slate-600 dark:text-slate-400 font-medium mb-1">
                      Target Pot (₹)
                    </label>
                    <input
                      type="number"
                      min="500"
                      value={custTarget}
                      onChange={(e) => setCustTarget(Number(e.target.value))}
                      className="w-full px-3 py-2 rounded-lg text-sm font-mono tabular-nums border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-600 dark:text-slate-400 font-medium mb-1">
                      Reward XP
                    </label>
                    <input
                      type="number"
                      min="100"
                      value={custXp}
                      onChange={(e) => setCustXp(Number(e.target.value))}
                      className="w-full px-3 py-2 rounded-lg text-sm font-mono tabular-nums border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                    />
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <label className="block text-slate-600 dark:text-slate-400 font-medium mb-1">
                      Slots / Days
                    </label>
                    <input
                      type="number"
                      min="1"
                      max="366"
                      value={custSlots}
                      onChange={(e) => setCustSlots(Number(e.target.value))}
                      className="w-full px-3 py-2 rounded-lg text-sm font-mono tabular-nums border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-600 dark:text-slate-400 font-medium mb-1">
                      Amount / Step (₹)
                    </label>
                    <input
                      type="number"
                      min="1"
                      value={custStep}
                      onChange={(e) => setCustStep(Number(e.target.value))}
                      className="w-full px-3 py-2 rounded-lg text-sm font-mono tabular-nums border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-600 dark:text-slate-400 font-medium mb-1">
                      Reward XP
                    </label>
                    <input
                      type="number"
                      min="100"
                      value={custXp}
                      onChange={(e) => setCustXp(Number(e.target.value))}
                      className="w-full px-3 py-2 rounded-lg text-sm font-mono tabular-nums border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="block text-slate-600 dark:text-slate-400 font-medium mb-1">
                  Game Rules (one per line)
                </label>
                <textarea
                  rows={3}
                  value={custRules}
                  onChange={(e) => setCustRules(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg text-xs border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </div>

              <label className="flex items-center gap-2 cursor-pointer text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={custAutoRenew}
                  onChange={(e) => setCustAutoRenew(e.target.checked)}
                  className="rounded border-slate-300 text-indigo-600"
                />
                Enable automatic renewal after completion
              </label>
            </div>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setShowCustomModal(false)}
                className="px-4 py-2 rounded-lg text-sm font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg text-sm font-semibold bg-indigo-600 hover:bg-indigo-700 text-white"
              >
                Create &amp; Start
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
