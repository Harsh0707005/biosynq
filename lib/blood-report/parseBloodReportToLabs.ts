import { callResponsesApi } from '@/lib/openai/responsesApi';
import { getLatestOpenAiFileId } from '@/lib/openai/latestFile';
import { prisma } from '@/lib/prisma/db';
import type { Prisma } from '@prisma/client';

const IPD_MODEL = process.env.OPENAI_FINAL_MODEL || 'gpt-5-mini-2025-08-07';

export interface ParsedLabMarker {
    name: string;
    value: string;
    unit: string;
    threshold: string;
    status: string;
    clinicalNote: string;
}

/**
 * Parse a blood report text transcription into structured lab markers using
 * the Lab Rulebook for Uveraa reference ranges and clinical interpretation.
 *
 * If reportId is provided, persists parsed markers to BloodReport.results so
 * subsequent regenerations can skip this step and use the cached structured data.
 */
export async function parseBloodReportToLabs(
    bloodReportText: string,
    options?: {
        reportId?: string;
        patientGender?: string | null;
        patientAge?: number | null;
        signal?: AbortSignal;
    },
): Promise<ParsedLabMarker[] | null> {
    if (!bloodReportText?.trim()) return null;

    const labRulebookId = await getLatestOpenAiFileId('LAB_RULEBOOK');
    if (!labRulebookId) {
        console.warn('[parseBloodReportToLabs] LAB_RULEBOOK file not uploaded — markers will have no thresholds');
    }

    const system = `You are the UVERAA LAB PARSER.
Extract every biomarker present in the blood report text.
Use the attached Lab Rulebook for Uveraa reference ranges, threshold labels, and clinical interpretation.

Rules:
- Extract EVERY marker — do not skip any present in the text.
- name: exact marker name as reported (e.g. "Vitamin D", "TSH", "HbA1c", "Hemoglobin")
- value: numeric value as a string (e.g. "14.2") — no units in this field
- unit: unit string from the report (e.g. "ng/mL", "mIU/L", "%", "g/dL") — empty string if absent
- threshold: Uveraa reference range from the Lab Rulebook (e.g. "40–80 ng/mL") — use rulebook values only, never invent
- status: exactly one of "Normal", "Low", "High", "Severely Low", "Severely High", "Deficient", "Elevated", "Critical" — based on the rulebook thresholds compared to the patient value; use "Normal" when within range
- clinicalNote: 1 concise sentence (max 15 words) on the clinical significance for this patient

OUTPUT — a single JSON object with one key "markers" whose value is an array:
{
  "markers": [
    {
      "name": "Vitamin D",
      "value": "14.2",
      "unit": "ng/mL",
      "threshold": "30–100 ng/mL",
      "status": "Deficient",
      "clinicalNote": "Severely below optimal range; major contributor to fatigue and immunity gaps."
    }
  ]
}`;

    const userText = JSON.stringify({
        patient_gender: options?.patientGender ?? null,
        patient_age: options?.patientAge ?? null,
        blood_report_text: bloodReportText,
    });

    const fileIds = labRulebookId ? [labRulebookId] : [];

    const raw = await callResponsesApi({
        model: IPD_MODEL,
        instructions: system,
        userText,
        fileIds,
        jsonObject: true,
        signal: options?.signal,
    });

    if (!raw) {
        console.error('[parseBloodReportToLabs] LLM returned null');
        return null;
    }

    let parsed: unknown;
    try {
        parsed = JSON.parse(raw);
    } catch {
        const block = raw.match(/\{[\s\S]*\}/);
        if (!block) {
            console.error('[parseBloodReportToLabs] No JSON object found in response');
            return null;
        }
        try {
            parsed = JSON.parse(block[0]);
        } catch {
            console.error('[parseBloodReportToLabs] Could not parse extracted JSON');
            return null;
        }
    }

    const rawMarkers =
        Array.isArray(parsed)
            ? parsed
            : Array.isArray((parsed as Record<string, unknown>)?.markers)
              ? (parsed as Record<string, unknown>).markers
              : null;

    if (!Array.isArray(rawMarkers) || rawMarkers.length === 0) {
        console.error('[parseBloodReportToLabs] No markers array in LLM response');
        return null;
    }

    const result: ParsedLabMarker[] = (rawMarkers as unknown[])
        .filter((m): m is Record<string, unknown> => m != null && typeof m === 'object')
        .map((m) => ({
            name: String(m.name ?? '').trim(),
            value: String(m.value ?? '').trim(),
            unit: String(m.unit ?? '').trim(),
            threshold: String(m.threshold ?? '').trim(),
            status: String(m.status ?? '').trim(),
            clinicalNote: String(m.clinicalNote ?? m.clinical_note ?? '').trim(),
        }))
        .filter((m) => m.name && m.value);

    if (result.length === 0) {
        console.error('[parseBloodReportToLabs] Filtered result is empty after validation');
        return null;
    }

    console.log(`[parseBloodReportToLabs] Parsed ${result.length} markers from blood report text`);

    if (options?.reportId) {
        try {
            await prisma.bloodReport.update({
                where: { id: options.reportId },
                data: { results: result as unknown as Prisma.InputJsonValue },
            });
            console.log(`[parseBloodReportToLabs] Persisted ${result.length} markers to BloodReport.results (${options.reportId})`);
        } catch (err) {
            console.error('[parseBloodReportToLabs] Failed to persist to BloodReport.results:', err);
        }
    }

    return result;
}
