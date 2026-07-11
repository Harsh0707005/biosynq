'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
    RefreshCw,
    MessageCircle,
    Reply,
    ClipboardList,
    CheckCircle2,
    FlaskConical,
    Send,
    CheckCheck,
    Eye,
    AlertCircle,
    X,
    ExternalLink,
    FileDown,
    Download,
} from 'lucide-react';
import type {
    AnalyticsData,
    SegmentConversation,
    SegmentMap,
} from './exportPdf';

// Re-export for convenience
export type { AnalyticsData };

interface SelectedSegment {
    key: string;
    label: string;
}

type ActiveRange = 7 | 14 | 30 | 'custom';

// ── Helpers ────────────────────────────────────────────────────────────────────

function pct(num: number, denom: number): string {
    if (denom === 0) return '0%';
    return `${Math.round((num / denom) * 100)}%`;
}

function stateLabel(state: string): string {
    return state.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

function stateColor(state: string): string {
    const map: Record<string, string> = {
        sales_chat: 'bg-slate-100 text-slate-600',
        questionnaire_in_progress: 'bg-blue-100 text-blue-700',
        awaiting_blood_report: 'bg-amber-100 text-amber-700',
        escalated: 'bg-red-100 text-red-700',
        completed: 'bg-green-100 text-green-700',
    };
    return map[state] ?? 'bg-slate-100 text-slate-600';
}

function stateBarColor(state: string): string {
    const map: Record<string, string> = {
        sales_chat: 'bg-slate-400',
        questionnaire_in_progress: 'bg-blue-500',
        awaiting_blood_report: 'bg-amber-500',
        escalated: 'bg-red-500',
        completed: 'bg-green-500',
    };
    return map[state] ?? 'bg-slate-400';
}

function initials(name: string | null, phone: string): string {
    if (name) return name.slice(0, 2).toUpperCase();
    return phone.slice(-2);
}

function avatarColor(input: string): string {
    const colors = [
        'bg-violet-400',
        'bg-blue-400',
        'bg-teal-400',
        'bg-green-400',
        'bg-amber-400',
        'bg-orange-400',
        'bg-rose-400',
        'bg-pink-400',
    ];
    let hash = 0;
    for (let i = 0; i < input.length; i++) hash = (hash + input.charCodeAt(i)) % colors.length;
    return colors[hash];
}

function fmtDate(iso: string): string {
    const d = new Date(iso);
    return d.toLocaleDateString('en-IN', { month: 'short', day: 'numeric' });
}

function timeAgo(iso: string): string {
    const diff = Date.now() - new Date(iso).getTime();
    const mins = Math.floor(diff / 60000);
    if (mins < 60) return `${mins}m ago`;
    const hrs = Math.floor(mins / 60);
    if (hrs < 24) return `${hrs}h ago`;
    return `${Math.floor(hrs / 24)}d ago`;
}

// ── Segment panel ──────────────────────────────────────────────────────────────

function SegmentPanel({
    segment,
    dateParams,
    rangeLabel,
    onClose,
}: {
    segment: SelectedSegment;
    dateParams: string;
    rangeLabel: string;
    onClose: () => void;
}) {
    const [convs, setConvs] = useState<SegmentConversation[]>([]);
    const [loading, setLoading] = useState(true);
    const panelRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        setLoading(true);
        fetch(`/api/admin/whatsapp/analytics/segment?segment=${encodeURIComponent(segment.key)}&${dateParams}`)
            .then((r) => r.json())
            .then((d) => setConvs(d.conversations ?? []))
            .catch(() => {})
            .finally(() => setLoading(false));
    }, [segment.key, dateParams]);

    useEffect(() => {
        const handler = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
        window.addEventListener('keydown', handler);
        return () => window.removeEventListener('keydown', handler);
    }, [onClose]);

    const handleExportCsv = () => {
        const headers = ['Name', 'Phone', 'State', 'Question', 'Created At', 'Last Inbound'];
        const rows = convs.map((c) => [
            c.userName ?? '',
            c.waPhoneNumber,
            stateLabel(c.state),
            c.onboardingCursor > 0 ? `Q${c.onboardingCursor}` : '',
            new Date(c.createdAt).toLocaleString('en-IN'),
            c.lastInboundAt ? new Date(c.lastInboundAt).toLocaleString('en-IN') : '',
        ]);
        const csv = [headers, ...rows].map((r) => r.map((c) => `"${c}"`).join(',')).join('\n');
        const blob = new Blob([csv], { type: 'text/csv' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${segment.key}-${new Date().toISOString().slice(0, 10)}.csv`;
        a.click();
        URL.revokeObjectURL(url);
    };

    return (
        <>
            <div
                className="fixed inset-0 bg-black/20 backdrop-blur-[1px] z-40"
                onClick={onClose}
            />
            <div
                ref={panelRef}
                className="fixed inset-y-0 right-0 w-96 bg-white shadow-2xl z-50 flex flex-col"
            >
                <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-slate-100 shrink-0">
                    <div>
                        <p className="text-sm font-semibold text-slate-800">{segment.label}</p>
                        {!loading && (
                            <p className="text-xs text-slate-400 mt-0.5">
                                {convs.length} conversation{convs.length !== 1 ? 's' : ''} · {rangeLabel}
                            </p>
                        )}
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                        <button
                            onClick={handleExportCsv}
                            disabled={loading || convs.length === 0}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-teal-600 hover:bg-teal-50 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                            title="Export CSV"
                        >
                            <Download size={14} />
                        </button>
                        <a
                            href="/admin/whatsapp/chat"
                            target="_blank"
                            rel="noopener noreferrer"
                            className="p-1.5 rounded-lg text-slate-400 hover:text-teal-600 hover:bg-teal-50 transition-colors"
                            title="Open chat"
                        >
                            <ExternalLink size={14} />
                        </a>
                        <button
                            onClick={onClose}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors"
                        >
                            <X size={14} />
                        </button>
                    </div>
                </div>

                <div className="flex-1 overflow-y-auto">
                    {loading ? (
                        <div className="p-4 space-y-3">
                            {[1, 2, 3, 4, 5].map((i) => (
                                <div key={i} className="flex items-center gap-3 animate-pulse">
                                    <div className="w-9 h-9 rounded-full bg-slate-100 shrink-0" />
                                    <div className="flex-1 space-y-1.5">
                                        <div className="h-3.5 bg-slate-100 rounded w-32" />
                                        <div className="h-3 bg-slate-100 rounded w-20" />
                                    </div>
                                </div>
                            ))}
                        </div>
                    ) : convs.length === 0 ? (
                        <div className="flex flex-col items-center justify-center h-48 gap-2 text-slate-300">
                            <MessageCircle size={28} />
                            <p className="text-sm">No conversations</p>
                        </div>
                    ) : (
                        <div className="divide-y divide-slate-50">
                            {convs.map((c) => {
                                const display = c.userName ?? c.waPhoneNumber;
                                return (
                                    <a
                                        key={c.id}
                                        href={`/admin/whatsapp/chat?phone=${encodeURIComponent(c.waPhoneNumber)}`}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="flex items-start gap-3 px-4 py-3 hover:bg-slate-50 transition-colors cursor-pointer"
                                    >
                                        <div
                                            className={`w-9 h-9 rounded-full ${avatarColor(display)} flex items-center justify-center text-white text-xs font-bold shrink-0 mt-0.5`}
                                        >
                                            {initials(c.userName, c.waPhoneNumber)}
                                        </div>
                                        <div className="flex-1 min-w-0">
                                            <div className="flex items-center gap-1.5 flex-wrap">
                                                <span className="text-sm font-medium text-slate-800 truncate">
                                                    {display}
                                                </span>
                                                {c.userName && (
                                                    <span className="text-xs text-slate-400 font-mono truncate">
                                                        {c.waPhoneNumber}
                                                    </span>
                                                )}
                                            </div>
                                            <div className="flex items-center gap-1.5 mt-1 flex-wrap">
                                                <span className={`text-xs px-1.5 py-0.5 rounded-full font-medium ${stateColor(c.state)}`}>
                                                    {stateLabel(c.state)}
                                                </span>
                                                {c.onboardingCursor > 0 && (
                                                    <span className="text-xs text-slate-400">
                                                        Q{c.onboardingCursor}
                                                    </span>
                                                )}
                                                <span className="text-xs text-slate-400 ml-auto">
                                                    {timeAgo(c.createdAt)}
                                                </span>
                                            </div>
                                        </div>
                                    </a>
                                );
                            })}
                        </div>
                    )}
                </div>
            </div>
        </>
    );
}

// ── Sub-components ─────────────────────────────────────────────────────────────

function StatTile({
    icon: Icon,
    label,
    value,
    sub,
    color,
    onClick,
}: {
    icon: React.ElementType;
    label: string;
    value: number;
    sub: string;
    color: string;
    onClick?: () => void;
}) {
    return (
        <div
            onClick={onClick}
            className={`bg-white rounded-2xl border border-slate-100 shadow-sm p-4 flex flex-col gap-2 ${
                onClick ? 'cursor-pointer hover:border-slate-200 hover:shadow-md transition-all' : ''
            }`}
        >
            <div className={`w-8 h-8 rounded-xl flex items-center justify-center ${color}`}>
                <Icon size={15} className="text-white" />
            </div>
            <p className="text-2xl font-bold text-slate-900">{value.toLocaleString()}</p>
            <div>
                <p className="text-sm font-medium text-slate-700">{label}</p>
                <p className="text-xs text-slate-400 mt-0.5">{sub}</p>
            </div>
        </div>
    );
}

function BarRow({
    label,
    count,
    maxCount,
    barClass,
    pctLabel,
    onClick,
}: {
    label: string;
    count: number;
    maxCount: number;
    barClass: string;
    pctLabel?: string;
    onClick?: () => void;
}) {
    const width = maxCount === 0 ? 0 : Math.round((count / maxCount) * 100);
    return (
        <div
            onClick={onClick}
            className={`flex items-center gap-3 ${
                onClick ? 'cursor-pointer rounded-lg px-2 -mx-2 py-1 -my-1 hover:bg-slate-50 transition-colors' : ''
            }`}
        >
            <span className="text-xs text-slate-500 w-40 shrink-0 truncate">{label}</span>
            <div className="flex-1 h-2 bg-slate-100 rounded-full overflow-hidden">
                <div className={`h-full rounded-full ${barClass}`} style={{ width: `${width}%` }} />
            </div>
            <div className="flex items-center gap-1.5 shrink-0 w-20 justify-end">
                <span className="text-xs font-semibold text-slate-700">{count.toLocaleString()}</span>
                {pctLabel && <span className="text-xs text-slate-400">{pctLabel}</span>}
            </div>
        </div>
    );
}

// ── Page ───────────────────────────────────────────────────────────────────────

function buildDateLabel(d: string): string {
    return new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}

export default function WhatsAppAnalyticsPage() {
    const [data, setData] = useState<AnalyticsData | null>(null);
    const [activeRange, setActiveRange] = useState<ActiveRange>(7);
    const [customStart, setCustomStart] = useState('');
    const [customEnd, setCustomEnd] = useState('');
    const [appliedStart, setAppliedStart] = useState('');
    const [appliedEnd, setAppliedEnd] = useState('');
    const [loading, setLoading] = useState(true);
    const [selectedSegment, setSelectedSegment] = useState<SelectedSegment | null>(null);
    const [exporting, setExporting] = useState(false);

    const today = new Date().toISOString().slice(0, 10);

    const dateParams = activeRange === 'custom' && appliedStart && appliedEnd
        ? `startDate=${appliedStart}&endDate=${appliedEnd}`
        : `days=${activeRange === 'custom' ? 7 : activeRange}`;

    const rangeLabel = activeRange === 'custom' && appliedStart && appliedEnd
        ? `${buildDateLabel(appliedStart)} – ${buildDateLabel(appliedEnd)}`
        : `last ${activeRange === 'custom' ? 7 : activeRange}d`;

    const fetchData = useCallback(async () => {
        setLoading(true);
        try {
            const params = activeRange === 'custom' && appliedStart && appliedEnd
                ? `startDate=${appliedStart}&endDate=${appliedEnd}`
                : `days=${activeRange === 'custom' ? 7 : activeRange}`;
            const res = await fetch(`/api/admin/whatsapp/analytics?${params}`);
            if (!res.ok) throw new Error('Failed to fetch analytics');
            const json: AnalyticsData = await res.json();
            setData(json);
        } catch {
            // silently fail — keep stale data
        } finally {
            setLoading(false);
        }
    }, [activeRange, appliedStart, appliedEnd]);

    useEffect(() => { fetchData(); }, [fetchData]);

    const openSegment = (key: string, label: string) => setSelectedSegment({ key, label });
    const closeSegment = useCallback(() => setSelectedSegment(null), []);

    const handleExport = async () => {
        if (!data || exporting) return;
        setExporting(true);
        try {
            const exportParams = activeRange === 'custom' && appliedStart && appliedEnd
                ? `startDate=${appliedStart}&endDate=${appliedEnd}`
                : `days=${activeRange === 'custom' ? 7 : activeRange}`;

            const periodLabel = activeRange === 'custom' && appliedStart && appliedEnd
                ? `${buildDateLabel(appliedStart)} – ${buildDateLabel(appliedEnd)}`
                : (() => {
                    const d = activeRange as number;
                    const start = new Date(Date.now() - d * 86_400_000);
                    const end = new Date();
                    const fmt = (dt: Date, yr = false) =>
                        dt.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', ...(yr ? { year: 'numeric' } : {}) });
                    return `Last ${d} days (${fmt(start)} – ${fmt(end, true)})`;
                })();

            const segmentKeys = [
                'total', 'intro_replied', 'q_started', 'q_incomplete', 'q_completed', 'lab_booked',
                'delivery:SENT', 'delivery:DELIVERED', 'delivery:READ', 'delivery:FAILED',
                ...data.dropoffByQuestion.map((x) => `dropoff:${x.cursor}`),
                ...data.conversationsByState.map((x) => `state:${x.state}`),
                ...data.templateUsage.map((x) => `template:${x.templateName}`),
            ];

            const entries = await Promise.all(
                segmentKeys.map(async (key) => {
                    try {
                        const res = await fetch(
                            `/api/admin/whatsapp/analytics/segment?segment=${encodeURIComponent(key)}&${exportParams}`,
                        );
                        const json = await res.json();
                        return [key, (json.conversations ?? []) as SegmentConversation[]];
                    } catch {
                        return [key, [] as SegmentConversation[]];
                    }
                }),
            );
            const segments = Object.fromEntries(entries) as SegmentMap;

            const { exportAnalyticsPdf } = await import('./exportPdf');
            exportAnalyticsPdf(data, periodLabel, segments);
        } catch (err) {
            console.error('[ExportPDF]', err);
        } finally {
            setExporting(false);
        }
    };

    const p = data?.pipeline;
    const d = data?.delivery;

    const introReplyPct = pct(p?.introReplied ?? 0, p?.totalConversations ?? 0);
    const qStartedPct = pct(p?.qStarted ?? 0, p?.introReplied ?? 0);
    const qCompletedPct = pct(p?.qCompleted ?? 0, p?.qStarted ?? 0);
    const labBookedPct = pct(p?.labBooked ?? 0, p?.qCompleted ?? 0);
    const qIncompletePct = pct(p?.qIncomplete ?? 0, p?.qStarted ?? 0);

    const deliveredNotRead = Math.max(0, (d?.delivered ?? 0) - (d?.read ?? 0));
    const maxDropoff = Math.max(1, ...(data?.dropoffByQuestion.map((x) => x.count) ?? [1]));
    const maxState = Math.max(1, ...(data?.conversationsByState.map((x) => x.count) ?? [1]));
    const maxTemplate = Math.max(1, ...(data?.templateUsage.map((x) => x.count) ?? [1]));
    const maxDaily = Math.max(
        1,
        ...(data?.dailyMessages.map((x) => x.inbound + x.outbound) ?? [1]),
    );

    const totalIncomplete = data?.dropoffByQuestion.reduce((s, x) => s + x.count, 0) ?? 0;
    const avgCursor =
        data && data.dropoffByQuestion.length > 0
            ? (
                  data.dropoffByQuestion.reduce((s, x) => s + x.cursor * x.count, 0) /
                  Math.max(1, totalIncomplete)
              ).toFixed(1)
            : '—';

    return (
        <div className="space-y-5 max-w-7xl">
            {selectedSegment && (
                <SegmentPanel
                    segment={selectedSegment}
                    dateParams={dateParams}
                    rangeLabel={rangeLabel}
                    onClose={closeSegment}
                />
            )}

            {/* ── Header ── */}
            <div className="flex items-center justify-between gap-4 flex-wrap">
                <div>
                    <h1 className="text-xl font-bold text-slate-900">WhatsApp Analytics</h1>
                    <p className="text-slate-400 text-sm mt-0.5">
                        {loading
                            ? 'Loading…'
                            : `${(p?.totalConversations ?? 0).toLocaleString()} conversations · ${rangeLabel} · click any stat to drill down`}
                    </p>
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                    {([7, 14, 30] as const).map((d) => (
                        <button
                            key={d}
                            onClick={() => { setActiveRange(d); setAppliedStart(''); setAppliedEnd(''); setCustomStart(''); setCustomEnd(''); }}
                            className={`px-3.5 py-1.5 rounded-full text-sm font-medium transition-all ${
                                activeRange === d
                                    ? 'bg-teal-500 text-white shadow-sm'
                                    : 'bg-white border border-slate-200 text-slate-500 hover:border-slate-300'
                            }`}
                        >
                            {d}d
                        </button>
                    ))}
                    <button
                        onClick={() => setActiveRange('custom')}
                        className={`px-3.5 py-1.5 rounded-full text-sm font-medium transition-all ${
                            activeRange === 'custom'
                                ? 'bg-teal-500 text-white shadow-sm'
                                : 'bg-white border border-slate-200 text-slate-500 hover:border-slate-300'
                        }`}
                    >
                        Custom
                    </button>
                    {activeRange === 'custom' && (
                        <>
                            <input
                                type="date"
                                value={customStart}
                                max={customEnd || today}
                                onChange={(e) => setCustomStart(e.target.value)}
                                className="px-2.5 py-1.5 rounded-xl border border-slate-200 text-sm text-slate-600 bg-white focus:outline-none focus:ring-2 focus:ring-teal-400 focus:border-transparent"
                            />
                            <span className="text-slate-400 text-sm">–</span>
                            <input
                                type="date"
                                value={customEnd}
                                min={customStart}
                                max={today}
                                onChange={(e) => setCustomEnd(e.target.value)}
                                className="px-2.5 py-1.5 rounded-xl border border-slate-200 text-sm text-slate-600 bg-white focus:outline-none focus:ring-2 focus:ring-teal-400 focus:border-transparent"
                            />
                            <button
                                onClick={() => { setAppliedStart(customStart); setAppliedEnd(customEnd); }}
                                disabled={!customStart || !customEnd || customStart > customEnd}
                                className="px-3.5 py-1.5 rounded-full text-sm font-medium bg-teal-500 text-white shadow-sm disabled:opacity-40 disabled:cursor-not-allowed hover:bg-teal-600 transition-colors"
                            >
                                Apply
                            </button>
                        </>
                    )}
                    <button
                        onClick={fetchData}
                        disabled={loading}
                        className="p-2 rounded-xl border border-slate-200 text-slate-400 hover:text-slate-700 hover:bg-slate-50 transition-colors disabled:opacity-50"
                        title="Refresh"
                    >
                        <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
                    </button>
                    <button
                        onClick={handleExport}
                        disabled={!data || exporting || loading}
                        className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl border border-slate-200 text-sm font-medium text-slate-600 bg-white hover:bg-slate-50 hover:border-slate-300 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                        title="Export full report as PDF"
                    >
                        <FileDown size={14} className={exporting ? 'animate-bounce' : ''} />
                        {exporting ? 'Generating…' : 'Export PDF'}
                    </button>
                </div>
            </div>

            {/* ── Onboarding Funnel ── */}
            <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5">
                <h2 className="text-sm font-semibold text-slate-700 mb-4">Onboarding Pipeline</h2>
                <div className="flex items-start gap-2 overflow-x-auto pb-2">
                    <div
                        onClick={() => openSegment('total', 'New Conversations')}
                        className="flex-1 min-w-[140px] bg-violet-50 rounded-2xl p-4 flex flex-col gap-2 cursor-pointer hover:bg-violet-100 transition-colors"
                    >
                        <MessageCircle size={18} className="text-violet-500" />
                        <p className="text-2xl font-bold text-slate-900">{(p?.totalConversations ?? 0).toLocaleString()}</p>
                        <p className="text-xs font-medium text-slate-600">New Conversations</p>
                        <span className="text-xs bg-violet-100 text-violet-600 px-2 py-0.5 rounded-full self-start font-medium">baseline</span>
                    </div>

                    <div className="self-center text-slate-300 text-lg font-light shrink-0">→</div>

                    <div
                        onClick={() => openSegment('intro_replied', 'Intro Replied')}
                        className="flex-1 min-w-[140px] bg-violet-50 rounded-2xl p-4 flex flex-col gap-2 cursor-pointer hover:bg-violet-100 transition-colors"
                    >
                        <Reply size={18} className="text-violet-500" />
                        <p className="text-2xl font-bold text-slate-900">{(p?.introReplied ?? 0).toLocaleString()}</p>
                        <p className="text-xs font-medium text-slate-600">Intro Replied</p>
                        <span className="text-xs bg-violet-100 text-violet-600 px-2 py-0.5 rounded-full self-start font-medium">{introReplyPct} of total</span>
                    </div>

                    <div className="self-center text-slate-300 text-lg font-light shrink-0">→</div>

                    <div
                        onClick={() => openSegment('q_started', 'Questionnaire Started')}
                        className="flex-1 min-w-[160px] bg-blue-50 rounded-2xl p-4 flex flex-col gap-2 cursor-pointer hover:bg-blue-100 transition-colors"
                    >
                        <ClipboardList size={18} className="text-blue-500" />
                        <p className="text-2xl font-bold text-slate-900">{(p?.qStarted ?? 0).toLocaleString()}</p>
                        <p className="text-xs font-medium text-slate-600">Q Started</p>
                        <span className="text-xs bg-blue-100 text-blue-600 px-2 py-0.5 rounded-full self-start font-medium">{qStartedPct} of replied</span>
                        {(p?.qIncomplete ?? 0) > 0 && (
                            <p
                                onClick={(e) => { e.stopPropagation(); openSegment('q_incomplete', 'Questionnaire Incomplete'); }}
                                className="text-xs text-amber-600 mt-1 hover:text-amber-800 hover:underline"
                            >
                                {(p?.qIncomplete ?? 0).toLocaleString()} incomplete ({qIncompletePct})
                            </p>
                        )}
                    </div>

                    <div className="self-center text-slate-300 text-lg font-light shrink-0">→</div>

                    <div
                        onClick={() => openSegment('q_completed', 'Questionnaire Completed')}
                        className="flex-1 min-w-[140px] bg-green-50 rounded-2xl p-4 flex flex-col gap-2 cursor-pointer hover:bg-green-100 transition-colors"
                    >
                        <CheckCircle2 size={18} className="text-green-500" />
                        <p className="text-2xl font-bold text-slate-900">{(p?.qCompleted ?? 0).toLocaleString()}</p>
                        <p className="text-xs font-medium text-slate-600">Q Completed</p>
                        <span className="text-xs bg-green-100 text-green-600 px-2 py-0.5 rounded-full self-start font-medium">{qCompletedPct} of started</span>
                    </div>

                    <div className="self-center text-slate-300 text-lg font-light shrink-0">→</div>

                    <div
                        onClick={() => openSegment('lab_booked', 'Lab Booked')}
                        className="flex-1 min-w-[140px] bg-teal-50 rounded-2xl p-4 flex flex-col gap-2 cursor-pointer hover:bg-teal-100 transition-colors"
                    >
                        <FlaskConical size={18} className="text-teal-500" />
                        <p className="text-2xl font-bold text-slate-900">{(p?.labBooked ?? 0).toLocaleString()}</p>
                        <p className="text-xs font-medium text-slate-600">Lab Booked</p>
                        <span className="text-xs bg-teal-100 text-teal-600 px-2 py-0.5 rounded-full self-start font-medium">{labBookedPct} of completed</span>
                    </div>
                </div>
            </div>

            {/* ── Metrics row ── */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <StatTile
                    icon={Send}
                    label="Outbound Messages"
                    value={d?.outbound ?? 0}
                    sub="Total sent"
                    color="bg-blue-500"
                    onClick={() => openSegment('delivery:SENT', 'Outbound — All Sent')}
                />
                <StatTile
                    icon={CheckCheck}
                    label="Delivered"
                    value={d?.delivered ?? 0}
                    sub={`${pct(d?.delivered ?? 0, d?.outbound ?? 0)} of outbound`}
                    color="bg-green-500"
                    onClick={() => openSegment('delivery:DELIVERED', 'Outbound — Delivered')}
                />
                <StatTile
                    icon={Eye}
                    label="Read"
                    value={d?.read ?? 0}
                    sub={`${pct(d?.read ?? 0, d?.outbound ?? 0)} of outbound`}
                    color="bg-teal-500"
                    onClick={() => openSegment('delivery:READ', 'Outbound — Read')}
                />
                <StatTile
                    icon={AlertCircle}
                    label="Failed"
                    value={d?.failed ?? 0}
                    sub={`${pct(d?.failed ?? 0, d?.outbound ?? 0)} of outbound`}
                    color="bg-red-500"
                    onClick={() => openSegment('delivery:FAILED', 'Outbound — Failed')}
                />
            </div>

            {/* ── Two-column: dropoff + delivery breakdown ── */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {/* Questionnaire Drop-off */}
                <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5 flex flex-col gap-3">
                    <h2 className="text-sm font-semibold text-slate-700">Questionnaire Drop-off</h2>
                    {(data?.dropoffByQuestion.length ?? 0) === 0 ? (
                        <p className="text-sm text-slate-400 py-4 text-center">No drop-off data for this period</p>
                    ) : (
                        <div className="space-y-3">
                            {data?.dropoffByQuestion.map((item) => (
                                <BarRow
                                    key={item.cursor}
                                    label={`Question ${item.cursor}`}
                                    count={item.count}
                                    maxCount={maxDropoff}
                                    barClass="bg-amber-400"
                                    onClick={() => openSegment(`dropoff:${item.cursor}`, `Dropped at Question ${item.cursor}`)}
                                />
                            ))}
                        </div>
                    )}
                    <div className="pt-2 border-t border-slate-100 flex items-center gap-4 mt-auto">
                        <div>
                            <p className="text-xs text-slate-400">Total incomplete</p>
                            <p className="text-sm font-semibold text-slate-700">{totalIncomplete.toLocaleString()}</p>
                        </div>
                        <div>
                            <p className="text-xs text-slate-400">Avg question reached</p>
                            <p className="text-sm font-semibold text-slate-700">{avgCursor}</p>
                        </div>
                    </div>
                </div>

                {/* Delivery Status Breakdown */}
                <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5 flex flex-col gap-3">
                    <h2 className="text-sm font-semibold text-slate-700">Delivery Status Breakdown</h2>
                    <div className="space-y-3">
                        <BarRow
                            label="Read"
                            count={d?.read ?? 0}
                            maxCount={d?.outbound ?? 1}
                            barClass="bg-green-500"
                            pctLabel={pct(d?.read ?? 0, d?.outbound ?? 0)}
                            onClick={() => openSegment('delivery:READ', 'Outbound — Read')}
                        />
                        <BarRow
                            label="Delivered (not read)"
                            count={deliveredNotRead}
                            maxCount={d?.outbound ?? 1}
                            barClass="bg-teal-400"
                            pctLabel={pct(deliveredNotRead, d?.outbound ?? 0)}
                            onClick={() => openSegment('delivery:DELIVERED', 'Outbound — Delivered')}
                        />
                        <BarRow
                            label="Sent (pending delivery)"
                            count={d?.sent ?? 0}
                            maxCount={d?.outbound ?? 1}
                            barClass="bg-blue-400"
                            pctLabel={pct(d?.sent ?? 0, d?.outbound ?? 0)}
                            onClick={() => openSegment('delivery:SENT', 'Outbound — Sent')}
                        />
                        <BarRow
                            label="Failed"
                            count={d?.failed ?? 0}
                            maxCount={d?.outbound ?? 1}
                            barClass="bg-red-400"
                            pctLabel={pct(d?.failed ?? 0, d?.outbound ?? 0)}
                            onClick={() => openSegment('delivery:FAILED', 'Outbound — Failed')}
                        />
                    </div>
                    <div className="pt-2 border-t border-slate-100 mt-auto">
                        <p className="text-xs text-slate-400">
                            Inbound messages received:{' '}
                            <span className="font-semibold text-slate-600">{(d?.inbound ?? 0).toLocaleString()}</span>
                        </p>
                    </div>
                </div>
            </div>

            {/* ── Conversation States ── */}
            <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5">
                <h2 className="text-sm font-semibold text-slate-700 mb-4">Conversation States</h2>
                {(data?.conversationsByState.length ?? 0) === 0 ? (
                    <p className="text-sm text-slate-400 text-center py-4">No data</p>
                ) : (
                    <div className="space-y-3">
                        {data?.conversationsByState
                            .slice()
                            .sort((a, b) => b.count - a.count)
                            .map((item) => (
                                <div
                                    key={item.state}
                                    onClick={() => openSegment(`state:${item.state}`, stateLabel(item.state))}
                                    className="flex items-center gap-3 cursor-pointer rounded-lg px-2 -mx-2 py-1 -my-1 hover:bg-slate-50 transition-colors"
                                >
                                    <span className="text-xs text-slate-500 w-52 shrink-0">{stateLabel(item.state)}</span>
                                    <div className="flex-1 h-2.5 bg-slate-100 rounded-full overflow-hidden">
                                        <div
                                            className={`h-full rounded-full ${stateBarColor(item.state)}`}
                                            style={{ width: `${Math.round((item.count / maxState) * 100)}%` }}
                                        />
                                    </div>
                                    <div className="flex items-center gap-2 shrink-0 w-24 justify-end">
                                        <span className="text-xs font-semibold text-slate-700">{item.count.toLocaleString()}</span>
                                        <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${stateColor(item.state)}`}>
                                            {pct(item.count, p?.totalConversations ?? 0)}
                                        </span>
                                    </div>
                                </div>
                            ))}
                    </div>
                )}
            </div>

            {/* ── Two-column: dropped users + top templates ── */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {/* Dropped Users */}
                <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5">
                    <h2 className="text-sm font-semibold text-slate-700 mb-3">Inactive / Dropped Users</h2>
                    {(data?.droppedUsers.length ?? 0) === 0 ? (
                        <p className="text-sm text-slate-400 text-center py-6">No dropped users in this period</p>
                    ) : (
                        <div className="space-y-2.5">
                            {data?.droppedUsers.map((user) => {
                                const display = user.userName ?? user.waPhoneNumber;
                                return (
                                    <div key={user.id} className="flex items-start gap-3 p-2.5 rounded-xl hover:bg-slate-50 transition-colors">
                                        <div
                                            className={`w-8 h-8 rounded-full ${avatarColor(display)} flex items-center justify-center text-white text-xs font-bold shrink-0`}
                                        >
                                            {initials(user.userName, user.waPhoneNumber)}
                                        </div>
                                        <div className="flex-1 min-w-0">
                                            <div className="flex items-center gap-1.5 flex-wrap">
                                                <span className="text-sm font-medium text-slate-800 truncate">{display}</span>
                                                <span className={`text-xs px-1.5 py-0.5 rounded-full font-medium ${stateColor(user.state)}`}>
                                                    {stateLabel(user.state)}
                                                </span>
                                            </div>
                                            <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                                                <span className="text-xs text-slate-400">
                                                    {user.hoursSilent}h silent
                                                </span>
                                                {user.lastMessage && (
                                                    <span className={`text-xs px-1.5 py-0.5 rounded-full ${
                                                        user.lastMessage.status === 'READ'
                                                            ? 'bg-green-50 text-green-600'
                                                            : user.lastMessage.status === 'DELIVERED'
                                                            ? 'bg-teal-50 text-teal-600'
                                                            : user.lastMessage.status === 'FAILED'
                                                            ? 'bg-red-50 text-red-600'
                                                            : 'bg-slate-100 text-slate-500'
                                                    }`}>
                                                        {user.lastMessage.direction === 'INBOUND' ? '↙' : '↗'} {user.lastMessage.status.toLowerCase()}
                                                    </span>
                                                )}
                                            </div>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </div>

                {/* Top Templates */}
                <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5">
                    <h2 className="text-sm font-semibold text-slate-700 mb-3">Top Templates Used</h2>
                    {(data?.templateUsage.length ?? 0) === 0 ? (
                        <p className="text-sm text-slate-400 text-center py-6">No template messages sent</p>
                    ) : (
                        <div className="space-y-3">
                            {data?.templateUsage.map((t) => (
                                <div
                                    key={t.templateName}
                                    onClick={() => openSegment(`template:${t.templateName}`, `Template: ${t.templateName}`)}
                                    className="flex items-center gap-3 cursor-pointer rounded-lg px-2 -mx-2 py-1 -my-1 hover:bg-slate-50 transition-colors"
                                >
                                    <span className="text-xs text-slate-500 flex-1 truncate" title={t.templateName}>
                                        {t.templateName}
                                    </span>
                                    <div className="w-32 h-2 bg-slate-100 rounded-full overflow-hidden shrink-0">
                                        <div
                                            className="h-full rounded-full bg-teal-500"
                                            style={{ width: `${Math.round((t.count / maxTemplate) * 100)}%` }}
                                        />
                                    </div>
                                    <span className="text-xs font-semibold text-slate-700 shrink-0 w-8 text-right">
                                        {t.count.toLocaleString()}
                                    </span>
                                </div>
                            ))}
                        </div>
                    )}
                </div>
            </div>

            {/* ── Daily Message Volume ── */}
            <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5">
                <div className="flex items-center justify-between mb-4">
                    <h2 className="text-sm font-semibold text-slate-700">Daily Message Volume</h2>
                    <div className="flex items-center gap-3">
                        <div className="flex items-center gap-1.5">
                            <div className="w-2.5 h-2.5 rounded-full bg-teal-500" />
                            <span className="text-xs text-slate-500">Inbound</span>
                        </div>
                        <div className="flex items-center gap-1.5">
                            <div className="w-2.5 h-2.5 rounded-full bg-slate-400" />
                            <span className="text-xs text-slate-500">Outbound</span>
                        </div>
                    </div>
                </div>
                {(data?.dailyMessages.length ?? 0) === 0 ? (
                    <p className="text-sm text-slate-400 text-center py-6">No data</p>
                ) : (
                    <div className="flex items-end gap-1.5 overflow-x-auto pb-2" style={{ minHeight: '72px' }}>
                        {data?.dailyMessages.map((day) => {
                            const inH = maxDaily === 0 ? 0 : Math.round((day.inbound / maxDaily) * 48);
                            const outH = maxDaily === 0 ? 0 : Math.round((day.outbound / maxDaily) * 48);
                            return (
                                <div key={day.date} className="flex flex-col items-center gap-1 shrink-0" style={{ minWidth: '32px' }}>
                                    <div className="flex items-end gap-0.5" style={{ height: '48px' }}>
                                        <div
                                            className="w-2.5 rounded-t-sm bg-teal-500 opacity-80"
                                            style={{ height: `${Math.max(2, inH)}px` }}
                                            title={`Inbound: ${day.inbound}`}
                                        />
                                        <div
                                            className="w-2.5 rounded-t-sm bg-slate-400"
                                            style={{ height: `${Math.max(2, outH)}px` }}
                                            title={`Outbound: ${day.outbound}`}
                                        />
                                    </div>
                                    <span className="text-[10px] text-slate-400 whitespace-nowrap">{fmtDate(day.date)}</span>
                                </div>
                            );
                        })}
                    </div>
                )}
            </div>
        </div>
    );
}
