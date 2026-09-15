/**
 * Visual tokens for the one-question-per-page questionnaire.
 *
 * Mirrors the /plan preliminary report (public/plan-assets/styles.css) so the questionnaire
 * and the report it leads to read as one product. The values are the same oklch tokens that
 * stylesheet defines; they are copied rather than imported because that stylesheet is a
 * compiled build scoped to the /plan layout and would drag its base styles onto this route.
 */

import type { CSSProperties } from 'react';

export const QUIZ_THEME_VARS = {
    '--q-cream': 'oklch(96.36% .0124 75.37)',
    '--q-cream-2': 'oklch(93.23% .0205 74.66)',
    '--q-paper': 'oklch(100% 0 89.88)',
    '--q-ink': 'oklch(19.87% .0116 73.24)',
    '--q-ink-2': 'oklch(32.98% .0169 70.91)',
    '--q-muted': 'oklch(52.9% .0215 75.15)',
    '--q-hairline': 'oklch(89.92% .0235 75.85)',
    '--q-primary': 'oklch(64.29% .2045 34.05)',
    '--q-primary-hover': 'oklch(56.06% .1829 33.89)',
    '--q-primary-soft': 'oklch(96.5% .03 40)',
    '--q-danger': 'oklch(57.7% .215 27.33)',
    '--q-serif': '"Fraunces", ui-serif, Georgia, serif',
    '--q-sans': '"Inter", ui-sans-serif, system-ui, sans-serif',
    '--q-mono': '"Space Mono", ui-monospace, monospace',
} as CSSProperties;

export const QUIZ_FONTS_HREF =
    'https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,400;9..144,500;9..144,600&family=Inter:wght@400;500;600&family=Space+Mono:wght@400;700&display=swap';
