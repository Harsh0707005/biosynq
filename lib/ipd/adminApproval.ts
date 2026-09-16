/** Admin must approve an IPD before it appears in the doctor panel. */

export type AdminApprovalMeta = {
    adminApproved: boolean;
    adminApprovedAt: string | null;
    adminApprovedBy: string | null;
};

export function getAdminApproval(clinicalEvaluation: unknown): AdminApprovalMeta {
    const ce = clinicalEvaluation as Record<string, unknown> | null;
    return {
        adminApproved: ce?.adminApproved === true,
        adminApprovedAt: typeof ce?.adminApprovedAt === 'string' ? ce.adminApprovedAt : null,
        adminApprovedBy: typeof ce?.adminApprovedBy === 'string' ? ce.adminApprovedBy : null,
    };
}

/** Doctor queue: approved IPDs always visible; pending cases need admin release. */
export function isIpdVisibleToDoctor(ipd: { state: string; clinicalEvaluation: unknown }): boolean {
    if (ipd.state === 'DOCTOR_APPROVED') return true;
    return getAdminApproval(ipd.clinicalEvaluation).adminApproved;
}

export function doctorAccessDeniedMessage(): string {
    return 'This case is awaiting admin approval and is not yet available for doctor review.';
}

export function assertDoctorCanAccessIpd(ipd: {
    state: string;
    clinicalEvaluation: unknown;
}): { ok: true } | { ok: false; error: string; status: number } {
    if (isIpdVisibleToDoctor(ipd)) return { ok: true };
    return { ok: false, error: doctorAccessDeniedMessage(), status: 403 };
}

/** Drop doctor hold/escalation markers so a regenerated or re-released IPD is editable. */
export function clearEscalationFields(
    clinicalEvaluation: Record<string, unknown>,
): Record<string, unknown> {
    return {
        ...clinicalEvaluation,
        escalationPending: false,
        escalationRequestedAt: null,
        escalationRequestedBy: null,
        escalationRequestedById: null,
        escalationRequestedByName: null,
        escalationReason: null,
    };
}

export function resetAdminApprovalFields(
    clinicalEvaluation: Record<string, unknown>,
): Record<string, unknown> {
    return clearEscalationFields({
        ...clinicalEvaluation,
        adminApproved: false,
        adminApprovedAt: null,
        adminApprovedBy: null,
        // Fresh IPD version must not inherit a prior doctor decision lock.
        doctorApproved: false,
        doctorApprovedAt: null,
        doctorApprovedById: null,
        doctorApprovedByName: null,
    });
}

export function applyAdminApproval(
    clinicalEvaluation: Record<string, unknown>,
    approvedBy = 'admin',
): Record<string, unknown> {
    return clearEscalationFields({
        ...clinicalEvaluation,
        adminApproved: true,
        adminApprovedAt: new Date().toISOString(),
        adminApprovedBy: approvedBy,
    });
}

/** Re-open an already-approved IPD for doctor review without regenerating a new version. */
export function applyResubmitToDoctor(
    clinicalEvaluation: Record<string, unknown>,
    approvedBy = 'admin',
): Record<string, unknown> {
    return applyAdminApproval(resetAdminApprovalFields(clinicalEvaluation), approvedBy);
}

export function initialClinicalEvaluationWithAdminGate(
    clinicalEvaluation: Record<string, unknown>,
): Record<string, unknown> {
    return resetAdminApprovalFields(clinicalEvaluation);
}
