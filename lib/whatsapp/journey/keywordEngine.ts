import { prisma } from '@/lib/prisma/db';
import type { WhatsAppFaqRule } from '@prisma/client';
import { countAutomationEventsInWindow, recordAutomationEvent } from '@/lib/whatsapp/journey/automationEvents';

const DEFAULT_OCCURRENCE_WINDOW_DAYS = 7;

export type KeywordEngineResult =
    | { matched: true; rule: WhatsAppFaqRule }
    | { matched: false };

const asStringArray = (value: unknown): string[] => (Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : []);

function countMatchingKeywords(rule: WhatsAppFaqRule, normalizedText: string): number {
    const keywords = asStringArray(rule.keywords);
    return keywords.filter((kw) => normalizedText.includes(kw.toLowerCase())).length;
}

function keywordsMatch(rule: WhatsAppFaqRule, normalizedText: string): boolean {
    if (countMatchingKeywords(rule, normalizedText) === 0) return false;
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

/** Returns the rule whose keywords have the most matches in the message text. */
async function findBestMatch(
    rules: WhatsAppFaqRule[],
    conversationId: string,
    normalizedText: string
): Promise<WhatsAppFaqRule | null> {
    let bestRule: WhatsAppFaqRule | null = null;
    let bestCount = 0;

    for (const rule of rules) {
        if (!keywordsMatch(rule, normalizedText)) continue;
        if (!(await frequencyGateSatisfied(rule, conversationId))) continue;
        const count = countMatchingKeywords(rule, normalizedText);
        if (count > bestCount) {
            bestCount = count;
            bestRule = rule;
        }
    }
    return bestRule;
}

const log = (tag: string, data?: Record<string, unknown>) =>
    console.log(`[whatsapp:keyword:${tag}]`, JSON.stringify(data ?? {}, null, 2));

/**
 * Keyword matching — no LLM involved.
 * Escalation rules are always preferred over FAQ rules.
 * Among rules of the same category, the one matching the most keywords wins.
 */
export async function evaluateIncomingMessage(input: {
    conversationId: string;
    text: string;
}): Promise<KeywordEngineResult> {
    const normalizedText = input.text.trim().toLowerCase();
    if (!normalizedText) return { matched: false };

    const [escalationRules, faqRules] = await Promise.all([
        prisma.whatsAppFaqRule.findMany({ where: { category: 'ESCALATION', isActive: true } }),
        prisma.whatsAppFaqRule.findMany({ where: { category: 'FAQ', isActive: true } }),
    ]);

    log('scan', { conversationId: input.conversationId, text: normalizedText, escalationRules: escalationRules.length, faqRules: faqRules.length });

    const escalationMatch = await findBestMatch(escalationRules, input.conversationId, normalizedText);
    const rule = escalationMatch ?? (await findBestMatch(faqRules, input.conversationId, normalizedText));

    if (!rule) {
        log('no_match', { conversationId: input.conversationId, text: normalizedText });
        return { matched: false };
    }

    log('match', { conversationId: input.conversationId, ruleKey: rule.key, category: rule.category });
    await recordAutomationEvent(input.conversationId, rule.groupKey ?? rule.key);
    return { matched: true, rule };
}
