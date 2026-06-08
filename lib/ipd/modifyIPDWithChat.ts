import { callResponsesApi } from '@/lib/openai/responsesApi';
import { callAnthropicMessages } from '@/lib/anthropic/messagesApi';
import type { IPDSection } from '@/lib/ipd/generateIPD';
import type { IPDStackState } from '@/lib/ipd/ipdAgentEdit';
import { enrichStack } from '@/lib/stack-generation/enrichStackSkuServer';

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

const SYSTEM_PROMPT = `You are the UVERAA IPD assistant for admins reviewing a patient Individualized Protocol Document (IPD).

You support TWO modes. Choose based on the latest user message:

MODE: answer
- Use when the user asks questions, wants explanations, summaries, or lookups.
- Examples: "What is section 5 about?", "Explain the pricing", "Which supplements are mandatory?", "What tier is this patient?"
- Read the provided stack, pricing, and ipdSections. Answer clearly in plain language.
- Reference section numbers and titles when relevant.
- Do NOT change any IPD data in answer mode.

MODE: edit
- Use ONLY when the user explicitly requests a change to the IPD.
- Examples: "Remove zinc", "Rewrite section 3 to be simpler", "Add a note about vitamin D in section 2"
- Apply minimal, precise edits. Preserve everything not requested.
- When editing supplements: update stack.mandatory / stack.optional (authoritative for the supplement table in admin UI, NOT HTML alone). Each SKU durationWeeks must be 1–4. Uveraa month = 30 days (durationWeeks=4 → 30 days, never 28).
- When removing/adding supplements: also update every ipdSection whose HTML mentions that product.
- Return the full stack and all ipdSections after edits.

DATA SOURCES (admin UI):
- Supplement table (sections 07–08): stack.mandatory / stack.optional JSON
- Pricing blocks: pricing JSON (finalMRP, tier, CBV, etc.)
- Patient-facing narrative: ipdSections[].content HTML
- Blood report transcription (when provided): authoritative lab values and markers from the patient's uploaded blood work. Use it when answering lab questions or editing section 02 (Blood Work Analysis).

Output STRICT JSON only:
{
  "mode": "answer" | "edit",
  "reply": "Message shown to the admin. Required. In answer mode: your full explanation. In edit mode: brief confirmation of what you changed.",
  "sections": [ ... ],
  "stack": { "mandatory": [ ... ], "optional": [ ... ] },
  "pricing": { ... },
  "summary": "One-line edit summary (edit mode only, optional)"
}

Rules:
- If the user only asks a question, mode MUST be "answer" and omit sections/stack/pricing (or leave them unchanged — they are ignored).
- If mode is "edit", include complete sections array and full stack object.
- When unsure, prefer "answer" over making unsolicited edits.`;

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

Admin message:
${input.userMessage}`;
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

    const parsed = parseJsonSafely<{
        mode?: string;
        reply?: string;
        sections?: unknown;
        stack?: unknown;
        pricing?: unknown;
        summary?: string;
    }>(raw);

    const reply =
        typeof parsed?.reply === 'string' && parsed.reply.trim()
            ? parsed.reply.trim()
            : null;
    if (!reply) return null;

    const mode: IPDChatMode = parsed?.mode === 'edit' ? 'edit' : 'answer';

    if (mode === 'answer') {
        return { mode: 'answer', reply };
    }

    const sections = normalizeSections(parsed?.sections, input.sections);
    const stack = normalizeStack(parsed?.stack, input.stack);
    const pricing =
        parsed?.pricing && typeof parsed.pricing === 'object'
            ? (parsed.pricing as Record<string, unknown>)
            : undefined;

    return {
        mode: 'edit',
        reply,
        sections,
        stack,
        pricing,
        summary:
            typeof parsed?.summary === 'string' && parsed.summary.trim()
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
