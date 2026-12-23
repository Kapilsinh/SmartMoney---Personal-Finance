import { useMemo, useState } from 'react';
import {
  ArrowDownUp,
  ArrowLeftRight,
  Baby,
  BadgePercent,
  Building2,
  Calculator,
  Check,
  Clock,
  Copy,
  Crown,
  Home,
  Landmark,
  Layers,
  PiggyBank,
  Receipt,
  RotateCcw,
  Search,
  ShieldCheck,
  Sparkles,
  Target,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import {
  calcCagrAndInflation,
  calcCompoundVsSimple,
  calcCostOfDelay,
  calcCrorepati,
  calcEmi,
  calcFd,
  calcGoalSipPlanner,
  calcGst,
  calcLumpsum,
  calcNps,
  calcPpf,
  calcRd,
  calcRentVsBuy,
  calcRetirement,
  calcRuleOf72,
  calcSip,
  calcSipLumpsumCombo,
  calcSsy,
  calcStepUpSip,
  calcStp,
  calcSwp,
} from '../utils/calculatorsMath';
import { formatINR, formatINRCompact } from '../utils/formatters';
import { DonutChart, TrendLineChart } from './Charts';
import { RulerDialSlider } from './RulerDialSlider';

export type CalculatorId =
  | 'sip'
  | 'stepup_sip'
  | 'sip_goal'
  | 'lumpsum'
  | 'swp'
  | 'sip_compare'
  | 'sip_lumpsum'
  | 'stp'
  | 'cost_of_delay'
  | 'crorepati'
  | 'retirement'
  | 'rule_of_72'
  | 'rent_vs_buy'
  | 'ssy'
  | 'emi'
  | 'fd'
  | 'rd'
  | 'ppf'
  | 'nps'
  | 'cagr'
  | 'interest'
  | 'gst';

type CalcCategory = 'all' | 'mf_sip' | 'finology' | 'deposits_govt' | 'loans_tax';

interface CalcCatalogItem {
  id: CalculatorId;
  name: string;
  shortDesc: string;
  category: Exclude<CalcCategory, 'all'>;
  icon: typeof Calculator;
}

const CALCULATOR_CATALOG: CalcCatalogItem[] = [
  {
    id: 'sip',
    name: 'SIP Calculator',
    shortDesc: 'Monthly mutual fund wealth & returns',
    category: 'mf_sip',
    icon: TrendingUp,
  },
  {
    id: 'stepup_sip',
    name: 'Step-Up SIP',
    shortDesc: 'Annual % SIP increment projection',
    category: 'mf_sip',
    icon: ArrowDownUp,
  },
  {
    id: 'sip_goal',
    name: 'SIP Goal Planner',
    shortDesc: 'Monthly SIP needed for a target corpus',
    category: 'mf_sip',
    icon: Target,
  },
  {
    id: 'lumpsum',
    name: 'Lumpsum Calculator',
    shortDesc: 'One-time mutual fund growth estimator',
    category: 'mf_sip',
    icon: Wallet,
  },
  {
    id: 'swp',
    name: 'SWP Calculator',
    shortDesc: 'Systematic monthly withdrawal & balance',
    category: 'mf_sip',
    icon: PiggyBank,
  },
  {
    id: 'sip_compare',
    name: 'SIP Compare',
    shortDesc: 'Compare up to 3 SIP scenarios side-by-side',
    category: 'mf_sip',
    icon: ArrowLeftRight,
  },
  {
    id: 'sip_lumpsum',
    name: 'SIP + Lumpsum',
    shortDesc: 'Combined initial corpus & monthly SIP',
    category: 'mf_sip',
    icon: Layers,
  },
  {
    id: 'stp',
    name: 'STP Calculator',
    shortDesc: 'Liquid to equity systematic transfer plan',
    category: 'mf_sip',
    icon: ArrowLeftRight,
  },
  {
    id: 'emi',
    name: 'EMI Calculator',
    shortDesc: 'Home, car & personal loan EMI breakdown',
    category: 'loans_tax',
    icon: Landmark,
  },
  {
    id: 'fd',
    name: 'FD Calculator',
    shortDesc: 'Fixed deposit maturity with compounding',
    category: 'deposits_govt',
    icon: Building2,
  },
  {
    id: 'rd',
    name: 'RD Calculator',
    shortDesc: 'Recurring deposit quarterly compounding',
    category: 'deposits_govt',
    icon: Building2,
  },
  {
    id: 'ppf',
    name: 'PPF Calculator',
    shortDesc: '15+ year tax-free Public Provident Fund',
    category: 'deposits_govt',
    icon: ShieldCheck,
  },
  {
    id: 'nps',
    name: 'NPS Calculator',
    shortDesc: 'Retirement corpus & monthly pension estimate',
    category: 'deposits_govt',
    icon: ShieldCheck,
  },
  {
    id: 'cagr',
    name: 'CAGR & Inflation',
    shortDesc: 'Annualized growth rate & purchasing power',
    category: 'loans_tax',
    icon: BadgePercent,
  },
  {
    id: 'interest',
    name: 'Compound / Simple',
    shortDesc: 'Compare simple vs compound interest',
    category: 'loans_tax',
    icon: Calculator,
  },
  {
    id: 'cost_of_delay',
    name: 'Cost of Delay',
    shortDesc: 'See the rupee loss of starting SIP later',
    category: 'finology',
    icon: Clock,
  },
  {
    id: 'crorepati',
    name: 'Crorepati Planner',
    shortDesc: 'Exact SIP needed to hit ₹1–10 Cr target',
    category: 'finology',
    icon: Crown,
  },
  {
    id: 'retirement',
    name: 'Retirement & FIRE',
    shortDesc: 'Inflation-adjusted retirement corpus & SIP',
    category: 'finology',
    icon: Sparkles,
  },
  {
    id: 'rule_of_72',
    name: 'Rule of 72',
    shortDesc: 'Exact money doubling & 10x time matrix',
    category: 'finology',
    icon: TrendingUp,
  },
  {
    id: 'rent_vs_buy',
    name: 'Rent vs Buy Home',
    shortDesc: 'Net wealth verdict: EMI vs investing diff',
    category: 'finology',
    icon: Home,
  },
  {
    id: 'ssy',
    name: 'Sukanya Samriddhi',
    shortDesc: 'Tax-free SSY daughter education corpus',
    category: 'deposits_govt',
    icon: Baby,
  },
  {
    id: 'gst',
    name: 'GST Calculator',
    shortDesc: 'Inclusive & exclusive CGST / SGST split',
    category: 'loans_tax',
    icon: Receipt,
  },
];

interface SliderNumberFieldProps {
  label: string;
  value: number;
  onChange: (val: number) => void;
  min: number;
  max: number;
  step?: number;
  prefix?: string;
  suffix?: string;
  presets?: { label: string; value: number }[];
}

function SliderNumberField(props: SliderNumberFieldProps) {
  return <RulerDialSlider {...props} />;
}

function sampleChartPoints(
  rows: { label: string; primary: number; secondary?: number }[],
  maxPoints = 10
) {
  if (rows.length <= maxPoints) return rows;
  const result: typeof rows = [];
  const step = (rows.length - 1) / (maxPoints - 1);
  for (let i = 0; i < maxPoints; i += 1) {
    const idx = Math.round(i * step);
    result.push(rows[idx]);
  }
  return result;
}

export function CalculatorsView({ initialCalc = 'sip' }: { initialCalc?: CalculatorId }) {
  const [activeCalc, setActiveCalc] = useState<CalculatorId>(initialCalc);
  const [categoryFilter, setCategoryFilter] = useState<CalcCategory>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [showSchedule, setShowSchedule] = useState(false);
  const [copiedSummary, setCopiedSummary] = useState(false);

  // 1. SIP state
  const [sipMonthly, setSipMonthly] = useState(10000);
  const [sipReturn, setSipReturn] = useState(12);
  const [sipYears, setSipYears] = useState(15);
  const [sipInflation, setSipInflation] = useState(0);

  // 2. Step-Up SIP state
  const [stepSipMonthly, setStepSipMonthly] = useState(10000);
  const [stepSipPct, setStepSipPct] = useState(10);
  const [stepSipReturn, setStepSipReturn] = useState(12);
  const [stepSipYears, setStepSipYears] = useState(15);

  // 3. SIP Goal Planner state
  const [goalTarget, setGoalTarget] = useState(5000000);
  const [goalReturn, setGoalReturn] = useState(12);
  const [goalYears, setGoalYears] = useState(12);
  const [goalInflation, setGoalInflation] = useState(6);

  // 4. Lumpsum state
  const [lumpPrincipal, setLumpPrincipal] = useState(250000);
  const [lumpReturn, setLumpReturn] = useState(12);
  const [lumpYears, setLumpYears] = useState(10);
  const [lumpInflation, setLumpInflation] = useState(0);

  // 5. SWP state
  const [swpCorpus, setSwpCorpus] = useState(2500000);
  const [swpMonthly, setSwpMonthly] = useState(20000);
  const [swpReturn, setSwpReturn] = useState(9);
  const [swpYears, setSwpYears] = useState(15);

  // 6. SIP Compare state (3 scenarios)
  const [cmpPlans, setCmpPlans] = useState([
    { name: 'Conservative', sip: 10000, stepUp: 0, rate: 10, years: 15 },
    { name: 'Balanced Step-Up', sip: 10000, stepUp: 10, rate: 12, years: 15 },
    { name: 'Aggressive Step-Up', sip: 15000, stepUp: 10, rate: 14, years: 15 },
  ]);

  // 7. SIP + Lumpsum Combo state
  const [comboLump, setComboLump] = useState(200000);
  const [comboSip, setComboSip] = useState(10000);
  const [comboStepUp, setComboStepUp] = useState(5);
  const [comboReturn, setComboReturn] = useState(12);
  const [comboYears, setComboYears] = useState(15);

  // 8. STP state
  const [stpCorpus, setStpCorpus] = useState(1000000);
  const [stpTransfer, setStpTransfer] = useState(25000);
  const [stpSourceRate, setStpSourceRate] = useState(6.5);
  const [stpTargetRate, setStpTargetRate] = useState(12);
  const [stpYears, setStpYears] = useState(5);

  // 9. EMI state
  const [emiPrincipal, setEmiPrincipal] = useState(3500000);
  const [emiRate, setEmiRate] = useState(8.6);
  const [emiYears, setEmiYears] = useState(20);

  // 10. FD state
  const [fdPrincipal, setFdPrincipal] = useState(500000);
  const [fdRate, setFdRate] = useState(7.25);
  const [fdYears, setFdYears] = useState(5);
  const [fdFreq, setFdFreq] = useState(4);

  // 11. RD state
  const [rdMonthly, setRdMonthly] = useState(5000);
  const [rdRate, setRdRate] = useState(7.1);
  const [rdMonths, setRdMonths] = useState(60);

  // 12. PPF state
  const [ppfYearly, setPpfYearly] = useState(150000);
  const [ppfRate, setPpfRate] = useState(7.1);
  const [ppfYears, setPpfYears] = useState(15);

  // 13. NPS state
  const [npsMonthly, setNpsMonthly] = useState(8000);
  const [npsReturn, setNpsReturn] = useState(10.5);
  const [npsAge, setNpsAge] = useState(30);
  const [npsRetireAge, setNpsRetireAge] = useState(60);
  const [npsAnnuityPct, setNpsAnnuityPct] = useState(40);
  const [npsAnnuityRate, setNpsAnnuityRate] = useState(6.5);

  // 14. CAGR & Inflation state
  const [cagrInitial, setCagrInitial] = useState(100000);
  const [cagrFinal, setCagrFinal] = useState(260000);
  const [cagrYears, setCagrYears] = useState(7);
  const [cagrInflation, setCagrInflation] = useState(6);

  // 15. Compound vs Simple state
  const [intPrincipal, setIntPrincipal] = useState(100000);
  const [intRate, setIntRate] = useState(10);
  const [intYears, setIntYears] = useState(10);
  const [intFreq, setIntFreq] = useState(1);

  // 16. GST state
  const [gstAmount, setGstAmount] = useState(10000);
  const [gstSlab, setGstSlab] = useState(18);
  const [gstMode, setGstMode] = useState<'exclusive' | 'inclusive'>('exclusive');

  // 17. Cost of Delay state
  const [delaySip, setDelaySip] = useState(10000);
  const [delayReturn, setDelayReturn] = useState(12);
  const [delayTotalYears, setDelayTotalYears] = useState(20);
  const [delayWaitYears, setDelayWaitYears] = useState(5);

  // 18. Crorepati Planner state
  const [croreTargetCr, setCroreTargetCr] = useState(1);
  const [croreCurrentAge, setCroreCurrentAge] = useState(30);
  const [croreTargetAge, setCroreTargetAge] = useState(50);
  const [croreExisting, setCroreExisting] = useState(200000);
  const [croreReturn, setCroreReturn] = useState(12);
  const [croreInflation, setCroreInflation] = useState(6);

  // 19. Retirement & FIRE state
  const [retAgeNow, setRetAgeNow] = useState(30);
  const [retAgeStop, setRetAgeStop] = useState(58);
  const [retLifeExp, setRetLifeExp] = useState(85);
  const [retMonthlyExp, setRetMonthlyExp] = useState(40000);
  const [retInflation, setRetInflation] = useState(6);
  const [retPreReturn, setRetPreReturn] = useState(12);
  const [retPostReturn, setRetPostReturn] = useState(8);
  const [retExisting, setRetExisting] = useState(300000);

  // 20. Rule of 72 state
  const [ruleRate, setRuleRate] = useState(12);
  const [rulePrincipal, setRulePrincipal] = useState(100000);

  // 21. Rent vs Buy state
  const [rvbPrice, setRvbPrice] = useState(6000000);
  const [rvbDpPct, setRvbDpPct] = useState(20);
  const [rvbLoanRate, setRvbLoanRate] = useState(8.75);
  const [rvbTenure, setRvbTenure] = useState(20);
  const [rvbRent, setRvbRent] = useState(22000);
  const [rvbRentEsc, setRvbRentEsc] = useState(5);
  const [rvbPropApp, setRvbPropApp] = useState(6);
  const [rvbInvestRate, setRvbInvestRate] = useState(12);
  const [rvbHorizon, setRvbHorizon] = useState(15);

  // 22. Sukanya Samriddhi Yojana (SSY) state
  const [ssyYearly, setSsyYearly] = useState(150000);
  const [ssyGirlAge, setSsyGirlAge] = useState(3);
  const [ssyRate, setSsyRate] = useState(8.2);

  const filteredCatalog = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return CALCULATOR_CATALOG.filter((item) => {
      if (categoryFilter !== 'all' && item.category !== categoryFilter) return false;
      if (q && !item.name.toLowerCase().includes(q) && !item.shortDesc.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [categoryFilter, searchQuery]);

  const activeMeta = CALCULATOR_CATALOG.find((c) => c.id === activeCalc) || CALCULATOR_CATALOG[0];

  // Derived calculator results
  const sipOut = useMemo(
    () => calcSip(sipMonthly, sipReturn, sipYears, sipInflation),
    [sipMonthly, sipReturn, sipYears, sipInflation]
  );
  const stepUpOut = useMemo(
    () => calcStepUpSip(stepSipMonthly, stepSipPct, stepSipReturn, stepSipYears),
    [stepSipMonthly, stepSipPct, stepSipReturn, stepSipYears]
  );
  const goalOut = useMemo(
    () => calcGoalSipPlanner(goalTarget, goalReturn, goalYears, goalInflation),
    [goalTarget, goalReturn, goalYears, goalInflation]
  );
  const lumpOut = useMemo(
    () => calcLumpsum(lumpPrincipal, lumpReturn, lumpYears, lumpInflation),
    [lumpPrincipal, lumpReturn, lumpYears, lumpInflation]
  );
  const swpOut = useMemo(
    () => calcSwp(swpCorpus, swpMonthly, swpReturn, swpYears),
    [swpCorpus, swpMonthly, swpReturn, swpYears]
  );
  const cmpOut = useMemo(
    () =>
      cmpPlans.map((p) => ({
        ...p,
        result: calcStepUpSip(p.sip, p.stepUp, p.rate, p.years),
      })),
    [cmpPlans]
  );
  const comboOut = useMemo(
    () => calcSipLumpsumCombo(comboLump, comboSip, comboReturn, comboYears, comboStepUp),
    [comboLump, comboSip, comboReturn, comboYears, comboStepUp]
  );
  const stpOut = useMemo(
    () => calcStp(stpCorpus, stpTransfer, stpSourceRate, stpTargetRate, stpYears),
    [stpCorpus, stpTransfer, stpSourceRate, stpTargetRate, stpYears]
  );
  const emiOut = useMemo(
    () => calcEmi(emiPrincipal, emiRate, emiYears * 12),
    [emiPrincipal, emiRate, emiYears]
  );
  const fdOut = useMemo(
    () => calcFd(fdPrincipal, fdRate, fdYears, fdFreq),
    [fdPrincipal, fdRate, fdYears, fdFreq]
  );
  const rdOut = useMemo(
    () => calcRd(rdMonthly, rdRate, rdMonths),
    [rdMonthly, rdRate, rdMonths]
  );
  const ppfOut = useMemo(
    () => calcPpf(ppfYearly, ppfRate, ppfYears),
    [ppfYearly, ppfRate, ppfYears]
  );
  const npsOut = useMemo(
    () => calcNps(npsMonthly, npsReturn, npsAge, npsRetireAge, npsAnnuityPct, npsAnnuityRate),
    [npsMonthly, npsReturn, npsAge, npsRetireAge, npsAnnuityPct, npsAnnuityRate]
  );
  const cagrOut = useMemo(
    () => calcCagrAndInflation(cagrInitial, cagrFinal, cagrYears, cagrInflation),
    [cagrInitial, cagrFinal, cagrYears, cagrInflation]
  );
  const intOut = useMemo(
    () => calcCompoundVsSimple(intPrincipal, intRate, intYears, intFreq),
    [intPrincipal, intRate, intYears, intFreq]
  );
  const gstOut = useMemo(
    () => calcGst(gstAmount, gstSlab, gstMode),
    [gstAmount, gstSlab, gstMode]
  );
  const delayOut = useMemo(
    () => calcCostOfDelay(delaySip, delayReturn, delayTotalYears, delayWaitYears),
    [delaySip, delayReturn, delayTotalYears, delayWaitYears]
  );
  const croreOut = useMemo(
    () =>
      calcCrorepati(
        croreTargetCr,
        croreCurrentAge,
        croreTargetAge,
        croreExisting,
        croreReturn,
        croreInflation
      ),
    [croreTargetCr, croreCurrentAge, croreTargetAge, croreExisting, croreReturn, croreInflation]
  );
  const retOut = useMemo(
    () =>
      calcRetirement(
        retAgeNow,
        retAgeStop,
        retLifeExp,
        retMonthlyExp,
        retInflation,
        retPreReturn,
        retPostReturn,
        retExisting
      ),
    [
      retAgeNow,
      retAgeStop,
      retLifeExp,
      retMonthlyExp,
      retInflation,
      retPreReturn,
      retPostReturn,
      retExisting,
    ]
  );
  const ruleOut = useMemo(
    () => calcRuleOf72(ruleRate, rulePrincipal),
    [ruleRate, rulePrincipal]
  );
  const rvbOut = useMemo(
    () =>
      calcRentVsBuy(
        rvbPrice,
        rvbDpPct,
        rvbLoanRate,
        rvbTenure,
        rvbRent,
        rvbRentEsc,
        rvbPropApp,
        rvbInvestRate,
        rvbHorizon
      ),
    [
      rvbPrice,
      rvbDpPct,
      rvbLoanRate,
      rvbTenure,
      rvbRent,
      rvbRentEsc,
      rvbPropApp,
      rvbInvestRate,
      rvbHorizon,
    ]
  );
  const ssyOut = useMemo(
    () => calcSsy(ssyYearly, ssyGirlAge, ssyRate),
    [ssyYearly, ssyGirlAge, ssyRate]
  );

  const handleResetActive = () => {
    switch (activeCalc) {
      case 'sip':
        setSipMonthly(10000);
        setSipReturn(12);
        setSipYears(15);
        setSipInflation(0);
        break;
      case 'stepup_sip':
        setStepSipMonthly(10000);
        setStepSipPct(10);
        setStepSipReturn(12);
        setStepSipYears(15);
        break;
      case 'sip_goal':
        setGoalTarget(5000000);
        setGoalReturn(12);
        setGoalYears(12);
        setGoalInflation(6);
        break;
      case 'lumpsum':
        setLumpPrincipal(250000);
        setLumpReturn(12);
        setLumpYears(10);
        setLumpInflation(0);
        break;
      case 'swp':
        setSwpCorpus(2500000);
        setSwpMonthly(20000);
        setSwpReturn(9);
        setSwpYears(15);
        break;
      case 'sip_compare':
        setCmpPlans([
          { name: 'Conservative', sip: 10000, stepUp: 0, rate: 10, years: 15 },
          { name: 'Balanced Step-Up', sip: 10000, stepUp: 10, rate: 12, years: 15 },
          { name: 'Aggressive Step-Up', sip: 15000, stepUp: 10, rate: 14, years: 15 },
        ]);
        break;
      case 'sip_lumpsum':
        setComboLump(200000);
        setComboSip(10000);
        setComboStepUp(5);
        setComboReturn(12);
        setComboYears(15);
        break;
      case 'stp':
        setStpCorpus(1000000);
        setStpTransfer(25000);
        setStpSourceRate(6.5);
        setStpTargetRate(12);
        setStpYears(5);
        break;
      case 'emi':
        setEmiPrincipal(3500000);
        setEmiRate(8.6);
        setEmiYears(20);
        break;
      case 'fd':
        setFdPrincipal(500000);
        setFdRate(7.25);
        setFdYears(5);
        setFdFreq(4);
        break;
      case 'rd':
        setRdMonthly(5000);
        setRdRate(7.1);
        setRdMonths(60);
        break;
      case 'ppf':
        setPpfYearly(150000);
        setPpfRate(7.1);
        setPpfYears(15);
        break;
      case 'nps':
        setNpsMonthly(8000);
        setNpsReturn(10.5);
        setNpsAge(30);
        setNpsRetireAge(60);
        setNpsAnnuityPct(40);
        setNpsAnnuityRate(6.5);
        break;
      case 'cagr':
        setCagrInitial(100000);
        setCagrFinal(260000);
        setCagrYears(7);
        setCagrInflation(6);
        break;
      case 'interest':
        setIntPrincipal(100000);
        setIntRate(10);
        setIntYears(10);
        setIntFreq(1);
        break;
      case 'gst':
        setGstAmount(10000);
        setGstSlab(18);
        setGstMode('exclusive');
        break;
      case 'cost_of_delay':
        setDelaySip(10000);
        setDelayReturn(12);
        setDelayTotalYears(20);
        setDelayWaitYears(5);
        break;
      case 'crorepati':
        setCroreTargetCr(1);
        setCroreCurrentAge(30);
        setCroreTargetAge(50);
        setCroreExisting(200000);
        setCroreReturn(12);
        setCroreInflation(6);
        break;
      case 'retirement':
        setRetAgeNow(30);
        setRetAgeStop(58);
        setRetLifeExp(85);
        setRetMonthlyExp(40000);
        setRetInflation(6);
        setRetPreReturn(12);
        setRetPostReturn(8);
        setRetExisting(300000);
        break;
      case 'rule_of_72':
        setRuleRate(12);
        setRulePrincipal(100000);
        break;
      case 'rent_vs_buy':
        setRvbPrice(6000000);
        setRvbDpPct(20);
        setRvbLoanRate(8.75);
        setRvbTenure(20);
        setRvbRent(22000);
        setRvbRentEsc(5);
        setRvbPropApp(6);
        setRvbInvestRate(12);
        setRvbHorizon(15);
        break;
      case 'ssy':
        setSsyYearly(150000);
        setSsyGirlAge(3);
        setSsyRate(8.2);
        break;
    }
  };

  const buildCopyText = (): string => {
    switch (activeCalc) {
      case 'sip':
        return `SmartMoney SIP Calculator · ₹${sipMonthly}/mo @ ${sipReturn}% for ${sipYears}Y -> Invested: ${formatINR(sipOut.totalInvested)} | Gain: ${formatINR(sipOut.estimatedGain)} | Maturity: ${formatINR(sipOut.maturityValue)}`;
      case 'stepup_sip':
        return `SmartMoney Step-Up SIP · Start ₹${stepSipMonthly}/mo (+${stepSipPct}%/yr) @ ${stepSipReturn}% for ${stepSipYears}Y -> Invested: ${formatINR(stepUpOut.totalInvested)} | Maturity: ${formatINR(stepUpOut.maturityValue)}`;
      case 'sip_goal':
        return `SmartMoney SIP Goal Planner · Target ${formatINR(goalOut.inflationAdjustedTarget)} in ${goalYears}Y @ ${goalReturn}% -> Monthly SIP Needed: ${formatINR(goalOut.requiredMonthlySip)}`;
      case 'lumpsum':
        return `SmartMoney Lumpsum · ${formatINR(lumpOut.investedAmount)} @ ${lumpReturn}% for ${lumpYears}Y -> Maturity: ${formatINR(lumpOut.maturityValue)} (Gain: ${formatINR(lumpOut.estimatedGain)})`;
      case 'swp':
        return `SmartMoney SWP · Corpus ${formatINR(swpOut.initialCorpus)}, Withdraw ${formatINR(swpMonthly)}/mo @ ${swpReturn}% for ${swpYears}Y -> Total Withdrawn: ${formatINR(swpOut.totalWithdrawn)} | Final Balance: ${formatINR(swpOut.finalBalance)}`;
      case 'emi':
        return `SmartMoney EMI · Loan ${formatINR(emiOut.principal)} @ ${emiRate}% for ${emiYears}Y -> Monthly EMI: ${formatINR(emiOut.monthlyEmi)} | Total Interest: ${formatINR(emiOut.totalInterest)} | Total Payment: ${formatINR(emiOut.totalPayment)}`;
      case 'fd':
        return `SmartMoney FD · ${formatINR(fdOut.totalDeposited)} @ ${fdRate}% for ${fdYears}Y -> Maturity: ${formatINR(fdOut.maturityValue)} (Interest: ${formatINR(fdOut.interestEarned)})`;
      case 'rd':
        return `SmartMoney RD · ${formatINR(rdMonthly)}/mo @ ${rdRate}% for ${rdMonths}M -> Maturity: ${formatINR(rdOut.maturityValue)} (Interest: ${formatINR(rdOut.interestEarned)})`;
      case 'ppf':
        return `SmartMoney PPF · ${formatINR(ppfYearly)}/yr @ ${ppfRate}% for ${ppfYears}Y -> Maturity: ${formatINR(ppfOut.maturityValue)} (Interest: ${formatINR(ppfOut.interestEarned)})`;
      case 'nps':
        return `SmartMoney NPS · ${formatINR(npsMonthly)}/mo (Age ${npsAge}-${npsRetireAge}) @ ${npsReturn}% -> Corpus: ${formatINR(npsOut.totalCorpus)} | Est. Monthly Pension: ${formatINR(npsOut.estimatedMonthlyPension)}`;
      case 'gst':
        return `SmartMoney GST (${gstSlab}% ${gstMode}) · Base: ${formatINR(gstOut.baseAmount)} | GST: ${formatINR(gstOut.gstAmount)} | Total: ${formatINR(gstOut.totalAmount)}`;
      case 'cost_of_delay':
        return `SmartMoney Cost of Delay · Waiting ${delayWaitYears}Y on ₹${delaySip}/mo SIP @ ${delayReturn}% costs ${formatINR(delayOut.costOfDelay)}!`;
      case 'crorepati':
        return `SmartMoney Crorepati Planner · Target ₹${croreTargetCr} Cr by Age ${croreTargetAge} (Inflation Adj: ${formatINR(croreOut.inflationAdjustedTarget)}) -> Monthly SIP Needed: ${formatINR(croreOut.requiredMonthlySip)}`;
      case 'retirement':
        return `SmartMoney Retirement Planner · Retire at ${retAgeStop} -> Corpus Needed: ${formatINR(retOut.requiredCorpus)} | Monthly SIP Needed: ${formatINR(retOut.monthlySipNeeded)}`;
      case 'rule_of_72':
        return `SmartMoney Rule of 72 @ ${ruleRate}% -> Doubles in ${ruleOut.exactDoublingYears} yrs (Rule of 72: ${ruleOut.ruleOf72Years} yrs)`;
      case 'rent_vs_buy':
        return `SmartMoney Rent vs Buy (${rvbHorizon}Y) · Buy Wealth: ${formatINR(rvbOut.buyNetWealth)} vs Rent Wealth: ${formatINR(rvbOut.rentInvestmentCorpus)} -> Verdict: ${rvbOut.winner.toUpperCase()}`;
      case 'ssy':
        return `SmartMoney SSY · ₹${ssyYearly}/yr @ ${ssyRate}% -> Maturity at Age ${ssyOut.maturityAge}: ${formatINR(ssyOut.maturityValue)}`;
      default:
        return `SmartMoney ${activeMeta.name} summary generated.`;
    }
  };

  const handleCopySummary = async () => {
    try {
      await navigator.clipboard.writeText(buildCopyText());
      setCopiedSummary(true);
      setTimeout(() => setCopiedSummary(false), 1800);
    } catch {
      // Clipboard blocked
    }
  };

  // Standard 2-slice Donut + TrendLine helper for standard growth calculators
  const standardScheduleAndSummary = useMemo(() => {
    switch (activeCalc) {
      case 'sip':
        return {
          kpis: [
            { label: 'Maturity Value', value: formatINR(sipOut.maturityValue), tone: 'emerald' },
            { label: 'Total Invested', value: formatINR(sipOut.totalInvested), tone: 'slate' },
            { label: 'Wealth Gain', value: formatINR(sipOut.estimatedGain), tone: 'sky' },
            ...(sipInflation > 0
              ? [
                  {
                    label: "Today's Value (Inflation Adj.)",
                    value: formatINR(sipOut.inflationAdjustedValue),
                    tone: 'amber',
                  },
                ]
              : []),
          ],
          donut: [
            { label: 'Total Invested', value: sipOut.totalInvested, color: '#64748b' },
            { label: 'Estimated Gain', value: sipOut.estimatedGain, color: '#059669' },
          ],
          centerLabel: 'Maturity',
          centerValue: formatINRCompact(sipOut.maturityValue),
          rows: sipOut.yearlySchedule,
          colLabels: ['Year', 'Total Invested', 'Est. Gain', 'Portfolio Value'],
        };
      case 'stepup_sip':
        return {
          kpis: [
            { label: 'Step-Up Maturity', value: formatINR(stepUpOut.maturityValue), tone: 'emerald' },
            { label: 'Total Invested', value: formatINR(stepUpOut.totalInvested), tone: 'slate' },
            { label: 'Extra vs Flat SIP', value: `+${formatINR(stepUpOut.stepUpAdvantage)}`, tone: 'sky' },
            { label: 'Final Year SIP/mo', value: formatINR(stepUpOut.finalMonthlySip), tone: 'slate' },
          ],
          donut: [
            { label: 'Total Invested', value: stepUpOut.totalInvested, color: '#64748b' },
            { label: 'Estimated Gain', value: stepUpOut.estimatedGain, color: '#059669' },
          ],
          centerLabel: 'Maturity',
          centerValue: formatINRCompact(stepUpOut.maturityValue),
          rows: stepUpOut.yearlySchedule,
          colLabels: ['Year', 'Total Invested', 'Est. Gain', 'Portfolio Value'],
        };
      case 'sip_goal':
        return {
          kpis: [
            { label: 'Required Monthly SIP', value: formatINR(goalOut.requiredMonthlySip), tone: 'emerald' },
            { label: 'Lumpsum Needed Today', value: formatINR(goalOut.requiredLumpsumToday), tone: 'sky' },
            {
              label: goalInflation > 0 ? 'Inflation-Adj. Target' : 'Target Corpus',
              value: formatINR(goalOut.inflationAdjustedTarget),
              tone: 'slate',
            },
            { label: 'Total SIP Invested', value: formatINR(goalOut.totalSipInvested), tone: 'slate' },
          ],
          donut: [
            { label: 'SIP Invested', value: goalOut.totalSipInvested, color: '#64748b' },
            { label: 'Wealth Gain', value: goalOut.estimatedWealthGain, color: '#059669' },
          ],
          centerLabel: 'Target',
          centerValue: formatINRCompact(goalOut.inflationAdjustedTarget),
          rows: goalOut.yearlySchedule,
          colLabels: ['Year', 'Total Invested', 'Est. Gain', 'Projected Value'],
        };
      case 'lumpsum':
        return {
          kpis: [
            { label: 'Maturity Value', value: formatINR(lumpOut.maturityValue), tone: 'emerald' },
            { label: 'One-Time Invested', value: formatINR(lumpOut.investedAmount), tone: 'slate' },
            { label: 'Wealth Gain', value: formatINR(lumpOut.estimatedGain), tone: 'sky' },
            ...(lumpInflation > 0
              ? [
                  {
                    label: "Today's Value (Inflation Adj.)",
                    value: formatINR(lumpOut.inflationAdjustedValue),
                    tone: 'amber',
                  },
                ]
              : []),
          ],
          donut: [
            { label: 'Invested', value: lumpOut.investedAmount, color: '#64748b' },
            { label: 'Estimated Gain', value: lumpOut.estimatedGain, color: '#059669' },
          ],
          centerLabel: 'Maturity',
          centerValue: formatINRCompact(lumpOut.maturityValue),
          rows: lumpOut.yearlySchedule,
          colLabels: ['Year', 'Invested', 'Est. Gain', 'Maturity Value'],
        };
      case 'sip_lumpsum':
        return {
          kpis: [
            { label: 'Combined Maturity', value: formatINR(comboOut.combinedMaturity), tone: 'emerald' },
            { label: 'Total Invested', value: formatINR(comboOut.totalInvested), tone: 'slate' },
            { label: 'Lumpsum Portion', value: formatINR(comboOut.lumpsumMaturity), tone: 'sky' },
            { label: 'SIP Portion', value: formatINR(comboOut.sipMaturity), tone: 'slate' },
          ],
          donut: [
            { label: 'Total Invested', value: comboOut.totalInvested, color: '#64748b' },
            { label: 'Wealth Gain', value: comboOut.estimatedGain, color: '#059669' },
          ],
          centerLabel: 'Combined',
          centerValue: formatINRCompact(comboOut.combinedMaturity),
          rows: comboOut.yearlySchedule,
          colLabels: ['Year', 'Total Invested', 'Est. Gain', 'Combined Value'],
        };
      case 'stp':
        return {
          kpis: [
            { label: 'Combined Value', value: formatINR(stpOut.combinedValue), tone: 'emerald' },
            { label: 'Equity Fund Value', value: formatINR(stpOut.targetEquityValue), tone: 'sky' },
            { label: 'Source Liquid Left', value: formatINR(stpOut.sourceRemaining), tone: 'slate' },
            { label: 'Total Gain', value: formatINR(stpOut.totalGain), tone: 'emerald' },
          ],
          donut: [
            { label: 'Initial Corpus', value: stpOut.initialCorpus, color: '#64748b' },
            { label: 'Total Gain', value: stpOut.totalGain, color: '#059669' },
          ],
          centerLabel: 'Total',
          centerValue: formatINRCompact(stpOut.combinedValue),
          rows: stpOut.yearlySchedule,
          colLabels: ['Year', 'Initial Corpus', 'Gain', 'Combined Value'],
        };
      case 'fd':
        return {
          kpis: [
            { label: 'Maturity Amount', value: formatINR(fdOut.maturityValue), tone: 'emerald' },
            { label: 'Principal Deposited', value: formatINR(fdOut.totalDeposited), tone: 'slate' },
            { label: 'Interest Earned', value: formatINR(fdOut.interestEarned), tone: 'sky' },
          ],
          donut: [
            { label: 'Principal', value: fdOut.totalDeposited, color: '#64748b' },
            { label: 'Interest Earned', value: fdOut.interestEarned, color: '#0284c7' },
          ],
          centerLabel: 'FD Maturity',
          centerValue: formatINRCompact(fdOut.maturityValue),
          rows: fdOut.yearlySchedule,
          colLabels: ['Year', 'Principal', 'Interest', 'Closing Value'],
        };
      case 'rd':
        return {
          kpis: [
            { label: 'Maturity Amount', value: formatINR(rdOut.maturityValue), tone: 'emerald' },
            { label: 'Total Deposited', value: formatINR(rdOut.totalDeposited), tone: 'slate' },
            { label: 'Interest Earned', value: formatINR(rdOut.interestEarned), tone: 'sky' },
          ],
          donut: [
            { label: 'Deposited', value: rdOut.totalDeposited, color: '#64748b' },
            { label: 'Interest Earned', value: rdOut.interestEarned, color: '#0284c7' },
          ],
          centerLabel: 'RD Maturity',
          centerValue: formatINRCompact(rdOut.maturityValue),
          rows: rdOut.yearlySchedule,
          colLabels: ['Year', 'Deposited', 'Interest', 'Closing Value'],
        };
      case 'ppf':
        return {
          kpis: [
            { label: 'PPF Maturity Value', value: formatINR(ppfOut.maturityValue), tone: 'emerald' },
            { label: 'Total Deposited', value: formatINR(ppfOut.totalDeposited), tone: 'slate' },
            { label: 'Tax-Free Interest', value: formatINR(ppfOut.interestEarned), tone: 'sky' },
          ],
          donut: [
            { label: 'Deposited', value: ppfOut.totalDeposited, color: '#64748b' },
            { label: 'Tax-Free Interest', value: ppfOut.interestEarned, color: '#059669' },
          ],
          centerLabel: 'PPF Value',
          centerValue: formatINRCompact(ppfOut.maturityValue),
          rows: ppfOut.yearlySchedule,
          colLabels: ['Year', 'Deposited', 'Interest Earned', 'Balance'],
        };
      case 'nps':
        return {
          kpis: [
            { label: 'Total Corpus', value: formatINR(npsOut.totalCorpus), tone: 'emerald' },
            { label: 'Est. Monthly Pension', value: formatINR(npsOut.estimatedMonthlyPension), tone: 'sky' },
            { label: 'Tax-Free Lumpsum', value: formatINR(npsOut.lumpsumWithdrawal), tone: 'slate' },
            { label: 'Annuity Corpus', value: formatINR(npsOut.annuityCorpus), tone: 'slate' },
          ],
          donut: [
            { label: 'Total Invested', value: npsOut.totalInvested, color: '#64748b' },
            { label: 'Wealth Gain', value: npsOut.wealthGain, color: '#059669' },
          ],
          centerLabel: 'Corpus',
          centerValue: formatINRCompact(npsOut.totalCorpus),
          rows: npsOut.yearlySchedule,
          colLabels: ['Year', 'Invested', 'Wealth Gain', 'Total Corpus'],
        };
      case 'interest':
        return {
          kpis: [
            { label: 'Compound Maturity', value: formatINR(intOut.compoundTotal), tone: 'emerald' },
            { label: 'Simple Maturity', value: formatINR(intOut.simpleTotal), tone: 'slate' },
            { label: 'Compounding Advantage', value: `+${formatINR(intOut.compoundingEdge)}`, tone: 'sky' },
            { label: 'Compound Interest', value: formatINR(intOut.compoundInterest), tone: 'slate' },
          ],
          donut: [
            { label: 'Principal', value: intOut.principal, color: '#64748b' },
            { label: 'Compound Interest', value: intOut.compoundInterest, color: '#059669' },
          ],
          centerLabel: 'Compound',
          centerValue: formatINRCompact(intOut.compoundTotal),
          rows: intOut.yearlySchedule,
          colLabels: ['Year', 'Principal', 'Compound Int.', 'Balance'],
        };
      case 'ssy':
        return {
          kpis: [
            { label: `Maturity (Age ${ssyOut.maturityAge})`, value: formatINR(ssyOut.maturityValue), tone: 'emerald' },
            { label: 'Total Deposited (15Y)', value: formatINR(ssyOut.totalDeposited), tone: 'slate' },
            { label: 'Tax-Free Interest (EEE)', value: formatINR(ssyOut.interestEarned), tone: 'sky' },
          ],
          donut: [
            { label: 'Deposited', value: ssyOut.totalDeposited, color: '#64748b' },
            { label: 'Tax-Free Interest', value: ssyOut.interestEarned, color: '#059669' },
          ],
          centerLabel: 'SSY Maturity',
          centerValue: formatINRCompact(ssyOut.maturityValue),
          rows: ssyOut.yearlySchedule,
          colLabels: ['Year', 'Deposited', 'Interest Earned', 'Balance'],
        };
      default:
        return null;
    }
  }, [
    activeCalc,
    sipOut,
    sipInflation,
    stepUpOut,
    goalOut,
    goalInflation,
    lumpOut,
    lumpInflation,
    comboOut,
    stpOut,
    fdOut,
    rdOut,
    ppfOut,
    npsOut,
    intOut,
    ssyOut,
  ]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100">
            Financial &amp; Investment Calculators
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            22 Indian calculators · Horizontal ruler tick-dials · SIP, Finology Picks (Delay, Crorepati, FIRE, Rent vs Buy, Rule of 72), SSY, EMI, FD &amp; GST
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Find calculator..."
              className="pl-8 pr-3 py-2 rounded-full border border-black/10 dark:border-white/10 bg-white/90 dark:bg-slate-900 text-xs w-44 focus:outline-none focus:border-emerald-600"
            />
          </div>
          <div className="flex flex-wrap items-center gap-1 p-1 bg-white/75 dark:bg-slate-800/80 border border-black/6 dark:border-white/10 rounded-full">
            {(
              [
                { id: 'all', label: 'All (22)' },
                { id: 'finology', label: 'Finology Picks' },
                { id: 'mf_sip', label: 'SIP & MF' },
                { id: 'deposits_govt', label: 'Deposits & Govt' },
                { id: 'loans_tax', label: 'Loans & Tax' },
              ] as const
            ).map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setCategoryFilter(cat.id)}
                className={`px-3 py-1.5 rounded-full text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  categoryFilter === cat.id
                    ? 'bg-[#111318] dark:bg-slate-100 text-white dark:text-[#111318] shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Calculator Picker Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5">
        {filteredCatalog.map((item) => {
          const Icon = item.icon;
          const isSelected = activeCalc === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setActiveCalc(item.id);
                setShowSchedule(false);
              }}
              className={`p-3.5 rounded-2xl border text-left transition-all flex items-start gap-3 ${
                isSelected
                  ? 'border-[#111318] bg-[#111318] dark:border-slate-100 dark:bg-slate-100 text-white dark:text-[#111318] shadow-sm'
                  : 'border-black/6 dark:border-white/10 bg-white/85 dark:bg-slate-900/75 hover:bg-white dark:hover:bg-slate-800/80 text-slate-800 dark:text-slate-200 shadow-2xs'
              }`}
            >
              <div
                className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                  isSelected
                    ? 'bg-emerald-500 text-white'
                    : 'bg-sky-50 dark:bg-slate-800 text-sky-700 dark:text-sky-300'
                }`}
              >
                <Icon className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-bold truncate">{item.name}</div>
                <div
                  className={`text-[11px] line-clamp-1 mt-0.5 ${
                    isSelected
                      ? 'text-slate-300 dark:text-slate-600'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {item.shortDesc}
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {/* Active Calculator Workspace */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
              {activeMeta.name}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {activeMeta.shortDesc}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleResetActive}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset
            </button>
            <button
              type="button"
              onClick={handleCopySummary}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold"
            >
              {copiedSummary ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              {copiedSummary ? 'Copied' : 'Copy Result'}
            </button>
          </div>
        </div>

        {/* Special Wide Layout: SIP Compare */}
        {activeCalc === 'sip_compare' ? (
          <div className="space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {cmpOut.map((plan, idx) => (
                <div
                  key={plan.name}
                  className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 space-y-3"
                >
                  <input
                    type="text"
                    value={plan.name}
                    onChange={(e) => {
                      const next = [...cmpPlans];
                      next[idx] = { ...plan, name: e.target.value };
                      setCmpPlans(next);
                    }}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold"
                  />
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div>
                      <label className="text-[11px] text-slate-500 block mb-1">Monthly SIP (₹)</label>
                      <input
                        type="number"
                        value={plan.sip}
                        onChange={(e) => {
                          const next = [...cmpPlans];
                          next[idx] = { ...plan, sip: Math.max(0, Number(e.target.value)) };
                          setCmpPlans(next);
                        }}
                        className="w-full px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] text-slate-500 block mb-1">Step-Up (% p.a)</label>
                      <input
                        type="number"
                        value={plan.stepUp}
                        onChange={(e) => {
                          const next = [...cmpPlans];
                          next[idx] = { ...plan, stepUp: Math.max(0, Number(e.target.value)) };
                          setCmpPlans(next);
                        }}
                        className="w-full px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] text-slate-500 block mb-1">Return (% p.a)</label>
                      <input
                        type="number"
                        step="0.5"
                        value={plan.rate}
                        onChange={(e) => {
                          const next = [...cmpPlans];
                          next[idx] = { ...plan, rate: Math.max(0, Number(e.target.value)) };
                          setCmpPlans(next);
                        }}
                        className="w-full px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] text-slate-500 block mb-1">Tenure (Years)</label>
                      <input
                        type="number"
                        min="1"
                        max="45"
                        value={plan.years}
                        onChange={(e) => {
                          const next = [...cmpPlans];
                          next[idx] = { ...plan, years: Math.max(1, Number(e.target.value)) };
                          setCmpPlans(next);
                        }}
                        className="w-full px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono"
                      />
                    </div>
                  </div>
                  <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-1 text-xs">
                    <div className="flex justify-between">
                      <span className="text-slate-500">Invested</span>
                      <span className="font-mono tabular-nums font-medium">
                        {formatINR(plan.result.totalInvested)}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Est. Gain</span>
                      <span className="font-mono tabular-nums text-sky-700 dark:text-sky-400 font-medium">
                        {formatINR(plan.result.estimatedGain)}
                      </span>
                    </div>
                    <div className="flex justify-between pt-1">
                      <span className="font-semibold text-slate-800 dark:text-slate-200">
                        Maturity
                      </span>
                      <span className="font-mono tabular-nums font-bold text-emerald-700 dark:text-emerald-400">
                        {formatINR(plan.result.maturityValue)}
                      </span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* LEFT: INPUT CONTROLS */}
            <div className="lg:col-span-5 space-y-5">
              {activeCalc === 'sip' && (
                <>
                  <SliderNumberField
                    label="Monthly SIP Amount"
                    value={sipMonthly}
                    onChange={setSipMonthly}
                    min={500}
                    max={200000}
                    step={500}
                    prefix="₹"
                    presets={[
                      { label: '₹5,000', value: 5000 },
                      { label: '₹10,000', value: 10000 },
                      { label: '₹25,000', value: 25000 },
                      { label: '₹50,000', value: 50000 },
                    ]}
                  />
                  <SliderNumberField
                    label="Expected Return Rate (p.a)"
                    value={sipReturn}
                    onChange={setSipReturn}
                    min={1}
                    max={30}
                    step={0.5}
                    suffix="%"
                  />
                  <SliderNumberField
                    label="Investment Period"
                    value={sipYears}
                    onChange={setSipYears}
                    min={1}
                    max={40}
                    step={1}
                    suffix="Yr"
                    presets={[
                      { label: '5Y', value: 5 },
                      { label: '10Y', value: 10 },
                      { label: '15Y', value: 15 },
                      { label: '20Y', value: 20 },
                    ]}
                  />
                  <SliderNumberField
                    label="Annual Inflation (Optional)"
                    value={sipInflation}
                    onChange={setSipInflation}
                    min={0}
                    max={15}
                    step={0.5}
                    suffix="%"
                  />
                </>
              )}

              {activeCalc === 'stepup_sip' && (
                <>
                  <SliderNumberField
                    label="Initial Monthly SIP"
                    value={stepSipMonthly}
                    onChange={setStepSipMonthly}
                    min={500}
                    max={200000}
                    step={500}
                    prefix="₹"
                  />
                  <SliderNumberField
                    label="Annual Step-Up Increment"
                    value={stepSipPct}
                    onChange={setStepSipPct}
                    min={0}
                    max={50}
                    step={1}
                    suffix="%"
                    presets={[
                      { label: '5%', value: 5 },
                      { label: '10%', value: 10 },
                      { label: '15%', value: 15 },
                    ]}
                  />
                  <SliderNumberField
                    label="Expected Return Rate (p.a)"
                    value={stepSipReturn}
                    onChange={setStepSipReturn}
                    min={1}
                    max={30}
                    step={0.5}
                    suffix="%"
                  />
                  <SliderNumberField
                    label="Investment Period"
                    value={stepSipYears}
                    onChange={setStepSipYears}
                    min={1}
                    max={40}
                    step={1}
                    suffix="Yr"
                  />
                </>
              )}

              {activeCalc === 'sip_goal' && (
                <>
                  <SliderNumberField
                    label="Target Financial Goal"
                    value={goalTarget}
                    onChange={setGoalTarget}
                    min={100000}
                    max={50000000}
                    step={100000}
                    prefix="₹"
                    presets={[
                      { label: '₹25L', value: 2500000 },
                      { label: '₹50L', value: 5000000 },
                      { label: '₹1 Cr', value: 10000000 },
                      { label: '₹2 Cr', value: 20000000 },
                    ]}
                  />
                  <SliderNumberField
                    label="Expected Return Rate (p.a)"
                    value={goalReturn}
                    onChange={setGoalReturn}
                    min={1}
                    max={25}
                    step={0.5}
                    suffix="%"
                  />
                  <SliderNumberField
                    label="Time Horizon"
                    value={goalYears}
                    onChange={setGoalYears}
                    min={1}
                    max={35}
                    step={1}
                    suffix="Yr"
                  />
                  <SliderNumberField
                    label="Expected Inflation (p.a)"
                    value={goalInflation}
                    onChange={setGoalInflation}
                    min={0}
                    max={15}
                    step={0.5}
                    suffix="%"
                  />
                </>
              )}

              {activeCalc === 'lumpsum' && (
                <>
                  <SliderNumberField
                    label="One-Time Investment"
                    value={lumpPrincipal}
                    onChange={setLumpPrincipal}
                    min={5000}
                    max={10000000}
                    step={5000}
                    prefix="₹"
                    presets={[
                      { label: '₹1L', value: 100000 },
                      { label: '₹5L', value: 500000 },
                      { label: '₹10L', value: 1000000 },
                    ]}
                  />
                  <SliderNumberField
                    label="Expected Return Rate (p.a)"
                    value={lumpReturn}
                    onChange={setLumpReturn}
                    min={1}
                    max={30}
                    step={0.5}
                    suffix="%"
                  />
                  <SliderNumberField
                    label="Investment Period"
                    value={lumpYears}
                    onChange={setLumpYears}
                    min={1}
                    max={40}
                    step={1}
                    suffix="Yr"
                  />
                  <SliderNumberField
                    label="Annual Inflation (Optional)"
                    value={lumpInflation}
                    onChange={setLumpInflation}
                    min={0}
                    max={15}
                    step={0.5}
                    suffix="%"
                  />
                </>
              )}

              {activeCalc === 'swp' && (
                <>
                  <SliderNumberField
                    label="Total Investment Corpus"
                    value={swpCorpus}
                    onChange={setSwpCorpus}
                    min={100000}
                    max={50000000}
                    step={50000}
                    prefix="₹"
                  />
                  <SliderNumberField
                    label="Monthly Withdrawal"
                    value={swpMonthly}
                    onChange={setSwpMonthly}
                    min={1000}
                    max={500000}
                    step={1000}
                    prefix="₹"
                  />
                  <SliderNumberField
                    label="Expected Return Rate (p.a)"
                    value={swpReturn}
                    onChange={setSwpReturn}
                    min={1}
                    max={20}
                    step={0.5}
                    suffix="%"
                  />
                  <SliderNumberField
                    label="Withdrawal Tenure"
                    value={swpYears}
                    onChange={setSwpYears}
                    min={1}
                    max={40}
                    step={1}
                    suffix="Yr"
                  />
                </>
              )}

              {activeCalc === 'sip_lumpsum' && (
                <>
                  <SliderNumberField
                    label="Initial Lumpsum Investment"
                    value={comboLump}
                    onChange={setComboLump}
                    min={0}
                    max={10000000}
                    step={10000}
                    prefix="₹"
                  />
                  <SliderNumberField
                    label="Ongoing Monthly SIP"
                    value={comboSip}
                    onChange={setComboSip}
                    min={0}
                    max={200000}
                    step={500}
                    prefix="₹"
                  />
                  <SliderNumberField
                    label="Annual SIP Step-Up"
                    value={comboStepUp}
                    onChange={setComboStepUp}
                    min={0}
                    max={30}
                    step={1}
                    suffix="%"
                  />
                  <SliderNumberField
                    label="Expected Return Rate (p.a)"
                    value={comboReturn}
                    onChange={setComboReturn}
                    min={1}
                    max={30}
                    step={0.5}
                    suffix="%"
                  />
                  <SliderNumberField
                    label="Tenure"
                    value={comboYears}
                    onChange={setComboYears}
                    min={1}
                    max={40}
                    step={1}
                    suffix="Yr"
                  />
                </>
              )}

              {activeCalc === 'stp' && (
                <>
                  <SliderNumberField
                    label="Initial Liquid Fund Corpus"
                    value={stpCorpus}
                    onChange={setStpCorpus}
                    min={50000}
                    max={10000000}
                    step={25000}
                    prefix="₹"
                  />
                  <SliderNumberField
                    label="Monthly Transfer to Equity"
                    value={stpTransfer}
                    onChange={setStpTransfer}
                    min={1000}
                    max={500000}
                    step={1000}
                    prefix="₹"
                  />
                  <SliderNumberField
                    label="Source Liquid Return (p.a)"
                    value={stpSourceRate}
                    onChange={setStpSourceRate}
                    min={1}
                    max={12}
                    step={0.5}
                    suffix="%"
                  />
                  <SliderNumberField
                    label="Target Equity Return (p.a)"
                    value={stpTargetRate}
                    onChange={setStpTargetRate}
                    min={4}
                    max={25}
                    step={0.5}
                    suffix="%"
                  />
                  <SliderNumberField
                    label="STP Duration"
                    value={stpYears}
                    onChange={setStpYears}
                    min={1}
                    max={20}
                    step={1}
                    suffix="Yr"
                  />
                </>
              )}

              {activeCalc === 'emi' && (
                <>
                  <SliderNumberField
                    label="Loan Amount"
                    value={emiPrincipal}
                    onChange={setEmiPrincipal}
                    min={50000}
                    max={50000000}
                    step={50000}
                    prefix="₹"
                    presets={[
                      { label: '₹10L', value: 1000000 },
                      { label: '₹35L', value: 3500000 },
                      { label: '₹75L', value: 7500000 },
                    ]}
                  />
                  <SliderNumberField
                    label="Annual Interest Rate"
                    value={emiRate}
                    onChange={setEmiRate}
                    min={4}
                    max={24}
                    step={0.1}
                    suffix="%"
                  />
                  <SliderNumberField
                    label="Loan Tenure"
                    value={emiYears}
                    onChange={setEmiYears}
                    min={1}
                    max={30}
                    step={1}
                    suffix="Yr"
                    presets={[
                      { label: '5Y', value: 5 },
                      { label: '10Y', value: 10 },
                      { label: '20Y', value: 20 },
                      { label: '30Y', value: 30 },
                    ]}
                  />
                </>
              )}

              {activeCalc === 'fd' && (
                <>
                  <SliderNumberField
                    label="FD Principal Amount"
                    value={fdPrincipal}
                    onChange={setFdPrincipal}
                    min={10000}
                    max={10000000}
                    step={10000}
                    prefix="₹"
                  />
                  <SliderNumberField
                    label="Interest Rate (p.a)"
                    value={fdRate}
                    onChange={setFdRate}
                    min={2}
                    max={12}
                    step={0.05}
                    suffix="%"
                  />
                  <SliderNumberField
                    label="FD Tenure"
                    value={fdYears}
                    onChange={setFdYears}
                    min={1}
                    max={20}
                    step={0.5}
                    suffix="Yr"
                  />
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-slate-700 dark:text-slate-300 block">
                      Compounding Frequency
                    </label>
                    <select
                      value={fdFreq}
                      onChange={(e) => setFdFreq(Number(e.target.value))}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-medium"
                    >
                      <option value={4}>Quarterly (Standard Indian Bank FD)</option>
                      <option value={12}>Monthly</option>
                      <option value={2}>Half-Yearly</option>
                      <option value={1}>Yearly</option>
                    </select>
                  </div>
                </>
              )}

              {activeCalc === 'rd' && (
                <>
                  <SliderNumberField
                    label="Monthly RD Deposit"
                    value={rdMonthly}
                    onChange={setRdMonthly}
                    min={500}
                    max={200000}
                    step={500}
                    prefix="₹"
                  />
                  <SliderNumberField
                    label="Interest Rate (p.a)"
                    value={rdRate}
                    onChange={setRdRate}
                    min={2}
                    max={12}
                    step={0.1}
                    suffix="%"
                  />
                  <SliderNumberField
                    label="Tenure (Months)"
                    value={rdMonths}
                    onChange={setRdMonths}
                    min={6}
                    max={120}
                    step={6}
                    suffix="Mo"
                    presets={[
                      { label: '12M', value: 12 },
                      { label: '36M', value: 36 },
                      { label: '60M', value: 60 },
                      { label: '120M', value: 120 },
                    ]}
                  />
                </>
              )}

              {activeCalc === 'ppf' && (
                <>
                  <SliderNumberField
                    label="Yearly PPF Investment"
                    value={ppfYearly}
                    onChange={setPpfYearly}
                    min={500}
                    max={150000}
                    step={5000}
                    prefix="₹"
                    presets={[
                      { label: '₹50,000', value: 50000 },
                      { label: '₹1,00,000', value: 100000 },
                      { label: '₹1,50,000 (Max)', value: 150000 },
                    ]}
                  />
                  <SliderNumberField
                    label="PPF Interest Rate (p.a)"
                    value={ppfRate}
                    onChange={setPpfRate}
                    min={5}
                    max={10}
                    step={0.1}
                    suffix="%"
                  />
                  <SliderNumberField
                    label="Duration (Min 15Y)"
                    value={ppfYears}
                    onChange={setPpfYears}
                    min={15}
                    max={35}
                    step={5}
                    suffix="Yr"
                  />
                </>
              )}

              {activeCalc === 'nps' && (
                <>
                  <SliderNumberField
                    label="Monthly NPS Contribution"
                    value={npsMonthly}
                    onChange={setNpsMonthly}
                    min={1000}
                    max={150000}
                    step={1000}
                    prefix="₹"
                  />
                  <SliderNumberField
                    label="Expected Portfolio Return (p.a)"
                    value={npsReturn}
                    onChange={setNpsReturn}
                    min={6}
                    max={16}
                    step={0.5}
                    suffix="%"
                  />
                  <SliderNumberField
                    label="Current Age"
                    value={npsAge}
                    onChange={(v) => setNpsAge(Math.min(npsRetireAge - 1, v))}
                    min={18}
                    max={59}
                    step={1}
                    suffix="Yr"
                  />
                  <SliderNumberField
                    label="Retirement Age"
                    value={npsRetireAge}
                    onChange={(v) => setNpsRetireAge(Math.max(npsAge + 1, v))}
                    min={40}
                    max={75}
                    step={1}
                    suffix="Yr"
                  />
                  <SliderNumberField
                    label="Annuity Purchase Share (Min 40%)"
                    value={npsAnnuityPct}
                    onChange={setNpsAnnuityPct}
                    min={40}
                    max={100}
                    step={5}
                    suffix="%"
                  />
                  <SliderNumberField
                    label="Expected Annuity Yield (p.a)"
                    value={npsAnnuityRate}
                    onChange={setNpsAnnuityRate}
                    min={4}
                    max={10}
                    step={0.5}
                    suffix="%"
                  />
                </>
              )}

              {activeCalc === 'cagr' && (
                <>
                  <SliderNumberField
                    label="Initial Investment / Current Cost"
                    value={cagrInitial}
                    onChange={setCagrInitial}
                    min={1000}
                    max={10000000}
                    step={5000}
                    prefix="₹"
                  />
                  <SliderNumberField
                    label="Final Value"
                    value={cagrFinal}
                    onChange={setCagrFinal}
                    min={1000}
                    max={50000000}
                    step={5000}
                    prefix="₹"
                  />
                  <SliderNumberField
                    label="Duration (Years)"
                    value={cagrYears}
                    onChange={setCagrYears}
                    min={1}
                    max={40}
                    step={0.5}
                    suffix="Yr"
                  />
                  <SliderNumberField
                    label="Inflation Rate (p.a)"
                    value={cagrInflation}
                    onChange={setCagrInflation}
                    min={0}
                    max={15}
                    step={0.5}
                    suffix="%"
                  />
                </>
              )}

              {activeCalc === 'interest' && (
                <>
                  <SliderNumberField
                    label="Principal Amount"
                    value={intPrincipal}
                    onChange={setIntPrincipal}
                    min={1000}
                    max={10000000}
                    step={5000}
                    prefix="₹"
                  />
                  <SliderNumberField
                    label="Annual Interest Rate"
                    value={intRate}
                    onChange={setIntRate}
                    min={1}
                    max={30}
                    step={0.5}
                    suffix="%"
                  />
                  <SliderNumberField
                    label="Duration"
                    value={intYears}
                    onChange={setIntYears}
                    min={1}
                    max={40}
                    step={1}
                    suffix="Yr"
                  />
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-slate-700 dark:text-slate-300 block">
                      Compounding Interval
                    </label>
                    <select
                      value={intFreq}
                      onChange={(e) => setIntFreq(Number(e.target.value))}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-medium"
                    >
                      <option value={1}>Yearly</option>
                      <option value={2}>Half-Yearly</option>
                      <option value={4}>Quarterly</option>
                      <option value={12}>Monthly</option>
                    </select>
                  </div>
                </>
              )}

              {activeCalc === 'gst' && (
                <>
                  <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl">
                    <button
                      type="button"
                      onClick={() => setGstMode('exclusive')}
                      className={`flex-1 py-2 rounded-lg text-xs font-semibold transition-colors ${
                        gstMode === 'exclusive'
                          ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      Add GST (Exclusive)
                    </button>
                    <button
                      type="button"
                      onClick={() => setGstMode('inclusive')}
                      className={`flex-1 py-2 rounded-lg text-xs font-semibold transition-colors ${
                        gstMode === 'inclusive'
                          ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      Remove GST (Inclusive)
                    </button>
                  </div>
                  <SliderNumberField
                    label={gstMode === 'exclusive' ? 'Original Net Price' : 'Gross Price (Incl. GST)'}
                    value={gstAmount}
                    onChange={setGstAmount}
                    min={100}
                    max={1000000}
                    step={500}
                    prefix="₹"
                  />
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-slate-700 dark:text-slate-300 block">
                      GST Slab (%)
                    </label>
                    <div className="grid grid-cols-5 gap-2">
                      {[3, 5, 12, 18, 28].map((slab) => (
                        <button
                          key={slab}
                          type="button"
                          onClick={() => setGstSlab(slab)}
                          className={`py-2 rounded-xl text-xs font-mono font-semibold border transition-colors ${
                            gstSlab === slab
                              ? 'border-emerald-600 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                              : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                          }`}
                        >
                          {slab}%
                        </button>
                      ))}
                    </div>
                  </div>
                </>
              )}

              {activeCalc === 'cost_of_delay' && (
                <>
                  <SliderNumberField
                    label="Monthly SIP Amount"
                    value={delaySip}
                    onChange={setDelaySip}
                    min={1000}
                    max={200000}
                    step={1000}
                    prefix="₹"
                    presets={[
                      { label: '₹5,000', value: 5000 },
                      { label: '₹10,000', value: 10000 },
                      { label: '₹25,000', value: 25000 },
                    ]}
                  />
                  <SliderNumberField
                    label="Expected Return Rate (p.a)"
                    value={delayReturn}
                    onChange={setDelayReturn}
                    min={4}
                    max={24}
                    step={0.5}
                    suffix="%"
                  />
                  <SliderNumberField
                    label="Total Investment Horizon"
                    value={delayTotalYears}
                    onChange={(v) => {
                      setDelayTotalYears(v);
                      if (delayWaitYears >= v) setDelayWaitYears(Math.max(1, v - 1));
                    }}
                    min={5}
                    max={40}
                    step={1}
                    suffix="Yr"
                  />
                  <SliderNumberField
                    label="Delay Starting SIP By"
                    value={delayWaitYears}
                    onChange={(v) => setDelayWaitYears(Math.min(delayTotalYears - 1, Math.max(1, v)))}
                    min={1}
                    max={Math.max(1, delayTotalYears - 1)}
                    step={1}
                    suffix="Yr"
                    presets={[
                      { label: '1Y', value: 1 },
                      { label: '3Y', value: 3 },
                      { label: '5Y', value: 5 },
                      { label: '10Y', value: Math.min(10, Math.max(1, delayTotalYears - 1)) },
                    ]}
                  />
                </>
              )}

              {activeCalc === 'crorepati' && (
                <>
                  <SliderNumberField
                    label="Target Wealth (Crores)"
                    value={croreTargetCr}
                    onChange={setCroreTargetCr}
                    min={0.5}
                    max={20}
                    step={0.5}
                    prefix="₹"
                    suffix="Cr"
                    presets={[
                      { label: '₹1 Cr', value: 1 },
                      { label: '₹2 Cr', value: 2 },
                      { label: '₹5 Cr', value: 5 },
                      { label: '₹10 Cr', value: 10 },
                    ]}
                  />
                  <SliderNumberField
                    label="Current Age"
                    value={croreCurrentAge}
                    onChange={(v) => setCroreCurrentAge(Math.min(croreTargetAge - 1, v))}
                    min={18}
                    max={65}
                    step={1}
                    suffix="Yr"
                  />
                  <SliderNumberField
                    label="Target Age"
                    value={croreTargetAge}
                    onChange={(v) => setCroreTargetAge(Math.max(croreCurrentAge + 1, v))}
                    min={25}
                    max={75}
                    step={1}
                    suffix="Yr"
                  />
                  <SliderNumberField
                    label="Existing Savings"
                    value={croreExisting}
                    onChange={setCroreExisting}
                    min={0}
                    max={10000000}
                    step={50000}
                    prefix="₹"
                  />
                  <SliderNumberField
                    label="Expected Return (p.a)"
                    value={croreReturn}
                    onChange={setCroreReturn}
                    min={4}
                    max={24}
                    step={0.5}
                    suffix="%"
                  />
                  <SliderNumberField
                    label="Annual Inflation (p.a)"
                    value={croreInflation}
                    onChange={setCroreInflation}
                    min={0}
                    max={12}
                    step={0.5}
                    suffix="%"
                  />
                </>
              )}

              {activeCalc === 'retirement' && (
                <>
                  <SliderNumberField
                    label="Current Age"
                    value={retAgeNow}
                    onChange={(v) => setRetAgeNow(Math.min(retAgeStop - 1, v))}
                    min={18}
                    max={60}
                    step={1}
                    suffix="Yr"
                  />
                  <SliderNumberField
                    label="Retirement Age"
                    value={retAgeStop}
                    onChange={(v) =>
                      setRetAgeStop(Math.min(retLifeExp - 5, Math.max(retAgeNow + 1, v)))
                    }
                    min={35}
                    max={75}
                    step={1}
                    suffix="Yr"
                  />
                  <SliderNumberField
                    label="Life Expectancy"
                    value={retLifeExp}
                    onChange={(v) => setRetLifeExp(Math.max(retAgeStop + 5, v))}
                    min={65}
                    max={100}
                    step={1}
                    suffix="Yr"
                  />
                  <SliderNumberField
                    label="Monthly Expense Today"
                    value={retMonthlyExp}
                    onChange={setRetMonthlyExp}
                    min={10000}
                    max={300000}
                    step={5000}
                    prefix="₹"
                  />
                  <SliderNumberField
                    label="Pre-Retirement Return (p.a)"
                    value={retPreReturn}
                    onChange={setRetPreReturn}
                    min={4}
                    max={20}
                    step={0.5}
                    suffix="%"
                  />
                  <SliderNumberField
                    label="Post-Retirement Return (p.a)"
                    value={retPostReturn}
                    onChange={setRetPostReturn}
                    min={4}
                    max={14}
                    step={0.5}
                    suffix="%"
                  />
                  <SliderNumberField
                    label="Inflation Rate (p.a)"
                    value={retInflation}
                    onChange={setRetInflation}
                    min={0}
                    max={12}
                    step={0.5}
                    suffix="%"
                  />
                  <SliderNumberField
                    label="Existing Retirement Corpus"
                    value={retExisting}
                    onChange={setRetExisting}
                    min={0}
                    max={20000000}
                    step={50000}
                    prefix="₹"
                  />
                </>
              )}

              {activeCalc === 'rule_of_72' && (
                <>
                  <SliderNumberField
                    label="Annual Return Rate (p.a)"
                    value={ruleRate}
                    onChange={setRuleRate}
                    min={1}
                    max={30}
                    step={0.5}
                    suffix="%"
                    presets={[
                      { label: '7% FD', value: 7 },
                      { label: '12% MF', value: 12 },
                      { label: '15% Equity', value: 15 },
                      { label: '18% Growth', value: 18 },
                    ]}
                  />
                  <SliderNumberField
                    label="Starting Amount"
                    value={rulePrincipal}
                    onChange={setRulePrincipal}
                    min={10000}
                    max={10000000}
                    step={10000}
                    prefix="₹"
                  />
                </>
              )}

              {activeCalc === 'rent_vs_buy' && (
                <>
                  <SliderNumberField
                    label="Home Purchase Price"
                    value={rvbPrice}
                    onChange={setRvbPrice}
                    min={1500000}
                    max={50000000}
                    step={500000}
                    prefix="₹"
                  />
                  <SliderNumberField
                    label="Down Payment (%)"
                    value={rvbDpPct}
                    onChange={setRvbDpPct}
                    min={10}
                    max={60}
                    step={5}
                    suffix="%"
                  />
                  <SliderNumberField
                    label="Home Loan Rate (p.a)"
                    value={rvbLoanRate}
                    onChange={setRvbLoanRate}
                    min={6}
                    max={14}
                    step={0.25}
                    suffix="%"
                  />
                  <SliderNumberField
                    label="Loan Tenure"
                    value={rvbTenure}
                    onChange={setRvbTenure}
                    min={5}
                    max={30}
                    step={1}
                    suffix="Yr"
                  />
                  <SliderNumberField
                    label="Equivalent Monthly Rent"
                    value={rvbRent}
                    onChange={setRvbRent}
                    min={5000}
                    max={200000}
                    step={1000}
                    prefix="₹"
                  />
                  <SliderNumberField
                    label="Annual Rent Hike (%)"
                    value={rvbRentEsc}
                    onChange={setRvbRentEsc}
                    min={0}
                    max={12}
                    step={0.5}
                    suffix="%"
                  />
                  <SliderNumberField
                    label="Property Appreciation (% p.a)"
                    value={rvbPropApp}
                    onChange={setRvbPropApp}
                    min={0}
                    max={15}
                    step={0.5}
                    suffix="%"
                  />
                  <SliderNumberField
                    label="Investment Return (SIP/Diff %)"
                    value={rvbInvestRate}
                    onChange={setRvbInvestRate}
                    min={4}
                    max={20}
                    step={0.5}
                    suffix="%"
                  />
                  <SliderNumberField
                    label="Comparison Horizon"
                    value={rvbHorizon}
                    onChange={setRvbHorizon}
                    min={5}
                    max={30}
                    step={1}
                    suffix="Yr"
                  />
                </>
              )}

              {activeCalc === 'ssy' && (
                <>
                  <SliderNumberField
                    label="Yearly Deposit (Max ₹1.5L)"
                    value={ssyYearly}
                    onChange={(v) => setSsyYearly(Math.min(150000, Math.max(250, v)))}
                    min={1000}
                    max={150000}
                    step={5000}
                    prefix="₹"
                    presets={[
                      { label: '₹50k/yr', value: 50000 },
                      { label: '₹1L/yr', value: 100000 },
                      { label: '₹1.5L/yr', value: 150000 },
                    ]}
                  />
                  <SliderNumberField
                    label="Daughter's Current Age"
                    value={ssyGirlAge}
                    onChange={setSsyGirlAge}
                    min={0}
                    max={10}
                    step={1}
                    suffix="Yr"
                  />
                  <SliderNumberField
                    label="SSY Interest Rate (p.a)"
                    value={ssyRate}
                    onChange={setSsyRate}
                    min={6}
                    max={10}
                    step={0.1}
                    suffix="%"
                  />
                </>
              )}
            </div>

            {/* RIGHT: VISUAL OUTPUTS & BREAKDOWN */}
            <div className="lg:col-span-7 space-y-5">
              {/* Standard Growth & Deposits View */}
              {standardScheduleAndSummary && (
                <>
                  {/* Quick SIP inspired centered stacked output tiles */}
                  <div className="space-y-3">
                    {standardScheduleAndSummary.kpis.slice(0, 3).map((kpi, idx) => (
                      <div
                        key={kpi.label}
                        className="rounded-2xl bg-sky-50/85 dark:bg-slate-800/70 border border-sky-100/90 dark:border-white/10 px-5 py-4 text-center shadow-2xs"
                      >
                        <div className="text-xs font-semibold text-sky-800 dark:text-sky-300">
                          {kpi.label}
                        </div>
                        <div
                          className={`mt-1 font-display tabular-nums tracking-tight ${
                            idx === 0
                              ? 'text-3xl sm:text-4xl font-extrabold text-emerald-600 dark:text-emerald-400'
                              : 'text-2xl sm:text-3xl font-bold text-[#111318] dark:text-slate-100'
                          }`}
                        >
                          {kpi.value}
                        </div>
                      </div>
                    ))}
                    {standardScheduleAndSummary.kpis.length > 3 && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {standardScheduleAndSummary.kpis.slice(3).map((kpi) => (
                          <div
                            key={kpi.label}
                            className="rounded-2xl bg-slate-50/90 dark:bg-slate-800/50 border border-black/5 dark:border-white/10 px-4 py-3 text-center"
                          >
                            <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                              {kpi.label}
                            </div>
                            <div className="mt-0.5 text-lg font-extrabold font-mono tabular-nums text-sky-700 dark:text-sky-300">
                              {kpi.value}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-5 pt-2">
                    <div className="p-4 rounded-xl border border-slate-100 dark:border-slate-800">
                      <DonutChart
                        slices={standardScheduleAndSummary.donut}
                        centerLabel={standardScheduleAndSummary.centerLabel}
                        centerValue={standardScheduleAndSummary.centerValue}
                      />
                    </div>
                    <div className="p-4 rounded-xl border border-slate-100 dark:border-slate-800">
                      <TrendLineChart
                        points={sampleChartPoints(
                          standardScheduleAndSummary.rows.map((r) => ({
                            label: `Y${r.year}`,
                            primary: r.balance,
                            secondary: r.invested,
                          }))
                        )}
                        primaryLabel="Projected Value"
                        secondaryLabel="Invested"
                      />
                    </div>
                  </div>

                  <div>
                    <button
                      type="button"
                      onClick={() => setShowSchedule(!showSchedule)}
                      className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline"
                    >
                      {showSchedule
                        ? 'Hide Year-by-Year Breakdown'
                        : `View Year-by-Year Breakdown (${standardScheduleAndSummary.rows.length} Years)`}
                    </button>

                    {showSchedule && (
                      <div className="mt-3 overflow-x-auto max-h-72 overflow-y-auto border border-slate-200 dark:border-slate-800 rounded-xl">
                        <table className="w-full text-xs">
                          <thead className="bg-slate-50 dark:bg-slate-800/70 sticky top-0 text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                            <tr>
                              <th className="py-2.5 px-3 text-left font-medium">
                                {standardScheduleAndSummary.colLabels[0]}
                              </th>
                              <th className="py-2.5 px-3 text-right font-medium">
                                {standardScheduleAndSummary.colLabels[1]}
                              </th>
                              <th className="py-2.5 px-3 text-right font-medium">
                                {standardScheduleAndSummary.colLabels[2]}
                              </th>
                              <th className="py-2.5 px-3 text-right font-medium">
                                {standardScheduleAndSummary.colLabels[3]}
                              </th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                            {standardScheduleAndSummary.rows.map((row) => (
                              <tr key={row.year}>
                                <td className="py-2 px-3 font-medium">Year {row.year}</td>
                                <td className="py-2 px-3 text-right font-mono tabular-nums">
                                  {formatINR(row.invested)}
                                </td>
                                <td className="py-2 px-3 text-right font-mono tabular-nums text-sky-700 dark:text-sky-400">
                                  {formatINR(row.interestOrGain)}
                                </td>
                                <td className="py-2 px-3 text-right font-mono tabular-nums font-semibold text-emerald-700 dark:text-emerald-400">
                                  {formatINR(row.balance)}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                </>
              )}

              {/* SWP View */}
              {activeCalc === 'swp' && (
                <>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800">
                      <div className="text-[11px] text-slate-500">Total Withdrawn</div>
                      <div className="mt-1 text-base font-bold font-mono tabular-nums text-sky-700 dark:text-sky-400">
                        {formatINR(swpOut.totalWithdrawn)}
                      </div>
                    </div>
                    <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800">
                      <div className="text-[11px] text-slate-500">Final Balance</div>
                      <div className="mt-1 text-base font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                        {formatINR(swpOut.finalBalance)}
                      </div>
                    </div>
                    <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800">
                      <div className="text-[11px] text-slate-500">Total Returns Earned</div>
                      <div className="mt-1 text-base font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                        {formatINR(swpOut.totalInterestEarned)}
                      </div>
                    </div>
                    <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800">
                      <div className="text-[11px] text-slate-500">Sustainability</div>
                      <div
                        className={`mt-1 text-xs font-semibold ${
                          swpOut.depletedAtMonth
                            ? 'text-rose-600 dark:text-rose-400'
                            : 'text-emerald-700 dark:text-emerald-400'
                        }`}
                      >
                        {swpOut.depletedAtMonth
                          ? `Depletes in Month ${swpOut.depletedAtMonth}`
                          : `Lasts full ${swpYears} yrs`}
                      </div>
                    </div>
                  </div>

                  <div className="p-4 rounded-xl border border-slate-100 dark:border-slate-800">
                    <TrendLineChart
                      points={sampleChartPoints(
                        swpOut.yearlySchedule.map((r) => ({
                          label: `Y${r.year}`,
                          primary: r.closingBalance,
                        }))
                      )}
                      primaryLabel="Remaining Corpus"
                    />
                  </div>
                </>
              )}

              {/* EMI View */}
              {activeCalc === 'emi' && (
                <>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800">
                      <div className="text-[11px] text-slate-500">Monthly EMI</div>
                      <div className="mt-1 text-base font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                        {formatINR(emiOut.monthlyEmi)}
                      </div>
                    </div>
                    <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800">
                      <div className="text-[11px] text-slate-500">Principal</div>
                      <div className="mt-1 text-base font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                        {formatINR(emiOut.principal)}
                      </div>
                    </div>
                    <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800">
                      <div className="text-[11px] text-slate-500">Total Interest</div>
                      <div className="mt-1 text-base font-bold font-mono tabular-nums text-amber-700 dark:text-amber-400">
                        {formatINR(emiOut.totalInterest)}
                      </div>
                    </div>
                    <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800">
                      <div className="text-[11px] text-slate-500">Total Payment</div>
                      <div className="mt-1 text-base font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                        {formatINR(emiOut.totalPayment)}
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                    <div className="p-4 rounded-xl border border-slate-100 dark:border-slate-800">
                      <DonutChart
                        slices={[
                          { label: 'Principal', value: emiOut.principal, color: '#059669' },
                          { label: 'Total Interest', value: emiOut.totalInterest, color: '#d97706' },
                        ]}
                        centerLabel="Total Cost"
                        centerValue={formatINRCompact(emiOut.totalPayment)}
                      />
                    </div>
                    <div className="p-4 rounded-xl border border-slate-100 dark:border-slate-800">
                      <TrendLineChart
                        points={sampleChartPoints(
                          emiOut.yearlySchedule.map((r) => ({
                            label: `Y${r.year}`,
                            primary: r.closingBalance,
                          }))
                        )}
                        primaryLabel="Remaining Principal"
                        primaryColor="#d97706"
                      />
                    </div>
                  </div>
                </>
              )}

              {/* CAGR & Inflation View */}
              {activeCalc === 'cagr' && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800">
                    <div className="text-[11px] text-slate-500">CAGR (Annualized)</div>
                    <div className="mt-1 text-lg font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                      {cagrOut.cagrPct}%
                    </div>
                  </div>
                  <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800">
                    <div className="text-[11px] text-slate-500">Absolute Return</div>
                    <div className="mt-1 text-lg font-bold font-mono tabular-nums text-sky-700 dark:text-sky-400">
                      {cagrOut.absoluteReturnPct}% ({cagrOut.multiple}x)
                    </div>
                  </div>
                  <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800">
                    <div className="text-[11px] text-slate-500">
                      Future Cost @ {cagrInflation}%
                    </div>
                    <div className="mt-1 text-lg font-bold font-mono tabular-nums text-amber-700 dark:text-amber-400">
                      {formatINR(cagrOut.futureInflationCost)}
                    </div>
                  </div>
                  <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800">
                    <div className="text-[11px] text-slate-500">
                      Purchasing Power in {cagrYears}Y
                    </div>
                    <div className="mt-1 text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                      {formatINR(cagrOut.purchasingPowerOfTodayValue)}
                    </div>
                  </div>
                </div>
              )}

              {/* GST View */}
              {activeCalc === 'gst' && (
                <div className="space-y-4">
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800">
                      <div className="text-[11px] text-slate-500">Base Price</div>
                      <div className="mt-1 text-base font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                        {formatINR(gstOut.baseAmount)}
                      </div>
                    </div>
                    <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800">
                      <div className="text-[11px] text-slate-500">CGST ({gstSlab / 2}%)</div>
                      <div className="mt-1 text-base font-bold font-mono tabular-nums text-sky-700 dark:text-sky-400">
                        {formatINR(gstOut.cgst)}
                      </div>
                    </div>
                    <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800">
                      <div className="text-[11px] text-slate-500">SGST ({gstSlab / 2}%)</div>
                      <div className="mt-1 text-base font-bold font-mono tabular-nums text-sky-700 dark:text-sky-400">
                        {formatINR(gstOut.sgst)}
                      </div>
                    </div>
                    <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800">
                      <div className="text-[11px] text-slate-500">Final Total</div>
                      <div className="mt-1 text-base font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                        {formatINR(gstOut.totalAmount)}
                      </div>
                    </div>
                  </div>

                  <div className="p-4 rounded-xl border border-slate-100 dark:border-slate-800">
                    <DonutChart
                      slices={[
                        { label: 'Base Price', value: gstOut.baseAmount, color: '#64748b' },
                        { label: `Total GST (${gstSlab}%)`, value: gstOut.gstAmount, color: '#059669' },
                      ]}
                      centerLabel="Invoice Total"
                      centerValue={formatINRCompact(gstOut.totalAmount)}
                    />
                  </div>
                </div>
              )}

              {/* Cost of Delay (Finology Pick) */}
              {activeCalc === 'cost_of_delay' && (
                <div className="space-y-4">
                  <div className="space-y-3">
                    <div className="rounded-2xl bg-rose-50/90 dark:bg-rose-950/30 border border-rose-200/70 dark:border-rose-900/40 px-5 py-4 text-center">
                      <div className="text-xs font-semibold text-rose-700 dark:text-rose-300">
                        Cost of Delaying by {delayWaitYears} Year{delayWaitYears > 1 ? 's' : ''}
                      </div>
                      <div className="mt-1 text-3xl sm:text-4xl font-extrabold text-rose-600 dark:text-rose-400 tabular-nums">
                        {formatINR(delayOut.costOfDelay)}
                      </div>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="rounded-2xl bg-sky-50/85 dark:bg-slate-800/70 px-4 py-3 text-center">
                        <div className="text-[11px] font-semibold text-sky-800 dark:text-sky-300">
                          Start Today Corpus
                        </div>
                        <div className="text-xl font-extrabold text-emerald-600 dark:text-emerald-400 tabular-nums mt-0.5">
                          {formatINRCompact(delayOut.startTodayCorpus)}
                        </div>
                      </div>
                      <div className="rounded-2xl bg-sky-50/85 dark:bg-slate-800/70 px-4 py-3 text-center">
                        <div className="text-[11px] font-semibold text-sky-800 dark:text-sky-300">
                          Extra Monthly SIP to Catch Up
                        </div>
                        <div className="text-xl font-extrabold text-[#111318] dark:text-white tabular-nums mt-0.5">
                          +{formatINR(delayOut.extraMonthlySipToCatchUp)}/mo
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="p-4 rounded-2xl border border-slate-100 dark:border-slate-800">
                    <TrendLineChart
                      points={sampleChartPoints(
                        delayOut.yearlySchedule.map((r) => ({
                          label: `Y${r.year}`,
                          primary: r.startTodayValue,
                          secondary: r.delayedValue,
                        }))
                      )}
                      primaryLabel="Start Today"
                      secondaryLabel={`Start After ${delayWaitYears}Y`}
                      primaryColor="#059669"
                      secondaryColor="#e11d48"
                    />
                  </div>

                  <div className="overflow-x-auto border border-slate-200/70 dark:border-slate-800 rounded-2xl">
                    <table className="w-full text-xs">
                      <thead className="bg-slate-50 dark:bg-slate-800/70 text-slate-500 dark:text-slate-400">
                        <tr>
                          <th className="py-2.5 px-3 text-left font-medium">Delay</th>
                          <th className="py-2.5 px-3 text-right font-medium">Final Corpus</th>
                          <th className="py-2.5 px-3 text-right font-medium">Wealth Lost</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {delayOut.delayComparison.map((row) => (
                          <tr
                            key={row.delayYears}
                            className={row.delayYears === delayWaitYears ? 'bg-rose-50/60 dark:bg-rose-950/20 font-semibold' : ''}
                          >
                            <td className="py-2 px-3">{row.delayYears} Year{row.delayYears > 1 ? 's' : ''} Late</td>
                            <td className="py-2 px-3 text-right font-mono tabular-nums">
                              {formatINRCompact(row.corpus)}
                            </td>
                            <td className="py-2 px-3 text-right font-mono tabular-nums text-rose-600 dark:text-rose-400">
                              -{formatINRCompact(row.loss)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* Crorepati Planner (Finology Pick) */}
              {activeCalc === 'crorepati' && (
                <div className="space-y-4">
                  <div className="space-y-3">
                    <div className="rounded-2xl bg-sky-50/85 dark:bg-slate-800/70 border border-sky-100/90 dark:border-white/10 px-5 py-4 text-center">
                      <div className="text-xs font-semibold text-sky-800 dark:text-sky-300">
                        Monthly SIP Needed (Inflation-Adjusted)
                      </div>
                      <div className="mt-1 text-3xl sm:text-4xl font-extrabold text-emerald-600 dark:text-emerald-400 tabular-nums">
                        {formatINR(croreOut.requiredMonthlySip)}/mo
                      </div>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="rounded-2xl bg-slate-50/90 dark:bg-slate-800/50 px-4 py-3 text-center">
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          Target at Age {croreTargetAge} ({croreInflation}% Infl.)
                        </div>
                        <div className="text-xl font-extrabold text-[#111318] dark:text-white tabular-nums mt-0.5">
                          {formatINRCompact(croreOut.inflationAdjustedTarget)}
                        </div>
                      </div>
                      <div className="rounded-2xl bg-slate-50/90 dark:bg-slate-800/50 px-4 py-3 text-center">
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          SIP Without Inflation ({croreTargetCr} Cr)
                        </div>
                        <div className="text-xl font-extrabold text-sky-700 dark:text-sky-400 tabular-nums mt-0.5">
                          {formatINR(croreOut.requiredSipWithoutInflation)}/mo
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="p-4 rounded-2xl border border-slate-100 dark:border-slate-800">
                    <TrendLineChart
                      points={sampleChartPoints(
                        croreOut.yearlySchedule.map((r) => ({
                          label: `Age ${croreCurrentAge + r.year}`,
                          primary: r.balance,
                          secondary: r.invested,
                        }))
                      )}
                      primaryLabel="Projected Corpus"
                      secondaryLabel="Total Invested"
                    />
                  </div>
                </div>
              )}

              {/* Retirement & FIRE Planner (Finology Pick) */}
              {activeCalc === 'retirement' && (
                <div className="space-y-4">
                  <div className="space-y-3">
                    <div className="rounded-2xl bg-sky-50/85 dark:bg-slate-800/70 border border-sky-100/90 dark:border-white/10 px-5 py-4 text-center">
                      <div className="text-xs font-semibold text-sky-800 dark:text-sky-300">
                        Required Retirement Corpus (Age {retAgeStop}–{retLifeExp})
                      </div>
                      <div className="mt-1 text-3xl sm:text-4xl font-extrabold text-emerald-600 dark:text-emerald-400 tabular-nums">
                        {formatINRCompact(retOut.requiredCorpus)}
                      </div>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="rounded-2xl bg-slate-50/90 dark:bg-slate-800/50 px-4 py-3 text-center">
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          Monthly SIP Needed Today
                        </div>
                        <div className="text-xl font-extrabold text-[#111318] dark:text-white tabular-nums mt-0.5">
                          {formatINR(retOut.monthlySipNeeded)}/mo
                        </div>
                      </div>
                      <div className="rounded-2xl bg-slate-50/90 dark:bg-slate-800/50 px-4 py-3 text-center">
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          Monthly Expense at Age {retAgeStop}
                        </div>
                        <div className="text-xl font-extrabold text-amber-700 dark:text-amber-400 tabular-nums mt-0.5">
                          {formatINR(retOut.monthlyExpenseAtRetirement)}/mo
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="p-4 rounded-2xl border border-slate-100 dark:border-slate-800">
                    <TrendLineChart
                      points={sampleChartPoints(
                        retOut.yearlySchedule.map((r) => ({
                          label: `Age ${retAgeNow + r.year}`,
                          primary: r.balance,
                          secondary: r.invested,
                        }))
                      )}
                      primaryLabel="Retirement Corpus"
                      secondaryLabel="Total Invested"
                    />
                  </div>
                </div>
              )}

              {/* Rule of 72 (Finology Pick) */}
              {activeCalc === 'rule_of_72' && (
                <div className="space-y-4">
                  <div className="space-y-3">
                    <div className="rounded-2xl bg-sky-50/85 dark:bg-slate-800/70 border border-sky-100/90 dark:border-white/10 px-5 py-4 text-center">
                      <div className="text-xs font-semibold text-sky-800 dark:text-sky-300">
                        Time to Double Your Money @ {ruleRate}% p.a.
                      </div>
                      <div className="mt-1 text-3xl sm:text-4xl font-extrabold text-emerald-600 dark:text-emerald-400 tabular-nums">
                        {ruleOut.exactDoublingYears} Years
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                        Rule of 72 shortcut: {ruleOut.ruleOf72Years} yrs · 4x in {ruleOut.exactQuadruplingYears} yrs · 10x in {ruleOut.exactTenXYears} yrs
                      </div>
                    </div>
                  </div>

                  <div className="overflow-x-auto border border-slate-200/70 dark:border-slate-800 rounded-2xl">
                    <table className="w-full text-xs">
                      <thead className="bg-slate-50 dark:bg-slate-800/70 text-slate-500 dark:text-slate-400">
                        <tr>
                          <th className="py-2.5 px-3 text-left font-medium">Return Rate</th>
                          <th className="py-2.5 px-3 text-right font-medium">2x Time</th>
                          <th className="py-2.5 px-3 text-right font-medium">10x Time</th>
                          <th className="py-2.5 px-3 text-right font-medium">Value in 15Y</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {ruleOut.rateMatrix.map((row) => (
                          <tr
                            key={row.rate}
                            className={row.rate === ruleRate ? 'bg-emerald-50/60 dark:bg-emerald-950/20 font-semibold' : ''}
                          >
                            <td className="py-2 px-3">{row.rate}% p.a.</td>
                            <td className="py-2 px-3 text-right font-mono tabular-nums">
                              {row.yearsToDouble} yrs
                            </td>
                            <td className="py-2 px-3 text-right font-mono tabular-nums">
                              {row.yearsTo10x} yrs
                            </td>
                            <td className="py-2 px-3 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                              {formatINRCompact(row.valueIn15Y)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* Rent vs Buy Home (Finology Pick) */}
              {activeCalc === 'rent_vs_buy' && (
                <div className="space-y-4">
                  <div className="space-y-3">
                    <div className="rounded-2xl bg-sky-50/85 dark:bg-slate-800/70 border border-sky-100/90 dark:border-white/10 px-5 py-4 text-center">
                      <div className="text-xs font-semibold text-sky-800 dark:text-sky-300">
                        {rvbHorizon}-Year Net Wealth Verdict
                      </div>
                      <div className="mt-1 text-2xl sm:text-3xl font-extrabold text-emerald-600 dark:text-emerald-400">
                        {rvbOut.winner === 'tie'
                          ? 'Roughly Equal'
                          : rvbOut.winner === 'buy'
                            ? `Buying Wins by ${formatINRCompact(rvbOut.wealthDifference)}`
                            : `Renting + Investing Wins by ${formatINRCompact(rvbOut.wealthDifference)}`}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div className="rounded-2xl bg-slate-50/90 dark:bg-slate-800/50 px-4 py-3 text-center">
                        <div className="text-[11px] text-slate-500">Monthly EMI</div>
                        <div className="text-lg font-extrabold font-mono tabular-nums text-[#111318] dark:text-white mt-0.5">
                          {formatINR(rvbOut.monthlyEmi)}
                        </div>
                      </div>
                      <div className="rounded-2xl bg-slate-50/90 dark:bg-slate-800/50 px-4 py-3 text-center">
                        <div className="text-[11px] text-slate-500">Buy Net Wealth</div>
                        <div className="text-lg font-extrabold font-mono tabular-nums text-sky-700 dark:text-sky-400 mt-0.5">
                          {formatINRCompact(rvbOut.buyNetWealth)}
                        </div>
                      </div>
                      <div className="rounded-2xl bg-slate-50/90 dark:bg-slate-800/50 px-4 py-3 text-center">
                        <div className="text-[11px] text-slate-500">Rent + Invest Corpus</div>
                        <div className="text-lg font-extrabold font-mono tabular-nums text-emerald-700 dark:text-emerald-400 mt-0.5">
                          {formatINRCompact(rvbOut.rentInvestmentCorpus)}
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="p-4 rounded-2xl border border-slate-100 dark:border-slate-800">
                    <TrendLineChart
                      points={sampleChartPoints(
                        rvbOut.yearlySchedule.map((r) => ({
                          label: `Y${r.year}`,
                          primary: r.buyWealth,
                          secondary: r.rentWealth,
                        }))
                      )}
                      primaryLabel="Buy Net Wealth"
                      secondaryLabel="Rent + Invest Corpus"
                      primaryColor="#0284c7"
                      secondaryColor="#059669"
                    />
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
