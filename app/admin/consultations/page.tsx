'use client';

import { useCallback, useEffect, useState } from 'react';
import { RefreshCw, PhoneCall, FileDown } from 'lucide-react';
import Dropdown from '@/components/admin/Dropdown';
import { markAdminItemOpened, requestAdminBadgesRefresh } from '@/lib/admin/markOpenedClient';

const CONSULTATION_STATUS_OPTIONS = [
    { value: 'pending', label: 'Pending' },
    { value: 'done', label: 'Done' },
];

type Row = {
    id: string;
    status: string;
    preferredDate: string | null;
    scheduledDate: string | null;
    notes: string | null;
    isOpened?: boolean;
    createdAt: string;
    updatedAt: string;
    user: {
        id: string;
        name: string;
        phoneNumber: string;
        whatsappNumber: string | null;
    } | null;
};

function fmt(dt: string | null) {
    if (!dt) return '—';
    return new Date(dt).toLocaleString('en-IN', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
    });
}

function adminSelectValue(raw: string): 'pending' | 'done' {
    if (raw === 'done' || raw === 'completed') return 'done';
    return 'pending';
}

export default function AdminConsultationsPage() {
    const [rows, setRows] = useState<Row[]>([]);
    const [loading, setLoading] = useState(true);
    const [savingId, setSavingId] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [exporting, setExporting] = useState(false);

    const load = useCallback(async () => {
        setError(null);
        const res = await fetch('/api/admin/consultations');
        if (!res.ok) {
            setError('Could not load consultations');
            setRows([]);
            return;
        }
        const data = await res.json();
        setRows(data.consultations ?? []);
    }, []);

    useEffect(() => {
        let cancelled = false;
        (async () => {
            setLoading(true);
            await load();
            if (!cancelled) setLoading(false);
        })();
        return () => {
            cancelled = true;
        };
    }, [load]);

    async function handleExport() {
        if (exporting) return;
        setExporting(true);
        try {
            const { exportConsultationsPdf } = await import('../adminExportPdf');
            exportConsultationsPdf(rows);
        } finally {
            setExporting(false);
        }
    }

    async function updateStatus(id: string, status: 'pending' | 'done') {
        setSavingId(id);
        setError(null);
        try {
            const res = await fetch(`/api/admin/consultations/${id}`, {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ status }),
            });
            if (!res.ok) {
                const j = await res.json().catch(() => ({}));
                setError(typeof j.error === 'string' ? j.error : 'Update failed');
                return;
            }
            setRows((prev) =>
                prev.map((r) => (r.id === id ? { ...r, status, isOpened: true } : r)),
            );
            requestAdminBadgesRefresh();
            await load();
        } catch {
            setError('Update failed');
        } finally {
            setSavingId(null);
        }
    }

    function handleRowOpen(row: Row) {
        if (row.isOpened === false) {
            setRows((prev) =>
                prev.map((r) => (r.id === row.id ? { ...r, isOpened: true } : r)),
            );
            void markAdminItemOpened('consultation', row.id);
        }
    }

    if (loading) {
        return (
            <div className="space-y-4 max-w-7xl">
                <div className="h-8 w-56 bg-slate-200 rounded-lg animate-pulse" />
                <div className="h-96 bg-slate-200 rounded-2xl animate-pulse" />
            </div>
        );
    }

    return (
        <div className="space-y-6 max-w-7xl">
            <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
                        <PhoneCall size={24} className="text-teal-600" />
                        Consultation requests
                    </h1>
                    <p className="text-slate-500 text-sm mt-1">
                        Users who booked from the dashboard. Set status to <strong>Done</strong> when complete so they can book again.
                    </p>
                </div>
                <div className="flex items-center gap-2">
                    <button
                        type="button"
                        onClick={() => {
                            setLoading(true);
                            load().finally(() => setLoading(false));
                        }}
                        className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-slate-200 text-sm font-medium text-slate-700 hover:bg-slate-50"
                    >
                        <RefreshCw size={16} />
                        Refresh
                    </button>
                    <button
                        onClick={handleExport}
                        disabled={exporting || rows.length === 0}
                        className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 text-sm font-medium text-slate-600 bg-white hover:bg-slate-50 hover:border-slate-300 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                        <FileDown size={14} className={exporting ? 'animate-bounce' : ''} />
                        {exporting ? 'Generating…' : 'Export PDF'}
                    </button>
                </div>
            </div>

            {error && (
                <div className="rounded-xl border border-red-200 bg-red-50 text-red-800 text-sm px-4 py-3">{error}</div>
            )}

            <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
                <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                        <thead>
                            <tr className="border-b border-slate-100 bg-slate-50/80">
                                <th className="text-left font-semibold text-slate-600 px-4 py-3">User</th>
                                <th className="text-left font-semibold text-slate-600 px-4 py-3">Phone</th>
                                <th className="text-left font-semibold text-slate-600 px-4 py-3">Requested</th>
                                <th className="text-left font-semibold text-slate-600 px-4 py-3">Preferred slot</th>
                                <th className="text-left font-semibold text-slate-600 px-4 py-3 w-44">Status</th>
                                <th className="text-left font-semibold text-slate-600 px-4 py-3">Raw</th>
                            </tr>
                        </thead>
                        <tbody>
                            {rows.length === 0 ? (
                                <tr>
                                    <td colSpan={6} className="px-4 py-12 text-center text-slate-400">
                                        No consultation requests yet.
                                    </td>
                                </tr>
                            ) : (
                                rows.map((r) => {
                                    const selectVal = adminSelectValue(r.status);
                                    const unread = r.isOpened === false;
                                    return (
                                        <tr
                                            key={r.id}
                                            onClick={() => handleRowOpen(r)}
                                            className={`border-b border-slate-50 last:border-0 hover:bg-slate-50/50 cursor-pointer ${unread ? 'bg-orange-50/40' : ''}`}
                                        >
                                            <td className="px-4 py-3 font-medium text-slate-900">
                                                <span className="inline-flex items-center gap-2">
                                                    {unread && (
                                                        <span className="w-1.5 h-1.5 rounded-full bg-orange-500 shrink-0" title="Unread" />
                                                    )}
                                                    {r.user?.name ?? '—'}
                                                </span>
                                            </td>
                                            <td className="px-4 py-3 text-slate-600 tabular-nums">
                                                {r.user?.phoneNumber ?? '—'}
                                                {r.user?.whatsappNumber ? (
                                                    <span className="block text-xs text-slate-400">WA: {r.user.whatsappNumber}</span>
                                                ) : null}
                                            </td>
                                            <td className="px-4 py-3 text-slate-600 whitespace-nowrap">{fmt(r.createdAt)}</td>
                                            <td className="px-4 py-3 text-slate-600 whitespace-nowrap">{fmt(r.preferredDate)}</td>
                                            <td className="px-4 py-3 align-middle">
                                                <Dropdown
                                                    value={selectVal}
                                                    options={CONSULTATION_STATUS_OPTIONS}
                                                    disabled={savingId === r.id}
                                                    className="w-full max-w-[160px]"
                                                    onChange={(v) => {
                                                        const next = v as 'pending' | 'done';
                                                        if (next !== selectVal) void updateStatus(r.id, next);
                                                    }}
                                                />
                                            </td>
                                            <td className="px-4 py-3 text-xs text-slate-400 font-mono">{r.status}</td>
                                        </tr>
                                    );
                                })
                            )}
                        </tbody>
                    </table>
                </div>
            </div>
        </div>
    );
}
