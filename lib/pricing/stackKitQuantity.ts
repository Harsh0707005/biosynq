/**
 * Single source of truth for per-SKU kit quantity (tablets/caps/sachets/g)
 * across IPD supplement table, pricing grid, and ops pick sheets.
 *
 * Quantity = dailyUnits × protocolDays (from stack durationWeeks/durationDays, max 30).
 */

import { parseDailyUnitsFromDosage, skuQuantityUnit } from './skuMasterCore';
import type { SkuEntry } from './skuMasterTypes';
import { stackDurationDays } from '@/lib/stack-generation/stackDuration';

export type StackQtyInput = {
  dosagePerDay?: string;
  dosage?: string;
  dose?: string;
  durationWeeks?: unknown;
  durationDays?: unknown;
};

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

/** Units to pick / ship for this SKU in the kit (tablets, sachets, or grams). */
export function kitQuantityForStackItem(item: StackQtyInput, sku: SkuEntry): number {
  const daily = dailyUnitsFromStackItem(item, sku);
  const days = stackProtocolDays(item);
  return Math.round(daily * days);
}

export function kitQuantityMeta(
  item: StackQtyInput,
  sku: SkuEntry,
): {
  qty: number;
  qtyUnit: string;
  dailyUnits: number;
  protocolDays: number;
} {
  const dailyUnits = dailyUnitsFromStackItem(item, sku);
  const protocolDays = stackProtocolDays(item);
  return {
    qty: Math.round(dailyUnits * protocolDays),
    qtyUnit: skuQuantityUnit(sku),
    dailyUnits,
    protocolDays,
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
