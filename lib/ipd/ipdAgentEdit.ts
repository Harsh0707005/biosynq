import { modifyIPDWithChat, type ChatHistoryMessage } from '@/lib/ipd/modifyIPDWithChat';
import type { IPDSection } from '@/lib/ipd/generateIPD';
import {
    calculateDynamicPricing,
    mergeLlmPricingWithDynamicBreakdown,
    type DynamicStackItem,
} from '@/lib/pricing/dynamicPricing';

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
    sections: IPDSection[];
    stack: IPDStackState;
    pricing: Record<string, unknown> | null;
    summary: string;
    stackChanged: boolean;
    sectionsChanged: boolean;
    pricingChanged: boolean;
}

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
            durationWeeks: o.durationWeeks as number | undefined,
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
    return {
        mandatory: Array.isArray(o.mandatory) ? o.mandatory : [],
        optional: Array.isArray(o.optional) ? o.optional : [],
    };
}

function normalizeStackFromLlm(raw: unknown, fallback: IPDStackState): IPDStackState {
    const parsed = normalizeStack(raw);
    if (!parsed) return fallback;
    return parsed;
}

export async function runIPDAgentEdit(input: {
    state: IPDAgentState;
    userMessage: string;
    history?: ChatHistoryMessage[];
    provider?: 'openai' | 'claude';
}): Promise<IPDAgentEditResult | null> {
    const beforeSectionsFp = sectionsFingerprint(input.state.sections);
    const beforeStackFp = JSON.stringify(input.state.stack);
    const beforePricingFp = JSON.stringify(input.state.pricing ?? {});

    let stack = {
        mandatory: [...input.state.stack.mandatory],
        optional: [...input.state.stack.optional],
    };
    let sections = input.state.sections;
    let pricing = input.state.pricing;
    const summaryParts: string[] = [];

    const deterministic = applyDeterministicStackEdits(input.userMessage, stack);
    const stackAfterDeterministic = deterministic ? deterministic.stack : stack;
    if (deterministic) {
        stack = stackAfterDeterministic;
        summaryParts.push(`Removed from stack: ${deterministic.removed.join(', ')}.`);
        pricing = recalculatePricingForStack(stack, pricing);
    }

    const llmResult = await modifyIPDWithChat({
        sections,
        stack: stackAfterDeterministic,
        pricing,
        userMessage: input.userMessage,
        history: input.history,
        provider: input.provider,
    });

    if (llmResult) {
        sections = llmResult.sections;
        // Keep deterministic stack edits authoritative (LLM may hallucinate re-adding SKUs)
        if (!deterministic && llmResult.stack) {
            stack = normalizeStackFromLlm(llmResult.stack, stack);
        } else {
            stack = stackAfterDeterministic;
        }
        if (llmResult.pricing && !deterministic) {
            pricing = llmResult.pricing;
        }
        summaryParts.push(llmResult.summary);
    } else if (!deterministic) {
        return null;
    }

    // Always recalc pricing when stack changed vs input
    if (JSON.stringify(stack) !== beforeStackFp) {
        pricing = recalculatePricingForStack(stack, pricing);
    }

    const stackChanged = JSON.stringify(stack) !== beforeStackFp;
    const sectionsChanged = sectionsFingerprint(sections) !== beforeSectionsFp;
    const pricingChanged = JSON.stringify(pricing ?? {}) !== beforePricingFp;

    if (!stackChanged && !sectionsChanged && !pricingChanged) {
        return null;
    }

    const summary =
        summaryParts.filter(Boolean).join(' ') ||
        'IPD updated per your request.';

    return {
        sections,
        stack,
        pricing,
        summary,
        stackChanged,
        sectionsChanged,
        pricingChanged,
    };
}
