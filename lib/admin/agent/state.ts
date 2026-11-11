/**
 * The conversation state, handed to the browser and handed back.
 *
 * It travels through the client because the alternative is a session table, and a table would
 * have to be migrated, expired and cleaned up to hold something nobody needs after the tab is
 * closed. What the client must not be able to do is edit it: the pending actions live in here,
 * and a tampered state would mean approving "release Nikita's plan" and executing "delete
 * Nikita". So the payload is signed, and a state whose signature does not verify is refused
 * outright rather than repaired.
 *
 * Signed, not encrypted. It holds nothing the admin cannot already read in the panel.
 */

import { createHmac, timingSafeEqual } from 'crypto';
import { gzipSync, gunzipSync } from 'zlib';
import type { ApiMessage } from './openaiClient';
import type { PendingAction } from './types';

/** Chat Completions message, round-tripped verbatim. See `openaiClient.ApiMessage`. */
export type StoredMessage = ApiMessage;

export interface AgentState {
    v: 2;
    messages: StoredMessage[];
    /** Actions the last turn stopped on, waiting for the admin. */
    pending: PendingAction[];
    /**
     * Results of reads that ran in the same batch as a pending write.
     *
     * The API requires a result for every tool_use block in one reply, so a batch containing
     * one write cannot be answered until that write is decided. The reads in it are safe and
     * have already run, so their output is parked here rather than thrown away and repeated.
     */
    done: Record<string, string>;
    /**
     * The tool_call ids of the paused assistant turn, in the order it issued them, so the
     * replies go back in the same order they were asked for.
     */
    order: string[];
    startedAt: number;
}

const SIGNING_SECRET = () => process.env.NEXTAUTH_SECRET || 'uveraa-secret';
const STATE_TTL_MS = 12 * 60 * 60 * 1000;
/** Enough for a long working session; past this the oldest exchanges are dropped. */
const MAX_MESSAGES = 60;

function b64url(buf: Buffer): string {
    return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromB64url(value: string): Buffer {
    return Buffer.from(value.replace(/-/g, '+').replace(/_/g, '/'), 'base64');
}

function sign(payload: string): string {
    return b64url(createHmac('sha256', SIGNING_SECRET()).update(payload).digest());
}

export function encodeState(state: AgentState): string {
    const trimmed: AgentState = {
        ...state,
        messages: state.messages.slice(-MAX_MESSAGES),
    };
    const payload = b64url(gzipSync(Buffer.from(JSON.stringify(trimmed), 'utf8')));
    return `1.${payload}.${sign(payload)}`;
}

export type DecodeResult =
    | { ok: true; state: AgentState }
    | { ok: false; reason: 'malformed' | 'bad_signature' | 'expired' };

export function decodeState(raw: string): DecodeResult {
    const parts = raw.split('.');
    if (parts.length !== 3 || parts[0] !== '1') return { ok: false, reason: 'malformed' };
    const [, payload, signature] = parts;

    const expected = sign(payload);
    const a = Buffer.from(signature);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !timingSafeEqual(a, b)) {
        return { ok: false, reason: 'bad_signature' };
    }

    let state: AgentState;
    try {
        state = JSON.parse(gunzipSync(fromB64url(payload)).toString('utf8')) as AgentState;
    } catch {
        return { ok: false, reason: 'malformed' };
    }
    if (state?.v !== 2 || !Array.isArray(state.messages)) return { ok: false, reason: 'malformed' };
    if (Date.now() - (state.startedAt ?? 0) > STATE_TTL_MS) return { ok: false, reason: 'expired' };

    return { ok: true, state };
}

export function freshState(): AgentState {
    return { v: 2, messages: [], pending: [], done: {}, order: [], startedAt: Date.now() };
}
