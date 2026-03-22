import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma/db';
import { getSession } from '@/lib/session';
import {
  runPreliminaryAssessmentFromRequest,
  PreliminaryAssessmentResult,
} from '@/lib/assessment/preliminaryScoring';

export async function POST(req: NextRequest) {
  try {
    const session = await getSession();

    const { responses, assessment } =
      await runPreliminaryAssessmentFromRequest(req);

    const created = await prisma.userAssessment.create({
      data: {
        userId: session?.userId ?? null,
        answersJson: responses,
        severityIndices: assessment.severity_indices,
        domainScores: assessment.domain_scores,
        bodyScore: assessment.body_score,
        deficiencies: assessment.deficiencies,
        planCategories: assessment.plan_categories,
      },
    });

    // Build minimal preview payload for blurred screen
    const topDeficiencies = (assessment.deficiencies || []).slice(0, 2).map(
      (d) => ({
        name: d.name,
        status: d.severity === 'high' ? 'High likelihood' : d.severity === 'moderate' ? 'Moderate signs' : 'Possible deficiency',
      }),
    );

    const preview = {
      deficiencies: topDeficiencies.length
        ? topDeficiencies
        : [
            { name: 'Vitamin D', status: 'Possible deficiency' },
            { name: 'Magnesium', status: 'Moderate signs' },
          ],
      scores: {
        energy: {
          value: assessment.domain_scores.energy,
          label:
            assessment.domain_scores.energy < 50
              ? 'Needs improvement'
              : assessment.domain_scores.energy < 70
              ? 'Moderate'
              : 'Good',
        },
        sleep: {
          value: assessment.domain_scores.sleep,
          label:
            assessment.domain_scores.sleep < 50
              ? 'Needs improvement'
              : assessment.domain_scores.sleep < 70
              ? 'Moderate'
              : 'Good',
        },
        gut: {
          value: assessment.domain_scores.gut,
          label:
            assessment.domain_scores.gut < 50
              ? 'Needs improvement'
              : assessment.domain_scores.gut < 70
              ? 'Moderate'
              : 'Good',
        },
      },
      plan: assessment.plan_categories?.[0] || '30-day pack preview',
    };

    return NextResponse.json({
      assessmentId: created.id,
      preview,
    });
  } catch (error) {
    console.error('Error running preliminary assessment:', error);
    return NextResponse.json(
      { error: 'Internal Server Error' },
      { status: 500 },
    );
  }
}

