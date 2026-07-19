/**
 * IPD Generation Engine — Parallel Batch Architecture
 *
 * Instead of one 30K-token request, generates 3 focused parallel batches:
 *   Batch A (sections 01-04): Clinical assessment — BSE + Lab Rulebook files
 *   Batch B (sections 05,06,08,09): Supplement & safety — SKU Master + Clinical RB files
 *   Batch C (sections 07,10-17): Journey, commercial & ESI — IPD Skill file
 *
 * Each batch is ~7-9K tokens. All 3 run in parallel via Promise.all.
 * Results are merged and sorted by section number.
 */

import { callResponsesApi } from '@/lib/openai/responsesApi';
import { getLatestOpenAiFileIdsOrNull } from '@/lib/openai/latestFile';
import { getPricingConfig } from '@/lib/pricing/pricingConfig';

const IPD_MODEL = process.env.OPENAI_FINAL_MODEL || 'gpt-5-mini-2025-08-07';

export interface IPDInput {
  patientId: string;
  patientName: string;
  patientAge?: number | null;
  patientGender?: string | null;
  questionnaire: Record<string, any>;
  labs: Record<string, any> | null;
  /** Faithful LLM transcription of uploaded blood report (plain text). */
  bloodReportText?: string | null;
  // Preliminary assessment — deterministic scoring from UserAssessment
  severityIndices: Record<string, number>;
  domainScores: Record<string, number>;
  bodyScore: number;
  deficiencies: Array<{ name: string; severity: string; description: string }>;
  planCategories: string[];
  preliminaryLlmPack?: Record<string, any> | null;
  // Stack & pricing
  stack: { mandatory: any[]; optional: any[] } | null;
  pricing: Record<string, any> | null;
  dietGuidance: Record<string, any> | null;
  clinicalEvaluation: Record<string, any> | null;
  safetyFlags: Record<string, any> | null;
  recommendedNutrients?: Array<{ name: string; priority: string; reason: string; dosage?: string }>;
  /** External cancellation signal — aborts in-flight batch requests immediately. */
  signal?: AbortSignal;
}

export interface IPDSection {
  sectionNumber: number;
  title: string;
  content: string;
  sealedInternalBlock?: string;
}

export interface IPDOutput {
  sections: IPDSection[];
  metadata: {
    patientId: string;
    ipdVersion: string;
    generatedAt: string;
    rulebookVersions: Record<string, string>;
    activeModes: string[];
    escalationMode: boolean;
    stackCount: number;
    finalMRP: number | null;
  };
  rawJson: Record<string, any>;
}

const parseJsonSafely = <T>(value: string): T | null => {
  try { return JSON.parse(value) as T; } catch {}
  const block = value.match(/\{[\s\S]*\}/);
  if (!block) return null;
  try { return JSON.parse(block[0]) as T; } catch { return null; }
};

// ─── BATCH A: Sections 01-04 — Clinical Assessment ──────────────────────────
// Files: BSE (domain scoring) + Lab Rulebook (biomarker thresholds) + QSM (severity indices)
async function batchA(input: IPDInput): Promise<{ sections: IPDSection[]; metadata: IPDOutput['metadata'] } | null> {
  console.log('[IPD Batch A] ▶ Starting — Sections 01-04 (Clinical Assessment)');
  console.log('[IPD Batch A]   Files needed: BODY_SCORE_ENGINE, LAB_RULEBOOK, QUESTIONNAIRE_SCORING_MAP');
  const t0 = Date.now();
  const fileIds = await getLatestOpenAiFileIdsOrNull([
    'BODY_SCORE_ENGINE',
    'LAB_RULEBOOK',
    'MASTER_QUESTIONNAIRE',
    'QUESTIONNAIRE_SCORING_MAP',
  ]);
  if (!fileIds) {
    console.error('[IPD Batch A] ✗ Missing OpenAI file IDs — aborting');
    return null;
  }
  console.log('[IPD Batch A]   File IDs resolved. Calling OpenAI...');

  const system = `You are the UVERAA IPD ENGINE — Clinical Assessment module.
Generate EXACTLY sections 01, 02, 03, 04 of the IPD and a metadata block.

SECTION 01 — Health Snapshot
• Patient-facing content: Overall body score X/100 with interpretation band (0-40 Needs Attention / 41-60 Building Foundation / 61-75 Good Progress / 76-100 Thriving). 2-3 sentences of plain-English health narrative.
• sealedInternalBlock (MANDATORY — must include ALL of):
  - All domain scores from domain_scores: label, raw value/100, band
  - All severity indices from severity_indices: name, raw value, band (Band 1 Minimal / Band 2 Mild / Band 3 Moderate / Band 4 Severe)
  - Suppressor analysis: which domain is lowest and dragging the overall score
  - plan_categories list

SECTION 02 — Blood Work Analysis
• If blood_report_text is provided: use it as the authoritative source. Show every biomarker — name, value+unit, Uveraa reference range (from Lab Rulebook), status flag (Normal/Low/High/Critical), 1-sentence plain-language interpretation. Do not omit markers present in the transcription.
• Else if lab_results has structured data: show every biomarker the same way
• If neither blood_report_text nor lab_results has data: "Blood work not yet available. Your plan is based on your lifestyle and symptom assessment."
• When both blood_report_text and lab_results exist, prefer exact values from blood_report_text

SECTION 03 — Priority Deficiencies
• Use the deficiencies array. Show top 3 with: current status, plain-language health impact, what the plan targets
• If deficiencies is empty but domain scores exist with values below 70: derive 3 implied priority areas from lowest domain scores with plain-language explanation
• NEVER write "no deficiencies" if any domain score is below 70

SECTION 04 — Lifestyle Profile
• Use questionnaire_answers. Map field IDs to human labels. Summarise: sleep duration, sleep quality, stress level, diet type, exercise frequency, water intake, digestive symptoms, caffeine intake, screen time, sun exposure.

METADATA: Analyse all input data and compute:
• activeModes: identify any active clinical modes (Metabolic, PCOS, Liver, Fertility, Escalation, Anticoagulant, Renal) based on severity_indices bands and questionnaire flags
• escalationMode: true only if any lab value is in Critical band or ESI Band 4
• stackCount: count from supplement_stack_summary
• finalMRP: from pricing.price or pricing.finalMRP or null

OUTPUT — strict JSON only, no markdown:
{
  "sections": [
    {"sectionNumber": 1, "title": "Health Snapshot", "content": "<p>...</p>", "sealedInternalBlock": "<pre>...</pre>"},
    {"sectionNumber": 2, "title": "Blood Work Analysis", "content": "<p>...</p>"},
    {"sectionNumber": 3, "title": "Priority Deficiencies", "content": "<p>...</p>"},
    {"sectionNumber": 4, "title": "Lifestyle Profile", "content": "<p>...</p>"}
  ],
  "metadata": {
    "patientId": "string",
    "ipdVersion": "UV-IPD-v2.0",
    "generatedAt": "ISO date",
    "rulebookVersions": {"qsm": "v2.1", "bse": "v1.1", "clinicalRB": "v1.2", "labRB": "v1.0", "dietaryRB": "v1.1"},
    "activeModes": [],
    "escalationMode": false,
    "stackCount": 0,
    "finalMRP": null
  }
}`;

  const data = {
    patient_id: input.patientId,
    patient_name: input.patientName,
    patient_age: input.patientAge ?? null,
    patient_gender: input.patientGender ?? null,
    body_score_overall: input.bodyScore,
    domain_scores: input.domainScores,
    severity_indices: input.severityIndices,
    deficiencies: input.deficiencies,
    plan_categories: input.planCategories,
    preliminary_report: input.preliminaryLlmPack ?? null,
    questionnaire_answers: input.questionnaire,
    lab_results: input.labs,
    blood_report_text: input.bloodReportText ?? null,
    supplement_stack_summary: {
      mandatory_count: input.stack?.mandatory?.length ?? 0,
      optional_count: input.stack?.optional?.length ?? 0,
    },
    pricing: input.pricing ? { price: (input.pricing as any).price ?? (input.pricing as any).finalMRP ?? null } : null,
  };

  const raw = await callResponsesApi({ model: IPD_MODEL, instructions: system, userText: JSON.stringify(data), fileIds, signal: input.signal });
  if (!raw) {
    console.error(`[IPD Batch A] ✗ OpenAI returned null (${Date.now() - t0}ms)`);
    return null;
  }
  const parsed = parseJsonSafely<{ sections: IPDSection[]; metadata: IPDOutput['metadata'] }>(raw);
  if (!parsed?.sections?.length) {
    console.error(`[IPD Batch A] ✗ JSON parse failed (${Date.now() - t0}ms)`);
    return null;
  }
  console.log(`[IPD Batch A] ✓ Done — ${parsed.sections.length} sections, activeModes: [${parsed.metadata?.activeModes?.join(', ') || 'none'}], escalation: ${parsed.metadata?.escalationMode} (${Date.now() - t0}ms)`);
  return parsed;
}

// ─── BATCH B: Sections 05, 06, 08, 09 — Supplement & Lifestyle ──────────────
// Files: Clinical Rulebook (dosage + safety) + SKU Master (display names + COGS)
async function batchB(input: IPDInput): Promise<IPDSection[] | null> {
  console.log('[IPD Batch B] ▶ Starting — Sections 05, 06, 08, 09 (Supplements & Lifestyle)');
  console.log('[IPD Batch B]   Files needed: CLINICAL_RULEBOOK, SKU_MASTER_LIST, DIETARY_RULEBOOK');
  console.log(`[IPD Batch B]   Stack: ${input.stack?.mandatory?.length ?? 0} mandatory, ${input.stack?.optional?.length ?? 0} optional SKUs`);
  const t0 = Date.now();
  const fileIds = await getLatestOpenAiFileIdsOrNull([
    'CLINICAL_RULEBOOK',
    'SKU_MASTER_LIST',
    'DIETARY_RULEBOOK',
  ]);
  if (!fileIds) {
    console.error('[IPD Batch B] ✗ Missing OpenAI file IDs — aborting');
    return null;
  }
  console.log('[IPD Batch B]   File IDs resolved. Calling OpenAI...');

  const system = `You are the UVERAA IPD ENGINE — Supplement & Lifestyle module.
Generate EXACTLY sections 05, 06, 08, 09 of the IPD.

SECTION 05 — Personalized Supplement Stack
• Patient-facing content: For each supplement in recommended_nutrients or supplement_stack, show:
  - Display name (User Display Name from SKU Master, not clinical name)
  - What it does (plain English, no dosages)
  - When to take it (use the timingSlot value — MUST be exactly one of: Empty Stomach | After Breakfast | During Workout | After Workout | After Dinner | Before Bedtime)
  - Frequency in plain English (e.g. "Every day", "Every other day", "Twice daily")
  - Why it was chosen for this patient (connect to their specific domain score or deficiency — no mg/IU/mcg values)
  - Expected improvement timeline
• sealedInternalBlock: Full clinical detail per Clinical Rulebook v2.0 — for each supplement output ALL of:
  - skuCode: exact SKU code from SKU Master
  - dosage: exact dose (mg/IU/mcg/CFU)
  - frequency: MUST be exactly one closed taxonomy code — DAILY | TWICE_DAILY | EOD | E3D | WEEKLY | TWICE_WEEKLY | 6ON1OFF | LOADING | SPECIFIC. NEVER infer frequency from duration. NEVER use free-text here.
  - timingSlot: MUST be exactly one of — Empty Stomach | After Breakfast | During Workout | After Workout | After Dinner | Before Bedtime. No other wording.
  - duration: e.g. "3 months", "6-week hard stop", "3 months minimum (12 weeks)", "3 months — retest Day 60"
  - qtyPerMonth: computed as units_per_active_day × active_days where active_days comes from frequency code (DAILY=30, TWICE_DAILY=60, EOD=15, E3D=10, WEEKLY=4, TWICE_WEEKLY=8, 6ON1OFF=26, LOADING=per phase). NEVER derived from duration field.
  - sachet_days: for non-DAILY and non-TWICE_DAILY supplements only — explicit array of active day numbers (e.g. EOD: [1,3,5,7,9,11,13,15,17,19,21,23,25,27,29])
  - triggerFlag: which lab value or index/domain score triggered this supplement
  - triggerClass: lab | lifestyle | mode
  - clinicalRationale: per Clinical Rulebook v2.0 Section 10

SECTION 06 — Daily Protocol
• Group supplements by their timingSlot from Section 05 — use these exact slot headings only: Empty Stomach | After Breakfast | During Workout | After Workout | After Dinner | Before Bedtime
• For each slot list every supplement assigned to it with its frequency code in plain English
• Note any critical meal pairing requirements (e.g. Curcumin must be taken with fat-containing meal, Iron must be separate from minerals by 2+ hours)
• Simple HTML table or list format

SECTION 08 — Nutrition & Lifestyle Guide
• Protein target: estimate from patient_age and patient_gender using Mifflin-St Jeor approximation. State as "Your protein target: Xg per day"
• Prioritise Daily: 5-6 specific food/habit directives tied to the patient's lowest domain scores and diet type from questionnaire
• Reduce or Avoid: 4-5 specific items tied to the patient's symptom profile from questionnaire
• Daily Lifestyle Shifts: 4-6 behavioural directives — use active severity indices to drive recommendations (high SSI → sleep consistency, high TSI → stress techniques, low energy domain → morning light/movement)
• Supplement Timing Notes: 2-3 key food-supplement pairings from the stack

SECTION 09 — Drug & Supplement Interaction Check
• Check questionnaire_answers for: medications, diagnosed_conditions, takingAnticoagulants, medicalHistory, currentMedications (check all possible field names)
• For any medication or condition found: cross-reference with the supplement stack per Clinical Rulebook and flag interactions
• Keep interaction output short and human-readable:
  - 1 concise advisory line per interaction
  - Mention only the key risk + action
  - Avoid long mechanism/pathway explanations unless safety-critical
• If NO medications reported: "No current medications reported. All supplements in your plan are safe for general use. Please consult your doctor before adding any prescription medications."
• NEVER leave this section empty — always state what was checked from the questionnaire

OUTPUT — strict JSON only:
{
  "sections": [
    {"sectionNumber": 5, "title": "Personalized Supplement Stack", "content": "<p>...</p>", "sealedInternalBlock": "<pre>...</pre>"},
    {"sectionNumber": 6, "title": "Daily Protocol", "content": "<p>...</p>"},
    {"sectionNumber": 8, "title": "Nutrition & Lifestyle Guide", "content": "<p>...</p>"},
    {"sectionNumber": 9, "title": "Drug & Supplement Interaction Check", "content": "<p>...</p>"}
  ]
}`;

  const data = {
    patient_name: input.patientName,
    patient_age: input.patientAge ?? null,
    patient_gender: input.patientGender ?? null,
    domain_scores: input.domainScores,
    severity_indices: input.severityIndices,
    deficiencies: input.deficiencies,
    questionnaire_answers: input.questionnaire,
    recommended_nutrients: input.recommendedNutrients ?? [],
    supplement_stack: input.stack,
    diet_guidance: input.dietGuidance,
    safety_flags: input.safetyFlags,
    clinical_evaluation_notes: input.clinicalEvaluation ? {
      requiresReview: (input.clinicalEvaluation as any).requiresNutritionistReview ?? null,
      reviewReason: (input.clinicalEvaluation as any).reviewReason ?? null,
    } : null,
  };

  const raw = await callResponsesApi({ model: IPD_MODEL, instructions: system, userText: JSON.stringify(data), fileIds, signal: input.signal });
  if (!raw) {
    console.error(`[IPD Batch B] ✗ OpenAI returned null (${Date.now() - t0}ms)`);
    return null;
  }
  const parsed = parseJsonSafely<{ sections: IPDSection[] }>(raw);
  if (!parsed?.sections?.length) {
    console.error(`[IPD Batch B] ✗ JSON parse failed (${Date.now() - t0}ms)`);
    return null;
  }
  console.log(`[IPD Batch B] ✓ Done — ${parsed.sections.length} sections [${parsed.sections.map(s => `§${s.sectionNumber}`).join(', ')}] (${Date.now() - t0}ms)`);
  return parsed.sections;
}

// ─── BATCH C: Sections 07, 10-17 — Journey, Commercial & ESI ────────────────
// Files: IPD Skill (format spec) only — no clinical files needed
async function batchC(input: IPDInput): Promise<IPDSection[] | null> {
  console.log('[IPD Batch C] ▶ Starting — Sections 07, 10-17 (Journey, Commercial & ESI)');
  console.log('[IPD Batch C]   Files needed: IPD_REPORT_SKILL');
  console.log(`[IPD Batch C]   Pricing: finalMRP=${((input.pricing as any)?.finalMRP ?? (input.pricing as any)?.price) ?? 'N/A'}`);
  const t0 = Date.now();
  const fileIds = await getLatestOpenAiFileIdsOrNull([
    'IPD_REPORT_SKILL',
    'PRICING_RULEBOOK',
    'REPORTING_GOVERNANCE',
  ]);
  if (!fileIds) {
    console.error('[IPD Batch C] ✗ Missing OpenAI file IDs — aborting');
    return null;
  }
  console.log('[IPD Batch C]   File IDs resolved. Calling OpenAI...');

  const system = `You are the UVERAA IPD ENGINE — Journey, Commercial & ESI module.
Generate EXACTLY sections 07, 10, 11, 12, 13, 14, 15, 16, 17.

SECTION 07 — 90-Day Journey
• Week-by-week expectations personalised to the patient's lowest domain scores
• Day 30 milestone: expected changes in the domains scoring below 70
• Day 60 milestone: measurable improvements based on the supplement categories
• Day 90 milestone: target Body Score range based on starting score

SECTION 10 — Results Tracking
• Personalised to the patient's starting domain scores
• Feeling-based indicators tied to lowest domains (e.g. if sleep domain < 60 → "you should notice improved morning alertness by week 2-3")
• Visual indicators (skin/hair if skinHair domain low, weight/energy if metabolic low)
• Body Score evolution timeline: projected Month 2 and Month 3 scores

SECTION 11 — Support System
• Daily WhatsApp check-in times: 10:30am (morning dose), 3:00pm (afternoon dose), 9:00pm (evening dose) — only for dose timings that apply
• Monthly review trigger: when 7 sachets remain
• For concerns: reply to your WhatsApp conversation

SECTION 12 — Guarantee & Refund Policy
• 30-day Uveraa guarantee
• What the guarantee covers (measurable improvement in lowest-scoring domains)
• Refund conditions per Uveraa policy

SECTION 13 — Plan Investment
• Patient-facing: monthly kit cost from pricing (pricing.price or pricing.finalMRP), per-day cost, what's included (number of supplements, sachets, delivery, doctor review, WhatsApp support)
• Reset Advantage subscription option briefly described
• sealedInternalBlock: full pricing engine detail — COGS, OC, CBV, Min/Max/Internal/Market/Candidate/Final prices, GM%, and the rate variables. IMPORTANT: for rate variables (SHIPPING_COST, PACKAGING_COST, GATEWAY_RATE, GST_RATE, CM_FLOOR, TARGET_CM, PREMIUM_MULTIPLIER, MAX_PRICE_RATIO, RESET_DEPOSIT, RESET_DISCOUNT) use EXACTLY the values from pricing_config in the input data — do NOT infer or hallucinate these values from the rulebook file or from prior knowledge

SECTION 14 — Month 2 & 3 Adaptation Preview
• Based on current lowest domain scores: which areas are likely to improve and which may need stack adjustment
• Explain why personalisation continues month-to-month

SECTION 15 — Frequently Asked Questions
• 7 Q&A pairs personalised to this patient's specific supplements and health priorities
• Examples: storage questions, timing questions, questions about their specific deficiencies

SECTION 16 — Personalization Model
• Patient-facing (2-3 paragraphs): plain-language explanation of how Uveraa's engine personalised this plan
• sealedInternalBlock: QSM v2.1 indices computed, BSE v1.1 domains scored, Clinical RB v1.2 modes checked, plan categories matched, stack generation method

SECTION 17 — ESI — External Supplement Intelligence
• Hard separator required before this section: "═══ SECTION 17 — INTERNAL APPENDIX · NEVER DISTRIBUTE ═══"
• Layer A: supplements mentioned in clinical frameworks relevant to this patient's profile but NOT currently in the Uveraa SKU master
• Layer B: evidence-backed nutraceuticals relevant to this patient's domain scores NOT in any framework — each MUST include a safety/interaction note
• Minimum 3 signals, maximum 12. Every signal must reference actual patient data values (e.g. "ESI Band 3, energy domain 52/100 → Rhodiola rosea")

OUTPUT — strict JSON only:
{
  "sections": [
    {"sectionNumber": 7, "title": "90-Day Journey", "content": "<p>...</p>"},
    {"sectionNumber": 10, "title": "Results Tracking", "content": "<p>...</p>"},
    {"sectionNumber": 11, "title": "Support System", "content": "<p>...</p>"},
    {"sectionNumber": 12, "title": "Guarantee & Refund Policy", "content": "<p>...</p>"},
    {"sectionNumber": 13, "title": "Plan Investment", "content": "<p>...</p>", "sealedInternalBlock": "<pre>...</pre>"},
    {"sectionNumber": 14, "title": "Month 2 & 3 Adaptation Preview", "content": "<p>...</p>"},
    {"sectionNumber": 15, "title": "Frequently Asked Questions", "content": "<p>...</p>"},
    {"sectionNumber": 16, "title": "Personalization Model", "content": "<p>...</p>", "sealedInternalBlock": "<pre>...</pre>"},
    {"sectionNumber": 17, "title": "ESI — External Supplement Intelligence", "content": "", "sealedInternalBlock": "<pre>...</pre>"}
  ]
}`;

  const data = {
    patient_name: input.patientName,
    patient_age: input.patientAge ?? null,
    patient_gender: input.patientGender ?? null,
    body_score_overall: input.bodyScore,
    domain_scores: input.domainScores,
    severity_indices: input.severityIndices,
    deficiencies: input.deficiencies,
    plan_categories: input.planCategories,
    supplement_count: (input.stack?.mandatory?.length ?? 0) + (input.stack?.optional?.length ?? 0),
    supplement_names: [
      ...(input.stack?.mandatory ?? []).map((s: any) => s.name ?? s.skuCode ?? 'Unknown'),
      ...(input.stack?.optional ?? []).map((s: any) => s.name ?? s.skuCode ?? 'Unknown'),
      ...(input.recommendedNutrients ?? []).map((n: any) => n.name),
    ].filter(Boolean),
    pricing: input.pricing,
    pricing_config: await getPricingConfig(),
    questionnaire_highlights: {
      diet_type: (input.questionnaire as any)?.diet_type ?? (input.questionnaire as any)?.dietPreference ?? null,
      primary_goal: (input.questionnaire as any)?.primary_goal ?? (input.questionnaire as any)?.goals ?? null,
      age: input.patientAge,
      gender: input.patientGender,
    },
  };

  const raw = await callResponsesApi({ model: IPD_MODEL, instructions: system, userText: JSON.stringify(data), fileIds, signal: input.signal });
  if (!raw) {
    console.error(`[IPD Batch C] ✗ OpenAI returned null (${Date.now() - t0}ms)`);
    return null;
  }
  const parsed = parseJsonSafely<{ sections: IPDSection[] }>(raw);
  if (!parsed?.sections?.length) {
    console.error(`[IPD Batch C] ✗ JSON parse failed (${Date.now() - t0}ms)`);
    return null;
  }
  console.log(`[IPD Batch C] ✓ Done — ${parsed.sections.length} sections [${parsed.sections.map(s => `§${s.sectionNumber}`).join(', ')}] (${Date.now() - t0}ms)`);
  return parsed.sections;
}

// ─── Main orchestrator ───────────────────────────────────────────────────────

export async function generateIPD(input: IPDInput): Promise<IPDOutput | null> {
  if (!process.env.OPENAI_API_KEY) {
    console.error('[generateIPD] ✗ No OPENAI_API_KEY configured');
    return null;
  }

  const t0 = Date.now();
  console.log('');
  console.log('╔══════════════════════════════════════════════════════════╗');
  console.log(`║  IPD GENERATION STARTED                                  ║`);
  console.log(`║  Patient : ${(input.patientName + ' '.repeat(46)).slice(0, 46)}║`);
  const hasLabs = Boolean(input.labs && Object.keys(input.labs).length > 0) || Boolean(input.bloodReportText?.trim());
  console.log(`║  Mode    : ${((hasLabs ? 'FINAL (with labs)' : 'PRELIMINARY (no labs)') + ' '.repeat(46)).slice(0, 46)}║`);
  console.log(`║  Score   : ${(String(input.bodyScore) + '/100, ' + input.deficiencies.length + ' deficiencies, ' + (input.stack?.mandatory?.length ?? 0) + ' SKUs' + ' '.repeat(46)).slice(0, 46)}║`);
  console.log('╚══════════════════════════════════════════════════════════╝');
  console.log('[generateIPD] Launching Batch A + B + C in parallel...');

  // Run all 3 batches in parallel
  const [resultA, resultB, resultC] = await Promise.all([
    batchA(input),
    batchB(input),
    batchC(input),
  ]);

  console.log(`[generateIPD] All batches returned (${Date.now() - t0}ms total)`);

  if (!resultA) { console.error('[generateIPD] ✗ Batch A (Clinical Assessment) FAILED — aborting'); return null; }
  if (!resultB) { console.error('[generateIPD] ✗ Batch B (Supplements & Lifestyle) FAILED — aborting'); return null; }
  if (!resultC) { console.error('[generateIPD] ✗ Batch C (Journey & Commercial) FAILED — aborting'); return null; }

  console.log('[generateIPD] ✓ All 3 batches succeeded — merging sections...');

  // Merge all sections, sort by section number
  const allSections: IPDSection[] = [
    ...resultA.sections,
    ...resultB,
    ...resultC,
  ].sort((a, b) => a.sectionNumber - b.sectionNumber);

  const output: IPDOutput = {
    sections: allSections,
    metadata: {
      ...resultA.metadata,
      patientId: input.patientId,
      generatedAt: new Date().toISOString(),
      stackCount: (input.stack?.mandatory?.length ?? 0) + (input.stack?.optional?.length ?? 0),
    },
    rawJson: {
      input: { patientId: input.patientId, bodyScore: input.bodyScore, deficienciesCount: input.deficiencies.length },
      sectionCounts: { batchA: resultA.sections.length, batchB: resultB.length, batchC: resultC.length },
      metadata: resultA.metadata,
    },
  };

  console.log('');
  console.log('╔══════════════════════════════════════════════════════════╗');
  console.log(`║  IPD GENERATION COMPLETE ✓                               ║`);
  console.log(`║  Sections  : ${(String(allSections.length) + ' total (A:' + resultA.sections.length + ' B:' + resultB.length + ' C:' + resultC.length + ')' + ' '.repeat(46)).slice(0, 46)}║`);
  console.log(`║  Modes     : ${((resultA.metadata.activeModes.join(', ') || 'none') + ' '.repeat(46)).slice(0, 46)}║`);
  console.log(`║  Escalation: ${(String(resultA.metadata.escalationMode) + ' '.repeat(46)).slice(0, 46)}║`);
  console.log(`║  Time      : ${(String(Date.now() - t0) + 'ms' + ' '.repeat(46)).slice(0, 46)}║`);
  console.log('╚══════════════════════════════════════════════════════════╝');
  console.log('');
  return output;
}
