/**
 * Build display label → domain score for the funnel deficiency report,
 * matching app/quiz/complete/funnel-analysis-report-generated/page.tsx (data.scores.* keys).
 */
export function domainScoresFromBodyScoresJson(data: unknown): Record<string, number> {
    const o =
        data && typeof data === 'object' && !Array.isArray(data)
            ? (data as Record<string, unknown>)
            : {};
    const pairs: [string, string[]][] = [
        ['Energy', ['energyScore', 'energy']],
        ['Sleep', ['sleepScore', 'sleep']],
        ['Stress', ['stressScore', 'stress']],
        ['Gut', ['gutScore', 'gut']],
        ['Skin & Hair', ['skinHairScore', 'skinHair', 'skin_hair']],
        ['Hormonal', ['hormonalScore', 'hormonal']],
    ];
    const out: Record<string, number> = {};
    for (const [label, keys] of pairs) {
        for (const k of keys) {
            const v = o[k];
            if (typeof v === 'number') {
                out[label] = v;
                break;
            }
        }
    }
    return out;
}
