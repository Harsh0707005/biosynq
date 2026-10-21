'use client';

import { useEffect, useState, useCallback, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { ChevronLeft, ChevronRight, ExternalLink, RefreshCw, TestTube, Calendar, MessageCircle, Upload, Send, FileDown, Copy, Check } from 'lucide-react';
import Dropdown from '@/components/admin/Dropdown';
import WhatsAppModal from '@/components/admin/WhatsAppModal';
import { markAdminItemOpened, requestAdminBadgesRefresh } from '@/lib/admin/markOpenedClient';

interface BloodTestReport {
    id: string;
    userId: string;
    /** Latest IPD for this user, or null when none has been generated yet. */
    ipdId: string | null;
    userName: string;
    userPhone: string;
    userAge?: number | null;
    userGender?: string | null;
    reportType: 'uploaded' | 'thyrocare';
    status: string;
    notes: string | null;
    bookingSource: string | null;
    collectionAddress: string | null;
    requestedDate: string | null;
    requestedTime: string | null;
    appointmentId: string | null;
    appointmentDate: string | null;
    sampleCollectedAt: string | null;
    completedAt: string | null;
    fileUrl: string | null;
    paymentType: string | null;
    isOpened?: boolean;
    createdAt: string;
}

interface Pagination { total: number; page: number; limit: number; pages: number; }

const STATUS_COLORS: Record<string, string> = {
    pending: 'bg-orange-100 text-orange-700 border-orange-200',
    scheduled: 'bg-blue-100 text-blue-700 border-blue-200',
    sample_collected: 'bg-violet-100 text-violet-700 border-violet-200',
    processing: 'bg-slate-100 text-slate-700 border-slate-200',
    completed: 'bg-green-100 text-green-700 border-green-200',
    analyzed: 'bg-teal-100 text-teal-700 border-teal-200',
    cancelled: 'bg-rose-100 text-rose-700 border-rose-200',
};

const NEXT_STATUSES: Record<string, string[]> = {
    pending: ['scheduled', 'sample_collected'],
    scheduled: ['sample_collected'],
    sample_collected: ['processing'],
    processing: ['completed'],
    completed: ['analyzed'],
    analyzed: [],
    cancelled: [],
};

/** Active/schedulable Thyrocare bookings that admins can soft-cancel. */
const CANCELLABLE_STATUSES = new Set(['pending', 'scheduled', 'sample_collected', 'processing']);

const STATUS_OPTIONS = [
    { value: '', label: 'All statuses' },
    { value: 'pending', label: 'Pending' },
    { value: 'scheduled', label: 'Scheduled' },
    { value: 'sample_collected', label: 'Sample collected' },
    { value: 'processing', label: 'Processing' },
    { value: 'completed', label: 'Completed' },
    { value: 'analyzed', label: 'Analyzed' },
    { value: 'cancelled', label: 'Cancelled' },
];

function fmt(date: string | null) {
    if (!date) return '—';
    return new Date(date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

function fmtDateTime(date: string | null) {
    if (!date) return '—';
    const d = new Date(date);
    const datePart = d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
    const timePart = d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true });
    return `${datePart}, ${timePart}`;
}

function toLocalDatetimeInput(isoDate: string) {
    const d = new Date(isoDate);
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

// Inline date+time picker cell
function AppointmentCell({ report, onSave }: { report: BloodTestReport; onSave: (id: string, date: string) => Promise<void> }) {
    const [editing, setEditing] = useState(false);
    const [value, setValue] = useState(
        report.appointmentDate ? toLocalDatetimeInput(report.appointmentDate) : ''
    );
    const [saving, setSaving] = useState(false);
    const inputRef = useRef<HTMLInputElement>(null);

    async function handleSave() {
        if (!value) return;
        setSaving(true);
        await onSave(report.id, new Date(value).toISOString());
        setSaving(false);
        setEditing(false);
    }

    if (editing) {
        return (
            <div className="flex items-center gap-1.5">
                <input
                    ref={inputRef}
                    type="datetime-local"
                    value={value}
                    onChange={(e) => setValue(e.target.value)}
                    className="text-xs border border-slate-200 rounded-lg px-2 py-1 focus:outline-none focus:border-teal-400 w-40"
                    autoFocus
                />
                <button
                    onClick={handleSave}
                    disabled={saving || !value}
                    className="px-2 py-1 text-xs font-medium text-white bg-teal-500 hover:bg-teal-600 disabled:opacity-50 rounded-lg transition-colors"
                >
                    {saving ? '…' : 'Set'}
                </button>
                <button onClick={() => setEditing(false)} className="px-2 py-1 text-xs text-slate-400 hover:text-slate-700">✕</button>
            </div>
        );
    }

    return (
        <button
            onClick={() => setEditing(true)}
            className="flex items-center gap-1 text-xs text-slate-500 hover:text-teal-600 group"
            title="Set appointment date & time"
        >
            {report.appointmentDate ? (
                <span className="whitespace-nowrap">{fmtDateTime(report.appointmentDate)}</span>
            ) : (
                <span className="text-slate-300 group-hover:text-teal-500">+ Set date & time</span>
            )}
            <Calendar size={11} className="opacity-0 group-hover:opacity-100 transition-opacity text-teal-500" />
        </button>
    );
}

function AddressCopyButton({ text }: { text: string }) {
    const [copied, setCopied] = useState(false);
    return (
        <button
            type="button"
            onClick={async (e) => {
                e.stopPropagation();
                try {
                    await navigator.clipboard.writeText(text);
                    setCopied(true);
                    setTimeout(() => setCopied(false), 1500);
                } catch {
                    // Clipboard may be unavailable in insecure contexts
                }
            }}
            className="inline-flex items-center gap-1 shrink-0 px-1.5 py-0.5 text-[11px] font-medium text-slate-500 hover:text-teal-700 hover:bg-teal-50 border border-transparent hover:border-teal-100 rounded-md transition-colors"
            title="Copy address"
        >
            {copied ? (
                <>
                    <Check size={11} className="text-teal-600" />
                    <span className="text-teal-600">Copied</span>
                </>
            ) : (
                <Copy size={11} />
            )}
        </button>
    );
}

function UploadReportCell({ report, onRefresh }: { report: BloodTestReport; onRefresh: () => void }) {
    const [uploading, setUploading] = useState(false);
    const [sendingWA, setSendingWA] = useState(false);
    const fileRef = useRef<HTMLInputElement>(null);

    async function handleFile(e: React.ChangeEvent<HTMLInputElement>) {
        const file = e.target.files?.[0];
        if (!file) return;
        setUploading(true);
        const fd = new FormData();
        fd.append('file', file);
        try {
            const res = await fetch(`/api/admin/blood-tests/${report.id}/upload`, { method: 'POST', body: fd });
            if (!res.ok) {
                const err = await res.json().catch(() => ({}));
                alert(err.error || 'Upload failed');
                return;
            }
            onRefresh();
        } finally {
            setUploading(false);
            if (fileRef.current) fileRef.current.value = '';
        }
    }

    async function handleSendWA() {
        setSendingWA(true);
        try {
            const res = await fetch(`/api/admin/blood-tests/${report.id}/send-report`, { method: 'POST' });
            if (!res.ok) {
                const err = await res.json().catch(() => ({}));
                alert(err.error || 'Failed to send WhatsApp message');
                return;
            }
            alert('Report link sent to user via WhatsApp ✅');
        } finally {
            setSendingWA(false);
        }
    }

    return (
        <div className="flex items-center gap-1.5 flex-wrap">
            <input
                ref={fileRef}
                type="file"
                accept=".pdf,.jpg,.jpeg,.png,.webp"
                className="hidden"
                onChange={handleFile}
            />
            {report.fileUrl ? (
                <>
                    <a
                        href={report.fileUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-teal-700 bg-teal-50 hover:bg-teal-100 border border-teal-100 rounded-lg transition-colors whitespace-nowrap"
                        title="Open report (S3)"
                    >
                        <ExternalLink size={12} />
                        Report
                    </a>
                    <button
                        onClick={() => fileRef.current?.click()}
                        disabled={uploading}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-600 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg transition-colors whitespace-nowrap disabled:opacity-50"
                        title="Replace uploaded report"
                    >
                        <Upload size={11} />
                        {uploading ? 'Uploading…' : 'Replace'}
                    </button>
                    <button
                        onClick={handleSendWA}
                        disabled={sendingWA}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-green-700 bg-green-50 hover:bg-green-100 border border-green-200 rounded-lg transition-colors whitespace-nowrap disabled:opacity-50"
                        title="Send report link to user via WhatsApp"
                    >
                        <Send size={11} />
                        {sendingWA ? 'Sending…' : 'Send to WA'}
                    </button>
                </>
            ) : (
                <button
                    onClick={() => fileRef.current?.click()}
                    disabled={uploading}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-orange-700 bg-orange-50 hover:bg-orange-100 border border-orange-200 rounded-lg transition-colors whitespace-nowrap disabled:opacity-50"
                    title="Upload blood report received from Thyrocare"
                >
                    <Upload size={11} />
                    {uploading ? 'Uploading…' : 'Upload Report'}
                </button>
            )}
        </div>
    );
}

export default function AdminBloodTestsPage() {
    const router = useRouter();
    const [reports, setReports] = useState<BloodTestReport[]>([]);
    const [pagination, setPagination] = useState<Pagination | null>(null);
    const [page, setPage] = useState(1);
    const [statusFilter, setStatusFilter] = useState('');
    const [search, setSearch] = useState('');
    const [searchInput, setSearchInput] = useState('');
    const [loading, setLoading] = useState(true);
    const [updatingId, setUpdatingId] = useState<string | null>(null);
    const [confirmCancelId, setConfirmCancelId] = useState<string | null>(null);
    const [waModal, setWaModal] = useState<{ name: string; phone: string } | null>(null);
    const [exporting, setExporting] = useState(false);
    const [thyrocarePriceInr, setThyrocarePriceInr] = useState(1200);
    const [thyrocarePriceInput, setThyrocarePriceInput] = useState('1200');
    const [savingPrice, setSavingPrice] = useState(false);

    const fetchReports = useCallback(async () => {
        setLoading(true);
        const params = new URLSearchParams({ page: String(page), limit: '20' });
        if (statusFilter) params.set('status', statusFilter);
        if (search) params.set('search', search);
        const res = await fetch(`/api/admin/blood-tests?${params}`);
        const data = await res.json();
        setReports(data.reports || []);
        setPagination(data.pagination || null);
        setLoading(false);
    }, [page, statusFilter, search]);

    useEffect(() => { fetchReports(); }, [fetchReports]);

    function handleSearch(e: React.FormEvent) {
        e.preventDefault();
        setPage(1);
        setSearch(searchInput);
    }

    function handleRowOpen(report: BloodTestReport) {
        if (report.isOpened === false) {
            setReports((prev) =>
                prev.map((row) => (row.id === report.id ? { ...row, isOpened: true } : row)),
            );
            void markAdminItemOpened('bloodTest', report.id);
        }
        if (report.ipdId) router.push(`/admin/ipds/${report.ipdId}`);
    }

    useEffect(() => {
        let cancelled = false;
        (async () => {
            try {
                const res = await fetch('/api/admin/settings/thyrocare-price');
                if (!res.ok) return;
                const data = await res.json();
                if (cancelled) return;
                const price = Number(data?.priceInr);
                if (Number.isFinite(price) && price > 0) {
                    const rounded = Math.round(price);
                    setThyrocarePriceInr(rounded);
                    setThyrocarePriceInput(String(rounded));
                }
            } catch {
                // ignore
            }
        })();
        return () => { cancelled = true; };
    }, []);

    async function handleExport() {
        if (exporting) return;
        setExporting(true);
        try {
            const params = new URLSearchParams({ page: '1', limit: '10000' });
            if (statusFilter) params.set('status', statusFilter);
            if (search) params.set('search', search);
            const res = await fetch(`/api/admin/blood-tests?${params}`);
            const data = await res.json();
            const { exportBloodTestsExcel } = await import('../adminExportExcel');
            await exportBloodTestsExcel(data.reports || []);
        } finally {
            setExporting(false);
        }
    }

    async function updateStatus(reportId: string, newStatus: string) {
        setUpdatingId(reportId);
        try {
            const res = await fetch('/api/admin/blood-tests', {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ reportId, status: newStatus }),
            });
            if (!res.ok) {
                const err = await res.json().catch(() => ({}));
                alert(err.error || 'Failed to update status');
                return;
            }
            setReports((prev) =>
                prev.map((r) => (r.id === reportId ? { ...r, isOpened: true } : r)),
            );
            requestAdminBadgesRefresh();
            await fetchReports();
        } finally {
            setUpdatingId(null);
            setConfirmCancelId(null);
        }
    }

    async function cancelBooking(reportId: string) {
        await updateStatus(reportId, 'cancelled');
    }

    async function setAppointmentDate(reportId: string, date: string) {
        await fetch('/api/admin/blood-tests', {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ reportId, appointmentDate: date }),
        });
        setReports((prev) =>
            prev.map((r) => (r.id === reportId ? { ...r, isOpened: true } : r)),
        );
        requestAdminBadgesRefresh();
        await fetchReports();
    }

    async function saveThyrocarePrice() {
        const requested = Math.round(Number(thyrocarePriceInput));
        if (!Number.isFinite(requested) || requested <= 0) {
            alert('Enter a valid positive price');
            return;
        }
        setSavingPrice(true);
        try {
            const res = await fetch('/api/admin/settings/thyrocare-price', {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ priceInr: requested }),
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) throw new Error(data?.error || 'Failed to update price');
            setThyrocarePriceInr(requested);
            setThyrocarePriceInput(String(requested));
        } catch (e) {
            alert(e instanceof Error ? e.message : 'Failed to update price');
        } finally {
            setSavingPrice(false);
        }
    }

    // Counts across currently loaded page (approximate — for chips)
    const counts = STATUS_OPTIONS.slice(1).reduce<Record<string, number>>((acc, s) => {
        acc[s.value] = reports.filter((r) => r.status === s.value).length;
        return acc;
    }, {});

    return (
        <div className="space-y-5 max-w-7xl">
            {waModal && (
                <WhatsAppModal
                    userName={waModal.name}
                    userPhone={waModal.phone}
                    onClose={() => setWaModal(null)}
                />
            )}

            {/* Header */}
            <div className="flex items-center justify-between gap-4 flex-wrap">
                <div>
                    <h1 className="text-xl font-bold text-slate-900">Blood Tests</h1>
                    <p className="text-slate-400 text-sm mt-0.5">{pagination ? `${pagination.total} total requests` : ''}</p>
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
                        <button type="submit" className="px-3 py-2 text-sm font-medium bg-teal-500 hover:bg-teal-600 text-white rounded-xl transition-colors">Go</button>
                        {search && (
                            <button type="button" onClick={() => { setSearch(''); setSearchInput(''); setPage(1); }} className="px-3 py-2 text-sm text-slate-500 bg-white border border-slate-200 hover:bg-slate-50 rounded-xl transition-colors">Clear</button>
                        )}
                    </form>
                    <Dropdown
                        value={statusFilter}
                        onChange={(v) => { setStatusFilter(v); setPage(1); }}
                        options={STATUS_OPTIONS}
                        className="w-44"
                    />
                    <button
                        onClick={fetchReports}
                        className="p-2 rounded-xl border border-slate-200 text-slate-400 hover:text-slate-700 hover:bg-slate-50 transition-colors"
                    >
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

            <div className="bg-white rounded-2xl border border-slate-100 shadow-sm px-4 py-3 md:px-5 flex flex-wrap items-center gap-x-6 gap-y-3">
                <div className="min-w-[220px] flex flex-wrap items-center gap-x-4 gap-y-2">
                    <div>
                        <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Thyrocare booking price</p>
                        <div className="text-xs text-slate-400 mt-0.5">Shown on user funnel and used during Razorpay booking payment.</div>
                    </div>
                    <div className="flex items-center gap-2">
                        <span className="text-sm text-slate-500">₹</span>
                        <input
                            type="number"
                            min={1}
                            step={1}
                            value={thyrocarePriceInput}
                            onChange={(e) => setThyrocarePriceInput(e.target.value)}
                            className="w-36 px-3 py-2 text-sm bg-white border border-slate-200 rounded-xl focus:outline-none focus:border-teal-400 focus:ring-2 focus:ring-teal-400/10"
                        />
                        <button
                            onClick={saveThyrocarePrice}
                            disabled={savingPrice}
                            className="px-3 py-2 text-sm font-medium bg-teal-500 hover:bg-teal-600 text-white rounded-xl transition-colors disabled:opacity-60"
                        >
                            {savingPrice ? 'Saving…' : 'Save'}
                        </button>
                    </div>
                </div>
                <div className="text-sm text-slate-500">
                    Current: <span className="font-semibold text-slate-800">₹{thyrocarePriceInr}</span>
                </div>
            </div>

            {/* Status chips */}
            <div className="flex flex-wrap gap-2">
                {STATUS_OPTIONS.slice(1).map((s) => (
                    <button
                        key={s.value}
                        onClick={() => { setStatusFilter(statusFilter === s.value ? '' : s.value); setPage(1); }}
                        className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium border transition-all ${
                            statusFilter === s.value
                                ? STATUS_COLORS[s.value]
                                : 'bg-white border-slate-200 text-slate-500 hover:border-slate-300'
                        }`}
                    >
                        {s.label}
                        <span className="font-bold">{counts[s.value] ?? 0}</span>
                    </button>
                ))}
            </div>

            {/* Table */}
            <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
                <div className="overflow-x-auto">
                    <table className="w-full min-w-[900px] text-sm">
                        <thead>
                            <tr className="border-b border-slate-100 bg-slate-50/60">
                                <th className="text-left px-5 py-3 text-xs font-semibold text-slate-400 uppercase tracking-wider">User</th>
                                <th className="text-left px-4 py-3 text-xs font-semibold text-slate-400 uppercase tracking-wider">Type</th>
                                <th className="text-left px-4 py-3 text-xs font-semibold text-slate-400 uppercase tracking-wider min-w-[220px]">Address</th>
                                <th className="text-left px-4 py-3 text-xs font-semibold text-slate-400 uppercase tracking-wider">Status</th>
                                <th className="text-left px-4 py-3 text-xs font-semibold text-slate-400 uppercase tracking-wider">Appointment</th>
                                <th className="text-left px-4 py-3 text-xs font-semibold text-slate-400 uppercase tracking-wider">Sample</th>
                                <th className="text-left px-4 py-3 text-xs font-semibold text-slate-400 uppercase tracking-wider">Completed</th>
                                <th className="text-left px-4 py-3 text-xs font-semibold text-slate-400 uppercase tracking-wider">Requested</th>
                                <th className="text-left px-4 py-3 text-xs font-semibold text-slate-400 uppercase tracking-wider sticky right-0 bg-slate-50 shadow-[-8px_0_8px_-8px_rgba(18,24,38,0.12)]">Actions</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-50">
                            {loading ? (
                                Array.from({ length: 8 }).map((_, i) => (
                                    <tr key={i}>
                                        {Array.from({ length: 9 }).map((_, j) => (
                                            <td key={j} className="px-5 py-4"><div className="h-4 bg-slate-100 rounded animate-pulse" /></td>
                                        ))}
                                    </tr>
                                ))
                            ) : reports.length === 0 ? (
                                <tr>
                                    <td colSpan={9} className="text-center py-16">
                                        <div className="flex flex-col items-center gap-2 text-slate-300">
                                            <TestTube size={28} />
                                            <p className="text-sm">No blood test requests found.</p>
                                        </div>
                                    </td>
                                </tr>
                            ) : (
                                reports.map((r) => (
                                    <tr
                                        key={r.id}
                                        onClick={() => handleRowOpen(r)}
                                        title={r.ipdId ? "Open this user's IPD" : 'No IPD generated for this user yet'}
                                        className={`hover:bg-slate-50/40 transition-colors ${r.ipdId ? 'cursor-pointer' : ''} ${r.isOpened === false ? 'bg-orange-50/40' : ''}`}
                                    >
                                        <td className="px-5 py-3.5">
                                            <div className="flex items-center gap-2.5">
                                                {r.isOpened === false && (
                                                    <span className="w-1.5 h-1.5 rounded-full bg-orange-500 shrink-0" title="Unread" />
                                                )}
                                                <div className="w-7 h-7 rounded-full bg-linear-to-br from-orange-300 to-red-400 flex items-center justify-center text-white text-xs font-bold shrink-0">
                                                    {r.userName.charAt(0).toUpperCase()}
                                                </div>
                                                <div>
                                                    <p className="font-medium text-slate-800 text-sm">{r.userName}</p>
                                                    <p className="text-slate-400 text-xs">{r.userPhone}</p>
                                                    {(r.userAge != null || r.userGender) && (
                                                        <p className="text-slate-400 text-xs">
                                                            {r.userAge != null && <span>{r.userAge}y</span>}
                                                            {r.userAge != null && r.userGender && <span> · </span>}
                                                            {r.userGender && <span className="capitalize">{r.userGender}</span>}
                                                        </p>
                                                    )}
                                                </div>
                                            </div>
                                        </td>
                                        <td className="px-4 py-3.5">
                                            <div className="flex flex-col gap-1">
                                                <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium border w-fit ${
                                                    r.reportType === 'thyrocare' ? 'bg-blue-50 text-blue-600 border-blue-200' : 'bg-slate-50 text-slate-600 border-slate-200'
                                                }`}>
                                                    {r.reportType === 'thyrocare' ? '🧪 Thyrocare' : '📄 Upload'}
                                                </span>
                                                {r.reportType === 'thyrocare' && r.paymentType && (
                                                    <span className={`inline-flex px-2 py-0.5 rounded-full text-[11px] font-semibold border w-fit ${
                                                        r.paymentType === 'prepaid'
                                                            ? 'bg-green-50 text-green-700 border-green-200'
                                                            : 'bg-amber-50 text-amber-700 border-amber-200'
                                                    }`}>
                                                        {r.paymentType === 'prepaid' ? '✓ Prepaid' : '⏳ Postpaid'}
                                                    </span>
                                                )}
                                                {r.appointmentId && <p className="text-xs text-slate-400">#{r.appointmentId}</p>}
                                                {r.bookingSource && (
                                                    <p className="text-[11px] text-slate-400">{r.bookingSource}</p>
                                                )}
                                            </div>
                                        </td>
                                        <td className="px-4 py-3.5" onClick={(e) => e.stopPropagation()}>
                                            {r.collectionAddress ? (
                                                <div className="max-w-[260px] flex items-start gap-1.5">
                                                    <div className="min-w-0 flex-1">
                                                        <p className="text-xs text-slate-700 leading-relaxed whitespace-pre-line">
                                                            {r.collectionAddress}
                                                        </p>
                                                        {(r.requestedDate || r.requestedTime) && (
                                                            <p className="text-[11px] text-slate-400 mt-1">
                                                                {[r.requestedDate, r.requestedTime].filter(Boolean).join(' · ')}
                                                            </p>
                                                        )}
                                                    </div>
                                                    <AddressCopyButton text={r.collectionAddress} />
                                                </div>
                                            ) : r.notes ? (
                                                <div className="max-w-[260px] flex items-start gap-1.5">
                                                    <p className="text-xs text-slate-500 min-w-0 flex-1 whitespace-pre-line leading-relaxed">
                                                        {r.notes}
                                                    </p>
                                                    <AddressCopyButton text={r.notes} />
                                                </div>
                                            ) : (
                                                <span className="text-xs text-slate-300">—</span>
                                            )}
                                        </td>
                                        <td className="px-4 py-3.5">
                                            <span className={`inline-flex px-2 py-0.5 rounded-full text-xs font-medium border ${STATUS_COLORS[r.status] || 'bg-slate-100 text-slate-600 border-slate-200'}`}>
                                                {r.status.replace(/_/g, ' ')}
                                            </span>
                                        </td>
                                        <td className="px-4 py-3.5" onClick={(e) => e.stopPropagation()}>
                                            <AppointmentCell report={r} onSave={setAppointmentDate} />
                                        </td>
                                        <td className="px-4 py-3.5 text-xs text-slate-400 whitespace-nowrap">{fmt(r.sampleCollectedAt)}</td>
                                        <td className="px-4 py-3.5 text-xs text-slate-400 whitespace-nowrap">{fmt(r.completedAt)}</td>
                                        <td className="px-4 py-3.5 text-xs text-slate-400 whitespace-nowrap">{fmt(r.createdAt)}</td>
                                        <td className="px-4 py-3.5 sticky right-0 bg-white shadow-[-8px_0_8px_-8px_rgba(18,24,38,0.12)]" onClick={(e) => e.stopPropagation()}>
                                            <div className="flex items-center gap-1.5 flex-wrap">
                                                {NEXT_STATUSES[r.status]?.map((next) => (
                                                    <button
                                                        key={next}
                                                        onClick={() => updateStatus(r.id, next)}
                                                        disabled={updatingId === r.id}
                                                        className="px-2.5 py-1 text-xs font-medium bg-slate-900 hover:bg-teal-600 disabled:opacity-50 text-white rounded-lg transition-colors whitespace-nowrap"
                                                    >
                                                        {updatingId === r.id ? '…' : `→ ${next.replace(/_/g, ' ')}`}
                                                    </button>
                                                ))}
                                                {r.reportType === 'thyrocare' && CANCELLABLE_STATUSES.has(r.status) && (
                                                    confirmCancelId === r.id ? (
                                                        <div className="flex items-center gap-1.5 flex-wrap">
                                                            <button
                                                                onClick={() => cancelBooking(r.id)}
                                                                disabled={updatingId === r.id}
                                                                className="px-2.5 py-1 text-xs font-medium bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white rounded-lg transition-colors whitespace-nowrap"
                                                            >
                                                                {updatingId === r.id ? 'Cancelling…' : 'Confirm cancel'}
                                                            </button>
                                                            <button
                                                                onClick={() => setConfirmCancelId(null)}
                                                                disabled={updatingId === r.id}
                                                                className="px-2.5 py-1 text-xs font-medium text-slate-600 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap"
                                                            >
                                                                Keep
                                                            </button>
                                                        </div>
                                                    ) : (
                                                        <button
                                                            onClick={() => setConfirmCancelId(r.id)}
                                                            disabled={updatingId === r.id}
                                                            className="px-2.5 py-1 text-xs font-medium text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap"
                                                            title="Cancel this Thyrocare booking"
                                                        >
                                                            Cancel booking
                                                        </button>
                                                    )
                                                )}
                                                {r.reportType === 'thyrocare' && (
                                                    <UploadReportCell report={r} onRefresh={fetchReports} />
                                                )}
                                                {r.reportType === 'uploaded' && r.fileUrl && (
                                                    <a
                                                        href={r.fileUrl}
                                                        target="_blank"
                                                        rel="noopener noreferrer"
                                                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-teal-700 bg-teal-50 hover:bg-teal-100 border border-teal-100 rounded-lg transition-colors whitespace-nowrap"
                                                        title="Open uploaded report (S3)"
                                                    >
                                                        <ExternalLink size={12} />
                                                        Report
                                                    </a>
                                                )}
                                                <button
                                                    onClick={() => setWaModal({ name: r.userName, phone: r.userPhone })}
                                                    className="p-1.5 text-slate-400 hover:text-green-600 hover:bg-green-50 rounded-lg transition-colors"
                                                    title="Send WhatsApp message"
                                                >
                                                    <MessageCircle size={14} />
                                                </button>
                                            </div>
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
