import { callResponsesApi } from '@/lib/openai/responsesApi';
import { callAnthropicMessages } from '@/lib/anthropic/messagesApi';
import type { IPDSection } from '@/lib/ipd/generateIPD';
import type { IPDStackState } from '@/lib/ipd/ipdAgentEdit';

const OPENAI_MODEL = process.env.OPENAI_FINAL_MODEL || 'gpt-5-mini-2025-08-07';
const CLAUDE_MODEL = 'claude-haiku-4-5-20251001';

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
}

export interface ModifyIPDChatResult {
    sections: IPDSection[];
    stack?: IPDStackState;
    pricing?: Record<string, unknown> | null;
    summary: string;
}

const parseJsonSafely = <T>(value: string): T | null => {
    try {
        return JSON.parse(value) as T;
    } catch {
        /* empty */
    }
    const block = value.match(/\{[\s\S]*\}/);
    if (!block) return null;
    try {
        return JSON.parse(block[0]) as T;
    } catch {
        return null;
    }
};

function normalizeSections(raw: unknown): IPDSection[] | null {
    if (!Array.isArray(raw)) return null;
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
    return out.length > 0 ? out.sort((a, b) => a.sectionNumber - b.sectionNumber) : null;
}

const SYSTEM_PROMPT = `You are the UVERAA IPD editing agent. You receive the full IPD document state and an admin instruction.

CRITICAL — Admin UI data sources:
- "Personalized Supplement Stack & Dosages" (sections 07–08 in admin view) renders from stack.mandatory / stack.optional JSON — NOT from HTML alone.
- Pricing blocks render from the pricing JSON object.
- Patient-facing narrative sections render from ipdSections[].content HTML.

When removing or adding supplements:
1. Update stack.mandatory and/or stack.optional (remove matching SKU objects entirely).
2. Update ALL ipdSections whose content mentions that product (stack, daily protocol, journey, plan investment, month previews, ESI).
3. Update pricing narrative fields if present; numeric pricing may be recalculated server-side from stack.

Rules:
- Apply ONLY requested changes; preserve everything else.
- Return ALL ipdSections (same sectionNumber values unless user asks to reorder).
- Return the full updated stack object.
- Output valid JSON only.`;

function buildUserPayload(input: ModifyIPDChatInput): string {
    const historyBlock =
        input.history && input.history.length > 0
            ? `\n\nPrior conversation:\n${input.history
                  .slice(-8)
                  .map((m) => `${m.role.toUpperCase()}: ${m.content}`)
                  .join('\n')}`
            : '';

    return `${historyBlock}

Current stack (authoritative for supplement table):
${JSON.stringify(input.stack, null, 2)}

Current pricing:
${JSON.stringify(input.pricing ?? {}, null, 2)}

Current ipdSections:
${JSON.stringify(input.sections, null, 2)}

Admin request:
${input.userMessage}

Respond with JSON:
{
  "sections": [ { "sectionNumber": 1, "title": "...", "content": "<p>...</p>", "sealedInternalBlock": "..." } ],
  "stack": { "mandatory": [ ... ], "optional": [ ... ] },
  "pricing": { ... },
  "summary": "One sentence describing what you changed"
}`;
}

export async function modifyIPDWithChat(input: ModifyIPDChatInput): Promise<ModifyIPDChatResult | null> {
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

    const parsed = parseJsonSafely<{
        sections?: unknown;
        stack?: unknown;
        pricing?: unknown;
        summary?: string;
    }>(raw);
    const sections = normalizeSections(parsed?.sections);
    if (!sections) return null;

    let stack: IPDStackState | undefined;
    if (parsed?.stack && typeof parsed.stack === 'object') {
        const s = parsed.stack as Record<string, unknown>;
        stack = {
            mandatory: Array.isArray(s.mandatory) ? s.mandatory : input.stack.mandatory,
            optional: Array.isArray(s.optional) ? s.optional : input.stack.optional,
        };
    }

    const pricing =
        parsed?.pricing && typeof parsed.pricing === 'object'
            ? (parsed.pricing as Record<string, unknown>)
            : undefined;

    return {
        sections,
        stack,
        pricing,
        summary:
            typeof parsed?.summary === 'string' && parsed.summary.trim()
                ? parsed.summary.trim()
                : 'IPD updated per your request.',
    };
}
