/** Statuses that block a new booking until resolved (admin marks done). */
export const CONSULTATION_PENDING_STATUSES = ['pending', 'requested', 'scheduled'] as const;

export const CONSULTATION_DONE_STATUSES = ['done', 'completed'] as const;

export function isConsultationPendingStatus(status: string): boolean {
    return CONSULTATION_PENDING_STATUSES.includes(status as (typeof CONSULTATION_PENDING_STATUSES)[number]);
}

export function isConsultationDoneStatus(status: string): boolean {
    return CONSULTATION_DONE_STATUSES.includes(status as (typeof CONSULTATION_DONE_STATUSES)[number]);
}

/** Admin + UI: only these two are written going forward (legacy rows normalized on update). */
export type ConsultationAdminStatus = 'pending' | 'done';

export function normalizeConsultationForAdmin(status: string): ConsultationAdminStatus {
    if (isConsultationDoneStatus(status)) return 'done';
    return 'pending';
}
