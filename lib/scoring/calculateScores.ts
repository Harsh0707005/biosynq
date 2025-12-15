import { BodyScores } from '../types/quiz';

interface QuizResponses {
    [key: string]: string | string[] | number;
}

export function calculateEnergyScore(responses: QuizResponses): number {
    let score = 100;

    // Energy levels
    const energyLevels = responses.energy_levels as string;
    if (energyLevels === 'Very low') score -= 40;
    else if (energyLevels === 'Low') score -= 25;
    else if (energyLevels === 'Average') score -= 10;

    // Energy crashes
    const crashes = responses.energy_crashes as string;
    if (crashes === 'Often') score -= 20;
    else if (crashes === 'Sometimes') score -= 10;

    // Wake refreshed
    const wakeRefreshed = responses.wake_refreshed as string;
    if (wakeRefreshed === 'Never') score -= 20;
    else if (wakeRefreshed === 'Sometimes') score -= 10;

    return Math.max(0, Math.min(100, score));
}

export function calculateSleepScore(responses: QuizResponses): number {
    let score = 100;

    // Sleep hours
    const sleepHours = responses.sleep_hours as string;
    if (sleepHours === 'Less than 5 hours') score -= 40;
    else if (sleepHours === '5–6 hours') score -= 25;
    else if (sleepHours === '6–7 hours') score -= 10;

    // Sleep quality
    const quality = responses.sleep_quality as string;
    if (quality === 'Poor') score -= 30;
    else if (quality === 'Okay') score -= 15;

    // Trouble falling asleep
    const troubleFalling = responses.trouble_falling_asleep as string;
    if (troubleFalling === 'Yes') score -= 15;
    else if (troubleFalling === 'Sometimes') score -= 8;

    // Wake during night
    const wakeDuring = responses.wake_during_night as string;
    if (wakeDuring === 'Often') score -= 15;
    else if (wakeDuring === 'Sometimes') score -= 8;

    return Math.max(0, Math.min(100, score));
}

export function calculateStressScore(responses: QuizResponses): number {
    let score = 100;

    const stressSymptoms = responses.stress_symptoms as string[];
    if (stressSymptoms && Array.isArray(stressSymptoms)) {
        const symptomsCount = stressSymptoms.filter(s => s !== 'None of the above').length;
        score -= symptomsCount * 15;
    }

    return Math.max(0, Math.min(100, score));
}

export function calculateGutScore(responses: QuizResponses): number {
    let score = 100;

    // Bloating
    const bloating = responses.bloating as string;
    if (bloating === 'Often') score -= 25;
    else if (bloating === 'Sometimes') score -= 12;

    // Acidity
    const acidity = responses.acidity as string;
    if (acidity === 'Often') score -= 25;
    else if (acidity === 'Sometimes') score -= 12;

    // Bowel regularity
    const regularity = responses.bowel_regularity as string;
    if (regularity === 'Frequently irregular') score -= 25;
    else if (regularity === 'Sometimes irregular') score -= 12;

    return Math.max(0, Math.min(100, score));
}

export function calculateSkinHairScore(responses: QuizResponses): number {
    let score = 100;

    const hairConcerns = responses.hair_concerns as string[];
    if (hairConcerns && Array.isArray(hairConcerns)) {
        const concernsCount = hairConcerns.filter(c => c !== 'None of these').length;
        score -= concernsCount * 8;
    }

    const skinConcerns = responses.skin_concerns as string[];
    if (skinConcerns && Array.isArray(skinConcerns)) {
        const concernsCount = skinConcerns.filter(c => c !== 'None of these').length;
        score -= concernsCount * 8;
    }

    return Math.max(0, Math.min(100, score));
}

export function calculateHormonalScore(responses: QuizResponses): number {
    let score = 100;

    const gender = responses.gender as string;

    if (gender === 'Female') {
        // Periods regular
        if (responses.periods_regular === 'No') score -= 20;

        // PMS symptoms
        const pms = responses.pms_symptoms as string;
        if (pms === 'Severe') score -= 30;
        else if (pms === 'Moderate') score -= 15;
        else if (pms === 'Mild') score -= 5;

        // PCOS
        if (responses.pcos_diagnosed === 'Yes') score -= 25;
    } else if (gender === 'Male') {
        const symptoms = responses.male_hormonal_symptoms as string[];
        if (symptoms && Array.isArray(symptoms)) {
            const symptomsCount = symptoms.filter(s => s !== 'None of these').length;
            score -= symptomsCount * 15;
        }
    }

    return Math.max(0, Math.min(100, score));
}

export function calculateOverallScore(scores: Omit<BodyScores, 'overallScore'>): number {
    const { energyScore, sleepScore, stressScore, gutScore, skinHairScore, hormonalScore } = scores;

    const average = (energyScore + sleepScore + stressScore + gutScore + skinHairScore + hormonalScore) / 6;

    return Math.round(average);
}

export function calculateAllScores(responses: QuizResponses): BodyScores {
    const energyScore = calculateEnergyScore(responses);
    const sleepScore = calculateSleepScore(responses);
    const stressScore = calculateStressScore(responses);
    const gutScore = calculateGutScore(responses);
    const skinHairScore = calculateSkinHairScore(responses);
    const hormonalScore = calculateHormonalScore(responses);

    const overallScore = calculateOverallScore({
        energyScore,
        sleepScore,
        stressScore,
        gutScore,
        skinHairScore,
        hormonalScore,
    });

    return {
        energyScore,
        sleepScore,
        stressScore,
        gutScore,
        skinHairScore,
        hormonalScore,
        overallScore,
    };
}
