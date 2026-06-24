'use client';

import { useEffect, useState } from 'react';
import {
    Users,
    ShoppingBag,
    AlertCircle,
    Clock,
    CheckCircle2,
    UserPlus,
    IndianRupee,
    ClipboardList,
    FileDown,
} from 'lucide-react';

interface Stats {
    users: { total: number; recentWeek: number };
    orders: { total: number; pending: number; completed: number; revenue: number };
    bloodTests: { pending: number; scheduled: number; completed: number };
    ipds: { total: number; active: number };
    waitlist: { total: number };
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
    sub?: string;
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
            {sub && <p className="text-xs text-slate-400">{sub}</p>}
        </div>
    );
}

function SectionCard({ title, children }: { title: string; children: React.ReactNode }) {
    return (
        <div className="bg-white rounded-2xl p-6 border border-slate-100 shadow-sm">
            <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-4">{title}</h3>
            {children}
        </div>
    );
}

function StatusRow({ label, value, color }: { label: string; value: number; color: string }) {
    return (
        <div className="flex items-center justify-between py-2.5 border-b border-slate-50 last:border-0">
            <div className="flex items-center gap-2">
                <span className={`w-2 h-2 rounded-full ${color}`} />
                <span className="text-sm text-slate-600">{label}</span>
            </div>
            <span className="text-sm font-semibold text-slate-800">{value}</span>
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

    const revenueFormatted = new Intl.NumberFormat('en-IN', {
        style: 'currency',
        currency: 'INR',
        maximumFractionDigits: 0,
    }).format(stats.orders.revenue);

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

            {/* Primary metrics */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <StatCard
                    label="Total Users"
                    value={stats.users.total}
                    sub={`+${stats.users.recentWeek} this week`}
                    icon={Users}
                    color="bg-blue-50"
                    accent="text-blue-500"
                />
                <StatCard
                    label="Total Revenue"
                    value={revenueFormatted}
                    sub={`${stats.orders.completed} paid orders`}
                    icon={IndianRupee}
                    color="bg-teal-50"
                    accent="text-teal-500"
                />
                <StatCard
                    label="Total Orders"
                    value={stats.orders.total}
                    sub={`${stats.orders.pending} pending`}
                    icon={ShoppingBag}
                    color="bg-orange-50"
                    accent="text-orange-500"
                />
                <StatCard
                    label="Waitlist"
                    value={stats.waitlist.total}
                    sub="Signed up users"
                    icon={UserPlus}
                    color="bg-purple-50"
                    accent="text-purple-500"
                />
            </div>

            {/* Secondary metrics */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <StatCard
                    label="Active IPDs"
                    value={stats.ipds.active}
                    sub={`${stats.ipds.total} total generated`}
                    icon={ClipboardList}
                    color="bg-indigo-50"
                    accent="text-indigo-500"
                />
                <StatCard
                    label="Pending Blood Tests"
                    value={stats.bloodTests.pending}
                    sub="Awaiting action"
                    icon={AlertCircle}
                    color="bg-red-50"
                    accent="text-red-500"
                />
                <StatCard
                    label="Scheduled Tests"
                    value={stats.bloodTests.scheduled}
                    sub="Pickup confirmed"
                    icon={Clock}
                    color="bg-yellow-50"
                    accent="text-yellow-500"
                />
                <StatCard
                    label="Completed Tests"
                    value={stats.bloodTests.completed}
                    sub="Analyzed"
                    icon={CheckCircle2}
                    color="bg-green-50"
                    accent="text-green-500"
                />
            </div>

            {/* Breakdown cards */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <SectionCard title="Orders Pipeline">
                    <StatusRow label="Pending payment" value={stats.orders.pending} color="bg-yellow-400" />
                    <StatusRow label="Completed" value={stats.orders.completed} color="bg-green-400" />
                    <StatusRow label="Total orders" value={stats.orders.total} color="bg-blue-400" />
                </SectionCard>

                <SectionCard title="Blood Test Pipeline">
                    <StatusRow label="Pending" value={stats.bloodTests.pending} color="bg-orange-400" />
                    <StatusRow label="Scheduled" value={stats.bloodTests.scheduled} color="bg-blue-400" />
                    <StatusRow label="Completed" value={stats.bloodTests.completed} color="bg-green-400" />
                </SectionCard>

                <SectionCard title="IPD Pipeline">
                    <StatusRow label="Active cycles" value={stats.ipds.active} color="bg-teal-400" />
                    <StatusRow label="Total generated" value={stats.ipds.total} color="bg-indigo-400" />
                    <StatusRow label="New users (7d)" value={stats.users.recentWeek} color="bg-purple-400" />
                </SectionCard>
            </div>
        </div>
    );
}
