/**
 * Messages API with tool use.
 *
 * The existing `lib/anthropic/messagesApi` helper is single-shot — one system prompt, one user
 * message, text back — which is exactly right for generating a plan and no use at all for an
 * agent that has to carry a conversation and call tools. This is the multi-turn version: it
 * passes the message array through unchanged and hands back the raw content blocks, because the
 * loop needs to see `tool_use` blocks and reply to them by id.
 */

const MESSAGES_API_URL = 'https://api.anthropic.com/v1/messages';
const ANTHROPIC_VERSION = '2023-06-01';
const REQUEST_TIMEOUT_MS = 180_000;
const MAX_RETRIES = 3;
const RETRYABLE = new Set([408, 429, 500, 502, 503, 504]);

/**
 * A model known to be enabled on this account, used if the configured one is rejected.
 * Being told "that model does not exist" should degrade the agent, not break it.
 */
const FALLBACK_MODEL = 'claude-sonnet-4-6';

export function agentModel(): string {
    return process.env.ADMIN_AGENT_MODEL?.trim() || 'claude-sonnet-5-5';
}

export interface ToolDefinition {
    name: string;
    description: string;
    input_schema: Record<string, unknown>;
}

export interface ContentBlock {
    type: string;
    [key: string]: unknown;
}

export interface ApiMessage {
    role: 'user' | 'assistant';
    content: unknown;
}

export interface ToolTurn {
    content: ContentBlock[];
    stopReason: string | null;
    model: string;
    usage: { inputTokens: number; outputTokens: number } | null;
}

export class AgentModelError extends Error {}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function isRetryableNetworkError(err: unknown): boolean {
    if (!err || typeof err !== 'object') return false;
    const e = err as { name?: string; cause?: { code?: string } };
    if (e.name === 'AbortError') return true;
    const code = e.cause?.code;
    return code === 'ECONNRESET' || code === 'ETIMEDOUT' || code === 'ECONNREFUSED';
}

/** 404 with a model complaint means the id is wrong for this account, not that we should retry. */
function isUnknownModel(status: number, text: string): boolean {
    return (status === 404 || status === 400) && /model/i.test(text);
}

export async function callWithTools(opts: {
    system: string;
    messages: ApiMessage[];
    tools: ToolDefinition[];
    maxTokens?: number;
    signal?: AbortSignal;
}): Promise<ToolTurn> {
    const apiKey = process.env.ANTHROPIC_API_KEY;
    if (!apiKey) throw new AgentModelError('ANTHROPIC_API_KEY is not configured on this server.');

    const models = [agentModel()];
    if (!models.includes(FALLBACK_MODEL)) models.push(FALLBACK_MODEL);

    let lastError: Error = new AgentModelError('The model did not answer.');

    for (const model of models) {
        for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
            const controller = new AbortController();
            const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
            const onAbort = () => controller.abort();
            opts.signal?.addEventListener('abort', onAbort);
            try {
                const res = await fetch(MESSAGES_API_URL, {
                    method: 'POST',
                    headers: {
                        'content-type': 'application/json',
                        'x-api-key': apiKey,
                        'anthropic-version': ANTHROPIC_VERSION,
                    },
                    body: JSON.stringify({
                        model,
                        max_tokens: opts.maxTokens ?? 4096,
                        system: opts.system,
                        messages: opts.messages,
                        tools: opts.tools,
                    }),
                    signal: controller.signal,
                });

                if (!res.ok) {
                    const text = await res.text();
                    if (isUnknownModel(res.status, text) && model !== models[models.length - 1]) {
                        console.warn(
                            `[admin-agent] model ${model} rejected (${res.status}), falling back`,
                        );
                        lastError = new AgentModelError(`Model ${model} is not available.`);
                        break; // next model
                    }
                    if (RETRYABLE.has(res.status) && attempt < MAX_RETRIES) {
                        await sleep(500 * 2 ** (attempt - 1));
                        continue;
                    }
                    console.error(
                        `[admin-agent] Messages API ${res.status}:`,
                        text.slice(0, 400),
                    );
                    throw new AgentModelError(
                        `The model service returned ${res.status}. ${text.slice(0, 200)}`,
                    );
                }

                const data = (await res.json()) as {
                    content?: ContentBlock[];
                    stop_reason?: string;
                    usage?: { input_tokens?: number; output_tokens?: number };
                };

                return {
                    content: Array.isArray(data.content) ? data.content : [],
                    stopReason: data.stop_reason ?? null,
                    model,
                    usage: data.usage
                        ? {
                              inputTokens: data.usage.input_tokens ?? 0,
                              outputTokens: data.usage.output_tokens ?? 0,
                          }
                        : null,
                };
            } catch (err) {
                if (err instanceof AgentModelError) throw err;
                if (opts.signal?.aborted) throw new AgentModelError('Cancelled.');
                if (isRetryableNetworkError(err) && attempt < MAX_RETRIES) {
                    await sleep(500 * 2 ** (attempt - 1));
                    continue;
                }
                console.error('[admin-agent] Messages API transport error:', err);
                lastError = new AgentModelError('Could not reach the model service.');
                break;
            } finally {
                clearTimeout(timer);
                opts.signal?.removeEventListener('abort', onAbort);
            }
        }
    }

    throw lastError;
}
