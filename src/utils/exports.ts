import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import type { NoteRecord, SmartMoneyDatabase } from '../types/finance';
import { formatDateDDMMYYYY, formatINR, formatMonthLabel } from './formatters';
import { computeDashboardKPIs, generateLoanMetrics } from './financeMath';
import {
  computePortfolioPeriodReturns,
  formatSignedPct,
  RETURN_PERIODS,
} from './returnsMath';

export type ReportExportKind =
  | 'monthly_statement'
  | 'category_expenses'
  | 'investment_portfolio'
  | 'loan_repayment'
  | 'net_worth';

export function exportReportToPDF(
  db: SmartMoneyDatabase,
  monthKey: string,
  kind: ReportExportKind
): void {
  const doc = new jsPDF();
  const kpis = computeDashboardKPIs(db, monthKey);
  const ownerName = db.users[0]?.name || 'SmartMoney User';
  const monthLabel = formatMonthLabel(monthKey);

  doc.setFontSize(16);
  doc.text('SmartMoney — Personal Financial Report', 14, 18);
  doc.setFontSize(10);
  doc.setTextColor(100);
  doc.text(`Account Holder: ${ownerName} | Period: ${monthLabel} | Currency: INR`, 14, 25);

  if (kind === 'monthly_statement' || kind === 'net_worth') {
    autoTable(doc, {
      startY: 32,
      head: [['Financial Metric', 'Amount / Value']],
      body: [
        ['Total Monthly Income', formatINR(kpis.monthlyIncome)],
        ['Total Monthly Expenses (Excl. SIP)', formatINR(kpis.monthlyExpenses)],
        ['Monthly Investment / SIP', formatINR(kpis.monthlyInvestments)],
        ['Monthly Loan EMIs Paid', formatINR(kpis.monthlyEmisPaid)],
        ['Net Monthly Savings', formatINR(kpis.monthlySavings)],
        ['Total Liquid Bank Balance', formatINR(kpis.cashBalance)],
        ['Total Mutual Fund Value', formatINR(kpis.mutualFundValue)],
        ['Total Indian Stocks & ETFs Value', formatINR(kpis.stockEtfValue)],
        ['Total Crypto Value (Top 100)', formatINR(kpis.cryptoValue)],
        ['Total Outstanding Loans', formatINR(kpis.totalOutstandingLoans)],
        ['Estimated Net Worth', formatINR(kpis.estimatedNetWorth)],
        ['Savings Ratio', `${kpis.savingsRatioPct}%`],
      ],
    });
  }

  if (kind === 'monthly_statement' || kind === 'category_expenses') {
    const monthTxs = db.transactions.filter((t) => t.date.startsWith(monthKey));
    const docWithTable = doc as jsPDF & { lastAutoTable?: { finalY?: number } };
    const startY =
      kind === 'monthly_statement' ? (docWithTable.lastAutoTable?.finalY ?? 120) + 10 : 32;
    autoTable(doc, {
      startY,
      head: [['Date', 'Merchant', 'Category', 'Channel', 'Type', 'Amount (INR)', 'Status']],
      body: monthTxs.map((t) => [
        formatDateDDMMYYYY(t.date),
        t.merchant,
        t.category,
        t.channel,
        t.type.toUpperCase(),
        formatINR(t.amount),
        t.isReconciled ? 'Reconciled' : 'SMS Unreconciled',
      ]),
    });
  }

  if (kind === 'investment_portfolio') {
    const docWithTable = doc as jsPDF & { lastAutoTable?: { finalY?: number } };
    const nextStartY = () => (docWithTable.lastAutoTable?.finalY ? docWithTable.lastAutoTable.finalY + 8 : 32);
    const periodSummary = computePortfolioPeriodReturns(db);
    if (periodSummary.totalHoldingsCount > 0) {
      autoTable(doc, {
        startY: 32,
        head: [['Period', 'Change %', 'Change (INR)', 'Coverage']],
        body: RETURN_PERIODS.map((p) => {
          const m = periodSummary.byPeriod[p.key];
          return [
            `${p.label} (${p.shortLabel})`,
            formatSignedPct(m.pct),
            m.changeInr !== null ? `${m.changeInr > 0 ? '+' : ''}${formatINR(m.changeInr)}` : '—',
            m.isSnapshotFallback ? 'Snapshots' : `${m.coveredCount}/${m.totalCount} tracked`,
          ];
        }),
      });
    }

    autoTable(doc, {
      startY: nextStartY(),
      head: [['Scheme Name', 'Platform', 'Class', 'Invested', 'Current Value', 'Abs Return', 'XIRR']],
      body: db.mutualFunds.map((f) => {
        const gainPct =
          f.investedAmount > 0
            ? (((f.currentValue - f.investedAmount) / f.investedAmount) * 100).toFixed(2)
            : '0.00';
        return [
          f.schemeName,
          f.platform,
          f.assetClass,
          formatINR(f.investedAmount),
          formatINR(f.currentValue),
          `${gainPct}%`,
          f.xirrIsVerified && f.xirrPct !== null ? `${f.xirrPct}% (Verified)` : 'Incomplete cashflow',
        ];
      }),
    });

    if ((db.stockHoldings || []).length > 0) {
      autoTable(doc, {
        startY: nextStartY(),
        head: [['Ticker', 'Name', 'Type', 'Broker', 'Qty', 'Avg Buy', 'Live Price', 'Current Value']],
        body: (db.stockHoldings || []).map((s) => [
          s.symbol,
          s.name,
          s.instrumentType,
          s.platform,
          String(s.quantity),
          formatINR(s.avgBuyPrice),
          formatINR(s.currentPrice),
          formatINR(s.quantity * s.currentPrice),
        ]),
      });
    }

    if ((db.cryptoHoldings || []).length > 0) {
      autoTable(doc, {
        startY: nextStartY(),
        head: [['Rank', 'Coin', 'Platform', 'Qty', 'Avg Buy', 'Live Price', 'Current Value']],
        body: (db.cryptoHoldings || []).map((c) => [
          `#${c.marketCapRank}`,
          `${c.name} (${c.symbol})`,
          c.platform,
          String(c.quantity),
          formatINR(c.avgBuyPrice),
          formatINR(c.currentPrice),
          formatINR(c.quantity * c.currentPrice),
        ]),
      });
    }
  }

  if (kind === 'loan_repayment') {
    autoTable(doc, {
      startY: 32,
      head: [['Loan Name', 'Type', 'Rate', 'EMI', 'Outstanding', 'Principal Repaid', 'Remaining EMIs']],
      body: db.loans.map((loan) => {
        const m = generateLoanMetrics(loan);
        return [
          loan.name,
          loan.loanType,
          `${loan.interestRateAnnual}%`,
          formatINR(m.emi),
          formatINR(m.outstandingPrincipal),
          formatINR(m.principalRepaid),
          `${m.remainingEmis} mos`,
        ];
      }),
    });
  }

  doc.save(`SmartMoney_${kind}_${monthKey}.pdf`);
}

export function exportReportToExcel(
  db: SmartMoneyDatabase,
  monthKey: string,
  kind: ReportExportKind
): void {
  const wb = XLSX.utils.book_new();
  const kpis = computeDashboardKPIs(db, monthKey);

  const summaryRows = [
    { Metric: 'Period', Value: formatMonthLabel(monthKey) },
    { Metric: 'Monthly Income (INR)', Value: kpis.monthlyIncome },
    { Metric: 'Monthly Expenses (INR)', Value: kpis.monthlyExpenses },
    { Metric: 'Monthly SIP / Investment (INR)', Value: kpis.monthlyInvestments },
    { Metric: 'Monthly Savings (INR)', Value: kpis.monthlySavings },
    { Metric: 'Cash & Bank Balance (INR)', Value: kpis.cashBalance },
    { Metric: 'Mutual Fund Portfolio Value (INR)', Value: kpis.mutualFundValue },
    { Metric: 'Indian Stocks & ETFs Value (INR)', Value: kpis.stockEtfValue },
    { Metric: 'Crypto Value Top 100 (INR)', Value: kpis.cryptoValue },
    { Metric: 'Outstanding Loans (INR)', Value: kpis.totalOutstandingLoans },
    { Metric: 'Estimated Net Worth (INR)', Value: kpis.estimatedNetWorth },
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(summaryRows), 'Summary');

  if (kind === 'monthly_statement' || kind === 'category_expenses') {
    const txRows = db.transactions.map((t) => ({
      Date: formatDateDDMMYYYY(t.date),
      Time: t.time,
      Type: t.type.toUpperCase(),
      Merchant: t.merchant,
      Category: t.category,
      Channel: t.channel,
      Amount_INR: t.amount,
      Source: t.source === 'sms_import' ? 'SMS Import' : 'Manual',
      Reconciled: t.isReconciled ? 'Yes' : 'No (Pending)',
      Description: t.description,
    }));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(txRows), 'Transactions');
  }

  if (kind === 'investment_portfolio' || kind === 'net_worth') {
    const mfRows = db.mutualFunds.map((f) => ({
      Scheme: f.schemeName,
      AMC: f.amcName,
      Platform: f.platform,
      AssetClass: f.assetClass,
      Invested_INR: f.investedAmount,
      CurrentValue_INR: f.currentValue,
      Gain_INR: f.currentValue - f.investedAmount,
      Units: f.units ?? '',
      NAV: f.nav ?? '',
      MonthlySIP_INR: f.sipAmount,
      XIRR_Pct: f.xirrIsVerified && f.xirrPct !== null ? f.xirrPct : 'Not calculated',
      LastVerified: formatDateDDMMYYYY(f.lastVerifiedAt),
    }));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(mfRows), 'MutualFunds');

    const stockRows = (db.stockHoldings || []).map((s) => ({
      Symbol: s.symbol,
      Exchange: s.exchange,
      Type: s.instrumentType,
      Name: s.name,
      Sector: s.sector,
      Broker: s.platform,
      Quantity: s.quantity,
      AvgBuyPrice_INR: s.avgBuyPrice,
      LivePrice_INR: s.currentPrice,
      Invested_INR: s.quantity * s.avgBuyPrice,
      CurrentValue_INR: s.quantity * s.currentPrice,
      UnrealizedPnL_INR: s.quantity * (s.currentPrice - s.avgBuyPrice),
    }));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(stockRows), 'Stocks_ETFs');

    const cryptoRows = (db.cryptoHoldings || []).map((c) => ({
      Rank: c.marketCapRank,
      CoinId: c.coinId,
      Symbol: c.symbol,
      Name: c.name,
      Platform: c.platform,
      Quantity: c.quantity,
      AvgBuyPrice_INR: c.avgBuyPrice,
      LivePrice_INR: c.currentPrice,
      Invested_INR: c.quantity * c.avgBuyPrice,
      CurrentValue_INR: c.quantity * c.currentPrice,
      UnrealizedPnL_INR: c.quantity * (c.currentPrice - c.avgBuyPrice),
    }));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(cryptoRows), 'Crypto_Top100');

    const periodSummary = computePortfolioPeriodReturns(db);
    const periodRows = RETURN_PERIODS.map((p) => {
      const m = periodSummary.byPeriod[p.key];
      return {
        Period: `${p.label} (${p.shortLabel})`,
        Return_Pct: m.pct !== null ? m.pct : 'N/A',
        Change_INR: m.changeInr !== null ? m.changeInr : 'N/A',
        PriorValue_INR: m.priorValue > 0 ? m.priorValue : 'N/A',
        CoveredValue_INR: m.coveredValue > 0 ? m.coveredValue : 'N/A',
        Coverage: m.isSnapshotFallback ? 'Snapshots' : `${m.coveredCount}/${m.totalCount}`,
      };
    });
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(periodRows), 'PeriodReturns');
  }

  if (kind === 'loan_repayment' || kind === 'net_worth') {
    const loanRows = db.loans.map((l) => {
      const m = generateLoanMetrics(l);
      return {
        LoanName: l.name,
        Type: l.loanType,
        Lender: l.lender,
        SanctionedPrincipal_INR: l.principalAmount,
        InterestRate_Pct: l.interestRateAnnual,
        EMI_INR: m.emi,
        EMIsPaid: l.emisPaid,
        RemainingEMIs: m.remainingEmis,
        OutstandingPrincipal_INR: m.outstandingPrincipal,
        TotalInterestRemaining_INR: m.remainingInterest,
        EstimatedClosure: formatDateDDMMYYYY(m.estimatedClosureDate),
      };
    });
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(loanRows), 'Loans');
  }

  XLSX.writeFile(wb, `SmartMoney_${kind}_${monthKey}.xlsx`);
}

export function exportNotesToPDF(notes: NoteRecord[], ownerName = 'SmartMoney User'): void {
  const doc = new jsPDF();
  doc.setFontSize(16);
  doc.text('SmartMoney — Financial Notes Export', 14, 18);
  doc.setFontSize(10);
  doc.setTextColor(100);
  doc.text(`Account Holder: ${ownerName} | Notes: ${notes.length} | Currency: INR`, 14, 25);

  autoTable(doc, {
    startY: 32,
    head: [['Title', 'Category', 'Scope', 'Priority', 'Reminder', 'Checklist', 'Content Preview']],
    body: notes.map((n) => {
      const done = n.checklist.filter((c) => c.done).length;
      const preview = n.isPrivate
        ? '[Private note]'
        : (n.content || '').replace(/\s+/g, ' ').slice(0, 140);
      return [
        n.title || 'Untitled Note',
        n.category,
        n.scope === 'professional' ? 'Work' : 'Personal',
        n.priority.toUpperCase(),
        n.reminderDate ? formatDateDDMMYYYY(n.reminderDate) : '—',
        n.checklist.length > 0 ? `${done}/${n.checklist.length}` : '—',
        preview || '—',
      ];
    }),
    styles: { fontSize: 8, cellPadding: 2.5 },
  });

  doc.save(`SmartMoney_Notes_${new Date().toISOString().slice(0, 10)}.pdf`);
}

export function exportNotesToExcel(notes: NoteRecord[]): void {
  const wb = XLSX.utils.book_new();
  const rows = notes.map((n) => ({
    Title: n.title || 'Untitled Note',
    Category: n.category,
    Scope: n.scope,
    Priority: n.priority,
    Pinned: n.isPinned ? 'Yes' : 'No',
    Archived: n.isArchived ? 'Yes' : 'No',
    Private: n.isPrivate ? 'Yes' : 'No',
    Tags: n.tags.join(', '),
    ReminderDate: n.reminderDate ? formatDateDDMMYYYY(n.reminderDate) : '',
    AmountRef_INR: typeof n.amountRef === 'number' ? n.amountRef : '',
    LinkedEntity: n.linkedEntity ? `${n.linkedEntity.type}: ${n.linkedEntity.label}` : '',
    Checklist: n.checklist.map((c) => `[${c.done ? 'x' : ' '}] ${c.text}`).join(' | '),
    Content: n.isPrivate ? '[Private note]' : n.content,
    UpdatedAt: formatDateDDMMYYYY(n.updatedAt),
  }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), 'Notes');
  XLSX.writeFile(wb, `SmartMoney_Notes_${new Date().toISOString().slice(0, 10)}.xlsx`);
}

export function formatNoteAsMarkdown(note: NoteRecord): string {
  const lines: string[] = [];
  lines.push(`# ${note.title || 'Untitled Note'}`);
  const meta = [
    `Category: ${note.category}`,
    `Scope: ${note.scope === 'professional' ? 'Professional' : 'Personal'}`,
    `Priority: ${note.priority}`,
    note.isPinned ? 'Pinned' : null,
    note.isArchived ? 'Archived' : null,
    note.reminderDate ? `Reminder: ${formatDateDDMMYYYY(note.reminderDate)}` : null,
    typeof note.amountRef === 'number' ? `Amount: ${formatINR(note.amountRef)}` : null,
    note.linkedEntity ? `Linked: ${note.linkedEntity.label}` : null,
    note.tags.length > 0 ? `Tags: ${note.tags.map((t) => `#${t}`).join(' ')}` : null,
  ].filter(Boolean);
  if (meta.length > 0) {
    lines.push('', meta.join(' | '));
  }
  if (note.content.trim()) {
    lines.push('', note.content.trim());
  }
  if (note.checklist.length > 0) {
    lines.push('', '## Checklist');
    note.checklist.forEach((c) => {
      lines.push(`- [${c.done ? 'x' : ' '}] ${c.text}`);
    });
  }
  return lines.join('\n');
}
