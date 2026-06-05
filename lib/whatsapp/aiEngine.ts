/**
 * Uveraa WhatsApp AI Engine
 *
 * Uses Anthropic Claude API (with OpenAI fallback) to power the sales agent.
 */

import {
    buildSystemPrompt,
    buildActionExtractionPrompt,
    buildQuestionnairePrompt,
    ConversationState,
    JourneyPhase,
    UserSegment,
} from './uveraaSystemPrompt';

const ANTHROPIC_API_KEY = process.env.ANTHROPIC_API_KEY;
const OPENAI_API_KEY = process.env.OPENAI_API_KEY;
const CLAUDE_MODEL = process.env.WHATSAPP_CLAUDE_MODEL || 'claude-sonnet-4-6';
const OPENAI_MODEL = process.env.OPENAI_MODEL || 'gpt-4o-mini';

export interface ConversationTurn {
    role: 'user' | 'assistant';
    content: string;
}

export interface ExtractedAction {
    action:
        | 'continue_sales'
        | 'start_questionnaire'
        | 'upload_blood_report'
        | 'book_blood_test'
        | 'skip_blood_work'
        | 'escalate_medical'
        | 'escalate_vegan'
        | 'payment_interest'
        | 'check_order_status'
        | 'day1_confirm'
        | 'pause_subscription'
        | 'cancel'
        | 'restart'
        | 'human_agent';
    escalationReason?: string;
    segment?: UserSegment;
}

// ---------------------------------------------------------------------------
// JSON parsing helper
// ---------------------------------------------------------------------------
function parseJson<T>(text: string): T | null {
    try {
        return JSON.parse(text) as T;
    } catch {
        const match = text.match(/\{[\s\S]*\}/);
        if (!match) return null;
        try {
            return JSON.parse(match[0]) as T;
        } catch {
            return null;
        }
    }
}

// ---------------------------------------------------------------------------
// Anthropic API call
// ---------------------------------------------------------------------------
async function callAnthropic(
    systemPrompt: string,
    messages: ConversationTurn[],
    maxTokens = 512
): Promise<string | null> {
    if (!ANTHROPIC_API_KEY) return null;

    try {
        const res = await fetch('https://api.anthropic.com/v1/messages', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'x-api-key': ANTHROPIC_API_KEY,
                'anthropic-version': '2023-06-01',
            },
            body: JSON.stringify({
                model: CLAUDE_MODEL,
                max_tokens: maxTokens,
                system: systemPrompt,
                messages,
            }),
        });

        if (!res.ok) {
            console.error('[aiEngine] Anthropic error:', await res.text());
            return null;
        }

        const data = await res.json();
        const text = data?.content?.[0]?.text;
        return typeof text === 'string' ? text.trim() : null;
    } catch (err) {
        console.error('[aiEngine] Anthropic call failed:', err);
        return null;
    }
}

// ---------------------------------------------------------------------------
// OpenAI fallback
// ---------------------------------------------------------------------------
async function callOpenAI(
    systemPrompt: string,
    messages: ConversationTurn[],
    maxTokens = 512
): Promise<string | null> {
    if (!OPENAI_API_KEY) return null;

    try {
        const res = await fetch('https://api.openai.com/v1/chat/completions', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${OPENAI_API_KEY}`,
            },
            body: JSON.stringify({
                model: OPENAI_MODEL,
                max_tokens: maxTokens,
                messages: [
                    { role: 'system', content: systemPrompt },
                    ...messages,
                ],
            }),
        });

        if (!res.ok) {
            console.error('[aiEngine] OpenAI error:', await res.text());
            return null;
        }

        const data = await res.json();
        const text = data?.choices?.[0]?.message?.content;
        return typeof text === 'string' ? text.trim() : null;
    } catch (err) {
        console.error('[aiEngine] OpenAI call failed:', err);
        return null;
    }
}

// ---------------------------------------------------------------------------
// Primary call: Anthropic first, OpenAI fallback
// ---------------------------------------------------------------------------
async function callAI(
    systemPrompt: string,
    messages: ConversationTurn[],
    maxTokens = 512
): Promise<string | null> {
    const result = await callAnthropic(systemPrompt, messages, maxTokens);
    if (result) return result;
    return callOpenAI(systemPrompt, messages, maxTokens);
}

// ---------------------------------------------------------------------------
// Build conversation turns from stored context
// ---------------------------------------------------------------------------
export function buildTurns(context: unknown): ConversationTurn[] {
    if (!Array.isArray(context)) return [];
    const turns: ConversationTurn[] = [];
    for (const entry of context) {
        if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
        const e = entry as Record<string, unknown>;
        const role = e.role;
        const text = e.text;
        if ((role !== 'user' && role !== 'assistant') || typeof text !== 'string' || !text.trim()) continue;
        turns.push({ role: role as 'user' | 'assistant', content: text.trim() });
    }
    return turns.slice(-20);
}

// ---------------------------------------------------------------------------
// Generate sales agent reply
// ---------------------------------------------------------------------------
export async function generateSalesReply(options: {
    userMessage: string;
    userName?: string | null;
    userSegment?: UserSegment | null;
    journeyPhase?: JourneyPhase | null;
    conversationState?: ConversationState;
    context: unknown;
}): Promise<string> {
    const systemPrompt = buildSystemPrompt({
        userName: options.userName,
        userSegment: options.userSegment,
        journeyPhase: options.journeyPhase,
        conversationState: options.conversationState,
    });

    const turns = buildTurns(options.context);
    const lastTurn = turns[turns.length - 1];
    if (!lastTurn || lastTurn.role !== 'user') {
        turns.push({ role: 'user', content: options.userMessage });
    }

    const reply = await callAI(systemPrompt, turns, 400);
    return reply || 'Let me check with our team and get back to you shortly.';
}

// ---------------------------------------------------------------------------
// Extract structured action from user message
// ---------------------------------------------------------------------------
export async function extractAction(options: {
    userMessage: string;
    context: unknown;
    conversationState?: ConversationState;
}): Promise<ExtractedAction> {
    const systemPrompt = buildActionExtractionPrompt();

    const contextSummary = buildTurns(options.context)
        .slice(-6)
        .map((t) => `${t.role}: ${t.content}`)
        .join('\n');

    const userPrompt = `Conversation context:\n${contextSummary}\n\nLatest user message: "${options.userMessage}"\nCurrent state: ${options.conversationState || 'sales_chat'}\n\nExtract the action as JSON.`;

    // Use a lean prompt for this classification call
    const result = await callAI(systemPrompt, [{ role: 'user', content: userPrompt }], 150);

    if (!result) return { action: 'continue_sales' };

    const parsed = parseJson<Partial<ExtractedAction>>(result);
    if (!parsed?.action) return { action: 'continue_sales' };

    const validActions: ExtractedAction['action'][] = [
        'continue_sales', 'start_questionnaire', 'upload_blood_report', 'book_blood_test',
        'skip_blood_work', 'escalate_medical', 'escalate_vegan', 'payment_interest',
        'check_order_status', 'day1_confirm', 'pause_subscription', 'cancel', 'restart', 'human_agent',
    ];

    if (!validActions.includes(parsed.action as ExtractedAction['action'])) {
        return { action: 'continue_sales' };
    }

    return {
        action: parsed.action as ExtractedAction['action'],
        escalationReason: typeof parsed.escalationReason === 'string' ? parsed.escalationReason : undefined,
        segment: parsed.segment as UserSegment | undefined,
    };
}

// ---------------------------------------------------------------------------
// Generate questionnaire question message
// ---------------------------------------------------------------------------
export async function generateQuestionnaireMessage(options: {
    section: string;
    question: { id: string; question: string; type: string; options?: string[]; optional?: boolean };
    questionIndex: number;
    totalQuestions: number;
    previousAnswer?: string;
    userName?: string | null;
    context: unknown;
}): Promise<string> {
    const qPrompt = buildQuestionnairePrompt(
        options.section,
        options.question,
        options.questionIndex,
        options.totalQuestions
    );

    const systemPrompt = `You are Uveraa's friendly health guide. ${qPrompt}
Keep your message under 80 words. Natural, warm tone. Acknowledge previous answer briefly if given.
Never use em dashes or excessive punctuation. No bullet lists — just natural text with numbered options when needed.`;

    const contextTurns = buildTurns(options.context).slice(-4);
    if (options.previousAnswer) {
        contextTurns.push({ role: 'user', content: options.previousAnswer });
    }
    contextTurns.push({
        role: 'user',
        content: `Now ask the question: "${options.question.question}"`,
    });

    const result = await callAI(systemPrompt, contextTurns, 200);

    if (!result) {
        // Fallback: direct question
        if (options.question.options?.length) {
            const optList = options.question.options.map((o, i) => `${i + 1}. ${o}`).join('\n');
            const hint = options.question.type === 'multi'
                ? '\nReply with numbers separated by comma (e.g. 1,3)'
                : '\nReply with a number or option name';
            return `${options.question.question}\n\n${optList}${hint}`;
        }
        return options.question.question;
    }

    return result;
}

// ---------------------------------------------------------------------------
// Map free-text answer to a quiz option
// ---------------------------------------------------------------------------
export async function mapAnswerToOption(
    userMessage: string,
    question: string,
    options: string[]
): Promise<string | null> {
    if (!userMessage.trim()) return null;

    // Try exact/numbered match first (no AI needed)
    const trimmed = userMessage.trim();
    if (/^\d+$/.test(trimmed)) {
        const idx = Number(trimmed) - 1;
        if (idx >= 0 && idx < options.length) return options[idx];
    }
    const lower = trimmed.toLowerCase();
    const exact = options.find((o) => o.toLowerCase() === lower);
    if (exact) return exact;
    const partial = options.find((o) => o.toLowerCase().includes(lower) || lower.includes(o.toLowerCase()));
    if (partial) return partial;

    // AI fallback
    const systemPrompt = 'Map the user answer to one of the provided options. Respond ONLY with JSON: {"selectedOption":"<exact option text or empty string if no match>"}. If no confident match, return empty string.';
    const userPrompt = JSON.stringify({ question, options, userAnswer: userMessage });

    const result = await callAI(systemPrompt, [{ role: 'user', content: userPrompt }], 100);
    if (!result) return null;

    const parsed = parseJson<{ selectedOption?: string }>(result);
    const opt = parsed?.selectedOption?.trim();
    if (!opt) return null;
    return options.includes(opt) ? opt : null;
}

// ---------------------------------------------------------------------------
// Map multi-select answer to multiple options
// ---------------------------------------------------------------------------
export async function mapMultiAnswer(
    userMessage: string,
    options: string[]
): Promise<string[] | null> {
    const trimmed = userMessage.trim();
    if (!trimmed) return null;

    // Try comma-separated numbers or option names
    const tokens = trimmed.split(/[,，]/).map((t) => t.trim()).filter(Boolean);
    const mapped: string[] = [];

    for (const token of tokens) {
        if (/^\d+$/.test(token)) {
            const idx = Number(token) - 1;
            if (idx >= 0 && idx < options.length) {
                mapped.push(options[idx]);
                continue;
            }
        }
        const lower = token.toLowerCase();
        const match = options.find((o) => o.toLowerCase() === lower)
            || options.find((o) => o.toLowerCase().includes(lower));
        if (match) mapped.push(match);
    }

    if (mapped.length > 0) {
        const unique = [...new Set(mapped)];
        const noneValues = ['None of the above', 'None of these'];
        if (unique.some((v) => noneValues.includes(v))) return [noneValues.find((v) => unique.includes(v))!];
        return unique.filter((v) => !noneValues.includes(v));
    }

    // AI fallback for multi-select
    const systemPrompt = 'The user wants to select multiple options. Respond ONLY with JSON: {"selectedOptions":["<option1>","<option2>"]}. Only include options that clearly match. Empty array if none match.';
    const userPrompt = JSON.stringify({ options, userAnswer: userMessage });

    const result = await callAI(systemPrompt, [{ role: 'user', content: userPrompt }], 150);
    if (!result) return null;

    const parsed = parseJson<{ selectedOptions?: string[] }>(result);
    if (!Array.isArray(parsed?.selectedOptions)) return null;
    const valid = parsed.selectedOptions.filter((o) => options.includes(o));
    return valid.length > 0 ? valid : null;
}

// ---------------------------------------------------------------------------
// Detect user segment from early messages
// ---------------------------------------------------------------------------
export async function detectSegment(messages: ConversationTurn[]): Promise<UserSegment> {
    if (messages.length === 0) return 'unknown';

    const systemPrompt = `Classify this WhatsApp user's segment for Uveraa (personalized supplements).

Segments:
A - "Random supplements" / confused what to take
B - Blood work believer / questionnaires don't work
C - Too many bottles / overwhelmed by complexity
D - "How do I know if this works?" / results skeptic
E - Multiple complaints at once
F - Generic supplement skeptic
G - Curious how it works
H - Metabolic health focused (cholesterol, glucose, BP)
I - General wellness / personal growth
J - Energy/fatigue complaint
K - Sleep issues
L - Multiple goals simultaneously

Respond ONLY with JSON: {"segment":"<A-L or unknown>"}`;

    const userPrompt = messages.map((m) => `${m.role}: ${m.content}`).join('\n');
    const result = await callAI(systemPrompt, [{ role: 'user', content: userPrompt }], 50);

    if (!result) return 'unknown';
    const parsed = parseJson<{ segment?: string }>(result);
    const seg = parsed?.segment?.toUpperCase();
    if (seg && 'ABCDEFGHIJKL'.includes(seg) && seg.length === 1) return seg as UserSegment;
    return 'unknown';
}
