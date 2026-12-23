import 'dotenv/config';
import crypto from 'crypto';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';
import { adminAuth } from './src/lib/firebase-admin.ts';
import { requireFirebaseAuth, type AuthRequest } from './src/middleware/auth.ts';
import {
  completeOnboarding,
  deleteAllUserFinancialData,
  getUserCountsAndBootstrap,
  syncWorkspaceSnapshotToDb,
  upsertProfileFromFirebase,
} from './src/db/repository.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === 'production';

// Ephemeral fallback if SESSION_SECRET is not set in environment
const SESSION_SECRET =
  process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 16
    ? process.env.SESSION_SECRET
    : crypto.randomBytes(32).toString('hex');

const DATA_DIR = path.resolve(__dirname, '.data');
const AUTH_STORE_PATH = path.resolve(DATA_DIR, 'auth-users.json');
const SYNC_KEYS_PATH = path.resolve(DATA_DIR, 'sync-keys.json');
const SMS_INBOX_PATH = path.resolve(DATA_DIR, 'sms-inbox.json');

interface StoredSyncKey {
  userId: string;
  keyHash: string;
  updatedAt: string;
}

interface QueuedSmsItem {
  id: string;
  userId: string;
  sender: string;
  body: string;
  receivedAt: string;
}

interface StoredAuthUser {
  id: string;
  name: string;
  email: string;
  salt: string;
  passwordHash: string;
  createdAt: string;
  updatedAt: string;
}

interface SessionPayload {
  sub: string;
  email: string;
  name: string;
  jti: string;
  exp: number;
}

interface AuthenticatedRequest extends Request {
  authUser?: SessionPayload;
}

const revokedTokens = new Set<string>();
const failedLoginAttempts = new Map<string, { count: number; resetAt: number }>();

function ensureAuthStore(): StoredAuthUser[] {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 });
    }
    if (!fs.existsSync(AUTH_STORE_PATH)) {
      fs.writeFileSync(AUTH_STORE_PATH, '[]', { encoding: 'utf8', mode: 0o600 });
      return [];
    }
    const raw = fs.readFileSync(AUTH_STORE_PATH, 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function readJsonArray<T>(filePath: string): T[] {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 });
    }
    if (!fs.existsSync(filePath)) {
      fs.writeFileSync(filePath, '[]', { encoding: 'utf8', mode: 0o600 });
      return [];
    }
    const raw = fs.readFileSync(filePath, 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeJsonArray<T>(filePath: string, data: T[]): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 });
  }
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2), {
    encoding: 'utf8',
    mode: 0o600,
  });
}

function isSensitiveSmsBody(text: string): boolean {
  return (
    /\b(otp|one time password|verification code|security code)\b/i.test(text) ||
    /\b(cvv|cvc|atm pin|mpin|tpin|upi pin|login password)\b/i.test(text) ||
    /\bdo not share\b.*\b\d{4,6}\b/i.test(text)
  );
}

function isReminderOrNonTransactionSms(text: string): boolean {
  if (
    /\b(gentle reminder|payment reminder|bill reminder|emi reminder|sip reminder|ignore if already paid|if already paid)\b/i.test(text) ||
    /\b(total amt due|total amount due|min(?:imum)?(?:\s+amt|\s+amount)?\s+due|amount due|bill generated|statement generated|to avoid late fee)\b/i.test(text) ||
    /\b(will be debited|will be auto-?debited|to be debited|upcoming emi|upcoming sip|upcoming bill|please maintain (?:sufficient )?balance)\b/i.test(text) ||
    /\b(txn failed|transaction failed|payment failed|was declined|declined due to|unsuccessful|pre-?approved|credit limit increased)\b/i.test(text)
  ) {
    return true;
  }
  return false;
}

function normalizeSmsFingerprint(sender: string, body: string): string {
  const normBody = body.toLowerCase().replace(/\s+/g, ' ').trim();
  return crypto
    .createHash('sha256')
    .update(`${sender.toLowerCase().trim()}|${normBody}`)
    .digest('hex');
}

interface MfSearchEntry {
  schemeCode: number;
  schemeName: string;
}

interface MfNavResult {
  schemeCode: number;
  schemeName: string;
  fundHouse: string;
  nav: number;
  navDate: string; // YYYY-MM-DD
}

const mfSearchCache = new Map<string, { expiresAt: number; results: MfSearchEntry[] }>();
const mfNavCache = new Map<number, { expiresAt: number; data: MfNavResult }>();

function convertDmyToIso(dmy: string): string {
  const m = dmy.match(/^(\d{2})-(\d{2})-(\d{4})$/);
  if (!m) return new Date().toISOString().slice(0, 10);
  return `${m[3]}-${m[2]}-${m[1]}`;
}

async function searchMfSchemes(query: string): Promise<MfSearchEntry[]> {
  const clean = query.trim().slice(0, 80);
  if (clean.length < 2) return [];
  const cacheKey = clean.toLowerCase();
  const cached = mfSearchCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.results;
  }

  const url = `https://api.mfapi.in/mf/search?q=${encodeURIComponent(clean)}`;
  const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
  if (!res.ok) {
    throw new Error(`MF scheme search returned HTTP ${res.status}`);
  }
  const raw = (await res.json()) as unknown;
  const results: MfSearchEntry[] = Array.isArray(raw)
    ? raw
        .filter(
          (item): item is { schemeCode: number | string; schemeName: string } =>
            Boolean(item) &&
            typeof item === 'object' &&
            'schemeCode' in item &&
            'schemeName' in item
        )
        .map((item) => ({
          schemeCode: Number(item.schemeCode),
          schemeName: String(item.schemeName).trim(),
        }))
        .filter((item) => Number.isInteger(item.schemeCode) && item.schemeCode > 0 && item.schemeName.length > 0)
        .slice(0, 15)
    : [];

  if (mfSearchCache.size > 200) {
    mfSearchCache.clear();
  }
  mfSearchCache.set(cacheKey, { expiresAt: Date.now() + 30 * 60 * 1000, results });
  return results;
}

async function fetchLatestMfNav(schemeCode: number): Promise<MfNavResult | null> {
  if (!Number.isInteger(schemeCode) || schemeCode <= 0) return null;
  const cached = mfNavCache.get(schemeCode);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  const url = `https://api.mfapi.in/mf/${schemeCode}/latest`;
  const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
  if (!res.ok) return null;
  const json = (await res.json()) as {
    status?: string;
    meta?: {
      scheme_code?: number;
      scheme_name?: string;
      fund_house?: string;
    };
    data?: Array<{ date?: string; nav?: string }>;
  };

  const latest = json?.data?.[0];
  const navNum = latest?.nav ? Number(latest.nav) : NaN;
  if (!Number.isFinite(navNum) || navNum <= 0) return null;

  const result: MfNavResult = {
    schemeCode: Number(json.meta?.scheme_code || schemeCode),
    schemeName: String(json.meta?.scheme_name || `Scheme ${schemeCode}`),
    fundHouse: String(json.meta?.fund_house || 'Mutual Fund'),
    nav: Number(navNum.toFixed(4)),
    navDate: latest?.date ? convertDmyToIso(latest.date) : new Date().toISOString().slice(0, 10),
  };

  if (mfNavCache.size > 500) {
    mfNavCache.clear();
  }
  mfNavCache.set(schemeCode, { expiresAt: Date.now() + 15 * 60 * 1000, data: result });
  return result;
}

function pickBestSchemeMatch(candidates: MfSearchEntry[], queryName: string): MfSearchEntry | null {
  if (candidates.length === 0) return null;
  const q = queryName.toLowerCase();
  const wantsRegular = q.includes('regular');
  const wantsIdcw = q.includes('idcw') || q.includes('dividend');

  const scored = candidates.map((c) => {
    const name = c.schemeName.toLowerCase();
    let score = 0;
    if (!wantsRegular && name.includes('direct')) score += 4;
    if (wantsRegular && name.includes('regular')) score += 4;
    if (!wantsIdcw && name.includes('growth')) score += 3;
    if (wantsIdcw && (name.includes('idcw') || name.includes('dividend'))) score += 3;
    const words = q.split(/\s+/).filter((w) => w.length >= 3);
    for (const w of words) {
      if (name.includes(w)) score += 2;
    }
    return { item: c, score };
  });

  scored.sort((a, b) => b.score - a.score);
  return scored[0]?.item || candidates[0];
}

interface IndianStockSearchResult {
  symbol: string;
  name: string;
  exchange: 'NSE' | 'BSE';
  instrumentType: 'Stock' | 'ETF';
  sector: string;
}

interface IndianStockQuoteResult {
  symbol: string;
  name: string;
  exchange: 'NSE' | 'BSE';
  instrumentType: 'Stock' | 'ETF';
  price: number;
  previousClose: number;
  dayChange: number;
  dayChangePct: number;
  currency: string;
  lastPriceAt: string;
}

const INDIAN_TICKER_RE = /^[A-Z0-9&-]{1,24}\.(NS|BO)$/;
const stockSearchCache = new Map<string, { expiresAt: number; results: IndianStockSearchResult[] }>();
const stockQuoteCache = new Map<string, { expiresAt: number; data: IndianStockQuoteResult }>();

async function searchIndianStocks(query: string): Promise<IndianStockSearchResult[]> {
  const clean = query.trim().slice(0, 60);
  if (clean.length < 2) return [];
  const cacheKey = clean.toLowerCase();
  const cached = stockSearchCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.results;
  }

  const url = `https://query1.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(clean)}&quotesCount=20&newsCount=0`;
  const res = await fetch(url, {
    headers: { 'User-Agent': 'Mozilla/5.0 (compatible; SmartMoney/1.0)' },
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) {
    throw new Error(`Indian market search returned HTTP ${res.status}`);
  }
  const raw = (await res.json()) as {
    quotes?: Array<{
      symbol?: unknown;
      shortname?: unknown;
      longname?: unknown;
      quoteType?: unknown;
      sector?: unknown;
      industry?: unknown;
    }>;
  };

  const results: IndianStockSearchResult[] = Array.isArray(raw?.quotes)
    ? raw.quotes
        .filter((q) => {
          const sym = typeof q?.symbol === 'string' ? q.symbol.toUpperCase() : '';
          const qt = typeof q?.quoteType === 'string' ? q.quoteType.toUpperCase() : '';
          return INDIAN_TICKER_RE.test(sym) && (qt === 'EQUITY' || qt === 'ETF');
        })
        .map((q) => {
          const symbol = String(q.symbol).toUpperCase();
          const exchange: 'NSE' | 'BSE' = symbol.endsWith('.BO') ? 'BSE' : 'NSE';
          const instrumentType: 'Stock' | 'ETF' =
            String(q.quoteType || '').toUpperCase() === 'ETF' ? 'ETF' : 'Stock';
          const name = String(q.shortname || q.longname || symbol).trim();
          const sector = String(q.sector || q.industry || (instrumentType === 'ETF' ? 'ETF / Index' : 'Equities')).trim();
          return { symbol, name, exchange, instrumentType, sector };
        })
        .slice(0, 15)
    : [];

  if (stockSearchCache.size > 200) {
    stockSearchCache.clear();
  }
  stockSearchCache.set(cacheKey, { expiresAt: Date.now() + 30 * 60 * 1000, results });
  return results;
}

async function fetchIndianStockQuote(rawSymbol: string): Promise<IndianStockQuoteResult | null> {
  const symbol = rawSymbol.trim().toUpperCase();
  if (!INDIAN_TICKER_RE.test(symbol)) return null;

  const cached = stockQuoteCache.get(symbol);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?interval=1d&range=1d`;
  const res = await fetch(url, {
    headers: { 'User-Agent': 'Mozilla/5.0 (compatible; SmartMoney/1.0)' },
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) return null;

  const json = (await res.json()) as {
    chart?: {
      result?: Array<{
        meta?: {
          currency?: string;
          symbol?: string;
          instrumentType?: string;
          shortName?: string;
          longName?: string;
          regularMarketPrice?: number;
          previousClose?: number;
          chartPreviousClose?: number;
          regularMarketTime?: number;
        };
      }>;
    };
  };

  const meta = json?.chart?.result?.[0]?.meta;
  const price = typeof meta?.regularMarketPrice === 'number' ? meta.regularMarketPrice : NaN;
  if (!Number.isFinite(price) || price <= 0) return null;

  const prevRaw = meta?.chartPreviousClose ?? meta?.previousClose ?? price;
  const previousClose = Number.isFinite(Number(prevRaw)) && Number(prevRaw) > 0 ? Number(prevRaw) : price;
  const dayChange = Number((price - previousClose).toFixed(2));
  const dayChangePct =
    previousClose > 0 ? Number((((price - previousClose) / previousClose) * 100).toFixed(2)) : 0;

  const result: IndianStockQuoteResult = {
    symbol,
    name: String(meta?.shortName || meta?.longName || symbol).trim(),
    exchange: symbol.endsWith('.BO') ? 'BSE' : 'NSE',
    instrumentType: String(meta?.instrumentType || '').toUpperCase() === 'ETF' ? 'ETF' : 'Stock',
    price: Number(price.toFixed(2)),
    previousClose: Number(previousClose.toFixed(2)),
    dayChange,
    dayChangePct,
    currency: String(meta?.currency || 'INR'),
    lastPriceAt: meta?.regularMarketTime
      ? new Date(Number(meta.regularMarketTime) * 1000).toISOString()
      : new Date().toISOString(),
  };

  if (stockQuoteCache.size > 400) {
    stockQuoteCache.clear();
  }
  stockQuoteCache.set(symbol, { expiresAt: Date.now() + 60 * 1000, data: result });
  return result;
}

interface TopCryptoMarketCoin {
  coinId: string;
  symbol: string;
  name: string;
  marketCapRank: number;
  priceInr: number;
  dayChangePct: number;
  marketCapInr: number;
  high24hInr: number | null;
  low24hInr: number | null;
  lastPriceAt: string;
}

const CRYPTO_ID_RE = /^[a-z0-9-]{1,64}$/;
let cryptoTop100Cache: {
  expiresAt: number;
  fetchedAt: string;
  coins: TopCryptoMarketCoin[];
  byId: Map<string, TopCryptoMarketCoin>;
} | null = null;

async function fetchTop100CryptoINR(forceRefresh = false): Promise<{
  coins: TopCryptoMarketCoin[];
  byId: Map<string, TopCryptoMarketCoin>;
  fetchedAt: string;
  cached: boolean;
}> {
  const nowMs = Date.now();
  if (!forceRefresh && cryptoTop100Cache && cryptoTop100Cache.expiresAt > nowMs) {
    return {
      coins: cryptoTop100Cache.coins,
      byId: cryptoTop100Cache.byId,
      fetchedAt: cryptoTop100Cache.fetchedAt,
      cached: true,
    };
  }

  const url =
    'https://api.coingecko.com/api/v3/coins/markets?vs_currency=inr&order=market_cap_desc&per_page=100&page=1&sparkline=false&price_change_percentage=24h';

  try {
    const res = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; SmartMoney/1.0)',
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(9000),
    });

    if (!res.ok) {
      if (cryptoTop100Cache) {
        return {
          coins: cryptoTop100Cache.coins,
          byId: cryptoTop100Cache.byId,
          fetchedAt: cryptoTop100Cache.fetchedAt,
          cached: true,
        };
      }
      throw new Error(`Crypto market feed returned HTTP ${res.status}`);
    }

    const raw = (await res.json()) as unknown;
    if (!Array.isArray(raw)) {
      throw new Error('Unexpected crypto market response format.');
    }

    const coins: TopCryptoMarketCoin[] = raw
      .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object')
      .map((item, idx) => {
        const coinId = typeof item.id === 'string' ? item.id.trim().toLowerCase() : '';
        const symbol = typeof item.symbol === 'string' ? item.symbol.trim().toUpperCase() : '';
        const name = typeof item.name === 'string' ? item.name.trim() : '';
        const priceRaw = Number(item.current_price);
        const rankRaw = Number(item.market_cap_rank);
        const dayPctRaw = Number(item.price_change_percentage_24h);
        const mcapRaw = Number(item.market_cap);
        const highRaw = Number(item.high_24h);
        const lowRaw = Number(item.low_24h);
        const lastUpdated =
          typeof item.last_updated === 'string' && item.last_updated.trim()
            ? item.last_updated.trim()
            : new Date().toISOString();

        return {
          coinId,
          symbol,
          name,
          marketCapRank: Number.isInteger(rankRaw) && rankRaw >= 1 ? rankRaw : idx + 1,
          priceInr: Number.isFinite(priceRaw) && priceRaw > 0 ? priceRaw : 0,
          dayChangePct: Number.isFinite(dayPctRaw) ? Number(dayPctRaw.toFixed(2)) : 0,
          marketCapInr: Number.isFinite(mcapRaw) && mcapRaw >= 0 ? Math.round(mcapRaw) : 0,
          high24hInr: Number.isFinite(highRaw) && highRaw > 0 ? highRaw : null,
          low24hInr: Number.isFinite(lowRaw) && lowRaw > 0 ? lowRaw : null,
          lastPriceAt: lastUpdated,
        };
      })
      .filter(
        (c) =>
          CRYPTO_ID_RE.test(c.coinId) &&
          c.symbol.length > 0 &&
          c.name.length > 0 &&
          c.priceInr > 0 &&
          c.marketCapRank >= 1 &&
          c.marketCapRank <= 100
      )
      .sort((a, b) => a.marketCapRank - b.marketCapRank)
      .slice(0, 100);

    const byId = new Map<string, TopCryptoMarketCoin>();
    for (const c of coins) {
      byId.set(c.coinId, c);
    }

    const fetchedAt = new Date().toISOString();
    cryptoTop100Cache = {
      expiresAt: nowMs + 60 * 1000,
      fetchedAt,
      coins,
      byId,
    };

    return { coins, byId, fetchedAt, cached: false };
  } catch (err) {
    if (cryptoTop100Cache) {
      return {
        coins: cryptoTop100Cache.coins,
        byId: cryptoTop100Cache.byId,
        fetchedAt: cryptoTop100Cache.fetchedAt,
        cached: true,
      };
    }
    throw err;
  }
}

interface PeriodReturnsPayload {
  '1d': number | null;
  '1w': number | null;
  '1m': number | null;
  '6m': number | null;
  '1y': number | null;
  latestPrice: number | null;
  source: 'market_history' | 'market_summary';
  fetchedAt: string;
}

const mfHistoryCache = new Map<number, { expiresAt: number; data: PeriodReturnsPayload }>();
const stockHistoryCache = new Map<string, { expiresAt: number; data: PeriodReturnsPayload }>();
const cryptoHistoryCache = new Map<string, { expiresAt: number; data: PeriodReturnsPayload }>();
const RETURN_CACHE_TTL_MS = 30 * 60 * 1000;

function computePeriodPctFromSeries(
  sortedAsc: Array<{ tsMs: number; price: number }>
): Omit<PeriodReturnsPayload, 'source' | 'fetchedAt'> {
  if (sortedAsc.length === 0) {
    return { '1d': null, '1w': null, '1m': null, '6m': null, '1y': null, latestPrice: null };
  }
  const latest = sortedAsc[sortedAsc.length - 1];
  const latestPrice = latest.price;
  if (!Number.isFinite(latestPrice) || latestPrice <= 0) {
    return { '1d': null, '1w': null, '1m': null, '6m': null, '1y': null, latestPrice: null };
  }

  const calcPct = (pastPrice: number | null): number | null => {
    if (pastPrice === null || !Number.isFinite(pastPrice) || pastPrice <= 0) return null;
    return Number((((latestPrice - pastPrice) / pastPrice) * 100).toFixed(2));
  };

  // Daily: strictly the previous valid trading observation (up to 7 days back for weekends/holidays)
  let dayRef: number | null = null;
  for (let i = sortedAsc.length - 2; i >= 0; i -= 1) {
    const gapDays = (latest.tsMs - sortedAsc[i].tsMs) / 86400000;
    if (gapDays > 0.25 && gapDays <= 10) {
      dayRef = sortedAsc[i].price;
      break;
    }
    if (gapDays > 10) break;
  }

  const pickClosest = (daysAgo: number, maxToleranceDays: number): number | null => {
    const targetMs = latest.tsMs - daysAgo * 86400000;
    let bestPrice: number | null = null;
    let bestDiffMs = Infinity;
    for (let i = sortedAsc.length - 2; i >= 0; i -= 1) {
      const diffMs = Math.abs(sortedAsc[i].tsMs - targetMs);
      if (diffMs < bestDiffMs) {
        bestDiffMs = diffMs;
        bestPrice = sortedAsc[i].price;
      }
    }
    if (bestDiffMs > maxToleranceDays * 86400000) {
      return null;
    }
    return bestPrice;
  };

  return {
    '1d': calcPct(dayRef),
    '1w': calcPct(pickClosest(7, 5)),
    '1m': calcPct(pickClosest(30, 10)),
    '6m': calcPct(pickClosest(182, 20)),
    '1y': calcPct(pickClosest(365, 25)),
    latestPrice: Number(latestPrice.toFixed(4)),
  };
}

function parseDmyToMs(dmy: string): number {
  const m = dmy.match(/^(\d{2})-(\d{2})-(\d{4})$/);
  if (!m) return NaN;
  return Date.UTC(Number(m[3]), Number(m[2]) - 1, Number(m[1]));
}

async function fetchMfPeriodReturns(
  schemeCode: number,
  forceRefresh = false
): Promise<PeriodReturnsPayload | null> {
  if (!Number.isInteger(schemeCode) || schemeCode <= 0) return null;
  if (!forceRefresh) {
    const cached = mfHistoryCache.get(schemeCode);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.data;
    }
  }
  const url = `https://api.mfapi.in/mf/${schemeCode}`;
  const res = await fetch(url, { signal: AbortSignal.timeout(9000) });
  if (!res.ok) return null;
  const json = (await res.json()) as {
    data?: Array<{ date?: string; nav?: string }>;
  };
  const rawRows = Array.isArray(json?.data) ? json.data : [];
  const points: Array<{ tsMs: number; price: number }> = [];
  // MFAPI returns newest first; cap to ~420 recent trading days (over 1.5 years)
  for (let i = 0; i < Math.min(rawRows.length, 450); i += 1) {
    const row = rawRows[i];
    const tsMs = row?.date ? parseDmyToMs(row.date) : NaN;
    const price = row?.nav ? Number(row.nav) : NaN;
    if (Number.isFinite(tsMs) && Number.isFinite(price) && price > 0) {
      points.push({ tsMs, price });
    }
  }
  if (points.length === 0) return null;
  points.sort((a, b) => a.tsMs - b.tsMs);

  const computed = computePeriodPctFromSeries(points);
  const payload: PeriodReturnsPayload = {
    ...computed,
    source: 'market_history',
    fetchedAt: new Date().toISOString(),
  };
  if (mfHistoryCache.size > 300) mfHistoryCache.clear();
  mfHistoryCache.set(schemeCode, { expiresAt: Date.now() + RETURN_CACHE_TTL_MS, data: payload });
  return payload;
}

async function fetchStockPeriodReturns(
  rawSymbol: string,
  forceRefresh = false
): Promise<PeriodReturnsPayload | null> {
  const symbol = rawSymbol.trim().toUpperCase();
  if (!INDIAN_TICKER_RE.test(symbol)) return null;
  if (!forceRefresh) {
    const cached = stockHistoryCache.get(symbol);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.data;
    }
  }
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?interval=1d&range=2y`;
  const res = await fetch(url, {
    headers: { 'User-Agent': 'Mozilla/5.0 (compatible; SmartMoney/1.0)' },
    signal: AbortSignal.timeout(9000),
  });
  if (!res.ok) return null;
  const json = (await res.json()) as {
    chart?: {
      result?: Array<{
        meta?: { regularMarketPrice?: number; chartPreviousClose?: number; previousClose?: number };
        timestamp?: Array<number | null>;
        indicators?: { quote?: Array<{ close?: Array<number | null> }> };
      }>;
    };
  };
  const result = json?.chart?.result?.[0];
  const timestamps = Array.isArray(result?.timestamp) ? result.timestamp : [];
  const closes = Array.isArray(result?.indicators?.quote?.[0]?.close)
    ? result.indicators.quote[0].close
    : [];
  const points: Array<{ tsMs: number; price: number }> = [];
  for (let i = 0; i < Math.min(timestamps.length, closes.length); i += 1) {
    const ts = timestamps[i];
    const close = closes[i];
    if (typeof ts === 'number' && typeof close === 'number' && Number.isFinite(close) && close > 0) {
      points.push({ tsMs: ts * 1000, price: close });
    }
  }
  const livePrice =
    typeof result?.meta?.regularMarketPrice === 'number' && result.meta.regularMarketPrice > 0
      ? result.meta.regularMarketPrice
      : null;
  if (livePrice && points.length > 0) {
    const last = points[points.length - 1];
    // Update last closing point to live market price if same trading day, else append
    if (Date.now() - last.tsMs < 18 * 3600 * 1000) {
      last.price = livePrice;
    } else {
      points.push({ tsMs: Date.now(), price: livePrice });
    }
  }
  if (points.length === 0) return null;
  points.sort((a, b) => a.tsMs - b.tsMs);

  const computed = computePeriodPctFromSeries(points);
  const payload: PeriodReturnsPayload = {
    ...computed,
    source: 'market_history',
    fetchedAt: new Date().toISOString(),
  };
  if (stockHistoryCache.size > 300) stockHistoryCache.clear();
  stockHistoryCache.set(symbol, { expiresAt: Date.now() + RETURN_CACHE_TTL_MS, data: payload });
  return payload;
}

async function fetchCryptoSummaryPctMap(
  forceRefresh = false
): Promise<Map<string, { '1d': number | null; '1w': number | null; '1m': number | null; '1y': number | null; priceInr: number | null }>> {
  const map = new Map<
    string,
    { '1d': number | null; '1w': number | null; '1m': number | null; '1y': number | null; priceInr: number | null }
  >();
  try {
    const url =
      'https://api.coingecko.com/api/v3/coins/markets?vs_currency=inr&order=market_cap_desc&per_page=100&page=1&sparkline=false&price_change_percentage=24h,7d,30d,1y';
    const res = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; SmartMoney/1.0)',
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(9000),
    });
    if (!res.ok) return map;
    const raw = (await res.json()) as unknown;
    if (!Array.isArray(raw)) return map;
    const toPct = (v: unknown): number | null => {
      const n = Number(v);
      return Number.isFinite(n) ? Number(n.toFixed(2)) : null;
    };
    for (const item of raw) {
      if (!item || typeof item !== 'object') continue;
      const rec = item as Record<string, unknown>;
      const id = typeof rec.id === 'string' ? rec.id.trim().toLowerCase() : '';
      if (!CRYPTO_ID_RE.test(id)) continue;
      const p = Number(rec.current_price);
      map.set(id, {
        '1d': toPct(rec.price_change_percentage_24h_in_currency ?? rec.price_change_percentage_24h),
        '1w': toPct(rec.price_change_percentage_7d_in_currency),
        '1m': toPct(rec.price_change_percentage_30d_in_currency),
        '1y': toPct(rec.price_change_percentage_1y_in_currency),
        priceInr: Number.isFinite(p) && p > 0 ? p : null,
      });
    }
    void forceRefresh;
  } catch {
    // Fallback gracefully to per-coin market_chart or cache
  }
  return map;
}

async function fetchCryptoPeriodReturns(
  rawCoinId: string,
  summaryMap: Map<string, { '1d': number | null; '1w': number | null; '1m': number | null; '1y': number | null; priceInr: number | null }>,
  forceRefresh = false
): Promise<PeriodReturnsPayload | null> {
  const coinId = rawCoinId.trim().toLowerCase();
  if (!CRYPTO_ID_RE.test(coinId)) return null;
  if (!forceRefresh) {
    const cached = cryptoHistoryCache.get(coinId);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.data;
    }
  }

  let payload: PeriodReturnsPayload | null = null;
  const summary = summaryMap.get(coinId);

  try {
    const url = `https://api.coingecko.com/api/v3/coins/${encodeURIComponent(coinId)}/market_chart?vs_currency=inr&days=365&interval=daily`;
    const res = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; SmartMoney/1.0)',
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(9000),
    });
    if (res.ok) {
      const json = (await res.json()) as { prices?: Array<[number, number]> };
      const points = Array.isArray(json?.prices)
        ? json.prices
            .filter(
              (pair): pair is [number, number] =>
                Array.isArray(pair) &&
                pair.length >= 2 &&
                typeof pair[0] === 'number' &&
                typeof pair[1] === 'number' &&
                Number.isFinite(pair[1]) &&
                pair[1] > 0
            )
            .map(([tsMs, price]) => ({ tsMs, price }))
            .sort((a, b) => a.tsMs - b.tsMs)
        : [];

      if (points.length > 0) {
        const computed = computePeriodPctFromSeries(points);
        payload = {
          '1d': summary?.['1d'] ?? computed['1d'],
          '1w': summary?.['1w'] ?? computed['1w'],
          '1m': summary?.['1m'] ?? computed['1m'],
          '6m': computed['6m'],
          '1y': summary?.['1y'] ?? computed['1y'],
          latestPrice: summary?.priceInr ?? computed.latestPrice,
          source: 'market_history',
          fetchedAt: new Date().toISOString(),
        };
      }
    }
  } catch {
    // Fall through to summaryMap fallback
  }

  if (!payload && summary) {
    payload = {
      '1d': summary['1d'],
      '1w': summary['1w'],
      '1m': summary['1m'],
      '6m': null,
      '1y': summary['1y'],
      latestPrice: summary.priceInr,
      source: 'market_summary',
      fetchedAt: new Date().toISOString(),
    };
  }

  if (payload) {
    if (cryptoHistoryCache.size > 200) cryptoHistoryCache.clear();
    cryptoHistoryCache.set(coinId, { expiresAt: Date.now() + RETURN_CACHE_TTL_MS, data: payload });
  }
  return payload;
}

function resolveUserIdFromSyncKey(rawKey: string): string | null {
  if (!rawKey || rawKey.length > 160) return null;
  const incomingHash = crypto.createHash('sha256').update(rawKey).digest('hex');
  const keys = readJsonArray<StoredSyncKey>(SYNC_KEYS_PATH);
  const incomingBuf = Buffer.from(incomingHash, 'hex');
  for (const record of keys) {
    const storedBuf = Buffer.from(record.keyHash, 'hex');
    if (
      storedBuf.length === incomingBuf.length &&
      crypto.timingSafeEqual(storedBuf, incomingBuf)
    ) {
      return record.userId;
    }
  }
  return null;
}

function saveAuthStore(users: StoredAuthUser[]): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 });
  }
  fs.writeFileSync(AUTH_STORE_PATH, JSON.stringify(users, null, 2), {
    encoding: 'utf8',
    mode: 0o600,
  });
}

function hashPassword(password: string, saltHex: string): string {
  return crypto.scryptSync(password, saltHex, 64).toString('hex');
}

function verifyPassword(password: string, saltHex: string, expectedHashHex: string): boolean {
  const computed = crypto.scryptSync(password, saltHex, 64);
  const expected = Buffer.from(expectedHashHex, 'hex');
  if (computed.length !== expected.length) return false;
  return crypto.timingSafeEqual(computed, expected);
}

function signSessionToken(user: StoredAuthUser): string {
  const payload: SessionPayload = {
    sub: user.id,
    email: user.email,
    name: user.name,
    jti: crypto.randomBytes(12).toString('hex'),
    exp: Date.now() + 12 * 60 * 60 * 1000, // 12 hours
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const signature = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encodedPayload)
    .digest('base64url');
  return `${encodedPayload}.${signature}`;
}

function verifySessionToken(token: string): SessionPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encodedPayload, signature] = parts;
  if (!encodedPayload || !signature) return null;

  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encodedPayload)
    .digest('base64url');

  const sigBuf = Buffer.from(signature);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }

  try {
    const payload = JSON.parse(
      Buffer.from(encodedPayload, 'base64url').toString('utf8')
    ) as SessionPayload;
    if (!payload.sub || !payload.exp || payload.exp < Date.now()) {
      return null;
    }
    if (revokedTokens.has(payload.jti)) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

async function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }
  const token = authHeader.slice(7).trim();
  if (!token) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }
  // Primary: verify Firebase Auth ID token cryptographically
  try {
    const decoded = await adminAuth.verifyIdToken(token);
    req.authUser = {
      sub: decoded.uid,
      email: decoded.email || '',
      name: decoded.name || (decoded.email ? decoded.email.split('@')[0] : 'Personal Finance 360 User'),
      jti: decoded.uid,
      exp: (decoded.exp || Math.floor(Date.now() / 1000) + 3600) * 1000,
    };
    next();
    return;
  } catch {
    // Fallback: legacy HMAC session token (fails closed if invalid)
  }
  const payload = verifySessionToken(token);
  if (!payload) {
    res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
    return;
  }
  req.authUser = payload;
  next();
}

function checkRateLimit(key: string): boolean {
  const now = Date.now();
  const entry = failedLoginAttempts.get(key);
  if (!entry || entry.resetAt < now) {
    return true;
  }
  return entry.count < 10;
}

function recordFailedAttempt(key: string): void {
  const now = Date.now();
  const entry = failedLoginAttempts.get(key);
  if (!entry || entry.resetAt < now) {
    failedLoginAttempts.set(key, { count: 1, resetAt: now + 15 * 60 * 1000 });
  } else {
    entry.count += 1;
  }
}

function clearFailedAttempts(key: string): void {
  failedLoginAttempts.delete(key);
}

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && email.length <= 160;
}

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function formatApiError(error: unknown): { status: number; message: string } {
  const raw = error instanceof Error ? error.message : String(error);
  if (raw.includes('API_KEY_INVALID') || raw.includes('400')) {
    return {
      status: 400,
      message: 'Gemini API key appears invalid. Please verify your key in Settings > Secrets.',
    };
  }
  if (raw.includes('PERMISSION_DENIED') || raw.includes('403')) {
    return {
      status: 403,
      message: 'Gemini API permission denied. Please check your key in Settings > Secrets.',
    };
  }
  if (raw.includes('RESOURCE_EXHAUSTED') || raw.includes('429')) {
    return {
      status: 429,
      message: 'Gemini API rate limit reached. Please wait a moment and try again.',
    };
  }
  return { status: 500, message: raw || 'Failed to process AI request.' };
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '15mb' }));
  app.use((err: Error & { status?: number; type?: string }, _req: Request, res: Response, next: NextFunction) => {
    if (err && (err.type === 'entity.parse.failed' || err instanceof SyntaxError)) {
      res.status(400).json({ error: 'Invalid JSON request payload.' });
      return;
    }
    next(err);
  });

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, aiConfigured: Boolean(getGeminiClient()), product: 'Personal Finance 360' });
  });

  // ========================================================================
  // Personal Finance 360 — PostgreSQL Backed Multi-User API (Firebase Auth)
  // ========================================================================

  app.get('/api/pf360/bootstrap', requireFirebaseAuth, async (req: AuthRequest, res) => {
    try {
      const profile = await upsertProfileFromFirebase({
        uid: req.user!.uid,
        email: req.user!.email || '',
        name: req.user!.name,
        picture: req.user!.picture,
      });
      const data = await getUserCountsAndBootstrap(profile.id);
      res.json(data);
    } catch (error) {
      console.error('PF360 bootstrap failed:', error);
      res.status(500).json({ error: 'Unable to load your account data right now.' });
    }
  });

  app.post('/api/pf360/onboarding', requireFirebaseAuth, async (req: AuthRequest, res) => {
    try {
      const profile = await upsertProfileFromFirebase({
        uid: req.user!.uid,
        email: req.user!.email || '',
        name: req.user!.name,
        picture: req.user!.picture,
      });
      const body = (req.body ?? {}) as Record<string, unknown>;
      const initAcct =
        body.initialAccount && typeof body.initialAccount === 'object'
          ? (body.initialAccount as Record<string, unknown>)
          : null;
      await completeOnboarding(profile.id, {
        fullName: typeof body.fullName === 'string' ? body.fullName : profile.fullName,
        monthlyIncomeTarget: Number(body.monthlyIncomeTarget) || 0,
        monthlyBudgetTarget: Number(body.monthlyBudgetTarget) || 0,
        theme: body.theme === 'dark' ? 'dark' : 'light',
        visualStyle: body.visualStyle === 'classic' ? 'classic' : 'nothing',
        acceptTerms: Boolean(body.acceptTerms),
        acceptAiConsent: Boolean(body.acceptAiConsent),
        initialAccount:
          initAcct && typeof initAcct.bankName === 'string' && initAcct.bankName.trim()
            ? {
                bankName: initAcct.bankName.trim(),
                nickname:
                  typeof initAcct.nickname === 'string' && initAcct.nickname.trim()
                    ? initAcct.nickname.trim()
                    : initAcct.bankName.trim(),
                accountType:
                  initAcct.accountType === 'current' ||
                  initAcct.accountType === 'cash' ||
                  initAcct.accountType === 'petty_cash'
                    ? initAcct.accountType
                    : 'savings',
                accountLast4: typeof initAcct.accountLast4 === 'string' ? initAcct.accountLast4 : '',
                balance: Number(initAcct.balance) || 0,
              }
            : null,
      });
      const refreshed = await getUserCountsAndBootstrap(profile.id);
      res.json(refreshed);
    } catch (error) {
      console.error('PF360 onboarding failed:', error);
      res.status(500).json({ error: 'Unable to save onboarding setup right now.' });
    }
  });

  app.post('/api/pf360/sync-state', requireFirebaseAuth, async (req: AuthRequest, res) => {
    try {
      const profile = await upsertProfileFromFirebase({
        uid: req.user!.uid,
        email: req.user!.email || '',
        name: req.user!.name,
        picture: req.user!.picture,
      });
      const result = await syncWorkspaceSnapshotToDb(
        profile.id,
        (req.body ?? {}) as Record<string, unknown>,
        'WORKSPACE_SYNC'
      );
      res.json(result);
    } catch (error) {
      console.error('PF360 sync-state failed:', error);
      res.status(500).json({ error: 'Unable to sync data to PostgreSQL right now.' });
    }
  });

  app.post('/api/pf360/migrate-local', requireFirebaseAuth, async (req: AuthRequest, res) => {
    try {
      const profile = await upsertProfileFromFirebase({
        uid: req.user!.uid,
        email: req.user!.email || '',
        name: req.user!.name,
        picture: req.user!.picture,
      });
      await syncWorkspaceSnapshotToDb(
        profile.id,
        (req.body ?? {}) as Record<string, unknown>,
        'LOCAL_DATA_MIGRATED'
      );
      const refreshed = await getUserCountsAndBootstrap(profile.id);
      res.json(refreshed);
    } catch (error) {
      console.error('PF360 migrate-local failed:', error);
      res.status(500).json({ error: 'Unable to migrate local data right now.' });
    }
  });

  app.get('/api/pf360/export', requireFirebaseAuth, async (req: AuthRequest, res) => {
    try {
      const profile = await upsertProfileFromFirebase({
        uid: req.user!.uid,
        email: req.user!.email || '',
        name: req.user!.name,
        picture: req.user!.picture,
      });
      const snapshot = await getUserCountsAndBootstrap(profile.id);
      res.json({
        exportedAt: new Date().toISOString(),
        product: 'Personal Finance 360',
        ...snapshot,
      });
    } catch (error) {
      console.error('PF360 export failed:', error);
      res.status(500).json({ error: 'Unable to export account data.' });
    }
  });

  app.delete('/api/pf360/account-data', requireFirebaseAuth, async (req: AuthRequest, res) => {
    try {
      const profile = await upsertProfileFromFirebase({
        uid: req.user!.uid,
        email: req.user!.email || '',
        name: req.user!.name,
        picture: req.user!.picture,
      });
      const result = await deleteAllUserFinancialData(profile.id);
      res.json(result);
    } catch (error) {
      console.error('PF360 delete account-data failed:', error);
      res.status(500).json({ error: 'Unable to wipe account data right now.' });
    }
  });

  // Auth status (checks whether at least one account exists)
  app.get('/api/auth/status', (_req, res) => {
    const users = ensureAuthStore();
    res.json({ hasAccount: users.length > 0 });
  });

  // Register new user account with scrypt password hash
  app.post('/api/auth/register', (req, res) => {
    const { name, email, password } = req.body ?? {};
    const cleanName = typeof name === 'string' ? name.trim() : '';
    const cleanEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
    const cleanPassword = typeof password === 'string' ? password : '';

    if (cleanName.length < 2 || cleanName.length > 80) {
      res.status(400).json({ error: 'Name must be between 2 and 80 characters.' });
      return;
    }
    if (!isValidEmail(cleanEmail)) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }
    if (cleanPassword.length < 8 || cleanPassword.length > 128) {
      res.status(400).json({ error: 'Password must be between 8 and 128 characters.' });
      return;
    }

    const users = ensureAuthStore();
    if (users.some((u) => u.email === cleanEmail)) {
      res.status(409).json({ error: 'An account with this email already exists. Please sign in.' });
      return;
    }

    const now = new Date().toISOString();
    const salt = crypto.randomBytes(16).toString('hex');
    const passwordHash = hashPassword(cleanPassword, salt);

    const newUser: StoredAuthUser = {
      id: `usr_${crypto.randomBytes(8).toString('hex')}`,
      name: cleanName,
      email: cleanEmail,
      salt,
      passwordHash,
      createdAt: now,
      updatedAt: now,
    };

    users.push(newUser);
    saveAuthStore(users);

    const token = signSessionToken(newUser);
    res.status(201).json({
      token,
      user: { id: newUser.id, name: newUser.name, email: newUser.email },
    });
  });

  // Login with email & password
  app.post('/api/auth/login', (req, res) => {
    const { email, password } = req.body ?? {};
    const cleanEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
    const cleanPassword = typeof password === 'string' ? password : '';

    const rateKey = `${req.ip || 'local'}:${cleanEmail}`;
    if (!checkRateLimit(rateKey)) {
      res.status(429).json({
        error: 'Too many failed login attempts. Please wait 15 minutes and try again.',
      });
      return;
    }

    if (!isValidEmail(cleanEmail) || cleanPassword.length === 0 || cleanPassword.length > 128) {
      res.status(400).json({ error: 'Enter a valid email address and password.' });
      return;
    }

    const users = ensureAuthStore();
    const found = users.find((u) => u.email === cleanEmail);

    if (!found || !verifyPassword(cleanPassword, found.salt, found.passwordHash)) {
      recordFailedAttempt(rateKey);
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    clearFailedAttempts(rateKey);
    const token = signSessionToken(found);
    res.json({
      token,
      user: { id: found.id, name: found.name, email: found.email },
    });
  });

  // Verify active session
  app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res) => {
    res.json({
      user: {
        id: req.authUser!.sub,
        name: req.authUser!.name,
        email: req.authUser!.email,
      },
    });
  });

  // Change password for signed-in user
  app.post('/api/auth/change-password', requireAuth, (req: AuthenticatedRequest, res) => {
    const { currentPassword, newPassword } = req.body ?? {};
    const cur = typeof currentPassword === 'string' ? currentPassword : '';
    const next = typeof newPassword === 'string' ? newPassword : '';

    if (next.length < 8 || next.length > 128) {
      res.status(400).json({ error: 'New password must be between 8 and 128 characters.' });
      return;
    }

    const users = ensureAuthStore();
    const idx = users.findIndex((u) => u.id === req.authUser!.sub);
    if (idx === -1) {
      res.status(404).json({ error: 'Account record not found.' });
      return;
    }

    const user = users[idx];
    if (!verifyPassword(cur, user.salt, user.passwordHash)) {
      res.status(401).json({ error: 'Current password is incorrect.' });
      return;
    }

    const newSalt = crypto.randomBytes(16).toString('hex');
    users[idx] = {
      ...user,
      salt: newSalt,
      passwordHash: hashPassword(next, newSalt),
      updatedAt: new Date().toISOString(),
    };
    saveAuthStore(users);
    res.json({ ok: true });
  });

  // Logout & revoke current token
  app.post('/api/auth/logout', requireAuth, (req: AuthenticatedRequest, res) => {
    if (req.authUser?.jti) {
      revokedTokens.add(req.authUser.jti);
    }
    res.json({ ok: true });
  });

  // Android Device Sync Key status
  app.get('/api/sms/sync-key/status', requireAuth, (req: AuthenticatedRequest, res) => {
    const keys = readJsonArray<StoredSyncKey>(SYNC_KEYS_PATH);
    const match = keys.find((k) => k.userId === req.authUser!.sub);
    res.json({ configured: Boolean(match), updatedAt: match?.updatedAt || null });
  });

  // Generate / rotate Android Device Sync Key
  app.post('/api/sms/sync-key', requireAuth, (req: AuthenticatedRequest, res) => {
    const rawKey = `sm_sync_${crypto.randomBytes(24).toString('hex')}`;
    const keyHash = crypto.createHash('sha256').update(rawKey).digest('hex');
    const now = new Date().toISOString();
    const keys = readJsonArray<StoredSyncKey>(SYNC_KEYS_PATH).filter(
      (k) => k.userId !== req.authUser!.sub
    );
    keys.push({ userId: req.authUser!.sub, keyHash, updatedAt: now });
    writeJsonArray(SYNC_KEYS_PATH, keys);
    res.json({ syncKey: rawKey, updatedAt: now });
  });

  // Ingest incoming SMS forwarded from Android Messages / automation
  app.post('/api/sms/ingest', (req, res) => {
    let userId: string | null = null;
    const syncKeyHeader = req.headers['x-smartmoney-sync-key'];
    if (typeof syncKeyHeader === 'string') {
      userId = resolveUserIdFromSyncKey(syncKeyHeader.trim());
    } else if (typeof req.headers.authorization === 'string' && req.headers.authorization.startsWith('Bearer ')) {
      const payload = verifySessionToken(req.headers.authorization.slice(7).trim());
      userId = payload?.sub || null;
    }

    if (!userId) {
      res.status(401).json({ error: 'Valid session token or Android Sync Key required.' });
      return;
    }

    const rawMessages = Array.isArray(req.body?.messages)
      ? req.body.messages
      : typeof req.body?.body === 'string'
        ? [{ sender: req.body.sender, body: req.body.body, receivedAt: req.body.receivedAt }]
        : [];

    if (rawMessages.length === 0) {
      res.status(400).json({ error: 'Provide messages array or SMS body.' });
      return;
    }

    const inbox = readJsonArray<QueuedSmsItem>(SMS_INBOX_PATH);
    const existingFingerprints = new Set(
      inbox
        .filter((item) => item.userId === userId)
        .map((item) => normalizeSmsFingerprint(item.sender, item.body))
    );

    let accepted = 0;
    let blockedSensitive = 0;
    let skippedDuplicates = 0;
    let skippedReminders = 0;

    for (const item of rawMessages.slice(0, 100)) {
      const body = typeof item?.body === 'string' ? item.body.trim().slice(0, 1000) : '';
      if (body.length < 12) continue;
      if (isSensitiveSmsBody(body)) {
        blockedSensitive += 1;
        continue;
      }
      if (isReminderOrNonTransactionSms(body)) {
        skippedReminders += 1;
        continue;
      }
      const sender = typeof item?.sender === 'string' ? item.sender.trim().slice(0, 60) : 'BankSMS';
      const fp = normalizeSmsFingerprint(sender, body);
      if (existingFingerprints.has(fp)) {
        skippedDuplicates += 1;
        continue;
      }
      existingFingerprints.add(fp);

      const receivedAt =
        typeof item?.receivedAt === 'string' && item.receivedAt.trim()
          ? item.receivedAt.trim().slice(0, 40)
          : new Date().toISOString();

      inbox.push({
        id: `q_${crypto.randomBytes(8).toString('hex')}`,
        userId,
        sender,
        body,
        receivedAt,
      });
      accepted += 1;
    }

    // Keep inbox bounded per user (max 500 queued items total)
    writeJsonArray(SMS_INBOX_PATH, inbox.slice(-500));
    res.json({ accepted, blockedSensitive, skippedDuplicates, skippedReminders });
  });

  // Fetch pending SMS queued from Android phone
  app.get('/api/sms/pending', requireAuth, (req: AuthenticatedRequest, res) => {
    const inbox = readJsonArray<QueuedSmsItem>(SMS_INBOX_PATH);
    const mine = inbox.filter((item) => item.userId === req.authUser!.sub);
    res.json({ messages: mine });
  });

  // Acknowledge & clear processed queued SMS
  app.post('/api/sms/ack', requireAuth, (req: AuthenticatedRequest, res) => {
    const ids = Array.isArray(req.body?.ids) ? req.body.ids.filter((x: unknown) => typeof x === 'string') : [];
    const idSet = new Set<string>(ids);
    const inbox = readJsonArray<QueuedSmsItem>(SMS_INBOX_PATH);
    const remaining = inbox.filter(
      (item) => !(item.userId === req.authUser!.sub && (idSet.size === 0 || idSet.has(item.id)))
    );
    writeJsonArray(SMS_INBOX_PATH, remaining);
    res.json({ ok: true, remaining: remaining.filter((i) => i.userId === req.authUser!.sub).length });
  });

  // Search Indian Mutual Fund schemes via allowlisted AMFI/MFAPI proxy (Protected)
  app.get('/api/mf/search', requireAuth, async (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    if (q.length < 2 || q.length > 80) {
      res.status(400).json({ error: 'Search query must be between 2 and 80 characters.' });
      return;
    }
    try {
      const results = await searchMfSchemes(q);
      res.json({ results });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unable to search mutual fund schemes.';
      res.status(502).json({ error: message });
    }
  });

  // Batch fetch latest live market NAVs for Mutual Fund holdings (Protected)
  app.post('/api/mf/nav/batch', requireAuth, async (req, res) => {
    const items = Array.isArray(req.body?.items) ? req.body.items.slice(0, 30) : [];
    if (items.length === 0) {
      res.status(400).json({ error: 'Provide at least one mutual fund scheme to refresh.' });
      return;
    }

    try {
      const results = await Promise.all(
        items.map(async (raw: { id?: unknown; schemeCode?: unknown; schemeName?: unknown }) => {
          const id = typeof raw?.id === 'string' ? raw.id : undefined;
          let schemeCode =
            typeof raw?.schemeCode === 'number' && Number.isInteger(raw.schemeCode) && raw.schemeCode > 0
              ? raw.schemeCode
              : null;
          const schemeName = typeof raw?.schemeName === 'string' ? raw.schemeName.trim().slice(0, 120) : '';

          if (!schemeCode && schemeName.length >= 3) {
            // Strip parenthetical tags like "(Direct)" or "Regular" clutter to improve AMFI match rate
            const cleanedQuery = schemeName
              .replace(/\b(direct|regular|plan|growth|idcw)\b/gi, ' ')
              .replace(/\s+/g, ' ')
              .trim()
              .split(' ')
              .slice(0, 4)
              .join(' ');
            const searchQuery = cleanedQuery.length >= 3 ? cleanedQuery : schemeName;
            const matches = await searchMfSchemes(searchQuery);
            const best = pickBestSchemeMatch(matches, schemeName);
            if (best) {
              schemeCode = best.schemeCode;
            }
          }

          if (!schemeCode) {
            return { id, found: false };
          }

          const navData = await fetchLatestMfNav(schemeCode);
          if (!navData) {
            return { id, found: false };
          }

          return {
            id,
            found: true,
            ...navData,
          };
        })
      );

      res.json({ results });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unable to fetch live market NAVs.';
      res.status(502).json({ error: message });
    }
  });

  // Search Indian NSE/BSE Stocks & ETFs via allowlisted market proxy (Protected)
  app.get('/api/stocks/search', requireAuth, async (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    if (q.length < 2 || q.length > 60) {
      res.status(400).json({ error: 'Search query must be between 2 and 60 characters.' });
      return;
    }
    try {
      const results = await searchIndianStocks(q);
      res.json({ results });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unable to search Indian stocks and ETFs.';
      res.status(502).json({ error: message });
    }
  });

  // Batch fetch live NSE/BSE prices for Indian Stock & ETF holdings (Protected)
  app.post('/api/stocks/quote/batch', requireAuth, async (req, res) => {
    const rawSymbols = Array.isArray(req.body?.symbols) ? req.body.symbols : [];
    const uniqueSymbols: string[] = [];
    const seen = new Set<string>();
    for (const entry of rawSymbols) {
      if (typeof entry !== 'string') continue;
      const sym = entry.trim().toUpperCase();
      if (!INDIAN_TICKER_RE.test(sym) || seen.has(sym)) continue;
      seen.add(sym);
      uniqueSymbols.push(sym);
      if (uniqueSymbols.length >= 30) break;
    }

    if (uniqueSymbols.length === 0) {
      res.status(400).json({ error: 'Provide at least one valid NSE (.NS) or BSE (.BO) symbol.' });
      return;
    }

    try {
      const fetched = await Promise.all(
        uniqueSymbols.map(async (sym) => {
          const quote = await fetchIndianStockQuote(sym);
          return [sym, quote] as const;
        })
      );
      const quotes: Record<string, IndianStockQuoteResult> = {};
      for (const [sym, quote] of fetched) {
        if (quote) {
          quotes[sym] = quote;
        }
      }
      res.json({ quotes, fetchedAt: new Date().toISOString() });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unable to fetch live stock quotes.';
      res.status(502).json({ error: message });
    }
  });

  // Top 100 Cryptocurrencies by Market Cap in INR (Protected)
  app.get('/api/crypto/top100', requireAuth, async (req, res) => {
    const forceRefresh = req.query.refresh === '1';
    try {
      const data = await fetchTop100CryptoINR(forceRefresh);
      res.json({
        coins: data.coins,
        fetchedAt: data.fetchedAt,
        cached: data.cached,
      });
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Unable to fetch top 100 cryptocurrencies.';
      res.status(502).json({ error: message });
    }
  });

  // Batch live prices restricted strictly to Top 100 coins (Protected)
  app.post('/api/crypto/prices/batch', requireAuth, async (req, res) => {
    const rawIds = Array.isArray(req.body?.coinIds) ? req.body.coinIds : [];
    const requested: string[] = [];
    const seen = new Set<string>();
    for (const entry of rawIds) {
      if (typeof entry !== 'string') continue;
      const cid = entry.trim().toLowerCase();
      if (!CRYPTO_ID_RE.test(cid) || seen.has(cid)) continue;
      seen.add(cid);
      requested.push(cid);
      if (requested.length >= 30) break;
    }

    if (requested.length === 0) {
      res.status(400).json({ error: 'Provide at least one valid coin ID from the top 100 list.' });
      return;
    }

    try {
      const forceRefresh = req.body?.refresh === true;
      const data = await fetchTop100CryptoINR(forceRefresh);
      const quotes: Record<string, TopCryptoMarketCoin> = {};
      const rejectedIds: string[] = [];

      for (const cid of requested) {
        const match = data.byId.get(cid);
        if (match) {
          quotes[cid] = match;
        } else {
          rejectedIds.push(cid);
        }
      }

      res.json({
        quotes,
        rejectedIds,
        fetchedAt: data.fetchedAt,
        cached: data.cached,
      });
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Unable to fetch live crypto prices.';
      res.status(502).json({ error: message });
    }
  });

  // Batch fetch Daily (1D), Weekly (1W), Monthly (1M), Half-Year (6M), and Yearly (1Y) ROI % (Protected)
  app.post('/api/investments/returns/batch', requireAuth, async (req, res) => {
    const forceRefresh = req.body?.forceRefresh === true;
    const rawMfs = Array.isArray(req.body?.mutualFunds) ? req.body.mutualFunds.slice(0, 30) : [];
    const rawStocks = Array.isArray(req.body?.stocks) ? req.body.stocks.slice(0, 30) : [];
    const rawCrypto = Array.isArray(req.body?.crypto) ? req.body.crypto.slice(0, 30) : [];

    if (rawMfs.length === 0 && rawStocks.length === 0 && rawCrypto.length === 0) {
      res.status(400).json({ error: 'Provide at least one mutual fund, stock/ETF, or crypto holding.' });
      return;
    }

    const items: Record<string, PeriodReturnsPayload> = {};
    const errors: string[] = [];

    const mfTasks = rawMfs.map(async (raw: { id?: unknown; schemeCode?: unknown; schemeName?: unknown }) => {
      const id = typeof raw?.id === 'string' ? raw.id.trim() : '';
      if (!id) return;
      let schemeCode =
        typeof raw?.schemeCode === 'number' && Number.isInteger(raw.schemeCode) && raw.schemeCode > 0
          ? raw.schemeCode
          : null;
      const schemeName =
        typeof raw?.schemeName === 'string' ? raw.schemeName.trim().slice(0, 120) : '';
      try {
        if (!schemeCode && schemeName.length >= 3) {
          const cleaned = schemeName
            .replace(/\b(direct|regular|plan|growth|idcw)\b/gi, ' ')
            .replace(/\s+/g, ' ')
            .trim()
            .split(' ')
            .slice(0, 4)
            .join(' ');
          const matches = await searchMfSchemes(cleaned.length >= 3 ? cleaned : schemeName);
          const best = pickBestSchemeMatch(matches, schemeName);
          if (best) schemeCode = best.schemeCode;
        }
        if (!schemeCode) return;
        const data = await fetchMfPeriodReturns(schemeCode, forceRefresh);
        if (data) items[id] = data;
      } catch {
        errors.push(`mf:${id}`);
      }
    });

    const stockTasks = rawStocks.map(async (raw: { id?: unknown; symbol?: unknown }) => {
      const id = typeof raw?.id === 'string' ? raw.id.trim() : '';
      const symbol = typeof raw?.symbol === 'string' ? raw.symbol.trim().toUpperCase() : '';
      if (!id || !INDIAN_TICKER_RE.test(symbol)) return;
      try {
        const data = await fetchStockPeriodReturns(symbol, forceRefresh);
        if (data) items[id] = data;
      } catch {
        errors.push(`stock:${id}`);
      }
    });

    const cryptoTask = (async () => {
      if (rawCrypto.length === 0) return;
      const summaryMap = await fetchCryptoSummaryPctMap(forceRefresh);
      await Promise.all(
        rawCrypto.map(async (raw: { id?: unknown; coinId?: unknown }) => {
          const id = typeof raw?.id === 'string' ? raw.id.trim() : '';
          const coinId = typeof raw?.coinId === 'string' ? raw.coinId.trim().toLowerCase() : '';
          if (!id || !CRYPTO_ID_RE.test(coinId)) return;
          try {
            const data = await fetchCryptoPeriodReturns(coinId, summaryMap, forceRefresh);
            if (data) items[id] = data;
          } catch {
            errors.push(`crypto:${id}`);
          }
        })
      );
    })();

    await Promise.all([...mfTasks, ...stockTasks, cryptoTask]);

    res.json({
      items,
      fetchedAt: new Date().toISOString(),
      partialErrors: errors.length,
    });
  });

  // 1. Mutual Fund Screenshot OCR & Vision Extraction (Protected)
  app.post('/api/ai/parse-mf-screenshot', requireAuth, async (req, res) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'Gemini API key is not configured on the server. Add GEMINI_API_KEY in Settings > Secrets.',
      });
      return;
    }

    const { imageBase64, mimeType, platformHint } = req.body ?? {};
    if (!imageBase64 || typeof imageBase64 !== 'string') {
      res.status(400).json({ error: 'Missing imageBase64 payload.' });
      return;
    }

    const safeMimeType =
      typeof mimeType === 'string' && mimeType.startsWith('image/') ? mimeType : 'image/png';

    const promptText = `You are a financial OCR specialist for Indian mutual fund apps (Groww, Zerodha Coin, AngelOne / Angel One, INDmoney, Kuvera, ET Money, MF Central, Paytm Money, CAMS).
Extract mutual fund holdings shown in this screenshot carefully.
Platform hint from user: ${platformHint || 'Auto-detect'}.
Rules:
1. Auto-detect the platform accurately when visible ("AngelOne" for Angel One / Spark, "INDmoney" for INDmoney, "Zerodha Coin" for Coin, etc.) or fall back to the user hint.
2. Extract every mutual fund scheme visible in the image into the "funds" array (ignore summary totals, header banners, or non-mutual-fund ads).
3. Never fabricate or extrapolate XIRR. Only populate xirrPct if XIRR is explicitly printed on the screenshot; otherwise set xirrPct to null.
4. Convert Indian rupee amounts (e.g. "₹1,25,000", "1.25L", "1.25 Cr") to plain numbers (125000).
5. Look carefully for Units (e.g. "Units: 124.582" or "124.582 units"), NAV / Current NAV, Invested, Current Value, and SIP amount; if units, NAV, or SIP amount are not shown, return null for those optional fields.
6. Classify assetClass strictly as "Equity", "Debt", or "Hybrid" based on scheme name (e.g. Flexi Cap / ELSS / Nifty / Midcap / Small Cap -> Equity; Liquid / Corporate Bond / Gilt / Debt -> Debt; Balanced Advantage / Aggressive Hybrid -> Hybrid).`;

    try {
      const interaction = await ai.interactions.create({
        model: 'gemini-4-hydrogen',
        store: false,
        input: [
          {
            type: 'image',
            mime_type: safeMimeType,
            data: imageBase64.replace(/^data:image\/[^;]+;base64,/i, ''),
          },
          {
            type: 'text',
            text: promptText,
          },
        ],
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              detectedPlatform: {
                type: 'string',
                enum: [
                  'Groww',
                  'Zerodha Coin',
                  'AngelOne',
                  'INDmoney',
                  'Kuvera',
                  'ET Money',
                  'MF Central',
                  'Other',
                ],
              },
              funds: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    schemeName: { type: 'string' },
                    amcName: { type: 'string' },
                    assetClass: { type: 'string', enum: ['Equity', 'Debt', 'Hybrid'] },
                    subCategory: { type: 'string' },
                    investedAmount: { type: 'number' },
                    currentValue: { type: 'number' },
                    units: { type: 'number' },
                    nav: { type: 'number' },
                    sipAmount: { type: 'number' },
                    sipDate: { type: 'integer' },
                    returnsAmount: { type: 'number' },
                    absoluteReturnPct: { type: 'number' },
                    xirrPct: { type: 'number' },
                    folioHint: { type: 'string' },
                  },
                  required: ['schemeName', 'amcName', 'assetClass', 'investedAmount', 'currentValue'],
                },
              },
              extractionNotes: { type: 'string' },
            },
            required: ['detectedPlatform', 'funds'],
          },
        },
      });

      const text = interaction.output_text?.trim() || '{"detectedPlatform":"Other","funds":[]}';
      const parsed = JSON.parse(text);
      res.json(parsed);
    } catch (error) {
      const formatted = formatApiError(error);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // 2. Smart Bank SMS Parser (Protected)
  app.post('/api/ai/parse-sms', requireAuth, async (req, res) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'Gemini API key is not configured on the server. Add GEMINI_API_KEY in Settings > Secrets.',
      });
      return;
    }

    const { smsList } = req.body ?? {};
    if (!Array.isArray(smsList) || smsList.length === 0) {
      res.status(400).json({ error: 'Provide an array of SMS messages to parse.' });
      return;
    }

    const categories = [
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
    ];

    const promptText = `Parse these Indian banking / UPI / Credit Card SMS messages into structured transaction records.
Security & Filtering Rules:
- Reject and flag ANY OTP, PIN, CVV, login verification, or promotional spam with isSensitiveOrSpam: true and DO NOT echo any OTP/PIN/CVV digits.
- ALSO reject and flag payment reminders, bill due notices ("Total Amt Due", "Min due", "Due on", "Ignore if already paid"), upcoming/scheduled EMI/SIP/mandate notices ("will be debited", "scheduled for"), failed/declined/cancelled payments, credit limit alerts, and balance-only updates without a completed debit/credit with isSensitiveOrSpam: true.
- Only mark completed, actual debit or credit transactions as valid (isSensitiveOrSpam: false).
- Identify debit vs credit, INR amount (never capture Avl Bal as transaction amount), date (YYYY-MM-DD, default today if missing), time (HH:MM), bankName, accountLast4, channel (UPI, NEFT, IMPS, ATM, POS, BANK_TRANSFER, CREDIT_CARD), merchant or beneficiary, isSalary (true if salary credit), referenceId, and best matching category from: ${categories.join(', ')}.

SMS Messages:
${smsList.slice(0, 20).map((s: string, i: number) => `${i + 1}. ${s}`).join('\n')}`;

    try {
      const interaction = await ai.interactions.create({
        model: 'gemini-4-hydrogen',
        store: false,
        input: promptText,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              transactions: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    originalIndex: { type: 'integer' },
                    isSensitiveOrSpam: { type: 'boolean' },
                    type: { type: 'string', enum: ['debit', 'credit'] },
                    amount: { type: 'number' },
                    date: { type: 'string' },
                    time: { type: 'string' },
                    bankName: { type: 'string' },
                    accountLast4: { type: 'string' },
                    channel: {
                      type: 'string',
                      enum: ['UPI', 'NEFT', 'IMPS', 'ATM', 'POS', 'BANK_TRANSFER', 'CREDIT_CARD', 'MANUAL'],
                    },
                    merchant: { type: 'string' },
                    category: { type: 'string' },
                    isSalary: { type: 'boolean' },
                    referenceId: { type: 'string' },
                  },
                  required: ['originalIndex', 'isSensitiveOrSpam', 'type', 'amount', 'merchant', 'category'],
                },
              },
            },
            required: ['transactions'],
          },
        },
      });

      const parsed = JSON.parse(interaction.output_text?.trim() || '{"transactions":[]}');
      res.json(parsed);
    } catch (error) {
      const formatted = formatApiError(error);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: 'spa',
    });
    // Vite 8 injects /@vite/client with a ws://:24678 connection even when hmr/ws are disabled.
    app.get('/@vite/client', async (_req, res, next) => {
      try {
        const result = await vite.transformRequest('/@vite/client');
        if (!result?.code) {
          next();
          return;
        }
        const patched = result.code
          .replace(
            'transport.connect(createHMRHandler(handleMessage));',
            '/* HMR disabled: skip WebSocket connection */'
          )
          .replace(
            'else throw new SendBeforeConnectError("send was called before connect");',
            'else return;'
          )
          .replace(
            'else throw new SendBeforeConnectError("invoke was called before connect");',
            'else return;'
          );
        res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache');
        res.send(patched);
      } catch (err) {
        next(err);
      }
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexPath = path.join(distDir, 'index.html');
      if (fs.existsSync(indexPath)) {
        res.sendFile(indexPath);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`SmartMoney server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start SmartMoney server:', err);
  process.exit(1);
});
