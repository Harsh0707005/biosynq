/**
 * What an uploaded blood report has to contain before it can stand in for a Thyrocare panel.
 *
 * This is the list the site already promises people: /funnel/blood-report and the plan page
 * both say a report is "checked for required markers", and these are the eleven groups named
 * in that copy. It is deliberately narrower than the 74-marker Thyrocare panel we collect
 * ourselves — an outside lab report will never carry every derived index, but it does need to
 * cover the ground the plan is built on.
 *
 * Matching is by name against whatever the parser read out of the report, so each group lists
 * the spellings labs actually print. One hit anywhere in a group satisfies that group.
 */

export interface RequiredMarkerGroup {
    key: string;
    /** Shown to the person on the page and in the email, so it reads like their report. */
    label: string;
    patterns: RegExp[];
}

export const REQUIRED_MARKER_GROUPS: RequiredMarkerGroup[] = [
    {
        key: 'cbc',
        label: 'Complete blood count (CBC)',
        patterns: [
            /\bh(a)?emoglobin\b/i,
            /\bhb\b/i,
            /total\s+leu[ck]ocyte/i,
            /\bwbc\b/i,
            /platelet\s+count/i,
            /\btotal\s+rbc\b/i,
        ],
    },
    {
        key: 'hba1c',
        label: 'HbA1c',
        patterns: [/hba1c/i, /glyc(ated|osylated)\s+h(a)?emoglobin/i],
    },
    {
        key: 'fastingGlucose',
        label: 'Fasting glucose',
        patterns: [
            /fasting\s+(blood\s+)?(glucose|sugar)/i,
            /glucose[,\s-]*fasting/i,
            /\bfbs\b/i,
            /plasma\s+glucose/i,
        ],
    },
    {
        key: 'lipid',
        label: 'Lipid profile',
        patterns: [/cholesterol/i, /triglyceride/i, /\bhdl\b/i, /\bldl\b/i],
    },
    {
        key: 'liver',
        label: 'Liver function (LFT)',
        patterns: [
            /\bsgpt\b/i,
            /\bsgot\b/i,
            /\balt\b/i,
            /\bast\b/i,
            /bilirubin/i,
            /alkaline\s+phosphatase/i,
            /\balp\b/i,
            /\bggt\b/i,
        ],
    },
    {
        key: 'kidney',
        label: 'Kidney function (KFT)',
        patterns: [/creatinine/i, /\burea\b/i, /\bbun\b/i, /uric\s+acid/i],
    },
    {
        key: 'tsh',
        label: 'TSH',
        patterns: [/\btsh\b/i, /thyroid\s+stimulating/i],
    },
    {
        key: 'vitaminD',
        label: 'Vitamin D',
        patterns: [/vitamin\s*d\b/i, /25\s*[-–(]?\s*oh/i, /cholecalciferol/i],
    },
    {
        key: 'vitaminB12',
        label: 'Vitamin B12',
        patterns: [/vitamin\s*b\s*-?\s*12/i, /\bb12\b/i, /cobalamin/i],
    },
    {
        key: 'hsCrp',
        label: 'hs-CRP',
        patterns: [/hs\s*-?\s*crp/i, /high\s+sensitiv\w*\s+c\s*-?\s*reactive/i, /c\s*-?\s*reactive\s+protein/i],
    },
    {
        key: 'ferritin',
        label: 'Ferritin',
        patterns: [/ferritin/i],
    },
];

export interface MissingMarkerGroup {
    key: string;
    label: string;
}

export interface MarkerCheckResult {
    ok: boolean;
    checkedAt: string;
    /** Keys of the groups the report covers. */
    present: string[];
    missing: MissingMarkerGroup[];
    /** How many markers the parser read, so a failed check can be told apart from an unreadable file. */
    markersRead: number;
    /** The name printed on the report, when it shows one. */
    nameOnReport?: string | null;
    /** Whether that name is the person we know. */
    nameMatch?: 'match' | 'mismatch' | 'unknown';
    /** Collection date as YYYY-MM-DD, when the report shows one. */
    reportDate?: string | null;
    reportAgeDays?: number | null;
    /** Older than the recommended window, so we ask before using it. */
    stale?: boolean;
    /** Set when the person has looked at those warnings and chosen to go ahead anyway. */
    confirmedAt?: string | null;
}

/** A marker counts as present when its name matches, whatever value the lab printed. */
function groupIsPresent(group: RequiredMarkerGroup, names: string[]): boolean {
    return names.some((name) => group.patterns.some((pattern) => pattern.test(name)));
}

export function checkRequiredMarkers(
    markers: Array<{ name?: unknown }> | null | undefined,
): MarkerCheckResult {
    const names = (markers ?? [])
        .map((m) => (typeof m?.name === 'string' ? m.name.trim() : ''))
        .filter((name) => name.length > 0);

    const present: string[] = [];
    const missing: MissingMarkerGroup[] = [];

    for (const group of REQUIRED_MARKER_GROUPS) {
        if (groupIsPresent(group, names)) present.push(group.key);
        else missing.push({ key: group.key, label: group.label });
    }

    return {
        ok: missing.length === 0,
        checkedAt: new Date().toISOString(),
        present,
        missing,
        markersRead: names.length,
    };
}

/** Narrow a stored BloodReport.markerCheck back to a result we can read. */
export function parseStoredMarkerCheck(value: unknown): MarkerCheckResult | null {
    if (!value || typeof value !== 'object') return null;
    const raw = value as Partial<MarkerCheckResult>;
    if (typeof raw.ok !== 'boolean' || !Array.isArray(raw.missing)) return null;
    return {
        ok: raw.ok,
        checkedAt: typeof raw.checkedAt === 'string' ? raw.checkedAt : '',
        present: Array.isArray(raw.present) ? raw.present.filter((k): k is string => typeof k === 'string') : [],
        missing: raw.missing
            .filter((m): m is MissingMarkerGroup => !!m && typeof m === 'object' && typeof (m as MissingMarkerGroup).label === 'string')
            .map((m) => ({ key: String(m.key ?? ''), label: m.label })),
        markersRead: typeof raw.markersRead === 'number' ? raw.markersRead : 0,
        nameOnReport: typeof raw.nameOnReport === 'string' ? raw.nameOnReport : null,
        nameMatch:
            raw.nameMatch === 'match' || raw.nameMatch === 'mismatch' ? raw.nameMatch : 'unknown',
        reportDate: typeof raw.reportDate === 'string' ? raw.reportDate : null,
        reportAgeDays: typeof raw.reportAgeDays === 'number' ? raw.reportAgeDays : null,
        stale: raw.stale === true,
        confirmedAt: typeof raw.confirmedAt === 'string' ? raw.confirmedAt : null,
    };
}
