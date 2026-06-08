import { callResponsesApi } from '@/lib/openai/responsesApi';

const EXTRACTION_MODEL = process.env.OPENAI_EXTRACTION_MODEL || process.env.OPENAI_FINAL_MODEL || 'gpt-5-mini-2025-08-07';
const OPENAI_FILES_URL = 'https://api.openai.com/v1/files';

const EXTRACTION_INSTRUCTIONS = `You are a medical document transcription assistant.

Extract ALL information from the blood test report into clear, structured plain text.

Rules:
- Transcribe every biomarker, value, unit, reference range, flag, patient name, dates, lab name, and notes exactly as shown on the report
- Do NOT change any numeric values, units, spelling, or abbreviations
- Do NOT interpret, diagnose, summarize away data, or add medical commentary
- If a value is illegible, write [illegible] for that field only
- Organize output logically (by panel/section) but preserve every data point
- Return plain text only — no JSON, no markdown fences`;

async function uploadTempOpenAiFile(bytes: Buffer, filename: string, contentType: string): Promise<string | null> {
    const apiKey = process.env.OPENAI_API_KEY;
    if (!apiKey) return null;

    const form = new FormData();
    form.append('purpose', 'user_data');
    form.append('file', new Blob([new Uint8Array(bytes)], { type: contentType }), filename);

    const res = await fetch(OPENAI_FILES_URL, {
        method: 'POST',
        headers: { Authorization: `Bearer ${apiKey}` },
        body: form,
    });

    if (!res.ok) {
        console.error('[BloodReportExtract] OpenAI file upload failed:', res.status, await res.text().catch(() => ''));
        return null;
    }

    const data = (await res.json()) as { id?: string };
    return data.id ?? null;
}

function isImageContentType(contentType: string): boolean {
    return contentType.startsWith('image/');
}

function isPdfContentType(contentType: string): boolean {
    return contentType === 'application/pdf';
}

/**
 * Transcribe a blood report file into faithful plain text via LLM.
 * Does not alter numeric values or units from the source document.
 */
export async function extractBloodReportTextFromFile(params: {
    bytes: Buffer;
    contentType: string;
    filename?: string;
}): Promise<string | null> {
    const { bytes, contentType } = params;
    const filename = params.filename || (isPdfContentType(contentType) ? 'blood-report.pdf' : 'blood-report.jpg');

    if (!isImageContentType(contentType) && !isPdfContentType(contentType)) {
        console.error('[BloodReportExtract] Unsupported content type:', contentType);
        return null;
    }

    const userText =
        'Transcribe this blood test report completely. Include every marker, value, unit, and reference range exactly as printed.';

    let fileIds: string[] | undefined;
    let images: { mimeType: string; base64: string }[] | undefined;

    if (isPdfContentType(contentType)) {
        const fileId = await uploadTempOpenAiFile(bytes, filename, contentType);
        if (!fileId) return null;
        fileIds = [fileId];
    } else {
        images = [{ mimeType: contentType, base64: bytes.toString('base64') }];
    }

    const raw = await callResponsesApi({
        model: EXTRACTION_MODEL,
        instructions: EXTRACTION_INSTRUCTIONS,
        userText,
        fileIds,
        images,
    });

    const text = raw?.trim();
    return text && text.length > 20 ? text : null;
}
