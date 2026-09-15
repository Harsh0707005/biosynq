import { DevSafeModeBlockedError, isDevSafeMode, logDevSafeModeBlock } from '@/lib/env/devSafeMode';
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
        | { type: 'HEADER'; format: 'IMAGE' | 'VIDEO' | 'DOCUMENT'; example?: { header_handle: string[] } }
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

export type WhatsAppTemplateComponents = CreateWhatsAppTemplateInput['components'];

export interface UpdateWhatsAppTemplateInput {
    category: 'MARKETING' | 'UTILITY' | 'AUTHENTICATION';
    components: WhatsAppTemplateComponents;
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

/** Meta Graph defaults to a short first page; follow paging.next until exhausted. */
const LIST_TEMPLATES_PAGE_LIMIT = 100;
const LIST_TEMPLATES_MAX_PAGES = 50;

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
        const headers = {
            Authorization: `Bearer ${process.env.WHATSAPP_ACCESS_TOKEN}`,
            'Content-Type': 'application/json',
        };
        const fields = 'id,name,language,category,status,previous_category,components';
        let nextUrl: string | null =
            `${buildTemplatesUrl()}?limit=${LIST_TEMPLATES_PAGE_LIMIT}&fields=${encodeURIComponent(fields)}`;
        const templates: WhatsAppTemplateSummary[] = [];
        let pages = 0;

        while (nextUrl && pages < LIST_TEMPLATES_MAX_PAGES) {
            pages += 1;
            const pageUrl: string = nextUrl;
            const response: Response = await fetch(pageUrl, {
                method: 'GET',
                headers,
                cache: 'no-store',
            });

            const data: {
                data?: MetaTemplateRaw[];
                paging?: { next?: string };
            } = await response.json();
            if (!response.ok) {
                return { success: false, error: data };
            }

            if (Array.isArray(data.data)) {
                templates.push(...data.data.map(normalizeTemplate));
            }

            const pagingNext = data.paging?.next;
            nextUrl = typeof pagingNext === 'string' && pagingNext.length > 0 ? pagingNext : null;
        }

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
    // Templates live on the real WhatsApp Business account, shared with production.
    if (isDevSafeMode()) {
        logDevSafeModeBlock('whatsapp_template_create', { name: input.name });
        return { success: false, error: new DevSafeModeBlockedError('Creating WhatsApp templates') };
    }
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

    console.log('[whatsapp/templates] Creating template, payload:', JSON.stringify(payload, null, 2));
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

export async function getWhatsAppTemplateById(hsmId: string): Promise<{
    success: boolean;
    template?: WhatsAppTemplateSummary;
    error?: unknown;
    httpStatus?: number;
}> {
    const id = String(hsmId ?? '').trim();
    if (!id) {
        return { success: false, error: new Error('Template ID is required'), httpStatus: 400 };
    }

    if (shouldSimulate()) {
        return {
            success: true,
            template: normalizeTemplate({
                id,
                name: 'tracker_reminder',
                language: 'en_US',
                category: 'UTILITY',
                status: 'APPROVED',
                components: [{ type: 'BODY', text: 'Hello {{1}}, this is a simulated template.' }],
            }),
        };
    }

    const fields = [
        'id',
        'name',
        'language',
        'status',
        'category',
        'previous_category',
        'components',
    ].join(',');

    try {
        const url = `https://graph.facebook.com/${DEFAULT_GRAPH_VERSION}/${encodeURIComponent(id)}?fields=${encodeURIComponent(fields)}`;
        const response = await fetch(url, {
            method: 'GET',
            headers: {
                Authorization: `Bearer ${process.env.WHATSAPP_ACCESS_TOKEN}`,
                'Content-Type': 'application/json',
            },
            cache: 'no-store',
        });

        const data = await response.json().catch(() => ({}));
        if (!response.ok) {
            return { success: false, error: data, httpStatus: response.status };
        }

        const template = normalizeTemplate(data as MetaTemplateRaw);
        return { success: true, template };
    } catch (error) {
        return { success: false, error };
    }
}

export async function updateWhatsAppTemplate(
    hsmId: string,
    input: UpdateWhatsAppTemplateInput
): Promise<{
    success: boolean;
    template?: WhatsAppTemplateSummary;
    error?: unknown;
    httpStatus?: number;
}> {
    if (isDevSafeMode()) {
        logDevSafeModeBlock('whatsapp_template_update', { hsmId });
        return { success: false, error: new DevSafeModeBlockedError('Editing WhatsApp templates'), httpStatus: 403 };
    }
    const id = String(hsmId ?? '').trim();
    if (!id) {
        return { success: false, error: new Error('Template ID is required'), httpStatus: 400 };
    }

    if (shouldSimulate()) {
        return {
            success: true,
            template: normalizeTemplate({
                id,
                name: 'tracker_reminder',
                language: 'en_US',
                category: input.category,
                status: 'PENDING',
                components: input.components as unknown[],
            }),
        };
    }

    const payload = {
        category: input.category,
        components: input.components,
    };

    try {
        const url = `https://graph.facebook.com/${DEFAULT_GRAPH_VERSION}/${encodeURIComponent(id)}`;
        const response = await fetch(url, {
            method: 'POST',
            headers: {
                Authorization: `Bearer ${process.env.WHATSAPP_ACCESS_TOKEN}`,
                'Content-Type': 'application/json',
            },
            body: JSON.stringify(payload),
        });

        const data = await response.json().catch(() => ({}));
        if (!response.ok) {
            return { success: false, error: data, httpStatus: response.status };
        }

        const template = normalizeTemplate({
            id: data?.id ?? id,
            name: data?.name,
            language: data?.language,
            category: data?.category ?? input.category,
            status: data?.status ?? 'PENDING',
            components: (data?.components as unknown[]) ?? (input.components as unknown[]),
        });

        return { success: true, template };
    } catch (error) {
        return { success: false, error };
    }
}

function graphDelete(url: string): Promise<Response> {
    // Every template delete path goes through here.
    if (isDevSafeMode()) {
        logDevSafeModeBlock('whatsapp_template_delete');
        return Promise.resolve(
            new Response(
                JSON.stringify({ error: { message: new DevSafeModeBlockedError('Deleting WhatsApp templates').message } }),
                { status: 403, headers: { 'Content-Type': 'application/json' } },
            ),
        );
    }
    return fetch(url, {
        method: 'DELETE',
        headers: {
            Authorization: `Bearer ${process.env.WHATSAPP_ACCESS_TOKEN}`,
        },
        cache: 'no-store',
    });
}

/**
 * Delete via WABA `message_templates` edge — Meta documents `hsm_id` together with `name`
 * when deleting a specific template variant.
 */
async function deleteTemplateViaWabaEdge(hsmId: string, name: string): Promise<{ ok: boolean; response: Response; data: unknown }> {
    const url = new URL(buildTemplatesUrl());
    url.searchParams.set('hsm_id', hsmId);
    url.searchParams.set('name', name);
    const response = await graphDelete(url.toString());
    const data = await response.json().catch(() => ({}));
    return { ok: response.ok, response, data };
}

async function deleteTemplateViaWabaEdgeHsmOnly(hsmId: string): Promise<{ ok: boolean; response: Response; data: unknown }> {
    const url = new URL(buildTemplatesUrl());
    url.searchParams.set('hsm_id', hsmId);
    const response = await graphDelete(url.toString());
    const data = await response.json().catch(() => ({}));
    return { ok: response.ok, response, data };
}

/**
 * Fallback: some accounts accept deleting the HSM object by ID.
 * @see https://developers.facebook.com/docs/graph-api/reference/whats-app-business-hsm/
 */
async function deleteTemplateViaNodeId(hsmId: string): Promise<{ ok: boolean; response: Response; data: unknown }> {
    const url = `https://graph.facebook.com/${DEFAULT_GRAPH_VERSION}/${encodeURIComponent(hsmId)}`;
    const response = await graphDelete(url);
    const data = await response.json().catch(() => ({}));
    return { ok: response.ok, response, data };
}

/** Meta requires `name` together with `hsm_id` when deleting a specific template by ID. */
export async function deleteWhatsAppTemplate(input: {
    hsmId: string;
    name?: string;
}): Promise<{ success: boolean; error?: unknown; httpStatus?: number }> {
    const id = String(input.hsmId ?? '').trim();
    if (!id) {
        return { success: false, error: new Error('Template ID is required') };
    }

    const name = String(input.name ?? '').trim();

    if (shouldSimulate()) {
        return { success: true };
    }

    if (!name) {
        return {
            success: false,
            error: {
                error: {
                    message: 'Template name is required. Meta requires both hsm_id and name to delete a specific template.',
                },
            },
            httpStatus: 400,
        };
    }

    try {
        const primary = await deleteTemplateViaWabaEdge(id, name);
        if (primary.ok) {
            return { success: true };
        }

        const byIdOnly = await deleteTemplateViaWabaEdgeHsmOnly(id);
        if (byIdOnly.ok) {
            return { success: true };
        }

        // Some setups accept deleting the HSM object by ID when the edge call fails.
        const fallback = await deleteTemplateViaNodeId(id);
        if (fallback.ok) {
            return { success: true };
        }

        const data = primary.data;
        return {
            success: false,
            error: data,
            httpStatus: primary.response.status >= 400 ? primary.response.status : undefined,
        };
    } catch (error) {
        return { success: false, error };
    }
}
