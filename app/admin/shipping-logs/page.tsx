'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertCircle, Check, RefreshCw, Search, X } from 'lucide-react';

interface LogRow {
    id: string;
    orderId: string;
    uvOrderId: string | null;
    orderStatus: string;
    customerName: string;
    customerPhone: string;
    success: boolean;
    httpStatus: number | null;
    errorMessage: string | null;
    requestBody: Record<string, unknown> | null;
    responseBody: Record<string, unknown> | null;
    createdAt: string;
}

function StatusBadge({ success }: { success: boolean }) {
    return success ? (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-green-50 text-green-700">
            <Check size={11} strokeWidth={2.5} />
            Booked
        </span>
    ) : (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-red-50 text-red-700">
            <AlertCircle size={11} strokeWidth={2.5} />
            Failed
        </span>
    );
}

function fmt(iso: string) {
    return new Date(iso).toLocaleString('en-IN', {
        day: 'numeric', month: 'short', year: 'numeric',
        hour: '2-digit', minute: '2-digit', second: '2-digit',
    });
}

export default function ShippingLogsPage() {
    const [rows, setRows]           = useState<LogRow[]>([]);
    const [total, setTotal]         = useState(0);
    const [pages, setPages]         = useState(1);
    const [page, setPage]           = useState(1);
    const [loading, setLoading]     = useState(true);
    const [autoRefresh, setAutoRefresh] = useState(false);
    const [search, setSearch]       = useState('');
    const [statusFilter, setStatusFilter] = useState('');
    const [expandedId, setExpandedId] = useState<string | null>(null);

    const searchRef  = useRef(search);
    const statusRef  = useRef(statusFilter);
    const pageRef    = useRef(page);
    searchRef.current  = search;
    statusRef.current  = statusFilter;
    pageRef.current    = page;

    const load = useCallback(async (silent = false) => {
        if (!silent) setLoading(true);
        const qs = new URLSearchParams({
            page: String(pageRef.current),
            limit: '50',
        });
        if (searchRef.current.trim()) qs.set('q', searchRef.current.trim());
        if (statusRef.current) qs.set('status', statusRef.current);
        try {
            const res = await fetch(`/api/admin/rapidshyp-logs?${qs}`);
            if (!res.ok) return;
            const data = await res.json();
            setRows(data.rows ?? []);
            setTotal(data.total ?? 0);
            setPages(data.pages ?? 1);
        } finally {
            if (!silent) setLoading(false);
        }
    }, []);

    useEffect(() => { load(); }, [load, page, search, statusFilter]);

    useEffect(() => {
        if (!autoRefresh) return;
        const id = setInterval(() => load(true), 5000);
        return () => clearInterval(id);
    }, [autoRefresh, load]);

    const STATUS_OPTIONS = ['', 'success', 'failed'];

    return (
        <div className="space-y-4 max-w-7xl">
            <div className="flex items-center justify-between gap-4 flex-wrap">
                <div>
                    <h1 className="text-lg font-semibold text-slate-900">Shipping Logs</h1>
                    <p className="text-sm text-slate-500 mt-0.5">
                        Every RapidShyp booking attempt · {total.toLocaleString()} total
                    </p>
                </div>
                <div className="flex items-center gap-2">
                    <button
                        type="button"
                        onClick={() => { setAutoRefresh((v) => !v); }}
                        className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                            autoRefresh
                                ? 'bg-teal-50 border-teal-200 text-teal-700'
                                : 'bg-white border-slate-200 text-slate-600 hover:border-slate-300'
                        }`}
                    >
                        <RefreshCw size={12} className={autoRefresh ? 'animate-spin' : ''} />
                        {autoRefresh ? 'Live' : 'Auto-refresh'}
                    </button>
                    <button
                        type="button"
                        onClick={() => load()}
                        disabled={loading}
                        className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-white border border-slate-200 text-slate-600 hover:border-slate-300 disabled:opacity-50 transition-colors"
                    >
                        <RefreshCw size={12} className={loading ? 'animate-spin' : ''} />
                        Refresh
                    </button>
                </div>
            </div>

            {/* Filters */}
            <div className="flex gap-2 flex-wrap">
                <div className="relative">
                    <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                    <input
                        value={search}
                        onChange={(e) => { setSearch(e.target.value); setPage(1); }}
                        placeholder="Search by order ID, name, phone…"
                        className="pl-7 pr-7 py-1.5 rounded-lg border border-slate-200 text-sm focus:outline-none focus:border-teal-400 w-64"
                    />
                    {search && (
                        <button type="button" onClick={() => setSearch('')} className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600">
                            <X size={12} />
                        </button>
                    )}
                </div>
                <select
                    value={statusFilter}
                    onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}
                    className="px-3 py-1.5 rounded-lg border border-slate-200 text-sm focus:outline-none focus:border-teal-400 bg-white text-slate-700"
                >
                    {STATUS_OPTIONS.map((s) => (
                        <option key={s} value={s}>{s === 'success' ? 'Booked' : s === 'failed' ? 'Failed' : 'All statuses'}</option>
                    ))}
                </select>
            </div>

            {/* Table */}
            <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
                {loading ? (
                    <div className="py-16 flex items-center justify-center text-slate-400 text-sm">Loading…</div>
                ) : rows.length === 0 ? (
                    <div className="py-16 flex items-center justify-center text-slate-400 text-sm">No booking attempts found.</div>
                ) : (
                    <div className="overflow-x-auto">
                        <table className="w-full text-sm min-w-[800px]">
                            <thead>
                                <tr className="border-b border-slate-100 bg-slate-50">
                                    <th className="text-left px-4 py-2.5 text-xs font-semibold text-slate-500 uppercase tracking-wide">Time</th>
                                    <th className="text-left px-4 py-2.5 text-xs font-semibold text-slate-500 uppercase tracking-wide">Order</th>
                                    <th className="text-left px-4 py-2.5 text-xs font-semibold text-slate-500 uppercase tracking-wide">Customer</th>
                                    <th className="text-left px-4 py-2.5 text-xs font-semibold text-slate-500 uppercase tracking-wide">HTTP</th>
                                    <th className="text-left px-4 py-2.5 text-xs font-semibold text-slate-500 uppercase tracking-wide">Result</th>
                                    <th className="text-left px-4 py-2.5 text-xs font-semibold text-slate-500 uppercase tracking-wide">Details</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-50">
                                {rows.map((row) => {
                                    const isExpanded = expandedId === row.id;
                                    return (
                                        <tr
                                            key={row.id}
                                            className={`hover:bg-slate-50/70 transition-colors ${!row.success ? 'bg-red-50/40' : ''}`}
                                        >
                                            <td className="px-4 py-2.5 whitespace-nowrap text-xs text-slate-500 font-mono align-top">
                                                {fmt(row.createdAt)}
                                            </td>
                                            <td className="px-4 py-2.5 align-top">
                                                <span className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded text-slate-700">
                                                    {row.uvOrderId ?? row.orderId}
                                                </span>
                                            </td>
                                            <td className="px-4 py-2.5 text-xs text-slate-700 align-top">
                                                <div className="font-medium text-slate-900">{row.customerName}</div>
                                                <div className="font-mono text-slate-500">{row.customerPhone}</div>
                                            </td>
                                            <td className="px-4 py-2.5 text-xs text-slate-500 align-top">
                                                {row.httpStatus ?? '—'}
                                            </td>
                                            <td className="px-4 py-2.5 align-top">
                                                <StatusBadge success={row.success} />
                                            </td>
                                            <td className="px-4 py-2.5 max-w-md align-top">
                                                <button
                                                    type="button"
                                                    onClick={() => setExpandedId(isExpanded ? null : row.id)}
                                                    className="text-xs text-teal-700 underline decoration-dashed underline-offset-2 hover:text-teal-900 text-left"
                                                >
                                                    {isExpanded ? 'Hide' : 'View request/response'}
                                                </button>
                                                {!row.success && row.errorMessage && !isExpanded && (
                                                    <p className="mt-1 text-xs text-red-600 line-clamp-2">{row.errorMessage}</p>
                                                )}
                                                {isExpanded && (
                                                    <div className="mt-1.5 space-y-1.5">
                                                        {row.errorMessage && (
                                                            <div className="text-xs bg-red-50 border border-red-100 rounded-lg px-3 py-2 text-red-800">
                                                                {row.errorMessage}
                                                            </div>
                                                        )}
                                                        {row.requestBody && (
                                                            <div>
                                                                <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400 mb-1">Request</p>
                                                                <pre className="text-[10px] bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-slate-700 font-mono overflow-x-auto whitespace-pre-wrap break-all max-h-48 overflow-y-auto">
                                                                    {JSON.stringify(row.requestBody, null, 2)}
                                                                </pre>
                                                            </div>
                                                        )}
                                                        {row.responseBody && (
                                                            <div>
                                                                <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400 mb-1">Response</p>
                                                                <pre className="text-[10px] bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-slate-700 font-mono overflow-x-auto whitespace-pre-wrap break-all max-h-48 overflow-y-auto">
                                                                    {JSON.stringify(row.responseBody, null, 2)}
                                                                </pre>
                                                            </div>
                                                        )}
                                                    </div>
                                                )}
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                )}
            </div>

            {/* Pagination */}
            {pages > 1 && (
                <div className="flex items-center justify-between text-sm text-slate-600">
                    <span>Page {page} of {pages} · {total.toLocaleString()} attempts</span>
                    <div className="flex gap-1">
                        <button
                            type="button"
                            disabled={page <= 1}
                            onClick={() => setPage((p) => p - 1)}
                            className="px-3 py-1.5 rounded-lg border border-slate-200 hover:border-slate-300 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                        >
                            ←
                        </button>
                        <button
                            type="button"
                            disabled={page >= pages}
                            onClick={() => setPage((p) => p + 1)}
                            className="px-3 py-1.5 rounded-lg border border-slate-200 hover:border-slate-300 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                        >
                            →
                        </button>
                    </div>
                </div>
            )}
        </div>
    );
}
