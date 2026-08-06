'use client';

import { useCallback, useEffect, useState } from 'react';
import {
    Users,
    Clock,
    CheckCircle2,
    UserPlus,
    ClipboardList,
    FileDown,
    Stethoscope,
    ShieldCheck,
    Send,
    CreditCard,
    CalendarDays,
    Download,
    X,
    UserX,
} from 'lucide-react';
/** Mirrors the payload of /api/admin/stats/segment. */
interface SegmentUser {
    id: string;
    name: string;
    phoneNumber: string;
    email: string | null;
    uvPatientId: string | null;
    status: string;
    statusLabel: string;
    reachedAt: string;
    createdAt: string;
}

interface Metric {
    total: number;
    recentDay: number;
    recentWeek: number;
}

interface Stats {
    users: { total: number; recentDay: number; recentWeek: number };
    orders: { total: number; pending: number; completed: number; revenue: number };
    bloodTests: { pending: number; scheduled: number; completed: number };
    ipds: { total: number; active: number };
    waitlist: { total: number };
    lastSteps: {
        leads: Metric;
        questionnaireFilled: Metric;
        bloodWorkScheduled: Metric;
        ipdDoctorApproval: Metric;
        adminApproval: Metric;
        releasedToUser: Metric;
        paidUsers: Metric;
        month1Users: Metric;
        month2Users: Metric;
    };
}

type SegmentRange = 'all' | 'day' | 'week';

interface SelectedSegment {
    key: string;
    label: string;
    range: SegmentRange;
}

const RANGE_LABELS: Record<SegmentRange, string> = {
    all: 'all time',
    day: 'last day',
    week: 'last 7 days',
};

// ── Helpers ────────────────────────────────────────────────────────────────────

function initials(name: string, phone: string): string {
    const trimmed = name.trim();
    if (trimmed) return trimmed.slice(0, 2).toUpperCase();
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

function timeAgo(iso: string): string {
    const diff = Date.now() - new Date(iso).getTime();
    const mins = Math.floor(diff / 60000);
    if (mins < 60) return `${Math.max(0, mins)}m ago`;
    const hrs = Math.floor(mins / 60);
    if (hrs < 24) return `${hrs}h ago`;
    const days = Math.floor(hrs / 24);
    if (days < 30) return `${days}d ago`;
    return new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: '2-digit' });
}

function slug(text: string): string {
    return text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

// ── Segment panel ──────────────────────────────────────────────────────────────

function SegmentPanel({ segment, onClose }: { segment: SelectedSegment; onClose: () => void }) {
    const [users, setUsers] = useState<SegmentUser[]>([]);
    const [loading, setLoading] = useState(true);
    const [exporting, setExporting] = useState(false);

    useEffect(() => {
        let cancelled = false;
        setLoading(true);
        fetch(`/api/admin/stats/segment?segment=${encodeURIComponent(segment.key)}&range=${segment.range}`)
            .then((r) => r.json())
            .then((d) => { if (!cancelled) setUsers(d.users ?? []); })
            .catch(() => {})
            .finally(() => { if (!cancelled) setLoading(false); });
        return () => { cancelled = true; };
    }, [segment.key, segment.range]);

    useEffect(() => {
        const handler = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
        window.addEventListener('keydown', handler);
        return () => window.removeEventListener('keydown', handler);
    }, [onClose]);

    const fileSlug = `${slug(segment.label)}-${segment.range}`;

    const handleExportCsv = () => {
        const headers = ['Name', 'Phone', 'Email', 'Patient ID', 'Journey Status', 'Reached At', 'Joined'];
        const rows = users.map((u) => [
            u.name,
            u.phoneNumber,
            u.email ?? '',
            u.uvPatientId ?? '',
            u.statusLabel,
            new Date(u.reachedAt).toLocaleString('en-IN'),
            new Date(u.createdAt).toLocaleString('en-IN'),
        ]);
        const csv = [headers, ...rows]
            .map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(','))
            .join('\n');
        const blob = new Blob([csv], { type: 'text/csv' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${fileSlug}-${new Date().toISOString().slice(0, 10)}.csv`;
        a.click();
        URL.revokeObjectURL(url);
    };

    const handleExportPdf = async () => {
        if (exporting || users.length === 0) return;
        setExporting(true);
        try {
            const { exportSegmentUsersPdf } = await import('./adminExportPdf');
            exportSegmentUsersPdf(segment.label, RANGE_LABELS[segment.range], users, fileSlug);
        } finally {
            setExporting(false);
        }
    };

    return (
        <>
            <div className="fixed inset-0 bg-black/20 backdrop-blur-[1px] z-40" onClick={onClose} />
            <div className="fixed inset-y-0 right-0 w-full sm:w-[26rem] bg-white shadow-2xl z-50 flex flex-col">
                <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-slate-100 shrink-0">
                    <div className="min-w-0">
                        <p className="text-sm font-semibold text-slate-800 truncate">{segment.label}</p>
                        <p className="text-xs text-slate-400 mt-0.5">
                            {loading
                                ? 'Loading…'
                                : `${users.length} user${users.length !== 1 ? 's' : ''} · ${RANGE_LABELS[segment.range]}`}
                        </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                        <button
                            onClick={handleExportCsv}
                            disabled={loading || users.length === 0}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-teal-600 hover:bg-teal-50 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                            title="Export CSV"
                        >
                            <Download size={14} />
                        </button>
                        <button
                            onClick={handleExportPdf}
                            disabled={loading || exporting || users.length === 0}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-teal-600 hover:bg-teal-50 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                            title="Export PDF"
                        >
                            <FileDown size={14} className={exporting ? 'animate-bounce' : ''} />
                        </button>
                        <button
                            onClick={onClose}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors"
                            title="Close"
                        >
                            <X size={14} />
                        </button>
                    </div>
                </div>

                <div className="flex-1 overflow-y-auto">
                    {loading ? (
                        <div className="p-4 space-y-3">
                            {Array.from({ length: 6 }).map((_, i) => (
                                <div key={i} className="flex items-center gap-3 animate-pulse">
                                    <div className="w-9 h-9 rounded-full bg-slate-100 shrink-0" />
                                    <div className="flex-1 space-y-1.5">
                                        <div className="h-3.5 bg-slate-100 rounded w-32" />
                                        <div className="h-3 bg-slate-100 rounded w-20" />
                                    </div>
                                </div>
                            ))}
                        </div>
                    ) : users.length === 0 ? (
                        <div className="flex flex-col items-center justify-center h-48 gap-2 text-slate-300">
                            <UserX size={28} />
                            <p className="text-sm">No users in this segment</p>
                        </div>
                    ) : (
                        <div className="divide-y divide-slate-50">
                            {users.map((u) => (
                                <a
                                    key={u.id}
                                    href={`/admin/ipds/by-user/${u.id}`}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="flex items-start gap-3 px-4 py-3 hover:bg-slate-50 transition-colors cursor-pointer"
                                >
                                    <div
                                        className={`w-9 h-9 rounded-full ${avatarColor(u.name || u.phoneNumber)} flex items-center justify-center text-white text-xs font-bold shrink-0 mt-0.5`}
                                    >
                                        {initials(u.name, u.phoneNumber)}
                                    </div>
                                    <div className="flex-1 min-w-0">
                                        <div className="flex items-center gap-1.5 flex-wrap">
                                            <span className="text-sm font-medium text-slate-800 truncate">
                                                {u.name || u.phoneNumber}
                                            </span>
                                            {u.uvPatientId && (
                                                <span className="text-xs text-slate-400 font-mono">{u.uvPatientId}</span>
                                            )}
                                        </div>
                                        <div className="flex items-center gap-1.5 mt-1 flex-wrap">
                                            <span className="text-xs text-slate-400 font-mono truncate">
                                                {u.phoneNumber}
                                            </span>
                                            <span className="text-xs px-1.5 py-0.5 rounded-full font-medium bg-slate-100 text-slate-600">
                                                {u.statusLabel}
                                            </span>
                                            <span className="text-xs text-slate-400 ml-auto">
                                                {timeAgo(u.reachedAt)}
                                            </span>
                                        </div>
                                    </div>
                                </a>
                            ))}
                        </div>
                    )}
                </div>

                <div className="px-5 py-3 border-t border-slate-100 shrink-0">
                    <p className="text-xs text-slate-400">Click a user to open their IPD.</p>
                </div>
            </div>
        </>
    );
}

// ── Cards ──────────────────────────────────────────────────────────────────────

function StatCard({
    label,
    value,
    sub,
    icon: Icon,
    color,
    accent,
    onClick,
}: {
    label: string;
    value: string | number;
    sub?: React.ReactNode;
    icon: React.ElementType;
    color: string;
    accent: string;
    onClick?: () => void;
}) {
    return (
        <button
            type="button"
            onClick={onClick}
            disabled={!onClick}
            className="bg-white rounded-2xl p-6 border border-slate-100 shadow-sm text-left w-full hover:shadow-md hover:border-slate-200 transition-all enabled:cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-400"
        >
            <div className="mb-4">
                <div className={`p-2.5 rounded-xl inline-flex ${color}`}>
                    <Icon size={18} className={accent} />
                </div>
            </div>
            <p className="text-3xl font-bold text-slate-900 mb-1">{value}</p>
            <p className="text-sm font-medium text-slate-700 mb-1">{label}</p>
            {sub && <div className="text-xs text-slate-400">{sub}</div>}
        </button>
    );
}

function RecentCounts({
    metric,
    onPick,
}: {
    metric: Metric;
    onPick: (range: SegmentRange) => void;
}) {
    // Nested inside a <button> card, so these are spans with stopPropagation
    // rather than buttons — they drill into the same segment, narrower range.
    const cls = 'hover:text-teal-600 hover:underline cursor-pointer';
    return (
        <div className="flex flex-wrap gap-x-3 gap-y-1">
            <span
                className={cls}
                onClick={(e) => { e.stopPropagation(); onPick('day'); }}
            >
                <span className="font-semibold text-slate-600">+{metric.recentDay}</span> last day
            </span>
            <span
                className={cls}
                onClick={(e) => { e.stopPropagation(); onPick('week'); }}
            >
                <span className="font-semibold text-slate-600">+{metric.recentWeek}</span> last 7 days
            </span>
        </div>
    );
}

// ── Page ───────────────────────────────────────────────────────────────────────

export default function AdminOverviewPage() {
    const [stats, setStats] = useState<Stats | null>(null);
    const [loading, setLoading] = useState(true);
    const [exporting, setExporting] = useState(false);
    const [selectedSegment, setSelectedSegment] = useState<SelectedSegment | null>(null);

    useEffect(() => {
        fetch('/api/admin/stats')
            .then((r) => r.json())
            .then(setStats)
            .finally(() => setLoading(false));
    }, []);

    const openSegment = useCallback((key: string, label: string, range: SegmentRange = 'all') => {
        setSelectedSegment({ key, label, range });
    }, []);
    const closeSegment = useCallback(() => setSelectedSegment(null), []);

    async function handleExport() {
        if (!stats || exporting) return;
        setExporting(true);
        try {
            const { exportOverviewPdf } = await import('./adminExportPdf');
            exportOverviewPdf(stats);
        } finally {
            setExporting(false);
        }
    }

    if (loading) {
        return (
            <div className="space-y-6">
                <div className="h-8 w-48 bg-slate-200 rounded-lg animate-pulse" />
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                    {Array.from({ length: 8 }).map((_, i) => (
                        <div key={i} className="h-32 bg-slate-200 rounded-2xl animate-pulse" />
                    ))}
                </div>
            </div>
        );
    }

    if (!stats) return null;

    return (
        <div className="space-y-8 max-w-7xl">
            {selectedSegment && <SegmentPanel segment={selectedSegment} onClose={closeSegment} />}

            <div className="flex items-start justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-bold text-slate-900">Overview</h1>
                    <p className="text-slate-500 text-sm mt-1">
                        Platform health at a glance · click any card to see the users behind it
                    </p>
                </div>
                <button
                    onClick={handleExport}
                    disabled={!stats || exporting}
                    className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 text-sm font-medium text-slate-600 bg-white hover:bg-slate-50 hover:border-slate-300 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                >
                    <FileDown size={14} className={exporting ? 'animate-bounce' : ''} />
                    {exporting ? 'Generating…' : 'Export PDF'}
                </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <StatCard
                    label="Total Users"
                    value={stats.users.total}
                    sub={
                        <RecentCounts
                            metric={{ total: stats.users.total, recentDay: stats.users.recentDay, recentWeek: stats.users.recentWeek }}
                            onPick={(range) => openSegment('users', 'Total Users', range)}
                        />
                    }
                    icon={Users}
                    color="bg-blue-50"
                    accent="text-blue-500"
                    onClick={() => openSegment('users', 'Total Users')}
                />
            </div>

            <section className="space-y-4">
                <div>
                    <h2 className="text-lg font-semibold text-slate-900">User Last Steps</h2>
                    <p className="text-sm text-slate-500 mt-0.5">Each user is counted at their latest journey step.</p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                    {[
                        { key: 'leads', label: 'Leads', metric: stats.lastSteps.leads, icon: UserPlus, color: 'bg-slate-100', accent: 'text-slate-500' },
                        { key: 'questionnaireFilled', label: "Q'aire Filled", metric: stats.lastSteps.questionnaireFilled, icon: ClipboardList, color: 'bg-sky-50', accent: 'text-sky-500' },
                        { key: 'bloodWorkScheduled', label: 'BW Scheduled', metric: stats.lastSteps.bloodWorkScheduled, icon: Clock, color: 'bg-blue-50', accent: 'text-blue-500' },
                        { key: 'ipdDoctorApproval', label: 'IPD / Doctor Approval', metric: stats.lastSteps.ipdDoctorApproval, icon: Stethoscope, color: 'bg-violet-50', accent: 'text-violet-500' },
                        { key: 'adminApproval', label: 'Admin Approval', metric: stats.lastSteps.adminApproval, icon: ShieldCheck, color: 'bg-amber-50', accent: 'text-amber-500' },
                        { key: 'releasedToUser', label: 'Released to User', metric: stats.lastSteps.releasedToUser, icon: Send, color: 'bg-teal-50', accent: 'text-teal-500' },
                        { key: 'paidUsers', label: 'Paid Users', metric: stats.lastSteps.paidUsers, icon: CreditCard, color: 'bg-cyan-50', accent: 'text-cyan-500' },
                        { key: 'month1Users', label: 'Month 1 Users', metric: stats.lastSteps.month1Users, icon: CalendarDays, color: 'bg-emerald-50', accent: 'text-emerald-500' },
                        { key: 'month2Users', label: 'Month 2 Users', metric: stats.lastSteps.month2Users, icon: CheckCircle2, color: 'bg-green-100', accent: 'text-green-600' },
                    ].map((item) => (
                        <StatCard
                            key={item.key}
                            label={item.label}
                            value={item.metric.total}
                            sub={
                                <RecentCounts
                                    metric={item.metric}
                                    onPick={(range) => openSegment(item.key, item.label, range)}
                                />
                            }
                            icon={item.icon}
                            color={item.color}
                            accent={item.accent}
                            onClick={() => openSegment(item.key, item.label)}
                        />
                    ))}
                </div>
            </section>
        </div>
    );
}
