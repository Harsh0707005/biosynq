/**
 * WhatsApp AI customer-support agent orchestrator. Conversation, plus sending the customer their own listed files.
 *
 * This agent reads and explains. Its only side effect beyond replying is sending a file the
 * customer asked for from a list built from their own records. No DB writes, no bookings, no toggles. Sending its own text reply is the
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
import { sendWhatsAppTextMessage, sendWhatsAppReplyButtons } from '@/lib/whatsapp/sendWhatsapp';
import { buildAgentContext, PRE_RELEASE_STILL_REVIEWING_REPLY } from '@/lib/whatsapp/aiAgent/contextBuilder';
import { ACCOUNT_STATUS_KEY, KNOWLEDGE_KEYS, PERSONAL_CONTEXT_KEY } from '@/lib/whatsapp/aiAgent/knowledge';
import { sendCustomerFiles } from '@/lib/whatsapp/aiAgent/sendFiles';
import type { SendableFileKey } from '@/lib/whatsapp/aiAgent/accountStatus';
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
    "Got your message. Our team has been notified and will get back to you shortly.";

/**
 * Distinct hand-off copy per reason. Previously every miss collapsed into one generic
 * line, which read as a non-answer and gave admins nothing to triage on.
 */
export const HANDOFF_REPLIES: Record<HandoffReason, string> = {
    no_grounding:
        "I don't want to guess on that one. I've passed it to our team and they'll get back to you.",
    clinical:
        "That's one for our clinical team rather than me. I've flagged it, someone will be in touch shortly.",
    needs_human_action:
        "I can't make that change from here. I've passed it to our team and they'll sort it out.",
    policy:
        "I'd rather our team answer that one properly. Passed it on, they'll be in touch.",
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

/** A label that is only about sending a file, which the agent can honour when one is listed. */
const SEND_ONLY_RE = /^(?:send|share)\b[\w\s']*$/i;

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
    /** Up to three tappable choices, so the chat is not left open ended. */
    quickReplies: string[];
    /** Files to send after the reply. Checked against what is actually available. */
    sendFiles: string[];
};

/** WhatsApp caps reply buttons at three, twenty characters each. */
const MAX_QUICK_REPLIES = 3;
const MAX_QUICK_REPLY_CHARS = 20;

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
        quickReplies: Array.isArray(parsed.quickReplies)
            ? parsed.quickReplies.filter((q): q is string => typeof q === 'string')
            : [],
        sendFiles: Array.isArray(parsed.sendFiles)
            ? parsed.sendFiles.filter((q): q is string => typeof q === 'string')
            : [],
    };
}

/**
 * Buttons get the same treatment as follow-ups: a tappable option the agent cannot honour
 * is worse than no button at all, because tapping it is an explicit request.
 */
export function validateQuickReplies(labels: string[], canSendFiles = false): string[] {
    const seen = new Set<string>();
    const out: string[] = [];
    for (const raw of labels) {
        const label = sanitizeOutgoing(raw).replace(/\s+/g, ' ').trim();
        if (!label || label.length > MAX_QUICK_REPLY_CHARS) continue;
        if (ACTION_OFFER_RE.test(label) && !(canSendFiles && SEND_ONLY_RE.test(label))) continue;
        const key = label.toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
        out.push(label);
        if (out.length === MAX_QUICK_REPLIES) break;
    }
    return out;
}

/**
 * A claim the agent cannot attribute to a real source is a claim it made up.
 * Valid sources: curated knowledge keys, the FAQ rules actually in this turn's context,
 * and the user's own account (only when released data was loaded).
 */
export function validateGrounding(
    keys: string[],
    availableFaqKeys: string[],
    personalDataAvailable: boolean,
    statusAvailable = false
): { ok: boolean; valid: string[]; invalid: string[] } {
    const faq = new Set(availableFaqKeys);
    const valid: string[] = [];
    const invalid: string[] = [];
    for (const key of keys) {
        if (
            KNOWLEDGE_KEYS.has(key) ||
            faq.has(key) ||
            (key === PERSONAL_CONTEXT_KEY && personalDataAvailable) ||
            (key === ACCOUNT_STATUS_KEY && statusAvailable)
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

/**
 * House style, enforced in code because prompt instructions alone drift.
 * Plain WhatsApp English: no dashes used as punctuation, no semicolons, no hyphenated
 * compounds, at most one emoji. Order ids and codes keep their hyphens.
 */
export function sanitizeOutgoing(text: string): string {
    let out = text;

    // Source keys are for grounding, never for the customer: "(user.status)", "[brand.pricing]".
    out = out
        .replace(/\s*[(\[](?:user\.(?:status|account)|faq:[\w.-]+|[a-z]+(?:_[a-z]+)*\.[a-z_]+)[)\]]/gi, '')
        .replace(/\b(?:user\.(?:status|account)|faq:[\w.-]+)\b/gi, '');

    // A dash between two small numbers is a range, not punctuation: "8-10 minutes" must not
    // become "8, 10 minutes". Bounded to short runs and fenced off from adjacent word
    // characters or hyphens so ids and dates (UV-ORD-20260901-00123, 2026-08-31) are left alone.
    out = out.replace(/(?<![\w-])(\d{1,4})\s*[\u2014\u2013-]\s*(\d{1,4})(?![\w-])/g, '$1 to $2');
    // Elsewhere an em/en dash reads as machine writing. A comma carries the same beat.
    out = out.replace(/\s*[\u2014\u2013]\s*/g, ', ');
    // Semicolons become full stops, and the next word starts a sentence.
    out = out.replace(/\s*;\s*/g, '. ');
    // Hyphenated compounds ("clinical-grade", "30-day") open up. Codes like UV-ORD-2026
    // are untouched because they carry digits or capitals across the hyphen.
    out = out.replace(/(?<=[a-z])-(?=[a-z])/g, ' ');
    out = out.replace(/(?<=\d)-(?=[a-z])/g, ' ');

    // Tidy what the substitutions can leave behind.
    out = out
        .replace(/,\s*,/g, ',')
        .replace(/,\s*\./g, '.')
        .replace(/\.\s*\./g, '.')
        .replace(/([,.])\s*([,.])/g, '$1')
        .replace(/[ \t]{2,}/g, ' ')
        .replace(/[ \t]+\n/g, '\n')
        .replace(/\n{3,}/g, '\n\n');

    // Capitalise after a full stop we introduced.
    out = out.replace(/([.!?]\s+)([a-z])/g, (_m, p, c) => p + c.toUpperCase());

    // Keep at most one emoji per message.
    let seen = 0;
    out = out.replace(/\p{Extended_Pictographic}(\u200d\p{Extended_Pictographic})*[\ufe0f\u20e3]?/gu, (m) =>
        ++seen === 1 ? m : ''
    );

    return out.replace(/[ \t]{2,}/g, ' ').trim();
}

/** Loose containment check so a follow-up already inside the reply is not repeated. */
export function alreadySaid(reply: string, followUp: string): boolean {
    const norm = (v: string) =>
        v.toLowerCase().replace(/[\u2018\u2019]/g, "'").replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
    const r = norm(reply);
    const f = norm(followUp);
    if (!f) return true;
    if (r.includes(f)) return true;
    // Also catch a near-repeat: same opening clause, e.g. "would you like a quick rundown…".
    const head = f.split(' ').slice(0, 6).join(' ');
    return head.length > 12 && r.includes(head);
}

async function handOff(
    conversationId: string,
    waPhoneNumber: string,
    reason: HandoffReason
): Promise<void> {
    await Promise.all([
        sendWhatsAppTextMessage(waPhoneNumber, sanitizeOutgoing(HANDOFF_REPLIES[reason]), false, {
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
            personalDataAvailable,
            ctx.statusAvailable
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

        // Only keys that were actually on offer this turn count. Anything else is dropped.
        const offeredKeys = new Set<string>(ctx.availableFiles.map((f) => f.key));
        const filesToSend = [...new Set(decision.sendFiles)].filter((k): k is SendableFileKey => offeredKeys.has(k));
        if (decision.sendFiles.length > filesToSend.length) {
            log('send_files_dropped', {
                conversationId: input.conversationId,
                asked: decision.sendFiles,
                offered: [...offeredKeys],
            });
        }

        if (filesToSend.length === 0 && replyPromisesAction(decision.reply)) {
            log('reply_promised_action_blocked', {
                conversationId: input.conversationId,
                preview: decision.reply.slice(0, 160),
            });
            await handOff(input.conversationId, input.waPhoneNumber, 'needs_human_action');
            return { handled: true };
        }

        const { followUp, rejected } = validateFollowUp(decision.followUp, personalDataAvailable);
        // The model often writes its follow-up into `reply` as well. Appending it then sent
        // the same question twice, which is what users saw.
        const duplicateFollowUp = followUp ? alreadySaid(decision.reply, followUp.text) : false;
        const composed =
            followUp && !duplicateFollowUp
                ? `${decision.reply}\n\n${followUp.text}`
                : decision.reply;
        const replyText = sanitizeOutgoing(composed);

        if (!replyText) {
            log('empty_after_sanitize', { conversationId: input.conversationId });
            await handOff(input.conversationId, input.waPhoneNumber, 'technical');
            return { handled: true };
        }

        const quickReplies = validateQuickReplies(decision.quickReplies, ctx.availableFiles.length > 0);
        if (quickReplies.length > 0) {
            await sendWhatsAppReplyButtons(
                input.waPhoneNumber,
                replyText,
                quickReplies.map((title, i) => ({ id: `uv_agent_${i}_${title.toLowerCase().replace(/[^a-z0-9]+/g, '_').slice(0, 24)}`, title })),
                undefined,
                { source: 'AUTOMATION' }
            );
        } else {
            await sendWhatsAppTextMessage(input.waPhoneNumber, replyText, false, {
                source: 'AUTOMATION',
            });
        }

        if (filesToSend.length > 0 && ctx.userId) {
            const outcome = await sendCustomerFiles({
                userId: ctx.userId,
                waPhoneNumber: input.waPhoneNumber,
                keys: filesToSend,
            });
            if (outcome.failed.length > 0) {
                log('send_files_failed', { conversationId: input.conversationId, ...outcome });
                await Promise.all([
                    sendWhatsAppTextMessage(
                        input.waPhoneNumber,
                        "I couldn't attach that just now. I've asked our team to send it to you directly.",
                        false,
                        { source: 'AUTOMATION' }
                    ),
                    createInboxItem({
                        conversationId: input.conversationId,
                        reason: 'ai_agent_file_send_failed',
                        priority: 'HIGH',
                    }),
                ]);
            } else {
                log('files_sent', { conversationId: input.conversationId, keys: outcome.sent });
            }
        }

        log('replied', {
            conversationId: input.conversationId,
            groundingKeys: grounding.valid,
            resultsReleased: ctx.resultsReleased,
            followUpProposed: decision.followUp?.text ?? null,
            followUpSent: followUp?.text ?? null,
            followUpRejectedFor: rejected,
            followUpDeduped: duplicateFollowUp,
            quickRepliesProposed: decision.quickReplies,
            quickRepliesSent: quickReplies,
            replyLen: replyText.length,
        });
        return { handled: true };
    } catch (error) {
        // An aborted fetch is the request exceeding getAgentTimeoutMs(), which used to look
        // identical to any other failure in the logs. Name it so slow replies stay visible.
        const timedOut =
            error instanceof Error && (error.name === 'AbortError' || /abort/i.test(error.message));
        logAppError(timedOut ? 'whatsapp.aiAgent.timeout' : 'whatsapp.aiAgent', error, {
            conversationId: input.conversationId,
            timeoutMs: getAgentTimeoutMs(),
        });
        log(timedOut ? 'timeout' : 'error', {
            conversationId: input.conversationId,
            timeoutMs: getAgentTimeoutMs(),
            error: String(error),
        });
        return { handled: false };
    }
}
