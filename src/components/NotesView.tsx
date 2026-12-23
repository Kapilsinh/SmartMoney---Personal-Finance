import { useMemo, useRef, useState } from 'react';
import {
  Archive,
  ArchiveRestore,
  ArrowLeft,
  ArrowUpRight,
  Calendar,
  Check,
  CheckSquare,
  Copy,
  Download,
  Eye,
  EyeOff,
  FileSpreadsheet,
  FileText,
  Link2,
  List,
  Lock,
  Minus,
  NotebookPen,
  Pin,
  Plus,
  Search,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import type {
  NoteCategory,
  NoteEntityType,
  NoteLinkedEntity,
  NotePriority,
  NoteRecord,
  NoteTone,
  PrimaryTab,
  SecondaryView,
  SmartMoneyDatabase,
} from '../types/finance';
import {
  createId,
  formatDateDDMMYYYY,
  formatINR,
  getTodayISO,
} from '../utils/formatters';
import {
  exportNotesToExcel,
  exportNotesToPDF,
  formatNoteAsMarkdown,
} from '../utils/exports';

interface NotesViewProps {
  db: SmartMoneyDatabase;
  masked: boolean;
  onAddNote: (note: NoteRecord) => void;
  onUpdateNote: (note: NoteRecord) => void;
  onDeleteNote: (id: string) => void;
  onNavigateTab: (tab: PrimaryTab) => void;
  onNavigateSecondary: (view: SecondaryView) => void;
}

const NOTE_CATEGORIES: NoteCategory[] = [
  'General',
  'Budget & Expenses',
  'Investment Thesis',
  'Loan & Tax',
  'Petty Cash & Work',
  'Goals & Life',
  'Checklist',
];

const NOTE_PRIORITIES: { value: NotePriority; label: string }[] = [
  { value: 'low', label: 'Low' },
  { value: 'normal', label: 'Normal' },
  { value: 'high', label: 'High' },
];

const NOTE_TONES: { value: NoteTone; label: string; surface: string; swatch: string }[] = [
  {
    value: 'default',
    label: 'Neutral',
    surface: 'bg-white dark:bg-slate-900',
    swatch: 'bg-slate-400',
  },
  {
    value: 'emerald',
    label: 'Green',
    surface: 'bg-emerald-50/45 dark:bg-emerald-950/20',
    swatch: 'bg-emerald-600',
  },
  {
    value: 'amber',
    label: 'Amber',
    surface: 'bg-amber-50/50 dark:bg-amber-950/20',
    swatch: 'bg-amber-500',
  },
  {
    value: 'rose',
    label: 'Rose',
    surface: 'bg-rose-50/45 dark:bg-rose-950/20',
    swatch: 'bg-rose-500',
  },
  {
    value: 'sky',
    label: 'Sky',
    surface: 'bg-sky-50/45 dark:bg-sky-950/20',
    swatch: 'bg-sky-600',
  },
];

interface NoteTemplate {
  id: string;
  label: string;
  category: NoteCategory;
  scope: 'personal' | 'professional';
  priority: NotePriority;
  title: string;
  content: string;
  tags: string[];
  checklist: string[];
}

const NOTE_TEMPLATES: NoteTemplate[] = [
  {
    id: 'investment_thesis',
    label: 'Investment Thesis',
    category: 'Investment Thesis',
    scope: 'personal',
    priority: 'normal',
    title: 'Investment Thesis — ',
    content:
      'Why buy:\n- \n\nKey risks:\n- \n\nTarget holding period & exit trigger:\n- ',
    tags: ['thesis', 'investing'],
    checklist: ['Check valuation & expense ratio', 'Verify allocation %', 'Review after 6 months'],
  },
  {
    id: 'monthly_review',
    label: 'Monthly Review',
    category: 'Budget & Expenses',
    scope: 'personal',
    priority: 'normal',
    title: `Monthly Money Review — ${new Date().toLocaleDateString('en-IN', { month: 'short', year: 'numeric' })}`,
    content:
      'Wins this month:\n- \n\nUnexpected expenses:\n- \n\nAdjustment for next month:\n- ',
    tags: ['monthly-review', 'budget'],
    checklist: [
      'Reconcile SMS imports',
      'Confirm all SIPs executed',
      'Review credit card bill before due date',
    ],
  },
  {
    id: 'tax_ca',
    label: 'Tax & CA Prep',
    category: 'Loan & Tax',
    scope: 'personal',
    priority: 'high',
    title: 'Tax & CA Discussion Points',
    content:
      'Deductions & proofs to gather:\n- 80C / ELSS / PPF:\n- 80D Health Insurance:\n- Home Loan interest (24b):\n\nQuestions for CA:\n- ',
    tags: ['tax', 'ca'],
    checklist: ['Download capital gains statement', 'Collect rent / home loan cert', 'Verify AIS / Form 26AS'],
  },
  {
    id: 'work_claim',
    label: 'Work Claim Log',
    category: 'Petty Cash & Work',
    scope: 'professional',
    priority: 'normal',
    title: 'Office Reimbursement / Trip Note',
    content: 'Trip / Client purpose:\n\nVoucher / Approval reference:\n\nSubmission notes:\n- ',
    tags: ['work', 'reimbursement'],
    checklist: ['Attach GST invoices / bills', 'Submit claim sheet', 'Verify credit in personal bank'],
  },
];

type ViewMode = 'active' | 'pinned' | 'reminders' | 'archived';
type SortMode = 'updated' | 'created' | 'reminder' | 'priority' | 'title';

function addDaysISO(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function getToneSurface(tone: NoteTone): string {
  return NOTE_TONES.find((t) => t.value === tone)?.surface || NOTE_TONES[0].surface;
}

function getPriorityRank(priority: NotePriority): number {
  if (priority === 'high') return 3;
  if (priority === 'normal') return 2;
  return 1;
}

function triggerFileDownload(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function NotesView({
  db,
  masked,
  onAddNote,
  onUpdateNote,
  onDeleteNote,
  onNavigateTab,
  onNavigateSecondary,
}: NotesViewProps) {
  const notes = db.notes || [];
  const today = getTodayISO();
  const userId = db.users[0]?.id || 'usr_local_owner';

  const [selectedId, setSelectedId] = useState<string | null>(() => {
    const firstActive = notes.find((n) => !n.isArchived);
    return firstActive?.id || notes[0]?.id || null;
  });
  const [mobileShowEditor, setMobileShowEditor] = useState(false);

  // Filters & sorting
  const [viewMode, setViewMode] = useState<ViewMode>('active');
  const [categoryFilter, setCategoryFilter] = useState<NoteCategory | 'all'>('all');
  const [scopeFilter, setScopeFilter] = useState<'all' | 'personal' | 'professional'>('all');
  const [tagFilter, setTagFilter] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [sortMode, setSortMode] = useState<SortMode>('updated');

  // Editor auxiliary states
  const [tagDraft, setTagDraft] = useState('');
  const [checklistDraft, setChecklistDraft] = useState('');
  const [revealedIds, setRevealedIds] = useState<Record<string, boolean>>({});
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [showExportMenu, setShowExportMenu] = useState(false);
  const [showTemplates, setShowTemplates] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const flashStatus = (msg: string) => {
    setStatusMessage(msg);
    window.setTimeout(() => {
      setStatusMessage((prev) => (prev === msg ? '' : prev));
    }, 2400);
  };

  // Summary counts
  const stats = useMemo(() => {
    const active = notes.filter((n) => !n.isArchived);
    const pinned = active.filter((n) => n.isPinned);
    const due = active.filter((n) => n.reminderDate && n.reminderDate <= today);
    const openChecklist = active.reduce(
      (sum, n) => sum + n.checklist.filter((c) => !c.done).length,
      0
    );
    const archived = notes.filter((n) => n.isArchived);
    return {
      activeCount: active.length,
      pinnedCount: pinned.length,
      dueCount: due.length,
      openChecklist,
      archivedCount: archived.length,
    };
  }, [notes, today]);

  // All unique tags for quick unboxed filtering
  const allTags = useMemo(() => {
    const map = new Map<string, number>();
    notes
      .filter((n) => !n.isArchived)
      .forEach((n) => {
        n.tags.forEach((t) => {
          map.set(t, (map.get(t) || 0) + 1);
        });
      });
    return Array.from(map.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 12);
  }, [notes]);

  // Linkable entities across the whole SmartMoney database
  const linkableEntities = useMemo<NoteLinkedEntity[]>(() => {
    const list: NoteLinkedEntity[] = [];
    db.mutualFunds.forEach((f) => {
      list.push({ type: 'mutual_fund', id: f.id, label: `MF: ${f.schemeName}` });
    });
    (db.stockHoldings || []).forEach((s) => {
      list.push({
        type: 'stock_etf',
        id: s.id,
        label: `${s.instrumentType}: ${s.symbol} (${s.name})`,
      });
    });
    (db.cryptoHoldings || []).forEach((c) => {
      list.push({ type: 'crypto', id: c.id, label: `Crypto: ${c.name} (${c.symbol})` });
    });
    db.loans.forEach((l) => {
      list.push({ type: 'loan', id: l.id, label: `Loan: ${l.name}` });
    });
    db.financialGoals.forEach((g) => {
      list.push({ type: 'goal', id: g.id, label: `Goal: ${g.name}` });
    });
    db.bankAccounts.forEach((a) => {
      list.push({
        type: 'account',
        id: a.id,
        label: `Account: ${a.nickname || a.bankName}`,
      });
    });
    db.transactions.slice(0, 25).forEach((t) => {
      list.push({
        type: 'transaction',
        id: t.id,
        label: `Tx: ${t.merchant} (${formatINR(t.amount)} · ${formatDateDDMMYYYY(t.date)})`,
      });
    });
    return list;
  }, [
    db.mutualFunds,
    db.stockHoldings,
    db.cryptoHoldings,
    db.loans,
    db.financialGoals,
    db.bankAccounts,
    db.transactions,
  ]);

  const filteredNotes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return notes
      .filter((n) => {
        if (viewMode === 'archived') {
          if (!n.isArchived) return false;
        } else {
          if (n.isArchived) return false;
          if (viewMode === 'pinned' && !n.isPinned) return false;
          if (viewMode === 'reminders' && !n.reminderDate) return false;
        }
        if (categoryFilter !== 'all' && n.category !== categoryFilter) return false;
        if (scopeFilter !== 'all' && n.scope !== scopeFilter) return false;
        if (tagFilter && !n.tags.includes(tagFilter)) return false;
        if (q) {
          const hay = [
            n.title,
            n.isPrivate && masked ? '' : n.content,
            n.category,
            n.tags.join(' '),
            n.linkedEntity?.label || '',
            n.checklist.map((c) => c.text).join(' '),
          ]
            .join(' ')
            .toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        // Keep pinned notes first in active view
        if (viewMode === 'active' && a.isPinned !== b.isPinned) {
          return a.isPinned ? -1 : 1;
        }
        if (sortMode === 'created') return b.createdAt.localeCompare(a.createdAt);
        if (sortMode === 'reminder') {
          const ar = a.reminderDate || '9999-12-31';
          const br = b.reminderDate || '9999-12-31';
          return ar.localeCompare(br);
        }
        if (sortMode === 'priority') {
          const diff = getPriorityRank(b.priority) - getPriorityRank(a.priority);
          return diff !== 0 ? diff : b.updatedAt.localeCompare(a.updatedAt);
        }
        if (sortMode === 'title') {
          return (a.title || 'Untitled').localeCompare(b.title || 'Untitled');
        }
        return b.updatedAt.localeCompare(a.updatedAt);
      });
  }, [notes, viewMode, categoryFilter, scopeFilter, tagFilter, searchQuery, sortMode, masked]);

  const selectedNote = useMemo(
    () => notes.find((n) => n.id === selectedId) || null,
    [notes, selectedId]
  );

  const isNoteHidden = (n: NoteRecord) =>
    n.isPrivate && (masked || !revealedIds[n.id]);

  const patchNote = (note: NoteRecord, patch: Partial<NoteRecord>) => {
    onUpdateNote({
      ...note,
      ...patch,
      updatedAt: new Date().toISOString(),
    });
  };

  const handleCreateNote = (template?: NoteTemplate) => {
    const now = new Date().toISOString();
    const newNote: NoteRecord = {
      id: createId('note'),
      userId,
      title: template ? template.title : '',
      content: template ? template.content : '',
      category: template
        ? template.category
        : categoryFilter !== 'all'
          ? categoryFilter
          : 'General',
      scope: template
        ? template.scope
        : scopeFilter === 'professional'
          ? 'professional'
          : 'personal',
      priority: template ? template.priority : 'normal',
      tone: 'default',
      tags: template ? [...template.tags] : [],
      checklist: template
        ? template.checklist.map((text) => ({ id: createId('chk'), text, done: false }))
        : [],
      linkedEntity: null,
      reminderDate: null,
      amountRef: null,
      isPinned: false,
      isArchived: false,
      isPrivate: false,
      createdAt: now,
      updatedAt: now,
    };
    onAddNote(newNote);
    setViewMode('active');
    setSelectedId(newNote.id);
    setMobileShowEditor(true);
    setShowTemplates(false);
    setConfirmDeleteId(null);
    flashStatus(template ? `Created from ${template.label}` : 'New note created');
  };

  const handleDuplicateNote = (note: NoteRecord) => {
    const now = new Date().toISOString();
    const copy: NoteRecord = {
      ...note,
      id: createId('note'),
      title: note.title ? `${note.title} (Copy)` : 'Untitled Note (Copy)',
      checklist: note.checklist.map((c) => ({ ...c, id: createId('chk') })),
      isPinned: false,
      createdAt: now,
      updatedAt: now,
    };
    onAddNote(copy);
    setSelectedId(copy.id);
    flashStatus('Note duplicated');
  };

  const handleDeleteConfirmed = (id: string) => {
    onDeleteNote(id);
    setConfirmDeleteId(null);
    if (selectedId === id) {
      const next = filteredNotes.find((n) => n.id !== id) || notes.find((n) => n.id !== id) || null;
      setSelectedId(next?.id || null);
      if (!next) setMobileShowEditor(false);
    }
    flashStatus('Note deleted');
  };

  const handleAddTag = (note: NoteRecord) => {
    const cleaned = tagDraft
      .split(',')
      .map((t) => t.trim().toLowerCase().replace(/^#+/, '').replace(/\s+/g, '-'))
      .filter((t) => t.length > 0 && !note.tags.includes(t));
    if (cleaned.length === 0) return;
    patchNote(note, { tags: [...note.tags, ...cleaned].slice(0, 12) });
    setTagDraft('');
  };

  const handleAddChecklistItem = (note: NoteRecord) => {
    const text = checklistDraft.trim();
    if (!text) return;
    patchNote(note, {
      checklist: [...note.checklist, { id: createId('chk'), text, done: false }],
    });
    setChecklistDraft('');
  };

  const handleInsertSnippet = (note: NoteRecord, snippet: string) => {
    const el = textareaRef.current;
    if (!el) {
      patchNote(note, { content: `${note.content}${snippet}` });
      return;
    }
    const start = el.selectionStart ?? note.content.length;
    const end = el.selectionEnd ?? note.content.length;
    const next = note.content.slice(0, start) + snippet + note.content.slice(end);
    patchNote(note, { content: next });
    window.requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(start + snippet.length, start + snippet.length);
    });
  };

  const handleCopyMarkdown = async (note: NoteRecord) => {
    try {
      await navigator.clipboard.writeText(formatNoteAsMarkdown(note));
      setCopiedId(note.id);
      window.setTimeout(() => setCopiedId((prev) => (prev === note.id ? null : prev)), 1800);
      flashStatus('Copied as Markdown');
    } catch {
      flashStatus('Clipboard unavailable');
    }
  };

  const handleJumpToEntity = (type: NoteEntityType) => {
    if (type === 'transaction') onNavigateTab('transactions');
    else if (type === 'mutual_fund' || type === 'stock_etf' || type === 'crypto')
      onNavigateTab('investments');
    else if (type === 'loan') onNavigateTab('loans');
    else if (type === 'goal') onNavigateSecondary('goals');
    else if (type === 'account') onNavigateSecondary('petty_cash');
  };

  const handleExportMarkdownBundle = () => {
    const target = filteredNotes.length > 0 ? filteredNotes : notes;
    const content = target.map((n) => formatNoteAsMarkdown(n)).join('\n\n---\n\n');
    triggerFileDownload(
      `SmartMoney_Notes_${today}.md`,
      content || '# SmartMoney Notes\n\nNo notes yet.',
      'text/markdown;charset=utf-8'
    );
    setShowExportMenu(false);
    flashStatus('Exported Markdown');
  };

  const handleExportJson = () => {
    const target = filteredNotes.length > 0 ? filteredNotes : notes;
    triggerFileDownload(
      `SmartMoney_Notes_${today}.json`,
      JSON.stringify(target, null, 2),
      'application/json'
    );
    setShowExportMenu(false);
    flashStatus('Exported JSON');
  };

  const wordCount = selectedNote
    ? (selectedNote.content.trim() ? selectedNote.content.trim().split(/\s+/).length : 0)
    : 0;
  const charCount = selectedNote ? selectedNote.content.length : 0;
  const selectedDoneCount = selectedNote
    ? selectedNote.checklist.filter((c) => c.done).length
    : 0;
  const selectedChecklistPct =
    selectedNote && selectedNote.checklist.length > 0
      ? Math.round((selectedDoneCount / selectedNote.checklist.length) * 100)
      : 0;

  return (
    <div className="space-y-5">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100">
            Notes &amp; Journal
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Capture investment theses, tax memos, checklists, reminders, and linked record notes
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {statusMessage && (
            <span className="text-xs text-emerald-700 dark:text-emerald-400 mr-1 whitespace-nowrap">
              {statusMessage}
            </span>
          )}

          <div className="relative">
            <button
              type="button"
              onClick={() => setShowExportMenu((v) => !v)}
              disabled={notes.length === 0}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              Export
            </button>
            {showExportMenu && (
              <div className="absolute right-0 mt-1.5 w-44 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-lg py-1 z-30 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    exportNotesToPDF(
                      filteredNotes.length > 0 ? filteredNotes : notes,
                      db.users[0]?.name
                    );
                    setShowExportMenu(false);
                    flashStatus('Exported PDF');
                  }}
                  className="w-full flex items-center gap-2 px-3 py-2 text-left text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <FileText className="w-3.5 h-3.5" />
                  PDF Summary
                </button>
                <button
                  type="button"
                  onClick={() => {
                    exportNotesToExcel(filteredNotes.length > 0 ? filteredNotes : notes);
                    setShowExportMenu(false);
                    flashStatus('Exported Excel');
                  }}
                  className="w-full flex items-center gap-2 px-3 py-2 text-left text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  Excel (.xlsx)
                </button>
                <button
                  type="button"
                  onClick={handleExportMarkdownBundle}
                  className="w-full flex items-center gap-2 px-3 py-2 text-left text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <NotebookPen className="w-3.5 h-3.5" />
                  Markdown (.md)
                </button>
                <button
                  type="button"
                  onClick={handleExportJson}
                  className="w-full flex items-center gap-2 px-3 py-2 text-left text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <Download className="w-3.5 h-3.5" />
                  JSON Backup
                </button>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => setShowTemplates((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            Templates
          </button>

          <button
            type="button"
            onClick={() => handleCreateNote()}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            New Note
          </button>
        </div>
      </div>

      {/* Quick Templates Strip */}
      {showTemplates && (
        <section className="nd-card bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
              Start from a Template
            </span>
            <button
              type="button"
              onClick={() => setShowTemplates(false)}
              className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              aria-label="Close templates"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {NOTE_TEMPLATES.map((tpl) => (
              <button
                key={tpl.id}
                type="button"
                onClick={() => handleCreateNote(tpl)}
                className="text-left p-3 rounded-xl border border-slate-200 dark:border-slate-700 hover:border-emerald-500/60 hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors"
              >
                <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  {tpl.label}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                  {tpl.category} · {tpl.checklist.length} tasks
                </div>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="nd-card bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
          <div className="text-[11px] text-slate-500 dark:text-slate-400">Active Notes</div>
          <div className="font-display font-dot text-2xl font-bold text-slate-900 dark:text-slate-100 tabular-nums mt-1">
            {stats.activeCount}
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5 tabular-nums">
            {stats.archivedCount} archived
          </div>
        </div>

        <div className="nd-card bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
          <div className="text-[11px] text-slate-500 dark:text-slate-400">Pinned</div>
          <div className="font-display font-dot text-2xl font-bold text-slate-900 dark:text-slate-100 tabular-nums mt-1">
            {stats.pinnedCount}
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">Quick access</div>
        </div>

        <div className="nd-card bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
          <div className="text-[11px] text-slate-500 dark:text-slate-400">Open Tasks</div>
          <div className="font-display font-dot text-2xl font-bold text-slate-900 dark:text-slate-100 tabular-nums mt-1">
            {stats.openChecklist}
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">Across checklists</div>
        </div>

        <div className="nd-card bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
          <div className="text-[11px] text-slate-500 dark:text-slate-400">Reminders Due</div>
          <div
            className={`font-display font-dot text-2xl font-bold tabular-nums mt-1 ${
              stats.dueCount > 0
                ? 'text-amber-600 dark:text-amber-400'
                : 'text-slate-900 dark:text-slate-100'
            }`}
          >
            {stats.dueCount}
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">Today or overdue</div>
        </div>
      </div>

      {/* Filters Toolbar */}
      <section className="nd-card bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center gap-3">
          {/* View Mode Segmented Control */}
          <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800/70 shrink-0 overflow-x-auto">
            {(
              [
                { id: 'active', label: 'Active' },
                { id: 'pinned', label: 'Pinned' },
                { id: 'reminders', label: 'Reminders' },
                { id: 'archived', label: 'Archived' },
              ] as { id: ViewMode; label: string }[]
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setViewMode(tab.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                  viewMode === tab.id
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Search */}
          <div className="relative flex-1 min-w-0">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search titles, text, tags, tasks, or linked records..."
              className="w-full pl-9 pr-8 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                aria-label="Clear search"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Category / Scope / Sort */}
          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 shrink-0">
            <select
              aria-label="Filter by category"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value as NoteCategory | 'all')}
              className="px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-800 dark:text-slate-200"
            >
              <option value="all">All Categories</option>
              {NOTE_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by scope"
              value={scopeFilter}
              onChange={(e) =>
                setScopeFilter(e.target.value as 'all' | 'personal' | 'professional')
              }
              className="px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-800 dark:text-slate-200"
            >
              <option value="all">All Scopes</option>
              <option value="personal">Personal</option>
              <option value="professional">Professional</option>
            </select>

            <select
              aria-label="Sort notes"
              value={sortMode}
              onChange={(e) => setSortMode(e.target.value as SortMode)}
              className="px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-800 dark:text-slate-200"
            >
              <option value="updated">Updated</option>
              <option value="created">Newest</option>
              <option value="reminder">Reminder Due</option>
              <option value="priority">Priority</option>
              <option value="title">Title A–Z</option>
            </select>
          </div>
        </div>

        {/* Unboxed Tag Filter Strip */}
        {allTags.length > 0 && (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-2 border-t border-slate-100 dark:border-slate-800 text-[11px]">
            <span className="text-slate-400">Tags:</span>
            {tagFilter && (
              <button
                type="button"
                onClick={() => setTagFilter(null)}
                className="text-rose-600 dark:text-rose-400 hover:underline whitespace-nowrap"
              >
                Clear #{tagFilter}
              </button>
            )}
            {allTags.map(([tag, count]) => (
              <button
                key={tag}
                type="button"
                onClick={() => setTagFilter((prev) => (prev === tag ? null : tag))}
                className={`whitespace-nowrap transition-colors ${
                  tagFilter === tag
                    ? 'font-semibold text-emerald-700 dark:text-emerald-400 underline underline-offset-4'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                #{tag} ({count})
              </button>
            ))}
          </div>
        )}
      </section>

      {/* Main 2-Pane Split Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch min-h-[540px]">
        {/* Left Pane: Scannable Note List */}
        <section
          className={`lg:col-span-4 nd-card bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden flex flex-col ${
            mobileShowEditor ? 'hidden lg:flex' : 'flex'
          }`}
        >
          <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-900 dark:text-slate-100">
              {filteredNotes.length} {filteredNotes.length === 1 ? 'Note' : 'Notes'}
            </span>
            <span className="text-[11px] text-slate-400 capitalize">{viewMode}</span>
          </div>

          <div className="flex-1 overflow-y-auto max-h-[640px] divide-y divide-slate-100 dark:divide-slate-800">
            {filteredNotes.length === 0 ? (
              <div className="px-6 py-14 text-center space-y-3">
                <NotebookPen className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto" />
                <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  No notes match this view
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Create a note for investment research, tax prep, work claims, or everyday tasks.
                </p>
                <button
                  type="button"
                  onClick={() => handleCreateNote()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Create First Note
                </button>
              </div>
            ) : (
              filteredNotes.map((note) => {
                const isSelected = note.id === selectedId;
                const hidden = isNoteHidden(note);
                const doneTasks = note.checklist.filter((c) => c.done).length;
                const isDue = Boolean(
                  !note.isArchived && note.reminderDate && note.reminderDate <= today
                );

                return (
                  <button
                    key={note.id}
                    type="button"
                    onClick={() => {
                      setSelectedId(note.id);
                      setMobileShowEditor(true);
                      setConfirmDeleteId(null);
                    }}
                    className={`w-full text-left px-4 py-3.5 transition-colors ${
                      isSelected
                        ? 'bg-slate-100/90 dark:bg-slate-800/80'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          {note.isPinned && (
                            <Pin className="w-3 h-3 text-emerald-600 dark:text-emerald-400 shrink-0" />
                          )}
                          {note.isPrivate && (
                            <Lock className="w-3 h-3 text-slate-400 shrink-0" />
                          )}
                          <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                            {note.title || 'Untitled Note'}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-2 mt-1 leading-relaxed">
                          {hidden
                            ? 'Private note hidden. Select to reveal.'
                            : note.content.trim() ||
                              (note.checklist.length > 0
                                ? `${doneTasks}/${note.checklist.length} checklist items complete`
                                : 'Empty note')}
                        </p>
                      </div>
                      {note.priority === 'high' && (
                        <span className="text-[10px] font-semibold text-rose-600 dark:text-rose-400 shrink-0">
                          High
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-2 text-[11px] text-slate-400 dark:text-slate-500">
                      <span>{note.category}</span>
                      <span aria-hidden="true">·</span>
                      <span>{note.scope === 'professional' ? 'Work' : 'Personal'}</span>
                      {note.checklist.length > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums">
                            {doneTasks}/{note.checklist.length} done
                          </span>
                        </>
                      )}
                      {note.reminderDate && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span
                            className={`tabular-nums ${
                              isDue ? 'text-amber-600 dark:text-amber-400 font-medium' : ''
                            }`}
                          >
                            {isDue ? 'Due ' : ''}
                            {formatDateDDMMYYYY(note.reminderDate)}
                          </span>
                        </>
                      )}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </section>

        {/* Right Pane: Full Note Editor */}
        <section
          className={`lg:col-span-8 nd-card border border-slate-200 dark:border-slate-800 rounded-2xl flex flex-col overflow-hidden ${
            selectedNote ? getToneSurface(selectedNote.tone) : 'bg-white dark:bg-slate-900'
          } ${mobileShowEditor ? 'flex' : 'hidden lg:flex'}`}
        >
          {!selectedNote ? (
            <div className="flex-1 flex flex-col items-center justify-center p-10 text-center space-y-3">
              <NotebookPen className="w-10 h-10 text-slate-300 dark:text-slate-600" />
              <div className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                Select or create a note
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm">
                Everything stays saved privately in your SmartMoney workspace with checklists, reminders, tags, and links to your financial records.
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => handleCreateNote()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
                >
                  <Plus className="w-4 h-4" />
                  New Blank Note
                </button>
                <button
                  type="button"
                  onClick={() => handleCreateNote(NOTE_TEMPLATES[0])}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  Investment Thesis
                </button>
              </div>
            </div>
          ) : (
            <div className="flex flex-col h-full">
              {/* Editor Top Action Bar */}
              <div className="px-4 py-2.5 border-b border-slate-200/70 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setMobileShowEditor(false)}
                    className="lg:hidden inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    Back
                  </button>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                    Updated {formatDateDDMMYYYY(selectedNote.updatedAt)}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-1">
                  <button
                    type="button"
                    onClick={() =>
                      patchNote(selectedNote, { isPinned: !selectedNote.isPinned })
                    }
                    title={selectedNote.isPinned ? 'Unpin note' : 'Pin note'}
                    className={`p-1.5 rounded-lg transition-colors ${
                      selectedNote.isPinned
                        ? 'text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40'
                        : 'text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    <Pin className="w-4 h-4" />
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      const nextPrivate = !selectedNote.isPrivate;
                      patchNote(selectedNote, { isPrivate: nextPrivate });
                      if (nextPrivate) {
                        setRevealedIds((prev) => ({ ...prev, [selectedNote.id]: true }));
                      }
                    }}
                    title={
                      selectedNote.isPrivate
                        ? 'Disable private mask'
                        : 'Mark note private (masks when privacy is on)'
                    }
                    className={`p-1.5 rounded-lg transition-colors ${
                      selectedNote.isPrivate
                        ? 'text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/40'
                        : 'text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    <Lock className="w-4 h-4" />
                  </button>

                  <button
                    type="button"
                    onClick={() => handleCopyMarkdown(selectedNote)}
                    title="Copy as Markdown"
                    className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    {copiedId === selectedNote.id ? (
                      <Check className="w-4 h-4 text-emerald-600" />
                    ) : (
                      <Copy className="w-4 h-4" />
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      triggerFileDownload(
                        `${(selectedNote.title || 'smartmoney-note')
                          .toLowerCase()
                          .replace(/[^a-z0-9]+/g, '-')
                          .replace(/^-|-$/g, '') || 'note'}.md`,
                        formatNoteAsMarkdown(selectedNote),
                        'text/markdown;charset=utf-8'
                      )
                    }
                    title="Download Markdown"
                    className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <Download className="w-4 h-4" />
                  </button>

                  <button
                    type="button"
                    onClick={() => handleDuplicateNote(selectedNote)}
                    title="Duplicate note"
                    className="px-2 py-1 rounded-lg text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
                  >
                    Duplicate
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      const nextArchived = !selectedNote.isArchived;
                      patchNote(selectedNote, {
                        isArchived: nextArchived,
                        isPinned: nextArchived ? false : selectedNote.isPinned,
                      });
                      flashStatus(nextArchived ? 'Note archived' : 'Note restored');
                    }}
                    title={selectedNote.isArchived ? 'Restore note' : 'Archive note'}
                    className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    {selectedNote.isArchived ? (
                      <ArchiveRestore className="w-4 h-4" />
                    ) : (
                      <Archive className="w-4 h-4" />
                    )}
                  </button>

                  {confirmDeleteId === selectedNote.id ? (
                    <div className="flex items-center gap-1 ml-1">
                      <button
                        type="button"
                        onClick={() => handleDeleteConfirmed(selectedNote.id)}
                        className="px-2 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-semibold whitespace-nowrap"
                      >
                        Delete
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] text-slate-600 dark:text-slate-300 whitespace-nowrap"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(selectedNote.id)}
                      title="Delete note"
                      className="p-1.5 rounded-lg text-slate-500 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>

              {/* Editor Metadata Grid */}
              <div className="px-5 py-3 border-b border-slate-200/70 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3 text-xs">
                <div>
                  <label className="text-[11px] text-slate-500 block mb-1">Category</label>
                  <select
                    value={selectedNote.category}
                    onChange={(e) =>
                      patchNote(selectedNote, { category: e.target.value as NoteCategory })
                    }
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white/80 dark:bg-slate-950/80 text-xs"
                  >
                    {NOTE_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="text-[11px] text-slate-500 block mb-1">Scope</label>
                  <select
                    value={selectedNote.scope}
                    onChange={(e) =>
                      patchNote(selectedNote, {
                        scope: e.target.value as 'personal' | 'professional',
                      })
                    }
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white/80 dark:bg-slate-950/80 text-xs"
                  >
                    <option value="personal">Personal</option>
                    <option value="professional">Professional / Work</option>
                  </select>
                </div>

                <div>
                  <label className="text-[11px] text-slate-500 block mb-1">Priority</label>
                  <select
                    value={selectedNote.priority}
                    onChange={(e) =>
                      patchNote(selectedNote, { priority: e.target.value as NotePriority })
                    }
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white/80 dark:bg-slate-950/80 text-xs"
                  >
                    {NOTE_PRIORITIES.map((p) => (
                      <option key={p.value} value={p.value}>
                        {p.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="text-[11px] text-slate-500 block mb-1">Tone</label>
                  <div className="flex items-center gap-2 h-[30px]">
                    {NOTE_TONES.map((t) => (
                      <button
                        key={t.value}
                        type="button"
                        onClick={() => patchNote(selectedNote, { tone: t.value })}
                        title={`Tone: ${t.label}`}
                        aria-label={`Set tone ${t.label}`}
                        className={`w-5 h-5 rounded-full ${t.swatch} transition-transform ${
                          selectedNote.tone === t.value
                            ? 'ring-2 ring-offset-2 ring-slate-900 dark:ring-white dark:ring-offset-slate-900 scale-110'
                            : 'opacity-55 hover:opacity-100'
                        }`}
                      />
                    ))}
                  </div>
                </div>
              </div>

              {/* Title & Body */}
              <div className="flex-1 px-5 py-4 space-y-4 overflow-y-auto">
                <input
                  type="text"
                  value={selectedNote.title}
                  onChange={(e) => patchNote(selectedNote, { title: e.target.value })}
                  placeholder="Note title..."
                  className="w-full text-lg font-bold bg-transparent text-slate-900 dark:text-slate-100 placeholder:text-slate-400 border-0 border-b border-transparent focus:border-slate-300 dark:focus:border-slate-700 focus:outline-none pb-1"
                />

                {isNoteHidden(selectedNote) ? (
                  <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-8 text-center space-y-3">
                    <Lock className="w-6 h-6 text-slate-400 mx-auto" />
                    <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                      Private note content is masked
                    </div>
                    <p className="text-[11px] text-slate-500">
                      {masked
                        ? 'Global privacy mask is active. Turn off balance masking in the header or reveal this note below.'
                        : 'Reveal to read or edit this note.'}
                    </p>
                    {!masked && (
                      <button
                        type="button"
                        onClick={() =>
                          setRevealedIds((prev) => ({ ...prev, [selectedNote.id]: true }))
                        }
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        Reveal Note
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="space-y-2">
                    {/* Quick Text Formatting Helpers */}
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-600 dark:text-slate-400">
                      <button
                        type="button"
                        onClick={() => handleInsertSnippet(selectedNote, '\n- ')}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        <List className="w-3 h-3" />
                        Bullet
                      </button>
                      <button
                        type="button"
                        onClick={() => handleInsertSnippet(selectedNote, '\n---\n')}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        <Minus className="w-3 h-3" />
                        Divider
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          handleInsertSnippet(selectedNote, `[${formatDateDDMMYYYY(today)}] `)
                        }
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        <Calendar className="w-3 h-3" />
                        Date Stamp
                      </button>
                      <button
                        type="button"
                        onClick={() => handleInsertSnippet(selectedNote, '₹')}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 font-mono"
                      >
                        ₹ Amount
                      </button>
                      {selectedNote.isPrivate && !masked && (
                        <button
                          type="button"
                          onClick={() =>
                            setRevealedIds((prev) => ({ ...prev, [selectedNote.id]: false }))
                          }
                          className="ml-auto inline-flex items-center gap-1 px-2 py-1 rounded-lg text-amber-700 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/30"
                        >
                          <EyeOff className="w-3 h-3" />
                          Hide Again
                        </button>
                      )}
                    </div>

                    <textarea
                      ref={textareaRef}
                      rows={8}
                      value={selectedNote.content}
                      onChange={(e) =>
                        patchNote(selectedNote, { content: e.target.value })
                      }
                      placeholder="Write your notes, thesis, action plan, or financial details here..."
                      className="w-full px-3.5 py-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white/75 dark:bg-slate-950/75 text-sm leading-relaxed text-slate-800 dark:text-slate-100 resize-y min-h-[170px]"
                    />
                  </div>
                )}

                {/* Interactive Checklist Section */}
                <div className="pt-3 border-t border-slate-200/70 dark:border-slate-800 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200">
                      <CheckSquare className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                      Action Checklist
                    </span>
                    {selectedNote.checklist.length > 0 && (
                      <span className="text-[11px] text-slate-500 tabular-nums">
                        {selectedDoneCount}/{selectedNote.checklist.length} ({selectedChecklistPct}%)
                      </span>
                    )}
                  </div>

                  {selectedNote.checklist.length > 0 && (
                    <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div
                        className="h-full bg-emerald-600 transition-all duration-200"
                        style={{ width: `${selectedChecklistPct}%` }}
                      />
                    </div>
                  )}

                  <div className="space-y-1.5">
                    {selectedNote.checklist.map((item) => (
                      <div
                        key={item.id}
                        className="flex items-center gap-2 text-xs group"
                      >
                        <button
                          type="button"
                          onClick={() =>
                            patchNote(selectedNote, {
                              checklist: selectedNote.checklist.map((c) =>
                                c.id === item.id ? { ...c, done: !c.done } : c
                              ),
                            })
                          }
                          aria-label={item.done ? 'Mark incomplete' : 'Mark complete'}
                          className="text-slate-500 hover:text-emerald-600 dark:hover:text-emerald-400 shrink-0"
                        >
                          {item.done ? (
                            <CheckSquare className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                          ) : (
                            <Square className="w-4 h-4" />
                          )}
                        </button>
                        <span
                          className={`flex-1 min-w-0 ${
                            item.done
                              ? 'line-through text-slate-400 dark:text-slate-500'
                              : 'text-slate-800 dark:text-slate-200'
                          }`}
                        >
                          {item.text}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            patchNote(selectedNote, {
                              checklist: selectedNote.checklist.filter((c) => c.id !== item.id),
                            })
                          }
                          aria-label="Remove checklist item"
                          className="opacity-60 hover:opacity-100 text-slate-400 hover:text-rose-500 p-1"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>

                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={checklistDraft}
                      onChange={(e) => setChecklistDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleAddChecklistItem(selectedNote);
                        }
                      }}
                      placeholder="Add a checklist item and press Enter..."
                      className="flex-1 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white/80 dark:bg-slate-950/80 text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => handleAddChecklistItem(selectedNote)}
                      className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                    >
                      Add
                    </button>
                  </div>
                </div>

                {/* Reminder, Reference Amount, Entity Link & Tags */}
                <div className="pt-3 border-t border-slate-200/70 dark:border-slate-800 grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                  {/* Reminder */}
                  <div className="space-y-1.5">
                    <label className="text-[11px] font-medium text-slate-500 block">
                      Reminder Date (shows in Alerts)
                    </label>
                    <input
                      type="date"
                      value={selectedNote.reminderDate || ''}
                      onChange={(e) =>
                        patchNote(selectedNote, {
                          reminderDate: e.target.value || null,
                        })
                      }
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white/80 dark:bg-slate-950/80 text-xs tabular-nums"
                    />
                    <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                      <button
                        type="button"
                        onClick={() => patchNote(selectedNote, { reminderDate: today })}
                        className="hover:text-emerald-600 dark:hover:text-emerald-400"
                      >
                        Today
                      </button>
                      <button
                        type="button"
                        onClick={() => patchNote(selectedNote, { reminderDate: addDaysISO(1) })}
                        className="hover:text-emerald-600 dark:hover:text-emerald-400"
                      >
                        Tomorrow
                      </button>
                      <button
                        type="button"
                        onClick={() => patchNote(selectedNote, { reminderDate: addDaysISO(7) })}
                        className="hover:text-emerald-600 dark:hover:text-emerald-400"
                      >
                        +7 days
                      </button>
                      {selectedNote.reminderDate && (
                        <button
                          type="button"
                          onClick={() => patchNote(selectedNote, { reminderDate: null })}
                          className="text-rose-600 dark:text-rose-400 hover:underline"
                        >
                          Clear
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Amount Ref */}
                  <div className="space-y-1.5">
                    <label className="text-[11px] font-medium text-slate-500 block">
                      Reference Amount (₹ Optional)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      value={selectedNote.amountRef ?? ''}
                      onChange={(e) =>
                        patchNote(selectedNote, {
                          amountRef: e.target.value === '' ? null : Number(e.target.value),
                        })
                      }
                      placeholder="e.g. 50000"
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white/80 dark:bg-slate-950/80 text-xs font-mono tabular-nums"
                    />
                  </div>

                  {/* Linked Record */}
                  <div className="space-y-1.5 md:col-span-2">
                    <div className="flex items-center justify-between">
                      <label className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500">
                        <Link2 className="w-3 h-3" />
                        Link to Financial Record
                      </label>
                      {selectedNote.linkedEntity && (
                        <button
                          type="button"
                          onClick={() => handleJumpToEntity(selectedNote.linkedEntity!.type)}
                          className="inline-flex items-center gap-0.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-400 hover:underline"
                        >
                          Open Module
                          <ArrowUpRight className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                    <select
                      value={
                        selectedNote.linkedEntity
                          ? `${selectedNote.linkedEntity.type}::${selectedNote.linkedEntity.id}`
                          : ''
                      }
                      onChange={(e) => {
                        const val = e.target.value;
                        if (!val) {
                          patchNote(selectedNote, { linkedEntity: null });
                          return;
                        }
                        const match = linkableEntities.find(
                          (item) => `${item.type}::${item.id}` === val
                        );
                        patchNote(selectedNote, { linkedEntity: match || null });
                      }}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white/80 dark:bg-slate-950/80 text-xs"
                    >
                      <option value="">Not linked</option>
                      {linkableEntities.map((item) => (
                        <option
                          key={`${item.type}::${item.id}`}
                          value={`${item.type}::${item.id}`}
                        >
                          {item.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Tags */}
                  <div className="space-y-1.5 md:col-span-2">
                    <label className="text-[11px] font-medium text-slate-500 block">Tags</label>
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={tagDraft}
                        onChange={(e) => setTagDraft(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ',') {
                            e.preventDefault();
                            handleAddTag(selectedNote);
                          }
                        }}
                        placeholder="Add tags (comma or Enter)..."
                        className="flex-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white/80 dark:bg-slate-950/80 text-xs"
                      />
                      <button
                        type="button"
                        onClick={() => handleAddTag(selectedNote)}
                        className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                      >
                        Add Tag
                      </button>
                    </div>
                    {selectedNote.tags.length > 0 && (
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-1 text-[11px] text-slate-600 dark:text-slate-400">
                        {selectedNote.tags.map((tag) => (
                          <span key={tag} className="inline-flex items-center gap-1">
                            <span>#{tag}</span>
                            <button
                              type="button"
                              onClick={() =>
                                patchNote(selectedNote, {
                                  tags: selectedNote.tags.filter((t) => t !== tag),
                                })
                              }
                              aria-label={`Remove tag ${tag}`}
                              className="text-slate-400 hover:text-rose-500"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Editor Footer */}
              <div className="px-5 py-2.5 border-t border-slate-200/70 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400 tabular-nums">
                <div>
                  Created {formatDateDDMMYYYY(selectedNote.createdAt)}
                  {typeof selectedNote.amountRef === 'number' && (
                    <>
                      {' '}
                      · Ref {formatINR(selectedNote.amountRef, false, masked)}
                    </>
                  )}
                </div>
                <div>
                  {wordCount} words · {charCount} chars
                </div>
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
