/**
 * User Report Generation Engine
 *
 * Generates the 14-section patient-friendly User Report (PDF) from an approved IPD.
 * Per UVERAA_REPORT_GENERATION_SKILL v3.0 — Nupur Siyal format + 5 amendments.
 *
 * This report NEVER shows dosages, COGS, margin, or internal scoring math.
 * Blocks if DOCTOR_APPROVAL.user_report_released = false.
 * Blocks if Escalation Mode is active.
 */

const USER_REPORT_MODEL = process.env.OPENAI_FINAL_MODEL || 'gpt-5-mini-2025-08-07';

const FILE_IDS = {
  bse: process.env.OPENAI_BSE_FILE_ID || '',
  skuMaster: process.env.OPENAI_SKU_MASTER_FILE_ID || '',
  reportingGovernance: process.env.OPENAI_REPORTING_GOVERNANCE_FILE_ID || '',
  ipdSkill: process.env.OPENAI_IPD_SKILL_FILE_ID || '',
  dietaryRulebook: process.env.OPENAI_DIETARY_RULEBOOK_FILE_ID || '',
};

export interface UserReportInput {
  patientId: string;
  patientName: string;
  age: number;
  gender: string;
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
  // Gate: must have doctor approval with user_report_released = true
  if (!input.doctorApproval?.user_report_released) {
    console.error('User report blocked: doctor has not released the report');
    return null;
  }

  // Gate: escalation mode blocks user report
  if (input.ipdMetadata?.escalationMode) {
    console.error('User report blocked: Escalation Mode is active');
    return null;
  }

  if (!process.env.OPENAI_API_KEY) {
    console.error('No OpenAI API key configured');
    return null;
  }

  const fileIds = Object.values(FILE_IDS).filter(Boolean);

  const systemPrompt = `You are the UVERAA USER REPORT GENERATION ENGINE.

Generate a 14-section patient-friendly report per UVERAA Report Generation Skill v3.0 (Nupur Siyal format + 5 amendments).

5 LOCKED AMENDMENTS:
1. Supplement names = User Display Name from SKU Master (NEVER show dosages — no mg/IU/mcg/CFU)
2. Section rename: "What Your Blood Work Revealed" (not "Core Biological Observations")
3. Two separate sections: findings THEN interventions (never merged)
4. Unified Nutrition & Lifestyle Guide (replaces old Sections 08+10)
5. NO dosages anywhere — forbidden

MODE LANGUAGE REWRITE (patient-friendly):
- "PCOS Mode" → "Hormonal Balance Support"
- "Metabolic Mode" → "Metabolic Optimisation"
- "Liver Support Mode" → "Liver Wellness Support"
- "Escalation Mode" → "Clinical Review Recommended"

14 SECTIONS:
01: Cover page
02: Your Body Score (6 domains, overall score, improvement areas)
03: What Your Blood Work Revealed (findings only, no interventions)
04: Your Clinical Focus Areas (mode-specific focus, patient-friendly language)
05: Your Personalised Supplement System (display names only, NO dosages)
06: Your Daily Protocol (timing, food pairing guidance — no dose numbers)
07: Your 90-Day Journey (milestones, what to expect)
08: Nutrition & Lifestyle Guide (unified diet + lifestyle recommendations)
09: Interactions & Safety (supplement-food/drug interactions, advisories)
10: Tracking Your Progress (what metrics to watch)
11: Support & Communication (how to reach the team)
12: Our Guarantee (satisfaction, quality promises)
13: Adaptations & Updates (how the plan evolves over 90 days)
14: FAQs + Doctor Signature

RULES:
- Pull ALL data from provided IPD — never recalculate
- NEVER show: dosages, COGS, margin, pricing logic, internal scoring math, domain weights
- Supplement count must match IPD exactly
- Use warm, encouraging, non-clinical language
- Be specific to THIS patient's data (reference their actual scores, labs, goals)
- Include doctor name and approval date from the approval block

OUTPUT FORMAT — Return STRICT JSON:
{
  "sections": [
    { "sectionNumber": 1, "title": "Section title", "content": "HTML content" }
  ],
  "htmlContent": "Full HTML document combining all sections styled for PDF"
}

Do NOT include text outside the JSON.`;

  const userPrompt = JSON.stringify({
    patient_id: input.patientId,
    patient_name: input.patientName,
    age: input.age,
    gender: input.gender,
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
    const body: any = {
      model: USER_REPORT_MODEL,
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
      console.error('OpenAI User Report error:', errorText);
      return null;
    }

    const data = await response.json();
    const content = data?.choices?.[0]?.message?.content;
    if (typeof content !== 'string') return null;

    const parsed = parseJsonSafely<UserReportOutput>(content);
    return parsed;
  } catch (error) {
    console.error('User Report generation failed:', error);
    return null;
  }
}
