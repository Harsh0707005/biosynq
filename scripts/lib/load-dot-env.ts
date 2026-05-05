import path from 'node:path';
import { readFileSync, existsSync } from 'node:fs';

/**
 * Loads variables from `.env` at repo root (same convention as Next.js).
 * Does not override keys already set in the process environment.
 */
export function loadDotEnv(repoRoot: string): void {
  const envPath = path.join(repoRoot, '.env');
  if (!existsSync(envPath)) return;

  let content = readFileSync(envPath, 'utf8');
  if (content.charCodeAt(0) === 0xfeff) {
    content = content.slice(1);
  }
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;

    const eq = line.indexOf('=');
    if (eq <= 0) continue;

    const key = line.slice(0, eq).trim();
    if (!key || process.env[key] !== undefined) continue;

    let val = line.slice(eq + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    process.env[key] = val;
  }
}
