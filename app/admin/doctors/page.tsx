'use client';

import { useCallback, useEffect, useState } from 'react';
import { RefreshCw, UserPlus, Stethoscope } from 'lucide-react';

interface DoctorItem {
    id: string;
    name: string;
    email: string;
    isActive: boolean;
    createdAt: string;
}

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

    const [creating, setCreating] = useState(false);
    const [name, setName] = useState('');
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');

    const fetchDoctors = useCallback(async () => {
        setLoading(true);
        setError(null);
        try {
            const res = await fetch('/api/admin/doctors');
            const data = await res.json();
            if (!res.ok) {
                throw new Error(data?.error || 'Failed to load doctors');
            }
            setDoctors((data.doctors || []) as DoctorItem[]);
        } catch (err) {
            const msg = err instanceof Error ? err.message : 'Failed to load doctors';
            setError(msg);
            setDoctors([]);
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        fetchDoctors();
    }, [fetchDoctors]);

    async function handleCreateDoctor(e: React.FormEvent) {
        e.preventDefault();
        setCreating(true);
        setError(null);
        setMessage(null);
        try {
            const res = await fetch('/api/admin/doctors', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ name, email, password }),
            });
            const data = await res.json();
            if (!res.ok) {
                throw new Error(data?.error || 'Failed to add doctor');
            }
            setMessage('Doctor added successfully.');
            setName('');
            setEmail('');
            setPassword('');
            await fetchDoctors();
        } catch (err) {
            const msg = err instanceof Error ? err.message : 'Failed to add doctor';
            setError(msg);
        } finally {
            setCreating(false);
        }
    }

    return (
        <div className="space-y-5 w-full max-w-none min-h-full">
            <div className="flex items-center justify-between gap-4 flex-wrap">
                <div>
                    <h1 className="text-xl font-bold text-slate-900">Doctors</h1>
                    <p className="text-slate-400 text-sm mt-0.5">{doctors.length} doctor account(s)</p>
                </div>
                <button
                    onClick={fetchDoctors}
                    className="p-2 rounded-xl border border-slate-200 text-slate-400 hover:text-slate-700 hover:bg-slate-50 transition-colors"
                    title="Refresh doctors"
                >
                    <RefreshCw size={14} />
                </button>
            </div>

            {error && (
                <div className="bg-red-50 border border-red-100 text-red-700 rounded-xl px-4 py-3 text-sm">
                    {error}
                </div>
            )}
            {message && (
                <div className="bg-teal-50 border border-teal-100 text-teal-700 rounded-xl px-4 py-3 text-sm">
                    {message}
                </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-5 gap-4">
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
                                <div key={doctor.id} className="p-3 rounded-xl border border-slate-100">
                                    <p className="text-sm font-semibold text-slate-900">{doctor.name}</p>
                                    <p className="text-xs text-slate-500 mt-0.5">{doctor.email}</p>
                                    <p className="text-xs text-slate-400 mt-1">Created: {formatDate(doctor.createdAt)}</p>
                                </div>
                            ))}
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}
