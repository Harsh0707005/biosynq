import { resolveJourneyPath, type JourneyTarget } from '@/lib/journey/resolveJourneyPath';

/**
 * Where the signed-in person belongs right now, asked of the server.
 *
 * Everything that has to decide "where next" after sign-in (the details form, the questionnaire's
 * own guards, the landing page) goes through here, so nobody is sent to a page that belongs to a
 * different stage of the journey: a released plan to the dashboard, a package buyer to their order
 * page, someone mid-questionnaire back into it.
 *
 * `/start` in the result means nothing has been started.
 */
export async function fetchJourneyTarget(): Promise<JourneyTarget> {
    try {
        const res = await fetch('/api/dashboard');
        if (res.ok) return resolveJourneyPath(await res.json());
    } catch {
        // Fall through: an unreachable server should not strand someone on a blank screen.
    }
    return resolveJourneyPath(null);
}
