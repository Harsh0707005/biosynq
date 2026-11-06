'use client';

import { useEffect, useState, useCallback } from 'react';
import { Search, ChevronLeft, ChevronRight, UserCheck, UserX, Activity, Trash2, FileDown, LogIn, CalendarRange, X, ClipboardList } from 'lucide-react';
import Dropdown from '@/components/admin/Dropdown';
import {
    ActiveFilters,
    EmptyRow,
    FilterField,
    FilterPanel,
    FilterToggle,
    SortMenu,
    SortableTh,
    type ActiveFilter,
    type SortState,
} from '@/components/admin/TableControls';
import WhatsAppModal from '@/components/admin/WhatsAppModal';
import UserQuestionnaireModal from '@/components/admin/UserQuestionnaireModal';
import {
    JOURNEY_STATUS_OPTIONS,
    journeyStatusColor,
    journeyStatusLabel,
} from '@/lib/journey/userJourneyStatus';
import { ADMIN_STAGE_OPTIONS, ADMIN_STAGE_LABELS, type AdminStage } from '@/lib/journey/adminStage';
import { markAdminItemOpened } from '@/lib/admin/markOpenedClient';

interface User {
    id: string;
    name: string;
    phoneNumber: string;
    age: number | null;
    gender: string | null;
    hasCompletedOnboarding: boolean;
    hasCompletedQuiz: boolean;
    isOpened?: boolean;
    createdAt: string;
    journeyStatus?: string;
    journeyStatusLabel?: string;
    adminStage?: AdminStage | null;
    adminStageLabel?: string | null;
    stuckQuestionnairePage?: {
        title: string;
        percent: number;
        started: boolean;
    } | null;
    stuckQuestionnaireLabel?: string | null;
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
    NEW: 'bg-slate-100 text-slate-700',
    IN_PROCESSING: 'bg-blue-100 text-blue-700',
    READY_FOR_PICKUP: 'bg-indigo-100 text-indigo-700',
    SHIPPED: 'bg-teal-100 text-teal-700',
    DELIVERED: 'bg-emerald-100 text-emerald-700',
};

const BLOOD_STATUS_COLORS: Record<string, string> = {
    pending: 'bg-orange-100 text-orange-700',
    scheduled: 'bg-blue-100 text-blue-700',
    sample_collected: 'bg-purple-100 text-purple-700',
    processing: 'bg-indigo-100 text-indigo-700',
    completed: 'bg-green-100 text-green-700',
    analyzed: 'bg-emerald-100 text-emerald-700',
    uploaded: 'bg-violet-100 text-violet-700',
};

const BLOOD_STATUS_OPTIONS = [
    { value: '', label: 'All blood statuses' },
    { value: 'pending', label: 'Pending' },
    { value: 'scheduled', label: 'Scheduled' },
    { value: 'sample_collected', label: 'Sample collected' },
    { value: 'processing', label: 'Processing' },
    { value: 'completed', label: 'Completed' },
    { value: 'analyzed', label: 'Analyzed' },
];

const ORDER_STATUS_OPTIONS = [
    { value: '', label: 'All order statuses' },
    { value: 'NEW', label: 'New' },
    { value: 'IN_PROCESSING', label: 'Processing' },
    { value: 'READY_FOR_PICKUP', label: 'Ready for pickup' },
    { value: 'SHIPPED', label: 'Shipped' },
    { value: 'DELIVERED', label: 'Delivered' },
    { value: 'pending', label: 'Pending' },
    { value: 'failed', label: 'Failed' },
];

type UserSortKey = 'name' | 'status' | 'order' | 'amount' | 'created' | 'age' | 'unread';

const USER_SORT_OPTIONS: { value: UserSortKey; label: string }[] = [
    { value: 'created', label: 'Joined date' },
    { value: 'name', label: 'Name' },
    { value: 'status', label: 'Journey stage' },
    { value: 'order', label: 'Latest order date' },
    { value: 'amount', label: 'Latest order amount' },
    { value: 'age', label: 'Age' },
    { value: 'unread', label: 'Unread first' },
];

const YES_NO_OPTIONS = (yes: string, no: string) => [
    { value: 'all', label: 'Any' },
    { value: 'yes', label: yes },
    { value: 'no', label: no },
];

const ONBOARDED_OPTIONS = YES_NO_OPTIONS('Onboarded', 'Not onboarded');
const QUIZ_OPTIONS = YES_NO_OPTIONS('Quiz done', 'Quiz not done');
const HAS_ORDERS_OPTIONS = YES_NO_OPTIONS('Has ordered', 'Never ordered');
const STUCK_OPTIONS = YES_NO_OPTIONS('Stuck in questionnaire', 'Not stuck');

const GENDER_OPTIONS = [
    { value: 'all', label: 'Any gender' },
    { value: 'male', label: 'Male' },
    { value: 'female', label: 'Female' },
    { value: 'other', label: 'Other' },
];

const UNREAD_OPTIONS = [
    { value: 'all', label: 'Read and unread' },
    { value: 'unread', label: 'Unread only' },
    { value: 'read', label: 'Read only' },
];

const labelOf = (opts: { value: string; label: string }[], v: string) =>
    opts.find((o) => o.value === v)?.label ?? v;

function todayISO() {
    return new Date().toISOString().slice(0, 10);
}

function formatDateLabel(iso: string) {
    return new Date(`${iso}T00:00:00`).toLocaleDateString('en-IN', {
        day: 'numeric', month: 'short', year: 'numeric',
    });
}

function Badge({ label, colorClass }: { label: string; colorClass: string }) {
    return (
        <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${colorClass}`}>
            {label}
        </span>
    );
}

export default function AdminUsersPage() {
    const [users, setUsers] = useState<User[]>([]);
    const [pagination, setPagination] = useState<Pagination | null>(null);
    const [page, setPage] = useState(1);
    const [search, setSearch] = useState('');
    const [searchInput, setSearchInput] = useState('');
    const [journeyStatusFilter, setJourneyStatusFilter] = useState('');
    const [stage, setStage] = useState('');
    const [bloodStatusFilter, setBloodStatusFilter] = useState('');
    const [orderStatusFilter, setOrderStatusFilter] = useState('');
    const [sort, setSort] = useState<SortState<UserSortKey>>({ key: 'created', dir: 'desc' });
    const [panelOpen, setPanelOpen] = useState(false);
    const [onboarded, setOnboarded] = useState('all');
    const [quiz, setQuiz] = useState('all');
    const [gender, setGender] = useState('all');
    const [unread, setUnread] = useState('all');
    const [hasOrders, setHasOrders] = useState('all');
    const [stuck, setStuck] = useState('all');
    const [ageMin, setAgeMin] = useState('');
    const [ageMax, setAgeMax] = useState('');
    const [startDateInput, setStartDateInput] = useState('');
    const [endDateInput, setEndDateInput] = useState('');
    const [startDate, setStartDate] = useState('');
    const [endDate, setEndDate] = useState('');
    const [showDateFilter, setShowDateFilter] = useState(false);
    const [loading, setLoading] = useState(true);
    const [waModal, setWaModal] = useState<{ name: string; phone: string } | null>(null);
    const [questionnaireUser, setQuestionnaireUser] = useState<User | null>(null);
    const [deleteTarget, setDeleteTarget] = useState<User | null>(null);
    const [deletingUserId, setDeletingUserId] = useState<string | null>(null);
    const [actionError, setActionError] = useState<string | null>(null);
    const [actionSuccess, setActionSuccess] = useState<string | null>(null);
    const [exporting, setExporting] = useState(false);

    // One place that turns the filter state into query params, so the table and the export can
    // never drift apart — an export that quietly ignored half the filters was the easy bug here.
    const buildParams = useCallback((overrides: Record<string, string> = {}) => {
        const params = new URLSearchParams({ page: String(page), limit: '20' });
        if (search) params.set('search', search);
        if (journeyStatusFilter) params.set('journeyStatus', journeyStatusFilter);
        if (stage) params.set('stage', stage);
        if (bloodStatusFilter) params.set('bloodStatus', bloodStatusFilter);
        if (orderStatusFilter) params.set('orderStatus', orderStatusFilter);
        if (startDate) params.set('startDate', startDate);
        if (endDate) params.set('endDate', endDate);
        if (onboarded !== 'all') params.set('onboarded', onboarded);
        if (quiz !== 'all') params.set('quiz', quiz);
        if (gender !== 'all') params.set('gender', gender);
        if (unread !== 'all') params.set('unread', unread);
        if (hasOrders !== 'all') params.set('hasOrders', hasOrders);
        if (stuck !== 'all') params.set('stuck', stuck);
        if (ageMin) params.set('ageMin', ageMin);
        if (ageMax) params.set('ageMax', ageMax);
        params.set('sort', sort.key);
        params.set('dir', sort.dir);
        for (const [k, v] of Object.entries(overrides)) params.set(k, v);
        return params;
    }, [page, search, journeyStatusFilter, stage, bloodStatusFilter, orderStatusFilter, startDate,
        endDate, onboarded, quiz, gender, unread, hasOrders, stuck, ageMin, ageMax, sort]);

    const fetchUsers = useCallback(async () => {
        setLoading(true);
        const res = await fetch(`/api/admin/users?${buildParams()}`);
        const data = await res.json();
        setUsers(data.users || []);
        setPagination(data.pagination || null);
        setLoading(false);
    }, [buildParams]);

    useEffect(() => { fetchUsers(); }, [fetchUsers]);

    function handleRowOpen(user: User) {
        if (user.isOpened === false) {
            setUsers((prev) =>
                prev.map((row) => (row.id === user.id ? { ...row, isOpened: true } : row)),
            );
            void markAdminItemOpened('user', user.id);
        }
    }

    function handleSearch(e: React.FormEvent) {
        e.preventDefault();
        setPage(1);
        setSearch(searchInput);
    }

    function applyDateFilter() {
        setPage(1);
        setStartDate(startDateInput);
        setEndDate(endDateInput);
    }

    function clearDateFilter() {
        setPage(1);
        setStartDateInput('');
        setEndDateInput('');
        setStartDate('');
        setEndDate('');
    }

    function clearAllFilters() {
        setJourneyStatusFilter('');
        setStage('');
        setBloodStatusFilter('');
        setOrderStatusFilter('');
        setSearch('');
        setSearchInput('');
        setOnboarded('all');
        setQuiz('all');
        setGender('all');
        setUnread('all');
        setHasOrders('all');
        setStuck('all');
        setAgeMin('');
        setAgeMax('');
        clearDateFilter();
        setPage(1);
    }

    /** Every panel filter sets state and returns to page 1 — pagination is meaningless after a filter change. */
    const onPanel = (set: (v: string) => void) => (v: string) => { set(v); setPage(1); };

    const activeFilters: ActiveFilter[] = [
        search && {
            key: 'search',
            label: 'Search',
            value: search,
            onClear: () => { setSearch(''); setSearchInput(''); setPage(1); },
        },
        stage && {
            key: 'stage',
            label: 'Stage',
            value: ADMIN_STAGE_LABELS[stage as AdminStage] ?? stage,
            onClear: () => { setStage(''); setPage(1); },
        },
        journeyStatusFilter && {
            key: 'journey',
            label: 'Journey',
            value: journeyStatusLabel(journeyStatusFilter) || journeyStatusFilter,
            onClear: () => { setJourneyStatusFilter(''); setPage(1); },
        },
        bloodStatusFilter && {
            key: 'blood',
            label: 'Blood',
            value:
                BLOOD_STATUS_OPTIONS.find((o) => o.value === bloodStatusFilter)?.label ??
                bloodStatusFilter,
            onClear: () => { setBloodStatusFilter(''); setPage(1); },
        },
        orderStatusFilter && {
            key: 'order',
            label: 'Order',
            value:
                ORDER_STATUS_OPTIONS.find((o) => o.value === orderStatusFilter)?.label ??
                orderStatusFilter,
            onClear: () => { setOrderStatusFilter(''); setPage(1); },
        },
        (startDate || endDate) && {
            key: 'joined',
            label: 'Joined',
            value: `${startDate ? formatDateLabel(startDate) : 'Any'} – ${endDate ? formatDateLabel(endDate) : 'Any'}`,
            onClear: clearDateFilter,
        },
        onboarded !== 'all' && {
            key: 'onboarded', label: 'Onboarding', value: labelOf(ONBOARDED_OPTIONS, onboarded),
            onClear: () => { setOnboarded('all'); setPage(1); },
        },
        quiz !== 'all' && {
            key: 'quiz', label: 'Quiz', value: labelOf(QUIZ_OPTIONS, quiz),
            onClear: () => { setQuiz('all'); setPage(1); },
        },
        gender !== 'all' && {
            key: 'gender', label: 'Gender', value: labelOf(GENDER_OPTIONS, gender),
            onClear: () => { setGender('all'); setPage(1); },
        },
        unread !== 'all' && {
            key: 'unread', label: 'Read state', value: labelOf(UNREAD_OPTIONS, unread),
            onClear: () => { setUnread('all'); setPage(1); },
        },
        hasOrders !== 'all' && {
            key: 'hasOrders', label: 'Orders', value: labelOf(HAS_ORDERS_OPTIONS, hasOrders),
            onClear: () => { setHasOrders('all'); setPage(1); },
        },
        stuck !== 'all' && {
            key: 'stuck', label: 'Questionnaire', value: labelOf(STUCK_OPTIONS, stuck),
            onClear: () => { setStuck('all'); setPage(1); },
        },
        (ageMin || ageMax) && {
            key: 'age', label: 'Age', value: `${ageMin || 'Any'}–${ageMax || 'Any'}`,
            onClear: () => { setAgeMin(''); setAgeMax(''); setPage(1); },
        },
    ].filter(Boolean) as ActiveFilter[];

    async function handleExport() {
        if (exporting) return;
        setExporting(true);
        try {
            const params = buildParams({ page: '1', limit: '10000' });
            const res = await fetch(`/api/admin/users?${params}`);
            const data = await res.json();
            const { exportUsersExcel } = await import('../adminExportExcel');
            await exportUsersExcel(data.users || []);
        } finally {
            setExporting(false);
        }
    }

    async function handleDeleteUser() {
        if (!deleteTarget) return;
        setActionError(null);
        setActionSuccess(null);
        setDeletingUserId(deleteTarget.id);
        try {
            const res = await fetch(`/api/admin/users?id=${encodeURIComponent(deleteTarget.id)}`, {
                method: 'DELETE',
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) {
                throw new Error(data?.error || 'Could not delete user.');
            }
            setActionSuccess(`Deleted ${deleteTarget.name} (${deleteTarget.phoneNumber}).`);
            setDeleteTarget(null);
            await fetchUsers();
        } catch (err: unknown) {
            setActionError(err instanceof Error ? err.message : 'Could not delete user.');
        } finally {
            setDeletingUserId(null);
        }
    }

    return (
        <div className="space-y-6 max-w-7xl">
            {questionnaireUser && (
                <UserQuestionnaireModal
                    userId={questionnaireUser.id}
                    userName={questionnaireUser.name}
                    onClose={() => setQuestionnaireUser(null)}
                />
            )}

            {waModal && (
                <WhatsAppModal
                    userName={waModal.name}
                    userPhone={waModal.phone}
                    onClose={() => setWaModal(null)}
                />
            )}
            {deleteTarget && (
                <div
                    className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45 backdrop-blur-[2px]"
                    onClick={() => {
                        if (deletingUserId !== deleteTarget.id) setDeleteTarget(null);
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
                                <h3 className="text-base font-semibold text-slate-900">Delete user permanently?</h3>
                                <p className="text-sm text-slate-500 mt-1">
                                    This will remove <span className="font-medium text-slate-700">{deleteTarget.name}</span> and all linked records.
                                </p>
                                <p className="text-xs text-slate-400 mt-1">{deleteTarget.phoneNumber}</p>
                            </div>
                        </div>
                        <div className="mt-5 flex items-center justify-end gap-2">
                            <button
                                type="button"
                                onClick={() => setDeleteTarget(null)}
                                disabled={deletingUserId === deleteTarget.id}
                                className="px-3.5 py-2 text-sm font-medium text-slate-600 bg-white border border-slate-200 rounded-xl hover:bg-slate-50 transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
                            >
                                Cancel
                            </button>
                            <button
                                type="button"
                                onClick={handleDeleteUser}
                                disabled={deletingUserId === deleteTarget.id}
                                className="px-3.5 py-2 text-sm font-semibold text-white bg-red-600 hover:bg-red-500 rounded-xl transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
                            >
                                {deletingUserId === deleteTarget.id ? 'Deleting...' : 'Delete user'}
                            </button>
                        </div>
                    </div>
                </div>
            )}
            <div className="flex items-center justify-between gap-4 flex-wrap">
                <div>
                    <h1 className="text-2xl font-bold text-slate-900">Users</h1>
                    <p className="text-slate-500 text-sm mt-1">
                        {pagination ? `${pagination.total} total users` : ''}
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
                    <Dropdown
                        value={stage}
                        onChange={(v) => { setStage(v); setPage(1); }}
                        options={ADMIN_STAGE_OPTIONS}
                        className="w-64"
                        searchable
                    />
                    <Dropdown value={journeyStatusFilter} onChange={v => { setJourneyStatusFilter(v); setPage(1); }} options={JOURNEY_STATUS_OPTIONS} className="w-48" />
                    <Dropdown value={bloodStatusFilter} onChange={v => { setBloodStatusFilter(v); setPage(1); }} options={BLOOD_STATUS_OPTIONS} className="w-44" />
                    <Dropdown value={orderStatusFilter} onChange={v => { setOrderStatusFilter(v); setPage(1); }} options={ORDER_STATUS_OPTIONS} className="w-44" />
                    <FilterToggle
                        open={panelOpen}
                        onToggle={() => setPanelOpen((v) => !v)}
                        activeCount={activeFilters.length}
                    />
                    <button
                        type="button"
                        onClick={() => setShowDateFilter((v) => !v)}
                        className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-sm font-medium transition-colors cursor-pointer ${
                            startDate || endDate
                                ? 'border-teal-300 bg-teal-50 text-teal-700 hover:bg-teal-100'
                                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:border-slate-300'
                        }`}
                    >
                        <CalendarRange size={14} />
                        {startDate || endDate
                            ? `${startDate ? formatDateLabel(startDate) : 'Any'} – ${endDate ? formatDateLabel(endDate) : 'Any'}`
                            : 'Joined date'}
                    </button>
                    {(startDate || endDate) && (
                        <button
                            type="button"
                            onClick={clearDateFilter}
                            title="Clear date filter"
                            className="p-2 rounded-xl border border-slate-200 text-slate-400 hover:text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
                        >
                            <X size={14} />
                        </button>
                    )}
                    <button
                        onClick={handleExport}
                        disabled={exporting}
                        className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 text-sm font-medium text-slate-600 bg-white hover:bg-slate-50 hover:border-slate-300 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                        <FileDown size={14} className={exporting ? 'animate-bounce' : ''} />
                        {exporting ? 'Generating…' : 'Export Excel'}
                    </button>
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
                        className="px-4 py-2 text-sm font-medium bg-teal-500 hover:bg-teal-400 text-white rounded-xl transition-colors cursor-pointer"
                    >
                        Search
                    </button>
                    {search && (
                        <button
                            type="button"
                            onClick={() => { setSearch(''); setSearchInput(''); setPage(1); }}
                            className="px-3 py-2 text-sm text-slate-500 hover:text-slate-800 bg-white border border-slate-200 rounded-xl transition-colors cursor-pointer"
                        >
                            Clear
                        </button>
                    )}
                </form>

                {showDateFilter && (
                    <div className="w-full flex items-end gap-3 flex-wrap rounded-2xl border border-slate-200 bg-white px-4 py-3.5">
                        <div className="flex flex-col gap-1">
                            <label className="text-xs font-medium text-slate-500">Joined from</label>
                            <input
                                type="date"
                                value={startDateInput}
                                max={endDateInput || todayISO()}
                                onChange={(e) => setStartDateInput(e.target.value)}
                                className="px-3 py-2 text-sm bg-white border border-slate-200 rounded-xl text-slate-600 focus:outline-none focus:border-teal-400 focus:ring-1 focus:ring-teal-400/30"
                            />
                        </div>
                        <div className="flex flex-col gap-1">
                            <label className="text-xs font-medium text-slate-500">Joined until</label>
                            <input
                                type="date"
                                value={endDateInput}
                                min={startDateInput || undefined}
                                max={todayISO()}
                                onChange={(e) => setEndDateInput(e.target.value)}
                                className="px-3 py-2 text-sm bg-white border border-slate-200 rounded-xl text-slate-600 focus:outline-none focus:border-teal-400 focus:ring-1 focus:ring-teal-400/30"
                            />
                        </div>
                        <button
                            type="button"
                            onClick={applyDateFilter}
                            disabled={
                                (!startDateInput && !endDateInput) ||
                                (!!startDateInput && !!endDateInput && startDateInput > endDateInput)
                            }
                            className="px-4 py-2 text-sm font-medium bg-teal-500 hover:bg-teal-400 text-white rounded-xl transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                        >
                            Apply
                        </button>
                        <button
                            type="button"
                            onClick={clearDateFilter}
                            className="px-3.5 py-2 text-sm text-slate-500 hover:text-slate-800 bg-white border border-slate-200 rounded-xl transition-colors cursor-pointer"
                        >
                            Reset
                        </button>
                        <p className="text-xs text-slate-400 ml-auto self-center">
                            Leave one side empty for an open-ended range.
                        </p>
                    </div>
                )}
            </div>

            <FilterPanel open={panelOpen} onReset={clearAllFilters}>
                <FilterField label="Onboarding">
                    <Dropdown value={onboarded} onChange={onPanel(setOnboarded)} options={ONBOARDED_OPTIONS} />
                </FilterField>
                <FilterField label="Questionnaire">
                    <Dropdown value={quiz} onChange={onPanel(setQuiz)} options={QUIZ_OPTIONS} />
                </FilterField>
                <FilterField label="Stuck in quiz">
                    <Dropdown value={stuck} onChange={onPanel(setStuck)} options={STUCK_OPTIONS} />
                </FilterField>
                <FilterField label="Orders">
                    <Dropdown value={hasOrders} onChange={onPanel(setHasOrders)} options={HAS_ORDERS_OPTIONS} />
                </FilterField>
                <FilterField label="Gender">
                    <Dropdown value={gender} onChange={onPanel(setGender)} options={GENDER_OPTIONS} />
                </FilterField>
                <FilterField label="Read state">
                    <Dropdown value={unread} onChange={onPanel(setUnread)} options={UNREAD_OPTIONS} />
                </FilterField>
                <FilterField label="Age from">
                    <input
                        type="number"
                        min={0}
                        max={120}
                        value={ageMin}
                        placeholder="Any"
                        onChange={(e) => { setAgeMin(e.target.value); setPage(1); }}
                        className="px-3 py-2 text-sm bg-white border border-slate-200 rounded-xl text-slate-600 focus:outline-none focus:border-teal-400"
                    />
                </FilterField>
                <FilterField label="Age until">
                    <input
                        type="number"
                        min={0}
                        max={120}
                        value={ageMax}
                        placeholder="Any"
                        onChange={(e) => { setAgeMax(e.target.value); setPage(1); }}
                        className="px-3 py-2 text-sm bg-white border border-slate-200 rounded-xl text-slate-600 focus:outline-none focus:border-teal-400"
                    />
                </FilterField>
                <FilterField label="Sort by" className="col-span-2">
                    <SortMenu
                        sort={sort}
                        onSort={(n) => { setSort(n); setPage(1); }}
                        options={USER_SORT_OPTIONS}
                    />
                </FilterField>
            </FilterPanel>

            <ActiveFilters
                filters={activeFilters}
                onClearAll={clearAllFilters}
                resultCount={pagination?.total}
            />

            <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
                <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                        <thead>
                            <tr className="border-b border-slate-100 bg-slate-50/50">
                                <SortableTh label="User" sortKey="name" sort={sort} onSort={(n) => { setSort(n); setPage(1); }} className="pl-5" />
                                <SortableTh label="Profile" sort={sort} onSort={setSort} />
                                <SortableTh label="Status" sort={sort} onSort={setSort} />
                                <SortableTh label="Q stuck at" sort={sort} onSort={setSort} />
                                <SortableTh label="Latest Order" sortKey="order" sort={sort} onSort={(n) => { setSort(n); setPage(1); }} defaultDir="desc" />
                                <SortableTh label="Blood Test" sort={sort} onSort={setSort} />
                                <SortableTh label="Journey" sortKey="status" sort={sort} onSort={(n) => { setSort(n); setPage(1); }} />
                                <SortableTh label="Joined" sortKey="created" sort={sort} onSort={(n) => { setSort(n); setPage(1); }} defaultDir="desc" />
                                <th className="px-4 py-3.5" />
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-50">
                            {loading ? (
                                Array.from({ length: 8 }).map((_, i) => (
                                    <tr key={i}>
                                        {Array.from({ length: 9 }).map((_, j) => (
                                            <td key={j} className="px-5 py-4">
                                                <div className="h-4 bg-slate-100 rounded animate-pulse" />
                                            </td>
                                        ))}
                                    </tr>
                                ))
                            ) : users.length === 0 ? (
                                <EmptyRow
                                    colSpan={9}
                                    hasFilters={activeFilters.length > 0}
                                    emptyLabel="users"
                                    onClearAll={clearAllFilters}
                                />
                            ) : (
                                users.map((user) => (
                                    <tr
                                        key={user.id}
                                        onClick={() => handleRowOpen(user)}
                                        className={`hover:bg-slate-50/50 transition-colors cursor-pointer ${user.isOpened === false ? 'bg-blue-50/40' : ''}`}
                                    >
                                        <td className="px-5 py-4">
                                            <div className="flex items-center gap-3">
                                                {user.isOpened === false && (
                                                    <span className="w-1.5 h-1.5 rounded-full bg-blue-500 shrink-0" title="Unread" />
                                                )}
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
                                        <td className="px-4 py-4 max-w-[11rem]">
                                            {user.stuckQuestionnairePage ? (
                                                <div className="min-w-0">
                                                    <p className="text-xs font-medium text-amber-800 truncate" title={user.stuckQuestionnaireLabel || user.stuckQuestionnairePage.title}>
                                                        {user.stuckQuestionnairePage.title}
                                                    </p>
                                                    {user.stuckQuestionnairePage.started && (
                                                        <p className="text-[11px] text-slate-400 mt-0.5">
                                                            {user.stuckQuestionnairePage.percent}% done
                                                        </p>
                                                    )}
                                                </div>
                                            ) : (
                                                <span className="text-slate-300 text-xs">—</span>
                                            )}
                                        </td>
                                        <td className="px-4 py-4">
                                            {user.latestOrder ? (
                                                <Badge
                                                    label={user.latestOrder.status.replace(/_/g, ' ')}
                                                    colorClass={ORDER_STATUS_COLORS[user.latestOrder.status] || 'bg-slate-100 text-slate-600'}
                                                />
                                            ) : (
                                                <span className="text-slate-300 text-xs">—</span>
                                            )}
                                        </td>
                                        <td className="px-4 py-4">
                                            {user.latestBloodReport ? (
                                                <Badge
                                                    label={user.latestBloodReport.status.replace(/_/g, ' ')}
                                                    colorClass={BLOOD_STATUS_COLORS[user.latestBloodReport.status] || 'bg-slate-100 text-slate-600'}
                                                />
                                            ) : (
                                                <span className="text-slate-300 text-xs">—</span>
                                            )}
                                        </td>
                                        <td className="px-4 py-4">
                                            {user.journeyStatus ? (
                                                <Badge
                                                    label={user.adminStageLabel || user.journeyStatusLabel || journeyStatusLabel(user.journeyStatus)}
                                                    colorClass={journeyStatusColor(user.journeyStatus)}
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
                                                type="button"
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    setQuestionnaireUser(user);
                                                }}
                                                className="inline-flex items-center gap-1.5 px-3 py-1.5 mr-1 text-xs font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer"
                                                title="View saved questionnaire answers"
                                            >
                                                <ClipboardList size={13} />
                                                Questionnaire
                                            </button>
                                            <button
                                                type="button"
                                                onClick={async () => {
                                                    try {
                                                        const res = await fetch(`/api/admin/impersonate/${user.id}`, { method: 'POST' });
                                                        if (!res.ok) throw new Error('Failed');
                                                        const { token } = await res.json();
                                                        window.open(`/api/admin/impersonate/go?token=${encodeURIComponent(token)}`, '_blank');
                                                    } catch {
                                                        setActionError('Could not impersonate user.');
                                                    }
                                                }}
                                                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-blue-600 bg-blue-50 hover:bg-blue-100 rounded-lg transition-colors cursor-pointer"
                                            >
                                                <LogIn size={13} />
                                                Impersonate
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    setActionError(null);
                                                    setActionSuccess(null);
                                                    setDeleteTarget(user);
                                                }}
                                                disabled={deletingUserId === user.id}
                                                className="ml-1 p-1.5 text-red-500 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                                                title="Delete user"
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
                    <div className="px-5 py-4 border-t border-slate-100 flex items-center justify-between">
                        <p className="text-xs text-slate-400">
                            Showing {(pagination.page - 1) * pagination.limit + 1}–
                            {Math.min(pagination.page * pagination.limit, pagination.total)} of {pagination.total}
                        </p>
                        <div className="flex items-center gap-2">
                            <button
                                onClick={() => setPage((p) => Math.max(1, p - 1))}
                                disabled={page === 1}
                                className="p-1.5 rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-50 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                            >
                                <ChevronLeft size={15} />
                            </button>
                            <span className="text-sm text-slate-600 font-medium">{page} / {pagination.pages}</span>
                            <button
                                onClick={() => setPage((p) => Math.min(pagination.pages, p + 1))}
                                disabled={page === pagination.pages}
                                className="p-1.5 rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-50 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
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
