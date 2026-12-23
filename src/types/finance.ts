export const DEFAULT_EXPENSE_CATEGORIES = [
  'Home Expenses',
  'Grocery',
  'Electricity',
  'Fuel',
  'Vehicle EMI',
  'Home Loan EMI',
  'Insurance',
  'Medical',
  'Shopping',
  'Food & Restaurants',
  'Travel',
  'Mobile & Internet',
  'Entertainment',
  'Education',
  'Family Expenses',
  'Investment / SIP',
  'Bank Charges',
  'Other Expenses',
] as const;

export type DefaultExpenseCategory = (typeof DEFAULT_EXPENSE_CATEGORIES)[number];

export type TransactionChannel =
  | 'UPI'
  | 'NEFT'
  | 'IMPS'
  | 'ATM'
  | 'POS'
  | 'BANK_TRANSFER'
  | 'CREDIT_CARD'
  | 'MANUAL';

export type InvestmentPlatform =
  | 'Groww'
  | 'Zerodha Coin'
  | 'AngelOne'
  | 'INDmoney'
  | 'Kuvera'
  | 'ET Money'
  | 'MF Central'
  | 'Other';

export type AssetClass = 'Equity' | 'Debt' | 'Hybrid';

export type StockBrokerPlatform =
  | 'Zerodha Kite'
  | 'Groww'
  | 'AngelOne'
  | 'INDmoney'
  | 'Upstox'
  | 'Dhan'
  | 'ICICI Direct'
  | 'Other';

export interface StockHolding {
  id: string;
  userId: string;
  symbol: string; // e.g., RELIANCE.NS, NIFTYBEES.NS, TCS.BO
  exchange: 'NSE' | 'BSE';
  instrumentType: 'Stock' | 'ETF';
  name: string;
  sector: string;
  platform: StockBrokerPlatform;
  quantity: number;
  avgBuyPrice: number;
  currentPrice: number;
  previousClose?: number | null;
  dayChangePct?: number | null;
  priceSource?: 'market_api' | 'manual';
  lastPriceAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export type CryptoExchangePlatform =
  | 'CoinDCX'
  | 'CoinSwitch'
  | 'WazirX'
  | 'Binance'
  | 'Coinbase'
  | 'ZebPay'
  | 'Mudrex'
  | 'Hardware / Self-Custody'
  | 'Other';

export interface CryptoHolding {
  id: string;
  userId: string;
  coinId: string; // CoinGecko canonical ID within top 100 (e.g., bitcoin, ethereum)
  symbol: string; // Uppercase symbol (e.g., BTC, ETH)
  name: string; // e.g., Bitcoin
  marketCapRank: number; // 1..100
  platform: CryptoExchangePlatform;
  quantity: number;
  avgBuyPrice: number; // INR per coin
  currentPrice: number; // INR per coin
  dayChangePct?: number | null;
  marketCapInr?: number | null;
  priceSource?: 'market_api' | 'manual';
  lastPriceAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export type LoanType = 'Home Loan' | 'Car Loan' | 'Personal Loan' | 'Other Liability';

export type GoalType =
  | 'Emergency Fund'
  | 'Home Purchase'
  | 'Car Purchase'
  | 'Child Education'
  | 'Retirement'
  | 'Custom';

export interface UserProfile {
  id: string;
  name: string;
  email: string;
  avatarUrl: string;
  currency: 'INR';
  pinHash: string | null;
  pinEnabled: boolean;
  biometricLabelEnabled: boolean;
  privacyMaskBalances: boolean;
  theme: 'light' | 'dark';
  visualStyle?: 'classic' | 'nothing';
  createdAt: string;
  updatedAt: string;
}

export interface BankAccount {
  id: string;
  userId: string;
  bankName: string;
  nickname: string;
  accountLast4: string;
  accountType: 'savings' | 'current' | 'credit_card' | 'petty_cash';
  accountScope?: 'personal' | 'professional';
  balance: number;
  smsSenderHints: string[];
  createdAt: string;
  updatedAt: string;
}

export interface ExpenseCategoryRecord {
  id: string;
  userId: string;
  name: string;
  isDefault: boolean;
  monthlyDefaultBudget: number;
  createdAt: string;
}

export interface Transaction {
  id: string;
  userId: string;
  accountId: string;
  type: 'debit' | 'credit';
  amount: number;
  date: string; // YYYY-MM-DD
  time: string; // HH:MM
  channel: TransactionChannel;
  merchant: string;
  description: string;
  category: string;
  source: 'sms_import' | 'manual';
  isReconciled: boolean;
  smsHash?: string;
  sanitizedSmsText?: string;
  referenceId?: string;
  isSalary?: boolean;
  isRecurring?: boolean;
  isFlaggedHigh?: boolean;
  linkedLoanId?: string;
  linkedFundId?: string;
  accountScope?: 'personal' | 'professional';
  reimbursementStatus?: 'none' | 'pending' | 'reimbursed';
  reimbursedDate?: string;
  reimbursementNote?: string;
  billNumber?: string;
  billDate?: string; // YYYY-MM-DD
  vendor?: string;
  remark?: string;
  createdAt: string;
  updatedAt: string;
}

export interface BudgetAllocationItem {
  category: string;
  plannedAmount: number;
}

export interface MonthlyBudget {
  id: string;
  userId: string;
  monthKey: string; // YYYY-MM
  plannedIncome: number;
  allocations: BudgetAllocationItem[];
  createdAt: string;
  updatedAt: string;
}

export interface IncomeRecord {
  id: string;
  userId: string;
  source: string;
  amount: number;
  date: string; // YYYY-MM-DD
  category: 'Salary' | 'Freelance' | 'Dividends' | 'Interest' | 'Other';
  accountId: string;
  isRecurring: boolean;
  notes: string;
  createdAt: string;
}

export interface MutualFund {
  id: string;
  userId: string;
  schemeName: string;
  schemeCode?: number | null;
  amcName: string;
  platform: InvestmentPlatform;
  assetClass: AssetClass;
  subCategory: string;
  investedAmount: number;
  currentValue: number;
  units: number | null;
  nav: number | null;
  navDate?: string | null;
  navSource?: 'market_api' | 'screenshot' | 'manual';
  sipAmount: number;
  sipDate: number | null; // 1-28
  xirrPct: number | null;
  xirrIsVerified: boolean;
  folioHint?: string;
  fingerprint: string;
  lastVerifiedAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface InvestmentSnapshot {
  id: string;
  userId: string;
  monthKey: string; // YYYY-MM
  date: string; // YYYY-MM-DD
  totalInvested: number;
  totalValue: number;
  fundCount: number;
  source: 'screenshot_ocr' | 'manual' | 'monthly_close';
  createdAt: string;
}

export type ReturnPeriodKey = '1d' | '1w' | '1m' | '6m' | '1y';

export interface HoldingPeriodReturns {
  '1d': number | null;
  '1w': number | null;
  '1m': number | null;
  '6m': number | null;
  '1y': number | null;
  latestPrice?: number | null;
  source: 'market_history' | 'market_summary';
  fetchedAt: string;
}

export interface InvestmentReturnsCache {
  fetchedAt: string;
  items: Record<string, HoldingPeriodReturns>;
}

export interface SIPRecord {
  id: string;
  userId: string;
  fundId: string;
  schemeName: string;
  monthlyAmount: number;
  plannedDay: number;
  stepUpPct: number;
  status: 'active' | 'paused';
  executedMonths: string[]; // YYYY-MM
  createdAt: string;
  updatedAt: string;
}

export interface Loan {
  id: string;
  userId: string;
  name: string;
  loanType: LoanType;
  lender: string;
  principalAmount: number;
  interestRateAnnual: number;
  tenureMonths: number;
  emiAmount: number;
  startDate: string; // YYYY-MM-DD
  emisPaid: number;
  outstandingPrincipal: number;
  prepaymentsTotal: number;
  emiDay: number;
  accountId: string;
  autoMatchSms: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface EMIRecord {
  id: string;
  userId: string;
  loanId: string;
  installmentNo: number;
  date: string; // YYYY-MM-DD
  emiAmount: number;
  principalComponent: number;
  interestComponent: number;
  prepaymentAmount: number;
  closingBalance: number;
  status: 'paid' | 'upcoming' | 'matched_sms';
  transactionId?: string;
  createdAt: string;
}

export interface FinancialGoal {
  id: string;
  userId: string;
  name: string;
  goalType: GoalType;
  targetAmount: number;
  currentAmount: number;
  targetDate: string; // YYYY-MM-DD
  monthlyContribution: number;
  linkedFundIds: string[];
  createdAt: string;
  updatedAt: string;
}

export type NoteCategory =
  | 'General'
  | 'Budget & Expenses'
  | 'Investment Thesis'
  | 'Loan & Tax'
  | 'Petty Cash & Work'
  | 'Goals & Life'
  | 'Checklist';

export type NotePriority = 'low' | 'normal' | 'high';
export type NoteTone = 'default' | 'emerald' | 'amber' | 'rose' | 'sky';
export type NoteEntityType =
  | 'transaction'
  | 'mutual_fund'
  | 'stock_etf'
  | 'crypto'
  | 'loan'
  | 'goal'
  | 'account';

export interface NoteChecklistItem {
  id: string;
  text: string;
  done: boolean;
}

export interface NoteLinkedEntity {
  type: NoteEntityType;
  id: string;
  label: string;
}

export interface NoteRecord {
  id: string;
  userId: string;
  title: string;
  content: string;
  category: NoteCategory;
  scope: 'personal' | 'professional';
  priority: NotePriority;
  tone: NoteTone;
  tags: string[];
  checklist: NoteChecklistItem[];
  linkedEntity?: NoteLinkedEntity | null;
  reminderDate?: string | null; // YYYY-MM-DD
  amountRef?: number | null; // Optional INR reference figure
  isPinned: boolean;
  isArchived: boolean;
  isPrivate: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AppNotification {
  id: string;
  userId: string;
  type:
    | 'budget_alert'
    | 'emi_reminder'
    | 'sip_reminder'
    | 'unusual_spend'
    | 'mf_snapshot'
    | 'daily_summary'
    | 'note_reminder'
    | 'bill_reminder';
  title: string;
  message: string;
  severity: 'info' | 'warning' | 'alert';
  date: string; // YYYY-MM-DD
  isRead: boolean;
  actionTab?: PrimaryTab;
  actionSecondary?: SecondaryView;
  createdAt: string;
}

export interface MonthlyReport {
  id: string;
  userId: string;
  monthKey: string; // YYYY-MM
  totalIncome: number;
  totalExpenses: number;
  totalSavings: number;
  totalInvestments: number;
  totalLiabilities: number;
  netWorth: number;
  generatedAt: string;
}

export type InsurancePolicyType =
  | 'Term'
  | 'Life'
  | 'Health'
  | 'Vehicle'
  | 'Accident'
  | 'Home';

export type PremiumFrequency = 'monthly' | 'quarterly' | 'half_yearly' | 'annual';

export interface InsurancePolicy {
  id: string;
  userId: string;
  policyType: InsurancePolicyType;
  insurer: string;
  policyName: string;
  policyNumberMasked: string;
  coverageAmount: number;
  premiumAmount: number;
  premiumFrequency: PremiumFrequency;
  startDate: string; // YYYY-MM-DD
  renewalDate: string; // YYYY-MM-DD
  createdAt: string;
  updatedAt: string;
}

export type RecurringBillCategory =
  | 'Electricity'
  | 'Water'
  | 'Gas'
  | 'Mobile'
  | 'Broadband'
  | 'OTT'
  | 'School fees'
  | 'Rent'
  | 'Maintenance'
  | 'Insurance'
  | 'EMIs'
  | 'Credit card payments';

export type RecurringBillFrequency = 'monthly' | 'quarterly' | 'annual';
export type RecurringBillStatus = 'active' | 'paid' | 'paused';

export interface RecurringBill {
  id: string;
  userId: string;
  name: string;
  category: RecurringBillCategory;
  amount: number;
  frequency: RecurringBillFrequency;
  dueDay: number; // 1-31
  nextDueDate: string; // YYYY-MM-DD
  autoPay: boolean;
  status: RecurringBillStatus;
  createdAt: string;
  updatedAt: string;
}

export type LendingDirection = 'lent' | 'borrowed';
export type LendingPartyRelation =
  | 'Friend'
  | 'Family'
  | 'Business Partner'
  | 'Client'
  | 'Colleague'
  | 'Employee'
  | 'Private Lender'
  | 'Other';
export type LendingStatus = 'active' | 'partial' | 'settled';
export type LendingInterestType = 'none' | 'simple' | 'compound';

export interface LendingRepayment {
  id: string;
  date: string; // YYYY-MM-DD
  amount: number;
  mode: 'UPI' | 'Bank Transfer' | 'Cash' | 'Cheque' | 'Other';
  note?: string;
}

export interface LendingRecord {
  id: string;
  userId: string;
  direction: LendingDirection;
  personName: string;
  relation: LendingPartyRelation;
  contactPhone?: string;
  purpose?: string;
  principalAmount: number;
  interestRatePct: number;
  interestType: LendingInterestType;
  startDate: string; // YYYY-MM-DD
  dueDate?: string; // YYYY-MM-DD
  repayments: LendingRepayment[];
  paidAmount: number;
  status: LendingStatus;
  accountId?: string;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface CreditKhataItem {
  id: string;
  userId: string;
  itemName: string;
  vendorName: string;
  vendorPhone?: string;
  unit: string;
  defaultQty: number;
  unitPrice: number;
  isActive: boolean;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface CreditKhataEntry {
  id: string;
  itemId: string;
  date: string; // YYYY-MM-DD
  qty: number;
  unitPrice: number;
  amount: number;
  note?: string;
}

export interface CreditKhataSettlement {
  id: string;
  itemId: string;
  monthKey: string; // YYYY-MM
  totalQty: number;
  totalAmount: number;
  paidAmount: number;
  paidDate: string; // YYYY-MM-DD
  mode: 'UPI' | 'Cash' | 'Bank Transfer' | 'Card' | 'Other';
  accountId?: string;
  note?: string;
}

export type SavingsChallengeType =
  | 'challenge_365'
  | 'weekly_52'
  | 'envelope_100'
  | 'no_spend'
  | 'spin_save'
  | 'round_up'
  | 'custom';

export type SavingsChallengeCategory =
  | 'daily'
  | 'monthly'
  | 'spending_control'
  | 'advanced';

export type SavingsChallengeDifficulty = 'easy' | 'medium' | 'hard';

export type SavingsChallengeStatus =
  | 'active'
  | 'paused'
  | 'grace'
  | 'completed'
  | 'cancelled';

export interface SavingsChallengeDeposit {
  id: string;
  date: string; // YYYY-MM-DD
  amount: number;
  slotsCut: number[]; // Day numbers, week numbers, envelope numbers, or calendar day-of-month
  note?: string;
  accountId?: string;
  linkedTxId?: string;
  xpEarned?: number;
  source: 'manual' | 'smart_cut' | 'random_draw' | 'spin_wheel' | 'calendar' | 'round_up';
  createdAt: string;
}

export interface SavingsChallengeRecord {
  id: string;
  userId: string;
  type: SavingsChallengeType;
  category?: SavingsChallengeCategory;
  difficulty?: SavingsChallengeDifficulty;
  iconKey?: string;
  title: string;
  description?: string;
  rules?: string[];
  rewardXp?: number;
  estimatedDays?: number;
  /** Number of slots: 365 (or custom 355/180/100), 52, 100, days-in-month for no_spend, or 0 for open spin_save/round_up */
  totalSlots: number;
  /** Step/multiplier per slot: 1 for ₹1..₹365, 100 for 52-week ₹100 step, etc. */
  unitStep: number;
  /** Bonus target amount for no_spend/spin_save/round_up or total sum of slots */
  targetAmount: number;
  /** Active month key (YYYY-MM) for no_spend challenge */
  monthKey?: string;
  /** Per-slot INR amounts override if spin_save slices are customized */
  wheelSlices?: number[];
  /** Currently completed slot numbers */
  completedSlots: number[];
  /** Surplus carryover INR when a smart deposit exceeds cut slots */
  surplusBalance: number;
  /** Default account ID for optional deduction */
  defaultAccountId?: string;
  /** Optional custom start date YYYY-MM-DD */
  startDate: string;
  /** Total cumulative amount saved (cached from deposits) */
  savedAmount: number;
  /** Full log of deposits/cuts for undo, streak, and CSV export */
  deposits: SavingsChallengeDeposit[];
  /** Days marked as needed-spend for no_spend challenge */
  skippedSlots?: number[];
  /** Grace day tracking to protect streak without breaking challenge */
  graceDaysAllowed?: number;
  graceDaysUsed?: number;
  graceDates?: string[];
  /** Auto-renew setting for recurring challenges */
  autoRenew?: boolean;
  status: SavingsChallengeStatus;
  pausedAt?: string;
  cancelledAt?: string;
  completedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface SmartMoneyDatabase {
  schemaVersion: number;
  isDemoData: boolean;
  users: UserProfile[];
  bankAccounts: BankAccount[];
  transactions: Transaction[];
  expenseCategories: ExpenseCategoryRecord[];
  monthlyBudgets: MonthlyBudget[];
  incomeRecords: IncomeRecord[];
  mutualFunds: MutualFund[];
  stockHoldings?: StockHolding[];
  cryptoHoldings?: CryptoHolding[];
  investmentReturnsCache?: InvestmentReturnsCache;
  investmentSnapshots: InvestmentSnapshot[];
  sipRecords: SIPRecord[];
  loans: Loan[];
  emiRecords: EMIRecord[];
  financialGoals: FinancialGoal[];
  notes?: NoteRecord[];
  insurancePolicies?: InsurancePolicy[];
  recurringBills?: RecurringBill[];
  lendingRecords?: LendingRecord[];
  creditKhataItems?: CreditKhataItem[];
  creditKhataEntries?: CreditKhataEntry[];
  creditKhataSettlements?: CreditKhataSettlement[];
  savingsChallenges?: SavingsChallengeRecord[];
  notifications: AppNotification[];
  monthlyReports: MonthlyReport[];
}

export type PrimaryTab = 'home' | 'transactions' | 'budget' | 'investments' | 'loans' | 'reports';
export type SecondaryView =
  | 'goals'
  | 'banks'
  | 'insurance'
  | 'bills'
  | 'lending'
  | 'monthly_credit'
  | 'challenges'
  | 'calculators'
  | 'petty_cash'
  | 'notes'
  | 'more'
  | 'settings'
  | null;
