import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma/db';
import { getSession } from '@/lib/session';
import { mergePreliminaryLlmPack } from '@/lib/assessment/persistPreliminaryLlmPack';

/**
 * POST /api/assessment/explain
 *
 * Takes the already-determined severity indices, domain scores, and deficiencies
 * and asks the LLM to produce user-friendly explanations for each.
 *
 * The LLM does NOT determine scores or deficiencies — those are deterministic.
 * It ONLY generates plain-language explanations of the results.
 */

const OPENAI_MODEL = process.env.OPENAI_PRELIM_MODEL || 'gpt-5-mini-2025-08-07';

async function persistShortPack(
  assessmentId: string,
  payload: {
    deficiencyExplanations: Array<{ name: string; severity: string; explanation: string }>;
    overallSummary: string;
  },
) {
  try {
    await mergePreliminaryLlmPack(assessmentId, {
      short: {
        overallSummary: payload.overallSummary,
        deficiencyExplanations: payload.deficiencyExplanations.map((x) => ({
          name: x.name,
          severity: x.severity,
          explanation: x.explanation,
        })),
      },
    });
  } catch (e) {
    console.error('persist preliminary short pack:', e);
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session?.userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Fetch the latest assessment for this user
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
    const answers = (assessment.answersJson ?? {}) as Record<string, any>;

    // If no OpenAI key, return deterministic descriptions only
    if (!process.env.OPENAI_API_KEY) {
      const payload = {
        deficiencyExplanations: deficiencies.map((d) => ({
          name: d.name,
          severity: d.severity,
          explanation: d.description,
        })),
        overallSummary: generateFallbackSummary(domainScores, bodyScore, deficiencies),
      };
      await persistShortPack(assessment.id, payload);
      return NextResponse.json(payload);
    }

    const systemPrompt = `You are a health & wellness communication specialist for UVERAA, a personalized nutrition platform.

You will receive:
- Severity indices (ESI, SSI, TSI, GSI, MLI, ILI, HRI, CLS) with their numeric values
- Domain scores (0-100 scale, higher = better)
- A list of detected deficiencies with their severity levels
- The user's questionnaire answers for context

Your job is ONLY to EXPLAIN the results in plain, empathetic language. You must NOT:
- Change any scores, severities, or deficiency determinations
- Add new deficiencies or remove existing ones
- Make medical diagnoses or prescribe treatment
- Use clinical jargon

You MUST:
- Explain each deficiency in 1-2 SHORT lines only (at most two sentences): a quick takeaway the user sees first
- Write a brief overall summary (2 sentences max) about their health profile
- Be warm, non-alarming, and encouraging
- Reference specific answers they gave (e.g. "Since you mentioned sleeping less than 5 hours...")
- Use "your responses suggest" or "based on your inputs" — never "you have" or "you are deficient"

Return STRICT JSON ONLY:
{
  "deficiency_explanations": [
    {
      "name": "exact deficiency name from input",
      "explanation": "1-2 short lines only"
    }
  ],
  "overall_summary": "2 sentences max"
}`;

    const userPrompt = JSON.stringify({
      severity_indices: severityIndices,
      domain_scores: domainScores,
      body_score: bodyScore,
      deficiencies: deficiencies.map((d) => ({
        name: d.name,
        severity: d.severity,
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
          { role: 'user', content: userPrompt },
        ],
      }),
    });

    if (!response.ok) {
      console.error('OpenAI explain error:', await response.text());
      // Fallback to deterministic descriptions
      const payload = {
        deficiencyExplanations: deficiencies.map((d) => ({
          name: d.name,
          severity: d.severity,
          explanation: d.description,
        })),
        overallSummary: generateFallbackSummary(domainScores, bodyScore, deficiencies),
      };
      await persistShortPack(assessment.id, payload);
      return NextResponse.json(payload);
    }

    const data = await response.json();
    const content = data?.choices?.[0]?.message?.content;

    let parsed: any = null;
    try {
      parsed = JSON.parse(content);
    } catch {
      const jsonBlock = content?.match(/\{[\s\S]*\}/);
      if (jsonBlock) {
        try {
          parsed = JSON.parse(jsonBlock[0]);
        } catch {
          // fall through
        }
      }
    }

    if (!parsed) {
      const payload = {
        deficiencyExplanations: deficiencies.map((d) => ({
          name: d.name,
          severity: d.severity,
          explanation: d.description,
        })),
        overallSummary: generateFallbackSummary(domainScores, bodyScore, deficiencies),
      };
      await persistShortPack(assessment.id, payload);
      return NextResponse.json(payload);
    }

    // Merge LLM explanations with the deterministic severity (LLM cannot override severity)
    const explanationMap = new Map<string, string>();
    if (Array.isArray(parsed.deficiency_explanations)) {
      for (const item of parsed.deficiency_explanations) {
        if (item.name && item.explanation) {
          explanationMap.set(item.name, item.explanation);
        }
      }
    }

    const deficiencyExplanations = deficiencies.map((d) => ({
      name: d.name,
      severity: d.severity, // always from deterministic engine
      explanation: explanationMap.get(d.name) || d.description,
    }));

    const payload = {
      deficiencyExplanations,
      overallSummary: parsed.overall_summary || generateFallbackSummary(domainScores, bodyScore, deficiencies),
    };
    await persistShortPack(assessment.id, payload);
    return NextResponse.json(payload);
  } catch (error) {
    console.error('Error generating explanations:', error);
    return NextResponse.json(
      { error: 'Internal Server Error' },
      { status: 500 },
    );
  }
}

function generateFallbackSummary(
  domainScores: Record<string, number>,
  bodyScore: number,
  deficiencies: Array<{ name: string; severity: string }>,
): string {
  const weakAreas: string[] = [];
  if ((domainScores.energy ?? 100) < 60) weakAreas.push('energy');
  if ((domainScores.sleep ?? 100) < 60) weakAreas.push('sleep');
  if ((domainScores.stress ?? 100) < 60) weakAreas.push('stress management');
  if ((domainScores.gut ?? 100) < 60) weakAreas.push('gut health');
  if ((domainScores.skin_hair ?? 100) < 60) weakAreas.push('skin & hair');

  const highCount = deficiencies.filter((d) => d.severity === 'high').length;

  let summary = `Your overall body score is ${bodyScore} out of 100. `;
  if (weakAreas.length > 0) {
    summary += `Based on your responses, the areas that need the most attention are ${weakAreas.join(', ')}. `;
  }
  if (highCount > 0) {
    summary += `We identified ${highCount} area${highCount > 1 ? 's' : ''} with high likelihood of nutrient gaps. `;
  }
  summary += 'A targeted nutrition plan can help address these patterns effectively.';

  return summary;
}
