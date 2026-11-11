/**
 * Chat Completions with function calling, for the admin agent.
 *
 * Chat Completions rather than the Responses API that `lib/openai/responsesApi` uses: that one
 * is built for the single-shot, file-heavy plan generation it serves, and its tool items carry
 * reasoning state that has to be threaded back turn by turn. This loop instead carries its whole
 * message array in a signed blob through the browser, which is exactly the shape Chat Completions
 * takes — an array in, an assistant message out, one `tool` message back per call.
 *
 * No `temperature`: the gpt-5 family only accepts its default, and sending one is an error.
 * `max_completion_tokens`, not `max_tokens`, for the same reason.
 */

const CHAT_COMPLETIONS_URL = 'https://api.openai.com/v1/chat/completions';
const REQUEST_TIMEOUT_MS = 180_000;
const MAX_RETRIES = 3;
const RETRYABLE = new Set([408, 429, 500, 502, 503, 504]);

/**
 * The model every other OpenAI call in this codebase already runs on, so it is known to be
 * enabled on this account. Used if the configured model is rejected.
 */
const FALLBACK_MODEL = 'gpt-5-mini-2025-08-07';

export function agentModel(): string {
    return process.env.ADMIN_AGENT_MODEL?.trim() || process.env.OPENAI_AGENT_MODEL?.trim() || 'gpt-5';
}

export interface ToolDefinition {
    type: 'function';
    function: {
        name: string;
        description: string;
        parameters: Record<string, unknown>;
    };
}

export interface ToolCall {
    id: string;
    type: 'function';
    function: { name: string; arguments: string };
}

/** The three message shapes the loop stores and replays. */
export type ApiMessage =
    | { role: 'user'; content: string }
    | { role: 'assistant'; content: string | null; tool_calls?: ToolCall[] }
    | { role: 'tool'; tool_call_id: string; content: string };

export interface ToolTurn {
    message: { role: 'assistant'; content: string | null; tool_calls?: ToolCall[] };
    finishReason: string | null;
    model: string;
    usage: { promptTokens: number; completionTokens: number } | null;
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

/** "The model `x` does not exist" — the id is wrong for this account, so retrying it is pointless. */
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
    const apiKey = process.env.OPENAI_API_KEY;
    if (!apiKey) throw new AgentModelError('OPENAI_API_KEY is not configured on this server.');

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
                const res = await fetch(CHAT_COMPLETIONS_URL, {
                    method: 'POST',
                    headers: {
                        'content-type': 'application/json',
                        authorization: `Bearer ${apiKey}`,
                    },
                    body: JSON.stringify({
                        model,
                        max_completion_tokens: opts.maxTokens ?? 8192,
                        messages: [{ role: 'system', content: opts.system }, ...opts.messages],
                        tools: opts.tools,
                        tool_choice: 'auto',
                        parallel_tool_calls: true,
                    }),
                    signal: controller.signal,
                });

                if (!res.ok) {
                    const text = await res.text();
                    if (isUnknownModel(res.status, text) && model !== models[models.length - 1]) {
                        console.warn(`[admin-agent] model ${model} rejected (${res.status}), falling back`);
                        lastError = new AgentModelError(`Model ${model} is not available.`);
                        break; // try the fallback model
                    }
                    if (RETRYABLE.has(res.status) && attempt < MAX_RETRIES) {
                        await sleep(500 * 2 ** (attempt - 1));
                        continue;
                    }
                    console.error(`[admin-agent] Chat Completions ${res.status}:`, text.slice(0, 400));
                    throw new AgentModelError(
                        `The model service returned ${res.status}. ${text.slice(0, 200)}`,
                    );
                }

                const data = (await res.json()) as {
                    choices?: {
                        message?: { content?: string | null; tool_calls?: ToolCall[] };
                        finish_reason?: string;
                    }[];
                    usage?: { prompt_tokens?: number; completion_tokens?: number };
                };

                const choice = data.choices?.[0];
                if (!choice?.message) {
                    throw new AgentModelError('The model returned no message.');
                }

                const toolCalls = (choice.message.tool_calls ?? []).filter(
                    (c) => c?.id && c.function?.name,
                );

                return {
                    message: {
                        role: 'assistant',
                        content: choice.message.content ?? null,
                        ...(toolCalls.length ? { tool_calls: toolCalls } : {}),
                    },
                    finishReason: choice.finish_reason ?? null,
                    model,
                    usage: data.usage
                        ? {
                              promptTokens: data.usage.prompt_tokens ?? 0,
                              completionTokens: data.usage.completion_tokens ?? 0,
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
                console.error('[admin-agent] Chat Completions transport error:', err);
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
