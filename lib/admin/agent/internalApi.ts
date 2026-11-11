/**
 * Calls our own admin API from inside an admin request.
 *
 * The agent drives the panel's endpoints rather than the database, so it needs to make
 * authenticated requests to itself. The admin session is a cookie, so the incoming request's
 * cookie header is forwarded verbatim: the agent is exactly as privileged as the admin who
 * typed the message, never more. There is no service token to leak and nothing to widen.
 *
 * Loopback first. pm2 runs `next start` in cluster mode on one shared port, so 127.0.0.1 hits
 * a worker directly — no DNS, no TLS, no trip out to the public internet and back through
 * nginx. The request's own origin is the fallback for anything (a different port, a tunnel)
 * where that guess is wrong, and the working base is remembered for the rest of the turn.
 */

import type { NextRequest } from 'next/server';
import type { AdminApiResult, HttpMethod, ToolContext } from './types';

const REQUEST_TIMEOUT_MS = 120_000;

function candidateBases(req: NextRequest): string[] {
    const list: string[] = [];
    const configured = process.env.ADMIN_AGENT_INTERNAL_BASE?.trim();
    if (configured) list.push(configured.replace(/\/+$/, ''));
    list.push(`http://127.0.0.1:${process.env.PORT || '3000'}`);
    const origin = req.nextUrl.origin;
    if (origin && !list.includes(origin)) list.push(origin);
    return list;
}

/** A base URL being unreachable is worth retrying elsewhere; a 500 from the route is not. */
function isConnectionFailure(err: unknown): boolean {
    if (!err || typeof err !== 'object') return false;
    const e = err as { name?: string; cause?: { code?: string } };
    if (e.name === 'AbortError') return false;
    const code = e.cause?.code;
    return (
        code === 'ECONNREFUSED' ||
        code === 'ECONNRESET' ||
        code === 'ENOTFOUND' ||
        code === 'EHOSTUNREACH' ||
        code === 'ETIMEDOUT' ||
        e.name === 'TypeError'
    );
}

export function createToolContext(req: NextRequest): ToolContext {
    const bases = candidateBases(req);
    const cookie = req.headers.get('cookie') ?? '';
    let known: string | null = null;

    async function once(
        base: string,
        method: HttpMethod,
        path: string,
        query: Record<string, unknown> | undefined,
        body: unknown,
    ): Promise<AdminApiResult> {
        const url = new URL(path, base);
        for (const [key, value] of Object.entries(query ?? {})) {
            if (value === undefined || value === null || value === '') continue;
            url.searchParams.set(key, String(value));
        }

        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
        try {
            const res = await fetch(url, {
                method,
                headers: {
                    cookie,
                    'content-type': 'application/json',
                    // Marks these in the access log as the agent's, not a browser's.
                    'x-admin-agent': '1',
                },
                ...(body === undefined ? {} : { body: JSON.stringify(body) }),
                cache: 'no-store',
                signal: controller.signal,
                redirect: 'manual',
            });

            const text = await res.text();
            let parsed: unknown = text;
            if (text) {
                try {
                    parsed = JSON.parse(text);
                } catch {
                    // A route that answers with a PDF or a redirect body: keep a short trace of it
                    // rather than pretending it was JSON.
                    parsed = { nonJsonResponse: text.slice(0, 500) };
                }
            }
            return { status: res.status, ok: res.ok, body: parsed };
        } finally {
            clearTimeout(timer);
        }
    }

    return {
        async api(method, path, opts) {
            const order = known ? [known, ...bases.filter((b) => b !== known)] : bases;
            let lastError: unknown = null;

            for (const base of order) {
                try {
                    const result = await once(base, method, path, opts?.query, opts?.body);
                    known = base;
                    return result;
                } catch (err) {
                    lastError = err;
                    if (!isConnectionFailure(err)) throw err;
                    console.warn(`[admin-agent] ${base} unreachable, trying the next base`);
                }
            }
            throw lastError ?? new Error('No reachable base URL for the admin API');
        },
    };
}
