/**
 * Admin-composed choice messages sent from the WhatsApp inbox and the IPD user chat.
 *
 * Single choice is a native WhatsApp interactive message: reply buttons for 1–3 options,
 * a list for 4–10. Multiple choice has no Cloud API equivalent, so it is a numbered
 * list the user answers by replying with the numbers that apply.
 */

export const ADMIN_CHOICE_BUTTON_PREFIX = 'uv_admin_choice_';

export const ADMIN_CHOICE_MIN_OPTIONS = 2;
export const ADMIN_CHOICE_MAX_OPTIONS = 10;
/** Reply-button title limit (used when a single-choice message has at most 3 options). */
export const ADMIN_CHOICE_BUTTON_TITLE_MAX = 20;
/** List-row title limit (used when a single-choice message has 4–10 options). */
export const ADMIN_CHOICE_LIST_TITLE_MAX = 24;
export const ADMIN_CHOICE_MULTI_OPTION_MAX = 80;
export const ADMIN_CHOICE_BODY_MAX = 1024;

export type AdminChoiceMode = 'single' | 'multiple';

export interface AdminChoice {
    mode: AdminChoiceMode;
    options: string[];
}

export function isAdminChoiceButtonId(id: string | null | undefined): boolean {
    return (id ?? '').startsWith(ADMIN_CHOICE_BUTTON_PREFIX);
}

export function adminChoiceButtonId(index: number): string {
    return `${ADMIN_CHOICE_BUTTON_PREFIX}${index}`;
}

/** Max characters for one option label, given how it will be delivered. */
export function choiceOptionMaxLength(mode: AdminChoiceMode, optionCount: number): number {
    if (mode === 'multiple') return ADMIN_CHOICE_MULTI_OPTION_MAX;
    return optionCount <= 3 ? ADMIN_CHOICE_BUTTON_TITLE_MAX : ADMIN_CHOICE_LIST_TITLE_MAX;
}

/** Trim, drop blanks, and flatten newlines (button/list titles cannot contain them). */
export function normalizeChoiceOptions(options: string[]): string[] {
    return options
        .map((option) => option.replace(/\s+/g, ' ').trim())
        .filter(Boolean);
}

export function validateAdminChoice(choice: AdminChoice): string | null {
    if (choice.mode !== 'single' && choice.mode !== 'multiple') {
        return 'Choice type must be single or multiple.';
    }

    const options = normalizeChoiceOptions(choice.options);
    if (options.length < ADMIN_CHOICE_MIN_OPTIONS) {
        return `Add at least ${ADMIN_CHOICE_MIN_OPTIONS} options.`;
    }
    if (options.length > ADMIN_CHOICE_MAX_OPTIONS) {
        return `At most ${ADMIN_CHOICE_MAX_OPTIONS} options.`;
    }

    const maxLen = choiceOptionMaxLength(choice.mode, options.length);
    const tooLong = options.find((option) => option.length > maxLen);
    if (tooLong) {
        return `Each option must be ${maxLen} characters or fewer.`;
    }

    const seen = new Set<string>();
    for (const option of options) {
        const key = option.toLowerCase();
        if (seen.has(key)) return 'Options must be different from each other.';
        seen.add(key);
    }

    return null;
}

export function parseAdminChoice(input: unknown): { ok: true; choice: AdminChoice } | { ok: false; error: string } {
    if (!input || typeof input !== 'object') {
        return { ok: false, error: 'Invalid choice payload.' };
    }
    const raw = input as { mode?: unknown; options?: unknown };
    const mode = raw.mode === 'single' || raw.mode === 'multiple' ? raw.mode : null;
    if (!mode) return { ok: false, error: 'Choice type must be single or multiple.' };
    if (!Array.isArray(raw.options) || raw.options.some((option) => typeof option !== 'string')) {
        return { ok: false, error: 'Choice options must be text.' };
    }

    const choice: AdminChoice = {
        mode,
        options: normalizeChoiceOptions(raw.options as string[]),
    };
    const error = validateAdminChoice(choice);
    if (error) return { ok: false, error };
    return { ok: true, choice };
}

export function buildMultipleChoiceText(message: string, options: string[]): string {
    const lines = options.map((option, index) => `${index + 1}. ${option}`);
    return [
        message.trim(),
        '',
        'Select all that apply. Reply with the numbers, for example: 1, 3.',
        '',
        ...lines,
    ].join('\n');
}
