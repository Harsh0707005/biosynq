'use client';

import { useEffect, useState, useCallback, useRef } from 'react';
import { ChevronLeft, ChevronRight, RefreshCw, Users, Search, Download, Trash2, Upload, FileSpreadsheet, Loader2, FileDown } from 'lucide-react';
import { formatResonanceForDisplay } from '@/lib/waitlist-resonance';
import { markAdminItemOpened } from '@/lib/admin/markOpenedClient';

interface WaitlistUser {
    id: string;
    name: string;
    gender: string;
    resonance: unknown;
    age: number;
    phoneNumber: string;
    email: string | null;
    isOpened?: boolean;
    createdAt: string;
}

interface Pagination { total: number; page: number; limit: number; pages: number; }

function Avatar({ name, gender }: { name: string; gender: string }) {
    const colors: Record<string, string> = {
        male: 'from-blue-400 to-indigo-500',
        female: 'from-pink-400 to-rose-500',
        other: 'from-violet-400 to-purple-500',
    };
    const gradient = colors[gender?.toLowerCase()] || 'from-slate-400 to-slate-500';
    return (
        <div className={`w-8 h-8 rounded-full bg-linear-to-br ${gradient} flex items-center justify-center text-white text-xs font-bold shrink-0`}>
            {name.charAt(0).toUpperCase()}
        </div>
    );
}

export default function AdminWaitlistPage() {
    const [users, setUsers] = useState<WaitlistUser[]>([]);
    const [pagination, setPagination] = useState<Pagination | null>(null);
    const [page, setPage] = useState(1);
    const [search, setSearch] = useState('');
    const [searchInput, setSearchInput] = useState('');
    const [loading, setLoading] = useState(true);
    const [deleteTarget, setDeleteTarget] = useState<WaitlistUser | null>(null);
    const [deletingId, setDeletingId] = useState<string | null>(null);
    const [actionError, setActionError] = useState<string | null>(null);
    const [actionSuccess, setActionSuccess] = useState<string | null>(null);
    const [bulkImporting, setBulkImporting] = useState(false);
    const [waitlistSampleDownloading, setWaitlistSampleDownloading] = useState(false);
    const [exportingPdf, setExportingPdf] = useState(false);
    const waitlistImportFileRef = useRef<HTMLInputElement>(null);

    const fetchUsers = useCallback(async () => {
        setLoading(true);
        const params = new URLSearchParams({ page: String(page), limit: '50' });
        if (search) params.set('search', search);
        const res = await fetch(`/api/admin/waitlist?${params}`, { credentials: 'include' });
        const data = await res.json();
        setUsers(data.users || []);
        setPagination(data.pagination || null);
        setLoading(false);
    }, [page, search]);

    useEffect(() => { fetchUsers(); }, [fetchUsers]);

    function handleRowOpen(u: WaitlistUser) {
        if (u.isOpened === false) {
            setUsers((prev) =>
                prev.map((row) => (row.id === u.id ? { ...row, isOpened: true } : row)),
            );
            void markAdminItemOpened('waitlist', u.id);
        }
    }

    function handleSearch(e: React.FormEvent) {
        e.preventDefault();
        setPage(1);
        setSearch(searchInput);
    }

    async function handleExportPdf() {
        if (exportingPdf) return;
        setExportingPdf(true);
        try {
            const params = new URLSearchParams({ page: '1', limit: '10000' });
            if (search) params.set('search', search);
            const res = await fetch(`/api/admin/waitlist?${params}`, { credentials: 'include' });
            const data = await res.json();
            const { exportWaitlistPdf } = await import('../adminExportPdf');
            exportWaitlistPdf(data.users || []);
        } finally {
            setExportingPdf(false);
        }
    }

    function handleExportCSV() {
        const headers = ['Name', 'Gender', 'Resonance', 'Age', 'Phone', 'Email', 'Joined'];
        const rows = users.map((u) => [
            u.name,
            u.gender,
            formatResonanceForDisplay(u.resonance),
            String(u.age),
            u.phoneNumber,
            u.email || '',
            new Date(u.createdAt).toLocaleDateString('en-IN'),
        ]);
        const csv = [headers, ...rows].map((r) => r.map((c) => `"${c}"`).join(',')).join('\n');
        const blob = new Blob([csv], { type: 'text/csv' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `waitlist-${new Date().toISOString().slice(0, 10)}.csv`;
        a.click();
        URL.revokeObjectURL(url);
    }

    async function downloadWaitlistImportSample() {
        setActionError(null);
        setWaitlistSampleDownloading(true);
        try {
            const res = await fetch('/api/admin/waitlist/import-sample', { credentials: 'include' });
            if (!res.ok) {
                const data = await res.json().catch(() => ({}));
                throw new Error(typeof data?.error === 'string' ? data.error : 'Failed to download sample');
            }
            const blob = await res.blob();
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = 'waitlist-import-sample.xlsx';
            a.click();
            URL.revokeObjectURL(url);
        } catch (err: unknown) {
            setActionError(err instanceof Error ? err.message : 'Failed to download sample');
        } finally {
            setWaitlistSampleDownloading(false);
        }
    }

    async function handleWaitlistBulkImport(e: React.ChangeEvent<HTMLInputElement>) {
        const file = e.target.files?.[0];
        if (!file) return;
        setActionError(null);
        setActionSuccess(null);
        setBulkImporting(true);
        try {
            const fd = new FormData();
            fd.append('file', file);
            const res = await fetch('/api/admin/waitlist/import', {
                method: 'POST',
                body: fd,
                credentials: 'include',
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) {
                throw new Error(typeof data?.error === 'string' ? data.error : 'Import failed');
            }
            const s = data.summary as {
                created: number;
                skippedWaitlistFull: number;
                skippedDuplicateDb: number;
                skippedDuplicateFile: number;
                parseSkipped: number;
                parseErrors: number;
                importErrors: number;
            };
            const parts: string[] = [];
            if (s?.created != null) parts.push(`${s.created} created`);
            if (s?.skippedDuplicateDb) parts.push(`${s.skippedDuplicateDb} skipped (already on waitlist)`);
            if (s?.skippedWaitlistFull) parts.push(`${s.skippedWaitlistFull} skipped (200-member limit)`);
            if (s?.skippedDuplicateFile) parts.push(`${s.skippedDuplicateFile} duplicate rows in file ignored`);
            if (s?.parseErrors) parts.push(`${s.parseErrors} invalid rows in file`);
            if (s?.parseSkipped) parts.push(`${s.parseSkipped} blank rows ignored`);
            if (s?.importErrors) parts.push(`${s.importErrors} database errors`);
            setActionSuccess(parts.length ? `Import finished: ${parts.join(' · ')}.` : 'Import finished.');
            setPage(1);
            await fetchUsers();
        } catch (err: unknown) {
            setActionError(err instanceof Error ? err.message : 'Import failed');
        } finally {
            setBulkImporting(false);
            if (waitlistImportFileRef.current) waitlistImportFileRef.current.value = '';
        }
    }

    async function handleDeleteWaitlistUser() {
        if (!deleteTarget) return;
        setActionError(null);
        setActionSuccess(null);
        setDeletingId(deleteTarget.id);
        try {
            const res = await fetch(`/api/admin/waitlist?id=${encodeURIComponent(deleteTarget.id)}`, {
                method: 'DELETE',
                credentials: 'include',
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) {
                throw new Error(data?.error || 'Could not delete waitlist user.');
            }

            setActionSuccess(`Deleted ${deleteTarget.name} (${deleteTarget.phoneNumber}) from waitlist.`);
            setDeleteTarget(null);
            await fetchUsers();
        } catch (err: unknown) {
            setActionError(err instanceof Error ? err.message : 'Could not delete waitlist user.');
        } finally {
            setDeletingId(null);
        }
    }

    // Gender breakdown
    const genderCounts = users.reduce<Record<string, number>>((acc, u) => {
        const g = u.gender?.toLowerCase() || 'other';
        acc[g] = (acc[g] || 0) + 1;
        return acc;
    }, {});

    const avgAge = users.length
        ? Math.round(users.reduce((sum, u) => sum + u.age, 0) / users.length)
        : 0;

    return (
        <div className="space-y-5 max-w-5xl">
            {deleteTarget && (
                <div
                    className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45 backdrop-blur-[2px]"
                    onClick={() => {
                        if (deletingId !== deleteTarget.id) setDeleteTarget(null);
                    }}
                >
                    <div
                        className="w-full max-w-md rounded-2xl bg-white border border-slate-200 shadow-xl p-5"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <div className="flex items-start gap-3">
                            <div className="mt-0.5 p-2 rounded-full bg-red-50 text-red-600">
                                <Trash2 size={16} />
                            </div>
                            <div>
                                <h3 className="text-base font-semibold text-slate-900">Delete waitlist user?</h3>
                                <p className="text-sm text-slate-500 mt-1">
                                    This will permanently remove <span className="font-medium text-slate-700">{deleteTarget.name}</span> from waitlist.
                                </p>
                                <p className="text-xs text-slate-400 mt-1">{deleteTarget.phoneNumber}</p>
                            </div>
                        </div>
                        <div className="mt-5 flex items-center justify-end gap-2">
                            <button
                                type="button"
                                onClick={() => setDeleteTarget(null)}
                                disabled={deletingId === deleteTarget.id}
                                className="px-3.5 py-2 text-sm font-medium text-slate-600 bg-white border border-slate-200 rounded-xl hover:bg-slate-50 transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
                            >
                                Cancel
                            </button>
                            <button
                                type="button"
                                onClick={handleDeleteWaitlistUser}
                                disabled={deletingId === deleteTarget.id}
                                className="px-3.5 py-2 text-sm font-semibold text-white bg-red-600 hover:bg-red-500 rounded-xl transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
                            >
                                {deletingId === deleteTarget.id ? 'Deleting...' : 'Delete'}
                            </button>
                        </div>
                    </div>
                </div>
            )}
            {/* Header */}
            <div className="flex items-center justify-between gap-4 flex-wrap">
                <div>
                    <h1 className="text-xl font-bold text-slate-900">Waitlist</h1>
                    <p className="text-slate-400 text-sm mt-0.5">
                        {pagination ? `${pagination.total} signups` : ''}
                    </p>
                </div>
                <div className="w-full">
                    {actionError && (
                        <div className="rounded-xl border border-red-200 bg-red-50 text-red-700 text-sm px-4 py-2.5">
                            {actionError}
                        </div>
                    )}
                    {actionSuccess && (
                        <div className="rounded-xl border border-green-200 bg-green-50 text-green-700 text-sm px-4 py-2.5">
                            {actionSuccess}
                        </div>
                    )}
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                    <form onSubmit={handleSearch} className="flex gap-1.5">
                        <div className="relative">
                            <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                            <input
                                type="text"
                                value={searchInput}
                                onChange={(e) => setSearchInput(e.target.value)}
                                placeholder="Name, phone, email…"
                                className="pl-8 pr-3 py-2 text-sm bg-white border border-slate-200 rounded-xl focus:outline-none focus:border-teal-400 focus:ring-2 focus:ring-teal-400/10 w-48"
                            />
                        </div>
                        <button type="submit" className="px-3 py-2 text-sm font-medium bg-teal-500 hover:bg-teal-600 text-white rounded-xl transition-colors">
                            Go
                        </button>
                        {search && (
                            <button type="button" onClick={() => { setSearch(''); setSearchInput(''); setPage(1); }} className="px-3 py-2 text-sm text-slate-500 bg-white border border-slate-200 hover:bg-slate-50 rounded-xl transition-colors">
                                Clear
                            </button>
                        )}
                    </form>
                    <button
                        onClick={handleExportCSV}
                        disabled={users.length === 0}
                        className="flex items-center gap-1.5 px-3 py-2 text-sm font-medium text-slate-600 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed rounded-xl transition-colors"
                    >
                        <Download size={13} />
                        Export CSV
                    </button>
                    <button
                        onClick={handleExportPdf}
                        disabled={exportingPdf}
                        className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 text-sm font-medium text-slate-600 bg-white hover:bg-slate-50 hover:border-slate-300 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                        <FileDown size={13} className={exportingPdf ? 'animate-bounce' : ''} />
                        {exportingPdf ? 'Generating…' : 'Export PDF'}
                    </button>
                    <input
                        ref={waitlistImportFileRef}
                        type="file"
                        accept=".csv,.xlsx,.xlsm,text/csv,text/plain,application/csv,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                        className="sr-only"
                        aria-label="Upload waitlist CSV or Excel"
                        onChange={handleWaitlistBulkImport}
                    />
                    <button
                        type="button"
                        onClick={() => waitlistImportFileRef.current?.click()}
                        disabled={bulkImporting || waitlistSampleDownloading}
                        className="inline-flex items-center gap-1.5 px-3 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-50 rounded-xl transition-colors"
                    >
                        {bulkImporting ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />}
                        {bulkImporting ? 'Importing…' : 'Bulk import'}
                    </button>
                    <button
                        type="button"
                        onClick={downloadWaitlistImportSample}
                        disabled={bulkImporting || waitlistSampleDownloading}
                        className="inline-flex items-center gap-1.5 px-3 py-2 text-sm font-medium text-teal-800 bg-teal-50 border border-teal-200 hover:bg-teal-100 disabled:opacity-50 rounded-xl transition-colors"
                    >
                        {waitlistSampleDownloading ? (
                            <Loader2 size={14} className="animate-spin" />
                        ) : (
                            <FileSpreadsheet size={14} />
                        )}
                        {waitlistSampleDownloading ? 'Downloading…' : 'Sample Excel'}
                    </button>
                    <button onClick={fetchUsers} className="p-2 rounded-xl border border-slate-200 text-slate-400 hover:text-slate-700 hover:bg-slate-50 transition-colors">
                        <RefreshCw size={14} />
                    </button>
                </div>
            </div>

            {/* Stats row */}
            {!loading && users.length > 0 && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div className="bg-white border border-slate-100 rounded-xl px-4 py-3">
                        <p className="text-xs text-slate-400 mb-0.5">Total (this page)</p>
                        <p className="text-lg font-bold text-slate-800">{users.length}</p>
                    </div>
                    <div className="bg-white border border-slate-100 rounded-xl px-4 py-3">
                        <p className="text-xs text-slate-400 mb-0.5">Avg. age</p>
                        <p className="text-lg font-bold text-slate-800">{avgAge}y</p>
                    </div>
                    <div className="bg-white border border-slate-100 rounded-xl px-4 py-3">
                        <p className="text-xs text-slate-400 mb-0.5">Male / Female</p>
                        <p className="text-lg font-bold text-slate-800">
                            {genderCounts['male'] || 0} / {genderCounts['female'] || 0}
                        </p>
                    </div>
                    <div className="bg-white border border-slate-100 rounded-xl px-4 py-3">
                        <p className="text-xs text-slate-400 mb-0.5">With email</p>
                        <p className="text-lg font-bold text-slate-800">{users.filter((u) => u.email).length}</p>
                    </div>
                </div>
            )}

            {/* Table */}
            <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
                <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                        <thead>
                            <tr className="border-b border-slate-100 bg-slate-50/60">
                                <th className="text-left px-5 py-3 text-xs font-semibold text-slate-400 uppercase tracking-wider">Name</th>
                                <th className="text-left px-4 py-3 text-xs font-semibold text-slate-400 uppercase tracking-wider">Phone</th>
                                <th className="text-left px-4 py-3 text-xs font-semibold text-slate-400 uppercase tracking-wider">Email</th>
                                <th className="text-left px-4 py-3 text-xs font-semibold text-slate-400 uppercase tracking-wider">Age</th>
                                <th className="text-left px-4 py-3 text-xs font-semibold text-slate-400 uppercase tracking-wider">Gender</th>
                                <th className="text-left px-4 py-3 text-xs font-semibold text-slate-400 uppercase tracking-wider">Resonates With</th>
                                <th className="text-left px-4 py-3 text-xs font-semibold text-slate-400 uppercase tracking-wider">Joined</th>
                                <th className="px-4 py-3" />
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-50">
                            {loading ? (
                                Array.from({ length: 10 }).map((_, i) => (
                                    <tr key={i}>
                                        {Array.from({ length: 8 }).map((_, j) => (
                                            <td key={j} className="px-5 py-4">
                                                <div className="h-4 bg-slate-100 rounded animate-pulse" />
                                            </td>
                                        ))}
                                    </tr>
                                ))
                            ) : users.length === 0 ? (
                                <tr>
                                    <td colSpan={8} className="text-center py-16">
                                        <div className="flex flex-col items-center gap-2 text-slate-300">
                                            <Users size={28} />
                                            <p className="text-sm">No waitlist signups found.</p>
                                        </div>
                                    </td>
                                </tr>
                            ) : (
                                users.map((u) => (
                                    <tr
                                        key={u.id}
                                        onClick={() => handleRowOpen(u)}
                                        className={`hover:bg-slate-50/40 transition-colors cursor-pointer ${u.isOpened === false ? 'bg-blue-50/40' : ''}`}
                                    >
                                        <td className="px-5 py-3.5">
                                            <div className="flex items-center gap-2.5">
                                                {u.isOpened === false && (
                                                    <span className="w-1.5 h-1.5 rounded-full bg-blue-500 shrink-0" title="Unread" />
                                                )}
                                                <Avatar name={u.name} gender={u.gender} />
                                                <span className="font-medium text-slate-800">{u.name}</span>
                                            </div>
                                        </td>
                                        <td className="px-4 py-3.5 text-sm text-slate-600 font-mono">{u.phoneNumber}</td>
                                        <td className="px-4 py-3.5 text-sm text-slate-500">{u.email || <span className="text-slate-300">—</span>}</td>
                                        <td className="px-4 py-3.5 text-sm text-slate-600">{u.age}y</td>
                                        <td className="px-4 py-3.5">
                                            <span className={`inline-flex px-2 py-0.5 rounded-full text-xs font-medium border capitalize ${
                                                u.gender?.toLowerCase() === 'male'
                                                    ? 'bg-blue-50 text-blue-600 border-blue-200'
                                                    : u.gender?.toLowerCase() === 'female'
                                                    ? 'bg-pink-50 text-pink-600 border-pink-200'
                                                    : 'bg-slate-100 text-slate-600 border-slate-200'
                                            }`}>
                                                {u.gender}
                                            </span>
                                        </td>
                                        <td className="px-4 py-3.5 text-sm text-slate-600 max-w-xs">
                                            <span className="line-clamp-2">{formatResonanceForDisplay(u.resonance)}</span>
                                        </td>
                                        <td className="px-4 py-3.5 text-xs text-slate-400 whitespace-nowrap">
                                            {new Date(u.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}
                                        </td>
                                        <td className="px-4 py-3.5 text-right">
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    setActionError(null);
                                                    setActionSuccess(null);
                                                    setDeleteTarget(u);
                                                }}
                                                disabled={deletingId === u.id}
                                                className="p-1.5 text-red-500 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                                                title="Delete waitlist user"
                                            >
                                                <Trash2 size={14} />
                                            </button>
                                        </td>
                                    </tr>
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
