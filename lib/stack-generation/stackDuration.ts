/** Max calendar days for any single SKU protocol duration in generated stacks. */
export const MAX_STACK_DURATION_DAYS = 30;

/** Uveraa kit month length — always 30 days, never 28. */
export const KIT_MONTH_DAYS = 30;

/** Max durationWeeks field value (4 = full 30-day month). */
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
    return Math.max(
      1,
      Math.min(
        MAX_STACK_DURATION_WEEKS,
        Math.round((days / KIT_MONTH_DAYS) * MAX_STACK_DURATION_WEEKS),
      ),
    );
  }

  return Math.min(Math.max(1, Math.round(n)), MAX_STACK_DURATION_WEEKS);
}

/**
 * Map durationWeeks → protocol days. Uveraa month = 30 days:
 * durationWeeks 4 → 30 days (full kit month), not 28.
 */
export function weeksToProtocolDays(weeks: unknown): number {
  const w = normalizeDurationWeeks(weeks);
  if (w >= MAX_STACK_DURATION_WEEKS) return KIT_MONTH_DAYS;
  return Math.min(
    KIT_MONTH_DAYS,
    Math.max(1, Math.round((w / MAX_STACK_DURATION_WEEKS) * KIT_MONTH_DAYS)),
  );
}

export function stackDurationDays(item: {
  durationWeeks?: unknown;
  durationDays?: unknown;
}): number {
  const daysRaw = Number(item.durationDays);
  if (Number.isFinite(daysRaw) && daysRaw > 0) {
    return Math.min(Math.max(1, Math.round(daysRaw)), MAX_STACK_DURATION_DAYS);
  }
  return weeksToProtocolDays(item.durationWeeks);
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
