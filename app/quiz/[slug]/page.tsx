'use client';

import { notFound, useParams } from 'next/navigation';
import { QuizPageClient } from '../page';
import { parseQuizMilestonePercent } from '@/lib/quiz/progressMilestones';

/**
 * Same quiz UI — route exists for Meta URL tracking and refresh at /quiz/assessment-{10..100}.
 * A folder literally named "assessment-[percent]" is not a valid Next.js dynamic segment
 * (the whole segment must be the bracketed part), so it 404s on every request. Using a
 * plain [slug] segment and validating the "assessment-N" shape here is the correct fix.
 */
export default function QuizSlugPage() {
    const params = useParams<{ slug: string }>();
    const match = /^assessment-(\d+)$/.exec(params.slug ?? '');
    const percent = match ? parseQuizMilestonePercent(match[1]) : null;

    if (percent === null) {
        notFound();
    }

    return <QuizPageClient />;
}
