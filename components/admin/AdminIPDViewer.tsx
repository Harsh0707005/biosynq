'use client';

import { useEffect, useState, useCallback, useRef } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import {
    ChevronLeft, ChevronRight, RefreshCw, ClipboardList, ArrowLeft,
    Activity, Beaker, Pill, FileText,
    AlertTriangle, RotateCcw, Loader2, ChevronDown, ChevronUp,
    ExternalLink, MessageCircle, BarChart3, History,
    Edit3, CheckCircle2, MessageSquare, GitBranch, Eye, Save, X, Upload, CloudUpload, Download,
    Stethoscope, FileDown, FileSpreadsheet,
} from 'lucide-react';
import Dropdown from '@/components/admin/Dropdown';
import WhatsAppModal from '@/components/admin/WhatsAppModal';
import IPDDocumentView, { type IPDPreviewOverrides } from '@/components/admin/IPDDocumentView';
import IPDChatPanel, { type IPDChatMessage } from '@/components/admin/IPDChatPanel';
import IPDUserChatPanel from '@/components/admin/IPDUserChatPanel';
import HumanReadableQuestionnaire from '@/components/admin/HumanReadableQuestionnaire';
import FunnelDeficiencyReportView from '@/components/funnel/FunnelDeficiencyReportView';
import DoctorReportView from '@/components/doctor/DoctorReportView';
import { domainScoresFromBodyScoresJson } from '@/lib/funnel/domainScoresFromBodyScores';
import {
    applyPreliminaryPack,
    normalizeDeficienciesInput,
    type PreliminaryLlmPackStored,
} from '@/lib/assessment/preliminaryLlmPack';
import GenerationFilesTable, {
    changeLogDiffForDisplay,
    parseGenerationFileRefs,
} from '@/components/admin/GenerationFilesTable';
import type { IpdGenerationFileRefs } from '@/lib/ipd/generationFileRefs';
import {
    journeyStatusColor,
    journeyStatusLabel,
} from '@/lib/journey/userJourneyStatus';
import { buildQuestionnaireExportRows } from '@/lib/quiz/questionnaireExportRows';
import type { QuizScreen } from '@/lib/types/quiz';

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
    generationFileRefs?: unknown;
}

interface RecalibrationView {
    cycleNumber: number;
    submittedAt: string | null;
    answers: Record<string, unknown>;
    flags: Array<{ code: string; severity: 'block' | 'review' | 'info'; message: string }>;
}

interface IPDRow {
    id: string;
    userId: string;
    userName: string;
    userPhone: string;
    userAge?: number;
    userGender?: string;
    version: number;
    /** 1 = first plan; 2+ = rebuilt from that month's check-in. */
    cycleNumber?: number;
    recalibration?: RecalibrationView | null;
    state: string;
    journeyStatus?: string;
    journeyStatusLabel?: string;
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
    generationFileRefs?: unknown;
    generationJob?: GenerationJob | null;
    adminApproved?: boolean;
    adminApprovedAt?: string | null;
    adminApprovedBy?: string | null;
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

/** The monthly check-in a later plan was rebuilt from: safety flags first, then every answer. */
function RecalibrationPanel({ recal }: { recal: RecalibrationView }) {
    const entries = Object.entries(recal.answers).filter(([, v]) => v != null && v !== '' && !(Array.isArray(v) && v.length === 0));
    const show = (v: unknown): string => {
        if (Array.isArray(v)) return v.join(', ');
        if (v && typeof v === 'object') {
            const g = v as { primary_goals?: string[]; secondary_goals?: string[] };
            return `Primary: ${(g.primary_goals ?? []).join(', ') || '—'} · Secondary: ${(g.secondary_goals ?? []).join(', ') || '—'}`;
        }
        return String(v);
    };
    const tone = { block: 'bg-red-50 text-red-700 border-red-200', review: 'bg-amber-50 text-amber-700 border-amber-200', info: 'bg-slate-50 text-slate-600 border-slate-200' };
    return (
        <ReportSection
            icon={<ClipboardList size={14} />}
            title={`Month ${recal.cycleNumber} check-in`}
            badge={recal.flags.some(f => f.severity !== 'info') ? <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-amber-100 text-amber-700">Needs review</span> : undefined}
        >
            {recal.flags.length > 0 && (
                <div className="space-y-1.5 mb-4">
                    {recal.flags.map(f => (
                        <p key={f.code} className={`text-xs border rounded-lg px-3 py-2 ${tone[f.severity]}`}>
                            <span className="font-semibold uppercase mr-1">{f.severity === 'block' ? 'Blocks plan' : f.severity}</span>
                            {f.message}
                        </p>
                    ))}
                </div>
            )}
            <dl className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-2">
                {entries.map(([k, v]) => (
                    <div key={k} className="text-xs">
                        <dt className="text-slate-400 font-mono">{k}</dt>
                        <dd className="text-slate-800 whitespace-pre-wrap">{show(v)}</dd>
                    </div>
                ))}
            </dl>
        </ReportSection>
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

// ─── Generation file refs (per version) ───────────────────────────────────────

function VersionGenerationFiles({ refs }: { refs: IpdGenerationFileRefs | null }) {
    const [open, setOpen] = useState(false);
    if (!refs?.files?.length) return null;
    return (
        <div className="mt-2 border-t border-slate-100/80 pt-2">
            <button
                type="button"
                onClick={() => setOpen(!open)}
                className="text-xs text-teal-700 hover:text-teal-800 font-medium flex items-center gap-1"
            >
                {open ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                {refs.files.length} rulebook file{refs.files.length === 1 ? '' : 's'} used
            </button>
            {open && (
                <div className="mt-2 pr-2">
                    <GenerationFilesTable refs={refs} compact />
                </div>
            )}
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
            case 'admin_resubmit_to_doctor': return <Stethoscope size={12} className="text-teal-500" />;
            case 'chat_edit': return <Edit3 size={12} className="text-violet-500" />;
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
                        {Boolean(log.diff) && (() => {
                            const diff = log.diff as Record<string, unknown>;
                            const genRefs = parseGenerationFileRefs(diff.generationFileRefs);
                            const displayDiff = changeLogDiffForDisplay(log.diff);
                            const hasDisplayDiff =
                                displayDiff != null &&
                                typeof displayDiff === 'object' &&
                                !Array.isArray(displayDiff) &&
                                Object.keys(displayDiff as object).length > 0;
                            if (!genRefs && !hasDisplayDiff) return null;
                            return (
                                <details className="mt-1.5">
                                    <summary className="text-xs text-slate-400 cursor-pointer hover:text-slate-600">
                                        View details{genRefs ? ` (${genRefs.files.length} files)` : ''}
                                    </summary>
                                    {genRefs && (
                                        <div className="mt-2">
                                            <GenerationFilesTable refs={genRefs} compact />
                                        </div>
                                    )}
                                    {hasDisplayDiff && (
                                        <pre className="text-xs text-slate-500 bg-slate-50 border border-slate-100 rounded-lg p-2 mt-1 overflow-auto max-h-40 font-mono">
                                            {JSON.stringify(displayDiff, null, 2)}
                                        </pre>
                                    )}
                                </details>
                            );
                        })()}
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

interface IPDDraft {
    sections: unknown[];
    stack: { mandatory: unknown[]; optional: unknown[] };
    pricing: Record<string, unknown> | null;
}

function draftFingerprint(draft: IPDDraft): string {
    try {
        return JSON.stringify(draft);
    } catch {
        return '';
    }
}

function savedStateFingerprint(
    sections: unknown[],
    stack: { mandatory: unknown[]; optional: unknown[] },
    pricing: unknown,
): string {
    try {
        return JSON.stringify({ sections, stack, pricing });
    } catch {
        return '';
    }
}

const VALID_TABS = ['ipd', 'questionnaire', 'blood', 'preliminary', 'health-report', 'doctor-report', 'audit'] as const;
type TabId = typeof VALID_TABS[number];

function isValidTab(v: string | null): v is TabId {
    return VALID_TABS.includes(v as TabId);
}

export default function AdminIPDViewer({ ipdId, onBack, onNavigateToIpd }: { ipdId: string; onBack: () => void; onNavigateToIpd?: (id: string) => void }) {
    const router = useRouter();
    const searchParams = useSearchParams();
    const [ipd, setIpd] = useState<IPDRow | null>(null);
    const [loading, setLoading] = useState(true);
    const [regenMsg, setRegenMsg] = useState<{ ok: boolean; text: string } | null>(null);
    const [regenProvider, setRegenProvider] = useState<'openai' | 'claude'>('openai');
    const [stopGeneratingLoading, setStopGeneratingLoading] = useState(false);
    const [waOpen, setWaOpen] = useState(false);

    const rawTab = searchParams.get('tab');
    const [activeTab, setActiveTab] = useState<TabId>(isValidTab(rawTab) ? rawTab : 'ipd');

    const ipdIdRef = useRef(ipdId);
    ipdIdRef.current = ipdId;

    function setActiveTabAndUrl(tab: TabId) {
        setActiveTab(tab);
        const params = new URLSearchParams(searchParams.toString());
        if (tab === 'ipd') {
            params.delete('tab');
        } else {
            params.set('tab', tab);
        }
        const qs = params.toString();
        router.replace(`/admin/ipds/${ipdIdRef.current}${qs ? `?${qs}` : ''}`, { scroll: false });
    }
    const [draft, setDraft] = useState<IPDDraft | null>(null);
    const [chatMessages, setChatMessages] = useState<IPDChatMessage[]>([]);
    const [chatProvider, setChatProvider] = useState<'openai' | 'claude'>('openai');
    const [chatLoading, setChatLoading] = useState(false);
    const [saveLoading, setSaveLoading] = useState(false);
    const [chatError, setChatError] = useState<string | null>(null);
    const [lastEditSummary, setLastEditSummary] = useState<string | null>(null);
    const [lastUserMessage, setLastUserMessage] = useState<string | null>(null);
    const [approveLoading, setApproveLoading] = useState(false);
    const [offlineOpen, setOfflineOpen] = useState(false);
    const [offlineDoctor, setOfflineDoctor] = useState('Dr. Megharaj Chandawat');
    const [offlineNote, setOfflineNote] = useState('');
    const [approveMsg, setApproveMsg] = useState<{ ok: boolean; text: string } | null>(null);
    const [releasing, setReleasing] = useState(false);
    const [releaseConfirm, setReleaseConfirm] = useState<{ foundersDiscount: boolean } | null>(null);
    const [bloodUploadLoading, setBloodUploadLoading] = useState(false);
    const [bloodUploadMsg, setBloodUploadMsg] = useState<{ ok: boolean; text: string } | null>(null);
    const [healthReportHtml, setHealthReportHtml] = useState<string | null>(null);
    const [healthReportLoading, setHealthReportLoading] = useState(false);
    const [healthReportError, setHealthReportError] = useState<string | null>(null);
    const [healthReportJob, setHealthReportJob] = useState<{ status: 'PROCESSING' | 'FAILED'; error?: string } | null>(null);
    const [questionnaireExporting, setQuestionnaireExporting] = useState<'excel' | 'pdf' | null>(null);

    const fetchIPD = useCallback(async () => {
        setLoading(true);
        const res = await fetch(`/api/admin/ipd/${ipdId}`);
        const data = await res.json();

        // An empty first-half record (nothing generated: no sections, no stack) is only a
        // placeholder the pipeline builds on. Once a later version has content, that is the one
        // worth reading, so open it instead of showing a page of "not yet generated".
        const versions = Array.isArray(data?.versions)
            ? (data.versions as Array<{ id: string; version: number; sectionCount: number }>)
            : [];
        const current = versions.find((v) => v.id === ipdId);
        const richerLater = versions
            .filter((v) => current && v.version > current.version && v.sectionCount > 0)
            .sort((a, b) => b.version - a.version)[0];
        if (current && current.sectionCount === 0 && richerLater) {
            router.replace(`/admin/ipds/${richerLater.id}`);
            return;
        }

        setIpd(data);
        setLoading(false);
        // Detail GET marks the IPD opened server-side; refresh sidebar unread badges.
        if (typeof window !== 'undefined') {
            window.dispatchEvent(new Event('admin-badges-refresh'));
        }
    }, [ipdId, router]);

    const fetchChatHistory = useCallback(async () => {
        try {
            const res = await fetch(`/api/admin/ipd/${ipdId}/chat-history`);
            if (!res.ok) return;
            const data = await res.json();
            if (Array.isArray(data.messages)) {
                setChatMessages(data.messages as IPDChatMessage[]);
            }
        } catch {
            // non-fatal
        }
    }, [ipdId]);

    useEffect(() => { fetchIPD(); }, [fetchIPD]);
    useEffect(() => { fetchChatHistory(); }, [fetchChatHistory]);

    useEffect(() => {
        setDraft(null);
        setChatMessages([]);
        setChatError(null);
        setLastEditSummary(null);
        setLastUserMessage(null);
    }, [ipdId]);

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

                // A run can finish on a newer version than the one on screen (the pipeline adds a
                // version rather than rewriting). Whatever just finished, show the latest.
                const versions = Array.isArray(data?.versions)
                    ? (data.versions as Array<{ id: string; version: number }>)
                    : [];
                const newest = [...versions].sort((a, b) => b.version - a.version)[0];
                if (newest && newest.id !== ipdId) router.replace(`/admin/ipds/${newest.id}`);
            }
        }, 4000);
        return () => clearInterval(interval);
    }, [isGenerating, ipdId, router]);

    async function handleAdminApproval(action: 'approve' | 'revoke') {
        if (!ipd || approveLoading) return;
        setApproveLoading(true);
        setApproveMsg(null);
        try {
            const res = await fetch(`/api/admin/ipd/${ipdId}/approve`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ action }),
            });
            const data = await res.json();
            if (!res.ok) {
                setApproveMsg({ ok: false, text: data.error || 'Approval action failed' });
                return;
            }
            setApproveMsg({
                ok: true,
                text: action === 'approve'
                    ? 'Released to doctor panel for review.'
                    : 'Doctor access revoked. Re-approve when ready.',
            });
            await fetchIPD();
        } catch {
            setApproveMsg({ ok: false, text: 'Network error during approval' });
        } finally {
            setApproveLoading(false);
        }
    }

    async function handleSendToDoctorReview() {
        if (!ipd || approveLoading) return;
        setApproveLoading(true);
        setApproveMsg(null);
        try {
            const res = await fetch(`/api/admin/ipd/${ipdId}/approve`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ action: 'resubmit_to_doctor' }),
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) {
                setApproveMsg({ ok: false, text: data.error || 'Failed to send IPD to doctor review' });
                return;
            }
            setApproveMsg({ ok: true, text: 'Sent to doctor review. Doctors have been notified.' });
            await fetchIPD();
        } catch {
            setApproveMsg({ ok: false, text: 'Network error while sending to doctor review' });
        } finally {
            setApproveLoading(false);
        }
    }

    async function handleRecordDoctorApproval() {
        if (!ipd || approveLoading) return;
        setApproveLoading(true);
        setApproveMsg(null);
        try {
            const res = await fetch(`/api/admin/ipd/${ipdId}/approve`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ action: 'record_doctor_approval', doctorName: offlineDoctor, confirmation: offlineNote }),
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) {
                setApproveMsg({ ok: false, text: data.error || 'Could not record the approval' });
                return;
            }
            setOfflineOpen(false);
            setApproveMsg({ ok: true, text: 'Doctor approval recorded. You can now release this IPD to the user.' });
            await fetchIPD();
        } catch {
            setApproveMsg({ ok: false, text: 'Network error while recording the approval' });
        } finally {
            setApproveLoading(false);
        }
    }

    async function handleReleaseToUser(foundersDiscount: boolean) {
        if (!ipd || releasing) return;
        setReleaseConfirm(null);
        setReleasing(true);
        setApproveMsg(null);
        try {
            const res = await fetch(`/api/admin/ipd/${ipdId}/approve`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ action: 'release_to_user', foundersDiscount }),
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) {
                setApproveMsg({ ok: false, text: data.error || 'Failed to release IPD to user' });
                return;
            }
            setApproveMsg({
                ok: true,
                text: foundersDiscount
                    ? 'Released to user with Founders Benefit applied.'
                    : 'Released to user.',
            });
            await fetchIPD();
        } catch {
            setApproveMsg({ ok: false, text: 'Network error during release' });
        } finally {
            setReleasing(false);
        }
    }

    async function loadQuestionnaireScreens(): Promise<QuizScreen[]> {
        try {
            const res = await fetch('/api/questionnaire/config');
            if (res.ok) {
                const data = await res.json();
                if (Array.isArray(data.screens)) return data.screens as QuizScreen[];
            }
        } catch {
            // fall through to bundled defaults
        }
        const { QUIZ_SCREENS } = await import('@/lib/data/quizQuestions');
        return QUIZ_SCREENS;
    }

    async function handleQuestionnaireExport(format: 'excel' | 'pdf') {
        if (!ipd || questionnaireExporting) return;
        setQuestionnaireExporting(format);
        try {
            const screens = await loadQuestionnaireScreens();
            const { rows, progressLabel } = buildQuestionnaireExportRows({
                primary: ipd.questionnaire,
                secondary: ipd.secondaryQuestionnaire,
                screens,
            });
            const meta = {
                userName: ipd.userName,
                userPhone: ipd.userPhone,
                progressLabel,
            };
            if (format === 'excel') {
                const { exportQuestionnaireExcel } = await import('@/app/admin/adminExportExcel');
                await exportQuestionnaireExcel(rows, meta);
            } else {
                const { exportQuestionnairePdf } = await import('@/app/admin/adminExportPdf');
                exportQuestionnairePdf(rows, meta);
            }
        } finally {
            setQuestionnaireExporting(null);
        }
    }

    async function handleBloodUpload(file: File) {
        setBloodUploadLoading(true);
        setBloodUploadMsg(null);
        try {
            const formData = new FormData();
            formData.append('file', file);
            const res = await fetch(`/api/admin/ipd/${ipdId}/upload-blood-report`, {
                method: 'POST',
                body: formData,
            });
            const data = await res.json();
            if (!res.ok) {
                setBloodUploadMsg({ ok: false, text: data.error || 'Upload failed' });
                return;
            }
            setBloodUploadMsg({ ok: true, text: 'Blood report uploaded — IPD regeneration queued.' });
            await fetchIPD();
        } catch {
            setBloodUploadMsg({ ok: false, text: 'Network error during upload' });
        } finally {
            setBloodUploadLoading(false);
        }
    }

    const applyHealthReportResponse = useCallback((data: Record<string, any>) => {
        if (data.htmlContent) {
            setHealthReportHtml(data.htmlContent);
            setHealthReportError(null);
        }
        setHealthReportJob(data.job ?? null);
    }, []);

    const fetchHealthReport = useCallback(async () => {
        setHealthReportLoading(true);
        setHealthReportError(null);
        try {
            const res = await fetch(`/api/admin/ipd/${ipdId}/user-report`);
            if (res.status === 404) {
                setHealthReportError('not_generated');
                setHealthReportJob(null);
                return;
            }
            if (!res.ok) {
                const d = await res.json().catch(() => ({}));
                setHealthReportError(d.error || 'Failed to load report');
                return;
            }
            const data = await res.json();
            applyHealthReportResponse(data);
        } catch {
            setHealthReportError('Network error loading health report');
        } finally {
            setHealthReportLoading(false);
        }
    }, [ipdId, applyHealthReportResponse]);

    useEffect(() => {
        if (activeTab === 'health-report' && healthReportHtml === null && !healthReportLoading && healthReportError === null && healthReportJob === null) {
            fetchHealthReport();
        }
    }, [activeTab, healthReportHtml, healthReportLoading, healthReportError, healthReportJob, fetchHealthReport]);

    // Poll every 4s while generation is in progress (mirrors IPD generation polling)
    useEffect(() => {
        if (healthReportJob?.status !== 'PROCESSING') return;
        const interval = setInterval(async () => {
            try {
                const res = await fetch(`/api/admin/ipd/${ipdId}/user-report`);
                if (!res.ok) return;
                const data = await res.json();
                applyHealthReportResponse(data);
                if (!data.job || data.job.status !== 'PROCESSING') {
                    clearInterval(interval);
                }
            } catch {
                // non-fatal poll failure
            }
        }, 4000);
        return () => clearInterval(interval);
    }, [healthReportJob?.status, ipdId, applyHealthReportResponse]);

    async function handleHealthRegenerate() {
        setHealthReportError(null);
        try {
            const res = await fetch(`/api/admin/ipd/${ipdId}/user-report`, { method: 'POST' });
            const data = await res.json();
            if (!res.ok) {
                setHealthReportJob({ status: 'FAILED', error: data.error || 'Generation failed' });
                return;
            }
            setHealthReportJob({ status: 'PROCESSING' });
        } catch {
            setHealthReportJob({ status: 'FAILED', error: 'Network error during regeneration' });
        }
    }

    async function handleHealthReportStop() {
        try {
            await fetch(`/api/admin/ipd/${ipdId}/user-report`, { method: 'DELETE' });
        } catch {
            // non-fatal
        }
        setHealthReportJob(null);
    }

    async function handleRegenerate() {
        setRegenMsg(null);
        setApproveMsg(null);
        setDraft(null);
        setChatMessages([]);
        setChatError(null);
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

    async function handleStopGenerating() {
        if (!isGenerating || stopGeneratingLoading) return;
        setStopGeneratingLoading(true);
        setRegenMsg(null);
        try {
            const res = await fetch(`/api/admin/ipd/${ipdId}/regenerate`, { method: 'DELETE' });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) {
                setRegenMsg({ ok: false, text: data.error || 'Failed to stop generation' });
                return;
            }
            setIpd(prev => prev ? {
                ...prev,
                generationJob: prev.generationJob
                    ? {
                        ...prev.generationJob,
                        status: 'FAILED',
                        completedAt: new Date().toISOString(),
                        error: 'Generation stopped by admin',
                    }
                    : null,
            } : prev);
            setRegenMsg({ ok: true, text: 'IPD generation stopped.' });
        } catch {
            setRegenMsg({ ok: false, text: 'Network error while stopping generation' });
        } finally {
            setStopGeneratingLoading(false);
        }
    }

    if (loading) {
        return <div className="flex items-center justify-center py-24"><Loader2 size={22} className="animate-spin text-teal-400" /></div>;
    }
    if (!ipd) return <p className="text-slate-400 py-12 text-center text-sm">IPD not found.</p>;

    const ce = asObj(ipd.clinicalEvaluation);
    const adminApproved = ipd.adminApproved === true || ce?.adminApproved === true;
    const adminApprovedAt = ipd.adminApprovedAt ?? (typeof ce?.adminApprovedAt === 'string' ? ce.adminApprovedAt : null);
    const savedIpdSections = asArr(ce?.ipdSections);
    const hasBloodReport = (ipd.bloodReports ?? []).some(br => br.fileUrl != null || br.results != null);
    const canReleaseToDoctor = ['STACK_GENERATED', 'ESCALATION_PENDING'].includes(ipd.state) && hasBloodReport;
    const canResubmitToDoctor = ['DOCTOR_APPROVED', 'ADMIN_APPROVED'].includes(ipd.state);
    const savedStack = (asObj(ce?.stack) ?? { mandatory: [], optional: [] }) as {
        mandatory: unknown[];
        optional: unknown[];
    };
    const savedMandatory = asArr(savedStack.mandatory);
    const savedOptional = asArr(savedStack.optional);
    const ipdSections = draft?.sections ?? savedIpdSections;
    const ipdMeta = asObj(ce?.ipdMetadata);

    const hasUnsavedDraft =
        draft != null &&
        savedIpdSections.length > 0 &&
        draftFingerprint(draft) !==
            savedStateFingerprint(savedIpdSections, {
                mandatory: savedMandatory,
                optional: savedOptional,
            }, ipd.pricing);

    const previewOverrides: IPDPreviewOverrides | null = draft
        ? {
              sections: draft.sections,
              stack: draft.stack,
              pricing: draft.pricing,
          }
        : null;

    async function handleChatSend(message: string) {
        if (!ipd || chatLoading) return;
        setChatError(null);
        const userMsg: IPDChatMessage = { id: `u-${Date.now()}`, role: 'user', content: message };
        setChatMessages((prev) => [...prev, userMsg]);
        setChatLoading(true);
        setLastUserMessage(message);

        const currentSections = (draft?.sections ?? savedIpdSections) as unknown[];
        const currentStack = draft?.stack ?? {
            mandatory: savedMandatory,
            optional: savedOptional,
        };
        const currentPricing = (draft?.pricing ?? ipd.pricing) as Record<string, unknown> | null;
        const history = [...chatMessages, userMsg].map((m) => ({ role: m.role, content: m.content }));

        try {
            const res = await fetch(`/api/admin/ipd/${ipdId}/chat-modify`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    message,
                    provider: chatProvider,
                    history,
                    sections: currentSections,
                    stack: currentStack,
                    pricing: currentPricing,
                }),
            });
            const data = await res.json();
            if (!res.ok) {
                setChatError(data.error || 'Failed to get a response');
                return;
            }

            if (data.mode === 'answer') {
                setChatMessages((prev) => [
                    ...prev,
                    {
                        id: `a-${Date.now()}`,
                        role: 'assistant',
                        content: data.reply || 'No response.',
                    },
                ]);
                return;
            }

            const hasChanges =
                data.stackChanged || data.pricingChanged || data.sectionsChanged;

            if (hasChanges) {
                setDraft({
                    sections: data.sections,
                    stack: data.stack ?? currentStack,
                    pricing: data.pricing ?? currentPricing,
                });
                setLastEditSummary(data.summary ?? null);
            }

            const changeNote = [
                data.stackChanged ? 'stack updated' : null,
                data.pricingChanged ? 'pricing recalculated' : null,
                data.sectionsChanged ? 'sections updated' : null,
            ]
                .filter(Boolean)
                .join(', ');

            setChatMessages((prev) => [
                ...prev,
                {
                    id: `a-${Date.now()}`,
                    role: 'assistant',
                    content:
                        data.reply ||
                        data.summary ||
                        (changeNote
                            ? `IPD updated (${changeNote}). Review and save when ready.`
                            : 'Done. Review the document and save when ready.'),
                },
            ]);
        } catch {
            setChatError('Network error while chatting with IPD');
        } finally {
            setChatLoading(false);
        }
    }

    async function handleSaveDraft() {
        if (!draft?.sections?.length || saveLoading) return;
        setSaveLoading(true);
        setChatError(null);
        try {
            const res = await fetch(`/api/admin/ipd/${ipdId}/save-version`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    sections: draft.sections,
                    stack: draft.stack,
                    pricing: draft.pricing ?? undefined,
                    summary: lastEditSummary ?? undefined,
                    lastUserMessage: lastUserMessage ?? undefined,
                }),
            });
            const data = await res.json();
            if (!res.ok) {
                setChatError(data.error || 'Failed to save version');
                return;
            }
            setDraft(null);
            setLastEditSummary(null);
            setLastUserMessage(null);
            if (data.ipdId && onNavigateToIpd) {
                onNavigateToIpd(data.ipdId);
            } else if (data.ipdId) {
                window.location.reload();
            } else {
                await fetchIPD();
            }
            setRegenMsg({ ok: true, text: `Saved as version ${data.version}.` });
        } catch {
            setChatError('Network error while saving');
        } finally {
            setSaveLoading(false);
        }
    }

    function handleDiscardDraft() {
        setDraft(null);
        setChatMessages([]);
        setChatError(null);
        setLastEditSummary(null);
        setLastUserMessage(null);
    }

    const activeModes = asArr(ipdMeta?.activeModes);
    const safetyFlags = asObj(ce?.safetyFlags);
    const contraindications = asArr(ce?.contraindications);
    const hasLabs = ipd.labs != null && Object.keys(asObj(ipd.labs) ?? {}).length > 0;

    const deficiencies = asArr(ce?.deficiencies);
    const preliminaryLlmPack = ce?.preliminaryLlmPack ?? null;
    const bs = asObj(ipd.bodyScores);
    const overallScore = (ce?.bodyScore ?? bs?.overallScore ?? bs?.bodyScore ?? bs?.overall) as number | undefined;
    const severityIndices = (ce?.severityIndices ?? bs?.severityIndices ?? {}) as Record<string, number>;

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
        { id: 'health-report' as const, label: 'Health report', icon: <Activity size={13} /> },
        { id: 'doctor-report' as const, label: "Doctor's report", icon: <Stethoscope size={13} /> },
        { id: 'audit' as const, label: `History${versions.length > 1 ? ` (${versions.length}v)` : changeLogs.length ? ` (${changeLogs.length})` : ''}`, icon: <History size={13} /> },
    ];

    return (
        <div className={`space-y-4 ${activeTab === 'ipd' ? 'max-w-[min(100%,90rem)]' : 'max-w-5xl'}`}>
            {hasUnsavedDraft && (
                <div className="sticky top-0 z-30 flex items-center justify-between gap-3 px-4 py-3 rounded-xl border border-teal-200 bg-teal-50 shadow-sm">
                    <p className="text-sm font-medium text-teal-800">Unsaved IPD changes — preview only until you save</p>
                    <div className="flex items-center gap-2 shrink-0">
                        <button
                            type="button"
                            onClick={handleDiscardDraft}
                            disabled={saveLoading}
                            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 text-sm font-medium text-slate-600 hover:bg-white transition-colors disabled:opacity-50"
                        >
                            <X size={14} /> Discard
                        </button>
                        <button
                            type="button"
                            onClick={handleSaveDraft}
                            disabled={saveLoading}
                            className="flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-sm font-semibold transition-colors disabled:opacity-50"
                        >
                            {saveLoading ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                            Save changes
                        </button>
                    </div>
                </div>
            )}

            {waOpen && <WhatsAppModal userName={ipd.userName} userPhone={ipd.userPhone} onClose={() => setWaOpen(false)} />}

            {releaseConfirm && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
                    <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-sm mx-4 p-6 space-y-5">
                        <div>
                            <h2 className="text-base font-semibold text-slate-900">Release to user</h2>
                            <p className="text-sm text-slate-500 mt-1">Confirm release options before making the plan visible to the user.</p>
                        </div>
                        <label className="flex items-start gap-3 cursor-pointer select-none p-3 rounded-xl border border-slate-200 hover:bg-amber-50 hover:border-amber-300 transition-colors">
                            <input
                                type="checkbox"
                                checked={releaseConfirm.foundersDiscount}
                                onChange={e => setReleaseConfirm(c => c ? { ...c, foundersDiscount: e.target.checked } : c)}
                                className="mt-0.5 h-4 w-4 rounded border-slate-300 accent-amber-500"
                            />
                            <div>
                                <p className="text-sm font-medium text-slate-800">Apply Founders Benefit</p>
                                <p className="text-xs text-slate-500 mt-0.5">Subtracts <span className="font-semibold text-amber-700">₹1,000</span> from the total kit price for this user.</p>
                            </div>
                        </label>
                        <div className="flex gap-2 pt-1">
                            <button
                                type="button"
                                onClick={() => setReleaseConfirm(null)}
                                className="flex-1 py-2 text-sm font-medium text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-xl transition-colors"
                            >
                                Cancel
                            </button>
                            <button
                                type="button"
                                onClick={() => handleReleaseToUser(releaseConfirm.foundersDiscount)}
                                className="flex-1 py-2 text-sm font-semibold text-white bg-teal-600 hover:bg-teal-700 rounded-xl transition-colors"
                            >
                                Confirm Release
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {chatError && (
                <div className="flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm border bg-red-50 border-red-100 text-red-600">
                    <AlertTriangle size={13} />
                    {chatError}
                </div>
            )}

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
                        {(ipd.cycleNumber ?? 1) > 1 && (
                            <span className="text-xs bg-violet-50 text-violet-700 border border-violet-200 px-2 py-0.5 rounded-md font-medium">Month {ipd.cycleNumber}</span>
                        )}
                        <span className={`text-xs px-2 py-0.5 rounded-md border font-medium ${journeyStatusColor(ipd.journeyStatus || '')}`}>
                            {ipd.journeyStatusLabel || journeyStatusLabel(ipd.journeyStatus || '') || ipd.state.replace(/_/g, ' ')}
                        </span>
                        <span className="text-xs bg-blue-50 text-blue-600 border border-blue-100 px-2 py-0.5 rounded-md capitalize">{ipd.reportType}</span>
                        {overallScore != null && <span className="text-xs bg-teal-50 text-teal-700 border border-teal-100 px-2 py-0.5 rounded-md font-mono">{overallScore}/100</span>}
                        {activeModes.map((m, i) => <span key={i} className="text-xs bg-amber-50 text-amber-700 border border-amber-100 px-2 py-0.5 rounded-md">{str(m)}</span>)}
                    </div>
                    <p className="text-xs text-slate-400 mt-1 ml-10">{ipd.userPhone} · {fmtDateTime(ipd.createdAt)}</p>
                </div>
                <div className="flex items-center gap-2 shrink-0 flex-wrap justify-end">
                    {adminApproved ? (
                        <button
                            type="button"
                            onClick={() => handleAdminApproval('revoke')}
                            disabled={approveLoading || isGenerating}
                            className="flex items-center gap-1.5 px-3 py-2 rounded-xl border border-amber-200 text-sm font-medium text-amber-700 bg-amber-50 hover:bg-amber-100 transition-colors disabled:opacity-50"
                        >
                            {approveLoading ? <Loader2 size={13} className="animate-spin" /> : null}
                            Revoke doctor access
                        </button>
                    ) : (
                        <button
                            type="button"
                            onClick={() => handleAdminApproval('approve')}
                            disabled={approveLoading || isGenerating || !canReleaseToDoctor}
                            title={
                                !hasBloodReport
                                    ? 'Upload a blood test report before approving for doctor review'
                                    : !canReleaseToDoctor
                                        ? `Cannot release while IPD is in state ${ipd.state.replace(/_/g, ' ')}`
                                        : 'Make this case visible in the doctor panel'
                            }
                            className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-sm font-semibold transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                            {approveLoading ? <Loader2 size={13} className="animate-spin" /> : <CheckCircle2 size={13} />}
                            Approve for doctor review
                        </button>
                    )}
                    {canResubmitToDoctor && (
                        <button
                            type="button"
                            onClick={handleSendToDoctorReview}
                            disabled={approveLoading || isGenerating || !hasBloodReport}
                            title={
                                !hasBloodReport
                                    ? 'Upload a blood test report before sending to doctor review'
                                    : 'Send this IPD back to the doctor panel without regenerating'
                            }
                            className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-sm font-semibold transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                            {approveLoading ? <Loader2 size={13} className="animate-spin" /> : <Stethoscope size={13} />}
                            Send to doctor review
                        </button>
                    )}
                    {ipd.state === 'DOCTOR_APPROVED' && (
                        <button
                            type="button"
                            onClick={() => setReleaseConfirm({ foundersDiscount: false })}
                            disabled={releasing || isGenerating}
                            className="flex items-center gap-1.5 px-3 py-2 rounded-xl border border-teal-300 text-sm font-medium text-teal-700 bg-teal-50 hover:bg-teal-100 hover:border-teal-400 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                            {releasing ? (
                                <><Loader2 size={13} className="animate-spin" />Releasing…</>
                            ) : (
                                'Release to User'
                            )}
                        </button>
                    )}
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
                    {isGenerating ? (
                        <button
                            onClick={handleStopGenerating}
                            disabled={stopGeneratingLoading}
                            className="flex items-center gap-2 px-3 py-2 rounded-xl border border-red-200 text-sm font-medium text-red-700 bg-red-50 hover:bg-red-100 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                            {stopGeneratingLoading ? <Loader2 size={13} className="animate-spin" /> : <X size={13} />}
                            {stopGeneratingLoading ? 'Stopping…' : 'Stop generating'}
                        </button>
                    ) : (
                        <button onClick={handleRegenerate}
                            className="flex items-center gap-2 px-3 py-2 rounded-xl border border-slate-200 text-sm font-medium text-slate-600 hover:bg-slate-50 transition-colors">
                            <RotateCcw size={13} />
                            {ipdSections.length > 0 ? 'Regenerate' : 'Generate IPD'}
                        </button>
                    )}
                </div>
            </div>

            <div
                className={`flex items-start justify-between gap-3 px-4 py-3 rounded-xl text-sm border ${
                    adminApproved
                        ? 'bg-teal-50 border-teal-200 text-teal-800'
                        : 'bg-amber-50 border-amber-200 text-amber-800'
                }`}
            >
                <div className="flex items-start gap-2 min-w-0">
                    {adminApproved ? (
                        <CheckCircle2 size={16} className="text-teal-600 shrink-0 mt-0.5" />
                    ) : (
                        <AlertTriangle size={16} className="text-amber-600 shrink-0 mt-0.5" />
                    )}
                    <div>
                        <p className="font-semibold">
                            {adminApproved
                                ? 'Visible to doctor panel'
                                : 'Hidden from doctor panel — admin approval required'}
                        </p>
                        <p className="text-xs mt-0.5 opacity-90">
                            {canResubmitToDoctor
                                ? ipd.state === 'DOCTOR_APPROVED'
                                    ? 'Doctor already signed off. Send this IPD back to doctor review without regenerating, or release it to the user.'
                                    : 'Send this IPD back to doctor review without regenerating.'
                                : adminApproved
                                  ? adminApprovedAt
                                    ? `Approved ${fmtDateTime(adminApprovedAt)}`
                                    : 'Doctors can review this case in their queue.'
                                  : canReleaseToDoctor
                                    ? 'Review the case, then click Approve for doctor review when ready.'
                                    : !hasBloodReport
                                      ? 'Upload a blood test report before approving for doctor review.'
                                      : `Approval is only available when the case is Stack Generated or Escalation Pending (current: ${ipd.state.replace(/_/g, ' ')}).`}
                        </p>
                    </div>
                </div>
            </div>

            {adminApproved && ipd.state === 'STACK_GENERATED' && (
                <div className="px-4 py-3 rounded-xl border border-slate-200 bg-white text-sm">
                    <div className="flex items-center justify-between gap-3 flex-wrap">
                        <p className="text-slate-600">
                            Doctor reviewed this case but can&apos;t open the doctor panel?
                        </p>
                        <button
                            type="button"
                            onClick={() => setOfflineOpen((v) => !v)}
                            className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50"
                        >
                            Record doctor approval received offline
                        </button>
                    </div>
                    {offlineOpen && (
                        <div className="mt-3 space-y-2">
                            <input
                                value={offlineDoctor}
                                onChange={(e) => setOfflineDoctor(e.target.value)}
                                placeholder="Doctor's name"
                                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                            />
                            <textarea
                                value={offlineNote}
                                onChange={(e) => setOfflineNote(e.target.value)}
                                rows={3}
                                placeholder="What the doctor confirmed, and how (e.g. 'Approved on WhatsApp 14 Oct 5:10 PM after reviewing the PDF, including the allergy flag')"
                                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                            />
                            <p className="text-xs text-slate-400">
                                This is saved in the change log as entered by an admin on the doctor&apos;s written confirmation.
                            </p>
                            <button
                                type="button"
                                onClick={handleRecordDoctorApproval}
                                disabled={approveLoading || !offlineDoctor.trim() || offlineNote.trim().length < 10}
                                className="px-3 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold disabled:opacity-50"
                            >
                                Record approval
                            </button>
                        </div>
                    )}
                </div>
            )}

            {approveMsg && (
                <div
                    className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm border ${
                        approveMsg.ok
                            ? 'bg-teal-50 border-teal-100 text-teal-700'
                            : 'bg-red-50 border-red-100 text-red-600'
                    }`}
                >
                    {approveMsg.ok ? <CheckCircle2 size={13} /> : <AlertTriangle size={13} />}
                    {approveMsg.text}
                </div>
            )}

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

            {ipd.recalibration && <RecalibrationPanel recal={ipd.recalibration} />}

            {/* Tab bar */}
            <div className="flex flex-wrap rounded-xl border border-slate-200 overflow-hidden bg-white">
                {TABS.map(tab => (
                    <button key={tab.id} type="button" onClick={() => setActiveTabAndUrl(tab.id)}
                        className={`min-w-0 flex-1 basis-[100px] flex items-center justify-center gap-1.5 px-1.5 py-2.5 text-xs sm:text-sm font-medium transition-colors ${activeTab === tab.id ? 'bg-teal-500 text-white' : 'text-slate-500 hover:bg-slate-50'}`}>
                        {tab.icon}<span className="text-center leading-tight">{tab.label}</span>
                    </button>
                ))}
            </div>

            {/* ── Tab: IPD ──────────────────────────────────────────────── */}
            {activeTab === 'ipd' && (
                ipdSections.length > 0 || ipd.labs != null || ipd.bodyScores != null ? (
                    <div className="flex flex-col lg:flex-row gap-4 items-stretch">
                        <div className="flex-1 min-w-0">
                            <IPDDocumentView
                                key={draft ? draftFingerprint(draft) : 'saved'}
                                ipd={ipd}
                                previewOverrides={previewOverrides}
                                adminMode={true}
                            />
                        </div>
                        <div className="w-full lg:w-80 shrink-0 flex flex-col gap-4">
                            <IPDChatPanel
                                messages={chatMessages}
                                provider={chatProvider}
                                onProviderChange={setChatProvider}
                                onSend={handleChatSend}
                                loading={chatLoading}
                                disabled={savedIpdSections.length === 0 || isGenerating}
                                disabledReason={isGenerating ? 'Wait for generation to finish' : undefined}
                            />
                            <IPDUserChatPanel userName={ipd.userName} userPhone={ipd.userPhone} />
                        </div>
                    </div>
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
                    <div className="flex items-center justify-between gap-3 flex-wrap">
                        <p className="text-xs text-slate-500">
                            Download this user&apos;s questionnaire questions and answers
                        </p>
                        <div className="flex items-center gap-2">
                            <button
                                type="button"
                                onClick={() => handleQuestionnaireExport('excel')}
                                disabled={!!questionnaireExporting}
                                className="flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 text-sm font-medium text-slate-600 bg-white hover:bg-slate-50 hover:border-slate-300 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                            >
                                <FileSpreadsheet size={13} className={questionnaireExporting === 'excel' ? 'animate-bounce' : ''} />
                                {questionnaireExporting === 'excel' ? 'Generating…' : 'Download Excel'}
                            </button>
                            <button
                                type="button"
                                onClick={() => handleQuestionnaireExport('pdf')}
                                disabled={!!questionnaireExporting}
                                className="flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 text-sm font-medium text-slate-600 bg-white hover:bg-slate-50 hover:border-slate-300 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                            >
                                <FileDown size={13} className={questionnaireExporting === 'pdf' ? 'animate-bounce' : ''} />
                                {questionnaireExporting === 'pdf' ? 'Generating…' : 'Download PDF'}
                            </button>
                        </div>
                    </div>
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
                    {/* Admin upload panel */}
                    <div className="border border-slate-200 rounded-xl bg-white p-4 space-y-3">
                        <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider flex items-center gap-1.5">
                            <Upload size={12} /> Upload blood report for this user
                        </p>
                        {bloodUploadMsg && (
                            <div className={`flex items-center gap-2 px-3 py-2 rounded-lg text-sm border ${bloodUploadMsg.ok ? 'bg-teal-50 border-teal-100 text-teal-700' : 'bg-red-50 border-red-100 text-red-600'}`}>
                                {bloodUploadMsg.ok ? <CheckCircle2 size={13} /> : <AlertTriangle size={13} />}
                                {bloodUploadMsg.text}
                            </div>
                        )}
                        <label className={`flex flex-col items-center justify-center gap-2 border-2 border-dashed rounded-xl px-6 py-8 transition-colors cursor-pointer ${bloodUploadLoading ? 'opacity-50 pointer-events-none border-slate-200 bg-slate-50' : 'border-slate-300 hover:border-teal-400 hover:bg-teal-50/30 bg-white'}`}>
                            <CloudUpload size={22} className="text-slate-400" />
                            <span className="text-sm font-medium text-slate-600">
                                {bloodUploadLoading ? 'Uploading…' : 'Click to upload PDF / JPG / PNG'}
                            </span>
                            <span className="text-xs text-slate-400">Max ~5 MB — replaces any existing report</span>
                            <input
                                type="file"
                                accept=".pdf,.jpg,.jpeg,.png"
                                className="sr-only"
                                disabled={bloodUploadLoading}
                                onChange={(e) => {
                                    const f = e.target.files?.[0];
                                    if (f) handleBloodUpload(f);
                                    e.target.value = '';
                                }}
                            />
                            {bloodUploadLoading && <Loader2 size={16} className="animate-spin text-teal-500" />}
                        </label>
                    </div>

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
                                                <ExternalLink size={14} /> View blood report
                                            </a>
                                        ) : br.reportType === 'uploaded' ? (
                                            <p className="text-xs text-slate-400">No file stored for this upload (re-upload may be required).</p>
                                        ) : (
                                            <p className="text-xs text-slate-400">No file for this Thyrocare request.</p>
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

            {/* ── Tab: Preliminary report (same UI as /quiz/complete/funnel-analysis-report-generated) ── */}
            {activeTab === 'preliminary' && (
                <div className="rounded-xl border border-slate-200 overflow-hidden max-h-[min(88vh,calc(100vh-160px))] overflow-y-auto">
                    <FunnelDeficiencyReportView
                        previewBanner={(
                            <div className="px-3 py-2.5 text-xs text-slate-600 bg-slate-100 border-b border-slate-200 text-center">
                                Admin preview — identical layout to customer funnel <code className="text-slate-700 bg-white px-1 rounded border border-slate-200">/quiz/complete/funnel-analysis-report-generated</code> (stored IPD clinical data + preliminary pack)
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

            {/* ── Tab: User Health Report ──────────────────────────────── */}
            {activeTab === 'health-report' && (
                <div className="space-y-3">
                    <div className="flex items-center justify-between gap-3 flex-wrap">
                        <p className="text-xs text-slate-500">Patient-facing health report for {ipd.userName}</p>
                        <div className="flex items-center gap-2">
                            {healthReportJob?.status === 'FAILED' && (
                                <span className="text-xs flex items-center gap-1 text-red-600">
                                    <AlertTriangle size={12} />
                                    {healthReportJob.error || 'Generation failed'}
                                </span>
                            )}
                            {healthReportJob?.status === 'PROCESSING' && (
                                <button
                                    type="button"
                                    onClick={handleHealthReportStop}
                                    className="flex items-center gap-1.5 px-3 py-2 rounded-xl border border-red-200 text-sm font-medium text-red-600 bg-red-50 hover:bg-red-100 transition-colors"
                                >
                                    <X size={13} />
                                    Stop generating
                                </button>
                            )}
                            {healthReportHtml && (
                                <a
                                    href={`/api/admin/ipd/${ipdId}/user-report/download`}
                                    className="flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 text-sm font-medium text-slate-600 hover:bg-slate-50 transition-colors"
                                >
                                    <Download size={13} />
                                    Download
                                </a>
                            )}
                            <button
                                type="button"
                                onClick={handleHealthRegenerate}
                                disabled={healthReportJob?.status === 'PROCESSING'}
                                className="flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 text-sm font-medium text-slate-600 hover:bg-slate-50 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                            >
                                {healthReportJob?.status === 'PROCESSING' ? <Loader2 size={13} className="animate-spin" /> : <RotateCcw size={13} />}
                                {healthReportJob?.status === 'PROCESSING' ? 'Generating…' : 'Regenerate'}
                            </button>
                        </div>
                    </div>

                    {healthReportJob?.status === 'PROCESSING' && !healthReportHtml ? (
                        <div className="flex items-center justify-center gap-2 py-16 text-amber-700 text-sm bg-amber-50 border border-amber-200 rounded-xl">
                            <Loader2 size={16} className="animate-spin" />
                            Generating health report — auto-refreshing every 4 seconds
                        </div>
                    ) : healthReportLoading ? (
                        <div className="flex items-center justify-center gap-2 py-16 text-slate-400 text-sm">
                            <Loader2 size={16} className="animate-spin" />
                            Loading report…
                        </div>
                    ) : healthReportError === 'not_generated' ? (
                        <div className="flex flex-col items-center justify-center gap-3 py-16 text-center">
                            <Activity size={28} className="text-slate-300" />
                            <p className="text-sm text-slate-500">No health report generated yet for this user.</p>
                            <p className="text-xs text-slate-400">Click &quot;Regenerate&quot; to generate it now (requires a released IPD).</p>
                        </div>
                    ) : healthReportError ? (
                        <div className="flex items-center gap-2 px-4 py-3 rounded-xl text-sm border bg-red-50 border-red-100 text-red-600">
                            <AlertTriangle size={13} />
                            {healthReportError}
                        </div>
                    ) : healthReportHtml ? (
                        <div className="relative rounded-xl border border-slate-200 overflow-hidden" style={{ height: 'min(88vh, calc(100vh - 200px))' }}>
                            {healthReportJob?.status === 'PROCESSING' && (
                                <div className="absolute inset-x-0 top-0 z-10 flex items-center justify-center gap-2 py-2 text-xs text-amber-700 bg-amber-50 border-b border-amber-200">
                                    <Loader2 size={11} className="animate-spin" />
                                    Regenerating in background…
                                </div>
                            )}
                            <iframe
                                srcDoc={healthReportHtml}
                                className="w-full h-full"
                                sandbox="allow-same-origin"
                                title="User health report preview"
                            />
                        </div>
                    ) : null}
                </div>
            )}

            {/* ── Tab: Doctor's report (read-only admin preview, same view + download as doctor sees) ── */}
            {activeTab === 'doctor-report' && (
                <div className="space-y-3">
                    <div className="px-3 py-2.5 text-xs text-slate-600 bg-slate-100 border border-slate-200 rounded-xl text-center">
                        Admin preview — identical layout to the doctor&apos;s report view. Approve/hold actions are disabled here.
                    </div>
                    <DoctorReportView
                        data={{
                            id: ipd.id,
                            userId: ipd.userId,
                            userName: ipd.userName,
                            userAge: ipd.userAge ?? null,
                            userGender: ipd.userGender ?? null,
                            version: ipd.version,
                            state: ipd.state,
                            createdAt: ipd.createdAt,
                            updatedAt: ipd.updatedAt,
                            bodyScore: overallScore ?? null,
                            domainScores: domainScoresFromBodyScoresJson(ipd.bodyScores),
                            severityIndices,
                            labs: ipd.labs,
                            questionnaire: ipd.questionnaire,
                            secondaryQuestionnaire: ipd.secondaryQuestionnaire,
                            stack: ce?.stack ?? null,
                            ipdSections,
                            ipdMetadata: ipdMeta,
                            deficiencies,
                            doctorApproved: Boolean(ce?.doctorApproved),
                            doctorApprovedAt: (ce?.doctorApprovedAt as string | null) ?? null,
                            doctorNote: (ce?.doctorNote as string | null) ?? null,
                            doctorReportOverrides: ce?.doctorReportOverrides ?? null,
                        }}
                    />
                </div>
            )}

            {activeTab === 'audit' && (
                <div className="space-y-4">
                    {(() => {
                        const currentFileRefs = parseGenerationFileRefs(ipd.generationFileRefs);
                        if (!currentFileRefs) return null;
                        return (
                            <ReportSection icon={<FileText size={14} />} title="Rulebook files (this version)">
                                <div className="pt-3">
                                    <GenerationFilesTable refs={currentFileRefs} />
                                </div>
                            </ReportSection>
                        );
                    })()}
                    {versions.length > 0 && (
                        <ReportSection icon={<GitBranch size={14} />} title={`Version History (${versions.length})`}>
                            <div className="pt-2 space-y-1">
                                {versions.map((v, idx) => {
                                    const isCurrentInPanel = v.id === ipdId;
                                    const isNewest = idx === 0;
                                    return (
                                        <div
                                            key={v.id}
                                            className={`px-3 py-2.5 rounded-xl border ${isCurrentInPanel ? 'bg-teal-50 border-teal-200' : 'bg-white border-slate-100'}`}
                                        >
                                            <div className="flex items-center gap-3 flex-wrap">
                                            <span className={`text-xs font-mono font-semibold w-6 shrink-0 ${isCurrentInPanel ? 'text-teal-700' : 'text-slate-400'}`}>v{v.version}</span>
                                            <span className="text-xs px-1.5 py-0.5 rounded border font-medium bg-slate-100 text-slate-600 border-slate-200">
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
                                            {!isCurrentInPanel && onNavigateToIpd && (
                                                <button
                                                    type="button"
                                                    onClick={() => onNavigateToIpd(v.id)}
                                                    className="flex items-center gap-1 text-xs font-medium px-2 py-1 rounded-lg border border-slate-200 text-slate-600 hover:bg-teal-50 hover:border-teal-200 hover:text-teal-700 transition-colors shrink-0"
                                                >
                                                    Open
                                                </button>
                                            )}
                                            {v.sectionCount > 0 && (
                                                <a
                                                    href={`/admin/ipd-preview/${v.id}`}
                                                    target="_blank"
                                                    rel="noopener noreferrer"
                                                    className="flex items-center gap-1 text-xs font-medium px-2 py-1 rounded-lg border border-slate-200 text-slate-600 hover:bg-teal-50 hover:border-teal-200 hover:text-teal-700 transition-colors shrink-0"
                                                >
                                                    <Eye size={10} />Preview
                                                </a>
                                            )}
                                            </div>
                                            <VersionGenerationFiles refs={parseGenerationFileRefs(v.generationFileRefs)} />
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
