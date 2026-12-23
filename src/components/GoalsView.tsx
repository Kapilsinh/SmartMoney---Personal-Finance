import { useState } from 'react';
import { Plus, Target, Trash2, TrendingUp } from 'lucide-react';
import type { FinancialGoal, GoalType, SmartMoneyDatabase } from '../types/finance';
import { createId, formatDateDDMMYYYY, formatINR } from '../utils/formatters';
import { GoalPathPlanner } from './GoalPathPlanner';

interface GoalsViewProps {
  db: SmartMoneyDatabase;
  masked: boolean;
  onAddGoal: (goal: FinancialGoal) => void;
  onUpdateGoal: (goal: FinancialGoal) => void;
  onDeleteGoal: (id: string) => void;
}

const GOAL_TYPES: GoalType[] = [
  'Emergency Fund',
  'Home Purchase',
  'Car Purchase',
  'Child Education',
  'Retirement',
  'Custom',
];

export function GoalsView({
  db,
  masked,
  onAddGoal,
  onUpdateGoal,
  onDeleteGoal,
}: GoalsViewProps) {
  const [showAdd, setShowAdd] = useState(false);
  const [name, setName] = useState('');
  const [goalType, setGoalType] = useState<GoalType>('Emergency Fund');
  const [targetAmount, setTargetAmount] = useState('500000');
  const [currentAmount, setCurrentAmount] = useState('50000');
  const [monthlyContribution, setMonthlyContribution] = useState('10000');
  const [targetDate, setTargetDate] = useState('2028-12-31');
  const [plannerTargetId, setPlannerTargetId] = useState<string | 'power_age' | 'custom'>(
    () => (db.financialGoals[0]?.id ? db.financialGoals[0].id : 'power_age')
  );

  const handleOpenPath = (id: string | 'power_age' | 'custom') => {
    setPlannerTargetId(id);
    requestAnimationFrame(() => {
      document.getElementById('goal-path-planner')?.scrollIntoView({
        behavior: 'smooth',
        block: 'start',
      });
    });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const target = Number(targetAmount);
    if (!name.trim() || target <= 0) return;
    const now = new Date().toISOString();
    onAddGoal({
      id: createId('goal'),
      userId: db.users[0]?.id || 'usr_local_owner',
      name: name.trim(),
      goalType,
      targetAmount: target,
      currentAmount: Math.max(0, Number(currentAmount) || 0),
      targetDate,
      monthlyContribution: Math.max(0, Number(monthlyContribution) || 0),
      linkedFundIds: [],
      createdAt: now,
      updatedAt: now,
    });
    setName('');
    setShowAdd(false);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100">
            Financial Goals Planner
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Track Emergency Fund, Home, Vehicle, Education, and Retirement milestones
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowAdd(!showAdd)}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold self-start"
        >
          <Plus className="w-4 h-4" />
          New Goal
        </button>
      </div>

      {showAdd && (
        <form
          onSubmit={handleSubmit}
          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-xs"
        >
          <div>
            <label className="text-slate-500 block mb-1">Goal Name</label>
            <input
              type="text"
              required
              placeholder="e.g. Europe Family Trip"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>
          <div>
            <label className="text-slate-500 block mb-1">Goal Type</label>
            <select
              value={goalType}
              onChange={(e) => setGoalType(e.target.value as GoalType)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              {GOAL_TYPES.map((g) => (
                <option key={g} value={g}>
                  {g}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="text-slate-500 block mb-1">Target Corpus (₹)</label>
            <input
              type="number"
              required
              value={targetAmount}
              onChange={(e) => setTargetAmount(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
            />
          </div>
          <div>
            <label className="text-slate-500 block mb-1">Already Saved (₹)</label>
            <input
              type="number"
              value={currentAmount}
              onChange={(e) => setCurrentAmount(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
            />
          </div>
          <div>
            <label className="text-slate-500 block mb-1">Monthly Contribution (₹)</label>
            <input
              type="number"
              value={monthlyContribution}
              onChange={(e) => setMonthlyContribution(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
            />
          </div>
          <div>
            <label className="text-slate-500 block mb-1">Target Date</label>
            <input
              type="date"
              value={targetDate}
              onChange={(e) => setTargetDate(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>
          <div className="sm:col-span-2 lg:col-span-3 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowAdd(false)}
              className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-5 py-2 rounded-xl bg-emerald-600 text-white font-semibold"
            >
              Save Goal
            </button>
          </div>
        </form>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
        {db.financialGoals.map((goal) => {
          const pct = Math.min(
            100,
            Math.round((goal.currentAmount / Math.max(1, goal.targetAmount)) * 100)
          );
          const remaining = Math.max(0, goal.targetAmount - goal.currentAmount);
          const estMonths =
            goal.monthlyContribution > 0
              ? Math.ceil(remaining / goal.monthlyContribution)
              : null;

          return (
            <div
              key={goal.id}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 flex flex-col justify-between space-y-4"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {goal.goalType} · Due {formatDateDDMMYYYY(goal.targetDate)}
                    </div>
                    <h3 className="text-base font-bold text-slate-900 dark:text-slate-100 mt-0.5">
                      {goal.name}
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => onDeleteGoal(goal.id)}
                    className="p-1 rounded-lg text-slate-400 hover:text-rose-600"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>

                <div className="mt-4 flex items-baseline justify-between font-mono tabular-nums">
                  <span className="text-lg font-bold text-emerald-700 dark:text-emerald-400">
                    {formatINR(goal.currentAmount, false, masked)}
                  </span>
                  <span className="text-xs text-slate-500">
                    of {formatINR(goal.targetAmount, false, masked)} ({pct}%)
                  </span>
                </div>

                <div className="w-full h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden mt-2">
                  <div
                    className="h-full bg-emerald-600 rounded-full"
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>

              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="text-slate-500">
                  {estMonths !== null
                    ? `${estMonths} mos left @ ${formatINR(goal.monthlyContribution, false, masked)}/mo`
                    : 'Set monthly contribution'}
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleOpenPath(goal.id)}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg font-medium transition-colors ${
                      plannerTargetId === goal.id
                        ? 'bg-[#111318] text-white dark:bg-slate-100 dark:text-[#111318]'
                        : 'bg-sky-50 dark:bg-sky-950/40 hover:bg-sky-100 dark:hover:bg-sky-900/50 text-sky-700 dark:text-sky-300'
                    }`}
                  >
                    <TrendingUp className="w-3 h-3" />
                    Path &amp; Time
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateGoal({
                        ...goal,
                        currentAmount: Math.min(
                          goal.targetAmount,
                          goal.currentAmount + Math.max(5000, goal.monthlyContribution)
                        ),
                        updatedAt: new Date().toISOString(),
                      })
                    }
                    className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 font-medium text-slate-800 dark:text-slate-200"
                  >
                    + Add Step
                  </button>
                </div>
              </div>
            </div>
          );
        })}

        {db.financialGoals.length === 0 && (
          <div className="md:col-span-2 lg:col-span-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-10 text-center">
            <Target className="w-8 h-8 text-slate-400 mx-auto mb-2" />
            <p className="text-sm text-slate-500">No financial goals added yet.</p>
          </div>
        )}
      </div>

      {/* Achievement Path & Time Simulator (MF SIP, Stocks/ETF, Crypto & Power Age) */}
      <GoalPathPlanner
        db={db}
        masked={masked}
        selectedGoalId={plannerTargetId}
        onSelectGoalId={setPlannerTargetId}
      />
    </div>
  );
}
