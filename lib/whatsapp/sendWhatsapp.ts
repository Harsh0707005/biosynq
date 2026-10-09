import { logAppError } from '@/lib/logging/appErrorLog';
import { isMessageTypeAllowed, type MessageType } from '@/lib/messaging/messagePreferences';
import { logOutboundWhatsAppMessage } from '@/lib/whatsapp/messages';
import { isAutomationPausedForPhone } from '@/lib/whatsapp/adminPresence';
import { formatForWhatsApp } from '@/lib/whatsapp/formatMessage';
import { isDevAllowedPhone, logDevSafeModeBlock } from '@/lib/env/devSafeMode';

type WhatsAppPayload =
    | {
          messaging_product: 'whatsapp';
          recipient_type: 'individual';
          to: string;
          type: 'template';
          template: {
              name: string;
              language: { code: string };
              components?: Array<{
                  type: 'body' | 'header' | 'button';
                  sub_type?: 'url' | 'quick_reply';
                  index?: string;
                  parameters: Array<
                      | { type: 'text'; text: string; parameter_name?: string }
                      | { type: 'payload'; payload: string }
                      | { type: 'image'; image: { link: string } }
                      | { type: 'video'; video: { link: string } }
                      | { type: 'document'; document: { link: string; filename?: string } }
                  >;
              }>;
          };
      }
    | {
          messaging_product: 'whatsapp';
          recipient_type: 'individual';
          to: string;
          type: 'text';
          text: {
              body: string;
              preview_url?: boolean;
          };
      }
    | {
          messaging_product: 'whatsapp';
          recipient_type: 'individual';
          to: string;
          type: 'image';
          image: {
              link: string;
              caption?: string;
          };
      }
    | {
          messaging_product: 'whatsapp';
          recipient_type: 'individual';
          to: string;
          type: 'document';
          document: {
              link: string;
              caption?: string;
              filename?: string;
          };
      }
    | {
          messaging_product: 'whatsapp';
          recipient_type: 'individual';
          to: string;
          type: 'interactive';
          interactive: {
              type: 'button';
              body: { text: string };
              footer?: { text: string };
              action: {
                  buttons: Array<{
                      type: 'reply';
                      reply: {
                          id: string;
                          title: string;
                      };
                  }>;
              };
          };
      }
    | {
          messaging_product: 'whatsapp';
          recipient_type: 'individual';
          to: string;
          type: 'interactive';
          interactive: {
              type: 'list';
              header?: { type: 'text'; text: string };
              body: { text: string };
              footer?: { text: string };
              action: {
                  button: string;
                  sections: Array<{
                      title?: string;
                      rows: Array<{
                          id: string;
                          title: string;
                          description?: string;
                      }>;
                  }>;
              };
          };
      }
    | {
          messaging_product: 'whatsapp';
          recipient_type: 'individual';
          to: string;
          type: 'interactive';
          interactive: {
              type: 'product_list';
              header?: { type: 'text'; text: string };
              body: { text: string };
              footer?: { text: string };
              action: {
                  catalog_id: string;
                  sections: Array<{
                      title: string;
                      product_items: Array<{
                          product_retailer_id: string;
                      }>;
                  }>;
              };
          };
      }
    | {
          messaging_product: 'whatsapp';
          recipient_type: 'individual';
          to: string;
          type: 'interactive';
          interactive: {
              type: 'cta_url';
              header?: { type: 'image'; image: { link: string } };
              body: { text: string };
              footer?: { text: string };
              action: {
                  name: 'cta_url';
                  parameters: { display_text: string; url: string };
              };
          };
      };

export type WhatsAppSendOptions = {
    /** Manual/admin sends must set this so they still go while the chat is open. */
    bypassAutomationPause?: boolean;
    /** Tag outbound origin. Defaults to AUTOMATION; admin chat sends use ADMIN_CHAT. */
    source?: 'ADMIN_CHAT' | 'AUTOMATION';
    /** Gate this send behind the recipient's per-type preference. */
    messageType?: MessageType;
};

type WhatsAppSendResult = {
    success: boolean;
    messageId?: string;
    error?: unknown;
    skippedDueToAutomationPause?: boolean;
    skippedDueToPreference?: boolean;
};

const DEFAULT_LANGUAGE_CODE = 'en_US';
const DEFAULT_GRAPH_VERSION = process.env.WHATSAPP_GRAPH_VERSION || 'v17.0';

const normalizePhoneNumber = (phoneNumber: string): string => {
    return phoneNumber.replace(/\D/g, '');
};

const hasApiKeys = (): boolean => {
    return Boolean(process.env.WHATSAPP_ACCESS_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID);
};

const shouldSimulate = (to?: string): boolean => {
    if (process.env.WHATSAPP_SIMULATE === 'true') return true;
    // Dev runs on a copy of prod data: only the team's numbers are really messaged.
    if (to !== undefined && !isDevAllowedPhone(to)) {
        logDevSafeModeBlock('whatsapp_send', { to });
        return true;
    }
    return !hasApiKeys();
};

const buildApiUrl = (): string => {
    return `https://graph.facebook.com/${DEFAULT_GRAPH_VERSION}/${process.env.WHATSAPP_PHONE_NUMBER_ID}/messages`;
};

/** Meta's "(#132001) Template name does not exist in the translation" — the template exists but isn't approved for this language code. */
const TEMPLATE_NOT_FOUND_FOR_LANGUAGE_CODE = 132001;

/** Templates in this account are approved under either 'en_US' or plain 'en' depending on when they were created — try the other one before giving up. */
const TEMPLATE_LANGUAGE_FALLBACKS: Record<string, string> = {
    en_US: 'en',
    en: 'en_US',
};

const sendWhatsAppPayload = async (
    payload: WhatsAppPayload,
    isLanguageFallbackRetry = false,
    sendOptions?: WhatsAppSendOptions,
): Promise<WhatsAppSendResult> => {
    if (sendOptions?.messageType) {
        const allowed = await isMessageTypeAllowed(payload.to, 'whatsapp', sendOptions.messageType);
        if (!allowed) {
            console.log('[WhatsApp] Skipped send — recipient preferences block this message type', {
                to: payload.to,
                messageType: sendOptions.messageType,
                type: payload.type,
            });
            return { success: false, skippedDueToPreference: true };
        }
    }

    if (!sendOptions?.bypassAutomationPause) {
        const paused = await isAutomationPausedForPhone(payload.to);
        if (paused) {
            console.log('[WhatsApp] Skipped automated send — admin has this chat open', {
                to: payload.to,
                type: payload.type,
            });
            return { success: false, skippedDueToAutomationPause: true };
        }
    }

    const outboundMeta =
        payload.type === 'text'
            ? {
                  messageType: 'text',
                  contentText: payload.text.body,
              }
            : payload.type === 'template'
              ? {
                    messageType: 'template',
                    contentText: undefined,
                    templateName: payload.template.name,
                    templateLanguage: payload.template.language.code,
                }
              : payload.type === 'image'
                ? {
                      messageType: 'image',
                      mediaUrl: payload.image.link,
                      contentText: payload.image.caption,
                  }
                : payload.type === 'document'
                  ? {
                        messageType: 'document',
                        mediaUrl: payload.document.link,
                        contentText: payload.document.caption || payload.document.filename,
                    }
                  : payload.type === 'interactive'
                    ? {
                          messageType: 'interactive',
                          // Every interactive variant carries a body — store it so the admin inbox
                          // shows the real text instead of a generic "Interactive message" label.
                          contentText: payload.interactive.body.text,
                          mediaUrl:
                              payload.interactive.type === 'cta_url' && payload.interactive.header?.type === 'image'
                                  ? payload.interactive.header.image.link
                                  : undefined,
                      }
                    : {
                          messageType: 'unknown',
                          contentText: undefined,
                      };

    if (shouldSimulate(payload.to)) {
        console.log('[WhatsApp Simulation] Sending payload:', JSON.stringify(payload, null, 2));
        await logOutboundWhatsAppMessage({
            to: payload.to,
            payload,
            messageId: `mock_msg_${Date.now()}`,
            status: 'SENT',
            source: sendOptions?.source || 'AUTOMATION',
            ...outboundMeta,
        });
        return {
            success: true,
            messageId: `mock_msg_${Date.now()}`,
        };
    }

    try {
        const response = await fetch(buildApiUrl(), {
            method: 'POST',
            headers: {
                Authorization: `Bearer ${process.env.WHATSAPP_ACCESS_TOKEN}`,
                'Content-Type': 'application/json',
            },
            body: JSON.stringify(payload),
        });

        const data = await response.json();
        if (!response.ok) {
            logAppError('whatsapp.send.api', new Error(`HTTP ${response.status}`), {
                status: response.status,
                metaResponse: data,
            });
            await logOutboundWhatsAppMessage({
                to: payload.to,
                payload,
                status: 'FAILED',
                errorText: JSON.stringify(data),
                source: sendOptions?.source || 'AUTOMATION',
                ...outboundMeta,
            });

            if (
                !isLanguageFallbackRetry &&
                payload.type === 'template' &&
                (data as { error?: { code?: number } })?.error?.code === TEMPLATE_NOT_FOUND_FOR_LANGUAGE_CODE
            ) {
                const fallbackLang = TEMPLATE_LANGUAGE_FALLBACKS[payload.template.language.code];
                if (fallbackLang) {
                    console.warn(
                        `[WhatsApp] Template "${payload.template.name}" not approved for language "${payload.template.language.code}" — retrying with "${fallbackLang}"`,
                    );
                    return sendWhatsAppPayload(
                        { ...payload, template: { ...payload.template, language: { code: fallbackLang } } },
                        true,
                        sendOptions,
                    );
                }
            }

            return {
                success: false,
                error: data,
            };
        }

        const messageId = data?.messages?.[0]?.id;
        await logOutboundWhatsAppMessage({
            to: payload.to,
            payload,
            messageId,
            status: 'SENT',
            source: sendOptions?.source || 'AUTOMATION',
            ...outboundMeta,
        });

        return {
            success: true,
            messageId,
        };
    } catch (error) {
        logAppError('whatsapp.send.fetch', error);
        await logOutboundWhatsAppMessage({
            to: payload.to,
            payload,
            status: 'FAILED',
            errorText: error instanceof Error ? error.message : 'Unknown send error',
            source: sendOptions?.source || 'AUTOMATION',
            ...outboundMeta,
        });
        return {
            success: false,
            error,
        };
    }
};

export const sendWhatsAppMessage = async (
    to: string,
    templateName: string,
    variables: string[] = [],
    sendOptions?: WhatsAppSendOptions,
): Promise<WhatsAppSendResult> => {
    const formattedPhone = normalizePhoneNumber(to);
    const templateComponents =
        variables.length > 0
            ? [
                  {
                      type: 'body' as const,
                      parameters: variables.map((value) => ({
                          type: 'text' as const,
                          text: value,
                      })),
                  },
              ]
            : undefined;

    const payload: WhatsAppPayload = {
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to: formattedPhone,
        type: 'template',
        template: {
            name: templateName,
            language: { code: DEFAULT_LANGUAGE_CODE },
            components: templateComponents,
        },
    };

    return sendWhatsAppPayload(payload, false, sendOptions);
};

export const sendWhatsAppTemplateMessage = async (
    to: string,
    options: {
        templateName: string;
        languageCode?: string;
        components?: Array<{
            type: 'body' | 'header' | 'button';
            sub_type?: 'url' | 'quick_reply';
            index?: string;
            parameters: Array<
                | { type: 'text'; text: string; parameter_name?: string }
                | { type: 'payload'; payload: string }
                | { type: 'image'; image: { link: string } }
                | { type: 'video'; video: { link: string } }
                | { type: 'document'; document: { link: string; filename?: string } }
            >;
        }>;
        bypassAutomationPause?: boolean;
        messageType?: MessageType;
    }
): Promise<WhatsAppSendResult> => {
    const lang = options.languageCode || DEFAULT_LANGUAGE_CODE;
    const hasComponents = Boolean(options.components && options.components.length > 0);

    const payload: WhatsAppPayload = {
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to: normalizePhoneNumber(to),
        type: 'template',
        template: {
            name: options.templateName,
            language: { code: lang },
            ...(hasComponents ? { components: options.components } : {}),
        },
    };

    return sendWhatsAppPayload(payload, false, {
        bypassAutomationPause: options.bypassAutomationPause,
        messageType: options.messageType,
    });
};

export const sendWhatsAppTextMessage = async (
    to: string,
    message: string,
    previewUrl = false,
    sendOptions?: WhatsAppSendOptions,
): Promise<WhatsAppSendResult> => {
    const payload: WhatsAppPayload = {
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to: normalizePhoneNumber(to),
        type: 'text',
        text: {
            // LLM replies arrive as Markdown, which WhatsApp renders literally. Convert once
            // here so every caller benefits rather than each remembering to.
            body: formatForWhatsApp(message),
            preview_url: previewUrl,
        },
    };

    return sendWhatsAppPayload(payload, false, sendOptions);
};

export const sendWhatsAppImageMessage = async (
    to: string,
    imageUrl: string,
    caption?: string,
    sendOptions?: WhatsAppSendOptions,
): Promise<WhatsAppSendResult> => {
    const payload: WhatsAppPayload = {
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to: normalizePhoneNumber(to),
        type: 'image',
        image: {
            link: imageUrl,
            caption,
        },
    };

    return sendWhatsAppPayload(payload, false, sendOptions);
};

export const sendWhatsAppDocumentMessage = async (
    to: string,
    documentUrl: string,
    options?: {
        filename?: string;
        caption?: string;
    },
    sendOptions?: WhatsAppSendOptions,
): Promise<WhatsAppSendResult> => {
    const payload: WhatsAppPayload = {
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to: normalizePhoneNumber(to),
        type: 'document',
        document: {
            link: documentUrl,
            ...(options?.filename ? { filename: options.filename } : {}),
            ...(options?.caption ? { caption: options.caption } : {}),
        },
    };

    return sendWhatsAppPayload(payload, false, sendOptions);
};

export const sendWhatsAppReplyButtons = async (
    to: string,
    bodyText: string,
    buttons: Array<{ id: string; title: string }>,
    footerText?: string,
    sendOptions?: WhatsAppSendOptions,
): Promise<WhatsAppSendResult> => {
    const trimmedButtons = buttons.slice(0, 3).map((button) => ({
        type: 'reply' as const,
        reply: {
            id: button.id.slice(0, 256),
            title: button.title.slice(0, 20),
        },
    }));

    const payload: WhatsAppPayload = {
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to: normalizePhoneNumber(to),
        type: 'interactive',
        interactive: {
            type: 'button',
            body: { text: bodyText.slice(0, 1024) },
            footer: footerText ? { text: footerText.slice(0, 60) } : undefined,
            action: {
                buttons: trimmedButtons,
            },
        },
    };

    return sendWhatsAppPayload(payload, false, sendOptions);
};

export const sendWhatsAppListMessage = async (
    to: string,
    options: {
        headerText?: string;
        bodyText: string;
        footerText?: string;
        buttonText: string;
        sections: Array<{
            title?: string;
            rows: Array<{ id: string; title: string; description?: string }>;
        }>;
        bypassAutomationPause?: boolean;
        source?: WhatsAppSendOptions['source'];
    }
): Promise<WhatsAppSendResult> => {
    const payload: WhatsAppPayload = {
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to: normalizePhoneNumber(to),
        type: 'interactive',
        interactive: {
            type: 'list',
            header: options.headerText
                ? {
                      type: 'text',
                      text: options.headerText.slice(0, 60),
                  }
                : undefined,
            body: {
                text: options.bodyText.slice(0, 1024),
            },
            footer: options.footerText ? { text: options.footerText.slice(0, 60) } : undefined,
            action: {
                button: options.buttonText.slice(0, 20),
                sections: options.sections.map((section) => ({
                    title: section.title?.slice(0, 24),
                    rows: section.rows.slice(0, 10).map((row) => ({
                        id: row.id.slice(0, 200),
                        title: row.title.slice(0, 24),
                        description: row.description?.slice(0, 72),
                    })),
                })),
            },
        },
    };

    return sendWhatsAppPayload(payload, false, {
        bypassAutomationPause: options.bypassAutomationPause,
        source: options.source,
    });
};

export const sendWhatsAppCatalogMessage = async (
    to: string,
    options: {
        catalogId: string;
        bodyText: string;
        headerText?: string;
        footerText?: string;
        sections: Array<{
            title: string;
            productRetailerIds: string[];
        }>;
        bypassAutomationPause?: boolean;
    }
): Promise<WhatsAppSendResult> => {
    if (!options.catalogId.trim()) {
        return {
            success: false,
            error: 'catalogId is required for product list messages.',
        };
    }

    const payload: WhatsAppPayload = {
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to: normalizePhoneNumber(to),
        type: 'interactive',
        interactive: {
            type: 'product_list',
            header: options.headerText
                ? {
                      type: 'text',
                      text: options.headerText.slice(0, 60),
                  }
                : undefined,
            body: {
                text: options.bodyText.slice(0, 1024),
            },
            footer: options.footerText ? { text: options.footerText.slice(0, 60) } : undefined,
            action: {
                catalog_id: options.catalogId,
                sections: options.sections.map((section) => ({
                    title: section.title.slice(0, 24),
                    product_items: section.productRetailerIds.slice(0, 30).map((productRetailerId) => ({
                        product_retailer_id: productRetailerId,
                    })),
                })),
            },
        },
    };

    return sendWhatsAppPayload(payload, false, {
        bypassAutomationPause: options.bypassAutomationPause,
    });
};

export const sendWhatsAppCtaUrlMessage = async (
    to: string,
    options: {
        bodyText: string;
        ctaText: string;
        ctaUrl: string;
        imageUrl?: string;
        footerText?: string;
        bypassAutomationPause?: boolean;
    }
): Promise<WhatsAppSendResult> => {
    const payload: WhatsAppPayload = {
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to: normalizePhoneNumber(to),
        type: 'interactive',
        interactive: {
            type: 'cta_url',
            ...(options.imageUrl ? { header: { type: 'image', image: { link: options.imageUrl } } } : {}),
            body: { text: options.bodyText.slice(0, 1024) },
            ...(options.footerText ? { footer: { text: options.footerText.slice(0, 60) } } : {}),
            action: {
                name: 'cta_url',
                parameters: { display_text: options.ctaText.slice(0, 20), url: options.ctaUrl },
            },
        },
    };

    return sendWhatsAppPayload(payload, false, {
        bypassAutomationPause: options.bypassAutomationPause,
    });
};
