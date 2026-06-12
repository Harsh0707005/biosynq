import { chatWithIPD, type ChatHistoryMessage } from '@/lib/ipd/modifyIPDWithChat';
import type { IPDSection } from '@/lib/ipd/generateIPD';
import {
    calculateDynamicPricing,
    mergeLlmPricingWithDynamicBreakdown,
    type DynamicStackItem,
} from '@/lib/pricing/dynamicPricing';
import { enrichStack } from '@/lib/stack-generation/enrichStackSkuServer';
import { normalizeDurationWeeks } from '@/lib/stack-generation/stackDuration';

export interface IPDStackState {
    mandatory: unknown[];
    optional: unknown[];
}

export interface IPDAgentState {
    sections: IPDSection[];
    stack: IPDStackState;
    pricing: Record<string, unknown> | null;
}

export interface IPDAgentEditResult {
    mode: 'edit';
    reply: string;
    sections: IPDSection[];
    stack: IPDStackState;
    pricing: Record<string, unknown> | null;
    summary: string;
    stackChanged: boolean;
    sectionsChanged: boolean;
    pricingChanged: boolean;
}

export interface IPDAgentAnswerResult {
    mode: 'answer';
    reply: string;
}

export type IPDAgentChatResult = IPDAgentAnswerResult | IPDAgentEditResult;

function norm(s: string): string {
    return s.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function itemLabel(item: unknown): string {
    if (!item || typeof item !== 'object') return '';
    const o = item as Record<string, unknown>;
    return String(o.name ?? o.displayName ?? o.skuCode ?? '');
}

/** Deterministic remove/add when the user names a supplement explicitly. */
export function applyDeterministicStackEdits(
    message: string,
    stack: IPDStackState,
): { stack: IPDStackState; removed: string[] } | null {
    const lower = message.toLowerCase();
    if (!/\b(remove|delete|drop|exclude|take out)\b/.test(lower)) return null;

    let target = '';
    const quoted = message.match(/\bremove\s+["']([^"']+)["']/i);
    if (quoted) {
        target = quoted[1].trim();
    } else {
        const fromMatch = message.match(/\bremove\s+(.+?)\s+from\b/i);
        if (fromMatch) target = fromMatch[1].trim();
        else {
            const bare = message.match(/\bremove\s+(.+?)(?:\.|$)/i);
            if (bare) target = bare[1].trim();
        }
    }
    if (!target || target.length < 3) return null;

    const targetNorm = norm(target);
    const removed: string[] = [];

    const filterList = (arr: unknown[]) =>
        arr.filter((item) => {
            const name = itemLabel(item);
            const nameNorm = norm(name);
            const matches =
                nameNorm.includes(targetNorm) ||
                targetNorm.includes(nameNorm) ||
                nameNorm.includes(targetNorm.slice(0, Math.min(12, targetNorm.length)));
            if (matches) removed.push(name);
            return !matches;
        });

    const mandatory = filterList(stack.mandatory);
    const optional = filterList(stack.optional);

    if (removed.length === 0) return null;

    return {
        stack: { mandatory, optional },
        removed,
    };
}

function stackToDynamicItems(stack: IPDStackState): DynamicStackItem[] {
    return [...stack.mandatory, ...stack.optional].map((item) => {
        const o = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
        return {
            skuCode: String(o.skuCode ?? ''),
            name: String(o.name ?? o.displayName ?? o.skuCode ?? ''),
            category: o.category as string | undefined,
            dosagePerDay: (o.dosagePerDay ?? o.dosage) as string | undefined,
            durationWeeks:
                o.durationWeeks != null ? normalizeDurationWeeks(o.durationWeeks) : undefined,
        };
    });
}

export function recalculatePricingForStack(
    stack: IPDStackState,
    previousPricing: Record<string, unknown> | null,
): Record<string, unknown> | null {
    const items = stackToDynamicItems(stack);
    if (items.length === 0) return previousPricing;
    const dyn = calculateDynamicPricing(items);
    return mergeLlmPricingWithDynamicBreakdown(stack, {
        ...(previousPricing ?? {}),
        ...dyn,
        finalMRP: dyn.finalMRP,
        price: dyn.finalMRP,
    } as Record<string, unknown>);
}

function sectionsFingerprint(sections: IPDSection[]): string {
    try {
        return JSON.stringify(sections);
    } catch {
        return '';
    }
}

function normalizeStack(raw: unknown): IPDStackState | null {
    if (!raw || typeof raw !== 'object') return null;
    const o = raw as Record<string, unknown>;
    return enrichStack({
        mandatory: Array.isArray(o.mandatory) ? o.mandatory : [],
        optional: Array.isArray(o.optional) ? o.optional : [],
    });
}

function normalizeStackFromLlm(raw: unknown, fallback: IPDStackState): IPDStackState {
    const parsed = normalizeStack(raw);
    if (!parsed) return enrichStack(fallback);
    return parsed;
}

export async function runIPDChat(input: {
    state: IPDAgentState;
    userMessage: string;
    history?: ChatHistoryMessage[];
    provider?: 'openai' | 'claude';
    context?: Record<string, unknown>;
    bloodReportText?: string | null;
}): Promise<IPDAgentChatResult | null> {
    const deterministic = applyDeterministicStackEdits(
        input.userMessage,
        input.state.stack,
    );

    const llmResult = await chatWithIPD({
        sections: input.state.sections,
        stack: deterministic?.stack ?? input.state.stack,
        pricing: input.state.pricing,
        userMessage: input.userMessage,
        history: input.history,
        provider: input.provider,
        context: input.context,
        bloodReportText: input.bloodReportText,
    });

    if (!llmResult) {
        if (!deterministic) return null;
        return runIPDAgentEditFromDeterministic(input, deterministic, 'Removed from stack.');
    }

    if (llmResult.mode === 'answer') {
        if (deterministic) {
            return runIPDAgentEditFromDeterministic(
                input,
                deterministic,
                `${llmResult.reply}\n\n(Also applied stack removal: ${deterministic.removed.join(', ')}.)`,
            );
        }
        return { mode: 'answer', reply: llmResult.reply };
    }

    const editResult = await runIPDAgentEditFromLlm(input, llmResult, deterministic);

    // If the LLM made no detectable changes but the user clearly asked for an edit,
    // log a warning so it shows up in server logs for debugging.
    if (editResult && !editResult.stackChanged && !editResult.sectionsChanged && !editResult.pricingChanged) {
        const lc = input.userMessage.toLowerCase();
        const isEditIntent = /\b(remove|add|delete|change|update|replace|rewrite|edit|set|increase|decrease|include|exclude|modify|fix|drop|swap)\b/.test(lc);
        if (isEditIntent) {
            console.warn('[runIPDChat] Edit intent detected but no changes produced. Message:', input.userMessage);
        }
    }

    return editResult;
}

function runIPDAgentEditFromDeterministic(
    input: { state: IPDAgentState },
    deterministic: { stack: IPDStackState; removed: string[] },
    reply: string,
): IPDAgentEditResult {
    const stack = enrichStack(deterministic.stack);
    const pricing = recalculatePricingForStack(stack, input.state.pricing);
    const beforeStackFp = JSON.stringify(input.state.stack);
    const stackChanged = JSON.stringify(stack) !== beforeStackFp;
    const pricingChanged = JSON.stringify(pricing ?? {}) !== JSON.stringify(input.state.pricing ?? {});

    return {
        mode: 'edit',
        reply,
        sections: input.state.sections,
        stack,
        pricing,
        summary: `Removed from stack: ${deterministic.removed.join(', ')}.`,
        stackChanged,
        sectionsChanged: false,
        pricingChanged,
    };
}

async function runIPDAgentEditFromLlm(
    input: {
        state: IPDAgentState;
        userMessage: string;
        provider?: 'openai' | 'claude';
    },
    llmResult: { reply: string; sections?: IPDSection[]; stack?: IPDStackState; pricing?: Record<string, unknown> | null; summary?: string },
    presetDeterministic?: { stack: IPDStackState; removed: string[] } | null,
): Promise<IPDAgentEditResult | null> {
    const beforeSectionsFp = sectionsFingerprint(input.state.sections);
    const beforeStackFp = JSON.stringify(input.state.stack);
    const beforePricingFp = JSON.stringify(input.state.pricing ?? {});

    let stack = {
        mandatory: [...input.state.stack.mandatory],
        optional: [...input.state.stack.optional],
    };
    let sections = llmResult.sections ?? input.state.sections;
    let pricing = input.state.pricing;
    const summaryParts: string[] = [];

    const deterministic = presetDeterministic ?? applyDeterministicStackEdits(input.userMessage, stack);
    if (deterministic) {
        stack = deterministic.stack;
        summaryParts.push(`Removed from stack: ${deterministic.removed.join(', ')}.`);
        pricing = recalculatePricingForStack(stack, pricing);
    }

    // Apply LLM stack changes on top of (or instead of) deterministic ones
    if (llmResult.stack) {
        stack = normalizeStackFromLlm(llmResult.stack, stack);
    }

    if (llmResult.summary) summaryParts.push(llmResult.summary);
    else summaryParts.push(llmResult.reply);

    if (JSON.stringify(stack) !== beforeStackFp) {
        pricing = recalculatePricingForStack(stack, pricing);
    }

    const stackChanged = JSON.stringify(stack) !== beforeStackFp;
    const sectionsChanged = sectionsFingerprint(sections) !== beforeSectionsFp;
    const pricingChanged = JSON.stringify(pricing ?? {}) !== beforePricingFp;

    stack = enrichStack(stack);

    if (!stackChanged && !sectionsChanged && !pricingChanged) {
        return {
            mode: 'edit',
            reply: llmResult.reply,
            sections,
            stack,
            pricing,
            summary: summaryParts.filter(Boolean).join(' ') || llmResult.reply,
            stackChanged: false,
            sectionsChanged: false,
            pricingChanged: false,
        };
    }

    const summary =
        summaryParts.filter(Boolean).join(' ') ||
        'IPD updated per your request.';

    return {
        mode: 'edit',
        reply: llmResult.reply,
        sections,
        stack,
        pricing,
        summary,
        stackChanged,
        sectionsChanged,
        pricingChanged,
    };
}

/** @deprecated Use runIPDChat */
export async function runIPDAgentEdit(input: {
    state: IPDAgentState;
    userMessage: string;
    history?: ChatHistoryMessage[];
    provider?: 'openai' | 'claude';
}): Promise<IPDAgentEditResult | null> {
    const result = await runIPDChat(input);
    if (!result || result.mode !== 'edit') return null;
    return result;
}
