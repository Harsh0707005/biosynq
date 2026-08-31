/**
 * Server-only SKU master (Excel file via fs). Do not import from client components.
 */

import type { SkuEntry } from './skuMasterTypes';
import * as core from './skuMasterCore';

export {
  ensureSkuMasterLoaded,
  getSkuMaster,
  getSkuMasterSourcePath,
  invalidateSkuMasterCache,
  loadSkuMasterFromExcel,
  persistSkuMasterXlsx,
  resolveSkuMasterXlsxPath,
} from './skuMasterLoader';

import { getSkuMaster } from './skuMasterLoader';

function reg(registry?: Record<string, SkuEntry>): Record<string, SkuEntry> {
  return registry ?? getSkuMaster();
}

export const parseDailyUnitsFromDosage = core.parseDailyUnitsFromDosage;
export const monthlyQuantity = core.monthlyQuantity;
export const periodQuantity = core.periodQuantity;
export const periodAmount = core.periodAmount;
export const skuQuantityUnit = core.skuQuantityUnit;

export function periodCOGSWithDailyUnits(
  skuCode: string,
  dailyUnits: number,
  days: number,
  registry?: Record<string, SkuEntry>,
): number {
  return core.periodCOGSWithDailyUnits(skuCode, dailyUnits, days, reg(registry));
}

export function periodCompetitionMRPWithDailyUnits(
  skuCode: string,
  dailyUnits: number,
  days: number,
  registry?: Record<string, SkuEntry>,
): number {
  return core.periodCompetitionMRPWithDailyUnits(
    skuCode,
    dailyUnits,
    days,
    reg(registry),
  );
}

export function monthlyCOGS(
  skuCode: string,
  registry?: Record<string, SkuEntry>,
): number {
  return core.monthlyCOGS(skuCode, reg(registry));
}

export function monthlyCOGSWithDailyUnits(
  skuCode: string,
  dailyUnits: number,
  registry?: Record<string, SkuEntry>,
): number {
  return core.monthlyCOGSWithDailyUnits(skuCode, dailyUnits, reg(registry));
}

export function monthlyCompetitionMRP(
  skuCode: string,
  registry?: Record<string, SkuEntry>,
): number {
  return core.monthlyCompetitionMRP(skuCode, reg(registry));
}

export function monthlyCompetitionMRPWithDailyUnits(
  skuCode: string,
  dailyUnits: number,
  registry?: Record<string, SkuEntry>,
): number {
  return core.monthlyCompetitionMRPWithDailyUnits(
    skuCode,
    dailyUnits,
    reg(registry),
  );
}

export function findSkuByName(
  name: string,
  registry?: Record<string, SkuEntry>,
): SkuEntry | null {
  return core.findSkuByName(name, reg(registry));
}
