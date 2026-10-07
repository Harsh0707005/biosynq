'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertCircle, Clock, RefreshCw, Search, Zap } from 'lucide-react';
import type {
    AutomationAudience,
    AutomationEntry,
    AutomationStage,
    AutomationStatus,
} from '@/lib/whatsapp/journey/automationRegistry';

type Row = AutomationEntry & {
    meta: { status: string; category: string } | null;
    sentLast7Days: number | null;
    failedLast7Days: number | null;
    lastSentAt: string | null;
};

type Payload = {
    schedule: Array<{ name: string; cadence: string; covers: string }>;
    metaChecked: boolean;
    automations: Row[];
};

const STAGES: AutomationStage[] = [
    'Sign-in',
    'Lead nudges',
    'Questionnaire',
    'Blood work',
    'Plan & payment',
    'Orders & shipping',
    'Daily reminders',
    'Admin alerts',
    'Doctor alerts',
];

const STATUS_STYLE: Record<AutomationStatus, { label: string; cls: string; help: string }> = {
    active: { label: 'Active', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200', help: 'Goes out when its trigger fires.' },
    off_by_flag: { label: 'Off by setting', cls: 'bg-amber-50 text-amber-700 border-amber-200', help: 'Built and wired, but only runs when a server setting is switched on.' },
    disabled: { label: 'Disabled', cls: 'bg-slate-100 text-slate-600 border-slate-200', help: 'The sender exists and is deliberately not called.' },
    placeholder: { label: 'Not sending yet', cls: 'bg-rose-50 text-rose-700 border-rose-200', help: 'Called on schedule but only logs, until a Meta template is approved.' },
    manual_only: { label: 'Manual only', cls: 'bg-sky-50 text-sky-700 border-sky-200', help: 'Only ever sent by an admin from Send Message.' },
};

const AUDIENCE_LABEL: Record<AutomationAudience, string> = { customer: 'Customer', admin: 'Admin', doctor: 'Doctor' };

function metaBadge(row: Row, metaChecked: boolean) {
    if (!row.template) return <span className="text-slate-300">—</span>;
    if (!metaChecked) return <span className="text-xs text-slate-400">not checked</span>;
    if (!row.meta) {
        return <span className="rounded-md border border-rose-200 bg-rose-50 px-1.5 py-0.5 text-[11px] font-semibold text-rose-700">Not found in Meta</span>;
    }
    const ok = row.meta.status === 'APPROVED';
    return (
        <span
            className={`rounded-md border px-1.5 py-0.5 text-[11px] font-semibold ${
                ok ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : 'border-amber-200 bg-amber-50 text-amber-700'
            }`}
        >
            {row.meta.status}
        </span>
    );
}

function relative(iso: string | null): string {
    if (!iso) return 'never';
    const ms = Date.now() - new Date(iso).getTime();
    const hours = ms / 3_600_000;
    if (hours < 1) return `${Math.max(1, Math.round(ms / 60_000))} min ago`;
    if (hours < 48) return `${Math.round(hours)} h ago`;
    return `${Math.round(hours / 24)} days ago`;
}

export default function WhatsAppAutomationsPage() {
    const [data, setData] = useState<Payload | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [loading, setLoading] = useState(true);
    const [audience, setAudience] = useState<'all' | AutomationAudience>('all');
    const [status, setStatus] = useState<'all' | AutomationStatus>('all');
    const [query, setQuery] = useState('');

    const load = useCallback(async () => {
        setLoading(true);
        setError(null);
        try {
            const res = await fetch('/api/admin/whatsapp/automations');
            if (!res.ok) throw new Error('Could not load automations');
            setData(await res.json());
        } catch (e) {
            setError(e instanceof Error ? e.message : 'Could not load automations');
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        void load();
    }, [load]);

    const rows = useMemo(() => {
        const q = query.trim().toLowerCase();
        return (data?.automations ?? []).filter((r) => {
            if (audience !== 'all' && r.audience !== audience) return false;
            if (status !== 'all' && r.status !== status) return false;
            if (!q) return true;
            return [r.name, r.template ?? '', r.trigger, r.timing, r.rules, r.stage].some((v) => v.toLowerCase().includes(q));
        });
    }, [data, audience, status, query]);

    const counts = useMemo(() => {
        const c: Record<string, number> = {};
        for (const r of data?.automations ?? []) c[r.status] = (c[r.status] ?? 0) + 1;
        return c;
    }, [data]);

    return (
        <div className="space-y-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                    <h1 className="text-xl font-bold text-slate-900">WhatsApp automations</h1>
                    <p className="mt-1 max-w-3xl text-sm text-slate-500">
                        Every template the system sends on its own, what makes it go out, and when. This is read from the
                        code, so it shows what is actually wired, including what is switched off. Replies written by the
                        AI agent or keyword rules are not templates and are not listed here.
                    </p>
                </div>
                <button
                    type="button"
                    onClick={() => void load()}
                    disabled={loading}
                    className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                >
                    <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
                    Refresh
                </button>
            </div>

            {error && (
                <div className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                    <AlertCircle size={15} />
                    {error}
                </div>
            )}

            {/* When things run */}
            {data && (
                <section className="rounded-2xl border border-slate-200 bg-white p-5">
                    <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                        <Clock size={15} className="text-teal-600" />
                        What runs the schedule
                    </h2>
                    <div className="mt-3 grid gap-3 md:grid-cols-2 xl:grid-cols-4">
                        {data.schedule.map((s) => (
                            <div key={s.name} className="rounded-xl border border-slate-100 bg-slate-50 p-3.5">
                                <p className="text-sm font-semibold text-slate-800">{s.name}</p>
                                <p className="mt-0.5 text-xs font-semibold text-teal-700">{s.cadence}</p>
                                <p className="mt-1.5 text-xs leading-relaxed text-slate-500">{s.covers}</p>
                            </div>
                        ))}
                    </div>
                </section>
            )}

            {/* Filters */}
            <div className="flex flex-wrap items-center gap-3">
                <div className="relative min-w-[220px] flex-1">
                    <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                    <input
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                        placeholder="Search by name, template, trigger…"
                        className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-9 pr-3 text-sm outline-none focus:border-teal-400"
                    />
                </div>
                <select
                    value={audience}
                    onChange={(e) => setAudience(e.target.value as typeof audience)}
                    className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm"
                >
                    <option value="all">Everyone</option>
                    <option value="customer">Customers</option>
                    <option value="admin">Admins</option>
                    <option value="doctor">Doctors</option>
                </select>
                <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value as typeof status)}
                    className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm"
                >
                    <option value="all">Every status</option>
                    {(Object.keys(STATUS_STYLE) as AutomationStatus[]).map((s) => (
                        <option key={s} value={s}>
                            {STATUS_STYLE[s].label} ({counts[s] ?? 0})
                        </option>
                    ))}
                </select>
            </div>

            <div className="flex flex-wrap gap-2 text-xs text-slate-500">
                {(Object.keys(STATUS_STYLE) as AutomationStatus[]).map((s) => (
                    <span key={s} className="inline-flex items-center gap-1.5">
                        <span className={`rounded-md border px-1.5 py-0.5 font-semibold ${STATUS_STYLE[s].cls}`}>{STATUS_STYLE[s].label}</span>
                        {STATUS_STYLE[s].help}
                    </span>
                ))}
            </div>

            {loading && !data && <p className="text-sm text-slate-400">Loading…</p>}

            {data &&
                STAGES.map((stage) => {
                    const stageRows = rows.filter((r) => r.stage === stage);
                    if (stageRows.length === 0) return null;
                    return (
                        <section key={stage}>
                            <h2 className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
                                <Zap size={12} />
                                {stage}
                            </h2>
                            <div className="space-y-3">
                                {stageRows.map((r) => (
                                    <article key={r.id} className="rounded-2xl border border-slate-200 bg-white p-5">
                                        <div className="flex flex-wrap items-start justify-between gap-3">
                                            <div className="min-w-0">
                                                <div className="flex flex-wrap items-center gap-2">
                                                    <h3 className="text-[15px] font-semibold text-slate-900">{r.name}</h3>
                                                    <span className={`rounded-md border px-1.5 py-0.5 text-[11px] font-semibold ${STATUS_STYLE[r.status].cls}`}>
                                                        {STATUS_STYLE[r.status].label}
                                                    </span>
                                                    <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[11px] font-semibold text-slate-600">
                                                        {AUDIENCE_LABEL[r.audience]}
                                                    </span>
                                                </div>
                                                <p className="mt-1 font-mono text-xs text-slate-500">
                                                    {r.template ?? 'no template yet'}
                                                </p>
                                            </div>
                                            <div className="flex items-center gap-4 text-right text-xs text-slate-500">
                                                <div>
                                                    <p className="mb-0.5 text-[10px] uppercase tracking-wider text-slate-400">Meta</p>
                                                    {metaBadge(r, data.metaChecked)}
                                                </div>
                                                {r.template && (
                                                    <div>
                                                        <p className="mb-0.5 text-[10px] uppercase tracking-wider text-slate-400">Sent, 7 days</p>
                                                        <p className="text-sm font-semibold text-slate-800">
                                                            {r.sentLast7Days ?? 0}
                                                            {!!r.failedLast7Days && (
                                                                <span className="ml-1.5 text-[11px] font-semibold text-rose-600">{r.failedLast7Days} failed</span>
                                                            )}
                                                        </p>
                                                        <p className="text-[11px] text-slate-400">last {relative(r.lastSentAt)}</p>
                                                    </div>
                                                )}
                                            </div>
                                        </div>

                                        <dl className="mt-4 grid gap-x-8 gap-y-3 text-sm md:grid-cols-3">
                                            <div>
                                                <dt className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">What triggers it</dt>
                                                <dd className="mt-1 leading-relaxed text-slate-700">{r.trigger}</dd>
                                            </div>
                                            <div>
                                                <dt className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">When</dt>
                                                <dd className="mt-1 leading-relaxed text-slate-700">{r.timing}</dd>
                                            </div>
                                            <div>
                                                <dt className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Who and how often</dt>
                                                <dd className="mt-1 leading-relaxed text-slate-700">{r.rules}</dd>
                                            </div>
                                        </dl>

                                        {r.note && (
                                            <p className="mt-3 rounded-xl bg-amber-50 px-3.5 py-2.5 text-xs leading-relaxed text-amber-800">{r.note}</p>
                                        )}
                                        <p className="mt-3 font-mono text-[11px] text-slate-400">{r.source}</p>
                                    </article>
                                ))}
                            </div>
                        </section>
                    );
                })}

            {data && rows.length === 0 && <p className="text-sm text-slate-400">Nothing matches those filters.</p>}
        </div>
    );
}
