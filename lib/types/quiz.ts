// Quiz question types and data structures

export interface QuizQuestion {
    id: string;
    question: string;
    type: 'single' | 'multi' | 'text' | 'number' | 'height' | 'goals';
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

export interface BodyScores {
    energyScore: number;
    sleepScore: number;
    stressScore: number;
    gutScore: number;
    skinHairScore: number;
    hormonalScore: number;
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
