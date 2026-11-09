/**
 * Webhook registration and the shape of what Redcliffe pushes back.
 *
 * Registration is ours to do — their API whitelists a URL per trigger type against our client
 * id, and their own note recommends a separate URL per trigger. We use one endpoint for all of
 * them and switch on `webhook_type`, because every trigger lands on the same BloodReport and
 * splitting them would mean nine routes doing the same lookup.
 *
 * Staging carries a mock trigger so each type can be exercised against a real booking without
 * waiting for a phlebotomist. It does nothing in production.
 */

import { redcliffeRequest } from '@/lib/redcliffe/client';

/** The triggers worth receiving for a home collection. The imaging and PPMC ones are for
 *  business lines we do not use. */
export const HOME_COLLECTION_HOOKS = [
    'booking_created',
    'rescheduled',
    'cancelled',
    'phleboassigned',
    'phlebo_started_journey',
    'phlebo_end_journey',
    'pickup',
    'pickup_hold',
    'tubescan',
    'resample',
    'samplesync',
    'partialreport',
    'consolidatereport',
    'reportvalues',
] as const;

export type RedcliffeHookType = (typeof HOME_COLLECTION_HOOKS)[number];

/**
 * Points a URL at a set of triggers.
 *
 * `authKey`/`authValue` become a header Redcliffe sends with every push. It is the only thing
 * standing between our endpoint and anyone who knows the URL, so it should always be set.
 */
export async function setWebhook(input: {
    url: string;
    hookTypes: readonly string[];
    authKey?: string;
    authValue?: string;
}): Promise<unknown> {
    return redcliffeRequest({
        path: '/api/v1/webhook/create-update-webhook/',
        method: 'POST',
        body: {
            url_link: input.url,
            hook_type_list: input.hookTypes,
            ...(input.authKey ? { auth_key: input.authKey, auth_value: input.authValue ?? '' } : {}),
        },
        sideEffect: true,
        action: 'Redcliffe webhook registration',
    });
}

export interface RegisteredWebhook {
    id: number;
    hookType: string;
    url: string;
    isActive: boolean;
    hasAuth: boolean;
}

export async function listWebhooks(): Promise<RegisteredWebhook[]> {
    const body = await redcliffeRequest<{ results?: Record<string, unknown>[] }>({
        path: '/api/v1/webhook/list-added-webhooks/',
    });
    const rows = Array.isArray(body?.results) ? body.results : [];
    return rows.map((row) => {
        const hookData = (row.hook_type_data ?? {}) as Record<string, unknown>;
        return {
            id: typeof row.id === 'number' ? row.id : 0,
            hookType: typeof hookData.name === 'string' ? hookData.name : '',
            url: typeof row.url_link === 'string' ? row.url_link : '',
            isActive: row.is_active !== false,
            hasAuth: Boolean(row.webhook_auth_key),
        };
    });
}

/** Staging only: makes Redcliffe fire a trigger for a booking so the endpoint can be tested. */
export async function triggerMockWebhook(
    bookingId: number | string,
    webhookType: string,
): Promise<unknown> {
    return redcliffeRequest({
        path: '/api/v1/webhook/mock-b2b-webhook/',
        method: 'POST',
        body: { booking_id: String(bookingId), webhook_type: webhookType },
        sideEffect: true,
        action: 'Redcliffe mock webhook',
    });
}

/**
 * What arrives on our endpoint.
 *
 * The envelope is consistent — `webhook_type` beside a `data` object — but what sits inside
 * `data` varies by trigger, and in their own examples `data` contains a further `data`. So the
 * booking id is read from either level rather than assuming one shape.
 */
export interface RedcliffeWebhookEnvelope {
    webhook_type?: string;
    data?: {
        booking_id?: number | string;
        type?: string;
        client_refid?: string | null;
        data?: Record<string, unknown>;
        [k: string]: unknown;
    };
    [k: string]: unknown;
}

export function webhookBookingId(payload: RedcliffeWebhookEnvelope): number | null {
    const candidates = [
        payload?.data?.booking_id,
        (payload?.data?.data as Record<string, unknown> | undefined)?.booking_id,
        (payload as Record<string, unknown>).booking_id,
    ];
    for (const c of candidates) {
        if (typeof c === 'number' && Number.isFinite(c)) return c;
        if (typeof c === 'string' && /^\d+$/.test(c.trim())) return parseInt(c, 10);
    }
    return null;
}

export function webhookReference(payload: RedcliffeWebhookEnvelope): string | null {
    const ref = payload?.data?.client_refid;
    return typeof ref === 'string' && ref.trim() ? ref.trim() : null;
}

/**
 * Where a trigger puts the BloodReport in our own vocabulary.
 *
 * Not every trigger moves it: a phlebotomist starting their journey is worth recording but
 * does not change what the customer is waiting for, so those map to null and only update the
 * stored detail.
 */
export function statusForHook(hookType: string): string | null {
    switch (hookType) {
        case 'booking_created':
        case 'rescheduled':
        case 'phleboassigned':
        case 'phlebo_started_journey':
        case 'phlebo_end_journey':
            return 'scheduled';
        case 'pickup':
        case 'tubescan':
            return 'sample_collected';
        case 'samplesync':
        case 'resample':
            return 'processing';
        case 'consolidatereport':
        case 'reportvalues':
        case 'partialreport':
            return 'completed';
        case 'cancelled':
            return 'cancelled';
        default:
            return null;
    }
}
