/**
 * Plan Evaluation Logic
 * This file contains the structured logic for evaluating user data and generating nutrient plans
 * WITHOUT AI - uses rule-based logic that can be configured by nutritionists
 */

import { QuizResponses } from '@/lib/types/quiz';

export interface BloodMarkers {
    vitaminD?: number; // ng/mL
    b12?: number; // pg/mL
    ferritin?: number; // ng/mL
    hba1c?: number; // %
    fastingGlucose?: number; // mg/dL
    totalCholesterol?: number; // mg/dL
    ldl?: number; // mg/dL
    hdl?: number; // mg/dL
    tsh?: number; // mIU/L
    t3?: number; // ng/dL
    t4?: number; // µg/dL
}

export interface SafetyFlags {
    hasMedications: boolean;
    medications: string[];
    isPregnant: boolean;
    isBreastfeeding: boolean;
    hasRenalIssues: boolean;
    hasLiverIssues: boolean;
    hasIronOverload: boolean;
    medicalConditions: string[];
}

export interface PlanEvaluationResult {
    recommendedNutrients: NutrientRecommendation[];
    contraindications: string[];
    requiresNutritionistReview: boolean;
    reviewReason: string;
    safetyFlags: SafetyFlags;
}

export interface NutrientRecommendation {
    name: string;
    dosage: string;
    timing: 'morning' | 'evening' | 'with-meal';
    priority: 'high' | 'medium' | 'low';
    reason: string;
    maxDosage?: string; // Safe upper limit
}

/**
 * A. Lifestyle & Symptom Signals Evaluation
 */
export function evaluateLifestyleSignals(responses: QuizResponses): {
    energyDeficiency: boolean;
    sleepDeficiency: boolean;
    stressDeficiency: boolean;
    gutDeficiency: boolean;
    skinHairDeficiency: boolean;
    hormonalDeficiency: boolean;
} {
    const energyLevels = responses.energy_levels || '';
    const sleepHours = Number(responses.sleep_hours) || 0;
    const sleepQuality = responses.sleep_quality || '';
    const stressLevels = responses.stress_levels || '';
    const gutIssues = Array.isArray(responses.gut_issues) ? responses.gut_issues : [];
    const skinConcerns = Array.isArray(responses.skin_concerns) ? responses.skin_concerns : [];
    const hairConcerns = Array.isArray(responses.hair_concerns) ? responses.hair_concerns : [];
    const gender = responses.gender || '';

    return {
        energyDeficiency: energyLevels === 'Low' || energyLevels === 'Very Low',
        sleepDeficiency: sleepHours < 6 || sleepQuality === 'Poor',
        stressDeficiency: stressLevels === 'High' || stressLevels === 'Very High',
        gutDeficiency: gutIssues.length > 0 && !gutIssues.includes('None of these'),
        skinHairDeficiency: (skinConcerns.length > 0 || hairConcerns.length > 0) && 
            (!skinConcerns.includes('None of these') || !hairConcerns.includes('None of these')),
        hormonalDeficiency: gender === 'Female' 
            ? (responses.periods_regular === 'No' || responses.pms_symptoms || responses.pcos_diagnosed === 'Yes')
            : (Array.isArray(responses.male_hormonal_symptoms) && responses.male_hormonal_symptoms.length > 0),
    };
}

/**
 * B. Blood Report Markers Evaluation
 */
export function evaluateBloodMarkers(markers: BloodMarkers): {
    vitaminDDeficient: boolean;
    b12Deficient: boolean;
    ironDeficient: boolean;
    glucoseAbnormal: boolean;
    lipidAbnormal: boolean;
    thyroidAbnormal: boolean;
} {
    return {
        vitaminDDeficient: markers.vitaminD !== undefined && markers.vitaminD < 30, // < 30 ng/mL is deficient
        b12Deficient: markers.b12 !== undefined && markers.b12 < 200, // < 200 pg/mL is deficient
        ironDeficient: markers.ferritin !== undefined && markers.ferritin < 15, // < 15 ng/mL is low
        glucoseAbnormal: (markers.hba1c !== undefined && markers.hba1c >= 5.7) || 
                        (markers.fastingGlucose !== undefined && markers.fastingGlucose >= 100),
        lipidAbnormal: (markers.totalCholesterol !== undefined && markers.totalCholesterol >= 200) ||
                      (markers.ldl !== undefined && markers.ldl >= 100),
        thyroidAbnormal: markers.tsh !== undefined && (markers.tsh < 0.4 || markers.tsh > 4.0),
    };
}

/**
 * C. Contraindication & Safety Checks
 */
export function checkSafetyFlags(
    responses: QuizResponses,
    secondaryResponses: Record<string, any>,
    markers?: BloodMarkers
): SafetyFlags {
    const medical = secondaryResponses.medical || {};
    const conditions = Array.isArray(medical.conditions) ? medical.conditions : [];
    const medications = medical.conditionDetails || [];
    
    const hasThyroid = conditions.includes('Thyroid (Hypo / Hyper)');
    const hasDiabetes = conditions.includes('Diabetes / Prediabetes');
    const hasHypertension = conditions.includes('Hypertension (High BP)');
    const hasHighCholesterol = conditions.includes('High Cholesterol');
    
    // Check for iron overload risk
    const ironOverload = markers?.ferritin !== undefined && markers.ferritin > 300;

    return {
        hasMedications: medications.length > 0,
        medications: medications.map((m: any) => m.medicationDetails || '').filter(Boolean),
        isPregnant: false, // Would need to be added to questionnaire
        isBreastfeeding: false, // Would need to be added to questionnaire
        hasRenalIssues: conditions.some((c: string) => c.toLowerCase().includes('kidney') || c.toLowerCase().includes('renal')),
        hasLiverIssues: conditions.some((c: string) => c.toLowerCase().includes('liver')),
        hasIronOverload: ironOverload,
        medicalConditions: conditions,
    };
}

/**
 * D. Optimization Logic - Avoid overlaps and cap at safe limits
 */
export function optimizeNutrientPlan(
    recommendations: NutrientRecommendation[],
    safetyFlags: SafetyFlags
): NutrientRecommendation[] {
    const optimized: NutrientRecommendation[] = [];
    const seenNutrients = new Set<string>();

    // Safe upper limits (can be configured by nutritionist)
    const safeLimits: Record<string, string> = {
        'Vitamin D3': '4000 IU',
        'Magnesium': '400 mg',
        'Zinc': '40 mg',
        'Iron': '45 mg',
        'B12': '1000 mcg',
    };

    for (const nutrient of recommendations) {
        const baseName = nutrient.name.split(' ')[0]; // Extract base name
        
        // Skip if already added (avoid duplicates)
        if (seenNutrients.has(baseName)) {
            continue;
        }

        // Check safe limits
        if (safeLimits[baseName] && nutrient.dosage) {
            const dosageMatch = nutrient.dosage.match(/\d+/);
            const limitMatch = safeLimits[baseName].match(/\d+/);
            if (dosageMatch && limitMatch) {
                const currentDosage = parseInt(dosageMatch[0]);
                const maxDosage = parseInt(limitMatch[0]);
                if (currentDosage > maxDosage) {
                    nutrient.dosage = safeLimits[baseName];
                }
            }
        }

        // Skip iron if iron overload risk
        if (safetyFlags.hasIronOverload && baseName.toLowerCase().includes('iron')) {
            continue;
        }

        optimized.push(nutrient);
        seenNutrients.add(baseName);
    }

    return optimized;
}

/**
 * Main Plan Evaluation Function
 */
export function evaluatePlan(
    responses: QuizResponses,
    secondaryResponses: Record<string, any>,
    markers?: BloodMarkers
): PlanEvaluationResult {
    // 1. Evaluate lifestyle signals
    const lifestyleSignals = evaluateLifestyleSignals(responses);

    // 2. Evaluate blood markers (if available)
    const bloodEvaluation = markers ? evaluateBloodMarkers(markers) : null;

    // 3. Check safety flags
    const safetyFlags = checkSafetyFlags(responses, secondaryResponses, markers);

    // 4. Generate initial recommendations
    const recommendations: NutrientRecommendation[] = [];

    // Energy support
    if (lifestyleSignals.energyDeficiency || bloodEvaluation?.b12Deficient) {
        recommendations.push({
            name: 'Vitamin B-Complex',
            dosage: '50-100 mg',
            timing: 'morning',
            priority: 'high',
            reason: 'Supports energy metabolism and reduces fatigue',
        });
    }

    // Sleep & Stress
    if (lifestyleSignals.sleepDeficiency || lifestyleSignals.stressDeficiency) {
        recommendations.push({
            name: 'Magnesium Glycinate',
            dosage: '200-400 mg',
            timing: 'evening',
            priority: 'high',
            reason: 'Helps calm stress and supports deeper sleep',
        });
    }

    // Gut health
    if (lifestyleSignals.gutDeficiency) {
        recommendations.push({
            name: 'Probiotic Blend',
            dosage: '12B CFU',
            timing: 'with-meal',
            priority: 'medium',
            reason: 'Improves digestion and reduces bloating',
        });
    }

    // Vitamin D
    if (lifestyleSignals.energyDeficiency || bloodEvaluation?.vitaminDDeficient) {
        recommendations.push({
            name: 'Vitamin D3',
            dosage: '2000 IU',
            timing: 'morning',
            priority: 'high',
            reason: 'Supports immunity, mood, and hormonal balance',
        });
    }

    // Iron
    if (bloodEvaluation?.ironDeficient && !safetyFlags.hasIronOverload) {
        recommendations.push({
            name: 'Iron Bisglycinate',
            dosage: '18-27 mg',
            timing: 'with-meal',
            priority: 'high',
            reason: 'Addresses iron deficiency',
        });
    }

    // 5. Check if nutritionist review is required
    const requiresReview = 
        safetyFlags.hasMedications ||
        safetyFlags.hasRenalIssues ||
        safetyFlags.hasLiverIssues ||
        safetyFlags.hasIronOverload ||
        (markers && (bloodEvaluation?.glucoseAbnormal || bloodEvaluation?.thyroidAbnormal));

    // 6. Optimize plan
    const optimizedRecommendations = optimizeNutrientPlan(recommendations, safetyFlags);

    return {
        recommendedNutrients: optimizedRecommendations,
        contraindications: safetyFlags.medicalConditions,
        requiresNutritionistReview: Boolean(requiresReview),
        reviewReason: requiresReview 
            ? 'Medical conditions or medications detected - requires nutritionist review'
            : '',
        safetyFlags,
    };
}

