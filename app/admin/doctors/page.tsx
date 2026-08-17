'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { RefreshCw, UserPlus, Stethoscope, Pencil, Trash2, KeyRound, X, Check, FileDown, BarChart3 } from 'lucide-react';

interface DoctorItem {
    id: string;
    name: string;
    email: string;
    phone: string | null;
    registrationNumber: string | null;
    isActive: boolean;
    createdAt: string;
}

type Modal =
    | { type: 'edit'; doctor: DoctorItem }
    | { type: 'password'; doctor: DoctorItem }
    | { type: 'delete'; doctor: DoctorItem };

function formatDate(isoDate: string): string {
    return new Date(isoDate).toLocaleString('en-IN', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
    });
}

export default function AdminDoctorsPage() {
    const [doctors, setDoctors] = useState<DoctorItem[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [message, setMessage] = useState<string | null>(null);

    // Create form
    const [creating, setCreating] = useState(false);
    const [name, setName] = useState('');
    const [email, setEmail] = useState('');
    const [phone, setPhone] = useState('');
    const [registrationNumber, setRegistrationNumber] = useState('');
    const [password, setPassword] = useState('');

    // Modal state
    const [modal, setModal] = useState<Modal | null>(null);
    const [modalLoading, setModalLoading] = useState(false);
    const [modalError, setModalError] = useState<string | null>(null);

    // Edit form fields
    const [editName, setEditName] = useState('');
    const [editEmail, setEditEmail] = useState('');
    const [editPhone, setEditPhone] = useState('');
    const [editRegistrationNumber, setEditRegistrationNumber] = useState('');
    const [editIsActive, setEditIsActive] = useState(true);

    // Password form fields
    const [newPassword, setNewPassword] = useState('');
    const [exporting, setExporting] = useState(false);

    const fetchDoctors = useCallback(async () => {
        setLoading(true);
        setError(null);
        try {
            const res = await fetch('/api/admin/doctors');
            const data = await res.json();
            if (!res.ok) throw new Error(data?.error || 'Failed to load doctors');
            setDoctors((data.doctors || []) as DoctorItem[]);
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Failed to load doctors');
            setDoctors([]);
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => { fetchDoctors(); }, [fetchDoctors]);

    async function handleExport() {
        if (exporting) return;
        setExporting(true);
        try {
            const { exportDoctorsPdf } = await import('../adminExportPdf');
            exportDoctorsPdf(doctors);
        } finally {
            setExporting(false);
        }
    }

    function openEdit(doctor: DoctorItem) {
        setEditName(doctor.name);
        setEditEmail(doctor.email);
        setEditPhone(doctor.phone ? doctor.phone.replace('+91', '') : '');
        setEditRegistrationNumber(doctor.registrationNumber ?? '');
        setEditIsActive(doctor.isActive);
        setModalError(null);
        setModal({ type: 'edit', doctor });
    }

    function openPassword(doctor: DoctorItem) {
        setNewPassword('');
        setModalError(null);
        setModal({ type: 'password', doctor });
    }

    function openDelete(doctor: DoctorItem) {
        setModalError(null);
        setModal({ type: 'delete', doctor });
    }

    function closeModal() {
        setModal(null);
        setModalError(null);
        setModalLoading(false);
    }

    async function handleCreateDoctor(e: React.FormEvent) {
        e.preventDefault();
        setCreating(true);
        setError(null);
        setMessage(null);
        try {
            const res = await fetch('/api/admin/doctors', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ name, email, phone, registrationNumber, password }),
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data?.error || 'Failed to add doctor');
            setMessage('Doctor added successfully.');
            setName('');
            setEmail('');
            setPhone('');
            setRegistrationNumber('');
            setPassword('');
            await fetchDoctors();
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Failed to add doctor');
        } finally {
            setCreating(false);
        }
    }

    async function handleEditSave() {
        if (modal?.type !== 'edit') return;
        setModalLoading(true);
        setModalError(null);
        try {
            const res = await fetch(`/api/admin/doctors/${modal.doctor.id}`, {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    name: editName,
                    email: editEmail,
                    phone: editPhone,
                    registrationNumber: editRegistrationNumber,
                    isActive: editIsActive,
                }),
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data?.error || 'Failed to update doctor');
            setMessage('Doctor updated successfully.');
            closeModal();
            await fetchDoctors();
        } catch (err) {
            setModalError(err instanceof Error ? err.message : 'Failed to update doctor');
        } finally {
            setModalLoading(false);
        }
    }

    async function handlePasswordSave() {
        if (modal?.type !== 'password') return;
        setModalLoading(true);
        setModalError(null);
        try {
            const res = await fetch(`/api/admin/doctors/${modal.doctor.id}`, {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ password: newPassword }),
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data?.error || 'Failed to update password');
            setMessage('Password updated successfully.');
            closeModal();
        } catch (err) {
            setModalError(err instanceof Error ? err.message : 'Failed to update password');
        } finally {
            setModalLoading(false);
        }
    }

    async function handleDelete() {
        if (modal?.type !== 'delete') return;
        setModalLoading(true);
        setModalError(null);
        try {
            const res = await fetch(`/api/admin/doctors/${modal.doctor.id}`, { method: 'DELETE' });
            const data = await res.json();
            if (!res.ok) throw new Error(data?.error || 'Failed to delete doctor');
            setMessage('Doctor deleted.');
            closeModal();
            await fetchDoctors();
        } catch (err) {
            setModalError(err instanceof Error ? err.message : 'Failed to delete doctor');
        } finally {
            setModalLoading(false);
        }
    }

    return (
        <div className="space-y-5 w-full max-w-none min-h-full">
            <div className="flex items-center justify-between gap-4 flex-wrap">
                <div>
                    <h1 className="text-xl font-bold text-slate-900">Doctors</h1>
                    <p className="text-slate-400 text-sm mt-0.5">{doctors.length} doctor account(s)</p>
                </div>
                <div className="flex items-center gap-2">
                    <button
                        onClick={fetchDoctors}
                        className="p-2 rounded-xl border border-slate-200 text-slate-400 hover:text-slate-700 hover:bg-slate-50 transition-colors"
                        title="Refresh doctors"
                    >
                        <RefreshCw size={14} />
                    </button>
                    <button
                        onClick={handleExport}
                        disabled={exporting || doctors.length === 0}
                        className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 text-sm font-medium text-slate-600 bg-white hover:bg-slate-50 hover:border-slate-300 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                        <FileDown size={14} className={exporting ? 'animate-bounce' : ''} />
                        {exporting ? 'Generating…' : 'Export PDF'}
                    </button>
                </div>
            </div>

            {error && (
                <div className="bg-red-50 border border-red-100 text-red-700 rounded-xl px-4 py-3 text-sm">{error}</div>
            )}
            {message && (
                <div className="bg-teal-50 border border-teal-100 text-teal-700 rounded-xl px-4 py-3 text-sm">{message}</div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-5 gap-4">
                {/* Create form */}
                <form onSubmit={handleCreateDoctor} className="bg-white rounded-2xl border border-slate-100 shadow-sm p-4 space-y-3 lg:col-span-2">
                    <div className="flex items-start justify-between gap-4">
                        <div>
                            <h2 className="text-sm font-semibold text-slate-900">Add Doctor</h2>
                            <p className="text-xs text-slate-500 mt-1">Create doctor panel login credentials</p>
                        </div>
                        <UserPlus size={18} className="text-teal-500" />
                    </div>

                    <div className="space-y-1">
                        <label className="text-xs text-slate-500 font-medium">Name</label>
                        <input
                            value={name}
                            onChange={(e) => setName(e.target.value)}
                            required
                            className="w-full px-3 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-teal-400 focus:ring-2 focus:ring-teal-400/10"
                            placeholder="Doctor name"
                        />
                    </div>

                    <div className="space-y-1">
                        <label className="text-xs text-slate-500 font-medium">Email</label>
                        <input
                            type="email"
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            required
                            className="w-full px-3 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-teal-400 focus:ring-2 focus:ring-teal-400/10"
                            placeholder="doctor@uveraa.com"
                        />
                    </div>

                    <div className="space-y-1">
                        <label className="text-xs text-slate-500 font-medium">Phone</label>
                        <div className="flex items-center gap-2">
                            <span className="px-3 py-2.5 text-sm bg-slate-100 border border-slate-200 rounded-xl text-slate-500 select-none">+91</span>
                            <input
                                type="tel"
                                value={phone}
                                onChange={(e) => setPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                                className="flex-1 px-3 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-teal-400 focus:ring-2 focus:ring-teal-400/10"
                                placeholder="10-digit number"
                            />
                        </div>
                    </div>

                    <div className="space-y-1">
                        <label className="text-xs text-slate-500 font-medium">Registration Number</label>
                        <input
                            value={registrationNumber}
                            onChange={(e) => setRegistrationNumber(e.target.value)}
                            className="w-full px-3 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-teal-400 focus:ring-2 focus:ring-teal-400/10"
                            placeholder="MCI / State Council Reg. No."
                        />
                    </div>

                    <div className="space-y-1">
                        <label className="text-xs text-slate-500 font-medium">Password</label>
                        <input
                            type="password"
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            required
                            minLength={8}
                            className="w-full px-3 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-teal-400 focus:ring-2 focus:ring-teal-400/10"
                            placeholder="Minimum 8 characters"
                        />
                    </div>

                    <button
                        type="submit"
                        disabled={creating}
                        className="w-full flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium bg-teal-500 hover:bg-teal-600 text-white rounded-xl transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                        {creating ? 'Adding...' : 'Add Doctor'}
                    </button>
                </form>

                {/* Doctors list */}
                <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-4 lg:col-span-3">
                    {loading ? (
                        <div className="space-y-3">
                            {Array.from({ length: 5 }).map((_, i) => (
                                <div key={i} className="h-10 bg-slate-100 rounded animate-pulse" />
                            ))}
                        </div>
                    ) : doctors.length === 0 ? (
                        <div className="flex flex-col items-center justify-center gap-3 py-10">
                            <Stethoscope size={28} className="text-slate-300" />
                            <p className="text-sm text-slate-400">No doctors added yet.</p>
                        </div>
                    ) : (
                        <div className="space-y-2">
                            {doctors.map((doctor) => (
                                <div key={doctor.id} className="flex items-center justify-between gap-3 p-3 rounded-xl border border-slate-100">
                                    <div className="min-w-0">
                                        <div className="flex items-center gap-2">
                                            <p className="text-sm font-semibold text-slate-900 truncate">{doctor.name}</p>
                                            {!doctor.isActive && (
                                                <span className="flex-shrink-0 text-xs bg-slate-100 text-slate-400 px-1.5 py-0.5 rounded-md">Inactive</span>
                                            )}
                                        </div>
                                        <p className="text-xs text-slate-500 mt-0.5 truncate">{doctor.email}</p>
                                        {doctor.phone && <p className="text-xs text-slate-500 mt-0.5">{doctor.phone}</p>}
                                        {doctor.registrationNumber && (
                                            <p className="text-xs text-slate-500 mt-0.5">Reg. No.: {doctor.registrationNumber}</p>
                                        )}
                                        <p className="text-xs text-slate-400 mt-0.5">Created: {formatDate(doctor.createdAt)}</p>
                                    </div>
                                    <div className="flex items-center gap-1 flex-shrink-0">
                                        <Link
                                            href={`/admin/doctors/${doctor.id}`}
                                            title="View stats"
                                            className="p-1.5 rounded-lg text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 transition-colors"
                                        >
                                            <BarChart3 size={13} />
                                        </Link>
                                        <button
                                            onClick={() => openEdit(doctor)}
                                            title="Edit details"
                                            className="p-1.5 rounded-lg text-slate-400 hover:text-teal-600 hover:bg-teal-50 transition-colors"
                                        >
                                            <Pencil size={13} />
                                        </button>
                                        <button
                                            onClick={() => openPassword(doctor)}
                                            title="Change password"
                                            className="p-1.5 rounded-lg text-slate-400 hover:text-blue-600 hover:bg-blue-50 transition-colors"
                                        >
                                            <KeyRound size={13} />
                                        </button>
                                        <button
                                            onClick={() => openDelete(doctor)}
                                            title="Delete doctor"
                                            className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors"
                                        >
                                            <Trash2 size={13} />
                                        </button>
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}
                </div>
            </div>

            {/* Modal backdrop */}
            {modal && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/30 backdrop-blur-sm" onClick={closeModal}>
                    <div className="bg-white rounded-2xl shadow-xl border border-slate-100 w-full max-w-sm p-5 space-y-4" onClick={(e) => e.stopPropagation()}>
                        {/* Edit modal */}
                        {modal.type === 'edit' && (
                            <>
                                <div className="flex items-center justify-between">
                                    <div>
                                        <h3 className="text-sm font-semibold text-slate-900">Edit Doctor</h3>
                                        <p className="text-xs text-slate-400 mt-0.5">{modal.doctor.email}</p>
                                    </div>
                                    <button onClick={closeModal} className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-50">
                                        <X size={14} />
                                    </button>
                                </div>
                                {modalError && <p className="text-xs text-red-600 bg-red-50 border border-red-100 rounded-lg px-3 py-2">{modalError}</p>}
                                <div className="space-y-3">
                                    <div className="space-y-1">
                                        <label className="text-xs text-slate-500 font-medium">Name</label>
                                        <input
                                            value={editName}
                                            onChange={(e) => setEditName(e.target.value)}
                                            className="w-full px-3 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-teal-400 focus:ring-2 focus:ring-teal-400/10"
                                        />
                                    </div>
                                    <div className="space-y-1">
                                        <label className="text-xs text-slate-500 font-medium">Email</label>
                                        <input
                                            type="email"
                                            value={editEmail}
                                            onChange={(e) => setEditEmail(e.target.value)}
                                            className="w-full px-3 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-teal-400 focus:ring-2 focus:ring-teal-400/10"
                                        />
                                    </div>
                                    <div className="space-y-1">
                                        <label className="text-xs text-slate-500 font-medium">Phone</label>
                                        <div className="flex items-center gap-2">
                                            <span className="px-3 py-2.5 text-sm bg-slate-100 border border-slate-200 rounded-xl text-slate-500 select-none">+91</span>
                                            <input
                                                type="tel"
                                                value={editPhone}
                                                onChange={(e) => setEditPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                                                className="flex-1 px-3 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-teal-400 focus:ring-2 focus:ring-teal-400/10"
                                                placeholder="10-digit number"
                                            />
                                        </div>
                                    </div>
                                    <div className="space-y-1">
                                        <label className="text-xs text-slate-500 font-medium">Registration Number</label>
                                        <input
                                            value={editRegistrationNumber}
                                            onChange={(e) => setEditRegistrationNumber(e.target.value)}
                                            className="w-full px-3 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-teal-400 focus:ring-2 focus:ring-teal-400/10"
                                            placeholder="MCI / State Council Reg. No."
                                        />
                                    </div>
                                    <label className="flex items-center gap-2.5 cursor-pointer select-none">
                                        <div
                                            onClick={() => setEditIsActive(!editIsActive)}
                                            className={`relative w-8 h-4.5 rounded-full transition-colors ${editIsActive ? 'bg-teal-500' : 'bg-slate-200'}`}
                                            style={{ width: '2rem', height: '1.125rem' }}
                                        >
                                            <div className={`absolute top-0.5 w-3.5 h-3.5 rounded-full bg-white shadow transition-transform ${editIsActive ? 'translate-x-3.5' : 'translate-x-0.5'}`} />
                                        </div>
                                        <span className="text-xs text-slate-600 font-medium">{editIsActive ? 'Active' : 'Inactive'}</span>
                                    </label>
                                </div>
                                <div className="flex gap-2 pt-1">
                                    <button onClick={closeModal} className="flex-1 px-4 py-2 text-sm text-slate-600 border border-slate-200 rounded-xl hover:bg-slate-50 transition-colors">
                                        Cancel
                                    </button>
                                    <button
                                        onClick={handleEditSave}
                                        disabled={modalLoading}
                                        className="flex-1 flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-medium bg-teal-500 hover:bg-teal-600 text-white rounded-xl transition-colors disabled:opacity-50"
                                    >
                                        <Check size={13} />
                                        {modalLoading ? 'Saving...' : 'Save'}
                                    </button>
                                </div>
                            </>
                        )}

                        {/* Change password modal */}
                        {modal.type === 'password' && (
                            <>
                                <div className="flex items-center justify-between">
                                    <div>
                                        <h3 className="text-sm font-semibold text-slate-900">Change Password</h3>
                                        <p className="text-xs text-slate-400 mt-0.5">{modal.doctor.name}</p>
                                    </div>
                                    <button onClick={closeModal} className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-50">
                                        <X size={14} />
                                    </button>
                                </div>
                                {modalError && <p className="text-xs text-red-600 bg-red-50 border border-red-100 rounded-lg px-3 py-2">{modalError}</p>}
                                <div className="space-y-1">
                                    <label className="text-xs text-slate-500 font-medium">New Password</label>
                                    <input
                                        type="password"
                                        value={newPassword}
                                        onChange={(e) => setNewPassword(e.target.value)}
                                        minLength={8}
                                        className="w-full px-3 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-blue-400 focus:ring-2 focus:ring-blue-400/10"
                                        placeholder="Minimum 8 characters"
                                    />
                                </div>
                                <div className="flex gap-2 pt-1">
                                    <button onClick={closeModal} className="flex-1 px-4 py-2 text-sm text-slate-600 border border-slate-200 rounded-xl hover:bg-slate-50 transition-colors">
                                        Cancel
                                    </button>
                                    <button
                                        onClick={handlePasswordSave}
                                        disabled={modalLoading || newPassword.length < 8}
                                        className="flex-1 flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-medium bg-blue-500 hover:bg-blue-600 text-white rounded-xl transition-colors disabled:opacity-50"
                                    >
                                        <KeyRound size={13} />
                                        {modalLoading ? 'Updating...' : 'Update'}
                                    </button>
                                </div>
                            </>
                        )}

                        {/* Delete modal */}
                        {modal.type === 'delete' && (
                            <>
                                <div className="flex items-center justify-between">
                                    <h3 className="text-sm font-semibold text-slate-900">Delete Doctor</h3>
                                    <button onClick={closeModal} className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-50">
                                        <X size={14} />
                                    </button>
                                </div>
                                <p className="text-sm text-slate-600">
                                    Delete <span className="font-semibold text-slate-900">{modal.doctor.name}</span>? This cannot be undone.
                                </p>
                                {modalError && <p className="text-xs text-red-600 bg-red-50 border border-red-100 rounded-lg px-3 py-2">{modalError}</p>}
                                <div className="flex gap-2">
                                    <button onClick={closeModal} className="flex-1 px-4 py-2 text-sm text-slate-600 border border-slate-200 rounded-xl hover:bg-slate-50 transition-colors">
                                        Cancel
                                    </button>
                                    <button
                                        onClick={handleDelete}
                                        disabled={modalLoading}
                                        className="flex-1 flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-medium bg-red-500 hover:bg-red-600 text-white rounded-xl transition-colors disabled:opacity-50"
                                    >
                                        <Trash2 size={13} />
                                        {modalLoading ? 'Deleting...' : 'Delete'}
                                    </button>
                                </div>
                            </>
                        )}
                    </div>
                </div>
            )}
        </div>
    );
}
