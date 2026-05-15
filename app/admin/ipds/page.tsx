'use client';

import { useEffect, useState, useCallback } from 'react';
import {
    ChevronLeft, ChevronRight, RefreshCw, ClipboardList, ArrowLeft,
    Activity, Beaker, Pill, FileText,
    AlertTriangle, RotateCcw, Loader2, ChevronDown, ChevronUp,
    ExternalLink, MessageCircle, BarChart3, History,
    Edit3, CheckCircle2, MessageSquare, GitBranch, Eye,
} from 'lucide-react';
import Dropdown from '@/components/admin/Dropdown';
import WhatsAppModal from '@/components/admin/WhatsAppModal';
import IPDDocumentView from '@/components/admin/IPDDocumentView';
import HumanReadableQuestionnaire from '@/components/admin/HumanReadableQuestionnaire';
import FunnelDeficiencyReportView from '@/components/funnel/FunnelDeficiencyReportView';
import { domainScoresFromBodyScoresJson } from '@/lib/funnel/domainScoresFromBodyScores';
import {
    applyPreliminaryPack,
    normalizeDeficienciesInput,
    type PreliminaryLlmPackStored,
} from '@/lib/assessment/preliminaryLlmPack';

// ─── Types ────────────────────────────────────────────────────────────────────

interface GenerationJob {
    jobId?: string;
    status: string;
    triggeredBy: string;
    startedAt: string;
    completedAt?: string;
    error?: string | null;
}

interface IPDVersionSummary {
    id: string;
    version: number;
    state: string;
    reportType: string;
    createdAt: string;
    sectionCount: number;
}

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
    generationJob?: GenerationJob | null;
    versions?: IPDVersionSummary[];
    changeLogs?: Array<{
        id: string;
        actor: string;
        action: string;
        summary: string;
        diff: unknown;
        createdAt: string;
    }>;
    bloodReports?: Array<{
        id: string;
        reportType: string;
        fileUrl: string | null;
        status: string;
        results: unknown;
        createdAt: string;
        updatedAt: string;
    }>;
}

interface Pagination { total: number; page: number; limit: number; pages: number; }

// ─── Constants ────────────────────────────────────────────────────────────────

const STATE_COLORS: Record<string, string> = {
    DATA_CAPTURED: 'bg-slate-100 text-slate-600 border-slate-200',
    STACK_GENERATED: 'bg-blue-50 text-blue-700 border-blue-200',
    DOCTOR_APPROVED: 'bg-teal-50 text-teal-700 border-teal-200',
    ESCALATION_PENDING: 'bg-red-50 text-red-700 border-red-200',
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
    { value: 'ESCALATION_PENDING', label: 'Escalation Pending' },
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

// ─── Audit Log ────────────────────────────────────────────────────────────────

function AdminAuditLog({ logs }: { logs: NonNullable<IPDRow['changeLogs']> }) {
    if (!logs || logs.length === 0) {
        return <p className="text-sm text-slate-400">No changes recorded yet</p>;
    }

    const actionIcon = (action: string) => {
        switch (action) {
            case 'approve': return <CheckCircle2 size={12} className="text-teal-500" />;
            case 'hold': return <AlertTriangle size={12} className="text-red-500" />;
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

const MODEL_OPTIONS = [
    { value: 'openai', label: 'OpenAI' },
    { value: 'claude', label: 'Claude' },
];

function IPDViewer({ ipdId, onBack }: { ipdId: string; onBack: () => void }) {
    const [ipd, setIpd] = useState<IPDRow | null>(null);
    const [loading, setLoading] = useState(true);
    const [regenMsg, setRegenMsg] = useState<{ ok: boolean; text: string } | null>(null);
    const [regenProvider, setRegenProvider] = useState<'openai' | 'claude'>('openai');
    const [waOpen, setWaOpen] = useState(false);
    const [activeTab, setActiveTab] = useState<
        'ipd' | 'questionnaire' | 'blood' | 'preliminary' | 'audit'
    >('ipd');

    const fetchIPD = useCallback(async () => {
        setLoading(true);
        const res = await fetch(`/api/admin/ipd/${ipdId}`);
        const data = await res.json();
        setIpd(data);
        setLoading(false);
    }, [ipdId]);

    useEffect(() => { fetchIPD(); }, [fetchIPD]);

    const isGenerating = !!(ipd?.generationJob && ['PENDING', 'PROCESSING'].includes(ipd.generationJob.status));

    useEffect(() => {
        if (!isGenerating) return;
        const interval = setInterval(async () => {
            const res = await fetch(`/api/admin/ipd/${ipdId}`);
            const data = await res.json();
            setIpd(data);
            const job = data.generationJob;
            if (!job || !['PENDING', 'PROCESSING'].includes(job.status)) {
                clearInterval(interval);
                if (job?.status === 'FAILED' && job.error) {
                    setRegenMsg({ ok: false, text: job.error });
                } else if (job?.status === 'DONE') {
                    setRegenMsg({ ok: true, text: 'IPD generation completed.' });
                }
            }
        }, 4000);
        return () => clearInterval(interval);
    }, [isGenerating, ipdId]);

    async function handleRegenerate() {
        setRegenMsg(null);
        const res = await fetch(`/api/admin/ipd/${ipdId}/regenerate`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ provider: regenProvider }),
        });
        const data = await res.json();
        if (res.status === 409) {
            setRegenMsg({ ok: false, text: 'Generation already in progress for this user.' });
            return;
        }
        if (data.jobId) {
            setIpd(prev => prev ? { ...prev, generationJob: { jobId: data.jobId, status: 'PROCESSING', triggeredBy: 'admin', startedAt: new Date().toISOString() } } : prev);
        } else {
            setRegenMsg({ ok: false, text: data.error || 'Failed to start generation' });
        }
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
    const hasLabs = ipd.labs != null && Object.keys(asObj(ipd.labs) ?? {}).length > 0;

    const deficiencies = asArr(ce?.deficiencies);
    const preliminaryLlmPack = ce?.preliminaryLlmPack ?? null;
    const bs = asObj(ipd.bodyScores);
    const overallScore = (ce?.bodyScore ?? bs?.overallScore ?? bs?.bodyScore ?? bs?.overall) as number | undefined;

    const changeLogs = (ipd as IPDRow & { changeLogs?: IPDRow['changeLogs'] }).changeLogs ?? [];
    const bloodReports = ipd.bloodReports ?? [];
    const anyBloodReportHasResults = bloodReports.some(br => br.results != null);

    const normalizedForPreliminary = normalizeDeficienciesInput(deficiencies);
    const preliminaryUi =
        preliminaryLlmPack && typeof preliminaryLlmPack === 'object'
            ? applyPreliminaryPack(normalizedForPreliminary, preliminaryLlmPack as PreliminaryLlmPackStored)
            : {
                deficiencies: normalizedForPreliminary,
                overallSummary: undefined as string | undefined,
                detailPack: { overall: undefined as string | undefined, byName: {} as Record<string, string> },
            };

    const versions = ipd.versions ?? [];

    const TABS = [
        { id: 'ipd' as const, label: `IPD${ipdSections.length ? ` (${ipdSections.length})` : ''}`, icon: <FileText size={13} /> },
        { id: 'questionnaire' as const, label: 'Raw questionnaire', icon: <ClipboardList size={13} /> },
        { id: 'blood' as const, label: 'Blood report', icon: <Beaker size={13} /> },
        { id: 'preliminary' as const, label: 'Preliminary report', icon: <BarChart3 size={13} /> },
        { id: 'audit' as const, label: `History${versions.length > 1 ? ` (${versions.length}v)` : changeLogs.length ? ` (${changeLogs.length})` : ''}`, icon: <History size={13} /> },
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
                    <Dropdown
                        value={regenProvider}
                        onChange={(v) => setRegenProvider(v as 'openai' | 'claude')}
                        options={MODEL_OPTIONS}
                        disabled={isGenerating}
                        className="w-28"
                    />
                    <button onClick={handleRegenerate} disabled={isGenerating}
                        className="flex items-center gap-2 px-3 py-2 rounded-xl border border-slate-200 text-sm font-medium text-slate-600 hover:bg-slate-50 transition-colors disabled:opacity-50 disabled:cursor-not-allowed">
                        {isGenerating ? <Loader2 size={13} className="animate-spin" /> : <RotateCcw size={13} />}
                        {ipdSections.length > 0 ? 'Regenerate' : 'Generate IPD'}
                    </button>
                </div>
            </div>

            {isGenerating && (
                <div className="flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm border bg-amber-50 border-amber-200 text-amber-700">
                    <Loader2 size={13} className="animate-spin" />
                    IPD generation in progress — auto-refreshing every 4 seconds
                </div>
            )}

            {!isGenerating && regenMsg && (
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
            <div className="flex flex-wrap rounded-xl border border-slate-200 overflow-hidden bg-white">
                {TABS.map(tab => (
                    <button key={tab.id} type="button" onClick={() => setActiveTab(tab.id)}
                        className={`min-w-0 flex-1 basis-[100px] flex items-center justify-center gap-1.5 px-1.5 py-2.5 text-xs sm:text-sm font-medium transition-colors ${activeTab === tab.id ? 'bg-teal-500 text-white' : 'text-slate-500 hover:bg-slate-50'}`}>
                        {tab.icon}<span className="text-center leading-tight">{tab.label}</span>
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

            {/* ── Tab: Raw questionnaire ───────────────────────────────── */}
            {activeTab === 'questionnaire' && (
                <div className="space-y-4">
                    <ReportSection icon={<ClipboardList size={14} />} title="Primary questionnaire (quiz answers)">
                        <div className="pt-3">
                            <HumanReadableQuestionnaire questionnaire={ipd.questionnaire} />
                        </div>
                    </ReportSection>
                    <ReportSection icon={<ClipboardList size={14} />} title="Secondary questionnaire (post-payment)" defaultOpen={false}>
                        <div className="pt-3">
                            <HumanReadableQuestionnaire questionnaire={ipd.secondaryQuestionnaire} />
                        </div>
                    </ReportSection>
                </div>
            )}

            {/* ── Tab: Blood report ─────────────────────────────────────── */}
            {activeTab === 'blood' && (
                <div className="space-y-4">
                    {bloodReports.length === 0 && !hasLabs ? (
                        <p className="text-sm text-slate-400 py-6 text-center">No blood report or lab snapshot on file for this user.</p>
                    ) : (
                        <>
                            {bloodReports.map(br => (
                                <ReportSection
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
                                                <ExternalLink size={14} /> View uploaded file
                                            </a>
                                        ) : (
                                            <p className="text-xs text-slate-400">No file URL on this record.</p>
                                        )}
                                        {br.results != null && (
                                            <div>
                                                <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2">Parsed markers</p>
                                                <LabsBlock labs={br.results} />
                                            </div>
                                        )}
                                    </div>
                                </ReportSection>
                            ))}
                            {hasLabs && !anyBloodReportHasResults && (
                                <ReportSection icon={<Beaker size={14} />} title="Labs on IPD record" defaultOpen>
                                    <div className="pt-3">
                                        <p className="text-xs text-slate-400 mb-2">Structured lab data on the IPD (shown when blood report rows have no parsed markers yet).</p>
                                        <LabsBlock labs={ipd.labs} />
                                    </div>
                                </ReportSection>
                            )}
                        </>
                    )}
                </div>
            )}

            {/* ── Tab: Preliminary report (same UI as /funnel/deficiencies) ── */}
            {activeTab === 'preliminary' && (
                <div className="rounded-xl border border-slate-200 overflow-hidden max-h-[min(88vh,calc(100vh-160px))] overflow-y-auto">
                    <FunnelDeficiencyReportView
                        previewBanner={(
                            <div className="px-3 py-2.5 text-xs text-slate-600 bg-slate-100 border-b border-slate-200 text-center">
                                Admin preview — identical layout to customer funnel <code className="text-slate-700 bg-white px-1 rounded border border-slate-200">/funnel/deficiencies</code> (stored IPD clinical data + preliminary pack)
                            </div>
                        )}
                        userName={ipd.userName}
                        deficiencies={preliminaryUi.deficiencies}
                        overallSummary={preliminaryUi.overallSummary}
                        bodyScore={overallScore ?? null}
                        domainScores={domainScoresFromBodyScoresJson(ipd.bodyScores)}
                        showCta={false}
                    />
                </div>
            )}

            {activeTab === 'audit' && (
                <div className="space-y-4">
                    {versions.length > 0 && (
                        <ReportSection icon={<GitBranch size={14} />} title={`Version History (${versions.length})`}>
                            <div className="pt-2 space-y-1">
                                {versions.map((v, idx) => {
                                    const isCurrentInPanel = v.id === ipdId;
                                    const isNewest = idx === 0;
                                    return (
                                        <div
                                            key={v.id}
                                            className={`flex items-center gap-3 px-3 py-2.5 rounded-xl border ${isCurrentInPanel ? 'bg-teal-50 border-teal-200' : 'bg-white border-slate-100'}`}
                                        >
                                            <span className={`text-xs font-mono font-semibold w-6 shrink-0 ${isCurrentInPanel ? 'text-teal-700' : 'text-slate-400'}`}>v{v.version}</span>
                                            <span className={`text-xs px-1.5 py-0.5 rounded border font-medium ${STATE_COLORS[v.state] ?? 'bg-slate-100 text-slate-600 border-slate-200'}`}>
                                                {v.state.replace(/_/g, ' ')}
                                            </span>
                                            <span className="text-xs text-slate-400 capitalize">{v.reportType}</span>
                                            {v.sectionCount > 0
                                                ? <span className="text-xs bg-teal-50 text-teal-700 border border-teal-100 px-1.5 py-0.5 rounded flex items-center gap-1"><Pill size={9} />{v.sectionCount} sections</span>
                                                : <span className="text-xs text-slate-300">no sections</span>
                                            }
                                            <span className="text-xs text-slate-400 ml-auto shrink-0">{fmtDate(v.createdAt)}</span>
                                            {isNewest && (
                                                <span className="text-xs text-slate-400 shrink-0">latest</span>
                                            )}
                                            {v.sectionCount > 0 && (
                                                <a
                                                    href={`/admin/ipd-preview/${v.id}`}
                                                    target="_blank"
                                                    rel="noopener noreferrer"
                                                    className="flex items-center gap-1 text-xs font-medium px-2 py-1 rounded-lg border border-slate-200 text-slate-600 hover:bg-teal-50 hover:border-teal-200 hover:text-teal-700 transition-colors shrink-0"
                                                >
                                                    <Eye size={10} />View
                                                </a>
                                            )}
                                        </div>
                                    );
                                })}
                            </div>
                        </ReportSection>
                    )}
                    <ReportSection icon={<History size={14} />} title="Change Log">
                        <div className="pt-3">
                            <AdminAuditLog logs={changeLogs} />
                        </div>
                    </ReportSection>
                </div>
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
                                const rowGenerating = !!(ipd.generationJob && ['PENDING', 'PROCESSING'].includes(ipd.generationJob.status));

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
                                            <div className="flex items-center gap-1.5 flex-wrap">
                                                <span className={`inline-flex px-2 py-0.5 rounded-full text-xs font-medium border ${STATE_COLORS[ipd.state] ?? 'bg-slate-100 text-slate-600 border-slate-200'}`}>
                                                    {ipd.state.replace(/_/g, ' ')}
                                                </span>
                                                {rowGenerating && (
                                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium border bg-amber-50 text-amber-700 border-amber-200">
                                                        <Loader2 size={9} className="animate-spin" />Generating
                                                    </span>
                                                )}
                                            </div>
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
