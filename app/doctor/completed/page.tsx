'use client';

import { useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import { CheckCircle2, RefreshCw, ChevronRight, ClipboardList } from 'lucide-react';

interface Case {
    id: string;
    userName: string;
    userAge: number | null;
    userGender: string | null;
    version: number;
    state: string;
    reportType: string;
    updatedAt: string;
}

export default function DoctorCompletedPage() {
    const [cases, setCases] = useState<Case[]>([]);
    const [loading, setLoading] = useState(true);

    const fetchCases = useCallback(async () => {
        setLoading(true);
        const res = await fetch('/api/doctor/cases');
        const data = await res.json();
        const all = (data.cases || []) as Case[];
        setCases(all.filter((c) => c.state !== 'STACK_GENERATED'));
        setLoading(false);
    }, []);

    useEffect(() => { fetchCases(); }, [fetchCases]);

    return (
        <div className="space-y-5 max-w-3xl">
            <div className="flex items-center justify-between gap-4">
                <div>
                    <h1 className="text-xl font-bold text-slate-900">Completed Cases</h1>
                    <p className="text-slate-400 text-sm mt-0.5">
                        {loading ? 'Loading…' : `${cases.length} case${cases.length !== 1 ? 's' : ''}`}
                    </p>
                </div>
                <button
                    onClick={fetchCases}
                    className="p-2 rounded-xl border border-slate-200 text-slate-400 hover:text-slate-700 hover:bg-slate-50 transition-colors"
                >
                    <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
                </button>
            </div>

            {!loading && cases.length === 0 && (
                <div className="bg-white rounded-2xl border border-slate-100 shadow-sm flex flex-col items-center py-20 gap-3 text-slate-300">
                    <ClipboardList size={32} />
                    <p className="text-sm">No completed cases yet</p>
                </div>
            )}

            {!loading && cases.length > 0 && (
                <div className="space-y-2">
                    {cases.map((c) => (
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
                                        <span className="text-xs bg-slate-100 text-slate-500 px-1.5 py-0.5 rounded-md">Month {c.version}</span>
                                        <span className="text-xs bg-teal-50 text-teal-700 border border-teal-100 flex items-center gap-1 px-1.5 py-0.5 rounded-md font-medium">
                                            <CheckCircle2 size={10} />
                                            {c.state.replace(/_/g, ' ')}
                                        </span>
                                    </div>
                                    <p className="text-xs text-slate-400 mt-1">
                                        Updated {new Date(c.updatedAt).toLocaleDateString('en-IN', {
                                            day: 'numeric', month: 'short', year: 'numeric',
                                        })}
                                    </p>
                                </div>
                                <ChevronRight size={15} className="text-slate-300 group-hover:text-teal-400 transition-colors shrink-0" />
                            </div>
                        </Link>
                    ))}
                </div>
            )}

            {loading && (
                <div className="space-y-2">
                    {[1, 2, 3].map((i) => (
                        <div key={i} className="bg-white rounded-2xl border border-slate-100 px-5 py-4 flex items-center gap-4">
                            <div className="w-9 h-9 rounded-full bg-slate-100 animate-pulse shrink-0" />
                            <div className="flex-1 space-y-2">
                                <div className="h-4 bg-slate-100 rounded animate-pulse w-28" />
                                <div className="h-3 bg-slate-100 rounded animate-pulse w-20" />
                            </div>
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
}
