'use client';

import { useEffect, useState } from 'react';
import type { SkuEntry } from './skuMasterTypes';

export type SkuMasterState = {
  master: Record<string, SkuEntry> | null;
  loading: boolean;
  error: string | null;
  sourcePath?: string;
};

/**
 * Load SKU master from server (parsed from Excel). Use wherever client UI shows COGS/CBV/pricing grids.
 */
export function useSkuMaster(): SkuMasterState {
  const [master, setMaster] = useState<Record<string, SkuEntry> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [sourcePath, setSourcePath] = useState<string | undefined>();

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);

    fetch('/api/pricing/sku-master')
      .then((res) => {
        if (!res.ok) throw new Error('Could not load SKU master from Excel');
        return res.json();
      })
      .then((data: { skusByCode?: Record<string, SkuEntry>; sourcePath?: string }) => {
        if (cancelled) return;
        if (data.skusByCode) setMaster(data.skusByCode);
        setSourcePath(data.sourcePath);
      })
      .catch((err: Error) => {
        if (!cancelled) setError(err.message);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  return { master, loading, error, sourcePath };
}
