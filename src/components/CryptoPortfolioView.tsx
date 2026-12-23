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
  CryptoExchangePlatform,
  CryptoHolding,
  SmartMoneyDatabase,
} from '../types/finance';
import { createId, formatINR, formatINRCompact } from '../utils/formatters';
import { DonutChart } from './Charts';

interface CryptoPortfolioViewProps {
  db: SmartMoneyDatabase;
  masked: boolean;
  authToken: string;
  onUpdateCryptoHoldings: (updated: CryptoHolding[]) => void;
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

const EXCHANGE_PLATFORMS: CryptoExchangePlatform[] = [
  'CoinDCX',
  'CoinSwitch',
  'WazirX',
  'Binance',
  'Coinbase',
  'ZebPay',
  'Mudrex',
  'Hardware / Self-Custody',
  'Other',
];

const CHART_PALETTE = ['#059669', '#0284c7', '#4f46e5', '#d97706', '#db2777', '#64748b'];

function formatTimeHHMM(iso?: string | null): string {
  if (!iso) return 'Not synced';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return 'Not synced';
  return dt.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
}

function formatCryptoUnitPriceINR(price: number, masked = false): string {
  if (masked) return '₹••••';
  if (!Number.isFinite(price) || price <= 0) return '₹0.00';
  if (price >= 1) {
    return `₹${price.toLocaleString('en-IN', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;
  }
  if (price >= 0.01) {
    return `₹${price.toLocaleString('en-IN', {
      minimumFractionDigits: 4,
      maximumFractionDigits: 4,
    })}`;
  }
  return `₹${price.toLocaleString('en-IN', {
    minimumFractionDigits: 6,
    maximumFractionDigits: 6,
  })}`;
}

function formatMarketCapINR(amount: number): string {
  if (!Number.isFinite(amount) || amount <= 0) return '—';
  const lakhCr = 1e12;
  const cr = 1e7;
  if (amount >= lakhCr) return `₹${(amount / lakhCr).toFixed(2)}L Cr`;
  if (amount >= cr) return `₹${Math.round(amount / cr).toLocaleString('en-IN')} Cr`;
  return `₹${Math.round(amount).toLocaleString('en-IN')}`;
}

function formatCryptoQty(qty: number): string {
  if (!Number.isFinite(qty)) return '0';
  if (qty >= 100) return qty.toLocaleString('en-IN', { maximumFractionDigits: 4 });
  if (qty >= 1) return qty.toLocaleString('en-IN', { maximumFractionDigits: 6 });
  return qty.toLocaleString('en-IN', { maximumFractionDigits: 8 });
}

export function CryptoPortfolioView({
  db,
  masked,
  authToken,
  onUpdateCryptoHoldings,
}: CryptoPortfolioViewProps) {
  const holdings = useMemo(() => db.cryptoHoldings || [], [db.cryptoHoldings]);

  // Top 100 market catalog state
  const [top100Coins, setTop100Coins] = useState<TopCryptoMarketCoin[]>([]);
  const [loadingMarket, setLoadingMarket] = useState(false);
  const [autoRefreshEnabled, setAutoRefreshEnabled] = useState(true);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [innerView, setInnerView] = useState<'holdings' | 'market'>('holdings');

  // Filtering
  const [holdingsFilter, setHoldingsFilter] = useState('');
  const [marketSearch, setMarketSearch] = useState('');

  // Add Holding Form (strictly Top 100 selectable)
  const [showAddForm, setShowAddForm] = useState(false);
  const [coinPickerQuery, setCoinPickerQuery] = useState('');
  const [selectedCoin, setSelectedCoin] = useState<TopCryptoMarketCoin | null>(null);
  const [formPlatform, setFormPlatform] = useState<CryptoExchangePlatform>('CoinDCX');
  const [formQty, setFormQty] = useState('');
  const [formAvgBuy, setFormAvgBuy] = useState('');

  // Inline Edit
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editQty, setEditQty] = useState('');
  const [editAvgBuy, setEditAvgBuy] = useState('');
  const [editPlatform, setEditPlatform] = useState<CryptoExchangePlatform>('CoinDCX');

  const holdingsRef = useRef(holdings);
  useEffect(() => {
    holdingsRef.current = holdings;
  }, [holdings]);

  const onUpdateCryptoHoldingsRef = useRef(onUpdateCryptoHoldings);
  useEffect(() => {
    onUpdateCryptoHoldingsRef.current = onUpdateCryptoHoldings;
  }, [onUpdateCryptoHoldings]);

  const initialFetchDoneRef = useRef(false);

  const syncTop100AndReprice = useCallback(
    async (forceRefresh = false, silent = false) => {
      if (!authToken) return;
      setLoadingMarket(true);
      if (!silent) {
        setNotice('');
        setErrorMsg('');
      }

      try {
        const res = await fetch(`/api/crypto/top100${forceRefresh ? '?refresh=1' : ''}`, {
          headers: { Authorization: `Bearer ${authToken}` },
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || 'Unable to fetch top 100 crypto prices.');
        }

        const coins = Array.isArray(data.coins) ? (data.coins as TopCryptoMarketCoin[]) : [];
        setTop100Coins(coins);
        const syncedAt = typeof data.fetchedAt === 'string' ? data.fetchedAt : new Date().toISOString();
        setLastSyncedAt(syncedAt);

        const byId = new Map<string, TopCryptoMarketCoin>();
        coins.forEach((c) => byId.set(c.coinId, c));

        // Update currently selected coin preview price if add form is open
        setSelectedCoin((prev) => (prev ? byId.get(prev.coinId) || prev : null));

        const currentHoldings = holdingsRef.current;
        if (currentHoldings.length > 0) {
          let updatedCount = 0;
          const nextHoldings = currentHoldings.map((h) => {
            const match = byId.get(h.coinId);
            if (!match) return h;
            updatedCount += 1;
            return {
              ...h,
              symbol: match.symbol,
              name: match.name,
              marketCapRank: match.marketCapRank,
              currentPrice: match.priceInr,
              dayChangePct: match.dayChangePct,
              marketCapInr: match.marketCapInr,
              priceSource: 'market_api' as const,
              lastPriceAt: syncedAt,
              updatedAt: syncedAt,
            };
          });
          if (updatedCount > 0) {
            onUpdateCryptoHoldingsRef.current(nextHoldings);
          }
          if (!silent) {
            setNotice(
              `Synced live INR prices across the Top 100 coins and updated ${updatedCount} portfolio holding(s).`
            );
          }
        } else if (!silent) {
          setNotice(`Loaded live INR market prices for ${coins.length} top cryptocurrencies.`);
        }
      } catch (err) {
        if (!silent) {
          setErrorMsg(
            err instanceof Error ? err.message : 'Network error syncing live crypto prices.'
          );
        }
      } finally {
        setLoadingMarket(false);
      }
    },
    [authToken]
  );

  // Initial sync on tab mount
  useEffect(() => {
    if (initialFetchDoneRef.current || !authToken) return;
    initialFetchDoneRef.current = true;
    syncTop100AndReprice(false, true);
  }, [authToken, syncTop100AndReprice]);

  // Auto-update polling every 60 seconds when enabled
  useEffect(() => {
    if (!autoRefreshEnabled || !authToken) return;
    const timer = window.setInterval(() => {
      syncTop100AndReprice(false, true);
    }, 60 * 1000);
    return () => window.clearInterval(timer);
  }, [autoRefreshEnabled, authToken, syncTop100AndReprice]);

  const pickerMatches = useMemo(() => {
    const q = coinPickerQuery.trim().toLowerCase();
    const list = q
      ? top100Coins.filter(
          (c) =>
            c.name.toLowerCase().includes(q) ||
            c.symbol.toLowerCase().includes(q) ||
            c.coinId.toLowerCase().includes(q) ||
            String(c.marketCapRank) === q
        )
      : top100Coins.slice(0, 12);
    return list.slice(0, 16);
  }, [top100Coins, coinPickerQuery]);

  const filteredMarketCoins = useMemo(() => {
    const q = marketSearch.trim().toLowerCase();
    if (!q) return top100Coins;
    return top100Coins.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.symbol.toLowerCase().includes(q) ||
        String(c.marketCapRank) === q
    );
  }, [top100Coins, marketSearch]);

  const filteredHoldings = useMemo(() => {
    const q = holdingsFilter.trim().toLowerCase();
    if (!q) return holdings;
    return holdings.filter(
      (h) =>
        h.symbol.toLowerCase().includes(q) ||
        h.name.toLowerCase().includes(q) ||
        h.platform.toLowerCase().includes(q)
    );
  }, [holdings, holdingsFilter]);

  const stats = useMemo(() => {
    let invested = 0;
    let current = 0;
    let dayChangeInr = 0;
    let prevValue = 0;

    for (const h of holdings) {
      const inv = h.quantity * h.avgBuyPrice;
      const val = h.quantity * h.currentPrice;
      invested += inv;
      current += val;

      const pct = h.dayChangePct ?? 0;
      if (pct !== 0 && Number.isFinite(pct)) {
        const denom = 1 + pct / 100;
        if (denom > 0) {
          const estimatedPrevVal = val / denom;
          dayChangeInr += val - estimatedPrevVal;
          prevValue += estimatedPrevVal;
        }
      } else {
        prevValue += val;
      }
    }

    const totalPnl = current - invested;
    const totalPnlPct = invested > 0 ? Number(((totalPnl / invested) * 100).toFixed(2)) : 0;
    const dayChangePct = prevValue > 0 ? Number(((dayChangeInr / prevValue) * 100).toFixed(2)) : 0;

    return { invested, current, totalPnl, totalPnlPct, dayChangeInr, dayChangePct };
  }, [holdings]);

  const coinSlices = useMemo(() => {
    const map = new Map<string, number>();
    holdings.forEach((h) => {
      map.set(h.symbol, (map.get(h.symbol) || 0) + h.quantity * h.currentPrice);
    });
    return Array.from(map.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([label, value], i) => ({
        label,
        value,
        color: CHART_PALETTE[i % CHART_PALETTE.length],
      }));
  }, [holdings]);

  const platformSlices = useMemo(() => {
    const map = new Map<string, number>();
    holdings.forEach((h) => {
      map.set(h.platform, (map.get(h.platform) || 0) + h.quantity * h.currentPrice);
    });
    return Array.from(map.entries()).map(([label, value], i) => ({
      label,
      value,
      color: CHART_PALETTE[i % CHART_PALETTE.length],
    }));
  }, [holdings]);

  const handleChooseCoin = (coin: TopCryptoMarketCoin) => {
    setSelectedCoin(coin);
    setCoinPickerQuery('');
    setFormAvgBuy(String(coin.priceInr));
    setShowAddForm(true);
    setInnerView('holdings');
    setErrorMsg('');
  };

  const handleAddSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCoin) {
      setErrorMsg('Please select a cryptocurrency from the Top 100 list.');
      return;
    }

    const qty = Number(formQty);
    const avgBuy = Number(formAvgBuy);
    if (!Number.isFinite(qty) || qty <= 0 || !Number.isFinite(avgBuy) || avgBuy <= 0) {
      setErrorMsg('Enter a valid positive quantity and average buy price in INR.');
      return;
    }

    const now = new Date().toISOString();
    const userId = db.users[0]?.id || 'usr_local_owner';

    const existing = holdings.find(
      (h) => h.coinId === selectedCoin.coinId && h.platform === formPlatform
    );

    if (existing) {
      const combinedQty = existing.quantity + qty;
      const weightedAvg =
        (existing.quantity * existing.avgBuyPrice + qty * avgBuy) / combinedQty;
      const updated = holdings.map((h) =>
        h.id === existing.id
          ? {
              ...h,
              quantity: combinedQty,
              avgBuyPrice: Number(weightedAvg.toFixed(weightedAvg >= 1 ? 2 : 6)),
              currentPrice: selectedCoin.priceInr,
              marketCapRank: selectedCoin.marketCapRank,
              dayChangePct: selectedCoin.dayChangePct,
              marketCapInr: selectedCoin.marketCapInr,
              priceSource: 'market_api' as const,
              lastPriceAt: now,
              updatedAt: now,
            }
          : h
      );
      onUpdateCryptoHoldings(updated);
      setNotice(
        `Added ${formatCryptoQty(qty)} ${selectedCoin.symbol} into your existing ${formPlatform} holding.`
      );
    } else {
      const created: CryptoHolding = {
        id: createId('cry'),
        userId,
        coinId: selectedCoin.coinId,
        symbol: selectedCoin.symbol,
        name: selectedCoin.name,
        marketCapRank: selectedCoin.marketCapRank,
        platform: formPlatform,
        quantity: qty,
        avgBuyPrice: avgBuy,
        currentPrice: selectedCoin.priceInr,
        dayChangePct: selectedCoin.dayChangePct,
        marketCapInr: selectedCoin.marketCapInr,
        priceSource: 'market_api',
        lastPriceAt: now,
        createdAt: now,
        updatedAt: now,
      };
      onUpdateCryptoHoldings([created, ...holdings]);
      setNotice(`Added ${selectedCoin.name} (${selectedCoin.symbol}) to your crypto portfolio.`);
    }

    setSelectedCoin(null);
    setFormQty('');
    setFormAvgBuy('');
    setShowAddForm(false);
    setErrorMsg('');
  };

  const handleSaveInlineEdit = (holding: CryptoHolding) => {
    const qty = Number(editQty);
    const avg = Number(editAvgBuy);
    if (!Number.isFinite(qty) || qty <= 0 || !Number.isFinite(avg) || avg <= 0) return;

    const now = new Date().toISOString();
    const updated = holdings.map((h) =>
      h.id === holding.id
        ? {
            ...h,
            quantity: qty,
            avgBuyPrice: avg,
            platform: editPlatform,
            updatedAt: now,
          }
        : h
    );
    onUpdateCryptoHoldings(updated);
    setEditingId(null);
  };

  const handleDeleteHolding = (id: string) => {
    onUpdateCryptoHoldings(holdings.filter((h) => h.id !== id));
  };

  return (
    <div className="space-y-6">
      {/* Header & Controls */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Crypto Currency Portfolio (Top 100 Only)
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {holdings.length} Holding(s) · Live INR prices restricted to top 100 by market cap · Last sync:{' '}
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
              disabled={loadingMarket}
              onClick={() => syncTop100AndReprice(true, false)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-medium disabled:opacity-40 whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingMarket ? 'animate-spin' : ''}`} />
              {loadingMarket ? 'Syncing...' : 'Refresh Live Prices'}
            </button>

            <button
              type="button"
              onClick={() => {
                setShowAddForm((v) => !v);
                setInnerView('holdings');
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Coin (Top 100)
            </button>
          </div>
        </div>

        {/* Crypto KPI Summary Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-4 border-t border-slate-100 dark:border-slate-800">
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">Crypto Invested</div>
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
            <div className="text-xs text-slate-500 dark:text-slate-400">24h Change</div>
            <div
              className={`mt-1 text-lg font-bold font-mono tabular-nums flex items-center gap-1 ${
                stats.dayChangeInr >= 0
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : 'text-rose-600 dark:text-rose-400'
              }`}
            >
              {stats.dayChangeInr >= 0 ? (
                <ArrowUpRight className="w-4 h-4 shrink-0" />
              ) : (
                <ArrowDownRight className="w-4 h-4 shrink-0" />
              )}
              {stats.dayChangeInr >= 0 ? '+' : ''}
              {formatINR(stats.dayChangeInr, false, masked)}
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

        {notice && (
          <div className="text-xs text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 rounded-xl px-3.5 py-2.5">
            {notice}
          </div>
        )}
        {errorMsg && (
          <div className="text-xs text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 rounded-xl px-3.5 py-2.5">
            {errorMsg}
          </div>
        )}

        {/* Add Top 100 Coin Form */}
        {showAddForm && (
          <form
            onSubmit={handleAddSubmit}
            className="p-4 sm:p-5 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 space-y-4 text-xs"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="font-semibold text-slate-900 dark:text-slate-100">
                Add Top 100 Cryptocurrency
              </div>
              <span className="text-[11px] text-slate-500">
                Selection is strictly restricted to the live Top 100 coins by market cap
              </span>
            </div>

            {/* Searchable Top 100 Picker */}
            <div className="space-y-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  placeholder="Search Top 100 coins by name, symbol, or rank (e.g., Bitcoin, ETH, Solana, 1)..."
                  value={coinPickerQuery}
                  onChange={(e) => setCoinPickerQuery(e.target.value)}
                  className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                />
              </div>

              {top100Coins.length === 0 ? (
                <p className="text-[11px] text-slate-500">
                  {loadingMarket
                    ? 'Loading live Top 100 cryptocurrencies...'
                    : 'Click Refresh Live Prices above to load the Top 100 coin list.'}
                </p>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {pickerMatches.map((coin) => {
                    const isSelected = selectedCoin?.coinId === coin.coinId;
                    return (
                      <button
                        key={coin.coinId}
                        type="button"
                        onClick={() => handleChooseCoin(coin)}
                        className={`text-left px-3 py-2 rounded-lg border transition-colors ${
                          isSelected
                            ? 'border-emerald-600 bg-emerald-50 dark:bg-emerald-950/40'
                            : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-emerald-500'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                            {coin.symbol}
                          </span>
                          <span className="text-[10px] font-mono text-slate-400">
                            #{coin.marketCapRank}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-500 truncate">{coin.name}</div>
                        <div className="mt-0.5 text-[11px] font-mono tabular-nums text-slate-700 dark:text-slate-300">
                          {formatCryptoUnitPriceINR(coin.priceInr, masked)}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {selectedCoin && (
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 pt-2 border-t border-slate-200 dark:border-slate-800">
                <div>
                  <label className="text-[11px] text-slate-500 block mb-1">Selected Coin</label>
                  <div className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-medium text-slate-900 dark:text-slate-100">
                    #{selectedCoin.marketCapRank} {selectedCoin.name} ({selectedCoin.symbol})
                  </div>
                </div>

                <div>
                  <label className="text-[11px] text-slate-500 block mb-1">Exchange / Wallet</label>
                  <select
                    value={formPlatform}
                    onChange={(e) => setFormPlatform(e.target.value as CryptoExchangePlatform)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                  >
                    {EXCHANGE_PLATFORMS.map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="text-[11px] text-slate-500 block mb-1">Quantity (Units)</label>
                  <input
                    type="number"
                    step="any"
                    min="0.00000001"
                    required
                    placeholder="e.g. 0.05"
                    value={formQty}
                    onChange={(e) => setFormQty(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono"
                  />
                </div>

                <div>
                  <label className="text-[11px] text-slate-500 block mb-1">Avg Buy Price (₹)</label>
                  <input
                    type="number"
                    step="any"
                    min="0.000001"
                    required
                    placeholder="INR per coin"
                    value={formAvgBuy}
                    onChange={(e) => setFormAvgBuy(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono"
                  />
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                {selectedCoin && Number(formQty) > 0 && Number(formAvgBuy) > 0 ? (
                  <>
                    Invested: {formatINR(Number(formQty) * Number(formAvgBuy), false, masked)} · Live Value:{' '}
                    {formatINR(Number(formQty) * selectedCoin.priceInr, false, masked)}
                  </>
                ) : (
                  'Pick a coin from the Top 100 list and enter quantity to add it.'
                )}
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setShowAddForm(false);
                    setSelectedCoin(null);
                  }}
                  className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!selectedCoin}
                  className="px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold disabled:opacity-40"
                >
                  Save Coin
                </button>
              </div>
            </div>
          </form>
        )}
      </section>

      {/* Allocation Charts */}
      {holdings.length > 0 && innerView === 'holdings' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5">
            <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-3">
              Allocation by Coin
            </h4>
            <DonutChart
              slices={coinSlices}
              centerLabel="Crypto"
              centerValue={formatINRCompact(stats.current, masked)}
              masked={masked}
            />
          </section>

          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5">
            <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-3">
              Exchange &amp; Wallet Breakdown
            </h4>
            <DonutChart
              slices={platformSlices}
              centerLabel="Platforms"
              centerValue={`${platformSlices.length}`}
              masked={masked}
            />
          </section>
        </div>
      )}

      {/* Segmented View: My Holdings vs Live Top 100 Market */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg self-start">
            <button
              type="button"
              onClick={() => setInnerView('holdings')}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                innerView === 'holdings'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              My Holdings ({holdings.length})
            </button>
            <button
              type="button"
              onClick={() => setInnerView('market')}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                innerView === 'market'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Top 100 Live Prices ({top100Coins.length || 100})
            </button>
          </div>

          {innerView === 'holdings' ? (
            <input
              type="text"
              placeholder="Filter holdings by coin, symbol, or exchange..."
              value={holdingsFilter}
              onChange={(e) => setHoldingsFilter(e.target.value)}
              className="w-full sm:w-64 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
            />
          ) : (
            <input
              type="text"
              placeholder="Search Top 100 coins (name, symbol, rank)..."
              value={marketSearch}
              onChange={(e) => setMarketSearch(e.target.value)}
              className="w-full sm:w-64 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
            />
          )}
        </div>

        {/* MY HOLDINGS TABLE */}
        {innerView === 'holdings' && (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                  <th className="py-2.5 pr-4 font-medium">Coin &amp; Exchange</th>
                  <th className="py-2.5 px-3 font-medium text-right">Qty &amp; Avg Buy</th>
                  <th className="py-2.5 px-3 font-medium text-right">Live Price &amp; 24h</th>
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
                            No crypto holdings added yet. Track any of the Top 100 cryptocurrencies by market cap with live INR prices.
                          </p>
                          <div className="flex flex-wrap items-center justify-center gap-2">
                            <button
                              type="button"
                              onClick={() => setShowAddForm(true)}
                              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
                            >
                              <Plus className="w-3.5 h-3.5" />
                              Add First Coin
                            </button>
                            <button
                              type="button"
                              onClick={() => setInnerView('market')}
                              className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200"
                            >
                              Browse Top 100 Live Prices
                            </button>
                          </div>
                        </div>
                      ) : (
                        'No holdings match your filter.'
                      )}
                    </td>
                  </tr>
                )}

                {filteredHoldings.map((h) => {
                  const invested = h.quantity * h.avgBuyPrice;
                  const current = h.quantity * h.currentPrice;
                  const pnl = current - invested;
                  const pnlPct = invested > 0 ? Number(((pnl / invested) * 100).toFixed(2)) : 0;
                  const dayPct = h.dayChangePct ?? 0;
                  const isEditing = editingId === h.id;

                  return (
                    <tr key={h.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30 align-top">
                      <td className="py-3 pr-4">
                        <div className="flex items-center gap-2.5">
                          <span className="w-8 h-8 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-[10px] font-bold font-mono flex items-center justify-center shrink-0">
                            {h.symbol.slice(0, 4)}
                          </span>
                          <div className="min-w-0">
                            <div className="font-semibold text-slate-900 dark:text-slate-100">
                              {h.name}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                              #{h.marketCapRank} · {h.symbol} · {h.platform}
                            </div>
                          </div>
                        </div>

                        {isEditing && (
                          <div className="mt-2.5 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-2.5">
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                              <div>
                                <label className="text-[11px] text-slate-500 block mb-1">Qty</label>
                                <input
                                  type="number"
                                  step="any"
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
                                  step="any"
                                  value={editAvgBuy}
                                  onChange={(e) => setEditAvgBuy(e.target.value)}
                                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono"
                                />
                              </div>
                              <div>
                                <label className="text-[11px] text-slate-500 block mb-1">
                                  Exchange / Wallet
                                </label>
                                <select
                                  value={editPlatform}
                                  onChange={(e) =>
                                    setEditPlatform(e.target.value as CryptoExchangePlatform)
                                  }
                                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                                >
                                  {EXCHANGE_PLATFORMS.map((p) => (
                                    <option key={p} value={p}>
                                      {p}
                                    </option>
                                  ))}
                                </select>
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
                                Save
                              </button>
                            </div>
                          </div>
                        )}
                      </td>

                      <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                        <div>{formatCryptoQty(h.quantity)}</div>
                        <div className="text-[11px] text-slate-500">
                          Avg {formatCryptoUnitPriceINR(h.avgBuyPrice, masked)}
                        </div>
                      </td>

                      <td className="py-3 px-3 text-right font-mono tabular-nums">
                        <div className="font-semibold text-slate-900 dark:text-slate-100">
                          {formatCryptoUnitPriceINR(h.currentPrice, masked)}
                        </div>
                        <div
                          className={`text-[11px] ${
                            dayPct >= 0
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-rose-600 dark:text-rose-400'
                          }`}
                        >
                          {dayPct >= 0 ? '+' : ''}
                          {dayPct.toFixed(2)}% (24h)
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
        )}

        {/* TOP 100 LIVE MARKET TABLE */}
        {innerView === 'market' && (
          <div className="overflow-x-auto max-h-[540px] overflow-y-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="sticky top-0 bg-white dark:bg-slate-900 z-10">
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                  <th className="py-2.5 pr-3 font-medium">Rank</th>
                  <th className="py-2.5 px-3 font-medium">Cryptocurrency</th>
                  <th className="py-2.5 px-3 font-medium text-right">Live Price (INR)</th>
                  <th className="py-2.5 px-3 font-medium text-right">24h %</th>
                  <th className="py-2.5 px-3 font-medium text-right">24h Range</th>
                  <th className="py-2.5 px-3 font-medium text-right">Market Cap</th>
                  <th className="py-2.5 pl-3 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredMarketCoins.length === 0 && (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-slate-500 dark:text-slate-400">
                      {loadingMarket
                        ? 'Fetching Top 100 live crypto prices...'
                        : top100Coins.length === 0
                          ? 'Unable to load market data right now. Click Refresh Live Prices.'
                          : 'No coin in the Top 100 matches your search.'}
                    </td>
                  </tr>
                )}
                {filteredMarketCoins.map((coin) => {
                  const isOwned = holdings.some((h) => h.coinId === coin.coinId);
                  return (
                    <tr
                      key={coin.coinId}
                      className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30"
                    >
                      <td className="py-2.5 pr-3 font-mono tabular-nums text-slate-500">
                        #{coin.marketCapRank}
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="flex items-center gap-2">
                          <span className="w-7 h-7 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-[10px] font-bold font-mono flex items-center justify-center shrink-0">
                            {coin.symbol.slice(0, 4)}
                          </span>
                          <div>
                            <div className="font-semibold text-slate-900 dark:text-slate-100">
                              {coin.name}
                            </div>
                            <div className="text-[11px] font-mono text-slate-500">
                              {coin.symbol}
                              {isOwned ? ' · Held' : ''}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                        {formatCryptoUnitPriceINR(coin.priceInr, masked)}
                      </td>
                      <td
                        className={`py-2.5 px-3 text-right font-mono tabular-nums font-medium ${
                          coin.dayChangePct >= 0
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {coin.dayChangePct >= 0 ? '+' : ''}
                        {coin.dayChangePct.toFixed(2)}%
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[11px] text-slate-500">
                        {coin.low24hInr && coin.high24hInr
                          ? `${formatCryptoUnitPriceINR(coin.low24hInr, masked)} – ${formatCryptoUnitPriceINR(coin.high24hInr, masked)}`
                          : '—'}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                        {formatMarketCapINR(coin.marketCapInr)}
                      </td>
                      <td className="py-2.5 pl-3 text-right">
                        <button
                          type="button"
                          onClick={() => handleChooseCoin(coin)}
                          className="px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-700 hover:border-emerald-500 hover:text-emerald-700 dark:hover:text-emerald-400 font-medium whitespace-nowrap"
                        >
                          + Add
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
