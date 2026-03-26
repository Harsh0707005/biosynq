import { QuizResponses } from '@/lib/types/quiz';
import {
  evaluatePlan,
  BloodMarkers,
  PlanEvaluationResult,
} from '@/lib/plan-generation/evaluatePlan';
import { callResponsesApi } from '@/lib/openai/responsesApi';

const FINAL_MODEL = process.env.OPENAI_FINAL_MODEL || 'gpt-4o-mini';

const PLAN_FILE_IDS = [
  process.env.OPENAI_QSM_FILE_ID,
  process.env.OPENAI_BSE_FILE_ID,
  process.env.OPENAI_LAB_RULEBOOK_FILE_ID,
  process.env.OPENAI_CLINICAL_RULEBOOK_FILE_ID,
  process.env.OPENAI_DIETARY_RULEBOOK_FILE_ID,
  process.env.OPENAI_REPORTING_GOVERNANCE_FILE_ID,
].filter((id): id is string => Boolean(id));

export interface FinalPlanResult extends PlanEvaluationResult {
  domainScores?: {
    energy: number;
    sleep: number;
    metabolic: number;
    inflammation: number;
    gut: number;
    nutrientResilience: number;
  };
  overallScore?: number;
}

const hasOpenAiKey = (): boolean => !!process.env.OPENAI_API_KEY;

const parseJsonSafely = <T>(value: string): T | null => {
  try {
    return JSON.parse(value) as T;
  } catch {
    const jsonBlock = value.match(/\{[\s\S]*\}/);
    if (!jsonBlock) return null;
    try {
      return JSON.parse(jsonBlock[0]) as T;
    } catch {
      return null;
    }
  }
};

async function callOpenAiForFinalPlan(
  responses: QuizResponses,
  secondaryResponses: Record<string, any>,
  markers?: BloodMarkers,
): Promise<FinalPlanResult | null> {
  if (!hasOpenAiKey()) {
    return null;
  }

  try {
    const systemPrompt = [
      'You are the UVERAA FINAL PLAN ENGINE.',
      'Use ONLY these uploaded rulebooks:',
      '- UVERAA BODY SCORE ENGINE',
      '- UVERAA LAB INTERPRETATION & NORMALIZATION RULEBOOK',
      '- UVERAA CLINICAL RULEBOOK',
      'Inputs:',
      '- Questionnaire answers (lifestyle, symptoms).',
      '- Secondary questionnaire (diet, activity, medical, lifestyle).',
      '- Blood markers (already normalized to correct units).',
      'Tasks:',
      '1) Interpret labs with lab rulebook thresholds (including severity and escalation).',
      '2) Combine questionnaire + labs using Body Score Engine (lab-dominant) to compute 6 domains:',
      '   energy, sleep, metabolic, inflammation, gut, nutrientResilience, and an overall body score.',
      '3) Apply the Clinical Rulebook (modes, safety, contraindications) to decide which nutrients are appropriate.',
      '4) Output a structured list of nutrient recommendations with dosage, timing, priority and reason.',
      '5) Flag when nutritionist/doctor review is required based on risk or escalation.',
      'Output STRICT JSON ONLY with shape:',
      '{',
      '  "recommendedNutrients": [',
      '    {',
      '      "name": "Vitamin D3",',
      '      "dosage": "2000 IU",',
      '      "timing": "morning",',
      '      "priority": "high",',
      '      "reason": "Short reason",',
      '      "maxDosage": "4000 IU"',
      '    }',
      '  ],',
      '  "contraindications": ["string"],',
      '  "requiresNutritionistReview": true or false,',
      '  "reviewReason": "string",',
      '  "safetyFlags": {',
      '    "hasMedications": boolean,',
      '    "medications": string[],',
      '    "isPregnant": boolean,',
      '    "isBreastfeeding": boolean,',
      '    "hasRenalIssues": boolean,',
      '    "hasLiverIssues": boolean,',
      '    "hasIronOverload": boolean,',
      '    "medicalConditions": string[]',
      '  },',
      '  "domainScores": {',
      '    "energy": number,',
      '    "sleep": number,',
      '    "metabolic": number,',
      '    "inflammation": number,',
      '    "gut": number,',
      '    "nutrientResilience": number',
      '  },',
      '  "overallScore": number',
      '}',
      'Do not include explanations or markdown, only JSON.',
    ].join(' ');

    const userPrompt = JSON.stringify({
      questionnaire_answers: responses,
      secondary_questionnaire: secondaryResponses,
      blood_markers: markers ?? {},
    });

    const content = await callResponsesApi({
      model: FINAL_MODEL,
      instructions: systemPrompt,
      userText: userPrompt,
      fileIds: PLAN_FILE_IDS,
      temperature: 0.1,
    });

    if (!content) return null;

    const parsed = parseJsonSafely<FinalPlanResult>(content);
    return parsed;
  } catch (error) {
    console.error('OpenAI final plan request failed:', error);
    return null;
  }
}

export async function runFinalPlanEngine(
  responses: QuizResponses,
  secondaryResponses: Record<string, any>,
  markers?: BloodMarkers,
): Promise<FinalPlanResult> {
  const llmResult = await callOpenAiForFinalPlan(
    responses,
    secondaryResponses,
    markers,
  );

  if (llmResult) {
    return llmResult;
  }

  // Fallback to deterministic rule-based engine if LLM unavailable
  const fallback = evaluatePlan(responses, secondaryResponses, markers);

  return {
    ...fallback,
  };
}

