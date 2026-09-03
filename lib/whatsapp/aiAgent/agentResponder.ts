/**
 * WhatsApp AI customer-support agent orchestrator — CONVERSATION ONLY.
 *
 * This agent reads and explains. It performs no side effects: no DB writes, no file
 * sends, no template sends, no bookings, no toggles. Sending its own text reply is the
 * agent speaking, not an action.
 *
 * Two structural guarantees enforced here, not merely asked for in the prompt:
 *  1. Grounding — a reply whose cited keys don't resolve to a real source is discarded.
 *  2. Follow-ups — validated in code before being appended; an offer to *do* anything is
 *     stripped, because the agent has no capabilities and cannot honour one.
 *
 * Never throws — returns { handled } so the inbound keyword fallback can run.
 */

import type { WhatsAppFaqRule } from '@prisma/client';
import { logAppError } from '@/lib/logging/appErrorLog';
import { createInboxItem } from '@/lib/whatsapp/journey/inbox';
import { sendWhatsAppTextMessage } from '@/lib/whatsapp/sendWhatsapp';
import { buildAgentContext, PRE_RELEASE_STILL_REVIEWING_REPLY } from '@/lib/whatsapp/aiAgent/contextBuilder';
import { KNOWLEDGE_KEYS, PERSONAL_CONTEXT_KEY } from '@/lib/whatsapp/aiAgent/knowledge';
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

/**
 * Distinct hand-off copy per reason. Previously every miss collapsed into one generic
 * line, which read as a non-answer and gave admins nothing to triage on.
 */
export const HANDOFF_REPLIES: Record<HandoffReason, string> = {
    no_grounding:
        "I don't have a confirmed answer for that, so I'd rather not guess — I've passed it to our team and they'll come back to you. 🙏",
    clinical:
        "That's one for our clinical team rather than me — I've flagged it and someone will get back to you shortly. 🙏",
    needs_human_action:
        "I can't make that change from here, but I've passed it to our team and they'll sort it out for you. 🙏",
    policy:
        "I'd rather our team answer that one properly — I've passed it on and they'll be in touch. 🙏",
    technical: GRACEFUL_FALLBACK,
};

export const HANDOFF_INBOX_REASON: Record<HandoffReason, string> = {
    no_grounding: 'ai_agent_no_grounding',
    clinical: 'ai_agent_clinical_handoff',
    needs_human_action: 'ai_agent_action_required',
    policy: 'ai_agent_policy_question',
    technical: 'ai_agent_technical_failure',
};

export type HandoffReason =
    | 'no_grounding'
    | 'clinical'
    | 'needs_human_action'
    | 'policy'
    | 'technical';

const MAX_USER_MESSAGE_CHARS = 2000;

/** Verbs that betray an offer to act. The agent can do none of these. */
const ACTION_OFFER_RE =
    /\b(?:enable|disable|turn (?:on|off)|set|mark|update|change|book|schedule|reschedule|arrange|send|share|email|cancel|refund|pause|resume|track|order|place|add|remove|register|sign you up|do (?:it|that) for you|pass (?:this|it|that)|flag (?:this|it|that)|escalate|forward (?:this|it|that)|raise (?:this|it|that)|check with)\b/i;

const OFFER_FRAME_RE =
    /\b(?:would you like me to|shall i|do you want me to|want me to|should i|i can (?:go ahead|do)|let me)\b/i;

type FollowUp = {
    type: 'clarify' | 'explain';
    text: string;
    knowledgeKey?: string;
};

type AgentDecision = {
    canAnswer: boolean;
    reply: string;
    groundingKeys: string[];
    followUp: FollowUp | null;
    handoffReason: HandoffReason | null;
};

export type AiAgentHandleResult = { handled: boolean };

function normalizeHandoffReason(value: unknown): HandoffReason | null {
    return value === 'no_grounding' ||
        value === 'clinical' ||
        value === 'needs_human_action' ||
        value === 'policy'
        ? value
        : null;
}

export function parseFollowUp(value: unknown): FollowUp | null {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
    const o = value as Record<string, unknown>;
    const type = o.type === 'clarify' || o.type === 'explain' ? o.type : null;
    const text = typeof o.text === 'string' ? o.text.trim() : '';
    if (!type || !text) return null;
    return {
        type,
        text,
        knowledgeKey: typeof o.knowledgeKey === 'string' ? o.knowledgeKey : undefined,
    };
}

function parseDecision(raw: string): AgentDecision | null {
    const parsed = parseJsonSafely<Record<string, unknown>>(raw);
    if (!parsed || typeof parsed.canAnswer !== 'boolean') return null;
    return {
        canAnswer: parsed.canAnswer,
        reply: typeof parsed.reply === 'string' ? parsed.reply.trim() : '',
        groundingKeys: Array.isArray(parsed.groundingKeys)
            ? parsed.groundingKeys.filter((k): k is string => typeof k === 'string')
            : [],
        followUp: parseFollowUp(parsed.followUp),
        handoffReason: normalizeHandoffReason(parsed.handoffReason),
    };
}

/**
 * A claim the agent cannot attribute to a real source is a claim it made up.
 * Valid sources: curated knowledge keys, the FAQ rules actually in this turn's context,
 * and the user's own account (only when released data was loaded).
 */
export function validateGrounding(
    keys: string[],
    availableFaqKeys: string[],
    personalDataAvailable: boolean
): { ok: boolean; valid: string[]; invalid: string[] } {
    const faq = new Set(availableFaqKeys);
    const valid: string[] = [];
    const invalid: string[] = [];
    for (const key of keys) {
        if (
            KNOWLEDGE_KEYS.has(key) ||
            faq.has(key) ||
            (key === PERSONAL_CONTEXT_KEY && personalDataAvailable)
        ) {
            valid.push(key);
        } else {
            invalid.push(key);
        }
    }
    return { ok: valid.length > 0 && invalid.length === 0, valid, invalid };
}

/**
 * Strip any follow-up the agent cannot honour. Under conversation-only scope that is
 * every offer to perform something — the agent has no actions, so an offer to act is
 * invalid by construction. This is the fix for the reminders dead-end: the model can
 * still propose "shall I enable reminders?", but it never reaches the user.
 */
export function validateFollowUp(
    followUp: FollowUp | null,
    personalDataAvailable: boolean
): { followUp: FollowUp | null; rejected: string | null } {
    if (!followUp) return { followUp: null, rejected: null };

    if (OFFER_FRAME_RE.test(followUp.text) && ACTION_OFFER_RE.test(followUp.text)) {
        return { followUp: null, rejected: 'offers_action' };
    }
    if (followUp.type === 'explain') {
        const key = followUp.knowledgeKey;
        const citable =
            key != null &&
            (KNOWLEDGE_KEYS.has(key) || (key === PERSONAL_CONTEXT_KEY && personalDataAvailable));
        if (!citable) return { followUp: null, rejected: 'ungrounded_explain_offer' };
    }
    return { followUp, rejected: null };
}

/** Second line of defence: the reply body itself must not promise an action. */
export function replyPromisesAction(reply: string): boolean {
    return OFFER_FRAME_RE.test(reply) && ACTION_OFFER_RE.test(reply);
}

async function handOff(
    conversationId: string,
    waPhoneNumber: string,
    reason: HandoffReason
): Promise<void> {
    await Promise.all([
        sendWhatsAppTextMessage(waPhoneNumber, HANDOFF_REPLIES[reason], false, {
            source: 'AUTOMATION',
        }),
        createInboxItem({
            conversationId,
            reason: HANDOFF_INBOX_REASON[reason],
            priority: reason === 'clinical' ? 'HIGH' : 'NORMAL',
        }),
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
    if (!provider) return { handled: false };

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
            faqKeysInContext: ctx.availableFaqKeys.length,
            matchedRuleKey: input.matchedRule?.key ?? null,
        });

        const completion = await provider.complete({
            system: ctx.systemPrompt,
            messages: [{ role: 'user', content: ctx.userPrompt }],
            maxTokens: 900,
            timeoutMs: getAgentTimeoutMs(),
        });

        const decision = parseDecision(completion.content);
        if (!decision) {
            log('parse_failed', {
                conversationId: input.conversationId,
                preview: completion.content.slice(0, 200),
            });
            await handOff(input.conversationId, input.waPhoneNumber, 'technical');
            return { handled: true };
        }

        const personalDataAvailable = ctx.resultsReleased && Boolean(ctx.userId);

        if (!decision.canAnswer) {
            const reason = decision.handoffReason ?? 'no_grounding';
            log('cannot_answer', { conversationId: input.conversationId, reason });
            await handOff(input.conversationId, input.waPhoneNumber, reason);
            return { handled: true };
        }

        // Pre-release users always get the canonical still-reviewing copy for anything
        // that would touch their data — unchanged behaviour, now the only special case.
        if (ctx.hasLinkedUser && !ctx.resultsReleased && decision.groundingKeys.includes(PERSONAL_CONTEXT_KEY)) {
            log('pre_release_personal_blocked', { conversationId: input.conversationId });
            await sendWhatsAppTextMessage(
                input.waPhoneNumber,
                PRE_RELEASE_STILL_REVIEWING_REPLY,
                false,
                { source: 'AUTOMATION' }
            );
            return { handled: true };
        }

        const grounding = validateGrounding(
            decision.groundingKeys,
            ctx.availableFaqKeys,
            personalDataAvailable
        );
        if (!grounding.ok) {
            log('ungrounded_reply_blocked', {
                conversationId: input.conversationId,
                cited: decision.groundingKeys,
                invalid: grounding.invalid,
            });
            await handOff(input.conversationId, input.waPhoneNumber, 'no_grounding');
            return { handled: true };
        }

        if (!decision.reply) {
            log('empty_reply', { conversationId: input.conversationId });
            await handOff(input.conversationId, input.waPhoneNumber, 'technical');
            return { handled: true };
        }

        if (replyPromisesAction(decision.reply)) {
            log('reply_promised_action_blocked', {
                conversationId: input.conversationId,
                preview: decision.reply.slice(0, 160),
            });
            await handOff(input.conversationId, input.waPhoneNumber, 'needs_human_action');
            return { handled: true };
        }

        const { followUp, rejected } = validateFollowUp(decision.followUp, personalDataAvailable);
        const replyText = followUp ? `${decision.reply}\n\n${followUp.text}` : decision.reply;

        await sendWhatsAppTextMessage(input.waPhoneNumber, replyText, false, {
            source: 'AUTOMATION',
        });

        log('replied', {
            conversationId: input.conversationId,
            groundingKeys: grounding.valid,
            resultsReleased: ctx.resultsReleased,
            followUpProposed: decision.followUp?.text ?? null,
            followUpSent: followUp?.text ?? null,
            followUpRejectedFor: rejected,
            replyLen: replyText.length,
        });
        return { handled: true };
    } catch (error) {
        logAppError('whatsapp.aiAgent', error, { conversationId: input.conversationId });
        log('error', { conversationId: input.conversationId, error: String(error) });
        return { handled: false };
    }
}
