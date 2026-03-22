import { Deficiency, BodyScores } from '../types/quiz';

interface QuizResponses {
    [key: string]: any;
}

export function detectDeficiencies(
    responses: QuizResponses,
    scores: BodyScores
): Deficiency[] {
    const deficiencies: Deficiency[] = [];

    // Vitamin D - based on energy, immunity, hormonal scores + sunExposure proxy
    if (scores.energyScore < 60 || scores.hormonalScore < 60 ||
        responses.sunExposure === 'Less than 15 minutes') {
        const severity = scores.energyScore < 40 || scores.hormonalScore < 40 ? 'high' :
            scores.energyScore < 60 || scores.hormonalScore < 60 ? 'moderate' : 'low';
        deficiencies.push({
            name: 'Vitamin D',
            severity,
            description: 'Possible deficiency detected based on energy levels, hormonal indicators, and sun exposure',
        });
    }

    // Magnesium - based on sleep and stress scores (SSI Band 3+)
    if (scores.sleepScore < 65 || scores.stressScore < 65) {
        const severity = scores.sleepScore < 45 || scores.stressScore < 45 ? 'high' :
            scores.sleepScore < 65 || scores.stressScore < 65 ? 'moderate' : 'low';
        deficiencies.push({
            name: 'Magnesium',
            severity,
            description: 'Signs of low levels based on sleep quality and stress patterns',
        });
    }

    // Omega-3 - based on skin/hair, stress, and fish frequency
    const fishFreq = responses.fishFrequency;
    const omegaGapHigh = !fishFreq || fishFreq === 'Never or rarely (less than once a month)';
    if (scores.skinHairScore < 70 || scores.stressScore < 65 || omegaGapHigh) {
        const severity = scores.skinHairScore < 50 || omegaGapHigh ? 'high' :
            scores.skinHairScore < 70 ? 'moderate' : 'low';
        deficiencies.push({
            name: 'Omega-3',
            severity,
            description: 'Likely below optimal range based on skin health, inflammation markers, and dietary intake',
        });
    }

    // B-Complex - based on energy and stress, diet type (veg/vegan = B12 risk)
    const dietType = responses.dietType;
    const b12Risk = dietType === 'Vegan (no animal products)' || dietType === 'Vegetarian (no meat, fish, or eggs)';
    if (scores.energyScore < 65 || scores.stressScore < 60 || b12Risk) {
        const severity = scores.energyScore < 45 || (dietType === 'Vegan (no animal products)') ? 'high' :
            scores.energyScore < 65 ? 'moderate' : 'low';
        deficiencies.push({
            name: 'B-Complex Vitamins',
            severity,
            description: 'Indicated by low energy, stress-related symptoms, and dietary profile',
        });
    }

    // Gut Imbalance - based on gut score + antibiotics
    if (scores.gutScore < 70 || responses.antibioticsLast6Months === 'Yes') {
        const severity = scores.gutScore < 45 || responses.antibioticsLast6Months === 'Yes' ? 'high' :
            scores.gutScore < 70 ? 'moderate' : 'low';
        deficiencies.push({
            name: 'Gut Microbiome Imbalance',
            severity,
            description: 'Detected based on digestive symptoms and antibiotic history',
        });
    }

    // Iron/Ferritin - based on energy, hair concerns (V2 field names)
    const hairConcerns = responses.hairConcerns as string[];
    const hasHairFall = hairConcerns?.includes('I have noticeable hair fall');
    if (scores.energyScore < 60 || hasHairFall) {
        deficiencies.push({
            name: 'Iron/Ferritin',
            severity: scores.energyScore < 40 ? 'moderate' : 'low',
            description: 'Possible deficiency based on energy and hair health',
        });
    }

    // Zinc - based on immunity, skin/hair, and hair concern count
    const sickFreq = responses.sickFrequency;
    const hairCount = Array.isArray(hairConcerns)
        ? hairConcerns.filter((c: string) => c !== 'None of these').length
        : 0;
    if (scores.skinHairScore < 65 || sickFreq === 'Very often' || sickFreq === '3–4 times a year' || hairCount >= 3) {
        deficiencies.push({
            name: 'Zinc',
            severity: sickFreq === 'Very often' ? 'moderate' : 'low',
            description: 'Indicated by immunity and skin/hair concerns',
        });
    }

    // Biotin - specific to hair concerns
    if (hairCount >= 2) {
        deficiencies.push({
            name: 'Biotin',
            severity: 'low',
            description: 'May support hair health based on reported concerns',
        });
    }

    return deficiencies;
}
