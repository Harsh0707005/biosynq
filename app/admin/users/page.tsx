'use client';

import { useEffect, useState, useCallback } from 'react';
import { Search, ChevronLeft, ChevronRight, UserCheck, UserX, Activity, MessageCircle } from 'lucide-react';
import WhatsAppModal from '@/components/admin/WhatsAppModal';

interface User {
    id: string;
    name: string;
    phoneNumber: string;
    age: number | null;
    gender: string | null;
    hasCompletedOnboarding: boolean;
    hasCompletedQuiz: boolean;
    createdAt: string;
    latestOrder: { id: string; status: string; amount: number; createdAt: string } | null;
    latestBloodReport: { id: string; status: string; reportType: string } | null;
    latestIPD: { id: string; state: string; version: number } | null;
}

interface Pagination {
    total: number;
    page: number;
    limit: number;
    pages: number;
}

const ORDER_STATUS_COLORS: Record<string, string> = {
    pending: 'bg-yellow-100 text-yellow-700',
    processing: 'bg-blue-100 text-blue-700',
    completed: 'bg-green-100 text-green-700',
    dispatched: 'bg-teal-100 text-teal-700',
    delivered: 'bg-emerald-100 text-emerald-700',
    failed: 'bg-red-100 text-red-700',
};

const BLOOD_STATUS_COLORS: Record<string, string> = {
    pending: 'bg-orange-100 text-orange-700',
    scheduled: 'bg-blue-100 text-blue-700',
    sample_collected: 'bg-purple-100 text-purple-700',
    processing: 'bg-indigo-100 text-indigo-700',
    completed: 'bg-green-100 text-green-700',
    analyzed: 'bg-emerald-100 text-emerald-700',
};

const IPD_STATE_COLORS: Record<string, string> = {
    DATA_CAPTURED: 'bg-slate-100 text-slate-600',
    STACK_GENERATED: 'bg-blue-100 text-blue-700',
    DOCTOR_APPROVED: 'bg-purple-100 text-purple-700',
    ACTIVE_CYCLE: 'bg-teal-100 text-teal-700',
    REVIEW_WINDOW: 'bg-yellow-100 text-yellow-700',
    PAUSED: 'bg-slate-100 text-slate-500',
    TERMINATED: 'bg-red-100 text-red-600',
};

function Badge({ label, colorClass }: { label: string; colorClass: string }) {
    return (
        <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${colorClass}`}>
            {label.replace(/_/g, ' ')}
        </span>
    );
}

export default function AdminUsersPage() {
    const [users, setUsers] = useState<User[]>([]);
    const [pagination, setPagination] = useState<Pagination | null>(null);
    const [page, setPage] = useState(1);
    const [search, setSearch] = useState('');
    const [searchInput, setSearchInput] = useState('');
    const [loading, setLoading] = useState(true);
    const [waModal, setWaModal] = useState<{ name: string; phone: string } | null>(null);

    const fetchUsers = useCallback(async () => {
        setLoading(true);
        const params = new URLSearchParams({ page: String(page), limit: '20' });
        if (search) params.set('search', search);
        const res = await fetch(`/api/admin/users?${params}`);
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

    return (
        <div className="space-y-6 max-w-7xl">
            {waModal && (
                <WhatsAppModal
                    userName={waModal.name}
                    userPhone={waModal.phone}
                    onClose={() => setWaModal(null)}
                />
            )}
            <div className="flex items-center justify-between gap-4 flex-wrap">
                <div>
                    <h1 className="text-2xl font-bold text-slate-900">Users</h1>
                    <p className="text-slate-500 text-sm mt-1">
                        {pagination ? `${pagination.total} total users` : ''}
                    </p>
                </div>

                <form onSubmit={handleSearch} className="flex gap-2">
                    <div className="relative">
                        <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                        <input
                            type="text"
                            value={searchInput}
                            onChange={(e) => setSearchInput(e.target.value)}
                            placeholder="Search name or phone…"
                            className="pl-9 pr-4 py-2 text-sm bg-white border border-slate-200 rounded-xl focus:outline-none focus:border-teal-400 focus:ring-1 focus:ring-teal-400/30 w-64"
                        />
                    </div>
                    <button
                        type="submit"
                        className="px-4 py-2 text-sm font-medium bg-teal-500 hover:bg-teal-400 text-white rounded-xl transition-colors"
                    >
                        Search
                    </button>
                    {search && (
                        <button
                            type="button"
                            onClick={() => { setSearch(''); setSearchInput(''); setPage(1); }}
                            className="px-3 py-2 text-sm text-slate-500 hover:text-slate-800 bg-white border border-slate-200 rounded-xl transition-colors"
                        >
                            Clear
                        </button>
                    )}
                </form>
            </div>

            <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
                <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                        <thead>
                            <tr className="border-b border-slate-100 bg-slate-50/50">
                                <th className="text-left px-5 py-3.5 text-xs font-semibold text-slate-500 uppercase tracking-wider">User</th>
                                <th className="text-left px-4 py-3.5 text-xs font-semibold text-slate-500 uppercase tracking-wider">Profile</th>
                                <th className="text-left px-4 py-3.5 text-xs font-semibold text-slate-500 uppercase tracking-wider">Status</th>
                                <th className="text-left px-4 py-3.5 text-xs font-semibold text-slate-500 uppercase tracking-wider">Latest Order</th>
                                <th className="text-left px-4 py-3.5 text-xs font-semibold text-slate-500 uppercase tracking-wider">Blood Test</th>
                                <th className="text-left px-4 py-3.5 text-xs font-semibold text-slate-500 uppercase tracking-wider">IPD</th>
                                <th className="text-left px-4 py-3.5 text-xs font-semibold text-slate-500 uppercase tracking-wider">Joined</th>
                                <th className="px-4 py-3.5" />
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-50">
                            {loading ? (
                                Array.from({ length: 8 }).map((_, i) => (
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
                                    <td colSpan={8} className="text-center py-16 text-slate-400">
                                        No users found.
                                    </td>
                                </tr>
                            ) : (
                                users.map((user) => (
                                    <tr key={user.id} className="hover:bg-slate-50/50 transition-colors">
                                        <td className="px-5 py-4">
                                            <div className="flex items-center gap-3">
                                                <div className="w-8 h-8 rounded-full bg-linear-to-br from-teal-400 to-blue-500 flex items-center justify-center text-white text-xs font-bold shrink-0">
                                                    {user.name.charAt(0).toUpperCase()}
                                                </div>
                                                <div>
                                                    <p className="font-medium text-slate-800">{user.name}</p>
                                                    <p className="text-slate-400 text-xs">{user.phoneNumber}</p>
                                                </div>
                                            </div>
                                        </td>
                                        <td className="px-4 py-4 text-xs text-slate-500">
                                            {user.age && <p>{user.age}y</p>}
                                            {user.gender && <p className="capitalize">{user.gender}</p>}
                                        </td>
                                        <td className="px-4 py-4">
                                            <div className="flex flex-col gap-1">
                                                <span className={`inline-flex items-center gap-1 text-xs font-medium ${user.hasCompletedOnboarding ? 'text-green-600' : 'text-slate-400'}`}>
                                                    {user.hasCompletedOnboarding ? <UserCheck size={12} /> : <UserX size={12} />}
                                                    {user.hasCompletedOnboarding ? 'Onboarded' : 'Not onboarded'}
                                                </span>
                                                {user.hasCompletedQuiz && (
                                                    <span className="inline-flex items-center gap-1 text-xs font-medium text-teal-600">
                                                        <Activity size={12} /> Quiz done
                                                    </span>
                                                )}
                                            </div>
                                        </td>
                                        <td className="px-4 py-4">
                                            {user.latestOrder ? (
                                                <div className="space-y-1">
                                                    <Badge
                                                        label={user.latestOrder.status}
                                                        colorClass={ORDER_STATUS_COLORS[user.latestOrder.status] || 'bg-slate-100 text-slate-600'}
                                                    />
                                                    <p className="text-xs text-slate-400">₹{user.latestOrder.amount.toLocaleString('en-IN')}</p>
                                                </div>
                                            ) : (
                                                <span className="text-slate-300 text-xs">—</span>
                                            )}
                                        </td>
                                        <td className="px-4 py-4">
                                            {user.latestBloodReport ? (
                                                <div className="space-y-1">
                                                    <Badge
                                                        label={user.latestBloodReport.status}
                                                        colorClass={BLOOD_STATUS_COLORS[user.latestBloodReport.status] || 'bg-slate-100 text-slate-600'}
                                                    />
                                                    <p className="text-xs text-slate-400 capitalize">{user.latestBloodReport.reportType}</p>
                                                </div>
                                            ) : (
                                                <span className="text-slate-300 text-xs">—</span>
                                            )}
                                        </td>
                                        <td className="px-4 py-4">
                                            {user.latestIPD ? (
                                                <Badge
                                                    label={user.latestIPD.state}
                                                    colorClass={IPD_STATE_COLORS[user.latestIPD.state] || 'bg-slate-100 text-slate-600'}
                                                />
                                            ) : (
                                                <span className="text-slate-300 text-xs">—</span>
                                            )}
                                        </td>
                                        <td className="px-4 py-4 text-xs text-slate-400 whitespace-nowrap">
                                            {new Date(user.createdAt).toLocaleDateString('en-IN', {
                                                day: 'numeric', month: 'short', year: 'numeric',
                                            })}
                                        </td>
                                        <td className="px-4 py-4">
                                            <button
                                                onClick={() => setWaModal({ name: user.name, phone: user.phoneNumber })}
                                                className="p-1.5 text-slate-300 hover:text-green-600 hover:bg-green-50 rounded-lg transition-colors"
                                                title="Send WhatsApp message"
                                            >
                                                <MessageCircle size={14} />
                                            </button>
                                        </td>
                                    </tr>
                                ))
                            )}
                        </tbody>
                    </table>
                </div>

                {pagination && pagination.pages > 1 && (
                    <div className="px-5 py-4 border-t border-slate-100 flex items-center justify-between">
                        <p className="text-xs text-slate-400">
                            Showing {(pagination.page - 1) * pagination.limit + 1}–
                            {Math.min(pagination.page * pagination.limit, pagination.total)} of {pagination.total}
                        </p>
                        <div className="flex items-center gap-2">
                            <button
                                onClick={() => setPage((p) => Math.max(1, p - 1))}
                                disabled={page === 1}
                                className="p-1.5 rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed"
                            >
                                <ChevronLeft size={15} />
                            </button>
                            <span className="text-sm text-slate-600 font-medium">{page} / {pagination.pages}</span>
                            <button
                                onClick={() => setPage((p) => Math.min(pagination.pages, p + 1))}
                                disabled={page === pagination.pages}
                                className="p-1.5 rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed"
                            >
                                <ChevronRight size={15} />
                            </button>
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
}
