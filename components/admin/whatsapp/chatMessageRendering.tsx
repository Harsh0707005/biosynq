'use client';

import { useState } from 'react';
import { AlertCircle, Check, CheckCheck, FileText, MapPin, UserRound } from 'lucide-react';

/**
 * Shared WhatsApp chat message rendering (bubbles, media, template bodies, delivery ticks).
 * Used by the admin WhatsApp chat page and the per-user chat box on the IPD page.
 */

export type TemplateStatus = string;

export interface TemplateButton {
    type: 'QUICK_REPLY' | 'URL' | 'PHONE_NUMBER';
    text: string;
    url?: string;
    phone_number?: string;
    example?: string[];
}

export interface TemplateComponent {
    type: 'HEADER' | 'BODY' | 'FOOTER' | 'BUTTONS';
    format?: 'TEXT' | 'IMAGE' | 'VIDEO' | 'DOCUMENT';
    text?: string;
    buttons?: TemplateButton[];
    example?: {
        header_text?: string[];
        body_text?: string[][];
    };
}

export interface WhatsAppTemplate {
    id: string;
    name: string;
    language: string;
    category: string;
    status: TemplateStatus;
    components?: TemplateComponent[];
    previousCategory?: string;
}

export interface ChatMessage {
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

/**
 * Pulls the body text out of a stored interactive payload (reply buttons, list, product list,
 * cta_url). Covers messages logged before the sender started persisting `contentText` for
 * interactive sends — without this they'd read as a bare "Interactive message" label forever.
 */
export function readInteractiveBodyText(rawPayload: unknown): string | null {
    const body = (rawPayload as { interactive?: { body?: { text?: unknown } } } | null | undefined)?.interactive?.body
        ?.text;
    return typeof body === 'string' && body.trim() ? body.trim() : null;
}

/** Option labels on an outbound reply-button or list message, for the admin bubble. */
export function readInteractiveChoiceOptions(rawPayload: unknown): string[] {
    const interactive = (rawPayload as { interactive?: { type?: string; action?: Record<string, unknown> } } | null)
        ?.interactive;
    if (!interactive?.action) return [];

    if (interactive.type === 'button') {
        const buttons = interactive.action.buttons;
        if (!Array.isArray(buttons)) return [];
        return buttons
            .map((button) => {
                const title = (button as { reply?: { title?: unknown } })?.reply?.title;
                return typeof title === 'string' ? title.trim() : '';
            })
            .filter(Boolean);
    }

    if (interactive.type === 'list') {
        const sections = interactive.action.sections;
        if (!Array.isArray(sections)) return [];
        return sections.flatMap((section) => {
            const rows = (section as { rows?: unknown }).rows;
            if (!Array.isArray(rows)) return [];
            return rows
                .map((row) => {
                    const title = (row as { title?: unknown }).title;
                    return typeof title === 'string' ? title.trim() : '';
                })
                .filter(Boolean);
        });
    }

    return [];
}

export interface InboundMediaMeta {
    mediaId: string | null;
    mediaMimeType: string | null;
    mediaCaption: string | null;
    mediaFilename: string | null;
    isVoiceNote: boolean;
    location: { latitude: number; longitude: number; name?: string; address?: string } | null;
    contacts: Array<{ name?: string; phones?: string[] }>;
}

export function readInboundMediaMeta(rawPayload: unknown): InboundMediaMeta {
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

export type ChatMediaKind = 'image' | 'video' | 'audio' | 'sticker' | 'document';

export interface ChatMedia {
    kind: ChatMediaKind;
    src: string;
    mimeType: string | null;
    filename: string | null;
    isVoiceNote: boolean;
}

export function detectMediaKind(message: ChatMessage, meta: InboundMediaMeta): ChatMediaKind | null {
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
export function getChatMedia(message: ChatMessage): ChatMedia | null {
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

export const MEDIA_KIND_LABEL: Record<ChatMediaKind, string> = {
    image: 'Photo',
    video: 'Video',
    audio: 'Audio',
    sticker: 'Sticker',
    document: 'Document',
};

/** True when the text is only a generic media placeholder the rendered player already conveys. */
export function isRedundantMediaLabel(text: string, media: ChatMedia): boolean {
    const normalized = text.trim();
    if (/^\[(image|video|audio|sticker|document)[:\]]/i.test(normalized)) return true;
    if (normalized === 'Media message' || normalized === 'Voice message') return true;
    if (normalized === MEDIA_KIND_LABEL[media.kind]) return true;
    return media.filename ? normalized === media.filename : false;
}

export function getChatMessagePreview(message: {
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
export function renderTemplateBodyContent(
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
export function renderWhatsAppFormattedText(text: string): React.ReactNode[] {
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

export function MediaUnavailable({ outbound, label }: { outbound: boolean; label: string }) {
    return (
        <span className={`text-[11px] ${outbound ? 'text-teal-100' : 'text-slate-500'}`}>{label}</span>
    );
}

/** Renders the media attachment (if any) plus the text/caption of a chat bubble. */
export function ChatMessageBody({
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
    const choiceOptions = readInteractiveChoiceOptions(message.rawPayload);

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
            {choiceOptions.length > 0 && (
                <div className="mt-2 space-y-1">
                    {choiceOptions.map((option, index) => (
                        <div
                            key={`${option}-${index}`}
                            className={`rounded-lg border px-2 py-1 text-center text-xs ${
                                outbound
                                    ? 'border-white/40 bg-white/10 text-white'
                                    : 'border-slate-200 bg-slate-50 text-slate-700'
                            }`}
                        >
                            {option}
                        </div>
                    ))}
                </div>
            )}
        </>
    );
}

export function formatDeliveryFailureTitle(errorText?: string | null): string {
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
export function OutboundDeliveryTicks({ status, errorText }: { status: string; errorText?: string | null }) {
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
