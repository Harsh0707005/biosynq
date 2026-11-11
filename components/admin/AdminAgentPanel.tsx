'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
    AlertTriangle,
    ArrowRight,
    Check,
    ChevronDown,
    CircleSlash,
    Loader2,
    Send,
    ShieldAlert,
    Terminal,
    X,
} from 'lucide-react';
import AgentMarkdown from './AgentMarkdown';

/**
 * The agent's chat surface.
 *
 * The thing this screen is really for is the approval card. The model proposes; nothing happens
 * until an admin reads the preview — which was built from a live read of the target, not from the
 * model's account of it — and approves. Approval defaults to off on every card, so hitting
 * Continue without reading skips the work rather than doing it, and a destructive action needs
 * its phrase typed before the switch will even turn on.
 */

interface AgentStep {
    id: string;
    tool: string;
    label: string;
    risk: 'read' | 'write' | 'destructive';
    ok: boolean;
    summary: string;
}

interface ActionPreview {
    title: string;
    detail?: string;
    warnings?: string[];
    phrase?: string;
}

interface PendingAction {
    id: string;
    tool: string;
    label: string;
    risk: 'write' | 'destructive';
    input: Record<string, unknown>;
    preview: ActionPreview;
}

type Entry =
    | { kind: 'user'; id: string; text: string }
    | { kind: 'assistant'; id: string; text: string }
    | { kind: 'steps'; id: string; steps: AgentStep[] }
    | { kind: 'pending'; id: string; actions: PendingAction[]; settled: boolean }
    | { kind: 'error'; id: string; text: string };

interface Catalogue {
    model: string;
    configured: boolean;
    catalogue: { group: string; tools: { name: string; risk: string; description: string }[] }[];
}

const EXAMPLES = [
    'What is waiting on me right now?',
    'Tell me about Apar Jain',
    'Which month-2 plans are released but not paid?',
    "Set UV-ORD1113-0257 to shipped with AWB 1234567890",
];

let seq = 0;
const nextId = () => `e${++seq}`;

const normalise = (value: string) => value.trim().replace(/\s+/g, ' ').toLowerCase();

export default function AdminAgentPanel() {
    const [entries, setEntries] = useState<Entry[]>([]);
    const [state, setState] = useState<string | null>(null);
    const [draft, setDraft] = useState('');
    const [busy, setBusy] = useState(false);
    const [catalogue, setCatalogue] = useState<Catalogue | null>(null);
    const [showCatalogue, setShowCatalogue] = useState(false);

    /** Per-action approval, keyed by tool_use id. Absent means not approved. */
    const [approved, setApproved] = useState<Record<string, boolean>>({});
    const [typed, setTyped] = useState<Record<string, string>>({});

    const scroller = useRef<HTMLDivElement>(null);
    const textarea = useRef<HTMLTextAreaElement>(null);

    useEffect(() => {
        fetch('/api/admin/agent')
            .then((res) => (res.ok ? res.json() : null))
            .then((data: Catalogue | null) => data && setCatalogue(data))
            .catch(() => {});
    }, []);

    useEffect(() => {
        scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: 'smooth' });
    }, [entries, busy]);

    const openBatch = useMemo(
        () => entries.find((e): e is Extract<Entry, { kind: 'pending' }> => e.kind === 'pending' && !e.settled) ?? null,
        [entries],
    );

    const push = useCallback((...items: Entry[]) => {
        setEntries((prev) => [...prev, ...items]);
    }, []);

    const applyTurn = useCallback(
        (data: {
            reply?: string;
            steps?: AgentStep[];
            pending?: PendingAction[];
            state?: string;
        }) => {
            const added: Entry[] = [];
            if (data.steps?.length) added.push({ kind: 'steps', id: nextId(), steps: data.steps });
            if (data.reply?.trim()) {
                added.push({ kind: 'assistant', id: nextId(), text: data.reply.trim() });
            }
            if (data.pending?.length) {
                added.push({ kind: 'pending', id: nextId(), actions: data.pending, settled: false });
            }
            if (added.length === 0) {
                added.push({ kind: 'assistant', id: nextId(), text: 'Nothing to report.' });
            }
            push(...added);
            if (data.state) setState(data.state);
        },
        [push],
    );

    async function turn(payload: { message?: string; decisions?: { id: string; approve: boolean; confirmText?: string }[] }) {
        setBusy(true);
        try {
            const res = await fetch('/api/admin/agent', {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify({ ...payload, ...(state ? { state } : {}) }),
            });
            const data = await res.json().catch(() => null);

            if (!res.ok) {
                push({
                    kind: 'error',
                    id: nextId(),
                    text: data?.error ?? `The agent returned ${res.status}.`,
                });
                if (data?.resetConversation) setState(null);
                return;
            }
            applyTurn(data);
        } catch {
            push({
                kind: 'error',
                id: nextId(),
                text: 'Could not reach the agent. Check your connection and try again.',
            });
        } finally {
            setBusy(false);
        }
    }

    async function send(text: string) {
        const message = text.trim();
        if (!message || busy || openBatch) return;
        setDraft('');
        push({ kind: 'user', id: nextId(), text: message });
        await turn({ message });
    }

    async function continueBatch() {
        if (!openBatch || busy) return;
        const decisions = openBatch.actions.map((action) => ({
            id: action.id,
            approve: approved[action.id] === true,
            ...(action.risk === 'destructive' ? { confirmText: typed[action.id] ?? '' } : {}),
        }));
        setEntries((prev) =>
            prev.map((e) => (e.id === openBatch.id ? { ...e, settled: true } : e)),
        );
        await turn({ decisions });
    }

    function reset() {
        setEntries([]);
        setState(null);
        setApproved({});
        setTyped({});
        setDraft('');
    }

    const approvedCount = openBatch
        ? openBatch.actions.filter((a) => approved[a.id] === true).length
        : 0;

    return (
        <div className="flex flex-col h-full bg-white border border-slate-200 rounded-2xl overflow-hidden">
            {/* Header */}
            <div className="flex items-center gap-3 px-4 py-3 border-b border-slate-100 shrink-0">
                <div className="w-7 h-7 rounded-lg bg-slate-100 flex items-center justify-center">
                    <Terminal size={14} className="text-slate-600" />
                </div>
                <div className="flex-1 min-w-0">
                    <p className="text-sm font-semibold text-slate-800 leading-tight">Operations agent</p>
                    <p className="text-[11px] text-slate-400 leading-tight">
                        Runs the panel&apos;s own operations. Changes wait for your approval.
                    </p>
                </div>
                {catalogue?.model && (
                    <span className="hidden sm:inline text-[11px] font-mono text-slate-400">
                        {catalogue.model}
                    </span>
                )}
                {entries.length > 0 && (
                    <button
                        onClick={reset}
                        className="text-xs text-slate-400 hover:text-slate-700 px-2 py-1 rounded-md hover:bg-slate-50"
                    >
                        New
                    </button>
                )}
            </div>

            {catalogue && !catalogue.configured && (
                <div className="px-4 py-2.5 bg-amber-50 border-b border-amber-100 text-[12px] text-amber-800 flex items-start gap-2">
                    <AlertTriangle size={14} className="mt-0.5 shrink-0" />
                    <span>
                        No <code className="font-mono">ANTHROPIC_API_KEY</code> is set on this server, so
                        the agent cannot answer. Reads and writes are unaffected elsewhere in the panel.
                    </span>
                </div>
            )}

            {/* Transcript */}
            <div ref={scroller} className="flex-1 overflow-y-auto">
                <div className="mx-auto w-full max-w-3xl min-h-full flex flex-col px-4 py-4 space-y-3">
                {entries.length === 0 && (
                    <div className="flex-1 flex flex-col items-center justify-center text-center gap-5 py-8">
                        <div>
                            <p className="text-sm text-slate-500 max-w-md">
                                Ask about a customer, a plan or an order — or tell me to move one along.
                                Anything that changes a record or messages a customer comes back to you to
                                approve first.
                            </p>
                        </div>
                        <div className="flex flex-col gap-1.5 w-full max-w-md">
                            {EXAMPLES.map((example) => (
                                <button
                                    key={example}
                                    onClick={() => send(example)}
                                    className="text-left text-[13px] text-slate-600 bg-slate-50 hover:bg-slate-100 border border-slate-100 rounded-lg px-3 py-2 transition-colors"
                                >
                                    {example}
                                </button>
                            ))}
                        </div>
                        {catalogue && (
                            <div className="w-full max-w-md">
                                <button
                                    onClick={() => setShowCatalogue((v) => !v)}
                                    className="flex items-center gap-1.5 text-xs text-slate-400 hover:text-slate-600 mx-auto"
                                >
                                    <ChevronDown
                                        size={13}
                                        className={`transition-transform ${showCatalogue ? 'rotate-180' : ''}`}
                                    />
                                    Everything it can do
                                </button>
                                {showCatalogue && (
                                    <div className="mt-3 text-left space-y-3 max-h-60 overflow-y-auto pr-1">
                                        {catalogue.catalogue.map((group) => (
                                            <div key={group.group}>
                                                <p className="text-[10.5px] font-semibold uppercase tracking-wider text-slate-400 mb-1">
                                                    {group.group}
                                                </p>
                                                <div className="flex flex-wrap gap-1">
                                                    {group.tools.map((tool) => (
                                                        <span
                                                            key={tool.name}
                                                            title={tool.description}
                                                            className={`text-[10.5px] font-mono px-1.5 py-0.5 rounded border ${
                                                                tool.risk === 'destructive'
                                                                    ? 'bg-red-50 text-red-600 border-red-100'
                                                                    : tool.risk === 'write'
                                                                      ? 'bg-amber-50 text-amber-700 border-amber-100'
                                                                      : 'bg-slate-50 text-slate-500 border-slate-100'
                                                            }`}
                                                        >
                                                            {tool.name}
                                                        </span>
                                                    ))}
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>
                        )}
                    </div>
                )}

                {entries.map((entry) => {
                    if (entry.kind === 'user') {
                        return (
                            <div key={entry.id} className="flex justify-end">
                                <div className="max-w-[85%] bg-teal-600 text-white text-[13.5px] leading-relaxed rounded-2xl rounded-br-md px-3.5 py-2 whitespace-pre-wrap">
                                    {entry.text}
                                </div>
                            </div>
                        );
                    }

                    if (entry.kind === 'assistant') {
                        return (
                            <div key={entry.id} className="flex justify-start">
                                <div className="max-w-[90%] text-[13.5px] leading-relaxed text-slate-700">
                                    <AgentMarkdown text={entry.text} />
                                </div>
                            </div>
                        );
                    }

                    if (entry.kind === 'error') {
                        return (
                            <div
                                key={entry.id}
                                className="flex items-start gap-2 text-[12.5px] text-red-700 bg-red-50 border border-red-100 rounded-lg px-3 py-2"
                            >
                                <AlertTriangle size={14} className="mt-0.5 shrink-0" />
                                <span>{entry.text}</span>
                            </div>
                        );
                    }

                    if (entry.kind === 'steps') {
                        return (
                            <div key={entry.id} className="flex flex-wrap gap-1.5">
                                {entry.steps.map((step) => (
                                    <span
                                        key={step.id}
                                        title={`${step.tool} — ${step.summary}`}
                                        className={`inline-flex items-center gap-1.5 text-[11px] px-2 py-1 rounded-md border ${
                                            step.ok
                                                ? 'bg-slate-50 text-slate-500 border-slate-100'
                                                : 'bg-red-50 text-red-600 border-red-100'
                                        }`}
                                    >
                                        {step.ok ? (
                                            <Check size={11} className="text-teal-500" />
                                        ) : (
                                            <X size={11} />
                                        )}
                                        {step.label}
                                        <span className="text-slate-400">· {step.summary}</span>
                                    </span>
                                ))}
                            </div>
                        );
                    }

                    // Pending approvals
                    return (
                        <div key={entry.id} className="space-y-2">
                            {entry.actions.map((action) => {
                                const isDestructive = action.risk === 'destructive';
                                const phrase = action.preview.phrase ?? '';
                                // A destructive action whose preview could not produce a phrase — because
                                // its target did not verify — is not approvable at all. The server refuses
                                // it regardless; this keeps the button from looking otherwise.
                                const blocked = isDestructive && !phrase;
                                const phraseOk =
                                    !isDestructive ||
                                    (!!phrase && normalise(typed[action.id] ?? '') === normalise(phrase));
                                const isApproved = approved[action.id] === true;
                                const locked = entry.settled;

                                return (
                                    <div
                                        key={action.id}
                                        className={`rounded-xl border px-3.5 py-3 ${
                                            isDestructive
                                                ? 'border-red-200 bg-red-50/40'
                                                : 'border-amber-200 bg-amber-50/40'
                                        } ${locked ? 'opacity-60' : ''}`}
                                    >
                                        <div className="flex items-start gap-2">
                                            {isDestructive ? (
                                                <ShieldAlert size={15} className="text-red-500 mt-0.5 shrink-0" />
                                            ) : (
                                                <ArrowRight size={15} className="text-amber-600 mt-0.5 shrink-0" />
                                            )}
                                            <div className="flex-1 min-w-0">
                                                <p className="text-[13.5px] font-semibold text-slate-800">
                                                    {action.preview.title}
                                                </p>
                                                {action.preview.detail && (
                                                    <p className="text-[12px] text-slate-500 mt-0.5 whitespace-pre-wrap">
                                                        {action.preview.detail}
                                                    </p>
                                                )}
                                                <p className="text-[10.5px] font-mono text-slate-400 mt-1">
                                                    {action.tool}
                                                </p>
                                            </div>
                                        </div>

                                        {action.preview.warnings && action.preview.warnings.length > 0 && (
                                            <ul className="mt-2 space-y-0.5 pl-6">
                                                {action.preview.warnings.map((warning, index) => (
                                                    <li
                                                        key={index}
                                                        className="text-[12px] text-slate-600 list-disc list-outside ml-1"
                                                    >
                                                        {warning}
                                                    </li>
                                                ))}
                                            </ul>
                                        )}

                                        {blocked && (
                                            <p className="mt-2 pl-6 text-[12px] text-red-700">
                                                This cannot be approved — its target did not check out. Resolve
                                                that first.
                                            </p>
                                        )}

                                        {isDestructive && !blocked && !locked && (
                                            <div className="mt-2.5 pl-6">
                                                <label className="block text-[11.5px] text-slate-500 mb-1">
                                                    Type <span className="font-mono font-semibold text-slate-700">{phrase}</span> to allow this
                                                </label>
                                                <input
                                                    value={typed[action.id] ?? ''}
                                                    onChange={(e) => {
                                                        const value = e.target.value;
                                                        setTyped((prev) => ({ ...prev, [action.id]: value }));
                                                        if (normalise(value) !== normalise(phrase)) {
                                                            setApproved((prev) => ({ ...prev, [action.id]: false }));
                                                        }
                                                    }}
                                                    placeholder={phrase}
                                                    className="w-full max-w-xs text-[12.5px] font-mono px-2.5 py-1.5 rounded-lg border border-slate-200 focus:border-red-300 focus:outline-none focus:ring-2 focus:ring-red-100"
                                                />
                                            </div>
                                        )}

                                        {!locked && !blocked && (
                                            <div className="mt-2.5 pl-6 flex items-center gap-2">
                                                <button
                                                    disabled={!phraseOk}
                                                    onClick={() =>
                                                        setApproved((prev) => ({ ...prev, [action.id]: !isApproved }))
                                                    }
                                                    className={`inline-flex items-center gap-1.5 text-[12.5px] font-medium px-3 py-1.5 rounded-lg border transition-colors ${
                                                        isApproved
                                                            ? 'bg-teal-600 text-white border-teal-600'
                                                            : phraseOk
                                                              ? 'bg-white text-slate-600 border-slate-200 hover:border-teal-300 hover:text-teal-700'
                                                              : 'bg-slate-50 text-slate-300 border-slate-100 cursor-not-allowed'
                                                    }`}
                                                >
                                                    <Check size={13} />
                                                    {isApproved ? 'Approved' : 'Approve'}
                                                </button>
                                                {!isApproved && (
                                                    <span className="text-[11.5px] text-slate-400">
                                                        Skipped unless approved
                                                    </span>
                                                )}
                                            </div>
                                        )}
                                    </div>
                                );
                            })}

                            {!entry.settled && (
                                <div className="flex items-center gap-2 pt-0.5">
                                    <button
                                        onClick={continueBatch}
                                        disabled={busy}
                                        className="inline-flex items-center gap-1.5 text-[13px] font-medium px-3.5 py-2 rounded-lg bg-slate-900 text-white hover:bg-slate-800 disabled:opacity-50"
                                    >
                                        {busy ? <Loader2 size={13} className="animate-spin" /> : <ArrowRight size={13} />}
                                        {approvedCount > 0
                                            ? `Run ${approvedCount} approved`
                                            : 'Continue without running any'}
                                    </button>
                                    <span className="text-[11.5px] text-slate-400">
                                        {entry.actions.length - approvedCount} of {entry.actions.length} will be skipped
                                    </span>
                                </div>
                            )}
                        </div>
                    );
                })}

                {busy && (
                    <div className="flex items-center gap-2 text-[12.5px] text-slate-400">
                        <Loader2 size={13} className="animate-spin" />
                        Working…
                    </div>
                )}
                </div>
            </div>

            {/* Composer */}
            <div className="border-t border-slate-100 shrink-0">
                <div className="mx-auto w-full max-w-3xl px-4 py-3">
                {openBatch ? (
                    <div className="flex items-center gap-2 text-[12.5px] text-slate-500 px-1">
                        <CircleSlash size={14} className="text-slate-400" />
                        Decide on the actions above before sending anything else.
                    </div>
                ) : (
                    <div className="flex items-end gap-2">
                        <textarea
                            ref={textarea}
                            value={draft}
                            onChange={(e) => setDraft(e.target.value)}
                            onKeyDown={(e) => {
                                if (e.key === 'Enter' && !e.shiftKey) {
                                    e.preventDefault();
                                    send(draft);
                                }
                            }}
                            rows={1}
                            placeholder="Ask, or tell it what to do…"
                            disabled={busy}
                            className="flex-1 resize-none text-[13.5px] px-3 py-2.5 rounded-xl border border-slate-200 focus:border-teal-300 focus:outline-none focus:ring-2 focus:ring-teal-50 max-h-32 disabled:bg-slate-50"
                        />
                        <button
                            onClick={() => send(draft)}
                            disabled={busy || !draft.trim()}
                            className="h-[42px] w-[42px] shrink-0 rounded-xl bg-teal-600 text-white flex items-center justify-center hover:bg-teal-700 disabled:opacity-40"
                            aria-label="Send"
                        >
                            {busy ? <Loader2 size={15} className="animate-spin" /> : <Send size={15} />}
                        </button>
                    </div>
                )}
                </div>
            </div>
        </div>
    );
}
