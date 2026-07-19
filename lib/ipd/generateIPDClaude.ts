/**
 * IPD Generation Engine — Claude (Anthropic) variant
 *
 * Mirrors the parallel batch architecture of generateIPD.ts but uses
 * the Anthropic Messages API with Anthropic-hosted file IDs.
 *
 * Batch A (sections 01-04): Clinical assessment
 * Batch B (sections 05,06,08,09): Supplement & lifestyle
 * Batch C (sections 07,10-17): Journey, commercial & ESI
 */

import { callAnthropicMessagesWithMeta, type AnthropicMessagesOptions } from '@/lib/anthropic/messagesApi';
import { getLatestAnthropicFileIdsOrNull } from '@/lib/anthropic/latestFile';
import { parseJsonFromLlm } from '@/lib/llm/parseJsonFromLlm';
import type { IPDInput, IPDOutput, IPDSection } from '@/lib/ipd/generateIPD';
import { getPricingConfig } from '@/lib/pricing/pricingConfig';

const CLAUDE_IPD_MODEL = 'claude-sonnet-4-6';
/** Large HTML sections — raise if logs show max_tokens / truncation. */
const CLAUDE_MAX_TOKENS = 32_768;
/** Batch B's per-supplement sealedInternalBlock detail is the heaviest output of the three batches. */
const CLAUDE_MAX_TOKENS_BATCH_B = 49_152;
/** Batch C covers 9 sections (07, 10-17) including long inline-styled HTML and the ESI appendix — also heavier than Batch A. */
const CLAUDE_MAX_TOKENS_BATCH_C = 49_152;
/** Sonnet 4.6 supports up to 128K output tokens; keep the retry ceiling well under that so a doubled request still finishes inside the request timeout. */
const CLAUDE_MAX_TOKENS_RETRY_CEILING = 98_304;

/**
 * Calls the model and, if the response was cut off at max_tokens (stop_reason
 * 'max_tokens' — the JSON is truncated mid-string and will never parse), retries
 * once with a larger token budget before giving up.
 */
async function callWithTruncationRetry(
  opts: AnthropicMessagesOptions,
  label: string,
): Promise<{ text: string; stopReason: string | null } | null> {
  const first = await callAnthropicMessagesWithMeta(opts);
  if (!first) return null;
  if (first.stopReason !== 'max_tokens') return first;

  const retryMaxTokens = Math.min(CLAUDE_MAX_TOKENS_RETRY_CEILING, Math.round((opts.maxTokens ?? 32_768) * 2));
  if (retryMaxTokens <= (opts.maxTokens ?? 0)) return first;

  console.warn(`[${label}] Output truncated at max_tokens=${opts.maxTokens} — retrying with max_tokens=${retryMaxTokens}`);
  const retry = await callAnthropicMessagesWithMeta({ ...opts, maxTokens: retryMaxTokens });
  if (!retry) return first;
  if (retry.stopReason === 'max_tokens') {
    console.error(`[${label}] Still truncated after retry at max_tokens=${retryMaxTokens}`);
  }
  return retry;
}

/** Minimum sections each batch must return to be considered valid. */
const MIN_SECTIONS_BATCH_A = 1;
const MIN_SECTIONS_BATCH_B = 1;
const MIN_SECTIONS_BATCH_C = 1;

/** Pulls the char offset out of V8's "... in JSON at position N" so we can show the actual failure site, not just the start of the string. */
function extractJsonErrorPosition(err: unknown): number | null {
  if (!(err instanceof Error)) return null;
  const match = err.message.match(/position (\d+)/);
  return match ? Number(match[1]) : null;
}

function parseClaudeJson<T>(raw: string, label: string, stopReason?: string | null): T | null {
  try {
    return JSON.parse(raw) as T;
  } catch (err) {
    const parsed = parseJsonFromLlm<T>(raw);
    if (!parsed) {
      const pos = extractJsonErrorPosition(err);
      const windowStart = pos != null ? Math.max(0, pos - 200) : 0;
      const windowEnd = pos != null ? Math.min(raw.length, pos + 200) : 500;
      console.error(
        `[${label}] JSON parse failed. stopReason=${stopReason ?? 'unknown'} length=${raw.length} errorPos=${pos ?? 'n/a'}`,
      );
      console.error(`[${label}] Near failure${pos != null ? ` (chars ${windowStart}-${windowEnd})` : ' (start of response)'}:`, raw.slice(windowStart, windowEnd));
      console.error(`[${label}] Tail (last 200 chars):`, raw.slice(-200));
    }
    return parsed;
  }
}

// ─── BATCH A: Sections 01-04 — Clinical Assessment ──────────────────────────
async function batchA(input: IPDInput): Promise<{ sections: IPDSection[]; metadata: IPDOutput['metadata'] } | null> {
  console.log('[IPD-Claude Batch A] ▶ Starting — Sections 01-04 (Clinical Assessment)');
  const t0 = Date.now();
  const fileIds = await getLatestAnthropicFileIdsOrNull([
    'BODY_SCORE_ENGINE',
    'LAB_RULEBOOK',
    'MASTER_QUESTIONNAIRE',
    'QUESTIONNAIRE_SCORING_MAP',
  ]);
  if (!fileIds) {
    console.error('[IPD-Claude Batch A] ✗ Missing Anthropic file IDs — aborting');
    return null;
  }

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

  const result = await callWithTruncationRetry({
    model: CLAUDE_IPD_MODEL,
    system,
    userText: `${JSON.stringify(data)}\n\nReturn only JSON with keys "sections" (array) and "metadata" (object). No markdown fences.`,
    fileIds,
    maxTokens: CLAUDE_MAX_TOKENS,
    signal: input.signal,
  }, 'IPD-Claude Batch A');
  if (!result) { console.error(`[IPD-Claude Batch A] ✗ null response (${Date.now() - t0}ms)`); return null; }
  const parsed = parseClaudeJson<{ sections: IPDSection[]; metadata: IPDOutput['metadata'] }>(result.text, 'IPD-Claude Batch A', result.stopReason);
  if (!parsed?.sections?.length || parsed.sections.length < MIN_SECTIONS_BATCH_A) {
    console.error(`[IPD-Claude Batch A] ✗ JSON parse failed or no sections (${Date.now() - t0}ms)`);
    return null;
  }
  if (parsed.sections.length < 4) {
    console.warn(`[IPD-Claude Batch A] ⚠ Expected 4 sections, got ${parsed.sections.length} — proceeding anyway`);
  }
  console.log(`[IPD-Claude Batch A] ✓ Done — ${parsed.sections.length} sections (${Date.now() - t0}ms)`);
  return parsed;
}

// ─── BATCH B: Sections 05, 06, 08, 09 — Supplement & Lifestyle ──────────────
async function batchB(input: IPDInput): Promise<IPDSection[] | null> {
  console.log('[IPD-Claude Batch B] ▶ Starting — Sections 05, 06, 08, 09');
  const t0 = Date.now();
  const fileIds = await getLatestAnthropicFileIdsOrNull([
    'CLINICAL_RULEBOOK',
    'SKU_MASTER_LIST',
    'DIETARY_RULEBOOK',
  ]);
  if (!fileIds) { console.error('[IPD-Claude Batch B] ✗ Missing Anthropic file IDs — aborting'); return null; }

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
• Daily Lifestyle Shifts: 4-6 behavioural directives — use active severity indices to drive recommendations
• Supplement Timing Notes: 2-3 key food-supplement pairings from the stack

SECTION 09 — Drug & Supplement Interaction Check
• Check questionnaire_answers for medications, diagnosed_conditions, takingAnticoagulants, medicalHistory, currentMedications
• For any medication or condition found: cross-reference with the supplement stack per Clinical Rulebook and flag interactions
• Keep output concise: 1 advisory line per interaction
• If NO medications reported: "No current medications reported. All supplements in your plan are safe for general use."
• NEVER leave this section empty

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

  const result = await callWithTruncationRetry({
    model: CLAUDE_IPD_MODEL,
    system,
    userText: `${JSON.stringify(data)}\n\nReturn only JSON with key "sections" (array). No markdown fences.`,
    fileIds,
    maxTokens: CLAUDE_MAX_TOKENS_BATCH_B,
    signal: input.signal,
  }, 'IPD-Claude Batch B');
  if (!result) { console.error(`[IPD-Claude Batch B] ✗ null response (${Date.now() - t0}ms)`); return null; }
  const parsed = parseClaudeJson<{ sections: IPDSection[] }>(result.text, 'IPD-Claude Batch B', result.stopReason);
  if (!parsed?.sections?.length || parsed.sections.length < MIN_SECTIONS_BATCH_B) {
    console.error(`[IPD-Claude Batch B] ✗ JSON parse failed or no sections (${Date.now() - t0}ms)`);
    return null;
  }
  if (parsed.sections.length < 4) {
    console.warn(`[IPD-Claude Batch B] ⚠ Expected 4 sections, got ${parsed.sections.length} — proceeding anyway`);
  }
  console.log(`[IPD-Claude Batch B] ✓ Done — ${parsed.sections.length} sections (${Date.now() - t0}ms)`);
  return parsed.sections;
}

// ─── BATCH C: Sections 07, 10-17 — Journey, Commercial & ESI ────────────────
async function batchC(input: IPDInput): Promise<IPDSection[] | null> {
  console.log('[IPD-Claude Batch C] ▶ Starting — Sections 07, 10-17');
  const t0 = Date.now();
  const fileIds = await getLatestAnthropicFileIdsOrNull([
    'IPD_REPORT_SKILL',
    'PRICING_RULEBOOK',
    'REPORTING_GOVERNANCE',
  ]);
  if (!fileIds) { console.error('[IPD-Claude Batch C] ✗ Missing Anthropic file IDs — aborting'); return null; }

  const system = `You are the UVERAA IPD ENGINE — Journey, Commercial & ESI module.
Generate EXACTLY sections 07, 10, 11, 12, 13, 14, 15, 16, 17.

SECTION 07 — 90-Day Journey
• Week-by-week expectations personalised to the patient's lowest domain scores
• Day 30 milestone: expected changes in the domains scoring below 70
• Day 60 milestone: measurable improvements based on the supplement categories
• Day 90 milestone: target Body Score range based on starting score

SECTION 10 — Results Tracking
• Personalised to the patient's starting domain scores
• Feeling-based indicators tied to lowest domains
• Body Score evolution timeline: projected Month 2 and Month 3 scores

SECTION 11 — Support System
• Daily WhatsApp check-in times: 10:30am, 3:00pm, 9:00pm — only for dose timings that apply
• Monthly review trigger: when 7 sachets remain

SECTION 12 — Guarantee & Refund Policy
• 30-day Uveraa guarantee and refund conditions

SECTION 13 — Plan Investment
• Monthly kit cost from pricing, per-day cost, what's included
• sealedInternalBlock: full pricing engine detail — COGS, OC, CBV, Min/Max/Internal/Market/Candidate/Final prices, GM%, and rate variables. IMPORTANT: for rate variables (SHIPPING_COST, PACKAGING_COST, GATEWAY_RATE, GST_RATE, CM_FLOOR, TARGET_CM, PREMIUM_MULTIPLIER, MAX_PRICE_RATIO, RESET_DEPOSIT, RESET_DISCOUNT) use EXACTLY the values from pricing_config in the input data — do NOT infer or hallucinate these from the rulebook file or from prior knowledge

SECTION 14 — Month 2 & 3 Adaptation Preview
• Based on lowest domain scores: which areas are likely to improve

SECTION 15 — Frequently Asked Questions
• 7 Q&A pairs personalised to this patient's supplements and health priorities

SECTION 16 — Personalization Model
• Patient-facing: plain-language explanation of how the plan was personalised
• sealedInternalBlock: QSM v2.1 indices, BSE v1.1 domains, Clinical RB v1.2 modes, plan categories

SECTION 17 — ESI — External Supplement Intelligence
• Hard separator: "═══ SECTION 17 — INTERNAL APPENDIX · NEVER DISTRIBUTE ═══"
• Layer A: supplements from clinical frameworks relevant to this patient but NOT in Uveraa SKU master
• Layer B: evidence-backed nutraceuticals relevant to this patient's domain scores NOT in any framework — each MUST include a safety/interaction note
• Minimum 3 signals, maximum 12. Every signal must reference actual patient data values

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

  const result = await callWithTruncationRetry({
    model: CLAUDE_IPD_MODEL,
    system,
    userText: `${JSON.stringify(data)}\n\nReturn only JSON with key "sections" (array). No markdown fences.`,
    fileIds,
    maxTokens: CLAUDE_MAX_TOKENS_BATCH_C,
    signal: input.signal,
  }, 'IPD-Claude Batch C');
  if (!result) { console.error(`[IPD-Claude Batch C] ✗ null response (${Date.now() - t0}ms)`); return null; }
  const parsed = parseClaudeJson<{ sections: IPDSection[] }>(result.text, 'IPD-Claude Batch C', result.stopReason);
  if (!parsed?.sections?.length || parsed.sections.length < MIN_SECTIONS_BATCH_C) {
    console.error(`[IPD-Claude Batch C] ✗ JSON parse failed or no sections (${Date.now() - t0}ms)`);
    return null;
  }
  if (parsed.sections.length < 9) {
    console.warn(`[IPD-Claude Batch C] ⚠ Expected 9 sections, got ${parsed.sections.length} — proceeding anyway`);
  }
  console.log(`[IPD-Claude Batch C] ✓ Done — ${parsed.sections.length} sections (${Date.now() - t0}ms)`);
  return parsed.sections;
}

// ─── Main orchestrator ───────────────────────────────────────────────────────

export async function generateIPDClaude(input: IPDInput): Promise<IPDOutput | null> {
  if (!process.env.ANTHROPIC_API_KEY) {
    console.error('[generateIPDClaude] ✗ No ANTHROPIC_API_KEY configured');
    return null;
  }

  const t0 = Date.now();
  console.log('');
  console.log('╔══════════════════════════════════════════════════════════╗');
  console.log(`║  IPD GENERATION STARTED (Claude Haiku)                   ║`);
  console.log(`║  Patient : ${(input.patientName + ' '.repeat(46)).slice(0, 46)}║`);
  console.log(`║  Model   : ${(CLAUDE_IPD_MODEL + ' '.repeat(46)).slice(0, 46)}║`);
  console.log('╚══════════════════════════════════════════════════════════╝');

  const [resultA, resultB, resultC] = await Promise.all([
    batchA(input),
    batchB(input),
    batchC(input),
  ]);

  if (!resultA) { console.error('[generateIPDClaude] ✗ Batch A FAILED'); return null; }
  if (!resultB) { console.error('[generateIPDClaude] ✗ Batch B FAILED'); return null; }
  if (!resultC) { console.error('[generateIPDClaude] ✗ Batch C FAILED'); return null; }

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
      provider: 'claude',
      model: CLAUDE_IPD_MODEL,
    },
  };

  console.log(`║  IPD GENERATION COMPLETE (Claude) — ${allSections.length} sections, ${Date.now() - t0}ms`);
  return output;
}
