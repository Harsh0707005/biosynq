import { NutrientRecommendation, Deficiency } from '../types/quiz';

export function generateNutrientPlan(
    deficiencies: Deficiency[],
    goal: string,
    gender: string
): NutrientRecommendation[] {
    const plan: NutrientRecommendation[] = [];

    // Energy Support
    const energyDeficiencies = deficiencies.filter(d =>
        d.name === 'B-Complex Vitamins' || d.name === 'Iron/Ferritin' || d.name === 'Vitamin D'
    );

    if (energyDeficiencies.length > 0 || goal === 'Better Energy') {
        plan.push({
            category: 'Energy Support',
            supplements: ['Vitamin B-Complex', 'CoQ10', 'Iron (if needed)'],
            why: 'Supports low energy, reduces fatigue, and improves metabolic function',
            timeline: '10–14 days to feel improvement',
            icon: '🔋',
        });
    }

    // Stress & Sleep Balance
    const stressSleepDeficiencies = deficiencies.filter(d =>
        d.name === 'Magnesium'
    );

    if (stressSleepDeficiencies.length > 0 || goal === 'Improved Sleep' || goal === 'Stress Management') {
        plan.push({
            category: 'Stress & Sleep Balance',
            supplements: ['Magnesium Glycinate', 'Ashwagandha', 'L-Theanine'],
            why: 'Helps calm stress, supports deeper sleep, and improves recovery',
            timeline: '2–3 weeks',
            icon: '😴',
        });
    }

    // Gut Health Support
    const gutDeficiencies = deficiencies.filter(d =>
        d.name === 'Gut Microbiome Imbalance'
    );

    if (gutDeficiencies.length > 0) {
        plan.push({
            category: 'Gut Health Support',
            supplements: ['Probiotic Blend (12B CFU)', 'Digestive Enzymes'],
            why: 'Improves digestion, reduces bloating, and enhances nutrient absorption',
            timeline: '3–4 weeks',
            icon: '🌿',
        });
    }

    // Skin & Hair Nutrition
    const skinHairDeficiencies = deficiencies.filter(d =>
        d.name === 'Zinc' || d.name === 'Biotin' || d.name === 'Omega-3'
    );

    if (skinHairDeficiencies.length > 0 || goal === 'Skin & Hair Health') {
        const supplements = ['Zinc', 'Omega-3'];
        if (deficiencies.some(d => d.name === 'Biotin')) {
            supplements.push('Biotin');
        }

        plan.push({
            category: 'Skin & Hair Nutrition',
            supplements,
            why: 'Supports clearer skin, stronger hair, and reduces inflammation',
            timeline: '4–8 weeks',
            icon: '✨',
        });
    }

    // Hormonal Support
    if (goal === 'Hormonal Balance' || gender === 'Female' || gender === 'Male') {
        const supplements = ['Vitamin D3', 'Omega-3'];

        if (gender === 'Female') {
            supplements.push('Magnesium + B6', 'Inositol (if PCOS symptoms)');
        } else if (gender === 'Male') {
            supplements.push('Zinc', 'Ashwagandha');
        }

        plan.push({
            category: `Hormonal Support (${gender})`,
            supplements,
            why: 'Supports hormonal balance, energy, and reproductive health',
            timeline: '3–6 weeks',
            icon: '⚧',
        });
    }

    // Immunity Support
    const immunityDeficiencies = deficiencies.filter(d =>
        d.name === 'Zinc' || d.name === 'Vitamin D'
    );

    if (immunityDeficiencies.length > 0) {
        plan.push({
            category: 'Immunity Support',
            supplements: ['Vitamin D3', 'Zinc', 'Vitamin C'],
            why: 'Strengthens immune response and reduces frequency of illness',
            timeline: '4–6 weeks',
            icon: '🛡️',
        });
    }

    return plan;
}
