/**
 * Model-agnostic LLM layer for the WhatsApp AI support agent.
 * Switch provider/model via WHATSAPP_AGENT / AI_AGENT_MODEL — keys reuse OPENAI_API_KEY / ANTHROPIC_API_KEY.
 */

import { extractDigits, normalizePhoneToE164 } from '@/lib/whatsapp/phone';

export type AgentChatMessage = {
    role: 'system' | 'user' | 'assistant';
    content: string;
};

export type AgentCompleteInput = {
    system: string;
    messages: AgentChatMessage[];
    maxTokens?: number;
    timeoutMs?: number;
};

export type AgentCompleteResult = {
    content: string;
};

export type AgentProvider = {
    id: string;
    complete: (input: AgentCompleteInput) => Promise<AgentCompleteResult>;
};

// Same default as IPD / reports / WhatsApp helpers: OPENAI_FINAL_MODEL, then OPENAI_MODEL.
const DEFAULT_OPENAI_MODEL =
    process.env.OPENAI_FINAL_MODEL || process.env.OPENAI_MODEL || 'gpt-5-mini-2025-08-07';
const DEFAULT_ANTHROPIC_MODEL = 'claude-haiku-4-5-20251001';
// The grounded system prompt is ~13k characters, and gpt-5 class models reason before
// answering, so replies were routinely brushing the old 15s ceiling and aborting. The abort
// surfaced to the customer as the generic "our team has been notified" deferral.
const DEFAULT_TIMEOUT_MS = 45_000;

/**
 * Reasoning budget for the agent. This is a classification and short-writing task, not a
 * reasoning problem, and the difference is dramatic: measured against the real prompt, the
 * model default takes 13 to 19s and sometimes 30s, low takes 6 to 10s, minimal about 2s.
 *
 * low rather than minimal: minimal was fast but followed the instructions less reliably,
 * occasionally refusing to answer a plain greeting. With a 45s ceiling the extra seconds
 * cost nothing, and a wrong answer is worse than a slightly slower one.
 */
const DEFAULT_REASONING_EFFORT = 'low';

/** Only gpt-5 and o-series accept reasoning_effort; anything else 400s on it. */
function supportsReasoningEffort(model: string): boolean {
    return /^(gpt-5|o[1-9])/i.test(model.trim());
}

export function getAgentReasoningEffort(): string | null {
    const raw = process.env.AI_AGENT_REASONING_EFFORT?.trim().toLowerCase();
    if (raw === 'none') return null;
    if (raw === 'minimal' || raw === 'low' || raw === 'medium' || raw === 'high') return raw;
    return DEFAULT_REASONING_EFFORT;
}

export function getAgentTimeoutMs(): number {
    const raw = process.env.AI_AGENT_TIMEOUT_MS?.trim();
    if (!raw) return DEFAULT_TIMEOUT_MS;
    const n = Number(raw);
    return Number.isFinite(n) && n > 0 ? n : DEFAULT_TIMEOUT_MS;
}

export function isAiAgentEnabled(): boolean {
    return process.env.AI_AGENT_ENABLED !== 'false';
}

/**
 * Who the agent answers.
 *
 * Everyone, unless AI_AGENT_ALLOWED_PHONES names a few numbers. The agent was piloted on a
 * handful of team phones; that list is gone, and setting the variable is how it goes back to
 * a pilot without a deploy. AI_AGENT_ENABLED=false silences it entirely.
 */
function allowedPhoneKeys(): Set<string> | null {
    const raw = process.env.AI_AGENT_ALLOWED_PHONES?.trim();
    if (!raw) return null;

    const list = raw.split(/[,;\s]+/).map((s) => s.trim()).filter(Boolean);
    if (list.length === 0) return null;

    const keys = new Set<string>();
    for (const item of list) {
        const e164 = normalizePhoneToE164(item);
        const digits = extractDigits(item);
        if (e164) keys.add(e164);
        if (digits) {
            keys.add(digits);
            if (digits.length === 12 && digits.startsWith('91')) keys.add(digits.slice(2));
            if (digits.length === 10) keys.add(`91${digits}`);
        }
    }
    return keys;
}

export function isAiAgentAllowedPhone(phone: string): boolean {
    const keys = allowedPhoneKeys();
    // No list configured means no restriction: the agent replies to whoever writes in.
    if (!keys) return true;

    const digits = extractDigits(phone);
    if (!digits) return false;
    const e164 = normalizePhoneToE164(phone);
    if (e164 && keys.has(e164)) return true;
    if (keys.has(digits)) return true;
    if (digits.length === 12 && digits.startsWith('91') && keys.has(digits.slice(2))) return true;
    if (digits.length === 10 && keys.has(`91${digits}`)) return true;
    return false;
}

function resolveProviderId(): string {
    const raw = (process.env.WHATSAPP_AGENT || 'openai').trim().toLowerCase();
    // 'anthropic' is accepted as an alias for 'claude'
    if (raw === 'anthropic') return 'claude';
    return raw;
}

function resolveOpenAiKey(): string | undefined {
    return process.env.OPENAI_API_KEY?.trim() || undefined;
}

function resolveAnthropicKey(): string | undefined {
    return process.env.ANTHROPIC_API_KEY?.trim() || undefined;
}

function resolveOpenAiModel(): string {
    return process.env.AI_AGENT_MODEL?.trim() || DEFAULT_OPENAI_MODEL;
}

function resolveAnthropicModel(): string {
    return process.env.AI_AGENT_MODEL?.trim() || DEFAULT_ANTHROPIC_MODEL;
}

async function completeOpenAi(input: AgentCompleteInput): Promise<AgentCompleteResult> {
    const apiKey = resolveOpenAiKey();
    if (!apiKey) {
        throw new Error('OpenAI API key missing (OPENAI_API_KEY)');
    }

    const timeoutMs = input.timeoutMs ?? getAgentTimeoutMs();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
        const messages = [
            { role: 'system' as const, content: input.system },
            ...input.messages.map((m) => ({
                role: m.role === 'system' ? ('user' as const) : m.role,
                content: m.content,
            })),
        ];

        const model = resolveOpenAiModel();
        const effort = getAgentReasoningEffort();

        const response = await fetch('https://api.openai.com/v1/chat/completions', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${apiKey}`,
            },
            // Do not send max_tokens — gpt-5* models reject it (use the same
            // chat/completions shape as lib/whatsapp/openai.ts and IPD callers).
            body: JSON.stringify({
                model,
                messages,
                // The agent contract is a JSON object. Without this the model occasionally
                // emits a raw newline inside a string, which is invalid JSON, and the whole
                // reply is discarded as a parse failure.
                response_format: { type: 'json_object' },
                ...(effort && supportsReasoningEffort(model) ? { reasoning_effort: effort } : {}),
            }),
            signal: controller.signal,
        });

        if (!response.ok) {
            const errorText = await response.text();
            throw new Error(`OpenAI API error ${response.status}: ${errorText.slice(0, 500)}`);
        }

        const data = await response.json();
        const content = data?.choices?.[0]?.message?.content;
        if (typeof content !== 'string' || !content.trim()) {
            throw new Error('OpenAI returned empty content');
        }
        return { content: content.trim() };
    } finally {
        clearTimeout(timer);
    }
}

async function completeAnthropic(input: AgentCompleteInput): Promise<AgentCompleteResult> {
    const apiKey = resolveAnthropicKey();
    if (!apiKey) {
        throw new Error('Anthropic API key missing (ANTHROPIC_API_KEY)');
    }

    const timeoutMs = input.timeoutMs ?? getAgentTimeoutMs();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
        const messages = input.messages
            .filter((m) => m.role !== 'system')
            .map((m) => ({
                role: m.role === 'assistant' ? ('assistant' as const) : ('user' as const),
                content: m.content,
            }));

        const response = await fetch('https://api.anthropic.com/v1/messages', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'x-api-key': apiKey,
                'anthropic-version': '2023-06-01',
            },
            body: JSON.stringify({
                model: resolveAnthropicModel(),
                max_tokens: input.maxTokens ?? 1024,
                system: input.system,
                messages:
                    messages.length > 0
                        ? messages
                        : [{ role: 'user', content: '(empty)' }],
            }),
            signal: controller.signal,
        });

        if (!response.ok) {
            const errorText = await response.text();
            throw new Error(`Anthropic API error ${response.status}: ${errorText.slice(0, 500)}`);
        }

        const data = await response.json();
        const blocks = Array.isArray(data?.content) ? data.content : [];
        const text = blocks
            .filter((b: { type?: string }) => b?.type === 'text')
            .map((b: { text?: string }) => b.text ?? '')
            .join('\n')
            .trim();
        if (!text) {
            throw new Error('Anthropic returned empty content');
        }
        return { content: text };
    } finally {
        clearTimeout(timer);
    }
}

const PROVIDERS: Record<string, AgentProvider> = {
    openai: { id: 'openai', complete: completeOpenAi },
    claude: { id: 'claude', complete: completeAnthropic },
};

/**
 * Resolve the configured provider. Returns null when the provider id is unknown
 * (caller should disable the agent and fall back to keyword rules).
 */
export function getAgentProvider(): AgentProvider | null {
    const id = resolveProviderId();
    const provider = PROVIDERS[id];
    if (!provider) {
        console.error(
            `[whatsapp:aiAgent] Unknown WHATSAPP_AGENT="${id}" — agent disabled. Known: openai, claude (alias: anthropic)`
        );
        return null;
    }
    return provider;
}

/**
 * Escape raw control characters that appear inside JSON string literals. Models sometimes
 * put a literal newline in a reply string, which JSON.parse rejects outright, throwing away
 * an otherwise good answer.
 */
function escapeControlCharsInStrings(raw: string): string {
    let out = '';
    let inString = false;
    let escaped = false;
    for (const ch of raw) {
        if (escaped) {
            out += ch;
            escaped = false;
            continue;
        }
        if (ch === '\\' && inString) {
            out += ch;
            escaped = true;
            continue;
        }
        if (ch === '"') {
            inString = !inString;
            out += ch;
            continue;
        }
        if (inString) {
            if (ch === '\n') { out += '\\n'; continue; }
            if (ch === '\r') { out += '\\r'; continue; }
            if (ch === '\t') { out += '\\t'; continue; }
            if (ch < ' ') continue;
        }
        out += ch;
    }
    return out;
}

export function parseJsonSafely<T>(value: string): T | null {
    const candidates = [value];
    const block = value.match(/\{[\s\S]*\}/);
    if (block) candidates.push(block[0]);

    for (const candidate of candidates) {
        try {
            return JSON.parse(candidate) as T;
        } catch {
            try {
                return JSON.parse(escapeControlCharsInStrings(candidate)) as T;
            } catch {
                // try the next candidate
            }
        }
    }
    return null;
}
