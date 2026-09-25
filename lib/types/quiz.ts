// Quiz question types and data structures

export interface QuizQuestion {
    id: string;
    question: string;
    type: 'single' | 'multi' | 'text' | 'number' | 'height' | 'waist' | 'goals';
    optional?: boolean;
    /** Which half of the split questionnaire this question belongs to. */
    part?: 1 | 2;
    options?: string[];
    placeholder?: string;
    microPrompt?: string;
    conditional?: {
        dependsOn: string;
        value: string | string[];
    };
}

export interface QuizSection {
    id: string;
    title: string;
    screens: QuizScreen[];
}

export interface QuizScreen {
    id: string;
    title: string;
    subtitle?: string;
    questions: QuizQuestion[];
    microPrompt?: string;
}

export interface QuizResponse {
    questionId: string;
    answer: string | string[] | number | { primary_goals: string[]; secondary_goals: string[] };
}

/** Lifestyle quiz answers keyed by question id (API / evaluation shape). */
export type QuizResponses = Record<string, any>;

// Severity indices per UVERAA Scoring Map v2.1
export interface SeverityIndices {
    ESI: number;  // Energy Severity Index (0–18)
    SSI: number;  // Sleep Severity Index (0–18)
    TSI: number;  // Total Stress Index (0–14)
    GSI: number;  // Gut Severity Index (0–17)
    MLI: number;  // Metabolic Lifestyle Index (0–24)
    ILI: number;  // Inflammation Lifestyle Index (0–9)
    HRI: number;  // Hormonal Risk Index
    CLS: number;  // Compliance Likelihood Score
}

export interface BodyScores {
    energyScore: number;
    sleepScore: number;
    stressScore: number;
    gutScore: number;
    skinHairScore: number;
    hormonalScore: number;
    immunityScore: number;
    metabolicScore: number;
    overallScore: number;
}

export interface Deficiency {
    name: string;
    severity: 'low' | 'moderate' | 'high';
    description: string;
}

export interface NutrientRecommendation {
    category: string;
    supplements: string[];
    why: string;
    timeline: string;
    icon: string;
}
