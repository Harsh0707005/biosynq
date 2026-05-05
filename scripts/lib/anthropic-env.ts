import Anthropic from '@anthropic-ai/sdk';

import { loadDotEnv } from './load-dot-env';

const DEFAULT_ANTHROPIC_BASE_URL = 'https://api.anthropic.com';

export function anthropicBaseUrl(): string {
  const raw = process.env.ANTHROPIC_BASE_URL?.trim() || DEFAULT_ANTHROPIC_BASE_URL;
  return raw.replace(/\/+$/, '');
}

export function normalizeApiKey(key: string): string {
  return key.replace(/^\uFEFF/, '').trim();
}

export function createAnthropicClient(repoRoot: string): Anthropic {
  loadDotEnv(repoRoot);

  const rawKey = process.env.ANTHROPIC_API_KEY;
  if (!rawKey) {
    throw new Error(
      'Missing ANTHROPIC_API_KEY. Add it to .env at the repo root or export it in your shell.',
    );
  }

  const apiKey = normalizeApiKey(rawKey);
  if (!apiKey) {
    throw new Error('ANTHROPIC_API_KEY is empty after trimming. Fix `.env` or your shell export.');
  }

  return new Anthropic({
    apiKey,
    baseURL: anthropicBaseUrl(),
  });
}
