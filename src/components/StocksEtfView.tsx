import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDownRight,
  ArrowUpRight,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
} from 'lucide-react';
import type {
  SmartMoneyDatabase,
  StockBrokerPlatform,
  StockHolding,
} from '../types/finance';
import { createId, formatINR, formatINRCompact } from '../utils/formatters';
import { DonutChart } from './Charts';

interface StocksEtfViewProps {
  db: SmartMoneyDatabase;
  masked: boolean;
  authToken: string;
  onUpdateStockHoldings: (updated: StockHolding[]) => void;
}

interface StockSearchCandidate {
  symbol: string;
  name: string;
  exchange: 'NSE' | 'BSE';
  instrumentType: 'Stock' | 'ETF';
  sector: string;
}

interface LiveQuotePayload {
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

const BROKER_PLATFORMS: StockBrokerPlatform[] = [
  'Zerodha Kite',
  'Groww',
  'AngelOne',
  'INDmoney',
  'Upstox',
  'Dhan',
  'ICICI Direct',
  'Other',
];

const POPULAR_INDIAN_TICKERS: {
  symbol: string;
  name: string;
  instrumentType: 'Stock' | 'ETF';
  sector: string;
}[] = [
  { symbol: 'NIFTYBEES.NS', name: 'Nippon India ETF Nifty 50 BeES', instrumentType: 'ETF', sector: 'Index ETF' },
  { symbol: 'GOLDBEES.NS', name: 'Nippon India ETF Gold BeES', instrumentType: 'ETF', sector: 'Commodity ETF' },
  { symbol: 'BANKBEES.NS', name: 'Nippon India ETF Bank BeES', instrumentType: 'ETF', sector: 'Banking ETF' },
  { symbol: 'JUNIORBEES.NS', name: 'Nippon India ETF Nifty Next 50', instrumentType: 'ETF', sector: 'Index ETF' },
  { symbol: 'RELIANCE.NS', name: 'Reliance Industries Ltd', instrumentType: 'Stock', sector: 'Energy & Retail' },
  { symbol: 'TCS.NS', name: 'Tata Consultancy Services', instrumentType: 'Stock', sector: 'IT Services' },
  { symbol: 'HDFCBANK.NS', name: 'HDFC Bank Ltd', instrumentType: 'Stock', sector: 'Banking' },
  { symbol: 'INFY.NS', name: 'Infosys Ltd', instrumentType: 'Stock', sector: 'IT Services' },
];

const CHART_PALETTE = ['#059669', '#0284c7', '#4f46e5', '#d97706', '#db2777', '#64748b'];

function normalizeSymbolWithExchange(rawSymbol: string, exchange: 'NSE' | 'BSE'): string {
  const cleaned = rawSymbol.trim().toUpperCase().replace(/\.(NS|BO)$/i, '');
  if (!cleaned) return '';
  return `${cleaned}.${exchange === 'BSE' ? 'BO' : 'NS'}`;
}

function formatTimeHHMM(iso?: string | null): string {
  if (!iso) return 'Not synced';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return 'Not synced';
  return dt.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
}

export function StocksEtfView({
  db,
  masked,
  authToken,
  onUpdateStockHoldings,
}: StocksEtfViewProps) {
  const holdings = useMemo(() => db.stockHoldings || [], [db.stockHoldings]);

  // Filtering & Auto-update state
  const [typeFilter, setTypeFilter] = useState<'all' | 'Stock' | 'ETF'>('all');
  const [filterText, setFilterText] = useState('');
  const [autoRefreshEnabled, setAutoRefreshEnabled] = useState(true);
  const [refreshingPrices, setRefreshingPrices] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [quoteNotice, setQuoteNotice] = useState('');
  const [quoteError, setQuoteError] = useState('');
  const mountedRefreshDoneRef = useRef(false);

  // Add Holding Form state
  const [showAddForm, setShowAddForm] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchResults, setSearchResults] = useState<StockSearchCandidate[]>([]);
  const [formSymbol, setFormSymbol] = useState('');
  const [formExchange, setFormExchange] = useState<'NSE' | 'BSE'>('NSE');
  const [formType, setFormType] = useState<'Stock' | 'ETF'>('Stock');
  const [formName, setFormName] = useState('');
  const [formSector, setFormSector] = useState('');
  const [formPlatform, setFormPlatform] = useState<StockBrokerPlatform>('Zerodha Kite');
  const [formQty, setFormQty] = useState('');
  const [formAvgBuy, setFormAvgBuy] = useState('');
  const [formCurrentPrice, setFormCurrentPrice] = useState('');
  const [formPrevClose, setFormPrevClose] = useState<number | null>(null);
  const [formDayChangePct, setFormDayChangePct] = useState<number | null>(null);
  const [fetchingSingleQuote, setFetchingSingleQuote] = useState(false);

  // Inline Edit state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editQty, setEditQty] = useState('');
  const [editAvgBuy, setEditAvgBuy] = useState('');
  const [editPlatform, setEditPlatform] = useState<StockBrokerPlatform>('Zerodha Kite');
  const [editSector, setEditSector] = useState('');

  const holdingsRef = useRef(holdings);
  useEffect(() => {
    holdingsRef.current = holdings;
  }, [holdings]);

  const onUpdateStockHoldingsRef = useRef(onUpdateStockHoldings);
  useEffect(() => {
    onUpdateStockHoldingsRef.current = onUpdateStockHoldings;
  }, [onUpdateStockHoldings]);

  const fetchBatchQuotes = useCallback(
    async (symbols: string[]): Promise<Record<string, LiveQuotePayload>> => {
      if (!authToken || symbols.length === 0) return {};
      const res = await fetch('/api/stocks/quote/batch', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ symbols }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Unable to fetch live stock quotes.');
      }
      return (data.quotes || {}) as Record<string, LiveQuotePayload>;
    },
    [authToken]
  );

  const handleRefreshAllPrices = useCallback(
    async (silent = false) => {
      const currentList = holdingsRef.current;
      if (!authToken || currentList.length === 0) return;

      setRefreshingPrices(true);
      if (!silent) {
        setQuoteNotice('');
        setQuoteError('');
      }

      try {
        const symbols = Array.from(new Set(currentList.map((h) => h.symbol.toUpperCase())));
        const quotes = await fetchBatchQuotes(symbols);
        const nowIso = new Date().toISOString();
        let updatedCount = 0;

        const nextHoldings = currentList.map((item) => {
          const q = quotes[item.symbol.toUpperCase()];
          if (!q || !Number.isFinite(q.price) || q.price <= 0) return item;
          updatedCount += 1;
          return {
            ...item,
            currentPrice: q.price,
            previousClose: q.previousClose,
            dayChangePct: q.dayChangePct,
            priceSource: 'market_api' as const,
            lastPriceAt: nowIso,
            updatedAt: nowIso,
          };
        });

        if (updatedCount > 0) {
          onUpdateStockHoldingsRef.current(nextHoldings);
          setLastSyncedAt(nowIso);
        }

        if (!silent) {
          setQuoteNotice(
            updatedCount > 0
              ? `Updated live NSE/BSE prices for ${updatedCount} of ${currentList.length} holding(s).`
              : 'No live quotes returned right now. Check ticker symbols (e.g. RELIANCE.NS).'
          );
        }
      } catch (err) {
        if (!silent) {
          setQuoteError(
            err instanceof Error ? err.message : 'Network error updating live stock prices.'
          );
        }
      } finally {
        setRefreshingPrices(false);
      }
    },
    [authToken, fetchBatchQuotes]
  );

  // Initial silent quote sync when opening Stocks & ETFs tab
  useEffect(() => {
    if (mountedRefreshDoneRef.current || !authToken || holdings.length === 0) return;
    mountedRefreshDoneRef.current = true;
    const staleThresholdMs = 60 * 1000;
    const nowMs = Date.now();
    const hasStale = holdings.some((h) => {
      if (!h.lastPriceAt) return true;
      const t = new Date(h.lastPriceAt).getTime();
      return Number.isNaN(t) || nowMs - t > staleThresholdMs;
    });
    if (hasStale) {
      handleRefreshAllPrices(true);
    } else {
      const latest = holdings
        .map((h) => h.lastPriceAt)
        .filter(Boolean)
        .sort()
        .pop();
      if (latest) setLastSyncedAt(latest);
    }
  }, [authToken, holdings, handleRefreshAllPrices]);

  // Automatic 60-second market price polling when toggled on
  useEffect(() => {
    if (!autoRefreshEnabled || !authToken || holdings.length === 0) return;
    const timer = window.setInterval(() => {
      handleRefreshAllPrices(true);
    }, 60 * 1000);
    return () => window.clearInterval(timer);
  }, [autoRefreshEnabled, authToken, holdings.length, handleRefreshAllPrices]);

  const handleSearchTickers = async () => {
    const clean = searchQuery.trim();
    if (clean.length < 2 || !authToken) return;
    setSearching(true);
    setQuoteError('');
    try {
      const res = await fetch(`/api/stocks/search?q=${encodeURIComponent(clean)}`, {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      const data = await res.json();
      if (!res.ok) {
        setQuoteError(data.error || 'Failed to search NSE/BSE tickers.');
        return;
      }
      setSearchResults(Array.isArray(data.results) ? data.results : []);
    } catch {
      setQuoteError('Unable to reach Indian equity market search service.');
    } finally {
      setSearching(false);
    }
  };

  const applySymbolAndFetchPrice = async (candidate: {
    symbol: string;
    name: string;
    exchange?: 'NSE' | 'BSE';
    instrumentType?: 'Stock' | 'ETF';
    sector?: string;
  }) => {
    const sym = candidate.symbol.toUpperCase();
    const exch: 'NSE' | 'BSE' = candidate.exchange || (sym.endsWith('.BO') ? 'BSE' : 'NSE');
    const baseTicker = sym.replace(/\.(NS|BO)$/i, '');
    setFormSymbol(baseTicker);
    setFormExchange(exch);
    setFormName(candidate.name);
    setFormType(candidate.instrumentType || 'Stock');
    setFormSector(candidate.sector || (candidate.instrumentType === 'ETF' ? 'Index ETF' : 'Equities'));
    setSearchResults([]);
    setShowAddForm(true);

    if (!authToken) return;
    setFetchingSingleQuote(true);
    setQuoteError('');
    try {
      const quotes = await fetchBatchQuotes([sym]);
      const q = quotes[sym];
      if (q) {
        setFormCurrentPrice(String(q.price));
        setFormPrevClose(q.previousClose);
        setFormDayChangePct(q.dayChangePct);
        if (!formAvgBuy) setFormAvgBuy(String(q.price));
      }
    } catch {
      // Allow manual fallback if market endpoint is temporarily unavailable
    } finally {
      setFetchingSingleQuote(false);
    }
  };

  const handleFetchSingleFormQuote = async () => {
    const fullSym = normalizeSymbolWithExchange(formSymbol, formExchange);
    if (!fullSym || !authToken) return;
    setFetchingSingleQuote(true);
    setQuoteError('');
    try {
      const quotes = await fetchBatchQuotes([fullSym]);
      const q = quotes[fullSym];
      if (!q) {
        setQuoteError(`No live quote found for ${fullSym}. Verify the NSE/BSE ticker symbol.`);
        return;
      }
      setFormCurrentPrice(String(q.price));
      setFormPrevClose(q.previousClose);
      setFormDayChangePct(q.dayChangePct);
      if (!formName.trim()) setFormName(q.name);
      if (q.instrumentType) setFormType(q.instrumentType);
    } catch (err) {
      setQuoteError(err instanceof Error ? err.message : 'Unable to fetch quote.');
    } finally {
      setFetchingSingleQuote(false);
    }
  };

  const handleAddHoldingSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const fullSymbol = normalizeSymbolWithExchange(formSymbol, formExchange);
    const qty = Number(formQty);
    const avgBuy = Number(formAvgBuy);
    const livePrice = Number(formCurrentPrice) || avgBuy;

    if (!fullSymbol || !Number.isFinite(qty) || qty <= 0 || !Number.isFinite(avgBuy) || avgBuy <= 0) {
      setQuoteError('Enter a valid ticker symbol, positive quantity, and average buy price.');
      return;
    }

    const now = new Date().toISOString();
    const userId = db.users[0]?.id || 'usr_local_owner';

    // If same symbol + platform already exists, average the buy price cleanly
    const existing = holdings.find(
      (h) => h.symbol.toUpperCase() === fullSymbol && h.platform === formPlatform
    );

    if (existing) {
      const combinedQty = existing.quantity + qty;
      const weightedAvg = Number(
        ((existing.quantity * existing.avgBuyPrice + qty * avgBuy) / combinedQty).toFixed(2)
      );
      const updated = holdings.map((h) =>
        h.id === existing.id
          ? {
              ...h,
              quantity: combinedQty,
              avgBuyPrice: weightedAvg,
              currentPrice: livePrice,
              previousClose: formPrevClose ?? h.previousClose ?? null,
              dayChangePct: formDayChangePct ?? h.dayChangePct ?? null,
              priceSource: (formPrevClose ? 'market_api' : 'manual') as 'market_api' | 'manual',
              lastPriceAt: now,
              updatedAt: now,
            }
          : h
      );
      onUpdateStockHoldings(updated);
      setQuoteNotice(`Merged ${qty} shares into ${fullSymbol} (weighted avg ₹${weightedAvg}).`);
    } else {
      const created: StockHolding = {
        id: createId('stk'),
        userId,
        symbol: fullSymbol,
        exchange: formExchange,
        instrumentType: formType,
        name: formName.trim() || fullSymbol,
        sector: formSector.trim() || (formType === 'ETF' ? 'Index ETF' : 'Equities'),
        platform: formPlatform,
        quantity: qty,
        avgBuyPrice: avgBuy,
        currentPrice: livePrice,
        previousClose: formPrevClose,
        dayChangePct: formDayChangePct,
        priceSource: formPrevClose ? 'market_api' : 'manual',
        lastPriceAt: now,
        createdAt: now,
        updatedAt: now,
      };
      onUpdateStockHoldings([created, ...holdings]);
      setQuoteNotice(`Added ${fullSymbol} (${qty} units) to your portfolio.`);
    }

    setFormSymbol('');
    setFormName('');
    setFormSector('');
    setFormQty('');
    setFormAvgBuy('');
    setFormCurrentPrice('');
    setFormPrevClose(null);
    setFormDayChangePct(null);
    setShowAddForm(false);
    setQuoteError('');
  };

  const handleSaveInlineEdit = async (holding: StockHolding) => {
    const qty = Number(editQty);
    const avg = Number(editAvgBuy);
    if (!Number.isFinite(qty) || qty <= 0 || !Number.isFinite(avg) || avg <= 0) return;

    const now = new Date().toISOString();
    let nextPrice = holding.currentPrice;
    let nextPrev = holding.previousClose ?? null;
    let nextDayPct = holding.dayChangePct ?? null;
    let nextSource = holding.priceSource;

    if (authToken) {
      try {
        const quotes = await fetchBatchQuotes([holding.symbol]);
        const q = quotes[holding.symbol.toUpperCase()];
        if (q) {
          nextPrice = q.price;
          nextPrev = q.previousClose;
          nextDayPct = q.dayChangePct;
          nextSource = 'market_api';
        }
      } catch {
        // Keep existing price
      }
    }

    const nextList = holdings.map((item) =>
      item.id === holding.id
        ? {
            ...item,
            quantity: qty,
            avgBuyPrice: avg,
            platform: editPlatform,
            sector: editSector.trim() || item.sector,
            currentPrice: nextPrice,
            previousClose: nextPrev,
            dayChangePct: nextDayPct,
            priceSource: nextSource,
            lastPriceAt: now,
            updatedAt: now,
          }
        : item
    );
    onUpdateStockHoldings(nextList);
    setEditingId(null);
  };

  const handleDeleteHolding = (id: string) => {
    onUpdateStockHoldings(holdings.filter((h) => h.id !== id));
  };

  const filteredHoldings = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    return holdings.filter((h) => {
      if (typeFilter !== 'all' && h.instrumentType !== typeFilter) return false;
      if (!q) return true;
      return (
        h.symbol.toLowerCase().includes(q) ||
        h.name.toLowerCase().includes(q) ||
        h.platform.toLowerCase().includes(q) ||
        h.sector.toLowerCase().includes(q)
      );
    });
  }, [holdings, typeFilter, filterText]);

  const stats = useMemo(() => {
    let invested = 0;
    let current = 0;
    let dayChange = 0;
    let prevValue = 0;
    let stockCount = 0;
    let etfCount = 0;

    for (const h of holdings) {
      const inv = h.quantity * h.avgBuyPrice;
      const val = h.quantity * h.currentPrice;
      invested += inv;
      current += val;
      if (h.previousClose && h.previousClose > 0) {
        dayChange += (h.currentPrice - h.previousClose) * h.quantity;
        prevValue += h.previousClose * h.quantity;
      }
      if (h.instrumentType === 'ETF') etfCount += 1;
      else stockCount += 1;
    }

    const totalPnl = current - invested;
    const totalPnlPct = invested > 0 ? Number(((totalPnl / invested) * 100).toFixed(2)) : 0;
    const dayChangePct = prevValue > 0 ? Number(((dayChange / prevValue) * 100).toFixed(2)) : 0;

    return {
      invested,
      current,
      totalPnl,
      totalPnlPct,
      dayChange,
      dayChangePct,
      stockCount,
      etfCount,
    };
  }, [holdings]);

  const typeSlices = useMemo(() => {
    const stockVal = holdings
      .filter((h) => h.instrumentType === 'Stock')
      .reduce((s, h) => s + h.quantity * h.currentPrice, 0);
    const etfVal = holdings
      .filter((h) => h.instrumentType === 'ETF')
      .reduce((s, h) => s + h.quantity * h.currentPrice, 0);
    const out = [];
    if (stockVal > 0) out.push({ label: 'Direct Stocks', value: stockVal, color: '#059669' });
    if (etfVal > 0) out.push({ label: 'Indian ETFs', value: etfVal, color: '#0284c7' });
    return out;
  }, [holdings]);

  const brokerSlices = useMemo(() => {
    const map = new Map<string, number>();
    holdings.forEach((h) => {
      map.set(h.platform, (map.get(h.platform) || 0) + h.quantity * h.currentPrice);
    });
    return Array.from(map.entries()).map(([label, value], idx) => ({
      label,
      value,
      color: CHART_PALETTE[idx % CHART_PALETTE.length],
    }));
  }, [holdings]);

  return (
    <div className="space-y-6">
      {/* Header & Live Auto-Refresh Controls */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Indian Stocks &amp; ETFs (NSE / BSE)
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {stats.stockCount} Stock(s) · {stats.etfCount} ETF(s) · Last market sync:{' '}
              {formatTimeHHMM(lastSyncedAt)}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              aria-pressed={autoRefreshEnabled}
              onClick={() => setAutoRefreshEnabled((v) => !v)}
              className={`px-3 py-2 rounded-xl text-xs font-medium border transition-colors whitespace-nowrap shrink-0 ${
                autoRefreshEnabled
                  ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                  : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400'
              }`}
            >
              Auto-Update (60s): {autoRefreshEnabled ? 'On' : 'Off'}
            </button>

            <button
              type="button"
              disabled={refreshingPrices || holdings.length === 0}
              onClick={() => handleRefreshAllPrices(false)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-medium disabled:opacity-40 whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshingPrices ? 'animate-spin' : ''}`} />
              {refreshingPrices ? 'Updating...' : 'Refresh Live Prices'}
            </button>

            <button
              type="button"
              onClick={() => setShowAddForm((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Stock / ETF
            </button>
          </div>
        </div>

        {/* Equities & ETFs KPI Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-4 border-t border-slate-100 dark:border-slate-800">
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">Equities Invested</div>
            <div className="mt-1 text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
              {formatINR(stats.invested, false, masked)}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">Live Market Value</div>
            <div className="mt-1 text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
              {formatINR(stats.current, false, masked)}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">Today&apos;s Change</div>
            <div
              className={`mt-1 text-lg font-bold font-mono tabular-nums flex items-center gap-1 ${
                stats.dayChange >= 0
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : 'text-rose-600 dark:text-rose-400'
              }`}
            >
              {stats.dayChange >= 0 ? (
                <ArrowUpRight className="w-4 h-4 shrink-0" />
              ) : (
                <ArrowDownRight className="w-4 h-4 shrink-0" />
              )}
              {stats.dayChange >= 0 ? '+' : ''}
              {formatINR(stats.dayChange, false, masked)}
              <span className="text-xs font-medium">({stats.dayChangePct}%)</span>
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">Unrealized P&amp;L</div>
            <div
              className={`mt-1 text-lg font-bold font-mono tabular-nums ${
                stats.totalPnl >= 0
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : 'text-rose-600 dark:text-rose-400'
              }`}
            >
              {stats.totalPnl >= 0 ? '+' : ''}
              {formatINR(stats.totalPnl, false, masked)}{' '}
              <span className="text-xs font-medium">({stats.totalPnlPct}%)</span>
            </div>
          </div>
        </div>

        {quoteNotice && (
          <div className="text-xs text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 rounded-xl px-3.5 py-2.5">
            {quoteNotice}
          </div>
        )}
        {quoteError && (
          <div className="text-xs text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 rounded-xl px-3.5 py-2.5">
            {quoteError}
          </div>
        )}

        {/* Add Stock / ETF Form */}
        {showAddForm && (
          <form
            onSubmit={handleAddHoldingSubmit}
            className="p-4 sm:p-5 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 space-y-4 text-xs"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="font-semibold text-slate-900 dark:text-slate-100">
                Add NSE / BSE Stock or Indian ETF
              </div>
              <span className="text-[11px] text-slate-500">
                Search live ticker or pick a popular ETF/Stock below
              </span>
            </div>

            {/* Search Bar */}
            <div className="space-y-2">
              <div className="flex gap-2">
                <input
                  type="text"
                  placeholder="Search NSE/BSE Stock or ETF (e.g., Reliance, NiftyBees, GoldBees, HDFC)..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleSearchTickers();
                    }
                  }}
                  className="flex-1 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                />
                <button
                  type="button"
                  disabled={searching || searchQuery.trim().length < 2}
                  onClick={handleSearchTickers}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-medium disabled:opacity-40 whitespace-nowrap shrink-0"
                >
                  <Search className="w-3.5 h-3.5" />
                  {searching ? 'Searching...' : 'Search Market'}
                </button>
              </div>

              {searchResults.length > 0 && (
                <div className="max-h-48 overflow-y-auto rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 divide-y divide-slate-100 dark:divide-slate-800">
                  {searchResults.map((opt) => (
                    <button
                      key={opt.symbol}
                      type="button"
                      onClick={() => applySymbolAndFetchPrice(opt)}
                      className="w-full text-left px-3 py-2 hover:bg-emerald-50 dark:hover:bg-emerald-950/30 flex items-center justify-between gap-2"
                    >
                      <span className="font-medium text-slate-800 dark:text-slate-200 truncate">
                        {opt.name}
                      </span>
                      <span className="font-mono text-[11px] text-slate-500 shrink-0">
                        {opt.symbol} · {opt.instrumentType}
                      </span>
                    </button>
                  ))}
                </div>
              )}

              {/* Quick Pick Buttons for Popular Indian ETFs & Stocks */}
              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                <span className="text-[11px] text-slate-500 mr-1">Quick pick:</span>
                {POPULAR_INDIAN_TICKERS.map((preset) => (
                  <button
                    key={preset.symbol}
                    type="button"
                    onClick={() => applySymbolAndFetchPrice(preset)}
                    className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-emerald-500 text-[11px] font-mono text-slate-700 dark:text-slate-300 transition-colors"
                  >
                    {preset.symbol.replace('.NS', '')}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label className="text-[11px] text-slate-500 block mb-1">Ticker Symbol</label>
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    required
                    placeholder="e.g. RELIANCE"
                    value={formSymbol}
                    onChange={(e) => setFormSymbol(e.target.value.toUpperCase())}
                    className="flex-1 min-w-0 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono uppercase"
                  />
                  <select
                    value={formExchange}
                    onChange={(e) => setFormExchange(e.target.value as 'NSE' | 'BSE')}
                    className="px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono"
                  >
                    <option value="NSE">.NS (NSE)</option>
                    <option value="BSE">.BO (BSE)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="text-[11px] text-slate-500 block mb-1">Company / ETF Name</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Reliance Industries"
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                />
              </div>

              <div>
                <label className="text-[11px] text-slate-500 block mb-1">Instrument Type</label>
                <select
                  value={formType}
                  onChange={(e) => setFormType(e.target.value as 'Stock' | 'ETF')}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                >
                  <option value="Stock">Stock (Equity)</option>
                  <option value="ETF">ETF (Exchange Traded Fund)</option>
                </select>
              </div>

              <div>
                <label className="text-[11px] text-slate-500 block mb-1">Broker Platform</label>
                <select
                  value={formPlatform}
                  onChange={(e) => setFormPlatform(e.target.value as StockBrokerPlatform)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                >
                  {BROKER_PLATFORMS.map((b) => (
                    <option key={b} value={b}>
                      {b}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-[11px] text-slate-500 block mb-1">Quantity (Shares / Units)</label>
                <input
                  type="number"
                  step="0.001"
                  min="0.001"
                  required
                  placeholder="e.g. 25"
                  value={formQty}
                  onChange={(e) => setFormQty(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono"
                />
              </div>

              <div>
                <label className="text-[11px] text-slate-500 block mb-1">Avg Buy Price (₹)</label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  placeholder="e.g. 2450"
                  value={formAvgBuy}
                  onChange={(e) => setFormAvgBuy(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono"
                />
              </div>

              <div>
                <label className="text-[11px] text-slate-500 block mb-1">Live Market Price (₹)</label>
                <div className="flex gap-1.5">
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    placeholder="Auto-fetched"
                    value={formCurrentPrice}
                    onChange={(e) => setFormCurrentPrice(e.target.value)}
                    className="flex-1 min-w-0 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono"
                  />
                  <button
                    type="button"
                    disabled={!formSymbol.trim() || fetchingSingleQuote}
                    onClick={handleFetchSingleFormQuote}
                    className="px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-medium whitespace-nowrap shrink-0 disabled:opacity-40"
                  >
                    {fetchingSingleQuote ? '...' : 'Fetch'}
                  </button>
                </div>
              </div>

              <div>
                <label className="text-[11px] text-slate-500 block mb-1">Sector / Index</label>
                <input
                  type="text"
                  placeholder="e.g. IT, Banking, Nifty 50 ETF"
                  value={formSector}
                  onChange={(e) => setFormSector(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                {Number(formQty) > 0 && Number(formAvgBuy) > 0 ? (
                  <>
                    Invested: {formatINR(Number(formQty) * Number(formAvgBuy), false, masked)} · Live Value:{' '}
                    {formatINR(
                      Number(formQty) * (Number(formCurrentPrice) || Number(formAvgBuy)),
                      false,
                      masked
                    )}
                  </>
                ) : (
                  'Enter quantity & average buy price to preview invested and current value.'
                )}
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setShowAddForm(false)}
                  className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold"
                >
                  Save Holding
                </button>
              </div>
            </div>
          </form>
        )}
      </section>

      {/* Allocation Charts */}
      {holdings.length > 0 && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5">
            <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-3">
              Stocks vs ETFs Mix
            </h4>
            <DonutChart
              slices={typeSlices}
              centerLabel="Equities"
              centerValue={formatINRCompact(stats.current, masked)}
              masked={masked}
            />
          </section>

          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5">
            <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-3">
              Broker Platform Breakdown
            </h4>
            <DonutChart
              slices={brokerSlices}
              centerLabel="Brokers"
              centerValue={`${brokerSlices.length}`}
              masked={masked}
            />
          </section>
        </div>
      )}

      {/* Holdings Table */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg self-start">
            {(['all', 'Stock', 'ETF'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setTypeFilter(tab)}
                className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  typeFilter === tab
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {tab === 'all'
                  ? `All (${holdings.length})`
                  : tab === 'Stock'
                    ? `Stocks (${stats.stockCount})`
                    : `ETFs (${stats.etfCount})`}
              </button>
            ))}
          </div>

          <input
            type="text"
            placeholder="Filter by symbol, name, sector, or broker..."
            value={filterText}
            onChange={(e) => setFilterText(e.target.value)}
            className="w-full sm:w-64 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
          />
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                <th className="py-2.5 pr-4 font-medium">Stock / ETF</th>
                <th className="py-2.5 px-3 font-medium text-right">Qty &amp; Avg Buy</th>
                <th className="py-2.5 px-3 font-medium text-right">Live Price &amp; Day</th>
                <th className="py-2.5 px-3 font-medium text-right">Invested</th>
                <th className="py-2.5 px-3 font-medium text-right">Current Value</th>
                <th className="py-2.5 px-3 font-medium text-right">Total P&amp;L</th>
                <th className="py-2.5 pl-3 font-medium text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredHoldings.length === 0 && (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-slate-500 dark:text-slate-400">
                    {holdings.length === 0 ? (
                      <div className="space-y-3">
                        <p>
                          No Indian stocks or ETFs added yet. Track NSE (.NS) and BSE (.BO) shares with automatic live price updates.
                        </p>
                        <button
                          type="button"
                          onClick={() => setShowAddForm(true)}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          Add First Stock / ETF
                        </button>
                      </div>
                    ) : (
                      'No holdings match your current filter.'
                    )}
                  </td>
                </tr>
              )}

              {filteredHoldings.map((h) => {
                const invested = h.quantity * h.avgBuyPrice;
                const current = h.quantity * h.currentPrice;
                const pnl = current - invested;
                const pnlPct = invested > 0 ? Number(((pnl / invested) * 100).toFixed(2)) : 0;
                const dayDeltaPerUnit =
                  h.previousClose && h.previousClose > 0 ? h.currentPrice - h.previousClose : 0;
                const dayPct = h.dayChangePct ?? 0;
                const isEditing = editingId === h.id;

                return (
                  <tr key={h.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30 align-top">
                    <td className="py-3 pr-4">
                      <div className="font-semibold text-slate-900 dark:text-slate-100">
                        {h.name}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                        <span className="font-mono font-medium text-slate-700 dark:text-slate-300">
                          {h.symbol}
                        </span>{' '}
                        · {h.exchange} · {h.instrumentType} · {h.platform}
                        {h.sector ? ` · ${h.sector}` : ''}
                      </div>

                      {isEditing && (
                        <div className="mt-2.5 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-2.5">
                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                            <div>
                              <label className="text-[11px] text-slate-500 block mb-1">Qty</label>
                              <input
                                type="number"
                                step="0.001"
                                value={editQty}
                                onChange={(e) => setEditQty(e.target.value)}
                                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono"
                              />
                            </div>
                            <div>
                              <label className="text-[11px] text-slate-500 block mb-1">
                                Avg Buy (₹)
                              </label>
                              <input
                                type="number"
                                step="0.01"
                                value={editAvgBuy}
                                onChange={(e) => setEditAvgBuy(e.target.value)}
                                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono"
                              />
                            </div>
                            <div>
                              <label className="text-[11px] text-slate-500 block mb-1">Broker</label>
                              <select
                                value={editPlatform}
                                onChange={(e) =>
                                  setEditPlatform(e.target.value as StockBrokerPlatform)
                                }
                                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                              >
                                {BROKER_PLATFORMS.map((b) => (
                                  <option key={b} value={b}>
                                    {b}
                                  </option>
                                ))}
                              </select>
                            </div>
                            <div>
                              <label className="text-[11px] text-slate-500 block mb-1">Sector</label>
                              <input
                                type="text"
                                value={editSector}
                                onChange={(e) => setEditSector(e.target.value)}
                                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                              />
                            </div>
                          </div>
                          <div className="flex justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => setEditingId(null)}
                              className="px-2.5 py-1 text-slate-500"
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              onClick={() => handleSaveInlineEdit(h)}
                              className="px-3 py-1 rounded-lg bg-emerald-600 text-white font-semibold"
                            >
                              Save &amp; Price
                            </button>
                          </div>
                        </div>
                      )}
                    </td>

                    <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                      <div>{h.quantity}</div>
                      <div className="text-[11px] text-slate-500">
                        Avg ₹{h.avgBuyPrice.toFixed(2)}
                      </div>
                    </td>

                    <td className="py-3 px-3 text-right font-mono tabular-nums">
                      <div className="font-semibold text-slate-900 dark:text-slate-100">
                        ₹{h.currentPrice.toFixed(2)}
                      </div>
                      <div
                        className={`text-[11px] ${
                          dayPct >= 0
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {h.previousClose ? (
                          <>
                            {dayDeltaPerUnit >= 0 ? '+' : ''}
                            {dayDeltaPerUnit.toFixed(2)} ({dayPct >= 0 ? '+' : ''}
                            {dayPct.toFixed(2)}%)
                          </>
                        ) : (
                          <span className="text-slate-400">
                            {h.priceSource === 'market_api' ? 'Live' : 'Manual'}
                          </span>
                        )}
                      </div>
                    </td>

                    <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                      {formatINR(invested, false, masked)}
                    </td>

                    <td className="py-3 px-3 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                      {formatINR(current, false, masked)}
                    </td>

                    <td className="py-3 px-3 text-right font-mono tabular-nums">
                      <div
                        className={`font-semibold ${
                          pnl >= 0
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {pnl >= 0 ? '+' : ''}
                        {formatINR(pnl, false, masked)}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {pnlPct >= 0 ? '+' : ''}
                        {pnlPct}%
                      </div>
                    </td>

                    <td className="py-3 pl-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingId(isEditing ? null : h.id);
                            setEditQty(String(h.quantity));
                            setEditAvgBuy(String(h.avgBuyPrice));
                            setEditPlatform(h.platform);
                            setEditSector(h.sector);
                          }}
                          className="p-1.5 rounded-lg text-slate-500 hover:text-emerald-600"
                          title="Edit holding"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteHolding(h.id)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600"
                          title="Remove holding"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
