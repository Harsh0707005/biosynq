'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { RefreshCw, Pencil, Trash2, X, Check, Plus, AlertCircle, CheckCircle2, Search } from 'lucide-react';

interface QuickReplyButton { title: string; }

interface FaqRule {
    id: string;
    key: string;
    category: 'ESCALATION' | 'FAQ';
    order: number;
    keywords: string[];
    excludeKeywords: string[] | null;
    replyText: string;
    isActive: boolean;
    escalationPriority: string | null;
    escalationSlaMinutes: number | null;
    noHumanFlag: boolean;
    phaseMin: number | null;
    phaseMax: number | null;
    quickReplyButtons: QuickReplyButton[] | null;
}

interface Toast { id: number; msg: string; type: 'success' | 'error'; }

const INPUT = 'w-full px-3 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-teal-400 focus:ring-2 focus:ring-teal-400/10';
const TEXTAREA = `${INPUT} resize-none`;

const toCsv = (arr: string[] | null | undefined) => (arr ?? []).join(', ');
const fromCsv = (value: string) => value.split(',').map((s) => s.trim()).filter(Boolean);

function Toaster({ toasts, remove }: { toasts: Toast[]; remove: (id: number) => void }) {
    return (
        <div className="fixed bottom-5 right-5 z-50 flex flex-col gap-2 pointer-events-none">
            {toasts.map((t) => (
                <div key={t.id} className={`flex items-center gap-2.5 px-4 py-3 rounded-xl shadow-lg text-sm font-medium pointer-events-auto ${t.type === 'success' ? 'bg-teal-600 text-white' : 'bg-red-600 text-white'}`}>
                    {t.type === 'success' ? <CheckCircle2 size={15} /> : <AlertCircle size={15} />}
                    <span>{t.msg}</span>
                    <button onClick={() => remove(t.id)} className="ml-1 opacity-70 hover:opacity-100"><X size={13} /></button>
                </div>
            ))}
        </div>
    );
}

function QuickReplyEditor({
    buttons,
    onChange,
}: {
    buttons: QuickReplyButton[];
    onChange: (next: QuickReplyButton[]) => void;
}) {
    const add = () => {
        if (buttons.length >= 3) return;
        onChange([...buttons, { title: '' }]);
    };
    const remove = (i: number) => onChange(buttons.filter((_, idx) => idx !== i));
    const update = (i: number, title: string) =>
        onChange(buttons.map((b, idx) => (idx === i ? { title } : b)));

    return (
        <div className="space-y-2">
            <div className="flex items-center justify-between">
                <label className="text-xs text-slate-500 font-medium">
                    Quick Reply Buttons <span className="text-slate-400">(optional, max 3, 20 chars each)</span>
                </label>
                {buttons.length < 3 && (
                    <button
                        type="button"
                        onClick={add}
                        className="flex items-center gap-1 text-xs text-teal-600 hover:text-teal-700 font-medium"
                    >
                        <Plus size={11} />Add button
                    </button>
                )}
            </div>
            {buttons.length === 0 && (
                <p className="text-xs text-slate-400 italic">No quick reply buttons — reply will be sent as plain text.</p>
            )}
            {buttons.map((btn, i) => (
                <div key={i} className="flex items-center gap-2">
                    <span className="text-xs text-slate-400 w-4 shrink-0">{i + 1}.</span>
                    <input
                        value={btn.title}
                        onChange={(e) => update(i, e.target.value.slice(0, 20))}
                        maxLength={20}
                        placeholder="e.g. Book a call"
                        className={`${INPUT} flex-1`}
                    />
                    <span className="text-[10px] text-slate-400 w-8 text-right shrink-0">{btn.title.length}/20</span>
                    <button
                        type="button"
                        onClick={() => remove(i)}
                        className="p-1 text-red-400 hover:text-red-600 rounded"
                    >
                        <X size={13} />
                    </button>
                </div>
            ))}
        </div>
    );
}

type EditState = {
    category: 'ESCALATION' | 'FAQ';
    order: string;
    keywords: string;
    excludeKeywords: string;
    replyText: string;
    isActive: boolean;
    escalationPriority: string;
    escalationSlaMinutes: string;
    noHumanFlag: boolean;
    phaseMin: string;
    phaseMax: string;
    quickReplyButtons: QuickReplyButton[];
};

const toEditState = (rule: FaqRule): EditState => ({
    category: rule.category,
    order: String(rule.order),
    keywords: toCsv(rule.keywords),
    excludeKeywords: toCsv(rule.excludeKeywords),
    replyText: rule.replyText,
    isActive: rule.isActive,
    escalationPriority: rule.escalationPriority ?? '',
    escalationSlaMinutes: rule.escalationSlaMinutes != null ? String(rule.escalationSlaMinutes) : '',
    noHumanFlag: rule.noHumanFlag,
    phaseMin: rule.phaseMin != null ? String(rule.phaseMin) : '',
    phaseMax: rule.phaseMax != null ? String(rule.phaseMax) : '',
    quickReplyButtons: rule.quickReplyButtons ?? [],
});

export default function WhatsAppFaqRulesPage() {
    const [rules, setRules] = useState<FaqRule[]>([]);
    const [loading, setLoading] = useState(true);
    const [search, setSearch] = useState('');
    const [toasts, setToasts] = useState<Toast[]>([]);
    const toastId = useRef(0);

    const removeToast = (id: number) => setToasts((prev) => prev.filter((t) => t.id !== id));
    const toast = (msg: string, type: 'success' | 'error' = 'success') => {
        const id = ++toastId.current;
        setToasts((prev) => [...prev, { id, msg, type }]);
        setTimeout(() => removeToast(id), 3500);
    };

    const load = useCallback(async () => {
        setLoading(true);
        try {
            const res = await fetch('/api/admin/whatsapp/faq-rules');
            const data = await res.json();
            if (!res.ok) throw new Error(data?.error || 'Failed to load');
            setRules(data.rules as FaqRule[]);
        } catch (e) {
            toast(e instanceof Error ? e.message : 'Failed to load', 'error');
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => { load(); }, [load]);

    const filtered = useMemo(() => {
        const q = search.trim().toLowerCase();
        if (!q) return rules;
        return rules.filter(
            (r) => r.keywords.some((k) => k.toLowerCase().includes(q)) || r.replyText.toLowerCase().includes(q)
        );
    }, [rules, search]);

    /* create form */
    const [newCategory, setNewCategory] = useState<'ESCALATION' | 'FAQ'>('FAQ');
    const [newKeywords, setNewKeywords] = useState('');
    const [newReplyText, setNewReplyText] = useState('');
    const [newQuickReplyButtons, setNewQuickReplyButtons] = useState<QuickReplyButton[]>([]);
    const [creating, setCreating] = useState(false);

    async function handleCreate(e: React.FormEvent) {
        e.preventDefault();
        setCreating(true);
        try {
            const res = await fetch('/api/admin/whatsapp/faq-rules', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    category: newCategory,
                    order: rules.length,
                    keywords: fromCsv(newKeywords),
                    replyText: newReplyText,
                    isActive: true,
                    quickReplyButtons: newQuickReplyButtons.filter((b) => b.title.trim()),
                }),
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data?.error || 'Failed to create');
            setRules((prev) => [...prev, data.rule as FaqRule]);
            setNewKeywords(''); setNewReplyText(''); setNewQuickReplyButtons([]);
            toast('Rule created.');
        } catch (e) {
            toast(e instanceof Error ? e.message : 'Failed to create', 'error');
        } finally {
            setCreating(false);
        }
    }

    /* inline edit */
    const [editId, setEditId] = useState<string | null>(null);
    const [edit, setEdit] = useState<EditState | null>(null);
    const [saving, setSaving] = useState(false);

    function startEdit(rule: FaqRule) {
        setEditId(rule.id);
        setEdit(toEditState(rule));
    }

    async function handleSave(id: string) {
        if (!edit) return;
        setSaving(true);
        try {
            const res = await fetch(`/api/admin/whatsapp/faq-rules/${id}`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    category: edit.category,
                    order: Number(edit.order) || 0,
                    keywords: fromCsv(edit.keywords),
                    excludeKeywords: fromCsv(edit.excludeKeywords),
                    replyText: edit.replyText,
                    isActive: edit.isActive,
                    escalationPriority: edit.escalationPriority || null,
                    escalationSlaMinutes: edit.escalationSlaMinutes ? Number(edit.escalationSlaMinutes) : null,
                    noHumanFlag: edit.noHumanFlag,
                    phaseMin: edit.phaseMin ? Number(edit.phaseMin) : null,
                    phaseMax: edit.phaseMax ? Number(edit.phaseMax) : null,
                    quickReplyButtons: edit.quickReplyButtons.filter((b) => b.title.trim()),
                }),
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data?.error || 'Failed to save');
            setRules((list) => list.map((r) => (r.id === id ? (data.rule as FaqRule) : r)));
            setEditId(null);
            toast('Rule updated.');
        } catch (e) {
            toast(e instanceof Error ? e.message : 'Failed to save', 'error');
        } finally {
            setSaving(false);
        }
    }

    async function toggleActive(rule: FaqRule) {
        const next = !rule.isActive;
        setRules((prev) => prev.map((r) => (r.id === rule.id ? { ...r, isActive: next } : r)));
        try {
            const res = await fetch(`/api/admin/whatsapp/faq-rules/${rule.id}`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ isActive: next }),
            });
            if (!res.ok) throw new Error();
            toast(`Rule ${next ? 'activated' : 'deactivated'}.`);
        } catch {
            setRules((prev) => prev.map((r) => (r.id === rule.id ? { ...r, isActive: rule.isActive } : r)));
            toast('Failed to toggle', 'error');
        }
    }

    async function handleDelete(id: string) {
        if (!confirm('Delete this rule?')) return;
        const snapshot = rules;
        setRules((prev) => prev.filter((r) => r.id !== id));
        try {
            const res = await fetch(`/api/admin/whatsapp/faq-rules/${id}`, { method: 'DELETE' });
            if (!res.ok) throw new Error();
            toast('Rule deleted.');
        } catch {
            setRules(snapshot);
            toast('Failed to delete', 'error');
        }
    }

    return (
        <>
            <Toaster toasts={toasts} remove={removeToast} />
            <div className="space-y-5 w-full max-w-none min-h-full">
                <div className="flex items-center justify-between gap-4 flex-wrap">
                    <div>
                        <h1 className="text-xl font-bold text-slate-900">WhatsApp Keyword Rules</h1>
                        <p className="text-slate-400 text-sm mt-0.5">
                            {rules.length} rule(s) — Part 1 of the journey spec. Escalation rules are always checked before FAQ rules.
                        </p>
                    </div>
                    <button onClick={load} className="p-2 rounded-xl border border-slate-200 text-slate-400 hover:text-slate-700 hover:bg-slate-50 transition-colors">
                        <RefreshCw size={14} />
                    </button>
                </div>

                <form onSubmit={handleCreate} className="bg-white rounded-2xl border border-slate-100 shadow-sm p-4 space-y-3">
                    <h2 className="text-sm font-semibold text-slate-900">Add New Rule</h2>
                    <div className="flex flex-wrap gap-3 items-end">
                        <div className="min-w-[140px] space-y-1">
                            <label className="text-xs text-slate-500 font-medium">Category</label>
                            <select value={newCategory} onChange={(e) => setNewCategory(e.target.value as 'ESCALATION' | 'FAQ')} className={INPUT}>
                                <option value="FAQ">FAQ</option>
                                <option value="ESCALATION">ESCALATION</option>
                            </select>
                        </div>
                        <div className="flex-1 min-w-[220px] space-y-1">
                            <label className="text-xs text-slate-500 font-medium">Keywords (comma-separated)</label>
                            <input value={newKeywords} onChange={(e) => setNewKeywords(e.target.value)} required className={INPUT} placeholder="price, cost, how much" />
                        </div>
                        <div className="flex-[2] min-w-[280px] space-y-1">
                            <label className="text-xs text-slate-500 font-medium">Reply text</label>
                            <input value={newReplyText} onChange={(e) => setNewReplyText(e.target.value)} required className={INPUT} />
                        </div>
                    </div>
                    <QuickReplyEditor buttons={newQuickReplyButtons} onChange={setNewQuickReplyButtons} />
                    <div className="flex justify-end">
                        <button type="submit" disabled={creating} className="flex items-center gap-2 px-4 py-2.5 text-sm font-medium bg-teal-500 hover:bg-teal-600 text-white rounded-xl transition-colors disabled:opacity-50 whitespace-nowrap">
                            <Plus size={14} />{creating ? 'Adding...' : 'Add Rule'}
                        </button>
                    </div>
                </form>

                <div className="relative max-w-sm">
                    <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                    <input value={search} onChange={(e) => setSearch(e.target.value)} className={`${INPUT} pl-9`} placeholder="Search by key, keyword, or reply text..." />
                </div>

                <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-4 space-y-2">
                    {loading ? (
                        <div className="space-y-3">{Array.from({ length: 6 }).map((_, i) => <div key={i} className="h-14 bg-slate-100 rounded animate-pulse" />)}</div>
                    ) : filtered.length === 0 ? (
                        <p className="text-sm text-slate-400 py-10 text-center">No rules match.</p>
                    ) : (
                        <div className="space-y-2">
                            {filtered.map((rule) =>
                                editId === rule.id && edit ? (
                                    <div key={rule.id} className="border border-teal-200 rounded-xl p-4 bg-teal-50/30 space-y-3">
                                        <div className="flex flex-wrap gap-3">
                                            <div className="min-w-[140px] space-y-1">
                                                <label className="text-xs text-slate-500 font-medium">Category</label>
                                                <select value={edit.category} onChange={(e) => setEdit({ ...edit, category: e.target.value as 'ESCALATION' | 'FAQ' })} className={INPUT}>
                                                    <option value="FAQ">FAQ</option>
                                                    <option value="ESCALATION">ESCALATION</option>
                                                </select>
                                            </div>
                                            <div className="min-w-[100px] space-y-1">
                                                <label className="text-xs text-slate-500 font-medium">Order</label>
                                                <input type="number" value={edit.order} onChange={(e) => setEdit({ ...edit, order: e.target.value })} className={INPUT} />
                                            </div>
                                            <div className="min-w-[100px] space-y-1">
                                                <label className="text-xs text-slate-500 font-medium">Phase min</label>
                                                <input type="number" value={edit.phaseMin} onChange={(e) => setEdit({ ...edit, phaseMin: e.target.value })} className={INPUT} placeholder="any" />
                                            </div>
                                            <div className="min-w-[100px] space-y-1">
                                                <label className="text-xs text-slate-500 font-medium">Phase max</label>
                                                <input type="number" value={edit.phaseMax} onChange={(e) => setEdit({ ...edit, phaseMax: e.target.value })} className={INPUT} placeholder="any" />
                                            </div>
                                            <div className="min-w-[140px] space-y-1">
                                                <label className="text-xs text-slate-500 font-medium">Callback priority</label>
                                                <select value={edit.escalationPriority} onChange={(e) => setEdit({ ...edit, escalationPriority: e.target.value })} className={INPUT}>
                                                    <option value="">None</option>
                                                    <option value="NORMAL">NORMAL</option>
                                                    <option value="HIGH">HIGH</option>
                                                </select>
                                            </div>
                                            <div className="min-w-[120px] space-y-1">
                                                <label className="text-xs text-slate-500 font-medium">SLA (minutes)</label>
                                                <input type="number" value={edit.escalationSlaMinutes} onChange={(e) => setEdit({ ...edit, escalationSlaMinutes: e.target.value })} className={INPUT} />
                                            </div>
                                            <label className="flex items-center gap-2 text-xs font-medium text-slate-600 self-end pb-2.5">
                                                <input type="checkbox" checked={edit.noHumanFlag} onChange={(e) => setEdit({ ...edit, noHumanFlag: e.target.checked })} />
                                                No human flag
                                            </label>
                                        </div>
                                        <div className="space-y-1">
                                            <label className="text-xs text-slate-500 font-medium">Keywords (comma-separated)</label>
                                            <input value={edit.keywords} onChange={(e) => setEdit({ ...edit, keywords: e.target.value })} className={INPUT} />
                                        </div>
                                        <div className="space-y-1">
                                            <label className="text-xs text-slate-500 font-medium">Exclude keywords (comma-separated)</label>
                                            <input value={edit.excludeKeywords} onChange={(e) => setEdit({ ...edit, excludeKeywords: e.target.value })} className={INPUT} />
                                        </div>
                                        <div className="space-y-1">
                                            <label className="text-xs text-slate-500 font-medium">Reply text</label>
                                            <textarea value={edit.replyText} onChange={(e) => setEdit({ ...edit, replyText: e.target.value })} rows={4} className={TEXTAREA} />
                                        </div>
                                        <QuickReplyEditor
                                            buttons={edit.quickReplyButtons}
                                            onChange={(next) => setEdit({ ...edit, quickReplyButtons: next })}
                                        />
                                        <div className="flex gap-2">
                                            <button onClick={() => handleSave(rule.id)} disabled={saving} className="flex items-center gap-1.5 px-3 py-2.5 bg-teal-500 text-white text-xs font-medium rounded-xl hover:bg-teal-600 disabled:opacity-50">
                                                <Check size={12} />{saving ? 'Saving...' : 'Save'}
                                            </button>
                                            <button onClick={() => setEditId(null)} className="flex items-center gap-1.5 px-3 py-2.5 bg-slate-100 text-slate-600 text-xs font-medium rounded-xl hover:bg-slate-200">
                                                <X size={12} />Cancel
                                            </button>
                                        </div>
                                    </div>
                                ) : (
                                    <div key={rule.id} className="border border-slate-100 rounded-xl p-4 bg-white">
                                        <div className="flex items-start gap-3">
                                            <div className="flex-1 min-w-0">
                                                <div className="flex items-center gap-2 mb-1 flex-wrap">
                                                    <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${rule.category === 'ESCALATION' ? 'bg-red-50 text-red-700' : 'bg-sky-50 text-sky-700'}`}>
                                                        {rule.category}
                                                    </span>
                                                    <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${rule.isActive ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'}`}>
                                                        {rule.isActive ? 'ACTIVE' : 'HIDDEN'}
                                                    </span>
                                                    <span className="text-[10px] text-slate-400">order {rule.order}</span>
                                                    {(rule.phaseMin || rule.phaseMax) && (
                                                        <span className="text-[10px] text-slate-400">phase {rule.phaseMin ?? '–'}-{rule.phaseMax ?? '–'}</span>
                                                    )}
                                                    {rule.escalationPriority && (
                                                        <span className="text-[10px] text-amber-600">callback: {rule.escalationPriority}{rule.escalationSlaMinutes ? ` (${rule.escalationSlaMinutes}m)` : ''}</span>
                                                    )}
                                                </div>
                                                <p className="text-xs text-slate-500 mb-1">{rule.keywords.join(', ')}</p>
                                                <p className="text-xs text-slate-400 line-clamp-2">{rule.replyText}</p>
                                                {rule.quickReplyButtons && rule.quickReplyButtons.length > 0 && (
                                                    <div className="flex flex-wrap gap-1.5 mt-2">
                                                        {rule.quickReplyButtons.map((btn, i) => (
                                                            <span key={i} className="inline-flex items-center px-2 py-0.5 rounded-lg text-[10px] font-medium bg-violet-50 text-violet-700 border border-violet-100">
                                                                ↩ {btn.title}
                                                            </span>
                                                        ))}
                                                    </div>
                                                )}
                                            </div>
                                            <div className="flex items-center gap-2 shrink-0">
                                                <button onClick={() => startEdit(rule)} className="flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-600 bg-slate-50 border border-slate-200 rounded-lg hover:bg-slate-100">
                                                    <Pencil size={11} />Edit
                                                </button>
                                                <button onClick={() => toggleActive(rule)} className="flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-600 bg-slate-50 border border-slate-200 rounded-lg hover:bg-slate-100">
                                                    {rule.isActive ? 'Hide' : 'Show'}
                                                </button>
                                                <button onClick={() => handleDelete(rule.id)} className="flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-red-500 bg-red-50 border border-red-100 rounded-lg hover:bg-red-100">
                                                    <Trash2 size={11} />Delete
                                                </button>
                                            </div>
                                        </div>
                                    </div>
                                )
                            )}
                        </div>
                    )}
                </div>
            </div>
        </>
    );
}
