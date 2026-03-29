'use client';

import { useEffect, useState, useCallback } from 'react';
import {
    ChevronLeft, ChevronRight, RefreshCw, ClipboardList, ArrowLeft,
    Activity, Beaker, Pill, DollarSign, User, FileText,
    AlertTriangle, RotateCcw, Loader2, ChevronDown, ChevronUp,
    ExternalLink, MessageCircle, Target, BarChart3, History,
    Edit3, CheckCircle2, MessageSquare,
} from 'lucide-react';
import Dropdown from '@/components/admin/Dropdown';
import WhatsAppModal from '@/components/admin/WhatsAppModal';
import IPDDocumentView from '@/components/admin/IPDDocumentView';

// ─── Types ────────────────────────────────────────────────────────────────────

interface IPDRow {
    id: string;
    userId: string;
    userName: string;
    userPhone: string;
    userAge?: number;
    userGender?: string;
    version: number;
    state: string;
    reportType: string;
    createdAt: string;
    updatedAt: string;
    questionnaire: unknown;
    secondaryQuestionnaire: unknown;
    labs: unknown;
    bodyScores: unknown;
    clinicalEvaluation: unknown;
    nutrientPlan: unknown;
    pricing: unknown;
    rulebookVersions?: unknown;
    changeLogs?: Array<{
        id: string;
        actor: string;
        action: string;
        summary: string;
        diff: unknown;
        createdAt: string;
    }>;
}

interface Pagination { total: number; page: number; limit: number; pages: number; }

// ─── Constants ────────────────────────────────────────────────────────────────

const STATE_COLORS: Record<string, string> = {
    DATA_CAPTURED: 'bg-slate-100 text-slate-600 border-slate-200',
    STACK_GENERATED: 'bg-blue-50 text-blue-700 border-blue-200',
    DOCTOR_APPROVED: 'bg-teal-50 text-teal-700 border-teal-200',
    ACTIVE_CYCLE: 'bg-teal-100 text-teal-700 border-teal-200',
    REVIEW_WINDOW: 'bg-amber-50 text-amber-700 border-amber-200',
    IPD_GENERATED: 'bg-violet-50 text-violet-700 border-violet-200',
    PAUSED: 'bg-slate-100 text-slate-500 border-slate-200',
    TERMINATED: 'bg-red-50 text-red-600 border-red-200',
};

const STATE_OPTIONS = [
    { value: '', label: 'All states' },
    { value: 'DATA_CAPTURED', label: 'Data Captured' },
    { value: 'STACK_GENERATED', label: 'Stack Generated' },
    { value: 'IPD_GENERATED', label: 'IPD Generated' },
    { value: 'DOCTOR_APPROVED', label: 'Doctor Approved' },
    { value: 'ACTIVE_CYCLE', label: 'Active Cycle' },
    { value: 'REVIEW_WINDOW', label: 'Review Window' },
    { value: 'PAUSED', label: 'Paused' },
    { value: 'TERMINATED', label: 'Terminated' },
];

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
function fmtDate(d: string) {
    return new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}
function fmtDateTime(d: string) {
    return new Date(d).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}
function labStatusClass(status?: string) {
    switch ((status || '').toLowerCase()) {
        case 'high': case 'critical': return 'text-red-600 bg-red-50 border-red-100';
        case 'low': return 'text-amber-600 bg-amber-50 border-amber-100';
        default: return 'text-teal-700 bg-teal-50 border-teal-100';
    }
}

// ─── Section Wrapper ──────────────────────────────────────────────────────────

function ReportSection({ icon, title, badge, children, defaultOpen = true }: {
    icon: React.ReactNode;
    title: string;
    badge?: React.ReactNode;
    children: React.ReactNode;
    defaultOpen?: boolean;
}) {
    const [open, setOpen] = useState(defaultOpen);
    return (
        <div className="border border-slate-100 rounded-xl overflow-hidden bg-white shadow-sm">
            <button
                onClick={() => setOpen(v => !v)}
                className="w-full flex items-center gap-3 px-5 py-3.5 bg-slate-50/60 hover:bg-slate-50 transition-colors text-left"
            >
                <span className="text-slate-400 shrink-0">{icon}</span>
                <span className="font-semibold text-slate-800 text-sm flex-1">{title}</span>
                {badge}
                {open
                    ? <ChevronUp size={13} className="text-slate-300 shrink-0" />
                    : <ChevronDown size={13} className="text-slate-300 shrink-0" />}
            </button>
            {open && <div className="px-5 py-4">{children}</div>}
        </div>
    );
}

// ─── Body Score ───────────────────────────────────────────────────────────────

function BodyScoreBlock({ bodyScores }: { bodyScores: unknown }) {
    const bs = asObj(bodyScores);
    if (!bs) return <p className="text-sm text-slate-400">No body score data</p>;

    const overall = (bs.overallScore ?? bs.bodyScore ?? bs.overall) as number | undefined;
    const domains = [
        ['Energy', bs.energy ?? bs.energyScore],
        ['Sleep', bs.sleep ?? bs.sleepScore],
        ['Stress', bs.stress ?? bs.stressScore],
        ['Gut', bs.gut ?? bs.gutScore],
        ['Skin & Hair', bs.skinHair ?? bs.skinHairScore],
        ['Hormonal', bs.hormonal ?? bs.hormonalScore],
        ['Metabolic', bs.metabolic],
        ['Inflammation', bs.inflammation],
        ['Nutrient Resilience', bs.nutrientResilience],
    ].filter(([, v]) => v != null);

    const sevIdx = asObj(bs.severityIndices);
    const barClass = (v: number) => v >= 70 ? 'bg-teal-400' : v >= 50 ? 'bg-amber-400' : 'bg-red-400';

    return (
        <div className="space-y-4">
            <div className="flex items-start gap-8 flex-wrap">
                {overall != null && (() => {
                    const r = 30, circ = 2 * Math.PI * r;
                    const dash = (overall / 100) * circ;
                    const c = overall >= 70 ? '#14b8a6' : overall >= 50 ? '#f59e0b' : '#f87171';
                    return (
                        <div className="flex flex-col items-center gap-1 shrink-0">
                            <svg width="76" height="76" viewBox="0 0 76 76">
                                <circle cx="38" cy="38" r={r} fill="none" stroke="#f1f5f9" strokeWidth="7" />
                                <circle cx="38" cy="38" r={r} fill="none" stroke={c} strokeWidth="7"
                                    strokeDasharray={`${dash} ${circ}`} strokeLinecap="round" transform="rotate(-90 38 38)" />
                                <text x="38" y="44" textAnchor="middle" fontSize="16" fontWeight="700" fill="#0f172a">{overall}</text>
                            </svg>
                            <p className="text-xs text-slate-400">Body Score</p>
                        </div>
                    );
                })()}
                {domains.length > 0 && (
                    <div className="flex-1 space-y-2 min-w-52">
                        {domains.map(([label, value]) => (
                            <div key={String(label)} className="flex items-center gap-3">
                                <span className="text-xs text-slate-500 w-28 shrink-0">{String(label)}</span>
                                <div className="flex-1 h-1.5 bg-slate-100 rounded-full overflow-hidden">
                                    <div className={`h-full rounded-full ${barClass(Number(value))}`} style={{ width: `${value}%` }} />
                                </div>
                                <span className="text-xs font-semibold text-slate-700 w-7 text-right">{String(value)}</span>
                            </div>
                        ))}
                    </div>
                )}
            </div>
            {sevIdx && Object.keys(sevIdx).length > 0 && (
                <div>
                    <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2">Severity Indices</p>
                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
                        {Object.entries(sevIdx).map(([key, val]) => (
                            <div key={key} className="bg-slate-50 border border-slate-100 rounded-lg px-3 py-2">
                                <p className="text-xs text-slate-400">{key.replace(/([A-Z])/g, ' $1').trim()}</p>
                                <p className="text-sm font-bold text-slate-800 mt-0.5">{String(val)}</p>
                            </div>
                        ))}
                    </div>
                </div>
            )}
        </div>
    );
}

// ─── Labs ─────────────────────────────────────────────────────────────────────

function LabsBlock({ labs }: { labs: unknown }) {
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

    if (!markers.length) return <p className="text-sm text-slate-400">No lab data</p>;

    const abnormal = markers.filter(m => m.status && m.status.toLowerCase() !== 'normal');

    return (
        <div className="space-y-3">
            {abnormal.length > 0 && (
                <div className="flex items-start gap-2 flex-wrap bg-amber-50 border border-amber-100 rounded-xl px-3 py-2.5">
                    <AlertTriangle size={13} className="text-amber-500 mt-0.5 shrink-0" />
                    <div className="flex flex-wrap gap-1.5 flex-1">
                        {abnormal.map((m, i) => (
                            <span key={i} className={`text-xs px-2 py-0.5 rounded border font-medium capitalize ${labStatusClass(m.status)}`}>
                                {m.name} — {str(m.status)}
                            </span>
                        ))}
                    </div>
                </div>
            )}
            <div className="overflow-x-auto">
                <table className="w-full text-xs">
                    <thead>
                        <tr className="border-b border-slate-100">
                            {['Marker', 'Value', 'Reference Range', 'Status'].map(h => (
                                <th key={h} className="text-left py-2 px-3 text-slate-400 font-semibold uppercase tracking-wider">{h}</th>
                            ))}
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-50">
                        {markers.map((m, i) => (
                            <tr key={i} className={m.status && m.status.toLowerCase() !== 'normal' ? 'bg-amber-50/30' : ''}>
                                <td className="py-2 px-3 font-medium text-slate-700">{m.name}</td>
                                <td className="py-2 px-3 font-mono text-slate-600">{str(m.value)}{m.unit ? ` ${m.unit}` : ''}</td>
                                <td className="py-2 px-3 text-slate-400">{m.referenceRange || '—'}</td>
                                <td className="py-2 px-3">
                                    {m.status
                                        ? <span className={`px-1.5 py-0.5 rounded border font-medium capitalize ${labStatusClass(m.status)}`}>{m.status}</span>
                                        : '—'}
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
        </div>
    );
}

// ─── Nutrient Plan & Stack ────────────────────────────────────────────────────

function NutrientPlanBlock({ nutrientPlan, clinicalEvaluation }: { nutrientPlan: unknown; clinicalEvaluation: unknown }) {
    const ce = asObj(clinicalEvaluation);
    const stackData = asObj(ce?.stack);
    const recommendations = asArr(ce?.recommendedNutrients);
    const np = asObj(nutrientPlan);
    const npItems = asArr(np?.items ?? np?.nutrients ?? np?.plan);
    const dietGuidance = asObj(np?.dietGuidance);
    const mandatorySkus = asArr(stackData?.mandatory);
    const optionalSkus = asArr(stackData?.optional);
    const hasStack = mandatorySkus.length > 0 || optionalSkus.length > 0;

    function SkuCard({ sku, label }: { sku: unknown; label: 'Mandatory' | 'Optional' }) {
        const o = asObj(sku);
        if (!o) return null;
        return (
            <div className="border border-slate-100 rounded-xl p-3.5 space-y-1.5">
                <div className="flex items-start justify-between gap-2">
                    <p className="text-sm font-semibold text-slate-800">{str(o.name ?? o.displayName ?? o.skuCode)}</p>
                    <span className={`text-xs px-1.5 py-0.5 rounded font-medium shrink-0 ${label === 'Mandatory' ? 'bg-blue-50 text-blue-600' : 'bg-amber-50 text-amber-600'}`}>{label}</span>
                </div>
                {Boolean(o.skuCode) && <p className="text-xs font-mono text-slate-400">{str(o.skuCode)}</p>}
                <div className="flex flex-wrap gap-1.5">
                    {Boolean(o.dosagePerDay) && <span className="text-xs bg-slate-50 border border-slate-100 px-2 py-0.5 rounded-md text-slate-500">{str(o.dosagePerDay)}</span>}
                    {Boolean(o.durationWeeks) && <span className="text-xs bg-slate-50 border border-slate-100 px-2 py-0.5 rounded-md text-slate-500">{str(o.durationWeeks)}w</span>}
                    {Boolean(o.category) && <span className="text-xs bg-slate-50 border border-slate-100 px-2 py-0.5 rounded-md text-slate-500">{str(o.category)}</span>}
                </div>
                {Boolean(o.reason) && <p className="text-xs text-slate-400 leading-relaxed">{str(o.reason)}</p>}
            </div>
        );
    }

    return (
        <div className="space-y-5">
            {hasStack && (
                <div className="space-y-2">
                    <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
                        Supplement Stack · {mandatorySkus.length + optionalSkus.length} SKUs
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {mandatorySkus.map((s, i) => <SkuCard key={`m${i}`} sku={s} label="Mandatory" />)}
                        {optionalSkus.map((s, i) => <SkuCard key={`o${i}`} sku={s} label="Optional" />)}
                    </div>
                </div>
            )}

            {recommendations.length > 0 && (
                <div className="space-y-1.5">
                    <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Recommended Nutrients · {recommendations.length}</p>
                    <div className="divide-y divide-slate-50">
                        {recommendations.map((r, i) => {
                            const ro = asObj(r);
                            if (!ro) return null;
                            return (
                                <div key={i} className="py-2.5 flex items-start gap-3">
                                    <div className="flex-1 min-w-0">
                                        <p className="text-sm font-medium text-slate-800">{str(ro.name)}</p>
                                        {Boolean(ro.reason) && <p className="text-xs text-slate-400 mt-0.5">{str(ro.reason)}</p>}
                                    </div>
                                    <div className="flex items-center gap-2 shrink-0">
                                        {Boolean(ro.dosage) && <span className="text-xs font-mono bg-slate-50 border border-slate-100 px-2 py-0.5 rounded-md text-slate-600">{str(ro.dosage)}</span>}
                                        {Boolean(ro.priority) && (
                                            <span className={`text-xs px-1.5 py-0.5 rounded font-medium capitalize border ${ro.priority === 'high' ? 'bg-red-50 text-red-600 border-red-100' : ro.priority === 'medium' ? 'bg-amber-50 text-amber-600 border-amber-100' : 'bg-slate-50 text-slate-500 border-slate-100'}`}>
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

            {npItems.length > 0 && (
                <div className="space-y-1.5">
                    <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Plan Items</p>
                    <div className="divide-y divide-slate-50">
                        {npItems.map((item, i) => {
                            const io = asObj(item);
                            if (!io) return <div key={i} className="py-2 text-xs text-slate-500">{str(item)}</div>;
                            return (
                                <div key={i} className="py-2.5">
                                    <p className="text-sm font-medium text-slate-800">{str(io.name ?? io.title)}</p>
                                    {Boolean(io.description) && <p className="text-xs text-slate-400 mt-0.5">{str(io.description)}</p>}
                                </div>
                            );
                        })}
                    </div>
                </div>
            )}

            {dietGuidance && (
                <div className="bg-teal-50 border border-teal-100 rounded-xl p-4 space-y-2">
                    <p className="text-xs font-semibold text-teal-700 uppercase tracking-wider">Dietary Guidance</p>
                    {dietGuidance.proteinTargetGramsPerDay != null && (
                        <p className="text-sm text-teal-800">Protein target: <strong>{str(dietGuidance.proteinTargetGramsPerDay)}g / day</strong></p>
                    )}
                    {asArr(dietGuidance.keyDirectives).length > 0 && (
                        <ul className="space-y-1">
                            {asArr(dietGuidance.keyDirectives).map((d, i) => (
                                <li key={i} className="text-xs text-teal-700 flex gap-2">
                                    <span className="text-teal-400 shrink-0">→</span>{str(d)}
                                </li>
                            ))}
                        </ul>
                    )}
                </div>
            )}

            {!hasStack && recommendations.length === 0 && npItems.length === 0 && (
                <p className="text-sm text-slate-400">No nutrient plan data</p>
            )}
        </div>
    );
}

// ─── Pricing ──────────────────────────────────────────────────────────────────

function PricingBlock({ pricing }: { pricing: unknown }) {
    const p = asObj(pricing);
    if (!p) return <p className="text-sm text-slate-400">No pricing data</p>;

    const fields = [
        ['Final MRP', p.finalMRP != null ? `₹${p.finalMRP}` : (p.price != null ? `₹${p.price}` : null)],
        ['COGS', p.cogs != null ? `₹${p.cogs}` : (p.cogsMonthly != null ? `₹${p.cogsMonthly}` : null)],
        ['Operational Cost', p.operationalCost != null ? `₹${p.operationalCost}` : null],
        ['CBV', p.cbv != null ? `₹${p.cbv}` : null],
        ['Min Price (Floor)', p.minPrice != null ? `₹${p.minPrice}` : null],
        ['Max Price (Ceiling)', p.maxPrice != null ? `₹${p.maxPrice}` : null],
        ['Internal Price', p.internalPrice != null ? `₹${p.internalPrice}` : null],
        ['Market Price', p.marketPrice != null ? `₹${p.marketPrice}` : null],
        ['Candidate Price', p.candidatePrice != null ? `₹${p.candidatePrice}` : null],
        ['Gross Margin', p.grossMargin != null ? `${p.grossMargin}%` : (p.grossMarginPercent != null ? `${p.grossMarginPercent}%` : null)],
        ['Pricing Logic', p.pricingLogic],
        ['Conflict', p.constraintConflict != null ? (p.constraintConflict ? 'Yes' : 'No') : null],
        ['Savings', p.savingsPercent != null ? `${p.savingsPercent}%` : null],
        ['Separate Price', p.totalSeparatePrice != null ? `₹${p.totalSeparatePrice}` : null],
    ].filter(([, v]) => v != null);

    const warnings = asArr(p.warnings);
    const resetAdv = asObj(p.resetAdvantage);
    const compItems = asArr(p.comparisonItems);

    return (
        <div className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
                {fields.map(([label, value]) => (
                    <div key={String(label)} className="bg-slate-50 border border-slate-100 rounded-xl px-4 py-3">
                        <p className="text-xs text-slate-400 mb-1">{String(label)}</p>
                        <p className="text-sm font-bold text-slate-800">{String(value)}</p>
                    </div>
                ))}
            </div>

            {warnings.length > 0 && (
                <div className="space-y-1">
                    {warnings.map((w, i) => (
                        <div key={i} className="flex items-start gap-2 bg-amber-50 border border-amber-100 rounded-xl px-3 py-2 text-xs text-amber-700">
                            <AlertTriangle size={12} className="mt-0.5 shrink-0" />
                            <span>{String(w)}</span>
                        </div>
                    ))}
                </div>
            )}

            {resetAdv && (
                <div>
                    <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2">Reset Advantage (3-Month)</p>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                        {[
                            ['M1 Total', `₹${resetAdv.month1Total}`],
                            ['M2 Est.', `₹${resetAdv.month2Estimated}`],
                            ['M3 Est.', `₹${resetAdv.month3Estimated}`],
                            ['3M Total', `₹${resetAdv.threeMonthTotal}`],
                            ['Blended GM', `${resetAdv.blendedGM}%`],
                            ['Eligible', resetAdv.eligible ? 'Yes' : 'No'],
                        ].map(([l, v]) => (
                            <div key={String(l)} className="bg-teal-50/50 border border-teal-100 rounded-xl px-3 py-2">
                                <p className="text-xs text-teal-500 mb-0.5">{String(l)}</p>
                                <p className="text-sm font-bold text-teal-800">{String(v)}</p>
                            </div>
                        ))}
                    </div>
                </div>
            )}

            {compItems.length > 0 && (
                <div>
                    <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2">Competition Comparison</p>
                    <div className="overflow-x-auto">
                        <table className="w-full text-xs">
                            <thead><tr className="border-b border-slate-100">
                                <th className="text-left py-2 px-2 text-slate-400 font-semibold uppercase">Item</th>
                                <th className="text-right py-2 px-2 text-slate-400 font-semibold uppercase">Separate Price</th>
                            </tr></thead>
                            <tbody className="divide-y divide-slate-50">
                                {compItems.map((c, i) => {
                                    const co = asObj(c);
                                    return (
                                        <tr key={i}>
                                            <td className="py-1.5 px-2 text-slate-700">{str(co?.item)}</td>
                                            <td className="py-1.5 px-2 text-right font-mono text-slate-600">₹{str(co?.separatePrice)}</td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                </div>
            )}
        </div>
    );
}

// ─── Questionnaire ────────────────────────────────────────────────────────────

function QuestionnaireBlock({ questionnaire }: { questionnaire: unknown }) {
    const q = asObj(questionnaire);
    if (!q || Object.keys(q).length === 0) return <p className="text-sm text-slate-400">No questionnaire data</p>;

    return (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8">
            {Object.entries(q).map(([key, value]) => (
                <div key={key} className="flex gap-3 py-1.5 border-b border-slate-50">
                    <p className="text-xs text-slate-400 w-36 shrink-0 capitalize">{key.replace(/_/g, ' ')}</p>
                    <p className="text-xs text-slate-700 flex-1">
                        {typeof value === 'object' ? JSON.stringify(value) : String(value ?? '—')}
                    </p>
                </div>
            ))}
        </div>
    );
}

// ─── LLM IPD Sections ────────────────────────────────────────────────────────

function IpdSectionsBlock({ sections }: { sections: unknown[] }) {
    return (
        <div className="space-y-3">
            {sections.map((s, i) => {
                const so = asObj(s);
                if (!so) return null;
                return (
                    <div key={i} className="border border-slate-100 rounded-xl overflow-hidden">
                        <div className="bg-slate-50 px-4 py-2.5 border-b border-slate-100 flex items-center gap-2">
                            <span className="text-xs font-mono text-teal-600 font-semibold bg-teal-50 border border-teal-100 px-1.5 py-0.5 rounded">
                                {String(so.sectionNumber ?? i + 1).padStart(2, '0')}
                            </span>
                            <span className="text-sm font-semibold text-slate-800">{str(so.title)}</span>
                        </div>
                        <div className="px-4 py-3">
                            {Boolean(so.content) && (
                                <div
                                    className="prose prose-sm max-w-none text-slate-700 text-sm leading-relaxed"
                                    dangerouslySetInnerHTML={{ __html: str(so.content) }}
                                />
                            )}
                            {Boolean(so.sealedInternalBlock) && (
                                <details className="mt-3">
                                    <summary className="text-xs font-semibold text-slate-400 uppercase tracking-wider cursor-pointer hover:text-slate-600 select-none">
                                        Internal data block ▸
                                    </summary>
                                    <pre className="mt-2 p-3 bg-slate-900 rounded-lg text-xs text-green-400 font-mono overflow-auto max-h-48 whitespace-pre-wrap">
                                        {str(so.sealedInternalBlock)}
                                    </pre>
                                </details>
                            )}
                        </div>
                    </div>
                );
            })}
        </div>
    );
}

// ─── Preliminary Pack Block ───────────────────────────────────────────────────

function PreliminaryPackBlock({ pack }: { pack: unknown }) {
    const o = asObj(pack);
    if (!o) return <p className="text-sm text-slate-400">No preliminary data</p>;

    const short = asObj(o.short);
    const detailed = asObj(o.detailed);

    if (short || detailed) {
        return (
            <div className="space-y-5">
                {Boolean(short?.overallSummary) && (
                    <div>
                        <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1.5">Summary</p>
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
                                const sev = str(d.severity);
                                return (
                                    <div key={i} className="py-2.5">
                                        <div className="flex items-center gap-2 mb-0.5">
                                            <p className="text-sm font-semibold text-slate-800">{str(d.name)}</p>
                                            {Boolean(d.severity) && (
                                                <span className={`text-xs px-1.5 py-0.5 rounded border font-medium capitalize ${sev === 'high' ? 'bg-red-50 text-red-600 border-red-100' : sev === 'moderate' ? 'bg-amber-50 text-amber-600 border-amber-100' : 'bg-slate-50 text-slate-500 border-slate-100'}`}>
                                                    {sev}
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

    // Fallback for unknown shapes
    return (
        <div className="space-y-3">
            {Object.entries(o).map(([key, val]) => {
                if (val == null) return null;
                const label = key.replace(/_/g, ' ').replace(/([A-Z])/g, ' $1').trim();
                return (
                    <div key={key}>
                        <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1">{label}</p>
                        <p className="text-sm text-slate-700 leading-relaxed">
                            {typeof val === 'string' ? val : Array.isArray(val) ? val.map(str).join(', ') : JSON.stringify(val)}
                        </p>
                    </div>
                );
            })}
        </div>
    );
}

// ─── Full IPD Report Viewer ───────────────────────────────────────────────────

// ─── Audit Log ────────────────────────────────────────────────────────────────

function AdminAuditLog({ logs }: { logs: NonNullable<IPDRow['changeLogs']> }) {
    if (!logs || logs.length === 0) {
        return <p className="text-sm text-slate-400">No changes recorded yet</p>;
    }

    const actionIcon = (action: string) => {
        switch (action) {
            case 'approve': return <CheckCircle2 size={12} className="text-teal-500" />;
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

// ─── IPD Viewer ───────────────────────────────────────────────────────────────

function IPDViewer({ ipdId, onBack }: { ipdId: string; onBack: () => void }) {
    const [ipd, setIpd] = useState<IPDRow | null>(null);
    const [loading, setLoading] = useState(true);
    const [regenerating, setRegenerating] = useState(false);
    const [regenMsg, setRegenMsg] = useState<{ ok: boolean; text: string } | null>(null);
    const [waOpen, setWaOpen] = useState(false);
    const [activeTab, setActiveTab] = useState<'ipd' | 'clinical' | 'plan' | 'pricing' | 'audit'>('ipd');

    const fetchIPD = useCallback(async () => {
        setLoading(true);
        const res = await fetch(`/api/admin/ipd/${ipdId}`);
        const data = await res.json();
        setIpd(data);
        setLoading(false);
    }, [ipdId]);

    useEffect(() => { fetchIPD(); }, [fetchIPD]);

    async function handleRegenerate() {
        setRegenerating(true);
        setRegenMsg(null);
        const res = await fetch(`/api/admin/ipd/${ipdId}/regenerate`, { method: 'POST' });
        const data = await res.json();
        if (data.success) {
            setRegenMsg({ ok: true, text: `${data.sectionCount} sections · MRP ₹${data.finalMRP ?? '—'} · Modes: ${(data.activeModes as string[]).join(', ') || 'none'}` });
            fetchIPD();
        } else {
            setRegenMsg({ ok: false, text: data.error || 'Generation failed' });
        }
        setRegenerating(false);
    }

    if (loading) {
        return <div className="flex items-center justify-center py-24"><Loader2 size={22} className="animate-spin text-teal-400" /></div>;
    }
    if (!ipd) return <p className="text-slate-400 py-12 text-center text-sm">IPD not found.</p>;

    const ce = asObj(ipd.clinicalEvaluation);
    const ipdSections = asArr(ce?.ipdSections);
    const ipdMeta = asObj(ce?.ipdMetadata);
    const activeModes = asArr(ipdMeta?.activeModes);
    const safetyFlags = asObj(ce?.safetyFlags);
    const contraindications = asArr(ce?.contraindications);
    const rulebookVersions = asObj(ipd.rulebookVersions);
    const hasLabs = ipd.labs != null && Object.keys(asObj(ipd.labs) ?? {}).length > 0;

    // Preliminary data stored by regenerate route
    const deficiencies = asArr(ce?.deficiencies);
    const planCategories = asArr(ce?.planCategories);
    const preliminaryLlmPack = ce?.preliminaryLlmPack ?? null;
    const bs = asObj(ipd.bodyScores);
    const overallScore = (ce?.bodyScore ?? bs?.overallScore ?? bs?.bodyScore ?? bs?.overall) as number | undefined;

    const changeLogs = (ipd as IPDRow & { changeLogs?: IPDRow['changeLogs'] }).changeLogs ?? [];

    const TABS = [
        { id: 'ipd' as const, label: `IPD${ipdSections.length ? ` (${ipdSections.length})` : ''}`, icon: <FileText size={13} /> },
        { id: 'clinical' as const, label: 'Clinical', icon: <Activity size={13} /> },
        { id: 'plan' as const, label: 'Plan', icon: <Pill size={13} /> },
        { id: 'pricing' as const, label: 'Pricing', icon: <DollarSign size={13} /> },
        { id: 'audit' as const, label: `Log${changeLogs.length ? ` (${changeLogs.length})` : ''}`, icon: <History size={13} /> },
    ];

    return (
        <div className="space-y-4 max-w-5xl">
            {waOpen && <WhatsAppModal userName={ipd.userName} userPhone={ipd.userPhone} onClose={() => setWaOpen(false)} />}

            {/* Header */}
            <div className="flex items-start gap-3 flex-wrap">
                <button onClick={onBack} className="p-2 rounded-xl border border-slate-200 text-slate-400 hover:bg-slate-50 hover:text-slate-700 transition-colors shrink-0 mt-0.5">
                    <ArrowLeft size={14} />
                </button>
                <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                        <div className="w-8 h-8 rounded-full bg-linear-to-br from-teal-400 to-blue-500 flex items-center justify-center text-white text-sm font-bold shrink-0">
                            {ipd.userName.charAt(0).toUpperCase()}
                        </div>
                        <h1 className="text-lg font-bold text-slate-900">{ipd.userName}</h1>
                        {ipd.userAge && <span className="text-sm text-slate-400">{ipd.userAge}y</span>}
                        {ipd.userGender && <span className="text-sm text-slate-400 capitalize">{ipd.userGender}</span>}
                        <span className="text-xs bg-slate-100 text-slate-500 border border-slate-200 px-2 py-0.5 rounded-md">v{ipd.version}</span>
                        <span className={`text-xs px-2 py-0.5 rounded-md border font-medium ${STATE_COLORS[ipd.state] ?? 'bg-slate-50 text-slate-500 border-slate-100'}`}>
                            {ipd.state.replace(/_/g, ' ')}
                        </span>
                        <span className="text-xs bg-blue-50 text-blue-600 border border-blue-100 px-2 py-0.5 rounded-md capitalize">{ipd.reportType}</span>
                        {overallScore != null && <span className="text-xs bg-teal-50 text-teal-700 border border-teal-100 px-2 py-0.5 rounded-md font-mono">{overallScore}/100</span>}
                        {activeModes.map((m, i) => <span key={i} className="text-xs bg-amber-50 text-amber-700 border border-amber-100 px-2 py-0.5 rounded-md">{str(m)}</span>)}
                    </div>
                    <p className="text-xs text-slate-400 mt-1 ml-10">{ipd.userPhone} · {fmtDateTime(ipd.createdAt)}</p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                    <button onClick={() => setWaOpen(true)} className="p-2 rounded-xl border border-slate-200 text-slate-400 hover:text-green-600 hover:bg-green-50 transition-colors">
                        <MessageCircle size={14} />
                    </button>
                    <button onClick={handleRegenerate} disabled={regenerating}
                        className="flex items-center gap-2 px-3 py-2 rounded-xl border border-slate-200 text-sm font-medium text-slate-600 hover:bg-slate-50 transition-colors disabled:opacity-50">
                        {regenerating ? <Loader2 size={13} className="animate-spin" /> : <RotateCcw size={13} />}
                        {ipdSections.length > 0 ? 'Regenerate' : 'Generate IPD'}
                    </button>
                </div>
            </div>

            {regenMsg && (
                <div className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm border ${regenMsg.ok ? 'bg-teal-50 border-teal-100 text-teal-700' : 'bg-red-50 border-red-100 text-red-600'}`}>
                    {regenMsg.ok ? <Pill size={13} /> : <AlertTriangle size={13} />}
                    {regenMsg.text}
                </div>
            )}

            {/* Safety / contraindication banners */}
            {safetyFlags && Object.values(safetyFlags).some(Boolean) && (
                <div className="bg-red-50 border border-red-200 rounded-xl px-4 py-3 flex items-start gap-2.5">
                    <AlertTriangle size={14} className="text-red-500 mt-0.5 shrink-0" />
                    <div>
                        <p className="text-sm font-semibold text-red-700">Safety Flags Active</p>
                        <p className="text-xs text-red-500 mt-0.5">{Object.entries(safetyFlags).filter(([, v]) => v).map(([k]) => k).join(' · ')}</p>
                    </div>
                </div>
            )}
            {contraindications.length > 0 && (
                <div className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 flex items-start gap-2.5">
                    <AlertTriangle size={14} className="text-amber-500 mt-0.5 shrink-0" />
                    <div>
                        <p className="text-sm font-semibold text-amber-700">Contraindications ({contraindications.length})</p>
                        <div className="flex flex-wrap gap-1 mt-1">
                            {contraindications.map((c, i) => <span key={i} className="text-xs bg-amber-100 text-amber-700 px-1.5 py-0.5 rounded">{str(c)}</span>)}
                        </div>
                    </div>
                </div>
            )}

            {/* Tab bar */}
            <div className="flex rounded-xl border border-slate-200 overflow-hidden bg-white">
                {TABS.map(tab => (
                    <button key={tab.id} onClick={() => setActiveTab(tab.id)}
                        className={`flex-1 flex items-center justify-center gap-1.5 py-2.5 text-sm font-medium transition-colors ${activeTab === tab.id ? 'bg-teal-500 text-white' : 'text-slate-500 hover:bg-slate-50'}`}>
                        {tab.icon}{tab.label}
                    </button>
                ))}
            </div>

            {/* ── Tab: IPD ──────────────────────────────────────────────── */}
            {activeTab === 'ipd' && (
                ipdSections.length > 0 || ipd.labs != null || ipd.bodyScores != null ? (
                    <IPDDocumentView ipd={ipd} />
                ) : (
                    <ReportSection icon={<FileText size={14} />} title="IPD Sections">
                        <div className="py-8 text-center text-slate-400 text-sm">
                            <FileText size={28} className="mx-auto mb-2 opacity-40" />
                            <p>No IPD data yet. Click &quot;Generate IPD&quot; to run the pipeline.</p>
                        </div>
                    </ReportSection>
                )
            )}

            {/* ── Tab: Clinical ─────────────────────────────────────────── */}
            {activeTab === 'clinical' && (
                <div className="space-y-4">
                    <ReportSection icon={<Activity size={14} />} title="Body Score & Indices">
                        <div className="pt-3"><BodyScoreBlock bodyScores={ipd.bodyScores} /></div>
                    </ReportSection>

                    {(deficiencies.length > 0 || planCategories.length > 0) && (
                        <ReportSection icon={<Target size={14} />} title={`Priority Deficiencies${deficiencies.length ? ` · ${deficiencies.length}` : ''}`}>
                            <div className="pt-3 space-y-4">
                                {planCategories.length > 0 && (
                                    <div className="flex flex-wrap gap-2">
                                        {planCategories.map((c, i) => <span key={i} className="text-xs bg-teal-50 text-teal-700 border border-teal-100 px-2.5 py-1 rounded-lg font-medium">{str(c)}</span>)}
                                    </div>
                                )}
                                {deficiencies.length > 0 && (
                                    <div className="divide-y divide-slate-50">
                                        {deficiencies.map((d, i) => {
                                            const o = asObj(d);
                                            if (!o) return null;
                                            const sev = str(o.severity);
                                            const sevCls = sev === 'high' ? 'bg-red-50 text-red-700 border-red-100' : sev === 'moderate' ? 'bg-amber-50 text-amber-700 border-amber-100' : 'bg-slate-50 text-slate-600 border-slate-100';
                                            return (
                                                <div key={i} className="py-3 flex items-start gap-3">
                                                    <div className="flex-1 min-w-0">
                                                        <p className="text-sm font-semibold text-slate-800">{str(o.name)}</p>
                                                        {Boolean(o.description) && <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">{str(o.description)}</p>}
                                                    </div>
                                                    {Boolean(o.severity) && <span className={`text-xs px-2 py-0.5 rounded border font-medium capitalize shrink-0 ${sevCls}`}>{sev}</span>}
                                                </div>
                                            );
                                        })}
                                    </div>
                                )}
                            </div>
                        </ReportSection>
                    )}

                    {hasLabs && (
                        <ReportSection icon={<Beaker size={14} />} title="Lab Results">
                            <div className="pt-3"><LabsBlock labs={ipd.labs} /></div>
                        </ReportSection>
                    )}

                    {Boolean(preliminaryLlmPack) && (
                        <ReportSection icon={<BarChart3 size={14} />} title="Preliminary Assessment" defaultOpen={false}>
                            <div className="pt-3">
                                <PreliminaryPackBlock pack={preliminaryLlmPack} />
                            </div>
                        </ReportSection>
                    )}

                    <ReportSection icon={<User size={14} />} title="Questionnaire" defaultOpen={false}>
                        <div className="pt-3"><QuestionnaireBlock questionnaire={ipd.questionnaire} /></div>
                    </ReportSection>

                    {rulebookVersions && Object.keys(rulebookVersions).length > 0 && (
                        <div className="flex items-center gap-2 flex-wrap bg-slate-50 border border-slate-100 rounded-xl px-4 py-2.5">
                            <span className="text-xs text-slate-400 shrink-0">Rulesets:</span>
                            {Object.entries(rulebookVersions).map(([k, v]) => (
                                <span key={k} className="text-xs font-mono bg-white border border-slate-200 px-2 py-0.5 rounded text-slate-500">{k} {str(v)}</span>
                            ))}
                        </div>
                    )}
                </div>
            )}

            {/* ── Tab: Plan ─────────────────────────────────────────────── */}
            {activeTab === 'plan' && (
                <ReportSection icon={<Pill size={14} />} title="Nutrient Plan & Stack">
                    <div className="pt-3">
                        <NutrientPlanBlock nutrientPlan={ipd.nutrientPlan} clinicalEvaluation={ipd.clinicalEvaluation} />
                    </div>
                </ReportSection>
            )}

            {/* ── Tab: Pricing ──────────────────────────────────────────── */}
            {activeTab === 'pricing' && (
                <ReportSection icon={<DollarSign size={14} />} title="Pricing Engine">
                    <div className="pt-3">
                        <PricingBlock pricing={ipd.pricing} />
                    </div>
                </ReportSection>
            )}

            {activeTab === 'audit' && (
                <ReportSection icon={<History size={14} />} title="Change Log">
                    <div className="pt-3">
                        <AdminAuditLog logs={changeLogs} />
                    </div>
                </ReportSection>
            )}
        </div>
    );
}

// ─── List Page ────────────────────────────────────────────────────────────────

export default function AdminIPDsPage() {
    const [ipds, setIPDs] = useState<IPDRow[]>([]);
    const [pagination, setPagination] = useState<Pagination | null>(null);
    const [page, setPage] = useState(1);
    const [stateFilter, setStateFilter] = useState('');
    const [search, setSearch] = useState('');
    const [searchInput, setSearchInput] = useState('');
    const [loading, setLoading] = useState(true);
    const [selectedId, setSelectedId] = useState<string | null>(null);
    const [waModal, setWaModal] = useState<{ name: string; phone: string } | null>(null);

    const fetchIPDs = useCallback(async () => {
        setLoading(true);
        const params = new URLSearchParams({ page: String(page), limit: '20' });
        if (stateFilter) params.set('state', stateFilter);
        if (search) params.set('search', search);
        const res = await fetch(`/api/admin/ipds?${params}`);
        const data = await res.json();
        setIPDs(data.ipds || []);
        setPagination(data.pagination || null);
        setLoading(false);
    }, [page, stateFilter, search]);

    useEffect(() => { fetchIPDs(); }, [fetchIPDs]);

    function handleSearch(e: React.FormEvent) {
        e.preventDefault();
        setPage(1);
        setSearch(searchInput);
    }

    if (selectedId) {
        return <IPDViewer ipdId={selectedId} onBack={() => { setSelectedId(null); fetchIPDs(); }} />;
    }

    return (
        <div className="space-y-5 max-w-7xl">
            {waModal && <WhatsAppModal userName={waModal.name} userPhone={waModal.phone} onClose={() => setWaModal(null)} />}

            <div className="flex items-center justify-between gap-4 flex-wrap">
                <div>
                    <h1 className="text-xl font-bold text-slate-900">IPDs</h1>
                    <p className="text-slate-400 text-sm mt-0.5">{pagination ? `${pagination.total} total` : ''}</p>
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                    <form onSubmit={handleSearch} className="flex gap-1.5">
                        <input
                            type="text" value={searchInput} onChange={e => setSearchInput(e.target.value)}
                            placeholder="Search user…"
                            className="px-3 py-2 text-sm bg-white border border-slate-200 rounded-xl focus:outline-none focus:border-teal-400 focus:ring-2 focus:ring-teal-400/10 w-44"
                        />
                        <button type="submit" className="px-3 py-2 text-sm font-medium bg-teal-500 hover:bg-teal-600 text-white rounded-xl transition-colors">Go</button>
                        {search && (
                            <button type="button" onClick={() => { setSearch(''); setSearchInput(''); setPage(1); }} className="px-3 py-2 text-sm text-slate-500 bg-white border border-slate-200 hover:bg-slate-50 rounded-xl transition-colors">Clear</button>
                        )}
                    </form>
                    <Dropdown value={stateFilter} onChange={v => { setStateFilter(v); setPage(1); }} options={STATE_OPTIONS} className="w-48" />
                    <button onClick={fetchIPDs} className="p-2 rounded-xl border border-slate-200 text-slate-400 hover:text-slate-700 hover:bg-slate-50 transition-colors">
                        <RefreshCw size={14} />
                    </button>
                </div>
            </div>

            <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
                <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                        <thead>
                            <tr className="border-b border-slate-100 bg-slate-50/60">
                                {['User', 'Ver.', 'State', 'Data Present', 'Created', 'Actions'].map(h => (
                                    <th key={h} className="text-left px-5 py-3 text-xs font-semibold text-slate-400 uppercase tracking-wider">{h}</th>
                                ))}
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-50">
                            {loading ? (
                                Array.from({ length: 8 }).map((_, i) => (
                                    <tr key={i}>{Array.from({ length: 6 }).map((_, j) => (
                                        <td key={j} className="px-5 py-4"><div className="h-4 bg-slate-100 rounded animate-pulse" /></td>
                                    ))}</tr>
                                ))
                            ) : ipds.length === 0 ? (
                                <tr><td colSpan={6} className="text-center py-16">
                                    <div className="flex flex-col items-center gap-2 text-slate-300">
                                        <ClipboardList size={28} />
                                        <p className="text-sm">No IPDs found.</p>
                                    </div>
                                </td></tr>
                            ) : ipds.map(ipd => {
                                const ce = asObj(ipd.clinicalEvaluation);
                                const hasSections = asArr(ce?.ipdSections).length > 0;
                                const hasStack = asArr(asObj(ce?.stack)?.mandatory).length > 0;
                                const hasLabs = ipd.labs != null && Object.keys(asObj(ipd.labs) ?? {}).length > 0;
                                const hasPricing = ipd.pricing != null;
                                const bs = asObj(ipd.bodyScores);
                                const overall = bs?.overallScore ?? bs?.bodyScore ?? bs?.overall;

                                return (
                                    <tr key={ipd.id} className="hover:bg-slate-50/40 transition-colors">
                                        <td className="px-5 py-3.5">
                                            <div className="flex items-center gap-2.5">
                                                <div className="w-7 h-7 rounded-full bg-linear-to-br from-teal-400 to-blue-500 flex items-center justify-center text-white text-xs font-bold shrink-0">
                                                    {ipd.userName.charAt(0).toUpperCase()}
                                                </div>
                                                <div>
                                                    <p className="font-medium text-slate-800 text-sm">{ipd.userName}</p>
                                                    <p className="text-slate-400 text-xs">{ipd.userPhone}</p>
                                                </div>
                                            </div>
                                        </td>
                                        <td className="px-4 py-3.5 text-xs text-slate-500">v{ipd.version}</td>
                                        <td className="px-4 py-3.5">
                                            <span className={`inline-flex px-2 py-0.5 rounded-full text-xs font-medium border ${STATE_COLORS[ipd.state] ?? 'bg-slate-100 text-slate-600 border-slate-200'}`}>
                                                {ipd.state.replace(/_/g, ' ')}
                                            </span>
                                        </td>
                                        <td className="px-4 py-3.5">
                                            <div className="flex items-center gap-1.5 flex-wrap">
                                                {overall != null && (
                                                    <span className="text-xs bg-teal-50 text-teal-700 border border-teal-100 px-1.5 py-0.5 rounded-md font-mono">{String(overall)}</span>
                                                )}
                                                {hasLabs && <span className="text-xs bg-blue-50 text-blue-600 border border-blue-100 px-1.5 py-0.5 rounded-md">Labs</span>}
                                                {hasStack && <span className="text-xs bg-slate-100 text-slate-600 border border-slate-200 px-1.5 py-0.5 rounded-md">Stack</span>}
                                                {hasPricing && <span className="text-xs bg-amber-50 text-amber-600 border border-amber-100 px-1.5 py-0.5 rounded-md">Priced</span>}
                                                {hasSections
                                                    ? <span className="text-xs bg-teal-50 text-teal-700 border border-teal-100 px-1.5 py-0.5 rounded-md flex items-center gap-1"><Pill size={9} />IPD</span>
                                                    : <span className="text-xs bg-slate-50 text-slate-400 border border-slate-100 px-1.5 py-0.5 rounded-md">No sections</span>
                                                }
                                            </div>
                                        </td>
                                        <td className="px-4 py-3.5 text-xs text-slate-400 whitespace-nowrap">{fmtDate(ipd.createdAt)}</td>
                                        <td className="px-4 py-3.5">
                                            <div className="flex items-center gap-1.5">
                                                <button
                                                    onClick={() => setSelectedId(ipd.id)}
                                                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-600 hover:bg-teal-50 hover:border-teal-200 hover:text-teal-700 transition-colors"
                                                >
                                                    <ExternalLink size={11} /> View Report
                                                </button>
                                                <button
                                                    onClick={() => setWaModal({ name: ipd.userName, phone: ipd.userPhone })}
                                                    className="p-1.5 text-slate-400 hover:text-green-600 hover:bg-green-50 rounded-lg transition-colors"
                                                >
                                                    <MessageCircle size={13} />
                                                </button>
                                            </div>
                                        </td>
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                </div>

                {pagination && pagination.pages > 1 && (
                    <div className="px-5 py-3.5 border-t border-slate-100 flex items-center justify-between">
                        <p className="text-xs text-slate-400">
                            {(pagination.page - 1) * pagination.limit + 1}–{Math.min(pagination.page * pagination.limit, pagination.total)} of {pagination.total}
                        </p>
                        <div className="flex items-center gap-1.5">
                            <button onClick={() => setPage(p => Math.max(1, p - 1))} disabled={page === 1} className="p-1.5 rounded-lg border border-slate-200 text-slate-400 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed">
                                <ChevronLeft size={14} />
                            </button>
                            <span className="text-xs text-slate-500 font-medium px-1">{page} / {pagination.pages}</span>
                            <button onClick={() => setPage(p => Math.min(pagination.pages, p + 1))} disabled={page === pagination.pages} className="p-1.5 rounded-lg border border-slate-200 text-slate-400 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed">
                                <ChevronRight size={14} />
                            </button>
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
}
