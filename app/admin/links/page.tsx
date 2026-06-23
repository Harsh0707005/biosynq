'use client';

import { useState } from 'react';
import { Link2, Copy, Check, RefreshCw } from 'lucide-react';

interface GeneratedLink {
    link: string;
    phone: string;
    generatedAt: Date;
}

export default function AdminLinksPage() {
    const [phone, setPhone] = useState('');
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [history, setHistory] = useState<GeneratedLink[]>([]);
    const [copiedIndex, setCopiedIndex] = useState<number | null>(null);

    async function handleGenerate(e: React.FormEvent) {
        e.preventDefault();
        setError(null);

        const digits = phone.replace(/\D/g, '');
        if (digits.length < 10) {
            setError('Enter at least a 10-digit phone number.');
            return;
        }

        setLoading(true);
        try {
            const res = await fetch('/api/admin/links', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                credentials: 'include',
                body: JSON.stringify({ phoneNumber: digits }),
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || 'Failed to generate link');

            setHistory((prev) => [{ link: data.link, phone: digits, generatedAt: new Date() }, ...prev]);
            setPhone('');
        } catch (err: any) {
            setError(err.message || 'Something went wrong.');
        } finally {
            setLoading(false);
        }
    }

    async function copyLink(link: string, index: number) {
        await navigator.clipboard.writeText(link);
        setCopiedIndex(index);
        setTimeout(() => setCopiedIndex(null), 2000);
    }

    function formatPhone(raw: string) {
        const d = raw.replace(/\D/g, '');
        if (d.length === 10) return `+91 ${d.slice(0, 5)} ${d.slice(5)}`;
        if (d.startsWith('91') && d.length === 12) return `+91 ${d.slice(2, 7)} ${d.slice(7)}`;
        return `+${d}`;
    }

    return (
        <div className="max-w-2xl mx-auto space-y-6">
            <div>
                <h1 className="text-xl font-semibold text-slate-800">Generate Questionnaire Links</h1>
                <p className="text-sm text-slate-500 mt-1">
                    Creates a one-time magic link that logs a user in and drops them at the questionnaire start.
                </p>
            </div>

            <form onSubmit={handleGenerate} className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
                <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1.5">
                        Phone number
                    </label>
                    <div className="flex gap-2">
                        <div className="flex items-center px-3 py-2.5 text-sm font-medium text-slate-500 bg-slate-50 border border-slate-200 rounded-lg shrink-0 select-none">
                            +91
                        </div>
                        <input
                            type="tel"
                            value={phone}
                            onChange={(e) => setPhone(e.target.value.replace(/\D/g, '').slice(0, 12))}
                            placeholder="10-digit mobile number"
                            inputMode="numeric"
                            className="flex-1 px-3 py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500 focus:border-transparent"
                            autoComplete="off"
                        />
                    </div>
                </div>

                {error && (
                    <p className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                        {error}
                    </p>
                )}

                <button
                    type="submit"
                    disabled={loading || phone.replace(/\D/g, '').length < 10}
                    className="flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-teal-600 hover:bg-teal-700 disabled:opacity-40 disabled:cursor-not-allowed rounded-lg transition-colors"
                >
                    {loading ? (
                        <RefreshCw size={15} className="animate-spin" />
                    ) : (
                        <Link2 size={15} />
                    )}
                    {loading ? 'Generating…' : 'Generate Link'}
                </button>
            </form>

            {history.length > 0 && (
                <div className="space-y-3">
                    <h2 className="text-sm font-semibold text-slate-600 uppercase tracking-wide">Generated this session</h2>
                    {history.map((item, i) => (
                        <div key={i} className="bg-white border border-slate-200 rounded-xl p-4">
                            <div className="flex items-start justify-between gap-3">
                                <div className="min-w-0 flex-1 space-y-1">
                                    <p className="text-sm font-medium text-slate-800">{formatPhone(item.phone)}</p>
                                    <p className="text-xs text-slate-400">
                                        {item.generatedAt.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true })}
                                    </p>
                                    <p className="text-xs text-slate-500 font-mono break-all mt-1">{item.link}</p>
                                </div>
                                <button
                                    onClick={() => copyLink(item.link, i)}
                                    className="shrink-0 flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 hover:bg-slate-50 transition-colors"
                                >
                                    {copiedIndex === i ? (
                                        <>
                                            <Check size={13} className="text-teal-600" />
                                            <span className="text-teal-600">Copied</span>
                                        </>
                                    ) : (
                                        <>
                                            <Copy size={13} className="text-slate-500" />
                                            <span className="text-slate-600">Copy</span>
                                        </>
                                    )}
                                </button>
                            </div>
                        </div>
                    ))}
                </div>
            )}

            <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 text-sm text-amber-800 space-y-1">
                <p className="font-medium">How it works</p>
                <ul className="list-disc list-inside space-y-0.5 text-amber-700 text-xs">
                    <li>Each link is single-use and expires in 48 hours.</li>
                    <li>Generating a new link for the same number invalidates any previous unused link.</li>
                    <li>When opened, the user is logged in and redirected to the questionnaire start page.</li>
                    <li>If the phone number has no account yet, one is created automatically.</li>
                </ul>
            </div>
        </div>
    );
}
