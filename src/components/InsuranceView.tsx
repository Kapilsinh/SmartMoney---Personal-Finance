import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarClock,
  Check,
  Pencil,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import type {
  InsurancePolicy,
  InsurancePolicyType,
  PremiumFrequency,
  SmartMoneyDatabase,
} from '../types/finance';
import { computeDashboardKPIs } from '../utils/financeMath';
import {
  createId,
  formatDateDDMMYYYY,
  formatINR,
  formatINRCompact,
  getCurrentMonthKey,
  getTodayISO,
} from '../utils/formatters';
import { DonutChart } from './Charts';

interface InsuranceViewProps {
  db: SmartMoneyDatabase;
  masked: boolean;
  onUpdateDatabase: (updater: (prev: SmartMoneyDatabase) => SmartMoneyDatabase) => void;
}

type PolicyFilter = 'all' | 'due_soon' | InsurancePolicyType;

const POLICY_TYPES: InsurancePolicyType[] = [
  'Term',
  'Life',
  'Health',
  'Vehicle',
  'Accident',
  'Home',
];

const POLICY_COLORS: Record<InsurancePolicyType, string> = {
  Term: '#0ea5e9',
  Life: '#6366f1',
  Health: '#10b981',
  Vehicle: '#f59e0b',
  Accident: '#f43f5e',
  Home: '#8b5cf6',
};

const FREQUENCY_LABELS: Record<PremiumFrequency, string> = {
  annual: 'Annual',
  half_yearly: 'Half-Yearly',
  quarterly: 'Quarterly',
  monthly: 'Monthly',
};

const FREQUENCY_MULTIPLIER: Record<PremiumFrequency, number> = {
  annual: 1,
  half_yearly: 2,
  quarterly: 4,
  monthly: 12,
};

const INDIAN_INSURERS = [
  'LIC',
  'HDFC Life',
  'ICICI Prudential',
  'SBI Life',
  'Max Life',
  'Star Health',
  'HDFC ERGO',
  'ICICI Lombard',
  'Care Health',
  'Niva Bupa',
  'Bajaj Allianz',
  'Tata AIG',
];

const QUICK_INSURER_CHIPS = ['LIC', 'HDFC Life', 'Star Health', 'HDFC ERGO', 'ICICI Lombard', 'Tata AIG'];

function annualizePremium(amount: number, frequency: PremiumFrequency): number {
  return (Number(amount) || 0) * (FREQUENCY_MULTIPLIER[frequency] || 1);
}

function daysUntilISO(isoDate: string): number | null {
  if (!isoDate) return null;
  const match = isoDate.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return null;
  const target = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((target.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
}

function addOneYearISO(isoDate: string): string {
  const match = isoDate.match(/^(\d{4})-(\d{2})-(\d{2})/);
  const base = match
    ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
    : new Date();
  const nextYear = base.getFullYear() + 1;
  const month = base.getMonth();
  const maxDay = new Date(nextYear, month + 1, 0).getDate();
  const day = Math.min(base.getDate(), maxDay);
  const mm = String(month + 1).padStart(2, '0');
  const dd = String(day).padStart(2, '0');
  return `${nextYear}-${mm}-${dd}`;
}

export function InsuranceView({ db, masked, onUpdateDatabase }: InsuranceViewProps) {
  const [filter, setFilter] = useState<PolicyFilter>('all');
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState('');

  // Form state
  const [policyType, setPolicyType] = useState<InsurancePolicyType>('Term');
  const [insurer, setInsurer] = useState('');
  const [policyName, setPolicyName] = useState('');
  const [policyNumberMasked, setPolicyNumberMasked] = useState('');
  const [coverageAmount, setCoverageAmount] = useState('');
  const [premiumAmount, setPremiumAmount] = useState('');
  const [premiumFrequency, setPremiumFrequency] = useState<PremiumFrequency>('annual');
  const [startDate, setStartDate] = useState(getTodayISO());
  const [renewalDate, setRenewalDate] = useState(() => addOneYearISO(getTodayISO()));
  const [formError, setFormError] = useState('');

  const policies = db.insurancePolicies || [];

  const showToast = (msg: string) => {
    setFeedback(msg);
    window.setTimeout(() => {
      setFeedback((prev) => (prev === msg ? '' : prev));
    }, 3200);
  };

  const kpis = useMemo(() => computeDashboardKPIs(db, getCurrentMonthKey()), [db]);

  const metrics = useMemo(() => {
    let totalCoverage = 0;
    let totalAnnualPremium = 0;
    let dueSoon30 = 0;
    let termLifeCover = 0;
    let healthCover = 0;
    let section80CPremium = 0;
    let section80DPremium = 0;
    const byType: Record<InsurancePolicyType, number> = {
      Term: 0,
      Life: 0,
      Health: 0,
      Vehicle: 0,
      Accident: 0,
      Home: 0,
    };

    for (const p of policies) {
      const cov = Number(p.coverageAmount) || 0;
      const annPrem = annualizePremium(p.premiumAmount, p.premiumFrequency);
      totalCoverage += cov;
      totalAnnualPremium += annPrem;
      byType[p.policyType] = (byType[p.policyType] || 0) + cov;

      if (p.policyType === 'Term' || p.policyType === 'Life') {
        termLifeCover += cov;
        section80CPremium += annPrem;
      }
      if (p.policyType === 'Health') {
        healthCover += cov;
        section80DPremium += annPrem;
      }

      const daysLeft = daysUntilISO(p.renewalDate);
      if (daysLeft !== null && daysLeft <= 30) {
        dueSoon30 += 1;
      }
    }

    const donutSlices = POLICY_TYPES.map((t) => ({
      label: t,
      value: byType[t],
      color: POLICY_COLORS[t],
    })).filter((s) => s.value > 0);

    const estimatedAnnualIncome = kpis.monthlyIncome * 12;
    const recommendedTermCover = estimatedAnnualIncome > 0 ? estimatedAnnualIncome * 10 : 0;
    const termAdequacyPct =
      recommendedTermCover > 0
        ? Math.min(100, Math.round((termLifeCover / recommendedTermCover) * 100))
        : null;

    return {
      totalCoverage,
      totalAnnualPremium,
      monthlyEquivalent: totalAnnualPremium / 12,
      dueSoon30,
      donutSlices,
      termLifeCover,
      healthCover,
      section80CPremium,
      section80DPremium,
      recommendedTermCover,
      termAdequacyPct,
    };
  }, [policies, kpis.monthlyIncome]);

  const filteredPolicies = useMemo(() => {
    const list = policies.filter((p) => {
      if (filter === 'all') return true;
      if (filter === 'due_soon') {
        const d = daysUntilISO(p.renewalDate);
        return d !== null && d <= 45;
      }
      return p.policyType === filter;
    });
    return [...list].sort((a, b) => (a.renewalDate || '').localeCompare(b.renewalDate || ''));
  }, [policies, filter]);

  const resetForm = () => {
    setEditingId(null);
    setPolicyType('Term');
    setInsurer('');
    setPolicyName('');
    setPolicyNumberMasked('');
    setCoverageAmount('');
    setPremiumAmount('');
    setPremiumFrequency('annual');
    const today = getTodayISO();
    setStartDate(today);
    setRenewalDate(addOneYearISO(today));
    setFormError('');
  };

  const openAddForm = () => {
    resetForm();
    setFormOpen(true);
  };

  const openEditForm = (p: InsurancePolicy) => {
    setEditingId(p.id);
    setPolicyType(p.policyType);
    setInsurer(p.insurer);
    setPolicyName(p.policyName);
    setPolicyNumberMasked(p.policyNumberMasked);
    setCoverageAmount(String(p.coverageAmount ?? 0));
    setPremiumAmount(String(p.premiumAmount ?? 0));
    setPremiumFrequency(p.premiumFrequency);
    setStartDate(p.startDate);
    setRenewalDate(p.renewalDate);
    setFormError('');
    setFormOpen(true);
  };

  const handleSavePolicy = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanInsurer = insurer.trim();
    const cleanName = policyName.trim();
    if (!cleanInsurer || !cleanName) {
      setFormError('Insurer and policy name are required.');
      return;
    }

    const cov = Number(coverageAmount);
    const prem = Number(premiumAmount);
    if (!Number.isFinite(cov) || cov <= 0) {
      setFormError('Coverage amount must be greater than 0.');
      return;
    }
    if (!Number.isFinite(prem) || prem < 0) {
      setFormError('Enter a valid non-negative premium amount.');
      return;
    }
    if (!renewalDate) {
      setFormError('Renewal date is required.');
      return;
    }

    const now = new Date().toISOString();
    const cleanPolicyNo = policyNumberMasked.trim() || 'XXXX';

    onUpdateDatabase((prev) => {
      const userId = prev.users[0]?.id || 'user_primary';
      const existing = prev.insurancePolicies || [];
      if (editingId) {
        return {
          ...prev,
          insurancePolicies: existing.map((p) =>
            p.id === editingId
              ? {
                  ...p,
                  policyType,
                  insurer: cleanInsurer,
                  policyName: cleanName,
                  policyNumberMasked: cleanPolicyNo,
                  coverageAmount: Math.round(cov),
                  premiumAmount: Math.round(prem),
                  premiumFrequency,
                  startDate: startDate || getTodayISO(),
                  renewalDate,
                  updatedAt: now,
                }
              : p
          ),
        };
      }

      const newPolicy: InsurancePolicy = {
        id: createId('ins'),
        userId,
        policyType,
        insurer: cleanInsurer,
        policyName: cleanName,
        policyNumberMasked: cleanPolicyNo,
        coverageAmount: Math.round(cov),
        premiumAmount: Math.round(prem),
        premiumFrequency,
        startDate: startDate || getTodayISO(),
        renewalDate,
        createdAt: now,
        updatedAt: now,
      };
      return {
        ...prev,
        insurancePolicies: [newPolicy, ...existing],
      };
    });

    showToast(editingId ? 'Policy updated.' : 'Insurance policy added.');
    resetForm();
    setFormOpen(false);
  };

  const handleMarkRenewed = (id: string) => {
    const now = new Date().toISOString();
    onUpdateDatabase((prev) => ({
      ...prev,
      insurancePolicies: (prev.insurancePolicies || []).map((p) =>
        p.id === id
          ? {
              ...p,
              renewalDate: addOneYearISO(p.renewalDate || getTodayISO()),
              updatedAt: now,
            }
          : p
      ),
    }));
    showToast('Renewal date extended by 1 year.');
  };

  const handleDeletePolicy = (id: string) => {
    onUpdateDatabase((prev) => ({
      ...prev,
      insurancePolicies: (prev.insurancePolicies || []).filter((p) => p.id !== id),
    }));
    setConfirmDeleteId(null);
    showToast('Policy removed.');
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100">
            Insurance Portfolio
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Track Term, Life, Health, Vehicle, Accident, and Home policies with renewal alerts
          </p>
        </div>

        <button
          type="button"
          onClick={openAddForm}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold bg-[#111318] text-white dark:bg-slate-100 dark:text-slate-950 hover:opacity-90 transition-opacity self-start sm:self-auto"
        >
          <Plus className="w-3.5 h-3.5" />
          Add Policy
        </button>
      </div>

      {feedback && (
        <div className="rounded-2xl bg-emerald-500/12 border border-emerald-500/30 px-4 py-2.5 text-xs font-medium text-emerald-800 dark:text-emerald-300 flex items-center gap-2">
          <Check className="w-4 h-4 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

      {/* Hero Card */}
      <section className="sky-hero-card rounded-[26px] p-6 sm:p-7">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300">
              <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              Total Sum Insured
            </div>
            <div className="text-3xl sm:text-4xl font-extrabold text-slate-900 dark:text-white tracking-tight tabular-nums font-mono">
              {formatINRCompact(metrics.totalCoverage, masked)}
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              Exact cover:{' '}
              <span className="font-semibold font-mono tabular-nums text-slate-900 dark:text-white">
                {formatINR(metrics.totalCoverage, false, masked)}
              </span>
            </p>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="rounded-2xl bg-white/75 dark:bg-slate-900/65 backdrop-blur border border-white/80 dark:border-slate-700/60 px-3.5 py-2.5">
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Annual Prem.
              </div>
              <div className="text-sm font-bold text-slate-900 dark:text-white font-mono tabular-nums mt-0.5">
                {formatINR(metrics.totalAnnualPremium, false, masked)}
              </div>
            </div>
            <div className="rounded-2xl bg-white/75 dark:bg-slate-900/65 backdrop-blur border border-white/80 dark:border-slate-700/60 px-3.5 py-2.5">
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Monthly Eq.
              </div>
              <div className="text-sm font-bold text-slate-900 dark:text-white font-mono tabular-nums mt-0.5">
                {formatINR(metrics.monthlyEquivalent, false, masked)}
              </div>
            </div>
            <div className="rounded-2xl bg-white/75 dark:bg-slate-900/65 backdrop-blur border border-white/80 dark:border-slate-700/60 px-3.5 py-2.5">
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Policies
              </div>
              <div className="text-sm font-bold text-slate-900 dark:text-white font-mono tabular-nums mt-0.5">
                {policies.length}
              </div>
            </div>
            <div className="rounded-2xl bg-white/75 dark:bg-slate-900/65 backdrop-blur border border-white/80 dark:border-slate-700/60 px-3.5 py-2.5">
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Due ≤30d
              </div>
              <div
                className={`text-sm font-bold font-mono tabular-nums mt-0.5 ${
                  metrics.dueSoon30 > 0
                    ? 'text-amber-600 dark:text-amber-400'
                    : 'text-emerald-600 dark:text-emerald-400'
                }`}
              >
                {metrics.dueSoon30}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Add / Edit Policy Form */}
      {formOpen && (
        <form
          onSubmit={handleSavePolicy}
          className="nd-card bg-white/90 dark:bg-slate-900/90 border border-slate-200/80 dark:border-slate-800 rounded-[26px] p-5 sm:p-6 space-y-4"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              {editingId ? 'Edit Insurance Policy' : 'Add Insurance Policy'}
            </h3>
            <button
              type="button"
              onClick={() => {
                setFormOpen(false);
                resetForm();
              }}
              className="p-1.5 rounded-full text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              aria-label="Close policy form"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {QUICK_INSURER_CHIPS.map((chip) => (
              <button
                key={chip}
                type="button"
                onClick={() => setInsurer(chip)}
                className={`px-3 py-1 rounded-full text-[11px] font-medium border transition-colors ${
                  insurer === chip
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
                Policy Type
              </label>
              <select
                value={policyType}
                onChange={(e) => setPolicyType(e.target.value as InsurancePolicyType)}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
              >
                {POLICY_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                Insurer *
              </label>
              <input
                type="text"
                list="indian-insurers-list"
                value={insurer}
                onChange={(e) => setInsurer(e.target.value)}
                placeholder="e.g. HDFC Life"
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
                required
              />
              <datalist id="indian-insurers-list">
                {INDIAN_INSURERS.map((ins) => (
                  <option key={ins} value={ins} />
                ))}
              </datalist>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                Policy Name *
              </label>
              <input
                type="text"
                value={policyName}
                onChange={(e) => setPolicyName(e.target.value)}
                placeholder="e.g. Click 2 Protect Super"
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
                required
              />
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                Masked Policy Number
              </label>
              <input
                type="text"
                value={policyNumberMasked}
                onChange={(e) => setPolicyNumberMasked(e.target.value)}
                placeholder="e.g. XXXX-4821"
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs font-mono text-slate-900 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                Coverage Amount / Sum Insured (₹) *
              </label>
              <input
                type="number"
                min="1"
                value={coverageAmount}
                onChange={(e) => setCoverageAmount(e.target.value)}
                placeholder="10000000"
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs font-mono tabular-nums text-slate-900 dark:text-slate-100"
                required
              />
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                Premium Amount (₹) *
              </label>
              <input
                type="number"
                min="0"
                value={premiumAmount}
                onChange={(e) => setPremiumAmount(e.target.value)}
                placeholder="18500"
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs font-mono tabular-nums text-slate-900 dark:text-slate-100"
                required
              />
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                Premium Frequency
              </label>
              <select
                value={premiumFrequency}
                onChange={(e) => setPremiumFrequency(e.target.value as PremiumFrequency)}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
              >
                <option value="annual">Annual</option>
                <option value="half_yearly">Half-Yearly</option>
                <option value="quarterly">Quarterly</option>
                <option value="monthly">Monthly</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                Start Date
              </label>
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                Next Renewal Date *
              </label>
              <input
                type="date"
                value={renewalDate}
                onChange={(e) => setRenewalDate(e.target.value)}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
                required
              />
            </div>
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
              {editingId ? 'Save Changes' : 'Add Policy'}
            </button>
          </div>
        </form>
      )}

      {/* Analytics Row */}
      {policies.length > 0 && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="nd-card bg-white/85 dark:bg-slate-900/85 border border-slate-200/80 dark:border-slate-800 rounded-[26px] p-5 space-y-4">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Coverage Breakdown
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Sum insured distributed by policy type
              </p>
            </div>
            <DonutChart
              slices={metrics.donutSlices}
              centerLabel="Total Cover"
              centerValue={formatINRCompact(metrics.totalCoverage, masked)}
              masked={masked}
            />
          </div>

          <div className="nd-card bg-white/85 dark:bg-slate-900/85 border border-slate-200/80 dark:border-slate-800 rounded-[26px] p-5 space-y-4 flex flex-col justify-between">
            <div className="space-y-4">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  Protection &amp; Tax Reference
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Standard adequacy benchmarks and annualized deduction buckets
                </p>
              </div>

              {/* Term/Life adequacy */}
              <div className="rounded-2xl bg-slate-50/90 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800 p-3.5 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-800 dark:text-slate-200">
                    Term / Life Cover
                  </span>
                  <span className="font-mono tabular-nums font-bold text-sky-600 dark:text-sky-400">
                    {formatINRCompact(metrics.termLifeCover, masked)}
                  </span>
                </div>
                {metrics.recommendedTermCover > 0 ? (
                  <>
                    <div className="w-full h-2 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all ${
                          (metrics.termAdequacyPct || 0) >= 100
                            ? 'bg-emerald-500'
                            : (metrics.termAdequacyPct || 0) >= 60
                            ? 'bg-sky-500'
                            : 'bg-amber-500'
                        }`}
                        style={{ width: `${metrics.termAdequacyPct || 0}%` }}
                      />
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                      <span>10x annual income benchmark: {formatINRCompact(metrics.recommendedTermCover, masked)}</span>
                      <span className="font-semibold font-mono">{metrics.termAdequacyPct}%</span>
                    </div>
                  </>
                ) : (
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Record monthly income in Transactions or Budget to compare against the 10x income rule.
                  </p>
                )}
              </div>

              {/* Health cover */}
              <div className="rounded-2xl bg-slate-50/90 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800 p-3.5 flex items-center justify-between">
                <div>
                  <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                    Health Insurance Cover
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    {metrics.healthCover >= 1000000
                      ? 'Meets or exceeds ₹10 L family baseline'
                      : 'Common family baseline: ₹10 L'}
                  </div>
                </div>
                <span className="font-mono tabular-nums font-bold text-emerald-600 dark:text-emerald-400 text-sm">
                  {formatINRCompact(metrics.healthCover, masked)}
                </span>
              </div>

              {/* 80C / 80D Reference */}
              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-2xl bg-indigo-500/8 border border-indigo-500/20 px-3.5 py-2.5">
                  <div className="text-[10px] font-semibold uppercase tracking-wide text-indigo-700 dark:text-indigo-300">
                    Sec 80C (Life/Term)
                  </div>
                  <div className="text-sm font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
                    {formatINR(metrics.section80CPremium, false, masked)}
                  </div>
                  <div className="text-[10px] text-slate-500 dark:text-slate-400">Annualized prem.</div>
                </div>
                <div className="rounded-2xl bg-emerald-500/8 border border-emerald-500/20 px-3.5 py-2.5">
                  <div className="text-[10px] font-semibold uppercase tracking-wide text-emerald-700 dark:text-emerald-300">
                    Sec 80D (Health)
                  </div>
                  <div className="text-sm font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
                    {formatINR(metrics.section80DPremium, false, masked)}
                  </div>
                  <div className="text-[10px] text-slate-500 dark:text-slate-400">Annualized prem.</div>
                </div>
              </div>
            </div>

            <p className="text-[10px] text-slate-400">
              Tax and adequacy figures are informational references based on old-regime buckets and entered premiums.
            </p>
          </div>
        </div>
      )}

      {/* Filter Pills */}
      <div className="flex flex-wrap items-center gap-2">
        {(
          [
            { id: 'all', label: `All (${policies.length})` },
            ...POLICY_TYPES.map((t) => ({ id: t as PolicyFilter, label: t })),
            { id: 'due_soon', label: 'Due Soon (≤45d)' },
          ] as Array<{ id: PolicyFilter; label: string }>
        ).map((pill) => (
          <button
            key={pill.id}
            type="button"
            onClick={() => setFilter(pill.id)}
            className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition-colors ${
              filter === pill.id
                ? 'bg-[#111318] text-white dark:bg-slate-100 dark:text-slate-950'
                : 'bg-white/75 dark:bg-slate-900/70 text-slate-600 dark:text-slate-300 border border-slate-200/80 dark:border-slate-700 hover:border-slate-400'
            }`}
          >
            {pill.label}
          </button>
        ))}
      </div>

      {/* Policies List */}
      {filteredPolicies.length === 0 ? (
        <div className="nd-card bg-white/85 dark:bg-slate-900/80 border border-slate-200/80 dark:border-slate-800 rounded-[26px] p-10 text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-emerald-500/12 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mx-auto">
            <ShieldCheck className="w-6 h-6" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              {policies.length === 0
                ? 'No insurance policies tracked yet'
                : 'No policies match this filter'}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-sm mx-auto">
              Keep your Term, Health, Vehicle, and Home policies organized with coverage totals, annualized premiums, and renewal tracking.
            </p>
          </div>
          {policies.length === 0 && (
            <button
              type="button"
              onClick={openAddForm}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold bg-[#111318] text-white dark:bg-slate-100 dark:text-slate-950 hover:opacity-90"
            >
              <Plus className="w-3.5 h-3.5" />
              Add First Policy
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filteredPolicies.map((p) => {
            const daysLeft = daysUntilISO(p.renewalDate);
            const isOverdue = daysLeft !== null && daysLeft < 0;
            const isDue30 = daysLeft !== null && daysLeft >= 0 && daysLeft <= 30;
            const isDue45 = daysLeft !== null && daysLeft > 30 && daysLeft <= 45;
            const annPrem = annualizePremium(p.premiumAmount, p.premiumFrequency);
            const color = POLICY_COLORS[p.policyType];
            const isConfirmingDelete = confirmDeleteId === p.id;

            return (
              <div
                key={p.id}
                className="nd-card bg-white/85 dark:bg-slate-900/85 border border-slate-200/80 dark:border-slate-800 rounded-[26px] p-5 space-y-4 flex flex-col justify-between"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: color }}
                        />
                        <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                          {p.policyType} · {p.insurer}
                        </span>
                      </div>
                      <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 mt-1 truncate">
                        {p.policyName}
                      </h3>
                      <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                        Policy #{p.policyNumberMasked || 'XXXX'}
                      </div>
                    </div>

                    <span
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-semibold shrink-0 ${
                        isOverdue
                          ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                          : isDue30
                          ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                          : isDue45
                          ? 'bg-sky-500/15 text-sky-700 dark:text-sky-300'
                          : 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                      }`}
                    >
                      {isOverdue ? (
                        <>
                          <AlertTriangle className="w-3 h-3" />
                          Overdue ({Math.abs(daysLeft || 0)}d)
                        </>
                      ) : isDue30 || isDue45 ? (
                        <>
                          <CalendarClock className="w-3 h-3" />
                          Due in {daysLeft}d
                        </>
                      ) : (
                        'Active'
                      )}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-3 rounded-2xl bg-slate-50/90 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800 p-3">
                    <div>
                      <div className="text-[10px] text-slate-400 uppercase tracking-wide">
                        Sum Insured
                      </div>
                      <div className="text-lg font-extrabold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
                        {formatINRCompact(p.coverageAmount, masked)}
                      </div>
                      <div className="text-[10px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                        {formatINR(p.coverageAmount, false, masked)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-slate-400 uppercase tracking-wide">
                        Premium ({FREQUENCY_LABELS[p.premiumFrequency]})
                      </div>
                      <div className="text-lg font-extrabold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
                        {formatINR(p.premiumAmount, false, masked)}
                      </div>
                      <div className="text-[10px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                        {formatINR(annPrem, false, masked)} / yr
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                    <span>
                      Start:{' '}
                      <span className="font-mono text-slate-700 dark:text-slate-300">
                        {formatDateDDMMYYYY(p.startDate)}
                      </span>
                    </span>
                    <span>
                      Renewal:{' '}
                      <span
                        className={`font-mono font-semibold ${
                          isOverdue
                            ? 'text-rose-600 dark:text-rose-400'
                            : isDue30
                            ? 'text-amber-600 dark:text-amber-400'
                            : 'text-slate-800 dark:text-slate-200'
                        }`}
                      >
                        {formatDateDDMMYYYY(p.renewalDate)}
                      </span>
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => handleMarkRenewed(p.id)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] font-semibold bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20 transition-colors"
                  >
                    <RefreshCw className="w-3 h-3" />
                    Mark Renewed (+1 Yr)
                  </button>

                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => openEditForm(p)}
                      className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      Edit
                    </button>

                    {isConfirmingDelete ? (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleDeletePolicy(p.id)}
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
                        onClick={() => setConfirmDeleteId(p.id)}
                        className="inline-flex items-center gap-1 text-xs font-medium text-rose-600 dark:text-rose-400 hover:opacity-80"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Delete
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
