/**
 * Getting results back out: the consolidated PDF, the machine-readable values, and the package
 * catalogue the booking's package codes come from.
 *
 * Webhooks push these when they are ready, so these calls exist for the cases a push does not
 * cover — a webhook we missed while deploying, an admin asking for a report now, or a booking
 * whose report was generated before the webhook was pointed at us.
 */

import { redcliffeRequest, RedcliffeApiError } from '@/lib/redcliffe/client';

export interface RedcliffeConsolidatedReport {
    bookingId: number;
    name: string | null;
    phone: string | null;
    reportUrl: string | null;
    generatedAt: string | null;
    customerEmail: string | null;
    referenceData: string | null;
}

/**
 * The final PDF for a booking, or null when one has not been generated yet.
 *
 * Their response key is `Report_url` — capitalised, and in the documentation it carries a
 * smart quote. Both spellings are read here rather than trusting either.
 */
export async function getConsolidatedReport(
    bookingId: number,
): Promise<RedcliffeConsolidatedReport | null> {
    let body: Record<string, unknown>;
    try {
        body = await redcliffeRequest<Record<string, unknown>>({
            path: `/api/external/v2/get-consolidated-report/${bookingId}`,
            timeoutMs: 30000,
        });
    } catch (err) {
        // "Dont have a matching booking" means no report yet, which is not an error worth
        // propagating to a caller that is polling.
        if (err instanceof RedcliffeApiError && err.status < 500) return null;
        throw err;
    }
    if (!body) return null;

    // They answer a booking with no report yet by putting the literal string "no report" in
    // the url field rather than leaving it out, so a truthiness check is not enough.
    const raw =
        pickString(body, 'Report_url') ??
        pickString(body, 'report_url') ??
        pickString(body, 'ReportUrl');
    const url = raw && /^https?:\/\//i.test(raw) ? raw : null;

    return {
        bookingId: typeof body.id === 'number' ? body.id : bookingId,
        name: pickString(body, 'name'),
        phone: pickString(body, 'phonenumber'),
        reportUrl: url,
        generatedAt: pickString(body, 'timestamp'),
        customerEmail: pickString(body, 'customer_email'),
        referenceData: pickString(body, 'reference_data') ?? pickString(body, 'client_refid'),
    };
}

/**
 * Test values as data rather than a PDF. This is what makes a Redcliffe collection as useful
 * to the plan as an uploaded report we had to read with an LLM — the numbers arrive already
 * structured, so nothing has to be transcribed.
 */
export async function getDigitalReport(bookingId: number): Promise<unknown | null> {
    try {
        return await redcliffeRequest<unknown>({
            path: `/api/external/v2/get-digital-report/${bookingId}`,
            timeoutMs: 30000,
        });
    } catch (err) {
        if (err instanceof RedcliffeApiError && err.status < 500) return null;
        throw err;
    }
}

export interface RedcliffePackage {
    id: number | null;
    name: string;
    code: string | null;
    description: string | null;
    parameters: number | null;
    packagePrice: number | null;
    offerPrice: number | null;
    fastingTime: string | null;
    tatTime: string | null;
    recommendedGender: string | null;
    recommendedAge: string | null;
}

/**
 * The packages mapped to our partner account, which is where a bookable `package_code` comes
 * from. Their note is worth heeding: staging carries sample packages, not ours, so the codes
 * that work here are not the codes that will work in production.
 */
export async function listPackages(search?: string): Promise<RedcliffePackage[]> {
    const body = await redcliffeRequest<{ data?: Record<string, unknown>[] }>({
        path: '/api/external/v2/center-package-data/',
        query: search ? { search } : undefined,
    });
    const rows = Array.isArray(body?.data) ? body.data : [];
    return rows.map((row) => {
        const prices = (row.package_center_prices ?? {}) as Record<string, unknown>;
        return {
            id: typeof row.id === 'number' ? row.id : null,
            name: pickString(row, 'name') ?? '',
            code: pickString(row, 'code'),
            description: pickString(row, 'description'),
            parameters:
                typeof row.parameter === 'number'
                    ? row.parameter
                    : typeof row.parameters === 'number'
                      ? row.parameters
                      : null,
            packagePrice: typeof prices.package_price === 'number' ? prices.package_price : null,
            offerPrice: typeof prices.offer_price === 'number' ? prices.offer_price : null,
            fastingTime: pickString(row, 'fasting_time'),
            tatTime: pickString(row, 'tat_time'),
            recommendedGender: pickString(row, 'recommended_gender'),
            recommendedAge: pickString(row, 'recommended_age'),
        };
    });
}

/** The individual parameters inside one package — production only, by their own note. */
export async function getPackageParameters(code: string): Promise<unknown | null> {
    try {
        return await redcliffeRequest<unknown>({
            path: '/api/external/v2/package-parameter-data/',
            query: { code },
        });
    } catch (err) {
        if (err instanceof RedcliffeApiError && err.status < 500) return null;
        throw err;
    }
}

function pickString(obj: Record<string, unknown>, key: string): string | null {
    const v = obj[key];
    return typeof v === 'string' && v.trim() ? v.trim() : null;
}
