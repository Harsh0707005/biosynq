import { NextRequest, NextResponse } from 'next/server';
import { getAdminSession } from '@/lib/auth/adminSession';
import { createToolContext } from '@/lib/admin/agent/internalApi';
import { AgentModelError, AgentUsageError, runAgent } from '@/lib/admin/agent/loop';
import { decodeState, encodeState, freshState } from '@/lib/admin/agent/state';
import { toolCatalogue } from '@/lib/admin/agent/registry';
import { agentModel } from '@/lib/admin/agent/anthropicClient';
import type { AgentDecision } from '@/lib/admin/agent/types';

/**
 * The admin agent endpoint.
 *
 * One turn per request. A turn either finishes with an answer, or stops with a list of actions
 * waiting on the admin — in which case the next request carries their decisions back, with the
 * signed state that holds what was actually proposed.
 */

export const dynamic = 'force-dynamic';

function parseDecisions(raw: unknown): AgentDecision[] {
    if (!Array.isArray(raw)) return [];
    const out: AgentDecision[] = [];
    for (const item of raw) {
        if (!item || typeof item !== 'object') continue;
        const d = item as Record<string, unknown>;
        if (typeof d.id !== 'string' || typeof d.approve !== 'boolean') continue;
        out.push({
            id: d.id,
            approve: d.approve,
            ...(typeof d.confirmText === 'string' ? { confirmText: d.confirmText } : {}),
        });
    }
    return out;
}

export async function GET() {
    if (!(await getAdminSession())) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    return NextResponse.json({
        model: agentModel(),
        configured: Boolean(process.env.ANTHROPIC_API_KEY),
        catalogue: toolCatalogue(),
    });
}

export async function POST(req: NextRequest) {
    if (!(await getAdminSession())) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    let body: Record<string, unknown>;
    try {
        body = (await req.json()) as Record<string, unknown>;
    } catch {
        return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
    }

    const message = typeof body.message === 'string' ? body.message : undefined;
    const decisions = parseDecisions(body.decisions);

    if (message && message.length > 4000) {
        return NextResponse.json({ error: 'That message is too long.' }, { status: 400 });
    }

    // A state that does not verify is refused, not repaired. The pending actions live in it, so
    // quietly carrying on from a payload we cannot vouch for is the one thing not to do.
    let state = freshState();
    if (typeof body.state === 'string' && body.state) {
        const decoded = decodeState(body.state);
        if (!decoded.ok) {
            const reason =
                decoded.reason === 'expired'
                    ? 'This conversation has expired. Start a new one.'
                    : 'This conversation could not be verified. Start a new one.';
            return NextResponse.json({ error: reason, resetConversation: true }, { status: 400 });
        }
        state = decoded.state;
    }

    try {
        const result = await runAgent({
            state,
            ...(message ? { message } : {}),
            ...(decisions.length ? { decisions } : {}),
            ctx: createToolContext(req),
        });

        return NextResponse.json({
            reply: result.reply,
            steps: result.steps,
            pending: result.pending,
            state: encodeState(result.state),
        });
    } catch (err) {
        if (err instanceof AgentUsageError) {
            return NextResponse.json({ error: err.message }, { status: 400 });
        }
        if (err instanceof AgentModelError) {
            return NextResponse.json({ error: err.message }, { status: 502 });
        }
        console.error('[admin-agent] turn failed:', err);
        return NextResponse.json(
            { error: 'The agent hit an unexpected error. Nothing was changed by the failed step.' },
            { status: 500 },
        );
    }
}
