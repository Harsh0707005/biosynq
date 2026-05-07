type MetaTemplateStatus =
    | 'APPROVED'
    | 'PENDING'
    | 'REJECTED'
    | 'IN_APPEAL'
    | 'PAUSED'
    | 'DISABLED'
    | 'PENDING_DELETION'
    | string;

export interface WhatsAppTemplateSummary {
    id: string;
    name: string;
    language: string;
    category: string;
    status: MetaTemplateStatus;
    previousCategory?: string;
    components?: unknown[];
}

export interface CreateWhatsAppTemplateInput {
    name: string;
    category: 'MARKETING' | 'UTILITY' | 'AUTHENTICATION';
    language: string;
    allowCategoryChange?: boolean;
    components: Array<
        | { type: 'HEADER'; format: 'TEXT'; text: string }
        | { type: 'HEADER'; format: 'IMAGE' | 'VIDEO' | 'DOCUMENT' }
        | { type: 'BODY'; text: string }
        | { type: 'FOOTER'; text: string }
        | {
              type: 'BUTTONS';
              buttons: Array<
                  | { type: 'QUICK_REPLY'; text: string }
                  | { type: 'URL'; text: string; url: string; example?: string[] }
                  | { type: 'PHONE_NUMBER'; text: string; phone_number: string }
              >;
          }
    >;
}

const DEFAULT_GRAPH_VERSION = process.env.WHATSAPP_GRAPH_VERSION || 'v17.0';

const getWabaId = (): string | undefined => process.env.WHATSAPP_BUSINESS_ACCOUNT_ID;

const hasCredentials = (): boolean => Boolean(process.env.WHATSAPP_ACCESS_TOKEN && getWabaId());

const shouldSimulate = (): boolean => {
    if (process.env.WHATSAPP_SIMULATE === 'true') return true;
    return !hasCredentials();
};

const buildTemplatesUrl = (): string => {
    const wabaId = getWabaId();
    if (!wabaId) {
        throw new Error('Missing WHATSAPP_BUSINESS_ACCOUNT_ID');
    }
    return `https://graph.facebook.com/${DEFAULT_GRAPH_VERSION}/${wabaId}/message_templates`;
};

interface MetaTemplateRaw {
    id?: string;
    name?: string;
    language?: string;
    category?: string;
    status?: string;
    previous_category?: string;
    components?: unknown[];
}

function normalizeTemplate(item: MetaTemplateRaw): WhatsAppTemplateSummary {
    return {
        id: String(item.id ?? ''),
        name: String(item.name ?? ''),
        language: String(item.language ?? 'en_US'),
        category: String(item.category ?? 'UNKNOWN'),
        status: String(item.status ?? 'UNKNOWN'),
        previousCategory: item.previous_category ? String(item.previous_category) : undefined,
        components: Array.isArray(item.components) ? item.components : undefined,
    };
}

export async function listWhatsAppTemplates(): Promise<{
    success: boolean;
    templates?: WhatsAppTemplateSummary[];
    error?: unknown;
}> {
    if (shouldSimulate()) {
        return {
            success: true,
            templates: [
                {
                    id: 'mock-template-1',
                    name: 'tracker_reminder',
                    language: 'en_US',
                    category: 'UTILITY',
                    status: 'APPROVED',
                },
            ],
        };
    }

    try {
        const response = await fetch(buildTemplatesUrl(), {
            method: 'GET',
            headers: {
                Authorization: `Bearer ${process.env.WHATSAPP_ACCESS_TOKEN}`,
                'Content-Type': 'application/json',
            },
            cache: 'no-store',
        });

        const data = await response.json();
        if (!response.ok) {
            return { success: false, error: data };
        }

        const templates = Array.isArray(data?.data) ? data.data.map(normalizeTemplate) : [];
        return { success: true, templates };
    } catch (error) {
        return { success: false, error };
    }
}

export async function createWhatsAppTemplate(input: CreateWhatsAppTemplateInput): Promise<{
    success: boolean;
    template?: WhatsAppTemplateSummary;
    error?: unknown;
}> {
    if (shouldSimulate()) {
        return {
            success: true,
            template: {
                id: `mock-${Date.now()}`,
                name: input.name,
                language: input.language,
                category: input.category,
                status: 'PENDING',
                components: input.components,
            },
        };
    }

    const payload = {
        name: input.name,
        category: input.category,
        language: input.language,
        allow_category_change: Boolean(input.allowCategoryChange),
        components: input.components,
    };

    try {
        const response = await fetch(buildTemplatesUrl(), {
            method: 'POST',
            headers: {
                Authorization: `Bearer ${process.env.WHATSAPP_ACCESS_TOKEN}`,
                'Content-Type': 'application/json',
            },
            body: JSON.stringify(payload),
        });

        const data = await response.json();
        if (!response.ok) {
            return { success: false, error: data };
        }

        const template = normalizeTemplate({
            id: data?.id,
            name: input.name,
            language: input.language,
            category: input.category,
            status: data?.status ?? 'PENDING',
            components: payload.components,
        });

        return { success: true, template };
    } catch (error) {
        return { success: false, error };
    }
}
