import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma/db';
import { getSession } from '@/lib/session';
import { mergePreliminaryLlmPack } from '@/lib/assessment/persistPreliminaryLlmPack';

/**
 * POST /api/assessment/explain-detailed
 *
 * Second-pass LLM: given deterministic body score and deficiencies,
 * produce longer, human-friendly explanations for each deficiency (and optional overall deep-dive).
 */

const OPENAI_MODEL = process.env.OPENAI_PRELIM_MODEL || 'gpt-5-mini-2025-08-07';

async function persistDetailedPack(
  assessmentId: string,
  payload: {
    deficiencyDetailedExplanations: Array<{ name: string; detailedExplanation: string }>;
    overallSummaryDetailed: string;
  },
) {
  try {
    await mergePreliminaryLlmPack(assessmentId, {
      detailed: {
        overallSummaryDetailed: payload.overallSummaryDetailed,
        deficiencyDetailedExplanations: payload.deficiencyDetailedExplanations.map((x) => ({
          name: x.name,
          detailedExplanation: x.detailedExplanation,
        })),
      },
    });
  } catch (e) {
    console.error('persist preliminary detailed pack:', e);
  }
}

export async function POST(_req: NextRequest) {
  try {
    const session = await getSession();
    if (!session?.userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const assessment = await prisma.userAssessment.findFirst({
      where: { userId: session.userId },
      orderBy: { createdAt: 'desc' },
    });

    if (!assessment) {
      return NextResponse.json({ error: 'No assessment found' }, { status: 404 });
    }

    const severityIndices = (assessment.severityIndices ?? {}) as Record<string, number>;
    const domainScores = (assessment.domainScores ?? {}) as Record<string, number>;
    const bodyScore = assessment.bodyScore ?? 0;
    const deficiencies = (assessment.deficiencies ?? []) as Array<{
      name: string;
      severity: string;
      description: string;
    }>;
    const answers = (assessment.answersJson ?? {}) as Record<string, unknown>;

    if (!process.env.OPENAI_API_KEY) {
      const payload = {
        deficiencyDetailedExplanations: deficiencies.map((d) => ({
          name: d.name,
          detailedExplanation: buildFallbackDetailed(d, bodyScore),
        })),
        overallSummaryDetailed: buildFallbackOverallDetailed(domainScores, bodyScore, deficiencies),
      };
      await persistDetailedPack(assessment.id, payload);
      return NextResponse.json(payload);
    }

    const systemPrompt = `You are a health & wellness educator for UVERAA, a personalized nutrition platform.

You receive the user's body score, severity indices (ESI, SSI, etc.), domain scores, and a list of deficiencies already determined by our system (names, severity, short descriptions). Your job is ONLY to write richer, easy-to-understand explanations for a lay reader.

You must NOT:
- Change scores, severities, or add/remove deficiencies
- Diagnose disease or prescribe treatment
- Use alarming or clinical jargon

You MUST:
- For each deficiency, write a detailed explanation (roughly one short paragraph each) covering: what the pattern may mean in everyday terms, why lifestyle inputs might relate, and practical context — without fear-mongering
- Write an overall_summary_detailed (2–4 sentences) that ties body score and patterns together in plain language
- Use "your responses suggest" framing, not "you have" or "you are deficient"

Return STRICT JSON ONLY:
{
  "deficiency_detailed_explanations": [
    { "name": "exact name from input", "detailed_explanation": "paragraph text" }
  ],
  "overall_summary_detailed": "2-4 sentence narrative"
}`;

    const userPayload = JSON.stringify({
      body_score: bodyScore,
      severity_indices: severityIndices,
      domain_scores: domainScores,
      deficiencies: deficiencies.map((d) => ({
        name: d.name,
        severity: d.severity,
        description: d.description,
      })),
      questionnaire_answers: answers,
    });

    const response = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
      },
      body: JSON.stringify({
        model: OPENAI_MODEL,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPayload },
        ],
      }),
    });

    if (!response.ok) {
      console.error('OpenAI explain-detailed error:', await response.text());
      const payload = {
        deficiencyDetailedExplanations: deficiencies.map((d) => ({
          name: d.name,
          detailedExplanation: buildFallbackDetailed(d, bodyScore),
        })),
        overallSummaryDetailed: buildFallbackOverallDetailed(domainScores, bodyScore, deficiencies),
      };
      await persistDetailedPack(assessment.id, payload);
      return NextResponse.json(payload);
    }

    const data = await response.json();
    const content = data?.choices?.[0]?.message?.content;

    let parsed: {
      deficiency_detailed_explanations?: Array<{ name?: string; detailed_explanation?: string }>;
      overall_summary_detailed?: string;
    } | null = null;
    try {
      parsed = JSON.parse(content);
    } catch {
      const jsonBlock = content?.match(/\{[\s\S]*\}/);
      if (jsonBlock) {
        try {
          parsed = JSON.parse(jsonBlock[0]);
        } catch {
          parsed = null;
        }
      }
    }

    if (!parsed) {
      const payload = {
        deficiencyDetailedExplanations: deficiencies.map((d) => ({
          name: d.name,
          detailedExplanation: buildFallbackDetailed(d, bodyScore),
        })),
        overallSummaryDetailed: buildFallbackOverallDetailed(domainScores, bodyScore, deficiencies),
      };
      await persistDetailedPack(assessment.id, payload);
      return NextResponse.json(payload);
    }

    const map = new Map<string, string>();
    if (Array.isArray(parsed.deficiency_detailed_explanations)) {
      for (const item of parsed.deficiency_detailed_explanations) {
        if (item.name && item.detailed_explanation) {
          map.set(item.name, item.detailed_explanation);
        }
      }
    }

    const deficiencyDetailedExplanations = deficiencies.map((d) => ({
      name: d.name,
      detailedExplanation: map.get(d.name) || buildFallbackDetailed(d, bodyScore),
    }));

    const payload = {
      deficiencyDetailedExplanations,
      overallSummaryDetailed:
        parsed.overall_summary_detailed ||
        buildFallbackOverallDetailed(domainScores, bodyScore, deficiencies),
    };
    await persistDetailedPack(assessment.id, payload);
    return NextResponse.json(payload);
  } catch (error) {
    console.error('Error generating detailed explanations:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}

function buildFallbackDetailed(
  d: { name: string; severity: string; description: string },
  bodyScore: number,
): string {
  return `${d.description} With a body score of ${bodyScore}/100, this pattern fits the overall picture from your questionnaire. This is a preliminary signal, not a diagnosis — blood work and a clinician can confirm what your body needs.`;
}

function buildFallbackOverallDetailed(
  domainScores: Record<string, number>,
  bodyScore: number,
  deficiencies: Array<{ name: string; severity: string }>,
): string {
  const names = deficiencies.map((x) => x.name).join(', ');
  const parts: string[] = [
    `Your overall body score is ${bodyScore} out of 100, summarizing several lifestyle and symptom domains.`,
  ];
  if (names) {
    parts.push(`The patterns we highlighted (${names}) are the main areas where your answers suggested possible nutrient gaps or stress on related systems.`);
  }
  parts.push(
    'Use this as a starting map for habits and follow-up testing — not as a final medical verdict.',
  );
  return parts.join(' ');
}
