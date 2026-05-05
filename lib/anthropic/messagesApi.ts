/**
 * Anthropic Messages API helper with Files API support.
 *
 * Files are passed as `document` content items so the model can read
 * the uploaded rulebook documents directly (Files API beta).
 */

const MESSAGES_API_URL = 'https://api.anthropic.com/v1/messages';
const ANTHROPIC_VERSION = '2023-06-01';
const ANTHROPIC_FILES_BETA = 'files-api-2025-04-14';
const REQUEST_TIMEOUT_MS = 300_000;
const MAX_RETRIES = 3;
const RETRYABLE_STATUS_CODES = new Set([408, 429, 500, 502, 503, 504]);

export interface AnthropicMessagesOptions {
  model: string;
  system: string;
  userText: string;
  fileIds?: string[];
  maxTokens?: number;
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

export async function callAnthropicMessages(opts: AnthropicMessagesOptions): Promise<string | null> {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    console.error('[AnthropicMessages] No ANTHROPIC_API_KEY configured');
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

  const body = {
    model: opts.model,
    max_tokens: opts.maxTokens ?? 8192,
    system: opts.system,
    messages: [{ role: 'user', content: userContent }],
  };

  for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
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

      const data = await response.json();
      const text = data?.content?.[0]?.text;
      if (typeof text !== 'string') {
        console.error('[AnthropicMessages] Unexpected response shape:', JSON.stringify(data).slice(0, 800));
        return null;
      }

      return text;
    } catch (err) {
      const shouldRetry = isRetryableFetchError(err) && attempt < MAX_RETRIES;
      console.error(`[AnthropicMessages] Fetch error (attempt ${attempt}/${MAX_RETRIES}):`, err);
      if (shouldRetry) {
        await sleep(500 * 2 ** (attempt - 1));
        continue;
      }
      return null;
    } finally {
      clearTimeout(timeout);
    }
  }

  return null;
}
