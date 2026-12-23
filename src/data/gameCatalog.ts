import type {
  SavingsChallengeCategory,
  SavingsChallengeDifficulty,
  SavingsChallengeRecord,
  SavingsChallengeType,
  SmartMoneyDatabase,
} from '../types/finance';

export type GameIconKey =
  | 'calendar'
  | 'flame'
  | 'coins'
  | 'sparkles'
  | 'trending'
  | 'layers'
  | 'target'
  | 'shield'
  | 'coffee'
  | 'zap'
  | 'crown'
  | 'award'
  | 'sliders';

export interface GameTemplate {
  id: string;
  type: SavingsChallengeType;
  category: SavingsChallengeCategory;
  difficulty: SavingsChallengeDifficulty;
  iconKey: GameIconKey;
  title: string;
  description: string;
  rules: string[];
  totalSlots: number;
  unitStep: number;
  targetAmount: number;
  rewardXp: number;
  estimatedDays: number;
  autoRenewDefault?: boolean;
  wheelSlices?: number[];
}

export interface GameSettings {
  monthlyTarget: number;
  graceDaysDefault: number;
  defaultDifficulty: SavingsChallengeDifficulty;
  xpMultiplier: number;
  autoRenewMonthly: boolean;
  defaultDeductEnabled: boolean;
  defaultAccountId: string;
  dailyReminderLabel: string;
}

export const DEFAULT_GAME_SETTINGS: GameSettings = {
  monthlyTarget: 10000,
  graceDaysDefault: 2,
  defaultDifficulty: 'medium',
  xpMultiplier: 1,
  autoRenewMonthly: true,
  defaultDeductEnabled: false,
  defaultAccountId: '',
  dailyReminderLabel: '09:00 AM',
};

const GAME_SETTINGS_KEY = 'smartmoney_game_settings_v1';

export function loadGameSettings(): GameSettings {
  try {
    const raw = localStorage.getItem(GAME_SETTINGS_KEY);
    if (!raw) return DEFAULT_GAME_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<GameSettings>;
    return {
      monthlyTarget: Math.max(500, Number(parsed.monthlyTarget) || 10000),
      graceDaysDefault: Math.max(0, Math.min(10, Number(parsed.graceDaysDefault) || 2)),
      defaultDifficulty:
        parsed.defaultDifficulty === 'easy' ||
        parsed.defaultDifficulty === 'medium' ||
        parsed.defaultDifficulty === 'hard'
          ? parsed.defaultDifficulty
          : 'medium',
      xpMultiplier:
        parsed.xpMultiplier === 1 || parsed.xpMultiplier === 1.25 || parsed.xpMultiplier === 1.5
          ? parsed.xpMultiplier
          : 1,
      autoRenewMonthly: parsed.autoRenewMonthly !== false,
      defaultDeductEnabled: Boolean(parsed.defaultDeductEnabled),
      defaultAccountId: typeof parsed.defaultAccountId === 'string' ? parsed.defaultAccountId : '',
      dailyReminderLabel:
        typeof parsed.dailyReminderLabel === 'string' && parsed.dailyReminderLabel
          ? parsed.dailyReminderLabel
          : '09:00 AM',
    };
  } catch {
    return DEFAULT_GAME_SETTINGS;
  }
}

export function saveGameSettings(settings: GameSettings): void {
  try {
    localStorage.setItem(GAME_SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota errors
  }
}

export const DEFAULT_WHEEL_SLICES = [20, 50, 100, 150, 200, 300, 500, 75];

export function triangularSum(n: number): number {
  return (n * (n + 1)) / 2;
}

export const CATEGORY_META: Record<
  SavingsChallengeCategory,
  { label: string; shortLabel: string; description: string }
> = {
  daily: {
    label: 'Daily Games',
    shortLabel: 'Daily',
    description: 'Short daily habits that compound into serious savings.',
  },
  monthly: {
    label: 'Monthly Games',
    shortLabel: 'Monthly',
    description: 'Structured monthly sprints and stepped savings calendars.',
  },
  spending_control: {
    label: 'Spending Control',
    shortLabel: 'Control',
    description: 'Cut impulse spending, dining out, and non-essential buys.',
  },
  advanced: {
    label: 'Advanced Games',
    shortLabel: 'Advanced',
    description: 'High-target savings marathons for experienced savers.',
  },
};

export const DIFFICULTY_META: Record<
  SavingsChallengeDifficulty,
  { label: string; xpBonus: number; colorClass: string }
> = {
  easy: {
    label: 'Easy',
    xpBonus: 1,
    colorClass: 'text-emerald-700 dark:text-emerald-400',
  },
  medium: {
    label: 'Medium',
    xpBonus: 1.25,
    colorClass: 'text-amber-700 dark:text-amber-400',
  },
  hard: {
    label: 'Hard',
    xpBonus: 1.5,
    colorClass: 'text-rose-700 dark:text-rose-400',
  },
};

export const GAME_LIBRARY: GameTemplate[] = [
  // Daily Games
  {
    id: 'tpl_365_smart',
    type: 'challenge_365',
    category: 'daily',
    difficulty: 'medium',
    iconKey: 'calendar',
    title: '365-Day Smart Cut',
    description:
      'Save ₹1 on day 1 up to ₹365 on day 365. Deposit extra anytime to cut bigger days and finish early.',
    rules: [
      'Each day number equals the INR amount to save (Day 165 = ₹165).',
      'Save more than today’s amount to cut multiple days at once via Smart Cut.',
      'Any leftover INR rolls into carryover credit toward your next cut.',
      'Use Grace Days if you miss a day without breaking your streak.',
    ],
    totalSlots: 365,
    unitStep: 1,
    targetAmount: triangularSum(365),
    rewardXp: 1500,
    estimatedDays: 365,
  },
  {
    id: 'tpl_daily_50',
    type: 'custom',
    category: 'daily',
    difficulty: 'easy',
    iconKey: 'flame',
    title: 'Daily ₹50 Habit',
    description:
      'Build an unbreakable daily saving habit with 30 simple ₹50 deposits over one month.',
    rules: [
      'Save ₹50 once each day for 30 days.',
      'Tap any slot on your grid to mark it done or deposit extra to clear multiple days.',
      'Auto-renews each month when enabled in settings.',
    ],
    totalSlots: 30,
    unitStep: 50,
    targetAmount: 1500,
    rewardXp: 350,
    estimatedDays: 30,
    autoRenewDefault: true,
  },
  {
    id: 'tpl_spin_save',
    type: 'spin_save',
    category: 'daily',
    difficulty: 'easy',
    iconKey: 'sparkles',
    title: 'Daily Spin & Save',
    description:
      'Spin the savings wheel to pick a surprise INR amount and grow your cumulative savings pot.',
    rules: [
      'Spin the wheel once a day (or more when you want an extra challenge).',
      'Confirm the landed amount to save it and collect daily XP.',
      'Customize wheel slices anytime in New Challenge.',
    ],
    totalSlots: 0,
    unitStep: 1,
    targetAmount: 10000,
    rewardXp: 700,
    estimatedDays: 60,
    wheelSlices: DEFAULT_WHEEL_SLICES,
  },
  {
    id: 'tpl_round_up',
    type: 'round_up',
    category: 'daily',
    difficulty: 'easy',
    iconKey: 'coins',
    title: 'Spare Change Round-Up',
    description:
      'Round up daily purchases to the nearest ₹10, ₹50, or ₹100 and stash the difference automatically.',
    rules: [
      'Enter any expense amount and pick a rounding unit (₹10, ₹50, or ₹100).',
      'The spare difference goes straight into your savings pot.',
      'Great for turning everyday spending into effortless saving.',
    ],
    totalSlots: 0,
    unitStep: 1,
    targetAmount: 3000,
    rewardXp: 450,
    estimatedDays: 45,
  },

  // Monthly Games
  {
    id: 'tpl_weekly_52',
    type: 'weekly_52',
    category: 'monthly',
    difficulty: 'hard',
    iconKey: 'trending',
    title: '52-Week Escalator',
    description:
      'Step up savings weekly from ₹100 in Week 1 to ₹5,200 in Week 52. Cut big weeks early with bonuses.',
    rules: [
      'Week N equals ₹N × 100 (Week 1 = ₹100, Week 52 = ₹5,200).',
      'Clear high-value weeks early whenever extra income arrives.',
      'Completing all 52 weeks builds ₹1,37,800.',
    ],
    totalSlots: 52,
    unitStep: 100,
    targetAmount: triangularSum(52) * 100,
    rewardXp: 2500,
    estimatedDays: 364,
  },
  {
    id: 'tpl_monthly_env_30',
    type: 'envelope_100',
    category: 'monthly',
    difficulty: 'medium',
    iconKey: 'layers',
    title: '30-Day Envelope Sprint',
    description:
      'Shuffle and seal 30 numbered envelopes (₹100 step) inside a single month for ₹46,500 total.',
    rules: [
      'Each envelope holds ₹100 × its number.',
      'Use Draw Random to pick a surprise envelope each day.',
      'Or use Smart Cut to seal multiple envelopes in one go.',
    ],
    totalSlots: 30,
    unitStep: 100,
    targetAmount: triangularSum(30) * 100,
    rewardXp: 1100,
    estimatedDays: 30,
    autoRenewDefault: true,
  },
  {
    id: 'tpl_monthly_10k',
    type: 'custom',
    category: 'monthly',
    difficulty: 'medium',
    iconKey: 'target',
    title: '₹10,000 Monthly Saver',
    description:
      'Reach a ₹10,000 monthly goal across 20 bite-sized ₹500 checkpoints.',
    rules: [
      'Save ₹500 per checkpoint — 20 times during the month.',
      'Check off checkpoints on salary day or weekly.',
      'Auto-renews each month to keep your wealth compounding.',
    ],
    totalSlots: 20,
    unitStep: 500,
    targetAmount: 10000,
    rewardXp: 850,
    estimatedDays: 30,
    autoRenewDefault: true,
  },

  // Spending Control
  {
    id: 'tpl_no_spend',
    type: 'no_spend',
    category: 'spending_control',
    difficulty: 'medium',
    iconKey: 'shield',
    title: 'No-Spend Streak',
    description:
      'Hit 20 zero-discretionary-spend days in the month and transfer ₹250 reward on every win.',
    rules: [
      'Tap a calendar date once to mark a No-Spend Win (+₹250 saved).',
      'Tap again to mark Needed Spend if you had an unavoidable expense.',
      'Protect your streak using Grace Days during emergencies.',
    ],
    totalSlots: 20,
    unitStep: 250,
    targetAmount: 5000,
    rewardXp: 800,
    estimatedDays: 30,
    autoRenewDefault: true,
  },
  {
    id: 'tpl_coffee_freeze',
    type: 'no_spend',
    category: 'spending_control',
    difficulty: 'easy',
    iconKey: 'coffee',
    title: 'Dining & Coffee Freeze',
    description:
      'Skip outside coffee or takeout for 14 days this month and pocket ₹200 per win.',
    rules: [
      'Cook at home or skip café buys for the day to earn a green check.',
      'Transfer ₹200 into your savings pot for each winning day.',
      'Earn extra XP for completing 7+ consecutive days.',
    ],
    totalSlots: 14,
    unitStep: 200,
    targetAmount: 2800,
    rewardXp: 420,
    estimatedDays: 14,
    autoRenewDefault: true,
  },
  {
    id: 'tpl_impulse_pause',
    type: 'custom',
    category: 'spending_control',
    difficulty: 'hard',
    iconKey: 'zap',
    title: '48-Hr Impulse Pause',
    description:
      'Wait 48 hours before non-essential buys. Every time you walk away, bank ₹500.',
    rules: [
      'Add an impulse item to your wait-list for 48 hours.',
      'If you skip buying it, check off a ₹500 win slot.',
      'Bank 10 skipped impulses to earn ₹5,000 + 1,000 XP.',
    ],
    totalSlots: 10,
    unitStep: 500,
    targetAmount: 5000,
    rewardXp: 1000,
    estimatedDays: 30,
  },

  // Advanced Games
  {
    id: 'tpl_envelope_100',
    type: 'envelope_100',
    category: 'advanced',
    difficulty: 'hard',
    iconKey: 'layers',
    title: '100-Envelope Master',
    description:
      'The ultimate envelope challenge: 100 envelopes at ₹50 step totaling ₹2,52,500.',
    rules: [
      'Envelope N holds ₹N × 50 (from ₹50 up to ₹5,000).',
      'Draw random envelopes or knock out pairs using Smart Cut.',
      'Finish all 100 envelopes to earn the Crown bonus XP.',
    ],
    totalSlots: 100,
    unitStep: 50,
    targetAmount: triangularSum(100) * 50,
    rewardXp: 3500,
    estimatedDays: 180,
  },
  {
    id: 'tpl_365_double',
    type: 'challenge_365',
    category: 'advanced',
    difficulty: 'hard',
    iconKey: 'crown',
    title: 'Double-Up 365 (2×)',
    description:
      'High-gear 365-day marathon: ₹2 on Day 1 up to ₹730 on Day 365 for ₹1,33,590 total.',
    rules: [
      'Same Smart Cut mechanics as 365-Day Challenge, at 2× step.',
      'Day 100 saves ₹200; cutting ₹1,000 clears Day 365 + Day 135.',
      'Designed for ambitious yearly goals and tax/travel funds.',
    ],
    totalSlots: 365,
    unitStep: 2,
    targetAmount: triangularSum(365) * 2,
    rewardXp: 5000,
    estimatedDays: 365,
  },
];

export const LEVEL_TABLE = [
  { level: 1, title: 'Saver Seed', minXp: 0 },
  { level: 2, title: 'Coin Collector', minXp: 250 },
  { level: 3, title: 'Habit Builder', minXp: 700 },
  { level: 4, title: 'Streak Keeper', minXp: 1400 },
  { level: 5, title: 'Smart Cutter', minXp: 2400 },
  { level: 6, title: 'Budget Tactician', minXp: 3800 },
  { level: 7, title: 'Vault Guardian', minXp: 5600 },
  { level: 8, title: 'Momentum Master', minXp: 8000 },
  { level: 9, title: 'Wealth Strategist', minXp: 11000 },
  { level: 10, title: 'Wealth Architect', minXp: 15000 },
];

export function getLevelInfo(totalXp: number) {
  let current = LEVEL_TABLE[0];
  let next: (typeof LEVEL_TABLE)[number] | null = LEVEL_TABLE[1];
  for (let i = 0; i < LEVEL_TABLE.length; i += 1) {
    if (totalXp >= LEVEL_TABLE[i].minXp) {
      current = LEVEL_TABLE[i];
      next = LEVEL_TABLE[i + 1] || null;
    }
  }
  const span = next ? next.minXp - current.minXp : 1;
  const into = next ? totalXp - current.minXp : span;
  const pct = next ? Math.min(100, Math.round((into / span) * 100)) : 100;
  return {
    level: current.level,
    title: current.title,
    currentMinXp: current.minXp,
    nextLevel: next?.level || null,
    nextTitle: next?.title || null,
    nextMinXp: next?.minXp || null,
    xpToNext: next ? Math.max(0, next.minXp - totalXp) : 0,
    progressPct: pct,
  };
}

export function inferCategory(c: SavingsChallengeRecord): SavingsChallengeCategory {
  if (c.category) return c.category;
  if (c.type === 'no_spend') return 'spending_control';
  if (c.type === 'weekly_52') return 'monthly';
  if (c.type === 'envelope_100') return 'advanced';
  return 'daily';
}

export function inferDifficulty(c: SavingsChallengeRecord): SavingsChallengeDifficulty {
  if (c.difficulty) return c.difficulty;
  if (c.type === 'weekly_52' || (c.type === 'envelope_100' && c.unitStep >= 50)) return 'hard';
  if (c.type === 'spin_save' || c.type === 'round_up') return 'easy';
  return 'medium';
}

export function inferRewardXp(c: SavingsChallengeRecord): number {
  if (c.rewardXp && c.rewardXp > 0) return c.rewardXp;
  const tpl = GAME_LIBRARY.find((t) => t.type === c.type);
  if (tpl) return tpl.rewardXp;
  return Math.max(200, Math.round(c.targetAmount / 25));
}

export function inferRules(c: SavingsChallengeRecord): string[] {
  if (c.rules && c.rules.length > 0) return c.rules;
  const tpl = GAME_LIBRARY.find((t) => t.type === c.type);
  return tpl?.rules || ['Save regularly to reach your challenge target and earn completion XP.'];
}

export function computeDepositXp(
  amount: number,
  slotsCutCount: number,
  difficulty: SavingsChallengeDifficulty,
  settingsMultiplier: number
): number {
  const base = 15 + Math.min(80, Math.floor(Math.max(0, amount) / 50) * 2);
  const comboBonus = slotsCutCount >= 2 ? slotsCutCount * 10 : 0;
  const diffMult = DIFFICULTY_META[difficulty]?.xpBonus || 1;
  return Math.max(10, Math.round((base + comboBonus) * diffMult * settingsMultiplier));
}

export function getMonthKey(date: Date = new Date()): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

export function addDaysISO(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(d.getTime())) return iso;
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')}`;
}

export function computeStreakWithGrace(
  depositDates: string[],
  graceDates: string[],
  todayIso: string
): { current: number; best: number } {
  const depositSet = new Set(depositDates.filter(Boolean));
  const combined = Array.from(
    new Set([...depositDates.filter(Boolean), ...graceDates.filter(Boolean)])
  ).sort();
  if (combined.length === 0) return { current: 0, best: 0 };

  let best = 0;
  let run = 0;
  for (let i = 0; i < combined.length; i += 1) {
    if (i > 0 && addDaysISO(combined[i - 1], 1) === combined[i]) {
      run += depositSet.has(combined[i]) ? 1 : 0;
    } else {
      run = depositSet.has(combined[i]) ? 1 : 0;
    }
    if (run > best) best = run;
  }

  const combinedSet = new Set(combined);
  let cursor = combinedSet.has(todayIso) ? todayIso : addDaysISO(todayIso, -1);
  let current = 0;
  while (combinedSet.has(cursor)) {
    if (depositSet.has(cursor)) current += 1;
    cursor = addDaysISO(cursor, -1);
  }
  return { current, best };
}

export interface BadgeDef {
  id: string;
  label: string;
  category: 'Starter' | 'Consistency' | 'Savings' | 'Mastery';
  description: string;
  xpBonus: number;
  earned: boolean;
  progress: number;
  target: number;
}

export interface ComputedGamification {
  totalXp: number;
  levelInfo: ReturnType<typeof getLevelInfo>;
  totalSaved: number;
  thisMonthSaved: number;
  pendingForMonth: number;
  monthProgressPct: number;
  activePendingTotal: number;
  completedCount: number;
  activeCount: number;
  pausedCount: number;
  cancelledCount: number;
  graceCount: number;
  totalSlotsCut: number;
  hasComboCut: boolean;
  currentStreak: number;
  bestStreak: number;
  badges: BadgeDef[];
  earnedBadgesCount: number;
  xpTimeline: Array<{ date: string; xp: number; cumulativeXp: number; note: string }>;
}

export function computeGamificationStats(
  challenges: SavingsChallengeRecord[],
  settings: GameSettings,
  todayIso: string
): ComputedGamification {
  const curMonth = todayIso.slice(0, 7);
  const allDeposits: Array<{
    date: string;
    xp: number;
    amount: number;
    note: string;
  }> = [];

  let totalSaved = 0;
  let thisMonthSaved = 0;
  let activePendingTotal = 0;
  let totalSlotsCut = 0;
  let hasComboCut = false;
  let completionXp = 0;

  let completedCount = 0;
  let activeCount = 0;
  let pausedCount = 0;
  let cancelledCount = 0;
  let graceCount = 0;
  const allGraceDates: string[] = [];

  for (const c of challenges) {
    totalSaved += c.savedAmount || 0;
    totalSlotsCut += c.completedSlots.length;
    if (c.graceDates) allGraceDates.push(...c.graceDates);

    if (c.status === 'completed') {
      completedCount += 1;
      completionXp += inferRewardXp(c);
    } else if (c.status === 'paused') {
      pausedCount += 1;
      activePendingTotal += Math.max(0, c.targetAmount - c.savedAmount);
    } else if (c.status === 'cancelled') {
      cancelledCount += 1;
    } else if (c.status === 'grace') {
      graceCount += 1;
      activePendingTotal += Math.max(0, c.targetAmount - c.savedAmount);
    } else {
      activeCount += 1;
      activePendingTotal += Math.max(0, c.targetAmount - c.savedAmount);
    }

    const diff = inferDifficulty(c);
    for (const d of c.deposits) {
      if (d.date.startsWith(curMonth)) thisMonthSaved += d.amount || 0;
      if (d.slotsCut.length >= 2) hasComboCut = true;
      const xp =
        d.xpEarned && d.xpEarned > 0
          ? d.xpEarned
          : computeDepositXp(d.amount, d.slotsCut.length, diff, 1);
      allDeposits.push({
        date: d.date,
        xp,
        amount: d.amount,
        note: d.note || c.title,
      });
    }
    if (c.status === 'completed' && c.completedAt) {
      allDeposits.push({
        date: c.completedAt.slice(0, 10),
        xp: inferRewardXp(c),
        amount: 0,
        note: `Completed: ${c.title}`,
      });
    }
  }

  const depositDates = challenges.flatMap((c) => c.deposits.map((d) => d.date));
  const { current: currentStreak, best: bestStreak } = computeStreakWithGrace(
    depositDates,
    allGraceDates,
    todayIso
  );

  allDeposits.sort((a, b) => a.date.localeCompare(b.date));
  let cum = 0;
  const xpTimeline = allDeposits.map((item) => {
    cum += item.xp;
    return {
      date: item.date,
      xp: item.xp,
      cumulativeXp: cum,
      note: item.note,
    };
  });

  const depositXpSum = allDeposits.reduce((s, d) => s + d.xp, 0);
  const preliminaryBadges: Array<Omit<BadgeDef, 'earned'>> = [
    {
      id: 'first_save',
      label: 'First Save',
      category: 'Starter',
      description: 'Log your very first savings cut or spin.',
      xpBonus: 50,
      progress: Math.min(1, allDeposits.filter((d) => d.amount > 0).length),
      target: 1,
    },
    {
      id: 'smart_cutter',
      label: 'Smart Cutter',
      category: 'Starter',
      description: 'Cut 2 or more days in a single deposit.',
      xpBonus: 100,
      progress: hasComboCut ? 1 : 0,
      target: 1,
    },
    {
      id: 'multi_gamer',
      label: 'Multi-Player',
      category: 'Starter',
      description: 'Run 2 or more savings games simultaneously.',
      xpBonus: 120,
      progress: Math.min(2, activeCount + graceCount + completedCount),
      target: 2,
    },
    {
      id: 'streak_3',
      label: 'Warm-Up Streak',
      category: 'Consistency',
      description: 'Save 3 days in a row.',
      xpBonus: 100,
      progress: Math.min(3, bestStreak),
      target: 3,
    },
    {
      id: 'streak_7',
      label: '7-Day Streak',
      category: 'Consistency',
      description: 'Save 7 consecutive days.',
      xpBonus: 250,
      progress: Math.min(7, bestStreak),
      target: 7,
    },
    {
      id: 'streak_30',
      label: 'Iron Habit (30d)',
      category: 'Consistency',
      description: 'Maintain a 30-day savings streak.',
      xpBonus: 750,
      progress: Math.min(30, bestStreak),
      target: 30,
    },
    {
      id: 'saved_1k',
      label: '₹1,000 Club',
      category: 'Savings',
      description: 'Save ₹1,000 total across all challenges.',
      xpBonus: 100,
      progress: Math.min(1000, Math.round(totalSaved)),
      target: 1000,
    },
    {
      id: 'saved_10k',
      label: '₹10,000 Vault',
      category: 'Savings',
      description: 'Reach ₹10,000 saved across challenges.',
      xpBonus: 400,
      progress: Math.min(10000, Math.round(totalSaved)),
      target: 10000,
    },
    {
      id: 'saved_50k',
      label: '₹50,000 Legend',
      category: 'Savings',
      description: 'Save ₹50,000 or more through games.',
      xpBonus: 1000,
      progress: Math.min(50000, Math.round(totalSaved)),
      target: 50000,
    },
    {
      id: 'slots_25',
      label: 'Quarter Century',
      category: 'Mastery',
      description: 'Clear 25 days, weeks, or envelopes.',
      xpBonus: 150,
      progress: Math.min(25, totalSlotsCut),
      target: 25,
    },
    {
      id: 'slots_100',
      label: 'Century Maker',
      category: 'Mastery',
      description: 'Clear 100 total challenge slots.',
      xpBonus: 500,
      progress: Math.min(100, totalSlotsCut),
      target: 100,
    },
    {
      id: 'finisher',
      label: 'Challenge Champion',
      category: 'Mastery',
      description: 'Complete any full savings challenge.',
      xpBonus: 600,
      progress: Math.min(1, completedCount),
      target: 1,
    },
  ];

  const badges: BadgeDef[] = preliminaryBadges.map((b) => ({
    ...b,
    earned: b.progress >= b.target,
  }));
  const badgeXp = badges.filter((b) => b.earned).reduce((s, b) => s + b.xpBonus, 0);
  const totalXp = depositXpSum + badgeXp + Math.round(completionXp * 0); // completionXp already inside allDeposits when completedAt present
  const pendingForMonth = Math.max(0, settings.monthlyTarget - thisMonthSaved);
  const monthProgressPct =
    settings.monthlyTarget > 0
      ? Math.min(100, (thisMonthSaved / settings.monthlyTarget) * 100)
      : 0;

  return {
    totalXp,
    levelInfo: getLevelInfo(totalXp),
    totalSaved,
    thisMonthSaved,
    pendingForMonth,
    monthProgressPct,
    activePendingTotal,
    completedCount,
    activeCount,
    pausedCount,
    cancelledCount,
    graceCount,
    totalSlotsCut,
    hasComboCut,
    currentStreak,
    bestStreak,
    badges,
    earnedBadgesCount: badges.filter((b) => b.earned).length,
    xpTimeline,
  };
}

export interface MissionItem {
  id: string;
  period: 'daily' | 'weekly' | 'monthly';
  title: string;
  description: string;
  progress: number;
  target: number;
  xpReward: number;
  done: boolean;
}

export function computeMissions(
  challenges: SavingsChallengeRecord[],
  stats: ComputedGamification,
  settings: GameSettings,
  todayIso: string
): MissionItem[] {
  const weekStart = addDaysISO(todayIso, -6);
  const curMonth = todayIso.slice(0, 7);

  let savedToday = 0;
  let slotsToday = 0;
  let savedThisWeek = 0;
  let daysActiveThisWeek = new Set<string>();
  let combosThisMonth = 0;

  for (const c of challenges) {
    for (const d of c.deposits) {
      if (d.date === todayIso) {
        savedToday += d.amount || 0;
        slotsToday += Math.max(1, d.slotsCut.length);
      }
      if (d.date >= weekStart && d.date <= todayIso) {
        savedThisWeek += d.amount || 0;
        daysActiveThisWeek.add(d.date);
      }
      if (d.date.startsWith(curMonth) && d.slotsCut.length >= 2) {
        combosThisMonth += 1;
      }
    }
  }

  const dailyGoal = Math.max(50, Math.round(settings.monthlyTarget / 30));
  const weeklyGoal = Math.max(500, Math.round(settings.monthlyTarget / 4));

  return [
    // Daily
    {
      id: 'd_checkin',
      period: 'daily',
      title: 'Complete a daily save',
      description: 'Log at least 1 deposit, cut, spin, or no-spend win today.',
      progress: Math.min(1, slotsToday),
      target: 1,
      xpReward: 40,
      done: slotsToday >= 1,
    },
    {
      id: 'd_target',
      period: 'daily',
      title: `Save ₹${dailyGoal} today`,
      description: 'Match your daily share of this month’s savings target.',
      progress: Math.min(dailyGoal, Math.round(savedToday)),
      target: dailyGoal,
      xpReward: 75,
      done: savedToday >= dailyGoal,
    },
    {
      id: 'd_streak',
      period: 'daily',
      title: 'Keep streak alive',
      description: 'Stay active today (or activate a Grace Day if needed).',
      progress: stats.currentStreak >= 1 ? 1 : 0,
      target: 1,
      xpReward: 30,
      done: stats.currentStreak >= 1,
    },

    // Weekly
    {
      id: 'w_days',
      period: 'weekly',
      title: 'Active 5 of last 7 days',
      description: 'Build steady momentum with 5 saving check-ins this week.',
      progress: Math.min(5, daysActiveThisWeek.size),
      target: 5,
      xpReward: 150,
      done: daysActiveThisWeek.size >= 5,
    },
    {
      id: 'w_amount',
      period: 'weekly',
      title: `Save ₹${weeklyGoal.toLocaleString('en-IN')} this week`,
      description: 'Hit your weekly pace toward your monthly target.',
      progress: Math.min(weeklyGoal, Math.round(savedThisWeek)),
      target: weeklyGoal,
      xpReward: 200,
      done: savedThisWeek >= weeklyGoal,
    },
    {
      id: 'w_combo',
      period: 'weekly',
      title: 'Clear 3+ slots this week',
      description: 'Cut multiple days, weeks, or envelopes in the past 7 days.',
      progress: Math.min(
        3,
        challenges.reduce(
          (sum, c) =>
            sum +
            c.deposits
              .filter((d) => d.date >= weekStart && d.date <= todayIso)
              .reduce((s, d) => s + Math.max(1, d.slotsCut.length), 0),
          0
        )
      ),
      target: 3,
      xpReward: 120,
      done:
        challenges.reduce(
          (sum, c) =>
            sum +
            c.deposits
              .filter((d) => d.date >= weekStart && d.date <= todayIso)
              .reduce((s, d) => s + Math.max(1, d.slotsCut.length), 0),
          0
        ) >= 3,
    },

    // Monthly
    {
      id: 'm_target',
      period: 'monthly',
      title: `Hit ₹${settings.monthlyTarget.toLocaleString('en-IN')} month target`,
      description: 'Complete 100% of this month’s savings target.',
      progress: Math.min(settings.monthlyTarget, Math.round(stats.thisMonthSaved)),
      target: settings.monthlyTarget,
      xpReward: 500,
      done: stats.thisMonthSaved >= settings.monthlyTarget,
    },
    {
      id: 'm_combo',
      period: 'monthly',
      title: '2 Smart Cut combos',
      description: 'Cut multiple days in one deposit twice this month.',
      progress: Math.min(2, combosThisMonth),
      target: 2,
      xpReward: 250,
      done: combosThisMonth >= 2,
    },
    {
      id: 'm_complete',
      period: 'monthly',
      title: 'Finish 1 challenge',
      description: 'Close out any active game and claim its XP reward.',
      progress: Math.min(1, stats.completedCount),
      target: 1,
      xpReward: 400,
      done: stats.completedCount >= 1,
    },
  ];
}

export interface SmartSuggestion {
  id: string;
  title: string;
  reason: string;
  actionLabel: string;
  templateId?: string;
  openGenerator?: boolean;
}

export function buildSmartSuggestions(
  db: SmartMoneyDatabase,
  stats: ComputedGamification,
  settings: GameSettings,
  todayIso: string
): SmartSuggestion[] {
  const curMonth = todayIso.slice(0, 7);
  const suggestions: SmartSuggestion[] = [];
  const challenges = db.savingsChallenges || [];

  // Check real discretionary spending in current month
  const discretionaryCats = new Set([
    'Food & Restaurants',
    'Shopping',
    'Entertainment',
  ]);
  const discSpend = db.transactions
    .filter(
      (t) =>
        t.type === 'debit' &&
        t.date.startsWith(curMonth) &&
        discretionaryCats.has(t.category)
    )
    .reduce((sum, t) => sum + (t.amount || 0), 0);

  if (discSpend >= 1500 && !challenges.some((c) => c.type === 'no_spend' && c.status === 'active')) {
    suggestions.push({
      id: 'sug_disc_freeze',
      title: 'Start a Dining & Coffee Freeze',
      reason: `You spent ₹${Math.round(discSpend).toLocaleString('en-IN')} on food, shopping & entertainment this month. Trimming just 14 days saves ₹2,800+.`,
      actionLabel: 'Start Game',
      templateId: 'tpl_coffee_freeze',
    });
  }

  // Suggest 365-Day Smart Cut if missing
  if (!challenges.some((c) => c.type === 'challenge_365' && c.status !== 'cancelled')) {
    suggestions.push({
      id: 'sug_365',
      title: 'Launch the 365-Day Smart Cut',
      reason:
        'Start small with ₹1–₹365/day (₹66,795 goal). Cut extra days whenever you receive cashback or a bonus.',
      actionLabel: 'Start 365-Day',
      templateId: 'tpl_365_smart',
    });
  }

  // Monthly gap pacing suggestion
  if (stats.pendingForMonth > 0) {
    const d = new Date(`${todayIso}T00:00:00`);
    const daysInMonth = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
    const daysLeft = Math.max(1, daysInMonth - d.getDate() + 1);
    const perDay = Math.ceil(stats.pendingForMonth / daysLeft);
    suggestions.push({
      id: 'sug_pace',
      title: `Save ₹${perDay.toLocaleString('en-IN')}/day to hit monthly goal`,
      reason: `You have ₹${Math.round(stats.pendingForMonth).toLocaleString('en-IN')} pending across ${daysLeft} day${daysLeft === 1 ? '' : 's'} left this month.`,
      actionLabel: 'Generate Plan',
      openGenerator: true,
    });
  }

  // Round-up suggestion if many small transactions exist
  const smallTxCount = db.transactions.filter(
    (t) => t.type === 'debit' && t.date.startsWith(curMonth) && t.amount > 0 && t.amount < 500
  ).length;
  if (smallTxCount >= 5 && !challenges.some((c) => c.type === 'round_up' && c.status === 'active')) {
    suggestions.push({
      id: 'sug_roundup',
      title: 'Try Spare Change Round-Up',
      reason: `You had ${smallTxCount} purchases under ₹500 this month — rounding them up turns daily spends into easy savings.`,
      actionLabel: 'Start Round-Up',
      templateId: 'tpl_round_up',
    });
  }

  if (suggestions.length === 0) {
    suggestions.push({
      id: 'sug_custom',
      title: 'Level up with a Custom Challenge',
      reason: `At ${stats.levelInfo.title} (Level ${stats.levelInfo.level}), generate a higher-target game matched to your pace.`,
      actionLabel: 'Open Generator',
      openGenerator: true,
    });
  }

  return suggestions.slice(0, 3);
}

export interface SmartMatchResult {
  slots: number[];
  coveredAmount: number;
  leftoverAmount: number;
  mode: 'exact_single' | 'exact_pair' | 'greedy' | 'none';
}

export function findSmartCutCombo(
  availableSlots: number[],
  unitStep: number,
  amount: number
): SmartMatchResult {
  const amt = Math.floor(Number(amount) || 0);
  const step = Math.max(1, unitStep);
  if (amt <= 0 || availableSlots.length === 0) {
    return { slots: [], coveredAmount: 0, leftoverAmount: Math.max(0, amt), mode: 'none' };
  }

  const sortedDesc = [...availableSlots].sort((a, b) => b - a);
  const slotSet = new Set(availableSlots);
  const targetUnits = Math.floor(amt / step);

  if (targetUnits <= 0) {
    return { slots: [], coveredAmount: 0, leftoverAmount: amt, mode: 'none' };
  }

  if (slotSet.has(targetUnits)) {
    const covered = targetUnits * step;
    return {
      slots: [targetUnits],
      coveredAmount: covered,
      leftoverAmount: Math.max(0, amt - covered),
      mode: 'exact_single',
    };
  }

  for (const high of sortedDesc) {
    if (high >= targetUnits) continue;
    const needed = targetUnits - high;
    if (needed !== high && slotSet.has(needed)) {
      const covered = (high + needed) * step;
      return {
        slots: [high, needed].sort((a, b) => b - a),
        coveredAmount: covered,
        leftoverAmount: Math.max(0, amt - covered),
        mode: 'exact_pair',
      };
    }
  }

  const chosen: number[] = [];
  let rem = targetUnits;
  for (const slot of sortedDesc) {
    if (slot <= rem) {
      chosen.push(slot);
      rem -= slot;
      if (rem === 0) break;
    }
  }

  const covered = chosen.reduce((sum, s) => sum + s * step, 0);
  return {
    slots: chosen,
    coveredAmount: covered,
    leftoverAmount: Math.max(0, amt - covered),
    mode: chosen.length > 0 ? 'greedy' : 'none',
  };
}
