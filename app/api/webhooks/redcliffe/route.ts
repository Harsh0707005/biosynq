import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma/db';
import { logAppError } from '@/lib/logging/appErrorLog';
import {
    statusForHook,
    webhookBookingId,
    webhookReference,
    type RedcliffeWebhookEnvelope,
} from '@/lib/redcliffe/webhooks';

/**
 * Where Redcliffe pushes everything that happens to a home collection: a phlebotomist assigned,
 * the sample picked up, the lab finishing, the report generated.
 *
 * One endpoint takes every trigger and switches on `webhook_type`. Their own note suggests a
 * URL per trigger, but each one lands on the same BloodReport, so nine routes would be nine
 * copies of the same lookup.
 *
 * Two rules shape this handler:
 *
 * Always answer 200. A webhook receiver that returns an error invites redelivery, and a payload
 * we cannot match is not something a retry will fix — it is a booking we do not have. The
 * payload is logged instead, so it can be reconciled by hand.
 *
 * Never let a push move a report backwards. These arrive out of order often enough to matter,
 * and a late `phleboassigned` landing after `consolidatereport` would otherwise reopen a
 * finished collection.
 */

/** How far a status can travel. A push that ranks lower than where we already are is recorded, not applied. */
const STATUS_RANK: Record<string, number> = {
    pending: 0,
    scheduled: 1,
    sample_collected: 2,
    processing: 3,
    completed: 4,
    analyzed: 5,
};

/** Terminal: once cancelled, nothing from them should resurrect it without a person looking. */
const CANCELLED = 'cancelled';

function authorised(req: NextRequest): boolean {
    const expected = process.env.REDCLIFFE_WEBHOOK_SECRET?.trim();
    // Unset means the webhook was registered without an auth header. Allowed, but then the URL
    // is the only secret there is.
    if (!expected) return true;
    const header = process.env.REDCLIFFE_WEBHOOK_HEADER?.trim() || 'authorization';
    const got = req.headers.get(header)?.trim();
    return Boolean(got) && got === expected;
}

export async function POST(req: NextRequest) {
    let payload: RedcliffeWebhookEnvelope;
    try {
        payload = (await req.json()) as RedcliffeWebhookEnvelope;
    } catch {
        return NextResponse.json({ received: true, error: 'invalid json' });
    }

    if (!authorised(req)) {
        // Logged rather than silently dropped: a wrong secret is either a misconfiguration on
        // their side or someone else posting at us, and both are worth seeing.
        console.warn('[redcliffe/webhook] rejected unauthenticated push', {
            type: payload?.webhook_type,
        });
        return NextResponse.json({ received: false }, { status: 401 });
    }

    const hookType = (payload?.webhook_type ?? '').trim();
    const bookingId = webhookBookingId(payload);
    const reference = webhookReference(payload);

    try {
        const report = await findReport(bookingId, reference);
        if (!report) {
            // Nothing to attach it to. Keep the whole payload in the log so the booking can be
            // matched up by hand rather than lost.
            console.warn(
                '[redcliffe/webhook] no matching blood report',
                JSON.stringify({ hookType, bookingId, reference, payload }),
            );
            return NextResponse.json({ received: true, matched: false });
        }

        const data: Record<string, unknown> = {
            redcliffeLastEvent: JSON.parse(JSON.stringify(payload)),
            redcliffeStatus: hookType || report.redcliffeStatus,
        };

        // First push for a booking we created by reference alone fills in their id.
        if (bookingId && !report.redcliffeBookingId) data.redcliffeBookingId = bookingId;

        const next = statusForHook(hookType);
        if (next && canAdvance(report.status, next)) {
            data.status = next;
            if (next === 'sample_collected' && !report.sampleCollectedAt) {
                data.sampleCollectedAt = new Date();
            }
            if (next === 'processing' && !report.processingStartedAt) {
                data.processingStartedAt = new Date();
            }
            if (next === 'completed' && !report.completedAt) {
                data.completedAt = new Date();
            }
        }

        // The report PDF, whenever it turns up in a push.
        const reportUrl = extractReportUrl(payload);
        if (reportUrl && !report.fileUrl) data.fileUrl = reportUrl;

        // Structured values are the whole point of booking through them rather than reading a
        // PDF, so they are stored whenever they arrive.
        if (hookType === 'reportvalues') {
            const values = payload?.data?.data ?? payload?.data;
            if (values) data.redcliffeValues = JSON.parse(JSON.stringify(values));
        }

        await prisma.bloodReport.update({ where: { id: report.id }, data });
        return NextResponse.json({ received: true, matched: true });
    } catch (err) {
        logAppError('redcliffe.webhook', err, { hookType, bookingId, reference });
        // Still 200: a redelivery would hit the same bug, and the payload is in the log.
        return NextResponse.json({ received: true, error: 'handler failed' });
    }
}

/** Redcliffe's id first; the reference we sent is the fallback for a booking whose id we never stored. */
async function findReport(bookingId: number | null, reference: string | null) {
    if (bookingId) {
        const byId = await prisma.bloodReport.findFirst({
            where: { redcliffeBookingId: bookingId },
        });
        if (byId) return byId;
    }
    if (reference) {
        const byRef = await prisma.bloodReport.findFirst({
            where: { OR: [{ id: reference }, { appointmentId: reference }] },
        });
        if (byRef) return byRef;
    }
    return null;
}

function canAdvance(current: string, next: string): boolean {
    if (current === CANCELLED) return false;
    if (next === CANCELLED) return true;
    const from = STATUS_RANK[current];
    const to = STATUS_RANK[next];
    if (from === undefined || to === undefined) return true;
    return to > from;
}

/** Their PDF link moves around between triggers, so look wherever it plausibly sits. */
function extractReportUrl(payload: RedcliffeWebhookEnvelope): string | null {
    const candidates: unknown[] = [];
    const walk = (node: unknown, depth: number) => {
        if (!node || typeof node !== 'object' || depth > 4) return;
        for (const [key, value] of Object.entries(node as Record<string, unknown>)) {
            if (/report.*url|url.*report|report_link|pdf/i.test(key)) candidates.push(value);
            else walk(value, depth + 1);
        }
    };
    walk(payload, 0);
    for (const c of candidates) {
        if (typeof c === 'string' && /^https?:\/\//.test(c.trim())) return c.trim();
    }
    return null;
}

/** Redcliffe check some endpoints with a GET before they will save them. */
export async function GET() {
    return NextResponse.json({ ok: true, endpoint: 'redcliffe-webhook' });
}
