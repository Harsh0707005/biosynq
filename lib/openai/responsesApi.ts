/**
 * OpenAI Responses API helper
 *
 * Uses /v1/responses (not /v1/chat/completions).
 * File IDs are passed as input_file content items so the model
 * can read the uploaded rulebook documents directly.
 */

export interface ResponsesApiImageInput {
  mimeType: string;
  base64: string;
}

export interface ResponsesApiOptions {
  model: string;
  instructions: string;       // System-level instructions
  userText: string;            // The main user message text
  fileIds?: string[];          // Uploaded file IDs (rulebooks, SKU master, etc.)
  /** Inline images (e.g. blood report photos) as data URLs. */
  images?: ResponsesApiImageInput[];
  /** Request valid JSON object output (Responses API text.format). */
  jsonObject?: boolean;
  /** External cancellation signal — aborts the in-flight request immediately, no retry. */
  signal?: AbortSignal;
}

const RESPONSES_API_URL = 'https://api.openai.com/v1/responses';
const REQUEST_TIMEOUT_MS = 300_000; // 5 minutes — file-heavy Responses API calls can take a while
const MAX_RETRIES = 3;
const RETRYABLE_STATUS_CODES = new Set([408, 429, 500, 502, 503, 504]);

const sleep = async (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

function isRetryableFetchError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const maybeErr = err as { name?: string; cause?: { code?: string } };
  if (maybeErr.name === 'AbortError') return true;
  const code = maybeErr.cause?.code;
  return code === 'ECONNRESET' || code === 'ETIMEDOUT' || code === 'ECONNREFUSED';
}

/**
 * Call the Responses API and return the raw text output.
 * Returns null on any error.
 */
export async function callResponsesApi(opts: ResponsesApiOptions): Promise<string | null> {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    console.error('[ResponsesAPI] No OPENAI_API_KEY configured');
    return null;
  }

  if (opts.signal?.aborted) {
    console.warn('[ResponsesAPI] Request cancelled before start');
    return null;
  }

  // Build content array for the user message.
  // Files come first so the model reads them before the question.
  const userContent: Array<Record<string, string>> = [];

  for (const fid of (opts.fileIds ?? [])) {
    if (fid) userContent.push({ type: 'input_file', file_id: fid });
  }

  for (const img of opts.images ?? []) {
    if (!img.base64) continue;
    const mime = img.mimeType || 'image/jpeg';
    userContent.push({
      type: 'input_image',
      image_url: `data:${mime};base64,${img.base64}`,
    });
  }

  const userText = opts.jsonObject
    ? `${opts.userText}\n\nRespond with a single valid json object only. No markdown or commentary outside the json.`
    : opts.userText;
  userContent.push({ type: 'input_text', text: userText });

  const body: Record<string, unknown> = {
    model: opts.model,
    instructions: opts.instructions,
    input: [
      {
        role: 'user',
        content: userContent,
      },
    ],
  };

  if (opts.jsonObject) {
    body.text = { format: { type: 'json_object' } };
  }

  for (let attempt = 1; attempt <= MAX_RETRIES; attempt += 1) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    const onExternalAbort = () => controller.abort();
    opts.signal?.addEventListener('abort', onExternalAbort);
    try {
      const response = await fetch(RESPONSES_API_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify(body),
        signal: controller.signal,
      });

      if (!response.ok) {
        const errText = await response.text();
        const shouldRetry = RETRYABLE_STATUS_CODES.has(response.status) && attempt < MAX_RETRIES;
        console.error(
          `[ResponsesAPI] Error (attempt ${attempt}/${MAX_RETRIES}, status ${response.status}):`,
          errText,
        );
        if (shouldRetry) {
          await sleep(500 * 2 ** (attempt - 1));
          continue;
        }
        return null;
      }

      const data = await response.json();

      // Response API output shapes (in priority order):
      // 1. data.output_text (top-level convenience field)
      // 2. data.output[].content[].text (structured output array)
      // 3. Walk output array for first message with text content
      let text: string | null =
        (typeof data?.output_text === 'string' ? data.output_text : null) ??
        (data?.output?.[0]?.content?.[0]?.text as string | undefined) ??
        null;

      if (!text && Array.isArray(data?.output)) {
        for (const item of data.output) {
          if (item?.type === 'message' && Array.isArray(item.content)) {
            for (const c of item.content) {
              if (c?.type === 'output_text' && typeof c.text === 'string') {
                text = c.text;
                break;
              }
            }
          }
          if (text) break;
        }
      }

      if (typeof text !== 'string') {
        console.error('[ResponsesAPI] Unexpected response shape:', JSON.stringify(data).slice(0, 800));
        return null;
      }

      return text;
    } catch (err) {
      if (opts.signal?.aborted) {
        console.warn(`[ResponsesAPI] Request cancelled (attempt ${attempt}/${MAX_RETRIES}) — not retrying`);
        return null;
      }
      const shouldRetry = isRetryableFetchError(err) && attempt < MAX_RETRIES;
      console.error(`[ResponsesAPI] Fetch error (attempt ${attempt}/${MAX_RETRIES}):`, err);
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
