'use client';

import { useEffect, useState, useCallback } from 'react';
import { ChevronLeft, ChevronRight, ChevronDown, ChevronUp, RefreshCw, ClipboardList, MessageCircle } from 'lucide-react';
import Dropdown from '@/components/admin/Dropdown';
import WhatsAppModal from '@/components/admin/WhatsAppModal';

interface IPD {
    id: string;
    userId: string;
    userName: string;
    userPhone: string;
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
}

interface Pagination { total: number; page: number; limit: number; pages: number; }

const STATE_COLORS: Record<string, string> = {
    DATA_CAPTURED: 'bg-slate-100 text-slate-600 border-slate-200',
    STACK_GENERATED: 'bg-blue-100 text-blue-700 border-blue-200',
    DOCTOR_APPROVED: 'bg-violet-100 text-violet-700 border-violet-200',
    ACTIVE_CYCLE: 'bg-teal-100 text-teal-700 border-teal-200',
    REVIEW_WINDOW: 'bg-yellow-100 text-yellow-700 border-yellow-200',
    PAUSED: 'bg-slate-100 text-slate-500 border-slate-200',
    TERMINATED: 'bg-red-100 text-red-600 border-red-200',
};

const STATE_OPTIONS = [
    { value: '', label: 'All states' },
    { value: 'DATA_CAPTURED', label: 'Data Captured' },
    { value: 'STACK_GENERATED', label: 'Stack Generated' },
    { value: 'DOCTOR_APPROVED', label: 'Doctor Approved' },
    { value: 'ACTIVE_CYCLE', label: 'Active Cycle' },
    { value: 'REVIEW_WINDOW', label: 'Review Window' },
    { value: 'PAUSED', label: 'Paused' },
    { value: 'TERMINATED', label: 'Terminated' },
];

const LAYERS = [
    { key: 'questionnaire', label: 'Questionnaire' },
    { key: 'secondaryQuestionnaire', label: 'Secondary Questionnaire' },
    { key: 'labs', label: 'Labs' },
    { key: 'bodyScores', label: 'Body Scores' },
    { key: 'clinicalEvaluation', label: 'Clinical Evaluation' },
    { key: 'nutrientPlan', label: 'Nutrient Plan' },
    { key: 'pricing', label: 'Pricing' },
] as const;

function JsonViewer({ data, label }: { data: unknown; label: string }) {
    const [open, setOpen] = useState(false);
    const hasData = data !== null && data !== undefined;

    return (
        <div className="border border-slate-100 rounded-xl overflow-hidden">
            <button
                onClick={() => setOpen((v) => !v)}
                disabled={!hasData}
                className={`w-full flex items-center justify-between px-3.5 py-2.5 text-left transition-colors ${
                    hasData ? 'hover:bg-slate-50 cursor-pointer' : 'cursor-default opacity-50'
                }`}
            >
                <span className="text-xs font-medium text-slate-700">{label}</span>
                <div className="flex items-center gap-2">
                    {hasData ? (
                        <span className="text-xs text-teal-600 font-medium">Available</span>
                    ) : (
                        <span className="text-xs text-slate-400">Empty</span>
                    )}
                    {hasData && (open ? <ChevronUp size={13} className="text-slate-400" /> : <ChevronDown size={13} className="text-slate-400" />)}
                </div>
            </button>
            {open && hasData && (
                <div className="border-t border-slate-100 bg-slate-50 px-3.5 py-3 max-h-72 overflow-auto">
                    <pre className="text-xs text-slate-700 whitespace-pre-wrap break-all font-mono leading-relaxed">
                        {JSON.stringify(data, null, 2)}
                    </pre>
                </div>
            )}
        </div>
    );
}

function IPDRow({ ipd, onWA }: { ipd: IPD; onWA: () => void }) {
    const [expanded, setExpanded] = useState(false);

    return (
        <>
            <tr className="hover:bg-slate-50/40 transition-colors cursor-pointer" onClick={() => setExpanded((v) => !v)}>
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
                    <span className={`inline-flex px-2 py-0.5 rounded-full text-xs font-medium border ${STATE_COLORS[ipd.state] || 'bg-slate-100 text-slate-600 border-slate-200'}`}>
                        {ipd.state.replace(/_/g, ' ')}
                    </span>
                </td>
                <td className="px-4 py-3.5">
                    <span className="inline-flex px-2 py-0.5 rounded-full text-xs font-medium bg-slate-100 text-slate-600 border border-slate-200 capitalize">
                        {ipd.reportType}
                    </span>
                </td>
                <td className="px-4 py-3.5 text-xs text-slate-400 whitespace-nowrap">
                    {new Date(ipd.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}
                </td>
                <td className="px-4 py-3.5 text-xs text-slate-400 whitespace-nowrap">
                    {new Date(ipd.updatedAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}
                </td>
                <td className="px-4 py-3.5" onClick={(e) => e.stopPropagation()}>
                    <div className="flex items-center gap-1.5">
                        <button
                            onClick={() => setExpanded((v) => !v)}
                            className="p-1.5 rounded-lg border border-slate-200 text-slate-400 hover:bg-slate-50 hover:text-slate-700 transition-colors"
                            title={expanded ? 'Collapse' : 'View data'}
                        >
                            {expanded ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                        </button>
                        <button
                            onClick={onWA}
                            className="p-1.5 text-slate-400 hover:text-green-600 hover:bg-green-50 rounded-lg transition-colors"
                            title="Send WhatsApp"
                        >
                            <MessageCircle size={13} />
                        </button>
                    </div>
                </td>
            </tr>
            {expanded && (
                <tr>
                    <td colSpan={7} className="px-5 py-4 bg-slate-50/60 border-b border-slate-100">
                        <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-3">Data Layers — IPD {ipd.id.slice(-8)}</p>
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                            {LAYERS.map(({ key, label }) => (
                                <JsonViewer key={key} data={(ipd as unknown as Record<string, unknown>)[key]} label={label} />
                            ))}
                        </div>
                    </td>
                </tr>
            )}
        </>
    );
}

export default function AdminIPDsPage() {
    const [ipds, setIPDs] = useState<IPD[]>([]);
    const [pagination, setPagination] = useState<Pagination | null>(null);
    const [page, setPage] = useState(1);
    const [stateFilter, setStateFilter] = useState('');
    const [search, setSearch] = useState('');
    const [searchInput, setSearchInput] = useState('');
    const [loading, setLoading] = useState(true);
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

    return (
        <div className="space-y-5 max-w-7xl">
            {waModal && (
                <WhatsAppModal userName={waModal.name} userPhone={waModal.phone} onClose={() => setWaModal(null)} />
            )}

            {/* Header */}
            <div className="flex items-center justify-between gap-4 flex-wrap">
                <div>
                    <h1 className="text-xl font-bold text-slate-900">IPDs</h1>
                    <p className="text-slate-400 text-sm mt-0.5">{pagination ? `${pagination.total} total IPDs` : ''}</p>
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                    <form onSubmit={handleSearch} className="flex gap-1.5">
                        <input
                            type="text"
                            value={searchInput}
                            onChange={(e) => setSearchInput(e.target.value)}
                            placeholder="Search user…"
                            className="px-3 py-2 text-sm bg-white border border-slate-200 rounded-xl focus:outline-none focus:border-teal-400 focus:ring-2 focus:ring-teal-400/10 w-44"
                        />
                        <button type="submit" className="px-3 py-2 text-sm font-medium bg-teal-500 hover:bg-teal-600 text-white rounded-xl transition-colors">
                            Go
                        </button>
                        {search && (
                            <button type="button" onClick={() => { setSearch(''); setSearchInput(''); setPage(1); }} className="px-3 py-2 text-sm text-slate-500 bg-white border border-slate-200 hover:bg-slate-50 rounded-xl transition-colors">
                                Clear
                            </button>
                        )}
                    </form>
                    <Dropdown
                        value={stateFilter}
                        onChange={(v) => { setStateFilter(v); setPage(1); }}
                        options={STATE_OPTIONS}
                        className="w-44"
                    />
                    <button onClick={fetchIPDs} className="p-2 rounded-xl border border-slate-200 text-slate-400 hover:text-slate-700 hover:bg-slate-50 transition-colors">
                        <RefreshCw size={14} />
                    </button>
                </div>
            </div>

            {/* Table */}
            <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
                <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                        <thead>
                            <tr className="border-b border-slate-100 bg-slate-50/60">
                                <th className="text-left px-5 py-3 text-xs font-semibold text-slate-400 uppercase tracking-wider">User</th>
                                <th className="text-left px-4 py-3 text-xs font-semibold text-slate-400 uppercase tracking-wider">Ver.</th>
                                <th className="text-left px-4 py-3 text-xs font-semibold text-slate-400 uppercase tracking-wider">State</th>
                                <th className="text-left px-4 py-3 text-xs font-semibold text-slate-400 uppercase tracking-wider">Report</th>
                                <th className="text-left px-4 py-3 text-xs font-semibold text-slate-400 uppercase tracking-wider">Created</th>
                                <th className="text-left px-4 py-3 text-xs font-semibold text-slate-400 uppercase tracking-wider">Updated</th>
                                <th className="text-left px-4 py-3 text-xs font-semibold text-slate-400 uppercase tracking-wider">Actions</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-50">
                            {loading ? (
                                Array.from({ length: 8 }).map((_, i) => (
                                    <tr key={i}>
                                        {Array.from({ length: 7 }).map((_, j) => (
                                            <td key={j} className="px-5 py-4"><div className="h-4 bg-slate-100 rounded animate-pulse" /></td>
                                        ))}
                                    </tr>
                                ))
                            ) : ipds.length === 0 ? (
                                <tr>
                                    <td colSpan={7} className="text-center py-16">
                                        <div className="flex flex-col items-center gap-2 text-slate-300">
                                            <ClipboardList size={28} />
                                            <p className="text-sm">No IPDs found.</p>
                                        </div>
                                    </td>
                                </tr>
                            ) : (
                                ipds.map((ipd) => (
                                    <IPDRow
                                        key={ipd.id}
                                        ipd={ipd}
                                        onWA={() => setWaModal({ name: ipd.userName, phone: ipd.userPhone })}
                                    />
                                ))
                            )}
                        </tbody>
                    </table>
                </div>

                {pagination && pagination.pages > 1 && (
                    <div className="px-5 py-3.5 border-t border-slate-100 flex items-center justify-between">
                        <p className="text-xs text-slate-400">
                            {(pagination.page - 1) * pagination.limit + 1}–{Math.min(pagination.page * pagination.limit, pagination.total)} of {pagination.total}
                        </p>
                        <div className="flex items-center gap-1.5">
                            <button onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={page === 1} className="p-1.5 rounded-lg border border-slate-200 text-slate-400 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed">
                                <ChevronLeft size={14} />
                            </button>
                            <span className="text-xs text-slate-500 font-medium px-1">{page} / {pagination.pages}</span>
                            <button onClick={() => setPage((p) => Math.min(pagination.pages, p + 1))} disabled={page === pagination.pages} className="p-1.5 rounded-lg border border-slate-200 text-slate-400 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed">
                                <ChevronRight size={14} />
                            </button>
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
}
