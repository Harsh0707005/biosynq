import { QuizResponses } from '@/lib/types/quiz';
import { callResponsesApi } from '@/lib/openai/responsesApi';
import { getLatestOpenAiFileIdsOrNull } from '@/lib/openai/latestFile';
import { parseJsonFromLlm } from '@/lib/llm/parseJsonFromLlm';
import { enrichStack } from '@/lib/stack-generation/enrichStackSkuServer';
import {
  MAX_STACK_DURATION_DAYS,
  MAX_STACK_DURATION_WEEKS,
  normalizeStackSkuDuration,
} from '@/lib/stack-generation/stackDuration';
import type { OpenAiFileType } from '@prisma/client';

const STACK_MODEL = process.env.OPENAI_STACK_MODEL || 'gpt-5-mini-2025-08-07';

export type StackSku = {
  skuCode: string;
  name: string;
  category: string;
  dosagePerDay: string;
  durationWeeks: number;
  durationDays?: number;
  frequency?: string;
  timing?: string;
  timingSlot?: string;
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

/** How many times to ask for a stack before giving up on a plan. */
const STACK_MAX_ATTEMPTS = 3;

export async function runStackAndPricingEngine(options: {
  questionnaire: QuizResponses;
  secondaryQuestionnaire: Record<string, any> | null;
  labs: Record<string, any> | null;
  bodyScores: Record<string, any> | null;
  signal?: AbortSignal;
}): Promise<StackAndPricingResult | null> {
  if (!hasOpenAiKey()) {
    console.warn('[StackPricing] No OPENAI_API_KEY — skipping stack & pricing engine');
    return null;
  }

  console.log('[StackPricing] ▶ Starting stack & pricing generation');
  console.log(`[StackPricing]   Labs: ${options.labs ? 'provided' : 'none'} | BodyScores: ${options.bodyScores ? 'provided' : 'none'}`);
  const t0 = Date.now();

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
    console.error('[StackPricing] ✗ Missing required OpenAI files in DB — aborting');
    return null;
  }
  console.log('[StackPricing]   File IDs resolved. Calling OpenAI...');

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
    `4) durationWeeks per SKU: integer 1–${MAX_STACK_DURATION_WEEKS} for the initial protocol. Uveraa month = ${MAX_STACK_DURATION_DAYS} days (NOT 28). durationWeeks=4 means the full ${MAX_STACK_DURATION_DAYS}-day kit month. Do NOT put day counts in durationWeeks.`,
    '5) frequency (when to take): MUST be exactly one of these closed labels — no other wording:',
    '   Empty Stomach | After Breakfast | During Workout | After Workout | After Dinner | Before Bedtime',
    '6) Compute pricing as per Pricing Rulebook V10:',
    '   - Use SKU costs to compute monthly COGS.',
    '   - Determine Base Tier (COGS Tier) with CM% >= CM_FLOOR.',
    '   - Apply Severity elevation if eligible, otherwise Premium via CBV * PREMIUM_MULTIPLIER.',
    '   - Never elevate more than one tier, never exceed Critical tier.',
    '   - Indicate if compression or enrichment was applied.',
    '7) Provide a short dietary guidance section as per Dietary Rulebook:',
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
    '        "dosagePerDay": "string (e.g. 1 tablet/day)",',
    `        "durationWeeks": number (1-${MAX_STACK_DURATION_WEEKS} only),`,
    '        "frequency": "exactly one of: Empty Stomach | After Breakfast | During Workout | After Workout | After Dinner | Before Bedtime",',
    '        "reason": "short reason",',
    '        "notes": "optional string"',
    '      }',
    '    ],',
    '    "optional": [',
    '      {',
    '        "skuCode": "SKU_CODE",',
    '        "name": "SKU Name",',
    '        "category": "foundation|correction|optimizer|performance|other",',
    '        "dosagePerDay": "string (e.g. 1 tablet/day)",',
    `        "durationWeeks": number (1-${MAX_STACK_DURATION_WEEKS} only),`,
    '        "frequency": "exactly one of: Empty Stomach | After Breakfast | During Workout | After Workout | After Dinner | Before Bedtime",',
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

  // The model sometimes answers with an empty stack, or the call comes back null, for answers that
  // plainly call for supplements (one person with six deficiencies got neither list). It is not
  // a property of the input, so it is asked again rather than leaving the plan with no stack.
  let parsed: StackAndPricingResult | null = null;
  for (let attempt = 1; attempt <= STACK_MAX_ATTEMPTS; attempt++) {
    if (options.signal?.aborted) return null;

    const content = await callResponsesApi({
      model: STACK_MODEL,
      instructions: systemPrompt,
      userText: userPrompt,
      fileIds: latestFileIds,
      jsonObject: true,
      signal: options.signal,
    });

    if (!content) {
      console.error(`[StackPricing] ✗ OpenAI returned null on attempt ${attempt}/${STACK_MAX_ATTEMPTS} (${Date.now() - t0}ms)`);
    } else {
      const candidate = parseJsonFromLlm<StackAndPricingResult>(content);
      if (candidate?.stack?.mandatory?.length) {
        parsed = candidate;
        break;
      }
      console.error(
        `[StackPricing] ✗ No mandatory SKUs on attempt ${attempt}/${STACK_MAX_ATTEMPTS} (${Date.now() - t0}ms). Response preview:`,
        content.slice(0, 400),
      );
    }

    if (attempt < STACK_MAX_ATTEMPTS) await new Promise((r) => setTimeout(r, 2000 * attempt));
  }

  if (!parsed) return null;

  parsed.stack.mandatory = (parsed.stack.mandatory ?? []).map(normalizeStackSkuDuration);
  parsed.stack.optional = (parsed.stack.optional ?? []).map(normalizeStackSkuDuration);
  parsed.stack = enrichStack(parsed.stack) as StackAndPricingResult['stack'];

  console.log(`[StackPricing] ✓ Done — mandatory=${parsed.stack?.mandatory?.length ?? 0} SKUs, optional=${parsed.stack?.optional?.length ?? 0} SKUs, price=₹${parsed.pricing?.price ?? 'N/A'}, tier=${parsed.pricing?.finalTier ?? 'N/A'} (${Date.now() - t0}ms)`);
  return parsed;
}

