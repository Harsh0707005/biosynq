import { prisma } from '@/lib/prisma/db';

export const DEFAULT_THYROCARE_PRICE_INR = 1200;
const THYROCARE_PRICE_KEY = 'thyrocare_blood_test_price_inr';

async function ensureSettingsTable() {
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS app_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMP NOT NULL DEFAULT NOW()
    )
  `);
}

export async function getThyrocarePriceInr(): Promise<number> {
  await ensureSettingsTable();
  const rows = await prisma.$queryRawUnsafe<Array<{ value: string }>>(
    `SELECT value FROM app_settings WHERE key = $1 LIMIT 1`,
    THYROCARE_PRICE_KEY,
  );
  if (!rows.length) return DEFAULT_THYROCARE_PRICE_INR;
  const parsed = Number(rows[0].value);
  if (!Number.isFinite(parsed) || parsed <= 0) return DEFAULT_THYROCARE_PRICE_INR;
  return Math.round(parsed);
}

export async function setThyrocarePriceInr(priceInr: number): Promise<void> {
  await ensureSettingsTable();
  await prisma.$executeRawUnsafe(
    `
      INSERT INTO app_settings (key, value, created_at, updated_at)
      VALUES ($1, $2, NOW(), NOW())
      ON CONFLICT (key)
      DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()
    `,
    THYROCARE_PRICE_KEY,
    String(Math.round(priceInr)),
  );
}
