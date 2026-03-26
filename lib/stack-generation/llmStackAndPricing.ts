import { QuizResponses } from '@/lib/types/quiz';
import { callResponsesApi } from '@/lib/openai/responsesApi';
import { getLatestOpenAiFileIdsOrNull } from '@/lib/openai/latestFile';
import type { OpenAiFileType } from '@prisma/client';

const STACK_MODEL = process.env.OPENAI_STACK_MODEL || 'gpt-4o-mini';

export type StackSku = {
  skuCode: string;
  name: string;
  category: string;
  dosagePerDay: string;
  durationWeeks: number;
  reason: string;
  notes?: string;
  userSelectable?: boolean;
};

export type StackAndPricingResult = {
  stack: {
    mandatory: StackSku[];
    optional: StackSku[];
  };
  pricing: {
    cogsMonthly: number;
    cbv: number;
    baseTier: 'Baseline' | 'Priority' | 'Complex' | 'Critical';
    finalTier: 'Baseline' | 'Priority' | 'Complex' | 'Critical';
    elevationType: 'severity' | 'premium' | 'none';
    price: number;
    cmPercent: number;
    compressionApplied: boolean;
    enrichmentApplied: boolean;
  };
  diet: {
    proteinTargetGramsPerDay: number;
    fiberTargetGramsPerDay: number;
    keyDirectives: string[];
  };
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

export async function runStackAndPricingEngine(options: {
  questionnaire: QuizResponses;
  secondaryQuestionnaire: Record<string, any> | null;
  labs: Record<string, any> | null;
  bodyScores: Record<string, any> | null;
}): Promise<StackAndPricingResult | null> {
  if (!hasOpenAiKey()) {
    return null;
  }

  const requiredTypes: OpenAiFileType[] = [
    'QUESTIONNAIRE_SCORING_MAP',
    'MASTER_QUESTIONNAIRE',
    'BODY_SCORE_ENGINE',
    'LAB_RULEBOOK',
    'CLINICAL_RULEBOOK',
    'PRICING_RULEBOOK',
    'DIETARY_RULEBOOK',
    'SKU_MASTER_LIST',
    'REPORTING_GOVERNANCE',
  ];

  const latestFileIds = await getLatestOpenAiFileIdsOrNull(requiredTypes);
  if (!latestFileIds) {
    console.error('[runStackAndPricingEngine] Missing required OpenAI files in DB');
    return null;
  }

  const systemPrompt = [
    'You are the UVERAA STACK & PRICING ENGINE.',
    'You MUST obey these rulebooks and files strictly:',
    '- Questionnaire Scoring Map (how to interpret answers)',
    '- Master Final User Questionnaire (what each answer means)',
    '- Body Score Engine (domains and lab-dominant logic)',
    '- Lab Interpretation & Normalization Rulebook',
    '- Clinical Rulebook (eligibility, modes, mandatory vs optional, caps)',
    '- Pricing Rule Book V10 (COGS tier, single elevation cap, CBV logic)',
    '- SKU Master List (SKU codes, costs, MRPs, categories)',
    '- Dietary Rulebook (diet framing)',
    '',
    'Inputs:',
    '- questionnaire: primary lifestyle + symptoms answers',
    '- secondaryQuestionnaire: diet, activity, medical, lifestyle',
    '- labs: normalized lab markers',
    '- bodyScores: domain scores and overall score (if available)',
    '',
    'Tasks:',
    '1) Decide the mandatory stack:',
    '   - All clinically required foundations, corrections, and mode core SKUs.',
    '   - Cannot be user-deselected.',
    '2) Decide optional stack:',
    '   - Optimisers and performance SKUs that are safe add-ons.',
    '   - Must have userSelectable=true so front-end can present toggles.',
    '3) For all SKUs, map to actual SKU codes and names from SKU Master.',
    '4) Compute pricing as per Pricing Rulebook V10:',
    '   - Use SKU costs to compute monthly COGS.',
    '   - Determine Base Tier (COGS Tier) with CM% >= CM_FLOOR.',
    '   - Apply Severity elevation if eligible, otherwise Premium via CBV * PREMIUM_MULTIPLIER.',
    '   - Never elevate more than one tier, never exceed Critical tier.',
    '   - Indicate if compression or enrichment was applied.',
    '5) Provide a short dietary guidance section as per Dietary Rulebook:',
    '   - Protein target (grams/day) and fiber target.',
    '   - 3-5 bullet directives matched to preference, metabolic/gut/inflammation, and chosen stack.',
    '',
    'Output STRICT JSON ONLY. Shape:',
    '{',
    '  "stack": {',
    '    "mandatory": [',
    '      {',
    '        "skuCode": "SKU_CODE",',
    '        "name": "SKU Name",',
    '        "category": "foundation|correction|optimizer|performance|other",',
    '        "dosagePerDay": "string",',
    '        "durationWeeks": number,',
    '        "reason": "short reason",',
    '        "notes": "optional string"',
    '      }',
    '    ],',
    '    "optional": [',
    '      {',
    '        "skuCode": "SKU_CODE",',
    '        "name": "SKU Name",',
    '        "category": "foundation|correction|optimizer|performance|other",',
    '        "dosagePerDay": "string",',
    '        "durationWeeks": number,',
    '        "reason": "short reason",',
    '        "notes": "optional string",',
    '        "userSelectable": true',
    '      }',
    '    ]',
    '  },',
    '  "pricing": {',
    '    "cogsMonthly": number,',
    '    "cbv": number,',
    '    "baseTier": "Baseline" | "Priority" | "Complex" | "Critical",',
    '    "finalTier": "Baseline" | "Priority" | "Complex" | "Critical",',
    '    "elevationType": "severity" | "premium" | "none",',
    '    "price": number,',
    '    "cmPercent": number,',
    '    "compressionApplied": boolean,',
    '    "enrichmentApplied": boolean',
    '  },',
    '  "diet": {',
    '    "proteinTargetGramsPerDay": number,',
    '    "fiberTargetGramsPerDay": number,',
    '    "keyDirectives": [ "short bullet", "short bullet" ]',
    '  }',
    '}',
    'Do not include any explanatory text or markdown outside this JSON.',
  ].join(' ');

  const userPrompt = JSON.stringify({
    questionnaire: options.questionnaire,
    secondaryQuestionnaire: options.secondaryQuestionnaire ?? {},
    labs: options.labs ?? {},
    bodyScores: options.bodyScores ?? {},
  });

  const content = await callResponsesApi({
    model: STACK_MODEL,
    instructions: systemPrompt,
    userText: userPrompt,
    fileIds: latestFileIds,
    temperature: 0.1,
  });

  if (!content) return null;

  const parsed = parseJsonSafely<StackAndPricingResult>(content);
  return parsed;
}

