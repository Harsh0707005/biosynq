/**
 * SERVER-ONLY — reads pricing variables from the latest PRICING_RULEBOOK
 * file already uploaded to OpenAI (file ID stored in the DB).
 *
 * Called fresh on every IPD (re)generation — no caching.
 * Falls back to FALLBACK_CONFIG if no file exists or extraction fails.
 */

import { callResponsesApi } from '@/lib/openai/responsesApi';
import { getLatestOpenAiFileId } from '@/lib/openai/latestFile';
import { prisma } from '@/lib/prisma/db';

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

/** Hard-coded fallback — V12 rulebook values. */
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

const EXTRACTION_MODEL = process.env.OPENAI_FAST_MODEL || 'gpt-4.1-mini';

const INSTRUCTIONS = `You extract pricing variables from a pricing rulebook document.

The rulebook defines governing variables — their authoritative values are stated as rules or definitions (e.g. in a variable table, a control panel section, or a "current value" column). Those are the values you must extract.

Do NOT use numbers that appear only inside worked examples, illustrative calculations, or simplified formula notes — those numbers are there to demonstrate the math, not to define the actual variable values.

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

// ── DB override ───────────────────────────────────────────────────────────────

async function getDbOverride(): Promise<PricingConfig | null> {
  try {
    const row = await prisma.pricingConfigOverride.findUnique({ where: { id: 'singleton' } });
    if (!row) return null;
    const config = validate(row.data as Record<string, unknown>);
    if (config) console.log('[PricingConfig] Using admin DB override');
    return config;
  } catch {
    return null;
  }
}

// ── Public API ────────────────────────────────────────────────────────────────

/**
 * Fetches fresh pricing config from the latest PRICING_RULEBOOK file.
 * If an admin override exists in the DB it is used strictly instead.
 * Falls back to FALLBACK_CONFIG if no file exists or extraction fails.
 */
export async function getPricingConfig(): Promise<PricingConfig> {
  const override = await getDbOverride();
  if (override) return override;

  const fileId = await getLatestOpenAiFileId('PRICING_RULEBOOK');

  if (!fileId) {
    console.warn('[PricingConfig] No PRICING_RULEBOOK file in DB — using fallback values');
    return { ...FALLBACK_CONFIG };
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
      return { ...FALLBACK_CONFIG };
    }

    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(raw);
    } catch {
      console.warn('[PricingConfig] JSON parse error — using fallback values');
      return { ...FALLBACK_CONFIG };
    }

    const config = validate(parsed);
    if (!config) {
      console.warn('[PricingConfig] Validation failed — using fallback values');
      return { ...FALLBACK_CONFIG };
    }

    console.log('[PricingConfig] Loaded from rulebook (fileId:', fileId, '):', JSON.stringify(config));
    return config;
  } catch (err) {
    console.error('[PricingConfig] Load error — using fallback values:', err);
    return { ...FALLBACK_CONFIG };
  }
}
