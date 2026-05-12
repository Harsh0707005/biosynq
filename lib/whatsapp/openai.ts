type AuthIntent = 'signup' | 'login' | 'unknown';
type PhoneChoice = 'current' | 'different' | 'unknown';

const DEFAULT_OPENAI_MODEL = process.env.OPENAI_MODEL || 'gpt-5-mini-2025-08-07';

const hasOpenAiKey = (): boolean => {
    return Boolean(process.env.OPENAI_API_KEY);
};

const normalize = (value: string): string => value.toLowerCase().trim();

const parseJsonSafely = <T>(value: string): T | null => {
    try {
        return JSON.parse(value) as T;
    } catch {
        const jsonBlock = value.match(/\{[\s\S]*\}/);
        if (!jsonBlock) {
            return null;
        }
        try {
            return JSON.parse(jsonBlock[0]) as T;
        } catch {
            return null;
        }
    }
};

const callOpenAiJson = async <T>(systemPrompt: string, userPrompt: string): Promise<T | null> => {
    if (!hasOpenAiKey()) {
        return null;
    }

    try {
        const response = await fetch('https://api.openai.com/v1/chat/completions', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
            },
            body: JSON.stringify({
                model: DEFAULT_OPENAI_MODEL,
                messages: [
                    { role: 'system', content: systemPrompt },
                    { role: 'user', content: userPrompt },
                ],
            }),
        });

        if (!response.ok) {
            const error = await response.text();
            console.error('OpenAI API error:', error);
            return null;
        }

        const data = await response.json();
        const content = data?.choices?.[0]?.message?.content;
        if (typeof content !== 'string') {
            return null;
        }
        return parseJsonSafely<T>(content);
    } catch (error) {
        console.error('OpenAI request failed:', error);
        return null;
    }
};

const heuristicAuthIntent = (message: string): AuthIntent => {
    const text = normalize(message);
    if (/(sign[\s-]?up|signup|register|create account|new account)/.test(text)) {
        return 'signup';
    }
    if (/(log[\s-]?in|login|sign[\s-]?in|existing account|already account)/.test(text)) {
        return 'login';
    }
    return 'unknown';
};

const heuristicPhoneChoice = (message: string): PhoneChoice => {
    const text = normalize(message);
    if (/(current|same|this number|this phone|current number|same number|yahi|issi)/.test(text)) {
        return 'current';
    }
    if (/(different|another|other number|new number|someone else)/.test(text)) {
        return 'different';
    }
    return 'unknown';
};

export const detectAuthIntent = async (message: string): Promise<AuthIntent> => {
    const heuristic = heuristicAuthIntent(message);
    if (heuristic !== 'unknown' || !hasOpenAiKey()) {
        return heuristic;
    }

    const result = await callOpenAiJson<{ intent?: AuthIntent }>(
        'Classify user intent for auth choice. Reply ONLY valid JSON like {"intent":"signup"} with intent in signup/login/unknown.',
        `Message: ${message}`
    );

    const intent = result?.intent;
    if (intent === 'signup' || intent === 'login' || intent === 'unknown') {
        return intent;
    }
    return 'unknown';
};

export const detectPhoneChoice = async (message: string): Promise<PhoneChoice> => {
    const heuristic = heuristicPhoneChoice(message);
    if (heuristic !== 'unknown' || !hasOpenAiKey()) {
        return heuristic;
    }

    const result = await callOpenAiJson<{ choice?: PhoneChoice }>(
        'Classify whether user wants current WhatsApp number or a different number. Reply ONLY JSON like {"choice":"current"} where choice is current/different/unknown.',
        `Message: ${message}`
    );

    const choice = result?.choice;
    if (choice === 'current' || choice === 'different' || choice === 'unknown') {
        return choice;
    }
    return 'unknown';
};

export const mapAnswerToOptionWithAi = async (
    message: string,
    question: string,
    options: string[]
): Promise<string | null> => {
    if (!hasOpenAiKey()) {
        return null;
    }

    const result = await callOpenAiJson<{ selectedOption?: string }>(
        [
            'Map the user answer to one of the provided options.',
            'Respond with JSON only, shape: {"selectedOption":"<option or empty>"}',
            'If no option matches confidently, return empty string.',
        ].join(' '),
        JSON.stringify({
            question,
            options,
            userAnswer: message,
        })
    );

    const option = result?.selectedOption?.trim();
    if (!option) {
        return null;
    }
    return options.includes(option) ? option : null;
};

type ConversationTurn = { role: 'user' | 'assistant'; content: string };

const buildTurnsFromStoredContext = (context: unknown): ConversationTurn[] => {
    if (!Array.isArray(context)) {
        return [];
    }
    const turns: ConversationTurn[] = [];
    for (const entry of context) {
        if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
            continue;
        }
        const role = (entry as { role?: unknown }).role;
        const text = (entry as { text?: unknown }).text;
        if (role !== 'user' && role !== 'assistant') {
            continue;
        }
        if (typeof text !== 'string' || !text.trim()) {
            continue;
        }
        turns.push({ role, content: text.trim() });
    }
    return turns.slice(-16);
};

export const generateAssistantReply = async (options: {
    userMessage: string;
    userName?: string | null;
    /** Recent turns from WhatsAppConversation.context (already includes the latest user message). */
    conversationContext?: unknown;
}): Promise<string | null> => {
    if (!hasOpenAiKey()) {
        return null;
    }

    const turnsFromDb = buildTurnsFromStoredContext(options.conversationContext);
    const hasPriorExchange = turnsFromDb.length > 1;

    const systemParts = [
        'You are Uveraa WhatsApp health assistant.',
        `The customer's name is ${options.userName?.trim() || 'User'}; use it when natural.`,
        'Keep replies short (max 3-4 lines), practical, and safe.',
        'Do not provide medical diagnosis. Suggest professional consultation for severe symptoms.',
    ];
    if (hasPriorExchange) {
        systemParts.push(
            'There is already an ongoing conversation below. Do not repeat your full introduction or list every capability again unless they explicitly ask who you are or what you can do.',
            'For short greetings like "hi" or "hello", reply with a brief friendly line and ask how you can help—no re-onboarding spiel.'
        );
    }

    const messagesPayload: ConversationTurn[] =
        turnsFromDb.length > 0 ? turnsFromDb : [{ role: 'user', content: options.userMessage.trim() }];

    const response = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
        },
        body: JSON.stringify({
            model: DEFAULT_OPENAI_MODEL,
            messages: [
                {
                    role: 'system',
                    content: systemParts.join(' '),
                },
                ...messagesPayload,
            ],
        }),
    });

    if (!response.ok) {
        const errorText = await response.text();
        console.error('OpenAI assistant reply error:', errorText);
        return null;
    }

    const data = await response.json();
    const content = data?.choices?.[0]?.message?.content;
    return typeof content === 'string' ? content.trim() : null;
};
