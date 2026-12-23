import { useMemo, useState } from 'react';
import {
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  Milk,
  Pencil,
  Phone,
  Plus,
  Sparkles,
  Store,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';
import type {
  CreditKhataEntry,
  CreditKhataItem,
  CreditKhataSettlement,
  SmartMoneyDatabase,
  Transaction,
} from '../types/finance';
import {
  createId,
  formatDateDDMMYYYY,
  formatINR,
  formatINRCompact,
  formatMonthLabel,
  getCurrentMonthKey,
  getTodayISO,
} from '../utils/formatters';

interface MonthlyCreditViewProps {
  db: SmartMoneyDatabase;
  masked: boolean;
  onUpdateDatabase: (updater: (prev: SmartMoneyDatabase) => SmartMoneyDatabase) => void;
}

const ITEM_PRESETS: Array<{
  itemName: string;
  vendorName: string;
  unit: string;
  defaultQty: number;
  unitPrice: number;
}> = [
  { itemName: 'Milk', vendorName: 'Local Dairy', unit: 'L', defaultQty: 1, unitPrice: 70 },
  { itemName: 'Water Jar', vendorName: 'RO Water Supplier', unit: 'jar', defaultQty: 1, unitPrice: 30 },
  { itemName: 'Newspaper', vendorName: 'News Agency', unit: 'qty', defaultQty: 1, unitPrice: 6 },
  { itemName: 'Tiffin', vendorName: 'Tiffin Service', unit: 'plate', defaultQty: 1, unitPrice: 120 },
  { itemName: 'Vegetables', vendorName: 'Sabzi Vendor', unit: 'kg', defaultQty: 1, unitPrice: 80 },
  { itemName: 'Kirana / Grocery', vendorName: 'General Store', unit: 'qty', defaultQty: 1, unitPrice: 150 },
];

const PAYMENT_MODES: CreditKhataSettlement['mode'][] = [
  'UPI',
  'Cash',
  'Bank Transfer',
  'Card',
  'Other',
];

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const QUICK_QTYS = [0, 0.5, 1, 1.5, 2, 3];

function shiftMonthKey(monthKey: string, delta: number): string {
  const [y, m] = monthKey.split('-').map(Number);
  const d = new Date(y || 2026, (m || 1) - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function getDaysInMonth(monthKey: string): number {
  const [y, m] = monthKey.split('-').map(Number);
  return new Date(y || 2026, m || 1, 0).getDate();
}

function getMondayStartOffset(monthKey: string): number {
  const [y, m] = monthKey.split('-').map(Number);
  const day = new Date(y || 2026, (m || 1) - 1, 1).getDay(); // 0=Sun..6=Sat
  return day === 0 ? 6 : day - 1;
}

function formatQty(qty: number): string {
  return Number.isInteger(qty) ? String(qty) : qty.toFixed(2).replace(/\.?0+$/, '');
}

export function MonthlyCreditView({
  db,
  masked,
  onUpdateDatabase,
}: MonthlyCreditViewProps) {
  const userId = db.users[0]?.id || 'usr_local_owner';
  const todayISO = getTodayISO();
  const currentMonthKey = getCurrentMonthKey();

  const items = useMemo(() => db.creditKhataItems || [], [db.creditKhataItems]);
  const entries = useMemo(() => db.creditKhataEntries || [], [db.creditKhataEntries]);
  const settlements = useMemo(() => db.creditKhataSettlements || [], [db.creditKhataSettlements]);

  const [monthKey, setMonthKey] = useState(currentMonthKey);
  const [selectedItemId, setSelectedItemId] = useState<string>('__all__');
  const [statusBanner, setStatusBanner] = useState('');
  const [confirmDeleteItemId, setConfirmDeleteItemId] = useState<string | null>(null);

  // Add/Edit Item modal
  const [showItemModal, setShowItemModal] = useState(false);
  const [editingItem, setEditingItem] = useState<CreditKhataItem | null>(null);
  const [itemName, setItemName] = useState('');
  const [vendorName, setVendorName] = useState('');
  const [vendorPhone, setVendorPhone] = useState('');
  const [itemUnit, setItemUnit] = useState('L');
  const [defaultQty, setDefaultQty] = useState('1');
  const [unitPrice, setUnitPrice] = useState('70');
  const [itemNotes, setItemNotes] = useState('');
  const [itemError, setItemError] = useState('');

  // Daily entry modal
  const [editingDay, setEditingDay] = useState<{ item: CreditKhataItem; date: string } | null>(null);
  const [dayQty, setDayQty] = useState('1');
  const [dayPrice, setDayPrice] = useState('70');
  const [dayNote, setDayNote] = useState('');

  // Monthly settlement modal
  const [settlingItem, setSettlingItem] = useState<CreditKhataItem | null>(null);
  const [settleAmount, setSettleAmount] = useState('');
  const [settleDate, setSettleDate] = useState(todayISO);
  const [settleMode, setSettleMode] = useState<CreditKhataSettlement['mode']>('UPI');
  const [settleNote, setSettleNote] = useState('');
  const [settleRecordTx, setSettleRecordTx] = useState(false);
  const [settleAccountId, setSettleAccountId] = useState('');
  const [settleError, setSettleError] = useState('');

  // Ensure selectedItemId always points to an existing item or __all__
  const effectiveSelectedId =
    selectedItemId === '__all__'
      ? '__all__'
      : items.some((i) => i.id === selectedItemId)
        ? selectedItemId
        : items[0]?.id || '__all__';

  const selectedItem =
    effectiveSelectedId === '__all__'
      ? null
      : items.find((i) => i.id === effectiveSelectedId) || null;

  const entryMap = useMemo(() => {
    const map = new Map<string, CreditKhataEntry>();
    for (const e of entries) {
      map.set(`${e.itemId}__${e.date}`, e);
    }
    return map;
  }, [entries]);

  const monthStatsByItem = useMemo(() => {
    const stats = new Map<
      string,
      {
        deliveredDays: number;
        skippedDays: number;
        totalQty: number;
        totalAmount: number;
        paidAmount: number;
        balanceDue: number;
        monthSettlements: CreditKhataSettlement[];
        priorBalanceDue: number;
      }
    >();

    for (const item of items) {
      const itemEntries = entries.filter((e) => e.itemId === item.id);
      const itemSettlements = settlements.filter((s) => s.itemId === item.id);

      let deliveredDays = 0;
      let skippedDays = 0;
      let totalQty = 0;
      let totalAmount = 0;
      let priorBilled = 0;

      for (const e of itemEntries) {
        if (e.date.startsWith(monthKey)) {
          if (e.qty > 0) {
            deliveredDays += 1;
            totalQty += e.qty;
            totalAmount += e.amount;
          } else {
            skippedDays += 1;
          }
        } else if (e.date.slice(0, 7) < monthKey) {
          priorBilled += e.amount;
        }
      }

      const monthSettlements = itemSettlements.filter((s) => s.monthKey === monthKey);
      const paidAmount = monthSettlements.reduce((sum, s) => sum + s.paidAmount, 0);
      const priorPaid = itemSettlements
        .filter((s) => s.monthKey < monthKey)
        .reduce((sum, s) => sum + s.paidAmount, 0);

      totalQty = Math.round(totalQty * 100) / 100;
      totalAmount = Math.round(totalAmount * 100) / 100;
      const balanceDue = Math.max(0, Math.round((totalAmount - paidAmount) * 100) / 100);
      const priorBalanceDue = Math.max(0, Math.round((priorBilled - priorPaid) * 100) / 100);

      stats.set(item.id, {
        deliveredDays,
        skippedDays,
        totalQty,
        totalAmount,
        paidAmount: Math.round(paidAmount * 100) / 100,
        balanceDue,
        monthSettlements,
        priorBalanceDue,
      });
    }
    return stats;
  }, [items, entries, settlements, monthKey]);

  const monthTotals = useMemo(() => {
    let billed = 0;
    let paid = 0;
    let pending = 0;
    let priorPending = 0;
    for (const s of monthStatsByItem.values()) {
      billed += s.totalAmount;
      paid += s.paidAmount;
      pending += s.balanceDue;
      priorPending += s.priorBalanceDue;
    }
    return {
      billed: Math.round(billed * 100) / 100,
      paid: Math.round(paid * 100) / 100,
      pending: Math.round(pending * 100) / 100,
      priorPending: Math.round(priorPending * 100) / 100,
    };
  }, [monthStatsByItem]);

  const daysInMonth = getDaysInMonth(monthKey);
  const startOffset = getMondayStartOffset(monthKey);

  // Build day cells for either the selected item or aggregate across all items
  const calendarDays = useMemo(() => {
    const list: Array<{
      day: number;
      date: string;
      qty: number;
      amount: number;
      hasEntry: boolean;
      isSkipped: boolean;
      note?: string;
      itemCount: number;
    }> = [];

    for (let day = 1; day <= daysInMonth; day++) {
      const date = `${monthKey}-${String(day).padStart(2, '0')}`;
      if (selectedItem) {
        const e = entryMap.get(`${selectedItem.id}__${date}`);
        list.push({
          day,
          date,
          qty: e ? e.qty : 0,
          amount: e ? e.amount : 0,
          hasEntry: Boolean(e),
          isSkipped: Boolean(e && e.qty === 0),
          note: e?.note,
          itemCount: e && e.qty > 0 ? 1 : 0,
        });
      } else {
        let dayAmt = 0;
        let itemCount = 0;
        let anyEntry = false;
        let allSkipped = true;
        for (const item of items) {
          const e = entryMap.get(`${item.id}__${date}`);
          if (e) {
            anyEntry = true;
            if (e.qty > 0) {
              dayAmt += e.amount;
              itemCount += 1;
              allSkipped = false;
            }
          }
        }
        list.push({
          day,
          date,
          qty: itemCount,
          amount: Math.round(dayAmt * 100) / 100,
          hasEntry: anyEntry,
          isSkipped: anyEntry && allSkipped,
          itemCount,
        });
      }
    }
    return list;
  }, [daysInMonth, monthKey, selectedItem, items, entryMap]);

  const openAddItemModal = (preset?: (typeof ITEM_PRESETS)[number]) => {
    setEditingItem(null);
    setItemName(preset?.itemName || '');
    setVendorName(preset?.vendorName || '');
    setVendorPhone('');
    setItemUnit(preset?.unit || 'L');
    setDefaultQty(String(preset?.defaultQty ?? 1));
    setUnitPrice(String(preset?.unitPrice ?? 70));
    setItemNotes('');
    setItemError('');
    setShowItemModal(true);
  };

  const openEditItemModal = (item: CreditKhataItem) => {
    setEditingItem(item);
    setItemName(item.itemName);
    setVendorName(item.vendorName);
    setVendorPhone(item.vendorPhone || '');
    setItemUnit(item.unit);
    setDefaultQty(String(item.defaultQty));
    setUnitPrice(String(item.unitPrice));
    setItemNotes(item.notes || '');
    setItemError('');
    setShowItemModal(true);
  };

  const handleSaveItem = (e: React.FormEvent) => {
    e.preventDefault();
    const name = itemName.trim();
    const vendor = vendorName.trim();
    const qty = Number(defaultQty);
    const price = Number(unitPrice);
    if (!name || !vendor) {
      setItemError('Please enter both item name and vendor name.');
      return;
    }
    if (!Number.isFinite(qty) || qty <= 0) {
      setItemError('Default quantity must be greater than 0.');
      return;
    }
    if (!Number.isFinite(price) || price < 0) {
      setItemError('Enter a valid unit price.');
      return;
    }
    const now = new Date().toISOString();

    if (editingItem) {
      onUpdateDatabase((prev) => ({
        ...prev,
        isDemoData: false,
        creditKhataItems: (prev.creditKhataItems || []).map((i) =>
          i.id === editingItem.id
            ? {
                ...i,
                itemName: name,
                vendorName: vendor,
                vendorPhone: vendorPhone.trim() || undefined,
                unit: itemUnit.trim() || 'qty',
                defaultQty: Math.round(qty * 100) / 100,
                unitPrice: Math.round(price * 100) / 100,
                notes: itemNotes.trim() || undefined,
                updatedAt: now,
              }
            : i
        ),
      }));
      setStatusBanner(`Updated "${name}" (${vendor}).`);
    } else {
      const newItem: CreditKhataItem = {
        id: createId('khata'),
        userId,
        itemName: name,
        vendorName: vendor,
        vendorPhone: vendorPhone.trim() || undefined,
        unit: itemUnit.trim() || 'qty',
        defaultQty: Math.round(qty * 100) / 100,
        unitPrice: Math.round(price * 100) / 100,
        isActive: true,
        notes: itemNotes.trim() || undefined,
        createdAt: now,
        updatedAt: now,
      };
      onUpdateDatabase((prev) => ({
        ...prev,
        isDemoData: false,
        creditKhataItems: [...(prev.creditKhataItems || []), newItem],
      }));
      setSelectedItemId(newItem.id);
      setStatusBanner(`Added "${name}" to your monthly credit calendar.`);
    }
    setShowItemModal(false);
  };

  const handleDeleteItem = (item: CreditKhataItem) => {
    onUpdateDatabase((prev) => ({
      ...prev,
      isDemoData: false,
      creditKhataItems: (prev.creditKhataItems || []).filter((i) => i.id !== item.id),
      creditKhataEntries: (prev.creditKhataEntries || []).filter((e) => e.itemId !== item.id),
      creditKhataSettlements: (prev.creditKhataSettlements || []).filter((s) => s.itemId !== item.id),
    }));
    setConfirmDeleteItemId(null);
    if (selectedItemId === item.id) setSelectedItemId('__all__');
    setStatusBanner(`Removed "${item.itemName}" and its history.`);
  };

  const openDayModal = (item: CreditKhataItem, date: string) => {
    const existing = entryMap.get(`${item.id}__${date}`);
    setEditingDay({ item, date });
    setDayQty(existing ? String(existing.qty) : String(item.defaultQty));
    setDayPrice(existing ? String(existing.unitPrice) : String(item.unitPrice));
    setDayNote(existing?.note || '');
  };

  const handleSaveDayEntry = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingDay) return;
    const qty = Math.max(0, Number(dayQty) || 0);
    const price = Math.max(0, Number(dayPrice) || 0);
    const amount = Math.round(qty * price * 100) / 100;
    const { item, date } = editingDay;

    onUpdateDatabase((prev) => {
      const existingList = prev.creditKhataEntries || [];
      const idx = existingList.findIndex((x) => x.itemId === item.id && x.date === date);
      const nextEntry: CreditKhataEntry = {
        id: idx >= 0 ? existingList[idx].id : createId('ke'),
        itemId: item.id,
        date,
        qty: Math.round(qty * 100) / 100,
        unitPrice: Math.round(price * 100) / 100,
        amount,
        note: dayNote.trim() || undefined,
      };
      const updated =
        idx >= 0
          ? existingList.map((x, i) => (i === idx ? nextEntry : x))
          : [...existingList, nextEntry];
      return {
        ...prev,
        isDemoData: false,
        creditKhataEntries: updated,
      };
    });

    setEditingDay(null);
  };

  const handleClearDayEntry = () => {
    if (!editingDay) return;
    const { item, date } = editingDay;
    onUpdateDatabase((prev) => ({
      ...prev,
      isDemoData: false,
      creditKhataEntries: (prev.creditKhataEntries || []).filter(
        (x) => !(x.itemId === item.id && x.date === date)
      ),
    }));
    setEditingDay(null);
  };

  const handleMarkToday = (item: CreditKhataItem) => {
    const todayMonth = todayISO.slice(0, 7);
    if (monthKey !== todayMonth) setMonthKey(todayMonth);
    const existing = entryMap.get(`${item.id}__${todayISO}`);
    const qty = existing ? existing.qty + item.defaultQty : item.defaultQty;
    const price = existing ? existing.unitPrice : item.unitPrice;
    const amount = Math.round(qty * price * 100) / 100;

    onUpdateDatabase((prev) => {
      const list = prev.creditKhataEntries || [];
      const idx = list.findIndex((x) => x.itemId === item.id && x.date === todayISO);
      const nextEntry: CreditKhataEntry = {
        id: idx >= 0 ? list[idx].id : createId('ke'),
        itemId: item.id,
        date: todayISO,
        qty: Math.round(qty * 100) / 100,
        unitPrice: Math.round(price * 100) / 100,
        amount,
        note: existing?.note,
      };
      return {
        ...prev,
        isDemoData: false,
        creditKhataEntries:
          idx >= 0 ? list.map((x, i) => (i === idx ? nextEntry : x)) : [...list, nextEntry],
      };
    });
    setStatusBanner(
      `Logged ${formatQty(qty)} ${item.unit} of ${item.itemName} for today (${formatINR(amount)}).`
    );
  };

  const handleFillMonth = (item: CreditKhataItem) => {
    const isCurrentMonth = monthKey === currentMonthKey;
    const lastDay = isCurrentMonth ? Math.min(daysInMonth, Number(todayISO.slice(8, 10)) || daysInMonth) : daysInMonth;
    let addedCount = 0;

    onUpdateDatabase((prev) => {
      const list = prev.creditKhataEntries || [];
      const existingDates = new Set(
        list.filter((e) => e.itemId === item.id && e.date.startsWith(monthKey)).map((e) => e.date)
      );
      const newEntries: CreditKhataEntry[] = [];
      for (let d = 1; d <= lastDay; d++) {
        const date = `${monthKey}-${String(d).padStart(2, '0')}`;
        if (existingDates.has(date)) continue;
        newEntries.push({
          id: createId('ke'),
          itemId: item.id,
          date,
          qty: item.defaultQty,
          unitPrice: item.unitPrice,
          amount: Math.round(item.defaultQty * item.unitPrice * 100) / 100,
        });
      }
      addedCount = newEntries.length;
      if (addedCount === 0) return prev;
      return {
        ...prev,
        isDemoData: false,
        creditKhataEntries: [...list, ...newEntries],
      };
    });

    setStatusBanner(
      addedCount > 0
        ? `Filled ${addedCount} empty day(s) for ${item.itemName} in ${formatMonthLabel(monthKey)}.`
        : `All days up to ${isCurrentMonth ? 'today' : 'month end'} already have entries.`
    );
  };

  const openSettleModal = (item: CreditKhataItem) => {
    const st = monthStatsByItem.get(item.id);
    setSettlingItem(item);
    setSettleAmount(String(st?.balanceDue || 0));
    setSettleDate(todayISO);
    setSettleMode('UPI');
    setSettleNote(`${formatMonthLabel(monthKey)} ${item.itemName} bill`);
    setSettleAccountId(db.bankAccounts[0]?.id || '');
    setSettleRecordTx(db.bankAccounts.length > 0);
    setSettleError('');
  };

  const handleSaveSettlement = (e: React.FormEvent) => {
    e.preventDefault();
    if (!settlingItem) return;
    const paidAmt = Number(settleAmount);
    if (!Number.isFinite(paidAmt) || paidAmt <= 0) {
      setSettleError('Enter a valid settlement amount greater than 0.');
      return;
    }
    const st = monthStatsByItem.get(settlingItem.id);
    const now = new Date().toISOString();
    const settlement: CreditKhataSettlement = {
      id: createId('ks'),
      itemId: settlingItem.id,
      monthKey,
      totalQty: st?.totalQty || 0,
      totalAmount: st?.totalAmount || paidAmt,
      paidAmount: Math.round(paidAmt * 100) / 100,
      paidDate: settleDate || todayISO,
      mode: settleMode,
      accountId: settleRecordTx && settleAccountId ? settleAccountId : undefined,
      note: settleNote.trim() || undefined,
    };

    const newTx: Transaction | null =
      settleRecordTx && settleAccountId
        ? {
            id: createId('tx'),
            userId,
            accountId: settleAccountId,
            type: 'debit',
            amount: Math.round(paidAmt * 100) / 100,
            date: settleDate || todayISO,
            time: new Date().toTimeString().slice(0, 5),
            channel: settleMode === 'UPI' ? 'UPI' : settleMode === 'Bank Transfer' ? 'BANK_TRANSFER' : 'MANUAL',
            merchant: `${settlingItem.vendorName} (${settlingItem.itemName})`,
            description:
              settleNote.trim() ||
              `Monthly credit settlement for ${settlingItem.itemName} (${formatMonthLabel(monthKey)})`,
            category: 'Groceries',
            source: 'manual',
            isReconciled: true,
            accountScope: 'personal',
            reimbursementStatus: 'none',
            createdAt: now,
            updatedAt: now,
          }
        : null;

    onUpdateDatabase((prev) => ({
      ...prev,
      isDemoData: false,
      creditKhataSettlements: [...(prev.creditKhataSettlements || []), settlement],
      transactions: newTx ? [newTx, ...prev.transactions] : prev.transactions,
      bankAccounts: newTx
        ? prev.bankAccounts.map((acc) => {
            if (acc.id !== settleAccountId) return acc;
            const isCard = acc.accountType === 'credit_card';
            const nextBal = isCard ? acc.balance + paidAmt : acc.balance - paidAmt;
            return { ...acc, balance: Math.round(nextBal * 100) / 100, updatedAt: now };
          })
        : prev.bankAccounts,
    }));

    setStatusBanner(
      `Settled ${formatINR(paidAmt)} for ${settlingItem.itemName} (${formatMonthLabel(monthKey)})${
        newTx ? ' and logged transaction.' : '.'
      }`
    );
    setSettlingItem(null);
  };

  const handleDeleteSettlement = (settlementId: string) => {
    onUpdateDatabase((prev) => ({
      ...prev,
      isDemoData: false,
      creditKhataSettlements: (prev.creditKhataSettlements || []).filter(
        (s) => s.id !== settlementId
      ),
    }));
    setStatusBanner('Removed settlement entry.');
  };

  const handleExportCsv = () => {
    const rows = [
      ['Date', 'Item', 'Vendor', 'Qty', 'Unit', 'Unit Price (INR)', 'Amount (INR)', 'Note'],
      ...entries
        .filter((e) => e.date.startsWith(monthKey))
        .sort((a, b) => a.date.localeCompare(b.date))
        .map((e) => {
          const item = items.find((i) => i.id === e.itemId);
          return [
            formatDateDDMMYYYY(e.date),
            `"${(item?.itemName || 'Item').replace(/"/g, '""')}"`,
            `"${(item?.vendorName || '').replace(/"/g, '""')}"`,
            String(e.qty),
            `"${item?.unit || ''}"`,
            String(e.unitPrice),
            String(e.amount),
            `"${(e.note || '').replace(/"/g, '""')}"`,
          ];
        }),
    ];
    const csv = rows.map((r) => r.join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `smartmoney_monthly_credit_${monthKey}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const selectedItemStats = selectedItem ? monthStatsByItem.get(selectedItem.id) : null;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <CalendarDays className="w-5 h-5 text-sky-600 dark:text-sky-400" />
            Daily Credit (Khata) &amp; Monthly Settlement
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Track daily milk, water jars, newspaper, tiffin, or kirana bought on credit in a monthly calendar and settle monthly
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => openAddItemModal()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full nd-nav-active text-xs font-semibold shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Credit Item
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={entries.filter((e) => e.date.startsWith(monthKey)).length === 0}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold disabled:opacity-40 shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            Export Month CSV
          </button>
        </div>
      </div>

      {statusBanner && (
        <div className="text-xs text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 rounded-xl px-4 py-3 flex items-center justify-between gap-2">
          <span>{statusBanner}</span>
          <button
            type="button"
            onClick={() => setStatusBanner('')}
            className="font-semibold hover:underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Hero Summary + Month Selector */}
      <section className="sky-hero-card rounded-[28px] p-5 sm:p-6 border border-white/60 dark:border-white/10 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="text-xs font-medium text-slate-600 dark:text-slate-300">
              {formatMonthLabel(monthKey)} Credit Bill Total
            </div>
            <div className="mt-1 text-3xl sm:text-4xl font-bold font-mono tabular-nums text-slate-900 dark:text-white tracking-tight">
              {formatINR(monthTotals.billed, false, masked)}
            </div>
          </div>

          <div className="inline-flex items-center gap-1 p-1 rounded-full bg-white/75 dark:bg-slate-900/70 border border-white/80 dark:border-slate-700 self-start sm:self-auto">
            <button
              type="button"
              onClick={() => setMonthKey((m) => shiftMonthKey(m, -1))}
              className="p-2 rounded-full hover:bg-slate-200/70 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200"
              aria-label="Previous month"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="px-3 text-xs font-bold text-slate-900 dark:text-slate-100 min-w-[116px] text-center">
              {formatMonthLabel(monthKey)}
            </span>
            <button
              type="button"
              onClick={() => setMonthKey((m) => shiftMonthKey(m, 1))}
              className="p-2 rounded-full hover:bg-slate-200/70 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200"
              aria-label="Next month"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="rounded-2xl bg-white/75 dark:bg-slate-900/70 border border-white/80 dark:border-slate-800 p-4">
            <div className="text-[11px] font-medium text-sky-700 dark:text-sky-400">
              Month Billed
            </div>
            <div className="mt-1 text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-white">
              {formatINR(monthTotals.billed, false, masked)}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              Across {items.length} item(s)
            </div>
          </div>

          <div className="rounded-2xl bg-white/75 dark:bg-slate-900/70 border border-white/80 dark:border-slate-800 p-4">
            <div className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
              Settled (Paid)
            </div>
            <div className="mt-1 text-lg font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-300">
              {formatINR(monthTotals.paid, false, masked)}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              For {formatMonthLabel(monthKey)}
            </div>
          </div>

          <div className="rounded-2xl bg-white/75 dark:bg-slate-900/70 border border-white/80 dark:border-slate-800 p-4">
            <div className="text-[11px] font-medium text-amber-700 dark:text-amber-400">
              Balance Pending
            </div>
            <div className="mt-1 text-lg font-bold font-mono tabular-nums text-amber-700 dark:text-amber-300">
              {formatINR(monthTotals.pending, false, masked)}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              {monthTotals.priorPending > 0
                ? `+${formatINRCompact(monthTotals.priorPending, masked)} older due`
                : 'No older dues'}
            </div>
          </div>

          <div className="rounded-2xl bg-white/75 dark:bg-slate-900/70 border border-white/80 dark:border-slate-800 p-4">
            <div className="text-[11px] font-medium text-indigo-700 dark:text-indigo-400">
              Active Credit Items
            </div>
            <div className="mt-1 text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-white">
              {items.length}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              Tap any day to log
            </div>
          </div>
        </div>
      </section>

      {/* Empty State with Quick Presets */}
      {items.length === 0 ? (
        <section className="nd-card bg-white/85 dark:bg-slate-900/85 border border-slate-200/80 dark:border-slate-800 rounded-[26px] p-8 text-center space-y-5">
          <div className="w-12 h-12 rounded-2xl bg-sky-500/12 text-sky-600 dark:text-sky-400 flex items-center justify-center mx-auto">
            <Milk className="w-6 h-6" />
          </div>
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
              Start tracking daily credit purchases
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-md mx-auto">
              Add milk, water jars, newspaper, tiffin, or local kirana items with a default daily quantity and price. Log daily deliveries on the calendar and settle each month in one click.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2">
            {ITEM_PRESETS.map((preset) => (
              <button
                key={preset.itemName}
                type="button"
                onClick={() => openAddItemModal(preset)}
                className="px-3.5 py-2 rounded-full border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-sky-400 hover:text-sky-700 dark:hover:text-sky-300 transition-colors"
              >
                + {preset.itemName} (₹{preset.unitPrice}/{preset.unit})
              </button>
            ))}
          </div>
        </section>
      ) : (
        <>
          {/* Item Selector Strip */}
          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            <button
              type="button"
              onClick={() => setSelectedItemId('__all__')}
              className={`px-3.5 py-2 rounded-full text-xs font-semibold whitespace-nowrap transition-colors ${
                effectiveSelectedId === '__all__'
                  ? 'nd-nav-active shadow-xs'
                  : 'bg-white/80 dark:bg-slate-900/75 border border-slate-200/80 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-sky-400'
              }`}
            >
              All Items ({items.length})
            </button>
            {items.map((item) => {
              const st = monthStatsByItem.get(item.id);
              const isSelected = effectiveSelectedId === item.id;
              const isSettled = st && st.totalAmount > 0 && st.balanceDue === 0;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSelectedItemId(item.id)}
                  className={`px-3.5 py-2 rounded-full text-xs font-semibold whitespace-nowrap inline-flex items-center gap-2 transition-colors ${
                    isSelected
                      ? 'nd-nav-active shadow-xs'
                      : 'bg-white/80 dark:bg-slate-900/75 border border-slate-200/80 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-sky-400'
                  }`}
                >
                  <span>{item.itemName}</span>
                  <span
                    className={`font-mono tabular-nums text-[11px] ${
                      isSelected ? 'opacity-90' : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {formatINRCompact(st?.totalAmount || 0, masked)}
                  </span>
                  {isSettled && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />}
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Monthly Calendar */}
            <section className="lg:col-span-8 nd-card bg-white/85 dark:bg-slate-900/85 border border-slate-200/80 dark:border-slate-800 rounded-[26px] p-4 sm:p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                    {selectedItem
                      ? `${selectedItem.itemName} — ${formatMonthLabel(monthKey)}`
                      : `All Credit Items — ${formatMonthLabel(monthKey)}`}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {selectedItem
                      ? `${selectedItem.vendorName} · Default ${formatQty(selectedItem.defaultQty)} ${selectedItem.unit} @ ₹${selectedItem.unitPrice}/${selectedItem.unit}`
                      : 'Select an item pill above to log or edit daily quantities on the calendar'}
                  </p>
                </div>

                {selectedItem && (
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleMarkToday(selectedItem)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Today (+{formatQty(selectedItem.defaultQty)} {selectedItem.unit})
                    </button>
                    <button
                      type="button"
                      onClick={() => handleFillMonth(selectedItem)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full border border-sky-300 dark:border-sky-800 text-sky-700 dark:text-sky-300 hover:bg-sky-50 dark:hover:bg-sky-950/40 text-xs font-semibold"
                      title="Fill empty days with default quantity and price"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      Fill Month
                    </button>
                  </div>
                )}
              </div>

              {/* Weekday Headers */}
              <div className="grid grid-cols-7 gap-1.5 text-center text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                {WEEKDAYS.map((w) => (
                  <div key={w} className="py-1">
                    {w}
                  </div>
                ))}
              </div>

              {/* Calendar Grid */}
              <div className="grid grid-cols-7 gap-1.5">
                {Array.from({ length: startOffset }).map((_, idx) => (
                  <div key={`pad-${idx}`} className="min-h-[64px] sm:min-h-[76px]" />
                ))}

                {calendarDays.map((cell) => {
                  const isToday = cell.date === todayISO;
                  const isDelivered = cell.hasEntry && !cell.isSkipped && cell.amount > 0;
                  const isClickable = Boolean(selectedItem);

                  return (
                    <button
                      key={cell.date}
                      type="button"
                      disabled={!isClickable}
                      onClick={() => selectedItem && openDayModal(selectedItem, cell.date)}
                      className={`min-h-[64px] sm:min-h-[76px] rounded-2xl p-1.5 sm:p-2 flex flex-col justify-between text-left border transition-all ${
                        isToday
                          ? 'ring-2 ring-indigo-500 border-indigo-400 dark:border-indigo-500'
                          : ''
                      } ${
                        isDelivered
                          ? 'bg-emerald-50/90 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-900/70'
                          : cell.isSkipped
                            ? 'bg-slate-100/70 dark:bg-slate-800/40 border-dashed border-slate-300 dark:border-slate-700'
                            : 'bg-slate-50/60 dark:bg-slate-950/35 border-slate-200/70 dark:border-slate-800/80'
                      } ${isClickable ? 'hover:border-sky-400 cursor-pointer' : 'cursor-default'}`}
                    >
                      <div className="flex items-center justify-between w-full">
                        <span
                          className={`text-[11px] font-bold tabular-nums ${
                            isToday
                              ? 'text-indigo-700 dark:text-indigo-300'
                              : 'text-slate-700 dark:text-slate-300'
                          }`}
                        >
                          {cell.day}
                        </span>
                        {cell.note && (
                          <span className="w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0" title={cell.note} />
                        )}
                      </div>

                      <div className="mt-1 leading-tight">
                        {isDelivered ? (
                          <>
                            <div className="text-[10px] sm:text-[11px] font-bold text-emerald-700 dark:text-emerald-300 font-mono tabular-nums truncate">
                              {selectedItem
                                ? `${formatQty(cell.qty)} ${selectedItem.unit}`
                                : `${cell.itemCount} item${cell.itemCount > 1 ? 's' : ''}`}
                            </div>
                            <div className="text-[9px] sm:text-[10px] text-slate-600 dark:text-slate-300 font-mono tabular-nums truncate">
                              {formatINRCompact(cell.amount, masked)}
                            </div>
                          </>
                        ) : cell.isSkipped ? (
                          <span className="text-[10px] font-medium text-slate-400">Skip</span>
                        ) : (
                          <span className="text-[10px] text-slate-300 dark:text-slate-600">—</span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Legend */}
              <div className="flex flex-wrap items-center gap-4 pt-2 border-t border-slate-100 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-3 h-3 rounded bg-emerald-100 dark:bg-emerald-950 border border-emerald-300 dark:border-emerald-800" />
                  Delivered
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-3 h-3 rounded bg-slate-100 dark:bg-slate-800 border border-dashed border-slate-400" />
                  Skipped (0 qty)
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-amber-500" />
                  Has note
                </span>
              </div>
            </section>

            {/* Monthly Settlement / Item Summary Panel */}
            <section className="lg:col-span-4 nd-card bg-white/85 dark:bg-slate-900/85 border border-slate-200/80 dark:border-slate-800 rounded-[26px] p-5 space-y-4">
              {selectedItem && selectedItemStats ? (
                <>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                        {selectedItem.itemName}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-2 mt-0.5">
                        <span className="inline-flex items-center gap-1">
                          <Store className="w-3 h-3" />
                          {selectedItem.vendorName}
                        </span>
                        {selectedItem.vendorPhone && (
                          <span className="inline-flex items-center gap-1 font-mono">
                            <Phone className="w-3 h-3" />
                            {selectedItem.vendorPhone}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => openEditItemModal(selectedItem)}
                        className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-sky-400"
                        title="Edit item"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      {confirmDeleteItemId === selectedItem.id ? (
                        <button
                          type="button"
                          onClick={() => handleDeleteItem(selectedItem)}
                          className="px-2 py-1 rounded-lg bg-rose-600 text-white text-[10px] font-semibold"
                        >
                          Confirm
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteItemId(selectedItem.id)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600"
                          title="Delete item"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="rounded-2xl bg-slate-50 dark:bg-slate-950/50 border border-slate-200/70 dark:border-slate-800 p-4 space-y-2 text-xs">
                    <div className="flex justify-between">
                      <span className="text-slate-500 dark:text-slate-400">Delivered Days</span>
                      <span className="font-mono tabular-nums font-semibold">
                        {selectedItemStats.deliveredDays} day(s)
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500 dark:text-slate-400">Skipped Days</span>
                      <span className="font-mono tabular-nums text-slate-600 dark:text-slate-300">
                        {selectedItemStats.skippedDays} day(s)
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500 dark:text-slate-400">Total Quantity</span>
                      <span className="font-mono tabular-nums font-semibold">
                        {formatQty(selectedItemStats.totalQty)} {selectedItem.unit}
                      </span>
                    </div>
                    <div className="pt-2 border-t border-slate-200/70 dark:border-slate-800 flex justify-between text-sm font-bold">
                      <span>Month Total</span>
                      <span className="font-mono tabular-nums">
                        {formatINR(selectedItemStats.totalAmount, false, masked)}
                      </span>
                    </div>
                    <div className="flex justify-between text-emerald-700 dark:text-emerald-400">
                      <span>Paid</span>
                      <span className="font-mono tabular-nums font-semibold">
                        {formatINR(selectedItemStats.paidAmount, false, masked)}
                      </span>
                    </div>
                    <div className="flex justify-between text-amber-700 dark:text-amber-400 font-bold">
                      <span>Balance Due</span>
                      <span className="font-mono tabular-nums">
                        {formatINR(selectedItemStats.balanceDue, false, masked)}
                      </span>
                    </div>
                  </div>

                  {selectedItemStats.priorBalanceDue > 0 && (
                    <div className="text-[11px] text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 rounded-xl px-3 py-2">
                      Unpaid balance from earlier months:{' '}
                      <strong className="font-mono">
                        {formatINR(selectedItemStats.priorBalanceDue, false, masked)}
                      </strong>
                    </div>
                  )}

                  {selectedItemStats.balanceDue > 0 ? (
                    <button
                      type="button"
                      onClick={() => openSettleModal(selectedItem)}
                      className="w-full py-2.5 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      Settle {formatMonthLabel(monthKey)} ({formatINR(selectedItemStats.balanceDue, false, masked)})
                    </button>
                  ) : selectedItemStats.totalAmount > 0 ? (
                    <div className="w-full py-2.5 rounded-full bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 text-xs font-semibold flex items-center justify-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4" />
                      {formatMonthLabel(monthKey)} Fully Settled
                    </div>
                  ) : null}

                  {/* Settlement history for this month */}
                  {selectedItemStats.monthSettlements.length > 0 && (
                    <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2">
                      <div className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                        Settlement Payments
                      </div>
                      {selectedItemStats.monthSettlements.map((s) => (
                        <div
                          key={s.id}
                          className="flex items-center justify-between gap-2 text-[11px] rounded-xl bg-slate-50 dark:bg-slate-950/50 px-3 py-2"
                        >
                          <div className="min-w-0">
                            <div className="font-semibold text-slate-800 dark:text-slate-200">
                              {formatDateDDMMYYYY(s.paidDate)} · {s.mode}
                            </div>
                            {s.note && (
                              <div className="text-slate-500 truncate">{s.note}</div>
                            )}
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <span className="font-mono tabular-nums font-bold text-emerald-700 dark:text-emerald-400">
                              {formatINR(s.paidAmount, false, masked)}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleDeleteSettlement(s.id)}
                              className="text-slate-400 hover:text-rose-600"
                              title="Undo settlement"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              ) : (
                <div className="space-y-3">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                      {formatMonthLabel(monthKey)} Item Bills
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Monthly breakdown and quick settlement per vendor
                    </p>
                  </div>

                  <div className="divide-y divide-slate-100 dark:divide-slate-800">
                    {items.map((item) => {
                      const st = monthStatsByItem.get(item.id);
                      const isSettled = st && st.totalAmount > 0 && st.balanceDue === 0;
                      return (
                        <div key={item.id} className="py-3 space-y-2 text-xs">
                          <div className="flex items-start justify-between gap-2">
                            <button
                              type="button"
                              onClick={() => setSelectedItemId(item.id)}
                              className="text-left min-w-0 hover:underline"
                            >
                              <div className="font-bold text-slate-900 dark:text-slate-100 truncate">
                                {item.itemName}
                              </div>
                              <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                                {item.vendorName} · {formatQty(st?.totalQty || 0)} {item.unit} ({st?.deliveredDays || 0}d)
                              </div>
                            </button>
                            <div className="text-right shrink-0">
                              <div className="font-mono tabular-nums font-bold text-slate-900 dark:text-white">
                                {formatINR(st?.totalAmount || 0, false, masked)}
                              </div>
                              <div
                                className={`text-[10px] font-semibold ${
                                  isSettled
                                    ? 'text-emerald-600 dark:text-emerald-400'
                                    : st && st.balanceDue > 0
                                      ? 'text-amber-600 dark:text-amber-400'
                                      : 'text-slate-400'
                                }`}
                              >
                                {isSettled
                                  ? 'Settled'
                                  : st && st.balanceDue > 0
                                    ? `Due ${formatINRCompact(st.balanceDue, masked)}`
                                    : 'No entries'}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => setSelectedItemId(item.id)}
                              className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 text-[11px] font-medium hover:border-sky-400"
                            >
                              Calendar
                            </button>
                            {st && st.balanceDue > 0 && (
                              <button
                                type="button"
                                onClick={() => openSettleModal(item)}
                                className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold"
                              >
                                Settle
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </section>
          </div>
        </>
      )}

      {/* Add / Edit Item Modal */}
      {showItemModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/55 backdrop-blur-sm">
          <form
            onSubmit={handleSaveItem}
            className="w-full max-w-lg sky-accent-surface border border-slate-200 dark:border-slate-700 rounded-[28px] p-6 space-y-4 shadow-2xl text-xs"
          >
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  {editingItem ? 'Edit Credit Item' : 'Add Daily Credit Item'}
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Milk, water jar, newspaper, tiffin, or local shop khata
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowItemModal(false)}
                className="p-1.5 rounded-full text-slate-500 hover:bg-slate-200/70 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {!editingItem && (
              <div className="flex flex-wrap gap-1.5">
                {ITEM_PRESETS.map((p) => (
                  <button
                    key={p.itemName}
                    type="button"
                    onClick={() => {
                      setItemName(p.itemName);
                      setVendorName(p.vendorName);
                      setItemUnit(p.unit);
                      setDefaultQty(String(p.defaultQty));
                      setUnitPrice(String(p.unitPrice));
                    }}
                    className="px-2.5 py-1 rounded-full bg-white/80 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[11px] font-medium hover:border-sky-400"
                  >
                    {p.itemName}
                  </button>
                ))}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Item Name *
                </label>
                <input
                  type="text"
                  required
                  value={itemName}
                  onChange={(e) => setItemName(e.target.value)}
                  placeholder="e.g. Buffalo Milk"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Vendor / Shop Name *
                </label>
                <input
                  type="text"
                  required
                  value={vendorName}
                  onChange={(e) => setVendorName(e.target.value)}
                  placeholder="e.g. Patel Dairy"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Unit
                </label>
                <input
                  type="text"
                  value={itemUnit}
                  onChange={(e) => setItemUnit(e.target.value)}
                  placeholder="L, pkt, jar, kg, qty"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Vendor Phone
                </label>
                <input
                  type="text"
                  value={vendorPhone}
                  onChange={(e) => setVendorPhone(e.target.value)}
                  placeholder="Optional phone"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Default Daily Qty *
                </label>
                <input
                  type="number"
                  required
                  min={0.1}
                  step="any"
                  value={defaultQty}
                  onChange={(e) => setDefaultQty(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Price per Unit (₹) *
                </label>
                <input
                  type="number"
                  required
                  min={0}
                  step="any"
                  value={unitPrice}
                  onChange={(e) => setUnitPrice(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                Notes
              </label>
              <input
                type="text"
                value={itemNotes}
                onChange={(e) => setItemNotes(e.target.value)}
                placeholder="Morning delivery time, UPI ID, or billing day"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>

            {itemError && (
              <p className="text-xs font-medium text-rose-600 dark:text-rose-400">{itemError}</p>
            )}

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200/70 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setShowItemModal(false)}
                className="px-4 py-2 rounded-full text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-5 py-2 rounded-full text-xs font-semibold nd-nav-active"
              >
                {editingItem ? 'Save Changes' : 'Add Item'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Daily Entry Modal */}
      {editingDay && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/55 backdrop-blur-sm">
          <form
            onSubmit={handleSaveDayEntry}
            className="w-full max-w-sm sky-accent-surface border border-slate-200 dark:border-slate-700 rounded-[28px] p-6 space-y-4 shadow-2xl text-xs"
          >
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  {editingDay.item.itemName}
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {formatDateDDMMYYYY(editingDay.date)} · {editingDay.item.vendorName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingDay(null)}
                className="p-1.5 rounded-full text-slate-500 hover:bg-slate-200/70 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-1.5">
              <div className="text-[11px] font-medium text-slate-600 dark:text-slate-400">
                Quick Quantity ({editingDay.item.unit})
              </div>
              <div className="grid grid-cols-6 gap-1.5">
                {QUICK_QTYS.map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => setDayQty(String(q))}
                    className={`py-2 rounded-xl text-xs font-bold font-mono transition-colors ${
                      Number(dayQty) === q
                        ? 'nd-nav-active'
                        : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {q === 0 ? 'Skip' : q}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Qty ({editingDay.item.unit})
                </label>
                <input
                  type="number"
                  min={0}
                  step="any"
                  value={dayQty}
                  onChange={(e) => setDayQty(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Rate (₹/{editingDay.item.unit})
                </label>
                <input
                  type="number"
                  min={0}
                  step="any"
                  value={dayPrice}
                  onChange={(e) => setDayPrice(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                />
              </div>
            </div>

            <div className="rounded-xl bg-white/80 dark:bg-slate-900/70 border border-slate-200/80 dark:border-slate-800 px-3 py-2 flex items-center justify-between">
              <span className="text-slate-500 dark:text-slate-400">Day Total</span>
              <span className="text-base font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                {formatINR(
                  Math.max(0, (Number(dayQty) || 0) * (Number(dayPrice) || 0)),
                  false,
                  masked
                )}
              </span>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                Note (Optional)
              </label>
              <input
                type="text"
                value={dayNote}
                onChange={(e) => setDayNote(e.target.value)}
                placeholder="e.g. Extra packet for guests"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>

            <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-200/70 dark:border-slate-800">
              <button
                type="button"
                onClick={handleClearDayEntry}
                className="text-xs font-medium text-rose-600 dark:text-rose-400 hover:underline"
              >
                Clear Day
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setEditingDay(null)}
                  className="px-3.5 py-2 rounded-full text-xs font-medium text-slate-600 dark:text-slate-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-full text-xs font-semibold nd-nav-active"
                >
                  Save
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Settle Month Modal */}
      {settlingItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/55 backdrop-blur-sm">
          <form
            onSubmit={handleSaveSettlement}
            className="w-full max-w-md sky-accent-surface border border-slate-200 dark:border-slate-700 rounded-[28px] p-6 space-y-4 shadow-2xl text-xs"
          >
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  Settle Monthly Bill
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {settlingItem.itemName} · {settlingItem.vendorName} · {formatMonthLabel(monthKey)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSettlingItem(null)}
                className="p-1.5 rounded-full text-slate-500 hover:bg-slate-200/70 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Amount Paid (₹) *
                </label>
                <input
                  type="number"
                  required
                  min={0.01}
                  step="any"
                  value={settleAmount}
                  onChange={(e) => setSettleAmount(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Payment Date *
                </label>
                <input
                  type="date"
                  required
                  value={settleDate}
                  onChange={(e) => setSettleDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Mode
                </label>
                <select
                  value={settleMode}
                  onChange={(e) => setSettleMode(e.target.value as CreditKhataSettlement['mode'])}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  {PAYMENT_MODES.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Note / Ref
                </label>
                <input
                  type="text"
                  value={settleNote}
                  onChange={(e) => setSettleNote(e.target.value)}
                  placeholder="UTR / Cash note"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
            </div>

            {db.bankAccounts.length > 0 && (
              <div className="space-y-2 pt-1">
                <label className="flex items-center gap-2 text-[11px] text-slate-700 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={settleRecordTx}
                    onChange={(e) => setSettleRecordTx(e.target.checked)}
                    className="rounded border-slate-300 text-emerald-600"
                  />
                  <Wallet className="w-3.5 h-3.5 text-slate-400" />
                  Also deduct from bank account &amp; log in Transactions
                </label>
                {settleRecordTx && (
                  <select
                    value={settleAccountId}
                    onChange={(e) => setSettleAccountId(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  >
                    {db.bankAccounts.map((acc) => (
                      <option key={acc.id} value={acc.id}>
                        {acc.nickname} ({formatINR(acc.balance, false, masked)})
                      </option>
                    ))}
                  </select>
                )}
              </div>
            )}

            {settleError && (
              <p className="text-xs font-medium text-rose-600 dark:text-rose-400">{settleError}</p>
            )}

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200/70 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setSettlingItem(null)}
                className="px-4 py-2 rounded-full text-xs font-medium text-slate-600 dark:text-slate-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-5 py-2 rounded-full text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white"
              >
                Confirm Settlement
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
