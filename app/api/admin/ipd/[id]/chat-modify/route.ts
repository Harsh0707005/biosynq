import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma/db';
import { createHash } from 'crypto';
import { cookies } from 'next/headers';
import { runIPDChat, type IPDAgentState } from '@/lib/ipd/ipdAgentEdit';
import type { ChatHistoryMessage } from '@/lib/ipd/modifyIPDWithChat';
import type { IPDSection } from '@/lib/ipd/generateIPD';
import { ensureSkuMasterLoaded } from '@/lib/pricing/skuMaster';
import { getBloodReportContextForUser } from '@/lib/blood-report/bloodReportContext';

const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'uveraa-admin-2024';
const COOKIE_NAME = 'admin_session';

function isAdminAuthed(token: string | undefined): boolean {
    if (!token) return false;
    const expected = createHash('sha256')
        .update(ADMIN_PASSWORD + (process.env.NEXTAUTH_SECRET || 'uveraa-secret'))
        .digest('hex');
    return token === expected;
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
    const cookieStore = await cookies();
    const token = cookieStore.get(COOKIE_NAME)?.value;
    if (!isAdminAuthed(token)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    await ensureSkuMasterLoaded();

    const { id } = await params;

    let body: {
        message?: string;
        provider?: 'openai' | 'claude';
        history?: ChatHistoryMessage[];
        sections?: IPDSection[];
        stack?: { mandatory?: unknown[]; optional?: unknown[] };
        pricing?: Record<string, unknown>;
    };
    try {
        body = await req.json();
    } catch {
        return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
    }

    const message = typeof body.message === 'string' ? body.message.trim() : '';
    if (!message) return NextResponse.json({ error: 'message is required' }, { status: 400 });

    const provider = body.provider === 'claude' ? 'claude' : 'openai';

    const ipd = await prisma.iPD.findUnique({ where: { id } });
    if (!ipd) return NextResponse.json({ error: 'IPD not found' }, { status: 404 });

    const ce = (ipd.clinicalEvaluation ?? {}) as Record<string, unknown>;
    let sections = Array.isArray(body.sections) ? (body.sections as IPDSection[]) : [];
    if (!sections.length) {
        sections = Array.isArray(ce.ipdSections) ? (ce.ipdSections as IPDSection[]) : [];
    }
    if (!sections.length) {
        return NextResponse.json({ error: 'No IPD sections to edit. Generate IPD first.' }, { status: 400 });
    }

    const savedStack = (ce.stack ?? { mandatory: [], optional: [] }) as {
        mandatory: unknown[];
        optional: unknown[];
    };
    const stack = {
        mandatory: Array.isArray(body.stack?.mandatory) ? body.stack.mandatory : savedStack.mandatory ?? [],
        optional: Array.isArray(body.stack?.optional) ? body.stack.optional : savedStack.optional ?? [],
    };

    const pricing =
        body.pricing && typeof body.pricing === 'object'
            ? body.pricing
            : (ipd.pricing as Record<string, unknown> | null);

    const history = Array.isArray(body.history)
        ? body.history.filter(
              (m): m is ChatHistoryMessage =>
                  !!m &&
                  typeof m === 'object' &&
                  (m.role === 'user' || m.role === 'assistant') &&
                  typeof m.content === 'string',
          )
        : undefined;

    const state: IPDAgentState = { sections, stack, pricing };
    const bloodCtx = await getBloodReportContextForUser(ipd.userId);

    const result = await runIPDChat({
        state,
        userMessage: message,
        history,
        provider,
        bloodReportText: bloodCtx.bloodReportText,
        context: {
            ipdId: id,
            ipdState: ipd.state,
            userId: ipd.userId,
            version: ipd.version,
            hasBloodReport: bloodCtx.hasBloodData,
        },
    });

    if (!result) {
        return NextResponse.json(
            { error: `Could not get a response (${provider}). Try rephrasing or check API keys.` },
            { status: 502 },
        );
    }

    // Persist user message + assistant reply in background (don't block response)
    const assistantReply =
        result.mode === 'answer'
            ? result.reply
            : result.reply || result.summary || '';

    prisma.ipdChatMessage.createMany({
        data: [
            { ipdId: id, role: 'user', content: message },
            { ipdId: id, role: 'assistant', content: assistantReply ?? '' },
        ],
    }).catch((err) => console.error('[chat-modify] Failed to persist messages:', err));

    if (result.mode === 'answer') {
        return NextResponse.json({
            mode: 'answer',
            reply: result.reply,
            provider,
        });
    }

    return NextResponse.json({
        mode: 'edit',
        reply: result.reply,
        sections: result.sections,
        stack: result.stack,
        pricing: result.pricing,
        summary: result.summary,
        provider,
        stackChanged: result.stackChanged,
        sectionsChanged: result.sectionsChanged,
        pricingChanged: result.pricingChanged,
    });
}
