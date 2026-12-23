import {
  Briefcase,
  Building2,
  Calculator,
  CalendarClock,
  CalendarDays,
  HandCoins,
  NotebookPen,
  Settings,
  ShieldCheck,
  Target,
  Trophy,
} from 'lucide-react';
import type { SecondaryView } from '../types/finance';

interface MoreHubViewProps {
  onSelectSecondary: (view: SecondaryView) => void;
}

const ACTIVE_MODULES: Array<{
  view: SecondaryView;
  title: string;
  description: string;
  icon: typeof Target;
}> = [
  {
    view: 'banks',
    title: 'Bank Management',
    description: 'Balances, transaction history, reconciliation, and UPI activity.',
    icon: Building2,
  },
  {
    view: 'bills',
    title: 'Bills & Reminders',
    description: 'Electricity, water, gas, mobile, broadband, OTT, fees, rent, EMIs & cards.',
    icon: CalendarClock,
  },
  {
    view: 'monthly_credit',
    title: 'Daily Credit (Khata)',
    description: 'Track daily milk, water jars, newspaper, or kirana on credit in a monthly calendar & settle monthly.',
    icon: CalendarDays,
  },
  {
    view: 'insurance',
    title: 'Insurance',
    description: 'Track Term, Life, Health, Vehicle, Accident, and Home policies & renewals.',
    icon: ShieldCheck,
  },
  {
    view: 'lending',
    title: 'Lending & Borrowing',
    description: 'Person-wise money & capital lent out or borrowed, interest, due dates & repayments.',
    icon: HandCoins,
  },
  {
    view: 'goals',
    title: 'Financial Goals',
    description: 'Track Emergency Fund, Home, Car, Education, and Retirement targets.',
    icon: Target,
  },
  {
    view: 'challenges',
    title: 'Savings Challenges',
    description: '365-Day smart cut, 52-Week Escalator, 100-Envelope draw, No-Spend streak & Spin wheel.',
    icon: Trophy,
  },
  {
    view: 'notes',
    title: 'Notes & Journal',
    description: 'Investment theses, tax prep, checklists, reminders, and record links.',
    icon: NotebookPen,
  },
  {
    view: 'petty_cash',
    title: 'Petty Cash & Claims',
    description: 'Separate work expenses, float balances, and pending reimbursements.',
    icon: Briefcase,
  },
  {
    view: 'calculators',
    title: 'Calculators (22)',
    description: 'SIP, Step-Up SIP, SWP, EMI, FD, RD, PPF, NPS, Tax, and Finology picks.',
    icon: Calculator,
  },
  {
    view: 'settings',
    title: 'Profile, Privacy & Settings',
    description: 'Visual style, dark mode, balance mask, PIN lock, export, and account deletion.',
    icon: Settings,
  },
];

export function MoreHubView({ onSelectSecondary }: MoreHubViewProps) {
  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100">
          More Modules &amp; Tools
        </h2>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
          All Personal Finance 360 tools and workspace settings
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {ACTIVE_MODULES.map((mod) => {
          const Icon = mod.icon;
          return (
            <button
              key={mod.view}
              type="button"
              onClick={() => onSelectSecondary(mod.view)}
              className="text-left nd-card bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 hover:border-emerald-500/60 transition-colors space-y-2.5"
            >
              <Icon className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
              <div>
                <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {mod.title}
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                  {mod.description}
                </p>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
