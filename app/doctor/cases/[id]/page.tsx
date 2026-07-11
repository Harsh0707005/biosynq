'use client';

import { useEffect, useState, useRef, use, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import {
    ArrowLeft, CheckCircle2, MessageSquare, AlertCircle, Pill,
    Beaker, Activity, User, Heart, ChevronDown, ChevronUp, Clock,
    Send, Loader2, FileText, Target, BarChart3, Plus, Trash2, Save,
    History, Edit3, Search, X, ClipboardList, ExternalLink,
} from 'lucide-react';
import DoctorReportView from '@/components/doctor/DoctorReportView';
import { normalizeDurationWeeks } from '@/lib/stack-generation/stackDuration';
import HumanReadableQuestionnaire from '@/components/admin/HumanReadableQuestionnaire';

// ─── Types ────────────────────────────────────────────────────────────────────

interface CaseDetail {
    id: string;
    userId: string;
    userName: string;
    userAge: number | null;
    userGender: string | null;
    version: number;
    state: string;
    reportType: string;
    createdAt: string;
    updatedAt: string;
    adminApprovedAt: string | null;

    ipdSections: unknown[];
    ipdMetadata: unknown;

    bodyScores: unknown;
    labs: unknown;

    deficiencies: unknown[];
    planCategories: unknown[];
    severityIndices: unknown;
    domainScores: unknown;
    bodyScore: number | null;
    preliminaryLlmPack: unknown;

    nutrientPlan: unknown;
    recommendedNutrients: unknown[];
    stack: unknown;

    doctorApproved: boolean;
    doctorApprovedAt: string | null;
    doctorNote: string | null;
    escalationPending?: boolean;

    questionnaire: unknown;
    secondaryQuestionnaire?: unknown;
    bloodReports?: Array<{
        id: string;
        reportType: string;
        fileUrl: string | null;
        status: string;
        results: unknown;
        createdAt: string;
        updatedAt: string;
    }>;

    changeLogs: Array<{
        id: string;
        actor: string;
        action: string;
        summary: string;
        diff: unknown;
        createdAt: string;
    }>;

    doctorReportOverrides?: unknown;
}

type DoctorCaseTabId =
    | 'ipd'
    | 'clinical'
    | 'plan'
    | 'review'
    | 'audit'
    | 'doctor-report'
    | 'blood'
    | 'questionnaire';

interface SkuOption {
    skuCode: string;
    displayName: string;
    internalName: string;
    subText: string;
    costType: string;
    defaultDailyUnits: number;
}

interface StackItemEditable {
    skuCode: string;
    name: string;
    category: string;
    dosagePerDay: string;
    durationWeeks: number;
    reason: string;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function asObj(v: unknown): Record<string, unknown> | null {
    if (v && typeof v === 'object' && !Array.isArray(v)) return v as Record<string, unknown>;
    return null;
}
function asArr(v: unknown): unknown[] {
    return Array.isArray(v) ? v : [];
}
function str(v: unknown): string {
    if (v == null) return '—';
    if (typeof v === 'object') return JSON.stringify(v);
    return String(v);
}
function minutesSince(d: string) {
    return Math.floor((Date.now() - new Date(d).getTime()) / 60000);
}
function fmtDateTime(d: string) {
    return new Date(d).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}
function labColor(s?: string) {
    switch ((s || '').toLowerCase()) {
        case 'high': case 'critical': return 'text-red-600 bg-red-50 border-red-100';
        case 'low': return 'text-amber-600 bg-amber-50 border-amber-100';
        default: return 'text-teal-700 bg-teal-50 border-teal-100';
    }
}
function sevColor(v: number) {
    if (v >= 75) return 'text-red-600';
    if (v >= 50) return 'text-amber-600';
    if (v >= 25) return 'text-blue-600';
    return 'text-teal-600';
}

// ─── Collapsible section ──────────────────────────────────────────────────────

function Panel({ icon, title, badge, children, defaultOpen = true }: {
    icon: React.ReactNode;
    title: string;
    badge?: React.ReactNode;
    children: React.ReactNode;
    defaultOpen?: boolean;
}) {
    const [open, setOpen] = useState(defaultOpen);
    return (
        <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
            <button
                onClick={() => setOpen(v => !v)}
                className="w-full flex items-center gap-3 px-5 py-3.5 bg-slate-50/60 hover:bg-slate-50 transition-colors text-left"
            >
                <span className="text-slate-400 shrink-0">{icon}</span>
                <span className="font-semibold text-slate-800 text-sm flex-1">{title}</span>
                {badge}
                {open ? <ChevronUp size={13} className="text-slate-300 shrink-0" /> : <ChevronDown size={13} className="text-slate-300 shrink-0" />}
            </button>
            {open && <div className="px-5 py-4">{children}</div>}
        </div>
    );
}

// ─── Body Score ───────────────────────────────────────────────────────────────

function BodyScorePanel({ bodyScores, bodyScore, domainScores, severityIndices }: {
    bodyScores: unknown;
    bodyScore: number | null;
    domainScores: unknown;
    severityIndices: unknown;
}) {
    const bs = asObj(bodyScores);
    const ds = asObj(domainScores) ?? bs ?? {};
    const si = asObj(severityIndices) ?? asObj((bs as Record<string, unknown> | null)?.severityIndices) ?? {};

    const overall = bodyScore ?? (bs?.overallScore as number | undefined) ?? (bs?.bodyScore as number | undefined);

    const domains = [
        ['Energy', ds.energy ?? ds.energyScore],
        ['Sleep', ds.sleep ?? ds.sleepScore],
        ['Stress', ds.stress ?? ds.stressScore],
        ['Gut', ds.gut ?? ds.gutScore],
        ['Skin & Hair', ds.skinHair ?? ds.skin_hair ?? ds.skinHairScore],
        ['Hormonal', ds.hormonal ?? ds.hormonalScore],
        ['Metabolic', ds.metabolic ?? ds.metabolicScore],
        ['Immunity', ds.immunity ?? ds.immunityScore],
    ].filter(([, v]) => v != null);

    const barClass = (v: number) => v >= 70 ? 'bg-teal-400' : v >= 50 ? 'bg-amber-400' : 'bg-red-400';

    const sevBand = (v: number) => {
        if (v >= 75) return 'Band 4 — Severe';
        if (v >= 50) return 'Band 3 — Moderate';
        if (v >= 25) return 'Band 2 — Mild';
        return 'Band 1 — Minimal';
    };

    return (
        <div className="space-y-5">
            {/* Overall + domain bars */}
            <div className="flex items-start gap-8 flex-wrap">
                {overall != null && (() => {
                    const r = 32, circ = 2 * Math.PI * r;
                    const dash = (overall / 100) * circ;
                    const c = overall >= 70 ? '#14b8a6' : overall >= 50 ? '#f59e0b' : '#f87171';
                    return (
                        <div className="flex flex-col items-center gap-1 shrink-0">
                            <svg width="80" height="80" viewBox="0 0 80 80">
                                <circle cx="40" cy="40" r={r} fill="none" stroke="#f1f5f9" strokeWidth="7" />
                                <circle cx="40" cy="40" r={r} fill="none" stroke={c} strokeWidth="7"
                                    strokeDasharray={`${dash} ${circ}`} strokeLinecap="round" transform="rotate(-90 40 40)" />
                                <text x="40" y="46" textAnchor="middle" fontSize="18" fontWeight="700" fill="#0f172a">{overall}</text>
                            </svg>
                            <p className="text-xs text-slate-400">Body Score</p>
                        </div>
                    );
                })()}
                {domains.length > 0 && (
                    <div className="flex-1 space-y-2.5 min-w-52">
                        {domains.map(([label, value]) => (
                            <div key={String(label)} className="flex items-center gap-3">
                                <span className="text-xs text-slate-500 w-24 shrink-0">{String(label)}</span>
                                <div className="flex-1 h-1.5 bg-slate-100 rounded-full overflow-hidden">
                                    <div className={`h-full rounded-full ${barClass(Number(value))}`} style={{ width: `${value}%` }} />
                                </div>
                                <span className="text-xs font-bold text-slate-700 w-7 text-right">{String(value)}</span>
                            </div>
                        ))}
                    </div>
                )}
            </div>

            {/* Severity Indices */}
            {Object.keys(si).length > 0 && (
                <div>
                    <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2">Severity Indices</p>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                        {Object.entries(si).map(([key, val]) => {
                            const n = Number(val);
                            return (
                                <div key={key} className="bg-slate-50 border border-slate-100 rounded-xl px-3 py-2.5">
                                    <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide">{key}</p>
                                    <p className={`text-lg font-bold mt-0.5 ${sevColor(n)}`}>{n}</p>
                                    <p className="text-xs text-slate-400 mt-0.5 leading-tight">{sevBand(n)}</p>
                                </div>
                            );
                        })}
                    </div>
                </div>
            )}
        </div>
    );
}

// ─── Deficiencies ─────────────────────────────────────────────────────────────

function DeficienciesPanel({ deficiencies, planCategories }: { deficiencies: unknown[]; planCategories: unknown[] }) {
    if (!deficiencies.length && !planCategories.length) {
        return <p className="text-sm text-slate-400">No deficiency data available</p>;
    }
    const sevClass = (s: string) => {
        if (s === 'high') return 'bg-red-50 text-red-700 border-red-100';
        if (s === 'moderate' || s === 'medium') return 'bg-amber-50 text-amber-700 border-amber-100';
        return 'bg-slate-50 text-slate-600 border-slate-100';
    };
    return (
        <div className="space-y-4">
            {planCategories.length > 0 && (
                <div className="flex flex-wrap gap-2">
                    {planCategories.map((c, i) => (
                        <span key={i} className="text-xs bg-teal-50 text-teal-700 border border-teal-100 px-2.5 py-1 rounded-lg font-medium">{str(c)}</span>
                    ))}
                </div>
            )}
            {deficiencies.length > 0 && (
                <div className="divide-y divide-slate-50">
                    {deficiencies.map((d, i) => {
                        const o = asObj(d);
                        if (!o) return null;
                        return (
                            <div key={i} className="py-3 flex items-start gap-3">
                                <div className="flex-1 min-w-0">
                                    <p className="text-sm font-semibold text-slate-800">{str(o.name)}</p>
                                    {Boolean(o.description) && <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">{str(o.description)}</p>}
                                </div>
                                {Boolean(o.severity) && (
                                    <span className={`text-xs px-2 py-0.5 rounded border font-medium capitalize shrink-0 ${sevClass(str(o.severity))}`}>
                                        {str(o.severity)}
                                    </span>
                                )}
                            </div>
                        );
                    })}
                </div>
            )}
        </div>
    );
}

// ─── IPD Sections ─────────────────────────────────────────────────────────────

function IPDSectionsPanel({ sections }: { sections: unknown[] }) {
    const [expandedSec, setExpandedSec] = useState<number | null>(1);

    if (!sections.length) {
        return (
            <div className="text-center py-8 text-slate-400">
                <FileText size={28} className="mx-auto mb-2 opacity-50" />
                <p className="text-sm">IPD sections not yet generated.</p>
                <p className="text-xs mt-1">An admin can generate them from the Admin → IPDs panel.</p>
            </div>
        );
    }

    return (
        <div className="space-y-2">
            {sections.map((s) => {
                const so = asObj(s);
                if (!so) return null;
                const num = so.sectionNumber as number;
                const isOpen = expandedSec === num;
                const isInternal = num === 17;

                return (
                    <div key={num} className={`border rounded-xl overflow-hidden ${isInternal ? 'border-slate-300 bg-slate-50' : 'border-slate-100'}`}>
                        <button
                            onClick={() => setExpandedSec(isOpen ? null : num)}
                            className="w-full flex items-center gap-3 px-4 py-3 text-left hover:bg-slate-50 transition-colors"
                        >
                            <span className={`text-xs font-mono font-semibold px-1.5 py-0.5 rounded shrink-0 ${isInternal ? 'bg-slate-200 text-slate-600' : 'bg-teal-50 text-teal-600 border border-teal-100'}`}>
                                {String(num).padStart(2, '0')}
                            </span>
                            <span className="text-sm font-semibold text-slate-800 flex-1">{str(so.title)}</span>
                            {isInternal && <span className="text-xs bg-slate-200 text-slate-500 px-2 py-0.5 rounded font-medium shrink-0">Internal Only</span>}
                            {isOpen ? <ChevronUp size={13} className="text-slate-300 shrink-0" /> : <ChevronDown size={13} className="text-slate-300 shrink-0" />}
                        </button>
                        {isOpen && (
                            <div className="border-t border-slate-100 px-4 py-4 space-y-3">
                                {Boolean(so.content) && (
                                    <div
                                        className="prose prose-sm max-w-none text-slate-700 text-sm leading-relaxed"
                                        dangerouslySetInnerHTML={{ __html: str(so.content) }}
                                    />
                                )}
                                {Boolean(so.sealedInternalBlock) && (
                                    <details open>
                                        <summary className="text-xs font-semibold text-slate-500 uppercase tracking-wider cursor-pointer select-none mb-2">
                                            Internal Data Block ▸
                                        </summary>
                                        <div
                                            className="text-xs text-slate-700 bg-slate-100 border border-slate-200 rounded-lg p-3 font-mono whitespace-pre-wrap overflow-auto max-h-64 leading-relaxed"
                                            dangerouslySetInnerHTML={{ __html: str(so.sealedInternalBlock) }}
                                        />
                                    </details>
                                )}
                            </div>
                        )}
                    </div>
                );
            })}
        </div>
    );
}

// ─── Lab Results ──────────────────────────────────────────────────────────────

function LabsPanel({ labs }: { labs: unknown }) {
    const markers: Array<{ name: string; value: unknown; unit?: string; status?: string; referenceRange?: string }> = [];
    if (Array.isArray(labs)) {
        for (const item of labs) {
            const o = asObj(item);
            if (o) markers.push({ name: str(o.name), value: o.value, unit: o.unit as string, status: o.status as string, referenceRange: o.referenceRange as string });
        }
    } else {
        const o = asObj(labs);
        if (o) {
            for (const [key, val] of Object.entries(o)) {
                const vo = asObj(val);
                if (vo) markers.push({ name: key, value: vo.value, unit: vo.unit as string, status: vo.status as string, referenceRange: vo.referenceRange as string });
                else markers.push({ name: key, value: val });
            }
        }
    }
    if (!markers.length) return <p className="text-sm text-slate-400">No lab results available</p>;

    const abnormal = markers.filter(m => m.status && m.status.toLowerCase() !== 'normal');
    return (
        <div className="space-y-3">
            {abnormal.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                    {abnormal.map((m, i) => (
                        <span key={i} className={`text-xs px-2 py-0.5 rounded border font-medium capitalize ${labColor(m.status)}`}>
                            {m.name} — {str(m.status)}
                        </span>
                    ))}
                </div>
            )}
            <div className="overflow-x-auto">
                <table className="w-full text-xs">
                    <thead><tr className="border-b border-slate-100">
                        {['Marker', 'Value', 'Ref. Range', 'Status'].map(h => (
                            <th key={h} className="text-left py-2 px-2 text-slate-400 font-semibold uppercase tracking-wider">{h}</th>
                        ))}
                    </tr></thead>
                    <tbody className="divide-y divide-slate-50">
                        {markers.map((m, i) => (
                            <tr key={i} className={m.status && m.status.toLowerCase() !== 'normal' ? 'bg-amber-50/30' : ''}>
                                <td className="py-2 px-2 font-medium text-slate-700">{m.name}</td>
                                <td className="py-2 px-2 font-mono text-slate-600">{str(m.value)}{m.unit ? ` ${m.unit}` : ''}</td>
                                <td className="py-2 px-2 text-slate-400">{m.referenceRange || '—'}</td>
                                <td className="py-2 px-2">
                                    {m.status ? <span className={`px-1.5 py-0.5 rounded border font-medium capitalize ${labColor(m.status)}`}>{m.status}</span> : '—'}
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
        </div>
    );
}

// ─── Custom SKU Searchable Dropdown ──────────────────────────────────────────

function SkuSearchDropdown({ value, options, onChange }: {
    value: string;
    options: SkuOption[];
    onChange: (sku: SkuOption) => void;
}) {
    const [open, setOpen] = useState(false);
    const [query, setQuery] = useState('');
    const ref = useRef<HTMLDivElement>(null);

    useEffect(() => {
        function handleClickOutside(e: MouseEvent) {
            if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
        }
        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, []);

    const filtered = query
        ? options.filter(s =>
            s.displayName.toLowerCase().includes(query.toLowerCase()) ||
            s.internalName.toLowerCase().includes(query.toLowerCase()) ||
            s.skuCode.toLowerCase().includes(query.toLowerCase())
        )
        : options;

    const selected = options.find(s => s.skuCode === value);

    return (
        <div ref={ref} className="relative flex-1">
            <button
                type="button"
                onClick={() => { setOpen(!open); setQuery(''); }}
                className={`w-full flex items-center gap-2 text-left text-xs bg-white border rounded-lg px-3 py-2 transition-colors ${open ? 'border-teal-400 ring-2 ring-teal-400/10' : 'border-slate-200 hover:border-slate-300'}`}
            >
                {selected ? (
                    <span className="flex-1 truncate">
                        <span className="font-semibold text-slate-800">{selected.displayName}</span>
                        <span className="text-slate-400 ml-1.5">{selected.subText}</span>
                    </span>
                ) : (
                    <span className="flex-1 text-slate-400">Select supplement...</span>
                )}
                <ChevronDown size={12} className={`text-slate-400 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} />
            </button>

            {open && (
                <div className="absolute z-50 top-full left-0 right-0 mt-1 bg-white border border-slate-200 rounded-xl shadow-lg overflow-hidden">
                    <div className="p-2 border-b border-slate-100">
                        <div className="flex items-center gap-2 bg-slate-50 rounded-lg px-2.5 py-1.5">
                            <Search size={12} className="text-slate-400 shrink-0" />
                            <input
                                autoFocus
                                value={query}
                                onChange={e => setQuery(e.target.value)}
                                placeholder="Search supplements..."
                                className="flex-1 text-xs bg-transparent outline-none text-slate-700 placeholder-slate-400"
                            />
                            {query && (
                                <button onClick={() => setQuery('')} className="text-slate-400 hover:text-slate-600">
                                    <X size={11} />
                                </button>
                            )}
                        </div>
                    </div>
                    <div className="max-h-52 overflow-y-auto">
                        {filtered.length === 0 && (
                            <p className="text-xs text-slate-400 px-3 py-4 text-center">No supplements found</p>
                        )}
                        {filtered.map(sku => (
                            <button
                                key={sku.skuCode}
                                onClick={() => { onChange(sku); setOpen(false); setQuery(''); }}
                                className={`w-full text-left px-3 py-2.5 hover:bg-teal-50 transition-colors border-b border-slate-50 last:border-0 ${sku.skuCode === value ? 'bg-teal-50/60' : ''}`}
                            >
                                <div className="flex items-center justify-between gap-2">
                                    <span className="text-xs font-semibold text-slate-800">{sku.displayName}</span>
                                    <span className="text-xs text-slate-400 font-mono shrink-0">{sku.costType === 'PER_TABLET' ? 'Tablet' : sku.costType === 'PER_SACHET' ? 'Sachet' : 'Powder'}</span>
                                </div>
                                <p className="text-xs text-slate-400 mt-0.5 truncate">{sku.subText}</p>
                                <p className="text-xs text-slate-300 font-mono mt-0.5">{sku.skuCode}</p>
                            </button>
                        ))}
                    </div>
                </div>
            )}
        </div>
    );
}

// ─── Editable Supplement Stack ────────────────────────────────────────────────

function EditableStackPanel({ stack, recommendedNutrients, nutrientPlan, caseId, onStackSaved, locked }: {
    stack: unknown;
    recommendedNutrients: unknown[];
    nutrientPlan: unknown;
    caseId: string;
    onStackSaved: (newStack: { mandatory: StackItemEditable[]; optional: StackItemEditable[] }) => void;
    locked?: boolean;
}) {
    const stackObj = asObj(stack);
    const initMandatory = asArr(stackObj?.mandatory).map(s => {
        const o = asObj(s) ?? {};
        return { skuCode: str(o.skuCode), name: str(o.name ?? o.displayName), category: str(o.category ?? ''), dosagePerDay: str(o.dosagePerDay ?? ''), durationWeeks: normalizeDurationWeeks(o.durationWeeks ?? 4), reason: str(o.reason ?? '') } as StackItemEditable;
    });
    const initOptional = asArr(stackObj?.optional).map(s => {
        const o = asObj(s) ?? {};
        return { skuCode: str(o.skuCode), name: str(o.name ?? o.displayName), category: str(o.category ?? ''), dosagePerDay: str(o.dosagePerDay ?? ''), durationWeeks: normalizeDurationWeeks(o.durationWeeks ?? 4), reason: str(o.reason ?? '') } as StackItemEditable;
    });

    const [editing, setEditing] = useState(false);
    const [mandatory, setMandatory] = useState<StackItemEditable[]>(initMandatory);
    const [optional, setOptional] = useState<StackItemEditable[]>(initOptional);
    const [saving, setSaving] = useState(false);
    const [saveFeedback, setSaveFeedback] = useState<{ ok: boolean; msg: string } | null>(null);
    const [skuOptions, setSkuOptions] = useState<SkuOption[]>([]);

    useEffect(() => {
        if (editing && skuOptions.length === 0) {
            fetch('/api/doctor/skus').then(r => r.json()).then(d => setSkuOptions(d.skus ?? [])).catch(() => {});
        }
    }, [editing, skuOptions.length]);

    function addSku(list: 'mandatory' | 'optional') {
        if (locked) return;
        const empty: StackItemEditable = { skuCode: '', name: '', category: '', dosagePerDay: '1 tablet/day', durationWeeks: 4, reason: '' };
        if (list === 'mandatory') setMandatory(prev => [...prev, empty]);
        else setOptional(prev => [...prev, empty]);
    }

    function removeSku(list: 'mandatory' | 'optional', idx: number) {
        if (locked) return;
        if (list === 'mandatory') setMandatory(prev => prev.filter((_, i) => i !== idx));
        else setOptional(prev => prev.filter((_, i) => i !== idx));
    }

    function updateSku(list: 'mandatory' | 'optional', idx: number, field: keyof StackItemEditable, value: string | number) {
        if (locked) return;
        const setter = list === 'mandatory' ? setMandatory : setOptional;
        setter(prev => prev.map((s, i) => i === idx ? { ...s, [field]: value } : s));
    }

    function handleSkuSelect(list: 'mandatory' | 'optional', idx: number, sku: SkuOption) {
        if (locked) return;
        const setter = list === 'mandatory' ? setMandatory : setOptional;
        setter(prev => prev.map((s, i) => i === idx ? {
            ...s,
            skuCode: sku.skuCode,
            name: sku.displayName,
            dosagePerDay: `${sku.defaultDailyUnits} ${sku.costType === 'PER_TABLET' ? 'tablet' : sku.costType === 'PER_SACHET' ? 'sachet' : 'g'}/day`,
        } : s));
    }

    async function saveStack() {
        if (locked) return;
        // Validate
        const allItems = [...mandatory, ...optional];
        const empty = allItems.filter(s => !s.skuCode);
        if (empty.length > 0) {
            setSaveFeedback({ ok: false, msg: `${empty.length} item(s) have no supplement selected` });
            return;
        }

        setSaving(true);
        setSaveFeedback(null);
        try {
            const res = await fetch(`/api/doctor/cases/${caseId}/stack`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ mandatory, optional }),
            });
            const data = await res.json();
            if (data.success) {
                setSaveFeedback({ ok: true, msg: 'Stack saved successfully' });
                setEditing(false);
                onStackSaved({ mandatory, optional });
            } else {
                setSaveFeedback({ ok: false, msg: data.error || 'Failed to save' });
            }
        } catch {
            setSaveFeedback({ ok: false, msg: 'Network error' });
        } finally {
            setSaving(false);
        }
    }

    // ─── View mode card ─────────────────────────────────────────────
    function SkuViewCard({ item, label }: { item: StackItemEditable; label: string }) {
        return (
            <div className="border border-slate-100 rounded-xl p-3.5 space-y-1.5">
                <div className="flex items-start justify-between gap-2">
                    <p className="text-sm font-semibold text-slate-800">{item.name || item.skuCode || '—'}</p>
                    <span className={`text-xs px-1.5 py-0.5 rounded font-medium shrink-0 ${label === 'Mandatory' ? 'bg-blue-50 text-blue-600' : 'bg-amber-50 text-amber-600'}`}>
                        {label}
                    </span>
                </div>
                {item.skuCode && item.skuCode !== '—' && <p className="text-xs font-mono text-slate-400">{item.skuCode}</p>}
                {item.dosagePerDay && item.dosagePerDay !== '—' && (
                    <p className="text-xs font-semibold text-slate-700 bg-slate-50 border border-slate-100 px-2 py-1 rounded-md inline-block">{item.dosagePerDay}</p>
                )}
                <div className="flex flex-wrap gap-1.5">
                    {item.durationWeeks > 0 && <span className="text-xs bg-slate-50 border border-slate-100 px-2 py-0.5 rounded-md text-slate-500">{item.durationWeeks} weeks</span>}
                    {item.category && item.category !== '—' && <span className="text-xs bg-slate-50 border border-slate-100 px-2 py-0.5 rounded-md text-slate-500">{item.category}</span>}
                </div>
                {item.reason && item.reason !== '—' && <p className="text-xs text-slate-400 leading-relaxed">{item.reason}</p>}
            </div>
        );
    }

    // ─── Edit mode card ─────────────────────────────────────────────
    function SkuEditCard({ item, list, idx }: { item: StackItemEditable; list: 'mandatory' | 'optional'; idx: number }) {
        return (
            <div className="border border-slate-200 rounded-xl overflow-hidden bg-white shadow-sm">
                {/* Header with supplement selector + remove */}
                <div className="bg-slate-50 px-3.5 py-2.5 border-b border-slate-100 flex items-center gap-2">
                    <span className={`text-xs font-semibold px-1.5 py-0.5 rounded shrink-0 ${list === 'mandatory' ? 'bg-blue-100 text-blue-600' : 'bg-amber-100 text-amber-600'}`}>
                        {list === 'mandatory' ? 'M' : 'O'}{idx + 1}
                    </span>
                    <span className="text-xs font-semibold text-slate-600 flex-1 truncate">
                        {item.name || 'New Supplement'}
                    </span>
                    <button
                        onClick={() => removeSku(list, idx)}
                        className="flex items-center gap-1 text-xs text-red-400 hover:text-red-600 hover:bg-red-50 px-2 py-1 rounded-lg transition-colors"
                    >
                        <Trash2 size={11} />
                        <span>Remove</span>
                    </button>
                </div>

                <div className="p-3.5 space-y-3">
                    {/* Supplement selector */}
                    <div>
                        <label className="block text-xs font-semibold text-slate-500 mb-1.5">Supplement</label>
                        <SkuSearchDropdown
                            value={item.skuCode}
                            options={skuOptions}
                            onChange={sku => handleSkuSelect(list, idx, sku)}
                        />
                    </div>

                    {/* Dosage + Duration row */}
                    <div className="grid grid-cols-2 gap-3">
                        <div>
                            <label className="block text-xs font-semibold text-slate-500 mb-1.5">Dosage</label>
                            <input
                                value={item.dosagePerDay === '—' ? '' : item.dosagePerDay}
                                onChange={e => updateSku(list, idx, 'dosagePerDay', e.target.value)}
                                placeholder="e.g. 1 tablet/day"
                                className="w-full text-xs bg-white border border-slate-200 rounded-lg px-3 py-2 focus:outline-none focus:border-teal-400 focus:ring-2 focus:ring-teal-400/10 transition-colors"
                            />
                        </div>
                        <div>
                            <label className="block text-xs font-semibold text-slate-500 mb-1.5">Duration (weeks, max 4 ≈ 30 days)</label>
                            <input
                                type="number"
                                min={1}
                                max={4}
                                value={item.durationWeeks}
                                onChange={e => updateSku(list, idx, 'durationWeeks', Math.min(4, Math.max(1, Number(e.target.value) || 4)))}
                                className="w-full text-xs bg-white border border-slate-200 rounded-lg px-3 py-2 focus:outline-none focus:border-teal-400 focus:ring-2 focus:ring-teal-400/10 transition-colors"
                            />
                        </div>
                    </div>

                    {/* Category */}
                    <div>
                        <label className="block text-xs font-semibold text-slate-500 mb-1.5">Category</label>
                        <input
                            value={item.category === '—' ? '' : item.category}
                            onChange={e => updateSku(list, idx, 'category', e.target.value)}
                            placeholder="e.g. Hormonal, Gut, Sleep, Immunity"
                            className="w-full text-xs bg-white border border-slate-200 rounded-lg px-3 py-2 focus:outline-none focus:border-teal-400 focus:ring-2 focus:ring-teal-400/10 transition-colors"
                        />
                    </div>

                    {/* Reason */}
                    <div>
                        <label className="block text-xs font-semibold text-slate-500 mb-1.5">Clinical Reason</label>
                        <textarea
                            value={item.reason === '—' ? '' : item.reason}
                            onChange={e => updateSku(list, idx, 'reason', e.target.value)}
                            rows={2}
                            placeholder="Why this supplement is included for this patient..."
                            className="w-full text-xs bg-white border border-slate-200 rounded-lg px-3 py-2 focus:outline-none focus:border-teal-400 focus:ring-2 focus:ring-teal-400/10 resize-none transition-colors leading-relaxed"
                        />
                    </div>
                </div>
            </div>
        );
    }

    const hasStack = mandatory.length > 0 || optional.length > 0;
    const hasNutrients = recommendedNutrients.length > 0;

    return (
        <div className="space-y-4">
            {/* Edit toggle */}
            <div className="flex items-center justify-between">
                <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
                    Supplement Stack · {mandatory.length + optional.length} SKUs
                </p>
                <button
                    onClick={() => {
                        if (editing) { setMandatory(initMandatory); setOptional(initOptional); setSaveFeedback(null); }
                        setEditing(!editing);
                    }}
                    disabled={locked}
                    className={`flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-lg transition-colors ${editing ? 'bg-slate-100 text-slate-600 hover:bg-slate-200' : 'bg-teal-50 text-teal-600 hover:bg-teal-100 border border-teal-100'}`}
                >
                    {editing ? <X size={11} /> : <Edit3 size={11} />}
                    {locked ? 'Locked after decision' : editing ? 'Cancel' : 'Edit Stack'}
                </button>
            </div>

            {/* Mandatory */}
            {(mandatory.length > 0 || editing) && (
                <div className="space-y-2.5">
                    <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                            <span className="w-1.5 h-1.5 rounded-full bg-blue-500" />
                            <p className="text-xs font-semibold text-slate-600">Mandatory ({mandatory.length})</p>
                        </div>
                        {editing && (
                            <button onClick={() => addSku('mandatory')} className="flex items-center gap-1.5 text-xs text-teal-600 hover:text-teal-700 font-medium bg-teal-50 hover:bg-teal-100 px-2.5 py-1.5 rounded-lg transition-colors">
                                <Plus size={11} /> Add Supplement
                            </button>
                        )}
                    </div>
                    <div className={editing ? 'space-y-3' : 'grid grid-cols-1 sm:grid-cols-2 gap-2'}>
                        {mandatory.map((s, i) =>
                            editing
                                ? <SkuEditCard key={`m${i}`} item={s} list="mandatory" idx={i} />
                                : <SkuViewCard key={`m${i}`} item={s} label="Mandatory" />
                        )}
                    </div>
                </div>
            )}

            {/* Optional */}
            {(optional.length > 0 || editing) && (
                <div className="space-y-2.5">
                    <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                            <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                            <p className="text-xs font-semibold text-slate-600">Optional ({optional.length})</p>
                        </div>
                        {editing && (
                            <button onClick={() => addSku('optional')} className="flex items-center gap-1.5 text-xs text-teal-600 hover:text-teal-700 font-medium bg-teal-50 hover:bg-teal-100 px-2.5 py-1.5 rounded-lg transition-colors">
                                <Plus size={11} /> Add Supplement
                            </button>
                        )}
                    </div>
                    <div className={editing ? 'space-y-3' : 'grid grid-cols-1 sm:grid-cols-2 gap-2'}>
                        {optional.map((s, i) =>
                            editing
                                ? <SkuEditCard key={`o${i}`} item={s} list="optional" idx={i} />
                                : <SkuViewCard key={`o${i}`} item={s} label="Optional" />
                        )}
                    </div>
                </div>
            )}

            {/* Save bar */}
            {editing && (
                <div className="bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 flex items-center gap-3 flex-wrap">
                    <button
                        onClick={saveStack}
                        disabled={saving || locked}
                        className="flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-semibold bg-teal-500 hover:bg-teal-600 text-white transition-colors disabled:opacity-50 shadow-sm"
                    >
                        {saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                        Save Stack Changes
                    </button>
                    <button
                        onClick={() => { setMandatory(initMandatory); setOptional(initOptional); setEditing(false); setSaveFeedback(null); }}
                        disabled={locked}
                        className="px-4 py-2.5 rounded-xl text-sm font-medium text-slate-500 hover:bg-slate-100 transition-colors"
                    >
                        Discard Changes
                    </button>
                    {saveFeedback && (
                        <p className={`text-xs flex items-center gap-1.5 ${saveFeedback.ok ? 'text-teal-600' : 'text-red-500'}`}>
                            {saveFeedback.ok ? <CheckCircle2 size={12} /> : <AlertCircle size={12} />}
                            {saveFeedback.msg}
                        </p>
                    )}
                </div>
            )}

            {!hasStack && !editing && !hasNutrients && (
                <p className="text-sm text-slate-400">No supplement plan generated yet</p>
            )}

            {/* Recommended nutrients (read-only) */}
            {hasNutrients && (
                <div className="space-y-1.5">
                    <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Recommended Nutrients · {recommendedNutrients.length}</p>
                    <div className="divide-y divide-slate-50">
                        {recommendedNutrients.map((r, i) => {
                            const ro = asObj(r);
                            if (!ro) return null;
                            return (
                                <div key={i} className="py-2.5 flex items-start gap-3">
                                    <div className="flex-1 min-w-0">
                                        <p className="text-sm font-medium text-slate-800">{str(ro.name)}</p>
                                        {Boolean(ro.reason) && <p className="text-xs text-slate-400 mt-0.5">{str(ro.reason)}</p>}
                                    </div>
                                    <div className="flex items-center gap-2 shrink-0">
                                        {Boolean(ro.dosage) && <span className="text-xs font-mono font-semibold bg-slate-50 border border-slate-100 px-2 py-0.5 rounded-md text-slate-700">{str(ro.dosage)}</span>}
                                        {Boolean(ro.priority) && (
                                            <span className={`text-xs px-1.5 py-0.5 rounded border font-medium capitalize ${str(ro.priority) === 'high' ? 'bg-red-50 text-red-600 border-red-100' : str(ro.priority) === 'medium' ? 'bg-amber-50 text-amber-600 border-amber-100' : 'bg-slate-50 text-slate-500 border-slate-100'}`}>
                                                {str(ro.priority)}
                                            </span>
                                        )}
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                </div>
            )}
        </div>
    );
}

// ─── Audit Log ────────────────────────────────────────────────────────────────

function AuditLogPanel({ logs }: { logs: CaseDetail['changeLogs'] }) {
    if (!logs || logs.length === 0) {
        return <p className="text-sm text-slate-400">No changes recorded yet</p>;
    }

    const actionIcon = (action: string) => {
        switch (action) {
            case 'approve': return <CheckCircle2 size={12} className="text-teal-500" />;
            case 'hold': return <AlertCircle size={12} className="text-red-500" />;
            case 'stack_edit': return <Edit3 size={12} className="text-blue-500" />;
            case 'regenerate': return <Activity size={12} className="text-amber-500" />;
            case 'note': return <MessageSquare size={12} className="text-slate-500" />;
            default: return <History size={12} className="text-slate-400" />;
        }
    };

    const actorBadge = (actor: string) => {
        switch (actor) {
            case 'doctor': return 'bg-teal-50 text-teal-700 border-teal-100';
            case 'admin': return 'bg-blue-50 text-blue-700 border-blue-100';
            default: return 'bg-slate-50 text-slate-600 border-slate-100';
        }
    };

    return (
        <div className="space-y-1">
            {logs.map(log => (
                <div key={log.id} className="flex items-start gap-3 py-3 border-b border-slate-50 last:border-0">
                    <div className="mt-0.5 shrink-0">{actionIcon(log.action)}</div>
                    <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                            <p className="text-sm text-slate-700">{log.summary}</p>
                            <span className={`text-xs px-1.5 py-0.5 rounded border font-medium capitalize ${actorBadge(log.actor)}`}>{log.actor}</span>
                        </div>
                        <p className="text-xs text-slate-400 mt-0.5">
                            {new Date(log.createdAt).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}
                        </p>
                        {Boolean(log.diff) && (
                            <details className="mt-1.5">
                                <summary className="text-xs text-slate-400 cursor-pointer hover:text-slate-600">View details</summary>
                                <pre className="text-xs text-slate-500 bg-slate-50 border border-slate-100 rounded-lg p-2 mt-1 overflow-auto max-h-40 font-mono">
                                    {JSON.stringify(log.diff, null, 2)}
                                </pre>
                            </details>
                        )}
                    </div>
                </div>
            ))}
        </div>
    );
}

// ─── Preliminary Report ───────────────────────────────────────────────────────

function PreliminaryReportPanel({ pack }: { pack: unknown }) {
    const o = asObj(pack);
    if (!o || Object.keys(o).length === 0) {
        return <p className="text-sm text-slate-400">No preliminary report available</p>;
    }

    // Handle the known PreliminaryLlmPackStored shape: { short: { overallSummary, deficiencyExplanations }, detailed: { ... } }
    const short = asObj(o.short);
    const detailed = asObj(o.detailed);

    if (short || detailed) {
        return (
            <div className="space-y-5">
                {Boolean(short?.overallSummary) && (
                    <div>
                        <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1.5">Overall Summary</p>
                        <p className="text-sm text-slate-700 leading-relaxed">{str(short?.overallSummary)}</p>
                    </div>
                )}
                {Boolean(detailed?.overallSummaryDetailed) && (
                    <div>
                        <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1.5">Detailed Summary</p>
                        <p className="text-sm text-slate-700 leading-relaxed">{str(detailed?.overallSummaryDetailed)}</p>
                    </div>
                )}
                {asArr(short?.deficiencyExplanations).length > 0 && (
                    <div>
                        <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2">Deficiency Explanations</p>
                        <div className="divide-y divide-slate-50">
                            {asArr(short?.deficiencyExplanations).map((item, i) => {
                                const d = asObj(item);
                                if (!d) return null;
                                return (
                                    <div key={i} className="py-2.5">
                                        <div className="flex items-center gap-2 mb-0.5">
                                            <p className="text-sm font-semibold text-slate-800">{str(d.name)}</p>
                                            {Boolean(d.severity) && (
                                                <span className={`text-xs px-1.5 py-0.5 rounded border font-medium capitalize ${str(d.severity) === 'high' ? 'bg-red-50 text-red-600 border-red-100' : str(d.severity) === 'moderate' ? 'bg-amber-50 text-amber-600 border-amber-100' : 'bg-slate-50 text-slate-500 border-slate-100'}`}>
                                                    {str(d.severity)}
                                                </span>
                                            )}
                                        </div>
                                        {Boolean(d.explanation) && <p className="text-xs text-slate-500 leading-relaxed">{str(d.explanation)}</p>}
                                    </div>
                                );
                            })}
                        </div>
                    </div>
                )}
                {asArr(detailed?.deficiencyDetailedExplanations).length > 0 && (
                    <div>
                        <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2">Detailed Explanations</p>
                        <div className="divide-y divide-slate-50">
                            {asArr(detailed?.deficiencyDetailedExplanations).map((item, i) => {
                                const d = asObj(item);
                                if (!d) return null;
                                return (
                                    <div key={i} className="py-2.5">
                                        <p className="text-sm font-semibold text-slate-800 mb-0.5">{str(d.name)}</p>
                                        <p className="text-xs text-slate-600 leading-relaxed">{str(d.detailedExplanation)}</p>
                                    </div>
                                );
                            })}
                        </div>
                    </div>
                )}
            </div>
        );
    }

    // Fallback for any other shape — render each top-level key sensibly
    return (
        <div className="space-y-4">
            {Object.entries(o).map(([key, val]) => {
                if (val == null) return null;
                const label = key.replace(/_/g, ' ').replace(/([A-Z])/g, ' $1').trim();
                return (
                    <div key={key}>
                        <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1.5">{label}</p>
                        {typeof val === 'string' ? (
                            <p className="text-sm text-slate-700 leading-relaxed">{val}</p>
                        ) : Array.isArray(val) ? (
                            <ul className="space-y-1">
                                {val.map((item, i) => (
                                    <li key={i} className="text-sm text-slate-600 flex gap-2">
                                        <span className="text-teal-400 shrink-0 mt-0.5">→</span>
                                        {typeof item === 'string' ? item : asObj(item)?.name ? str(asObj(item)?.name) : str(item)}
                                    </li>
                                ))}
                            </ul>
                        ) : (
                            <p className="text-sm text-slate-600">{typeof val === 'object' ? JSON.stringify(val, null, 2) : String(val)}</p>
                        )}
                    </div>
                );
            })}
        </div>
    );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function DoctorCasePage({ params }: { params: Promise<{ id: string }> }) {
    const { id } = use(params);
    const router = useRouter();

    const [caseData, setCaseData] = useState<CaseDetail | null>(null);
    const [loading, setLoading] = useState(true);
    const [note, setNote] = useState('');
    const [submitting, setSubmitting] = useState(false);
    const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; msg: string } | null>(null);
    const [activeTab, setActiveTab] = useState<DoctorCaseTabId>('doctor-report');

    const refetchCase = useCallback(() => {
        fetch(`/api/doctor/cases/${id}`)
            .then(r => r.json())
            .then(d => { setCaseData(d); });
    }, [id]);

    useEffect(() => {
        fetch(`/api/doctor/cases/${id}`)
            .then(async (r) => {
                const d = await r.json();
                if (!r.ok) {
                    setCaseData(null);
                    setFeedback({ type: 'error', msg: d.error || 'Case not available.' });
                    return;
                }
                setCaseData(d);
            })
            .catch(() => setFeedback({ type: 'error', msg: 'Failed to load case.' }))
            .finally(() => setLoading(false));
    }, [id]);

    useEffect(() => {
        if (!feedback) return;
        const timeout = window.setTimeout(() => {
            setFeedback(null);
        }, 3200);
        return () => window.clearTimeout(timeout);
    }, [feedback]);

    async function handleAction(
        action: 'approve' | 'note' | 'hold',
        noteOverride?: string,
        reportOverrides?: Record<string, unknown>,
    ) {
        if (!caseData) return;
        const isEscalatedPending =
            caseData.state === 'ESCALATION_PENDING' || caseData.escalationPending === true;
        if (isEscalatedPending && (action === 'approve' || action === 'hold')) {
            setFeedback({
                type: 'error',
                msg: 'Escalation pending admin regeneration. Approve/Hold is disabled until new IPD is generated.',
            });
            return;
        }
        const noteToSend = noteOverride !== undefined ? noteOverride.trim() : note.trim();
        if (action === 'note' && noteToSend.length < 10) {
            setFeedback({ type: 'error', msg: 'Note must be at least 10 characters.' });
            return;
        }
        setSubmitting(true);
        setFeedback(null);
        try {
            const res = await fetch(`/api/doctor/cases/${id}/review`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                credentials: 'include',
                body: JSON.stringify({
                    action,
                    note: noteToSend || undefined,
                    ...(action === 'approve' && reportOverrides
                        ? { overrides: reportOverrides }
                        : {}),
                }),
            });
            let data: { success?: boolean; error?: string; newState?: string } = {};
            try {
                data = await res.json();
            } catch {
                setFeedback({
                    type: 'error',
                    msg: `Server error (${res.status}). Please try again.`,
                });
                return;
            }
            if (!res.ok) {
                setFeedback({ type: 'error', msg: data.error || `Request failed (${res.status}).` });
                return;
            }
            if (data.success) {
                if (action === 'approve') {
                    // If doctor changed the stack, server creates a new IPD version.
                    // Re-fetch using the new version's ID (or the original if unchanged).
                    const fetchId = (data as { newIpdId?: string }).newIpdId ?? id;
                    await fetch(`/api/doctor/cases/${fetchId}`)
                        .then((r) => r.json())
                        .then((fresh) => {
                            setCaseData(fresh);
                        })
                        .catch(() => {
                            setCaseData((prev) =>
                                prev
                                    ? {
                                          ...prev,
                                          state: data.newState ?? prev.state,
                                          doctorApproved: true,
                                          escalationPending: false,
                                          stack:
                                              (data as { stack?: unknown }).stack ?? prev.stack,
                                      }
                                    : prev,
                            );
                        });
                } else {
                    setCaseData((prev) =>
                        prev
                            ? {
                                  ...prev,
                                  state: data.newState ?? prev.state,
                                  doctorApproved: prev.doctorApproved,
                                  escalationPending: action === 'hold' ? true : prev.escalationPending,
                              }
                            : prev,
                    );
                }
                setFeedback({
                    type: 'success',
                    msg:
                        action === 'approve'
                            ? 'Case approved. Stack and kit price updated for the patient checkout.'
                            : action === 'hold'
                                ? 'Case put on hold and escalated to admin.'
                                : 'Note saved.',
                });
                if (action === 'approve') {
                    setNote('');
                    setActiveTab('doctor-report');
                }
            } else {
                setFeedback({ type: 'error', msg: data.error || 'Action failed.' });
            }
        } catch {
            setFeedback({ type: 'error', msg: 'Network error.' });
        } finally {
            setSubmitting(false);
        }
    }

    if (loading) {
        return <div className="flex items-center justify-center py-24"><Loader2 size={22} className="animate-spin text-teal-400" /></div>;
    }
    if (!caseData) {
        return (
            <div className="flex flex-col items-center py-24 gap-3 text-slate-400 max-w-md mx-auto text-center px-4">
                <AlertCircle size={26} />
                <p className="text-sm text-slate-600">
                    {feedback?.msg ?? 'Case not found or not yet available for doctor review.'}
                </p>
                <button onClick={() => router.back()} className="text-xs text-teal-500 hover:underline">Go back</button>
            </div>
        );
    }

    const mins = minutesSince(caseData.adminApprovedAt ?? caseData.createdAt);
    const slaBreached = mins >= 5 * 60;
    // Single source of truth — stale doctorApproved flags in JSON must not block re-approval
    const isApproved = caseData.state === 'DOCTOR_APPROVED';
    const isEscalatedPending =
        caseData.state === 'ESCALATION_PENDING' || caseData.escalationPending === true;
    const ipdSections = asArr(caseData.ipdSections);

    /** Full tab list — panels below stay mounted by id; `showInDoctorNav` hides bar entries only. */
    const ALL_CASE_TABS: Array<{ id: DoctorCaseTabId; label: string; icon: React.ReactNode; showInDoctorNav: boolean }> = [
        { id: 'doctor-report', label: "Doctor's report", icon: <FileText size={13} />, showInDoctorNav: true },
        { id: 'blood', label: 'Blood report', icon: <Beaker size={13} />, showInDoctorNav: true },
        { id: 'questionnaire', label: 'Questionnaire', icon: <ClipboardList size={13} />, showInDoctorNav: true },
        { id: 'ipd', label: `IPD${ipdSections.length ? ` (${ipdSections.length})` : ''}`, icon: <FileText size={13} />, showInDoctorNav: false },
        { id: 'clinical', label: 'Clinical', icon: <Activity size={13} />, showInDoctorNav: false },
        { id: 'plan', label: 'Plan', icon: <Pill size={13} />, showInDoctorNav: false },
        { id: 'review', label: 'Review', icon: <MessageSquare size={13} />, showInDoctorNav: false },
        { id: 'audit', label: `Log${caseData.changeLogs?.length ? ` (${caseData.changeLogs.length})` : ''}`, icon: <History size={13} />, showInDoctorNav: false },
    ];
    const doctorNavTabs = ALL_CASE_TABS.filter(t => t.showInDoctorNav);

    return (
        <div className="max-w-5xl space-y-4">
            {/* Header */}
            <div className="flex items-start gap-3 flex-wrap">
                <button onClick={() => router.back()} className="p-2 rounded-xl border border-slate-200 text-slate-400 hover:bg-slate-50 hover:text-slate-700 transition-colors shrink-0 mt-0.5">
                    <ArrowLeft size={14} />
                </button>
                <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                        <div className="w-8 h-8 rounded-full bg-linear-to-br from-teal-400 to-blue-500 flex items-center justify-center text-white text-sm font-bold shrink-0">
                            {caseData.userName.charAt(0).toUpperCase()}
                        </div>
                        <h1 className="text-lg font-bold text-slate-900">{caseData.userName}</h1>
                        {caseData.userAge && <span className="text-sm text-slate-400">{caseData.userAge}y</span>}
                        {caseData.userGender && <span className="text-sm text-slate-400 capitalize">{caseData.userGender}</span>}
                        <span className={`text-xs px-2 py-0.5 rounded-md border font-medium ${isApproved ? 'bg-teal-50 text-teal-700 border-teal-100' : 'bg-amber-50 text-amber-700 border-amber-100'}`}>
                            {isApproved ? 'Approved' : isEscalatedPending ? 'Escalation Pending' : 'Pending Review'}
                        </span>
                        {slaBreached && !isApproved && (
                            <span className="text-xs bg-red-50 text-red-500 border border-red-100 px-2 py-0.5 rounded-md font-medium flex items-center gap-1">
                                <Clock size={10} /> SLA Breached
                            </span>
                        )}
                    </div>
                    <p className="text-xs text-slate-400 mt-1 ml-10">
                        IPD generated {new Date(caseData.createdAt).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}
                        {caseData.bodyScore != null && ` · Body Score ${caseData.bodyScore}/100`}
                    </p>
                </div>
            </div>

            {/* Tab bar — only Doctor's report, Blood report, Questionnaire (other tabs hidden, panels preserved below) */}
            <div className="flex flex-wrap rounded-xl border border-slate-200 overflow-hidden bg-white">
                {doctorNavTabs.map(tab => (
                    <button
                        key={tab.id}
                        type="button"
                        onClick={() => setActiveTab(tab.id)}
                        className={`min-w-0 flex-1 basis-[120px] flex items-center justify-center gap-1.5 px-1.5 py-2.5 text-xs sm:text-sm font-medium transition-colors ${activeTab === tab.id ? 'bg-teal-500 text-white' : 'text-slate-500 hover:bg-slate-50'}`}
                    >
                        {tab.icon}<span className="text-center leading-tight">{tab.label}</span>
                    </button>
                ))}
            </div>

            {/* ── TAB: IPD ──────────────────────────────────────────────────── */}
            {activeTab === 'ipd' && (
                <Panel icon={<FileText size={14} />} title={ipdSections.length ? `IPD — ${ipdSections.length} sections` : 'IPD Sections'}>
                    <div className="pt-2">
                        <IPDSectionsPanel sections={ipdSections} />
                    </div>
                </Panel>
            )}

            {/* ── TAB: Clinical ─────────────────────────────────────────────── */}
            {activeTab === 'clinical' && (
                <div className="space-y-4">
                    <Panel icon={<Activity size={14} />} title="Body Score & Severity Indices">
                        <div className="pt-3">
                            <BodyScorePanel
                                bodyScores={caseData.bodyScores}
                                bodyScore={caseData.bodyScore}
                                domainScores={caseData.domainScores}
                                severityIndices={caseData.severityIndices}
                            />
                        </div>
                    </Panel>

                    <Panel icon={<Target size={14} />} title={`Priority Deficiencies${caseData.deficiencies.length ? ` · ${caseData.deficiencies.length}` : ''}`}>
                        <div className="pt-3">
                            <DeficienciesPanel deficiencies={caseData.deficiencies} planCategories={asArr(caseData.planCategories)} />
                        </div>
                    </Panel>

                    {Boolean(caseData.labs) && (
                        <Panel icon={<Beaker size={14} />} title="Lab Results">
                            <div className="pt-3">
                                <LabsPanel labs={caseData.labs} />
                            </div>
                        </Panel>
                    )}

                    {Boolean(caseData.preliminaryLlmPack) && (
                        <Panel icon={<BarChart3 size={14} />} title="Preliminary Health Assessment" defaultOpen={false}>
                            <div className="pt-3">
                                <PreliminaryReportPanel pack={caseData.preliminaryLlmPack} />
                            </div>
                        </Panel>
                    )}

                    <Panel icon={<User size={14} />} title="Questionnaire" defaultOpen={false}>
                        <div className="pt-3">
                            {(() => {
                                const q = asObj(caseData.questionnaire);
                                if (!q || Object.keys(q).length === 0) return <p className="text-sm text-slate-400">No questionnaire data</p>;
                                return (
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8">
                                        {Object.entries(q).map(([key, val]) => (
                                            <div key={key} className="flex gap-3 py-1.5 border-b border-slate-50">
                                                <p className="text-xs text-slate-400 w-32 shrink-0 capitalize">{key.replace(/_/g, ' ')}</p>
                                                <p className="text-xs text-slate-700 flex-1">{typeof val === 'object' ? JSON.stringify(val) : String(val ?? '—')}</p>
                                            </div>
                                        ))}
                                    </div>
                                );
                            })()}
                        </div>
                    </Panel>
                </div>
            )}

            {/* ── TAB: Plan ─────────────────────────────────────────────────── */}
            {activeTab === 'plan' && (
                <Panel icon={<Pill size={14} />} title="Supplement Plan">
                    <div className="pt-3">
                        <EditableStackPanel
                            stack={caseData.stack}
                            recommendedNutrients={caseData.recommendedNutrients}
                            nutrientPlan={caseData.nutrientPlan}
                            caseId={caseData.id}
                            locked={isApproved || isEscalatedPending}
                            onStackSaved={(newStack) => {
                                setCaseData(prev => prev ? { ...prev, stack: newStack } : prev);
                            }}
                        />
                    </div>
                </Panel>
            )}

            {/* ── TAB: Review ───────────────────────────────────────────────── */}
            {activeTab === 'review' && (
                <div className="space-y-4">
                    {/* Existing approval info */}
                    {(caseData.doctorApprovedAt || caseData.doctorNote) && (
                        <div className="bg-slate-50 border border-slate-100 rounded-xl p-4 space-y-2">
                            {caseData.doctorNote && (
                                <div>
                                    <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1">Doctor Note</p>
                                    <p className="text-sm text-slate-700 leading-relaxed">{caseData.doctorNote}</p>
                                </div>
                            )}
                            {caseData.doctorApprovedAt && (
                                <p className="text-xs text-slate-400">
                                    Approved {new Date(caseData.doctorApprovedAt).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}
                                </p>
                            )}
                        </div>
                    )}

                    <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
                        <div className="flex items-center gap-2.5 px-5 py-3.5 border-b border-slate-50">
                            <MessageSquare size={14} className="text-slate-400" />
                            <span className="font-semibold text-slate-800 text-sm flex-1">Doctor Review</span>
                            {isApproved && (
                                <span className="flex items-center gap-1 text-xs text-teal-600 bg-teal-50 border border-teal-100 px-2 py-0.5 rounded-md">
                                    <CheckCircle2 size={10} /> Approved
                                </span>
                            )}
                            {isEscalatedPending && (
                                <span className="flex items-center gap-1 text-xs text-red-600 bg-red-50 border border-red-100 px-2 py-0.5 rounded-md">
                                    <AlertCircle size={10} /> Escalation pending
                                </span>
                            )}
                        </div>
                        <div className="px-5 py-4 space-y-4">
                            <div>
                                <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1.5">Clinical Note</label>
                                <textarea
                                    value={note}
                                    onChange={e => setNote(e.target.value)}
                                    rows={5}
                                    placeholder="Add clinical observations, dosage adjustments, concerns, or recommendations for this patient…"
                                    className="w-full px-3 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-teal-400 focus:ring-2 focus:ring-teal-400/10 resize-none leading-relaxed"
                                />
                                <p className="text-xs text-slate-400 mt-1 text-right">{note.length} chars</p>
                            </div>

                            {feedback && (
                                <div className={`flex items-start gap-2 rounded-xl px-3 py-2.5 text-xs ${feedback.type === 'success' ? 'bg-teal-50 border border-teal-100 text-teal-700' : 'bg-red-50 border border-red-100 text-red-600'}`}>
                                    {feedback.type === 'success' ? <CheckCircle2 size={12} className="mt-0.5 shrink-0" /> : <AlertCircle size={12} className="mt-0.5 shrink-0" />}
                                    {feedback.msg}
                                </div>
                            )}

                            <div className="flex gap-2">
                                <button
                                    onClick={() => handleAction('note')}
                                    disabled={submitting || note.trim().length < 10}
                                    className="flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-medium border border-slate-200 text-slate-600 hover:bg-slate-50 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                                >
                                    {submitting ? <Loader2 size={13} className="animate-spin" /> : <Send size={13} />}
                                    Save Note
                                </button>
                                <button
                                    onClick={() => handleAction('approve')}
                                    disabled={submitting || isApproved || isEscalatedPending}
                                    className="flex-1 flex items-center justify-center gap-2 py-2.5 rounded-xl text-sm font-semibold bg-teal-500 hover:bg-teal-600 text-white transition-colors disabled:opacity-50 disabled:cursor-not-allowed shadow-sm"
                                >
                                    {submitting ? <Loader2 size={13} className="animate-spin" /> : <CheckCircle2 size={13} />}
                                    {isApproved ? 'Already Approved' : isEscalatedPending ? 'Awaiting Admin Regeneration' : 'Approve Plan'}
                                </button>
                                <button
                                    onClick={() => handleAction('hold')}
                                    disabled={submitting || isEscalatedPending || isApproved}
                                    className="flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold border border-red-200 text-red-600 bg-red-50 hover:bg-red-100 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                                >
                                    {submitting ? <Loader2 size={13} className="animate-spin" /> : <AlertCircle size={13} />}
                                    {isApproved ? 'Already Approved' : isEscalatedPending ? 'Escalated' : 'Hold & Escalate'}
                                </button>
                            </div>

                            {!isApproved && (
                                <p className="text-xs text-slate-400 text-center leading-relaxed">
                                    {isEscalatedPending
                                        ? 'Admin must regenerate this IPD before doctor approval can continue.'
                                        : 'Approving marks this IPD as reviewed. The kit will proceed to packing once approved.'}
                                </p>
                            )}
                        </div>
                    </div>

                    <div className="flex items-start gap-2 bg-slate-50 border border-slate-100 rounded-xl px-4 py-3">
                        <Heart size={12} className="text-slate-400 mt-0.5 shrink-0" />
                        <p className="text-xs text-slate-400 leading-relaxed">
                            Pricing, tier, and commercial data are hidden. Clinical decisions must be made independently.
                        </p>
                    </div>
                </div>
            )}

            {/* ── TAB: Audit Log ──────────────────────────────────────────────── */}
            {activeTab === 'audit' && (
                <Panel icon={<History size={14} />} title="Change Log">
                    <div className="pt-3">
                        <AuditLogPanel logs={caseData.changeLogs} />
                    </div>
                </Panel>
            )}

            {/* ── TAB: Doctor's Report ─────────────────────────────────────────── */}
            {activeTab === 'doctor-report' && (
                <DoctorReportView
                    data={{
                        id: caseData.id,
                        userId: caseData.userId,
                        userName: caseData.userName,
                        userAge: caseData.userAge,
                        userGender: caseData.userGender,
                        version: caseData.version,
                        state: caseData.state,
                        createdAt: caseData.createdAt,
                        updatedAt: caseData.updatedAt,
                        bodyScore: caseData.bodyScore,
                        domainScores: caseData.domainScores,
                        severityIndices: caseData.severityIndices,
                        labs: caseData.labs,
                        questionnaire: caseData.questionnaire,
                        secondaryQuestionnaire: caseData.secondaryQuestionnaire,
                        stack: caseData.stack,
                        ipdSections: caseData.ipdSections,
                        ipdMetadata: caseData.ipdMetadata,
                        deficiencies: caseData.deficiencies,
                        doctorApproved: caseData.doctorApproved,
                        doctorApprovedAt: caseData.doctorApprovedAt,
                        doctorNote: caseData.doctorNote,
                        doctorReportOverrides: caseData.doctorReportOverrides,
                    }}
                    onApprove={(clinicalNote, overrides) =>
                        handleAction('approve', clinicalNote, overrides as Record<string, unknown>)
                    }
                    onHold={() => handleAction('hold')}
                    onDraftSaved={refetchCase}
                    actionState={{
                        submitting,
                        approved: isApproved,
                        escalated: isEscalatedPending,
                        feedback,
                    }}
                />
            )}

            {/* ── TAB: Blood report (user uploads) — same idea as admin IPD blood tab ── */}
            {activeTab === 'blood' && (
                <div className="space-y-4">
                    {(() => {
                        const bloodReports = caseData.bloodReports ?? [];
                        const hasLabs = caseData.labs != null && Object.keys(asObj(caseData.labs) ?? {}).length > 0;
                        const anyBloodReportHasResults = bloodReports.some(br => br.results != null);
                        if (bloodReports.length === 0 && !hasLabs) {
                            return (
                                <p className="text-sm text-slate-400 py-6 text-center">
                                    No blood report or lab snapshot on file for this patient.
                                </p>
                            );
                        }
                        return (
                            <>
                                {bloodReports.map(br => (
                                    <Panel
                                        key={br.id}
                                        icon={<Beaker size={14} />}
                                        title={`${br.reportType} · ${br.status.replace(/_/g, ' ')}`}
                                        badge={<span className="text-xs text-slate-400 font-normal">{fmtDateTime(br.createdAt)}</span>}
                                    >
                                        <div className="pt-3 space-y-4">
                                            {br.fileUrl ? (
                                                <a
                                                    href={br.fileUrl}
                                                    target="_blank"
                                                    rel="noopener noreferrer"
                                                    className="inline-flex items-center gap-1.5 text-sm font-medium text-teal-600 hover:text-teal-700"
                                                >
                                                    <ExternalLink size={14} /> View blood report
                                                </a>
                                            ) : br.reportType === 'uploaded' ? (
                                                <p className="text-xs text-slate-400">No file stored for this upload.</p>
                                            ) : (
                                                <p className="text-xs text-slate-400">No file for this Thyrocare request.</p>
                                            )}
                                            {br.results != null && (
                                                <div>
                                                    <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2">Parsed markers</p>
                                                    <LabsPanel labs={br.results} />
                                                </div>
                                            )}
                                        </div>
                                    </Panel>
                                ))}
                                {hasLabs && !anyBloodReportHasResults && (
                                    <Panel icon={<Beaker size={14} />} title="Labs on record" defaultOpen>
                                        <div className="pt-3">
                                            <p className="text-xs text-slate-400 mb-2">
                                                Structured lab data (shown when blood report rows have no parsed markers yet).
                                            </p>
                                            <LabsPanel labs={caseData.labs} />
                                        </div>
                                    </Panel>
                                )}
                            </>
                        );
                    })()}
                </div>
            )}

            {/* ── TAB: Questionnaire — HumanReadableQuestionnaire (same as admin) ── */}
            {activeTab === 'questionnaire' && (
                <div className="space-y-4">
                    <Panel icon={<ClipboardList size={14} />} title="Primary questionnaire (quiz answers)">
                        <div className="pt-3">
                            <HumanReadableQuestionnaire questionnaire={caseData.questionnaire} />
                        </div>
                    </Panel>
                    <Panel icon={<ClipboardList size={14} />} title="Secondary questionnaire (post-payment)" defaultOpen={false}>
                        <div className="pt-3">
                            <HumanReadableQuestionnaire questionnaire={caseData.secondaryQuestionnaire} />
                        </div>
                    </Panel>
                </div>
            )}
        </div>
    );
}
