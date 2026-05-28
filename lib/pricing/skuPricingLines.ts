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
  type SkuEntry,
} from './skuMaster';
import { getSkuMaster } from './skuMasterLoader';
import { kitQuantityMeta, type StackQtyInput } from './stackKitQuantity';
import type { DynamicStackItem } from './dynamicPricing';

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

export type StackSkuTier = 'mandatory' | 'optional';

export interface PricedStackItem extends DynamicStackItem {
  tier: StackSkuTier;
}

export interface SkuPricingLine {
  skuId: string;
  skuName: string;
  tier: StackSkuTier;
  qty: number;
  qtyUnit: string;
  uveraaPrice: number;
  uveraaAmount: number;
  cbvPrice: number;
  cbvAmount: number;
  /** Monthly COGS (allocation weight only). */
  cogsMonthly: number;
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
  return round2(sku.competitionMRPPerUnit);
}

function unitCogsPrice(sku: SkuEntry): number {
  return round2(sku.costPerUnit);
}

/**
 * Build per-SKU lines from stack. When finalMRP is provided, Uveraa amounts are
 * COGS-weighted shares of the kit price; otherwise Uveraa unit = COGS unit only.
 */
export function buildSkuPricingLines(
  stack: Array<DynamicStackItem & { tier?: StackSkuTier }>,
  finalMRP?: number | null,
  registry?: Record<string, SkuEntry>,
): SkuPricingLine[] {
  const master = registry ?? getSkuMaster();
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
      durationWeeks: item.durationWeeks,
    };
    const { qty, qtyUnit, dailyUnits, protocolDays } = kitQuantityMeta(qtyInput, sku);
    const cogsMonthly = periodCOGSWithDailyUnits(
      sku.skuCode,
      dailyUnits,
      protocolDays,
      master,
    );
    const cbvAmount = periodCompetitionMRPWithDailyUnits(
      sku.skuCode,
      dailyUnits,
      protocolDays,
      master,
    );
    const cbvPrice =
      qty > 0 ? round2(cbvAmount / qty) : unitCbvPrice(sku);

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

  const mandatoryRows = raw.filter((r) => r.tier === 'mandatory');
  const totalMandatoryCogs = mandatoryRows.reduce((s, r) => s + r.cogsMonthly, 0);
  const kitMRP =
    finalMRP != null && Number.isFinite(finalMRP) && finalMRP > 0
      ? Math.round(finalMRP)
      : null;

  let allocatedMandatory = 0;
  let mandatoryIndex = 0;
  const lines: SkuPricingLine[] = raw.map((r) => {
    let uveraaAmount = 0;
    let uveraaPrice = 0;

    if (r.tier === 'optional') {
      uveraaAmount = 0;
      uveraaPrice = 0;
    } else if (kitMRP != null && totalMandatoryCogs > 0) {
      if (mandatoryIndex === mandatoryRows.length - 1) {
        uveraaAmount = kitMRP - allocatedMandatory;
      } else {
        uveraaAmount = Math.round((kitMRP * r.cogsMonthly) / totalMandatoryCogs);
        allocatedMandatory += uveraaAmount;
      }
      uveraaPrice = r.qty > 0 ? round2(uveraaAmount / r.qty) : r.uveraaUnitCogs;
      mandatoryIndex += 1;
    } else {
      uveraaAmount = r.cogsMonthly;
      uveraaPrice = r.qty > 0 ? round2(uveraaAmount / r.qty) : r.uveraaUnitCogs;
      mandatoryIndex += 1;
    }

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
  finalMRP?: number | null,
  registry?: Record<string, SkuEntry>,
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
