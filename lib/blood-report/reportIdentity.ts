/**
 * Who a report belongs to and when it was taken.
 *
 * A report only means something for this person's doses if it is theirs and it is recent, so
 * these are read alongside the markers. Neither one rejects a report on its own: a lab can
 * print a name differently from the way someone signed up, and an older report is still worth
 * using if they say so. Both are raised with the person instead.
 */
import { callResponsesApi } from '@/lib/openai/responsesApi';

const MODEL = process.env.OPENAI_EXTRACTION_MODEL || process.env.OPENAI_FINAL_MODEL || 'gpt-5-mini-2025-08-07';

import { REPORT_STALE_DAYS } from '@/lib/blood-report/staleness';

// Re-exported so existing imports keep working; the value lives somewhere light enough for pages to use.
export { REPORT_STALE_DAYS };

export interface ReportIdentity {
    /** The patient name as printed, not normalized. Null when the report does not show one. */
    nameOnReport: string | null;
    /** Collection date preferred over report/print date, as YYYY-MM-DD. */
    reportDate: string | null;
}

const INSTRUCTIONS = `You read the header of a pathology lab report and return two facts.

Return JSON only, exactly: {"nameOnReport": string|null, "reportDate": string|null}

nameOnReport: the patient's name exactly as printed. Not the doctor, not the lab, not the
referring physician. Null if no patient name appears.

reportDate: the date the sample was collected, as YYYY-MM-DD. Prefer, in order: sample
collection date, registration/booking date, report/print date. Convert DD/MM/YYYY and
DD-MON-YYYY to YYYY-MM-DD. Indian reports are day-first: 03/04/2026 is 3 April 2026. Null if
no date appears.

Never guess either value. Null is correct when the report does not say.`;

function cleanName(value: unknown): string | null {
    if (typeof value !== 'string') return null;
    const name = value.replace(/\s+/g, ' ').trim();
    if (!name || /^(null|n\/?a|unknown|not (specified|available))$/i.test(name)) return null;
    return name.slice(0, 120);
}

function cleanDate(value: unknown): string | null {
    if (typeof value !== 'string') return null;
    const match = value.trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!match) return null;
    const date = new Date(`${match[0]}T00:00:00Z`);
    if (Number.isNaN(date.getTime())) return null;
    // A date in the future is a misread, not a report from next year.
    if (date.getTime() > Date.now() + 24 * 60 * 60 * 1000) return null;
    return match[0];
}

export async function extractReportIdentity(
    bloodReportText: string,
    options?: { signal?: AbortSignal },
): Promise<ReportIdentity> {
    const empty: ReportIdentity = { nameOnReport: null, reportDate: null };
    if (!bloodReportText?.trim()) return empty;

    // The header carries both facts; sending the whole report wastes tokens on marker tables.
    const header = bloodReportText.slice(0, 4000);

    const raw = await callResponsesApi({
        model: MODEL,
        instructions: INSTRUCTIONS,
        userText: header,
        jsonObject: true,
        signal: options?.signal,
    });
    if (!raw) return empty;

    try {
        const parsed = JSON.parse(raw) as Record<string, unknown>;
        return {
            nameOnReport: cleanName(parsed.nameOnReport),
            reportDate: cleanDate(parsed.reportDate),
        };
    } catch (error) {
        console.error('[reportIdentity] could not parse model output:', error);
        return empty;
    }
}

/** Strip titles, punctuation and case so "Mr. ARJUN SINGH" and "Arjun Singh" compare equal. */
function normalizeName(name: string): string[] {
    return name
        .toLowerCase()
        .replace(/\b(mr|mrs|ms|miss|dr|master|baby|b\/o|w\/o|s\/o|d\/o)\b\.?/g, ' ')
        .replace(/[^a-z\s]/g, ' ')
        .split(/\s+/)
        .filter((part) => part.length > 1);
}

export type NameMatch = 'match' | 'mismatch' | 'unknown';

/**
 * Whether the name on the report is the person we know.
 *
 * Deliberately generous: labs drop middle names, expand initials and reorder first and last
 * names. One shared name part is treated as a match, because wrongly telling someone their own
 * report belongs to a stranger is worse than letting a family member's report through to the
 * question we ask anyway.
 */
export function compareReportName(
    nameOnReport: string | null,
    accountName: string | null | undefined,
): NameMatch {
    if (!nameOnReport || !accountName?.trim()) return 'unknown';

    const reportParts = normalizeName(nameOnReport);
    const accountParts = normalizeName(accountName);
    if (reportParts.length === 0 || accountParts.length === 0) return 'unknown';

    const shared = reportParts.some((part) => accountParts.includes(part));
    return shared ? 'match' : 'mismatch';
}

/** Whole days between the report date and now; null when the report carries no date. */
export function reportAgeInDays(reportDate: string | null, now: Date = new Date()): number | null {
    if (!reportDate) return null;
    const taken = new Date(`${reportDate}T00:00:00Z`);
    if (Number.isNaN(taken.getTime())) return null;
    return Math.max(0, Math.floor((now.getTime() - taken.getTime()) / 86_400_000));
}

export function isReportStale(reportDate: string | null, now: Date = new Date()): boolean {
    const age = reportAgeInDays(reportDate, now);
    return age !== null && age > REPORT_STALE_DAYS;
}
