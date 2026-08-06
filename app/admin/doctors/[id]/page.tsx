'use client';

import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import {
    ArrowLeft,
    RefreshCw,
    Clock,
    AlertTriangle,
    CheckCircle2,
    ClipboardList,
    Stethoscope,
    Timer,
    ChevronRight,
    StickyNote,
    PauseCircle,
} from 'lucide-react';

interface CaseRow {
    id: string;
    userName: string;
    userAge: number | null;
    userGender: string | null;
    version: number;
    state: string;
    reportType: string;
    updatedAt: string;
    slaSince: string;
    slaBreached: boolean;
    doctorApprovedAt: string | null;
    doctorApprovedByName: string | null;
}

interface ActivityRow {
    id: string;
    ipdId: string;
    action: string;
    summary: string;
    createdAt: string;
    userName: string | null;
    version: number | null;
}

interface Stats {
    doctor: {
        id: string;
        name: string;
        email: string;
        phone: string | null;
        isActive: boolean;
        createdAt: string;
    };
    slaMins: number;
    queue: {
        total: number;
        pending: number;
        escalated: number;
        completed: number;
        slaBreached: number;
        oldestPendingSince: string | null;
    };
    activity: {
        approvals: number;
        holds: number;
        notes: number;
        approvalsLast7Days: number;
        approvalsLast30Days: number;
        currentCasesApproved: number;
        currentCasesEscalated: number;
        avgTurnaroundMins: number | null;
        withinSla: number;
        turnaroundSample: number;
    };
    pendingCases: CaseRow[];
    escalatedCases: CaseRow[];
    completedCases: CaseRow[];
    recentActivity: ActivityRow[];
}

function formatDuration(mins: number): string {
    if (mins < 60) return `${mins}m`;
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    return m === 0 ? `${h}h` : `${h}h ${m}m`;
}

function formatDate(iso: string): string {
    return new Date(iso).toLocaleString('en-IN', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
    });
}

function minutesSince(iso: string): number {
    return Math.floor((Date.now() - new Date(iso).getTime()) / 60000);
}

function StatCard({
    label,
    value,
    hint,
    icon: Icon,
    tone = 'slate',
}: {
    label: string;
    value: string | number;
    hint?: string;
    icon: React.ComponentType<{ size?: number; className?: string }>;
    tone?: 'slate' | 'amber' | 'red' | 'teal' | 'blue';
}) {
    const tones: Record<string, string> = {
        slate: 'text-slate-400 bg-slate-50',
        amber: 'text-amber-500 bg-amber-50',
        red: 'text-red-500 bg-red-50',
        teal: 'text-teal-500 bg-teal-50',
        blue: 'text-blue-500 bg-blue-50',
    };
    return (
        <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-4">
            <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                    <p className="text-xs text-slate-400 font-medium">{label}</p>
                    <p className="text-2xl font-bold text-slate-900 mt-1">{value}</p>
                    {hint && <p className="text-xs text-slate-400 mt-1">{hint}</p>}
                </div>
                <span className={`p-2 rounded-xl shrink-0 ${tones[tone]}`}>
                    <Icon size={15} />
                </span>
            </div>
        </div>
    );
}

function CaseList({
    cases,
    emptyLabel,
    accent,
}: {
    cases: CaseRow[];
    emptyLabel: string;
    accent: 'amber' | 'red' | 'teal';
}) {
    if (cases.length === 0) {
        return (
            <div className="flex flex-col items-center gap-2 py-10 text-slate-300">
                <ClipboardList size={24} />
                <p className="text-sm">{emptyLabel}</p>
            </div>
        );
    }

    const avatarTone = {
        amber: 'bg-amber-50 text-amber-600',
        red: 'bg-red-50 text-red-600',
        teal: 'bg-teal-50 text-teal-600',
    }[accent];

    return (
        <div className="space-y-2">
            {cases.map((c) => (
                <Link
                    key={c.id}
                    href={`/admin/ipds/${c.id}`}
                    className="block rounded-xl border border-slate-100 hover:border-teal-200 hover:bg-slate-50/60 transition-colors group"
                >
                    <div className="flex items-center gap-3 px-3 py-2.5">
                        <div className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold shrink-0 ${avatarTone}`}>
                            {c.userName.charAt(0).toUpperCase()}
                        </div>
                        <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                                <p className="text-sm font-semibold text-slate-800 truncate">{c.userName}</p>
                                {c.userAge != null && <span className="text-xs text-slate-400">{c.userAge}y</span>}
                                {c.userGender && <span className="text-xs text-slate-400 capitalize">{c.userGender}</span>}
                                <span className="text-xs bg-slate-100 text-slate-500 px-1.5 py-0.5 rounded-md">v{c.version}</span>
                                <span className="text-xs bg-blue-50 text-blue-600 px-1.5 py-0.5 rounded-md capitalize">
                                    {c.reportType}
                                </span>
                                {c.slaBreached && (
                                    <span className="text-xs bg-red-50 text-red-500 border border-red-100 px-1.5 py-0.5 rounded-md font-medium">
                                        SLA Breached
                                    </span>
                                )}
                            </div>
                            <p className="text-xs text-slate-400 mt-0.5">
                                {c.state === 'STACK_GENERATED'
                                    ? `Waiting ${formatDuration(minutesSince(c.slaSince))}`
                                    : c.doctorApprovedAt
                                        ? `Approved ${formatDate(c.doctorApprovedAt)}${c.doctorApprovedByName ? ` · ${c.doctorApprovedByName}` : ''}`
                                        : `${c.state.replace(/_/g, ' ')} · updated ${formatDate(c.updatedAt)}`}
                            </p>
                        </div>
                        <ChevronRight size={14} className="text-slate-300 group-hover:text-teal-400 transition-colors shrink-0" />
                    </div>
                </Link>
            ))}
        </div>
    );
}

export default function AdminDoctorStatsPage() {
    const params = useParams();
    const doctorId = params.id as string;

    const [stats, setStats] = useState<Stats | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [tab, setTab] = useState<'pending' | 'escalated' | 'completed'>('pending');

    const fetchStats = useCallback(async () => {
        setLoading(true);
        setError(null);
        try {
            const res = await fetch(`/api/admin/doctors/${doctorId}/stats`);
            const data = await res.json();
            if (!res.ok) throw new Error(data?.error || 'Failed to load doctor stats');
            setStats(data as Stats);
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Failed to load doctor stats');
            setStats(null);
        } finally {
            setLoading(false);
        }
    }, [doctorId]);

    useEffect(() => { fetchStats(); }, [fetchStats]);

    return (
        <div className="space-y-5 w-full max-w-none min-h-full">
            <div className="flex items-center justify-between gap-4 flex-wrap">
                <div className="flex items-center gap-3 min-w-0">
                    <Link
                        href="/admin/doctors"
                        className="p-2 rounded-xl border border-slate-200 text-slate-400 hover:text-slate-700 hover:bg-slate-50 transition-colors"
                        title="Back to doctors"
                    >
                        <ArrowLeft size={14} />
                    </Link>
                    <div className="min-w-0">
                        <div className="flex items-center gap-2">
                            <h1 className="text-xl font-bold text-slate-900 truncate">
                                {stats?.doctor.name || 'Doctor'}
                            </h1>
                            {stats && !stats.doctor.isActive && (
                                <span className="text-xs bg-slate-100 text-slate-400 px-1.5 py-0.5 rounded-md">Inactive</span>
                            )}
                        </div>
                        <p className="text-slate-400 text-sm mt-0.5 truncate">
                            {stats ? `${stats.doctor.email}${stats.doctor.phone ? ` · ${stats.doctor.phone}` : ''}` : 'Loading…'}
                        </p>
                    </div>
                </div>
                <button
                    onClick={fetchStats}
                    className="p-2 rounded-xl border border-slate-200 text-slate-400 hover:text-slate-700 hover:bg-slate-50 transition-colors"
                    title="Refresh"
                >
                    <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
                </button>
            </div>

            {error && (
                <div className="bg-red-50 border border-red-100 text-red-700 rounded-xl px-4 py-3 text-sm">{error}</div>
            )}

            {loading && !stats && (
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                    {Array.from({ length: 8 }).map((_, i) => (
                        <div key={i} className="h-24 bg-slate-100 rounded-2xl animate-pulse" />
                    ))}
                </div>
            )}

            {stats && (
                <>
                    {/* Doctor's own dashboard view — the queue every doctor shares */}
                    <section className="space-y-3">
                        <h2 className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
                            Case Queue (what this doctor sees)
                        </h2>
                        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                            <StatCard
                                label="Awaiting review"
                                value={stats.queue.pending}
                                hint={
                                    stats.queue.oldestPendingSince
                                        ? `Oldest waiting ${formatDuration(minutesSince(stats.queue.oldestPendingSince))}`
                                        : 'Queue clear'
                                }
                                icon={AlertTriangle}
                                tone="amber"
                            />
                            <StatCard
                                label="Escalated"
                                value={stats.queue.escalated}
                                hint="Awaiting admin regeneration"
                                icon={PauseCircle}
                                tone="red"
                            />
                            <StatCard
                                label="Completed"
                                value={stats.queue.completed}
                                hint="Past doctor review"
                                icon={CheckCircle2}
                                tone="teal"
                            />
                            <StatCard
                                label="SLA breached"
                                value={stats.queue.slaBreached}
                                hint={`SLA window ${formatDuration(stats.slaMins)}`}
                                icon={Clock}
                                tone={stats.queue.slaBreached > 0 ? 'red' : 'slate'}
                            />
                        </div>
                    </section>

                    {/* Work attributed to this doctor */}
                    <section className="space-y-3">
                        <h2 className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
                            {stats.doctor.name}&apos;s activity
                        </h2>
                        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                            <StatCard
                                label="Cases approved"
                                value={stats.activity.approvals}
                                hint={`${stats.activity.approvalsLast7Days} in last 7d · ${stats.activity.approvalsLast30Days} in last 30d`}
                                icon={CheckCircle2}
                                tone="teal"
                            />
                            <StatCard
                                label="Escalations raised"
                                value={stats.activity.holds}
                                hint={`${stats.activity.currentCasesEscalated} still pending admin`}
                                icon={PauseCircle}
                                tone="amber"
                            />
                            <StatCard
                                label="Clinical notes"
                                value={stats.activity.notes}
                                hint="Notes saved without approving"
                                icon={StickyNote}
                                tone="blue"
                            />
                            <StatCard
                                label="Avg turnaround"
                                value={
                                    stats.activity.avgTurnaroundMins != null
                                        ? formatDuration(stats.activity.avgTurnaroundMins)
                                        : '—'
                                }
                                hint={
                                    stats.activity.turnaroundSample > 0
                                        ? `${stats.activity.withinSla}/${stats.activity.turnaroundSample} within SLA`
                                        : 'No approvals yet'
                                }
                                icon={Timer}
                                tone="slate"
                            />
                        </div>
                        <p className="text-xs text-slate-400">
                            The doctor panel queue is shared — every active doctor sees the same cases.
                            Approvals, escalations and notes above are the ones this doctor performed.
                        </p>
                    </section>

                    {/* Case lists */}
                    <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
                        <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-4 xl:col-span-2">
                            <div className="flex items-center gap-1.5 mb-3 flex-wrap">
                                {([
                                    ['pending', `Awaiting Review (${stats.pendingCases.length})`],
                                    ['escalated', `Escalated (${stats.escalatedCases.length})`],
                                    ['completed', `Completed (${stats.completedCases.length})`],
                                ] as const).map(([key, label]) => (
                                    <button
                                        key={key}
                                        onClick={() => setTab(key)}
                                        className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors ${
                                            tab === key
                                                ? 'bg-teal-500 text-white'
                                                : 'text-slate-500 hover:bg-slate-50 border border-slate-200'
                                        }`}
                                    >
                                        {label}
                                    </button>
                                ))}
                            </div>

                            {tab === 'pending' && (
                                <CaseList cases={stats.pendingCases} emptyLabel="Nothing awaiting review" accent="amber" />
                            )}
                            {tab === 'escalated' && (
                                <CaseList cases={stats.escalatedCases} emptyLabel="No escalated cases" accent="red" />
                            )}
                            {tab === 'completed' && (
                                <CaseList cases={stats.completedCases} emptyLabel="No completed cases yet" accent="teal" />
                            )}
                        </div>

                        {/* Attributed activity feed */}
                        <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-4">
                            <div className="flex items-center gap-2 mb-3">
                                <Stethoscope size={14} className="text-teal-500" />
                                <h3 className="text-sm font-semibold text-slate-900">Recent Activity</h3>
                            </div>
                            {stats.recentActivity.length === 0 ? (
                                <div className="flex flex-col items-center gap-2 py-10 text-slate-300">
                                    <ClipboardList size={24} />
                                    <p className="text-sm">No recorded activity</p>
                                </div>
                            ) : (
                                <div className="space-y-2">
                                    {stats.recentActivity.map((a) => (
                                        <Link
                                            key={a.id}
                                            href={`/admin/ipds/${a.ipdId}`}
                                            className="block rounded-xl border border-slate-100 px-3 py-2 hover:border-teal-200 hover:bg-slate-50/60 transition-colors"
                                        >
                                            <div className="flex items-center gap-2 flex-wrap">
                                                <span
                                                    className={`text-xs px-1.5 py-0.5 rounded-md font-medium capitalize ${
                                                        a.action === 'approve'
                                                            ? 'bg-teal-50 text-teal-700'
                                                            : a.action === 'hold'
                                                                ? 'bg-amber-50 text-amber-700'
                                                                : 'bg-blue-50 text-blue-700'
                                                    }`}
                                                >
                                                    {a.action}
                                                </span>
                                                {a.userName && (
                                                    <span className="text-xs font-semibold text-slate-700 truncate">{a.userName}</span>
                                                )}
                                                {a.version != null && (
                                                    <span className="text-xs text-slate-400">v{a.version}</span>
                                                )}
                                            </div>
                                            <p className="text-xs text-slate-500 mt-1 line-clamp-2">{a.summary}</p>
                                            <p className="text-xs text-slate-400 mt-0.5">{formatDate(a.createdAt)}</p>
                                        </Link>
                                    ))}
                                </div>
                            )}
                        </div>
                    </div>
                </>
            )}
        </div>
    );
}
