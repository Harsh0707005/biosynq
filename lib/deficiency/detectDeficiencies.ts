import { Deficiency, BodyScores } from '../types/quiz';

interface QuizResponses {
    [key: string]: string | string[] | number;
}

export function detectDeficiencies(
    responses: QuizResponses,
    scores: BodyScores
): Deficiency[] {
    const deficiencies: Deficiency[] = [];

    // Vitamin D - based on energy, immunity, and hormonal scores
    if (scores.energyScore < 60 || scores.hormonalScore < 60) {
        const severity = scores.energyScore < 40 || scores.hormonalScore < 40 ? 'high' :
            scores.energyScore < 60 || scores.hormonalScore < 60 ? 'moderate' : 'low';
        deficiencies.push({
            name: 'Vitamin D',
            severity,
            description: 'Possible deficiency detected based on energy levels and hormonal indicators',
        });
    }

    // Magnesium - based on sleep and stress scores
    if (scores.sleepScore < 65 || scores.stressScore < 65) {
        const severity = scores.sleepScore < 45 || scores.stressScore < 45 ? 'high' :
            scores.sleepScore < 65 || scores.stressScore < 65 ? 'moderate' : 'low';
        deficiencies.push({
            name: 'Magnesium',
            severity,
            description: 'Signs of low levels based on sleep quality and stress patterns',
        });
    }

    // Omega-3 - based on skin/hair, stress, and gut scores
    if (scores.skinHairScore < 70 || scores.stressScore < 65) {
        const severity = scores.skinHairScore < 50 ? 'high' :
            scores.skinHairScore < 70 ? 'moderate' : 'low';
        deficiencies.push({
            name: 'Omega-3',
            severity,
            description: 'Likely below optimal range based on skin health and inflammation markers',
        });
    }

    // B-Complex - based on energy and stress
    if (scores.energyScore < 65 || scores.stressScore < 60) {
        const severity = scores.energyScore < 45 ? 'high' :
            scores.energyScore < 65 ? 'moderate' : 'low';
        deficiencies.push({
            name: 'B-Complex Vitamins',
            severity,
            description: 'Indicated by low energy and stress-related symptoms',
        });
    }

    // Gut Imbalance - based on gut score
    if (scores.gutScore < 70) {
        const severity = scores.gutScore < 45 ? 'high' :
            scores.gutScore < 70 ? 'moderate' : 'low';
        deficiencies.push({
            name: 'Gut Microbiome Imbalance',
            severity,
            description: 'Moderate likelihood based on digestive symptoms',
        });
    }

    // Iron/Ferritin - based on energy, skin/hair, and specific symptoms
    const hairConcerns = responses.hair_concerns as string[];
    const hasHairFall = hairConcerns?.includes('I have noticeable hair fall');
    if (scores.energyScore < 60 || hasHairFall) {
        deficiencies.push({
            name: 'Iron/Ferritin',
            severity: scores.energyScore < 40 ? 'moderate' : 'low',
            description: 'Possible deficiency based on energy and hair health',
        });
    }

    // Zinc - based on immunity and skin/hair
    const fallSickFreq = responses.fall_sick_frequency as string;
    if (scores.skinHairScore < 65 || fallSickFreq === 'Very often' || fallSickFreq === '3–4 times a year') {
        deficiencies.push({
            name: 'Zinc',
            severity: fallSickFreq === 'Very often' ? 'moderate' : 'low',
            description: 'Indicated by immunity and skin/hair concerns',
        });
    }

    // Biotin - specific to hair concerns
    if (hairConcerns && hairConcerns.length > 2 && !hairConcerns.includes('None of these')) {
        deficiencies.push({
            name: 'Biotin',
            severity: 'low',
            description: 'May support hair health based on reported concerns',
        });
    }

    return deficiencies;
}
