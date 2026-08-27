/**
 * WhatsApp AI customer-support agent orchestrator.
 * Never throws — returns { handled } so the inbound keyword fallback can run.
 */

import type { WhatsAppFaqRule } from '@prisma/client';
import { prisma } from '@/lib/prisma/db';
import { logAppError } from '@/lib/logging/appErrorLog';
import { getIstClock } from '@/lib/time/ist';
import { resolveStoredFileUrl } from '@/lib/storage/resolveFileUrl';
import { createInboxItem } from '@/lib/whatsapp/journey/inbox';
import {
    sendWhatsAppDocumentMessage,
    sendWhatsAppImageMessage,
    sendWhatsAppTextMessage,
} from '@/lib/whatsapp/sendWhatsapp';
import { buildAgentContext, PRE_RELEASE_STILL_REVIEWING_REPLY } from '@/lib/whatsapp/aiAgent/contextBuilder';
import {
    getAgentProvider,
    getAgentTimeoutMs,
    isAiAgentEnabled,
    isAiAgentAllowedPhone,
    parseJsonSafely,
} from '@/lib/whatsapp/aiAgent/provider';

const log = (tag: string, data?: Record<string, unknown>) =>
    console.log(`[whatsapp:aiAgent]`, JSON.stringify({ tag, ...(data ?? {}) }, null, 2));

export const GRACEFUL_FALLBACK =
    "Got your message! 👋 Our team has been notified and will get back to you shortly.";

const MAX_USER_MESSAGE_CHARS = 2000;
const COMPLETED_REPORT_STATUSES = new Set(['completed', 'analyzed']);
const IMAGE_EXT_RE = /\.(jpe?g|png|webp|gif)(\?|#|$)/i;

type AgentAction = 'set_day1' | 'send_report' | null;

type AgentDecision = {
    canAnswer: boolean;
    reply: string;
    action?: AgentAction;
    actionData?: { date?: string } | null;
};

export type AiAgentHandleResult = { handled: boolean };

function normalizeAction(value: unknown): AgentAction {
    if (value === 'set_day1' || value === 'send_report') return value;
    return null;
}

function parseDecision(raw: string): AgentDecision | null {
    const parsed = parseJsonSafely<Partial<AgentDecision>>(raw);
    if (!parsed || typeof parsed.canAnswer !== 'boolean') return null;
    const reply = typeof parsed.reply === 'string' ? parsed.reply.trim() : '';
    return {
        canAnswer: parsed.canAnswer,
        reply,
        action: normalizeAction(parsed.action),
        actionData:
            parsed.actionData && typeof parsed.actionData === 'object'
                ? { date: typeof parsed.actionData.date === 'string' ? parsed.actionData.date : undefined }
                : null,
    };
}

function isImageUrl(url: string, storedKey?: string | null): boolean {
    if (IMAGE_EXT_RE.test(url)) return true;
    if (storedKey && IMAGE_EXT_RE.test(storedKey)) return true;
    return false;
}

/**
 * Mirror app/api/tracker/day1 semantics with day1ConfirmedBy='whatsapp_agent'.
 * Does NOT send the Day-1 reminder opt-in template (user is already on WhatsApp).
 */
async function applyDay1Update(userId: string, dateInput: string | undefined): Promise<{ ok: boolean; message?: string }> {
    const istToday = getIstClock().dateKey;
    let isoDay = istToday;

    if (dateInput?.trim()) {
        const raw = dateInput.trim().toLowerCase();
        if (raw === 'today') {
            isoDay = istToday;
        } else if (raw === 'yesterday') {
            const yesterdayMs = Date.parse(`${istToday}T12:00:00+05:30`) - 24 * 60 * 60 * 1000;
            isoDay = getIstClock(new Date(yesterdayMs)).dateKey;
        } else if (/^\d{4}-\d{2}-\d{2}$/.test(dateInput.trim())) {
            isoDay = dateInput.trim();
        } else {
            isoDay = getIstClock(new Date(dateInput)).dateKey;
        }
    }

    if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDay) || Number.isNaN(Date.parse(`${isoDay}T00:00:00+05:30`))) {
        return { ok: false, message: 'Invalid date' };
    }
    if (isoDay > istToday) {
        return { ok: false, message: 'Start date cannot be in the future' };
    }

    const startDate = new Date(`${isoDay}T00:00:00+05:30`);

    await prisma.user.update({
        where: { id: userId },
        data: { day1StartDate: startDate },
    });

    const order = await prisma.order.findFirst({
        where: {
            userId,
            OR: [
                { status: { in: ['DELIVERED', 'delivered', 'SHIPPED', 'shipped', 'ACTIVE', 'ACTIVE_CYCLE'] } },
                { deliveryDate: { not: null } },
            ],
        },
        orderBy: { createdAt: 'desc' },
        select: { id: true, day1ConfirmedAt: true },
    });

    if (order && !order.day1ConfirmedAt) {
        await prisma.order.update({
            where: { id: order.id },
            data: {
                day1ConfirmedAt: new Date(),
                day1ConfirmedBy: 'whatsapp_agent',
            },
        });
    } else if (!order) {
        const latest = await prisma.order.findFirst({
            where: {
                userId,
                status: { notIn: ['pending', 'failed'] },
            },
            orderBy: { createdAt: 'desc' },
            select: { id: true, day1ConfirmedAt: true },
        });
        if (latest && !latest.day1ConfirmedAt) {
            await prisma.order.update({
                where: { id: latest.id },
                data: {
                    day1ConfirmedAt: new Date(),
                    day1ConfirmedBy: 'whatsapp_agent',
                },
            });
        }
    }

    return { ok: true };
}

async function sendLatestBloodReport(
    userId: string,
    waPhoneNumber: string
): Promise<{ ok: boolean; reason?: string }> {
    const reports = await prisma.bloodReport.findMany({
        where: {
            userId,
            fileUrl: { not: null },
        },
        select: {
            id: true,
            fileUrl: true,
            status: true,
            createdAt: true,
        },
        orderBy: { createdAt: 'desc' },
        take: 20,
    });

    if (reports.length === 0) {
        return { ok: false, reason: 'no_file' };
    }

    const preferred =
        reports.find((r) => COMPLETED_REPORT_STATUSES.has(r.status)) ?? reports[0];

    const resolved = await resolveStoredFileUrl(preferred.fileUrl);
    if (!resolved) {
        return { ok: false, reason: 'resolve_failed' };
    }

    const caption = 'Here is your latest blood report 📄';
    const sendOptions = { source: 'AUTOMATION' as const };

    if (isImageUrl(resolved, preferred.fileUrl)) {
        const result = await sendWhatsAppImageMessage(waPhoneNumber, resolved, caption, sendOptions);
        return result.success ? { ok: true } : { ok: false, reason: 'send_failed' };
    }

    const result = await sendWhatsAppDocumentMessage(
        waPhoneNumber,
        resolved,
        { filename: 'uveraa-blood-report.pdf', caption },
        sendOptions
    );
    return result.success ? { ok: true } : { ok: false, reason: 'send_failed' };
}

async function sendGracefulAndFlag(conversationId: string, waPhoneNumber: string, reason: string): Promise<void> {
    await Promise.all([
        sendWhatsAppTextMessage(waPhoneNumber, GRACEFUL_FALLBACK, false, { source: 'AUTOMATION' }),
        createInboxItem({ conversationId, reason, priority: 'HIGH' }),
    ]);
}

/**
 * Entry point for the inbound WhatsApp journey.
 * Returns handled:true only when this agent already sent the (sole) user-facing reply.
 */
export async function handleWithAiAgent(input: {
    conversationId: string;
    waPhoneNumber: string;
    text: string;
    matchedRule: WhatsAppFaqRule | null;
}): Promise<AiAgentHandleResult> {
    if (!isAiAgentEnabled()) {
        log('disabled', { conversationId: input.conversationId });
        return { handled: false };
    }

    if (!isAiAgentAllowedPhone(input.waPhoneNumber)) {
        log('skipped_allowlist', { conversationId: input.conversationId });
        return { handled: false };
    }

    const provider = getAgentProvider();
    if (!provider) {
        return { handled: false };
    }

    try {
        const truncated =
            input.text.length > MAX_USER_MESSAGE_CHARS
                ? input.text.slice(0, MAX_USER_MESSAGE_CHARS)
                : input.text;

        const ctx = await buildAgentContext({
            conversationId: input.conversationId,
            userMessage: truncated,
            matchedRule: input.matchedRule,
        });

        log('invoke', {
            conversationId: input.conversationId,
            provider: provider.id,
            hasLinkedUser: ctx.hasLinkedUser,
            resultsReleased: ctx.resultsReleased,
            journeyStatus: ctx.journeyStatus,
            matchedRuleKey: input.matchedRule?.key ?? null,
        });

        const completion = await provider.complete({
            system: ctx.systemPrompt,
            messages: [{ role: 'user', content: ctx.userPrompt }],
            maxTokens: 800,
            timeoutMs: getAgentTimeoutMs(),
        });

        const decision = parseDecision(completion.content);
        if (!decision) {
            log('parse_failed', { conversationId: input.conversationId, preview: completion.content.slice(0, 200) });
            return { handled: false };
        }

        if (!decision.canAnswer) {
            log('cannot_answer', { conversationId: input.conversationId });
            return { handled: false };
        }

        // Pre-release: never run user-scoped actions; send still-reviewing copy if the model asked for one.
        if (!ctx.resultsReleased && decision.action) {
            log('pre_release_action_blocked', {
                conversationId: input.conversationId,
                action: decision.action,
                journeyStatus: ctx.journeyStatus,
            });
            await sendWhatsAppTextMessage(
                input.waPhoneNumber,
                PRE_RELEASE_STILL_REVIEWING_REPLY,
                false,
                { source: 'AUTOMATION' }
            );
            return { handled: true };
        }

        // --- Actions (user-scoped writes / media) ---
        if (decision.action === 'set_day1') {
            if (!ctx.userId) {
                await sendGracefulAndFlag(input.conversationId, input.waPhoneNumber, 'ai_agent_no_user');
                return { handled: true };
            }
            const updated = await applyDay1Update(ctx.userId, decision.actionData?.date);
            if (!updated.ok) {
                log('day1_failed', { conversationId: input.conversationId, reason: updated.message });
                await sendGracefulAndFlag(input.conversationId, input.waPhoneNumber, 'ai_agent_day1_failed');
                return { handled: true };
            }
        }

        if (decision.action === 'send_report') {
            if (!ctx.userId) {
                await sendGracefulAndFlag(input.conversationId, input.waPhoneNumber, 'ai_agent_no_user');
                return { handled: true };
            }
            const sent = await sendLatestBloodReport(ctx.userId, input.waPhoneNumber);
            if (!sent.ok) {
                log('send_report_failed', { conversationId: input.conversationId, reason: sent.reason });
                await sendGracefulAndFlag(input.conversationId, input.waPhoneNumber, 'ai_agent_send_report_failed');
                return { handled: true };
            }
        }

        const replyText =
            decision.reply ||
            (decision.action === 'set_day1'
                ? "Done! I've updated your Day 1 start date. ✅"
                : decision.action === 'send_report'
                  ? "I've sent your latest blood report. 📄"
                  : !ctx.resultsReleased
                    ? PRE_RELEASE_STILL_REVIEWING_REPLY
                    : '');

        if (!replyText) {
            log('empty_reply', { conversationId: input.conversationId });
            return { handled: false };
        }

        await sendWhatsAppTextMessage(input.waPhoneNumber, replyText, false, { source: 'AUTOMATION' });
        log('replied', {
            conversationId: input.conversationId,
            action: decision.action ?? null,
            resultsReleased: ctx.resultsReleased,
            replyLen: replyText.length,
        });
        return { handled: true };
    } catch (error) {
        logAppError('whatsapp.aiAgent', error, {
            conversationId: input.conversationId,
        });
        log('error', { conversationId: input.conversationId, error: String(error) });
        return { handled: false };
    }
}
