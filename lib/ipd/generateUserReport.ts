/**
 * User Report Generation Engine
 *
 * Generates structured AI data for the patient health report, then renders
 * it through the exact HTML template (renderUserReportHtml) for pixel-perfect output.
 */

import { callResponsesApi } from '@/lib/openai/responsesApi';
import { getLatestOpenAiFileIdsOrNull } from '@/lib/openai/latestFile';
import { renderUserReportHtml } from './renderUserReportHtml';
import type { UserReportAiData } from './userReportTypes';
import type { OpenAiFileType } from '@prisma/client';

const USER_REPORT_MODEL = process.env.OPENAI_FINAL_MODEL || 'gpt-5-mini-2025-08-07';

export interface UserReportInput {
  patientId: string;
  patientName: string;
  patientFirstName: string;
  patientLastName: string;
  age: number;
  gender: string;
  diet: string;
  goals: string;
  reportDate: string;
  ipdSections: any[];
  ipdMetadata: Record<string, any>;
  domainScores: Record<string, number>;
  bodyScore: number;
  stack: {
    mandatory: any[];
    optional: any[];
  } | null;
  deficiencies: Array<{ name: string; severity: string; description: string }>;
  dietGuidance: Record<string, any> | null;
  doctorApproval: {
    doctor_name: string;
    approval_date: string;
    approval_status: string;
    user_report_released: boolean;
  };
}

export interface UserReportOutput {
  sections: UserReportSection[];
  htmlContent: string;
}

export interface UserReportSection {
  sectionNumber: number;
  title: string;
  content: string;
}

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

export async function generateUserReport(input: UserReportInput): Promise<UserReportOutput | null> {
  if (!process.env.OPENAI_API_KEY) {
    console.error('No OpenAI API key configured');
    return null;
  }

  const requiredTypes: OpenAiFileType[] = [
    'BODY_SCORE_ENGINE',
    'SKU_MASTER_LIST',
    'REPORTING_GOVERNANCE',
    'IPD_REPORT_SKILL',
    'DIETARY_RULEBOOK',
  ];
  const latestFileIds = await getLatestOpenAiFileIdsOrNull(requiredTypes);
  if (!latestFileIds) {
    console.error('[generateUserReport] Missing required OpenAI files in DB');
    return null;
  }

  const systemPrompt = `You are the UVERAA USER REPORT DATA ENGINE.

Analyze the patient's IPD data and return structured JSON for their personalized health report.

RETURN STRICT JSON ONLY — no markdown, no prose, no code fences. Just the JSON object.

Required JSON structure:
{
  "city": "<patient city from questionnaire>",
  "scoreVerdict": "<short verdict, e.g. 'Developing — Real Improvement Possible'>",
  "suppressors": ["<2-3 short phrases: what's pulling score down>"],
  "domainScores": {
    "energy": <0-100, from IPD energyScore>,
    "nutrient": <0-100, from IPD or derive from blood data>,
    "sleep": <0-100, from IPD sleepScore>,
    "metabolic": <0-100, from IPD stressScore or metabolicScore>,
    "gut": <0-100, from IPD gutScore>,
    "inflammation": <0-100, from IPD hormonalScore or inflammationScore>
  },
  "bloodObservations": [
    {
      "variant": "b",
      "icon": "🩸",
      "title": "<marker name and status, e.g. 'Vitamin D — Critical'>",
      "body": "<patient-specific clinical observation — HTML allowed: <strong>, <em>, <br>>",
      "isFull": false
    }
  ],
  "focusAreas": [
    {
      "icon": "⚡",
      "variant": "fp-a",
      "title": "<focus area title>",
      "body": "<patient-specific explanation, 3-5 sentences>",
      "isFull": false
    }
  ],
  "supplements": [
    {
      "name": "<User Display Name from SKU Master — NEVER include mg/IU/mcg/CFU>",
      "sub": "<brief formulation note or category>",
      "why": "<why this specific patient needs it — reference their actual data>",
      "benefit": "<primary benefit for this patient>"
    }
  ],
  "optionalAddons": [
    {
      "name": "<supplement display name>",
      "sub": "<category>",
      "why": "<why it would help this patient>",
      "pricePerMonth": <number>
    }
  ],
  "proteinTarget": <grams, based on 1.4g/kg of weight>,
  "weightKg": <patient weight from questionnaire>,
  "proteinRationale": "<one sentence explaining the protein target for this patient>",
  "dietaryRows": [
    { "icon": "🥗", "label": "<food group or habit>", "value": "<specific recommendation>", "isReduce": false }
  ],
  "timingNotes": ["→ <supplement timing note specific to this patient's stack>"],
  "interactionTitle": "<e.g. '✓ All Clear — No Interactions Identified' or '⚠ Review Recommended'>",
  "interactionText": "<2-3 sentences about interaction status for this patient>",
  "interactionChecklist": [
    { "isWarning": false, "text": "<safety/clearance note>" }
  ],
  "improvementPhases": [
    { "phase": "Phase 1", "when": "Weeks 1–4 (Foundation)", "items": ["<expected improvement>"] },
    { "phase": "Phase 2", "when": "Month 2 (Momentum)", "items": ["<expected improvement>"] },
    { "phase": "Phase 3", "when": "Month 3 (Optimization)", "items": ["<expected improvement>"] }
  ],
  "month2Title": "<Month 2 phase name>",
  "month2Text": "<2-3 sentences about what changes in month 2>",
  "month2Footnote": "<brief note about dosage changes or new additions>",
  "month3Title": "<Month 3 phase name> ✨",
  "month3Text": "<2-3 sentences about month 3 outcomes>",
  "month3Footnote": "<brief note about reassessment or maintenance>",
  "doctorNote": "<personalized quoted statement from doctor about this patient's plan>",
  "uveraaMRP": <monthly price if known, omit if unknown>,
  "marketMRP": <market comparison price if known, omit if unknown>
}

VARIANT GUIDE:
- bloodObservation variant: "b" = critical/rose, "c" = caution/amber, "a" = grey/mild, "d" = positive/parch
- focusArea variant: "fp-a" = orange accent, "fp-b" = blue-green, "fp-c" = purple, "fp-d" = teal

RULES:
- Pull ALL data from provided IPD — never guess or invent lab values
- NEVER include dosages (mg, IU, mcg, CFU) anywhere
- Supplement count in "supplements" array MUST exactly match IPD mandatory stack count
- Reference patient's actual scores, lab values, and goals in all text
- Use warm, encouraging, non-clinical language
- doctorNote should be a personal, motivating quote from the doctor to this specific patient
- 3-5 blood observations, 3-5 focus areas, 3-7 dietary rows, 3-6 timing notes`;

  const userPrompt = JSON.stringify({
    patient_id: input.patientId,
    patient_name: input.patientName,
    age: input.age,
    gender: input.gender,
    diet: input.diet,
    goals: input.goals,
    ipd_sections: input.ipdSections,
    ipd_metadata: input.ipdMetadata,
    domain_scores: input.domainScores,
    body_score: input.bodyScore,
    supplement_stack: input.stack,
    deficiencies: input.deficiencies,
    diet_guidance: input.dietGuidance,
    doctor_approval: input.doctorApproval,
  });

  try {
    const content = await callResponsesApi({
      model: USER_REPORT_MODEL,
      instructions: systemPrompt,
      userText: userPrompt,
      fileIds: latestFileIds,
    });

    if (!content) return null;

    const aiData = parseJsonSafely<UserReportAiData>(content);
    if (!aiData) {
      console.error('[generateUserReport] Failed to parse AI JSON response');
      return null;
    }

    const htmlContent = renderUserReportHtml(
      aiData,
      {
        name: input.patientName,
        firstName: input.patientFirstName,
        lastName: input.patientLastName,
        age: input.age,
        gender: input.gender,
        diet: input.diet,
        goals: input.goals,
        reportDate: input.reportDate,
        supplementCount: input.stack?.mandatory?.length ?? 0,
      },
      input.doctorApproval.doctor_name,
      input.doctorApproval.approval_date,
    );

    return {
      sections: [],
      htmlContent,
    };
  } catch (error) {
    console.error('User Report generation failed:', error);
    return null;
  }
}
