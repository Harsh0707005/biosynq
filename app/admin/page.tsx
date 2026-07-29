'use client';

import { useEffect, useState } from 'react';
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
} from 'lucide-react';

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

function StatCard({
    label,
    value,
    sub,
    icon: Icon,
    color,
    accent,
}: {
    label: string;
    value: string | number;
    sub?: React.ReactNode;
    icon: React.ElementType;
    color: string;
    accent: string;
}) {
    return (
        <div className="bg-white rounded-2xl p-6 border border-slate-100 shadow-sm hover:shadow-md transition-shadow">
            <div className="mb-4">
                <div className={`p-2.5 rounded-xl inline-flex ${color}`}>
                    <Icon size={18} className={accent} />
                </div>
            </div>
            <p className="text-3xl font-bold text-slate-900 mb-1">{value}</p>
            <p className="text-sm font-medium text-slate-700 mb-1">{label}</p>
            {sub && <div className="text-xs text-slate-400">{sub}</div>}
        </div>
    );
}

function RecentCounts({ metric }: { metric: Metric }) {
    return (
        <div className="flex flex-wrap gap-x-3 gap-y-1">
            <span><span className="font-semibold text-slate-600">+{metric.recentDay}</span> last day</span>
            <span><span className="font-semibold text-slate-600">+{metric.recentWeek}</span> last 7 days</span>
        </div>
    );
}

export default function AdminOverviewPage() {
    const [stats, setStats] = useState<Stats | null>(null);
    const [loading, setLoading] = useState(true);
    const [exporting, setExporting] = useState(false);

    useEffect(() => {
        fetch('/api/admin/stats')
            .then((r) => r.json())
            .then(setStats)
            .finally(() => setLoading(false));
    }, []);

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
            <div className="flex items-start justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-bold text-slate-900">Overview</h1>
                    <p className="text-slate-500 text-sm mt-1">Platform health at a glance</p>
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
                    sub={<RecentCounts metric={{ total: stats.users.total, recentDay: stats.users.recentDay, recentWeek: stats.users.recentWeek }} />}
                    icon={Users}
                    color="bg-blue-50"
                    accent="text-blue-500"
                />
            </div>

            <section className="space-y-4">
                <div>
                    <h2 className="text-lg font-semibold text-slate-900">User Last Steps</h2>
                    <p className="text-sm text-slate-500 mt-0.5">Each user is counted at their latest journey step.</p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                    {[
                        { label: 'Leads', metric: stats.lastSteps.leads, icon: UserPlus, color: 'bg-slate-100', accent: 'text-slate-500' },
                        { label: "Q'aire Filled", metric: stats.lastSteps.questionnaireFilled, icon: ClipboardList, color: 'bg-sky-50', accent: 'text-sky-500' },
                        { label: 'BW Scheduled', metric: stats.lastSteps.bloodWorkScheduled, icon: Clock, color: 'bg-blue-50', accent: 'text-blue-500' },
                        { label: 'IPD / Doctor Approval', metric: stats.lastSteps.ipdDoctorApproval, icon: Stethoscope, color: 'bg-violet-50', accent: 'text-violet-500' },
                        { label: 'Admin Approval', metric: stats.lastSteps.adminApproval, icon: ShieldCheck, color: 'bg-amber-50', accent: 'text-amber-500' },
                        { label: 'Released to User', metric: stats.lastSteps.releasedToUser, icon: Send, color: 'bg-teal-50', accent: 'text-teal-500' },
                        { label: 'Paid Users', metric: stats.lastSteps.paidUsers, icon: CreditCard, color: 'bg-cyan-50', accent: 'text-cyan-500' },
                        { label: 'Month 1 Users', metric: stats.lastSteps.month1Users, icon: CalendarDays, color: 'bg-emerald-50', accent: 'text-emerald-500' },
                        { label: 'Month 2 Users', metric: stats.lastSteps.month2Users, icon: CheckCircle2, color: 'bg-green-100', accent: 'text-green-600' },
                    ].map((item) => (
                        <StatCard
                            key={item.label}
                            label={item.label}
                            value={item.metric.total}
                            sub={<RecentCounts metric={item.metric} />}
                            icon={item.icon}
                            color={item.color}
                            accent={item.accent}
                        />
                    ))}
                </div>
            </section>
        </div>
    );
}
