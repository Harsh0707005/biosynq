import { callResponsesApi } from '@/lib/openai/responsesApi';
import { callAnthropicMessages } from '@/lib/anthropic/messagesApi';
import type { IPDSection } from '@/lib/ipd/generateIPD';
import type { IPDStackState } from '@/lib/ipd/ipdAgentEdit';
import { enrichStack } from '@/lib/stack-generation/enrichStackSkuServer';

const OPENAI_MODEL = process.env.OPENAI_FINAL_MODEL || 'gpt-5-mini-2025-08-07';
const CLAUDE_MODEL = 'claude-sonnet-4-6';

export interface ChatHistoryMessage {
    role: 'user' | 'assistant';
    content: string;
}

export interface ModifyIPDChatInput {
    sections: IPDSection[];
    stack: IPDStackState;
    pricing: Record<string, unknown> | null;
    userMessage: string;
    history?: ChatHistoryMessage[];
    provider?: 'openai' | 'claude';
    /** Optional context shown to the model (patient name, IPD state, etc.) */
    context?: Record<string, unknown>;
    /** Faithful LLM transcription of the patient's blood report, if available. */
    bloodReportText?: string | null;
}

export type IPDChatMode = 'answer' | 'edit';

export interface IPDChatResult {
    mode: IPDChatMode;
    reply: string;
    sections?: IPDSection[];
    stack?: IPDStackState;
    pricing?: Record<string, unknown> | null;
    summary?: string;
}

/** @deprecated Use IPDChatResult */
export interface ModifyIPDChatResult {
    sections: IPDSection[];
    stack?: IPDStackState;
    pricing?: Record<string, unknown> | null;
    summary: string;
}

/**
 * Robust JSON extractor. Tries in order:
 * 1. Direct JSON.parse
 * 2. Strip markdown fences (```json ... ``` or ``` ... ```) then parse
 * 3. Grab the outermost {...} via balanced-brace scan then parse
 */
const parseJsonSafely = <T>(value: string): T | null => {
    const attempts: string[] = [value];

    // Strip markdown code fences
    const fenceStripped = value
        .replace(/^```(?:json)?\s*/im, '')
        .replace(/\s*```\s*$/im, '')
        .trim();
    if (fenceStripped !== value) attempts.push(fenceStripped);

    // Extract outermost {...} via balanced brace scan
    const start = value.indexOf('{');
    if (start !== -1) {
        let depth = 0;
        let end = -1;
        for (let i = start; i < value.length; i++) {
            if (value[i] === '{') depth++;
            else if (value[i] === '}') {
                depth--;
                if (depth === 0) { end = i; break; }
            }
        }
        if (end !== -1) attempts.push(value.slice(start, end + 1));
    }

    for (const attempt of attempts) {
        try {
            return JSON.parse(attempt) as T;
        } catch {
            // try next
        }
    }
    return null;
};

function normalizeSections(raw: unknown, fallback: IPDSection[]): IPDSection[] {
    if (!Array.isArray(raw)) return fallback;
    const out: IPDSection[] = [];
    for (const item of raw) {
        if (!item || typeof item !== 'object') continue;
        const o = item as Record<string, unknown>;
        const sectionNumber = Number(o.sectionNumber);
        const title = typeof o.title === 'string' ? o.title : '';
        const content = typeof o.content === 'string' ? o.content : '';
        if (!Number.isFinite(sectionNumber) || !title) continue;
        out.push({
            sectionNumber,
            title,
            content,
            ...(typeof o.sealedInternalBlock === 'string' && o.sealedInternalBlock
                ? { sealedInternalBlock: o.sealedInternalBlock }
                : {}),
        });
    }
    return out.length > 0 ? out.sort((a, b) => a.sectionNumber - b.sectionNumber) : fallback;
}

function normalizeStack(raw: unknown, fallback: IPDStackState): IPDStackState {
    if (!raw || typeof raw !== 'object') {
        return enrichStack(fallback);
    }
    const s = raw as Record<string, unknown>;
    return enrichStack({
        mandatory: Array.isArray(s.mandatory) ? s.mandatory : fallback.mandatory,
        optional: Array.isArray(s.optional) ? s.optional : fallback.optional,
    });
}

const SYSTEM_PROMPT = `You are the UVERAA IPD assistant for admins managing a patient's Individualized Protocol Document (IPD).

CRITICAL: Output ONLY a raw JSON object. No markdown fences, no code blocks, no prose before or after. The very first character of your response must be "{" and the very last must be "}".

You have exactly TWO modes:

MODE "answer":
- Use ONLY when the user is asking a question or requesting information (no changes to data).
- Examples: "What is section 5 about?", "Explain the pricing", "How many mandatory supplements?"
- Omit sections/stack/pricing in the response.

MODE "edit":
- Use when the user asks to change, add, remove, update, rewrite, replace, or modify ANYTHING.
- Trigger words that ALWAYS require edit mode: remove, add, delete, change, update, replace, rewrite, edit, set, increase, decrease, include, exclude, modify, fix, put, take out, drop, swap.
- Apply precise edits. Return the COMPLETE sections array and full stack object with ALL changes applied.
- When editing supplements (add/remove/change): update stack.mandatory and stack.optional. Each durationWeeks must be 1–4 (Uveraa month = 30 days, durationWeeks=4).
- When removing or adding a supplement: also update any ipdSection HTML that mentions that product.
- NEVER return "answer" mode when the user asked for a change.

JSON schema (all fields):
{
  "mode": "answer" or "edit",
  "reply": "Short confirmation message for the admin (required in both modes)",
  "sections": [ { "sectionNumber": N, "title": "...", "content": "..." }, ... ],
  "stack": { "mandatory": [ ... ], "optional": [ ... ] },
  "pricing": { ... },
  "summary": "One-line edit summary (edit mode only)"
}

In answer mode: sections, stack, pricing may be omitted.
In edit mode: sections and stack are REQUIRED and must be complete (all items, not just changed ones).`;

function buildUserPayload(input: ModifyIPDChatInput): string {
    const historyBlock =
        input.history && input.history.length > 0
            ? `\n\nPrior conversation:\n${input.history
                  .slice(-8)
                  .map((m) => `${m.role.toUpperCase()}: ${m.content}`)
                  .join('\n')}`
            : '';

    const contextBlock =
        input.context && Object.keys(input.context).length > 0
            ? `\n\nDocument context:\n${JSON.stringify(input.context, null, 2)}`
            : '';

    const bloodBlock = input.bloodReportText?.trim()
        ? `\n\nBlood report (full transcription — use for lab-related answers and section 02 edits):\n${input.bloodReportText.trim()}`
        : '';

    return `${historyBlock}${contextBlock}${bloodBlock}

Current stack (authoritative for supplement table):
${JSON.stringify(input.stack, null, 2)}

Current pricing:
${JSON.stringify(input.pricing ?? {}, null, 2)}

Current ipdSections:
${JSON.stringify(input.sections, null, 2)}

Admin message: ${input.userMessage}

Remember: output ONLY valid JSON starting with "{".`;
}

export async function chatWithIPD(input: ModifyIPDChatInput): Promise<IPDChatResult | null> {
    if (!input.sections.length || !input.userMessage.trim()) return null;

    const provider = input.provider ?? 'openai';
    const userText = buildUserPayload(input);

    let raw: string | null = null;
    if (provider === 'claude') {
        raw = await callAnthropicMessages({
            model: CLAUDE_MODEL,
            system: SYSTEM_PROMPT,
            userText,
            maxTokens: 16384,
        });
    } else {
        raw = await callResponsesApi({
            model: OPENAI_MODEL,
            instructions: SYSTEM_PROMPT,
            userText,
            jsonObject: true,
        });
    }

    if (!raw) return null;

    const parsed = parseJsonSafely<Record<string, unknown>>(raw);

    if (!parsed || typeof parsed !== 'object') {
        console.error('[chatWithIPD] Failed to parse LLM response as JSON. Raw (first 500):', raw.slice(0, 500));
        return null;
    }

    // Case-insensitive mode check
    const mode: IPDChatMode =
        typeof parsed.mode === 'string' && parsed.mode.toLowerCase() === 'edit' ? 'edit' : 'answer';

    // Use fallback reply so we never abort due to a missing/empty reply field
    const reply =
        typeof parsed.reply === 'string' && parsed.reply.trim()
            ? parsed.reply.trim()
            : typeof parsed.summary === 'string' && parsed.summary.trim()
            ? parsed.summary.trim()
            : mode === 'edit' ? 'IPD updated.' : 'Done.';

    if (mode === 'answer') {
        return { mode: 'answer', reply };
    }

    // Accept either "sections" or "ipdSections" key from the LLM
    const rawSections = Array.isArray(parsed.sections)
        ? parsed.sections
        : Array.isArray(parsed.ipdSections)
        ? parsed.ipdSections
        : null;

    const sections = normalizeSections(rawSections, input.sections);
    const stack = normalizeStack(parsed.stack, input.stack);
    const pricing =
        parsed.pricing && typeof parsed.pricing === 'object'
            ? (parsed.pricing as Record<string, unknown>)
            : undefined;

    // If LLM said "edit" but returned neither sections nor stack, log a warning
    if (!rawSections && !parsed.stack) {
        console.warn('[chatWithIPD] mode=edit but no sections or stack in response. Raw (first 500):', raw.slice(0, 500));
    }

    return {
        mode: 'edit',
        reply,
        sections,
        stack,
        pricing,
        summary:
            typeof parsed.summary === 'string' && parsed.summary.trim()
                ? parsed.summary.trim()
                : undefined,
    };
}

/** @deprecated Use chatWithIPD */
export async function modifyIPDWithChat(input: ModifyIPDChatInput): Promise<ModifyIPDChatResult | null> {
    const result = await chatWithIPD(input);
    if (!result || result.mode !== 'edit' || !result.sections) return null;
    return {
        sections: result.sections,
        stack: result.stack,
        pricing: result.pricing,
        summary: result.summary ?? result.reply,
    };
}
