import { QuizResponses } from '@/lib/types/quiz';

const STACK_MODEL =
  process.env.OPENAI_STACK_MODEL || 'gpt-5-mini-2025-08-07';

const QSM_FILE_ID =
  process.env.OPENAI_QSM_FILE_ID || '';
const MASTER_QUESTIONNAIRE_FILE_ID =
  process.env.OPENAI_MASTER_QUESTIONNAIRE_FILE_ID || '';
const BODY_SCORE_ENGINE_FILE_ID =
  process.env.OPENAI_BSE_FILE_ID || '';
const LAB_RULEBOOK_FILE_ID =
  process.env.OPENAI_LAB_RULEBOOK_FILE_ID || '';
const CLINICAL_RULEBOOK_FILE_ID =
  process.env.OPENAI_CLINICAL_RULEBOOK_FILE_ID || '';
const PRICING_RULEBOOK_FILE_ID =
  process.env.OPENAI_PRICING_RULEBOOK_FILE_ID || '';
const DIETARY_RULEBOOK_FILE_ID =
  process.env.OPENAI_DIETARY_RULEBOOK_FILE_ID || '';
const SKU_MASTER_FILE_ID =
  process.env.OPENAI_SKU_MASTER_FILE_ID || '';
const REPORTING_GOVERNANCE_FILE_ID =
  process.env.OPENAI_REPORTING_GOVERNANCE_FILE_ID || '';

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

  const fileIds = [
    QSM_FILE_ID,
    MASTER_QUESTIONNAIRE_FILE_ID,
    BODY_SCORE_ENGINE_FILE_ID,
    LAB_RULEBOOK_FILE_ID,
    CLINICAL_RULEBOOK_FILE_ID,
    PRICING_RULEBOOK_FILE_ID,
    DIETARY_RULEBOOK_FILE_ID,
    SKU_MASTER_FILE_ID,
    REPORTING_GOVERNANCE_FILE_ID,
  ].filter(Boolean);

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

  const body: any = {
    model: STACK_MODEL,
    temperature: 0.1,
    messages: [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userPrompt },
    ],
  };

  if (fileIds.length) {
    body.extra_body = { file_ids: fileIds };
  }

  const response = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
    },
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    const errorText = await response.text();
    console.error('OpenAI stack & pricing error:', errorText);
    return null;
  }

  const data = await response.json();
  const content = data?.choices?.[0]?.message?.content;
  if (typeof content !== 'string') {
    return null;
  }

  const parsed = parseJsonSafely<StackAndPricingResult>(content);
  return parsed;
}

