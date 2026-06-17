import { callResponsesApi } from '@/lib/openai/responsesApi';

type BookingField = 'address' | 'date' | 'time';

export type NormalizeResult =
    | { valid: true; normalized: string }
    | { valid: false; hint: string };

const FIELD_CONFIG: Record<BookingField, { context: string; format: string; example: string }> = {
    address: {
        context: 'The user is providing their home address for a blood sample collection in India.',
        format: 'Full address as a single clean string: flat/house no., building name (if given), street, area/locality, city, pincode.',
        example: 'Flat 4B, Sunrise Apartments, MG Road, Koramangala, Bengaluru 560034',
    },
    date: {
        context: `The user is providing a date for their blood test appointment. Today is ${new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })}.`,
        format: 'DD Month YYYY — e.g. "20 June 2026". If only day/month given, assume year 2026. If "today" or "tomorrow", resolve to the actual date.',
        example: '20 June 2026',
    },
    time: {
        context: 'The user is providing a preferred time slot for their blood test appointment.',
        format: 'H:MM AM/PM — e.g. "8:00 AM", "10:30 AM", "2:00 PM". Normalize any variation (8am, 8AM, 8:00am, etc.).',
        example: '8:00 AM',
    },
};

export async function normalizeBookingField(
    field: BookingField,
    userInput: string
): Promise<NormalizeResult> {
    const { context, format, example } = FIELD_CONFIG[field];

    const instructions = `You are a data-normalization assistant for a healthcare app in India.

Context: ${context}

Your task:
1. Determine if the user's reply is a plausible ${field} for this context.
2. If yes, normalize it to this exact format: ${format}
3. If the input is unclear, nonsensical, or clearly not a ${field} (e.g. just "yes", "ok", a random word, an emoji), mark it invalid.

Respond ONLY with a JSON object — no markdown, no commentary:
  If valid:   { "valid": true, "normalized": "<normalized value>" }
  If invalid: { "valid": false, "hint": "<one short friendly sentence in second person telling the user exactly what to enter>" }

Example of a valid response: { "valid": true, "normalized": "${example}" }`;

    const raw = await callResponsesApi({
        model: process.env.OPENAI_FAST_MODEL || 'gpt-4.1-mini',
        instructions,
        userText: `User replied: "${userInput.trim()}"`,
        jsonObject: true,
    });

    if (!raw) return { valid: false, hint: 'Something went wrong on our end. Please try again.' };

    try {
        const parsed = JSON.parse(raw);
        if (parsed.valid === true && typeof parsed.normalized === 'string' && parsed.normalized.trim()) {
            return { valid: true, normalized: parsed.normalized.trim() };
        }
        if (parsed.valid === false && typeof parsed.hint === 'string') {
            return { valid: false, hint: parsed.hint };
        }
    } catch {
        // fall through
    }

    return { valid: false, hint: 'Could not understand your reply. Please try again.' };
}
