/**
 * SERVER-ONLY — uses fs and OpenAI Files API.
 *
 * Loads pricing variables from the bundled Pricing Rulebook PDF by sending it
 * to the LLM once per process lifetime (24-hour in-memory cache). Falls back
 * to hard-coded V12 values if the PDF is missing or the LLM call fails.
 *
 * Set PRICING_RULEBOOK_PATH env var to override the default PDF location.
 */

import * as fs from 'fs';
import * as path from 'path';
import { callResponsesApi } from '@/lib/openai/responsesApi';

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

/** Hard-coded fallback — matches V12 rulebook Section 3 & 11. */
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
const OPENAI_FILES_URL = 'https://api.openai.com/v1/files';
const EXTRACTION_MODEL = process.env.OPENAI_FAST_MODEL || 'gpt-4.1-mini';

const INSTRUCTIONS = `You extract pricing variables from the Uveraa Pricing Rulebook.
Read Section 3 (Variable Control Panel: 3A, 3B, 3C) and Section 11 (Reset Advantage).
Return ONE JSON object with exactly these keys — all numeric, no units, no % signs, no currency prefix:

SHIPPING_COST     — rupees per order (e.g. 65)
PACKAGING_COST    — rupees per order (e.g. 335)
GATEWAY_RATE      — decimal fraction (e.g. 0.02 for 2%)
GST_RATE          — decimal fraction (e.g. 0.05 for 5%)
CM_FLOOR          — decimal fraction (e.g. 0.65 for 65%)
TARGET_CM         — decimal fraction (e.g. 0.70 for 70%)
PREMIUM_MULTIPLIER — decimal (e.g. 1.03)
MAX_PRICE_RATIO   — decimal (e.g. 1.25)
RESET_DEPOSIT     — rupees (e.g. 1000)
RESET_DISCOUNT    — decimal fraction (e.g. 0.12 for 12%)`;

let _current: PricingConfig = { ...FALLBACK_CONFIG };
let _warmingPromise: Promise<void> | null = null;
let _lastWarmedAt = 0;
let _cachedFileId: string | null = null;

// ── Helpers ───────────────────────────────────────────────────────────────────

function rulebookPath(): string {
  return (
    process.env.PRICING_RULEBOOK_PATH ||
    path.join(process.cwd(), 'lib', 'pricing', 'rulebook.pdf')
  );
}

async function uploadPdf(bytes: Buffer): Promise<string | null> {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) return null;

  const form = new FormData();
  form.append('purpose', 'user_data');
  form.append(
    'file',
    new Blob([new Uint8Array(bytes)], { type: 'application/pdf' }),
    'pricing_rulebook.pdf',
  );

  const res = await fetch(OPENAI_FILES_URL, {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}` },
    body: form,
  });

  if (!res.ok) {
    console.error('[PricingConfig] OpenAI upload failed:', res.status, await res.text().catch(() => ''));
    return null;
  }

  const data = (await res.json()) as { id?: string };
  return data.id ?? null;
}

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
  const p = rulebookPath();
  if (!fs.existsSync(p)) {
    console.warn('[PricingConfig] Rulebook PDF not found at', p, '— using fallback values');
    return;
  }

  try {
    const bytes = fs.readFileSync(p);

    if (!_cachedFileId) {
      _cachedFileId = await uploadPdf(bytes);
    }
    if (!_cachedFileId) {
      console.warn('[PricingConfig] PDF upload failed — using fallback values');
      return;
    }

    const raw = await callResponsesApi({
      model: EXTRACTION_MODEL,
      instructions: INSTRUCTIONS,
      userText: 'Extract the 10 pricing variables from this rulebook.',
      fileIds: [_cachedFileId],
      jsonObject: true,
    });

    if (!raw) { console.warn('[PricingConfig] LLM returned null — using fallback values'); return; }

    let parsed: Record<string, unknown>;
    try { parsed = JSON.parse(raw); } catch {
      console.warn('[PricingConfig] JSON parse error — using fallback values'); return;
    }

    const config = validate(parsed);
    if (!config) { console.warn('[PricingConfig] Validation failed — using fallback values'); return; }

    _current = config;
    _lastWarmedAt = Date.now();
    console.log('[PricingConfig] Loaded from rulebook:', JSON.stringify(config));
  } catch (err) {
    console.error('[PricingConfig] Load error — using fallback values:', err);
  }
}

// ── Public API ────────────────────────────────────────────────────────────────

/** Trigger a (re)load of config from the rulebook PDF. De-duplicated. */
export function warmPricingConfig(): Promise<void> {
  if (!_warmingPromise) {
    _warmingPromise = doWarm().finally(() => { _warmingPromise = null; });
  }
  return _warmingPromise;
}

/**
 * Returns the current config synchronously (fallback until first warm completes).
 * Triggers a background re-warm when TTL has expired.
 */
export function getPricingConfigSync(): PricingConfig {
  const expired = Date.now() - _lastWarmedAt > CACHE_TTL_MS;
  if (expired && !_warmingPromise) {
    warmPricingConfig().catch(() => {});
  }
  return _current;
}

/**
 * Returns the current config, waiting for the initial load to complete first.
 * Use this when you can afford to await (e.g. IPD generation pipeline).
 */
export async function getPricingConfig(): Promise<PricingConfig> {
  const expired = Date.now() - _lastWarmedAt > CACHE_TTL_MS;
  if (expired) await warmPricingConfig();
  return _current;
}

// Auto-warm on module import (server-side only, fire-and-forget)
if (typeof window === 'undefined') {
  warmPricingConfig().catch(() => {});
}
