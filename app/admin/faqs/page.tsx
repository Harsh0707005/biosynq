'use client';

import { useCallback, useEffect, useState, useRef } from 'react';
import {
  DndContext, closestCenter, PointerSensor, useSensor, useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  SortableContext, verticalListSortingStrategy, useSortable, arrayMove,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import {
  RefreshCw, HelpCircle, Pencil, Trash2, X, Check, Plus,
  AlertCircle, CheckCircle2, GripVertical, FileDown,
} from 'lucide-react';

interface FaqItem {
  id: string;
  question: string;
  answer: string;
  order: number;
  isActive: boolean;
}

interface Toast { id: number; msg: string; type: 'success' | 'error'; }

type Placement = 'home' | 'contact';

const TABS: Array<{ id: Placement; label: string; blurb: string }> = [
  { id: 'home', label: 'Home page FAQs', blurb: 'Shown in the FAQ section of the landing page.' },
  { id: 'contact', label: 'Contact page quick answers', blurb: 'Shown under "Quick answers" at the bottom of the Contact page.' },
];

const INPUT = 'w-full px-3 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-teal-400 focus:ring-2 focus:ring-teal-400/10';
const TEXTAREA = `${INPUT} resize-none`;

/* ── Toast ──────────────────────────────────────────────────────── */
function Toaster({ toasts, remove }: { toasts: Toast[]; remove: (id: number) => void }) {
  return (
    <div className="fixed bottom-5 right-5 z-50 flex flex-col gap-2 pointer-events-none">
      {toasts.map(t => (
        <div key={t.id} className={`flex items-center gap-2.5 px-4 py-3 rounded-xl shadow-lg text-sm font-medium pointer-events-auto ${t.type === 'success' ? 'bg-teal-600 text-white' : 'bg-red-600 text-white'}`}>
          {t.type === 'success' ? <CheckCircle2 size={15} /> : <AlertCircle size={15} />}
          <span>{t.msg}</span>
          <button onClick={() => remove(t.id)} className="ml-1 opacity-70 hover:opacity-100"><X size={13} /></button>
        </div>
      ))}
    </div>
  );
}

/* ── Sortable row ────────────────────────────────────────────────── */
function SortableFaqRow({
  faq, onEdit, onToggle, onDelete,
}: {
  faq: FaqItem;
  onEdit: (faq: FaqItem) => void;
  onToggle: (faq: FaqItem) => void;
  onDelete: (id: string) => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: faq.id });
  const style = { transform: CSS.Transform.toString(transform), transition, opacity: isDragging ? 0.4 : 1 };

  return (
    <div ref={setNodeRef} style={style} className="border border-slate-100 rounded-xl p-4 bg-white">
      <div className="flex items-center gap-3">
        {/* Drag handle */}
        <button {...attributes} {...listeners} className="cursor-grab active:cursor-grabbing text-slate-300 hover:text-slate-500 shrink-0 touch-none">
          <GripVertical size={16} />
        </button>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-1">
            <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${faq.isActive ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'}`}>
              {faq.isActive ? 'ACTIVE' : 'HIDDEN'}
            </span>
          </div>
          <p className="text-sm font-semibold text-slate-800 mb-1">{faq.question}</p>
          <p className="text-xs text-slate-500 line-clamp-2">{faq.answer}</p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button onClick={() => onEdit(faq)} className="flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-600 bg-slate-50 border border-slate-200 rounded-lg hover:bg-slate-100">
            <Pencil size={11} />Edit
          </button>
          <button onClick={() => onToggle(faq)} className="flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-600 bg-slate-50 border border-slate-200 rounded-lg hover:bg-slate-100">
            {faq.isActive ? 'Hide' : 'Show'}
          </button>
          <button onClick={() => onDelete(faq.id)} className="flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-red-500 bg-red-50 border border-red-100 rounded-lg hover:bg-red-100">
            <Trash2 size={11} />Delete
          </button>
        </div>
      </div>
    </div>
  );
}

/* ── Page ────────────────────────────────────────────────────────── */
export default function AdminFaqsPage() {
  const [faqs, setFaqs] = useState<FaqItem[]>([]);
  const [placement, setPlacement] = useState<Placement>('home');
  const [loading, setLoading] = useState(true);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const toastId = useRef(0);

  const removeToast = (id: number) => setToasts(prev => prev.filter(t => t.id !== id));
  const toast = (msg: string, type: 'success' | 'error' = 'success') => {
    const id = ++toastId.current;
    setToasts(prev => [...prev, { id, msg, type }]);
    setTimeout(() => removeToast(id), 3500);
  };

  const [exporting, setExporting] = useState(false);

  async function handleExport() {
    if (exporting) return;
    setExporting(true);
    try {
      const { exportFAQsPdf } = await import('../adminExportPdf');
      exportFAQsPdf(faqs);
    } finally {
      setExporting(false);
    }
  }

  /* create form */
  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState('');
  const [creating, setCreating] = useState(false);

  /* inline edit */
  const [editId, setEditId] = useState<string | null>(null);
  const [editQ, setEditQ] = useState('');
  const [editA, setEditA] = useState('');
  const [saving, setSaving] = useState(false);

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }));

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/admin/faqs?placement=${placement}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Failed to load');
      setFaqs(data.faqs as FaqItem[]);
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Failed to load', 'error');
    } finally {
      setLoading(false);
    }
  }, [placement]);

  useEffect(() => {
    setEditId(null);
    setQuestion('');
    setAnswer('');
    load();
  }, [load]);

  /* persist order after drag */
  async function persistOrder(ordered: FaqItem[]) {
    try {
      await Promise.all(
        ordered.map((f, i) =>
          fetch('/api/admin/faqs', {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id: f.id, order: i }),
          })
        )
      );
      toast('Order saved.');
    } catch {
      toast('Failed to save order', 'error');
    }
  }

  function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const oldIdx = faqs.findIndex(f => f.id === active.id);
    const newIdx = faqs.findIndex(f => f.id === over.id);
    const reordered = arrayMove(faqs, oldIdx, newIdx);
    setFaqs(reordered);
    persistOrder(reordered);
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setCreating(true);
    try {
      const res = await fetch('/api/admin/faqs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question, answer, order: faqs.length, isActive: true, placement }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Failed to create');
      // append new item directly — no reload
      setFaqs(prev => [...prev, data.faq as FaqItem]);
      setQuestion(''); setAnswer('');
      toast('FAQ created.');
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Failed to create', 'error');
    } finally {
      setCreating(false);
    }
  }

  function startEdit(faq: FaqItem) {
    setEditId(faq.id); setEditQ(faq.question); setEditA(faq.answer);
  }

  async function handleSave(id: string) {
    setSaving(true);
    const prev = faqs.find(f => f.id === id);
    // optimistic
    setFaqs(list => list.map(f => f.id === id ? { ...f, question: editQ, answer: editA } : f));
    setEditId(null);
    try {
      const res = await fetch('/api/admin/faqs', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, question: editQ, answer: editA }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Failed to save');
      toast('FAQ updated.');
    } catch (e) {
      // revert
      if (prev) setFaqs(list => list.map(f => f.id === id ? prev : f));
      setEditId(id);
      toast(e instanceof Error ? e.message : 'Failed to save', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function toggleActive(faq: FaqItem) {
    const next = !faq.isActive;
    // optimistic update — no reload, no flicker
    setFaqs(prev => prev.map(f => f.id === faq.id ? { ...f, isActive: next } : f));
    try {
      const res = await fetch('/api/admin/faqs', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: faq.id, isActive: next }),
      });
      if (!res.ok) throw new Error();
      toast(`FAQ ${next ? 'activated' : 'deactivated'}.`);
    } catch {
      // revert on failure
      setFaqs(prev => prev.map(f => f.id === faq.id ? { ...f, isActive: faq.isActive } : f));
      toast('Failed to toggle', 'error');
    }
  }

  async function handleDelete(id: string) {
    if (!confirm('Delete this FAQ?')) return;
    const snapshot = faqs;
    // optimistic remove
    setFaqs(prev => prev.filter(f => f.id !== id));
    try {
      const res = await fetch(`/api/admin/faqs?id=${id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error();
      toast('FAQ deleted.');
    } catch {
      setFaqs(snapshot);
      toast('Failed to delete', 'error');
    }
  }

  return (
    <>
      <Toaster toasts={toasts} remove={removeToast} />
      <div className="space-y-5 w-full max-w-none min-h-full">

        {/* Header */}
        <div className="flex items-center justify-between gap-4 flex-wrap">
          <div>
            <h1 className="text-xl font-bold text-slate-900">FAQs</h1>
            <p className="text-slate-400 text-sm mt-0.5">{faqs.length} question(s) — drag to reorder</p>
          </div>
          <div className="flex items-center gap-2">
            <button onClick={load} className="p-2 rounded-xl border border-slate-200 text-slate-400 hover:text-slate-700 hover:bg-slate-50 transition-colors">
              <RefreshCw size={14} />
            </button>
            <button
              onClick={handleExport}
              disabled={exporting || faqs.length === 0}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 text-sm font-medium text-slate-600 bg-white hover:bg-slate-50 hover:border-slate-300 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <FileDown size={14} className={exporting ? 'animate-bounce' : ''} />
              {exporting ? 'Generating…' : 'Export PDF'}
            </button>
          </div>
        </div>

        {/* Which page these are for */}
        <div className="flex flex-wrap items-center gap-2" role="tablist" aria-label="FAQ placement">
          {TABS.map(tab => (
            <button
              key={tab.id}
              role="tab"
              aria-selected={placement === tab.id}
              onClick={() => setPlacement(tab.id)}
              className={`px-4 py-2 rounded-xl text-sm font-medium border transition-colors ${
                placement === tab.id
                  ? 'bg-teal-500 text-white border-teal-500'
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
              }`}
            >
              {tab.label}
            </button>
          ))}
          <span className="text-xs text-slate-400 ml-1">{TABS.find(t => t.id === placement)?.blurb}</span>
        </div>

        {/* Add strip */}
        <form onSubmit={handleCreate} className="bg-white rounded-2xl border border-slate-100 shadow-sm p-4">
          <div className="flex items-center gap-2 mb-3">
            <HelpCircle size={16} className="text-teal-500" />
            <h2 className="text-sm font-semibold text-slate-900">
              Add New {placement === 'contact' ? 'Quick Answer' : 'FAQ'}
            </h2>
          </div>
          <div className="flex flex-wrap gap-3 items-end">
            <div className="flex-1 min-w-[220px] space-y-1">
              <label className="text-xs text-slate-500 font-medium">Question</label>
              <input value={question} onChange={e => setQuestion(e.target.value)} required className={INPUT} placeholder="Do I really need blood work?" />
            </div>
            <div className="flex-[2] min-w-[280px] space-y-1">
              <label className="text-xs text-slate-500 font-medium">Answer</label>
              <input value={answer} onChange={e => setAnswer(e.target.value)} required className={INPUT} placeholder="No — blood work is optional..." />
            </div>
            <button type="submit" disabled={creating} className="flex items-center gap-2 px-4 py-2.5 text-sm font-medium bg-teal-500 hover:bg-teal-600 text-white rounded-xl transition-colors disabled:opacity-50 whitespace-nowrap">
              <Plus size={14} />{creating ? 'Adding...' : 'Add FAQ'}
            </button>
          </div>
        </form>

        {/* Full-width sortable list */}
        <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-4 space-y-2">
          {loading ? (
            <div className="space-y-3">{Array.from({ length: 6 }).map((_, i) => <div key={i} className="h-14 bg-slate-100 rounded animate-pulse" />)}</div>
          ) : faqs.length === 0 ? (
            <p className="text-sm text-slate-400 py-10 text-center">No FAQs yet. Add one above.</p>
          ) : (
            <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
              <SortableContext items={faqs.map(f => f.id)} strategy={verticalListSortingStrategy}>
                <div className="space-y-2">
                  {faqs.map(faq => (
                    editId === faq.id ? (
                      /* inline edit row */
                      <div key={faq.id} className="border border-teal-200 rounded-xl p-4 bg-teal-50/30">
                        <div className="flex flex-wrap gap-3 items-end">
                          <div className="flex-1 min-w-[200px] space-y-1">
                            <label className="text-xs text-slate-500 font-medium">Question</label>
                            <input value={editQ} onChange={e => setEditQ(e.target.value)} className={INPUT} />
                          </div>
                          <div className="flex-[2] min-w-[280px] space-y-1">
                            <label className="text-xs text-slate-500 font-medium">Answer</label>
                            <input value={editA} onChange={e => setEditA(e.target.value)} className={INPUT} />
                          </div>
                          <div className="flex gap-2">
                            <button onClick={() => handleSave(faq.id)} disabled={saving} className="flex items-center gap-1.5 px-3 py-2.5 bg-teal-500 text-white text-xs font-medium rounded-xl hover:bg-teal-600 disabled:opacity-50">
                              <Check size={12} />{saving ? 'Saving...' : 'Save'}
                            </button>
                            <button onClick={() => setEditId(null)} className="flex items-center gap-1.5 px-3 py-2.5 bg-slate-100 text-slate-600 text-xs font-medium rounded-xl hover:bg-slate-200">
                              <X size={12} />Cancel
                            </button>
                          </div>
                        </div>
                      </div>
                    ) : (
                      <SortableFaqRow key={faq.id} faq={faq} onEdit={startEdit} onToggle={toggleActive} onDelete={handleDelete} />
                    )
                  ))}
                </div>
              </SortableContext>
            </DndContext>
          )}
        </div>

      </div>
    </>
  );
}
