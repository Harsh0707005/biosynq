'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertCircle, Check, CheckCheck, RefreshCw, Search, X } from 'lucide-react';

interface LogRow {
    id: string;
    messageType: string;
    templateName: string | null;
    status: string;
    errorText: string | null;
    createdAt: string;
    phone: string;
    userName: string | null;
    userId: string | null;
}

const STATUS_STYLES: Record<string, { bg: string; text: string; label: string }> = {
    SENT:      { bg: 'bg-slate-100',  text: 'text-slate-600', label: 'Sent' },
    DELIVERED: { bg: 'bg-blue-50',    text: 'text-blue-700',  label: 'Delivered' },
    READ:      { bg: 'bg-green-50',   text: 'text-green-700', label: 'Read' },
    FAILED:    { bg: 'bg-red-50',     text: 'text-red-700',   label: 'Failed' },
};

function StatusBadge({ status }: { status: string }) {
    const s = STATUS_STYLES[status.toUpperCase()] ?? { bg: 'bg-slate-100', text: 'text-slate-600', label: status };
    return (
        <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold ${s.bg} ${s.text}`}>
            {status === 'FAILED'    ? <AlertCircle size={11} strokeWidth={2.5} /> :
             status === 'READ'      ? <CheckCheck  size={11} strokeWidth={2.5} /> :
             status === 'DELIVERED' ? <CheckCheck  size={11} strokeWidth={2.5} /> :
                                      <Check       size={11} strokeWidth={2.5} />}
            {s.label}
        </span>
    );
}

function parseMetaError(raw: string | null): string {
    if (!raw?.trim()) return '';
    try {
        const parsed = JSON.parse(raw) as { errors?: Array<{ code?: number; title?: string; message?: string }> };
        const parts = (parsed.errors ?? []).map((e) => {
            const code = e.code != null ? `#${e.code}` : '';
            const text = e.title || e.message || '';
            return [code, text].filter(Boolean).join(' ');
        });
        if (parts.length) return parts.join('; ');
    } catch { /* fall through */ }
    return raw.length > 300 ? `${raw.slice(0, 300)}…` : raw;
}

function fmt(iso: string) {
    return new Date(iso).toLocaleString('en-IN', {
        day: 'numeric', month: 'short', year: 'numeric',
        hour: '2-digit', minute: '2-digit', second: '2-digit',
    });
}

export default function WhatsAppOutboundLogsPage() {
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
        if (searchRef.current.trim()) qs.set('templateName', searchRef.current.trim());
        if (statusRef.current) qs.set('status', statusRef.current);
        try {
            const res = await fetch(`/api/admin/whatsapp/outbound-logs?${qs}`);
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

    const STATUS_OPTIONS = ['', 'SENT', 'DELIVERED', 'READ', 'FAILED'];

    return (
        <div className="space-y-4 max-w-7xl">
            <div className="flex items-center justify-between gap-4 flex-wrap">
                <div>
                    <h1 className="text-lg font-semibold text-slate-900">Outbound Logs</h1>
                    <p className="text-sm text-slate-500 mt-0.5">
                        All system-sent WhatsApp messages · {total.toLocaleString()} total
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
                        placeholder="Filter by template name…"
                        className="pl-7 pr-7 py-1.5 rounded-lg border border-slate-200 text-sm focus:outline-none focus:border-teal-400 w-56"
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
                        <option key={s} value={s}>{s || 'All statuses'}</option>
                    ))}
                </select>
            </div>

            {/* Table */}
            <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
                {loading ? (
                    <div className="py-16 flex items-center justify-center text-slate-400 text-sm">Loading…</div>
                ) : rows.length === 0 ? (
                    <div className="py-16 flex items-center justify-center text-slate-400 text-sm">No messages found.</div>
                ) : (
                    <div className="overflow-x-auto">
                        <table className="w-full text-sm min-w-[700px]">
                            <thead>
                                <tr className="border-b border-slate-100 bg-slate-50">
                                    <th className="text-left px-4 py-2.5 text-xs font-semibold text-slate-500 uppercase tracking-wide">Time</th>
                                    <th className="text-left px-4 py-2.5 text-xs font-semibold text-slate-500 uppercase tracking-wide">Template</th>
                                    <th className="text-left px-4 py-2.5 text-xs font-semibold text-slate-500 uppercase tracking-wide">Recipient</th>
                                    <th className="text-left px-4 py-2.5 text-xs font-semibold text-slate-500 uppercase tracking-wide">Type</th>
                                    <th className="text-left px-4 py-2.5 text-xs font-semibold text-slate-500 uppercase tracking-wide">Status</th>
                                    <th className="text-left px-4 py-2.5 text-xs font-semibold text-slate-500 uppercase tracking-wide">Error</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-50">
                                {rows.map((row) => {
                                    const errorMsg = parseMetaError(row.errorText);
                                    const isExpanded = expandedId === row.id;
                                    return (
                                        <tr
                                            key={row.id}
                                            className={`hover:bg-slate-50/70 transition-colors ${row.status === 'FAILED' ? 'bg-red-50/40' : ''}`}
                                        >
                                            <td className="px-4 py-2.5 whitespace-nowrap text-xs text-slate-500 font-mono">
                                                {fmt(row.createdAt)}
                                            </td>
                                            <td className="px-4 py-2.5">
                                                {row.templateName ? (
                                                    <span className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded text-slate-700">
                                                        {row.templateName}
                                                    </span>
                                                ) : (
                                                    <span className="text-xs text-slate-400 italic">—</span>
                                                )}
                                            </td>
                                            <td className="px-4 py-2.5 text-xs text-slate-700">
                                                {row.userName && (
                                                    <div className="font-medium text-slate-900">{row.userName}</div>
                                                )}
                                                <div className="font-mono text-slate-500">{row.phone}</div>
                                            </td>
                                            <td className="px-4 py-2.5">
                                                <span className="text-xs text-slate-500">{row.messageType}</span>
                                            </td>
                                            <td className="px-4 py-2.5">
                                                <StatusBadge status={row.status} />
                                            </td>
                                            <td className="px-4 py-2.5 max-w-xs">
                                                {errorMsg ? (
                                                    <div>
                                                        <button
                                                            type="button"
                                                            onClick={() => setExpandedId(isExpanded ? null : row.id)}
                                                            className="text-xs text-red-600 underline decoration-dashed underline-offset-2 hover:text-red-800 text-left"
                                                        >
                                                            {isExpanded ? 'Hide' : 'View error'}
                                                        </button>
                                                        {isExpanded && (
                                                            <div className="mt-1.5 text-xs bg-red-50 border border-red-100 rounded-lg px-3 py-2 text-red-800 font-mono break-all whitespace-pre-wrap">
                                                                {errorMsg}
                                                            </div>
                                                        )}
                                                    </div>
                                                ) : (
                                                    <span className="text-xs text-slate-300">—</span>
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
                    <span>Page {page} of {pages} · {total.toLocaleString()} messages</span>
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
