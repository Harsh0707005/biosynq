/**
 * Single source of truth for per-SKU kit quantity (tablets/caps/sachets/g)
 * across IPD supplement table, pricing grid, and ops pick sheets.
 *
 * Quantity = units per active day × active dose days. Cadence is read from the
 * structured frequency code or legacy/free-text dosage (for example "every other day").
 */

import { parseDailyUnitsFromDosage, skuQuantityUnit } from './skuMasterCore';
import type { SkuEntry } from './skuMasterTypes';
import { stackDurationDays } from '@/lib/stack-generation/stackDuration';

export type StackQtyInput = {
  dosagePerDay?: string;
  dosage?: string;
  dose?: string;
  frequency?: string;
  timing?: string;
  sachet_days?: unknown;
  sachetDays?: unknown;
  durationWeeks?: unknown;
  durationDays?: unknown;
};

export type StackFrequencyCode =
  | 'DAILY'
  | 'TWICE_DAILY'
  | 'EOD'
  | 'E3D'
  | 'WEEKLY'
  | 'TWICE_WEEKLY'
  | '6ON1OFF'
  | 'LOADING'
  | 'SPECIFIC';

export function stackProtocolDays(item: StackQtyInput): number {
  return stackDurationDays({
    durationWeeks: item.durationWeeks,
    durationDays: item.durationDays,
  });
}

export function dailyUnitsFromStackItem(item: StackQtyInput, sku: SkuEntry): number {
  const raw =
    typeof item.dosagePerDay === 'string'
      ? item.dosagePerDay
      : typeof item.dosage === 'string'
        ? item.dosage
        : typeof item.dose === 'string'
          ? item.dose
          : undefined;
  return parseDailyUnitsFromDosage(raw, sku.defaultDailyUnits);
}

function scheduleText(item: StackQtyInput): string {
  return [item.frequency, item.dosagePerDay, item.dosage, item.dose, item.timing]
    .filter((value): value is string => typeof value === 'string')
    .join(' ')
    .toLowerCase()
    .replace(/[-_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Normalizes both the closed IPD taxonomy and legacy doctor-entered wording. */
export function stackFrequencyCode(item: StackQtyInput): StackFrequencyCode {
  const raw = scheduleText(item);

  if (/\b6\s*on\s*1\s*off\b|\b6on1off\b/.test(raw)) return '6ON1OFF';
  if (/\btwice\s*(?:daily|a day|per day)\b|\b2\s*x\s*(?:daily|day)\b|\bbid\b/.test(raw)) {
    return 'TWICE_DAILY';
  }
  if (/\btwice\s*(?:weekly|a week|per week)\b|\b2\s*x\s*(?:weekly|week)\b|\b2\s*times\s*(?:a|per)?\s*week\b/.test(raw)) {
    return 'TWICE_WEEKLY';
  }
  if (/\bevery\s*other\s*day\b|\balternate\s*days?\b|\balternating\s*days?\b|\beod\b|\bevery\s*2(?:nd)?\s*day\b/.test(raw)) {
    return 'EOD';
  }
  if (/\bevery\s*(?:3|third)\s*days?\b|\bevery\s*third\s*day\b|\be3d\b/.test(raw)) return 'E3D';
  if (/\bonce\s*(?:weekly|a week|per week)\b|\bweekly\b|\b1\s*x\s*(?:weekly|week)\b/.test(raw)) {
    return 'WEEKLY';
  }
  if (/\bloading\b/.test(raw)) return 'LOADING';
  if (/\bspecific\b/.test(raw)) return 'SPECIFIC';
  return 'DAILY';
}

function explicitSachetDayCount(item: StackQtyInput, protocolDays: number): number | null {
  const raw = item.sachet_days ?? item.sachetDays;
  if (!Array.isArray(raw) || raw.length === 0) return null;
  const days = new Set(
    raw
      .map(Number)
      .filter((day) => Number.isInteger(day) && day >= 1 && day <= protocolDays),
  );
  return days.size > 0 ? days.size : null;
}

export function activeDoseDaysForStackItem(item: StackQtyInput, protocolDays = stackProtocolDays(item)): number {
  const explicitDays = explicitSachetDayCount(item, protocolDays);
  if (explicitDays != null) return explicitDays;

  switch (stackFrequencyCode(item)) {
    case 'EOD':
      return Math.ceil(protocolDays / 2);
    case 'E3D':
      return Math.ceil(protocolDays / 3);
    case 'WEEKLY':
      return Math.max(1, Math.round((protocolDays / 30) * 4));
    case 'TWICE_WEEKLY':
      return Math.max(1, Math.round((protocolDays / 30) * 8));
    case '6ON1OFF':
      return protocolDays - Math.floor(protocolDays / 7);
    default:
      return protocolDays;
  }
}

function unitsPerActiveDay(item: StackQtyInput, sku: SkuEntry): number {
  const units = dailyUnitsFromStackItem(item, sku);
  if (stackFrequencyCode(item) !== 'TWICE_DAILY') return units;

  const dosage = [item.dosagePerDay, item.dosage, item.dose]
    .find((value): value is string => typeof value === 'string' && value.trim().length > 0);
  // "2 tablets/day" already states the total daily amount. "1 tablet twice daily"
  // states an amount per administration and therefore needs the ×2 multiplier.
  return dosage && /(?:\/|\bper\s+)day\b/i.test(dosage) ? units : units * 2;
}

/** Units to pick / ship for this SKU in the kit (tablets, sachets, or grams). */
export function kitQuantityForStackItem(item: StackQtyInput, sku: SkuEntry): number {
  const protocolDays = stackProtocolDays(item);
  return Math.round(unitsPerActiveDay(item, sku) * activeDoseDaysForStackItem(item, protocolDays));
}

export function kitQuantityMeta(
  item: StackQtyInput,
  sku: SkuEntry,
): {
  qty: number;
  qtyUnit: string;
  dailyUnits: number;
  protocolDays: number;
  activeDays: number;
} {
  const dailyUnits = unitsPerActiveDay(item, sku);
  const protocolDays = stackProtocolDays(item);
  const activeDays = activeDoseDaysForStackItem(item, protocolDays);
  return {
    qty: Math.round(dailyUnits * activeDays),
    qtyUnit: skuQuantityUnit(sku),
    dailyUnits,
    protocolDays,
    activeDays,
  };
}

/** Display: "30 tablets" */
export function formatKitQuantity(qty: number, qtyUnit: string): string {
  if (qty <= 0) return '—';
  const unit = qty === 1 ? qtyUnit : `${qtyUnit}s`;
  return `${qty} ${unit}`;
}

/** Kit label when all SKUs share one protocol length (e.g. "30 days"). */
export function kitDurationLabel(protocolDaysList: number[]): string {
  const days = protocolDaysList.filter((d) => d > 0);
  if (days.length === 0) return '30 days';
  const min = Math.min(...days);
  const max = Math.max(...days);
  if (min === max) return `${min} day${min === 1 ? '' : 's'}`;
  return `${min}–${max} days`;
}
