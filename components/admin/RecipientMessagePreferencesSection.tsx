'use client';

import { useCallback, useEffect, useState } from 'react';
import { SlidersHorizontal, Save, Info } from 'lucide-react';
// Message type keys/labels are mirrored here (not imported from the server module)
// because this is a client component and that module pulls in Prisma.
const MESSAGE_TYPES = [
    'orderLifecycle',
    'bloodTest',
    'medicineReminder',
    'ipd',
    'ops',
    'adminAlert',
] as const;

type MessageType = (typeof MESSAGE_TYPES)[number];

const MESSAGE_TYPE_LABELS: Record<MessageType, string> = {
    orderLifecycle: 'Order lifecycle',
    bloodTest: 'Blood test',
    medicineReminder: 'Medicine reminders',
    ipd: 'IPD',
    ops: 'Ops',
    adminAlert: 'Admin alerts',
};

type MessageChannel = 'whatsapp' | 'email';

type PrefsMap = Record<MessageType, boolean>;

interface PreferenceRow {
    recipient: string;
    channel: string;
    prefs: PrefsMap;
}

interface RecipientEntry {
    key: string;
    channel: MessageChannel;
    label: string;
    /** Value sent to the API (10-digit phone or email). */
    raw: string;
}

function defaultPrefs(): PrefsMap {
    return Object.fromEntries(MESSAGE_TYPES.map((t) => [t, true])) as PrefsMap;
}

function prefsFromRow(existing: PreferenceRow | undefined): PrefsMap {
    if (!existing?.prefs) return defaultPrefs();
    return Object.fromEntries(
        MESSAGE_TYPES.map((t) => [
            t,
            typeof existing.prefs[t] === 'boolean' ? existing.prefs[t] : true,
        ]),
    ) as PrefsMap;
}

export default function RecipientMessagePreferencesSection() {
    const [recipients, setRecipients] = useState<RecipientEntry[]>([]);
    const [prefsByKey, setPrefsByKey] = useState<Record<string, PrefsMap>>({});
    const [loading, setLoading] = useState(true);
    const [savingKey, setSavingKey] = useState<string | null>(null);
    const [rowStatus, setRowStatus] = useState<
        Record<string, { kind: 'saved' | 'error'; message: string } | undefined>
    >({});

    const load = useCallback(async () => {
        setLoading(true);
        try {
            const [settingsRes, prefsRes] = await Promise.all([
                fetch('/api/admin/notification-settings'),
                fetch('/api/admin/message-preferences'),
            ]);
            const settingsData = (await settingsRes.json()) as {
                settings?: { phones?: string[]; emails?: string[] };
                error?: string;
            };
            const prefsData = (await prefsRes.json()) as {
                preferences?: PreferenceRow[];
                error?: string;
            };
            if (!settingsRes.ok) throw new Error(settingsData.error || 'Failed to load settings');
            if (!prefsRes.ok) throw new Error(prefsData.error || 'Failed to load preferences');

            const phones = settingsData.settings?.phones ?? [];
            const emails = settingsData.settings?.emails ?? [];
            const preferences = prefsData.preferences ?? [];

            const seen = new Set<string>();
            const list: RecipientEntry[] = [];
            for (const phone of phones) {
                const key = `+91${phone}`;
                if (seen.has(key)) continue;
                seen.add(key);
                list.push({
                    key,
                    channel: 'whatsapp',
                    label: `+91 ${phone}`,
                    raw: phone,
                });
            }
            for (const email of emails) {
                const key = email.toLowerCase();
                if (seen.has(key)) continue;
                seen.add(key);
                list.push({
                    key,
                    channel: 'email',
                    label: email,
                    raw: email,
                });
            }

            const nextPrefs: Record<string, PrefsMap> = {};
            for (const entry of list) {
                const existing = preferences.find(
                    (p) => p.recipient === entry.key && p.channel === entry.channel,
                );
                nextPrefs[entry.key] = prefsFromRow(existing);
            }

            setRecipients(list);
            setPrefsByKey(nextPrefs);
        } catch {
            setRecipients([]);
            setPrefsByKey({});
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        load();
    }, [load]);

    function toggle(key: string, type: MessageType) {
        setPrefsByKey((prev) => ({
            ...prev,
            [key]: {
                ...(prev[key] ?? defaultPrefs()),
                [type]: !(prev[key]?.[type] ?? true),
            },
        }));
        setRowStatus((prev) => {
            if (!prev[key]) return prev;
            const next = { ...prev };
            delete next[key];
            return next;
        });
    }

    async function saveRow(entry: RecipientEntry) {
        const prefs = prefsByKey[entry.key] ?? defaultPrefs();
        setSavingKey(entry.key);
        setRowStatus((prev) => {
            const next = { ...prev };
            delete next[entry.key];
            return next;
        });
        try {
            const res = await fetch('/api/admin/message-preferences', {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    recipient: entry.raw,
                    channel: entry.channel,
                    prefs,
                }),
            });
            const data = (await res.json()) as {
                preference?: PreferenceRow;
                error?: string;
            };
            if (!res.ok) throw new Error(data.error || 'Save failed');
            if (data.preference?.prefs) {
                setPrefsByKey((prev) => ({
                    ...prev,
                    [entry.key]: prefsFromRow(data.preference),
                }));
            }
            setRowStatus((prev) => ({
                ...prev,
                [entry.key]: { kind: 'saved', message: 'Saved' },
            }));
            window.setTimeout(() => {
                setRowStatus((prev) => {
                    if (prev[entry.key]?.kind !== 'saved') return prev;
                    const next = { ...prev };
                    delete next[entry.key];
                    return next;
                });
            }, 2500);
        } catch (err) {
            setRowStatus((prev) => ({
                ...prev,
                [entry.key]: {
                    kind: 'error',
                    message: err instanceof Error ? err.message : 'Save failed',
                },
            }));
        } finally {
            setSavingKey(null);
        }
    }

    if (loading) {
        return (
            <div className="flex items-center justify-center h-40">
                <div className="w-6 h-6 border-2 border-teal-500 border-t-transparent rounded-full animate-spin" />
            </div>
        );
    }

    return (
        <div>
            <div className="flex items-center gap-3 mb-6">
                <SlidersHorizontal size={20} className="text-teal-600" />
                <div>
                    <h2 className="text-xl font-semibold text-slate-800">
                        Recipient message preferences
                    </h2>
                    <p className="text-sm text-slate-500">
                        Per recipient, choose which message types may reach them on WhatsApp and
                        email — e.g. one number can get only ops alerts. Untoggled recipients keep
                        receiving everything.
                    </p>
                </div>
            </div>

            {recipients.length === 0 ? (
                <div className="flex items-start gap-3 rounded-xl border bg-amber-50 border-amber-200 text-amber-800 px-4 py-3 text-sm">
                    <Info size={16} className="mt-0.5 shrink-0" />
                    <p>
                        No recipients yet — add WhatsApp numbers or admin emails in Admin
                        Notifications above, then configure per-type preferences here.
                    </p>
                </div>
            ) : (
                <div className="bg-white rounded-2xl border border-slate-100 overflow-hidden divide-y divide-slate-100">
                    {recipients.map((entry) => {
                        const prefs = prefsByKey[entry.key] ?? defaultPrefs();
                        const status = rowStatus[entry.key];
                        const saving = savingKey === entry.key;

                        return (
                            <div
                                key={`${entry.channel}:${entry.key}`}
                                className="px-5 py-4 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between"
                            >
                                <div className="min-w-0">
                                    <div className="flex items-center gap-2 flex-wrap">
                                        <span className="text-sm font-medium text-slate-800">
                                            {entry.label}
                                        </span>
                                        <span
                                            className={`inline-flex items-center rounded-md px-1.5 py-0.5 text-[11px] font-medium ${
                                                entry.channel === 'whatsapp'
                                                    ? 'bg-teal-50 text-teal-700'
                                                    : 'bg-slate-100 text-slate-600'
                                            }`}
                                        >
                                            {entry.channel === 'whatsapp' ? 'WhatsApp' : 'Email'}
                                        </span>
                                    </div>
                                    {status && (
                                        <p
                                            className={`mt-1 text-xs ${
                                                status.kind === 'saved'
                                                    ? 'text-green-600'
                                                    : 'text-red-600'
                                            }`}
                                        >
                                            {status.message}
                                        </p>
                                    )}
                                </div>

                                <div className="flex flex-col items-stretch gap-2 sm:items-end">
                                    <div className="flex flex-wrap gap-1.5 justify-start sm:justify-end">
                                        {MESSAGE_TYPES.map((type) => {
                                            const on = prefs[type];
                                            return (
                                                <button
                                                    key={type}
                                                    type="button"
                                                    aria-pressed={on}
                                                    onClick={() => toggle(entry.key, type)}
                                                    title={MESSAGE_TYPE_LABELS[type]}
                                                    className={`rounded-full px-2.5 py-1 text-xs font-medium transition-colors border ${
                                                        on
                                                            ? 'bg-teal-600 text-white border-teal-600'
                                                            : 'bg-slate-50 text-slate-500 border-slate-200'
                                                    }`}
                                                >
                                                    {MESSAGE_TYPE_LABELS[type]}
                                                </button>
                                            );
                                        })}
                                    </div>
                                    <button
                                        type="button"
                                        disabled={saving}
                                        onClick={() => saveRow(entry)}
                                        className="inline-flex items-center justify-center gap-1.5 self-start sm:self-end px-3 py-1.5 rounded-xl bg-teal-600 text-white text-sm font-medium hover:bg-teal-700 disabled:opacity-50 transition-colors"
                                    >
                                        <Save size={14} />
                                        {saving ? 'Saving…' : 'Save'}
                                    </button>
                                </div>
                            </div>
                        );
                    })}
                </div>
            )}
        </div>
    );
}
