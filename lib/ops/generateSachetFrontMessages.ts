import { callAnthropicMessages } from '@/lib/anthropic/messagesApi';
import type { PaidStackSnapshot } from '@/lib/ops/paidStackSnapshot';
import { stackSummaryForLlm } from '@/lib/ops/stickerData';

const FALLBACK_MESSAGES: string[] = [
    'Day 1. The decision was the hard part. That\'s already done.',
    'Your supplements work whether you feel them or not. Trust the biology.',
    'Your body is adjusting. That\'s normal, not a signal to stop.',
    'Consistency beats intensity. Show up again today.',
    'Small daily actions compound into measurable change.',
    'You chose precision over guesswork. Keep going.',
    'Hydration and timing matter as much as the dose.',
    'One week in. Habits are forming under the surface.',
    'Listen to your energy, not the scale alone.',
    'Mid-cycle check-in: stay the course.',
    'Your stack is built for your biology, not a template.',
    'Recovery days count too. Take today\'s sachet.',
    'Two weeks of showing up. That\'s the hard part done.',
    'Nutrients need repetition to move the needle.',
    'You\'re building a baseline your body can trust.',
    'Stay curious, stay consistent.',
    'Halfway. The protocol only works if you use it.',
    'Your future self is shaped by today\'s sachet.',
    'Don\'t wait to feel perfect before you continue.',
    'Three weeks. Most quit here. You didn\'t.',
    'Trust the process your clinician approved.',
    'One more week in this cycle. Finish strong.',
    'Your biology had another honest day of support.',
    'Almost there. Complete the cycle you started.',
    'Day 24. Momentum is a choice you keep making.',
    'Fine-tuning happens cycle to cycle, not overnight.',
    'You\'re learning what your body responds to.',
    'Stay with the plan through the last few days.',
    'Nearly complete. Honor the commitment you made.',
    'Final stretch. Open today\'s sachet with intention.',
    'Cycle complete. Your biology had its first honest conversation with itself.',
];

function fallbackMessages(kitDays: number, firstName: string): string[] {
    const out: string[] = [];
    for (let i = 0; i < kitDays; i++) {
        let msg = FALLBACK_MESSAGES[i] ?? FALLBACK_MESSAGES[FALLBACK_MESSAGES.length - 1];
        if (i === 0) {
            msg = `Day 1. The decision was the hard part. That's already done.`;
        }
        if (i === kitDays - 1 && kitDays > 1) {
            msg = `Cycle complete. ${firstName}, you did the whole thing.`;
        }
        out.push(msg.replace(/\{name\}/gi, firstName));
    }
    return out;
}

export async function generateSachetFrontMessages(input: {
    snapshot: PaidStackSnapshot;
    firstName: string;
    customerName: string;
}): Promise<string[]> {
    const { snapshot, firstName } = input;
    const kitDays = snapshot.kitDays;

    const apiKey = process.env.ANTHROPIC_API_KEY?.trim();
    if (!apiKey) {
        return fallbackMessages(kitDays, firstName);
    }

    const model = process.env.ANTHROPIC_OPS_MODEL?.trim() || 'claude-sonnet-4-20250514';
    const stackBlock = stackSummaryForLlm(snapshot);

    const userText = `Generate exactly ${kitDays} short motivational lines for daily supplement sachet labels.

Patient first name: ${firstName}
Kit length: ${kitDays} days
Paid supplement stack:
${stackBlock}

Rules:
- Return ONLY valid JSON: { "messages": ["line for day 1", "line for day 2", ...] }
- Exactly ${kitDays} strings in the array
- Each line max 120 characters, warm and direct, no emojis
- Day 1 should acknowledge starting the journey
- Final day should acknowledge completing the cycle
- Middle days can reference consistency, biology, trust, habits — avoid medical claims
- Do not mention brand names`;

    const raw = await callAnthropicMessages({
        model,
        system:
            'You write brief patient-facing copy for Uveraa personalized nutrition sachets. Respond with JSON only, no markdown.',
        userText,
        maxTokens: 4096,
    });

    if (!raw) return fallbackMessages(kitDays, firstName);

    try {
        const parsed = JSON.parse(raw) as { messages?: string[] };
        if (Array.isArray(parsed.messages) && parsed.messages.length >= kitDays) {
            return parsed.messages.slice(0, kitDays).map((m) => String(m).trim());
        }
    } catch {
        /* use fallback */
    }

    return fallbackMessages(kitDays, firstName);
}
