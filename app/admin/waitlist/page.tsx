'use client';

import { useEffect, useState, useCallback } from 'react';
import { ChevronLeft, ChevronRight, RefreshCw, Users, Search, Download } from 'lucide-react';
import { formatResonanceForDisplay } from '@/lib/waitlist-resonance';

interface WaitlistUser {
    id: string;
    name: string;
    gender: string;
    resonance: unknown;
    age: number;
    phoneNumber: string;
    email: string | null;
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

    const fetchUsers = useCallback(async () => {
        setLoading(true);
        const params = new URLSearchParams({ page: String(page), limit: '50' });
        if (search) params.set('search', search);
        const res = await fetch(`/api/admin/waitlist?${params}`);
        const data = await res.json();
        setUsers(data.users || []);
        setPagination(data.pagination || null);
        setLoading(false);
    }, [page, search]);

    useEffect(() => { fetchUsers(); }, [fetchUsers]);

    function handleSearch(e: React.FormEvent) {
        e.preventDefault();
        setPage(1);
        setSearch(searchInput);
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
            {/* Header */}
            <div className="flex items-center justify-between gap-4 flex-wrap">
                <div>
                    <h1 className="text-xl font-bold text-slate-900">Waitlist</h1>
                    <p className="text-slate-400 text-sm mt-0.5">
                        {pagination ? `${pagination.total} signups` : ''}
                    </p>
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
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-50">
                            {loading ? (
                                Array.from({ length: 10 }).map((_, i) => (
                                    <tr key={i}>
                                        {Array.from({ length: 7 }).map((_, j) => (
                                            <td key={j} className="px-5 py-4">
                                                <div className="h-4 bg-slate-100 rounded animate-pulse" />
                                            </td>
                                        ))}
                                    </tr>
                                ))
                            ) : users.length === 0 ? (
                                <tr>
                                    <td colSpan={7} className="text-center py-16">
                                        <div className="flex flex-col items-center gap-2 text-slate-300">
                                            <Users size={28} />
                                            <p className="text-sm">No waitlist signups found.</p>
                                        </div>
                                    </td>
                                </tr>
                            ) : (
                                users.map((u) => (
                                    <tr key={u.id} className="hover:bg-slate-50/40 transition-colors">
                                        <td className="px-5 py-3.5">
                                            <div className="flex items-center gap-2.5">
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
