import { callResponsesApi } from '@/lib/openai/responsesApi';

const MODEL = process.env.OPENAI_FINAL_MODEL || 'gpt-5-mini-2025-08-07';

/**
 * Lightly copy-edits the doctor's raw approval note before it's shown in the
 * patient-facing health report — fixes grammar/phrasing only, preserves meaning
 * and every clinical detail. Falls back to the raw note on any failure.
 */
export async function enhanceDoctorNoteForReport(rawNote: string): Promise<string> {
    const trimmed = rawNote.trim();
    if (!trimmed) return '';

    try {
        const userText = `Doctor's clinical note (raw, as typed):
"""
${trimmed}
"""

Lightly polish this note so it reads professionally in a patient-facing health report.`;

        const raw = await callResponsesApi({
            model: MODEL,
            instructions:
                "You lightly copy-edit a doctor's short clinical note for a patient-facing health report. " +
                'Fix grammar, spelling, punctuation, and awkward phrasing only. ' +
                "Preserve the exact meaning, every clinical detail, and the doctor's tone and intent — do not add new information, do not remove any information, do not soften or exaggerate anything. " +
                'Keep it roughly the same length. Return ONLY the polished note text — no quotes, no preamble, no markdown.',
            userText,
        });

        const polished = raw?.trim();
        return polished || trimmed;
    } catch (err) {
        console.error('[enhanceDoctorNote] Falling back to raw note:', err);
        return trimmed;
    }
}
