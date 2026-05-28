export type StackSkuTier = 'mandatory' | 'optional';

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
  cogsMonthly: number;
}
