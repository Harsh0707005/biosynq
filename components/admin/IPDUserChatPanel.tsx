'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { ExternalLink, LayoutTemplate, Loader2, MessageCircle, Send, X } from 'lucide-react';
import Dropdown from '@/components/admin/Dropdown';
import {
    ChatMessageBody,
    OutboundDeliveryTicks,
    type ChatMessage,
    type WhatsAppTemplate,
} from '@/components/admin/whatsapp/chatMessageRendering';
import { ChatChoicePanel, ChatChoiceToggle, chatChoiceError } from '@/components/admin/whatsapp/ChatChoiceComposer';
import { buildMultipleChoiceText, normalizeChoiceOptions, type AdminChoiceMode } from '@/lib/whatsapp/adminChoice';
import {
    buildSendTemplateComponents,
    firstNameFromDisplayName,
    hasBlankBodyOrHeaderText,
    hidesButtonUrlVars,
    isApprovedTemplate,
    isServerBuiltTemplate,
    listSendVariables,
    serverBuiltHint,
    shouldAutofillRecipientName,
    templateBodyPreview,
    templateHasMediaHeader,
} from '@/components/admin/whatsapp/templateSend';

interface IPDUserChatPanelProps {
    userName: string;
    userPhone: string;
}

interface ConversationListItem {
    id: string;
    waPhoneNumber: string;
    user: { id: string; phoneNumber: string } | null;
}

const POLL_INTERVAL_MS = 3000;

function digitsOnly(value: string): string {
    return value.replace(/\D/g, '');
}

/** Same-number check tolerant of +91 / 0 prefixes: compare on the trailing 10 digits. */
function samePhone(a: string, b: string): boolean {
    const da = digitsOnly(a);
    const db = digitsOnly(b);
    if (!da || !db) return false;
    if (da === db) return true;
    return da.slice(-10) === db.slice(-10) && da.slice(-10).length === 10;
}

/**
 * WhatsApp conversation with the IPD's user, embedded on the IPD detail page.
 * Reuses the admin chat APIs: conversation lookup, message history, realtime stream,
 * and the admin send endpoint. Does NOT mark presence / pause automation (unlike the
 * full WhatsApp inbox), so opening IPD to release does not suppress journey sends.
 */
export default function IPDUserChatPanel({ userName, userPhone }: IPDUserChatPanelProps) {
    const [conversationId, setConversationId] = useState<string | null>(null);
    const [resolving, setResolving] = useState(true);
    const [resolveError, setResolveError] = useState<string | null>(null);
    const [messages, setMessages] = useState<ChatMessage[]>([]);
    const [messagesLoading, setMessagesLoading] = useState(false);
    const [templates, setTemplates] = useState<WhatsAppTemplate[]>([]);
    const [draft, setDraft] = useState('');
    const [choiceEnabled, setChoiceEnabled] = useState(false);
    const [choiceMode, setChoiceMode] = useState<AdminChoiceMode>('single');
    const [choiceOptions, setChoiceOptions] = useState<string[]>(['', '']);
    const [sending, setSending] = useState(false);
    const [sendError, setSendError] = useState<string | null>(null);
    const [templatePickerOpen, setTemplatePickerOpen] = useState(false);
    const [selectedTemplateId, setSelectedTemplateId] = useState('');
    const [templateValues, setTemplateValues] = useState<Record<string, string>>({});
    const [headerMediaLink, setHeaderMediaLink] = useState('');

    const scrollRef = useRef<HTMLDivElement>(null);
    const conversationIdRef = useRef<string | null>(null);
    conversationIdRef.current = conversationId;

    const hasPhone = Boolean(digitsOnly(userPhone));

    const findConversation = useCallback(async (): Promise<string | null> => {
        const search = digitsOnly(userPhone).slice(-10);
        if (!search) return null;
        const res = await fetch(`/api/admin/whatsapp/chats?search=${encodeURIComponent(search)}`);
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data?.error || 'Failed to look up conversation');
        const rows = (data.conversations || []) as ConversationListItem[];
        const match = rows.find(
            (c) => samePhone(c.waPhoneNumber, userPhone) || (c.user ? samePhone(c.user.phoneNumber, userPhone) : false)
        );
        return match?.id ?? null;
    }, [userPhone]);

    const fetchMessages = useCallback(async (id: string, silent = false) => {
        if (!silent) setMessagesLoading(true);
        try {
            const res = await fetch(`/api/admin/whatsapp/chats/${id}/messages`);
            const data = await res.json().catch(() => ({}));
            if (!res.ok) return;
            setMessages((data.conversation?.messages || []) as ChatMessage[]);
        } catch {
            // keep whatever we already have
        } finally {
            if (!silent) setMessagesLoading(false);
        }
    }, []);

    // Resolve the conversation for this user's phone (no side effects: created lazily on first send).
    useEffect(() => {
        let cancelled = false;
        setConversationId(null);
        setMessages([]);
        setResolveError(null);
        if (!hasPhone) {
            setResolving(false);
            return;
        }
        setResolving(true);
        (async () => {
            try {
                const id = await findConversation();
                if (cancelled) return;
                setConversationId(id);
                if (id) await fetchMessages(id);
            } catch (err) {
                if (!cancelled) setResolveError(err instanceof Error ? err.message : 'Failed to load chat');
            } finally {
                if (!cancelled) setResolving(false);
            }
        })();
        return () => {
            cancelled = true;
        };
    }, [hasPhone, findConversation, fetchMessages]);

    // Loaded both to render template bubbles and to populate the send-template picker.
    useEffect(() => {
        let cancelled = false;
        fetch('/api/admin/whatsapp/templates')
            .then((res) => res.json())
            .then((data) => {
                if (!cancelled) setTemplates((data?.templates || []) as WhatsAppTemplate[]);
            })
            .catch(() => {});
        return () => {
            cancelled = true;
        };
    }, []);

    // Realtime updates via the admin SSE stream, with a polling fallback.
    useEffect(() => {
        if (!conversationId) return;
        const events = new EventSource('/api/admin/whatsapp/chats/stream');
        events.addEventListener('message', (raw) => {
            try {
                const parsed = JSON.parse((raw as MessageEvent).data) as { conversationId?: string };
                if (parsed?.conversationId && parsed.conversationId === conversationIdRef.current) {
                    fetchMessages(parsed.conversationId, true);
                }
            } catch {
                // ignore malformed events
            }
        });
        const interval = setInterval(() => {
            if (conversationIdRef.current) fetchMessages(conversationIdRef.current, true);
        }, POLL_INTERVAL_MS);
        return () => {
            events.close();
            clearInterval(interval);
        };
    }, [conversationId, fetchMessages]);

    // Do NOT call /presence here. This panel is always visible on the IPD page, so
    // marking admin-chat active would pause automation (including release templates)
    // while the doctor is only reviewing/releasing. Presence pause stays on the
    // dedicated /admin/whatsapp inbox only.

    useEffect(() => {
        const el = scrollRef.current;
        if (el) el.scrollTop = el.scrollHeight;
    }, [messages, messagesLoading]);

    const approvedTemplates = useMemo(
        () =>
            templates
                .filter(isApprovedTemplate)
                .slice()
                .sort((a, b) => a.name.localeCompare(b.name)),
        [templates]
    );
    const selectedTemplate = useMemo(
        () => approvedTemplates.find((t) => t.id === selectedTemplateId) || null,
        [approvedTemplates, selectedTemplateId]
    );
    const sendVariables = useMemo(() => listSendVariables(selectedTemplate), [selectedTemplate]);
    const hasMediaHeader = templateHasMediaHeader(selectedTemplate);
    const serverBuilt = isServerBuiltTemplate(selectedTemplate?.name ?? '');
    const autoLinkButtons = hidesButtonUrlVars(selectedTemplate?.name ?? '');
    const visibleVariables = sendVariables.filter(
        (variable) => !(variable.kind === 'buttonUrlVar' && autoLinkButtons)
    );
    const templateOptions = useMemo(
        () =>
            approvedTemplates.map((t) => ({
                value: t.id,
                label: `${t.name} · ${t.language}`,
            })),
        [approvedTemplates]
    );

    useEffect(() => {
        setTemplateValues({});
        setHeaderMediaLink('');
        if (!selectedTemplate) return;
        if (templateHasMediaHeader(selectedTemplate)) {
            const saved = localStorage.getItem(`wa_media_url_${selectedTemplate.id}`);
            if (saved) setHeaderMediaLink(saved);
        }
        if (shouldAutofillRecipientName(selectedTemplate.name) && userName.trim()) {
            const firstVar = listSendVariables(selectedTemplate).find((v) => v.kind === 'placeholder');
            if (firstVar) {
                setTemplateValues({ [firstVar.key]: firstNameFromDisplayName(userName) || userName.trim() });
            }
        }
    }, [selectedTemplate, userName]);

    async function handleSend(e: React.FormEvent) {
        e.preventDefault();
        const message = draft.trim();
        if (sending || !hasPhone) return;
        const optionError = chatChoiceError(choiceEnabled, choiceMode, choiceOptions);
        if (optionError) {
            setSendError(optionError);
            return;
        }
        if (!message) return;
        const options = normalizeChoiceOptions(choiceOptions);
        if (choiceEnabled && choiceMode === 'multiple' && buildMultipleChoiceText(message, options).length > 1024) {
            setSendError('Message plus options is too long (max 1024 characters).');
            return;
        }
        setSending(true);
        setSendError(null);
        try {
            let id = conversationId;
            if (!id) {
                const startRes = await fetch('/api/admin/whatsapp/chats/start', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ phone: userPhone, name: userName }),
                });
                const startData = await startRes.json().catch(() => ({}));
                if (!startRes.ok) throw new Error(startData?.error || 'Failed to start conversation');
                id = String(startData.conversationId);
                setConversationId(id);
            }
            const res = await fetch(`/api/admin/whatsapp/chats/${id}/send`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    message,
                    ...(choiceEnabled ? { choice: { mode: choiceMode, options } } : {}),
                }),
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) throw new Error(data?.detail || data?.error || 'Failed to send message');
            setDraft('');
            if (choiceEnabled) {
                setChoiceEnabled(false);
                setChoiceMode('single');
                setChoiceOptions(['', '']);
            }
            await fetchMessages(id, true);
        } catch (err) {
            setSendError(err instanceof Error ? err.message : 'Failed to send message');
        } finally {
            setSending(false);
        }
    }

    async function refreshAfterOutbound() {
        let id = conversationId;
        if (!id) id = await findConversation();
        if (!id) {
            await new Promise((resolve) => window.setTimeout(resolve, 500));
            id = await findConversation();
        }
        if (id) {
            setConversationId(id);
            await fetchMessages(id, true);
        }
    }

    async function handleSendTemplate() {
        if (sending || !hasPhone || !selectedTemplate) return;
        if (hasMediaHeader && !headerMediaLink.trim()) {
            setSendError('Media link is required for this template header.');
            return;
        }
        const components = buildSendTemplateComponents(selectedTemplate, templateValues, headerMediaLink);
        if (hasBlankBodyOrHeaderText(components)) {
            setSendError('Fill in all template input fields before sending.');
            return;
        }

        setSending(true);
        setSendError(null);
        try {
            const res = await fetch('/api/admin/whatsapp/send-template', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    templateName: selectedTemplate.name,
                    languageCode: selectedTemplate.language || 'en_US',
                    to: userPhone,
                    components: components.length ? components : undefined,
                }),
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) {
                throw new Error(data?.detail || data?.error || 'Failed to send template');
            }
            if (hasMediaHeader && headerMediaLink.trim()) {
                localStorage.setItem(`wa_media_url_${selectedTemplate.id}`, headerMediaLink.trim());
            }
            const resultId =
                Array.isArray(data?.results) && typeof data.results[0]?.conversationId === 'string'
                    ? (data.results[0].conversationId as string)
                    : null;
            if (resultId) {
                setConversationId(resultId);
                await fetchMessages(resultId, true);
            } else {
                await refreshAfterOutbound();
            }
            setTemplatePickerOpen(false);
            setSelectedTemplateId('');
            setTemplateValues({});
            setHeaderMediaLink('');
        } catch (err) {
            setSendError(err instanceof Error ? err.message : 'Failed to send template');
        } finally {
            setSending(false);
        }
    }

    const chatHref = hasPhone ? `/admin/whatsapp/chat?phone=${encodeURIComponent(userPhone)}` : '/admin/whatsapp/chat';

    return (
        <div className="flex flex-col h-[520px] rounded-xl border border-slate-200 bg-white shadow-sm overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-100 bg-slate-50/80 shrink-0">
                <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                        <MessageCircle size={14} className="text-teal-600 shrink-0" />
                        <p className="text-sm font-semibold text-slate-800 truncate">User Chat</p>
                    </div>
                    <Link
                        href={chatHref}
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-teal-600 hover:text-teal-700 shrink-0"
                    >
                        Open full chat <ExternalLink size={11} />
                    </Link>
                </div>
                <p className="text-xs text-slate-400 mt-0.5 truncate">
                    WhatsApp with {userName || 'user'}{hasPhone ? ` · ${userPhone}` : ''}
                </p>
            </div>

            <div ref={scrollRef} className="flex-1 overflow-y-auto px-3 py-3 space-y-2 min-h-0 bg-slate-50/60">
                {!hasPhone ? (
                    <p className="text-xs text-slate-400 text-center py-8 px-2">No phone number on this user.</p>
                ) : resolving || messagesLoading ? (
                    <div className="flex items-center justify-center gap-2 text-xs text-slate-400 py-8">
                        <Loader2 size={12} className="animate-spin" /> Loading chat…
                    </div>
                ) : resolveError ? (
                    <p className="text-xs text-red-600 text-center py-8 px-2">{resolveError}</p>
                ) : !conversationId ? (
                    <p className="text-xs text-slate-400 text-center py-8 px-2">
                        No WhatsApp conversation yet. Send a message or template to start one.
                    </p>
                ) : messages.length === 0 ? (
                    <p className="text-xs text-slate-400 text-center py-8 px-2">No messages in this conversation.</p>
                ) : (
                    messages.map((message) => {
                        const outbound = message.direction === 'OUTBOUND';
                        return (
                            <div
                                key={message.id}
                                className={`flex gap-1.5 items-end w-fit max-w-[92%] ${outbound ? 'ml-auto flex-row-reverse' : 'mr-auto'}`}
                            >
                                {outbound && (
                                    <div className="shrink-0 flex items-end pb-1 pr-0.5">
                                        <OutboundDeliveryTicks status={message.status} errorText={message.errorText} />
                                    </div>
                                )}
                                <div
                                    className={`min-w-0 max-w-full break-words rounded-xl px-3 py-2 text-sm ${
                                        outbound ? 'bg-teal-500 text-white' : 'bg-white text-slate-800 border border-slate-200'
                                    }`}
                                >
                                    {message.templateName && (
                                        <div className="flex items-center gap-1.5 mb-1 flex-wrap">
                                            <span
                                                className={`inline-flex items-center gap-1 text-[9px] font-semibold uppercase tracking-wide px-1.5 py-0.5 rounded-full shrink-0 ${
                                                    outbound ? 'bg-white/20 text-white' : 'bg-teal-50 text-teal-700 border border-teal-100'
                                                }`}
                                            >
                                                <LayoutTemplate size={9} />
                                                Template
                                            </span>
                                            <span
                                                className={`text-[10px] font-mono truncate ${outbound ? 'text-teal-100' : 'text-slate-400'}`}
                                                title={message.templateName}
                                            >
                                                {message.templateName}
                                            </span>
                                        </div>
                                    )}
                                    <ChatMessageBody message={message} outbound={outbound} templates={templates} />
                                    <p className={`text-[10px] mt-1 ${outbound ? 'text-teal-100/90 text-right' : 'text-slate-400'}`}>
                                        {new Date(message.createdAt).toLocaleString('en-IN', {
                                            day: 'numeric',
                                            month: 'short',
                                            hour: '2-digit',
                                            minute: '2-digit',
                                        })}
                                    </p>
                                </div>
                            </div>
                        );
                    })
                )}
            </div>

            <form onSubmit={handleSend} className="p-3 border-t border-slate-100 bg-white shrink-0 space-y-1.5">
                {sendError && <p className="text-xs text-red-600">{sendError}</p>}
                <ChatChoicePanel
                    enabled={choiceEnabled}
                    mode={choiceMode}
                    onModeChange={setChoiceMode}
                    options={choiceOptions}
                    onOptionsChange={setChoiceOptions}
                    disabled={sending}
                />
                {chatChoiceError(choiceEnabled, choiceMode, choiceOptions) && (
                    <p className="text-[11px] text-amber-700">
                        {chatChoiceError(choiceEnabled, choiceMode, choiceOptions)}
                    </p>
                )}
                {templatePickerOpen && (
                    <div className="space-y-2 rounded-xl border border-teal-100 bg-teal-50/40 p-2.5">
                        <div className="flex items-center justify-between gap-2">
                            <p className="text-[11px] font-semibold uppercase tracking-wider text-teal-800">
                                Send template
                            </p>
                            <button
                                type="button"
                                onClick={() => {
                                    setTemplatePickerOpen(false);
                                    setSendError(null);
                                }}
                                className="p-0.5 rounded text-teal-700 hover:bg-teal-100"
                                aria-label="Close template picker"
                            >
                                <X size={14} />
                            </button>
                        </div>
                        <Dropdown
                            value={selectedTemplateId}
                            onChange={setSelectedTemplateId}
                            options={templateOptions}
                            placeholder={
                                approvedTemplates.length ? 'Choose template' : 'No approved templates'
                            }
                            searchable
                            searchPlaceholder="Search templates…"
                            disabled={sending || !hasPhone || approvedTemplates.length === 0}
                        />
                        {selectedTemplate && (
                            <>
                                <div className="space-y-2 max-h-36 overflow-y-auto">
                                    {templateBodyPreview(selectedTemplate) && (
                                        <p className="text-[11px] text-slate-500 line-clamp-3 whitespace-pre-wrap">
                                            {templateBodyPreview(selectedTemplate)}
                                        </p>
                                    )}
                                    {hasMediaHeader && (
                                        <input
                                            value={headerMediaLink}
                                            onChange={(e) => setHeaderMediaLink(e.target.value)}
                                            onKeyDown={(e) => {
                                                if (e.key === 'Enter') {
                                                    e.preventDefault();
                                                    void handleSendTemplate();
                                                }
                                            }}
                                            placeholder="Header media URL (https://…)"
                                            disabled={sending}
                                            className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-teal-400"
                                        />
                                    )}
                                    {serverBuilt ? (
                                        <p className="text-[11px] text-slate-500">{serverBuiltHint(selectedTemplate.name)}</p>
                                    ) : (
                                        visibleVariables.map((variable, varIdx) => {
                                            const isNameField =
                                                shouldAutofillRecipientName(selectedTemplate.name) &&
                                                variable.kind === 'placeholder' &&
                                                (variable.key.endsWith('_pname') || varIdx === 0);
                                            return (
                                                <input
                                                    key={variable.key}
                                                    value={templateValues[variable.key] || ''}
                                                    onChange={(e) =>
                                                        setTemplateValues((prev) => ({
                                                            ...prev,
                                                            [variable.key]: e.target.value,
                                                        }))
                                                    }
                                                    onKeyDown={(e) => {
                                                        if (e.key === 'Enter') {
                                                            e.preventDefault();
                                                            void handleSendTemplate();
                                                        }
                                                    }}
                                                    placeholder={isNameField ? 'Recipient name' : variable.label}
                                                    disabled={sending}
                                                    className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-teal-400"
                                                />
                                            );
                                        })
                                    )}
                                    {autoLinkButtons && !serverBuilt && (
                                        <p className="text-[11px] text-slate-400">
                                            Button links are generated automatically.
                                        </p>
                                    )}
                                </div>
                                <button
                                    type="button"
                                    onClick={handleSendTemplate}
                                    disabled={sending || !hasPhone || resolving}
                                    className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-teal-600 text-white text-xs font-semibold hover:bg-teal-700 disabled:opacity-50 disabled:cursor-not-allowed"
                                >
                                    {sending ? <Loader2 size={12} className="animate-spin" /> : <LayoutTemplate size={12} />}
                                    {sending ? 'Sending…' : 'Send template'}
                                </button>
                            </>
                        )}
                    </div>
                )}
                <div className="flex gap-2">
                    <button
                        type="button"
                        onClick={() => {
                            setTemplatePickerOpen((open) => !open);
                            setSendError(null);
                            setChoiceEnabled(false);
                        }}
                        disabled={sending || !hasPhone || resolving}
                        className={`p-2 rounded-xl border transition-colors shrink-0 disabled:opacity-50 disabled:cursor-not-allowed ${
                            templatePickerOpen
                                ? 'border-teal-400 bg-teal-50 text-teal-700'
                                : 'border-slate-200 text-slate-500 hover:bg-slate-50 hover:text-slate-700'
                        }`}
                        aria-label="Send WhatsApp template"
                        aria-pressed={templatePickerOpen}
                        title="Send template"
                    >
                        <LayoutTemplate size={16} />
                    </button>
                    <ChatChoiceToggle
                        variant="field"
                        enabled={choiceEnabled}
                        disabled={sending || !hasPhone || resolving}
                        onEnabledChange={(next) => {
                            setChoiceEnabled(next);
                            setSendError(null);
                            if (next) setTemplatePickerOpen(false);
                        }}
                    />
                    <input
                        type="text"
                        value={draft}
                        onChange={(e) => setDraft(e.target.value)}
                        placeholder={hasPhone ? 'Message the user on WhatsApp…' : 'No phone number'}
                        disabled={sending || !hasPhone || resolving}
                        maxLength={1024}
                        className="flex-1 min-w-0 px-3 py-2 text-sm border border-slate-200 rounded-xl focus:outline-none focus:border-teal-400 focus:ring-2 focus:ring-teal-400/10 disabled:opacity-50"
                    />
                    <button
                        type="submit"
                        disabled={
                            sending ||
                            !hasPhone ||
                            resolving ||
                            !draft.trim() ||
                            Boolean(chatChoiceError(choiceEnabled, choiceMode, choiceOptions))
                        }
                        className="p-2 rounded-xl bg-teal-500 text-white hover:bg-teal-600 transition-colors disabled:opacity-50 disabled:cursor-not-allowed shrink-0"
                        aria-label="Send WhatsApp message"
                    >
                        {sending ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />}
                    </button>
                </div>
            </form>
        </div>
    );
}
