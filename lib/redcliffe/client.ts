/**
 * Redcliffe Labs partner API — configuration and transport.
 *
 * Auth is a single static key in a `key` header. There is no token exchange and nothing to
 * refresh: staging and production differ only in the host and the key, and Redcliffe confirmed
 * the response shapes are identical between them. There is no IP allowlist.
 *
 * Production is served by two independent hosts ("API" and "API v3" in their words). They
 * expect a minute or two of downtime a month on one of them and told us to fall back to the
 * other rather than fail, so a request that cannot reach the primary is retried once against
 * the secondary. Only connection-level failures and 5xx fail over; a 4xx is an answer, not an
 * outage, and retrying it would be wrong.
 *
 * Docs: "RedcliffeLabs API Documentation" (partner wiki).
 */

import { DevSafeModeBlockedError, isDevSafeMode, logDevSafeModeBlock } from '@/lib/env/devSafeMode';

/** Primary host. Staging is https://apiqa.redcliffelabs.com. */
const PRIMARY_HOST = process.env.REDCLIFFE_API_HOST?.trim() || 'https://apiqa.redcliffelabs.com';

/** The second production host, used only when the primary cannot be reached. */
const FALLBACK_HOST = process.env.REDCLIFFE_API_HOST_FALLBACK?.trim() || '';

const API_KEY = process.env.REDCLIFFE_API_KEY?.trim() || '';

/** Their slowest documented calls are report fetches; everything else answers quickly. */
const DEFAULT_TIMEOUT_MS = 20000;

export function redcliffeHosts(): string[] {
    return [PRIMARY_HOST, FALLBACK_HOST].filter(Boolean).map((h) => h.replace(/\/+$/, ''));
}

export function isRedcliffeConfigured(): boolean {
    return Boolean(API_KEY) && redcliffeHosts().length > 0;
}

export class RedcliffeConfigError extends Error {
    constructor(message: string) {
        super(message);
        this.name = 'RedcliffeConfigError';
    }
}

/**
 * A request that reached Redcliffe and came back with a refusal. `body` is their parsed
 * response, which carries the reason — and, on a duplicate booking, the id of the booking that
 * already exists.
 */
export class RedcliffeApiError extends Error {
    readonly status: number;
    readonly body: unknown;
    readonly path: string;

    constructor(path: string, status: number, body: unknown, message?: string) {
        super(message || `Redcliffe ${path} failed with ${status}`);
        this.name = 'RedcliffeApiError';
        this.status = status;
        this.body = body;
        this.path = path;
    }
}

/** Neither host answered. Distinct from an API error so callers can retry later rather than give up. */
export class RedcliffeUnreachableError extends Error {
    readonly path: string;
    constructor(path: string, cause?: unknown) {
        super(`Could not reach Redcliffe for ${path}`);
        this.name = 'RedcliffeUnreachableError';
        this.path = path;
        this.cause = cause;
    }
}

export interface RedcliffeRequest {
    /** Path beginning with a slash, e.g. `/api/external/v2/center-create-booking/`. */
    path: string;
    method?: 'GET' | 'POST';
    query?: Record<string, string | number | undefined | null>;
    body?: unknown;
    timeoutMs?: number;
    /**
     * Writes are blocked on the dev environment, which runs against a copy of the production
     * database — a booking made from there would send a real phlebotomist to a real customer.
     */
    sideEffect?: boolean;
    /** What the block log calls this, when `sideEffect` is set. */
    action?: string;
}

function buildUrl(host: string, path: string, query?: RedcliffeRequest['query']): string {
    const url = new URL(path.startsWith('/') ? path : `/${path}`, host);
    for (const [k, v] of Object.entries(query ?? {})) {
        if (v !== undefined && v !== null && String(v) !== '') url.searchParams.set(k, String(v));
    }
    return url.toString();
}

/**
 * Sends one request, trying the fallback host if the primary cannot be reached.
 *
 * Returns the parsed body on success. Anything else throws: `RedcliffeApiError` when they
 * answered with a refusal, `RedcliffeUnreachableError` when no host answered at all.
 */
export async function redcliffeRequest<T = unknown>(req: RedcliffeRequest): Promise<T> {
    if (!API_KEY) {
        throw new RedcliffeConfigError('REDCLIFFE_API_KEY is not set');
    }
    const hosts = redcliffeHosts();
    if (hosts.length === 0) {
        throw new RedcliffeConfigError('REDCLIFFE_API_HOST is not set');
    }

    if (req.sideEffect && isDevSafeMode()) {
        logDevSafeModeBlock('redcliffe.request', { path: req.path, action: req.action });
        throw new DevSafeModeBlockedError(req.action ?? `Redcliffe ${req.path}`);
    }

    const method = req.method ?? 'GET';
    const timeoutMs = req.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    let lastTransportError: unknown = null;

    for (const host of hosts) {
        const url = buildUrl(host, req.path, req.query);
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), timeoutMs);
        let res: Response;
        try {
            res = await fetch(url, {
                method,
                headers: {
                    key: API_KEY,
                    'Content-Type': 'application/json',
                    Accept: 'application/json',
                },
                ...(req.body !== undefined ? { body: JSON.stringify(req.body) } : {}),
                signal: controller.signal,
                cache: 'no-store',
            });
        } catch (err) {
            // Timeout, DNS, connection refused: this host is down, so try the next one.
            lastTransportError = err;
            continue;
        } finally {
            clearTimeout(timer);
        }

        const text = await res.text();
        let parsed: unknown = null;
        try {
            parsed = text ? JSON.parse(text) : null;
        } catch {
            // Their 404 is an HTML page rather than JSON, so a parse failure is itself the
            // signal that we asked for something that does not exist.
            parsed = { raw: text.slice(0, 500) };
        }

        if (res.status >= 500) {
            // Their side is broken, not our request. Worth the other host before giving up.
            lastTransportError = new RedcliffeApiError(req.path, res.status, parsed);
            continue;
        }
        if (!res.ok) {
            throw new RedcliffeApiError(req.path, res.status, parsed, messageFrom(parsed));
        }

        // They answer 200 with `status: "failure"` / `"Failed"` on business refusals, so an HTTP
        // 200 is not by itself a success.
        const status = statusFrom(parsed);
        if (status === 'failure') {
            throw new RedcliffeApiError(req.path, res.status, parsed, messageFrom(parsed));
        }
        return parsed as T;
    }

    if (lastTransportError instanceof RedcliffeApiError) throw lastTransportError;
    throw new RedcliffeUnreachableError(req.path, lastTransportError);
}

/** Their `status` field, lowercased: they mix "success"/"Success" and "failure"/"Failed". */
export function statusFrom(body: unknown): 'success' | 'failure' | null {
    const raw = (body as { status?: unknown })?.status;
    if (typeof raw !== 'string') return null;
    const s = raw.trim().toLowerCase();
    if (s === 'success') return 'success';
    if (s === 'failure' || s === 'failed') return 'failure';
    return null;
}

/** The human-readable reason, wherever they put it on this particular endpoint. */
export function messageFrom(body: unknown): string | undefined {
    const b = body as { message?: unknown; errors?: unknown; detail?: unknown } | null;
    if (typeof b?.message === 'string' && b.message.trim()) return b.message.trim();
    if (Array.isArray(b?.errors) && typeof b.errors[0] === 'string') return b.errors[0];
    if (typeof b?.detail === 'string' && b.detail.trim()) return b.detail.trim();
    return undefined;
}
