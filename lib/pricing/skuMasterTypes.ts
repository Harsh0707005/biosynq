/**
 * SKU Master types — row data is loaded from Uveraa_SKU_Master_List.xlsx at runtime.
 */

export type CostType = 'PER_TABLET' | 'PER_KG' | 'PER_SACHET';

export interface SkuEntry {
  skuCode: string;
  internalName: string;
  displayName: string;
  subText: string;
  costPerUnit: number;
  competitionMRPPerUnit: number;
  costType: CostType;
  defaultDailyUnits: number;
  /** From SKU master Excel column O */
  pillColor: string;
  /** From SKU master Excel column P (Tablet, Powder Sachet, …) */
  pillType: string;
}
