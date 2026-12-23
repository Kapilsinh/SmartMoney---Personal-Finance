import type { BankAccount, Transaction, TransactionChannel } from '../types/finance';
import { formatDateDDMMYYYY, getTodayISO } from './formatters';

export type SmsSkipCategory =
  | 'sensitive'
  | 'reminder_or_due'
  | 'failed_or_non_tx'
  | 'duplicate';

export interface ParsedSmsCandidate {
  id: string;
  rawMasked: string;
  isRejectedSensitive: boolean;
  skipCategory?: SmsSkipCategory;
  rejectionReason?: string;
  isDuplicate: boolean;
  type: 'debit' | 'credit';
  amount: number;
  date: string; // YYYY-MM-DD
  time: string;
  accountId: string;
  bankLabel: string;
  channel: TransactionChannel;
  merchant: string;
  category: string;
  isSalary: boolean;
  referenceId: string;
  smsHash: string;
  rawHash?: string;
  queuedId?: string;
}

const SENSITIVE_SMS_PATTERNS = [
  /\b(otp|one time password|verification code|security code)\b/i,
  /\b(cvv|cvc|atm pin|mpin|tpin|upi pin|login password)\b/i,
  /\bdo not share\b.*\b\d{4,6}\b/i,
];

const REMINDER_OR_DUE_PATTERNS = [
  /\b(gentle reminder|payment reminder|bill reminder|emi reminder|sip reminder|reminder:)\b/i,
  /\bignore if already paid\b|\bif already paid\b/i,
  /\b(total amt due|total amount due|min(?:imum)?(?:\s+amt|\s+amount)?\s+due|amount due|amt due|bill due|emi due|payment is due|is due on|due by|due date|overdue|past due)\b/i,
  /\b(bill generated|statement generated|e-?statement|credit card statement|monthly statement)\b/i,
  /\b(pay now|pay before|kindly pay|please pay|to avoid late fee|late payment fee|avoid penalty|disconnection notice)\b/i,
  /\b(will be debited|will be auto-?debited|to be debited|scheduled for debit|scheduled on|upcoming emi|upcoming sip|upcoming bill|upcoming payment|upcoming mandate)\b/i,
  /\b(e-?mandate|nach mandate|mandate registration|mandate executed notice|standing instruction|please maintain (?:sufficient )?balance|maintain (?:minimum )?balance of|keep your a\/c funded)\b/i,
  /\b(plan expires|validity expires|recharge due|policy renewal|premium due|renewal due|expires on)\b/i,
  /\b(pre-?approved|loan offer|eligible for loan|avail loan|instant loan|credit limit|available limit|limit increased|cashback offer|flat rs\.?\s*\d+\s*off|upto rs\.?\s*\d+)\b/i,
];

const FAILED_OR_NON_TX_PATTERNS = [
  /\b(txn failed|transaction failed|payment failed|has failed|was declined|declined due to|unsuccessful|could not be processed|not completed|timed out|cancelled by|rejected)\b/i,
  /\b(insufficient funds|insufficient balance)\b/i,
  /\b(requested money|collect request|has requested rs\.?|approve collect|mandate paused|mandate revoked)\b/i,
];

const DEBIT_COMPLETION_VERBS =
  /\b(debited|deducted|spent|paid to|paid at|paid via|withdrawn|withdrew|charged|purchased|transferred to|sent rs\.?|sent inr|auto-?debited|successfully paid|txn of)\b/i;

const CREDIT_COMPLETION_VERBS =
  /\b(credited|deposited|received from|received rs\.?|received inr|refunded|refund of|cashback credited|salary credited|credited with|credited by)\b/i;

export function classifyNonTransactionSms(
  sms: string
): { skipCategory: Exclude<SmsSkipCategory, 'duplicate'>; reason: string } | null {
  if (SENSITIVE_SMS_PATTERNS.some((p) => p.test(sms))) {
    return {
      skipCategory: 'sensitive',
      reason: 'Blocked: contains OTP, PIN, or CVV credentials (never stored).',
    };
  }

  // Allow genuine completed reversals/refunds with explicit credit verb
  const isGenuineRefundCredit =
    /\b(refund|reversed|cashback)\b/i.test(sms) && CREDIT_COMPLETION_VERBS.test(sms);

  if (!isGenuineRefundCredit && FAILED_OR_NON_TX_PATTERNS.some((p) => p.test(sms))) {
    return {
      skipCategory: 'failed_or_non_tx',
      reason: 'Skipped: failed, declined, collect request, or non-completed transaction.',
    };
  }

  if (REMINDER_OR_DUE_PATTERNS.some((p) => p.test(sms))) {
    return {
      skipCategory: 'reminder_or_due',
      reason: 'Skipped: payment reminder, due notice, upcoming mandate, or promotional offer.',
    };
  }

  const hasDebitVerb = DEBIT_COMPLETION_VERBS.test(sms);
  const hasCreditVerb = CREDIT_COMPLETION_VERBS.test(sms);
  if (!hasDebitVerb && !hasCreditVerb) {
    return {
      skipCategory: 'failed_or_non_tx',
      reason: 'Skipped: balance update or informational SMS without a confirmed debit/credit.',
    };
  }

  return null;
}

function sanitizeSmsForPreview(sms: string): string {
  return sms
    .replace(/\b\d{6}\b/g, '******')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 180);
}

function djbHash(input: string): string {
  let hash = 5381;
  for (let i = 0; i < input.length; i += 1) {
    hash = (hash * 33) ^ input.charCodeAt(i);
  }
  return (hash >>> 0).toString(16);
}

export function buildRawSmsHash(sms: string): string {
  const normalized = sms
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
  return `raw_${djbHash(normalized)}`;
}

export function normalizeReferenceId(ref?: string): string {
  if (!ref) return '';
  const cleaned = ref.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
  return cleaned.length >= 5 ? cleaned : '';
}

function normalizeMerchantToken(merchant: string): string {
  return merchant
    .toLowerCase()
    .replace(/\b(unknown merchant|upi transaction|monthly salary credit|vpa|info|merchant|pvt|ltd|limited|india|online)\b/g, ' ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function areDatesWithinDays(dateA: string, dateB: string, maxDays: number): boolean {
  if (!dateA || !dateB) return false;
  if (dateA === dateB) return true;
  const a = Date.parse(dateA);
  const b = Date.parse(dateB);
  if (Number.isNaN(a) || Number.isNaN(b)) return false;
  const diffDays = Math.abs(a - b) / (1000 * 60 * 60 * 24);
  return diffDays <= maxDays;
}

function merchantsOverlap(a: string, b: string): boolean {
  const normA = normalizeMerchantToken(a);
  const normB = normalizeMerchantToken(b);
  if (!normA || !normB) return true; // Generic unknown merchant falls back to bank/amount/date match
  if (normA === normB || normA.includes(normB) || normB.includes(normA)) return true;
  const wordsA = normA.split(' ').filter((w) => w.length >= 3);
  const wordsB = new Set(normB.split(' ').filter((w) => w.length >= 3));
  return wordsA.some((w) => wordsB.has(w));
}

export function buildCanonicalSmsHash(
  type: 'debit' | 'credit',
  amount: number,
  date: string,
  ref: string,
  merchant: string,
  accountId?: string
): string {
  const normRef = normalizeReferenceId(ref);
  const roundedPaise = Math.round(amount * 100);
  const key = normRef
    ? `${type}|${roundedPaise}|ref:${normRef}`
    : `${type}|${roundedPaise}|${date}|${accountId || ''}|${normalizeMerchantToken(merchant).slice(0, 14)}`;
  return `sms_${djbHash(key)}`;
}

interface DedupComparable {
  type: 'debit' | 'credit';
  amount: number;
  date: string;
  accountId?: string;
  channel?: TransactionChannel;
  merchant: string;
  referenceId?: string;
  smsHash?: string;
  rawMasked?: string;
  rawHash?: string;
}

export function findDuplicateReason(
  candidate: DedupComparable,
  pool: DedupComparable[]
): string | null {
  if (candidate.amount <= 0) return null;
  const candPaise = Math.round(candidate.amount * 100);
  const candRef = normalizeReferenceId(candidate.referenceId);

  for (const existing of pool) {
    if (existing.amount <= 0) continue;
    const existPaise = Math.round(existing.amount * 100);

    // 1. Exact SMS hash or exact raw body hash
    if (candidate.rawHash && existing.rawHash && candidate.rawHash === existing.rawHash) {
      return `Duplicate SMS text already imported (${formatDateDDMMYYYY(existing.date)}).`;
    }
    if (
      candidate.rawMasked &&
      existing.rawMasked &&
      candidate.rawMasked.length >= 20 &&
      candidate.rawMasked === existing.rawMasked
    ) {
      return `Duplicate SMS alert already imported (${formatDateDDMMYYYY(existing.date)}).`;
    }
    if (candidate.smsHash && existing.smsHash && candidate.smsHash === existing.smsHash) {
      return `Duplicate transaction signature (${formatDateDDMMYYYY(existing.date)}).`;
    }

    // Must match type and exact amount to be the same financial movement
    if (candidate.type !== existing.type || candPaise !== existPaise) {
      continue;
    }

    const existRef = normalizeReferenceId(existing.referenceId);

    // 2. Both have UTR / Reference numbers: exact ref match = duplicate, distinct refs = separate transactions!
    if (candRef && existRef) {
      if (candRef === existRef) {
        return `Duplicate reference ID ${candRef} already recorded on ${formatDateDDMMYYYY(existing.date)}.`;
      }
      continue;
    }

    // 3. Same date & same account or overlapping merchant when at least one message lacks a UTR/Ref
    const closeDate = areDatesWithinDays(candidate.date, existing.date, 1);
    if (!closeDate) continue;

    const sameAccount =
      !candidate.accountId || !existing.accountId || candidate.accountId === existing.accountId;

    if (sameAccount && candidate.date === existing.date && merchantsOverlap(candidate.merchant, existing.merchant)) {
      return `Duplicate ${candidate.type} of same amount & merchant on ${formatDateDDMMYYYY(existing.date)}.`;
    }

    if (
      sameAccount &&
      merchantsOverlap(candidate.merchant, existing.merchant) &&
      normalizeMerchantToken(candidate.merchant).length >= 4 &&
      normalizeMerchantToken(existing.merchant).length >= 4
    ) {
      return `Duplicate alert within 24h for ${existing.merchant} (${formatDateDDMMYYYY(existing.date)}).`;
    }
  }

  return null;
}

function extractTransactionAmount(sms: string): number {
  // Remove trailing/embedded balance statements so "Avl Bal Rs. 45,000" is never captured as spend
  const stripped = sms.replace(
    /(?:avl\.?\s*bal(?:ance)?|available\s+bal(?:ance)?|clr\s*bal|closing\s*bal(?:ance)?|total\s+bal(?:ance)?|bal(?:ance)?\s*(?:is|:))\s*(?:rs\.?|inr|₹)?\s*[\d,]+(?:\.\d{1,2})?/gi,
    ' '
  );
  const target = stripped.match(/(?:rs\.?|inr|₹)\s*([\d,]+(?:\.\d{1,2})?)/i);
  if (target) {
    return Number(target[1].replace(/,/g, '')) || 0;
  }
  const fallback = sms.match(/(?:rs\.?|inr|₹)\s*([\d,]+(?:\.\d{1,2})?)/i);
  return fallback ? Number(fallback[1].replace(/,/g, '')) || 0 : 0;
}

function detectChannel(sms: string): TransactionChannel {
  if (/\bupi\b|vpa|@/i.test(sms)) return 'UPI';
  if (/\bneft\b/i.test(sms)) return 'NEFT';
  if (/\bimps\b/i.test(sms)) return 'IMPS';
  if (/\batm\b|withdrawn at atm/i.test(sms)) return 'ATM';
  if (/\bcredit card\b|\bcc\b|\bcard ending\b|\bcard xx\d{4}\b/i.test(sms)) return 'CREDIT_CARD';
  if (/\bpos\b|swiped/i.test(sms)) return 'POS';
  return 'BANK_TRANSFER';
}

function parseDateFromSms(sms: string, fallbackDate?: string): string {
  const months: Record<string, string> = {
    jan: '01',
    feb: '02',
    mar: '03',
    apr: '04',
    may: '05',
    jun: '06',
    jul: '07',
    aug: '08',
    sep: '09',
    oct: '10',
    nov: '11',
    dec: '12',
  };

  const dmyAlpha = sms.match(/\b(\d{1,2})[-\s]([A-Za-z]{3})[-\s](\d{2,4})\b/);
  if (dmyAlpha) {
    const dd = dmyAlpha[1].padStart(2, '0');
    const mm = months[dmyAlpha[2].toLowerCase()] || '01';
    const yy = dmyAlpha[3].length === 2 ? `20${dmyAlpha[3]}` : dmyAlpha[3];
    return `${yy}-${mm}-${dd}`;
  }

  const dmyNum = sms.match(/\b(\d{2})[-/](\d{2})[-/](\d{2,4})\b/);
  if (dmyNum) {
    const dd = dmyNum[1];
    const mm = dmyNum[2];
    const yy = dmyNum[3].length === 2 ? `20${dmyNum[3]}` : dmyNum[3];
    return `${yy}-${mm}-${dd}`;
  }

  return fallbackDate && /^\d{4}-\d{2}-\d{2}$/.test(fallbackDate) ? fallbackDate : getTodayISO();
}

function parseTimeFromSms(sms: string, fallbackTime?: string): string {
  const match = sms.match(/\b(\d{1,2}):(\d{2})(?::\d{2})?\s*(am|pm)?\b/i);
  if (!match) {
    return fallbackTime && /^\d{2}:\d{2}$/.test(fallbackTime) ? fallbackTime : '10:30';
  }
  let h = Number(match[1]);
  const m = match[2];
  const meridiem = match[3]?.toLowerCase();
  if (meridiem === 'pm' && h < 12) h += 12;
  if (meridiem === 'am' && h === 12) h = 0;
  return `${String(h).padStart(2, '0')}:${m}`;
}

export function categorizeMerchant(merchant: string, smsText: string, type: 'debit' | 'credit'): { category: string; isSalary: boolean } {
  const combined = `${merchant} ${smsText}`.toLowerCase();

  if (type === 'credit') {
    if (/\bsalary\b|\bpayroll\b|\bemployer\b|\bwages\b/.test(combined)) {
      return { category: 'Other Expenses', isSalary: true };
    }
    return { category: 'Other Expenses', isSalary: false };
  }

  if (/\bhome loan\b|\bhousing\b|\bhdfc ltd\b|\blic housing\b/.test(combined)) {
    return { category: 'Home Loan EMI', isSalary: false };
  }
  if (/\bauto loan\b|\bcar loan\b|\bvehicle emi\b|\bbajaj auto\b|\bmahindra fin\b/.test(combined)) {
    return { category: 'Vehicle EMI', isSalary: false };
  }
  if (/\bsip\b|\bmutual fund\b|\bgroww\b|\bzerodha\b|\bkuvera\b|\bcoin\b|\bclearing corp\b|\biccl\b|\bbse star\b/.test(combined)) {
    return { category: 'Investment / SIP', isSalary: false };
  }
  if (/\bbigbasket\b|\bblinkit\b|\bzepto\b|\bdmart\b|\binstamart\b|\breliance smart\b|\bgrocery\b|\bsupermarket\b|\bmilk\b/.test(combined)) {
    return { category: 'Grocery', isSalary: false };
  }
  if (/\bswiggy\b|\bzomato\b|\bstarbucks\b|\bchai\b|\brestaurant\b|\bcafe\b|\bdominos\b|\bmcdonald\b|\bbakery\b/.test(combined)) {
    return { category: 'Food & Restaurants', isSalary: false };
  }
  if (/\bbescom\b|\bmseb\b|\btata power\b|\badani elec\b|\belectricity\b|\bpower bill\b/.test(combined)) {
    return { category: 'Electricity', isSalary: false };
  }
  if (/\biocl\b|\bbpcl\b|\bhp petrol\b|\bindian oil\b|\bshell\b|\bfuel\b|\bpetrol\b|\bdiesel\b|\bfastag\b/.test(combined)) {
    return { category: 'Fuel', isSalary: false };
  }
  if (/\brent\b|\bmaintenance\b|\bmygate\b|\bnobroker\b|\bplumber\b|\bmaid\b|\bfurniture\b/.test(combined)) {
    return { category: 'Home Expenses', isSalary: false };
  }
  if (/\blic\b|\bpolicybazaar\b|\binsurance\b|\bhdfc ergo\b|\bicici lombard\b|\bstar health\b/.test(combined)) {
    return { category: 'Insurance', isSalary: false };
  }
  if (/\bapollo\b|\bpharmeasy\b|\b1mg\b|\bhospital\b|\bclinic\b|\bmedplus\b|\bpharmacy\b|\bdiagnostics\b/.test(combined)) {
    return { category: 'Medical', isSalary: false };
  }
  if (/\bamazon\b|\bflipkart\b|\bmyntra\b|\bajio\b|\bnykaa\b|\bdecathlon\b|\bshopping\b/.test(combined)) {
    return { category: 'Shopping', isSalary: false };
  }
  if (/\buber\b|\bola\b|\birctc\b|\bindigo\b|\bmakemytrip\b|\bmetro\b|\bredbus\b|\bflight\b/.test(combined)) {
    return { category: 'Travel', isSalary: false };
  }
  if (/\bairtel\b|\bjio\b|\bvi\b|\bact fibernet\b|\bbroadband\b|\brecharge\b|\bwifi\b/.test(combined)) {
    return { category: 'Mobile & Internet', isSalary: false };
  }
  if (/\bnetflix\b|\bspotify\b|\bbookmyshow\b|\bprime\b|\bhotstar\b|\bpvr\b|\binox\b/.test(combined)) {
    return { category: 'Entertainment', isSalary: false };
  }
  if (/\bschool\b|\bcollege\b|\budemy\b|\bcoursera\b|\btuition\b|\bbooks\b/.test(combined)) {
    return { category: 'Education', isSalary: false };
  }
  if (/\bcharges\b|\bfee\b|\bsms alert\b|\bpenalty\b|\bforex markup\b/.test(combined)) {
    return { category: 'Bank Charges', isSalary: false };
  }

  return { category: 'Other Expenses', isSalary: false };
}

function existingTxToComparable(tx: Transaction): DedupComparable {
  return {
    type: tx.type,
    amount: tx.amount,
    date: tx.date,
    accountId: tx.accountId,
    channel: tx.channel,
    merchant: tx.merchant,
    referenceId: tx.referenceId,
    smsHash: tx.smsHash,
    rawMasked: tx.sanitizedSmsText,
    rawHash: tx.sanitizedSmsText ? buildRawSmsHash(tx.sanitizedSmsText) : undefined,
  };
}

function parseSingleSmsCandidate(
  sms: string,
  index: number,
  accounts: BankAccount[],
  comparisonPool: DedupComparable[],
  options?: {
    sender?: string;
    fallbackDate?: string;
    fallbackTime?: string;
    queuedId?: string;
  }
): ParsedSmsCandidate {
  const nonTxCheck = classifyNonTransactionSms(sms);
  if (nonTxCheck) {
    return {
      id: `cand_${index}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      rawMasked:
        nonTxCheck.skipCategory === 'sensitive'
          ? 'Blocked sensitive credential SMS'
          : sanitizeSmsForPreview(sms),
      isRejectedSensitive: true,
      skipCategory: nonTxCheck.skipCategory,
      rejectionReason: nonTxCheck.reason,
      isDuplicate: false,
      type: 'debit',
      amount: 0,
      date: options?.fallbackDate || getTodayISO(),
      time: options?.fallbackTime || '00:00',
      accountId: accounts[0]?.id || '',
      bankLabel: nonTxCheck.skipCategory === 'sensitive' ? 'Blocked' : 'Skipped',
      channel: 'BANK_TRANSFER',
      merchant:
        nonTxCheck.skipCategory === 'sensitive'
          ? 'Blocked Sensitive Message'
          : nonTxCheck.skipCategory === 'reminder_or_due'
            ? 'Payment Reminder / Notice'
            : 'Non-Transaction Alert',
      category: 'Other Expenses',
      isSalary: false,
      referenceId: '',
      smsHash: '',
      queuedId: options?.queuedId,
    };
  }

  const amount = extractTransactionAmount(sms);
  if (amount <= 0) {
    return {
      id: `cand_${index}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      rawMasked: sanitizeSmsForPreview(sms),
      isRejectedSensitive: true,
      skipCategory: 'failed_or_non_tx',
      rejectionReason: 'Skipped: no valid transaction amount detected.',
      isDuplicate: false,
      type: 'debit',
      amount: 0,
      date: options?.fallbackDate || getTodayISO(),
      time: options?.fallbackTime || '00:00',
      accountId: accounts[0]?.id || '',
      bankLabel: 'Skipped',
      channel: 'BANK_TRANSFER',
      merchant: 'Non-Transaction Alert',
      category: 'Other Expenses',
      isSalary: false,
      referenceId: '',
      smsHash: '',
      queuedId: options?.queuedId,
    };
  }

  const isCredit =
    CREDIT_COMPLETION_VERBS.test(sms) && !DEBIT_COMPLETION_VERBS.test(sms);
  const type: 'debit' | 'credit' = isCredit ? 'credit' : 'debit';

  const acctMatch = sms.match(/(?:a\/c|acct|account|card)\s*(?:no\.?|ending|xx|x+|\*)?\s*(\d{4})\b/i);
  const last4 = acctMatch ? acctMatch[1] : '';
  const senderAndBody = `${options?.sender || ''} ${sms}`.toLowerCase();

  const matchedAccount =
    accounts.find((a) => a.accountLast4 === last4) ||
    accounts.find((a) => a.smsSenderHints.some((h) => senderAndBody.includes(h.toLowerCase()))) ||
    accounts[0];

  const refMatch = sms.match(/(?:ref(?:erence)?(?:\s*no\.?)?|utr|txn(?:\s*id)?|upi)[:\s#-]*([A-Za-z0-9]{5,24})/i);
  const referenceId = normalizeReferenceId(refMatch ? refMatch[1] : '');

  let merchant = 'Unknown Merchant';
  const merchantMatch =
    sms.match(/(?:to|at|towards|info:|vpa|merchant)\s+([A-Za-z0-9@._&\-\s]{3,36}?)(?=\s+(?:on|via|ref|utr|avl|bal|not\s+you|$|\d{2}[/-]))/i) ||
    sms.match(/from\s+([A-Za-z0-9@._&\-\s]{3,36}?)(?=\s+(?:on|via|ref|utr|avl|$))/i);
  if (merchantMatch) {
    merchant = merchantMatch[1].replace(/\s+/g, ' ').trim();
  } else if (/\bsalary\b/i.test(sms)) {
    merchant = 'Monthly Salary Credit';
  }

  const date = parseDateFromSms(sms, options?.fallbackDate);
  const time = parseTimeFromSms(sms, options?.fallbackTime);
  const channel = detectChannel(sms);
  const { category, isSalary } = categorizeMerchant(merchant, sms, type);
  const accountId = matchedAccount?.id || '';
  const smsHash = buildCanonicalSmsHash(type, amount, date, referenceId, merchant, accountId);
  const rawMasked = sanitizeSmsForPreview(sms);
  const rawHash = buildRawSmsHash(sms);

  const comparable: DedupComparable = {
    type,
    amount,
    date,
    accountId,
    channel,
    merchant,
    referenceId,
    smsHash,
    rawMasked,
    rawHash,
  };

  const dupReason = findDuplicateReason(comparable, comparisonPool);
  if (!dupReason) {
    comparisonPool.push(comparable);
  }

  return {
    id: `cand_${index}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    rawMasked,
    isRejectedSensitive: false,
    skipCategory: dupReason ? 'duplicate' : undefined,
    rejectionReason: dupReason || undefined,
    isDuplicate: Boolean(dupReason),
    type,
    amount,
    date,
    time,
    accountId,
    bankLabel: matchedAccount
      ? `${matchedAccount.bankName} (••${matchedAccount.accountLast4})`
      : options?.sender
        ? options.sender.slice(0, 24)
        : 'Unassigned Account',
    channel,
    merchant,
    category,
    isSalary,
    referenceId,
    smsHash,
    rawHash,
    queuedId: options?.queuedId,
  };
}

export function applyCanonicalDeduplication(
  candidates: ParsedSmsCandidate[],
  existingTransactions: Transaction[]
): ParsedSmsCandidate[] {
  const pool: DedupComparable[] = existingTransactions.map(existingTxToComparable);

  return candidates.map((cand) => {
    if (cand.isRejectedSensitive) {
      return cand;
    }

    const rawCheck = cand.rawMasked ? classifyNonTransactionSms(cand.rawMasked) : null;
    if (rawCheck) {
      return {
        ...cand,
        isRejectedSensitive: true,
        skipCategory: rawCheck.skipCategory,
        rejectionReason: rawCheck.reason,
      };
    }

    const normRef = normalizeReferenceId(cand.referenceId);
    const smsHash = buildCanonicalSmsHash(
      cand.type,
      cand.amount,
      cand.date,
      normRef,
      cand.merchant,
      cand.accountId
    );
    const comparable: DedupComparable = {
      type: cand.type,
      amount: cand.amount,
      date: cand.date,
      accountId: cand.accountId,
      channel: cand.channel,
      merchant: cand.merchant,
      referenceId: normRef,
      smsHash,
      rawMasked: cand.rawMasked,
      rawHash: cand.rawHash,
    };

    const dupReason = findDuplicateReason(comparable, pool);
    if (!dupReason) {
      pool.push(comparable);
    }

    return {
      ...cand,
      referenceId: normRef,
      smsHash,
      isDuplicate: Boolean(dupReason),
      skipCategory: dupReason ? 'duplicate' : undefined,
      rejectionReason: dupReason || undefined,
    };
  });
}

export function parseBankSmsBatch(
  rawText: string,
  accounts: BankAccount[],
  existingTransactions: Transaction[]
): ParsedSmsCandidate[] {
  const blocks = rawText
    .split(/\n{2,}|(?=(?:Rs\.?|INR|₹|Dear\s+Customer|Alert:|Update:|Reminder:|HDFC|ICICI|SBI|Axis|Kotak))/gi)
    .map((b) => b.trim())
    .filter((b) => b.length >= 16);

  const lines =
    blocks.length > 0
      ? blocks
      : rawText
          .split('\n')
          .map((l) => l.trim())
          .filter((l) => l.length >= 16);
  const pool: DedupComparable[] = existingTransactions.map(existingTxToComparable);

  return lines.map((sms, index) =>
    parseSingleSmsCandidate(sms, index, accounts, pool)
  );
}

function toIsoDateAndTime(rawDate: unknown): { date?: string; time?: string } {
  if (rawDate === undefined || rawDate === null || rawDate === '') return {};
  const str = String(rawDate).trim();
  const num = Number(str);
  const dt = Number.isFinite(num) && num > 1_000_000_000
    ? new Date(num > 1_000_000_000_000 ? num : num * 1000)
    : new Date(str);
  if (Number.isNaN(dt.getTime())) return {};
  const yyyy = dt.getFullYear();
  const mm = String(dt.getMonth() + 1).padStart(2, '0');
  const dd = String(dt.getDate()).padStart(2, '0');
  const hh = String(dt.getHours()).padStart(2, '0');
  const min = String(dt.getMinutes()).padStart(2, '0');
  return { date: `${yyyy}-${mm}-${dd}`, time: `${hh}:${min}` };
}

export function parseQueuedSmsMessages(
  items: Array<{ id: string; sender: string; body: string; receivedAt: string }>,
  accounts: BankAccount[],
  existingTransactions: Transaction[]
): ParsedSmsCandidate[] {
  const pool: DedupComparable[] = existingTransactions.map(existingTxToComparable);

  return items.map((item, idx) => {
    const dt = toIsoDateAndTime(item.receivedAt);
    return parseSingleSmsCandidate(item.body, idx, accounts, pool, {
      sender: item.sender,
      fallbackDate: dt.date,
      fallbackTime: dt.time,
      queuedId: item.id,
    });
  });
}

function parseCsvRows(csvText: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < csvText.length; i += 1) {
    const ch = csvText[i];
    const next = csvText[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && next === '\n') i += 1;
      row.push(field);
      if (row.some((c) => c.trim().length > 0)) {
        rows.push(row);
      }
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    if (row.some((c) => c.trim().length > 0)) {
      rows.push(row);
    }
  }
  return rows;
}

export interface MessagesBackupParseResult {
  candidates: ParsedSmsCandidate[];
  totalMessagesScanned: number;
  skippedNonFinancialCount: number;
  skippedReminderCount: number;
  skippedDuplicateCount: number;
  blockedSensitiveCount: number;
}

export function parseMessagesBackupFile(
  content: string,
  fileName: string,
  accounts: BankAccount[],
  existingTransactions: Transaction[]
): MessagesBackupParseResult {
  const ext = fileName.toLowerCase().split('.').pop() || 'txt';
  const pool: DedupComparable[] = existingTransactions.map(existingTxToComparable);

  interface ExtractedRawMsg {
    body: string;
    sender?: string;
    dateRaw?: unknown;
  }

  const extracted: ExtractedRawMsg[] = [];

  if (ext === 'xml' || content.trim().startsWith('<')) {
    const parser = new DOMParser();
    const doc = parser.parseFromString(content, 'application/xml');
    const parseErr = doc.querySelector('parsererror');
    if (parseErr) {
      throw new Error('Invalid XML structure. Please upload an Android SMS Backup & Restore XML export.');
    }
    const smsNodes = Array.from(doc.getElementsByTagName('sms'));
    for (const node of smsNodes) {
      const body = node.getAttribute('body') || '';
      const sender = node.getAttribute('address') || '';
      const dateRaw = node.getAttribute('date') || '';
      if (body.trim().length >= 16) {
        extracted.push({ body: body.trim(), sender, dateRaw });
      }
    }
  } else if (ext === 'json') {
    const parsed = JSON.parse(content) as unknown;
    const arr = Array.isArray(parsed)
      ? parsed
      : parsed && typeof parsed === 'object' && Array.isArray((parsed as { messages?: unknown[] }).messages)
        ? (parsed as { messages: unknown[] }).messages
        : [];
    for (const item of arr) {
      if (typeof item === 'string' && item.trim().length >= 16) {
        extracted.push({ body: item.trim() });
      } else if (item && typeof item === 'object') {
        const rec = item as Record<string, unknown>;
        const body = String(rec.body || rec.message || rec.text || rec.sms || '').trim();
        if (body.length >= 16) {
          extracted.push({
            body,
            sender: rec.sender ? String(rec.sender) : rec.address ? String(rec.address) : undefined,
            dateRaw: rec.date || rec.timestamp || rec.receivedAt,
          });
        }
      }
    }
  } else if (ext === 'csv') {
    const rows = parseCsvRows(content);
    if (rows.length > 0) {
      const headers = rows[0].map((h) => h.trim().toLowerCase());
      const bodyIdx = headers.findIndex((h) =>
        ['body', 'message', 'text', 'sms', 'content'].includes(h)
      );
      const senderIdx = headers.findIndex((h) =>
        ['address', 'sender', 'from', 'number'].includes(h)
      );
      const dateIdx = headers.findIndex((h) =>
        ['date', 'timestamp', 'received_at', 'time'].includes(h)
      );
      const startRow = bodyIdx >= 0 ? 1 : 0;

      for (let r = startRow; r < rows.length; r += 1) {
        const cols = rows[r];
        const textCol =
          bodyIdx >= 0
            ? cols[bodyIdx] || ''
            : cols.reduce((best, cur) => (cur.length > best.length ? cur : best), '');
        if (textCol.trim().length >= 16) {
          extracted.push({
            body: textCol.trim(),
            sender: senderIdx >= 0 ? cols[senderIdx] : undefined,
            dateRaw: dateIdx >= 0 ? cols[dateIdx] : undefined,
          });
        }
      }
    }
  } else {
    const directCandidates = parseBankSmsBatch(content, accounts, existingTransactions);
    const blockedSensitiveCount = directCandidates.filter((c) => c.skipCategory === 'sensitive').length;
    const skippedReminderCount = directCandidates.filter((c) => c.skipCategory === 'reminder_or_due').length;
    const skippedDuplicateCount = directCandidates.filter((c) => c.isDuplicate).length;
    return {
      candidates: directCandidates,
      totalMessagesScanned: directCandidates.length,
      skippedNonFinancialCount: directCandidates.filter((c) => c.skipCategory === 'failed_or_non_tx').length,
      skippedReminderCount,
      skippedDuplicateCount,
      blockedSensitiveCount,
    };
  }

  let skippedNonFinancialCount = 0;
  let skippedReminderCount = 0;
  let skippedDuplicateCount = 0;
  let blockedSensitiveCount = 0;
  const financialCandidates: ParsedSmsCandidate[] = [];

  extracted.forEach((msg, idx) => {
    const dt = toIsoDateAndTime(msg.dateRaw);
    const candidate = parseSingleSmsCandidate(msg.body, idx, accounts, pool, {
      sender: msg.sender,
      fallbackDate: dt.date,
      fallbackTime: dt.time,
    });

    if (candidate.skipCategory === 'sensitive') {
      blockedSensitiveCount += 1;
      return;
    }
    if (candidate.skipCategory === 'reminder_or_due') {
      skippedReminderCount += 1;
      return;
    }
    if (candidate.skipCategory === 'failed_or_non_tx' || candidate.amount <= 0) {
      skippedNonFinancialCount += 1;
      return;
    }
    if (candidate.isDuplicate) {
      skippedDuplicateCount += 1;
    }
    if (financialCandidates.length < 400) {
      financialCandidates.push(candidate);
    }
  });

  return {
    candidates: financialCandidates,
    totalMessagesScanned: extracted.length,
    skippedNonFinancialCount,
    skippedReminderCount,
    skippedDuplicateCount,
    blockedSensitiveCount,
  };
}

export interface LedgerAuditFlag {
  transactionId: string;
  issueType: 'duplicate' | 'reminder';
  reason: string;
  transaction: Transaction;
}

export function auditLedgerDuplicatesAndReminders(
  transactions: Transaction[]
): LedgerAuditFlag[] {
  // Prioritize keeping reconciled, manual, or reference-rich records first
  const sorted = [...transactions].sort((a, b) => {
    if (a.isReconciled !== b.isReconciled) return a.isReconciled ? -1 : 1;
    if ((a.source === 'manual') !== (b.source === 'manual')) {
      return a.source === 'manual' ? -1 : 1;
    }
    const aHasRef = normalizeReferenceId(a.referenceId).length > 0;
    const bHasRef = normalizeReferenceId(b.referenceId).length > 0;
    if (aHasRef !== bHasRef) return aHasRef ? -1 : 1;
    return a.createdAt.localeCompare(b.createdAt);
  });

  const keptPool: DedupComparable[] = [];
  const flags: LedgerAuditFlag[] = [];

  for (const tx of sorted) {
    // 1. Check if an imported SMS looks like a payment reminder / failed / non-completed notice
    if (tx.source === 'sms_import' && tx.sanitizedSmsText) {
      const check = classifyNonTransactionSms(tx.sanitizedSmsText);
      if (check && (check.skipCategory === 'reminder_or_due' || check.skipCategory === 'failed_or_non_tx')) {
        flags.push({
          transactionId: tx.id,
          issueType: 'reminder',
          reason: check.reason.replace(/^Skipped:\s*/i, 'Reminder/Non-Tx: '),
          transaction: tx,
        });
        continue;
      }
    }

    // Also flag reminder keywords in merchant/description for SMS imports
    if (
      tx.source === 'sms_import' &&
      REMINDER_OR_DUE_PATTERNS.some((p) => p.test(`${tx.merchant} ${tx.description}`))
    ) {
      flags.push({
        transactionId: tx.id,
        issueType: 'reminder',
        reason: 'Matches payment reminder or bill due wording.',
        transaction: tx,
      });
      continue;
    }

    // 2. Check against kept transactions for duplicates
    const comparable = existingTxToComparable(tx);
    const dupReason = findDuplicateReason(comparable, keptPool);
    if (dupReason) {
      flags.push({
        transactionId: tx.id,
        issueType: 'duplicate',
        reason: dupReason,
        transaction: tx,
      });
    } else {
      keptPool.push(comparable);
    }
  }

  return flags;
}
