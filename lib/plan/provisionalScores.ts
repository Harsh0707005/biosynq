import { calculateAllScores } from '@/lib/scoring/calculateScores';
import { detectDeficiencies } from '@/lib/deficiency/detectDeficiencies';
import type { BodyScores } from '@/lib/types/quiz';

export type DomainKey =
    | 'energy'
    | 'sleep'
    | 'stress'
    | 'gut'
    | 'skinHair'
    | 'hormonal';

export type DomainBand = 'Low' | 'Moderate' | 'Good';

export type ProvisionalDomain = {
    key: DomainKey;
    label: string;
    score: number;
    band: DomainBand;
};

export type ProvisionalReport = {
    overallScore: number;
    label: string;
    deficiencySignals: number;
    highPriority: number;
    domains: ProvisionalDomain[];
    isPlaceholder: boolean;
};

const DOMAIN_META: { key: DomainKey; label: string; scoreKey: keyof BodyScores }[] = [
    { key: 'energy', label: 'Energy', scoreKey: 'energyScore' },
    { key: 'sleep', label: 'Sleep', scoreKey: 'sleepScore' },
    { key: 'stress', label: 'Stress', scoreKey: 'stressScore' },
    { key: 'gut', label: 'Gut', scoreKey: 'gutScore' },
    { key: 'skinHair', label: 'Skin & Hair', scoreKey: 'skinHairScore' },
    { key: 'hormonal', label: 'Hormonal', scoreKey: 'hormonalScore' },
];

/** Demo-like placeholders when Part 1 answers are missing. */
export const PLACEHOLDER_PROVISIONAL: ProvisionalReport = {
    overallScore: 49,
    label: 'Needs attention',
    deficiencySignals: 6,
    highPriority: 5,
    domains: [
        { key: 'energy', label: 'Energy', score: 28, band: 'Low' },
        { key: 'sleep', label: 'Sleep', score: 31, band: 'Low' },
        { key: 'stress', label: 'Stress', score: 54, band: 'Moderate' },
        { key: 'gut', label: 'Gut', score: 26, band: 'Low' },
        { key: 'skinHair', label: 'Skin & Hair', score: 58, band: 'Moderate' },
        { key: 'hormonal', label: 'Hormonal', score: 52, band: 'Moderate' },
    ],
    isPlaceholder: true,
};

export function bandForScore(score: number): DomainBand {
    if (score < 45) return 'Low';
    if (score < 70) return 'Moderate';
    return 'Good';
}

export function labelForOverall(score: number): string {
    if (score < 50) return 'Needs attention';
    if (score < 70) return 'Room to improve';
    return 'On track';
}

/**
 * Build a provisional plan report from whatever quiz answers exist.
 * `calculateAllScores` tolerates missing Part 2 fields (they simply don't add severity).
 */
export function buildProvisionalReport(
    responses: Record<string, unknown>,
): ProvisionalReport {
    const answerKeys = Object.keys(responses).filter((k) => !k.startsWith('__'));
    if (answerKeys.length < 4) {
        return PLACEHOLDER_PROVISIONAL;
    }

    const scores = calculateAllScores(responses);
    const deficiencies = detectDeficiencies(responses, scores);
    const highPriority = deficiencies.filter((d) => d.severity === 'high').length;

    return {
        overallScore: scores.overallScore,
        label: labelForOverall(scores.overallScore),
        deficiencySignals: Math.max(deficiencies.length, 1),
        highPriority: Math.max(highPriority, deficiencies.length > 0 ? 1 : 0),
        domains: DOMAIN_META.map(({ key, label, scoreKey }) => {
            const score = Math.round(Number(scores[scoreKey]) || 0);
            return { key, label, score, band: bandForScore(score) };
        }),
        isPlaceholder: false,
    };
}
