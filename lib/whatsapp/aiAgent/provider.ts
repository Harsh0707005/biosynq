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
const DEFAULT_TIMEOUT_MS = 15_000;

export function getAgentTimeoutMs(): number {
    const raw = process.env.AI_AGENT_TIMEOUT_MS?.trim();
    if (!raw) return DEFAULT_TIMEOUT_MS;
    const n = Number(raw);
    return Number.isFinite(n) && n > 0 ? n : DEFAULT_TIMEOUT_MS;
}

export function isAiAgentEnabled(): boolean {
    return process.env.AI_AGENT_ENABLED !== 'false';
}

/** Pre-release testers only. Override with AI_AGENT_ALLOWED_PHONES (comma-separated). */
const DEFAULT_AI_AGENT_ALLOWED_PHONES = [
    '+919714881000',
    '+919753444464',
    '+917721856852',
    '+917828029856',
];

function allowedPhoneKeys(): Set<string> {
    const raw = process.env.AI_AGENT_ALLOWED_PHONES?.trim();
    const list = raw
        ? raw.split(/[,;\s]+/).map((s) => s.trim()).filter(Boolean)
        : DEFAULT_AI_AGENT_ALLOWED_PHONES;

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
    const digits = extractDigits(phone);
    if (!digits) return false;
    const keys = allowedPhoneKeys();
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

        const response = await fetch('https://api.openai.com/v1/chat/completions', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${apiKey}`,
            },
            // Do not send max_tokens — gpt-5* models reject it (use the same
            // chat/completions shape as lib/whatsapp/openai.ts and IPD callers).
            body: JSON.stringify({
                model: resolveOpenAiModel(),
                messages,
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

export function parseJsonSafely<T>(value: string): T | null {
    try {
        return JSON.parse(value) as T;
    } catch {
        const jsonBlock = value.match(/\{[\s\S]*\}/);
        if (!jsonBlock) return null;
        try {
            return JSON.parse(jsonBlock[0]) as T;
        } catch {
            return null;
        }
    }
}
