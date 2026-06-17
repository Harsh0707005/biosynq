/**
 * SERVER-ONLY — reads pricing variables from the latest PRICING_RULEBOOK
 * file already uploaded to OpenAI (file ID stored in the DB).
 *
 * Flow:
 *   DB (OpenAIFile where fileType = PRICING_RULEBOOK, most recent)
 *     → callResponsesApi with that file_id
 *     → extract 10 variables as JSON
 *     → cache in memory for 24 h
 *
 * Falls back to FALLBACK_CONFIG (V12 hard-coded values) if:
 *   - no PRICING_RULEBOOK file exists in the DB
 *   - the LLM call fails
 *   - extraction returns invalid data
 */

import { callResponsesApi } from '@/lib/openai/responsesApi';
import { getLatestOpenAiFileId } from '@/lib/openai/latestFile';

export interface PricingConfig {
  SHIPPING_COST: number;
  PACKAGING_COST: number;
  GATEWAY_RATE: number;
  GST_RATE: number;
  CM_FLOOR: number;
  TARGET_CM: number;
  PREMIUM_MULTIPLIER: number;
  MAX_PRICE_RATIO: number;
  RESET_DEPOSIT: number;
  RESET_DISCOUNT: number;
}

/** Hard-coded fallback — V12 rulebook Section 3 & 11 values. */
export const FALLBACK_CONFIG: PricingConfig = {
  SHIPPING_COST: 65,
  PACKAGING_COST: 335,
  GATEWAY_RATE: 0.02,
  GST_RATE: 0.05,
  CM_FLOOR: 0.65,
  TARGET_CM: 0.70,
  PREMIUM_MULTIPLIER: 1.03,
  MAX_PRICE_RATIO: 1.25,
  RESET_DEPOSIT: 1000,
  RESET_DISCOUNT: 0.12,
};

// ── Internal state ────────────────────────────────────────────────────────────

const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const EXTRACTION_MODEL = process.env.OPENAI_FAST_MODEL || 'gpt-4.1-mini';

const INSTRUCTIONS = `You extract pricing variables from the Uveraa Pricing Rulebook.
Read Section 3 (Variable Control Panel: 3A, 3B, 3C) and Section 11 (Reset Advantage).
Return ONE JSON object with exactly these keys — all numeric, no units, no % signs, no currency prefix:

SHIPPING_COST      — rupees per order (e.g. 65)
PACKAGING_COST     — rupees per order (e.g. 335)
GATEWAY_RATE       — decimal fraction (e.g. 0.02 for 2%)
GST_RATE           — decimal fraction (e.g. 0.05 for 5%)
CM_FLOOR           — decimal fraction (e.g. 0.65 for 65%)
TARGET_CM          — decimal fraction (e.g. 0.70 for 70%)
PREMIUM_MULTIPLIER — decimal (e.g. 1.03)
MAX_PRICE_RATIO    — decimal (e.g. 1.25)
RESET_DEPOSIT      — rupees (e.g. 1000)
RESET_DISCOUNT     — decimal fraction (e.g. 0.12 for 12%)`;

let _current: PricingConfig = { ...FALLBACK_CONFIG };
let _warmingPromise: Promise<void> | null = null;
let _lastWarmedAt = 0;

// ── Helpers ───────────────────────────────────────────────────────────────────

function validate(raw: Record<string, unknown>): PricingConfig | null {
  const keys: (keyof PricingConfig)[] = [
    'SHIPPING_COST', 'PACKAGING_COST', 'GATEWAY_RATE', 'GST_RATE',
    'CM_FLOOR', 'TARGET_CM', 'PREMIUM_MULTIPLIER', 'MAX_PRICE_RATIO',
    'RESET_DEPOSIT', 'RESET_DISCOUNT',
  ];
  const result = {} as PricingConfig;
  for (const k of keys) {
    const v = Number(raw[k]);
    if (!Number.isFinite(v) || v <= 0) {
      console.warn(`[PricingConfig] Bad value for ${k}:`, raw[k]);
      return null;
    }
    result[k] = v;
  }
  return result;
}

async function doWarm(): Promise<void> {
  const fileId = await getLatestOpenAiFileId('PRICING_RULEBOOK');

  if (!fileId) {
    console.warn('[PricingConfig] No PRICING_RULEBOOK file in DB — using fallback values');
    return;
  }

  try {
    const raw = await callResponsesApi({
      model: EXTRACTION_MODEL,
      instructions: INSTRUCTIONS,
      userText: 'Extract the 10 pricing variables from this rulebook.',
      fileIds: [fileId],
      jsonObject: true,
    });

    if (!raw) {
      console.warn('[PricingConfig] LLM returned null — using fallback values');
      return;
    }

    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(raw);
    } catch {
      console.warn('[PricingConfig] JSON parse error — using fallback values');
      return;
    }

    const config = validate(parsed);
    if (!config) {
      console.warn('[PricingConfig] Validation failed — using fallback values');
      return;
    }

    _current = config;
    _lastWarmedAt = Date.now();
    console.log('[PricingConfig] Loaded from rulebook (fileId:', fileId, '):', JSON.stringify(config));
  } catch (err) {
    console.error('[PricingConfig] Load error — using fallback values:', err);
  }
}

// ── Public API ────────────────────────────────────────────────────────────────

/** Trigger a (re)load from the latest DB-tracked PRICING_RULEBOOK file. De-duplicated. */
export function warmPricingConfig(): Promise<void> {
  if (!_warmingPromise) {
    _warmingPromise = doWarm().finally(() => { _warmingPromise = null; });
  }
  return _warmingPromise;
}

/**
 * Sync — returns the current config immediately (fallback until first warm completes).
 * Kicks off a background re-warm when TTL has expired.
 */
export function getPricingConfigSync(): PricingConfig {
  const expired = Date.now() - _lastWarmedAt > CACHE_TTL_MS;
  if (expired && !_warmingPromise) {
    warmPricingConfig().catch(() => {});
  }
  return _current;
}

/**
 * Async — waits for the load to finish before returning.
 * Use this where latency is acceptable (e.g. first IPD generation of the day).
 */
export async function getPricingConfig(): Promise<PricingConfig> {
  const expired = Date.now() - _lastWarmedAt > CACHE_TTL_MS;
  if (expired) await warmPricingConfig();
  return _current;
}

// Auto-warm on module import (server-side only).
if (typeof window === 'undefined') {
  warmPricingConfig().catch(() => {});
}
