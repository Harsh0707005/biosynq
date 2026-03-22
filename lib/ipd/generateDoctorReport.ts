/**
 * Doctor Report Generation Engine
 *
 * Generates the 9-section narrative Doctor Report from an approved IPD.
 * Per UVERAA_DOCTOR_REPORT_SKILL v4.0 — physician-facing clinical document.
 *
 * This is the ONLY document that shows exact dosages (mg/IU/mcg/CFU).
 * Pulls all values from IPD — never recalculates.
 */

const DOCTOR_REPORT_MODEL = process.env.OPENAI_FINAL_MODEL || 'gpt-5-mini-2025-08-07';

const FILE_IDS = {
  clinicalRulebook: process.env.OPENAI_CLINICAL_RULEBOOK_FILE_ID || '',
  labRulebook: process.env.OPENAI_LAB_RULEBOOK_FILE_ID || '',
  bse: process.env.OPENAI_BSE_FILE_ID || '',
  skuMaster: process.env.OPENAI_SKU_MASTER_FILE_ID || '',
  doctorReportSkill: process.env.OPENAI_DOCTOR_REPORT_SKILL_FILE_ID || '',
  reportingGovernance: process.env.OPENAI_REPORTING_GOVERNANCE_FILE_ID || '',
};

export interface DoctorReportInput {
  patientId: string;
  patientName: string;
  age: number;
  gender: string;
  ipdSections: any[];
  ipdMetadata: Record<string, any>;
  questionnaire: Record<string, any>;
  labs: Record<string, any> | null;
  severityIndices: Record<string, number>;
  domainScores: Record<string, number>;
  bodyScore: number;
  stack: {
    mandatory: any[];
    optional: any[];
  } | null;
  deficiencies: Array<{ name: string; severity: string; description: string }>;
  pricing: Record<string, any> | null;
  safetyFlags: Record<string, any> | null;
}

export interface DoctorReportOutput {
  sections: DoctorReportSection[];
  approvalBlock: {
    doctor_name: string | null;
    license: string | null;
    approval_date: string | null;
    approval_status: 'PENDING' | 'APPROVED' | 'WITH_MODIFICATIONS' | 'REJECTED';
    user_report_released: boolean;
    modifications: string[];
  };
  htmlContent: string;
}

export interface DoctorReportSection {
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

export async function generateDoctorReport(input: DoctorReportInput): Promise<DoctorReportOutput | null> {
  if (!process.env.OPENAI_API_KEY) {
    console.error('No OpenAI API key configured');
    return null;
  }

  const fileIds = Object.values(FILE_IDS).filter(Boolean);

  const systemPrompt = `You are the UVERAA DOCTOR REPORT GENERATION ENGINE.

You MUST strictly follow the UVERAA Doctor Report Skill v4.0 format.

Generate a 9-section NARRATIVE clinical report for the reviewing physician. This is NOT a structured template — write in professional clinical narrative prose with embedded tables where appropriate.

SECTIONS (per Doctor Report Skill v4.0):
1. Clinical Assessment — summary, risk profile, opportunity areas, suitability
2. Biomarker Analysis — narrative per marker with pathophysiology and clinical implications
3. Medication Interaction Analysis — matrix format with mechanism and recommendation
4. Dosage Rationale — why this form, why this dose, evidence basis, duration
5. Recommended Supplement Stack — EXACT dosages (mg/IU/mcg/CFU). This is the ONLY document showing dosages.
6. Booster Recommendation Summary
7. Clinical Monitoring Plan — Day 0/30/60/90 milestones
8. Clinical Notes for Doctor — key considerations, override options
9. DOCTOR_APPROVAL block — JSON structure (defaults to PENDING, user_report_released=false)

RULES:
- Pull ALL values from provided IPD data — never recalculate
- Supplement count must match IPD stack count exactly (parity enforcement)
- Section 17 ESI content must NEVER appear in doctor report
- If Escalation Mode active: render escalation banner at top
- Use professional clinical language appropriate for a physician reviewer
- Include actual lab values with reference ranges where available

OUTPUT FORMAT — Return STRICT JSON:
{
  "sections": [
    { "sectionNumber": 1, "title": "Clinical Assessment", "content": "HTML content" }
  ],
  "approvalBlock": {
    "doctor_name": null,
    "license": null,
    "approval_date": null,
    "approval_status": "PENDING",
    "user_report_released": false,
    "modifications": []
  },
  "htmlContent": "Full HTML document combining all sections"
}

Do NOT include text outside the JSON.`;

  const userPrompt = JSON.stringify({
    patient_id: input.patientId,
    patient_name: input.patientName,
    age: input.age,
    gender: input.gender,
    ipd_sections: input.ipdSections,
    ipd_metadata: input.ipdMetadata,
    questionnaire: input.questionnaire,
    labs: input.labs,
    severity_indices: input.severityIndices,
    domain_scores: input.domainScores,
    body_score: input.bodyScore,
    supplement_stack: input.stack,
    deficiencies: input.deficiencies,
    pricing: input.pricing,
    safety_flags: input.safetyFlags,
  });

  try {
    const body: any = {
      model: DOCTOR_REPORT_MODEL,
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
      console.error('OpenAI Doctor Report error:', errorText);
      return null;
    }

    const data = await response.json();
    const content = data?.choices?.[0]?.message?.content;
    if (typeof content !== 'string') return null;

    const parsed = parseJsonSafely<DoctorReportOutput>(content);
    return parsed;
  } catch (error) {
    console.error('Doctor Report generation failed:', error);
    return null;
  }
}
