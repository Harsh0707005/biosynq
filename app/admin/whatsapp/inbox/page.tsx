'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { RefreshCw, MessageCircle, Check, AlertCircle, CheckCircle2, X } from 'lucide-react';

interface InboxItem {
    id: string;
    reason: string;
    priority: 'HIGH' | 'NORMAL';
    slaDeadline: string | null;
    status: 'OPEN' | 'RESOLVED';
    createdAt: string;
    conversation: {
        waPhoneNumber: string;
        user: { name: string } | null;
    };
}

interface Toast { id: number; msg: string; type: 'success' | 'error'; }

function Toaster({ toasts, remove }: { toasts: Toast[]; remove: (id: number) => void }) {
    return (
        <div className="fixed bottom-5 right-5 z-50 flex flex-col gap-2 pointer-events-none">
            {toasts.map((t) => (
                <div key={t.id} className={`flex items-center gap-2.5 px-4 py-3 rounded-xl shadow-lg text-sm font-medium pointer-events-auto ${t.type === 'success' ? 'bg-teal-600 text-white' : 'bg-red-600 text-white'}`}>
                    {t.type === 'success' ? <CheckCircle2 size={15} /> : <AlertCircle size={15} />}
                    <span>{t.msg}</span>
                    <button onClick={() => remove(t.id)} className="ml-1 opacity-70 hover:opacity-100"><X size={13} /></button>
                </div>
            ))}
        </div>
    );
}

function slaLabel(slaDeadline: string | null): { label: string; overdue: boolean } | null {
    if (!slaDeadline) return null;
    const deadline = new Date(slaDeadline).getTime();
    const diffMs = deadline - Date.now();
    const overdue = diffMs < 0;
    const mins = Math.round(Math.abs(diffMs) / 60000);
    const label = mins < 60 ? `${mins}m` : `${Math.round(mins / 60)}h`;
    return { label: overdue ? `overdue by ${label}` : `due in ${label}`, overdue };
}

export default function WhatsAppInboxPage() {
    const [status, setStatus] = useState<'OPEN' | 'RESOLVED'>('OPEN');
    const [items, setItems] = useState<InboxItem[]>([]);
    const [loading, setLoading] = useState(true);
    const [toasts, setToasts] = useState<Toast[]>([]);
    const toastId = useRef(0);

    const removeToast = (id: number) => setToasts((prev) => prev.filter((t) => t.id !== id));
    const toast = (msg: string, type: 'success' | 'error' = 'success') => {
        const id = ++toastId.current;
        setToasts((prev) => [...prev, { id, msg, type }]);
        setTimeout(() => removeToast(id), 3500);
    };

    const load = useCallback(async (s: 'OPEN' | 'RESOLVED') => {
        setLoading(true);
        try {
            const res = await fetch(`/api/admin/whatsapp/inbox?status=${s}`);
            const data = await res.json();
            if (!res.ok) throw new Error(data?.error || 'Failed to load');
            setItems(data.items as InboxItem[]);
        } catch (e) {
            toast(e instanceof Error ? e.message : 'Failed to load', 'error');
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => { load(status); }, [load, status]);

    async function handleResolve(id: string) {
        const snapshot = items;
        setItems((prev) => prev.filter((i) => i.id !== id));
        try {
            const res = await fetch(`/api/admin/whatsapp/inbox/${id}`, { method: 'PUT' });
            if (!res.ok) throw new Error();
            toast('Marked resolved.');
        } catch {
            setItems(snapshot);
            toast('Failed to resolve', 'error');
        }
    }

    return (
        <>
            <Toaster toasts={toasts} remove={removeToast} />
            <div className="space-y-5 w-full max-w-none min-h-full">
                <div className="flex items-center justify-between gap-4 flex-wrap">
                    <div>
                        <h1 className="text-xl font-bold text-slate-900">WhatsApp Inbox</h1>
                        <p className="text-slate-400 text-sm mt-0.5">
                            Messages the keyword engine couldn&apos;t auto-handle, or that need a human callback.
                        </p>
                    </div>
                    <div className="flex items-center gap-2">
                        <div className="flex rounded-xl border border-slate-200 overflow-hidden text-sm">
                            <button onClick={() => setStatus('OPEN')} className={`px-3 py-1.5 font-medium ${status === 'OPEN' ? 'bg-teal-500 text-white' : 'bg-white text-slate-500 hover:bg-slate-50'}`}>Open</button>
                            <button onClick={() => setStatus('RESOLVED')} className={`px-3 py-1.5 font-medium ${status === 'RESOLVED' ? 'bg-teal-500 text-white' : 'bg-white text-slate-500 hover:bg-slate-50'}`}>Resolved</button>
                        </div>
                        <button onClick={() => load(status)} className="p-2 rounded-xl border border-slate-200 text-slate-400 hover:text-slate-700 hover:bg-slate-50 transition-colors">
                            <RefreshCw size={14} />
                        </button>
                    </div>
                </div>

                <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-4 space-y-2">
                    {loading ? (
                        <div className="space-y-3">{Array.from({ length: 5 }).map((_, i) => <div key={i} className="h-14 bg-slate-100 rounded animate-pulse" />)}</div>
                    ) : items.length === 0 ? (
                        <p className="text-sm text-slate-400 py-10 text-center">Nothing here.</p>
                    ) : (
                        items.map((item) => {
                            const sla = slaLabel(item.slaDeadline);
                            return (
                                <div key={item.id} className="border border-slate-100 rounded-xl p-4 bg-white flex items-center gap-3">
                                    <div className="flex-1 min-w-0">
                                        <div className="flex items-center gap-2 mb-1 flex-wrap">
                                            <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${item.priority === 'HIGH' ? 'bg-red-50 text-red-700' : 'bg-slate-100 text-slate-500'}`}>
                                                {item.priority}
                                            </span>
                                            {sla && (
                                                <span className={`text-[10px] font-medium ${sla.overdue ? 'text-red-600' : 'text-slate-400'}`}>{sla.label}</span>
                                            )}
                                            <span className="text-[10px] text-slate-400">{new Date(item.createdAt).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}</span>
                                        </div>
                                        <p className="text-sm font-semibold text-slate-800">{item.conversation.user?.name || item.conversation.waPhoneNumber}</p>
                                        <p className="text-xs text-slate-500">{item.conversation.waPhoneNumber} — {item.reason}</p>
                                    </div>
                                    <div className="flex items-center gap-2 shrink-0">
                                        <Link href={`/admin/whatsapp/chat?phone=${encodeURIComponent(item.conversation.waPhoneNumber)}`} className="flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-600 bg-slate-50 border border-slate-200 rounded-lg hover:bg-slate-100">
                                            <MessageCircle size={11} />Open chat
                                        </Link>
                                        {item.status === 'OPEN' && (
                                            <button onClick={() => handleResolve(item.id)} className="flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-teal-600 bg-teal-50 border border-teal-100 rounded-lg hover:bg-teal-100">
                                                <Check size={11} />Resolve
                                            </button>
                                        )}
                                    </div>
                                </div>
                            );
                        })
                    )}
                </div>
            </div>
        </>
    );
}
