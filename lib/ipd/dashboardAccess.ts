/**
 * Dashboard is available only after doctor review has completed for the latest IPD
 * (not while waiting in DATA_CAPTURED / STACK_GENERATED / IPD_GENERATED / DOCTOR_REVIEW).
 */
const IPD_STATES_ALLOW_DASHBOARD = new Set([
    'DOCTOR_APPROVED',
    'ACTIVE_CYCLE',
    'REVIEW_WINDOW',
    'PAUSED',
    'TERMINATED',
]);

export function ipdStateAllowsDashboard(state: string | undefined | null): boolean {
    return !!state && IPD_STATES_ALLOW_DASHBOARD.has(state);
}
