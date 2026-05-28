import { ensureSkuMasterLoaded } from './skuMasterServer';

/**
 * Wrap API route handlers so SKU master Excel is loaded before any pricing logic runs.
 */
export async function withSkuMaster<T>(fn: () => Promise<T>): Promise<T> {
  await ensureSkuMasterLoaded();
  return fn();
}
