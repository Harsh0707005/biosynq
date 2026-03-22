/**
 * IPD (Internal Primary Document) Generation Engine
 *
 * Generates the full 17-section IPD using LLM with all rulebook files.
 * The IPD is the single source of truth — all downstream reports pull from it.
 *
 * Pipeline: raw_input → QSM v2.1 → Lab RB v1.0 → BSE v1.1 → Clinical RB v1.2 → IPD
 */

const IPD_MODEL = process.env.OPENAI_FINAL_MODEL || 'gpt-5-mini-2025-08-07';

// All rulebook file IDs
const FILE_IDS = {
  qsm: process.env.OPENAI_QSM_FILE_ID || '',
  bse: process.env.OPENAI_BSE_FILE_ID || '',
  labRulebook: process.env.OPENAI_LAB_RULEBOOK_FILE_ID || '',
  clinicalRulebook: process.env.OPENAI_CLINICAL_RULEBOOK_FILE_ID || '',
  pricingRulebook: process.env.OPENAI_PRICING_RULEBOOK_FILE_ID || '',
  dietaryRulebook: process.env.OPENAI_DIETARY_RULEBOOK_FILE_ID || '',
  skuMaster: process.env.OPENAI_SKU_MASTER_FILE_ID || '',
  masterQuestionnaire: process.env.OPENAI_MASTER_QUESTIONNAIRE_FILE_ID || '',
  reportingGovernance: process.env.OPENAI_REPORTING_GOVERNANCE_FILE_ID || '',
  ipdSkill: process.env.OPENAI_IPD_SKILL_FILE_ID || '',
};

export interface IPDInput {
  patientId: string;
  patientName: string;
  questionnaire: Record<string, any>;
  labs: Record<string, any> | null;
  severityIndices: Record<string, number>;
  domainScores: Record<string, number>;
  bodyScore: number;
  deficiencies: Array<{ name: string; severity: string; description: string }>;
  stack: {
    mandatory: any[];
    optional: any[];
  } | null;
  pricing: Record<string, any> | null;
  dietGuidance: Record<string, any> | null;
  clinicalEvaluation: Record<string, any> | null;
  safetyFlags: Record<string, any> | null;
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

export interface IPDSection {
  sectionNumber: number;
  title: string;
  content: string; // HTML content
  sealedInternalBlock?: string; // Hidden internal data (HTML)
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

export async function generateIPD(input: IPDInput): Promise<IPDOutput | null> {
  if (!process.env.OPENAI_API_KEY) {
    console.error('No OpenAI API key configured');
    return null;
  }

  const fileIds = Object.values(FILE_IDS).filter(Boolean);

  const systemPrompt = `You are the UVERAA IPD GENERATION ENGINE.

You MUST strictly follow these uploaded rulebooks:
- UVERAA IPD Report Skill (v2.0) — defines the 17-section IPD format
- UVERAA Reporting Governance (v1.1) — 14-step engine sequencing, parity rules
- UVERAA Clinical Rulebook (v1.2) — modes, eligibility, dosage, safety
- UVERAA Body Score Engine (v1.1) — 6-domain scoring
- UVERAA Lab Interpretation Rulebook — biomarker thresholds
- UVERAA Pricing Rulebook (v11) — dynamic pricing engine
- UVERAA Dietary Rulebook (v1.1) — nutrition guidance
- UVERAA SKU Master List — SKU codes, COGS, display names
- UVERAA Questionnaire Scoring Map (v2.1) — severity indices

You will receive a patient's complete computed data: questionnaire answers, severity indices, domain scores, body score, lab results, supplement stack, pricing, and clinical evaluation.

Your job is to generate the COMPLETE 17-section IPD document.

OUTPUT FORMAT — Return STRICT JSON with this shape:
{
  "sections": [
    {
      "sectionNumber": 1,
      "title": "Section title",
      "content": "HTML content for this section (patient-facing)",
      "sealedInternalBlock": "HTML content for sealed internal data (optional)"
    }
  ],
  "metadata": {
    "patientId": "string",
    "ipdVersion": "UV-IPD-v2.0",
    "generatedAt": "ISO date",
    "rulebookVersions": {
      "qsm": "v2.1",
      "bse": "v1.1",
      "clinicalRB": "v1.2",
      "labRB": "v1.0",
      "pricingRB": "v11.0",
      "dietaryRB": "v1.1",
      "reportingGov": "v1.1"
    },
    "activeModes": ["Metabolic", "PCOS", etc],
    "escalationMode": false,
    "stackCount": number,
    "finalMRP": number or null
  }
}

RULES:
1. Generate ALL 17 sections per IPD Report Skill v2.0
2. Section 17 (ESI) is internal-only — never flows to Doctor or User reports
3. Sealed internal blocks contain BSE domain scores, SKU clinical details, pricing engine logs
4. All values must come from the provided input data — do NOT invent scores or modify them
5. Pricing must follow Pricing Rulebook v11 dynamic formula
6. Apply Clinical Rulebook modes: Metabolic, PCOS, Liver L1/L2, Fertility, Escalation, Anticoagulant, Renal Gate
7. Check MVM cumulative overlap for Iron, Zinc, Folate per BSE v1.1 Section 16
8. If Escalation Mode triggered: note in metadata, lock stack to corrective-only
9. All SKU references must use exact codes from SKU Master
10. Do NOT include explanatory text outside the JSON`;

  const userPrompt = JSON.stringify({
    patient_id: input.patientId,
    patient_name: input.patientName,
    questionnaire_answers: input.questionnaire,
    lab_results: input.labs,
    severity_indices: input.severityIndices,
    domain_scores: input.domainScores,
    body_score: input.bodyScore,
    deficiencies: input.deficiencies,
    supplement_stack: input.stack,
    pricing: input.pricing,
    diet_guidance: input.dietGuidance,
    clinical_evaluation: input.clinicalEvaluation,
    safety_flags: input.safetyFlags,
  });

  try {
    const body: any = {
      model: IPD_MODEL,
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
      console.error('OpenAI IPD generation error:', errorText);
      return null;
    }

    const data = await response.json();
    const content = data?.choices?.[0]?.message?.content;
    if (typeof content !== 'string') return null;

    const parsed = parseJsonSafely<IPDOutput>(content);
    if (!parsed) {
      console.error('Failed to parse IPD generation response');
      return null;
    }

    // Attach raw JSON for storage
    parsed.rawJson = {
      input,
      generatedContent: parsed.sections,
      metadata: parsed.metadata,
    };

    return parsed;
  } catch (error) {
    console.error('IPD generation failed:', error);
    return null;
  }
}
