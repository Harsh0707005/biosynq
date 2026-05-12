'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
    ChevronLeft,
    FileSpreadsheet,
    MessageCircle,
    MoreVertical,
    Plus,
    RefreshCw,
    Search,
    Send,
    Smartphone,
    Trash2,
    Upload,
    UserPlus,
    X,
} from 'lucide-react';
import Dropdown from '@/components/admin/Dropdown';

type TemplateStatus = string;
type HeaderFormat = 'NONE' | 'TEXT' | 'IMAGE' | 'VIDEO' | 'DOCUMENT';
type ButtonMode = 'NONE' | 'QUICK_REPLY' | 'CALL_TO_ACTION';
type CtaType = 'NONE' | 'URL' | 'PHONE_NUMBER';
export type ActiveTab = 'templates' | 'send' | 'chat';
export type WhatsAppTab = ActiveTab;

interface TemplateParamText {
    type: 'text';
    text: string;
}

interface TemplateButton {
    type: 'QUICK_REPLY' | 'URL' | 'PHONE_NUMBER';
    text: string;
    url?: string;
    phone_number?: string;
}

interface TemplateComponent {
    type: 'HEADER' | 'BODY' | 'FOOTER' | 'BUTTONS';
    format?: 'TEXT' | 'IMAGE' | 'VIDEO' | 'DOCUMENT';
    text?: string;
    buttons?: TemplateButton[];
}

interface WhatsAppTemplate {
    id: string;
    name: string;
    language: string;
    category: string;
    status: TemplateStatus;
    components?: TemplateComponent[];
}

interface AdminUserLite {
    id: string;
    name: string;
    phoneNumber: string;
}

interface TemplateRecipientChip {
    key: string;
    userId?: string;
    displayName: string;
    phone: string;
}

interface ChatMessage {
    id: string;
    direction: 'INBOUND' | 'OUTBOUND' | string;
    messageType: string;
    contentText: string | null;
    templateName?: string | null;
    templateLanguage?: string | null;
    mediaUrl?: string | null;
    status: string;
    createdAt: string;
}

interface ChatConversationItem {
    id: string;
    waPhoneNumber: string;
    user: { id: string; name: string; phoneNumber: string } | null;
    latestMessage: {
        id: string;
        direction: string;
        contentText: string | null;
        messageType: string;
        createdAt: string;
    } | null;
    updatedAt: string;
}

function getChatMessagePreview(message: {
    contentText?: string | null;
    messageType?: string | null;
    templateName?: string | null;
    mediaUrl?: string | null;
}) {
    if (message.contentText?.trim()) return message.contentText.trim();
    if (message.templateName) return `Template: ${message.templateName}`;
    if (message.mediaUrl) return 'Media message';
    if (message.messageType === 'interactive') return 'Interactive message';
    return `[${message.messageType || 'message'}]`;
}

const CATEGORY_OPTIONS = ['MARKETING', 'UTILITY', 'AUTHENTICATION'] as const;
const HEADER_FORMAT_OPTIONS: HeaderFormat[] = ['NONE', 'TEXT', 'IMAGE', 'VIDEO', 'DOCUMENT'];
const BUTTON_MODE_OPTIONS: ButtonMode[] = ['NONE', 'QUICK_REPLY', 'CALL_TO_ACTION'];
const DEFAULT_TEMPLATE_LANGUAGE = 'en_US';
const DEFAULT_ALLOW_CATEGORY_CHANGE = true;
const WHATSAPP_TAB_OPTIONS = [
    { value: 'templates', label: 'Templates' },
    { value: 'send', label: 'Send Message' },
    { value: 'chat', label: 'Chat' },
];
const STATUS_COLORS: Record<string, string> = {
    APPROVED: 'bg-green-100 text-green-700',
    PENDING: 'bg-yellow-100 text-yellow-700',
    REJECTED: 'bg-red-100 text-red-700',
    IN_APPEAL: 'bg-purple-100 text-purple-700',
    PAUSED: 'bg-slate-100 text-slate-700',
    DISABLED: 'bg-slate-100 text-slate-700',
    PENDING_DELETION: 'bg-orange-100 text-orange-700',
};

function StatusBadge({ status }: { status: string }) {
    const colorClass = STATUS_COLORS[status] || 'bg-slate-100 text-slate-700';
    return (
        <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${colorClass}`}>
            {status.replace(/_/g, ' ')}
        </span>
    );
}

export default function AdminWhatsAppTemplatesPage() {
    return <WhatsAppAdminScreen forcedTab="templates" />;
}

export function WhatsAppAdminScreen({ forcedTab }: { forcedTab?: WhatsAppTab }) {
    const [activeTab, setActiveTab] = useState<WhatsAppTab>((forcedTab ?? 'templates') as WhatsAppTab);
    const [templates, setTemplates] = useState<WhatsAppTemplate[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [creating, setCreating] = useState(false);
    const [createError, setCreateError] = useState<string | null>(null);
    const [createSuccess, setCreateSuccess] = useState<string | null>(null);

    const [name, setName] = useState('');
    const [category, setCategory] = useState<(typeof CATEGORY_OPTIONS)[number]>('UTILITY');
    const [headerFormat, setHeaderFormat] = useState<HeaderFormat>('NONE');
    const [headerText, setHeaderText] = useState('');
    const [bodyText, setBodyText] = useState('');
    const [footerText, setFooterText] = useState('');
    const [buttonMode, setButtonMode] = useState<ButtonMode>('NONE');
    const [quickReplyButtons, setQuickReplyButtons] = useState<string[]>(['']);
    const [ctaType, setCtaType] = useState<CtaType>('NONE');
    const [ctaText, setCtaText] = useState('');
    const [ctaUrl, setCtaUrl] = useState('');
    const [ctaPhone, setCtaPhone] = useState('');

    const [recipientChips, setRecipientChips] = useState<TemplateRecipientChip[]>([]);
    const [recipientDraft, setRecipientDraft] = useState('');
    const [recipientCommitHint, setRecipientCommitHint] = useState<string | null>(null);
    const [userLoading, setUserLoading] = useState(false);
    const [userResults, setUserResults] = useState<AdminUserLite[]>([]);
    const [showRecipientSuggestions, setShowRecipientSuggestions] = useState(false);
    const [selectedTemplateId, setSelectedTemplateId] = useState('');
    const [templateValues, setTemplateValues] = useState<Record<string, string>>({});
    const [headerMediaLink, setHeaderMediaLink] = useState('');
    const [sendLoading, setSendLoading] = useState(false);
    const [sendError, setSendError] = useState<string | null>(null);
    const [sendSuccess, setSendSuccess] = useState<string | null>(null);
    const [chatSearch, setChatSearch] = useState('');
    const [chatLoading, setChatLoading] = useState(false);
    const [chatConversations, setChatConversations] = useState<ChatConversationItem[]>([]);
    const [activeChatId, setActiveChatId] = useState<string | null>(null);
    const [chatMessagesLoading, setChatMessagesLoading] = useState(false);
    const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
    const [chatHeader, setChatHeader] = useState<{ name: string; phone: string } | null>(null);
    const [chatDraft, setChatDraft] = useState('');
    const [chatSending, setChatSending] = useState(false);
    const [chatSendError, setChatSendError] = useState<string | null>(null);
    const [automationPausedForActiveChat, setAutomationPausedForActiveChat] = useState(false);
    const [openChatMenu, setOpenChatMenu] = useState<{ id: string; placement: 'above' | 'below' } | null>(null);
    const [showAddChatModal, setShowAddChatModal] = useState(false);
    type AddChatModalView = 'menu' | 'manual' | 'bulk';
    const [addChatModalView, setAddChatModalView] = useState<AddChatModalView>('menu');
    const [manualRows, setManualRows] = useState(() => [
        { id: crypto.randomUUID(), name: '', phone: '' },
    ]);
    const [manualSubmitLoading, setManualSubmitLoading] = useState(false);
    const [manualSubmitError, setManualSubmitError] = useState<string | null>(null);
    const [bulkImportLoading, setBulkImportLoading] = useState(false);
    const [bulkImportError, setBulkImportError] = useState<string | null>(null);
    const [importSummary, setImportSummary] = useState<string | null>(null);

    const [pendingClearConversation, setPendingClearConversation] = useState<ChatConversationItem | null>(null);
    const [clearingConversation, setClearingConversation] = useState(false);
    const [pendingDeleteMessage, setPendingDeleteMessage] = useState<{
        id: string;
        preview: string;
        conversationId: string;
    } | null>(null);
    const [deletingMessageId, setDeletingMessageId] = useState<string | null>(null);
    const [pendingDeleteTemplate, setPendingDeleteTemplate] = useState<WhatsAppTemplate | null>(null);
    const [deletingTemplateId, setDeletingTemplateId] = useState<string | null>(null);

    const messagesEndRef = useRef<HTMLDivElement>(null);
    const activeChatIdRef = useRef<string | null>(null);
    const chatSearchRef = useRef('');
    const deletingMessageIdsRef = useRef<Set<string>>(new Set());
    activeChatIdRef.current = activeChatId;
    chatSearchRef.current = chatSearch;

    const fetchTemplates = useCallback(async () => {
        setLoading(true);
        setError(null);
        try {
            const res = await fetch('/api/admin/whatsapp/templates');
            const data = await res.json();
            if (!res.ok) throw new Error(data?.error || 'Failed to load templates');
            setTemplates((data.templates || []) as WhatsAppTemplate[]);
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Failed to load templates');
            setTemplates([]);
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        fetchTemplates();
    }, [fetchTemplates]);

    useEffect(() => {
        if (forcedTab) setActiveTab(forcedTab);
    }, [forcedTab]);

    const fetchChats = useCallback(async (search = '', silent = false) => {
        if (!silent) setChatLoading(true);
        try {
            const qs = new URLSearchParams();
            if (search.trim()) qs.set('search', search.trim());
            const res = await fetch(`/api/admin/whatsapp/chats${qs.toString() ? `?${qs}` : ''}`);
            const data = await res.json();
            const newConversations = (data.conversations || []) as ChatConversationItem[];
            setChatConversations(prev => {
                const prevSig = prev.map(c => `${c.id}:${c.updatedAt}`).join(',');
                const newSig = newConversations.map(c => `${c.id}:${c.updatedAt}`).join(',');
                return prevSig === newSig ? prev : newConversations;
            });
        } finally {
            if (!silent) setChatLoading(false);
        }
    }, []);

    const fetchChatMessages = useCallback(async (conversationId: string, silent = false) => {
        if (!silent) setChatMessagesLoading(true);
        try {
            const res = await fetch(`/api/admin/whatsapp/chats/${conversationId}/messages`);
            const data = await res.json();
            const conversation = data.conversation;
            const deletingIds = deletingMessageIdsRef.current;
            const newMessages = ((conversation?.messages || []) as ChatMessage[]).filter(
                (message) => !deletingIds.has(message.id)
            );
            setChatMessages(prev => {
                const lastPrev = prev[prev.length - 1]?.id;
                const lastNew = newMessages[newMessages.length - 1]?.id;
                if (newMessages.length === prev.length && lastPrev === lastNew) return prev;
                return newMessages;
            });
            setChatHeader(
                conversation
                    ? {
                          name: conversation.user?.name || 'Unknown User',
                          phone: conversation.user?.phoneNumber || conversation.waPhoneNumber,
                      }
                    : null
            );
        } finally {
            if (!silent) setChatMessagesLoading(false);
        }
    }, []);

    useEffect(() => {
        if (activeTab !== 'chat') return;
        fetchChats(chatSearch);
    }, [activeTab, fetchChats, chatSearch]);

    useEffect(() => {
        if (activeTab !== 'chat') return;
        const events = new EventSource('/api/admin/whatsapp/chats/stream');

        events.addEventListener('message', (raw) => {
            try {
                const parsed = JSON.parse((raw as MessageEvent).data) as { conversationId?: string };
                fetchChats(chatSearchRef.current, true);
                if (parsed?.conversationId && activeChatIdRef.current === parsed.conversationId) {
                    fetchChatMessages(parsed.conversationId, true);
                }
            } catch {
                // ignore malformed events
            }
        });

        return () => {
            events.close();
        };
    }, [activeTab, fetchChats, fetchChatMessages]);

    useEffect(() => {
        if (activeTab !== 'chat') return;
        const interval = setInterval(() => {
            fetchChats(chatSearchRef.current, true);
            if (activeChatIdRef.current) {
                fetchChatMessages(activeChatIdRef.current, true);
            }
        }, 2000);
        return () => clearInterval(interval);
    }, [activeTab, fetchChats, fetchChatMessages]);

    useEffect(() => {
        messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }, [chatMessages]);

    useEffect(() => {
        if (activeTab !== 'chat' || !activeChatId) {
            setAutomationPausedForActiveChat(false);
            return;
        }

        let stopped = false;
        const heartbeat = async () => {
            try {
                await fetch(`/api/admin/whatsapp/chats/${activeChatId}/presence`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ ttlMs: 20000 }),
                });
                if (!stopped) setAutomationPausedForActiveChat(true);
            } catch {
                if (!stopped) setAutomationPausedForActiveChat(false);
            }
        };

        heartbeat();
        const interval = setInterval(heartbeat, 12000);

        return () => {
            stopped = true;
            clearInterval(interval);
            fetch(`/api/admin/whatsapp/chats/${activeChatId}/presence`, { method: 'DELETE' }).catch(() => {});
        };
    }, [activeTab, activeChatId]);

    useEffect(() => {
        setOpenChatMenu(null);
    }, [activeChatId, chatSearch]);

    function toConversationPreviewMessage(message: ChatMessage): ChatConversationItem['latestMessage'] {
        return {
            id: message.id,
            direction: message.direction,
            contentText: message.contentText,
            messageType: message.messageType,
            createdAt: message.createdAt,
        };
    }

    async function handleSendChatMessage(e: React.FormEvent) {
        e.preventDefault();
        if (!activeChatId) return;
        const message = chatDraft.trim();
        if (!message) return;

        setChatSendError(null);
        setChatSending(true);
        try {
            const res = await fetch(`/api/admin/whatsapp/chats/${activeChatId}/send`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ message }),
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data?.error || 'Failed to send message');
            setChatDraft('');
            await fetchChatMessages(activeChatId);
            await fetchChats(chatSearch);
        } catch (err) {
            setChatSendError(err instanceof Error ? err.message : 'Failed to send message');
        } finally {
            setChatSending(false);
        }
    }

    function openAddChatModal() {
        setAddChatModalView('menu');
        setManualRows([{ id: crypto.randomUUID(), name: '', phone: '' }]);
        setManualSubmitError(null);
        setBulkImportError(null);
        setImportSummary(null);
        setShowAddChatModal(true);
    }

    function closeAddChatModal() {
        setShowAddChatModal(false);
        setAddChatModalView('menu');
        setManualSubmitError(null);
        setBulkImportError(null);
        setImportSummary(null);
    }

    async function downloadImportTemplate() {
        setBulkImportError(null);
        try {
            const res = await fetch('/api/admin/whatsapp/chats/import-template');
            if (!res.ok) {
                const data = await res.json().catch(() => ({}));
                throw new Error(data?.error || 'Failed to download template');
            }
            const blob = await res.blob();
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = 'whatsapp-users-import-template.xlsx';
            a.click();
            URL.revokeObjectURL(url);
        } catch (err) {
            setBulkImportError(err instanceof Error ? err.message : 'Download failed');
        }
    }

    async function handleManualBulkSubmit(e: React.FormEvent) {
        e.preventDefault();
        setManualSubmitError(null);
        const users = manualRows
            .map((row) => ({ name: row.name.trim(), phone: row.phone.trim() }))
            .filter((row) => row.phone);
        if (!users.length) {
            setManualSubmitError('Enter at least one phone number.');
            return;
        }

        setManualSubmitLoading(true);
        try {
            const res = await fetch('/api/admin/whatsapp/chats/start/bulk', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ users }),
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data?.error || 'Import failed');

            const s = data.summary as {
                created?: number;
                existing?: number;
                skipped?: number;
                errors?: number;
            };
            setImportSummary(
                `Done: ${s.created ?? 0} new, ${s.existing ?? 0} already in list, ${s.skipped ?? 0} skipped, ${s.errors ?? 0} errors.`
            );
            await fetchChats(chatSearch);
        } catch (err) {
            setManualSubmitError(err instanceof Error ? err.message : 'Import failed');
        } finally {
            setManualSubmitLoading(false);
        }
    }

    async function handleBulkFileChange(fileList: FileList | null) {
        const file = fileList?.[0];
        if (!file) return;
        setBulkImportError(null);
        setImportSummary(null);
        setBulkImportLoading(true);
        try {
            const fd = new FormData();
            fd.append('file', file);
            const res = await fetch('/api/admin/whatsapp/chats/import', {
                method: 'POST',
                body: fd,
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data?.error || 'Import failed');

            const s = data.summary as {
                created?: number;
                existing?: number;
                skipped?: number;
                errors?: number;
            };
            setImportSummary(
                `Done: ${s.created ?? 0} new, ${s.existing ?? 0} already in list, ${s.skipped ?? 0} skipped, ${s.errors ?? 0} errors.`
            );
            await fetchChats(chatSearch);
        } catch (err) {
            setBulkImportError(err instanceof Error ? err.message : 'Import failed');
        } finally {
            setBulkImportLoading(false);
        }
    }

    async function handleClearConversation() {
        if (!pendingClearConversation) return;
        const convId = pendingClearConversation.id;
        const previousMessages = chatMessages;
        const previousConversations = chatConversations;

        setClearingConversation(true);
        setChatSendError(null);
        setPendingClearConversation(null);
        setOpenChatMenu(null);
        setChatConversations((prev) =>
            prev.map((conversation) =>
                conversation.id === convId ? { ...conversation, latestMessage: null } : conversation
            )
        );
        if (activeChatId === convId) {
            setChatMessages([]);
        }

        try {
            const res = await fetch(`/api/admin/whatsapp/chats/${convId}/messages`, {
                method: 'DELETE',
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) throw new Error(data?.error || 'Failed to clear conversation');
            await fetchChats(chatSearch, true);
            if (activeChatId === convId) {
                await fetchChatMessages(convId, true);
            }
        } catch (err) {
            setChatMessages(previousMessages);
            setChatConversations(previousConversations);
            setChatSendError(err instanceof Error ? err.message : 'Failed to clear conversation');
        } finally {
            setClearingConversation(false);
        }
    }

    async function handleDeleteOneMessage() {
        if (!pendingDeleteMessage) return;
        const { id: messageId, conversationId } = pendingDeleteMessage;
        const previousMessages = chatMessages;
        const previousConversations = chatConversations;
        const nextMessages = chatMessages.filter((message) => message.id !== messageId);
        const nextLatestMessage = nextMessages.length ? toConversationPreviewMessage(nextMessages[nextMessages.length - 1]) : null;

        setDeletingMessageId(messageId);
        deletingMessageIdsRef.current = new Set(deletingMessageIdsRef.current).add(messageId);
        setChatSendError(null);
        setPendingDeleteMessage(null);
        if (activeChatId === conversationId) {
            setChatMessages(nextMessages);
        }
        setChatConversations((prev) =>
            prev.map((conversation) =>
                conversation.id === conversationId
                    ? { ...conversation, latestMessage: nextLatestMessage }
                    : conversation
            )
        );

        try {
            const res = await fetch(`/api/admin/whatsapp/chats/${conversationId}/messages/${messageId}`, {
                method: 'DELETE',
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) throw new Error(data?.error || 'Failed to delete message');
            if (activeChatId === conversationId) {
                await fetchChatMessages(conversationId, true);
            }
            await fetchChats(chatSearch, true);
        } catch (err) {
            setChatMessages(previousMessages);
            setChatConversations(previousConversations);
            setChatSendError(err instanceof Error ? err.message : 'Failed to delete message');
        } finally {
            const nextDeletingIds = new Set(deletingMessageIdsRef.current);
            nextDeletingIds.delete(messageId);
            deletingMessageIdsRef.current = nextDeletingIds;
            setDeletingMessageId(null);
        }
    }

    const sortedTemplates = useMemo(() => {
        return [...templates].sort((a, b) => a.name.localeCompare(b.name));
    }, [templates]);
    const templateOptions = useMemo(
        () => sortedTemplates.map((t) => ({ value: t.id, label: `${t.name} (${t.status})` })),
        [sortedTemplates]
    );
    const selectedTemplate = useMemo(
        () => sortedTemplates.find((t) => t.id === selectedTemplateId) || null,
        [sortedTemplates, selectedTemplateId]
    );

    const previewBody = useMemo(
        () => bodyText || 'Your template body message preview appears here.',
        [bodyText]
    );

    const previewHeaderText = useMemo(() => headerText || 'Header text preview', [headerText]);

    function buildComponentsPayload() {
        const components: Array<Record<string, unknown>> = [];

        if (headerFormat === 'TEXT' && headerText.trim()) {
            components.push({ type: 'HEADER', format: 'TEXT', text: headerText.trim() });
        } else if (['IMAGE', 'VIDEO', 'DOCUMENT'].includes(headerFormat)) {
            components.push({ type: 'HEADER', format: headerFormat });
        }

        components.push({ type: 'BODY', text: bodyText.trim() });

        if (footerText.trim()) {
            components.push({ type: 'FOOTER', text: footerText.trim() });
        }

        if (buttonMode === 'QUICK_REPLY') {
            const cleaned = quickReplyButtons.map((b) => b.trim()).filter(Boolean).slice(0, 3);
            if (cleaned.length) {
                components.push({
                    type: 'BUTTONS',
                    buttons: cleaned.map((text) => ({ type: 'QUICK_REPLY', text })),
                });
            }
        }

        if (buttonMode === 'CALL_TO_ACTION') {
            if (ctaType === 'URL' && ctaText.trim() && ctaUrl.trim()) {
                components.push({
                    type: 'BUTTONS',
                    buttons: [{ type: 'URL', text: ctaText.trim(), url: ctaUrl.trim() }],
                });
            }
            if (ctaType === 'PHONE_NUMBER' && ctaText.trim() && ctaPhone.trim()) {
                components.push({
                    type: 'BUTTONS',
                    buttons: [{ type: 'PHONE_NUMBER', text: ctaText.trim(), phone_number: ctaPhone.trim() }],
                });
            }
        }

        return components;
    }

    const sendVariables = useMemo(() => {
        if (!selectedTemplate?.components) return [];
        const out: Array<{ key: string; label: string; kind: 'placeholder' | 'buttonUrlVar' }> = [];
        const re = /\{\{(\d+)\}\}/g;

        selectedTemplate.components.forEach((component, componentIndex) => {
            if (component.text) {
                const matches = [...component.text.matchAll(re)];
                matches.forEach((m) => out.push({ key: `c${componentIndex}_p${m[1]}`, label: `Value for {{${m[1]}}}`, kind: 'placeholder' }));
            }
            component.buttons?.forEach((button, buttonIndex) => {
                if (button.url) {
                    const matches = [...button.url.matchAll(re)];
                    matches.forEach((m) =>
                        out.push({
                            key: `c${componentIndex}_b${buttonIndex}_p${m[1]}`,
                            label: `Button URL variable {{${m[1]}}} (${button.text})`,
                            kind: 'buttonUrlVar',
                        })
                    );
                }
            });
        });

        const deduped = new Map(out.map((item) => [item.key, item]));
        return Array.from(deduped.values());
    }, [selectedTemplate]);

    const selectedTemplateHasMediaHeader = useMemo(() => {
        if (!selectedTemplate?.components) return false;
        return selectedTemplate.components.some(
            (component) => component.type === 'HEADER' && ['IMAGE', 'VIDEO', 'DOCUMENT'].includes(component.format || '')
        );
    }, [selectedTemplate]);

    const normalizePhoneInput = useCallback((value: string): string => {
        const raw = value.trim();
        if (!raw) return '';
        const hasPlus = raw.startsWith('+');
        const digits = raw.replace(/\D/g, '');
        if (!digits) return '';
        if (hasPlus) return `+${digits}`;
        if (digits.startsWith('91') && digits.length >= 12) return `+${digits}`;
        if (digits.length === 10) return `+91${digits}`;
        return `+${digits}`;
    }, []);

    const recipientPreviewSummary = useMemo(() => {
        const lines = recipientChips.map((c) => `${c.displayName} (${c.phone})`);
        const pending = normalizePhoneInput(recipientDraft);
        if (recipientDraft.trim() && pending && !recipientChips.some((c) => c.phone === pending)) {
            lines.push(`${pending} (not confirmed — press comma or Send)`);
        }
        return lines;
    }, [recipientChips, recipientDraft, normalizePhoneInput]);

    const fetchUserSearch = useCallback(async () => {
        const query = recipientDraft.trim();
        if (!query) {
            setUserResults([]);
            return;
        }
        setUserLoading(true);
        try {
            const qs = new URLSearchParams({ search: query, page: '1', limit: '8' });
            const res = await fetch(`/api/admin/users?${qs}`);
            const data = await res.json();
            setUserResults((data.users || []) as AdminUserLite[]);
        } finally {
            setUserLoading(false);
        }
    }, [recipientDraft]);

    useEffect(() => {
        const query = recipientDraft.trim();
        if (!query || query.length < 2) {
            setUserResults([]);
            return;
        }
        const timer = setTimeout(() => {
            fetchUserSearch();
        }, 1000);
        return () => clearTimeout(timer);
    }, [recipientDraft, fetchUserSearch]);

    const commitRecipientDraft = useCallback(() => {
        const trimmed = recipientDraft.trim();
        if (!trimmed) {
            setRecipientCommitHint(null);
            return;
        }
        const phone = normalizePhoneInput(trimmed);
        if (!phone) {
            setRecipientCommitHint('Enter a valid phone number or choose someone from search.');
            return;
        }
        setRecipientCommitHint(null);
        setRecipientChips((prev) => {
            if (prev.some((c) => c.phone === phone)) {
                return prev;
            }
            return [
                ...prev,
                {
                    key: `manual-${phone}-${crypto.randomUUID()}`,
                    displayName: phone,
                    phone,
                },
            ];
        });
        setRecipientDraft('');
    }, [recipientDraft, normalizePhoneInput]);

    const addRecipientFromUser = useCallback((user: AdminUserLite) => {
        const phone = normalizePhoneInput(user.phoneNumber) || user.phoneNumber.trim();
        if (!phone) return;
        setRecipientCommitHint(null);
        setRecipientChips((prev) => {
            if (prev.some((c) => c.phone === phone)) {
                return prev;
            }
            return [
                ...prev,
                {
                    key: `user-${user.id}`,
                    userId: user.id,
                    displayName: user.name,
                    phone,
                },
            ];
        });
        setRecipientDraft('');
        setUserResults([]);
        setShowRecipientSuggestions(false);
    }, [normalizePhoneInput]);

    const removeRecipientChip = useCallback((key: string) => {
        setRecipientChips((prev) => prev.filter((c) => c.key !== key));
    }, []);

    async function handleSendTemplate(e: React.FormEvent) {
        e.preventDefault();
        setSendError(null);
        setSendSuccess(null);

        if (!selectedTemplate) {
            setSendError('Choose a template first.');
            return;
        }
        const draftPhone = normalizePhoneInput(recipientDraft);
        const phones = recipientChips.map((c) => c.phone);
        if (draftPhone && !phones.includes(draftPhone)) {
            phones.push(draftPhone);
        }
        if (!phones.length) {
            setSendError('Add at least one recipient — pick from search or type a phone number and press comma.');
            return;
        }
        if (selectedTemplateHasMediaHeader && !headerMediaLink.trim()) {
            setSendError('Media link is required for this template header.');
            return;
        }

        const componentsToSend: Array<{ type: 'body' | 'header' | 'button'; sub_type?: 'url' | 'quick_reply'; index?: string; parameters: Array<TemplateParamText | { type: 'image'; image: { link: string } } | { type: 'video'; video: { link: string } } | { type: 'document'; document: { link: string } }> }> = [];

        (selectedTemplate.components || []).forEach((component, componentIndex) => {
            if (component.type === 'BODY' && component.text) {
                const matches = [...component.text.matchAll(/\{\{(\d+)\}\}/g)];
                if (matches.length) {
                    componentsToSend.push({
                        type: 'body',
                        parameters: matches.map((m) => ({ type: 'text', text: templateValues[`c${componentIndex}_p${m[1]}`] || '' })),
                    });
                }
            }

            if (component.type === 'HEADER') {
                if (component.format === 'TEXT' && component.text) {
                    const matches = [...component.text.matchAll(/\{\{(\d+)\}\}/g)];
                    if (matches.length) {
                        componentsToSend.push({
                            type: 'header',
                            parameters: matches.map((m) => ({ type: 'text', text: templateValues[`c${componentIndex}_p${m[1]}`] || '' })),
                        });
                    }
                }
                if (['IMAGE', 'VIDEO', 'DOCUMENT'].includes(component.format || '') && headerMediaLink.trim()) {
                    const format = component.format?.toLowerCase() as 'image' | 'video' | 'document';
                    if (format === 'image') {
                        componentsToSend.push({ type: 'header', parameters: [{ type: 'image', image: { link: headerMediaLink.trim() } }] });
                    }
                    if (format === 'video') {
                        componentsToSend.push({ type: 'header', parameters: [{ type: 'video', video: { link: headerMediaLink.trim() } }] });
                    }
                    if (format === 'document') {
                        componentsToSend.push({ type: 'header', parameters: [{ type: 'document', document: { link: headerMediaLink.trim() } }] });
                    }
                }
            }

            if (component.type === 'BUTTONS' && component.buttons) {
                component.buttons.forEach((button, buttonIndex) => {
                    if (button.type !== 'URL' || !button.url) return;
                    const matches = [...button.url.matchAll(/\{\{(\d+)\}\}/g)];
                    if (!matches.length) return;
                    componentsToSend.push({
                        type: 'button',
                        sub_type: 'url',
                        index: String(buttonIndex),
                        parameters: matches.map((m) => ({ type: 'text', text: templateValues[`c${componentIndex}_b${buttonIndex}_p${m[1]}`] || '' })),
                    });
                });
            }
        });

        setSendLoading(true);
        try {
            const res = await fetch('/api/admin/whatsapp/send-template', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    to: phones.length === 1 ? phones[0] : phones,
                    templateName: selectedTemplate.name,
                    languageCode: selectedTemplate.language || 'en_US',
                    components: componentsToSend.length ? componentsToSend : undefined,
                }),
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data?.error || data?.detail || 'Failed to send template');

            type SendRow = { to: string; success: boolean; messageId?: string; error?: string };
            const rows = (data?.results as SendRow[] | undefined) ?? [];
            if (rows.length > 0) {
                const succeeded = rows.filter((r) => r.success);
                const failed = rows.filter((r) => !r.success);
                if (failed.length === 0) {
                    setSendError(null);
                    setSendSuccess(
                        succeeded.length === 1
                            ? `Template sent successfully${succeeded[0]?.messageId ? ` (ID: ${succeeded[0].messageId})` : ''}.`
                            : `Template sent to ${succeeded.length} recipients.`
                    );
                } else if (succeeded.length > 0) {
                    setSendSuccess(`Sent to ${succeeded.length} of ${rows.length} recipients.`);
                    setSendError(failed.map((f) => `${f.to}: ${f.error || 'failed'}`).join(' · '));
                } else {
                    setSendError(rows.map((r) => `${r.to}: ${r.error || 'failed'}`).join(' · '));
                }
            } else {
                setSendSuccess(`Template sent successfully${data?.messageId ? ` (ID: ${data.messageId})` : ''}.`);
            }
        } catch (err) {
            setSendError(err instanceof Error ? err.message : 'Failed to send template');
        } finally {
            setSendLoading(false);
        }
    }

    async function handleCreateTemplate(e: React.FormEvent) {
        e.preventDefault();
        setCreateError(null);
        setCreateSuccess(null);
        setCreating(true);
        try {
            const components = buildComponentsPayload();
            const res = await fetch('/api/admin/whatsapp/templates', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    name,
                    category,
                    language: DEFAULT_TEMPLATE_LANGUAGE,
                    allowCategoryChange: DEFAULT_ALLOW_CATEGORY_CHANGE,
                    components,
                }),
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data?.error || 'Failed to create template');

            setCreateSuccess(`Template "${data?.template?.name || name}" submitted successfully.`);
            setName('');
            setHeaderFormat('NONE');
            setHeaderText('');
            setBodyText('');
            setFooterText('');
            setButtonMode('NONE');
            setQuickReplyButtons(['']);
            setCtaType('NONE');
            setCtaText('');
            setCtaUrl('');
            setCtaPhone('');
            await fetchTemplates();
        } catch (err) {
            setCreateError(err instanceof Error ? err.message : 'Failed to create template');
        } finally {
            setCreating(false);
        }
    }

    async function handleDeleteTemplate() {
        if (!pendingDeleteTemplate) return;
        setDeletingTemplateId(pendingDeleteTemplate.id);
        setError(null);
        try {
            const nameQs = pendingDeleteTemplate.name
                ? `?name=${encodeURIComponent(pendingDeleteTemplate.name)}`
                : '';
            const res = await fetch(
                `/api/admin/whatsapp/templates/${encodeURIComponent(pendingDeleteTemplate.id)}${nameQs}`,
                { method: 'DELETE' }
            );
            const data = await res.json().catch(() => ({}));
            if (!res.ok) {
                const msg =
                    typeof data?.error === 'string'
                        ? data.error
                        : 'Failed to delete template';
                throw new Error(msg);
            }
            if (selectedTemplateId === pendingDeleteTemplate.id) {
                setSelectedTemplateId('');
            }
            setPendingDeleteTemplate(null);
            await fetchTemplates();
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Failed to delete template');
        } finally {
            setDeletingTemplateId(null);
        }
    }

    return (
        <div className={`space-y-6 max-w-7xl ${activeTab === 'chat' ? 'h-full overflow-hidden' : ''}`}>
            {pendingClearConversation && (
                <div
                    className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/45 backdrop-blur-[2px]"
                    onClick={() => {
                        if (!clearingConversation) setPendingClearConversation(null);
                    }}
                >
                    <div
                        className="w-full max-w-md rounded-2xl bg-white border border-slate-200 shadow-xl p-5"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <div className="flex items-start gap-3">
                            <div className="mt-0.5 p-2 rounded-full bg-red-50 text-red-600">
                                <Trash2 size={16} />
                            </div>
                            <div>
                                <h3 className="text-base font-semibold text-slate-900">Clear conversation?</h3>
                                <p className="text-sm text-slate-500 mt-1">
                                    All messages for{' '}
                                    <span className="font-medium text-slate-700">
                                        {pendingClearConversation.user?.name || pendingClearConversation.waPhoneNumber}
                                    </span>{' '}
                                    will be removed from this admin chat history.
                                </p>
                            </div>
                        </div>
                        <div className="mt-5 flex items-center justify-end gap-2">
                            <button
                                type="button"
                                onClick={() => {
                                    if (!clearingConversation) setPendingClearConversation(null);
                                }}
                                disabled={clearingConversation}
                                className="px-3.5 py-2 text-sm font-medium text-slate-600 bg-white border border-slate-200 rounded-xl hover:bg-slate-50 transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
                            >
                                Cancel
                            </button>
                            <button
                                type="button"
                                onClick={() => void handleClearConversation()}
                                disabled={clearingConversation}
                                className="px-3.5 py-2 text-sm font-medium text-white bg-red-600 rounded-xl hover:bg-red-700 transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
                            >
                                {clearingConversation ? 'Clearing…' : 'Clear conversation'}
                            </button>
                        </div>
                    </div>
                </div>
            )}
            {pendingDeleteMessage && (
                <div
                    className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/45 backdrop-blur-[2px]"
                    onClick={() => {
                        if (!deletingMessageId) setPendingDeleteMessage(null);
                    }}
                >
                    <div
                        className="w-full max-w-md rounded-2xl bg-white border border-slate-200 shadow-xl p-5"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <div className="flex items-start gap-3">
                            <div className="mt-0.5 p-2 rounded-full bg-red-50 text-red-600">
                                <Trash2 size={16} />
                            </div>
                            <div>
                                <h3 className="text-base font-semibold text-slate-900">Delete this message?</h3>
                                <p className="text-sm text-slate-500 mt-1 line-clamp-3">{pendingDeleteMessage.preview}</p>
                            </div>
                        </div>
                        <div className="mt-5 flex items-center justify-end gap-2">
                            <button
                                type="button"
                                onClick={() => {
                                    if (!deletingMessageId) setPendingDeleteMessage(null);
                                }}
                                disabled={Boolean(deletingMessageId)}
                                className="px-3.5 py-2 text-sm font-medium text-slate-600 bg-white border border-slate-200 rounded-xl hover:bg-slate-50 transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
                            >
                                Cancel
                            </button>
                            <button
                                type="button"
                                onClick={() => void handleDeleteOneMessage()}
                                disabled={Boolean(deletingMessageId)}
                                className="px-3.5 py-2 text-sm font-medium text-white bg-red-600 rounded-xl hover:bg-red-700 transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
                            >
                                {deletingMessageId ? 'Deleting…' : 'Delete message'}
                            </button>
                        </div>
                    </div>
                </div>
            )}
            {pendingDeleteTemplate && (
                <div
                    className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/45 backdrop-blur-[2px]"
                    onClick={() => {
                        if (!deletingTemplateId) setPendingDeleteTemplate(null);
                    }}
                >
                    <div
                        className="w-full max-w-md rounded-2xl bg-white border border-slate-200 shadow-xl p-5"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <div className="flex items-start gap-3">
                            <div className="mt-0.5 p-2 rounded-full bg-red-50 text-red-600">
                                <Trash2 size={16} />
                            </div>
                            <div>
                                <h3 className="text-base font-semibold text-slate-900">Delete template?</h3>
                                <p className="text-sm text-slate-500 mt-1">
                                    This removes{' '}
                                    <span className="font-medium text-slate-700">{pendingDeleteTemplate.name}</span>{' '}
                                    ({pendingDeleteTemplate.language}) from your WhatsApp Business Account. This cannot be
                                    undone.
                                </p>
                            </div>
                        </div>
                        <div className="mt-5 flex items-center justify-end gap-2">
                            <button
                                type="button"
                                onClick={() => {
                                    if (!deletingTemplateId) setPendingDeleteTemplate(null);
                                }}
                                disabled={Boolean(deletingTemplateId)}
                                className="px-3.5 py-2 text-sm font-medium text-slate-600 bg-white border border-slate-200 rounded-xl hover:bg-slate-50 transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
                            >
                                Cancel
                            </button>
                            <button
                                type="button"
                                onClick={() => void handleDeleteTemplate()}
                                disabled={Boolean(deletingTemplateId)}
                                className="px-3.5 py-2 text-sm font-medium text-white bg-red-600 rounded-xl hover:bg-red-700 transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
                            >
                                {deletingTemplateId ? 'Deleting…' : 'Delete template'}
                            </button>
                        </div>
                    </div>
                </div>
            )}
            <div className="flex items-center justify-between gap-4 flex-wrap">
                <div>
                    <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
                        <MessageCircle size={22} className="text-green-600" />
                        WhatsApp Templates
                    </h1>
                    <p className="text-slate-500 text-sm mt-1">Manage Meta WhatsApp Business API templates</p>
                </div>
                <button
                    type="button"
                    onClick={() => fetchTemplates()}
                    className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm border border-slate-200 text-slate-600 hover:bg-slate-50 transition"
                >
                    <RefreshCw size={14} />
                    Refresh
                </button>
            </div>

            {!forcedTab && (
                <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-3">
                    <Dropdown
                        value={activeTab}
                        onChange={(value) => setActiveTab(value as WhatsAppTab)}
                        options={WHATSAPP_TAB_OPTIONS}
                        className="w-56"
                    />
                </div>
            )}

            {activeTab === 'templates' && (
            <div className="grid grid-cols-1 xl:grid-cols-[1.55fr_1fr] gap-4">
                <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5">
                    <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                        <Plus size={15} className="text-green-600" />
                        Create Template
                    </h2>
                    <p className="text-xs text-slate-500 mt-1">
                        Meta-style flow: setup, content, buttons, and live preview.
                    </p>

                    <form onSubmit={handleCreateTemplate} className="space-y-5 mt-4">
                        <section className="space-y-3">
                            <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">Setup</p>
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                <input
                                    value={name}
                                    onChange={(e) => setName(e.target.value)}
                                    placeholder="template_name"
                                    className="px-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:border-teal-400"
                                    required
                                />
                                <Dropdown
                                    value={category}
                                    onChange={(value) => setCategory(value as (typeof CATEGORY_OPTIONS)[number])}
                                    options={CATEGORY_OPTIONS.map((option) => ({ value: option, label: option }))}
                                />
                            </div>
                        </section>

                        <section className="space-y-3">
                            <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">Template Content</p>
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                <Dropdown
                                    value={headerFormat}
                                    onChange={(value) => setHeaderFormat(value as HeaderFormat)}
                                    options={HEADER_FORMAT_OPTIONS.map((option) => ({ value: option, label: `Header: ${option}` }))}
                                />
                                {headerFormat === 'TEXT' && (
                                    <input
                                        value={headerText}
                                        onChange={(e) => setHeaderText(e.target.value)}
                                        placeholder="Header text"
                                        className="px-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:border-teal-400"
                                    />
                                )}
                            </div>
                            <textarea
                                value={bodyText}
                                onChange={(e) => setBodyText(e.target.value)}
                                placeholder="Body (supports placeholders like {{1}}, {{2}})"
                                rows={5}
                                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm resize-none focus:outline-none focus:border-teal-400"
                                required
                            />
                            <input
                                value={footerText}
                                onChange={(e) => setFooterText(e.target.value)}
                                placeholder="Footer (optional)"
                                className="px-3 py-2 rounded-lg border border-slate-200 text-sm w-full focus:outline-none focus:border-teal-400"
                            />
                        </section>

                        <section className="space-y-3">
                            <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">Buttons</p>
                            <Dropdown
                                value={buttonMode}
                                onChange={(value) => setButtonMode(value as ButtonMode)}
                                options={BUTTON_MODE_OPTIONS.map((option) => ({ value: option, label: option.replace('_', ' ') }))}
                            />

                            {buttonMode === 'QUICK_REPLY' && (
                                <div className="space-y-2">
                                    {quickReplyButtons.map((text, idx) => (
                                        <input
                                            key={idx}
                                            value={text}
                                            onChange={(e) =>
                                                setQuickReplyButtons((prev) =>
                                                    prev.map((item, i) => (i === idx ? e.target.value : item))
                                                )
                                            }
                                            placeholder={`Quick reply ${idx + 1}`}
                                            className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:border-teal-400"
                                        />
                                    ))}
                                    {quickReplyButtons.length < 3 && (
                                        <button
                                            type="button"
                                            onClick={() => setQuickReplyButtons((prev) => [...prev, ''])}
                                            className="text-xs text-teal-700 font-medium"
                                        >
                                            + Add quick reply
                                        </button>
                                    )}
                                </div>
                            )}

                            {buttonMode === 'CALL_TO_ACTION' && (
                                <div className="space-y-2">
                                    <Dropdown
                                        value={ctaType}
                                        onChange={(value) => setCtaType(value as CtaType)}
                                        options={[
                                            { value: 'NONE', label: 'Choose CTA type' },
                                            { value: 'URL', label: 'Visit Website' },
                                            { value: 'PHONE_NUMBER', label: 'Call Phone Number' },
                                        ]}
                                    />
                                    {ctaType !== 'NONE' && (
                                        <>
                                            <input
                                                value={ctaText}
                                                onChange={(e) => setCtaText(e.target.value)}
                                                placeholder="Button text"
                                                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:border-teal-400"
                                            />
                                            {ctaType === 'URL' ? (
                                                <input
                                                    value={ctaUrl}
                                                    onChange={(e) => setCtaUrl(e.target.value)}
                                                    placeholder="https://example.com"
                                                    className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:border-teal-400"
                                                />
                                            ) : (
                                                <input
                                                    value={ctaPhone}
                                                    onChange={(e) => setCtaPhone(e.target.value)}
                                                    placeholder="+919999999999"
                                                    className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:border-teal-400"
                                                />
                                            )}
                                        </>
                                    )}
                                </div>
                            )}
                        </section>

                        <div className="flex items-center gap-3">
                            <button
                                type="submit"
                                disabled={creating}
                                className="px-4 py-2 rounded-lg bg-green-600 text-white text-sm font-semibold hover:bg-green-700 disabled:opacity-50 transition"
                            >
                                {creating ? 'Creating…' : 'Submit Template to Meta'}
                            </button>
                            {createError && <p className="text-xs text-red-600">{createError}</p>}
                            {createSuccess && <p className="text-xs text-green-700">{createSuccess}</p>}
                        </div>
                    </form>
                </div>

                <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5">
                    <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                        <Smartphone size={15} className="text-slate-600" />
                        Live Preview
                    </h3>
                    <p className="text-xs text-slate-500 mt-1">Preview updates by template format and content.</p>
                    <div className="mt-4 bg-slate-900 rounded-[24px] p-3 max-w-xs mx-auto">
                        <div className="bg-[#efeae2] rounded-[20px] p-3 min-h-[440px]">
                            <div className="bg-white rounded-xl shadow-sm p-3 space-y-2">
                                {headerFormat !== 'NONE' && (
                                    <div className="rounded-lg border border-slate-200 bg-slate-50 p-2 text-xs text-slate-600">
                                        {headerFormat === 'TEXT' ? previewHeaderText : `Sample ${headerFormat} header`}
                                    </div>
                                )}
                                <p className="text-sm text-slate-800 whitespace-pre-wrap">{previewBody}</p>
                                {footerText.trim() && <p className="text-[11px] text-slate-500">{footerText}</p>}
                                {buttonMode === 'QUICK_REPLY' && (
                                    <div className="pt-1 space-y-1">
                                        {quickReplyButtons
                                            .map((button) => button.trim())
                                            .filter(Boolean)
                                            .map((button, idx) => (
                                                <button
                                                    key={`${button}-${idx}`}
                                                    type="button"
                                                    className="w-full text-center text-xs text-teal-700 font-medium border border-teal-100 rounded-lg py-1.5 bg-teal-50"
                                                >
                                                    {button}
                                                </button>
                                            ))}
                                    </div>
                                )}
                                {buttonMode === 'CALL_TO_ACTION' && ctaType !== 'NONE' && ctaText.trim() && (
                                    <button
                                        type="button"
                                        className="w-full text-center text-xs text-teal-700 font-medium border border-teal-100 rounded-lg py-1.5 bg-teal-50"
                                    >
                                        {ctaText}
                                    </button>
                                )}
                            </div>
                            <div className="mt-3 text-center text-[10px] text-slate-500">Business template preview</div>
                        </div>
                    </div>
                </div>
            </div>
            )}

            {activeTab === 'send' && (
                <div className="grid grid-cols-1 xl:grid-cols-[1.45fr_1fr] gap-4">
                    <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5">
                        <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                            <Send size={15} className="text-green-600" />
                            Send Template Message
                        </h2>
                        <p className="text-xs text-slate-500 mt-1">
                            Add one or more recipients (search or phone + comma), choose a template, then fill placeholders.
                        </p>

                        <form onSubmit={handleSendTemplate} className="space-y-4 mt-4">
                            <div className="space-y-2">
                                <label className="text-xs font-medium text-slate-500">Template</label>
                                <Dropdown
                                    value={selectedTemplateId}
                                    onChange={setSelectedTemplateId}
                                    options={templateOptions}
                                    placeholder="Choose template"
                                />
                            </div>

                            <div className="space-y-2">
                                <label className="text-xs font-medium text-slate-500">Recipients</label>
                                <div className="relative">
                                    <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                                    <input
                                        value={recipientDraft}
                                        onChange={(e) => {
                                            setRecipientDraft(e.target.value);
                                            setRecipientCommitHint(null);
                                            setShowRecipientSuggestions(true);
                                        }}
                                        onKeyDown={(e) => {
                                            if (e.key === ',' || (e.key === 'Enter' && recipientDraft.trim())) {
                                                e.preventDefault();
                                                commitRecipientDraft();
                                            }
                                        }}
                                        onFocus={() => setShowRecipientSuggestions(true)}
                                        onBlur={() => {
                                            window.setTimeout(() => setShowRecipientSuggestions(false), 120);
                                        }}
                                        placeholder={
                                            recipientChips.length ? 'Add another name or phone…' : 'Search name or phone, comma to add'
                                        }
                                        className="w-full pl-8 px-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:border-teal-400 focus:ring-1 focus:ring-teal-400/30"
                                    />
                                    {showRecipientSuggestions && (userLoading || userResults.length > 0) && (
                                        <div className="absolute z-20 mt-1 w-full max-h-52 overflow-y-auto border border-slate-100 rounded-lg bg-white shadow-sm">
                                            {userLoading ? (
                                                <p className="px-3 py-2 text-xs text-slate-400">Searching…</p>
                                            ) : (
                                                userResults.map((user) => (
                                                    <button
                                                        key={user.id}
                                                        type="button"
                                                        onClick={() => addRecipientFromUser(user)}
                                                        className={`w-full px-3 py-2 text-left text-sm border-b border-slate-100 last:border-0 ${
                                                            recipientChips.some((c) => c.userId === user.id)
                                                                ? 'bg-teal-50 text-teal-700'
                                                                : 'hover:bg-slate-50'
                                                        }`}
                                                    >
                                                        {user.name} · {user.phoneNumber}
                                                    </button>
                                                ))
                                            )}
                                        </div>
                                    )}
                                </div>
                                {recipientChips.length > 0 && (
                                    <div className="flex flex-wrap gap-2">
                                        {recipientChips.map((chip) => (
                                            <span
                                                key={chip.key}
                                                className="inline-flex items-center gap-2 max-w-full pl-2.5 pr-1 py-1 rounded-lg bg-teal-50 border border-teal-100 text-teal-900 text-xs"
                                            >
                                                <span className="flex min-w-0 flex-col gap-0 sm:flex-row sm:items-center sm:gap-1.5">
                                                    <span className="truncate font-medium">{chip.displayName}</span>
                                                    <span className="text-teal-700/90 shrink-0 tabular-nums">{chip.phone}</span>
                                                </span>
                                                <button
                                                    type="button"
                                                    onClick={() => removeRecipientChip(chip.key)}
                                                    className="shrink-0 p-1 rounded-md hover:bg-teal-100 text-teal-800"
                                                    aria-label={`Remove ${chip.displayName}`}
                                                >
                                                    <X size={14} strokeWidth={2.25} />
                                                </button>
                                            </span>
                                        ))}
                                    </div>
                                )}
                                {recipientCommitHint && (
                                    <p className="text-[11px] text-amber-700">{recipientCommitHint}</p>
                                )}
                                <p className="text-[11px] text-slate-400">
                                    Live search after 1s pause. Pick a user to add them, or type a phone and press comma. Remove
                                    recipients with the remove button on each row.
                                </p>
                            </div>

                            {selectedTemplateHasMediaHeader && (
                                <div className="space-y-2">
                                    <label className="text-xs font-medium text-slate-500">Header media URL</label>
                                    <input
                                        value={headerMediaLink}
                                        onChange={(e) => setHeaderMediaLink(e.target.value)}
                                        placeholder="https://..."
                                        className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:border-teal-400"
                                    />
                                </div>
                            )}

                            {sendVariables.length > 0 && (
                                <div className="space-y-2">
                                    <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">Template Inputs</p>
                                    {sendVariables.map((variable) => (
                                        <input
                                            key={variable.key}
                                            value={templateValues[variable.key] || ''}
                                            onChange={(e) =>
                                                setTemplateValues((prev) => ({ ...prev, [variable.key]: e.target.value }))
                                            }
                                            placeholder={variable.label}
                                            className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:border-teal-400"
                                        />
                                    ))}
                                </div>
                            )}

                            <div className="flex items-center gap-3">
                                <button
                                    type="submit"
                                    disabled={sendLoading}
                                    className="px-4 py-2 rounded-lg bg-green-600 text-white text-sm font-semibold hover:bg-green-700 disabled:opacity-50"
                                >
                                    {sendLoading ? 'Sending…' : 'Send Template Message'}
                                </button>
                                {sendError && <p className="text-xs text-red-600">{sendError}</p>}
                                {sendSuccess && <p className="text-xs text-green-700">{sendSuccess}</p>}
                            </div>
                        </form>
                    </div>

                    <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5">
                        <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                            <Smartphone size={15} className="text-slate-600" />
                            Send Preview
                        </h3>
                        <p className="text-xs text-slate-500 mt-1">
                            {recipientPreviewSummary.length ? (
                                <span className="block space-y-0.5">
                                    {recipientPreviewSummary.map((line, idx) => (
                                        <span key={`${idx}-${line.slice(0, 24)}`} className="block">
                                            {line}
                                        </span>
                                    ))}
                                </span>
                            ) : (
                                'Recipients: none yet'
                            )}
                        </p>
                        <div className="mt-4 bg-slate-900 rounded-[24px] p-3 max-w-xs mx-auto">
                            <div className="bg-[#efeae2] rounded-[20px] p-3 min-h-[420px]">
                                <div className="bg-white rounded-xl shadow-sm p-3 space-y-2">
                                    <p className="text-[11px] text-slate-500">
                                        {selectedTemplate ? selectedTemplate.name : 'Select a template'}
                                    </p>
                                    <p className="text-sm text-slate-800">
                                        {sendVariables.length ? 'Dynamic template values will be injected before send.' : 'No dynamic placeholders required.'}
                                    </p>
                                    {selectedTemplateHasMediaHeader && (
                                        <p className="text-xs text-slate-500">Media: {headerMediaLink || 'Not provided'}</p>
                                    )}
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {activeTab === 'chat' && (
                <>
                <div className="grid grid-cols-1 xl:grid-cols-[360px_1fr] gap-4 h-[calc(100vh-220px)] min-h-[520px] overflow-hidden">
                    <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden min-h-0 flex flex-col">
                        <div className="p-4 border-b border-slate-100">
                            <div className="flex items-center gap-2">
                                <div className="relative flex-1">
                                    <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                                    <input
                                        value={chatSearch}
                                        onChange={(e) => setChatSearch(e.target.value)}
                                        placeholder="Search by name or phone"
                                        className="w-full pl-8 px-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:border-teal-400"
                                    />
                                </div>
                                <button
                                    type="button"
                                    onClick={openAddChatModal}
                                    className="shrink-0 h-9 w-9 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 flex items-center justify-center"
                                    title="Add users"
                                >
                                    <Plus size={14} />
                                </button>
                            </div>
                        </div>
                        <div className="flex-1 min-h-0 overflow-y-auto">
                            {chatLoading ? (
                                <p className="px-4 py-4 text-sm text-slate-400">Loading chats…</p>
                            ) : chatConversations.length === 0 ? (
                                <p className="px-4 py-4 text-sm text-slate-400">No conversations found.</p>
                            ) : (
                                chatConversations.map((conversation) => (
                                    <div
                                        key={conversation.id}
                                        className={`relative border-b border-slate-100 transition-colors duration-150 hover:bg-slate-50 ${
                                            activeChatId === conversation.id ? 'bg-teal-50/60' : ''
                                        }`}
                                    >
                                        <button
                                            type="button"
                                            onClick={() => {
                                                setActiveChatId(conversation.id);
                                                fetchChatMessages(conversation.id);
                                            }}
                                            className="w-full text-left px-4 py-3 pr-12"
                                        >
                                            <p className="text-sm font-medium text-slate-800">
                                                {conversation.user?.name || conversation.waPhoneNumber}
                                            </p>
                                            <p className="text-xs text-slate-400">{conversation.user?.phoneNumber || conversation.waPhoneNumber}</p>
                                            {conversation.latestMessage && (
                                                <p className="text-xs text-slate-500 mt-1 truncate">
                                                    {conversation.latestMessage.direction === 'OUTBOUND' ? 'You: ' : 'User: '}
                                                    {getChatMessagePreview(conversation.latestMessage)}
                                                </p>
                                            )}
                                        </button>
                                        <button
                                            type="button"
                                            onClick={(event) => {
                                                event.stopPropagation();
                                                const hasRoomBelow = window.innerHeight - event.currentTarget.getBoundingClientRect().bottom > 96;
                                                setOpenChatMenu((current) =>
                                                    current?.id === conversation.id
                                                        ? null
                                                        : { id: conversation.id, placement: hasRoomBelow ? 'below' : 'above' }
                                                );
                                            }}
                                            className="absolute right-3 top-3 h-8 w-8 rounded-full text-slate-400 hover:bg-white hover:text-slate-700 flex items-center justify-center"
                                            aria-haspopup="menu"
                                            aria-expanded={openChatMenu?.id === conversation.id}
                                            aria-label="Conversation actions"
                                        >
                                            <MoreVertical size={16} />
                                        </button>
                                        {openChatMenu?.id === conversation.id && (
                                            <div
                                                role="menu"
                                                className={`absolute right-3 z-20 w-40 rounded-xl border border-slate-200 bg-white p-1 shadow-lg ${
                                                    openChatMenu.placement === 'above' ? 'bottom-11' : 'top-11'
                                                }`}
                                                onClick={(event) => event.stopPropagation()}
                                            >
                                                <button
                                                    type="button"
                                                    role="menuitem"
                                                    disabled={clearingConversation}
                                                    onClick={() => {
                                                        setOpenChatMenu(null);
                                                        setPendingClearConversation(conversation);
                                                    }}
                                                    className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-medium text-red-600 hover:bg-red-50 disabled:opacity-50"
                                                >
                                                    <Trash2 size={14} />
                                                    Clear conversation
                                                </button>
                                            </div>
                                        )}
                                    </div>
                                ))
                            )}
                        </div>
                    </div>

                    <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden flex flex-col min-h-0">
                        {activeChatId ? (
                            <>
                                <div className="px-5 py-3 border-b border-slate-100">
                                    <p className="text-sm font-semibold text-slate-900">{chatHeader?.name || 'Conversation'}</p>
                                    <p className="text-xs text-slate-400">{chatHeader?.phone || ''}</p>
                                    {automationPausedForActiveChat && (
                                        <p className="text-[11px] text-amber-700 bg-amber-50 border border-amber-200 rounded-md px-2 py-1 mt-2 inline-block">
                                            Automation replies are paused while this chat is open.
                                        </p>
                                    )}
                                </div>
                                <div className="flex-1 min-h-0 p-4 bg-slate-50 space-y-3 overflow-y-auto">
                                    {chatMessagesLoading ? (
                                        <p className="text-sm text-slate-400">Loading messages…</p>
                                    ) : chatMessages.length === 0 ? (
                                        <p className="text-sm text-slate-400">No messages in this conversation.</p>
                                    ) : (
                                        chatMessages.map((message) => {
                                            const outbound = message.direction === 'OUTBOUND';
                                            const canDeleteFromDb = !message.id.startsWith('context-');
                                            return (
                                                <div
                                                    key={message.id}
                                                    className={`flex gap-1.5 items-end max-w-[min(85%,28rem)] group ${
                                                        outbound ? 'ml-auto flex-row-reverse' : 'mr-auto'
                                                    }`}
                                                >
                                                    {canDeleteFromDb && (
                                                        <button
                                                            type="button"
                                                            aria-label="Delete message"
                                                            onClick={() => {
                                                                if (!activeChatId) return;
                                                                setPendingDeleteMessage({
                                                                    id: message.id,
                                                                    preview: getChatMessagePreview(message),
                                                                    conversationId: activeChatId,
                                                                });
                                                            }}
                                                            className="shrink-0 mb-1 h-8 w-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-red-600 hover:bg-red-50 opacity-0 group-hover:opacity-100 transition-opacity"
                                                        >
                                                            <Trash2 size={16} />
                                                        </button>
                                                    )}
                                                    <div
                                                        className={`min-w-0 rounded-xl px-3 py-2 text-sm transition-all duration-200 ease-out ${
                                                            outbound
                                                                ? 'bg-teal-500 text-white'
                                                                : 'bg-white text-slate-800 border border-slate-200'
                                                        }`}
                                                    >
                                                        <p>{getChatMessagePreview(message)}</p>
                                                        {(message.templateName || message.mediaUrl) && (
                                                            <p
                                                                className={`text-[10px] mt-1 ${outbound ? 'text-teal-100' : 'text-slate-500'}`}
                                                            >
                                                                {message.templateName ? `Template: ${message.templateName}` : ''}
                                                                {message.mediaUrl ? `${message.templateName ? ' · ' : ''}Media` : ''}
                                                            </p>
                                                        )}
                                                        <p className={`text-[10px] mt-1 ${outbound ? 'text-teal-100' : 'text-slate-400'}`}>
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
                                    <div ref={messagesEndRef} />
                                </div>
                                <form onSubmit={handleSendChatMessage} className="px-4 py-3 border-t border-slate-100 bg-white">
                                    <div className="flex gap-2">
                                        <input
                                            value={chatDraft}
                                            onChange={(e) => setChatDraft(e.target.value)}
                                            placeholder="Type a message..."
                                            className="flex-1 px-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:border-teal-400"
                                        />
                                        <button
                                            type="submit"
                                            disabled={chatSending || !chatDraft.trim()}
                                            className="px-4 py-2 rounded-lg bg-teal-600 text-white text-sm font-semibold hover:bg-teal-700 disabled:opacity-50 transition-all duration-150"
                                        >
                                            {chatSending ? 'Sending…' : 'Send'}
                                        </button>
                                    </div>
                                    {chatSendError && <p className="text-xs text-red-600 mt-2">{chatSendError}</p>}
                                </form>
                            </>
                        ) : (
                            <div className="flex-1 flex items-center justify-center text-sm text-slate-400">
                                Select a conversation to view chat history.
                            </div>
                        )}
                    </div>
                </div>

                {showAddChatModal && (
                    <div
                        className="fixed inset-0 z-[120] flex items-center justify-center bg-black/40 backdrop-blur-[2px] p-4"
                        role="dialog"
                        aria-modal="true"
                        aria-labelledby="add-chat-modal-title"
                        onClick={(e) => {
                            if (e.target === e.currentTarget) closeAddChatModal();
                        }}
                    >
                        <div
                            className="bg-white rounded-2xl border border-slate-200 shadow-xl max-w-lg w-full max-h-[90vh] overflow-y-auto"
                            onClick={(e) => e.stopPropagation()}
                        >
                            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
                                <h2 id="add-chat-modal-title" className="text-base font-semibold text-slate-900">
                                    {addChatModalView === 'menu' && 'Add users'}
                                    {addChatModalView === 'manual' && 'Add users manually'}
                                    {addChatModalView === 'bulk' && 'Bulk import'}
                                </h2>
                                <button
                                    type="button"
                                    onClick={closeAddChatModal}
                                    className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
                                    aria-label="Close"
                                >
                                    <X size={18} />
                                </button>
                            </div>

                            <div className="p-5 space-y-4">
                                {importSummary ? (
                                    <div className="space-y-4">
                                        <p className="text-sm text-slate-700">{importSummary}</p>
                                        <button
                                            type="button"
                                            onClick={() => {
                                                closeAddChatModal();
                                            }}
                                            className="w-full py-2.5 rounded-lg bg-teal-600 text-white text-sm font-semibold hover:bg-teal-700"
                                        >
                                            Close
                                        </button>
                                    </div>
                                ) : (
                                    <>
                                        {addChatModalView === 'menu' && (
                                            <div className="grid gap-3">
                                                <button
                                                    type="button"
                                                    onClick={() => setAddChatModalView('manual')}
                                                    className="flex items-center gap-3 w-full text-left px-4 py-3 rounded-xl border border-slate-200 hover:border-teal-300 hover:bg-teal-50/50 transition"
                                                >
                                                    <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-teal-100 text-teal-700">
                                                        <UserPlus size={20} />
                                                    </span>
                                                    <span>
                                                        <span className="block text-sm font-semibold text-slate-900">Add users manually</span>
                                                        <span className="block text-xs text-slate-500 mt-0.5">
                                                            Enter name and phone for one or more users (10-digit numbers without +91).
                                                        </span>
                                                    </span>
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => setAddChatModalView('bulk')}
                                                    className="flex items-center gap-3 w-full text-left px-4 py-3 rounded-xl border border-slate-200 hover:border-teal-300 hover:bg-teal-50/50 transition"
                                                >
                                                    <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-slate-100 text-slate-700">
                                                        <FileSpreadsheet size={20} />
                                                    </span>
                                                    <span>
                                                        <span className="block text-sm font-semibold text-slate-900">Bulk import</span>
                                                        <span className="block text-xs text-slate-500 mt-0.5">
                                                            Download the Excel template and upload a filled file.
                                                        </span>
                                                    </span>
                                                </button>
                                            </div>
                                        )}

                                        {addChatModalView === 'manual' && (
                                            <form onSubmit={handleManualBulkSubmit} className="space-y-4">
                                                <button
                                                    type="button"
                                                    onClick={() => {
                                                        setAddChatModalView('menu');
                                                        setManualSubmitError(null);
                                                    }}
                                                    className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 hover:text-teal-800"
                                                >
                                                    <ChevronLeft size={14} />
                                                    Back
                                                </button>
                                                <p className="text-xs text-slate-500">
                                                    Phone numbers can be 10 digits without country code; they are stored as +91…
                                                </p>
                                                <div className="space-y-3 max-h-[min(360px,50vh)] overflow-y-auto pr-1">
                                                    {manualRows.map((row) => (
                                                        <div
                                                            key={row.id}
                                                            className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_auto] gap-2 items-end"
                                                        >
                                                            <div>
                                                                <label className="text-[11px] font-medium text-slate-500">Name (optional)</label>
                                                                <input
                                                                    value={row.name}
                                                                    onChange={(e) =>
                                                                        setManualRows((prev) =>
                                                                            prev.map((r) =>
                                                                                r.id === row.id ? { ...r, name: e.target.value } : r
                                                                            )
                                                                        )
                                                                    }
                                                                    placeholder="Name"
                                                                    className="mt-0.5 w-full px-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:border-teal-400"
                                                                />
                                                            </div>
                                                            <div>
                                                                <label className="text-[11px] font-medium text-slate-500">Phone</label>
                                                                <input
                                                                    value={row.phone}
                                                                    onChange={(e) =>
                                                                        setManualRows((prev) =>
                                                                            prev.map((r) =>
                                                                                r.id === row.id ? { ...r, phone: e.target.value } : r
                                                                            )
                                                                        )
                                                                    }
                                                                    placeholder="9876543210"
                                                                    inputMode="tel"
                                                                    className="mt-0.5 w-full px-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:border-teal-400"
                                                                />
                                                            </div>
                                                            <button
                                                                type="button"
                                                                disabled={manualRows.length <= 1}
                                                                onClick={() =>
                                                                    setManualRows((prev) => prev.filter((r) => r.id !== row.id))
                                                                }
                                                                className="sm:mb-0.5 px-2 py-2 rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-50 disabled:opacity-40 text-xs"
                                                            >
                                                                Remove
                                                            </button>
                                                        </div>
                                                    ))}
                                                </div>
                                                <button
                                                    type="button"
                                                    onClick={() =>
                                                        setManualRows((prev) => [...prev, { id: crypto.randomUUID(), name: '', phone: '' }])
                                                    }
                                                    className="text-xs font-medium text-teal-700 hover:text-teal-800"
                                                >
                                                    + Add another user
                                                </button>
                                                {manualSubmitError && (
                                                    <p className="text-xs text-red-600">{manualSubmitError}</p>
                                                )}
                                                <button
                                                    type="submit"
                                                    disabled={manualSubmitLoading}
                                                    className="w-full py-2.5 rounded-lg bg-teal-600 text-white text-sm font-semibold hover:bg-teal-700 disabled:opacity-50"
                                                >
                                                    {manualSubmitLoading ? 'Importing…' : 'Import users'}
                                                </button>
                                            </form>
                                        )}

                                        {addChatModalView === 'bulk' && (
                                            <div className="space-y-4">
                                                <button
                                                    type="button"
                                                    onClick={() => {
                                                        setAddChatModalView('menu');
                                                        setBulkImportError(null);
                                                    }}
                                                    className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 hover:text-teal-800"
                                                >
                                                    <ChevronLeft size={14} />
                                                    Back
                                                </button>
                                                <p className="text-xs text-slate-500">
                                                    Use two columns: Name and Phone. Phone values should be 10-digit numbers without +91.
                                                </p>
                                                <div className="flex flex-col sm:flex-row gap-2">
                                                    <button
                                                        type="button"
                                                        onClick={downloadImportTemplate}
                                                        className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg border border-slate-200 text-sm font-medium text-slate-700 hover:bg-slate-50"
                                                    >
                                                        <FileSpreadsheet size={16} />
                                                        Download format
                                                    </button>
                                                    <label className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-teal-600 text-white text-sm font-semibold hover:bg-teal-700 cursor-pointer disabled:opacity-50">
                                                        <Upload size={16} />
                                                        {bulkImportLoading ? 'Importing…' : 'Upload import'}
                                                        <input
                                                            type="file"
                                                            accept=".xlsx,.xls"
                                                            className="sr-only"
                                                            disabled={bulkImportLoading}
                                                            onChange={(e) => {
                                                                void handleBulkFileChange(e.target.files);
                                                                e.target.value = '';
                                                            }}
                                                        />
                                                    </label>
                                                </div>
                                                {bulkImportError && <p className="text-xs text-red-600">{bulkImportError}</p>}
                                            </div>
                                        )}
                                    </>
                                )}
                            </div>
                        </div>
                    </div>
                )}
                </>
            )}

            {activeTab === 'templates' && (
            <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
                {error && <div className="px-5 py-3 text-sm text-red-700 bg-red-50 border-b border-red-100">{error}</div>}
                {loading ? (
                    <div className="px-5 py-8 text-sm text-slate-400">Loading templates…</div>
                ) : sortedTemplates.length === 0 ? (
                    <div className="px-5 py-8 text-sm text-slate-400">No templates found.</div>
                ) : (
                    <div className="overflow-x-auto">
                        <table className="w-full text-sm">
                            <thead>
                                <tr className="border-b border-slate-100 bg-slate-50/70">
                                    <th className="text-left px-5 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">Name</th>
                                    <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">Status</th>
                                    <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">Category</th>
                                    <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">Language</th>
                                    <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">Template ID</th>
                                    <th className="text-right px-5 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">
                                        Actions
                                    </th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-50">
                                {sortedTemplates.map((template) => (
                                    <tr key={template.id} className="hover:bg-slate-50/60">
                                        <td className="px-5 py-3 font-medium text-slate-800">{template.name}</td>
                                        <td className="px-4 py-3">
                                            <StatusBadge status={template.status} />
                                        </td>
                                        <td className="px-4 py-3 text-slate-600">{template.category}</td>
                                        <td className="px-4 py-3 text-slate-600">{template.language}</td>
                                        <td className="px-4 py-3 text-xs text-slate-400 font-mono">{template.id}</td>
                                        <td className="px-5 py-3 text-right">
                                            <button
                                                type="button"
                                                onClick={() => setPendingDeleteTemplate(template)}
                                                disabled={Boolean(deletingTemplateId)}
                                                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-red-700 bg-red-50 border border-red-100 rounded-lg hover:bg-red-100/80 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                                            >
                                                <Trash2 size={13} />
                                                Delete
                                            </button>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </div>
            )}
        </div>
    );
}
