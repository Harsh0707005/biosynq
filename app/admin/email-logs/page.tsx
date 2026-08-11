'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  Mail,
  RefreshCw,
  Search,
  ChevronLeft,
  ChevronRight,
  X,
} from 'lucide-react';

interface ThreadItem {
  primaryTo: string;
  messageCount: number;
  lastMessageAt: string;
  latest: {
    id: string;
    subject: string;
    templateKey: string | null;
    success: boolean;
    preview: string;
    createdAt: string;
  } | null;
  user: {
    id: string;
    name: string;
    email: string | null;
    phoneNumber: string;
  } | null;
}

interface EmailMessage {
  id: string;
  to: string[] | unknown;
  from: string | null;
  subject: string;
  html: string | null;
  text: string | null;
  templateKey: string | null;
  success: boolean;
  errorMessage: string | null;
  resendId: string | null;
  meta: Record<string, unknown> | null;
  order: { id: string; uvOrderId: string | null; status: string } | null;
  user: { id: string; name: string; email: string | null; phoneNumber: string } | null;
  createdAt: string;
}

function fmt(iso: string) {
  return new Date(iso).toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function fmtTime(iso: string) {
  const d = new Date(iso);
  const now = new Date();
  const sameDay =
    d.getDate() === now.getDate() &&
    d.getMonth() === now.getMonth() &&
    d.getFullYear() === now.getFullYear();
  if (sameDay) {
    return d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
  }
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}

function templateLabel(key: string | null) {
  if (!key) return 'Email';
  if (key.startsWith('order_')) return key.replace('order_', 'Order · ');
  if (key.startsWith('admin_')) return key.replace(/^admin_/, '').replace(/_/g, ' ');
  return key;
}

function recipients(to: unknown): string[] {
  if (Array.isArray(to)) return to.map(String);
  if (typeof to === 'string') return [to];
  return [];
}

export default function EmailLogsPage() {
  const [threads, setThreads] = useState<ThreadItem[]>([]);
  const [total, setTotal] = useState(0);
  const [pages, setPages] = useState(1);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [autoRefresh, setAutoRefresh] = useState(false);

  const [activeTo, setActiveTo] = useState<string | null>(null);
  const [messages, setMessages] = useState<EmailMessage[]>([]);
  const [contactName, setContactName] = useState<string | null>(null);
  const [threadLoading, setThreadLoading] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [previewHtml, setPreviewHtml] = useState<string | null>(null);

  const searchRef = useRef(search);
  const pageRef = useRef(page);
  const threadEndRef = useRef<HTMLDivElement>(null);
  searchRef.current = search;
  pageRef.current = page;

  const loadThreads = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    const qs = new URLSearchParams({
      page: String(pageRef.current),
      limit: '40',
    });
    if (searchRef.current.trim()) qs.set('q', searchRef.current.trim());
    try {
      const res = await fetch(`/api/admin/email-logs?${qs}`);
      if (!res.ok) return;
      const data = await res.json();
      setThreads(data.threads ?? []);
      setTotal(data.total ?? 0);
      setPages(data.pages ?? 1);
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  const loadThread = useCallback(async (to: string, silent = false) => {
    if (!silent) setThreadLoading(true);
    try {
      const res = await fetch(`/api/admin/email-logs/thread?to=${encodeURIComponent(to)}`);
      if (!res.ok) return;
      const data = await res.json();
      setMessages(data.thread?.messages ?? []);
      setContactName(data.thread?.contactName ?? null);
    } finally {
      if (!silent) setThreadLoading(false);
    }
  }, []);

  useEffect(() => {
    loadThreads();
  }, [loadThreads, page, search]);

  useEffect(() => {
    if (!activeTo) {
      setMessages([]);
      setContactName(null);
      return;
    }
    loadThread(activeTo);
  }, [activeTo, loadThread]);

  useEffect(() => {
    if (!autoRefresh) return;
    const id = setInterval(() => {
      loadThreads(true);
      if (activeTo) loadThread(activeTo, true);
    }, 8000);
    return () => clearInterval(id);
  }, [autoRefresh, loadThreads, loadThread, activeTo]);

  useEffect(() => {
    threadEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const activeThread = threads.find((t) => t.primaryTo === activeTo);

  return (
    <div className="space-y-4 max-w-7xl">
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <div>
          <h1 className="text-lg font-semibold text-slate-900">Email Logs</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Outbound emails by recipient · {total.toLocaleString()} conversation
            {total === 1 ? '' : 's'}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setAutoRefresh((v) => !v)}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
              autoRefresh
                ? 'bg-teal-50 border-teal-200 text-teal-700'
                : 'bg-white border-slate-200 text-slate-600 hover:border-slate-300'
            }`}
          >
            <RefreshCw size={12} className={autoRefresh ? 'animate-spin' : ''} />
            {autoRefresh ? 'Live' : 'Auto-refresh'}
          </button>
          <button
            type="button"
            onClick={() => {
              loadThreads();
              if (activeTo) loadThread(activeTo);
            }}
            disabled={loading}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-white border border-slate-200 text-slate-600 hover:border-slate-300 disabled:opacity-50 transition-colors"
          >
            <RefreshCw size={12} className={loading ? 'animate-spin' : ''} />
            Refresh
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-[360px_1fr] gap-4 h-[calc(100vh-220px)] min-h-[520px] overflow-hidden">
        {/* Thread list */}
        <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden min-h-0 flex flex-col">
          <div className="p-3 border-b border-slate-100">
            <div className="relative">
              <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Search email, name, subject…"
                className="w-full pl-7 pr-7 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:border-teal-400"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => {
                    setSearch('');
                    setPage(1);
                  }}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                >
                  <X size={13} />
                </button>
              )}
            </div>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto">
            {loading && threads.length === 0 ? (
              <p className="text-sm text-slate-400 p-4">Loading…</p>
            ) : threads.length === 0 ? (
              <p className="text-sm text-slate-400 p-4">No emails logged yet.</p>
            ) : (
              threads.map((t) => {
                const active = t.primaryTo === activeTo;
                const title = t.user?.name || t.primaryTo;
                return (
                  <button
                    key={t.primaryTo}
                    type="button"
                    onClick={() => setActiveTo(t.primaryTo)}
                    className={`w-full text-left px-3 py-3 border-b border-slate-50 transition-colors ${
                      active ? 'bg-teal-50/60' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-slate-900 truncate">{title}</p>
                        <p className="text-xs text-slate-500 truncate">{t.primaryTo}</p>
                      </div>
                      <span className="text-[11px] text-slate-400 shrink-0">
                        {fmtTime(t.lastMessageAt)}
                      </span>
                    </div>
                    <div className="mt-1 flex items-center gap-1.5">
                      {t.latest && !t.latest.success && (
                        <AlertCircle size={11} className="text-red-500 shrink-0" />
                      )}
                      <p className="text-xs text-slate-500 truncate">
                        {t.latest?.subject || '—'}
                      </p>
                    </div>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      {t.messageCount} email{t.messageCount === 1 ? '' : 's'}
                      {t.latest?.templateKey ? ` · ${templateLabel(t.latest.templateKey)}` : ''}
                    </p>
                  </button>
                );
              })
            )}
          </div>

          {pages > 1 && (
            <div className="flex items-center justify-between px-3 py-2 border-t border-slate-100 text-xs text-slate-500">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="flex items-center gap-1 disabled:opacity-40 hover:text-slate-800"
              >
                <ChevronLeft size={14} /> Prev
              </button>
              <span>
                {page} / {pages}
              </span>
              <button
                type="button"
                disabled={page >= pages}
                onClick={() => setPage((p) => Math.min(pages, p + 1))}
                className="flex items-center gap-1 disabled:opacity-40 hover:text-slate-800"
              >
                Next <ChevronRight size={14} />
              </button>
            </div>
          )}
        </div>

        {/* Thread pane */}
        <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden min-h-0 flex flex-col">
          {!activeTo ? (
            <div className="flex-1 flex flex-col items-center justify-center text-slate-400 gap-2 p-8">
              <Mail size={28} strokeWidth={1.5} />
              <p className="text-sm">Select a conversation to view emails</p>
            </div>
          ) : (
            <>
              <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-900 truncate">
                    {contactName || activeTo}
                  </p>
                  {contactName ? (
                    <p className="text-xs text-slate-500 truncate">{activeTo}</p>
                  ) : null}
                </div>
                <span className="text-xs text-slate-400 shrink-0">
                  {messages.length} message{messages.length === 1 ? '' : 's'}
                </span>
              </div>

              <div className="flex-1 min-h-0 p-4 bg-slate-50 space-y-3 overflow-y-auto">
                {threadLoading && messages.length === 0 ? (
                  <p className="text-sm text-slate-400 text-center py-8">Loading…</p>
                ) : messages.length === 0 ? (
                  <p className="text-sm text-slate-400 text-center py-8">No emails in this thread.</p>
                ) : (
                  messages.map((m) => {
                    const expanded = expandedId === m.id;
                    const toList = recipients(m.to);
                    return (
                      <div key={m.id} className="flex ml-auto flex-row-reverse max-w-[min(100%,560px)]">
                        <div
                          className={`rounded-2xl rounded-br-md px-3.5 py-2.5 shadow-sm ${
                            m.success
                              ? 'bg-teal-500 text-white'
                              : 'bg-red-50 text-red-900 border border-red-200'
                          }`}
                        >
                          <div className="flex items-center gap-1.5 mb-1">
                            {m.success ? (
                              <Check size={12} strokeWidth={2.5} className="opacity-80" />
                            ) : (
                              <AlertCircle size={12} strokeWidth={2.5} />
                            )}
                            <span className={`text-[11px] font-medium ${m.success ? 'text-teal-100' : 'text-red-600'}`}>
                              {templateLabel(m.templateKey)}
                              {m.order?.uvOrderId ? ` · ${m.order.uvOrderId}` : ''}
                            </span>
                          </div>
                          <p className="text-sm font-semibold leading-snug">{m.subject}</p>
                          {m.text && (
                            <p
                              className={`text-xs mt-1.5 whitespace-pre-wrap leading-relaxed ${
                                m.success ? 'text-teal-50' : 'text-red-800/80'
                              }`}
                            >
                              {expanded
                                ? m.text
                                : m.text.length > 280
                                  ? `${m.text.slice(0, 280)}…`
                                  : m.text}
                            </p>
                          )}
                          {!m.success && m.errorMessage && (
                            <p className="text-xs mt-1.5 text-red-700 font-medium">{m.errorMessage}</p>
                          )}
                          <div
                            className={`flex flex-wrap items-center gap-2 mt-2 text-[10px] ${
                              m.success ? 'text-teal-100/90' : 'text-red-600/80'
                            }`}
                          >
                            <span>{fmt(m.createdAt)}</span>
                            {toList.length > 1 && <span>· To: {toList.join(', ')}</span>}
                            {m.resendId && <span>· {m.resendId.slice(0, 12)}…</span>}
                          </div>
                          <div className="flex flex-wrap gap-2 mt-2">
                            {(m.text?.length ?? 0) > 280 && (
                              <button
                                type="button"
                                onClick={() => setExpandedId(expanded ? null : m.id)}
                                className={`text-[11px] font-medium underline-offset-2 hover:underline ${
                                  m.success ? 'text-white' : 'text-red-800'
                                }`}
                              >
                                {expanded ? 'Show less' : 'Show more'}
                              </button>
                            )}
                            {m.html && (
                              <button
                                type="button"
                                onClick={() => setPreviewHtml(m.html)}
                                className={`text-[11px] font-medium underline-offset-2 hover:underline ${
                                  m.success ? 'text-white' : 'text-red-800'
                                }`}
                              >
                                View HTML
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
                <div ref={threadEndRef} />
              </div>
            </>
          )}
        </div>
      </div>

      {/* HTML preview modal */}
      {previewHtml && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
          onClick={() => setPreviewHtml(null)}
        >
          <div
            className="bg-white rounded-2xl shadow-xl w-full max-w-3xl max-h-[85vh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100">
              <p className="text-sm font-semibold text-slate-900">Email preview</p>
              <button
                type="button"
                onClick={() => setPreviewHtml(null)}
                className="p-1 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X size={16} />
              </button>
            </div>
            <iframe
              title="Email HTML preview"
              sandbox=""
              srcDoc={previewHtml}
              className="flex-1 w-full min-h-[60vh] bg-white"
            />
          </div>
        </div>
      )}
    </div>
  );
}
