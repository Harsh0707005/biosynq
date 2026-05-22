/** Max calendar days for any single SKU protocol duration in generated stacks. */
export const MAX_STACK_DURATION_DAYS = 30;

/** Max weeks field value (4 × 7 = 28 days, within cap). */
export const MAX_STACK_DURATION_WEEKS = 4;

const DEFAULT_DURATION_WEEKS = 4;

/**
 * Normalize durationWeeks from LLM output or legacy IPD data.
 * Values above 8 are treated as days mistakenly stored in durationWeeks.
 */
export function normalizeDurationWeeks(raw: unknown): number {
  let n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) return DEFAULT_DURATION_WEEKS;

  if (n > 8) {
    const days = Math.min(Math.round(n), MAX_STACK_DURATION_DAYS);
    return Math.max(1, Math.ceil(days / 7));
  }

  return Math.min(Math.max(1, Math.round(n)), MAX_STACK_DURATION_WEEKS);
}

export function stackDurationDays(item: {
  durationWeeks?: unknown;
  durationDays?: unknown;
}): number {
  const daysRaw = Number(item.durationDays);
  if (Number.isFinite(daysRaw) && daysRaw > 0) {
    return Math.min(Math.max(1, Math.round(daysRaw)), MAX_STACK_DURATION_DAYS);
  }
  return Math.min(normalizeDurationWeeks(item.durationWeeks) * 7, MAX_STACK_DURATION_DAYS);
}

export function formatStackDuration(item: {
  durationWeeks?: unknown;
  durationDays?: unknown;
  duration?: unknown;
}): string {
  const days = stackDurationDays(item);
  if (days > 0) return `${days} days`;
  const fallback = item.duration;
  if (fallback != null && String(fallback).trim()) return String(fallback).trim();
  return '—';
}

export function normalizeStackSkuDuration<T extends { durationWeeks?: number }>(sku: T): T {
  return { ...sku, durationWeeks: normalizeDurationWeeks(sku.durationWeeks) };
}
