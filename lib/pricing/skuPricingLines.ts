/**
 * Deterministic per-SKU pricing lines for IPD Section 10 (internal pricing engine).
 * Sourced from SKU Master + stack — never LLM-generated.
 *
 * Uveraa Price / Amount: final kit MRP allocated pro-rata by monthly COGS weight.
 * CBV Price / Amount: competition MRP per unit and monthly line CBV from SKU Master.
 */

import {
  findSkuByName,
  periodCOGSWithDailyUnits,
  periodCompetitionMRPWithDailyUnits,
} from './skuMasterCore';
import type { SkuEntry } from './skuMasterTypes';
import type { StackSkuTier, SkuPricingLine } from './skuPricingTypes';
import { kitQuantityMeta, type StackQtyInput } from './stackKitQuantity';
import type { DynamicStackItem } from './dynamicStackTypes';

export type { StackSkuTier, SkuPricingLine } from './skuPricingTypes';

/**
 * Optional add-ons are priced flatly, per item: their stored Uveraa (COGS-based) line
 * amount times this multiplier — independent of what else is in the stack. Used at
 * checkout (preview-price, create-order) and anywhere the kit price is previewed
 * (e.g. the dashboard "from ₹X" summary) so the numbers always agree.
 *
 * Same formula applies when an admin removes a mandatory SKU from an IPD: the payable
 * total is reduced by this flat Uveraa add-on price for that SKU (mirrors user
 * deselect of an optional at Review & Pay).
 */
export const OPTIONAL_ADDON_MULTIPLIER = 1.6;

/** Flat checkout reduction for one SKU — identical to deselecting an optional add-on. */
export function flatUveraaAddonPrice(uveraaAmount: number): number {
  return uveraaAmount * OPTIONAL_ADDON_MULTIPLIER;
}

/** Core kit SKUs used for patient-facing stack tables and base kit pricing (excludes optional add-ons). */
export function stackItemsFromMandatory(mandatory: unknown[]): DynamicStackItem[] {
    return mandatory
        .map((raw) => {
            if (!raw || typeof raw !== 'object') return null;
            const o = raw as Record<string, unknown>;
            const skuCode = String(o.skuCode ?? o.sku ?? '').trim();
            const name = String(o.name ?? o.displayName ?? '').trim();
            if (!skuCode && !name) return null;
            return {
                skuCode: skuCode || name,
                name: name || skuCode,
                dosagePerDay:
                    typeof o.dosagePerDay === 'string'
                        ? o.dosagePerDay
                        : typeof o.dosage === 'string'
                          ? o.dosage
                          : undefined,
            } as DynamicStackItem;
        })
        .filter((item): item is DynamicStackItem => item != null);
}

export interface PricedStackItem extends DynamicStackItem {
  tier: StackSkuTier;
}

export interface StackDisplayRow {
  tier: StackSkuTier;
  raw: Record<string, unknown>;
}

/** Ordered rows for UI tables: mandatory first, then optional. */
export function stackDisplayRowsFromStack(
  mandatory: unknown[],
  optional: unknown[],
): StackDisplayRow[] {
  const toRow = (tier: StackSkuTier) => (raw: unknown) => {
    if (!raw || typeof raw !== 'object') return null;
    return { tier, raw: raw as Record<string, unknown> };
  };
  return [
    ...mandatory.map(toRow('mandatory')).filter((r): r is StackDisplayRow => r != null),
    ...optional.map(toRow('optional')).filter((r): r is StackDisplayRow => r != null),
  ];
}

/** All stack SKUs with tier — same rows for supplement table and pricing table. */
export function pricedStackItemsFromStack(
  mandatory: unknown[],
  optional: unknown[],
): PricedStackItem[] {
  const mapTier = (tier: StackSkuTier) => (raw: unknown): PricedStackItem | null => {
    if (!raw || typeof raw !== 'object') return null;
    const o = raw as Record<string, unknown>;
    const skuCode = String(o.skuCode ?? o.sku ?? '').trim();
    const name = String(o.name ?? o.displayName ?? '').trim();
    if (!skuCode && !name) return null;
    return {
      skuCode: skuCode || name,
      name: name || skuCode,
      dosagePerDay:
        typeof o.dosagePerDay === 'string'
          ? o.dosagePerDay
          : typeof o.dosage === 'string'
            ? o.dosage
            : undefined,
      durationWeeks:
        typeof o.durationWeeks === 'number'
          ? o.durationWeeks
          : Number(o.durationWeeks) > 0
            ? Number(o.durationWeeks)
            : undefined,
      durationDays:
        typeof o.durationDays === 'number'
          ? o.durationDays
          : Number(o.durationDays) > 0
            ? Number(o.durationDays)
            : undefined,
      tier,
    };
  };
  return [
    ...mandatory.map(mapTier('mandatory')).filter((i): i is PricedStackItem => i != null),
    ...optional.map(mapTier('optional')).filter((i): i is PricedStackItem => i != null),
  ];
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function resolveSku(
  item: DynamicStackItem,
  registry: Record<string, SkuEntry>,
): SkuEntry | null {
  return (
    registry[item.skuCode] ??
    findSkuByName(item.name ?? item.skuCode, registry)
  );
}

function unitCbvPrice(sku: SkuEntry): number {
  return sku.competitionMRPPerUnit;
}

function unitCogsPrice(sku: SkuEntry): number {
  return sku.costPerUnit;
}

/**
 * Build per-SKU lines from stack. When finalMRP is provided, Uveraa amounts are
 * COGS-weighted shares of the kit price; otherwise Uveraa unit = COGS unit only.
 */
export function buildSkuPricingLines(
  stack: Array<DynamicStackItem & { tier?: StackSkuTier }>,
  finalMRP: number | null | undefined,
  registry: Record<string, SkuEntry>,
): SkuPricingLine[] {
  const master = registry;
  const raw: Array<{
    sku: SkuEntry;
    tier: StackSkuTier;
    qty: number;
    qtyUnit: string;
    cogsMonthly: number;
    cbvAmount: number;
    cbvPrice: number;
    uveraaUnitCogs: number;
  }> = [];

  for (const item of stack) {
    const sku = resolveSku(item, master);
    const tier = item.tier ?? 'mandatory';
    if (!sku) {
      const skuCode = String(item.skuCode ?? '').trim();
      const name = String(item.name ?? item.skuCode ?? '').trim();
      if (!skuCode && !name) continue;
      const id = skuCode || name;
      raw.push({
        sku: {
          skuCode: id,
          internalName: name || id,
          displayName: name || id,
          subText: '',
          costPerUnit: 0,
          competitionMRPPerUnit: 0,
          costType: 'PER_TABLET',
          defaultDailyUnits: 1,
          pillColor: '',
          pillType: 'Tablet',
        },
        tier,
        qty: 0,
        qtyUnit: 'units',
        cogsMonthly: 0,
        cbvAmount: 0,
        cbvPrice: 0,
        uveraaUnitCogs: 0,
      });
      continue;
    }

    const qtyInput: StackQtyInput = {
      dosagePerDay: item.dosagePerDay,
      dosage: item.dosage,
      frequency: item.frequency,
      timing: item.timing,
      sachet_days: item.sachet_days,
      sachetDays: item.sachetDays,
      durationWeeks: item.durationWeeks,
      durationDays: item.durationDays,
    };
    const { qty, qtyUnit, protocolDays } = kitQuantityMeta(qtyInput, sku);
    const averageDailyUnits = protocolDays > 0 ? qty / protocolDays : 0;
    const cogsMonthly = periodCOGSWithDailyUnits(
      sku.skuCode,
      averageDailyUnits,
      protocolDays,
      master,
    );
    const cbvAmount = periodCompetitionMRPWithDailyUnits(
      sku.skuCode,
      averageDailyUnits,
      protocolDays,
      master,
    );
    const cbvPrice = unitCbvPrice(sku);

    raw.push({
      sku,
      tier,
      qty,
      qtyUnit,
      cogsMonthly,
      cbvAmount,
      cbvPrice,
      uveraaUnitCogs: unitCogsPrice(sku),
    });
  }

  const lines: SkuPricingLine[] = raw.map((r) => {
    // Uveraa line values use Excel COGS-derived economics for both mandatory and optional SKUs.
    const uveraaAmount = r.cogsMonthly;
    const uveraaPrice = r.uveraaUnitCogs;

    return {
      skuId: r.sku.skuCode,
      skuName: r.sku.displayName,
      tier: r.tier,
      qty: r.qty,
      qtyUnit: r.qtyUnit,
      uveraaPrice,
      uveraaAmount,
      cbvPrice: r.cbvPrice,
      cbvAmount: r.cbvAmount,
      cogsMonthly: r.cogsMonthly,
    };
  });

  return lines;
}

export function buildSkuPricingLinesFromStack(
  mandatory: unknown[],
  optional: unknown[],
  finalMRP: number | null | undefined,
  registry: Record<string, SkuEntry>,
): SkuPricingLine[] {
  return buildSkuPricingLines(
    pricedStackItemsFromStack(mandatory, optional),
    finalMRP,
    registry,
  );
}

export function skuPricingLineTotals(lines: SkuPricingLine[]): {
  totalUveraaAmount: number;
  totalCbvAmount: number;
} {
  return {
    totalUveraaAmount: lines.reduce((s, l) => s + l.uveraaAmount, 0),
    totalCbvAmount: lines.reduce((s, l) => s + l.cbvAmount, 0),
  };
}
