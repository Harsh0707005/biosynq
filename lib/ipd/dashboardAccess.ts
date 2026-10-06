/**
 * The dashboard opens only once the plan has been released to the person.
 *
 * Not while the plan is being generated, reviewed, or approved by the doctor and waiting on admin:
 * until the admin releases it, there is nothing for them to see or confirm yet.
 */
const IPD_STATES_ALLOW_DASHBOARD = new Set([
    'ADMIN_APPROVED',    // admin released to user — supplements can be confirmed
    'ACTIVE_CYCLE',
    'REVIEW_WINDOW',
    'PAUSED',
    'TERMINATED',
]);

export function ipdStateAllowsDashboard(state: string | undefined | null): boolean {
    return !!state && IPD_STATES_ALLOW_DASHBOARD.has(state);
}
