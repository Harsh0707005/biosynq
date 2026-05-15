/**
 * Extract and parse JSON from LLM text output (markdown fences, preamble, etc.).
 */

function stripCodeFences(text: string): string {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced?.[1]) return fenced[1].trim();
  return text.trim();
}

/** Find the first balanced `{ ... }` object in a string. */
function extractBalancedJsonObject(text: string): string | null {
  const start = text.indexOf('{');
  if (start === -1) return null;

  let depth = 0;
  let inString = false;
  let escape = false;

  for (let i = start; i < text.length; i++) {
    const ch = text[i];
    if (inString) {
      if (escape) {
        escape = false;
        continue;
      }
      if (ch === '\\') {
        escape = true;
        continue;
      }
      if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') {
      inString = true;
      continue;
    }
    if (ch === '{') depth++;
    if (ch === '}') {
      depth--;
      if (depth === 0) return text.slice(start, i + 1);
    }
  }
  return null;
}

export function parseJsonFromLlm<T>(value: string): T | null {
  if (!value?.trim()) return null;

  const candidates = [
    value.trim(),
    stripCodeFences(value),
    extractBalancedJsonObject(value) ?? '',
    extractBalancedJsonObject(stripCodeFences(value)) ?? '',
  ].filter((s, i, arr) => s && arr.indexOf(s) === i);

  for (const candidate of candidates) {
    try {
      return JSON.parse(candidate) as T;
    } catch {
      // try next candidate
    }
  }

  return null;
}
