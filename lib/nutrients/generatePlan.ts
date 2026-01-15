import { NutrientRecommendation, Deficiency } from '../types/quiz';

export function generateNutrientPlan(
    deficiencies: Deficiency[],
    goal: string,
    gender: string
): NutrientRecommendation[] {
    const plan: NutrientRecommendation[] = [];

    // Card 1 — Energy Support
    plan.push({
        category: 'Energy Support',
        supplements: ['Vitamin B-complex', 'CoQ10'],
        why: 'Supports low energy, reduces fatigue',
        timeline: '10–14 days to feel improvement',
        icon: '🔋',
    });

    // Card 2 — Stress & Sleep Balance
    plan.push({
        category: 'Stress & Sleep Balance',
        supplements: ['Magnesium Glycinate', 'Ashwagandha'],
        why: 'Helps calm stress, supports deeper sleep',
        timeline: '2–3 weeks',
        icon: '😴',
    });

    // Card 3 — Gut Health Support
    plan.push({
        category: 'Gut Health Support',
        supplements: ['Probiotic Blend'],
        why: 'Improves digestion, reduces bloating',
        timeline: '3–4 weeks',
        icon: '🌿',
    });

    // Card 4 — Skin & Hair Nutrition
    const supplements = ['Zinc', 'Omega-3'];
    // Check if Biotin deficiency exists or if goal includes skin/hair
    if (deficiencies.some(d => d.name === 'Biotin') || goal.includes('Skin') || goal.includes('Hair')) {
        supplements.push('Biotin');
    }

    plan.push({
        category: 'Skin & Hair Nutrition',
        supplements,
        why: 'Supports clearer skin & stronger hair',
        timeline: '4–8 weeks',
        icon: '✨',
    });

    // Card 5 — Hormonal Support (Gender-specific)
    const hormonalSupplements: string[] = [];
    
    if (gender === 'Male') {
        hormonalSupplements.push('Vitamin D3', 'Zinc', 'Omega-3');
    } else if (gender === 'Female') {
        hormonalSupplements.push('Vitamin D3', 'Magnesium + B6', 'Omega-3', 'Inositol (if PCOS symptoms)');
    } else {
        // Default/Other
        hormonalSupplements.push('Vitamin D3', 'Omega-3');
    }

    plan.push({
        category: `Hormonal Support${gender === 'Male' || gender === 'Female' ? ` (${gender})` : ''}`,
        supplements: hormonalSupplements,
        why: 'Supports hormonal balance & performance',
        timeline: '3–6 weeks',
        icon: '⚧',
    });

    return plan;
}
