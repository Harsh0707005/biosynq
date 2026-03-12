import { NextRequest } from 'next/server';
import { calculateAllScores } from '@/lib/scoring/calculateScores';
import { detectDeficiencies } from '@/lib/deficiency/detectDeficiencies';

const PRELIM_MODEL =
  process.env.OPENAI_PRELIM_MODEL || 'gpt-5-mini-2025-08-07';

const QUESTIONNAIRE_FILE_ID = process.env.OPENAI_QUESTIONNAIRE_FILE_ID || 'file-PESZrNL2FGtFf4X8dsgLos';
const BODY_SCORE_ENGINE_FILE_ID = process.env.OPENAI_BODY_SCORE_FILE_ID || 'file-5dQD6hc4rqfj5ML31HYJ11';

type PreliminaryAssessmentResult = {
  severity_indices: Record<string, number>;
  domain_scores: {
    energy: number;
    sleep: number;
    stress: number;
    gut: number;
    skin_hair: number;
    hormonal: number;
  };
  body_score: number;
  deficiencies: string[];
  plan_categories: string[];
};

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

async function callOpenAiForPreliminaryAssessment(
  responses: Record<string, any>,
): Promise<PreliminaryAssessmentResult | null> {
  if (!hasOpenAiKey()) {
    return null;
  }

  try {
    const systemPrompt = [
      'You are the UVERAA preliminary scoring engine.',
      'Use ONLY the uploaded rulebooks:',
      '- UVERAA QUESTIONNAIRE SCORING MAP',
      '- UVERAA BODY SCORE ENGINE',
      'Steps:',
      '1) Convert questionnaire answers to severity indices (ESI, SSI, TSI, GSI etc. as defined).',
      '2) Calculate domain scores for: energy, sleep, stress, gut, skin_hair, hormonal.',
      '3) Calculate overall body score from these domains.',
      '4) Predict likely deficiencies.',
      '5) Suggest high-level plan categories (e.g. Energy Support, Stress & Sleep Balance, Gut Health, Skin & Hair, Hormonal Support).',
      'Return STRICT JSON ONLY with shape:',
      '{',
      ' "severity_indices": { "ESI": number, ... },',
      ' "domain_scores": {',
      '   "energy": number,',
      '   "sleep": number,',
      '   "stress": number,',
      '   "gut": number,',
      '   "skin_hair": number,',
      '   "hormonal": number',
      ' },',
      ' "body_score": number,',
      ' "deficiencies": string[],',
      ' "plan_categories": string[]',
      '}',
      'Do not include any explanation or markdown, only JSON.',
    ].join(' ');

    const userPrompt = JSON.stringify({
      questionnaire_answers: responses,
    });

    const response = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
      },
      body: JSON.stringify({
        model: PRELIM_MODEL,
        temperature: 0.1,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
        // Hint to OpenAI which uploaded files to use for context
        extra_body: {
          file_ids: [QUESTIONNAIRE_FILE_ID, BODY_SCORE_ENGINE_FILE_ID],
        },
      }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      console.error('OpenAI preliminary assessment error:', errorText);
      return null;
    }

    const data = await response.json();
    const content = data?.choices?.[0]?.message?.content;
    if (typeof content !== 'string') {
      return null;
    }

    const parsed = parseJsonSafely<PreliminaryAssessmentResult>(content);
    return parsed;
  } catch (error) {
    console.error('OpenAI preliminary assessment request failed:', error);
    return null;
  }
}

// Fallback to local deterministic scoring if OpenAI is unavailable
function fallbackPreliminaryAssessment(
  responses: Record<string, any>,
): PreliminaryAssessmentResult {
  const scores = calculateAllScores(responses);
  const deficiencies = detectDeficiencies(responses, scores);

  return {
    severity_indices: {},
    domain_scores: {
      energy: scores.energyScore,
      sleep: scores.sleepScore,
      stress: scores.stressScore,
      gut: scores.gutScore,
      skin_hair: scores.skinHairScore,
      hormonal: scores.hormonalScore,
    },
    body_score: scores.overallScore ?? 0,
    deficiencies: deficiencies.map((d) => d.name),
    plan_categories: [
      'Energy Support',
      'Stress & Sleep Balance',
      'Gut Health Support',
      'Skin & Hair Nutrition',
      'Hormonal Support',
    ],
  };
}

export async function runPreliminaryAssessmentFromRequest(
  req: NextRequest,
): Promise<{
  responses: Record<string, any>;
  assessment: PreliminaryAssessmentResult;
}> {
  const { responses } = await req.json();

  if (!responses || typeof responses !== 'object') {
    throw new Error('Invalid responses data');
  }

  const formattedResponses: Record<string, any> = { ...responses };

  // Minimal normalization – gender & goal fallbacks
  if (!formattedResponses['gender']) {
    formattedResponses['gender'] = 'Other';
  }

  let goal = 'Overall Wellness';
  if (formattedResponses['goals'] && typeof formattedResponses['goals'] === 'object') {
    const goalsData = formattedResponses['goals'] as {
      primary_goals?: string[];
      secondary_goals?: string[];
    };
    if (goalsData.primary_goals && goalsData.primary_goals.length > 0) {
      goal = goalsData.primary_goals[0];
    }
  } else if (formattedResponses['primary_goal']) {
    goal = formattedResponses['primary_goal'] as string;
  }
  formattedResponses['primary_goal'] = goal;

  const llmResult = await callOpenAiForPreliminaryAssessment(formattedResponses);
  const assessment =
    llmResult ??
    fallbackPreliminaryAssessment(formattedResponses);

  return { responses: formattedResponses, assessment };
}

export type { PreliminaryAssessmentResult };

