'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import { PLAN_THANK_YOU_PATH } from '@/lib/quiz/quizParts';

/**
 * Sends someone who bought the package to the thank-you page instead of an old funnel page.
 *
 * The old blood-report and analysis-report pages belong to the flow that came before the package.
 * Anyone who has paid for it books, uploads and waits on the thank-you page, so landing here by an
 * old link, a bookmark or the back button is a wrong turn, not a place to stay.
 */
export function usePackageFlowRedirect(enabled = true): void {
    const router = useRouter();
    const { user, loading } = useAuth();
    const userId = user?.id;

    useEffect(() => {
        if (!enabled || loading || !userId) return;
        let cancelled = false;
        fetch('/api/plan/blood-step')
            .then((res) => (res.ok ? res.json() : null))
            .then((step) => {
                if (!cancelled && step?.paid) router.replace(PLAN_THANK_YOU_PATH);
            })
            .catch(() => {});
        return () => {
            cancelled = true;
        };
    }, [enabled, loading, userId, router]);
}
