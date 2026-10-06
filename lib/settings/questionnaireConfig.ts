import { prisma } from '@/lib/prisma/db';
import { QUIZ_SCREENS } from '@/lib/data/quizQuestions';
import type { QuizQuestion, QuizScreen } from '@/lib/types/quiz';

const QUESTIONNAIRE_CONFIG_KEY = 'quiz_questionnaire_config_v1';
const ALWAYS_SKIPPED_QUESTION_IDS = new Set(['whatsapp', 'goals', 'swallowingDifficulty']);

async function ensureSettingsTable() {
  await prisma.$executeRawUnsafe(`
    DO $$
    BEGIN
      CREATE TABLE app_settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL,
        created_at TIMESTAMP NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMP NOT NULL DEFAULT NOW()
      );
    EXCEPTION
      WHEN duplicate_table THEN
        NULL;
      WHEN duplicate_object THEN
        NULL;
    END $$;
  `);
}

function isValidQuestionType(value: unknown): value is QuizQuestion['type'] {
  return value === 'single' || value === 'multi' || value === 'text' || value === 'number' || value === 'height' || value === 'goals';
}

function sanitizeQuestion(input: unknown): QuizQuestion | null {
  if (!input || typeof input !== 'object') return null;
  const raw = input as Record<string, unknown>;
  if (typeof raw.id !== 'string' || typeof raw.question !== 'string' || !isValidQuestionType(raw.type)) return null;

  const q: QuizQuestion = {
    id: raw.id,
    question: raw.question,
    type: raw.type,
  };

  if (Array.isArray(raw.options) && raw.options.every((o) => typeof o === 'string')) {
    q.options = raw.options;
  }
  if (typeof raw.placeholder === 'string') q.placeholder = raw.placeholder;
  if (typeof raw.microPrompt === 'string') q.microPrompt = raw.microPrompt;
  if (raw.part === 1 || raw.part === 2) q.part = raw.part;
  if (raw.optional === true) q.optional = true;

  if (raw.conditional && typeof raw.conditional === 'object') {
    const conditional = raw.conditional as Record<string, unknown>;
    const dependsOn = conditional.dependsOn;
    const value = conditional.value;
    if (
      typeof dependsOn === 'string' &&
      (typeof value === 'string' || (Array.isArray(value) && value.every((v) => typeof v === 'string')))
    ) {
      q.conditional = { dependsOn, value };
    }
  }

  return q;
}

function sanitizeScreens(input: unknown): QuizScreen[] | null {
  if (!Array.isArray(input)) return null;

  const screens: QuizScreen[] = [];
  for (const rawScreen of input) {
    if (!rawScreen || typeof rawScreen !== 'object') return null;
    const screenObj = rawScreen as Record<string, unknown>;
    if (typeof screenObj.id !== 'string' || typeof screenObj.title !== 'string' || !Array.isArray(screenObj.questions)) return null;

    const questions: QuizQuestion[] = [];
    for (const rawQuestion of screenObj.questions) {
      const q = sanitizeQuestion(rawQuestion);
      if (!q) return null;
      questions.push(q);
    }

    screens.push({
      id: screenObj.id,
      title: screenObj.title,
      subtitle: typeof screenObj.subtitle === 'string' ? screenObj.subtitle : undefined,
      questions,
      microPrompt: typeof screenObj.microPrompt === 'string' ? screenObj.microPrompt : undefined,
    });
  }

  return screens;
}

function normalizeToWebsiteFlow(candidate: QuizScreen[]): QuizScreen[] {
  const candidateByScreenId = new Map(candidate.map((s) => [s.id, s]));

  return QUIZ_SCREENS.map((baseScreen) => {
    const configuredScreen = candidateByScreenId.get(baseScreen.id);
    const configuredQuestions = new Map(
      (configuredScreen?.questions ?? []).map((q) => [q.id, q]),
    );

    const mergedQuestions = baseScreen.questions
      .map((baseQuestion) => {
        const configured = configuredQuestions.get(baseQuestion.id);
        if (!configured) return baseQuestion;
        return {
          ...baseQuestion,
          question: configured.question,
          type: isValidQuestionType(configured.type) ? configured.type : baseQuestion.type,
          options: configured.options ?? baseQuestion.options,
          placeholder: configured.placeholder ?? baseQuestion.placeholder,
          microPrompt: configured.microPrompt ?? baseQuestion.microPrompt,
          conditional: configured.conditional ?? baseQuestion.conditional,
          part: configured.part ?? baseQuestion.part,
        };
      })
      .filter((q) => !ALWAYS_SKIPPED_QUESTION_IDS.has(q.id));

    return {
      ...baseScreen,
      title: configuredScreen?.title ?? baseScreen.title,
      subtitle: configuredScreen?.subtitle ?? baseScreen.subtitle,
      microPrompt: configuredScreen?.microPrompt ?? baseScreen.microPrompt,
      questions: mergedQuestions,
    };
  }).filter((screen) => screen.questions.length > 0);
}

export async function getQuestionnaireConfig(): Promise<QuizScreen[]> {
  await ensureSettingsTable();
  const rows = await prisma.$queryRawUnsafe<Array<{ value: string }>>(
    `SELECT value FROM app_settings WHERE key = $1 LIMIT 1`,
    QUESTIONNAIRE_CONFIG_KEY,
  );

  if (!rows.length) return normalizeToWebsiteFlow(QUIZ_SCREENS);

  try {
    const parsed = JSON.parse(rows[0].value);
    const sanitized = sanitizeScreens(parsed);
    return sanitized ? normalizeToWebsiteFlow(sanitized) : normalizeToWebsiteFlow(QUIZ_SCREENS);
  } catch {
    return normalizeToWebsiteFlow(QUIZ_SCREENS);
  }
}

export async function setQuestionnaireConfig(screens: QuizScreen[]): Promise<void> {
  const sanitized = sanitizeScreens(screens);
  if (!sanitized) {
    throw new Error('Invalid questionnaire payload');
  }

  await ensureSettingsTable();
  await prisma.$executeRawUnsafe(
    `
      INSERT INTO app_settings (key, value, created_at, updated_at)
      VALUES ($1, $2, NOW(), NOW())
      ON CONFLICT (key)
      DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()
    `,
    QUESTIONNAIRE_CONFIG_KEY,
    JSON.stringify(sanitized),
  );
}

