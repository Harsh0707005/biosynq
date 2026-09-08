'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
    AlertCircle,
    Bold,
    Check,
    CheckCheck,
    ChevronLeft,
    Code,
    Eye,
    FileDown,
    ExternalLink,
    FileSpreadsheet,
    FileText,
    Italic,
    LayoutTemplate,
    Loader2,
    MapPin,
    MessageCircle,
    MoreVertical,
    Paperclip,
    Pencil,
    Plus,
    RefreshCw,
    Search,
    Send,
    Smartphone,
    Strikethrough,
    Trash2,
    Upload,
    UserPlus,
    UserRound,
    X,
} from 'lucide-react';
import Dropdown from '@/components/admin/Dropdown';
import { normalizePhoneForWhatsApp } from '@/lib/whatsapp/phoneNormalize';

const CHAT_IMAGE_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const CHAT_DOCUMENT_MIME_TYPES = new Set(['application/pdf']);
const CHAT_IMAGE_MAX_BYTES = 5 * 1024 * 1024; // WhatsApp Cloud API image limit
const CHAT_DOCUMENT_MAX_BYTES = 50 * 1024 * 1024; // Matches admin media upload cap
const TEMPLATES_LIST_PAGE_SIZE = 40;

type ChatAttachmentDraft = {
    file: File;
    kind: 'image' | 'document';
    previewUrl: string | null;
};

function classifyChatAttachment(file: File): { kind: 'image' | 'document' } | { error: string } {
    const mime = (file.type || '').toLowerCase();
    const name = file.name || 'attachment';

    let kind: 'image' | 'document' | null = null;
    if (CHAT_IMAGE_MIME_TYPES.has(mime) || /\.(jpe?g|png|webp)$/i.test(name)) kind = 'image';
    else if (CHAT_DOCUMENT_MIME_TYPES.has(mime) || /\.pdf$/i.test(name)) kind = 'document';

    if (!kind) {
        return { error: 'Only JPEG/PNG/WebP images and PDF files are allowed.' };
    }

    const maxBytes = kind === 'image' ? CHAT_IMAGE_MAX_BYTES : CHAT_DOCUMENT_MAX_BYTES;
    if (file.size > maxBytes) {
        const maxMb = Math.round(maxBytes / (1024 * 1024));
        return { error: `${kind === 'image' ? 'Images' : 'PDFs'} must be under ${maxMb} MB.` };
    }

    return { kind };
}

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
    example?: string[];
}

interface TemplateComponent {
    type: 'HEADER' | 'BODY' | 'FOOTER' | 'BUTTONS';
    format?: 'TEXT' | 'IMAGE' | 'VIDEO' | 'DOCUMENT';
    text?: string;
    buttons?: TemplateButton[];
    example?: {
        header_text?: string[];
        body_text?: string[][];
    };
}

interface WhatsAppTemplate {
    id: string;
    name: string;
    language: string;
    category: string;
    status: TemplateStatus;
    components?: TemplateComponent[];
    previousCategory?: string;
}

type WhatsAppTemplateDetail = WhatsAppTemplate;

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
    errorText?: string | null;
    rawPayload?: unknown;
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
        templateName?: string | null;
        rawPayload?: unknown;
        createdAt: string;
    } | null;
    updatedAt: string;
    lastMessageAt?: string;
    adminLastReadMessageId?: string | null;
}

/**
 * Pulls the body text out of a stored interactive payload (reply buttons, list, product list,
 * cta_url). Covers messages logged before the sender started persisting `contentText` for
 * interactive sends — without this they'd read as a bare "Interactive message" label forever.
 */
function readInteractiveBodyText(rawPayload: unknown): string | null {
    const body = (rawPayload as { interactive?: { body?: { text?: unknown } } } | null | undefined)?.interactive?.body
        ?.text;
    return typeof body === 'string' && body.trim() ? body.trim() : null;
}

interface InboundMediaMeta {
    mediaId: string | null;
    mediaMimeType: string | null;
    mediaCaption: string | null;
    mediaFilename: string | null;
    isVoiceNote: boolean;
    location: { latitude: number; longitude: number; name?: string; address?: string } | null;
    contacts: Array<{ name?: string; phones?: string[] }>;
}

function readInboundMediaMeta(rawPayload: unknown): InboundMediaMeta {
    const raw = rawPayload as Record<string, unknown> | null | undefined;
    const str = (key: string): string | null => {
        const value = raw?.[key];
        return typeof value === 'string' && value.trim() ? value.trim() : null;
    };

    // Outbound Cloud API payloads nest caption/filename under image/document.
    const image = raw?.image as Record<string, unknown> | undefined;
    const document = raw?.document as Record<string, unknown> | undefined;
    const nestedCaption =
        (typeof image?.caption === 'string' && image.caption.trim() ? image.caption.trim() : null) ||
        (typeof document?.caption === 'string' && document.caption.trim() ? document.caption.trim() : null);
    const nestedFilename =
        typeof document?.filename === 'string' && document.filename.trim() ? document.filename.trim() : null;

    const rawLocation = raw?.location as Record<string, unknown> | undefined;
    const location =
        rawLocation && typeof rawLocation.latitude === 'number' && typeof rawLocation.longitude === 'number'
            ? {
                  latitude: rawLocation.latitude,
                  longitude: rawLocation.longitude,
                  name: typeof rawLocation.name === 'string' ? rawLocation.name : undefined,
                  address: typeof rawLocation.address === 'string' ? rawLocation.address : undefined,
              }
            : null;

    return {
        mediaId: str('mediaId'),
        mediaMimeType: str('mediaMimeType'),
        mediaCaption: str('mediaCaption') || nestedCaption,
        mediaFilename: str('mediaFilename') || nestedFilename,
        isVoiceNote: raw?.isVoiceNote === true,
        location,
        contacts: Array.isArray(raw?.contacts)
            ? (raw.contacts as Array<{ name?: string; phones?: string[] }>)
            : [],
    };
}

type ChatMediaKind = 'image' | 'video' | 'audio' | 'sticker' | 'document';

interface ChatMedia {
    kind: ChatMediaKind;
    src: string;
    mimeType: string | null;
    filename: string | null;
    isVoiceNote: boolean;
}

function detectMediaKind(message: ChatMessage, meta: InboundMediaMeta): ChatMediaKind | null {
    const type = message.messageType;
    if (type === 'image' || type === 'video' || type === 'audio' || type === 'sticker' || type === 'document') {
        return type;
    }

    const mime = meta.mediaMimeType ?? '';
    if (mime.startsWith('image/')) return 'image';
    if (mime.startsWith('video/')) return 'video';
    if (mime.startsWith('audio/')) return 'audio';
    if (mime) return 'document';

    const url = message.mediaUrl ?? '';
    if (/\.(jpe?g|png|gif|webp|avif)(\?|$)/i.test(url)) return 'image';
    if (/\.(mp4|mov|webm|3gp)(\?|$)/i.test(url)) return 'video';
    if (/\.(mp3|ogg|oga|m4a|aac|wav|opus)(\?|$)/i.test(url)) return 'audio';
    if (url) return 'document';

    return null;
}

/** Prefer a direct URL when we already persisted one; otherwise stream via the admin media proxy. */
function getChatMedia(message: ChatMessage): ChatMedia | null {
    const meta = readInboundMediaMeta(message.rawPayload);
    const kind = detectMediaKind(message, meta);
    if (!kind) return null;

    const src =
        message.mediaUrl && /^https?:\/\//i.test(message.mediaUrl)
            ? message.mediaUrl
            : message.mediaUrl || meta.mediaId
              ? `/api/admin/whatsapp/media/${message.id}`
              : null;
    if (!src) return null;

    return {
        kind,
        src,
        mimeType: meta.mediaMimeType,
        filename: meta.mediaFilename,
        isVoiceNote: meta.isVoiceNote,
    };
}

const MEDIA_KIND_LABEL: Record<ChatMediaKind, string> = {
    image: 'Photo',
    video: 'Video',
    audio: 'Audio',
    sticker: 'Sticker',
    document: 'Document',
};

/** True when the text is only a generic media placeholder the rendered player already conveys. */
function isRedundantMediaLabel(text: string, media: ChatMedia): boolean {
    const normalized = text.trim();
    if (/^\[(image|video|audio|sticker|document)[:\]]/i.test(normalized)) return true;
    if (normalized === 'Media message' || normalized === 'Voice message') return true;
    if (normalized === MEDIA_KIND_LABEL[media.kind]) return true;
    return media.filename ? normalized === media.filename : false;
}

function getChatMessagePreview(message: {
    contentText?: string | null;
    messageType?: string | null;
    templateName?: string | null;
    mediaUrl?: string | null;
    rawPayload?: unknown;
}) {
    const meta = readInboundMediaMeta(message.rawPayload);
    const caption = meta.mediaCaption;
    const text = message.contentText?.trim() || null;
    const isPlaceholder = text ? /^\[(image|video|audio|sticker|document)[:\]]/i.test(text) : false;

    switch (message.messageType) {
        case 'image':
            return caption || (isPlaceholder ? null : text) || 'Photo';
        case 'video':
            return caption || (isPlaceholder ? null : text) || 'Video';
        case 'audio':
            return meta.isVoiceNote ? 'Voice message' : 'Audio';
        case 'sticker':
            return 'Sticker';
        case 'document':
            return caption || meta.mediaFilename || (isPlaceholder ? null : text) || 'Document';
        case 'location': {
            const parts = [meta.location?.name, meta.location?.address].filter(Boolean);
            return parts.length ? `Location: ${parts.join(', ')}` : 'Location';
        }
        case 'contacts': {
            const names = meta.contacts.map((c) => c.name).filter(Boolean);
            return names.length ? `Contact: ${names.join(', ')}` : 'Contact card';
        }
        case 'unsupported':
            return 'Unsupported message';
        default:
            break;
    }

    if (text) return text;
    if (message.templateName) return `Template: ${message.templateName}`;
    if (message.messageType === 'interactive') {
        return readInteractiveBodyText(message.rawPayload) ?? 'Interactive message';
    }
    if (message.mediaUrl) return 'Media message';
    return `[${message.messageType || 'message'}]`;
}

/**
 * Reconstructs the actual body text a template message rendered to, by taking the template's
 * body pattern (fetched from Meta, with {{n}}/{{name}} placeholders) and substituting the
 * parameters that were actually sent (stored on rawPayload at send time). Falls back to null
 * when the template definition or its params aren't available — caller shows a generic label then.
 */
function renderTemplateBodyContent(
    message: { templateName?: string | null; templateLanguage?: string | null; rawPayload?: unknown },
    templates: WhatsAppTemplate[],
): string | null {
    if (!message.templateName) return null;
    const byNameAndLang = templates.find(
        (t) => t.name === message.templateName && t.language === message.templateLanguage,
    );
    const template = byNameAndLang ?? templates.find((t) => t.name === message.templateName);
    const bodyText = template?.components?.find((c) => c.type === 'BODY')?.text;
    if (!bodyText) return null;

    const payload = message.rawPayload as
        | { template?: { components?: Array<{ type: string; parameters?: Array<{ type: string; text?: string; parameter_name?: string }> }> } }
        | null
        | undefined;
    const bodyParams = payload?.template?.components?.find((c) => c.type === 'body')?.parameters ?? [];

    let rendered = bodyText;
    bodyParams.forEach((p, idx) => {
        if (p.type !== 'text' || p.text === undefined) return;
        rendered = p.parameter_name
            ? rendered.replaceAll(`{{${p.parameter_name}}}`, p.text)
            : rendered.replaceAll(`{{${idx + 1}}}`, p.text);
    });
    return rendered;
}

/**
 * Renders WhatsApp's own markdown-style formatting (*bold*, _italic_, ~strike~, ```mono```)
 * the way the recipient's WhatsApp client will — so the admin composer/preview matches reality.
 */
function renderWhatsAppFormattedText(text: string): React.ReactNode[] {
    const tokenPattern = /```([^`]+)```|\*([^*\n]+)\*|_([^_\n]+)_|~([^~\n]+)~/g;
    const nodes: React.ReactNode[] = [];
    let lastIndex = 0;
    let match: RegExpExecArray | null;
    let key = 0;

    while ((match = tokenPattern.exec(text)) !== null) {
        if (match.index > lastIndex) nodes.push(text.slice(lastIndex, match.index));
        const [, mono, bold, italic, strike] = match;
        if (mono !== undefined) nodes.push(<code key={key++} className="px-1 py-0.5 rounded bg-black/10 font-mono text-[0.9em]">{mono}</code>);
        else if (bold !== undefined) nodes.push(<strong key={key++}>{bold}</strong>);
        else if (italic !== undefined) nodes.push(<em key={key++}>{italic}</em>);
        else if (strike !== undefined) nodes.push(<del key={key++}>{strike}</del>);
        lastIndex = tokenPattern.lastIndex;
    }
    if (lastIndex < text.length) nodes.push(text.slice(lastIndex));
    return nodes;
}

function MediaUnavailable({ outbound, label }: { outbound: boolean; label: string }) {
    return (
        <span className={`text-[11px] ${outbound ? 'text-teal-100' : 'text-slate-500'}`}>{label}</span>
    );
}

/** Renders the media attachment (if any) plus the text/caption of a chat bubble. */
function ChatMessageBody({
    message,
    outbound,
    templates,
}: {
    message: ChatMessage;
    outbound: boolean;
    templates: WhatsAppTemplate[];
}) {
    const [mediaFailed, setMediaFailed] = useState(false);
    const media = getChatMedia(message);
    const meta = readInboundMediaMeta(message.rawPayload);
    const previewText =
        renderTemplateBodyContent(message, templates) ?? getChatMessagePreview(message);
    const showText = !media || !isRedundantMediaLabel(previewText, media);

    const mediaNode = (() => {
        if (!media) return null;
        if (mediaFailed) {
            return (
                <MediaUnavailable
                    outbound={outbound}
                    label={`${MEDIA_KIND_LABEL[media.kind]} unavailable (may have expired)`}
                />
            );
        }

        switch (media.kind) {
            case 'image':
            case 'sticker':
                return (
                    <a href={media.src} target="_blank" rel="noopener noreferrer" className="block">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                            src={media.src}
                            alt={MEDIA_KIND_LABEL[media.kind]}
                            className={
                                media.kind === 'sticker'
                                    ? 'h-28 w-28 object-contain'
                                    : 'max-h-64 w-full rounded-lg object-cover bg-slate-100'
                            }
                            loading="lazy"
                            onError={() => setMediaFailed(true)}
                        />
                    </a>
                );
            case 'video':
                return (
                    <video
                        src={media.src}
                        controls
                        preload="metadata"
                        className="max-h-64 w-full rounded-lg bg-black"
                        onError={() => setMediaFailed(true)}
                    />
                );
            case 'audio':
                return (
                    <div className="w-full min-w-0 max-w-[220px]">
                        <audio
                            src={media.src}
                            controls
                            preload="metadata"
                            className="w-full max-w-full"
                            onError={() => setMediaFailed(true)}
                        />
                        <span className={`text-[10px] ${outbound ? 'text-teal-100' : 'text-slate-400'}`}>
                            {media.isVoiceNote ? 'Voice message' : 'Audio'}
                        </span>
                    </div>
                );
            case 'document':
                return (
                    <a
                        href={media.src}
                        target="_blank"
                        rel="noopener noreferrer"
                        download={media.filename ?? undefined}
                        className={`flex items-center gap-2 rounded-lg px-2.5 py-2 text-xs ${
                            outbound
                                ? 'bg-white/15 text-white hover:bg-white/25'
                                : 'bg-slate-50 border border-slate-200 text-slate-700 hover:bg-slate-100'
                        }`}
                    >
                        <FileText size={14} className="shrink-0" />
                        <span className="truncate">{media.filename || 'Document'}</span>
                    </a>
                );
            default:
                return null;
        }
    })();

    const locationNode = meta.location && (
        <a
            href={`https://www.google.com/maps/search/?api=1&query=${meta.location.latitude},${meta.location.longitude}`}
            target="_blank"
            rel="noopener noreferrer"
            className={`flex items-center gap-2 rounded-lg px-2.5 py-2 text-xs ${
                outbound
                    ? 'bg-white/15 text-white hover:bg-white/25'
                    : 'bg-slate-50 border border-slate-200 text-slate-700 hover:bg-slate-100'
            }`}
        >
            <MapPin size={14} className="shrink-0" />
            <span className="truncate">
                {meta.location.name || meta.location.address || 'Open in Maps'}
            </span>
        </a>
    );

    const contactsNode = meta.contacts.length > 0 && (
        <div className="space-y-1">
            {meta.contacts.map((contact, idx) => (
                <div
                    key={`${contact.name ?? 'contact'}-${idx}`}
                    className={`flex items-start gap-2 rounded-lg px-2.5 py-2 text-xs ${
                        outbound ? 'bg-white/15 text-white' : 'bg-slate-50 border border-slate-200 text-slate-700'
                    }`}
                >
                    <UserRound size={14} className="shrink-0 mt-0.5" />
                    <div className="min-w-0">
                        <p className="truncate font-medium">{contact.name || 'Contact'}</p>
                        {(contact.phones ?? []).map((phone) => (
                            <p key={phone} className="truncate font-mono text-[10px] opacity-80">
                                {phone}
                            </p>
                        ))}
                    </div>
                </div>
            ))}
        </div>
    );

    return (
        <>
            {(mediaNode || locationNode || contactsNode) && (
                <div className="mb-2 space-y-1">
                    {mediaNode}
                    {locationNode}
                    {contactsNode}
                </div>
            )}
            {showText && (
                <p className="whitespace-pre-wrap break-words">
                    {renderWhatsAppFormattedText(previewText)}
                </p>
            )}
        </>
    );
}

function formatDeliveryFailureTitle(errorText?: string | null): string {
    if (!errorText?.trim()) return 'Failed to deliver';
    try {
        const parsed = JSON.parse(errorText) as {
            errors?: Array<{ code?: number; title?: string; message?: string }>;
        };
        const parts = (parsed.errors ?? []).map((e) => {
            const code = e.code != null ? `#${e.code}` : '';
            const text = e.title || e.message || 'Unknown error';
            return `${code} ${text}`.trim();
        });
        if (parts.length) return parts.join('; ');
    } catch {
        // fall through
    }
    return errorText.length > 200 ? `${errorText.slice(0, 200)}…` : errorText;
}

/** Renders beside the bubble on the chat pane (slate background), not inside the teal bubble. */
function OutboundDeliveryTicks({ status, errorText }: { status: string; errorText?: string | null }) {
    const s = (status || 'SENT').toUpperCase();
    if (s === 'FAILED') {
        const title = formatDeliveryFailureTitle(errorText);
        return (
            <span className="inline-flex shrink-0 text-red-600" title={title} aria-label={title}>
                <AlertCircle className="w-3.5 h-3.5" strokeWidth={2.25} />
            </span>
        );
    }
    if (s === 'READ') {
        return (
            <span className="inline-flex shrink-0 text-sky-600" title="Read" aria-label="Read">
                <CheckCheck className="w-4 h-4" strokeWidth={2.5} />
            </span>
        );
    }
    if (s === 'DELIVERED') {
        return (
            <span className="inline-flex shrink-0 text-slate-500" title="Delivered" aria-label="Delivered">
                <CheckCheck className="w-4 h-4" strokeWidth={2.5} />
            </span>
        );
    }
    return (
        <span className="inline-flex shrink-0 text-slate-400" title="Sent" aria-label="Sent">
            <Check className="w-3.5 h-3.5" strokeWidth={2.5} />
        </span>
    );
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

function normalizeTemplateCategory(cat: string): (typeof CATEGORY_OPTIONS)[number] {
    const u = String(cat || '')
        .trim()
        .toUpperCase();
    if (CATEGORY_OPTIONS.includes(u as (typeof CATEGORY_OPTIONS)[number])) {
        return u as (typeof CATEGORY_OPTIONS)[number];
    }
    return 'UTILITY';
}

function extractPlaceholders(text: string): string[] {
    const seen = new Set<string>();
    const ordered: string[] = [];
    for (const m of text.matchAll(/\{\{([^}]+)\}\}/g)) {
        if (!seen.has(m[1])) { seen.add(m[1]); ordered.push(m[1]); }
    }
    return ordered;
}

function extractPlaceholderCount(text: string): number {
    return extractPlaceholders(text).length;
}

/**
 * Meta template creation only accepts numeric positional placeholders {{1}}, {{2}}.
 * Named placeholders like {{name}} are converted to {{1}}, {{2}} etc. in order of
 * first appearance before the payload is sent to Meta. The UI textarea is unaffected.
 */
function normalizeToNumericPlaceholders(text: string): string {
    const seen = new Map<string, number>();
    let counter = 0;
    return text.replace(/\{\{([^}]+)\}\}/g, (_match, name: string) => {
        if (/^\d+$/.test(name)) return `{{${name}}}`; // already numeric, leave as-is
        if (!seen.has(name)) seen.set(name, ++counter);
        return `{{${seen.get(name)}}}`;
    });
}

function buildWhatsAppTemplateComponentsPayload(opts: {
    headerFormat: HeaderFormat;
    headerText: string;
    headerTextExamples?: string[];
    headerMediaHandle?: string;
    bodyText: string;
    bodyExamples?: string[];
    footerText: string;
    buttonMode: ButtonMode;
    quickReplyButtons: string[];
    ctaType: CtaType;
    ctaText: string;
    ctaUrl: string;
    ctaUrlExamples?: string[];
    ctaPhone: string;
}): Array<Record<string, unknown>> {
    const {
        headerFormat,
        headerText,
        headerTextExamples,
        headerMediaHandle,
        bodyText,
        bodyExamples,
        footerText,
        buttonMode,
        quickReplyButtons,
        ctaType,
        ctaText,
        ctaUrl,
        ctaUrlExamples,
        ctaPhone,
    } = opts;
    const components: Array<Record<string, unknown>> = [];

    if (headerFormat === 'TEXT' && headerText.trim()) {
        const normalizedHeader = normalizeToNumericPlaceholders(headerText.trim());
        const comp: Record<string, unknown> = { type: 'HEADER', format: 'TEXT', text: normalizedHeader };
        const count = extractPlaceholderCount(headerText);
        if (count > 0) {
            comp.example = { header_text: Array.from({ length: count }, (_, i) => headerTextExamples?.[i]?.trim() || `value${i + 1}`) };
        }
        components.push(comp);
    } else if (['IMAGE', 'VIDEO', 'DOCUMENT'].includes(headerFormat)) {
        const comp: Record<string, unknown> = { type: 'HEADER', format: headerFormat };
        if (headerMediaHandle?.trim()) {
            comp.example = { header_handle: [headerMediaHandle.trim()] };
        }
        components.push(comp);
    }

    const normalizedBody = normalizeToNumericPlaceholders(bodyText.trim());
    const bodyComp: Record<string, unknown> = { type: 'BODY', text: normalizedBody };
    const bodyCount = extractPlaceholderCount(bodyText);
    if (bodyCount > 0) {
        const filled = Array.from({ length: bodyCount }, (_, i) => bodyExamples?.[i]?.trim() || `value${i + 1}`);
        bodyComp.example = { body_text: [filled] };
    }
    components.push(bodyComp);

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
            const urlBtn: Record<string, unknown> = { type: 'URL', text: ctaText.trim(), url: ctaUrl.trim() };
            if (extractPlaceholderCount(ctaUrl) > 0) {
                urlBtn.example = [ctaUrlExamples?.[0]?.trim() || 'https://example.com'];
            }
            components.push({ type: 'BUTTONS', buttons: [urlBtn] });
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

function PlaceholderExamplesInput({
    text,
    examples,
    onChange,
    label,
}: {
    text: string;
    examples: string[];
    onChange: (vals: string[]) => void;
    label: string;
}) {
    const placeholders = extractPlaceholders(text);
    if (placeholders.length === 0) return null;
    const vals = Array.from({ length: placeholders.length }, (_, i) => examples[i] ?? '');
    return (
        <div className="rounded-lg border border-amber-200 bg-amber-50/60 px-3 py-2.5 space-y-2">
            <p className="text-[11px] font-semibold text-amber-800 uppercase tracking-wide">
                Sample values for {label} — required by Meta
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {vals.map((val, i) => (
                    <input
                        key={placeholders[i]}
                        value={val}
                        onChange={(e) => {
                            const next = [...vals];
                            next[i] = e.target.value;
                            onChange(next);
                        }}
                        placeholder={`Sample for {{${placeholders[i]}}}`}
                        className="px-2.5 py-1.5 rounded-lg border border-amber-200 bg-white text-sm focus:outline-none focus:border-amber-400"
                    />
                ))}
            </div>
        </div>
    );
}

function parseTemplateForEditForm(template: WhatsAppTemplate): {
    category: (typeof CATEGORY_OPTIONS)[number];
    headerFormat: HeaderFormat;
    headerText: string;
    headerTextExamples: string[];
    bodyText: string;
    bodyExamples: string[];
    footerText: string;
    buttonMode: ButtonMode;
    quickReplyButtons: string[];
    ctaType: CtaType;
    ctaText: string;
    ctaUrl: string;
    ctaUrlExamples: string[];
    ctaPhone: string;
} {
    let headerFormat: HeaderFormat = 'NONE';
    let headerText = '';
    let headerTextExamples: string[] = [];
    let bodyText = '';
    let bodyExamples: string[] = [];
    let footerText = '';
    let buttonMode: ButtonMode = 'NONE';
    let quickReplyButtons: string[] = [''];
    let ctaType: CtaType = 'NONE';
    let ctaText = '';
    let ctaUrl = '';
    let ctaUrlExamples: string[] = [];
    let ctaPhone = '';

    const raw = template.components as TemplateComponent[] | undefined;
    if (Array.isArray(raw)) {
        for (const comp of raw) {
            if (!comp || typeof comp !== 'object') continue;
            const type = String(comp.type || '').toUpperCase();
            if (type === 'HEADER') {
                const fmt = String(comp.format || 'TEXT').toUpperCase();
                if (fmt === 'TEXT') {
                    headerFormat = 'TEXT';
                    headerText = comp.text?.trim() ?? '';
                    if (Array.isArray(comp.example?.header_text)) {
                        headerTextExamples = comp.example.header_text.map(String);
                    }
                } else if (fmt === 'IMAGE' || fmt === 'VIDEO' || fmt === 'DOCUMENT') {
                    headerFormat = fmt as HeaderFormat;
                }
            }
            if (type === 'BODY') {
                bodyText = comp.text?.trim() ?? '';
                const bt = comp.example?.body_text;
                if (Array.isArray(bt) && Array.isArray(bt[0])) {
                    bodyExamples = bt[0].map(String);
                }
            }
            if (type === 'FOOTER') {
                footerText = comp.text?.trim() ?? '';
            }
            if (type === 'BUTTONS' && Array.isArray(comp.buttons)) {
                const btns = comp.buttons;
                const types = btns.map((b) => String(b.type || '').toUpperCase());
                const allQuick = types.length > 0 && types.every((t) => t === 'QUICK_REPLY');
                if (allQuick) {
                    buttonMode = 'QUICK_REPLY';
                    const texts = btns.map((b) => (b.text || '').trim()).filter(Boolean).slice(0, 3);
                    quickReplyButtons = texts.length ? [...texts, ''] : [''];
                } else if (btns[0]) {
                    buttonMode = 'CALL_TO_ACTION';
                    const b = btns[0];
                    const bt = String(b.type || '').toUpperCase();
                    if (bt === 'URL') {
                        ctaType = 'URL';
                        ctaText = (b.text || '').trim();
                        ctaUrl = (b.url || '').trim();
                        if (Array.isArray(b.example) && b.example[0]) {
                            ctaUrlExamples = [String(b.example[0])];
                        }
                    } else if (bt === 'PHONE_NUMBER') {
                        ctaType = 'PHONE_NUMBER';
                        ctaText = (b.text || '').trim();
                        ctaPhone = (b.phone_number || '').trim();
                    }
                }
            }
        }
    }

    return {
        category: normalizeTemplateCategory(template.category),
        headerFormat,
        headerText,
        headerTextExamples,
        bodyText,
        bodyExamples,
        footerText,
        buttonMode,
        quickReplyButtons,
        ctaType,
        ctaText,
        ctaUrl,
        ctaUrlExamples,
        ctaPhone,
    };
}

function StatusBadge({ status }: { status: string }) {
    const colorClass = STATUS_COLORS[status] || 'bg-slate-100 text-slate-700';
    return (
        <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${colorClass}`}>
            {status.replace(/_/g, ' ')}
        </span>
    );
}

function headerSectionTitle(format: string): string {
    const f = format.toUpperCase();
    if (f === 'TEXT') return 'Header';
    if (f === 'IMAGE') return 'Image at top';
    if (f === 'VIDEO') return 'Video at top';
    if (f === 'DOCUMENT') return 'Document at top';
    if (f === 'LOCATION') return 'Location map';
    if (f === 'GIF') return 'GIF at top';
    return 'Header';
}

function describeTemplateButton(btn: Record<string, unknown>, idx: number): string {
    const type = String(btn.type || '').toUpperCase();
    const label = String(btn.text || '').trim() || `Button ${idx + 1}`;
    if (type === 'QUICK_REPLY') return `Tap option: “${label}”`;
    if (type === 'URL') {
        const url = String(btn.url || '').trim();
        return url ? `Opens website “${label}” → ${url}` : `Website button: “${label}”`;
    }
    if (type === 'PHONE_NUMBER') {
        const phone = String(btn.phone_number || '').trim();
        return phone ? `Calls “${label}” → ${phone}` : `Call button: “${label}”`;
    }
    if (type === 'OTP') return `Login code button: “${label}”`;
    return `${label}${type && type !== 'BUTTON' ? ` (${type.replace(/_/g, ' ').toLowerCase()})` : ''}`;
}

function TemplateViewComponentSection({ component, index }: { component: unknown; index: number }) {
    if (component === null || component === undefined) {
        return null;
    }
    if (typeof component !== 'object') {
        return (
            <div className="rounded-xl border border-slate-100 bg-slate-50/80 px-4 py-3 text-sm text-slate-600">
                Section {index + 1}: unsupported format
            </div>
        );
    }

    const c = component as Record<string, unknown>;
    const type = String(c.type || '').toUpperCase();

    if (type === 'HEADER') {
        const format = String(c.format || 'TEXT').toUpperCase();
        const title = headerSectionTitle(format);
        const text = c.text != null ? String(c.text) : '';
        return (
            <section className="rounded-xl border border-slate-100 bg-gradient-to-b from-white to-slate-50/80 px-4 py-3 shadow-sm">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-teal-700">{title}</p>
                {format === 'TEXT' && text ? (
                    <p className="mt-2 text-sm font-medium text-slate-900 whitespace-pre-wrap leading-relaxed">{text}</p>
                ) : format !== 'TEXT' ? (
                    <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                        A {format.toLowerCase().replace(/_/g, ' ')} will appear at the top of the WhatsApp message (your
                        system sends the actual file when messaging).
                    </p>
                ) : (
                    <p className="mt-2 text-sm text-slate-500 italic">No header text.</p>
                )}
            </section>
        );
    }

    if (type === 'BODY') {
        const text = c.text != null ? String(c.text) : '';
        return (
            <section className="rounded-xl border border-slate-100 bg-white px-4 py-3 shadow-sm">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Main message</p>
                {text ? (
                    <p className="mt-2 text-sm text-slate-800 whitespace-pre-wrap leading-relaxed">{text}</p>
                ) : (
                    <p className="mt-2 text-sm text-slate-500 italic">No body text.</p>
                )}
            </section>
        );
    }

    if (type === 'FOOTER') {
        const text = c.text != null ? String(c.text) : '';
        return (
            <section className="rounded-xl border border-slate-100 bg-slate-50/90 px-4 py-2.5">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Small print</p>
                {text ? (
                    <p className="mt-1.5 text-xs text-slate-600 leading-relaxed">{text}</p>
                ) : (
                    <p className="mt-1.5 text-xs text-slate-500 italic">No footer.</p>
                )}
            </section>
        );
    }

    if (type === 'BUTTONS') {
        const buttons = Array.isArray(c.buttons) ? (c.buttons as Record<string, unknown>[]) : [];
        return (
            <section className="rounded-xl border border-slate-100 bg-white px-4 py-3 shadow-sm">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Buttons</p>
                {buttons.length ? (
                    <ul className="mt-2 list-disc space-y-1.5 pl-5 text-sm text-slate-800 leading-snug marker:text-teal-600">
                        {buttons.map((btn, bi) => (
                            <li key={bi}>{describeTemplateButton(btn, bi)}</li>
                        ))}
                    </ul>
                ) : (
                    <p className="mt-2 text-sm text-slate-500 italic">No buttons.</p>
                )}
            </section>
        );
    }

    if (type === 'CAROUSEL' || type === 'ALBUM' || type === 'LIMITED_TIME_OFFER') {
        return (
            <section className="rounded-xl border border-amber-100 bg-amber-50/50 px-4 py-3">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-amber-900">
                    {type.replace(/_/g, ' ')}
                </p>
                <p className="mt-2 text-sm text-slate-700 leading-relaxed">
                    This template uses an interactive or promotional layout managed in Meta. Customers see cards or
                    special content defined there—not plain text only.
                </p>
            </section>
        );
    }

    return (
        <section className="rounded-xl border border-dashed border-slate-200 bg-slate-50/60 px-4 py-3">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                {type ? type.replace(/_/g, ' ') : `Section ${index + 1}`}
            </p>
            <p className="mt-2 text-xs text-slate-600 leading-relaxed">
                This part uses an advanced WhatsApp layout. For full control, open this template in Meta Business Suite.
            </p>
        </section>
    );
}

function TemplateViewComponentsPresentation({ components }: { components: unknown }) {
    const list = Array.isArray(components) ? components : [];
    if (list.length === 0) {
        return (
            <div className="mt-2 rounded-xl border border-dashed border-slate-200 bg-slate-50/60 px-4 py-6 text-center text-sm text-slate-500">
                No message sections were returned. Try refreshing the template list above, or open this template in Meta
                Business Suite if it was just created.
            </div>
        );
    }

    return (
        <div className="mt-2 space-y-3">
            {list.map((comp, i) => (
                <TemplateViewComponentSection key={i} component={comp} index={i} />
            ))}
        </div>
    );
}

export default function AdminWhatsAppTemplatesPage() {
    return <WhatsAppAdminScreen forcedTab="templates" />;
}

export function WhatsAppAdminScreen({
    forcedTab,
    initialPhone,
    initialTemplateName,
}: {
    forcedTab?: WhatsAppTab;
    initialPhone?: string;
    /** Pre-select a template by Meta name (or id) when opening Send Message. */
    initialTemplateName?: string;
}) {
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

    const [bodyExamples, setBodyExamples] = useState<string[]>([]);
    const [headerTextExamples, setHeaderTextExamples] = useState<string[]>([]);
    const [ctaUrlExamples, setCtaUrlExamples] = useState<string[]>([]);

    const [headerMediaHandle, setHeaderMediaHandle] = useState('');
    const [headerMediaUploading, setHeaderMediaUploading] = useState(false);
    const [headerMediaUploadError, setHeaderMediaUploadError] = useState<string | null>(null);
    const [headerMediaFileName, setHeaderMediaFileName] = useState<string | null>(null);
    const headerMediaFileInputRef = useRef<HTMLInputElement>(null);

    const [editBodyExamples, setEditBodyExamples] = useState<string[]>([]);
    const [editHeaderTextExamples, setEditHeaderTextExamples] = useState<string[]>([]);
    const [editCtaUrlExamples, setEditCtaUrlExamples] = useState<string[]>([]);

    const [editHeaderMediaHandle, setEditHeaderMediaHandle] = useState('');
    const [editHeaderMediaUploading, setEditHeaderMediaUploading] = useState(false);
    const [editHeaderMediaUploadError, setEditHeaderMediaUploadError] = useState<string | null>(null);
    const [editHeaderMediaFileName, setEditHeaderMediaFileName] = useState<string | null>(null);
    const editHeaderMediaFileInputRef = useRef<HTMLInputElement>(null);

    const [recipientChips, setRecipientChips] = useState<TemplateRecipientChip[]>([]);
    const [recipientDraft, setRecipientDraft] = useState('');
    const [recipientCommitHint, setRecipientCommitHint] = useState<string | null>(null);
    const [userLoading, setUserLoading] = useState(false);
    const [userResults, setUserResults] = useState<AdminUserLite[]>([]);
    const [showRecipientSuggestions, setShowRecipientSuggestions] = useState(false);
    const [selectedTemplateId, setSelectedTemplateId] = useState('');
    const [templatesVisibleCount, setTemplatesVisibleCount] = useState(TEMPLATES_LIST_PAGE_SIZE);
    const templatesLoadMoreRef = useRef<HTMLTableRowElement>(null);
    const [templateValues, setTemplateValues] = useState<Record<string, string>>({});
    const [headerMediaLink, setHeaderMediaLink] = useState('');
    const [sendLoading, setSendLoading] = useState(false);
    const [sendError, setSendError] = useState<string | null>(null);
    const [sendSuccess, setSendSuccess] = useState<string | null>(null);
    const [bulkSendPhones, setBulkSendPhones] = useState<string[]>([]);
    const [bulkSendFileLabel, setBulkSendFileLabel] = useState<string | null>(null);
    const [bulkSendParsing, setBulkSendParsing] = useState(false);
    const [bulkSendParseError, setBulkSendParseError] = useState<string | null>(null);
    const [bulkSendInvalidRows, setBulkSendInvalidRows] = useState(0);
    const [bulkSendRows, setBulkSendRows] = useState<Array<Record<string, string>>>([]);
    const [bulkSendExtraColumns, setBulkSendExtraColumns] = useState<string[]>([]);
    const [sampleExcelDownloading, setSampleExcelDownloading] = useState(false);
    const phoneListFileInputRef = useRef<HTMLInputElement>(null);
    const [chatSearch, setChatSearch] = useState('');
    const [chatLoading, setChatLoading] = useState(false);
    const [chatConversations, setChatConversations] = useState<ChatConversationItem[]>([]);
    const [activeChatId, setActiveChatId] = useState<string | null>(null);
    const [showUnreadOnly, setShowUnreadOnly] = useState(false);
    const [chatMessagesLoading, setChatMessagesLoading] = useState(false);
    const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
    const [chatHeader, setChatHeader] = useState<{ name: string; phone: string; userId: string | null } | null>(null);
    const [chatExporting, setChatExporting] = useState(false);
    const [chatDraft, setChatDraft] = useState('');
    const [chatSending, setChatSending] = useState(false);
    const [chatSendError, setChatSendError] = useState<string | null>(null);
    const [chatAttachment, setChatAttachment] = useState<ChatAttachmentDraft | null>(null);
    const chatDraftRef = useRef<HTMLTextAreaElement>(null);
    const chatAttachInputRef = useRef<HTMLInputElement>(null);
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

    const [templateViewOpen, setTemplateViewOpen] = useState(false);
    const [templateViewLoading, setTemplateViewLoading] = useState(false);
    const [templateViewDetail, setTemplateViewDetail] = useState<WhatsAppTemplateDetail | null>(null);
    const [templateViewError, setTemplateViewError] = useState<string | null>(null);

    const [templateEditOpen, setTemplateEditOpen] = useState(false);
    const [templateEditBootLoading, setTemplateEditBootLoading] = useState(false);
    const [templateEditLoadError, setTemplateEditLoadError] = useState<string | null>(null);
    const [editingTemplateRow, setEditingTemplateRow] = useState<WhatsAppTemplateDetail | null>(null);
    const [editCategory, setEditCategory] = useState<(typeof CATEGORY_OPTIONS)[number]>('UTILITY');
    const [editHeaderFormat, setEditHeaderFormat] = useState<HeaderFormat>('NONE');
    const [editHeaderText, setEditHeaderText] = useState('');
    const [editBodyText, setEditBodyText] = useState('');
    const [editFooterText, setEditFooterText] = useState('');
    const [editButtonMode, setEditButtonMode] = useState<ButtonMode>('NONE');
    const [editQuickReplyButtons, setEditQuickReplyButtons] = useState<string[]>(['']);
    const [editCtaType, setEditCtaType] = useState<CtaType>('NONE');
    const [editCtaText, setEditCtaText] = useState('');
    const [editCtaUrl, setEditCtaUrl] = useState('');
    const [editCtaPhone, setEditCtaPhone] = useState('');
    const [editSaving, setEditSaving] = useState(false);
    const [editSubmitError, setEditSubmitError] = useState<string | null>(null);
    const [editSubmitSuccess, setEditSubmitSuccess] = useState<string | null>(null);

    const messagesEndRef = useRef<HTMLDivElement>(null);
    const activeChatIdRef = useRef<string | null>(null);
    const chatSearchRef = useRef('');
    const deletingMessageIdsRef = useRef<Set<string>>(new Set());
    const initialPhoneHandledRef = useRef(false);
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
                const sig = (rows: ChatConversationItem[]) =>
                    rows
                        .map(
                            (c) =>
                                `${c.id}:${c.updatedAt}:${c.latestMessage?.id ?? ''}:${c.adminLastReadMessageId ?? ''}`,
                        )
                        .join(',');
                return sig(prev) === sig(newConversations) ? prev : newConversations;
            });
        } finally {
            if (!silent) setChatLoading(false);
        }
    }, []);

    const markConversationReadLocally = useCallback((conversationId: string, messageId: string | null | undefined) => {
        if (!messageId) return;
        setChatConversations((prev) =>
            prev.map((conversation) =>
                conversation.id === conversationId
                    ? { ...conversation, adminLastReadMessageId: messageId }
                    : conversation,
            ),
        );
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
            setChatMessages((prev) => {
                const sig = (msgs: ChatMessage[]) =>
                    msgs.map((m) => `${m.id}:${m.status}:${m.errorText ?? ''}`).join('|');
                if (prev.length === newMessages.length && sig(prev) === sig(newMessages)) return prev;
                return newMessages;
            });
            setChatHeader(
                conversation
                    ? {
                          name: conversation.user?.name || 'Unknown User',
                          phone: conversation.user?.phoneNumber || conversation.waPhoneNumber,
                          userId: conversation.user?.id ?? null,
                      }
                    : null
            );
            const readMessageId =
                conversation?.adminLastReadMessageId ??
                conversation?.messages?.[conversation.messages.length - 1]?.id;
            markConversationReadLocally(conversationId, readMessageId);
        } finally {
            if (!silent) setChatMessagesLoading(false);
        }
    }, [markConversationReadLocally]);

    useEffect(() => {
        if (activeTab !== 'chat') return;
        fetchChats(chatSearch);
    }, [activeTab, fetchChats, chatSearch]);

    useEffect(() => {
        clearChatAttachment();
        setChatDraft('');
        setChatSendError(null);
    }, [activeChatId]);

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
                    body: JSON.stringify({ ttlMs: 45000 }),
                });
                if (!stopped) setAutomationPausedForActiveChat(true);
            } catch {
                if (!stopped) setAutomationPausedForActiveChat(false);
            }
        };

        heartbeat();
        const interval = setInterval(heartbeat, 15000);

        return () => {
            stopped = true;
            clearInterval(interval);
            fetch(`/api/admin/whatsapp/chats/${activeChatId}/presence`, { method: 'DELETE' }).catch(() => {});
        };
    }, [activeTab, activeChatId]);

    useEffect(() => {
        setOpenChatMenu(null);
    }, [activeChatId, chatSearch]);

    // Lock background scroll while the mobile full-screen chat overlay is open.
    useEffect(() => {
        if (!activeChatId || typeof window === 'undefined') return;
        const mq = window.matchMedia('(max-width: 1279px)');
        if (!mq.matches) return;
        const prev = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
        return () => {
            document.body.style.overflow = prev;
        };
    }, [activeChatId]);

    // Auto-open the conversation for initialPhone (deep-link from inbox "Open chat")
    useEffect(() => {
        if (!initialPhone || initialPhoneHandledRef.current) return;
        if (chatConversations.length === 0) return;
        const target = chatConversations.find(
            (c) => c.waPhoneNumber === initialPhone || c.user?.phoneNumber === initialPhone,
        );
        if (!target) return;
        initialPhoneHandledRef.current = true;
        setActiveChatId(target.id);
        fetchChatMessages(target.id);
    }, [initialPhone, chatConversations, fetchChatMessages]);

    function toConversationPreviewMessage(message: ChatMessage): ChatConversationItem['latestMessage'] {
        return {
            id: message.id,
            direction: message.direction,
            contentText: message.contentText,
            messageType: message.messageType,
            createdAt: message.createdAt,
        };
    }

    async function handleChatExport() {
        if (!chatHeader || chatExporting) return;
        setChatExporting(true);
        try {
            const { exportChatPdf } = await import('../adminExportPdf');
            exportChatPdf(chatHeader.name, chatHeader.phone, chatMessages);
        } finally {
            setChatExporting(false);
        }
    }

    /** Wraps the current textarea selection (or inserts at the cursor) with WhatsApp markdown markers. */
    function applyChatDraftFormatting(marker: string) {
        const el = chatDraftRef.current;
        if (!el) return;
        const { selectionStart, selectionEnd, value } = el;
        const selected = value.slice(selectionStart, selectionEnd);
        const next = `${value.slice(0, selectionStart)}${marker}${selected}${marker}${value.slice(selectionEnd)}`;
        setChatDraft(next);
        requestAnimationFrame(() => {
            el.focus();
            const cursor = selected
                ? selectionEnd + marker.length * 2
                : selectionStart + marker.length;
            el.setSelectionRange(cursor, cursor);
        });
    }

    function clearChatAttachment() {
        setChatAttachment((prev) => {
            if (prev?.previewUrl) URL.revokeObjectURL(prev.previewUrl);
            return null;
        });
        if (chatAttachInputRef.current) chatAttachInputRef.current.value = '';
    }

    function handleChatAttachmentPick(e: React.ChangeEvent<HTMLInputElement>) {
        const file = e.target.files?.[0];
        if (!file) return;

        const classified = classifyChatAttachment(file);
        if ('error' in classified) {
            setChatSendError(classified.error);
            e.target.value = '';
            return;
        }

        setChatSendError(null);
        setChatAttachment((prev) => {
            if (prev?.previewUrl) URL.revokeObjectURL(prev.previewUrl);
            return {
                file,
                kind: classified.kind,
                previewUrl: classified.kind === 'image' ? URL.createObjectURL(file) : null,
            };
        });
    }

    function handleChatDraftKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
        if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            e.currentTarget.form?.requestSubmit();
        }
    }

    async function handleSendChatMessage(e: React.FormEvent) {
        e.preventDefault();
        if (!activeChatId || chatSending) return;
        const message = chatDraft.trim();
        const attachment = chatAttachment;
        if (!message && !attachment) return;

        setChatSendError(null);
        setChatSending(true);
        try {
            let mediaUrl: string | undefined;
            let mediaType: 'image' | 'document' | undefined;
            let filename: string | undefined;
            let mimeType: string | undefined;

            if (attachment) {
                const fd = new FormData();
                fd.append('file', attachment.file);
                const uploadRes = await fetch('/api/admin/media/upload', {
                    method: 'POST',
                    body: fd,
                });
                const uploadData = await uploadRes.json().catch(() => ({}));
                if (!uploadRes.ok) {
                    throw new Error(uploadData?.error || 'Failed to upload attachment');
                }
                mediaUrl = String(uploadData.url || '');
                if (!mediaUrl) throw new Error('Upload succeeded but no public URL was returned');
                mediaType = attachment.kind;
                filename = attachment.file.name;
                mimeType = attachment.file.type || undefined;
            }

            const res = await fetch(`/api/admin/whatsapp/chats/${activeChatId}/send`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    message: message || undefined,
                    ...(mediaUrl
                        ? {
                              mediaUrl,
                              mediaType,
                              filename,
                              mimeType,
                          }
                        : {}),
                }),
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data?.error || 'Failed to send message');
            setChatDraft('');
            clearChatAttachment();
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

    async function downloadSendPhoneListSample() {
        setSendError(null);
        setSampleExcelDownloading(true);
        try {
            const res = await fetch('/api/admin/whatsapp/send-phone-list-sample', {
                credentials: 'include',
            });
            if (!res.ok) {
                const data = await res.json().catch(() => ({}));
                throw new Error(typeof data?.error === 'string' ? data.error : 'Failed to download sample');
            }
            const blob = await res.blob();
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = 'whatsapp-send-recipients-sample.xlsx';
            a.click();
            URL.revokeObjectURL(url);
        } catch (err) {
            setSendError(err instanceof Error ? err.message : 'Failed to download sample');
        } finally {
            setSampleExcelDownloading(false);
        }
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

    useEffect(() => {
        setTemplatesVisibleCount(TEMPLATES_LIST_PAGE_SIZE);
    }, [templates]);

    const visibleTemplates = useMemo(
        () => sortedTemplates.slice(0, templatesVisibleCount),
        [sortedTemplates, templatesVisibleCount]
    );
    const hasMoreTemplates = templatesVisibleCount < sortedTemplates.length;

    useEffect(() => {
        if (activeTab !== 'templates' || !hasMoreTemplates) return;
        const el = templatesLoadMoreRef.current;
        if (!el) return;
        const observer = new IntersectionObserver(
            (entries) => {
                if (!entries.some((e) => e.isIntersecting)) return;
                setTemplatesVisibleCount((count) =>
                    Math.min(count + TEMPLATES_LIST_PAGE_SIZE, sortedTemplates.length)
                );
            },
            { root: null, rootMargin: '240px 0px', threshold: 0 }
        );
        observer.observe(el);
        return () => observer.disconnect();
    }, [activeTab, hasMoreTemplates, sortedTemplates.length, templatesVisibleCount]);

    const conversationLastActivityAt = useCallback((conversation: ChatConversationItem) => {
        const raw =
            conversation.lastMessageAt ||
            conversation.latestMessage?.createdAt ||
            conversation.updatedAt;
        return new Date(raw).getTime();
    }, []);

    const isConversationUnread = useCallback((conversation: ChatConversationItem) => {
        const latest = conversation.latestMessage;
        if (!latest || latest.direction !== 'INBOUND') return false;
        return conversation.adminLastReadMessageId !== latest.id;
    }, []);

    const sortedChatConversations = useMemo(() => {
        const sorted = [...chatConversations].sort(
            (a, b) => conversationLastActivityAt(b) - conversationLastActivityAt(a),
        );
        if (!showUnreadOnly) return sorted;
        return sorted.filter((conversation) => isConversationUnread(conversation));
    }, [chatConversations, conversationLastActivityAt, showUnreadOnly, isConversationUnread]);

    const unreadChatCount = useMemo(
        () => chatConversations.filter((conversation) => isConversationUnread(conversation)).length,
        [chatConversations, isConversationUnread],
    );
    const templateOptions = useMemo(
        () =>
            sortedTemplates.map((t) => ({
                value: t.id,
                label: `${t.name} · ${t.language} (${t.status})`,
            })),
        [sortedTemplates]
    );
    const selectedTemplate = useMemo(
        () => sortedTemplates.find((t) => t.id === selectedTemplateId) || null,
        [sortedTemplates, selectedTemplateId]
    );

    useEffect(() => {
        if (!initialTemplateName || selectedTemplateId || templates.length === 0) return;
        const needle = initialTemplateName.trim().toLowerCase();
        const match = templates.find(
            (t) => t.name.toLowerCase() === needle || t.id === initialTemplateName.trim()
        );
        if (match) setSelectedTemplateId(match.id);
    }, [initialTemplateName, selectedTemplateId, templates]);

    const previewBody = useMemo(
        () => bodyText || 'Your template body message preview appears here.',
        [bodyText]
    );

    const previewHeaderText = useMemo(() => headerText || 'Header text preview', [headerText]);

    function buildComponentsPayload() {
        return buildWhatsAppTemplateComponentsPayload({
            headerFormat,
            headerText,
            headerTextExamples,
            headerMediaHandle,
            bodyText,
            bodyExamples,
            footerText,
            buttonMode,
            quickReplyButtons,
            ctaType,
            ctaText,
            ctaUrl,
            ctaUrlExamples,
            ctaPhone,
        });
    }

    const sendVariables = useMemo(() => {
        if (!selectedTemplate?.components) return [];
        const out: Array<{ key: string; label: string; kind: 'placeholder' | 'buttonUrlVar' }> = [];
        // Match both numeric {{1}} and named {{name}} placeholders
        const re = /\{\{([^}]+)\}\}/g;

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

    // Restore the last-used media URL for this template so the admin doesn't have to re-enter it
    useEffect(() => {
        if (!selectedTemplateId || !selectedTemplateHasMediaHeader) return;
        const saved = localStorage.getItem(`wa_media_url_${selectedTemplateId}`);
        if (saved) setHeaderMediaLink(saved);
    }, [selectedTemplateId, selectedTemplateHasMediaHeader]);

    const normalizePhoneInput = useCallback((value: string): string => normalizePhoneForWhatsApp(value), []);

    const recipientPreviewSummary = useMemo(() => {
        const lines = recipientChips.map((c) => `${c.displayName} (${c.phone})`);
        const pending = normalizePhoneInput(recipientDraft);
        if (recipientDraft.trim() && pending && !recipientChips.some((c) => c.phone === pending)) {
            lines.push(`${pending} (not confirmed — press comma or Send)`);
        }
        if (bulkSendPhones.length > 0) {
            lines.push(
                `${bulkSendPhones.length} number${bulkSendPhones.length === 1 ? '' : 's'} from upload${
                    bulkSendFileLabel ? ` (${bulkSendFileLabel})` : ''
                }`
            );
        }
        return lines;
    }, [recipientChips, recipientDraft, normalizePhoneInput, bulkSendPhones, bulkSendFileLabel]);

    const clearBulkSendPhones = useCallback(() => {
        setBulkSendPhones([]);
        setBulkSendFileLabel(null);
        setBulkSendParseError(null);
        setBulkSendInvalidRows(0);
        setBulkSendRows([]);
        setBulkSendExtraColumns([]);
        if (phoneListFileInputRef.current) {
            phoneListFileInputRef.current.value = '';
        }
    }, []);

    const handlePhoneListUpload = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        setBulkSendParseError(null);
        if (!file) return;
        setBulkSendParsing(true);
        try {
            const fd = new FormData();
            fd.append('file', file);
            const res = await fetch('/api/admin/whatsapp/send-parse-phones', {
                method: 'POST',
                body: fd,
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) {
                throw new Error(typeof data?.error === 'string' ? data.error : 'Could not read file');
            }
            const phones = Array.isArray(data?.phones) ? (data.phones as string[]) : [];
            setBulkSendPhones(phones);
            setBulkSendFileLabel(file.name);
            setBulkSendInvalidRows(typeof data?.invalidRows === 'number' ? data.invalidRows : 0);
            setBulkSendRows(Array.isArray(data?.rows) ? (data.rows as Array<Record<string, string>>) : []);
            setBulkSendExtraColumns(Array.isArray(data?.extraColumns) ? (data.extraColumns as string[]) : []);
        } catch (err) {
            setBulkSendPhones([]);
            setBulkSendFileLabel(null);
            setBulkSendInvalidRows(0);
            setBulkSendParseError(err instanceof Error ? err.message : 'Upload failed');
        } finally {
            setBulkSendParsing(false);
            if (phoneListFileInputRef.current) {
                phoneListFileInputRef.current.value = '';
            }
        }
    }, []);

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

    // For these templates the first {{1}} is the recipient's name (founders_video,
    // founders_image_new, and the sequence_message* journey templates — T3/RA/RB/RC in
    // lib/whatsapp/journey/phase1Messages.ts). Auto-populate it when there is exactly one
    // known-user chip; otherwise leave the input open for the admin to fill in manually
    // (e.g. when sending to a raw phone number).
    const FOUNDERS_TEMPLATE_IDS = [
        '3367253516782794', // founders_video
        '1341625911070971', // founders_image_new
        '1410351721113016', // sequence_message2_bloodwork2 (T3)
        '1553044469748280', // sequence_message3_noreply (RA)
        '980076828121783', // sequence_message3_pending_questionnaire (RB)
        '2258920491543835', // sequence_message3_pending_bloodwork (RC)
    ];
    // founders_image_new's "Start Questionnaire" button and questionnaire_blood_test1's two
    // buttons carry server-generated one-time magic links (see
    // app/api/admin/whatsapp/send-template/route.ts) — hide their raw button-URL-variable
    // inputs so the admin isn't tempted to type a value that would just get discarded.
    const AUTO_LINK_BUTTON_TEMPLATE_IDS = ['1341625911070971', '1702370937462035', '3491436207678089', '1410351721113016', '2258920491543835', '980076828121783'];
    // payment_template_detailed / user_month2_ready / user_mark_day1 /
    // day_tracker_confirmation_* body (+ button URL) values are derived per recipient on
    // the server (app/api/admin/whatsapp/send-template/route.ts), so this UI sends no
    // components at all and shows nothing to fill in.
    const SERVER_BUILT_TEMPLATE_NAMES = [
        'payment_template_detailed',
        'user_month2_ready',
        'user_mark_day1',
        'day_tracker_confirmation_marked',
        'day_tracker_confirmation_not_marked',
    ];
    const isServerBuiltTemplate = SERVER_BUILT_TEMPLATE_NAMES.includes(selectedTemplate?.name ?? '');
    const serverBuiltHint = (() => {
        switch (selectedTemplate?.name) {
            case 'day_tracker_confirmation_marked':
                return 'First name and current tracker day are filled per recipient from their marked Day 1 start date. Recipients who have not marked Day 1 are skipped with an error.';
            case 'day_tracker_confirmation_not_marked':
                return 'First name and assumed day (started the day after kit delivery) are filled per recipient. Recipients who already marked Day 1, or have no delivered kit, are skipped with an error.';
            case 'user_mark_day1':
                return 'First name and Day 1 tracker magic link are filled per recipient automatically.';
            case 'user_month2_ready':
                return 'First name and Month 2 Review & Pay magic link are filled per recipient automatically.';
            case 'payment_template_detailed':
                return 'Amount, supplement count and payment link are filled in per recipient from their IPD — same figures as Review & Pay on their dashboard. Recipients without an approved, priced plan are skipped with an error.';
            default:
                return 'Dynamic values for this template are filled per recipient on the server. No manual inputs needed.';
        }
    })();
    useEffect(() => {
        if (!FOUNDERS_TEMPLATE_IDS.includes(selectedTemplateId)) return;
        const firstVar = sendVariables.find((v) => v.kind === 'placeholder');
        if (!firstVar) return;
        if (recipientChips.length === 1 && recipientChips[0].userId) {
            setTemplateValues((prev) => ({ ...prev, [firstVar.key]: recipientChips[0].displayName }));
        }
    }, [selectedTemplateId, recipientChips, sendVariables]);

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

    async function handleHeaderMediaUpload(
        file: File,
        format: HeaderFormat,
        setHandle: (h: string) => void,
        setUploading: (v: boolean) => void,
        setError: (e: string | null) => void,
        setFileName: (n: string | null) => void
    ) {
        setError(null);
        setUploading(true);
        try {
            const fd = new FormData();
            fd.append('file', file);
            fd.append('headerFormat', format);
            const res = await fetch('/api/admin/whatsapp/templates/upload-media', {
                method: 'POST',
                body: fd,
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) throw new Error(typeof data?.error === 'string' ? data.error : 'Upload failed');
            setHandle(String(data.handle));
            setFileName(file.name);
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Upload failed');
            setHandle('');
            setFileName(null);
        } finally {
            setUploading(false);
        }
    }

    async function handleSendTemplate(e: React.FormEvent) {
        e.preventDefault();
        setSendError(null);
        setSendSuccess(null);

        if (!selectedTemplate) {
            setSendError('Choose a template first.');
            return;
        }
        const draftPhone = normalizePhoneInput(recipientDraft);
        const phoneSet = new Set<string>();
        for (const c of recipientChips) phoneSet.add(c.phone);
        if (draftPhone) phoneSet.add(draftPhone);
        for (const p of bulkSendPhones) phoneSet.add(p);
        const phones = [...phoneSet];
        if (!phones.length) {
            setSendError(
                'Add at least one recipient — upload a .csv/.xlsx with a Phone column, pick from search, or type a number and press comma.'
            );
            return;
        }
        if (selectedTemplateHasMediaHeader && !headerMediaLink.trim()) {
            setSendError('Media link is required for this template header.');
            return;
        }

        // Build components for a given set of template values (used per-recipient for personalization)
        type TemplateComponent = { type: 'body' | 'header' | 'button'; sub_type?: 'url' | 'quick_reply'; index?: string; parameters: Array<TemplateParamText | { type: 'image'; image: { link: string } } | { type: 'video'; video: { link: string } } | { type: 'document'; document: { link: string } }> };
        const buildComponents = (values: Record<string, string>): TemplateComponent[] => {
            if (isServerBuiltTemplate) return [];
            const out: TemplateComponent[] = [];
            (selectedTemplate!.components || []).forEach((component, componentIndex) => {
                if (component.type === 'BODY' && component.text) {
                    const matches = [...component.text.matchAll(/\{\{([^}]+)\}\}/g)];
                    if (matches.length) {
                        out.push({
                            type: 'body',
                            parameters: matches.map((m) => {
                                const isNamed = !/^\d+$/.test(m[1]);
                                return { type: 'text', text: values[`c${componentIndex}_p${m[1]}`] || '', ...(isNamed ? { parameter_name: m[1] } : {}) };
                            }),
                        });
                    }
                }
                if (component.type === 'HEADER') {
                    if (component.format === 'TEXT' && component.text) {
                        const matches = [...component.text.matchAll(/\{\{([^}]+)\}\}/g)];
                        if (matches.length) {
                            out.push({
                                type: 'header',
                                parameters: matches.map((m) => {
                                    const isNamed = !/^\d+$/.test(m[1]);
                                    return { type: 'text', text: values[`c${componentIndex}_p${m[1]}`] || '', ...(isNamed ? { parameter_name: m[1] } : {}) };
                                }),
                            });
                        }
                    }
                    if (['IMAGE', 'VIDEO', 'DOCUMENT'].includes(component.format || '') && headerMediaLink.trim()) {
                        const format = component.format?.toLowerCase() as 'image' | 'video' | 'document';
                        if (format === 'image') out.push({ type: 'header', parameters: [{ type: 'image', image: { link: headerMediaLink.trim() } }] });
                        if (format === 'video') out.push({ type: 'header', parameters: [{ type: 'video', video: { link: headerMediaLink.trim() } }] });
                        if (format === 'document') out.push({ type: 'header', parameters: [{ type: 'document', document: { link: headerMediaLink.trim() } }] });
                    }
                }
                if (component.type === 'BUTTONS' && component.buttons) {
                    component.buttons.forEach((button, buttonIndex) => {
                        if (button.type !== 'URL' || !button.url) return;
                        const matches = [...button.url.matchAll(/\{\{([^}]+)\}\}/g)];
                        if (!matches.length) return;
                        out.push({
                            type: 'button',
                            sub_type: 'url',
                            index: String(buttonIndex),
                            parameters: matches.map((m) => ({ type: 'text', text: values[`c${componentIndex}_b${buttonIndex}_p${m[1]}`] || '' })),
                        });
                    });
                }
            });
            return out;
        };

        // Personalize template values for a given Excel row.
        // Iterates sendVariables (not templateValues) so it works even when the admin
        // left the manual input blank — the Excel column provides the value.
        const personalizeValues = (row: Record<string, string>): Record<string, string> => {
            const result = { ...templateValues };
            for (const variable of sendVariables) {
                if (variable.kind !== 'placeholder') continue;
                const key = variable.key;
                const match = key.match(/^c\d+_p(.+)$/);
                if (!match) continue;
                const placeholder = match[1]!;
                let colValue: string | undefined;
                if (/^\d+$/.test(placeholder)) {
                    // Numeric {{1}} → first extra column, {{2}} → second, etc.
                    const col = bulkSendExtraColumns[parseInt(placeholder, 10) - 1];
                    if (col) colValue = row[col];
                } else {
                    // Named {{name}} → find column matching case-insensitively
                    const col = bulkSendExtraColumns.find((c) => c.toLowerCase() === placeholder.toLowerCase());
                    if (col) colValue = row[col];
                }
                if (colValue !== undefined && colValue.trim()) result[key] = colValue.trim();
            }
            return result;
        };

        const sharedComponents = buildComponents(templateValues);
        const hasExtraColumns = bulkSendExtraColumns.length > 0 && sendVariables.some((v) => v.kind === 'placeholder');

        // Build per-recipient send list: rows get personalized values, manual chips use shared values
        const rowPhoneSet = new Set(bulkSendRows.map((r) => r.phone));
        const perRecipient: Array<{ to: string; components: TemplateComponent[] | undefined }> = phones.map((phone) => {
            if (hasExtraColumns) {
                const row = bulkSendRows.find((r) => r.phone === phone);
                if (row) {
                    const personalized = buildComponents(personalizeValues(row));
                    return { to: phone, components: personalized.length ? personalized : undefined };
                }
            }
            return { to: phone, components: sharedComponents.length ? sharedComponents : undefined };
        });

        // Meta rejects the whole send if a BODY/HEADER text param is blank (button-URL params
        // are excluded — those are legitimately empty here when server-generated, e.g. magic
        // links for AUTO_LINK_BUTTON_TEMPLATE_IDS, and get filled in on the backend).
        const recipientsMissingValues = perRecipient.filter((r) =>
            (r.components ?? []).some(
                (c) =>
                    (c.type === 'body' || c.type === 'header') &&
                    c.parameters.some((p) => p.type === 'text' && !(p as TemplateParamText).text?.trim())
            )
        );
        if (recipientsMissingValues.length > 0) {
            setSendError(
                `Fill in all template input fields before sending — missing for ${recipientsMissingValues
                    .slice(0, 3)
                    .map((r) => r.to)
                    .join(', ')}${recipientsMissingValues.length > 3 ? ` and ${recipientsMissingValues.length - 3} more` : ''}.`
            );
            return;
        }

        setSendLoading(true);
        try {
            type SendRow = { to: string; success: boolean; messageId?: string; error?: string };
            const SEND_BATCH = 45;
            const allRows: SendRow[] = [];
            const payloadBase = {
                templateName: selectedTemplate.name,
                languageCode: selectedTemplate.language || 'en_US',
            };
            void rowPhoneSet; // used above

            for (let i = 0; i < perRecipient.length; i += SEND_BATCH) {
                const slice = perRecipient.slice(i, i + SEND_BATCH);
                // If all components in this batch are identical, use the compact to[] format
                const allSameComponents = slice.every(
                    (r) => JSON.stringify(r.components) === JSON.stringify(slice[0]?.components)
                );
                const body = allSameComponents
                    ? { ...payloadBase, to: slice.map((r) => r.to), components: slice[0]?.components }
                    : { ...payloadBase, perRecipient: slice };
                const res = await fetch('/api/admin/whatsapp/send-template', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(body),
                });
                const data = await res.json();
                if (!res.ok) {
                    throw new Error(data?.error || data?.detail || 'Failed to send template');
                }
                const rows = (data?.results as SendRow[] | undefined) ?? [];
                if (rows.length > 0) {
                    allRows.push(...rows);
                } else if (slice.length === 1) {
                    allRows.push({
                        to: slice[0]!.to,
                        success: true,
                        messageId: typeof data?.messageId === 'string' ? data.messageId : undefined,
                    });
                }
            }

            // Persist the media URL so the field is pre-filled next time this template is used
            if (selectedTemplateHasMediaHeader && headerMediaLink.trim()) {
                localStorage.setItem(`wa_media_url_${selectedTemplateId}`, headerMediaLink.trim());
            }

            if (allRows.length > 0) {
                const succeeded = allRows.filter((r) => r.success);
                const failed = allRows.filter((r) => !r.success);
                if (failed.length === 0) {
                    setSendError(null);
                    setSendSuccess(
                        succeeded.length === 1
                            ? `Template sent successfully${succeeded[0]?.messageId ? ` (ID: ${succeeded[0].messageId})` : ''}.`
                            : `Template sent to ${succeeded.length} recipients.`
                    );
                } else if (succeeded.length > 0) {
                    setSendSuccess(`Sent to ${succeeded.length} of ${allRows.length} recipients.`);
                    setSendError(failed.map((f) => `${f.to}: ${f.error || 'failed'}`).join(' · '));
                } else {
                    setSendError(allRows.map((r) => `${r.to}: ${r.error || 'failed'}`).join(' · '));
                }
            } else {
                setSendSuccess('Template send completed.');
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

        // Meta forbids placeholders at the very start or end of body/header text
        const trimmedBody = bodyText.trim();
        if (/^\{\{[^}]+\}\}/.test(trimmedBody)) {
            setCreateError("Variables can't be at the start of the template body. Add some text before {{" + extractPlaceholders(trimmedBody)[0] + "}} (e.g. \"Hi {{" + extractPlaceholders(trimmedBody)[0] + "}},\").");
            return;
        }
        if (/\{\{[^}]+\}\}$/.test(trimmedBody)) {
            setCreateError("Variables can't be at the end of the template body. Add some text after the last placeholder.");
            return;
        }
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
            setHeaderTextExamples([]);
            setHeaderMediaHandle('');
            setHeaderMediaFileName(null);
            setHeaderMediaUploadError(null);
            setBodyText('');
            setBodyExamples([]);
            setFooterText('');
            setButtonMode('NONE');
            setQuickReplyButtons(['']);
            setCtaType('NONE');
            setCtaText('');
            setCtaUrl('');
            setCtaUrlExamples([]);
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

    async function openTemplateView(row: WhatsAppTemplate) {
        setTemplateViewOpen(true);
        setTemplateViewError(null);
        setTemplateViewDetail({ ...row });
        setTemplateViewLoading(true);
        try {
            const res = await fetch(`/api/admin/whatsapp/templates/${encodeURIComponent(row.id)}`);
            const data = await res.json().catch(() => ({}));
            if (!res.ok) {
                throw new Error(typeof data?.error === 'string' ? data.error : 'Failed to load template');
            }
            if (data.template) {
                setTemplateViewDetail(data.template as WhatsAppTemplateDetail);
            }
        } catch (e) {
            setTemplateViewError(e instanceof Error ? e.message : 'Failed to load template');
        } finally {
            setTemplateViewLoading(false);
        }
    }

    function closeTemplateView() {
        setTemplateViewOpen(false);
        setTemplateViewDetail(null);
        setTemplateViewError(null);
    }

    async function openTemplateEdit(row: WhatsAppTemplate) {
        setTemplateEditOpen(true);
        setTemplateEditLoadError(null);
        setEditSubmitError(null);
        setEditSubmitSuccess(null);
        setEditingTemplateRow(null);
        setTemplateEditBootLoading(true);
        try {
            const res = await fetch(`/api/admin/whatsapp/templates/${encodeURIComponent(row.id)}`);
            const data = await res.json().catch(() => ({}));
            if (!res.ok) {
                throw new Error(typeof data?.error === 'string' ? data.error : 'Failed to load template');
            }
            const detail = data.template as WhatsAppTemplateDetail;
            setEditingTemplateRow(detail);
            const p = parseTemplateForEditForm(detail);
            setEditCategory(p.category);
            setEditHeaderFormat(p.headerFormat);
            setEditHeaderText(p.headerText);
            setEditBodyText(p.bodyText);
            setEditFooterText(p.footerText);
            setEditButtonMode(p.buttonMode);
            setEditQuickReplyButtons(p.quickReplyButtons);
            setEditCtaType(p.ctaType);
            setEditCtaText(p.ctaText);
            setEditCtaUrl(p.ctaUrl);
            setEditCtaPhone(p.ctaPhone);
            setEditHeaderMediaHandle('');
            setEditHeaderMediaFileName(null);
            setEditHeaderMediaUploadError(null);
            setEditBodyExamples(p.bodyExamples);
            setEditHeaderTextExamples(p.headerTextExamples);
            setEditCtaUrlExamples(p.ctaUrlExamples);
        } catch (e) {
            setTemplateEditLoadError(e instanceof Error ? e.message : 'Failed to load template');
        } finally {
            setTemplateEditBootLoading(false);
        }
    }

    function closeTemplateEdit() {
        if (editSaving) return;
        setTemplateEditOpen(false);
        setEditingTemplateRow(null);
        setTemplateEditLoadError(null);
        setEditSubmitError(null);
        setEditSubmitSuccess(null);
    }

    async function handleTemplateEditSubmit(e: React.FormEvent) {
        e.preventDefault();
        if (!editingTemplateRow) return;
        setEditSubmitError(null);
        setEditSubmitSuccess(null);
        const components = buildWhatsAppTemplateComponentsPayload({
            headerFormat: editHeaderFormat,
            headerText: editHeaderText,
            headerTextExamples: editHeaderTextExamples,
            headerMediaHandle: editHeaderMediaHandle,
            bodyText: editBodyText,
            bodyExamples: editBodyExamples,
            footerText: editFooterText,
            buttonMode: editButtonMode,
            quickReplyButtons: editQuickReplyButtons,
            ctaType: editCtaType,
            ctaText: editCtaText,
            ctaUrl: editCtaUrl,
            ctaUrlExamples: editCtaUrlExamples,
            ctaPhone: editCtaPhone,
        });
        if (!editBodyText.trim()) {
            setEditSubmitError('Body text is required.');
            return;
        }
        if (!components.length) {
            setEditSubmitError('Add at least one valid component (e.g. body).');
            return;
        }
        setEditSaving(true);
        try {
            const res = await fetch(`/api/admin/whatsapp/templates/${encodeURIComponent(editingTemplateRow.id)}`, {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ category: editCategory, components }),
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) {
                throw new Error(typeof data?.error === 'string' ? data.error : 'Failed to update template');
            }
            setEditSubmitSuccess('Template update submitted to Meta.');
            await fetchTemplates();
        } catch (err) {
            setEditSubmitError(err instanceof Error ? err.message : 'Failed to update');
        } finally {
            setEditSaving(false);
        }
    }

    return (
        <div
            className={`space-y-6 max-w-7xl ${
                activeTab === 'chat' ? 'h-full overflow-hidden max-xl:space-y-3' : ''
            } ${activeTab === 'chat' && activeChatId ? 'max-xl:overflow-hidden' : ''}`}
        >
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
            {templateViewOpen && (
                <div
                    className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/45 backdrop-blur-[2px]"
                    onClick={() => closeTemplateView()}
                >
                    <div
                        className="w-full max-w-xl max-h-[85vh] overflow-hidden flex flex-col rounded-2xl bg-white border border-slate-200 shadow-xl"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-slate-100">
                            <h3 className="text-base font-semibold text-slate-900">Template details</h3>
                            <button
                                type="button"
                                onClick={() => closeTemplateView()}
                                className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 transition-colors"
                                aria-label="Close"
                            >
                                <X size={18} />
                            </button>
                        </div>
                        <div className="overflow-y-auto px-5 py-4 space-y-4">
                            {templateViewLoading && (
                                <div className="flex items-center gap-2 text-sm text-slate-500">
                                    <Loader2 size={16} className="animate-spin text-teal-600" />
                                    Loading latest from Meta…
                                </div>
                            )}
                            {templateViewError && (
                                <p className="text-sm text-red-600">{templateViewError}</p>
                            )}
                            {templateViewDetail && (
                                <>
                                    <dl className="grid grid-cols-[112px_1fr] gap-x-3 gap-y-2 text-sm">
                                        <dt className="text-slate-500">Name</dt>
                                        <dd className="font-medium text-slate-900">{templateViewDetail.name}</dd>
                                        <dt className="text-slate-500">Template ID</dt>
                                        <dd className="font-mono text-xs text-slate-700 break-all">{templateViewDetail.id}</dd>
                                        <dt className="text-slate-500">Language</dt>
                                        <dd className="text-slate-800">{templateViewDetail.language}</dd>
                                        <dt className="text-slate-500">Status</dt>
                                        <dd>
                                            <StatusBadge status={templateViewDetail.status} />
                                        </dd>
                                        <dt className="text-slate-500">Category</dt>
                                        <dd className="text-slate-800">{templateViewDetail.category}</dd>
                                        {templateViewDetail.previousCategory ? (
                                            <>
                                                <dt className="text-slate-500">Prev. category</dt>
                                                <dd className="text-slate-800">{templateViewDetail.previousCategory}</dd>
                                            </>
                                        ) : null}
                                    </dl>
                                    <div>
                                        <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                                            What customers see
                                        </p>
                                        <TemplateViewComponentsPresentation components={templateViewDetail.components} />
                                    </div>
                                </>
                            )}
                        </div>
                    </div>
                </div>
            )}
            {templateEditOpen && (
                <div
                    className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/45 backdrop-blur-[2px]"
                    onClick={() => closeTemplateEdit()}
                >
                    <div
                        className="w-full max-w-2xl max-h-[90vh] overflow-hidden flex flex-col rounded-2xl bg-white border border-slate-200 shadow-xl"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-slate-100">
                            <h3 className="text-base font-semibold text-slate-900">Edit template</h3>
                            <button
                                type="button"
                                onClick={() => closeTemplateEdit()}
                                disabled={editSaving}
                                className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 transition-colors disabled:opacity-50"
                                aria-label="Close"
                            >
                                <X size={18} />
                            </button>
                        </div>
                        <div className="overflow-y-auto px-5 py-4">
                            {templateEditBootLoading && (
                                <div className="flex items-center gap-2 text-sm text-slate-500 py-8 justify-center">
                                    <Loader2 size={18} className="animate-spin text-teal-600" />
                                    Loading template…
                                </div>
                            )}
                            {!templateEditBootLoading && templateEditLoadError && (
                                <p className="text-sm text-red-600 py-4">{templateEditLoadError}</p>
                            )}
                            {!templateEditBootLoading && editingTemplateRow && (
                                <form onSubmit={(e) => void handleTemplateEditSubmit(e)} className="space-y-5">
                                    <p className="text-xs text-slate-500">
                                        Name and language are fixed for this template variant. Updates are sent to Meta for
                                        review when required.
                                    </p>
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
                                        <div>
                                            <label className="text-xs font-medium text-slate-500">Template name</label>
                                            <p className="mt-1 font-medium text-slate-900">{editingTemplateRow.name}</p>
                                        </div>
                                        <div>
                                            <label className="text-xs font-medium text-slate-500">Language</label>
                                            <p className="mt-1 font-medium text-slate-900">{editingTemplateRow.language}</p>
                                        </div>
                                    </div>
                                    <div>
                                        <label className="text-xs font-medium text-slate-500 block mb-1">Category</label>
                                        <Dropdown
                                            value={editCategory}
                                            onChange={(value) => setEditCategory(value as (typeof CATEGORY_OPTIONS)[number])}
                                            options={CATEGORY_OPTIONS.map((option) => ({ value: option, label: option }))}
                                        />
                                    </div>
                                    <section className="space-y-3">
                                        <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                                            Content
                                        </p>
                                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                            <Dropdown
                                                value={editHeaderFormat}
                                                onChange={(value) => {
                                                    setEditHeaderFormat(value as HeaderFormat);
                                                    setEditHeaderMediaHandle('');
                                                    setEditHeaderMediaFileName(null);
                                                    setEditHeaderMediaUploadError(null);
                                                }}
                                                options={HEADER_FORMAT_OPTIONS.map((option) => ({
                                                    value: option,
                                                    label: `Header: ${option}`,
                                                }))}
                                            />
                                            {editHeaderFormat === 'TEXT' && (
                                                <input
                                                    value={editHeaderText}
                                                    onChange={(e) => setEditHeaderText(e.target.value)}
                                                    placeholder="Header text"
                                                    className="px-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:border-teal-400"
                                                />
                                            )}
                                        </div>
                                        <PlaceholderExamplesInput
                                            text={editHeaderText}
                                            examples={editHeaderTextExamples}
                                            onChange={setEditHeaderTextExamples}
                                            label="header"
                                        />
                                        {['IMAGE', 'VIDEO', 'DOCUMENT'].includes(editHeaderFormat) && (
                                            <div className="flex flex-wrap items-center gap-2">
                                                <input
                                                    ref={editHeaderMediaFileInputRef}
                                                    type="file"
                                                    className="sr-only"
                                                    accept={
                                                        editHeaderFormat === 'IMAGE'
                                                            ? 'image/jpeg,image/png'
                                                            : editHeaderFormat === 'VIDEO'
                                                              ? 'video/mp4,video/3gpp'
                                                              : 'application/pdf'
                                                    }
                                                    onChange={(e) => {
                                                        const file = e.target.files?.[0];
                                                        if (file) {
                                                            void handleHeaderMediaUpload(
                                                                file,
                                                                editHeaderFormat,
                                                                setEditHeaderMediaHandle,
                                                                setEditHeaderMediaUploading,
                                                                setEditHeaderMediaUploadError,
                                                                setEditHeaderMediaFileName
                                                            );
                                                        }
                                                        if (editHeaderMediaFileInputRef.current) editHeaderMediaFileInputRef.current.value = '';
                                                    }}
                                                />
                                                <button
                                                    type="button"
                                                    onClick={() => editHeaderMediaFileInputRef.current?.click()}
                                                    disabled={editHeaderMediaUploading}
                                                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                                                >
                                                    {editHeaderMediaUploading ? (
                                                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                                    ) : (
                                                        <Upload className="w-3.5 h-3.5" />
                                                    )}
                                                    {editHeaderMediaUploading
                                                        ? 'Uploading…'
                                                        : editHeaderMediaHandle
                                                          ? `Change ${editHeaderFormat.toLowerCase()}`
                                                          : `Upload sample ${editHeaderFormat.toLowerCase()}`}
                                                </button>
                                                {editHeaderMediaFileName && !editHeaderMediaUploading && (
                                                    <span className="text-xs text-green-700 font-medium">
                                                        {editHeaderMediaFileName} uploaded
                                                    </span>
                                                )}
                                                {editHeaderMediaUploadError && (
                                                    <span className="text-xs text-red-600">{editHeaderMediaUploadError}</span>
                                                )}
                                                <span className="text-xs text-slate-400">
                                                    {editHeaderFormat === 'IMAGE'
                                                        ? 'JPEG or PNG, max 5 MB'
                                                        : editHeaderFormat === 'VIDEO'
                                                          ? 'MP4 or 3GPP, max 16 MB'
                                                          : 'PDF, max 100 MB'}
                                                    {' · sample for Meta review'}
                                                </span>
                                            </div>
                                        )}
                                        <textarea
                                            value={editBodyText}
                                            onChange={(e) => setEditBodyText(e.target.value)}
                                            placeholder="Body (supports {{1}}, {{2}}, …)"
                                            rows={5}
                                            required
                                            className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm resize-none focus:outline-none focus:border-teal-400"
                                        />
                                        <PlaceholderExamplesInput
                                            text={editBodyText}
                                            examples={editBodyExamples}
                                            onChange={setEditBodyExamples}
                                            label="body"
                                        />
                                        <input
                                            value={editFooterText}
                                            onChange={(e) => setEditFooterText(e.target.value)}
                                            placeholder="Footer (optional)"
                                            className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:border-teal-400"
                                        />
                                    </section>
                                    <section className="space-y-3">
                                        <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                                            Buttons
                                        </p>
                                        <Dropdown
                                            value={editButtonMode}
                                            onChange={(value) => setEditButtonMode(value as ButtonMode)}
                                            options={BUTTON_MODE_OPTIONS.map((option) => ({
                                                value: option,
                                                label:
                                                    option === 'NONE'
                                                        ? 'No buttons'
                                                        : option === 'QUICK_REPLY'
                                                          ? 'Quick replies'
                                                          : 'Call to action',
                                            }))}
                                        />
                                        {editButtonMode === 'QUICK_REPLY' && (
                                            <div className="space-y-2">
                                                {editQuickReplyButtons.map((button, idx) => (
                                                    <input
                                                        key={`edit-qr-${idx}`}
                                                        value={button}
                                                        onChange={(e) =>
                                                            setEditQuickReplyButtons((prev) =>
                                                                prev.map((b, i) => (i === idx ? e.target.value : b))
                                                            )
                                                        }
                                                        placeholder={`Quick reply ${idx + 1}`}
                                                        className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:border-teal-400"
                                                    />
                                                ))}
                                                {editQuickReplyButtons.length < 3 && (
                                                    <button
                                                        type="button"
                                                        onClick={() =>
                                                            setEditQuickReplyButtons((prev) => [...prev, ''])
                                                        }
                                                        className="text-xs text-teal-700 font-medium"
                                                    >
                                                        + Add quick reply
                                                    </button>
                                                )}
                                            </div>
                                        )}
                                        {editButtonMode === 'CALL_TO_ACTION' && (
                                            <div className="space-y-2">
                                                <Dropdown
                                                    value={editCtaType}
                                                    onChange={(value) => setEditCtaType(value as CtaType)}
                                                    options={[
                                                        { value: 'NONE', label: 'Choose CTA type' },
                                                        { value: 'URL', label: 'Visit Website' },
                                                        { value: 'PHONE_NUMBER', label: 'Call Phone Number' },
                                                    ]}
                                                />
                                                {editCtaType !== 'NONE' && (
                                                    <>
                                                        <input
                                                            value={editCtaText}
                                                            onChange={(e) => setEditCtaText(e.target.value)}
                                                            placeholder="Button text"
                                                            className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:border-teal-400"
                                                        />
                                                        {editCtaType === 'URL' ? (
                                                            <>
                                                                <input
                                                                    value={editCtaUrl}
                                                                    onChange={(e) => setEditCtaUrl(e.target.value)}
                                                                    placeholder="https://example.com/{{1}}"
                                                                    className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:border-teal-400"
                                                                />
                                                                <PlaceholderExamplesInput
                                                                    text={editCtaUrl}
                                                                    examples={editCtaUrlExamples}
                                                                    onChange={setEditCtaUrlExamples}
                                                                    label="button URL"
                                                                />
                                                            </>
                                                        ) : (
                                                            <input
                                                                value={editCtaPhone}
                                                                onChange={(e) => setEditCtaPhone(e.target.value)}
                                                                placeholder="+919999999999"
                                                                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:border-teal-400"
                                                            />
                                                        )}
                                                    </>
                                                )}
                                            </div>
                                        )}
                                    </section>
                                    <div className="flex flex-wrap items-center gap-3 pt-2">
                                        <button
                                            type="submit"
                                            disabled={editSaving}
                                            className="px-4 py-2 rounded-lg bg-green-600 text-white text-sm font-semibold hover:bg-green-700 disabled:opacity-50 transition"
                                        >
                                            {editSaving ? 'Saving…' : 'Save changes'}
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => closeTemplateEdit()}
                                            disabled={editSaving}
                                            className="px-4 py-2 rounded-lg border border-slate-200 text-sm font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-50"
                                        >
                                            Cancel
                                        </button>
                                        {editSubmitError && (
                                            <p className="text-xs text-red-600 w-full">{editSubmitError}</p>
                                        )}
                                        {editSubmitSuccess && (
                                            <p className="text-xs text-green-700 w-full">{editSubmitSuccess}</p>
                                        )}
                                    </div>
                                </form>
                            )}
                        </div>
                    </div>
                </div>
            )}
            <div
                className={`flex items-center justify-between gap-4 flex-wrap ${
                    activeTab === 'chat' && activeChatId ? 'max-xl:hidden' : ''
                }`}
            >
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
                                    onChange={(value) => {
                                        setHeaderFormat(value as HeaderFormat);
                                        setHeaderMediaHandle('');
                                        setHeaderMediaFileName(null);
                                        setHeaderMediaUploadError(null);
                                    }}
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
                            <PlaceholderExamplesInput
                                text={headerText}
                                examples={headerTextExamples}
                                onChange={setHeaderTextExamples}
                                label="header"
                            />
                            {['IMAGE', 'VIDEO', 'DOCUMENT'].includes(headerFormat) && (
                                <div className="flex flex-wrap items-center gap-2">
                                    <input
                                        ref={headerMediaFileInputRef}
                                        type="file"
                                        className="sr-only"
                                        accept={
                                            headerFormat === 'IMAGE'
                                                ? 'image/jpeg,image/png'
                                                : headerFormat === 'VIDEO'
                                                  ? 'video/mp4,video/3gpp'
                                                  : 'application/pdf'
                                        }
                                        onChange={(e) => {
                                            const file = e.target.files?.[0];
                                            if (file) {
                                                void handleHeaderMediaUpload(
                                                    file,
                                                    headerFormat,
                                                    setHeaderMediaHandle,
                                                    setHeaderMediaUploading,
                                                    setHeaderMediaUploadError,
                                                    setHeaderMediaFileName
                                                );
                                            }
                                            if (headerMediaFileInputRef.current) headerMediaFileInputRef.current.value = '';
                                        }}
                                    />
                                    <button
                                        type="button"
                                        onClick={() => headerMediaFileInputRef.current?.click()}
                                        disabled={headerMediaUploading}
                                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                                    >
                                        {headerMediaUploading ? (
                                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                        ) : (
                                            <Upload className="w-3.5 h-3.5" />
                                        )}
                                        {headerMediaUploading
                                            ? 'Uploading…'
                                            : headerMediaHandle
                                              ? `Change ${headerFormat.toLowerCase()}`
                                              : `Upload sample ${headerFormat.toLowerCase()}`}
                                    </button>
                                    {headerMediaFileName && !headerMediaUploading && (
                                        <span className="text-xs text-green-700 font-medium">
                                            {headerMediaFileName} uploaded
                                        </span>
                                    )}
                                    {headerMediaUploadError && (
                                        <span className="text-xs text-red-600">{headerMediaUploadError}</span>
                                    )}
                                    <span className="text-xs text-slate-400">
                                        {headerFormat === 'IMAGE'
                                            ? 'JPEG or PNG, max 5 MB'
                                            : headerFormat === 'VIDEO'
                                              ? 'MP4 or 3GPP, max 16 MB'
                                              : 'PDF, max 100 MB'}
                                        {' · sample for Meta review'}
                                    </span>
                                </div>
                            )}
                            <textarea
                                value={bodyText}
                                onChange={(e) => setBodyText(e.target.value)}
                                placeholder="Body (supports placeholders like {{1}}, {{2}})"
                                rows={5}
                                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm resize-none focus:outline-none focus:border-teal-400"
                                required
                            />
                            <PlaceholderExamplesInput
                                text={bodyText}
                                examples={bodyExamples}
                                onChange={setBodyExamples}
                                label="body"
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
                                                <>
                                                    <input
                                                        value={ctaUrl}
                                                        onChange={(e) => setCtaUrl(e.target.value)}
                                                        placeholder="https://example.com/{{1}}"
                                                        className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:border-teal-400"
                                                    />
                                                    <PlaceholderExamplesInput
                                                        text={ctaUrl}
                                                        examples={ctaUrlExamples}
                                                        onChange={setCtaUrlExamples}
                                                        label="button URL"
                                                    />
                                                </>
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
                                    <div className={`rounded-lg border p-2 text-xs ${headerFormat !== 'TEXT' && headerMediaHandle ? 'border-green-200 bg-green-50 text-green-800' : 'border-slate-200 bg-slate-50 text-slate-600'}`}>
                                        {headerFormat === 'TEXT'
                                            ? previewHeaderText
                                            : headerMediaHandle
                                              ? `${headerFormat} sample uploaded`
                                              : `${headerFormat} — upload a sample above`}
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
                            Add recipients by uploading a .csv or .xlsx. The file must have a <span className="font-mono text-slate-600">Phone</span> column.
                            Add extra columns (e.g. <span className="font-mono text-slate-600">Name</span>) to personalize each recipient&apos;s template placeholders automatically.
                        </p>

                        <form onSubmit={handleSendTemplate} className="space-y-4 mt-4">
                            <div className="space-y-2">
                                <label className="text-xs font-medium text-slate-500">Template</label>
                                <Dropdown
                                    value={selectedTemplateId}
                                    onChange={setSelectedTemplateId}
                                    options={templateOptions}
                                    placeholder="Choose template"
                                    searchable
                                    searchPlaceholder="Search templates…"
                                />
                            </div>

                            <div className="space-y-2">
                                <label className="text-xs font-medium text-slate-500">Recipients</label>
                                <div className="flex flex-wrap items-center gap-2">
                                    <input
                                        ref={phoneListFileInputRef}
                                        type="file"
                                        accept=".csv,.xlsx,.xlsm,text/csv,text/plain,application/csv,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                                        className="sr-only"
                                        aria-label="Upload phone list"
                                        onChange={handlePhoneListUpload}
                                    />
                                    <button
                                        type="button"
                                        onClick={() => phoneListFileInputRef.current?.click()}
                                        disabled={bulkSendParsing || sendLoading || sampleExcelDownloading}
                                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                                    >
                                        {bulkSendParsing ? (
                                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                        ) : (
                                            <Upload className="w-3.5 h-3.5" />
                                        )}
                                        {bulkSendParsing ? 'Reading file…' : 'Upload CSV or Excel'}
                                    </button>
                                    <button
                                        type="button"
                                        onClick={downloadSendPhoneListSample}
                                        disabled={bulkSendParsing || sendLoading || sampleExcelDownloading}
                                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-teal-200 bg-teal-50 text-xs font-medium text-teal-800 hover:bg-teal-100 disabled:opacity-50"
                                    >
                                        {sampleExcelDownloading ? (
                                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                        ) : (
                                            <FileSpreadsheet className="w-3.5 h-3.5" />
                                        )}
                                        {sampleExcelDownloading ? 'Downloading…' : 'Sample Excel'}
                                    </button>
                                    {bulkSendPhones.length > 0 && (
                                        <span className="text-xs text-slate-600">
                                            {bulkSendPhones.length} loaded
                                            {bulkSendFileLabel ? ` · ${bulkSendFileLabel}` : ''}
                                            {bulkSendInvalidRows > 0 ? ` · ${bulkSendInvalidRows} empty/invalid row(s) skipped` : ''}
                                            {bulkSendExtraColumns.length > 0 && (
                                                <span className="ml-1 text-teal-700">
                                                    · extra columns: {bulkSendExtraColumns.map((c, i) => (
                                                        <span key={c}>{i > 0 ? ', ' : ''}<span className="font-mono">{c}</span> → <span className="font-mono">{`{{${/^\d/.test(String(i + 1)) ? i + 1 : c.toLowerCase()}}}`}</span></span>
                                                    ))}
                                                </span>
                                            )}
                                        </span>
                                    )}
                                    {bulkSendPhones.length > 0 && (
                                        <button
                                            type="button"
                                            onClick={clearBulkSendPhones}
                                            className="text-xs text-red-600 hover:underline"
                                        >
                                            Clear upload
                                        </button>
                                    )}
                                </div>
                                {bulkSendParseError && <p className="text-[11px] text-red-600">{bulkSendParseError}</p>}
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
                                    Live search after 1s pause. Pick a user to add them, type a phone and press comma, or upload a file
                                    with a <span className="font-mono">Phone</span> column. Remove chips with the × on each row.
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

                            {isServerBuiltTemplate && (
                                <p className="text-xs text-slate-400">{serverBuiltHint}</p>
                            )}

                            {!isServerBuiltTemplate && sendVariables.length > 0 && (
                                <div className="space-y-2">
                                    <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">Template Inputs</p>
                                    {sendVariables.map((variable, varIdx) => {
                                        if (variable.kind === 'buttonUrlVar' && AUTO_LINK_BUTTON_TEMPLATE_IDS.includes(selectedTemplateId)) {
                                            return null;
                                        }
                                        const isNameField =
                                            FOUNDERS_TEMPLATE_IDS.includes(selectedTemplateId) &&
                                            variable.kind === 'placeholder' &&
                                            (variable.key.endsWith('_pname') || varIdx === 0);
                                        return (
                                            <input
                                                key={variable.key}
                                                value={templateValues[variable.key] || ''}
                                                onChange={(e) =>
                                                    setTemplateValues((prev) => ({ ...prev, [variable.key]: e.target.value }))
                                                }
                                                placeholder={isNameField ? 'Recipient Name' : variable.label}
                                                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:border-teal-400"
                                            />
                                        );
                                    })}
                                    {AUTO_LINK_BUTTON_TEMPLATE_IDS.includes(selectedTemplateId) && (
                                        <p className="text-xs text-slate-400">
                                            Button links are generated automatically per recipient.
                                        </p>
                                    )}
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
                <div
                    className={`relative grid grid-cols-1 xl:grid-cols-[360px_1fr] gap-4 overflow-hidden max-xl:min-h-0 xl:min-h-[520px] xl:h-[calc(100vh-220px)] ${
                        activeChatId
                            ? 'max-xl:h-[calc(100dvh-8.5rem)]'
                            : 'max-xl:h-[calc(100dvh-11rem)]'
                    }`}
                >
                    {/* Conversation list — full-width on mobile when no chat is open */}
                    <div
                        className={`bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden min-h-0 flex flex-col max-xl:transition-[opacity,transform] max-xl:duration-300 max-xl:ease-out ${
                            activeChatId
                                ? 'max-xl:pointer-events-none max-xl:absolute max-xl:inset-0 max-xl:-translate-x-6 max-xl:opacity-0'
                                : 'max-xl:relative max-xl:translate-x-0 max-xl:opacity-100'
                        }`}
                    >
                        <div className="p-3 sm:p-4 border-b border-slate-100 shrink-0">
                            <div className="flex items-center gap-2">
                                <div className="relative flex-1 min-w-0">
                                    <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                                    <input
                                        value={chatSearch}
                                        onChange={(e) => setChatSearch(e.target.value)}
                                        placeholder="Search by name or phone"
                                        className="w-full pl-8 px-3 py-2.5 sm:py-2 rounded-lg border border-slate-200 text-base sm:text-sm focus:outline-none focus:border-teal-400"
                                    />
                                </div>
                                <button
                                    type="button"
                                    onClick={() => setShowUnreadOnly((prev) => !prev)}
                                    className={`shrink-0 h-10 sm:h-9 px-2.5 rounded-lg border text-xs font-medium flex items-center gap-1.5 transition-colors ${
                                        showUnreadOnly
                                            ? 'border-orange-300 bg-orange-50 text-orange-700'
                                            : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                                    }`}
                                    title={showUnreadOnly ? 'Show all chats' : 'Show unread only'}
                                >
                                    Unread
                                    <span
                                        className={`min-w-[1.25rem] h-5 px-1 rounded-full text-[10px] font-semibold flex items-center justify-center ${
                                            unreadChatCount > 0
                                                ? 'bg-orange-500 text-white'
                                                : 'bg-slate-100 text-slate-400'
                                        }`}
                                    >
                                        {unreadChatCount}
                                    </span>
                                </button>
                                <button
                                    type="button"
                                    onClick={openAddChatModal}
                                    className="shrink-0 h-10 w-10 sm:h-9 sm:w-9 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 flex items-center justify-center"
                                    title="Add users"
                                >
                                    <Plus size={14} />
                                </button>
                            </div>
                        </div>
                        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain">
                            {chatLoading ? (
                                <p className="px-4 py-4 text-sm text-slate-400">Loading chats…</p>
                            ) : sortedChatConversations.length === 0 ? (
                                <p className="px-4 py-4 text-sm text-slate-400">
                                    {showUnreadOnly ? 'No unread conversations.' : 'No conversations found.'}
                                </p>
                            ) : (
                                sortedChatConversations.map((conversation) => {
                                    const isUnread = isConversationUnread(conversation);

                                    return (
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
                                                markConversationReadLocally(
                                                    conversation.id,
                                                    conversation.latestMessage?.id,
                                                );
                                                fetchChatMessages(conversation.id);
                                            }}
                                            className="w-full text-left px-4 py-3.5 sm:py-3 pr-12"
                                        >
                                            <div className="flex items-center gap-2">
                                                <p className={`text-sm flex-1 min-w-0 truncate ${isUnread ? 'font-semibold text-slate-900' : 'font-medium text-slate-800'}`}>
                                                    {conversation.user?.name || conversation.waPhoneNumber}
                                                </p>
                                                {isUnread && (
                                                    <span className="shrink-0 w-2 h-2 rounded-full bg-orange-500" />
                                                )}
                                            </div>
                                            <p className={`text-xs mt-0.5 truncate ${isUnread ? 'text-slate-600 font-medium' : 'text-slate-400'}`}>
                                                {conversation.user?.phoneNumber || conversation.waPhoneNumber}
                                            </p>
                                            {conversation.latestMessage && (
                                                <p className={`text-xs mt-1 truncate ${isUnread ? 'text-slate-700 font-medium' : 'text-slate-500'}`}>
                                                    {conversation.latestMessage.direction === 'OUTBOUND' ? 'You: ' : ''}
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
                                            className="absolute right-2 sm:right-3 top-2.5 sm:top-3 h-10 w-10 sm:h-8 sm:w-8 rounded-full text-slate-400 hover:bg-white hover:text-slate-700 flex items-center justify-center"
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
                                                    className="flex w-full items-center gap-2 rounded-lg px-3 py-2.5 sm:py-2 text-left text-xs font-medium text-red-600 hover:bg-red-50 disabled:opacity-50"
                                                >
                                                    <Trash2 size={14} />
                                                    Clear conversation
                                                </button>
                                            </div>
                                        )}
                                    </div>
                                    );
                                })
                            )}
                        </div>
                    </div>

                    {/* Chat window — full-screen takeover on mobile when a conversation is selected */}
                    <div
                        className={`bg-white border-slate-100 shadow-sm overflow-hidden flex flex-col min-h-0 max-xl:fixed max-xl:inset-0 max-xl:z-50 max-xl:rounded-none max-xl:border-0 max-xl:pt-[env(safe-area-inset-top)] max-xl:pl-[env(safe-area-inset-left)] max-xl:pr-[env(safe-area-inset-right)] max-xl:transition-transform max-xl:duration-300 max-xl:ease-out xl:relative xl:rounded-2xl xl:border xl:translate-x-0 ${
                            activeChatId
                                ? 'max-xl:translate-x-0 max-xl:opacity-100'
                                : 'max-xl:translate-x-full max-xl:pointer-events-none max-xl:invisible'
                        }`}
                    >
                        {activeChatId ? (
                            <>
                                <div className="px-3 sm:px-5 py-3 border-b border-slate-100 shrink-0 bg-white">
                                    <div className="flex items-start justify-between gap-2">
                                        <div className="flex items-start gap-1.5 min-w-0 flex-1">
                                            <button
                                                type="button"
                                                onClick={() => setActiveChatId(null)}
                                                className="xl:hidden shrink-0 -ml-1 mt-0.5 h-10 w-10 rounded-lg flex items-center justify-center text-slate-600 hover:bg-slate-100 active:bg-slate-200 transition-colors"
                                                aria-label="Back to conversations"
                                            >
                                                <ChevronLeft size={22} />
                                            </button>
                                            <div className="min-w-0">
                                                <p className="text-sm font-semibold text-slate-900 truncate">{chatHeader?.name || 'Conversation'}</p>
                                                <p className="text-xs text-slate-400 truncate">{chatHeader?.phone || ''}</p>
                                            </div>
                                        </div>
                                        <div className="flex items-center gap-1.5 shrink-0">
                                            {chatHeader?.userId ? (
                                                <a
                                                    href={`/admin/ipds/by-user/${chatHeader.userId}`}
                                                    target="_blank"
                                                    rel="noopener noreferrer"
                                                    className="flex items-center gap-1.5 px-2.5 sm:px-3 py-2 sm:py-1.5 rounded-xl border border-slate-200 text-xs font-medium text-slate-600 bg-white hover:bg-teal-50 hover:border-teal-200 hover:text-teal-700 transition-colors"
                                                    title="Open IPD in new tab"
                                                >
                                                    <ExternalLink size={12} />
                                                    <span className="hidden sm:inline">Open IPD</span>
                                                    <span className="sm:hidden">IPD</span>
                                                </a>
                                            ) : null}
                                            <button
                                                onClick={handleChatExport}
                                                disabled={chatExporting || chatMessages.length === 0}
                                                className="flex items-center gap-1.5 px-2.5 sm:px-3 py-2 sm:py-1.5 rounded-xl border border-slate-200 text-xs font-medium text-slate-600 bg-white hover:bg-slate-50 hover:border-slate-300 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                                                title="Export chat as PDF"
                                            >
                                                <FileDown size={12} className={chatExporting ? 'animate-bounce' : ''} />
                                                <span className="hidden sm:inline">{chatExporting ? 'Generating…' : 'Export PDF'}</span>
                                                <span className="sm:hidden">{chatExporting ? '…' : 'PDF'}</span>
                                            </button>
                                        </div>
                                    </div>
                                    {automationPausedForActiveChat && (
                                        <p className="text-[11px] text-amber-700 bg-amber-50 border border-amber-200 rounded-md px-2 py-1 mt-2 block sm:inline-block leading-snug">
                                            Automation is paused while this chat is open. Replies to your manual messages also stay silent until automation sends again.
                                        </p>
                                    )}
                                </div>
                                <div className="flex-1 min-h-0 px-3 py-3 sm:p-4 bg-slate-50 space-y-3 overflow-y-auto overflow-x-hidden overscroll-contain">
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
                                                    className={`flex gap-1.5 items-end w-fit max-w-[min(88%,28rem)] group ${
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
                                                            className="shrink-0 mb-1 h-9 w-9 sm:h-8 sm:w-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-red-600 hover:bg-red-50 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity"
                                                        >
                                                            <Trash2 size={16} />
                                                        </button>
                                                    )}
                                                    {outbound && (
                                                        <div className="shrink-0 flex items-end pb-1 pr-0.5">
                                                            <OutboundDeliveryTicks status={message.status} errorText={message.errorText} />
                                                        </div>
                                                    )}
                                                    <div
                                                        className={`min-w-0 max-w-full break-words rounded-xl px-3 py-2 text-sm transition-all duration-200 ease-out ${
                                                            outbound
                                                                ? 'bg-teal-500 text-white'
                                                                : 'bg-white text-slate-800 border border-slate-200'
                                                        }`}
                                                    >
                                                        {message.templateName && (
                                                            <div className="flex items-center gap-1.5 mb-1 flex-wrap">
                                                                <span
                                                                    className={`inline-flex items-center gap-1 text-[9px] font-semibold uppercase tracking-wide px-1.5 py-0.5 rounded-full shrink-0 ${
                                                                        outbound
                                                                            ? 'bg-white/20 text-white'
                                                                            : 'bg-teal-50 text-teal-700 border border-teal-100'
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
                                                        <ChatMessageBody
                                                            message={message}
                                                            outbound={outbound}
                                                            templates={templates}
                                                        />
                                                        <p
                                                            className={`text-[10px] mt-1 ${outbound ? 'text-teal-100/90 text-right' : 'text-slate-400'}`}
                                                        >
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
                                <form
                                    onSubmit={handleSendChatMessage}
                                    className="px-3 sm:px-4 pt-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:py-3 border-t border-slate-100 bg-white shrink-0"
                                >
                                    <div className="flex items-center gap-0.5 sm:gap-1 mb-1.5">
                                        <button
                                            type="button"
                                            onClick={() => applyChatDraftFormatting('*')}
                                            title="Bold"
                                            className="h-9 w-9 sm:h-auto sm:w-auto p-1.5 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors flex items-center justify-center"
                                        >
                                            <Bold size={14} />
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => applyChatDraftFormatting('_')}
                                            title="Italic"
                                            className="h-9 w-9 sm:h-auto sm:w-auto p-1.5 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors flex items-center justify-center"
                                        >
                                            <Italic size={14} />
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => applyChatDraftFormatting('~')}
                                            title="Strikethrough"
                                            className="h-9 w-9 sm:h-auto sm:w-auto p-1.5 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors flex items-center justify-center"
                                        >
                                            <Strikethrough size={14} />
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => applyChatDraftFormatting('```')}
                                            title="Monospace"
                                            className="h-9 w-9 sm:h-auto sm:w-auto p-1.5 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors flex items-center justify-center"
                                        >
                                            <Code size={14} />
                                        </button>
                                        <span className="hidden sm:inline text-[10px] text-slate-300 ml-1">Enter to send · Shift+Enter for a new line</span>
                                    </div>
                                    {chatAttachment && (
                                        <div className="mb-2 flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2">
                                            {chatAttachment.kind === 'image' && chatAttachment.previewUrl ? (
                                                // eslint-disable-next-line @next/next/no-img-element
                                                <img
                                                    src={chatAttachment.previewUrl}
                                                    alt="Attachment preview"
                                                    className="h-12 w-12 rounded object-cover bg-white shrink-0"
                                                />
                                            ) : (
                                                <div className="flex h-12 w-12 items-center justify-center rounded bg-white border border-slate-200 shrink-0">
                                                    <FileText size={18} className="text-slate-500" />
                                                </div>
                                            )}
                                            <div className="min-w-0 flex-1">
                                                <p className="truncate text-xs font-medium text-slate-700">
                                                    {chatAttachment.file.name}
                                                </p>
                                                <p className="text-[10px] text-slate-400">
                                                    {chatAttachment.kind === 'image' ? 'Image' : 'PDF'} ·{' '}
                                                    {(chatAttachment.file.size / 1024).toFixed(0)} KB
                                                </p>
                                            </div>
                                            <button
                                                type="button"
                                                onClick={clearChatAttachment}
                                                disabled={chatSending}
                                                className="h-9 w-9 p-1.5 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 disabled:opacity-50 flex items-center justify-center shrink-0"
                                                aria-label="Remove attachment"
                                            >
                                                <X size={14} />
                                            </button>
                                        </div>
                                    )}
                                    <div className="flex gap-2 items-end">
                                        <input
                                            ref={chatAttachInputRef}
                                            type="file"
                                            accept="image/jpeg,image/png,image/webp,application/pdf,.jpg,.jpeg,.png,.webp,.pdf"
                                            className="hidden"
                                            onChange={handleChatAttachmentPick}
                                        />
                                        <button
                                            type="button"
                                            onClick={() => chatAttachInputRef.current?.click()}
                                            disabled={chatSending}
                                            title="Attach image or PDF"
                                            className="h-11 w-11 sm:h-auto sm:w-auto p-2.5 sm:p-2 rounded-lg border border-slate-200 text-slate-500 hover:text-slate-700 hover:bg-slate-50 disabled:opacity-50 shrink-0 flex items-center justify-center"
                                        >
                                            <Paperclip size={18} className="sm:w-4 sm:h-4" />
                                        </button>
                                        <textarea
                                            ref={chatDraftRef}
                                            value={chatDraft}
                                            onChange={(e) => setChatDraft(e.target.value)}
                                            onKeyDown={handleChatDraftKeyDown}
                                            placeholder={
                                                chatAttachment
                                                    ? 'Add an optional caption...'
                                                    : 'Type a message...'
                                            }
                                            rows={2}
                                            maxLength={1024}
                                            className="flex-1 min-w-0 px-3 py-2.5 sm:py-2 rounded-lg border border-slate-200 text-base sm:text-sm focus:outline-none focus:border-teal-400 resize-none sm:resize-y min-h-[44px] sm:min-h-[56px] max-h-32 sm:max-h-40"
                                        />
                                        <button
                                            type="submit"
                                            disabled={chatSending || (!chatDraft.trim() && !chatAttachment)}
                                            className="h-11 min-w-[44px] sm:h-auto sm:min-w-0 px-3.5 sm:px-4 py-2 rounded-lg bg-teal-600 text-white text-sm font-semibold hover:bg-teal-700 disabled:opacity-50 transition-all duration-150 shrink-0 flex items-center justify-center gap-1.5"
                                            aria-label="Send message"
                                        >
                                            {chatSending ? (
                                                <Loader2 size={18} className="animate-spin" />
                                            ) : (
                                                <>
                                                    <Send size={16} className="sm:hidden" />
                                                    <span className="hidden sm:inline">Send</span>
                                                </>
                                            )}
                                        </button>
                                    </div>
                                    {chatSendError && <p className="text-xs text-red-600 mt-2 break-words">{chatSendError}</p>}
                                </form>
                            </>
                        ) : (
                            <div className="flex-1 flex items-center justify-center text-sm text-slate-400 px-4 text-center">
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
                    <>
                    <div className="px-5 py-2.5 border-b border-slate-100 text-xs text-slate-500">
                        Showing {visibleTemplates.length} of {sortedTemplates.length} templates
                    </div>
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
                                {visibleTemplates.map((template) => (
                                    <tr key={template.id} className="hover:bg-slate-50/60">
                                        <td className="px-5 py-3 font-medium text-slate-800">{template.name}</td>
                                        <td className="px-4 py-3">
                                            <StatusBadge status={template.status} />
                                        </td>
                                        <td className="px-4 py-3 text-slate-600">{template.category}</td>
                                        <td className="px-4 py-3 text-slate-600">{template.language}</td>
                                        <td className="px-4 py-3 text-xs text-slate-400 font-mono">{template.id}</td>
                                        <td className="px-5 py-3">
                                            <div className="flex flex-wrap items-center justify-end gap-1.5">
                                                <a
                                                    href={`/admin/whatsapp/send?template=${encodeURIComponent(template.name)}`}
                                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-green-800 bg-green-50 border border-green-100 rounded-lg hover:bg-green-100/80 transition-colors"
                                                >
                                                    <Send size={13} />
                                                    Send
                                                </a>
                                                <button
                                                    type="button"
                                                    onClick={() => void openTemplateView(template)}
                                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors"
                                                >
                                                    <Eye size={13} />
                                                    View
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => void openTemplateEdit(template)}
                                                    disabled={Boolean(editSaving)}
                                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-teal-800 bg-teal-50 border border-teal-100 rounded-lg hover:bg-teal-100/80 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                                                >
                                                    <Pencil size={13} />
                                                    Edit
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => setPendingDeleteTemplate(template)}
                                                    disabled={Boolean(deletingTemplateId)}
                                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-red-700 bg-red-50 border border-red-100 rounded-lg hover:bg-red-100/80 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                                                >
                                                    <Trash2 size={13} />
                                                    Delete
                                                </button>
                                            </div>
                                        </td>
                                    </tr>
                                ))}
                                {hasMoreTemplates && (
                                    <tr ref={templatesLoadMoreRef}>
                                        <td colSpan={6} className="px-5 py-4 text-center text-xs text-slate-400">
                                            <span className="inline-flex items-center gap-1.5">
                                                <Loader2 size={12} className="animate-spin" />
                                                Loading more…
                                            </span>
                                        </td>
                                    </tr>
                                )}
                            </tbody>
                        </table>
                    </div>
                    </>
                )}
            </div>
            )}
        </div>
    );
}
