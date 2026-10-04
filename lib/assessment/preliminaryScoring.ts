/**
 * Preliminary Assessment — Deterministic Scoring Engine
 *
 * Per UVERAA_QUESTIONNAIRE_SCORING_MAP_V2_1:
 *   "All questionnaire inputs must be mapped using this document
 *    prior to Body Score execution. No natural-language interpretation is allowed."
 *
 * This module computes severity indices, domain scores, body score, and
 * deficiencies using ONLY the deterministic rules from the scoring map.
 * No LLM is involved in scoring.
 */

import { NextRequest } from 'next/server';
import { calculateAllScores, calculateAllIndices } from '@/lib/scoring/calculateScores';
import { detectDeficiencies } from '@/lib/deficiency/detectDeficiencies';
import { normalizeWaistInResponses } from '@/lib/quiz/measurements';

type DeficiencyResult = {
  name: string;
  severity: 'low' | 'moderate' | 'high';
  description: string;
};

type PreliminaryAssessmentResult = {
  severity_indices: Record<string, number>;
  domain_scores: {
    energy: number;
    sleep: number;
    stress: number;
    gut: number;
    skin_hair: number;
    hormonal: number;
    immunity: number;
    metabolic: number;
  };
  body_score: number;
  deficiencies: DeficiencyResult[];
  plan_categories: string[];
};

/**
 * Deterministic preliminary assessment — no LLM.
 * Computes all severity indices and domain scores per the scoring map.
 */
function runDeterministicAssessment(
  responses: Record<string, any>,
): PreliminaryAssessmentResult {
  const indices = calculateAllIndices(responses);
  const scores = calculateAllScores(responses);
  const deficiencies = detectDeficiencies(responses, scores);

  // Derive plan categories from detected deficiencies and scores
  const planCategories: string[] = [];

  if (scores.energyScore < 70) planCategories.push('Energy Support');
  if (scores.sleepScore < 70 || scores.stressScore < 70)
    planCategories.push('Stress & Sleep Balance');
  if (scores.gutScore < 70) planCategories.push('Gut Health Support');
  if (scores.skinHairScore < 70) planCategories.push('Skin & Hair Nutrition');
  if (scores.hormonalScore < 70) planCategories.push('Hormonal Support');
  if (scores.immunityScore < 70) planCategories.push('Immunity Support');
  if (scores.metabolicScore < 50) planCategories.push('Metabolic Health');

  // Ensure at least one plan category
  if (planCategories.length === 0) planCategories.push('General Wellness');

  return {
    severity_indices: {
      ESI: indices.ESI,
      SSI: indices.SSI,
      TSI: indices.TSI,
      GSI: indices.GSI,
      MLI: indices.MLI,
      ILI: indices.ILI,
      HRI: indices.HRI,
      CLS: indices.CLS,
    },
    domain_scores: {
      energy: scores.energyScore,
      sleep: scores.sleepScore,
      stress: scores.stressScore,
      gut: scores.gutScore,
      skin_hair: scores.skinHairScore,
      hormonal: scores.hormonalScore,
      immunity: scores.immunityScore,
      metabolic: scores.metabolicScore,
    },
    body_score: scores.overallScore,
    deficiencies: deficiencies.map((d) => ({
      name: d.name,
      severity: d.severity,
      description: d.description,
    })),
    plan_categories: planCategories,
  };
}

/**
 * Score a set of answers that are already in hand.
 *
 * The questionnaire is also finalized server-side, from the answers as they were saved, so the
 * scoring cannot live behind a request body.
 */
export function runPreliminaryAssessment(responses: Record<string, any>): {
  responses: Record<string, any>;
  assessment: PreliminaryAssessmentResult;
} {
  if (!responses || typeof responses !== 'object') {
    throw new Error('Invalid responses data');
  }

  const formattedResponses: Record<string, any> = normalizeWaistInResponses({ ...responses });

  // Minimal normalization — gender & goal fallbacks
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

  const assessment = runDeterministicAssessment(formattedResponses);

  return { responses: formattedResponses, assessment };
}

export async function runPreliminaryAssessmentFromRequest(
  req: NextRequest,
): Promise<{
  responses: Record<string, any>;
  assessment: PreliminaryAssessmentResult;
}> {
  const { responses } = await req.json();
  return runPreliminaryAssessment(responses);
}

export type { PreliminaryAssessmentResult };
