'use client';

import { useState } from 'react';
import { X, Send, MessageCircle, Loader2, CheckCircle } from 'lucide-react';

interface Props {
    userName: string;
    userPhone: string;
    onClose: () => void;
}

export default function WhatsAppModal({ userName, userPhone, onClose }: Props) {
    const [message, setMessage] = useState('');
    const [sending, setSending] = useState(false);
    const [sent, setSent] = useState(false);
    const [error, setError] = useState('');

    async function handleSend() {
        if (!message.trim()) return;
        setSending(true);
        setError('');
        try {
            const res = await fetch('/api/admin/whatsapp', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ phone: userPhone, message: message.trim() }),
            });
            const data = await res.json();
            if (res.ok && data.success) {
                setSent(true);
                setTimeout(onClose, 1800);
            } else {
                setError(data.error || 'Failed to send message.');
            }
        } catch {
            setError('Network error. Please try again.');
        } finally {
            setSending(false);
        }
    }

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/20">
            <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-md">
                {/* Header */}
                <div className="flex items-center gap-3 px-5 py-4 border-b border-slate-100">
                    <div className="w-8 h-8 rounded-full bg-green-100 flex items-center justify-center">
                        <MessageCircle size={16} className="text-green-600" />
                    </div>
                    <div className="flex-1">
                        <p className="text-sm font-semibold text-slate-800">{userName}</p>
                        <p className="text-xs text-slate-400">{userPhone}</p>
                    </div>
                    <button onClick={onClose} className="text-slate-400 hover:text-slate-600 transition-colors">
                        <X size={18} />
                    </button>
                </div>

                {/* Body */}
                <div className="p-5">
                    {sent ? (
                        <div className="flex flex-col items-center gap-2 py-6 text-center">
                            <CheckCircle size={32} className="text-green-500" />
                            <p className="text-sm font-medium text-slate-700">Message sent!</p>
                        </div>
                    ) : (
                        <>
                            <label className="block text-xs font-medium text-slate-500 uppercase tracking-wider mb-2">
                                Message
                            </label>
                            <textarea
                                value={message}
                                onChange={(e) => setMessage(e.target.value)}
                                placeholder="Type your message…"
                                rows={4}
                                className="w-full px-3 py-2.5 text-sm bg-white border border-slate-200 rounded-xl text-slate-800 placeholder-slate-400 resize-none focus:outline-none focus:border-teal-400 focus:ring-2 focus:ring-teal-400/10 transition-colors"
                            />
                            <p className="text-xs text-slate-400 mt-1.5 text-right">{message.length}/1024</p>

                            {error && (
                                <p className="text-xs text-red-600 bg-red-50 border border-red-100 rounded-lg px-3 py-2 mt-3">
                                    {error}
                                </p>
                            )}

                            <div className="flex gap-2 mt-4">
                                <button
                                    onClick={onClose}
                                    className="flex-1 px-4 py-2 text-sm font-medium text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-xl transition-colors"
                                >
                                    Cancel
                                </button>
                                <button
                                    onClick={handleSend}
                                    disabled={sending || !message.trim() || message.length > 1024}
                                    className="flex-1 flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-white bg-green-500 hover:bg-green-600 disabled:bg-green-200 disabled:cursor-not-allowed rounded-xl transition-colors"
                                >
                                    {sending ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
                                    {sending ? 'Sending…' : 'Send via WhatsApp'}
                                </button>
                            </div>
                        </>
                    )}
                </div>
            </div>
        </div>
    );
}
