import { prisma } from '@/lib/prisma/db';
import type { WhatsAppFaqRule } from '@prisma/client';
import { countAutomationEventsInWindow, recordAutomationEvent } from '@/lib/whatsapp/journey/automationEvents';

const DEFAULT_OCCURRENCE_WINDOW_DAYS = 7;

export type KeywordEngineResult =
    | { matched: true; rule: WhatsAppFaqRule }
    | { matched: false };

const asStringArray = (value: unknown): string[] => (Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : []);

function phaseGateSatisfied(rule: WhatsAppFaqRule, phase: number): boolean {
    if (rule.phaseMin != null && phase < rule.phaseMin) return false;
    if (rule.phaseMax != null && phase > rule.phaseMax) return false;
    return true;
}

function keywordsMatch(rule: WhatsAppFaqRule, normalizedText: string): boolean {
    const keywords = asStringArray(rule.keywords);
    if (keywords.length === 0) return false;
    if (!keywords.some((kw) => normalizedText.includes(kw.toLowerCase()))) return false;

    const excludeKeywords = asStringArray(rule.excludeKeywords);
    if (excludeKeywords.some((kw) => normalizedText.includes(kw.toLowerCase()))) return false;

    return true;
}

async function frequencyGateSatisfied(rule: WhatsAppFaqRule, conversationId: string): Promise<boolean> {
    if (rule.minOccurrenceInWindow == null) return true;
    const eventKey = rule.groupKey ?? rule.key;
    const windowDays = rule.occurrenceWindowDays ?? DEFAULT_OCCURRENCE_WINDOW_DAYS;
    const priorCount = await countAutomationEventsInWindow(conversationId, eventKey, windowDays);
    return priorCount >= rule.minOccurrenceInWindow;
}

async function findFirstMatch(
    rules: WhatsAppFaqRule[],
    conversationId: string,
    phase: number,
    normalizedText: string
): Promise<WhatsAppFaqRule | null> {
    for (const rule of rules) {
        if (!keywordsMatch(rule, normalizedText)) continue;
        if (!phaseGateSatisfied(rule, phase)) continue;
        if (!(await frequencyGateSatisfied(rule, conversationId))) continue;
        return rule;
    }
    return null;
}

const log = (tag: string, data?: Record<string, unknown>) =>
    console.log(`[whatsapp:keyword:${tag}]`, JSON.stringify(data ?? {}, null, 2));

/**
 * Part 1 of the journey spec — pure keyword matching, no LLM involved.
 * Escalation rules are always checked before FAQ rules, regardless of each rule's `order`.
 */
export async function evaluateIncomingMessage(input: {
    conversationId: string;
    phase: number;
    text: string;
}): Promise<KeywordEngineResult> {
    const normalizedText = input.text.trim().toLowerCase();
    if (!normalizedText) return { matched: false };

    const [escalationRules, faqRules] = await Promise.all([
        prisma.whatsAppFaqRule.findMany({ where: { category: 'ESCALATION', isActive: true }, orderBy: { order: 'asc' } }),
        prisma.whatsAppFaqRule.findMany({ where: { category: 'FAQ', isActive: true }, orderBy: { order: 'asc' } }),
    ]);

    log('scan', { conversationId: input.conversationId, phase: input.phase, text: normalizedText, escalationRules: escalationRules.length, faqRules: faqRules.length });

    const escalationMatch = await findFirstMatch(escalationRules, input.conversationId, input.phase, normalizedText);
    const rule = escalationMatch ?? (await findFirstMatch(faqRules, input.conversationId, input.phase, normalizedText));

    if (!rule) {
        log('no_match', { conversationId: input.conversationId, text: normalizedText });
        return { matched: false };
    }

    log('match', { conversationId: input.conversationId, ruleKey: rule.key, category: rule.category });
    await recordAutomationEvent(input.conversationId, rule.groupKey ?? rule.key);
    return { matched: true, rule };
}
