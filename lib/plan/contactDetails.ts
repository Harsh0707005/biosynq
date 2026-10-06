/** Email and address collected before payment, and what counts as complete. */
export type PlanContactDetails = {
    email: string;
    address: string;
    city: string;
    state: string;
    pincode: string;
};

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function validatePlanContactDetails(input: Partial<PlanContactDetails>): string | null {
    const email = (input.email ?? '').trim();
    if (!email) return 'Please add your email address.';
    if (!EMAIL_PATTERN.test(email)) return 'That email address does not look right.';
    if (!(input.address ?? '').trim()) return 'Please add your full address.';
    if (!(input.city ?? '').trim()) return 'Please add your city.';
    if (!(input.state ?? '').trim()) return 'Please add your state.';
    if (!/^\d{6}$/.test((input.pincode ?? '').trim())) return 'Please add a valid 6-digit pincode.';
    return null;
}

export function emptyPlanContactDetails(): PlanContactDetails {
    return { email: '', address: '', city: '', state: '', pincode: '' };
}
