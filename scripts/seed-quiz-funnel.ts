/**
 * Dev automation: fake OTP login, random valid quiz answers, assessment score + attach (starts IPD pipeline).
 *
 * Prereqs:
 *   - App running: `npm run dev` (default http://localhost:3000)
 *
 * Run:
 *   npx tsx scripts/seed-quiz-funnel.ts
 *
 * Env:
 *   BASE_URL   (default http://localhost:3000)
 *   SEED_NAME    (default Seed User)
 */

import { QUIZ_SCREENS } from '../lib/data/quizQuestions';
import { GOAL_SELECTION_OPTIONS } from '../lib/data/goalSelectionOptions';
import type { QuizQuestion } from '../lib/types/quiz';

const NONE_VALUES = ['None of the above', 'None of these'];

const BASE_URL = process.env.BASE_URL ?? 'http://localhost:3000';
const SEED_NAME = process.env.SEED_NAME ?? 'Seed User';
const PHONE = '+919999999999';

function rand<T>(arr: readonly T[] | T[]): T {
    return arr[Math.floor(Math.random() * arr.length)]!;
}

function evaluateSpecialConditional(sentinel: string, dependentValue: unknown): boolean {
    if (!Array.isArray(dependentValue) || dependentValue.length === 0) return false;
    if (sentinel === '__any_stress__') {
        return dependentValue.some((v: string) => !NONE_VALUES.includes(v));
    }
    if (sentinel === '__any_concern__') {
        return dependentValue.some((v: string) => !NONE_VALUES.includes(v));
    }
    if (sentinel === '__includes_other__') {
        return dependentValue.includes('Other');
    }
    if (sentinel === '__any_condition__') {
        return dependentValue.some((v: string) => !NONE_VALUES.includes(v) && v !== 'Other');
    }
    return false;
}

function isVisible(q: QuizQuestion, responses: Record<string, unknown>): boolean {
    if (!q.conditional) return true;
    const { dependsOn, value } = q.conditional;
    const dependentValue = responses[dependsOn];

    if (typeof value === 'string' && value.startsWith('__')) {
        return evaluateSpecialConditional(value, dependentValue);
    }
    if (Array.isArray(value)) {
        if (Array.isArray(dependentValue)) {
            return dependentValue.some((v: string) => value.includes(v));
        }
        return value.includes(dependentValue as string);
    }
    if (Array.isArray(dependentValue)) {
        return dependentValue.includes(value);
    }
    return dependentValue === value;
}

function randomAnswer(q: QuizQuestion): unknown {
    switch (q.type) {
        case 'text':
            return `seed-${q.id}-${Math.random().toString(36).slice(2, 8)}`;
        case 'number':
            return Math.round(50 + Math.random() * 40);
        case 'single':
            if (q.id === 'gender') return 'Male';
            return q.options?.length ? rand(q.options) : 'Yes';
        case 'multi': {
            const opts = (q.options ?? []).filter((o) => !NONE_VALUES.includes(o));
            if (!opts.length) return ['None of the above'];
            const n = 1 + Math.floor(Math.random() * Math.min(2, opts.length));
            const shuffled = [...opts].sort(() => Math.random() - 0.5);
            return shuffled.slice(0, n);
        }
        case 'height':
            return { value: '172', unit: 'cm', heightInCm: 172 };
        case 'waist':
            return { value: 32, unit: 'inch', waistInCm: 81.28 };
        case 'goals':
            return {
                primary_goals: [GOAL_SELECTION_OPTIONS[0]!],
                secondary_goals: GOAL_SELECTION_OPTIONS[1] ? [GOAL_SELECTION_OPTIONS[1]!] : [],
            };
        default:
            return '';
    }
}

const PROFILE_PRESET_IDS = new Set([
    'name',
    'age',
    'gender',
    'whatsapp',
    'goals',
]);

function buildResponses(): Record<string, unknown> {
    const responses: Record<string, unknown> = {
        name: SEED_NAME,
        age: 28 + Math.floor(Math.random() * 15),
        gender: 'Male',
        whatsapp: PHONE,
        goals: {
            primary_goals: [GOAL_SELECTION_OPTIONS[0]!],
            secondary_goals: GOAL_SELECTION_OPTIONS[1] ? [GOAL_SELECTION_OPTIONS[1]!] : [],
        },
    };

    for (const screen of QUIZ_SCREENS) {
        for (const q of screen.questions) {
            if (PROFILE_PRESET_IDS.has(q.id)) continue;
            if (!isVisible(q, responses)) continue;
            responses[q.id] = randomAnswer(q as QuizQuestion);
        }
    }

    return responses;
}

async function main() {
    console.log(`→ ${BASE_URL}/api/auth/dev-login`);

    const loginRes = await fetch(`${BASE_URL}/api/auth/dev-login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            phoneNumber: PHONE,
            otp: '000000',
            name: SEED_NAME,
        }),
    });

    const loginJson = (await loginRes.json()) as { error?: string; token?: string; user?: { id: string } };

    if (!loginRes.ok) {
        console.error('dev-login failed:', loginRes.status, loginJson);
        process.exit(1);
    }

    const token = loginJson.token;
    if (!token) {
        console.error('No token in response (expected token in JSON for script use).');
        process.exit(1);
    }

    const cookieHeader = `session_token=${token}`;
    console.log('→ Logged in as', loginJson.user?.id);

    const responses = buildResponses();
    const section = 'lifestyle';

    console.log('→ Saving', Object.keys(responses).length, 'quiz answers…');

    for (const [questionId, answer] of Object.entries(responses)) {
        const saveRes = await fetch(`${BASE_URL}/api/quiz/save`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                Cookie: cookieHeader,
            },
            body: JSON.stringify({ section, questionId, answer }),
        });
        if (!saveRes.ok) {
            const t = await saveRes.text();
            console.error('quiz/save failed', questionId, saveRes.status, t);
            process.exit(1);
        }
    }

    console.log('→ POST /api/assessment/score');
    const scoreRes = await fetch(`${BASE_URL}/api/assessment/score`, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            Cookie: cookieHeader,
        },
        body: JSON.stringify({ responses }),
    });

    const scoreJson = (await scoreRes.json()) as { assessmentId?: string; error?: string };
    if (!scoreRes.ok || !scoreJson.assessmentId) {
        console.error('assessment/score failed:', scoreRes.status, scoreJson);
        process.exit(1);
    }

    console.log('→ assessmentId', scoreJson.assessmentId);

    console.log('→ POST /api/assessment/attach (IPD worker)');
    const attachRes = await fetch(`${BASE_URL}/api/assessment/attach`, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            Cookie: cookieHeader,
        },
        body: JSON.stringify({ assessmentId: scoreJson.assessmentId }),
    });

    const attachJson = (await attachRes.json()) as { success?: boolean; error?: string };
    if (!attachRes.ok) {
        console.error('assessment/attach failed:', attachRes.status, attachJson);
        process.exit(1);
    }

    console.log('Done. IPD auto-generation should be running. attach:', attachJson);
}

main().catch((e) => {
    console.error(e);
    process.exit(1);
});
