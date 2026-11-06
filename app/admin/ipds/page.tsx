'use client';

import { useEffect, useState, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import {
    ChevronLeft, ChevronRight, RefreshCw, ClipboardList,
    MessageCircle, Loader2, Pill, FileDown, IndianRupee,
} from 'lucide-react';
import Dropdown from '@/components/admin/Dropdown';
import WhatsAppModal from '@/components/admin/WhatsAppModal';
import {
    JOURNEY_STATUS_OPTIONS,
    journeyStatusColor,
    journeyStatusLabel,
} from '@/lib/journey/userJourneyStatus';

// ─── Types ────────────────────────────────────────────────────────────────────

interface GenerationJob {
    jobId?: string;
    status: string;
    triggeredBy: string;
    startedAt: string;
    completedAt?: string;
    error?: string | null;
}

interface IPDRow {
    id: string;
    userId: string;
    userName: string;
    userPhone: string;
    cycleNumber?: number;
    state: string;
    journeyStatus?: string;
    journeyStatusLabel?: string;
    reportType: string;
    isOpened?: boolean;
    createdAt: string;
    adminApproved?: boolean;
    hasPaidOrder?: boolean;
    hasBloodWork?: boolean;
    bloodReportSource?: 'uploaded' | 'scheduled' | null;
    foundersDiscount?: boolean;
    clinicalEvaluation: unknown;
    labs: unknown;
    bodyScores: unknown;
    pricing: unknown;
    generationJob?: GenerationJob | null;
}

interface Pagination { total: number; page: number; limit: number; pages: number; }

type IpdListTab = 'all' | 'admin_approval' | 'available_to_release' | 'released';
type BloodWorkFilter = 'all' | 'present' | 'absent';
type CycleFilter = 'all' | 'first' | 'repeat';

const IPD_LIST_TABS: { key: IpdListTab; label: string }[] = [
    { key: 'all', label: 'All' },
    { key: 'admin_approval', label: 'Admin Approval required' },
    { key: 'available_to_release', label: 'Available to release to user' },
    { key: 'released', label: 'Released to user' },
];

const BLOOD_WORK_FILTERS: { key: BloodWorkFilter; label: string }[] = [
    { key: 'present', label: 'BW Present' },
    { key: 'absent', label: 'BW Absent' },
];

/**
 * Which cycle someone is on, independent of the journey tabs above, so the two combine:
 * "Admin Approval required" + "Month 2+" is the recalibration queue on its own.
 */
const CYCLE_FILTERS: { key: Exclude<CycleFilter, 'all'>; label: string; title: string }[] = [
    { key: 'first', label: 'Month 1', title: 'First-cycle plans only' },
    { key: 'repeat', label: 'Month 2+', title: 'Recalibration plans — anyone past their first cycle' },
];

// ─── Helpers ──────────────────────────────────────────────────────────────────

function asObj(v: unknown): Record<string, unknown> | null {
    if (v && typeof v === 'object' && !Array.isArray(v)) return v as Record<string, unknown>;
    return null;
}
function asArr(v: unknown): unknown[] {
    return Array.isArray(v) ? v : [];
}
function fmtDate(d: string) {
    return new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

export default function AdminIPDsPage() {
    const router = useRouter();
    const [ipds, setIPDs] = useState<IPDRow[]>([]);
    const [pagination, setPagination] = useState<Pagination | null>(null);
    const [page, setPage] = useState(1);
    const [tab, setTab] = useState<IpdListTab>('all');
    const [bloodWork, setBloodWork] = useState<BloodWorkFilter>('all');
    const [cycle, setCycle] = useState<CycleFilter>('all');
    const [stateFilter, setStateFilter] = useState('');
    const [search, setSearch] = useState('');
    const [searchInput, setSearchInput] = useState('');
    const [loading, setLoading] = useState(true);
    const [waModal, setWaModal] = useState<{ name: string; phone: string } | null>(null);
    const [exporting, setExporting] = useState(false);
    const [releasing, setReleasing] = useState<string | null>(null);
    const [releaseConfirm, setReleaseConfirm] = useState<{ ipdId: string; foundersDiscount: boolean } | null>(null);
    const [markingPaid, setMarkingPaid] = useState<string | null>(null);
    const [paidConfirm, setPaidConfirm] = useState<{ ipdId: string; userName: string; amount: string } | null>(null);
    const [stoppingGeneration, setStoppingGeneration] = useState<string | null>(null);

    const fetchIPDs = useCallback(async () => {
        setLoading(true);
        const params = new URLSearchParams({ page: String(page), limit: '20' });
        if (tab !== 'all') params.set('tab', tab);
        if (bloodWork !== 'all') params.set('bloodWork', bloodWork);
        if (cycle !== 'all') params.set('cycle', cycle);
        if (stateFilter) params.set('state', stateFilter);
        if (search) params.set('search', search);
        const res = await fetch(`/api/admin/ipds?${params}`);
        const data = await res.json();
        setIPDs(data.ipds || []);
        setPagination(data.pagination || null);
        setLoading(false);
    }, [page, tab, bloodWork, cycle, stateFilter, search]);

    useEffect(() => { fetchIPDs(); }, [fetchIPDs]);

    async function handleExport() {
        if (exporting) return;
        setExporting(true);
        try {
            const params = new URLSearchParams({ page: '1', limit: '10000' });
            if (tab !== 'all') params.set('tab', tab);
            if (bloodWork !== 'all') params.set('bloodWork', bloodWork);
            if (cycle !== 'all') params.set('cycle', cycle);
            if (stateFilter) params.set('state', stateFilter);
            if (search) params.set('search', search);
            const res = await fetch(`/api/admin/ipds?${params}`);
            const data = await res.json();
            const { exportIPDsExcel } = await import('../adminExportExcel');
            await exportIPDsExcel(data.ipds || []);
        } finally {
            setExporting(false);
        }
    }

    function handleSearch(e: React.FormEvent) {
        e.preventDefault();
        setPage(1);
        setSearch(searchInput);
    }

    async function handleReleaseToUser(ipdId: string, foundersDiscount: boolean) {
        if (releasing) return;
        setReleaseConfirm(null);
        setReleasing(ipdId);
        try {
            const res = await fetch(`/api/admin/ipd/${ipdId}/approve`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ action: 'release_to_user', foundersDiscount }),
            });
            if (res.ok) await fetchIPDs();
            else {
                const data = await res.json().catch(() => ({}));
                alert(data.error || 'Failed to release IPD to user');
            }
        } finally {
            setReleasing(null);
        }
    }

    async function handleMarkPaid(ipdId: string, amount: string) {
        if (markingPaid) return;
        setPaidConfirm(null);
        setMarkingPaid(ipdId);
        try {
            const trimmed = amount.trim();
            const res = await fetch(`/api/admin/ipd/${ipdId}/mark-paid`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(trimmed ? { amount: Number(trimmed) } : {}),
            });
            const data = await res.json().catch(() => ({}));
            if (res.ok) await fetchIPDs();
            else alert(data.error || 'Failed to mark as paid');
        } finally {
            setMarkingPaid(null);
        }
    }

    async function handleStopGenerating(ipdId: string) {
        if (stoppingGeneration) return;
        setStoppingGeneration(ipdId);
        try {
            const res = await fetch(`/api/admin/ipd/${ipdId}/regenerate`, { method: 'DELETE' });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) {
                alert(data.error || 'Failed to stop generation');
                return;
            }
            await fetchIPDs();
        } finally {
            setStoppingGeneration(null);
        }
    }

    return (
        <div className="space-y-5 max-w-7xl">
            {waModal && <WhatsAppModal userName={waModal.name} userPhone={waModal.phone} onClose={() => setWaModal(null)} />}

            {/* Founders discount confirmation modal */}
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
                                onClick={() => setReleaseConfirm(null)}
                                className="flex-1 py-2 text-sm font-medium text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-xl transition-colors"
                            >
                                Cancel
                            </button>
                            <button
                                onClick={() => handleReleaseToUser(releaseConfirm.ipdId, releaseConfirm.foundersDiscount)}
                                className="flex-1 py-2 text-sm font-semibold text-white bg-teal-600 hover:bg-teal-700 rounded-xl transition-colors"
                            >
                                Confirm Release
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Mark as paid confirmation modal */}
            {paidConfirm && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
                    <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-sm mx-4 p-6 space-y-5">
                        <div>
                            <h2 className="text-base font-semibold text-slate-900">Mark as paid</h2>
                            <p className="text-sm text-slate-500 mt-1">
                                Records an offline payment for <span className="font-medium text-slate-700">{paidConfirm.userName}</span> and creates a kit order in the Ops panel. No payment is collected from the user.
                            </p>
                        </div>
                        <div className="space-y-1.5">
                            <label className="text-xs font-medium text-slate-600">Amount (₹)</label>
                            <input
                                type="number"
                                min={0}
                                value={paidConfirm.amount}
                                onChange={e => setPaidConfirm(c => c ? { ...c, amount: e.target.value } : c)}
                                placeholder="Leave blank to use the kit price"
                                className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-xl focus:outline-none focus:border-emerald-400 focus:ring-2 focus:ring-emerald-400/10"
                            />
                            <p className="text-xs text-slate-400">Blank uses the user&apos;s personalised kit price. Founders Benefit (₹1,000 off) is applied automatically when it was granted at release.</p>
                        </div>
                        <div className="flex gap-2 pt-1">
                            <button
                                onClick={() => setPaidConfirm(null)}
                                className="flex-1 py-2 text-sm font-medium text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-xl transition-colors"
                            >
                                Cancel
                            </button>
                            <button
                                onClick={() => handleMarkPaid(paidConfirm.ipdId, paidConfirm.amount)}
                                className="flex-1 py-2 text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl transition-colors"
                            >
                                Confirm Paid
                            </button>
                        </div>
                    </div>
                </div>
            )}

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
                    <Dropdown value={stateFilter} onChange={v => { setStateFilter(v); setPage(1); }} options={JOURNEY_STATUS_OPTIONS} className="w-52" />
                    <button onClick={fetchIPDs} className="p-2 rounded-xl border border-slate-200 text-slate-400 hover:text-slate-700 hover:bg-slate-50 transition-colors">
                        <RefreshCw size={14} />
                    </button>
                    <button
                        onClick={handleExport}
                        disabled={exporting}
                        className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 text-sm font-medium text-slate-600 bg-white hover:bg-slate-50 hover:border-slate-300 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                        <FileDown size={14} className={exporting ? 'animate-bounce' : ''} />
                        {exporting ? 'Generating…' : 'Export Excel'}
                    </button>
                </div>
            </div>

            <div className="flex items-center gap-1.5 flex-wrap">
                {IPD_LIST_TABS.map(({ key, label }) => (
                    <button
                        key={key}
                        type="button"
                        onClick={() => { setTab(key); setPage(1); }}
                        className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors ${
                            tab === key
                                ? 'bg-teal-500 text-white'
                                : 'text-slate-500 hover:bg-slate-50 border border-slate-200 bg-white'
                        }`}
                    >
                        {label}
                    </button>
                ))}
                <span className="w-px h-5 bg-slate-200 mx-1 hidden sm:block" aria-hidden />
                {BLOOD_WORK_FILTERS.map(({ key, label }) => (
                    <button
                        key={key}
                        type="button"
                        onClick={() => {
                            setBloodWork((prev) => (prev === key ? 'all' : key));
                            setPage(1);
                        }}
                        className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors ${
                            bloodWork === key
                                ? 'bg-slate-800 text-white'
                                : 'text-slate-500 hover:bg-slate-50 border border-slate-200 bg-white'
                        }`}
                    >
                        {label}
                    </button>
                ))}
                <span className="w-px h-5 bg-slate-200 mx-1 hidden sm:block" aria-hidden />
                {CYCLE_FILTERS.map(({ key, label, title }) => (
                    <button
                        key={key}
                        type="button"
                        title={title}
                        onClick={() => {
                            setCycle((prev) => (prev === key ? 'all' : key));
                            setPage(1);
                        }}
                        className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors ${
                            cycle === key
                                ? 'bg-violet-600 text-white'
                                : 'text-slate-500 hover:bg-slate-50 border border-slate-200 bg-white'
                        }`}
                    >
                        {label}
                    </button>
                ))}
            </div>

            <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
                <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                        <thead>
                            <tr className="border-b border-slate-100 bg-slate-50/60">
                                {['User', 'Status', 'Doctor access', 'Blood work', 'Data Present', 'Created', 'Actions'].map(h => (
                                    <th key={h} className="text-left px-5 py-3 text-xs font-semibold text-slate-400 uppercase tracking-wider">{h}</th>
                                ))}
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-50">
                            {loading ? (
                                Array.from({ length: 8 }).map((_, i) => (
                                    <tr key={i}>{Array.from({ length: 8 }).map((_, j) => (
                                        <td key={j} className="px-5 py-4"><div className="h-4 bg-slate-100 rounded animate-pulse" /></td>
                                    ))}</tr>
                                ))
                            ) : ipds.length === 0 ? (
                                <tr><td colSpan={8} className="text-center py-16">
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
                                const releasedToUser = ['ADMIN_APPROVED', 'ACTIVE_CYCLE', 'REVIEW_WINDOW'].includes(ipd.state);
                                const canMarkPaid = releasedToUser && !ipd.hasPaidOrder;
                                const doctorReleased =
                                    ipd.state === 'DOCTOR_APPROVED' ||
                                    ipd.adminApproved === true ||
                                    ce?.adminApproved === true;

                                return (
                                    <tr key={ipd.id} className={`hover:bg-slate-50/40 transition-colors ${ipd.isOpened === false ? 'bg-orange-50/40' : ''}`}>
                                        <td className="px-5 py-3.5">
                                            <div className="flex items-center gap-2.5">
                                                {ipd.isOpened === false && (
                                                    <span className="w-1.5 h-1.5 rounded-full bg-orange-500 shrink-0" title="Unread" />
                                                )}
                                                <div className="w-7 h-7 rounded-full bg-linear-to-br from-teal-400 to-blue-500 flex items-center justify-center text-white text-xs font-bold shrink-0">
                                                    {ipd.userName.charAt(0).toUpperCase()}
                                                </div>
                                                <div>
                                                    <p className="font-medium text-slate-800 text-sm">
                                                        {ipd.userName}
                                                        {(ipd.cycleNumber ?? 1) > 1 && (
                                                            <span className="ml-2 align-middle text-[10px] bg-violet-50 text-violet-700 border border-violet-200 px-1.5 py-0.5 rounded-md font-semibold">
                                                                Month {ipd.cycleNumber}
                                                            </span>
                                                        )}
                                                    </p>
                                                    <p className="text-slate-400 text-xs">{ipd.userPhone}</p>
                                                </div>
                                            </div>
                                        </td>
                                        <td className="px-4 py-3.5">
                                            <div className="flex items-center gap-1.5 flex-wrap">
                                                <span className={`inline-flex px-2 py-0.5 rounded-full text-xs font-medium border ${journeyStatusColor(ipd.journeyStatus || '')}`}>
                                                    {ipd.journeyStatusLabel || journeyStatusLabel(ipd.journeyStatus || '') || ipd.state.replace(/_/g, ' ')}
                                                </span>
                                                {rowGenerating && (
                                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium border bg-amber-50 text-amber-700 border-amber-200">
                                                        <Loader2 size={9} className="animate-spin" />Generating
                                                    </span>
                                                )}
                                            </div>
                                        </td>
                                        <td className="px-4 py-3.5">
                                            <span
                                                className={`inline-flex px-2 py-0.5 rounded-full text-xs font-medium border ${
                                                    doctorReleased
                                                        ? 'bg-teal-50 text-teal-700 border-teal-200'
                                                        : 'bg-amber-50 text-amber-700 border-amber-200'
                                                }`}
                                            >
                                                {doctorReleased ? 'Released' : 'Pending approval'}
                                            </span>
                                        </td>
                                        <td className="px-4 py-3.5">
                                            <span
                                                className={`inline-flex px-2 py-0.5 rounded-full text-xs font-medium border w-fit ${
                                                    ipd.hasBloodWork
                                                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                                        : 'bg-slate-50 text-slate-500 border-slate-200'
                                                }`}
                                            >
                                                {ipd.hasBloodWork ? 'BW Present' : 'BW Absent'}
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
                                            <div className="flex items-center gap-1.5 flex-wrap">
                                                <button
                                                    onClick={() => router.push(`/admin/ipds/${ipd.id}`)}
                                                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-600 hover:bg-teal-50 hover:border-teal-200 hover:text-teal-700 transition-colors"
                                                >
                                                    View Report
                                                </button>
                                                {rowGenerating && (
                                                    <button
                                                        onClick={() => handleStopGenerating(ipd.id)}
                                                        disabled={stoppingGeneration === ipd.id}
                                                        className="flex items-center gap-1 px-3 py-1.5 rounded-lg border border-red-200 text-xs font-medium text-red-700 bg-red-50 hover:bg-red-100 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                                                    >
                                                        {stoppingGeneration === ipd.id
                                                            ? <><Loader2 size={10} className="animate-spin" />Stopping…</>
                                                            : 'Stop generating'}
                                                    </button>
                                                )}
                                                {ipd.state === 'DOCTOR_APPROVED' && (
                                                    <button
                                                        onClick={() => setReleaseConfirm({ ipdId: ipd.id, foundersDiscount: false })}
                                                        disabled={releasing === ipd.id}
                                                        className="flex items-center gap-1 px-3 py-1.5 rounded-lg border border-teal-300 text-xs font-medium text-teal-700 bg-teal-50 hover:bg-teal-100 hover:border-teal-400 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                                                    >
                                                        {releasing === ipd.id ? (
                                                            <><Loader2 size={10} className="animate-spin" />Releasing…</>
                                                        ) : (
                                                            'Release to User'
                                                        )}
                                                    </button>
                                                )}
                                                {canMarkPaid && (
                                                    <button
                                                        onClick={() => setPaidConfirm({ ipdId: ipd.id, userName: ipd.userName, amount: '' })}
                                                        disabled={markingPaid === ipd.id}
                                                        className="flex items-center gap-1 px-3 py-1.5 rounded-lg border border-emerald-300 text-xs font-medium text-emerald-700 bg-emerald-50 hover:bg-emerald-100 hover:border-emerald-400 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                                                    >
                                                        {markingPaid === ipd.id ? (
                                                            <><Loader2 size={10} className="animate-spin" />Marking…</>
                                                        ) : (
                                                            <><IndianRupee size={10} />Mark as Paid</>
                                                        )}
                                                    </button>
                                                )}
                                                {releasedToUser && ipd.hasPaidOrder && (
                                                    <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-medium border bg-emerald-50 text-emerald-700 border-emerald-200">
                                                        Paid
                                                    </span>
                                                )}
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
