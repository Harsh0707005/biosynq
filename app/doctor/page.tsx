'use client';

import { useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import { ClipboardList, RefreshCw, Clock, AlertTriangle, ChevronRight, CheckCircle2 } from 'lucide-react';

interface Case {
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
}

function minutesSince(dateStr: string) {
    return Math.floor((Date.now() - new Date(dateStr).getTime()) / 60000);
}

function SlaBar({ createdAt }: { createdAt: string }) {
    const mins = minutesSince(createdAt);
    const SLA_MINS = 4 * 60;
    const pct = Math.min((mins / SLA_MINS) * 100, 100);
    const breached = mins >= SLA_MINS;
    const warning = mins >= SLA_MINS - 30;

    const barColor = breached ? 'bg-red-400' : warning ? 'bg-amber-400' : 'bg-teal-400';
    const textColor = breached ? 'text-red-500' : warning ? 'text-amber-500' : 'text-slate-400';

    const remaining = SLA_MINS - mins;
    const label = breached
        ? `SLA breached · ${Math.floor((mins - SLA_MINS) / 60)}h ${(mins - SLA_MINS) % 60}m over`
        : `${Math.floor(mins / 60)}h ${mins % 60}m elapsed · ${Math.floor(remaining / 60)}h ${remaining % 60}m left`;

    return (
        <div className="space-y-1">
            <div className="flex items-center gap-1.5">
                <Clock size={10} className={textColor} />
                <span className={`text-xs ${textColor}`}>{label}</span>
            </div>
            <div className="h-1 w-28 bg-slate-100 rounded-full overflow-hidden">
                <div className={`h-full rounded-full ${barColor}`} style={{ width: `${pct}%` }} />
            </div>
        </div>
    );
}

export default function DoctorQueuePage() {
    const [cases, setCases] = useState<Case[]>([]);
    const [loading, setLoading] = useState(true);

    const fetchCases = useCallback(async () => {
        setLoading(true);
        const res = await fetch('/api/doctor/cases');
        const data = await res.json();
        setCases(data.cases || []);
        setLoading(false);
    }, []);

    useEffect(() => { fetchCases(); }, [fetchCases]);

    const pending = cases.filter((c) => c.state === 'STACK_GENERATED');
    const approved = cases.filter((c) => c.state === 'DOCTOR_APPROVED');
    const escalated = cases.filter((c) => c.state === 'ESCALATION_PENDING');

    return (
        <div className="space-y-6 max-w-3xl">
            {/* Header */}
            <div className="flex items-center justify-between gap-4 flex-wrap">
                <div>
                    <h1 className="text-xl font-bold text-slate-900">Case Queue</h1>
                    <p className="text-slate-400 text-sm mt-0.5">
                        {loading ? 'Loading…' : `${pending.length} awaiting review · ${escalated.length} escalated · ${approved.length} approved`}
                    </p>
                </div>
                <button
                    onClick={fetchCases}
                    className="p-2 rounded-xl border border-slate-200 text-slate-400 hover:text-slate-700 hover:bg-slate-50 transition-colors"
                >
                    <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
                </button>
            </div>

            {/* Pending */}
            {!loading && pending.length > 0 && (
                <section className="space-y-2">
                    <div className="flex items-center gap-2 mb-3">
                        <AlertTriangle size={13} className="text-amber-400" />
                        <h2 className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
                            Awaiting Review ({pending.length})
                        </h2>
                    </div>
                    {pending.map((c) => {
                        const breached = minutesSince(c.createdAt) >= 4 * 60;
                        return (
                            <Link
                                key={c.id}
                                href={`/doctor/cases/${c.id}`}
                                className={`block bg-white rounded-2xl border shadow-sm hover:shadow-md transition-all group ${
                                    breached ? 'border-red-200' : 'border-slate-100 hover:border-teal-200'
                                }`}
                            >
                                <div className="flex items-center gap-4 px-5 py-4">
                                    <div className={`w-9 h-9 rounded-full flex items-center justify-center text-white text-sm font-bold shrink-0 ${
                                        breached ? 'bg-red-400' : 'bg-linear-to-br from-teal-400 to-blue-500'
                                    }`}>
                                        {c.userName.charAt(0).toUpperCase()}
                                    </div>
                                    <div className="flex-1 min-w-0">
                                        <div className="flex items-center gap-2 flex-wrap mb-1.5">
                                            <p className="font-semibold text-slate-800 text-sm">{c.userName}</p>
                                            {c.userAge && <span className="text-xs text-slate-400">{c.userAge}y</span>}
                                            {c.userGender && <span className="text-xs text-slate-400 capitalize">{c.userGender}</span>}
                                            <span className="text-xs bg-blue-50 text-blue-600 px-1.5 py-0.5 rounded-md capitalize">
                                                {c.reportType}
                                            </span>
                                            {breached && (
                                                <span className="text-xs bg-red-50 text-red-500 border border-red-100 px-1.5 py-0.5 rounded-md font-medium">
                                                    SLA Breached
                                                </span>
                                            )}
                                        </div>
                                        <SlaBar createdAt={c.createdAt} />
                                    </div>
                                    <ChevronRight size={15} className="text-slate-300 group-hover:text-teal-400 transition-colors shrink-0" />
                                </div>
                            </Link>
                        );
                    })}
                </section>
            )}

            {/* Approved */}
            {!loading && approved.length > 0 && (
                <section className="space-y-2">
                    <div className="flex items-center gap-2 mb-3">
                        <CheckCircle2 size={13} className="text-teal-500" />
                        <h2 className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
                            Approved ({approved.length})
                        </h2>
                    </div>
                    {approved.map((c) => (
                        <Link
                            key={c.id}
                            href={`/doctor/cases/${c.id}`}
                            className="block bg-white rounded-2xl border border-slate-100 shadow-sm hover:shadow-md hover:border-teal-200 transition-all group"
                        >
                            <div className="flex items-center gap-4 px-5 py-4">
                                <div className="w-9 h-9 rounded-full bg-teal-50 flex items-center justify-center text-teal-600 text-sm font-bold shrink-0">
                                    {c.userName.charAt(0).toUpperCase()}
                                </div>
                                <div className="flex-1 min-w-0">
                                    <div className="flex items-center gap-2 flex-wrap">
                                        <p className="font-semibold text-slate-800 text-sm">{c.userName}</p>
                                        {c.userAge && <span className="text-xs text-slate-400">{c.userAge}y</span>}
                                        {c.userGender && <span className="text-xs text-slate-400 capitalize">{c.userGender}</span>}
                                        <span className="text-xs bg-teal-50 text-teal-700 border border-teal-100 px-1.5 py-0.5 rounded-md font-medium">
                                            Approved
                                        </span>
                                    </div>
                                    <p className="text-xs text-slate-400 mt-1">
                                        Updated {new Date(c.updatedAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}
                                    </p>
                                </div>
                                <ChevronRight size={15} className="text-slate-300 group-hover:text-teal-400 transition-colors shrink-0" />
                            </div>
                        </Link>
                    ))}
                </section>
            )}

            {/* Escalated */}
            {!loading && escalated.length > 0 && (
                <section className="space-y-2">
                    <div className="flex items-center gap-2 mb-3">
                        <AlertTriangle size={13} className="text-red-500" />
                        <h2 className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
                            Escalation Pending ({escalated.length})
                        </h2>
                    </div>
                    {escalated.map((c) => (
                        <Link
                            key={c.id}
                            href={`/doctor/cases/${c.id}`}
                            className="block bg-white rounded-2xl border border-red-200 shadow-sm hover:shadow-md hover:border-red-300 transition-all group"
                        >
                            <div className="flex items-center gap-4 px-5 py-4">
                                <div className="w-9 h-9 rounded-full bg-red-50 flex items-center justify-center text-red-600 text-sm font-bold shrink-0">
                                    {c.userName.charAt(0).toUpperCase()}
                                </div>
                                <div className="flex-1 min-w-0">
                                    <div className="flex items-center gap-2 flex-wrap">
                                        <p className="font-semibold text-slate-800 text-sm">{c.userName}</p>
                                        <span className="text-xs bg-red-50 text-red-700 border border-red-100 px-1.5 py-0.5 rounded-md font-medium">
                                            Escalation Pending
                                        </span>
                                    </div>
                                    <p className="text-xs text-slate-400 mt-1">
                                        Awaiting admin regeneration before doctor decision.
                                    </p>
                                </div>
                                <ChevronRight size={15} className="text-slate-300 group-hover:text-red-400 transition-colors shrink-0" />
                            </div>
                        </Link>
                    ))}
                </section>
            )}

            {/* Empty */}
            {!loading && cases.length === 0 && (
                <div className="bg-white rounded-2xl border border-slate-100 shadow-sm flex flex-col items-center justify-center py-20 gap-3 text-slate-300">
                    <ClipboardList size={32} />
                    <p className="text-sm">No cases assigned</p>
                    <p className="text-xs text-slate-400">Cases appear here after admin approves them for doctor review</p>
                </div>
            )}

            {/* Skeleton */}
            {loading && (
                <div className="space-y-2">
                    {[1, 2, 3].map((i) => (
                        <div key={i} className="bg-white rounded-2xl border border-slate-100 px-5 py-4 flex items-center gap-4">
                            <div className="w-9 h-9 rounded-full bg-slate-100 animate-pulse shrink-0" />
                            <div className="flex-1 space-y-2">
                                <div className="h-4 bg-slate-100 rounded animate-pulse w-32" />
                                <div className="h-3 bg-slate-100 rounded animate-pulse w-44" />
                            </div>
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
}
