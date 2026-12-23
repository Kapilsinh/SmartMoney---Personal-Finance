import {
  boolean,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

// ============================================================================
// 1. Identity, Households & Governance
// ============================================================================

export const profiles = pgTable('profiles', {
  id: uuid('id').defaultRandom().primaryKey(),
  firebaseUid: text('firebase_uid').notNull().unique(),
  email: text('email').notNull(),
  fullName: text('full_name').notNull().default('Personal Finance 360 User'),
  avatarUrl: text('avatar_url'),
  currency: text('currency').notNull().default('INR'),
  language: text('language').notNull().default('en'),
  role: text('role').notNull().default('user'), // 'user' | 'admin'
  theme: text('theme').notNull().default('light'), // 'light' | 'dark'
  visualStyle: text('visual_style').notNull().default('nothing'), // 'nothing' | 'classic'
  privacyMaskBalances: boolean('privacy_mask_balances').notNull().default(false),
  pinEnabled: boolean('pin_enabled').notNull().default(false),
  pinHash: text('pin_hash'),
  onboardingCompleted: boolean('onboarding_completed').notNull().default(false),
  monthlyIncomeTarget: numeric('monthly_income_target', { precision: 18, scale: 4 }).notNull().default('0'),
  monthlyBudgetTarget: numeric('monthly_budget_target', { precision: 18, scale: 4 }).notNull().default('0'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const households = pgTable('households', {
  id: uuid('id').defaultRandom().primaryKey(),
  ownerUserId: uuid('owner_user_id')
    .references(() => profiles.id, { onDelete: 'cascade' })
    .notNull(),
  name: text('name').notNull(),
  baseCurrency: text('base_currency').notNull().default('INR'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const householdMembers = pgTable(
  'household_members',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    householdId: uuid('household_id')
      .references(() => households.id, { onDelete: 'cascade' })
      .notNull(),
    userId: uuid('user_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull(),
    invitedEmail: text('invited_email'),
    memberRole: text('member_role').notNull().default('member'), // 'owner' | 'admin' | 'member' | 'viewer'
    permissionsJson: jsonb('permissions_json').default({}),
    status: text('status').notNull().default('active'), // 'active' | 'invited' | 'revoked'
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (t) => [uniqueIndex('household_members_hh_user_idx').on(t.householdId, t.userId)]
);

export const consentRecords = pgTable('consent_records', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id')
    .references(() => profiles.id, { onDelete: 'cascade' })
    .notNull(),
  consentType: text('consent_type').notNull(), // 'sms_import' | 'ai_processing' | 'analytics' | 'terms'
  granted: boolean('granted').notNull().default(false),
  policyVersion: text('policy_version').notNull().default('1.0'),
  grantedAt: timestamp('granted_at').defaultNow().notNull(),
  revokedAt: timestamp('revoked_at'),
});

export const subscriptionPlans = pgTable('subscription_plans', {
  id: uuid('id').defaultRandom().primaryKey(),
  code: text('code').notNull().unique(), // 'free' | 'pro' | 'family'
  name: text('name').notNull(),
  monthlyPriceInr: numeric('monthly_price_inr', { precision: 18, scale: 4 }).notNull().default('0'),
  annualPriceInr: numeric('annual_price_inr', { precision: 18, scale: 4 }).notNull().default('0'),
  featuresJson: jsonb('features_json').default({}),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const userSubscriptions = pgTable('user_subscriptions', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id')
    .references(() => profiles.id, { onDelete: 'cascade' })
    .notNull(),
  planId: uuid('plan_id')
    .references(() => subscriptionPlans.id)
    .notNull(),
  status: text('status').notNull().default('active'), // 'active' | 'trial' | 'cancelled' | 'expired'
  startedAt: timestamp('started_at').defaultNow().notNull(),
  expiresAt: timestamp('expires_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const auditLogs = pgTable(
  'audit_logs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id').references(() => profiles.id, { onDelete: 'set null' }),
    action: text('action').notNull(),
    entityType: text('entity_type').notNull(),
    entityId: text('entity_id'),
    metadataJson: jsonb('metadata_json').default({}),
    ipHash: text('ip_hash'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [index('audit_logs_user_created_idx').on(t.userId, t.createdAt)]
);

// ============================================================================
// 2. Banking, Income, Expenses & Budgets
// ============================================================================

export const financialAccounts = pgTable(
  'financial_accounts',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull(),
    householdId: uuid('household_id').references(() => households.id, { onDelete: 'set null' }),
    legacyId: text('legacy_id'),
    bankName: text('bank_name').notNull(),
    nickname: text('nickname').notNull(),
    accountLast4: text('account_last4').notNull().default(''),
    accountType: text('account_type').notNull().default('savings'), // 'savings' | 'current' | 'cash' | 'credit_card' | 'petty_cash'
    accountScope: text('account_scope').notNull().default('personal'), // 'personal' | 'professional'
    balance: numeric('balance', { precision: 18, scale: 4 }).notNull().default('0'),
    interestRatePct: numeric('interest_rate_pct', { precision: 10, scale: 4 }).default('0'),
    smsSenderHints: jsonb('sms_sender_hints').default([]),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (t) => [index('financial_accounts_user_idx').on(t.userId)]
);

export const accountBalances = pgTable(
  'account_balances',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    accountId: uuid('account_id')
      .references(() => financialAccounts.id, { onDelete: 'cascade' })
      .notNull(),
    userId: uuid('user_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull(),
    asOfDate: text('as_of_date').notNull(), // YYYY-MM-DD
    balance: numeric('balance', { precision: 18, scale: 4 }).notNull(),
    source: text('source').notNull().default('manual'), // 'manual' | 'reconciled' | 'import'
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [index('account_balances_acct_date_idx').on(t.accountId, t.asOfDate)]
);

export const transactionCategories = pgTable(
  'transaction_categories',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull(),
    name: text('name').notNull(),
    kind: text('kind').notNull().default('expense'), // 'income' | 'expense'
    isDefault: boolean('is_default').notNull().default(false),
    monthlyDefaultBudget: numeric('monthly_default_budget', { precision: 18, scale: 4 }).notNull().default('0'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [index('tx_categories_user_idx').on(t.userId)]
);

export const transactionTags = pgTable(
  'transaction_tags',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull(),
    name: text('name').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [uniqueIndex('tx_tags_user_name_idx').on(t.userId, t.name)]
);

export const incomeSources = pgTable('income_sources', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id')
    .references(() => profiles.id, { onDelete: 'cascade' })
    .notNull(),
  name: text('name').notNull(),
  category: text('category').notNull().default('Salary'),
  isRecurring: boolean('is_recurring').notNull().default(false),
  expectedMonthlyAmount: numeric('expected_monthly_amount', { precision: 18, scale: 4 }).notNull().default('0'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const incomeRecords = pgTable(
  'income_records',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull(),
    sourceId: uuid('source_id').references(() => incomeSources.id, { onDelete: 'set null' }),
    accountId: uuid('account_id').references(() => financialAccounts.id, { onDelete: 'set null' }),
    source: text('source').notNull(),
    category: text('category').notNull().default('Salary'),
    amount: numeric('amount', { precision: 18, scale: 4 }).notNull(),
    date: text('date').notNull(),
    isRecurring: boolean('is_recurring').notNull().default(false),
    notes: text('notes').notNull().default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [index('income_records_user_date_idx').on(t.userId, t.date)]
);

export const transactions = pgTable(
  'transactions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull(),
    householdId: uuid('household_id').references(() => households.id, { onDelete: 'set null' }),
    accountId: uuid('account_id').references(() => financialAccounts.id, { onDelete: 'set null' }),
    legacyId: text('legacy_id'),
    type: text('type').notNull(), // 'debit' | 'credit' | 'transfer'
    amount: numeric('amount', { precision: 18, scale: 4 }).notNull(),
    date: text('date').notNull(), // YYYY-MM-DD
    time: text('time').notNull().default('00:00'),
    channel: text('channel').notNull().default('MANUAL'),
    merchant: text('merchant').notNull().default(''),
    description: text('description').notNull().default(''),
    note: text('note').notNull().default(''),
    category: text('category').notNull().default('Other'),
    tagsJson: jsonb('tags_json').default([]),
    source: text('source').notNull().default('manual'), // 'manual' | 'sms_import' | 'upi_import' | 'bank_import' | 'receipt_ocr' | 'voice'
    isReconciled: boolean('is_reconciled').notNull().default(true),
    isInternalTransfer: boolean('is_internal_transfer').notNull().default(false),
    transferPairId: text('transfer_pair_id'),
    splitGroupId: text('split_group_id'),
    refundOfId: text('refund_of_id'),
    dedupeHash: text('dedupe_hash'),
    sanitizedSmsText: text('sanitized_sms_text'),
    referenceId: text('reference_id'),
    isSalary: boolean('is_salary').notNull().default(false),
    isRecurring: boolean('is_recurring').notNull().default(false),
    isFlaggedHigh: boolean('is_flagged_high').notNull().default(false),
    accountScope: text('account_scope').notNull().default('personal'), // 'personal' | 'professional'
    reimbursementStatus: text('reimbursement_status').notNull().default('none'), // 'none' | 'pending' | 'reimbursed'
    reimbursedDate: text('reimbursed_date'),
    reimbursementNote: text('reimbursement_note'),
    linkedLoanId: text('linked_loan_id'),
    linkedFundId: text('linked_fund_id'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (t) => [
    index('transactions_user_date_idx').on(t.userId, t.date),
    index('transactions_user_dedupe_idx').on(t.userId, t.dedupeHash),
  ]
);

export const budgets = pgTable(
  'budgets',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull(),
    householdId: uuid('household_id').references(() => households.id, { onDelete: 'set null' }),
    monthKey: text('month_key').notNull(), // YYYY-MM or YYYY (annual) or YYYY-Wxx (weekly)
    periodType: text('period_type').notNull().default('monthly'), // 'weekly' | 'monthly' | 'annual' | 'family'
    plannedIncome: numeric('planned_income', { precision: 18, scale: 4 }).notNull().default('0'),
    rolloverEnabled: boolean('rollover_enabled').notNull().default(false),
    rolloverAmount: numeric('rollover_amount', { precision: 18, scale: 4 }).notNull().default('0'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (t) => [index('budgets_user_month_idx').on(t.userId, t.monthKey)]
);

export const budgetCategories = pgTable(
  'budget_categories',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    budgetId: uuid('budget_id')
      .references(() => budgets.id, { onDelete: 'cascade' })
      .notNull(),
    userId: uuid('user_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull(),
    category: text('category').notNull(),
    plannedAmount: numeric('planned_amount', { precision: 18, scale: 4 }).notNull().default('0'),
    alertThresholdPct: integer('alert_threshold_pct').notNull().default(90),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [index('budget_categories_budget_idx').on(t.budgetId)]
);

// ============================================================================
// 3. Consolidated Investments & Assets
// ============================================================================

export const investmentAccounts = pgTable('investment_accounts', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id')
    .references(() => profiles.id, { onDelete: 'cascade' })
    .notNull(),
  platform: text('platform').notNull(), // 'Groww' | 'Zerodha' | 'AngelOne' | 'INDmoney' | etc.
  accountLabel: text('account_label').notNull(),
  accountType: text('account_type').notNull().default('demat'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const investmentAssets = pgTable('investment_assets', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id')
    .references(() => profiles.id, { onDelete: 'cascade' })
    .notNull(),
  assetClass: text('asset_class').notNull(), // 'mutual_fund' | 'stock' | 'etf' | 'crypto' | 'epf' | 'ppf' | 'nps' | 'fd' | 'gold' | 'real_estate'
  symbol: text('symbol').notNull(),
  name: text('name').notNull(),
  metadataJson: jsonb('metadata_json').default({}),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const investmentTransactions = pgTable('investment_transactions', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id')
    .references(() => profiles.id, { onDelete: 'cascade' })
    .notNull(),
  assetId: uuid('asset_id').references(() => investmentAssets.id, { onDelete: 'set null' }),
  txType: text('tx_type').notNull(), // 'buy' | 'sell' | 'sip' | 'dividend' | 'redemption'
  quantity: numeric('quantity', { precision: 20, scale: 8 }).notNull().default('0'),
  unitPrice: numeric('unit_price', { precision: 18, scale: 4 }).notNull().default('0'),
  totalAmount: numeric('total_amount', { precision: 18, scale: 4 }).notNull(),
  txDate: text('tx_date').notNull(),
  notes: text('notes').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const mutualFunds = pgTable(
  'mutual_funds',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull(),
    legacyId: text('legacy_id'),
    schemeName: text('scheme_name').notNull(),
    schemeCode: integer('scheme_code'),
    amcName: text('amc_name').notNull().default('AMC'),
    platform: text('platform').notNull().default('Other'),
    assetClass: text('asset_class').notNull().default('Equity'), // 'Equity' | 'Debt' | 'Hybrid'
    subCategory: text('sub_category').notNull().default(''),
    planOption: text('plan_option').notNull().default('Direct'), // 'Direct' | 'Regular'
    dividendOption: text('dividend_option').notNull().default('Growth'), // 'Growth' | 'IDCW'
    investedAmount: numeric('invested_amount', { precision: 18, scale: 4 }).notNull().default('0'),
    currentValue: numeric('current_value', { precision: 18, scale: 4 }).notNull().default('0'),
    units: numeric('units', { precision: 20, scale: 8 }),
    avgNav: numeric('avg_nav', { precision: 18, scale: 4 }),
    nav: numeric('nav', { precision: 18, scale: 4 }),
    navDate: text('nav_date'),
    navSource: text('nav_source').notNull().default('manual'),
    sipAmount: numeric('sip_amount', { precision: 18, scale: 4 }).notNull().default('0'),
    sipDate: integer('sip_date'),
    xirrPct: numeric('xirr_pct', { precision: 10, scale: 4 }),
    xirrIsVerified: boolean('xirr_is_verified').notNull().default(false),
    realizedPnl: numeric('realized_pnl', { precision: 18, scale: 4 }).notNull().default('0'),
    folioHint: text('folio_hint'),
    fingerprint: text('fingerprint').notNull().default(''),
    lastVerifiedAt: text('last_verified_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (t) => [index('mutual_funds_user_idx').on(t.userId)]
);

export const mutualFundHoldings = pgTable('mutual_fund_holdings', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id')
    .references(() => profiles.id, { onDelete: 'cascade' })
    .notNull(),
  fundId: uuid('fund_id')
    .references(() => mutualFunds.id, { onDelete: 'cascade' })
    .notNull(),
  txType: text('tx_type').notNull().default('lumpsum'), // 'sip' | 'lumpsum' | 'redemption' | 'switch'
  unitsDelta: numeric('units_delta', { precision: 20, scale: 8 }).notNull().default('0'),
  navAtTx: numeric('nav_at_tx', { precision: 18, scale: 4 }).notNull().default('0'),
  amount: numeric('amount', { precision: 18, scale: 4 }).notNull(),
  txDate: text('tx_date').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const sipPlans = pgTable('sip_plans', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id')
    .references(() => profiles.id, { onDelete: 'cascade' })
    .notNull(),
  fundId: uuid('fund_id').references(() => mutualFunds.id, { onDelete: 'cascade' }),
  legacyId: text('legacy_id'),
  schemeName: text('scheme_name').notNull(),
  monthlyAmount: numeric('monthly_amount', { precision: 18, scale: 4 }).notNull(),
  plannedDay: integer('planned_day').notNull().default(5),
  stepUpPct: numeric('step_up_pct', { precision: 10, scale: 4 }).notNull().default('0'),
  status: text('status').notNull().default('active'),
  executedMonths: jsonb('executed_months').default([]),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const navHistory = pgTable(
  'nav_history',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    schemeCode: integer('scheme_code').notNull(),
    navDate: text('nav_date').notNull(), // YYYY-MM-DD
    nav: numeric('nav', { precision: 18, scale: 4 }).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [uniqueIndex('nav_history_scheme_date_idx').on(t.schemeCode, t.navDate)]
);

export const stockHoldings = pgTable(
  'stock_holdings',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull(),
    legacyId: text('legacy_id'),
    symbol: text('symbol').notNull(),
    exchange: text('exchange').notNull().default('NSE'),
    instrumentType: text('instrument_type').notNull().default('Stock'), // 'Stock' | 'ETF' | 'Gold ETF' | 'SGB'
    name: text('name').notNull(),
    sector: text('sector').notNull().default('General'),
    platform: text('platform').notNull().default('Other'),
    quantity: numeric('quantity', { precision: 20, scale: 8 }).notNull().default('0'),
    avgBuyPrice: numeric('avg_buy_price', { precision: 18, scale: 4 }).notNull().default('0'),
    currentPrice: numeric('current_price', { precision: 18, scale: 4 }).notNull().default('0'),
    previousClose: numeric('previous_close', { precision: 18, scale: 4 }),
    dayChangePct: numeric('day_change_pct', { precision: 10, scale: 4 }),
    priceSource: text('price_source').notNull().default('manual'),
    lastPriceAt: text('last_price_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (t) => [index('stock_holdings_user_idx').on(t.userId)]
);

export const stockTransactions = pgTable('stock_transactions', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id')
    .references(() => profiles.id, { onDelete: 'cascade' })
    .notNull(),
  holdingId: uuid('holding_id').references(() => stockHoldings.id, { onDelete: 'cascade' }),
  symbol: text('symbol').notNull(),
  txType: text('tx_type').notNull(), // 'buy' | 'sell' | 'dividend'
  quantity: numeric('quantity', { precision: 20, scale: 8 }).notNull(),
  price: numeric('price', { precision: 18, scale: 4 }).notNull(),
  charges: numeric('charges', { precision: 18, scale: 4 }).notNull().default('0'),
  txDate: text('tx_date').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// Unified table for EPF, VPF, PPF, NPS, FD, RD, Bonds, SGB, Gold, Silver, Crypto, Real Estate & Other Assets
export const assetRecords = pgTable(
  'asset_records',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull(),
    legacyId: text('legacy_id'),
    assetType: text('asset_type').notNull(), // 'crypto' | 'epf' | 'vpf' | 'ppf' | 'nps' | 'fd' | 'rd' | 'bond' | 'sgb' | 'gold' | 'silver' | 'real_estate' | 'other'
    name: text('name').notNull(),
    symbolOrRef: text('symbol_or_ref'),
    provider: text('provider').notNull().default(''),
    quantity: numeric('quantity', { precision: 20, scale: 8 }).notNull().default('1'),
    investedAmount: numeric('invested_amount', { precision: 18, scale: 4 }).notNull().default('0'),
    currentValue: numeric('current_value', { precision: 18, scale: 4 }).notNull().default('0'),
    interestRatePct: numeric('interest_rate_pct', { precision: 10, scale: 4 }),
    maturityDate: text('maturity_date'),
    priceSource: text('price_source').notNull().default('manual'),
    metadataJson: jsonb('metadata_json').default({}),
    lastValuedAt: text('last_valued_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (t) => [index('asset_records_user_type_idx').on(t.userId, t.assetType)]
);

export const assetValuations = pgTable('asset_valuations', {
  id: uuid('id').defaultRandom().primaryKey(),
  assetRecordId: uuid('asset_record_id')
    .references(() => assetRecords.id, { onDelete: 'cascade' })
    .notNull(),
  userId: uuid('user_id')
    .references(() => profiles.id, { onDelete: 'cascade' })
    .notNull(),
  valuationDate: text('valuation_date').notNull(),
  value: numeric('value', { precision: 18, scale: 4 }).notNull(),
  source: text('source').notNull().default('manual'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// ============================================================================
// 4. Loans, Credit Cards, Goals, Bills & Notes
// ============================================================================

export const loans = pgTable(
  'loans',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull(),
    legacyId: text('legacy_id'),
    name: text('name').notNull(),
    loanType: text('loan_type').notNull().default('Personal Loan'),
    lender: text('lender').notNull().default(''),
    principalAmount: numeric('principal_amount', { precision: 18, scale: 4 }).notNull(),
    interestRateAnnual: numeric('interest_rate_annual', { precision: 10, scale: 4 }).notNull(),
    tenureMonths: integer('tenure_months').notNull(),
    emiAmount: numeric('emi_amount', { precision: 18, scale: 4 }).notNull(),
    startDate: text('start_date').notNull(),
    maturityDate: text('maturity_date'),
    emisPaid: integer('emis_paid').notNull().default(0),
    outstandingPrincipal: numeric('outstanding_principal', { precision: 18, scale: 4 }).notNull(),
    prepaymentsTotal: numeric('prepayments_total', { precision: 18, scale: 4 }).notNull().default('0'),
    emiDay: integer('emi_day').notNull().default(5),
    accountId: uuid('account_id').references(() => financialAccounts.id, { onDelete: 'set null' }),
    autoMatchSms: boolean('auto_match_sms').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (t) => [index('loans_user_idx').on(t.userId)]
);

export const loanSchedules = pgTable('loan_schedules', {
  id: uuid('id').defaultRandom().primaryKey(),
  loanId: uuid('loan_id')
    .references(() => loans.id, { onDelete: 'cascade' })
    .notNull(),
  userId: uuid('user_id')
    .references(() => profiles.id, { onDelete: 'cascade' })
    .notNull(),
  installmentNo: integer('installment_no').notNull(),
  dueDate: text('due_date').notNull(),
  emiAmount: numeric('emi_amount', { precision: 18, scale: 4 }).notNull(),
  principalComponent: numeric('principal_component', { precision: 18, scale: 4 }).notNull(),
  interestComponent: numeric('interest_component', { precision: 18, scale: 4 }).notNull(),
  closingBalance: numeric('closing_balance', { precision: 18, scale: 4 }).notNull(),
  status: text('status').notNull().default('upcoming'),
});

export const loanPayments = pgTable('loan_payments', {
  id: uuid('id').defaultRandom().primaryKey(),
  loanId: uuid('loan_id')
    .references(() => loans.id, { onDelete: 'cascade' })
    .notNull(),
  userId: uuid('user_id')
    .references(() => profiles.id, { onDelete: 'cascade' })
    .notNull(),
  paymentDate: text('payment_date').notNull(),
  amount: numeric('amount', { precision: 18, scale: 4 }).notNull(),
  principalPaid: numeric('principal_paid', { precision: 18, scale: 4 }).notNull().default('0'),
  interestPaid: numeric('interest_paid', { precision: 18, scale: 4 }).notNull().default('0'),
  transactionId: uuid('transaction_id').references(() => transactions.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const loanPrepayments = pgTable('loan_prepayments', {
  id: uuid('id').defaultRandom().primaryKey(),
  loanId: uuid('loan_id')
    .references(() => loans.id, { onDelete: 'cascade' })
    .notNull(),
  userId: uuid('user_id')
    .references(() => profiles.id, { onDelete: 'cascade' })
    .notNull(),
  prepaymentDate: text('prepayment_date').notNull(),
  amount: numeric('amount', { precision: 18, scale: 4 }).notNull(),
  interestSavedEstimate: numeric('interest_saved_estimate', { precision: 18, scale: 4 }).default('0'),
  notes: text('notes').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const creditCards = pgTable('credit_cards', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id')
    .references(() => profiles.id, { onDelete: 'cascade' })
    .notNull(),
  cardName: text('card_name').notNull(),
  issuerBank: text('issuer_bank').notNull(),
  last4: text('last4').notNull().default(''),
  creditLimit: numeric('credit_limit', { precision: 18, scale: 4 }).notNull().default('0'),
  outstandingDue: numeric('outstanding_due', { precision: 18, scale: 4 }).notNull().default('0'),
  minAmountDue: numeric('min_amount_due', { precision: 18, scale: 4 }).notNull().default('0'),
  billingDay: integer('billing_day').notNull().default(15),
  dueDay: integer('due_day').notNull().default(5),
  annualFee: numeric('annual_fee', { precision: 18, scale: 4 }).notNull().default('0'),
  rewardPoints: integer('reward_points').notNull().default(0),
  cashbackEarned: numeric('cashback_earned', { precision: 18, scale: 4 }).notNull().default('0'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const cardTransactions = pgTable('card_transactions', {
  id: uuid('id').defaultRandom().primaryKey(),
  cardId: uuid('card_id')
    .references(() => creditCards.id, { onDelete: 'cascade' })
    .notNull(),
  userId: uuid('user_id')
    .references(() => profiles.id, { onDelete: 'cascade' })
    .notNull(),
  merchant: text('merchant').notNull(),
  category: text('category').notNull().default('Other'),
  amount: numeric('amount', { precision: 18, scale: 4 }).notNull(),
  txDate: text('tx_date').notNull(),
  isPayment: boolean('is_payment').notNull().default(false),
  notes: text('notes').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const financialGoals = pgTable(
  'financial_goals',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull(),
    householdId: uuid('household_id').references(() => households.id, { onDelete: 'set null' }),
    legacyId: text('legacy_id'),
    name: text('name').notNull(),
    goalType: text('goal_type').notNull().default('Custom'),
    targetAmount: numeric('target_amount', { precision: 18, scale: 4 }).notNull(),
    currentAmount: numeric('current_amount', { precision: 18, scale: 4 }).notNull().default('0'),
    targetDate: text('target_date').notNull(),
    monthlyContribution: numeric('monthly_contribution', { precision: 18, scale: 4 }).notNull().default('0'),
    linkedFundIds: jsonb('linked_fund_ids').default([]),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (t) => [index('financial_goals_user_idx').on(t.userId)]
);

export const goalContributions = pgTable('goal_contributions', {
  id: uuid('id').defaultRandom().primaryKey(),
  goalId: uuid('goal_id')
    .references(() => financialGoals.id, { onDelete: 'cascade' })
    .notNull(),
  userId: uuid('user_id')
    .references(() => profiles.id, { onDelete: 'cascade' })
    .notNull(),
  amount: numeric('amount', { precision: 18, scale: 4 }).notNull(),
  contributionDate: text('contribution_date').notNull(),
  notes: text('notes').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const recurringBills = pgTable('recurring_bills', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id')
    .references(() => profiles.id, { onDelete: 'cascade' })
    .notNull(),
  name: text('name').notNull(),
  category: text('category').notNull().default('Subscriptions'),
  amount: numeric('amount', { precision: 18, scale: 4 }).notNull(),
  frequency: text('frequency').notNull().default('monthly'), // 'monthly' | 'quarterly' | 'annual'
  dueDay: integer('due_day').notNull().default(1),
  nextDueDate: text('next_due_date').notNull(),
  autoPay: boolean('auto_pay').notNull().default(false),
  status: text('status').notNull().default('active'), // 'active' | 'paid' | 'paused'
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const notes = pgTable(
  'notes',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull(),
    legacyId: text('legacy_id'),
    title: text('title').notNull().default(''),
    content: text('content').notNull().default(''),
    category: text('category').notNull().default('General'),
    scope: text('scope').notNull().default('personal'),
    priority: text('priority').notNull().default('normal'),
    tone: text('tone').notNull().default('default'),
    tagsJson: jsonb('tags_json').default([]),
    checklistJson: jsonb('checklist_json').default([]),
    linkedEntityJson: jsonb('linked_entity_json'),
    reminderDate: text('reminder_date'),
    amountRef: numeric('amount_ref', { precision: 18, scale: 4 }),
    isPinned: boolean('is_pinned').notNull().default(false),
    isArchived: boolean('is_archived').notNull().default(false),
    isPrivate: boolean('is_private').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (t) => [index('notes_user_idx').on(t.userId)]
);

// ============================================================================
// 5. Insurance & Tax
// ============================================================================

export const insurancePolicies = pgTable('insurance_policies', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id')
    .references(() => profiles.id, { onDelete: 'cascade' })
    .notNull(),
  policyType: text('policy_type').notNull(), // 'Life' | 'Term' | 'Health' | 'Vehicle' | 'Accident' | 'Home'
  insurer: text('insurer').notNull(),
  policyName: text('policy_name').notNull(),
  policyNumberMasked: text('policy_number_masked').notNull().default(''),
  coverageAmount: numeric('coverage_amount', { precision: 18, scale: 4 }).notNull(),
  premiumAmount: numeric('premium_amount', { precision: 18, scale: 4 }).notNull(),
  premiumFrequency: text('premium_frequency').notNull().default('annual'),
  startDate: text('start_date').notNull(),
  renewalDate: text('renewal_date').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const taxProfiles = pgTable('tax_profiles', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id')
    .references(() => profiles.id, { onDelete: 'cascade' })
    .notNull(),
  financialYear: text('financial_year').notNull(), // e.g. '2025-26'
  preferredRegime: text('preferred_regime').notNull().default('new'), // 'old' | 'new'
  grossSalary: numeric('gross_salary', { precision: 18, scale: 4 }).notNull().default('0'),
  hraReceived: numeric('hra_received', { precision: 18, scale: 4 }).notNull().default('0'),
  rentPaidAnnual: numeric('rent_paid_annual', { precision: 18, scale: 4 }).notNull().default('0'),
  tdsDeducted: numeric('tds_deducted', { precision: 18, scale: 4 }).notNull().default('0'),
  stcgEquity: numeric('stcg_equity', { precision: 18, scale: 4 }).notNull().default('0'),
  ltcgEquity: numeric('ltcg_equity', { precision: 18, scale: 4 }).notNull().default('0'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const taxDeductions = pgTable('tax_deductions', {
  id: uuid('id').defaultRandom().primaryKey(),
  taxProfileId: uuid('tax_profile_id')
    .references(() => taxProfiles.id, { onDelete: 'cascade' })
    .notNull(),
  userId: uuid('user_id')
    .references(() => profiles.id, { onDelete: 'cascade' })
    .notNull(),
  section: text('section').notNull(), // '80C' | '80D' | '80CCD1B' | '24B' | 'HRA' | 'OTHER'
  description: text('description').notNull(),
  amount: numeric('amount', { precision: 18, scale: 4 }).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// ============================================================================
// 6. Imports, Integrations, AI & Notifications
// ============================================================================

export const importedFiles = pgTable('imported_files', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id')
    .references(() => profiles.id, { onDelete: 'cascade' })
    .notNull(),
  fileName: text('file_name').notNull(),
  fileType: text('file_type').notNull(), // 'pdf' | 'xlsx' | 'csv' | 'image'
  documentKind: text('document_kind').notNull(), // 'bank_statement' | 'cas' | 'mf_screenshot' | 'receipt' | 'form16'
  sizeBytes: integer('size_bytes').notNull().default(0),
  sha256: text('sha256').notNull().default(''),
  status: text('status').notNull().default('uploaded'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const importJobs = pgTable('import_jobs', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id')
    .references(() => profiles.id, { onDelete: 'cascade' })
    .notNull(),
  fileId: uuid('file_id').references(() => importedFiles.id, { onDelete: 'set null' }),
  status: text('status').notNull().default('pending_review'), // 'pending_review' | 'approved' | 'failed'
  extractedCount: integer('extracted_count').notNull().default(0),
  duplicateCount: integer('duplicate_count').notNull().default(0),
  savedCount: integer('saved_count').notNull().default(0),
  errorMessage: text('error_message'),
  summaryJson: jsonb('summary_json').default({}),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const integrationProviders = pgTable('integration_providers', {
  id: uuid('id').defaultRandom().primaryKey(),
  code: text('code').notNull().unique(),
  name: text('name').notNull(),
  category: text('category').notNull(), // 'market_data' | 'automation' | 'sms' | 'storage'
  isEnabled: boolean('is_enabled').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const userIntegrations = pgTable('user_integrations', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id')
    .references(() => profiles.id, { onDelete: 'cascade' })
    .notNull(),
  providerId: uuid('provider_id')
    .references(() => integrationProviders.id, { onDelete: 'cascade' })
    .notNull(),
  status: text('status').notNull().default('connected'),
  configMaskedJson: jsonb('config_masked_json').default({}),
  lastSyncAt: timestamp('last_sync_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const syncLogs = pgTable('sync_logs', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id')
    .references(() => profiles.id, { onDelete: 'cascade' })
    .notNull(),
  providerCode: text('provider_code').notNull(),
  status: text('status').notNull(), // 'ok' | 'partial' | 'failed'
  recordsSynced: integer('records_synced').notNull().default(0),
  message: text('message'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const aiConversations = pgTable('ai_conversations', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id')
    .references(() => profiles.id, { onDelete: 'cascade' })
    .notNull(),
  title: text('title').notNull().default('Financial Chat'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const aiMessages = pgTable('ai_messages', {
  id: uuid('id').defaultRandom().primaryKey(),
  conversationId: uuid('conversation_id')
    .references(() => aiConversations.id, { onDelete: 'cascade' })
    .notNull(),
  userId: uuid('user_id')
    .references(() => profiles.id, { onDelete: 'cascade' })
    .notNull(),
  role: text('role').notNull(), // 'user' | 'assistant'
  content: text('content').notNull(),
  tokensEstimate: integer('tokens_estimate').notNull().default(0),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const notifications = pgTable(
  'notifications',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull(),
    type: text('type').notNull(),
    title: text('title').notNull(),
    message: text('message').notNull(),
    severity: text('severity').notNull().default('info'), // 'info' | 'warning' | 'alert'
    date: text('date').notNull(),
    isRead: boolean('is_read').notNull().default(false),
    actionTab: text('action_tab'),
    actionSecondary: text('action_secondary'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [index('notifications_user_read_idx').on(t.userId, t.isRead)]
);
