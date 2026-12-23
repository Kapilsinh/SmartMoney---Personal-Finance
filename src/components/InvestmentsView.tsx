import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  Link2,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import type {
  AssetClass,
  CryptoHolding,
  InvestmentPlatform,
  InvestmentReturnsCache,
  InvestmentSnapshot,
  MutualFund,
  SIPRecord,
  SmartMoneyDatabase,
  StockHolding,
} from '../types/finance';
import { calculateSteppedSIPProjection } from '../utils/financeMath';
import {
  createId,
  formatDateDDMMYYYY,
  formatINR,
  formatINRCompact,
  formatMonthLabel,
  getCurrentMonthKey,
  getTodayISO,
} from '../utils/formatters';
import { DonutChart, TrendLineChart } from './Charts';
import { CryptoPortfolioView } from './CryptoPortfolioView';
import { InvestmentReturnsPanel } from './InvestmentReturnsPanel';
import { StocksEtfView } from './StocksEtfView';
import {
  computePortfolioPeriodReturns,
  formatSignedPct,
  RETURN_PERIODS,
  type ReturnAssetBucket,
} from '../utils/returnsMath';

interface InvestmentsViewProps {
  db: SmartMoneyDatabase;
  masked: boolean;
  authToken: string;
  onSaveFundsAndSnapshot: (
    updatedFunds: MutualFund[],
    snapshot: InvestmentSnapshot,
    newSips: SIPRecord[]
  ) => void;
  onUpdateMutualFunds?: (updatedFunds: MutualFund[]) => void;
  onUpdateStockHoldings?: (updatedHoldings: StockHolding[]) => void;
  onUpdateCryptoHoldings?: (updatedHoldings: CryptoHolding[]) => void;
  onUpdateInvestmentReturnsCache?: (cache: InvestmentReturnsCache) => void;
  onDeleteFund: (fundId: string) => void;
  onToggleSipMonth: (sipId: string, monthKey: string) => void;
  onOpenCalculators?: () => void;
}

interface ExtractedFundDraft {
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
  sipDate: number | null;
  xirrPct: number | null;
  folioHint?: string;
  isDuplicateMatch: boolean;
}

interface SchemeSearchOption {
  schemeCode: number;
  schemeName: string;
}

const PLATFORMS: InvestmentPlatform[] = [
  'Groww',
  'Zerodha Coin',
  'AngelOne',
  'INDmoney',
  'Kuvera',
  'ET Money',
  'MF Central',
  'Other',
];

const ASSET_CLASSES: AssetClass[] = ['Equity', 'Debt', 'Hybrid'];
const AMC_COLORS = ['#059669', '#0284c7', '#4f46e5', '#d97706', '#db2777', '#64748b'];

export function InvestmentsView({
  db,
  masked,
  authToken,
  onSaveFundsAndSnapshot,
  onUpdateMutualFunds,
  onUpdateStockHoldings,
  onUpdateCryptoHoldings,
  onUpdateInvestmentReturnsCache,
  onDeleteFund,
  onToggleSipMonth,
  onOpenCalculators,
}: InvestmentsViewProps) {
  const [subTab, setSubTab] = useState<'portfolio' | 'returns' | 'stocks' | 'crypto' | 'ocr' | 'sip'>('portfolio');
  const [roiBucket, setRoiBucket] = useState<'all' | ReturnAssetBucket>('mutual_fund');
  const currentMonth = getCurrentMonthKey();

  const handleSelectSubTab = (next: 'portfolio' | 'returns' | 'stocks' | 'crypto' | 'ocr' | 'sip') => {
    setSubTab(next);
    if (next === 'portfolio') setRoiBucket('mutual_fund');
    else if (next === 'stocks') setRoiBucket('stock_etf');
    else if (next === 'crypto') setRoiBucket('crypto');
    else if (next === 'ocr' || next === 'sip') setRoiBucket('all');
  };

  // OCR state
  const [platformHint, setPlatformHint] = useState<InvestmentPlatform>('Groww');
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [imageBase64, setImageBase64] = useState<string>('');
  const [imageMime, setImageMime] = useState<string>('image/png');
  const [ocrLoading, setOcrLoading] = useState(false);
  const [ocrError, setOcrError] = useState('');
  const [extractionNotes, setExtractionNotes] = useState('');
  const [draftFunds, setDraftFunds] = useState<ExtractedFundDraft[]>([]);

  // Manual fund & live market search state
  const [showManualForm, setShowManualForm] = useState(false);
  const [mScheme, setMScheme] = useState('');
  const [mSchemeCode, setMSchemeCode] = useState<number | null>(null);
  const [mAmc, setMAmc] = useState('');
  const [mPlatform, setMPlatform] = useState<InvestmentPlatform>('Groww');
  const [mClass, setMClass] = useState<AssetClass>('Equity');
  const [mInvested, setMInvested] = useState('');
  const [mCurrent, setMCurrent] = useState('');
  const [mUnits, setMUnits] = useState('');
  const [mNav, setMNav] = useState('');
  const [mNavDate, setMNavDate] = useState<string | null>(null);
  const [mSip, setMSip] = useState('');
  const [mXirr, setMXirr] = useState('');
  const [schemeQuery, setSchemeQuery] = useState('');
  const [schemeResults, setSchemeResults] = useState<SchemeSearchOption[]>([]);
  const [searchingSchemes, setSearchingSchemes] = useState(false);

  // Live Market NAV Refresh & Inline Unit Editing
  const [navRefreshing, setNavRefreshing] = useState(false);
  const [navNotice, setNavNotice] = useState('');
  const [navError, setNavError] = useState('');
  const autoRefreshedOnceRef = useRef(false);
  const [returnsRefreshing, setReturnsRefreshing] = useState(false);
  const [returnsNotice, setReturnsNotice] = useState('');
  const [returnsError, setReturnsError] = useState('');
  const lastAutoFetchKeyRef = useRef('');
  const returnsCacheRef = useRef(db.investmentReturnsCache);
  useEffect(() => {
    returnsCacheRef.current = db.investmentReturnsCache;
  }, [db.investmentReturnsCache]);
  const onUpdateReturnsRef = useRef(onUpdateInvestmentReturnsCache);
  useEffect(() => {
    onUpdateReturnsRef.current = onUpdateInvestmentReturnsCache;
  }, [onUpdateInvestmentReturnsCache]);
  const [editingFundId, setEditingFundId] = useState<string | null>(null);
  const [editUnitsVal, setEditUnitsVal] = useState('');
  const [editInvestedVal, setEditInvestedVal] = useState('');
  const [editSchemeCodeVal, setEditSchemeCodeVal] = useState<number | null>(null);
  const [editSchemeQuery, setEditSchemeQuery] = useState('');
  const [editSchemeResults, setEditSchemeResults] = useState<SchemeSearchOption[]>([]);

  // SIP Calculator state
  const [calcSip, setCalcSip] = useState(15000);
  const [calcReturn, setCalcReturn] = useState(12);
  const [calcYears, setCalcYears] = useState(10);
  const [calcStepUp, setCalcStepUp] = useState(10);

  const portfolioStats = useMemo(() => {
    const stocks = db.stockHoldings || [];
    const cryptos = db.cryptoHoldings || [];
    const mfInvested = db.mutualFunds.reduce((s, f) => s + f.investedAmount, 0);
    const mfValue = db.mutualFunds.reduce((s, f) => s + f.currentValue, 0);
    const stockInvested = stocks.reduce((s, h) => s + h.quantity * h.avgBuyPrice, 0);
    const stockValue = stocks.reduce((s, h) => s + h.quantity * h.currentPrice, 0);
    const cryptoInvested = cryptos.reduce((s, c) => s + c.quantity * c.avgBuyPrice, 0);
    const cryptoValue = cryptos.reduce((s, c) => s + c.quantity * c.currentPrice, 0);
    const totalInvested = mfInvested + stockInvested + cryptoInvested;
    const totalValue = mfValue + stockValue + cryptoValue;
    const profit = totalValue - totalInvested;
    const absReturnPct = totalInvested > 0 ? Number(((profit / totalInvested) * 100).toFixed(2)) : 0;
    const monthlySip = db.sipRecords
      .filter((s) => s.status === 'active')
      .reduce((sum, s) => sum + s.monthlyAmount, 0);
    const verifiedXirrCount = db.mutualFunds.filter(
      (f) => f.xirrIsVerified && f.xirrPct !== null
    ).length;

    return {
      totalInvested,
      totalValue,
      profit,
      absReturnPct,
      monthlySip,
      verifiedXirrCount,
      mfInvested,
      mfValue,
      stockInvested,
      stockValue,
      cryptoInvested,
      cryptoValue,
    };
  }, [db.mutualFunds, db.stockHoldings, db.cryptoHoldings, db.sipRecords]);

  const assetSlices = useMemo(() => {
    const map = new Map<string, number>();
    db.mutualFunds.forEach((f) => {
      map.set(f.assetClass, (map.get(f.assetClass) || 0) + f.currentValue);
    });
    const colors: Record<string, string> = {
      Equity: '#059669',
      Debt: '#0284c7',
      Hybrid: '#d97706',
    };
    return Array.from(map.entries()).map(([label, value]) => ({
      label,
      value,
      color: colors[label] || '#64748b',
    }));
  }, [db.mutualFunds]);

  const amcSlices = useMemo(() => {
    const map = new Map<string, number>();
    db.mutualFunds.forEach((f) => {
      map.set(f.amcName, (map.get(f.amcName) || 0) + f.currentValue);
    });
    return Array.from(map.entries()).map(([label, value], i) => ({
      label,
      value,
      color: AMC_COLORS[i % AMC_COLORS.length],
    }));
  }, [db.mutualFunds]);

  const snapshotTrend = useMemo(() => {
    return [...db.investmentSnapshots]
      .sort((a, b) => a.date.localeCompare(b.date))
      .map((s) => ({
        label: formatMonthLabel(s.monthKey),
        primary: s.totalValue,
        secondary: s.totalInvested,
      }));
  }, [db.investmentSnapshots]);

  const sipProjection = useMemo(
    () => calculateSteppedSIPProjection(calcSip, calcReturn, calcYears, calcStepUp),
    [calcSip, calcReturn, calcYears, calcStepUp]
  );

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setOcrError('');
    setDraftFunds([]);
    setExtractionNotes('');
    setImageMime(file.type || 'image/png');
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      setPreviewUrl(result);
      const base64 = result.split(',')[1] || '';
      setImageBase64(base64);
    };
    reader.readAsDataURL(file);
  };

  const handleRunOcr = async () => {
    if (!imageBase64) {
      setOcrError('Please upload a mutual fund app screenshot first.');
      return;
    }
    setOcrLoading(true);
    setOcrError('');
    try {
      const res = await fetch('/api/ai/parse-mf-screenshot', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          imageBase64,
          mimeType: imageMime,
          platformHint,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setOcrError(data.error || 'Failed to analyze screenshot.');
        setOcrLoading(false);
        return;
      }

      const detectedPlatform: InvestmentPlatform = PLATFORMS.includes(data.detectedPlatform)
        ? data.detectedPlatform
        : platformHint;

      const existingFingerprints = new Set(db.mutualFunds.map((f) => f.fingerprint));
      let mapped: ExtractedFundDraft[] = (data.funds || []).map(
        (f: {
          schemeName: string;
          amcName?: string;
          assetClass?: AssetClass;
          subCategory?: string;
          investedAmount: number;
          currentValue: number;
          units?: number | null;
          nav?: number | null;
          sipAmount?: number | null;
          sipDate?: number | null;
          xirrPct?: number | null;
          folioHint?: string;
        }) => {
          const fp = `${(f.schemeName || '').trim().toLowerCase()}|${detectedPlatform.toLowerCase()}`;
          const unitsVal = typeof f.units === 'number' && f.units > 0 ? f.units : null;
          const navVal = typeof f.nav === 'number' && f.nav > 0 ? f.nav : null;
          const curVal =
            Number(f.currentValue) > 0
              ? Number(f.currentValue)
              : unitsVal && navVal
                ? Number((unitsVal * navVal).toFixed(2))
                : 0;
          return {
            schemeName: f.schemeName || 'Mutual Fund Scheme',
            schemeCode: null,
            amcName: f.amcName || 'AMC',
            platform: detectedPlatform,
            assetClass: ASSET_CLASSES.includes(f.assetClass as AssetClass)
              ? (f.assetClass as AssetClass)
              : 'Equity',
            subCategory: f.subCategory || 'Mutual Fund',
            investedAmount: Number(f.investedAmount) || 0,
            currentValue: curVal,
            units: unitsVal,
            nav: navVal,
            navSource: navVal ? 'screenshot' : undefined,
            sipAmount: Number(f.sipAmount) || 0,
            sipDate: f.sipDate ?? null,
            xirrPct: typeof f.xirrPct === 'number' ? f.xirrPct : null,
            folioHint: f.folioHint || '',
            isDuplicateMatch: existingFingerprints.has(fp),
          };
        }
      );

      // Enrich OCR schemes with live AMFI scheme codes & market NAVs when units are known
      if (mapped.length > 0 && authToken) {
        try {
          const batchRes = await fetch('/api/mf/nav/batch', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${authToken}`,
            },
            body: JSON.stringify({
              items: mapped.map((d, i) => ({ id: String(i), schemeName: d.schemeName })),
            }),
          });
          if (batchRes.ok) {
            const batchData = await batchRes.json();
            const resultMap = new Map<string, { schemeCode: number; fundHouse?: string; nav: number; navDate: string }>();
            for (const r of batchData.results || []) {
              if (r.found && r.id !== undefined) {
                resultMap.set(String(r.id), r);
              }
            }
            mapped = mapped.map((draft, i) => {
              const live = resultMap.get(String(i));
              if (!live) return draft;
              const nextNav = live.nav;
              const nextValue =
                draft.units && draft.units > 0
                  ? Number((draft.units * nextNav).toFixed(2))
                  : draft.currentValue;
              return {
                ...draft,
                schemeCode: live.schemeCode,
                amcName: draft.amcName === 'AMC' && live.fundHouse ? live.fundHouse : draft.amcName,
                nav: nextNav,
                navDate: live.navDate,
                navSource: 'market_api',
                currentValue: nextValue,
              };
            });
          }
        } catch {
          // Non-fatal: keep OCR extracted values
        }
      }

      if (mapped.length === 0) {
        setOcrError(
          'No mutual fund holdings were detected in this image. Ensure scheme names and invested/current values are clearly visible.'
        );
      }
      setDraftFunds(mapped);
      setExtractionNotes(data.extractionNotes || '');
    } catch {
      setOcrError('Network error calling Gemini Vision OCR endpoint.');
    } finally {
      setOcrLoading(false);
    }
  };

  const commitFunds = (items: ExtractedFundDraft[], source: 'screenshot_ocr' | 'manual') => {
    const now = new Date().toISOString();
    const today = getTodayISO();
    const userId = db.users[0]?.id || 'usr_local_owner';

    const mergedMap = new Map<string, MutualFund>();
    db.mutualFunds.forEach((f) => mergedMap.set(f.fingerprint, f));

    const createdSips: SIPRecord[] = [];
    const existingSipFundNames = new Set(
      db.sipRecords.map((s) => s.schemeName.trim().toLowerCase())
    );

    for (const draft of items) {
      const fp = `${draft.schemeName.trim().toLowerCase()}|${draft.platform.toLowerCase()}`;
      const existing = mergedMap.get(fp);
      const fundId = existing?.id || createId('mf');

      const computedValue =
        draft.units && draft.units > 0 && draft.nav && draft.nav > 0
          ? Number((draft.units * draft.nav).toFixed(2))
          : Math.max(0, Number(draft.currentValue) || 0);

      const record: MutualFund = {
        id: fundId,
        userId,
        schemeName: draft.schemeName.trim(),
        schemeCode: draft.schemeCode ?? existing?.schemeCode ?? null,
        amcName: draft.amcName.trim() || 'Mutual Fund AMC',
        platform: draft.platform,
        assetClass: draft.assetClass,
        subCategory: draft.subCategory || draft.assetClass,
        investedAmount: Math.max(0, Number(draft.investedAmount) || 0),
        currentValue: computedValue,
        units: draft.units,
        nav: draft.nav,
        navDate: draft.navDate ?? existing?.navDate ?? null,
        navSource: draft.navSource ?? existing?.navSource ?? (source === 'screenshot_ocr' ? 'screenshot' : 'manual'),
        sipAmount: Math.max(0, Number(draft.sipAmount) || 0),
        sipDate: draft.sipDate,
        xirrPct: draft.xirrPct,
        xirrIsVerified: draft.xirrPct !== null,
        folioHint: draft.folioHint,
        fingerprint: fp,
        lastVerifiedAt: today,
        createdAt: existing?.createdAt || now,
        updatedAt: now,
      };
      mergedMap.set(fp, record);

      if (
        record.sipAmount > 0 &&
        !existingSipFundNames.has(record.schemeName.toLowerCase())
      ) {
        existingSipFundNames.add(record.schemeName.toLowerCase());
        createdSips.push({
          id: createId('sip'),
          userId,
          fundId,
          schemeName: record.schemeName,
          monthlyAmount: record.sipAmount,
          plannedDay: record.sipDate || 10,
          stepUpPct: 10,
          status: 'active',
          executedMonths: [currentMonth],
          createdAt: now,
          updatedAt: now,
        });
      }
    }

    const updatedList = Array.from(mergedMap.values());
    const totalInvested = updatedList.reduce((s, f) => s + f.investedAmount, 0);
    const totalValue = updatedList.reduce((s, f) => s + f.currentValue, 0);

    const snapshot: InvestmentSnapshot = {
      id: createId('snap'),
      userId,
      monthKey: currentMonth,
      date: today,
      totalInvested,
      totalValue,
      fundCount: updatedList.length,
      source,
      createdAt: now,
    };

    onSaveFundsAndSnapshot(updatedList, snapshot, createdSips);
  };

  const handleSearchSchemes = async (query: string, forEdit = false) => {
    const clean = query.trim();
    if (clean.length < 2 || !authToken) return;
    setSearchingSchemes(true);
    setNavError('');
    try {
      const res = await fetch(`/api/mf/search?q=${encodeURIComponent(clean)}`, {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      const data = await res.json();
      if (!res.ok) {
        setNavError(data.error || 'Scheme search failed.');
        return;
      }
      const list = Array.isArray(data.results) ? (data.results as SchemeSearchOption[]) : [];
      if (forEdit) {
        setEditSchemeResults(list);
      } else {
        setSchemeResults(list);
      }
    } catch {
      setNavError('Unable to reach market scheme catalog.');
    } finally {
      setSearchingSchemes(false);
    }
  };

  const handleSelectManualScheme = async (opt: SchemeSearchOption) => {
    setMScheme(opt.schemeName);
    setMSchemeCode(opt.schemeCode);
    setSchemeResults([]);
    setSchemeQuery('');
    if (!authToken) return;
    try {
      const res = await fetch('/api/mf/nav/batch', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ items: [{ id: 'pick', schemeCode: opt.schemeCode }] }),
      });
      if (!res.ok) return;
      const data = await res.json();
      const first = data.results?.[0];
      if (first?.found) {
        if (first.fundHouse && !mAmc) setMAmc(first.fundHouse);
        setMNav(String(first.nav));
        setMNavDate(first.navDate || getTodayISO());
        const unitsNum = Number(mUnits);
        if (unitsNum > 0) {
          setMCurrent((unitsNum * Number(first.nav)).toFixed(2));
        }
      }
    } catch {
      // Ignore transient failure
    }
  };

  const handleRefreshMarketNavs = useCallback(
    async (silent = false) => {
      if (!authToken || db.mutualFunds.length === 0) return;
      setNavRefreshing(true);
      if (!silent) {
        setNavNotice('');
        setNavError('');
      }
      try {
        const res = await fetch('/api/mf/nav/batch', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authToken}`,
          },
          body: JSON.stringify({
            items: db.mutualFunds.map((f) => ({
              id: f.id,
              schemeCode: f.schemeCode ?? null,
              schemeName: f.schemeName,
            })),
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          if (!silent) setNavError(data.error || 'Could not refresh live market NAVs.');
          return;
        }

        const resultById = new Map<
          string,
          { found: boolean; schemeCode?: number; fundHouse?: string; nav?: number; navDate?: string }
        >();
        for (const r of data.results || []) {
          if (r?.id) resultById.set(String(r.id), r);
        }

        const now = new Date().toISOString();
        let updatedCount = 0;
        let repricedUnitsCount = 0;

        const nextFunds = db.mutualFunds.map((f) => {
          const match = resultById.get(f.id);
          if (!match?.found || !match.nav) return f;
          updatedCount += 1;
          const hasUnits = typeof f.units === 'number' && f.units > 0;
          if (hasUnits) repricedUnitsCount += 1;
          const nextCurrent = hasUnits
            ? Number(((f.units as number) * match.nav).toFixed(2))
            : f.currentValue;
          return {
            ...f,
            schemeCode: match.schemeCode ?? f.schemeCode ?? null,
            amcName: f.amcName === 'AMC' && match.fundHouse ? match.fundHouse : f.amcName,
            nav: match.nav,
            navDate: match.navDate || getTodayISO(),
            navSource: 'market_api' as const,
            currentValue: nextCurrent,
            lastVerifiedAt: getTodayISO(),
            updatedAt: now,
          };
        });

        if (updatedCount > 0 && onUpdateMutualFunds) {
          onUpdateMutualFunds(nextFunds);
        }

        if (!silent) {
          setNavNotice(
            updatedCount > 0
              ? `Updated live market NAV for ${updatedCount} fund(s)${
                  repricedUnitsCount > 0
                    ? ` and automatically repriced ${repricedUnitsCount} unit-tracked holding(s).`
                    : '. Add units to auto-calculate market value.'
                }`
              : 'Could not auto-match AMFI scheme codes. Use "Edit / Units" on any holding to link its scheme.'
          );
        }
      } catch {
        if (!silent) setNavError('Network error fetching live market NAVs.');
      } finally {
        setNavRefreshing(false);
      }
    },
    [authToken, db.mutualFunds, onUpdateMutualFunds]
  );

  // Auto-refresh stale market NAVs once per session when Portfolio opens with unit holdings
  useEffect(() => {
    if (autoRefreshedOnceRef.current || !authToken || db.mutualFunds.length === 0) return;
    const today = getTodayISO();
    const needsRefresh = db.mutualFunds.some(
      (f) => typeof f.units === 'number' && f.units > 0 && f.navDate !== today
    );
    if (needsRefresh) {
      autoRefreshedOnceRef.current = true;
      handleRefreshMarketNavs(true);
    }
  }, [authToken, db.mutualFunds, handleRefreshMarketNavs]);

  const periodReturnSummary = useMemo(() => computePortfolioPeriodReturns(db), [db]);

  const holdingsFingerprint = useMemo(() => {
    const mfKey = db.mutualFunds.map((f) => `${f.id}:${f.schemeCode ?? f.schemeName}`).join('|');
    const stKey = (db.stockHoldings || []).map((s) => `${s.id}:${s.symbol}`).join('|');
    const crKey = (db.cryptoHoldings || []).map((c) => `${c.id}:${c.coinId}`).join('|');
    return `${mfKey}#${stKey}#${crKey}`;
  }, [db.mutualFunds, db.stockHoldings, db.cryptoHoldings]);

  const dbHoldingsRef = useRef({
    mutualFunds: db.mutualFunds,
    stocks: db.stockHoldings || [],
    crypto: db.cryptoHoldings || [],
  });
  useEffect(() => {
    dbHoldingsRef.current = {
      mutualFunds: db.mutualFunds,
      stocks: db.stockHoldings || [],
      crypto: db.cryptoHoldings || [],
    };
  }, [db.mutualFunds, db.stockHoldings, db.cryptoHoldings]);

  const handleRefreshPeriodReturns = useCallback(
    async (forceRefresh = false, silent = false) => {
      const { mutualFunds, stocks, crypto } = dbHoldingsRef.current;
      if (!authToken || (mutualFunds.length === 0 && stocks.length === 0 && crypto.length === 0)) {
        return;
      }
      setReturnsRefreshing(true);
      if (!silent) {
        setReturnsNotice('');
        setReturnsError('');
      }
      try {
        const res = await fetch('/api/investments/returns/batch', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authToken}`,
          },
          body: JSON.stringify({
            forceRefresh,
            mutualFunds: mutualFunds.map((f) => ({
              id: f.id,
              schemeCode: f.schemeCode ?? null,
              schemeName: f.schemeName,
            })),
            stocks: stocks.map((s) => ({ id: s.id, symbol: s.symbol })),
            crypto: crypto.map((c) => ({ id: c.id, coinId: c.coinId })),
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || 'Unable to fetch historical return changes.');
        }
        const items = data.items && typeof data.items === 'object' ? data.items : {};
        const fetchedAt =
          typeof data.fetchedAt === 'string' ? data.fetchedAt : new Date().toISOString();
        onUpdateReturnsRef.current?.({ fetchedAt, items });
        const count = Object.keys(items).length;
        if (!silent) {
          setReturnsNotice(
            count > 0
              ? `Updated 1D, 1W, 1M, 6M, and 1Y return changes for ${count} holding(s).`
              : 'No historical market series returned for current holdings yet.'
          );
        }
      } catch (err) {
        if (!silent) {
          setReturnsError(
            err instanceof Error ? err.message : 'Network error fetching period returns.'
          );
        }
      } finally {
        setReturnsRefreshing(false);
      }
    },
    [authToken]
  );

  // Silent auto-refresh of 1D-1Y return history when holdings change or cache is stale (> 30 mins)
  useEffect(() => {
    if (!authToken || !holdingsFingerprint || holdingsFingerprint === '##') return;
    const cache = returnsCacheRef.current;
    const cacheAgeMs = cache?.fetchedAt ? Date.now() - new Date(cache.fetchedAt).getTime() : Infinity;
    const { mutualFunds, stocks, crypto } = dbHoldingsRef.current;
    const hasUncached =
      mutualFunds.some((f) => !cache?.items?.[f.id]) ||
      stocks.some((s) => !cache?.items?.[s.id]) ||
      crypto.some((c) => !cache?.items?.[c.id]);

    const isStale = cacheAgeMs > 30 * 60 * 1000;
    const alreadyAttemptedForKey = lastAutoFetchKeyRef.current === holdingsFingerprint;
    if (alreadyAttemptedForKey && !isStale) return;
    if (hasUncached || isStale) {
      lastAutoFetchKeyRef.current = holdingsFingerprint;
      handleRefreshPeriodReturns(false, true);
    }
  }, [authToken, holdingsFingerprint, handleRefreshPeriodReturns]);

  const handleSaveOcrFunds = () => {
    if (draftFunds.length === 0) return;
    commitFunds(draftFunds, 'screenshot_ocr');
    setDraftFunds([]);
    setPreviewUrl(null);
    setImageBase64('');
    setSubTab('portfolio');
  };

  const handleManualAddFund = (e: React.FormEvent) => {
    e.preventDefault();
    const unitsNum = mUnits ? Number(mUnits) : null;
    const navNum = mNav ? Number(mNav) : null;
    const derivedCurrent =
      mCurrent
        ? Number(mCurrent)
        : unitsNum && unitsNum > 0 && navNum && navNum > 0
          ? Number((unitsNum * navNum).toFixed(2))
          : 0;
    if (!mScheme.trim() || !mInvested || derivedCurrent <= 0) return;
    commitFunds(
      [
        {
          schemeName: mScheme.trim(),
          schemeCode: mSchemeCode,
          amcName: mAmc.trim() || 'AMC',
          platform: mPlatform,
          assetClass: mClass,
          subCategory: mClass,
          investedAmount: Number(mInvested),
          currentValue: derivedCurrent,
          units: unitsNum,
          nav: navNum,
          navDate: mNavDate,
          navSource: mSchemeCode && navNum ? 'market_api' : 'manual',
          sipAmount: mSip ? Number(mSip) : 0,
          sipDate: mSip ? 10 : null,
          xirrPct: mXirr ? Number(mXirr) : null,
          isDuplicateMatch: false,
        },
      ],
      'manual'
    );
    setMScheme('');
    setMSchemeCode(null);
    setMAmc('');
    setMInvested('');
    setMCurrent('');
    setMUnits('');
    setMNav('');
    setMNavDate(null);
    setMSip('');
    setMXirr('');
    setShowManualForm(false);
  };

  const activeRoiPeriods =
    roiBucket === 'all'
      ? periodReturnSummary.byPeriod
      : periodReturnSummary.byBucket[roiBucket].periods;

  const activeKpi = useMemo(() => {
    if (roiBucket === 'mutual_fund') {
      const profit = portfolioStats.mfValue - portfolioStats.mfInvested;
      return {
        label: 'Mutual Funds',
        invested: portfolioStats.mfInvested,
        value: portfolioStats.mfValue,
        profit,
        pct:
          portfolioStats.mfInvested > 0
            ? Number(((profit / portfolioStats.mfInvested) * 100).toFixed(2))
            : 0,
      };
    }
    if (roiBucket === 'stock_etf') {
      const profit = portfolioStats.stockValue - portfolioStats.stockInvested;
      return {
        label: 'Stocks & ETFs',
        invested: portfolioStats.stockInvested,
        value: portfolioStats.stockValue,
        profit,
        pct:
          portfolioStats.stockInvested > 0
            ? Number(((profit / portfolioStats.stockInvested) * 100).toFixed(2))
            : 0,
      };
    }
    if (roiBucket === 'crypto') {
      const profit = portfolioStats.cryptoValue - portfolioStats.cryptoInvested;
      return {
        label: 'Crypto',
        invested: portfolioStats.cryptoInvested,
        value: portfolioStats.cryptoValue,
        profit,
        pct:
          portfolioStats.cryptoInvested > 0
            ? Number(((profit / portfolioStats.cryptoInvested) * 100).toFixed(2))
            : 0,
      };
    }
    return {
      label: 'All Investments',
      invested: portfolioStats.totalInvested,
      value: portfolioStats.totalValue,
      profit: portfolioStats.profit,
      pct: portfolioStats.absReturnPct,
    };
  }, [roiBucket, portfolioStats]);

  return (
    <div className="space-y-4">
      {/* Compact Header & Sub-Tabs */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
            Investments
          </h2>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Mutual Funds · Stocks &amp; ETFs · Crypto
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-800 rounded-xl overflow-x-auto max-w-full">
          {(
            [
              { id: 'portfolio', label: `MF (${db.mutualFunds.length})` },
              { id: 'stocks', label: `Stocks/ETF (${(db.stockHoldings || []).length})` },
              { id: 'crypto', label: `Crypto (${(db.cryptoHoldings || []).length})` },
              { id: 'returns', label: 'Returns' },
              { id: 'ocr', label: 'OCR' },
              { id: 'sip', label: 'SIP' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => handleSelectSubTab(t.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1 ${
                subTab === t.id
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              {t.id === 'ocr' && <Camera className="w-3.5 h-3.5" />}
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* Trimmed Scoped KPI Summary Strip */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl px-4 py-3 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        <div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400">
            {activeKpi.label} · Invested
          </div>
          <div className="mt-0.5 text-base font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
            {formatINR(activeKpi.invested, false, masked)}
          </div>
        </div>
        <div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400">Current Value</div>
          <div className="mt-0.5 text-base font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
            {formatINR(activeKpi.value, false, masked)}
          </div>
        </div>
        <div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400">Profit / Loss</div>
          <div
            className={`mt-0.5 text-base font-bold font-mono tabular-nums ${
              activeKpi.profit >= 0
                ? 'text-emerald-700 dark:text-emerald-400'
                : 'text-rose-600 dark:text-rose-400'
            }`}
          >
            {activeKpi.profit >= 0 ? '+' : ''}
            {formatINR(activeKpi.profit, false, masked)}
          </div>
        </div>
        <div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400">Return</div>
          <div
            className={`mt-0.5 text-base font-bold font-mono tabular-nums ${
              activeKpi.pct >= 0
                ? 'text-emerald-700 dark:text-emerald-400'
                : 'text-rose-600 dark:text-rose-400'
            }`}
          >
            {activeKpi.pct > 0 ? '+' : ''}
            {activeKpi.pct}%
          </div>
        </div>
        <div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400">
            Total Portfolio ({formatINRCompact(portfolioStats.totalValue, masked)})
          </div>
          <div className="mt-0.5 text-base font-bold font-mono tabular-nums text-sky-700 dark:text-sky-400">
            SIP {formatINRCompact(portfolioStats.monthlySip, masked)}
          </div>
        </div>
      </section>

      {/* Asset-Scoped ROI by Change Period (1D · 1W · 1M · 6M · 1Y) */}
      {periodReturnSummary.totalHoldingsCount > 0 && subTab !== 'returns' && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl px-4 py-3">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                ROI by Change Period
              </span>
              <div className="inline-flex items-center gap-0.5 p-0.5 bg-slate-100 dark:bg-slate-800 rounded-lg text-[10px]">
                {(
                  [
                    { key: 'all', label: 'All' },
                    { key: 'mutual_fund', label: 'MF' },
                    { key: 'stock_etf', label: 'Stocks/ETF' },
                    { key: 'crypto', label: 'Crypto' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => setRoiBucket(opt.key)}
                    className={`px-2 py-0.5 rounded-md font-medium whitespace-nowrap transition-colors ${
                      roiBucket === opt.key
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setSubTab('returns')}
              className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400 hover:underline whitespace-nowrap"
            >
              Breakdown →
            </button>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
            {RETURN_PERIODS.map((p) => {
              const m = activeRoiPeriods[p.key];
              const tone =
                m.pct === null
                  ? 'text-slate-400 dark:text-slate-500'
                  : m.pct > 0
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : m.pct < 0
                      ? 'text-rose-600 dark:text-rose-400'
                      : 'text-slate-600 dark:text-slate-300';
              return (
                <button
                  key={p.key}
                  type="button"
                  onClick={() => setSubTab('returns')}
                  className="text-left px-2.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/40 hover:bg-slate-100 dark:hover:bg-slate-800/70 transition-colors"
                >
                  <div className="text-[10px] text-slate-500 dark:text-slate-400">
                    {p.label} ({p.shortLabel})
                  </div>
                  <div className={`text-sm font-bold font-mono tabular-nums ${tone}`}>
                    {formatSignedPct(m.pct)}
                  </div>
                  <div className={`text-[10px] font-mono tabular-nums ${tone}`}>
                    {m.changeInr !== null
                      ? `${m.changeInr > 0 ? '+' : ''}${formatINRCompact(m.changeInr, masked)}`
                      : '—'}
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* TAB: PERIOD RETURNS (1D · 1W · 1M · 6M · 1Y) */}
      {subTab === 'returns' && (
        <InvestmentReturnsPanel
          db={db}
          masked={masked}
          refreshing={returnsRefreshing}
          notice={returnsNotice}
          error={returnsError}
          activeBucket={roiBucket}
          onBucketChange={setRoiBucket}
          onRefresh={() => handleRefreshPeriodReturns(true, false)}
        />
      )}

      {/* TAB: INDIAN STOCKS & ETFS */}
      {subTab === 'stocks' && (
        <StocksEtfView
          db={db}
          masked={masked}
          authToken={authToken}
          onUpdateStockHoldings={(updated) => onUpdateStockHoldings?.(updated)}
        />
      )}

      {/* TAB: TOP 100 CRYPTO */}
      {subTab === 'crypto' && (
        <CryptoPortfolioView
          db={db}
          masked={masked}
          authToken={authToken}
          onUpdateCryptoHoldings={(updated) => onUpdateCryptoHoldings?.(updated)}
        />
      )}

      {/* TAB: SCREENSHOT OCR */}
      {subTab === 'ocr' && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
            <div>
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Upload Investment App Screenshot
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                AI Vision extracts Scheme, AMC, Invested, Market Value, Units, NAV, SIP & XIRR (only if shown)
              </p>
            </div>
            <select
              value={platformHint}
              onChange={(e) => setPlatformHint(e.target.value as InvestmentPlatform)}
              className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-medium"
            >
              {PLATFORMS.map((p) => (
                <option key={p} value={p}>
                  Platform: {p}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-5 space-y-3">
              <label className="flex flex-col items-center justify-center border-2 border-dashed border-slate-300 dark:border-slate-700 rounded-2xl p-6 text-center cursor-pointer hover:border-emerald-500 transition-colors bg-slate-50 dark:bg-slate-950/60">
                <Upload className="w-7 h-7 text-emerald-600 mb-2" />
                <span className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                  Choose Portfolio Screenshot
                </span>
                <span className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  PNG or JPG from Groww, Zerodha Coin, AngelOne, INDmoney, Kuvera, ET Money, MF Central
                </span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleFileChange}
                  className="hidden"
                />
              </label>

              {previewUrl && (
                <div className="rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800">
                  <img
                    src={previewUrl}
                    alt="Uploaded mutual fund screenshot"
                    className="w-full max-h-72 object-contain bg-slate-100 dark:bg-slate-950"
                  />
                </div>
              )}

              <button
                type="button"
                disabled={!imageBase64 || ocrLoading}
                onClick={handleRunOcr}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold disabled:opacity-40 transition-colors"
              >
                <Sparkles className="w-4 h-4" />
                {ocrLoading ? 'Analyzing Screenshot with Gemini Vision...' : 'Extract Portfolio Data'}
              </button>

              {ocrError && (
                <div className="text-xs text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 rounded-xl p-3">
                  {ocrError}
                </div>
              )}
            </div>

            <div className="lg:col-span-7 space-y-4">
              {draftFunds.length === 0 ? (
                <div className="p-8 rounded-2xl border border-slate-200 dark:border-slate-800 text-center">
                  <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                    Extracted holdings will appear here for verification
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    You can review and correct every figure before saving. Repeated screenshots update existing funds without creating duplicates.
                  </p>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      Verify Extracted Holdings ({draftFunds.length})
                    </h4>
                    <button
                      type="button"
                      onClick={handleSaveOcrFunds}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      Confirm & Update Portfolio
                    </button>
                  </div>

                  {extractionNotes && (
                    <p className="text-xs text-slate-500 dark:text-slate-400">{extractionNotes}</p>
                  )}

                  {draftFunds.map((fund, idx) => (
                    <div
                      key={`${fund.schemeName}_${idx}`}
                      className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 space-y-3"
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                          {fund.isDuplicateMatch
                            ? 'Matches existing fund — will update & record snapshot'
                            : 'New mutual fund holding'}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setDraftFunds((prev) => prev.filter((_, i) => i !== idx))
                          }
                          className="text-slate-500 hover:text-rose-600"
                        >
                          Discard
                        </button>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                        <div>
                          <label className="text-slate-500 block mb-1">Scheme Name</label>
                          <input
                            type="text"
                            value={fund.schemeName}
                            onChange={(e) => {
                              const next = [...draftFunds];
                              next[idx] = { ...fund, schemeName: e.target.value };
                              setDraftFunds(next);
                            }}
                            className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                          />
                        </div>
                        <div>
                          <label className="text-slate-500 block mb-1">AMC Name</label>
                          <input
                            type="text"
                            value={fund.amcName}
                            onChange={(e) => {
                              const next = [...draftFunds];
                              next[idx] = { ...fund, amcName: e.target.value };
                              setDraftFunds(next);
                            }}
                            className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                          />
                        </div>
                        <div>
                          <label className="text-slate-500 block mb-1">Platform</label>
                          <select
                            value={fund.platform}
                            onChange={(e) => {
                              const nextPlatform = e.target.value as InvestmentPlatform;
                              const next = [...draftFunds];
                              const fp = `${fund.schemeName.trim().toLowerCase()}|${nextPlatform.toLowerCase()}`;
                              const isDup = db.mutualFunds.some((m) => m.fingerprint === fp);
                              next[idx] = { ...fund, platform: nextPlatform, isDuplicateMatch: isDup };
                              setDraftFunds(next);
                            }}
                            className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                          >
                            {PLATFORMS.map((p) => (
                              <option key={p} value={p}>
                                {p}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="text-slate-500 block mb-1">Invested Amount (₹)</label>
                          <input
                            type="number"
                            value={fund.investedAmount}
                            onChange={(e) => {
                              const next = [...draftFunds];
                              next[idx] = { ...fund, investedAmount: Number(e.target.value) };
                              setDraftFunds(next);
                            }}
                            className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono"
                          />
                        </div>
                        <div>
                          <label className="text-slate-500 block mb-1">Units Held</label>
                          <input
                            type="number"
                            step="0.0001"
                            value={fund.units ?? ''}
                            placeholder="e.g. 124.5820"
                            onChange={(e) => {
                              const nextUnits = e.target.value === '' ? null : Number(e.target.value);
                              const next = [...draftFunds];
                              const nextVal =
                                nextUnits && nextUnits > 0 && fund.nav && fund.nav > 0
                                  ? Number((nextUnits * fund.nav).toFixed(2))
                                  : fund.currentValue;
                              next[idx] = { ...fund, units: nextUnits, currentValue: nextVal };
                              setDraftFunds(next);
                            }}
                            className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono"
                          />
                        </div>
                        <div>
                          <label className="text-slate-500 block mb-1">
                            NAV (₹) {fund.navSource === 'market_api' ? '· Live Market' : ''}
                          </label>
                          <input
                            type="number"
                            step="0.0001"
                            value={fund.nav ?? ''}
                            placeholder="e.g. 89.45"
                            onChange={(e) => {
                              const nextNav = e.target.value === '' ? null : Number(e.target.value);
                              const next = [...draftFunds];
                              const nextVal =
                                fund.units && fund.units > 0 && nextNav && nextNav > 0
                                  ? Number((fund.units * nextNav).toFixed(2))
                                  : fund.currentValue;
                              next[idx] = { ...fund, nav: nextNav, currentValue: nextVal };
                              setDraftFunds(next);
                            }}
                            className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono"
                          />
                        </div>
                        <div>
                          <label className="text-slate-500 block mb-1">Current Value (₹)</label>
                          <input
                            type="number"
                            value={fund.currentValue}
                            onChange={(e) => {
                              const next = [...draftFunds];
                              next[idx] = { ...fund, currentValue: Number(e.target.value) };
                              setDraftFunds(next);
                            }}
                            className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono"
                          />
                        </div>
                        <div>
                          <label className="text-slate-500 block mb-1">Monthly SIP (₹)</label>
                          <input
                            type="number"
                            value={fund.sipAmount}
                            onChange={(e) => {
                              const next = [...draftFunds];
                              next[idx] = { ...fund, sipAmount: Number(e.target.value) };
                              setDraftFunds(next);
                            }}
                            className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono"
                          />
                        </div>
                        <div>
                          <label className="text-slate-500 block mb-1">
                            XIRR % (only if printed on screenshot)
                          </label>
                          <input
                            type="number"
                            step="0.1"
                            value={fund.xirrPct ?? ''}
                            placeholder="Not shown"
                            onChange={(e) => {
                              const next = [...draftFunds];
                              next[idx] = {
                                ...fund,
                                xirrPct: e.target.value === '' ? null : Number(e.target.value),
                              };
                              setDraftFunds(next);
                            }}
                            className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono"
                          />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </section>
      )}

      {/* TAB: PORTFOLIO */}
      {subTab === 'portfolio' && (
        <>
          {/* Fund-Wise Performance Table */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
              <div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Fund-Wise Holdings &amp; Live Market Valuation
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Holdings with units automatically reprice from live AMFI market NAVs · Screenshot XIRR shown separately
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {db.mutualFunds.length > 0 && (
                  <button
                    type="button"
                    disabled={navRefreshing}
                    onClick={() => handleRefreshMarketNavs(false)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold disabled:opacity-40"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${navRefreshing ? 'animate-spin' : ''}`} />
                    {navRefreshing ? 'Fetching Market NAV...' : 'Refresh Market NAV'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setShowManualForm(!showManualForm)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add Holding / Units
                </button>
              </div>
            </div>

            {navNotice && (
              <div className="mb-4 text-xs text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 rounded-xl p-3">
                {navNotice}
              </div>
            )}

            {navError && (
              <div className="mb-4 text-xs text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 rounded-xl p-3">
                {navError}
              </div>
            )}

            {showManualForm && (
              <form
                onSubmit={handleManualAddFund}
                className="mb-5 p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 space-y-3 text-xs"
              >
                {/* Live AMFI Scheme Search Bar */}
                <div className="space-y-2">
                  <label className="block font-medium text-slate-700 dark:text-slate-300">
                    Search &amp; Link Mutual Fund Scheme (for Automatic Live Market NAV)
                  </label>
                  <div className="flex gap-2">
                    <div className="relative flex-1">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={schemeQuery}
                        onChange={(e) => setSchemeQuery(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleSearchSchemes(schemeQuery, false);
                          }
                        }}
                        placeholder="Search e.g. Parag Parikh Flexi Cap Direct Growth..."
                        className="w-full pl-8 pr-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                      />
                    </div>
                    <button
                      type="button"
                      disabled={searchingSchemes || schemeQuery.trim().length < 2}
                      onClick={() => handleSearchSchemes(schemeQuery, false)}
                      className="px-3.5 py-2 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 font-semibold disabled:opacity-40"
                    >
                      {searchingSchemes ? 'Searching...' : 'Find Scheme'}
                    </button>
                  </div>
                  {schemeResults.length > 0 && (
                    <div className="max-h-44 overflow-y-auto rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 divide-y divide-slate-100 dark:divide-slate-800">
                      {schemeResults.map((opt) => (
                        <button
                          key={opt.schemeCode}
                          type="button"
                          onClick={() => handleSelectManualScheme(opt)}
                          className="w-full text-left px-3 py-2 hover:bg-emerald-50 dark:hover:bg-emerald-950/30 flex items-center justify-between gap-2"
                        >
                          <span className="font-medium text-slate-800 dark:text-slate-200 truncate">
                            {opt.schemeName}
                          </span>
                          <span className="text-[11px] font-mono text-slate-500 shrink-0">
                            #{opt.schemeCode}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <input
                    type="text"
                    required
                    placeholder="Scheme Name"
                    value={mScheme}
                    onChange={(e) => setMScheme(e.target.value)}
                    className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                  />
                  <input
                    type="text"
                    required
                    placeholder="AMC Name"
                    value={mAmc}
                    onChange={(e) => setMAmc(e.target.value)}
                    className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                  />
                  <select
                    value={mPlatform}
                    onChange={(e) => setMPlatform(e.target.value as InvestmentPlatform)}
                    className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                  >
                    {PLATFORMS.map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                  <select
                    value={mClass}
                    onChange={(e) => setMClass(e.target.value as AssetClass)}
                    className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                  >
                    {ASSET_CLASSES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    required
                    placeholder="Invested (₹)"
                    value={mInvested}
                    onChange={(e) => setMInvested(e.target.value)}
                    className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono"
                  />
                  <input
                    type="number"
                    step="0.0001"
                    placeholder="Units Held (e.g. 124.5820)"
                    value={mUnits}
                    onChange={(e) => {
                      const val = e.target.value;
                      setMUnits(val);
                      const u = Number(val);
                      const n = Number(mNav);
                      if (u > 0 && n > 0) {
                        setMCurrent((u * n).toFixed(2));
                      }
                    }}
                    className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono"
                  />
                  <input
                    type="number"
                    step="0.0001"
                    placeholder="Market NAV (₹, auto-filled)"
                    value={mNav}
                    onChange={(e) => {
                      const val = e.target.value;
                      setMNav(val);
                      const u = Number(mUnits);
                      const n = Number(val);
                      if (u > 0 && n > 0) {
                        setMCurrent((u * n).toFixed(2));
                      }
                    }}
                    className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono"
                  />
                  <input
                    type="number"
                    required
                    placeholder="Current Value (₹, auto from Units×NAV)"
                    value={mCurrent}
                    onChange={(e) => setMCurrent(e.target.value)}
                    className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono"
                  />
                  <input
                    type="number"
                    placeholder="Monthly SIP (₹, optional)"
                    value={mSip}
                    onChange={(e) => setMSip(e.target.value)}
                    className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono"
                  />
                  <input
                    type="number"
                    step="0.1"
                    placeholder="Verified XIRR % (optional)"
                    value={mXirr}
                    onChange={(e) => setMXirr(e.target.value)}
                    className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono"
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    {mSchemeCode
                      ? `Linked AMFI Scheme #${mSchemeCode}${mNavDate ? ` · NAV date ${formatDateDDMMYYYY(mNavDate)}` : ''}`
                      : 'Tip: Search and link a scheme above to automatically fetch today’s market NAV.'}
                  </span>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setShowManualForm(false)}
                      className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="px-4 py-1.5 rounded-lg bg-emerald-600 text-white font-semibold"
                    >
                      Save Holding
                    </button>
                  </div>
                </div>
              </form>
            )}

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                    <th className="py-2.5 pr-4 font-medium">Scheme &amp; Platform</th>
                    <th className="py-2.5 px-3 font-medium text-right">Units &amp; Live NAV</th>
                    <th className="py-2.5 px-3 font-medium text-right">Invested</th>
                    <th className="py-2.5 px-3 font-medium text-right">Current Value</th>
                    <th className="py-2.5 px-3 font-medium text-right">Abs Return</th>
                    <th className="py-2.5 px-3 font-medium text-right">XIRR</th>
                    <th className="py-2.5 pl-3 font-medium text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {db.mutualFunds.length === 0 && (
                    <tr>
                      <td colSpan={7} className="py-8 text-center text-slate-500 dark:text-slate-400">
                        No mutual fund holdings recorded yet. Upload a screenshot or add a holding with units above.
                      </td>
                    </tr>
                  )}
                  {db.mutualFunds.map((fund) => {
                    const gain = fund.currentValue - fund.investedAmount;
                    const pct =
                      fund.investedAmount > 0
                        ? ((gain / fund.investedAmount) * 100).toFixed(2)
                        : '0.00';
                    const isRowEditing = editingFundId === fund.id;
                    return (
                      <tr key={fund.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30 align-top">
                        <td className="py-3 pr-4">
                          <div className="font-semibold text-slate-900 dark:text-slate-100">
                            {fund.schemeName}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                            {fund.amcName} · {fund.platform} · {fund.assetClass}
                            {fund.schemeCode ? ` · #${fund.schemeCode}` : ''}
                            {fund.sipAmount > 0 && ` · SIP ${formatINR(fund.sipAmount, false, masked)}`}
                          </div>
                          {isRowEditing && (
                            <div className="mt-2.5 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-2.5">
                              <div className="grid grid-cols-2 gap-2">
                                <div>
                                  <label className="text-[11px] text-slate-500 block mb-1">
                                    Units Held
                                  </label>
                                  <input
                                    type="number"
                                    step="0.0001"
                                    value={editUnitsVal}
                                    onChange={(e) => setEditUnitsVal(e.target.value)}
                                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono"
                                  />
                                </div>
                                <div>
                                  <label className="text-[11px] text-slate-500 block mb-1">
                                    Invested (₹)
                                  </label>
                                  <input
                                    type="number"
                                    value={editInvestedVal}
                                    onChange={(e) => setEditInvestedVal(e.target.value)}
                                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono"
                                  />
                                </div>
                              </div>
                              <div className="flex gap-2">
                                <input
                                  type="text"
                                  value={editSchemeQuery}
                                  onChange={(e) => setEditSchemeQuery(e.target.value)}
                                  placeholder="Search scheme to link market NAV..."
                                  className="flex-1 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                                />
                                <button
                                  type="button"
                                  onClick={() => handleSearchSchemes(editSchemeQuery, true)}
                                  className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 font-medium"
                                >
                                  Find
                                </button>
                              </div>
                              {editSchemeResults.length > 0 && (
                                <div className="max-h-32 overflow-y-auto rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 divide-y divide-slate-100 dark:divide-slate-800">
                                  {editSchemeResults.map((opt) => (
                                    <button
                                      key={opt.schemeCode}
                                      type="button"
                                      onClick={() => {
                                        setEditSchemeCodeVal(opt.schemeCode);
                                        setEditSchemeQuery(opt.schemeName);
                                        setEditSchemeResults([]);
                                      }}
                                      className="w-full text-left px-2.5 py-1.5 hover:bg-emerald-50 dark:hover:bg-emerald-950/30 flex justify-between gap-2"
                                    >
                                      <span className="truncate">{opt.schemeName}</span>
                                      <span className="font-mono text-slate-400">#{opt.schemeCode}</span>
                                    </button>
                                  ))}
                                </div>
                              )}
                              <div className="flex items-center justify-end gap-2">
                                <button
                                  type="button"
                                  onClick={() => setEditingFundId(null)}
                                  className="px-2.5 py-1 text-slate-500"
                                >
                                  Cancel
                                </button>
                                <button
                                  type="button"
                                  onClick={async () => {
                                    const nextUnits = editUnitsVal ? Number(editUnitsVal) : null;
                                    const nextInvested = Math.max(0, Number(editInvestedVal) || fund.investedAmount);
                                    let nextNav = fund.nav;
                                    let nextNavDate = fund.navDate || null;
                                    let nextNavSource = fund.navSource || 'manual';
                                    const targetCode = editSchemeCodeVal ?? fund.schemeCode ?? null;

                                    if (targetCode && authToken) {
                                      try {
                                        const res = await fetch('/api/mf/nav/batch', {
                                          method: 'POST',
                                          headers: {
                                            'Content-Type': 'application/json',
                                            Authorization: `Bearer ${authToken}`,
                                          },
                                          body: JSON.stringify({
                                            items: [{ id: fund.id, schemeCode: targetCode }],
                                          }),
                                        });
                                        if (res.ok) {
                                          const data = await res.json();
                                          const m = data.results?.[0];
                                          if (m?.found) {
                                            nextNav = m.nav;
                                            nextNavDate = m.navDate;
                                            nextNavSource = 'market_api';
                                          }
                                        }
                                      } catch {
                                        // Keep existing NAV if fetch fails
                                      }
                                    }

                                    const nextCurrent =
                                      nextUnits && nextUnits > 0 && nextNav && nextNav > 0
                                        ? Number((nextUnits * nextNav).toFixed(2))
                                        : fund.currentValue;

                                    const nextList = db.mutualFunds.map((item) =>
                                      item.id === fund.id
                                        ? {
                                            ...item,
                                            units: nextUnits,
                                            investedAmount: nextInvested,
                                            schemeCode: targetCode,
                                            nav: nextNav,
                                            navDate: nextNavDate,
                                            navSource: nextNavSource,
                                            currentValue: nextCurrent,
                                            lastVerifiedAt: getTodayISO(),
                                            updatedAt: new Date().toISOString(),
                                          }
                                        : item
                                    );
                                    onUpdateMutualFunds?.(nextList);
                                    setEditingFundId(null);
                                  }}
                                  className="px-3 py-1 rounded-lg bg-emerald-600 text-white font-semibold"
                                >
                                  Save &amp; Price
                                </button>
                              </div>
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                          <div>
                            {typeof fund.units === 'number' && fund.units > 0
                              ? `${fund.units.toFixed(4)} u`
                              : '—'}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            {typeof fund.nav === 'number' && fund.nav > 0
                              ? `₹${fund.nav.toFixed(2)} ${fund.navSource === 'market_api' ? '· Live' : ''}`
                              : 'No NAV'}
                          </div>
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                          {formatINR(fund.investedAmount, false, masked)}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                          <div>{formatINR(fund.currentValue, false, masked)}</div>
                          {fund.navDate && (
                            <div className="text-[10px] font-normal text-slate-400">
                              {formatDateDDMMYYYY(fund.navDate)}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums">
                          <span
                            className={
                              gain >= 0
                                ? 'text-emerald-700 dark:text-emerald-400 font-semibold'
                                : 'text-rose-600 dark:text-rose-400 font-semibold'
                            }
                          >
                            {gain >= 0 ? '+' : ''}
                            {pct}%
                          </span>
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-400">
                          {fund.xirrIsVerified && fund.xirrPct !== null ? (
                            <span className="text-emerald-700 dark:text-emerald-400 font-medium">
                              {fund.xirrPct}% (Verified)
                            </span>
                          ) : (
                            <span className="text-[11px] text-slate-400">Incomplete data</span>
                          )}
                        </td>
                        <td className="py-3 pl-3 text-right">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingFundId(isRowEditing ? null : fund.id);
                                setEditUnitsVal(fund.units !== null ? String(fund.units) : '');
                                setEditInvestedVal(String(fund.investedAmount));
                                setEditSchemeCodeVal(fund.schemeCode ?? null);
                                setEditSchemeQuery(fund.schemeName);
                                setEditSchemeResults([]);
                              }}
                              className="p-1.5 rounded-lg text-slate-500 hover:text-emerald-600"
                              title="Edit units & link market scheme"
                            >
                              <Link2 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeleteFund(fund.id)}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600"
                              title="Remove fund"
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

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <section className="lg:col-span-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-3">
                Equity vs Debt vs Hybrid
              </h3>
              <DonutChart
                slices={assetSlices}
                centerLabel="Mutual Funds"
                centerValue={formatINRCompact(portfolioStats.mfValue, masked)}
                masked={masked}
              />
            </section>

            <section className="lg:col-span-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-3">
                AMC-Wise Distribution
              </h3>
              <DonutChart
                slices={amcSlices}
                centerLabel="AMCs"
                centerValue={`${amcSlices.length} Houses`}
                masked={masked}
              />
            </section>
          </div>

          {snapshotTrend.length > 0 && (
            <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-2">
                Historical Growth Snapshots
              </h3>
              <TrendLineChart
                points={snapshotTrend}
                primaryLabel="Market Value"
                secondaryLabel="Invested Capital"
                masked={masked}
              />
            </section>
          )}
        </>
      )}

      {/* TAB: SIP PLANNER & CALCULATOR */}
      {subTab === 'sip' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <section className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-4">
            <div>
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Actual vs Planned Monthly SIPs
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Track monthly SIP execution for {formatMonthLabel(currentMonth)}
              </p>
            </div>

            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {db.sipRecords.map((sip) => {
                const executed = sip.executedMonths.includes(currentMonth);
                return (
                  <div key={sip.id} className="py-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {sip.schemeName}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                        Day {sip.plannedDay} · Step-up {sip.stepUpPct}%/yr ·{' '}
                        {formatINR(sip.monthlyAmount, false, masked)}/mo
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onToggleSipMonth(sip.id, currentMonth)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium shrink-0 transition-colors ${
                        executed
                          ? 'bg-emerald-600 text-white'
                          : 'border border-amber-300 dark:border-amber-800 text-amber-700 dark:text-amber-400'
                      }`}
                    >
                      {executed ? 'Executed' : 'Mark Paid'}
                    </button>
                  </div>
                );
              })}
              {db.sipRecords.length === 0 && (
                <p className="text-xs text-slate-500 py-4">No active SIP mandates configured.</p>
              )}
            </div>
          </section>

          <section className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Stepped-Up SIP Wealth Calculator (Projection)
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Simulate long-term corpus growth with annual SIP step-up
                </p>
              </div>
              {onOpenCalculators && (
                <button
                  type="button"
                  onClick={onOpenCalculators}
                  className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shrink-0"
                >
                  Open All 16 Calculators
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div>
                <label className="text-slate-500 block mb-1">Monthly SIP (₹)</label>
                <input
                  type="number"
                  min={500}
                  step={500}
                  value={calcSip}
                  onChange={(e) => setCalcSip(Math.max(500, Number(e.target.value)))}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                />
              </div>
              <div>
                <label className="text-slate-500 block mb-1">Expected CAGR (%)</label>
                <input
                  type="number"
                  min={1}
                  max={30}
                  step={0.5}
                  value={calcReturn}
                  onChange={(e) => setCalcReturn(Math.max(1, Number(e.target.value)))}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                />
              </div>
              <div>
                <label className="text-slate-500 block mb-1">Horizon (Years)</label>
                <input
                  type="number"
                  min={1}
                  max={40}
                  value={calcYears}
                  onChange={(e) => setCalcYears(Math.max(1, Math.min(40, Number(e.target.value))))}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                />
              </div>
              <div>
                <label className="text-slate-500 block mb-1">Annual Step-Up (%)</label>
                <input
                  type="number"
                  min={0}
                  max={50}
                  value={calcStepUp}
                  onChange={(e) => setCalcStepUp(Math.max(0, Number(e.target.value)))}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-4 p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50">
              <div>
                <div className="text-xs text-slate-500">Total Invested</div>
                <div className="text-base font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
                  {formatINRCompact(sipProjection.totalInvested, masked)}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500">Est. Wealth Gain</div>
                <div className="text-base font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400 mt-0.5">
                  +{formatINRCompact(sipProjection.estimatedGain, masked)}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500">Projected Corpus</div>
                <div className="text-base font-bold font-mono tabular-nums text-sky-700 dark:text-sky-400 mt-0.5">
                  {formatINRCompact(sipProjection.estimatedCorpus, masked)}
                </div>
              </div>
            </div>

            <TrendLineChart
              points={sipProjection.yearlyPoints.map((pt) => ({
                label: `Yr ${pt.year}`,
                primary: pt.value,
                secondary: pt.invested,
              }))}
              primaryLabel="Estimated Value"
              secondaryLabel="Invested Amount"
              masked={masked}
            />
          </section>
        </div>
      )}
    </div>
  );
}
