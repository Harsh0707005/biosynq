'use client';

import { useCallback, useEffect, useState } from 'react';
import { Bell, Save, AlertCircle, CheckCircle2, Info, Plus, X } from 'lucide-react';

interface NotificationSettings {
    emails: string[];
    phones: string[];
    updatedAt: string | null;
}

export default function AdminNotificationsSection() {
    const [emails, setEmails] = useState<string[]>([]);
    const [phones, setPhones] = useState<string[]>([]);
    const [emailDraft, setEmailDraft] = useState('');
    const [phoneDraft, setPhoneDraft] = useState('');
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [success, setSuccess] = useState<string | null>(null);
    const [updatedAt, setUpdatedAt] = useState<string | null>(null);

    const load = useCallback(async () => {
        setLoading(true);
        setError(null);
        try {
            const res = await fetch('/api/admin/notification-settings');
            const data = (await res.json()) as { settings: NotificationSettings; error?: string };
            if (!res.ok) throw new Error(data.error || 'Failed to load');
            setEmails(data.settings.emails ?? []);
            setPhones(data.settings.phones ?? []);
            setUpdatedAt(data.settings.updatedAt);
        } catch (e) {
            setError(e instanceof Error ? e.message : 'Load failed');
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        load();
    }, [load]);

    function addEmail() {
        const value = emailDraft.trim().toLowerCase();
        if (!value) return;
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
            setError(`Invalid email: ${value}`);
            return;
        }
        setError(null);
        setEmails((prev) => (prev.includes(value) ? prev : [...prev, value]));
        setEmailDraft('');
    }

    function addPhone() {
        const digits = phoneDraft.replace(/\D/g, '').slice(0, 10);
        if (digits.length !== 10) {
            setError('Phone number must be exactly 10 digits');
            return;
        }
        setError(null);
        setPhones((prev) => (prev.includes(digits) ? prev : [...prev, digits]));
        setPhoneDraft('');
    }

    async function handleSave(e: React.FormEvent) {
        e.preventDefault();
        setSaving(true);
        setError(null);
        setSuccess(null);
        try {
            const res = await fetch('/api/admin/notification-settings', {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ emails, phones }),
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data?.error || 'Save failed');
            setEmails(data.settings.emails ?? []);
            setPhones(data.settings.phones ?? []);
            setUpdatedAt(data.settings.updatedAt);
            setSuccess('Admin notification recipients saved.');
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Save failed');
        } finally {
            setSaving(false);
        }
    }

    if (loading) {
        return (
            <div className="flex items-center justify-center h-40">
                <div className="w-6 h-6 border-2 border-teal-500 border-t-transparent rounded-full animate-spin" />
            </div>
        );
    }

    const hasRecipients = emails.length > 0 || phones.length > 0;

    return (
        <div>
            <div className="flex items-center gap-3 mb-6">
                <Bell size={20} className="text-teal-600" />
                <div>
                    <h2 className="text-xl font-semibold text-slate-800">Admin Notifications</h2>
                    <p className="text-sm text-slate-500">
                        Emails and WhatsApp numbers that get alerted when a new IPD is generated.
                    </p>
                </div>
            </div>

            <div
                className={`flex items-start gap-3 rounded-xl border px-4 py-3 mb-6 text-sm ${
                    hasRecipients
                        ? 'bg-teal-50 border-teal-200 text-teal-800'
                        : 'bg-amber-50 border-amber-200 text-amber-800'
                }`}
            >
                <Info size={16} className="mt-0.5 shrink-0" />
                <div>
                    {hasRecipients ? (
                        <>
                            <span className="font-semibold">Active.</span>{' '}
                            {phones.length} WhatsApp · {emails.length} email recipient
                            {emails.length === 1 ? '' : 's'}.
                            {updatedAt && (
                                <span className="ml-1">
                                    Updated{' '}
                                    {new Date(updatedAt).toLocaleString('en-IN', {
                                        dateStyle: 'medium',
                                        timeStyle: 'short',
                                    })}
                                    .
                                </span>
                            )}
                        </>
                    ) : (
                        <>
                            <span className="font-semibold">No recipients yet.</span> Add at least one
                            phone to receive WhatsApp alerts when an IPD finishes generating.
                        </>
                    )}
                </div>
            </div>

            {error && (
                <div className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 mb-4 text-sm text-red-700">
                    <AlertCircle size={15} />
                    {error}
                </div>
            )}
            {success && (
                <div className="flex items-center gap-2 rounded-xl border border-green-200 bg-green-50 px-4 py-3 mb-4 text-sm text-green-700">
                    <CheckCircle2 size={15} />
                    {success}
                </div>
            )}

            <form onSubmit={handleSave} className="space-y-4">
                <div className="bg-white rounded-2xl border border-slate-100 overflow-hidden divide-y divide-slate-100">
                    {/* Phones */}
                    <div className="px-5 py-4">
                        <label className="text-sm font-medium text-slate-700 block mb-1">
                            WhatsApp phone numbers
                        </label>
                        <p className="text-xs text-slate-400 mb-3">
                            10-digit Indian mobiles. Each gets the IPD WhatsApp template with a direct
                            link to the admin IPD page.
                        </p>
                        {phones.length > 0 && (
                            <ul className="flex flex-wrap gap-2 mb-3">
                                {phones.map((p) => (
                                    <li
                                        key={p}
                                        className="inline-flex items-center gap-1.5 rounded-lg bg-slate-50 border border-slate-200 px-2.5 py-1 text-sm text-slate-700"
                                    >
                                        +91 {p}
                                        <button
                                            type="button"
                                            onClick={() => setPhones((prev) => prev.filter((x) => x !== p))}
                                            className="text-slate-400 hover:text-red-500"
                                            aria-label={`Remove ${p}`}
                                        >
                                            <X size={14} />
                                        </button>
                                    </li>
                                ))}
                            </ul>
                        )}
                        <div className="flex items-center gap-2">
                            <span className="px-3 py-1.5 text-sm bg-slate-100 border border-slate-200 rounded-lg text-slate-500 select-none">
                                +91
                            </span>
                            <input
                                type="tel"
                                value={phoneDraft}
                                onChange={(e) =>
                                    setPhoneDraft(e.target.value.replace(/\D/g, '').slice(0, 10))
                                }
                                onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                        e.preventDefault();
                                        addPhone();
                                    }
                                }}
                                placeholder="9876543210"
                                className="flex-1 border border-slate-200 rounded-lg px-3 py-1.5 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-teal-400 focus:border-transparent"
                            />
                            <button
                                type="button"
                                onClick={addPhone}
                                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 text-sm text-slate-700 hover:bg-slate-50"
                            >
                                <Plus size={14} />
                                Add
                            </button>
                        </div>
                    </div>

                    {/* Emails */}
                    <div className="px-5 py-4">
                        <label className="text-sm font-medium text-slate-700 block mb-1">
                            Admin emails
                        </label>
                        <p className="text-xs text-slate-400 mb-3">
                            Also get an email alert with a link to the same IPD page.
                        </p>
                        {emails.length > 0 && (
                            <ul className="flex flex-wrap gap-2 mb-3">
                                {emails.map((email) => (
                                    <li
                                        key={email}
                                        className="inline-flex items-center gap-1.5 rounded-lg bg-slate-50 border border-slate-200 px-2.5 py-1 text-sm text-slate-700"
                                    >
                                        {email}
                                        <button
                                            type="button"
                                            onClick={() =>
                                                setEmails((prev) => prev.filter((x) => x !== email))
                                            }
                                            className="text-slate-400 hover:text-red-500"
                                            aria-label={`Remove ${email}`}
                                        >
                                            <X size={14} />
                                        </button>
                                    </li>
                                ))}
                            </ul>
                        )}
                        <div className="flex items-center gap-2">
                            <input
                                type="email"
                                value={emailDraft}
                                onChange={(e) => setEmailDraft(e.target.value)}
                                onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                        e.preventDefault();
                                        addEmail();
                                    }
                                }}
                                placeholder="ops@uveraa.com"
                                className="flex-1 border border-slate-200 rounded-lg px-3 py-1.5 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-teal-400 focus:border-transparent"
                            />
                            <button
                                type="button"
                                onClick={addEmail}
                                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 text-sm text-slate-700 hover:bg-slate-50"
                            >
                                <Plus size={14} />
                                Add
                            </button>
                        </div>
                    </div>
                </div>

                <button
                    type="submit"
                    disabled={saving}
                    className="flex items-center gap-2 px-4 py-2 rounded-xl bg-teal-600 text-white text-sm font-medium hover:bg-teal-700 disabled:opacity-50 transition-colors"
                >
                    <Save size={15} />
                    {saving ? 'Saving…' : 'Save recipients'}
                </button>
            </form>
        </div>
    );
}
