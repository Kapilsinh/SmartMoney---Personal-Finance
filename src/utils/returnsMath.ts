import type {
  HoldingPeriodReturns,
  InvestmentReturnsCache,
  ReturnPeriodKey,
  SmartMoneyDatabase,
} from '../types/finance';

export const RETURN_PERIODS: {
  key: ReturnPeriodKey;
  shortLabel: string;
  label: string;
  days: number;
}[] = [
  { key: '1d', shortLabel: '1D', label: 'Daily', days: 1 },
  { key: '1w', shortLabel: '1W', label: 'Weekly', days: 7 },
  { key: '1m', shortLabel: '1M', label: 'Monthly', days: 30 },
  { key: '6m', shortLabel: '6M', label: 'Half-Year', days: 182 },
  { key: '1y', shortLabel: '1Y', label: 'Yearly', days: 365 },
];

export type ReturnAssetBucket = 'mutual_fund' | 'stock_etf' | 'crypto';

export interface HoldingReturnRow {
  id: string;
  bucket: ReturnAssetBucket;
  bucketLabel: string;
  name: string;
  subtitle: string;
  investedAmount: number;
  currentValue: number;
  periods: Record<
    ReturnPeriodKey,
    {
      pct: number | null;
      changeInr: number | null;
      priorValue: number | null;
    }
  >;
  source: 'market_history' | 'market_summary' | 'unavailable';
}

export interface AggregatedPeriodMetric {
  pct: number | null;
  changeInr: number | null;
  coveredValue: number;
  priorValue: number;
  coveredCount: number;
  totalCount: number;
  isSnapshotFallback: boolean;
}

export interface PortfolioPeriodSummary {
  holdings: HoldingReturnRow[];
  byPeriod: Record<ReturnPeriodKey, AggregatedPeriodMetric>;
  byBucket: Record<
    ReturnAssetBucket,
    {
      label: string;
      count: number;
      currentValue: number;
      periods: Record<ReturnPeriodKey, AggregatedPeriodMetric>;
    }
  >;
  totalCurrentValue: number;
  totalHoldingsCount: number;
  lastFetchedAt: string | null;
}

function computeInrFromPct(currentValue: number, pct: number | null): {
  pct: number | null;
  changeInr: number | null;
  priorValue: number | null;
} {
  if (
    pct === null ||
    !Number.isFinite(pct) ||
    !Number.isFinite(currentValue) ||
    currentValue <= 0 ||
    pct <= -99.99
  ) {
    return { pct: null, changeInr: null, priorValue: null };
  }
  const factor = 1 + pct / 100;
  if (factor <= 0) {
    return { pct: null, changeInr: null, priorValue: null };
  }
  const priorValue = currentValue / factor;
  const changeInr = currentValue - priorValue;
  return {
    pct: Number(pct.toFixed(2)),
    changeInr: Number(changeInr.toFixed(2)),
    priorValue: Number(priorValue.toFixed(2)),
  };
}

function aggregateRows(
  rows: HoldingReturnRow[],
  period: ReturnPeriodKey
): AggregatedPeriodMetric {
  let coveredValue = 0;
  let priorValue = 0;
  let coveredCount = 0;

  for (const row of rows) {
    const p = row.periods[period];
    if (p.pct !== null && p.priorValue !== null && p.changeInr !== null) {
      coveredValue += row.currentValue;
      priorValue += p.priorValue;
      coveredCount += 1;
    }
  }

  if (coveredCount === 0 || priorValue <= 0) {
    return {
      pct: null,
      changeInr: null,
      coveredValue: 0,
      priorValue: 0,
      coveredCount: 0,
      totalCount: rows.length,
      isSnapshotFallback: false,
    };
  }

  const changeInr = coveredValue - priorValue;
  const pct = (changeInr / priorValue) * 100;

  return {
    pct: Number(pct.toFixed(2)),
    changeInr: Number(changeInr.toFixed(2)),
    coveredValue: Number(coveredValue.toFixed(2)),
    priorValue: Number(priorValue.toFixed(2)),
    coveredCount,
    totalCount: rows.length,
    isSnapshotFallback: false,
  };
}

function buildEmptyPeriods(): Record<ReturnPeriodKey, AggregatedPeriodMetric> {
  const empty: AggregatedPeriodMetric = {
    pct: null,
    changeInr: null,
    coveredValue: 0,
    priorValue: 0,
    coveredCount: 0,
    totalCount: 0,
    isSnapshotFallback: false,
  };
  return {
    '1d': { ...empty },
    '1w': { ...empty },
    '1m': { ...empty },
    '6m': { ...empty },
    '1y': { ...empty },
  };
}

function computeSnapshotFallback(
  db: SmartMoneyDatabase,
  currentValue: number,
  daysAgo: number
): { pct: number; changeInr: number; priorValue: number } | null {
  const snaps = db.investmentSnapshots;
  if (!Array.isArray(snaps) || snaps.length === 0 || currentValue <= 0) return null;

  const targetMs = Date.now() - daysAgo * 86400000;
  const toleranceMs =
    daysAgo <= 1
      ? 3 * 86400000
      : daysAgo <= 7
        ? 5 * 86400000
        : daysAgo <= 30
          ? 12 * 86400000
          : daysAgo <= 182
            ? 25 * 86400000
            : 35 * 86400000;

  let bestSnap = null as SmartMoneyDatabase['investmentSnapshots'][number] | null;
  let bestDiff = Infinity;

  for (const s of snaps) {
    const ts = new Date(s.date).getTime();
    if (Number.isNaN(ts) || s.totalValue <= 0) continue;
    const diff = Math.abs(ts - targetMs);
    if (diff < bestDiff) {
      bestDiff = diff;
      bestSnap = s;
    }
  }

  if (!bestSnap || bestDiff > toleranceMs || bestSnap.totalValue <= 0) return null;
  const changeInr = currentValue - bestSnap.totalValue;
  const pct = (changeInr / bestSnap.totalValue) * 100;
  return {
    pct: Number(pct.toFixed(2)),
    changeInr: Number(changeInr.toFixed(2)),
    priorValue: Number(bestSnap.totalValue.toFixed(2)),
  };
}

export function computePortfolioPeriodReturns(
  db: SmartMoneyDatabase,
  overrideCache?: InvestmentReturnsCache
): PortfolioPeriodSummary {
  const cache = overrideCache ?? db.investmentReturnsCache;
  const cacheItems: Record<string, HoldingPeriodReturns> = cache?.items || {};

  const holdings: HoldingReturnRow[] = [];

  for (const f of db.mutualFunds) {
    const hit = cacheItems[f.id];
    const currentValue = Math.max(0, Number(f.currentValue) || 0);
    holdings.push({
      id: f.id,
      bucket: 'mutual_fund',
      bucketLabel: 'Mutual Fund',
      name: f.schemeName,
      subtitle: `${f.platform} · ${f.assetClass}`,
      investedAmount: Math.max(0, Number(f.investedAmount) || 0),
      currentValue,
      periods: {
        '1d': computeInrFromPct(currentValue, hit?.['1d'] ?? null),
        '1w': computeInrFromPct(currentValue, hit?.['1w'] ?? null),
        '1m': computeInrFromPct(currentValue, hit?.['1m'] ?? null),
        '6m': computeInrFromPct(currentValue, hit?.['6m'] ?? null),
        '1y': computeInrFromPct(currentValue, hit?.['1y'] ?? null),
      },
      source: hit ? hit.source : 'unavailable',
    });
  }

  for (const s of db.stockHoldings || []) {
    const hit = cacheItems[s.id];
    const currentValue = Math.max(0, (Number(s.quantity) || 0) * (Number(s.currentPrice) || 0));
    const dayPct = hit?.['1d'] ?? (typeof s.dayChangePct === 'number' ? s.dayChangePct : null);
    holdings.push({
      id: s.id,
      bucket: 'stock_etf',
      bucketLabel: s.instrumentType === 'ETF' ? 'ETF' : 'Stock',
      name: `${s.symbol.replace(/\.(NS|BO)$/i, '')} · ${s.name}`,
      subtitle: `${s.exchange} ${s.instrumentType} · ${s.platform}`,
      investedAmount: Math.max(0, (Number(s.quantity) || 0) * (Number(s.avgBuyPrice) || 0)),
      currentValue,
      periods: {
        '1d': computeInrFromPct(currentValue, dayPct),
        '1w': computeInrFromPct(currentValue, hit?.['1w'] ?? null),
        '1m': computeInrFromPct(currentValue, hit?.['1m'] ?? null),
        '6m': computeInrFromPct(currentValue, hit?.['6m'] ?? null),
        '1y': computeInrFromPct(currentValue, hit?.['1y'] ?? null),
      },
      source: hit ? hit.source : dayPct !== null ? 'market_summary' : 'unavailable',
    });
  }

  for (const c of db.cryptoHoldings || []) {
    const hit = cacheItems[c.id];
    const currentValue = Math.max(0, (Number(c.quantity) || 0) * (Number(c.currentPrice) || 0));
    const dayPct = hit?.['1d'] ?? (typeof c.dayChangePct === 'number' ? c.dayChangePct : null);
    holdings.push({
      id: c.id,
      bucket: 'crypto',
      bucketLabel: 'Crypto',
      name: `${c.name} (${c.symbol})`,
      subtitle: `#${c.marketCapRank} · ${c.platform}`,
      investedAmount: Math.max(0, (Number(c.quantity) || 0) * (Number(c.avgBuyPrice) || 0)),
      currentValue,
      periods: {
        '1d': computeInrFromPct(currentValue, dayPct),
        '1w': computeInrFromPct(currentValue, hit?.['1w'] ?? null),
        '1m': computeInrFromPct(currentValue, hit?.['1m'] ?? null),
        '6m': computeInrFromPct(currentValue, hit?.['6m'] ?? null),
        '1y': computeInrFromPct(currentValue, hit?.['1y'] ?? null),
      },
      source: hit ? hit.source : dayPct !== null ? 'market_summary' : 'unavailable',
    });
  }

  const mfRows = holdings.filter((h) => h.bucket === 'mutual_fund');
  const stockRows = holdings.filter((h) => h.bucket === 'stock_etf');
  const cryptoRows = holdings.filter((h) => h.bucket === 'crypto');

  const totalCurrentValue = holdings.reduce((s, h) => s + h.currentValue, 0);
  const byPeriod = buildEmptyPeriods();
  const mfPeriods = buildEmptyPeriods();
  const stockPeriods = buildEmptyPeriods();
  const cryptoPeriods = buildEmptyPeriods();

  for (const p of RETURN_PERIODS) {
    mfPeriods[p.key] = aggregateRows(mfRows, p.key);
    stockPeriods[p.key] = aggregateRows(stockRows, p.key);
    cryptoPeriods[p.key] = aggregateRows(cryptoRows, p.key);
    const agg = aggregateRows(holdings, p.key);
    if (agg.coveredCount === 0 && holdings.length > 0) {
      const snapFallback = computeSnapshotFallback(db, totalCurrentValue, p.days);
      if (snapFallback) {
        byPeriod[p.key] = {
          pct: snapFallback.pct,
          changeInr: snapFallback.changeInr,
          coveredValue: totalCurrentValue,
          priorValue: snapFallback.priorValue,
          coveredCount: holdings.length,
          totalCount: holdings.length,
          isSnapshotFallback: true,
        };
        continue;
      }
    }
    byPeriod[p.key] = agg;
  }

  return {
    holdings,
    byPeriod,
    byBucket: {
      mutual_fund: {
        label: 'Mutual Funds',
        count: mfRows.length,
        currentValue: mfRows.reduce((s, h) => s + h.currentValue, 0),
        periods: mfPeriods,
      },
      stock_etf: {
        label: 'Indian Stocks & ETFs',
        count: stockRows.length,
        currentValue: stockRows.reduce((s, h) => s + h.currentValue, 0),
        periods: stockPeriods,
      },
      crypto: {
        label: 'Crypto (Top 100)',
        count: cryptoRows.length,
        currentValue: cryptoRows.reduce((s, h) => s + h.currentValue, 0),
        periods: cryptoPeriods,
      },
    },
    totalCurrentValue,
    totalHoldingsCount: holdings.length,
    lastFetchedAt: cache?.fetchedAt ?? null,
  };
}

export function formatSignedPct(pct: number | null): string {
  if (pct === null || !Number.isFinite(pct)) return '—';
  const sign = pct > 0 ? '+' : '';
  return `${sign}${pct.toFixed(2)}%`;
}
