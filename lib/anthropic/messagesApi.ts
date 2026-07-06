/**
 * Anthropic Messages API helper with Files API support.
 *
 * Files are passed as `document` content items so the model can read
 * the uploaded rulebook documents directly (Files API beta).
 */

const MESSAGES_API_URL = 'https://api.anthropic.com/v1/messages';
const ANTHROPIC_VERSION = '2023-06-01';
const ANTHROPIC_FILES_BETA = 'files-api-2025-04-14';
const REQUEST_TIMEOUT_MS = 600_000;
const MAX_RETRIES = 3;
const RETRYABLE_STATUS_CODES = new Set([408, 429, 500, 502, 503, 504]);

/** @see https://platform.claude.com/docs/en/build-with-claude/structured-outputs */
export type AnthropicJsonSchemaOutputConfig = {
  format: {
    type: 'json_schema';
    schema: Record<string, unknown>;
  };
};

export interface AnthropicMessagesOptions {
  model: string;
  system: string;
  userText: string;
  fileIds?: string[];
  maxTokens?: number;
  /** When set, constrains the assistant message to valid JSON matching the schema (no markdown fences). */
  outputConfig?: AnthropicJsonSchemaOutputConfig;
  /** External cancellation signal — aborts the in-flight request immediately, no retry. */
  signal?: AbortSignal;
}

const sleep = async (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

function isRetryableFetchError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const maybeErr = err as { name?: string; cause?: { code?: string } };
  if (maybeErr.name === 'AbortError') return true;
  const code = maybeErr.cause?.code;
  return code === 'ECONNRESET' || code === 'ETIMEDOUT' || code === 'ECONNREFUSED';
}

export interface AnthropicMessagesResult {
  text: string;
  /** e.g. 'end_turn' | 'max_tokens' | 'stop_sequence' | 'tool_use' — 'max_tokens' means the text was cut off mid-output. */
  stopReason: string | null;
}

/** Same request/retry behavior as callAnthropicMessages, but also surfaces stop_reason so callers can detect and recover from max_tokens truncation. */
export async function callAnthropicMessagesWithMeta(
  opts: AnthropicMessagesOptions,
): Promise<AnthropicMessagesResult | null> {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    console.error('[AnthropicMessages] No ANTHROPIC_API_KEY configured');
    return null;
  }

  if (opts.signal?.aborted) {
    console.warn('[AnthropicMessages] Request cancelled before start');
    return null;
  }

  const userContent: Array<Record<string, unknown>> = [];

  for (const fileId of (opts.fileIds ?? [])) {
    if (fileId) {
      userContent.push({
        type: 'document',
        source: { type: 'file', file_id: fileId },
      });
    }
  }

  userContent.push({ type: 'text', text: opts.userText });

  const body: Record<string, unknown> = {
    model: opts.model,
    max_tokens: opts.maxTokens ?? 8192,
    system: opts.system,
    messages: [{ role: 'user', content: userContent }],
  };

  if (opts.outputConfig) {
    body.output_config = opts.outputConfig;
  }

  for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    const onExternalAbort = () => controller.abort();
    opts.signal?.addEventListener('abort', onExternalAbort);
    try {
      const response = await fetch(MESSAGES_API_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': apiKey,
          'anthropic-version': ANTHROPIC_VERSION,
          'anthropic-beta': ANTHROPIC_FILES_BETA,
        },
        body: JSON.stringify(body),
        signal: controller.signal,
      });

      if (!response.ok) {
        const errText = await response.text();
        const shouldRetry = RETRYABLE_STATUS_CODES.has(response.status) && attempt < MAX_RETRIES;
        console.error(
          `[AnthropicMessages] Error (attempt ${attempt}/${MAX_RETRIES}, status ${response.status}):`,
          errText.slice(0, 300),
        );
        if (shouldRetry) {
          await sleep(500 * 2 ** (attempt - 1));
          continue;
        }
        return null;
      }

      const data = (await response.json()) as {
        content?: Array<{ type?: string; text?: string }>;
        stop_reason?: string;
      };
      if (data.stop_reason && data.stop_reason !== 'end_turn') {
        console.warn('[AnthropicMessages] stop_reason:', data.stop_reason);
        if (data.stop_reason === 'max_tokens') {
          console.error('[AnthropicMessages] Output truncated (max_tokens). Increase maxTokens or shorten prompts.');
        }
      }
      const parts: string[] = [];
      for (const block of data.content ?? []) {
        if (block?.type === 'text' && typeof block.text === 'string') {
          parts.push(block.text);
        }
      }
      const text = parts.join('');
      if (!text) {
        console.error('[AnthropicMessages] No text in response:', JSON.stringify(data).slice(0, 800));
        return null;
      }

      return { text, stopReason: data.stop_reason ?? null };
    } catch (err) {
      if (opts.signal?.aborted) {
        console.warn(`[AnthropicMessages] Request cancelled (attempt ${attempt}/${MAX_RETRIES}) — not retrying`);
        return null;
      }
      const shouldRetry = isRetryableFetchError(err) && attempt < MAX_RETRIES;
      console.error(`[AnthropicMessages] Fetch error (attempt ${attempt}/${MAX_RETRIES}):`, err);
      if (shouldRetry) {
        await sleep(500 * 2 ** (attempt - 1));
        continue;
      }
      return null;
    } finally {
      clearTimeout(timeout);
      opts.signal?.removeEventListener('abort', onExternalAbort);
    }
  }

  return null;
}

export async function callAnthropicMessages(opts: AnthropicMessagesOptions): Promise<string | null> {
  const result = await callAnthropicMessagesWithMeta(opts);
  return result?.text ?? null;
}
