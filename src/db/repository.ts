import { and, desc, eq, inArray } from 'drizzle-orm';
import { db } from './index.ts';
import {
  assetRecords,
  auditLogs,
  budgetCategories,
  budgets,
  consentRecords,
  creditCards,
  financialAccounts,
  financialGoals,
  householdMembers,
  households,
  insurancePolicies,
  loans,
  mutualFunds,
  notes,
  notifications,
  profiles,
  recurringBills,
  sipPlans,
  stockHoldings,
  taxProfiles,
  transactions,
} from './schema.ts';

export interface FirebaseUserInfo {
  uid: string;
  email: string;
  name?: string;
  picture?: string;
}

function toNum(v: unknown, fallback = 0): number {
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function toStrNum(v: unknown, fallback = '0'): string {
  const n = typeof v === 'number' ? v : Number(v);
  if (!Number.isFinite(n)) return fallback;
  return String(n);
}

function wrapDbError(context: string, error: unknown): Error {
  console.error(`[PF360 DB] ${context}:`, error);
  return new Error('Database operation failed. Please try again.', { cause: error });
}

export async function upsertProfileFromFirebase(info: FirebaseUserInfo) {
  try {
    const cleanEmail = (info.email || '').trim().toLowerCase();
    const cleanName = (info.name || cleanEmail.split('@')[0] || 'Personal Finance 360 User').slice(0, 120);
    const rows = await db
      .insert(profiles)
      .values({
        firebaseUid: info.uid,
        email: cleanEmail,
        fullName: cleanName,
        avatarUrl: info.picture || null,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: profiles.firebaseUid,
        set: {
          email: cleanEmail || undefined,
          avatarUrl: info.picture || undefined,
          updatedAt: new Date(),
        },
      })
      .returning();
    return rows[0];
  } catch (error) {
    throw wrapDbError('upsertProfileFromFirebase', error);
  }
}

export async function writeAuditLog(
  userId: string | null,
  action: string,
  entityType: string,
  entityId?: string | null,
  metadata?: Record<string, unknown>
): Promise<void> {
  try {
    await db.insert(auditLogs).values({
      userId,
      action: action.slice(0, 80),
      entityType: entityType.slice(0, 60),
      entityId: entityId ? String(entityId).slice(0, 120) : null,
      metadataJson: metadata || {},
    });
  } catch (error) {
    console.error('[PF360 DB] audit log write skipped:', error);
  }
}

export async function ensureDefaultHousehold(userId: string, ownerName: string) {
  try {
    const existing = await db
      .select()
      .from(households)
      .where(eq(households.ownerUserId, userId))
      .limit(1);
    if (existing.length > 0) return existing[0];
    const [hh] = await db
      .insert(households)
      .values({
        ownerUserId: userId,
        name: `${ownerName.split(' ')[0] || 'My'} Household`,
        baseCurrency: 'INR',
      })
      .returning();
    await db
      .insert(householdMembers)
      .values({
        householdId: hh.id,
        userId,
        memberRole: 'owner',
        status: 'active',
        permissionsJson: { readAll: true, writeAll: true, manageMembers: true },
      })
      .onConflictDoNothing();
    return hh;
  } catch (error) {
    throw wrapDbError('ensureDefaultHousehold', error);
  }
}

export async function completeOnboarding(
  userId: string,
  payload: {
    fullName?: string;
    monthlyIncomeTarget?: number;
    monthlyBudgetTarget?: number;
    theme?: 'light' | 'dark';
    visualStyle?: 'nothing' | 'classic';
    initialAccount?: {
      bankName: string;
      nickname: string;
      accountType: 'savings' | 'current' | 'cash' | 'petty_cash';
      accountLast4?: string;
      balance: number;
    } | null;
    acceptTerms?: boolean;
    acceptAiConsent?: boolean;
  }
) {
  try {
    const now = new Date();
    const [profile] = await db
      .update(profiles)
      .set({
        fullName: payload.fullName?.trim().slice(0, 120) || undefined,
        monthlyIncomeTarget: toStrNum(payload.monthlyIncomeTarget ?? 0),
        monthlyBudgetTarget: toStrNum(payload.monthlyBudgetTarget ?? 0),
        theme: payload.theme === 'dark' ? 'dark' : 'light',
        visualStyle: payload.visualStyle === 'classic' ? 'classic' : 'nothing',
        onboardingCompleted: true,
        updatedAt: now,
      })
      .where(eq(profiles.id, userId))
      .returning();

    const household = await ensureDefaultHousehold(userId, profile.fullName);

    if (payload.acceptTerms) {
      await db.insert(consentRecords).values({
        userId,
        consentType: 'terms',
        granted: true,
        policyVersion: '1.0',
      });
    }
    if (payload.acceptAiConsent) {
      await db.insert(consentRecords).values({
        userId,
        consentType: 'ai_processing',
        granted: true,
        policyVersion: '1.0',
      });
    }

    if (payload.initialAccount && payload.initialAccount.bankName?.trim()) {
      const existingAccts = await db
        .select({ id: financialAccounts.id })
        .from(financialAccounts)
        .where(eq(financialAccounts.userId, userId))
        .limit(1);
      if (existingAccts.length === 0) {
        await db.insert(financialAccounts).values({
          userId,
          householdId: household.id,
          bankName: payload.initialAccount.bankName.trim().slice(0, 80),
          nickname: (payload.initialAccount.nickname || payload.initialAccount.bankName)
            .trim()
            .slice(0, 80),
          accountLast4: (payload.initialAccount.accountLast4 || '').replace(/\D/g, '').slice(0, 4),
          accountType: payload.initialAccount.accountType || 'savings',
          accountScope: payload.initialAccount.accountType === 'petty_cash' ? 'professional' : 'personal',
          balance: toStrNum(payload.initialAccount.balance ?? 0),
        });
      }
    }

    await writeAuditLog(userId, 'ONBOARDING_COMPLETED', 'profiles', userId);
    return { profile, household };
  } catch (error) {
    throw wrapDbError('completeOnboarding', error);
  }
}

export async function getUserCountsAndBootstrap(userId: string) {
  try {
    const [profile] = await db.select().from(profiles).where(eq(profiles.id, userId)).limit(1);
    if (!profile) {
      throw new Error('Profile not found.');
    }

    const [
      acctRows,
      txRows,
      mfRows,
      sipRows,
      stockRows,
      assetRows,
      loanRows,
      goalRows,
      noteRows,
      budgetRows,
      budgetCatRows,
      cardRows,
      insRows,
      billRows,
      taxRows,
      notifRows,
      recentAuditRows,
      hhRows,
    ] = await Promise.all([
      db.select().from(financialAccounts).where(eq(financialAccounts.userId, userId)),
      db
        .select()
        .from(transactions)
        .where(eq(transactions.userId, userId))
        .orderBy(desc(transactions.date), desc(transactions.createdAt))
        .limit(1500),
      db.select().from(mutualFunds).where(eq(mutualFunds.userId, userId)),
      db.select().from(sipPlans).where(eq(sipPlans.userId, userId)),
      db.select().from(stockHoldings).where(eq(stockHoldings.userId, userId)),
      db.select().from(assetRecords).where(eq(assetRecords.userId, userId)),
      db.select().from(loans).where(eq(loans.userId, userId)),
      db.select().from(financialGoals).where(eq(financialGoals.userId, userId)),
      db.select().from(notes).where(eq(notes.userId, userId)),
      db.select().from(budgets).where(eq(budgets.userId, userId)),
      db.select().from(budgetCategories).where(eq(budgetCategories.userId, userId)),
      db.select().from(creditCards).where(eq(creditCards.userId, userId)),
      db.select().from(insurancePolicies).where(eq(insurancePolicies.userId, userId)),
      db.select().from(recurringBills).where(eq(recurringBills.userId, userId)),
      db.select().from(taxProfiles).where(eq(taxProfiles.userId, userId)),
      db
        .select()
        .from(notifications)
        .where(eq(notifications.userId, userId))
        .orderBy(desc(notifications.createdAt))
        .limit(40),
      db
        .select()
        .from(auditLogs)
        .where(eq(auditLogs.userId, userId))
        .orderBy(desc(auditLogs.createdAt))
        .limit(20),
      db.select().from(households).where(eq(households.ownerUserId, userId)).limit(1),
    ]);

    const cryptoAssets = assetRows.filter((a) => a.assetType === 'crypto');
    const lendingAssets = assetRows.filter(
      (a) => a.assetType === 'lending' || a.assetType === 'borrowing'
    );
    const khataAssets = assetRows.filter((a) => a.assetType === 'credit_khata');
    const challengeAssets = assetRows.filter((a) => a.assetType === 'savings_challenge');
    const otherAssets = assetRows.filter(
      (a) =>
        a.assetType !== 'crypto' &&
        a.assetType !== 'lending' &&
        a.assetType !== 'borrowing' &&
        a.assetType !== 'credit_khata' &&
        a.assetType !== 'savings_challenge'
    );

    const accountLegacyMap = new Map<string, string>();
    const clientAccounts = acctRows.map((a) => {
      const cid = a.legacyId || a.id;
      accountLegacyMap.set(a.id, cid);
      return {
        id: cid,
        userId: profile.id,
        bankName: a.bankName,
        nickname: a.nickname,
        accountLast4: a.accountLast4,
        accountType:
          a.accountType === 'current' ||
          a.accountType === 'credit_card' ||
          a.accountType === 'petty_cash'
            ? a.accountType
            : 'savings',
        accountScope: a.accountScope === 'professional' ? 'professional' : 'personal',
        balance: toNum(a.balance),
        smsSenderHints: Array.isArray(a.smsSenderHints) ? (a.smsSenderHints as string[]) : [],
        createdAt: a.createdAt.toISOString(),
        updatedAt: a.updatedAt.toISOString(),
      };
    });

    const clientTransactions = txRows.map((t) => {
      const meta =
        t.tagsJson && typeof t.tagsJson === 'object' && !Array.isArray(t.tagsJson)
          ? (t.tagsJson as Record<string, unknown>)
          : {};
      return {
        id: t.legacyId || t.id,
        userId: profile.id,
        accountId: t.accountId ? accountLegacyMap.get(t.accountId) || t.accountId : '',
        type: t.type === 'credit' ? 'credit' : 'debit',
        amount: toNum(t.amount),
        date: t.date,
        time: t.time,
        channel: t.channel,
        merchant: t.merchant,
        description: t.description || t.note || '',
        category: t.category,
        source: t.source === 'sms_import' ? 'sms_import' : 'manual',
        isReconciled: t.isReconciled,
        smsHash: t.dedupeHash || undefined,
        sanitizedSmsText: t.sanitizedSmsText || undefined,
        referenceId: t.referenceId || undefined,
        isSalary: t.isSalary,
        isRecurring: t.isRecurring,
        isFlaggedHigh: t.isFlaggedHigh,
        linkedLoanId: t.linkedLoanId || undefined,
        linkedFundId: t.linkedFundId || undefined,
        accountScope: t.accountScope === 'professional' ? 'professional' : 'personal',
        reimbursementStatus:
          t.reimbursementStatus === 'pending' || t.reimbursementStatus === 'reimbursed'
            ? t.reimbursementStatus
            : 'none',
        reimbursedDate: t.reimbursedDate || undefined,
        reimbursementNote: t.reimbursementNote || undefined,
        billNumber: typeof meta.billNumber === 'string' && meta.billNumber ? meta.billNumber : undefined,
        billDate: typeof meta.billDate === 'string' && meta.billDate ? meta.billDate : undefined,
        vendor: typeof meta.vendor === 'string' && meta.vendor ? meta.vendor : undefined,
        remark: typeof meta.remark === 'string' && meta.remark ? meta.remark : undefined,
        createdAt: t.createdAt.toISOString(),
        updatedAt: t.updatedAt.toISOString(),
      };
    });

    const mfLegacyMap = new Map<string, string>();
    const clientMutualFunds = mfRows.map((f) => {
      const cid = f.legacyId || f.id;
      mfLegacyMap.set(f.id, cid);
      return {
        id: cid,
        userId: profile.id,
        schemeName: f.schemeName,
        schemeCode: f.schemeCode,
        amcName: f.amcName,
        platform: f.platform,
        assetClass: f.assetClass,
        subCategory: f.subCategory,
        investedAmount: toNum(f.investedAmount),
        currentValue: toNum(f.currentValue),
        units: f.units !== null ? toNum(f.units) : null,
        nav: f.nav !== null ? toNum(f.nav) : null,
        navDate: f.navDate,
        navSource: f.navSource,
        sipAmount: toNum(f.sipAmount),
        sipDate: f.sipDate,
        xirrPct: f.xirrPct !== null ? toNum(f.xirrPct) : null,
        xirrIsVerified: f.xirrIsVerified,
        folioHint: f.folioHint || undefined,
        fingerprint: f.fingerprint,
        lastVerifiedAt: f.lastVerifiedAt || f.updatedAt.toISOString().slice(0, 10),
        createdAt: f.createdAt.toISOString(),
        updatedAt: f.updatedAt.toISOString(),
      };
    });

    const clientSips = sipRows.map((s) => ({
      id: s.legacyId || s.id,
      userId: profile.id,
      fundId: s.fundId ? mfLegacyMap.get(s.fundId) || s.fundId : '',
      schemeName: s.schemeName,
      monthlyAmount: toNum(s.monthlyAmount),
      plannedDay: s.plannedDay,
      stepUpPct: toNum(s.stepUpPct),
      status: s.status === 'paused' ? 'paused' : 'active',
      executedMonths: Array.isArray(s.executedMonths) ? (s.executedMonths as string[]) : [],
      createdAt: s.createdAt.toISOString(),
      updatedAt: s.updatedAt.toISOString(),
    }));

    const clientStocks = stockRows.map((s) => ({
      id: s.legacyId || s.id,
      userId: profile.id,
      symbol: s.symbol,
      exchange: s.exchange === 'BSE' ? 'BSE' : 'NSE',
      instrumentType: s.instrumentType === 'ETF' ? 'ETF' : 'Stock',
      name: s.name,
      sector: s.sector,
      platform: s.platform,
      quantity: toNum(s.quantity),
      avgBuyPrice: toNum(s.avgBuyPrice),
      currentPrice: toNum(s.currentPrice),
      previousClose: s.previousClose !== null ? toNum(s.previousClose) : null,
      dayChangePct: s.dayChangePct !== null ? toNum(s.dayChangePct) : null,
      priceSource: s.priceSource === 'market_api' ? 'market_api' : 'manual',
      lastPriceAt: s.lastPriceAt,
      createdAt: s.createdAt.toISOString(),
      updatedAt: s.updatedAt.toISOString(),
    }));

    const clientCrypto = cryptoAssets.map((c) => {
      const meta = (c.metadataJson || {}) as Record<string, unknown>;
      const qty = toNum(c.quantity, 0);
      const invested = toNum(c.investedAmount, 0);
      const curVal = toNum(c.currentValue, 0);
      return {
        id: c.legacyId || c.id,
        userId: profile.id,
        coinId: c.symbolOrRef || c.name.toLowerCase(),
        symbol: String(meta.symbol || c.symbolOrRef || '').toUpperCase(),
        name: c.name,
        marketCapRank: toNum(meta.marketCapRank, 100),
        platform: c.provider || 'Other',
        quantity: qty,
        avgBuyPrice: qty > 0 ? invested / qty : 0,
        currentPrice: qty > 0 ? curVal / qty : 0,
        dayChangePct: meta.dayChangePct !== undefined ? toNum(meta.dayChangePct) : null,
        marketCapInr: meta.marketCapInr !== undefined ? toNum(meta.marketCapInr) : null,
        priceSource: c.priceSource === 'market_api' ? 'market_api' : 'manual',
        lastPriceAt: c.lastValuedAt,
        createdAt: c.createdAt.toISOString(),
        updatedAt: c.updatedAt.toISOString(),
      };
    });

    const clientLending = lendingAssets.map((r) => {
      const meta = (r.metadataJson || {}) as Record<string, unknown>;
      const repayments = Array.isArray(meta.repayments) ? meta.repayments : [];
      const paidAmount = toNum(meta.paidAmount, 0);
      const principalAmount = toNum(r.investedAmount, 0);
      const rawStatus = String(meta.status || '');
      const status =
        rawStatus === 'settled' || rawStatus === 'partial' || rawStatus === 'active'
          ? rawStatus
          : paidAmount >= principalAmount && principalAmount > 0
            ? 'settled'
            : paidAmount > 0
              ? 'partial'
              : 'active';
      const rawIntType = String(meta.interestType || 'none');
      const interestType =
        rawIntType === 'simple' || rawIntType === 'compound' ? rawIntType : 'none';
      return {
        id: r.legacyId || r.id,
        userId: profile.id,
        direction: r.assetType === 'borrowing' ? ('borrowed' as const) : ('lent' as const),
        personName: r.name,
        relation: String(r.provider || 'Friend'),
        contactPhone: r.symbolOrRef || undefined,
        purpose: typeof meta.purpose === 'string' && meta.purpose ? meta.purpose : undefined,
        principalAmount,
        interestRatePct: toNum(r.interestRatePct, 0),
        interestType,
        startDate: typeof meta.startDate === 'string' ? meta.startDate : r.createdAt.toISOString().slice(0, 10),
        dueDate: r.maturityDate || undefined,
        repayments,
        paidAmount,
        status,
        accountId: typeof meta.accountId === 'string' && meta.accountId ? meta.accountId : undefined,
        notes: typeof meta.notes === 'string' && meta.notes ? meta.notes : undefined,
        createdAt: r.createdAt.toISOString(),
        updatedAt: r.updatedAt.toISOString(),
      };
    });

    const clientKhataItems: Array<Record<string, unknown>> = [];
    const clientKhataEntries: Array<Record<string, unknown>> = [];
    const clientKhataSettlements: Array<Record<string, unknown>> = [];
    for (const k of khataAssets) {
      const meta = (k.metadataJson || {}) as Record<string, unknown>;
      const itemId = k.legacyId || k.id;
      clientKhataItems.push({
        id: itemId,
        userId: profile.id,
        itemName: k.name,
        vendorName: k.provider || 'Local Vendor',
        vendorPhone: k.symbolOrRef || undefined,
        unit: typeof meta.unit === 'string' && meta.unit ? meta.unit : 'qty',
        defaultQty: toNum(k.quantity, 1),
        unitPrice: toNum(k.investedAmount, 0),
        isActive: meta.isActive !== false,
        notes: typeof meta.notes === 'string' && meta.notes ? meta.notes : undefined,
        createdAt: k.createdAt.toISOString(),
        updatedAt: k.updatedAt.toISOString(),
      });
      if (Array.isArray(meta.entries)) {
        for (const e of meta.entries as Array<Record<string, unknown>>) {
          if (e && typeof e === 'object') {
            clientKhataEntries.push({ ...e, itemId });
          }
        }
      }
      if (Array.isArray(meta.settlements)) {
        for (const s of meta.settlements as Array<Record<string, unknown>>) {
          if (s && typeof s === 'object') {
            clientKhataSettlements.push({ ...s, itemId });
          }
        }
      }
    }

    const clientSavingsChallenges = challengeAssets.map((c) => {
      const meta = (c.metadataJson || {}) as Record<string, unknown>;
      const deposits = Array.isArray(meta.deposits)
        ? (meta.deposits as Array<Record<string, unknown>>).filter(
            (d) => d && typeof d === 'object'
          )
        : [];
      const completedSlots = Array.isArray(meta.completedSlots)
        ? (meta.completedSlots as unknown[])
            .map((v) => Math.trunc(Number(v)))
            .filter((v) => Number.isFinite(v) && v > 0)
        : [];
      const skippedSlots = Array.isArray(meta.skippedSlots)
        ? (meta.skippedSlots as unknown[])
            .map((v) => Math.trunc(Number(v)))
            .filter((v) => Number.isFinite(v) && v > 0)
        : [];
      const wheelSlices = Array.isArray(meta.wheelSlices)
        ? (meta.wheelSlices as unknown[])
            .map((v) => Number(v))
            .filter((v) => Number.isFinite(v) && v > 0)
        : undefined;
      const validTypes = [
        'challenge_365',
        'weekly_52',
        'envelope_100',
        'no_spend',
        'spin_save',
        'round_up',
        'custom',
      ];
      const validStatuses = ['active', 'paused', 'grace', 'completed', 'cancelled'];
      const validCategories = ['daily', 'monthly', 'spending_control', 'advanced'];
      const validDifficulties = ['easy', 'medium', 'hard'];
      const rawType = typeof meta.challengeType === 'string' ? meta.challengeType : 'challenge_365';
      const challengeType = validTypes.includes(rawType) ? rawType : 'challenge_365';
      const rawStatus = typeof meta.status === 'string' ? meta.status : 'active';
      const status = validStatuses.includes(rawStatus) ? rawStatus : 'active';
      const rawCategory = typeof meta.category === 'string' ? meta.category : undefined;
      const rawDifficulty = typeof meta.difficulty === 'string' ? meta.difficulty : undefined;
      const rules = Array.isArray(meta.rules)
        ? (meta.rules as unknown[]).filter((x): x is string => typeof x === 'string')
        : undefined;
      const graceDates = Array.isArray(meta.graceDates)
        ? (meta.graceDates as unknown[]).filter((x): x is string => typeof x === 'string')
        : undefined;
      return {
        id: c.legacyId || c.id,
        userId: profile.id,
        type: challengeType,
        category: rawCategory && validCategories.includes(rawCategory) ? rawCategory : undefined,
        difficulty:
          rawDifficulty && validDifficulties.includes(rawDifficulty) ? rawDifficulty : undefined,
        iconKey: typeof meta.iconKey === 'string' && meta.iconKey ? meta.iconKey : undefined,
        title: c.name,
        description:
          typeof meta.description === 'string' && meta.description ? meta.description : undefined,
        rules,
        rewardXp: meta.rewardXp !== undefined ? toNum(meta.rewardXp, 0) : undefined,
        estimatedDays:
          meta.estimatedDays !== undefined ? Math.max(1, Math.trunc(toNum(meta.estimatedDays, 30))) : undefined,
        totalSlots: Math.max(0, Math.trunc(toNum(c.quantity, 365))),
        unitStep: Math.max(1, toNum(meta.unitStep, 1)),
        targetAmount: toNum(c.investedAmount, 0),
        monthKey: typeof meta.monthKey === 'string' && meta.monthKey ? meta.monthKey : undefined,
        wheelSlices: wheelSlices && wheelSlices.length > 0 ? wheelSlices : undefined,
        completedSlots,
        surplusBalance: toNum(meta.surplusBalance, 0),
        defaultAccountId:
          typeof meta.defaultAccountId === 'string' && meta.defaultAccountId
            ? meta.defaultAccountId
            : undefined,
        startDate:
          typeof meta.startDate === 'string' && meta.startDate
            ? meta.startDate
            : c.createdAt.toISOString().slice(0, 10),
        savedAmount: toNum(c.currentValue, 0),
        deposits,
        skippedSlots,
        graceDaysAllowed:
          meta.graceDaysAllowed !== undefined ? Math.max(0, Math.trunc(toNum(meta.graceDaysAllowed, 2))) : undefined,
        graceDaysUsed:
          meta.graceDaysUsed !== undefined ? Math.max(0, Math.trunc(toNum(meta.graceDaysUsed, 0))) : undefined,
        graceDates,
        autoRenew: Boolean(meta.autoRenew),
        status,
        pausedAt: typeof meta.pausedAt === 'string' && meta.pausedAt ? meta.pausedAt : undefined,
        cancelledAt:
          typeof meta.cancelledAt === 'string' && meta.cancelledAt ? meta.cancelledAt : undefined,
        completedAt:
          typeof meta.completedAt === 'string' && meta.completedAt ? meta.completedAt : undefined,
        createdAt: c.createdAt.toISOString(),
        updatedAt: c.updatedAt.toISOString(),
      };
    });

    const clientLoans = loanRows.map((l) => ({
      id: l.legacyId || l.id,
      userId: profile.id,
      name: l.name,
      loanType: l.loanType,
      lender: l.lender,
      principalAmount: toNum(l.principalAmount),
      interestRateAnnual: toNum(l.interestRateAnnual),
      tenureMonths: l.tenureMonths,
      emiAmount: toNum(l.emiAmount),
      startDate: l.startDate,
      emisPaid: l.emisPaid,
      outstandingPrincipal: toNum(l.outstandingPrincipal),
      prepaymentsTotal: toNum(l.prepaymentsTotal),
      emiDay: l.emiDay,
      accountId: l.accountId ? accountLegacyMap.get(l.accountId) || l.accountId : '',
      autoMatchSms: l.autoMatchSms,
      createdAt: l.createdAt.toISOString(),
      updatedAt: l.updatedAt.toISOString(),
    }));

    const clientGoals = goalRows.map((g) => ({
      id: g.legacyId || g.id,
      userId: profile.id,
      name: g.name,
      goalType: g.goalType,
      targetAmount: toNum(g.targetAmount),
      currentAmount: toNum(g.currentAmount),
      targetDate: g.targetDate,
      monthlyContribution: toNum(g.monthlyContribution),
      linkedFundIds: Array.isArray(g.linkedFundIds) ? (g.linkedFundIds as string[]) : [],
      createdAt: g.createdAt.toISOString(),
      updatedAt: g.updatedAt.toISOString(),
    }));

    const clientNotes = noteRows.map((n) => ({
      id: n.legacyId || n.id,
      userId: profile.id,
      title: n.title,
      content: n.content,
      category: n.category,
      scope: n.scope === 'professional' ? 'professional' : 'personal',
      priority: n.priority === 'high' || n.priority === 'low' ? n.priority : 'normal',
      tone:
        n.tone === 'emerald' || n.tone === 'amber' || n.tone === 'rose' || n.tone === 'sky'
          ? n.tone
          : 'default',
      tags: Array.isArray(n.tagsJson) ? (n.tagsJson as string[]) : [],
      checklist: Array.isArray(n.checklistJson) ? n.checklistJson : [],
      linkedEntity: n.linkedEntityJson || null,
      reminderDate: n.reminderDate,
      amountRef: n.amountRef !== null ? toNum(n.amountRef) : null,
      isPinned: n.isPinned,
      isArchived: n.isArchived,
      isPrivate: n.isPrivate,
      createdAt: n.createdAt.toISOString(),
      updatedAt: n.updatedAt.toISOString(),
    }));

    const clientInsurance = insRows.map((p) => ({
      id: p.id,
      userId: profile.id,
      policyType: p.policyType,
      insurer: p.insurer,
      policyName: p.policyName,
      policyNumberMasked: p.policyNumberMasked,
      coverageAmount: toNum(p.coverageAmount),
      premiumAmount: toNum(p.premiumAmount),
      premiumFrequency:
        p.premiumFrequency === 'monthly' ||
        p.premiumFrequency === 'quarterly' ||
        p.premiumFrequency === 'half_yearly'
          ? p.premiumFrequency
          : 'annual',
      startDate: p.startDate,
      renewalDate: p.renewalDate,
      createdAt: p.createdAt.toISOString(),
      updatedAt: p.updatedAt.toISOString(),
    }));

    const clientBills = billRows.map((b) => ({
      id: b.id,
      userId: profile.id,
      name: b.name,
      category: b.category,
      amount: toNum(b.amount),
      frequency:
        b.frequency === 'quarterly' || b.frequency === 'annual' ? b.frequency : 'monthly',
      dueDay: Number(b.dueDay) || 1,
      nextDueDate: b.nextDueDate,
      autoPay: Boolean(b.autoPay),
      status: b.status === 'paid' || b.status === 'paused' ? b.status : 'active',
      createdAt: b.createdAt.toISOString(),
      updatedAt: b.updatedAt.toISOString(),
    }));

    const catByBudget = new Map<string, Array<{ category: string; plannedAmount: number }>>();
    budgetCatRows.forEach((bc) => {
      const list = catByBudget.get(bc.budgetId) || [];
      list.push({ category: bc.category, plannedAmount: toNum(bc.plannedAmount) });
      catByBudget.set(bc.budgetId, list);
    });

    const clientBudgets = budgetRows.map((b) => ({
      id: b.id,
      userId: profile.id,
      monthKey: b.monthKey,
      plannedIncome: toNum(b.plannedIncome),
      allocations: catByBudget.get(b.id) || [],
      createdAt: b.createdAt.toISOString(),
      updatedAt: b.updatedAt.toISOString(),
    }));

    return {
      profile: {
        id: profile.id,
        firebaseUid: profile.firebaseUid,
        email: profile.email,
        fullName: profile.fullName,
        avatarUrl: profile.avatarUrl,
        currency: profile.currency,
        language: profile.language,
        role: profile.role,
        theme: profile.theme === 'dark' ? 'dark' : 'light',
        visualStyle: profile.visualStyle === 'classic' ? 'classic' : 'nothing',
        privacyMaskBalances: profile.privacyMaskBalances,
        pinEnabled: profile.pinEnabled,
        onboardingCompleted: profile.onboardingCompleted,
        monthlyIncomeTarget: toNum(profile.monthlyIncomeTarget),
        monthlyBudgetTarget: toNum(profile.monthlyBudgetTarget),
      },
      household: hhRows[0] || null,
      counts: {
        accounts: acctRows.length,
        transactions: txRows.length,
        mutualFunds: mfRows.length,
        sips: sipRows.length,
        stocks: stockRows.length,
        crypto: cryptoAssets.length,
        otherAssets: otherAssets.length,
        loans: loanRows.length,
        creditCards: cardRows.length,
        goals: goalRows.length,
        notes: noteRows.length,
        budgets: budgetRows.length,
        insurancePolicies: insRows.length,
        recurringBills: billRows.length,
        lendingRecords: lendingAssets.length,
        creditKhataItems: khataAssets.length,
        savingsChallenges: challengeAssets.length,
        taxProfiles: taxRows.length,
      },
      data: {
        bankAccounts: clientAccounts,
        transactions: clientTransactions,
        mutualFunds: clientMutualFunds,
        sipRecords: clientSips,
        stockHoldings: clientStocks,
        cryptoHoldings: clientCrypto,
        loans: clientLoans,
        financialGoals: clientGoals,
        notes: clientNotes,
        insurancePolicies: clientInsurance,
        recurringBills: clientBills,
        lendingRecords: clientLending,
        creditKhataItems: clientKhataItems,
        creditKhataEntries: clientKhataEntries,
        creditKhataSettlements: clientKhataSettlements,
        savingsChallenges: clientSavingsChallenges,
        monthlyBudgets: clientBudgets,
        notifications: notifRows.map((n) => ({
          id: n.id,
          userId: profile.id,
          type: n.type,
          title: n.title,
          message: n.message,
          severity: n.severity,
          date: n.date,
          isRead: n.isRead,
          actionTab: n.actionTab || undefined,
          actionSecondary: n.actionSecondary || undefined,
          createdAt: n.createdAt.toISOString(),
        })),
      },
      recentAuditLogs: recentAuditRows.map((a) => ({
        id: a.id,
        action: a.action,
        entityType: a.entityType,
        createdAt: a.createdAt.toISOString(),
      })),
    };
  } catch (error) {
    throw wrapDbError('getUserCountsAndBootstrap', error);
  }
}

export async function syncWorkspaceSnapshotToDb(
  userId: string,
  payload: Record<string, unknown>,
  markAction = 'WORKSPACE_SYNC'
) {
  try {
    const userPref = Array.isArray(payload.users) && payload.users[0] ? (payload.users[0] as Record<string, unknown>) : null;
    if (userPref) {
      await db
        .update(profiles)
        .set({
          fullName: typeof userPref.name === 'string' && userPref.name.trim() ? userPref.name.trim().slice(0, 120) : undefined,
          theme: userPref.theme === 'dark' ? 'dark' : 'light',
          visualStyle: userPref.visualStyle === 'classic' ? 'classic' : 'nothing',
          privacyMaskBalances: Boolean(userPref.privacyMaskBalances),
          pinEnabled: Boolean(userPref.pinEnabled),
          pinHash: typeof userPref.pinHash === 'string' ? userPref.pinHash : null,
          updatedAt: new Date(),
        })
        .where(eq(profiles.id, userId));
    }

    const household = await ensureDefaultHousehold(
      userId,
      typeof userPref?.name === 'string' ? userPref.name : 'Personal Finance 360 User'
    );

    const accountsIn = Array.isArray(payload.bankAccounts)
      ? (payload.bankAccounts as Array<Record<string, unknown>>)
      : [];
    const txsIn = Array.isArray(payload.transactions)
      ? (payload.transactions as Array<Record<string, unknown>>)
      : [];
    const mfsIn = Array.isArray(payload.mutualFunds)
      ? (payload.mutualFunds as Array<Record<string, unknown>>)
      : [];
    const sipsIn = Array.isArray(payload.sipRecords)
      ? (payload.sipRecords as Array<Record<string, unknown>>)
      : [];
    const stocksIn = Array.isArray(payload.stockHoldings)
      ? (payload.stockHoldings as Array<Record<string, unknown>>)
      : [];
    const cryptoIn = Array.isArray(payload.cryptoHoldings)
      ? (payload.cryptoHoldings as Array<Record<string, unknown>>)
      : [];
    const loansIn = Array.isArray(payload.loans)
      ? (payload.loans as Array<Record<string, unknown>>)
      : [];
    const goalsIn = Array.isArray(payload.financialGoals)
      ? (payload.financialGoals as Array<Record<string, unknown>>)
      : [];
    const notesIn = Array.isArray(payload.notes)
      ? (payload.notes as Array<Record<string, unknown>>)
      : [];
    const insuranceIn = Array.isArray(payload.insurancePolicies)
      ? (payload.insurancePolicies as Array<Record<string, unknown>>)
      : [];
    const billsIn = Array.isArray(payload.recurringBills)
      ? (payload.recurringBills as Array<Record<string, unknown>>)
      : [];
    const lendingIn = Array.isArray(payload.lendingRecords)
      ? (payload.lendingRecords as Array<Record<string, unknown>>)
      : [];
    const khataItemsIn = Array.isArray(payload.creditKhataItems)
      ? (payload.creditKhataItems as Array<Record<string, unknown>>)
      : [];
    const khataEntriesIn = Array.isArray(payload.creditKhataEntries)
      ? (payload.creditKhataEntries as Array<Record<string, unknown>>)
      : [];
    const khataSettlementsIn = Array.isArray(payload.creditKhataSettlements)
      ? (payload.creditKhataSettlements as Array<Record<string, unknown>>)
      : [];
    const challengesIn = Array.isArray(payload.savingsChallenges)
      ? (payload.savingsChallenges as Array<Record<string, unknown>>)
      : [];
    const budgetsIn = Array.isArray(payload.monthlyBudgets)
      ? (payload.monthlyBudgets as Array<Record<string, unknown>>)
      : [];

    // Execute user-scoped sync transaction safely
    await db.transaction(async (tx) => {
      // Accounts
      await tx.delete(financialAccounts).where(eq(financialAccounts.userId, userId));
      const accountUuidMap = new Map<string, string>();
      if (accountsIn.length > 0) {
        const insertedAccts = await tx
          .insert(financialAccounts)
          .values(
            accountsIn.slice(0, 100).map((a) => ({
              userId,
              householdId: household.id,
              legacyId: String(a.id || ''),
              bankName: String(a.bankName || 'Bank').slice(0, 100),
              nickname: String(a.nickname || a.bankName || 'Account').slice(0, 100),
              accountLast4: String(a.accountLast4 || '').slice(0, 4),
              accountType: String(a.accountType || 'savings'),
              accountScope: a.accountScope === 'professional' ? 'professional' : 'personal',
              balance: toStrNum(a.balance),
              smsSenderHints: Array.isArray(a.smsSenderHints) ? a.smsSenderHints : [],
            }))
          )
          .returning({ id: financialAccounts.id, legacyId: financialAccounts.legacyId });
        insertedAccts.forEach((r) => {
          if (r.legacyId) accountUuidMap.set(r.legacyId, r.id);
        });
      }

      // Mutual Funds & SIPs
      await tx.delete(sipPlans).where(eq(sipPlans.userId, userId));
      await tx.delete(mutualFunds).where(eq(mutualFunds.userId, userId));
      const mfUuidMap = new Map<string, string>();
      if (mfsIn.length > 0) {
        const insertedMfs = await tx
          .insert(mutualFunds)
          .values(
            mfsIn.slice(0, 300).map((f) => ({
              userId,
              legacyId: String(f.id || ''),
              schemeName: String(f.schemeName || 'Mutual Fund').slice(0, 200),
              schemeCode: typeof f.schemeCode === 'number' && Number.isInteger(f.schemeCode) ? f.schemeCode : null,
              amcName: String(f.amcName || 'AMC').slice(0, 100),
              platform: String(f.platform || 'Other').slice(0, 60),
              assetClass: String(f.assetClass || 'Equity').slice(0, 30),
              subCategory: String(f.subCategory || '').slice(0, 80),
              investedAmount: toStrNum(f.investedAmount),
              currentValue: toStrNum(f.currentValue),
              units: typeof f.units === 'number' ? toStrNum(f.units) : null,
              nav: typeof f.nav === 'number' ? toStrNum(f.nav) : null,
              navDate: typeof f.navDate === 'string' ? f.navDate : null,
              navSource: String(f.navSource || 'manual'),
              sipAmount: toStrNum(f.sipAmount),
              sipDate: typeof f.sipDate === 'number' ? Math.round(f.sipDate) : null,
              xirrPct: typeof f.xirrPct === 'number' ? toStrNum(f.xirrPct) : null,
              xirrIsVerified: Boolean(f.xirrIsVerified),
              folioHint: typeof f.folioHint === 'string' ? f.folioHint : null,
              fingerprint: String(f.fingerprint || ''),
              lastVerifiedAt: typeof f.lastVerifiedAt === 'string' ? f.lastVerifiedAt : null,
            }))
          )
          .returning({ id: mutualFunds.id, legacyId: mutualFunds.legacyId });
        insertedMfs.forEach((r) => {
          if (r.legacyId) mfUuidMap.set(r.legacyId, r.id);
        });
      }
      if (sipsIn.length > 0) {
        await tx.insert(sipPlans).values(
          sipsIn.slice(0, 300).map((s) => ({
            userId,
            fundId: s.fundId ? mfUuidMap.get(String(s.fundId)) || null : null,
            legacyId: String(s.id || ''),
            schemeName: String(s.schemeName || 'SIP').slice(0, 200),
            monthlyAmount: toStrNum(s.monthlyAmount),
            plannedDay: typeof s.plannedDay === 'number' ? Math.min(28, Math.max(1, Math.round(s.plannedDay))) : 5,
            stepUpPct: toStrNum(s.stepUpPct),
            status: s.status === 'paused' ? 'paused' : 'active',
            executedMonths: Array.isArray(s.executedMonths) ? s.executedMonths : [],
          }))
        );
      }

      // Stocks & ETFs
      await tx.delete(stockHoldings).where(eq(stockHoldings.userId, userId));
      if (stocksIn.length > 0) {
        await tx.insert(stockHoldings).values(
          stocksIn.slice(0, 500).map((s) => ({
            userId,
            legacyId: String(s.id || ''),
            symbol: String(s.symbol || '').slice(0, 40),
            exchange: s.exchange === 'BSE' ? 'BSE' : 'NSE',
            instrumentType: s.instrumentType === 'ETF' ? 'ETF' : 'Stock',
            name: String(s.name || s.symbol || 'Holding').slice(0, 150),
            sector: String(s.sector || 'General').slice(0, 80),
            platform: String(s.platform || 'Other').slice(0, 60),
            quantity: toStrNum(s.quantity),
            avgBuyPrice: toStrNum(s.avgBuyPrice),
            currentPrice: toStrNum(s.currentPrice),
            previousClose: typeof s.previousClose === 'number' ? toStrNum(s.previousClose) : null,
            dayChangePct: typeof s.dayChangePct === 'number' ? toStrNum(s.dayChangePct) : null,
            priceSource: String(s.priceSource || 'manual'),
            lastPriceAt: typeof s.lastPriceAt === 'string' ? s.lastPriceAt : null,
          }))
        );
      }

      // Crypto holdings stored cleanly in asset_records with assetType='crypto'
      await tx
        .delete(assetRecords)
        .where(and(eq(assetRecords.userId, userId), eq(assetRecords.assetType, 'crypto')));
      if (cryptoIn.length > 0) {
        await tx.insert(assetRecords).values(
          cryptoIn.slice(0, 200).map((c) => {
            const qty = toNum(c.quantity);
            const avg = toNum(c.avgBuyPrice);
            const cur = toNum(c.currentPrice);
            return {
              userId,
              legacyId: String(c.id || ''),
              assetType: 'crypto',
              name: String(c.name || c.symbol || 'Crypto').slice(0, 120),
              symbolOrRef: String(c.coinId || '').slice(0, 80),
              provider: String(c.platform || 'Other').slice(0, 80),
              quantity: toStrNum(qty),
              investedAmount: toStrNum(qty * avg),
              currentValue: toStrNum(qty * cur),
              priceSource: String(c.priceSource || 'manual'),
              lastValuedAt: typeof c.lastPriceAt === 'string' ? c.lastPriceAt : null,
              metadataJson: {
                symbol: String(c.symbol || '').toUpperCase(),
                marketCapRank: toNum(c.marketCapRank, 100),
                dayChangePct: typeof c.dayChangePct === 'number' ? c.dayChangePct : null,
                marketCapInr: typeof c.marketCapInr === 'number' ? c.marketCapInr : null,
              },
            };
          })
        );
      }

      // Lending & Borrowing records stored cleanly in asset_records with assetType='lending' | 'borrowing'
      await tx
        .delete(assetRecords)
        .where(
          and(
            eq(assetRecords.userId, userId),
            inArray(assetRecords.assetType, ['lending', 'borrowing'])
          )
        );
      if (lendingIn.length > 0) {
        await tx.insert(assetRecords).values(
          lendingIn.slice(0, 500).map((r) => {
            const principal = Math.max(0, toNum(r.principalAmount));
            const paid = Math.max(0, toNum(r.paidAmount));
            const outstanding = Math.max(0, principal - paid);
            const direction = r.direction === 'borrowed' ? 'borrowing' : 'lending';
            return {
              userId,
              legacyId: String(r.id || ''),
              assetType: direction,
              name: String(r.personName || 'Unknown Person').slice(0, 140),
              symbolOrRef: typeof r.contactPhone === 'string' ? r.contactPhone.slice(0, 60) : null,
              provider: String(r.relation || 'Friend').slice(0, 60),
              quantity: '1',
              investedAmount: toStrNum(principal),
              currentValue: toStrNum(outstanding),
              interestRatePct: toStrNum(r.interestRatePct, '0'),
              maturityDate: typeof r.dueDate === 'string' && r.dueDate ? r.dueDate : null,
              priceSource: 'manual',
              metadataJson: {
                startDate: typeof r.startDate === 'string' ? r.startDate : new Date().toISOString().slice(0, 10),
                purpose: typeof r.purpose === 'string' ? r.purpose : '',
                interestType:
                  r.interestType === 'simple' || r.interestType === 'compound'
                    ? r.interestType
                    : 'none',
                repayments: Array.isArray(r.repayments) ? r.repayments : [],
                paidAmount: paid,
                status:
                  r.status === 'settled' || r.status === 'partial' || r.status === 'active'
                    ? r.status
                    : 'active',
                accountId: typeof r.accountId === 'string' ? r.accountId : '',
                notes: typeof r.notes === 'string' ? r.notes : '',
              },
            };
          })
        );
      }

      // Monthly Credit (Khata) items + entries + settlements stored in asset_records with assetType='credit_khata'
      await tx
        .delete(assetRecords)
        .where(and(eq(assetRecords.userId, userId), eq(assetRecords.assetType, 'credit_khata')));
      if (khataItemsIn.length > 0) {
        const entriesByItem = new Map<string, Array<Record<string, unknown>>>();
        for (const entry of khataEntriesIn) {
          const itemId = String(entry.itemId || '');
          if (!itemId) continue;
          const list = entriesByItem.get(itemId) || [];
          list.push(entry);
          entriesByItem.set(itemId, list);
        }
        const settlementsByItem = new Map<string, Array<Record<string, unknown>>>();
        for (const st of khataSettlementsIn) {
          const itemId = String(st.itemId || '');
          if (!itemId) continue;
          const list = settlementsByItem.get(itemId) || [];
          list.push(st);
          settlementsByItem.set(itemId, list);
        }
        await tx.insert(assetRecords).values(
          khataItemsIn.slice(0, 100).map((item) => {
            const itemId = String(item.id || '');
            const entries = entriesByItem.get(itemId) || [];
            const settlements = settlementsByItem.get(itemId) || [];
            const totalBilled = entries.reduce((sum, e) => sum + toNum(e.amount), 0);
            const totalSettled = settlements.reduce((sum, s) => sum + toNum(s.paidAmount), 0);
            return {
              userId,
              legacyId: itemId,
              assetType: 'credit_khata',
              name: String(item.itemName || 'Credit Item').slice(0, 120),
              symbolOrRef:
                typeof item.vendorPhone === 'string' && item.vendorPhone
                  ? item.vendorPhone.slice(0, 60)
                  : null,
              provider: String(item.vendorName || 'Local Vendor').slice(0, 80),
              quantity: toStrNum(item.defaultQty, '1'),
              investedAmount: toStrNum(item.unitPrice, '0'),
              currentValue: toStrNum(Math.max(0, totalBilled - totalSettled), '0'),
              priceSource: 'manual',
              metadataJson: {
                unit: typeof item.unit === 'string' && item.unit ? item.unit : 'qty',
                isActive: item.isActive !== false,
                notes: typeof item.notes === 'string' ? item.notes : '',
                entries: entries.slice(-2000),
                settlements: settlements.slice(-500),
              },
            };
          })
        );
      }

      // Savings Challenges & Games stored in asset_records with assetType='savings_challenge'
      await tx
        .delete(assetRecords)
        .where(and(eq(assetRecords.userId, userId), eq(assetRecords.assetType, 'savings_challenge')));
      if (challengesIn.length > 0) {
        const validTypes = [
          'challenge_365',
          'weekly_52',
          'envelope_100',
          'no_spend',
          'spin_save',
          'round_up',
          'custom',
        ];
        const validStatuses = ['active', 'paused', 'grace', 'completed', 'cancelled'];
        const validCategories = ['daily', 'monthly', 'spending_control', 'advanced'];
        const validDifficulties = ['easy', 'medium', 'hard'];
        await tx.insert(assetRecords).values(
          challengesIn.slice(0, 50).map((c) => {
            const challengeId = String(c.id || '');
            const rawType = typeof c.type === 'string' ? c.type : 'challenge_365';
            const challengeType = validTypes.includes(rawType) ? rawType : 'challenge_365';
            const rawStatus = typeof c.status === 'string' ? c.status : 'active';
            const status = validStatuses.includes(rawStatus) ? rawStatus : 'active';
            const rawCategory = typeof c.category === 'string' ? c.category : '';
            const rawDifficulty = typeof c.difficulty === 'string' ? c.difficulty : '';
            const completedSlots = Array.isArray(c.completedSlots)
              ? c.completedSlots
                  .slice(0, 1000)
                  .map((v) => Math.trunc(Number(v)))
                  .filter((v) => Number.isFinite(v) && v > 0)
              : [];
            const skippedSlots = Array.isArray(c.skippedSlots)
              ? c.skippedSlots
                  .slice(0, 366)
                  .map((v) => Math.trunc(Number(v)))
                  .filter((v) => Number.isFinite(v) && v > 0)
              : [];
            const graceDates = Array.isArray(c.graceDates)
              ? c.graceDates
                  .slice(0, 120)
                  .filter((x): x is string => typeof x === 'string' && x.length >= 10)
              : [];
            const rules = Array.isArray(c.rules)
              ? c.rules
                  .slice(0, 12)
                  .filter((x): x is string => typeof x === 'string')
                  .map((s) => s.slice(0, 200))
              : [];
            const deposits = Array.isArray(c.deposits) ? c.deposits.slice(0, 2000) : [];
            const wheelSlices = Array.isArray(c.wheelSlices)
              ? c.wheelSlices
                  .slice(0, 20)
                  .map((v) => toNum(v, 0))
                  .filter((v) => v > 0)
              : undefined;
            return {
              userId,
              legacyId: challengeId,
              assetType: 'savings_challenge',
              name: String(c.title || 'Savings Challenge').slice(0, 120),
              provider: challengeType,
              quantity: toStrNum(c.totalSlots, '365'),
              investedAmount: toStrNum(c.targetAmount, '0'),
              currentValue: toStrNum(c.savedAmount, '0'),
              priceSource: 'manual',
              metadataJson: {
                challengeType,
                category: validCategories.includes(rawCategory) ? rawCategory : '',
                difficulty: validDifficulties.includes(rawDifficulty) ? rawDifficulty : '',
                iconKey: typeof c.iconKey === 'string' ? c.iconKey.slice(0, 40) : '',
                description: typeof c.description === 'string' ? c.description.slice(0, 400) : '',
                rules,
                rewardXp: toNum(c.rewardXp, 0),
                estimatedDays: Math.max(1, Math.trunc(toNum(c.estimatedDays, 30))),
                unitStep: Math.max(1, toNum(c.unitStep, 1)),
                monthKey: typeof c.monthKey === 'string' ? c.monthKey.slice(0, 7) : '',
                wheelSlices: wheelSlices && wheelSlices.length > 0 ? wheelSlices : undefined,
                completedSlots,
                skippedSlots,
                surplusBalance: toNum(c.surplusBalance, 0),
                defaultAccountId: typeof c.defaultAccountId === 'string' ? c.defaultAccountId : '',
                startDate:
                  typeof c.startDate === 'string' && c.startDate
                    ? c.startDate.slice(0, 10)
                    : new Date().toISOString().slice(0, 10),
                deposits,
                graceDaysAllowed: Math.max(0, Math.trunc(toNum(c.graceDaysAllowed, 2))),
                graceDaysUsed: Math.max(0, Math.trunc(toNum(c.graceDaysUsed, 0))),
                graceDates,
                autoRenew: Boolean(c.autoRenew),
                status,
                pausedAt: typeof c.pausedAt === 'string' ? c.pausedAt : '',
                cancelledAt: typeof c.cancelledAt === 'string' ? c.cancelledAt : '',
                completedAt: typeof c.completedAt === 'string' ? c.completedAt : '',
              },
            };
          })
        );
      }

      // Transactions
      await tx.delete(transactions).where(eq(transactions.userId, userId));
      if (txsIn.length > 0) {
        await tx.insert(transactions).values(
          txsIn.slice(0, 2000).map((t) => ({
            userId,
            householdId: household.id,
            accountId: t.accountId ? accountUuidMap.get(String(t.accountId)) || null : null,
            legacyId: String(t.id || ''),
            type: t.type === 'credit' ? 'credit' : 'debit',
            amount: toStrNum(t.amount),
            date: String(t.date || new Date().toISOString().slice(0, 10)).slice(0, 10),
            time: String(t.time || '00:00').slice(0, 8),
            channel: String(t.channel || 'MANUAL').slice(0, 30),
            merchant: String(t.merchant || '').slice(0, 160),
            description: String(t.description || '').slice(0, 500),
            note: String(t.description || t.note || '').slice(0, 500),
            category: String(t.category || 'Other').slice(0, 80),
            tagsJson:
              t.billNumber || t.billDate || t.vendor || t.remark
                ? {
                    ...(typeof t.billNumber === 'string' && t.billNumber
                      ? { billNumber: t.billNumber.slice(0, 80) }
                      : {}),
                    ...(typeof t.billDate === 'string' && t.billDate
                      ? { billDate: t.billDate.slice(0, 10) }
                      : {}),
                    ...(typeof t.vendor === 'string' && t.vendor
                      ? { vendor: t.vendor.slice(0, 160) }
                      : {}),
                    ...(typeof t.remark === 'string' && t.remark
                      ? { remark: t.remark.slice(0, 500) }
                      : {}),
                  }
                : [],
            source: t.source === 'sms_import' ? 'sms_import' : 'manual',
            isReconciled: t.isReconciled !== false,
            dedupeHash: typeof t.smsHash === 'string' ? t.smsHash : null,
            sanitizedSmsText: typeof t.sanitizedSmsText === 'string' ? t.sanitizedSmsText.slice(0, 500) : null,
            referenceId:
              typeof t.billNumber === 'string' && t.billNumber
                ? t.billNumber.slice(0, 80)
                : typeof t.referenceId === 'string'
                  ? t.referenceId.slice(0, 80)
                  : null,
            isSalary: Boolean(t.isSalary),
            isRecurring: Boolean(t.isRecurring),
            isFlaggedHigh: Boolean(t.isFlaggedHigh),
            accountScope: t.accountScope === 'professional' ? 'professional' : 'personal',
            reimbursementStatus:
              t.reimbursementStatus === 'pending' || t.reimbursementStatus === 'reimbursed'
                ? t.reimbursementStatus
                : 'none',
            reimbursedDate: typeof t.reimbursedDate === 'string' ? t.reimbursedDate : null,
            reimbursementNote: typeof t.reimbursementNote === 'string' ? t.reimbursementNote : null,
            linkedLoanId: typeof t.linkedLoanId === 'string' ? t.linkedLoanId : null,
            linkedFundId: typeof t.linkedFundId === 'string' ? t.linkedFundId : null,
          }))
        );
      }

      // Loans
      await tx.delete(loans).where(eq(loans.userId, userId));
      if (loansIn.length > 0) {
        await tx.insert(loans).values(
          loansIn.slice(0, 100).map((l) => ({
            userId,
            legacyId: String(l.id || ''),
            name: String(l.name || 'Loan').slice(0, 120),
            loanType: String(l.loanType || 'Personal Loan').slice(0, 50),
            lender: String(l.lender || '').slice(0, 100),
            principalAmount: toStrNum(l.principalAmount),
            interestRateAnnual: toStrNum(l.interestRateAnnual),
            tenureMonths: Math.max(1, Math.round(toNum(l.tenureMonths, 12))),
            emiAmount: toStrNum(l.emiAmount),
            startDate: String(l.startDate || new Date().toISOString().slice(0, 10)).slice(0, 10),
            emisPaid: Math.max(0, Math.round(toNum(l.emisPaid, 0))),
            outstandingPrincipal: toStrNum(l.outstandingPrincipal),
            prepaymentsTotal: toStrNum(l.prepaymentsTotal),
            emiDay: Math.min(28, Math.max(1, Math.round(toNum(l.emiDay, 5)))),
            accountId: l.accountId ? accountUuidMap.get(String(l.accountId)) || null : null,
            autoMatchSms: Boolean(l.autoMatchSms),
          }))
        );
      }

      // Financial Goals
      await tx.delete(financialGoals).where(eq(financialGoals.userId, userId));
      if (goalsIn.length > 0) {
        await tx.insert(financialGoals).values(
          goalsIn.slice(0, 100).map((g) => ({
            userId,
            householdId: household.id,
            legacyId: String(g.id || ''),
            name: String(g.name || 'Goal').slice(0, 120),
            goalType: String(g.goalType || 'Custom').slice(0, 60),
            targetAmount: toStrNum(g.targetAmount),
            currentAmount: toStrNum(g.currentAmount),
            targetDate: String(g.targetDate || new Date().toISOString().slice(0, 10)).slice(0, 10),
            monthlyContribution: toStrNum(g.monthlyContribution),
            linkedFundIds: Array.isArray(g.linkedFundIds) ? g.linkedFundIds : [],
          }))
        );
      }

      // Notes
      await tx.delete(notes).where(eq(notes.userId, userId));
      if (notesIn.length > 0) {
        await tx.insert(notes).values(
          notesIn.slice(0, 300).map((n) => ({
            userId,
            legacyId: String(n.id || ''),
            title: String(n.title || '').slice(0, 200),
            content: String(n.content || '').slice(0, 10000),
            category: String(n.category || 'General').slice(0, 60),
            scope: n.scope === 'professional' ? 'professional' : 'personal',
            priority: n.priority === 'high' || n.priority === 'low' ? n.priority : 'normal',
            tone: String(n.tone || 'default').slice(0, 20),
            tagsJson: Array.isArray(n.tags) ? n.tags : [],
            checklistJson: Array.isArray(n.checklist) ? n.checklist : [],
            linkedEntityJson: n.linkedEntity || null,
            reminderDate: typeof n.reminderDate === 'string' && n.reminderDate ? n.reminderDate : null,
            amountRef: typeof n.amountRef === 'number' ? toStrNum(n.amountRef) : null,
            isPinned: Boolean(n.isPinned),
            isArchived: Boolean(n.isArchived),
            isPrivate: Boolean(n.isPrivate),
          }))
        );
      }

      // Insurance Policies
      await tx.delete(insurancePolicies).where(eq(insurancePolicies.userId, userId));
      if (insuranceIn.length > 0) {
        const todayIso = new Date().toISOString().slice(0, 10);
        await tx.insert(insurancePolicies).values(
          insuranceIn.slice(0, 100).map((p) => ({
            userId,
            policyType: String(p.policyType || 'Health').slice(0, 40),
            insurer: String(p.insurer || 'Insurer').slice(0, 120),
            policyName: String(p.policyName || 'Policy').slice(0, 160),
            policyNumberMasked: String(p.policyNumberMasked || '').slice(0, 40),
            coverageAmount: toStrNum(p.coverageAmount),
            premiumAmount: toStrNum(p.premiumAmount),
            premiumFrequency:
              p.premiumFrequency === 'monthly' ||
              p.premiumFrequency === 'quarterly' ||
              p.premiumFrequency === 'half_yearly'
                ? p.premiumFrequency
                : 'annual',
            startDate: String(p.startDate || todayIso).slice(0, 10),
            renewalDate: String(p.renewalDate || todayIso).slice(0, 10),
          }))
        );
      }

      // Recurring Bills
      await tx.delete(recurringBills).where(eq(recurringBills.userId, userId));
      if (billsIn.length > 0) {
        const todayIso = new Date().toISOString().slice(0, 10);
        await tx.insert(recurringBills).values(
          billsIn.slice(0, 200).map((b) => ({
            userId,
            name: String(b.name || 'Bill').slice(0, 160),
            category: String(b.category || 'Electricity').slice(0, 60),
            amount: toStrNum(b.amount),
            frequency:
              b.frequency === 'quarterly' || b.frequency === 'annual' ? b.frequency : 'monthly',
            dueDay: Math.min(31, Math.max(1, Math.round(Number(b.dueDay) || 1))),
            nextDueDate: String(b.nextDueDate || todayIso).slice(0, 10),
            autoPay: Boolean(b.autoPay),
            status: b.status === 'paid' || b.status === 'paused' ? b.status : 'active',
          }))
        );
      }

      // Budgets
      await tx.delete(budgetCategories).where(eq(budgetCategories.userId, userId));
      await tx.delete(budgets).where(eq(budgets.userId, userId));
      for (const b of budgetsIn.slice(0, 36)) {
        const [insertedBudget] = await tx
          .insert(budgets)
          .values({
            userId,
            householdId: household.id,
            monthKey: String(b.monthKey || new Date().toISOString().slice(0, 7)).slice(0, 10),
            periodType: 'monthly',
            plannedIncome: toStrNum(b.plannedIncome),
          })
          .returning({ id: budgets.id });
        const allocs = Array.isArray(b.allocations)
          ? (b.allocations as Array<Record<string, unknown>>)
          : [];
        if (allocs.length > 0) {
          await tx.insert(budgetCategories).values(
            allocs.slice(0, 60).map((al) => ({
              budgetId: insertedBudget.id,
              userId,
              category: String(al.category || 'Other').slice(0, 80),
              plannedAmount: toStrNum(al.plannedAmount),
              alertThresholdPct: 90,
            }))
          );
        }
      }
    });

    await writeAuditLog(userId, markAction, 'workspace', userId, {
      accounts: accountsIn.length,
      transactions: txsIn.length,
      mutualFunds: mfsIn.length,
      stocks: stocksIn.length,
      crypto: cryptoIn.length,
      loans: loansIn.length,
      goals: goalsIn.length,
      notes: notesIn.length,
      insurancePolicies: insuranceIn.length,
      recurringBills: billsIn.length,
      lendingRecords: lendingIn.length,
      creditKhataItems: khataItemsIn.length,
      savingsChallenges: challengesIn.length,
    });

    return {
      ok: true,
      syncedAt: new Date().toISOString(),
    };
  } catch (error) {
    throw wrapDbError('syncWorkspaceSnapshotToDb', error);
  }
}

export async function deleteAllUserFinancialData(userId: string) {
  try {
    await db.transaction(async (tx) => {
      await tx.delete(budgetCategories).where(eq(budgetCategories.userId, userId));
      await tx.delete(budgets).where(eq(budgets.userId, userId));
      await tx.delete(transactions).where(eq(transactions.userId, userId));
      await tx.delete(sipPlans).where(eq(sipPlans.userId, userId));
      await tx.delete(mutualFunds).where(eq(mutualFunds.userId, userId));
      await tx.delete(stockHoldings).where(eq(stockHoldings.userId, userId));
      await tx.delete(assetRecords).where(eq(assetRecords.userId, userId));
      await tx.delete(loans).where(eq(loans.userId, userId));
      await tx.delete(creditCards).where(eq(creditCards.userId, userId));
      await tx.delete(financialGoals).where(eq(financialGoals.userId, userId));
      await tx.delete(notes).where(eq(notes.userId, userId));
      await tx.delete(insurancePolicies).where(eq(insurancePolicies.userId, userId));
      await tx.delete(recurringBills).where(eq(recurringBills.userId, userId));
      await tx.delete(taxProfiles).where(eq(taxProfiles.userId, userId));
      await tx.delete(notifications).where(eq(notifications.userId, userId));
      await tx.delete(financialAccounts).where(eq(financialAccounts.userId, userId));
      await tx
        .update(profiles)
        .set({
          onboardingCompleted: false,
          monthlyIncomeTarget: '0',
          monthlyBudgetTarget: '0',
          updatedAt: new Date(),
        })
        .where(eq(profiles.id, userId));
    });
    await writeAuditLog(userId, 'USER_DATA_WIPED', 'profiles', userId);
    return { ok: true };
  } catch (error) {
    throw wrapDbError('deleteAllUserFinancialData', error);
  }
}
