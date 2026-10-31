'use client';

import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowRight, Loader2, X } from 'lucide-react';
import { useKeyboard, useVisibleHeight } from '@/lib/hooks/useKeyboard';
import {
    emptyPlanContactDetails,
    validatePlanContactDetails,
    type PlanContactDetails,
} from '@/lib/plan/contactDetails';

type Props = {
    open: boolean;
    onClose: () => void;
    /** Called once the details are saved, with what was saved. */
    onSaved: (details: PlanContactDetails) => void;
    /** Shown on the confirm button, e.g. "Continue to payment". */
    confirmLabel?: string;
};

const FIELD =
    'mt-1.5 w-full rounded-xl border border-hairline bg-paper px-3 py-2.5 text-[14px] text-ink outline-none focus:border-clinical';

/**
 * Email and address, asked for before the payment window opens.
 *
 * The email is where the order confirmation, plan-ready notice and shipping updates go; the address
 * starts the blood-collection form and the kit's delivery address, and can be changed in both.
 * Starts from whatever they told us last time, so a returning visitor only has to confirm.
 */
export default function PlanDetailsModal({ open, onClose, onSaved, confirmLabel = 'Continue to payment' }: Props) {
    const [details, setDetails] = useState<PlanContactDetails>(emptyPlanContactDetails());
    const [loaded, setLoaded] = useState(false);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        if (!open) return;
        let cancelled = false;
        setError(null);
        fetch('/api/plan/profile')
            .then((res) => (res.ok ? res.json() : null))
            .then((data) => {
                if (cancelled) return;
                if (data) {
                    // Merge, never replace: the sheet stays mounted while closed, so a stray tap on
                    // the backdrop followed by re-opening must not throw away a typed address.
                    setDetails((prev) => ({
                        email: prev.email || (data.email ?? ''),
                        address: prev.address || (data.address ?? ''),
                        city: prev.city || (data.city ?? ''),
                        state: prev.state || (data.state ?? ''),
                        pincode: prev.pincode || (data.pincode ?? ''),
                    }));
                }
            })
            .catch(() => {})
            .finally(() => {
                if (!cancelled) setLoaded(true);
            });
        return () => {
            cancelled = true;
        };
    }, [open]);

    // Postal lookup fills the two fields people most often get wrong or skip. Anything already
    // typed is left alone.
    useEffect(() => {
        if (!open || !/^\d{6}$/.test(details.pincode)) return;
        let cancelled = false;
        fetch(`/api/pincode/${details.pincode}`)
            .then((res) => (res.ok ? res.json() : null))
            .then((data) => {
                if (cancelled || !data) return;
                setDetails((prev) => ({
                    ...prev,
                    city: prev.city || data.city || '',
                    state: prev.state || data.state || '',
                }));
            })
            .catch(() => {});
        return () => {
            cancelled = true;
        };
    }, [open, details.pincode]);

    useEffect(() => {
        if (!open) return;
        const onKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape') onClose();
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [open, onClose]);

    // Measured, not assumed: `vh` never shrinks for the keyboard, and the Instagram and Facebook
    // in-app browsers on iOS do not shrink `dvh` either. visualViewport is the one number all of
    // them report honestly, and it is what keeps the pay button on screen while typing.
    const visibleHeight = useVisibleHeight();
    const { open: keyboardOpen } = useKeyboard();

    // The page behind must not scroll while the sheet is up: in an in-app browser that scroll is
    // what slides the sheet out from under the keyboard mid-typing.
    useEffect(() => {
        if (!open) return;
        const { overflow } = document.body.style;
        document.body.style.overflow = 'hidden';
        return () => {
            document.body.style.overflow = overflow;
        };
    }, [open]);

    if (!open) return null;

    const set = (key: keyof PlanContactDetails) => (value: string) =>
        setDetails((prev) => ({ ...prev, [key]: value }));

    const submit = async (e: React.FormEvent) => {
        e.preventDefault();
        const problem = validatePlanContactDetails(details);
        if (problem) {
            setError(problem);
            return;
        }
        setSaving(true);
        setError(null);
        try {
            const res = await fetch('/api/plan/profile', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(details),
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) {
                setError(data?.error || 'We could not save that. Please try again.');
                return;
            }
            onSaved({ ...details, email: details.email.trim().toLowerCase() });
        } catch {
            setError('We could not save that. Please try again.');
        } finally {
            setSaving(false);
        }
    };

    // Rendered on the body, not where the button sits: a button inside a transformed or blurred bar
    // (the phone buy bar) would otherwise become the modal's containing block and squash it.
    if (typeof document === 'undefined') return null;
    return createPortal(
        <div
            className="fixed inset-x-0 top-0 z-[80] flex items-stretch justify-center bg-ink/50 p-0 sm:items-center sm:p-4"
            style={{ height: visibleHeight }}
            onClick={onClose}
            role="presentation"
        >
            {/* Full screen on a phone, a card on a desktop. Most buyers arrive from an Instagram ad,
                where the keyboard takes half the screen and a centred box leaves almost nothing to
                type into; full screen also removes the backdrop, so a stray tap cannot close this
                and lose the address. */}
            <form
                onSubmit={submit}
                onClick={(e) => e.stopPropagation()}
                role="dialog"
                aria-modal="true"
                aria-labelledby="plan-details-title"
                className="plan-v2 flex h-full w-full flex-col overflow-hidden bg-paper shadow-xl sm:h-auto sm:max-h-full sm:max-w-[520px] sm:rounded-3xl"
            >
                {/* People were closing this expecting it to be the payment screen. */}
                <div className="shrink-0 bg-clinical/10 px-6 py-2.5 text-center text-[12.5px] font-medium leading-snug text-ink sm:px-7">
                    Please don&apos;t close this page. Payment opens at the next step.
                </div>

                <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-6 sm:p-7">
                <div className="flex items-start justify-between gap-4">
                    <div>
                        <h2 id="plan-details-title" className="text-[22px] leading-snug">
                            Where should we reach you?
                        </h2>
                        {!keyboardOpen && (
                            <p className="mt-1.5 text-[13.5px] leading-relaxed text-ink-2">
                                Your order confirmation and updates go to your email. The address is where
                                we collect your blood sample and, later, deliver your kit. You can change
                                it on either step.
                            </p>
                        )}
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        aria-label="Close"
                        className="shrink-0 rounded-full p-1.5 text-muted-foreground hover:bg-cream"
                    >
                        <X className="size-4" />
                    </button>
                </div>

                {!loaded ? (
                    <div className="mt-6 flex items-center gap-2 text-[13.5px] text-ink-2">
                        <Loader2 className="size-4 animate-spin" />
                        Loading…
                    </div>
                ) : (
                    <div className="mt-5 grid gap-3 sm:grid-cols-2">
                        <label className="block sm:col-span-2">
                            <span className="text-[13px] font-medium text-ink">
                                Email <span className="text-blood">*</span>
                            </span>
                            <input
                                type="email"
                                inputMode="email"
                                autoComplete="email"
                                required
                                value={details.email}
                                onChange={(e) => set('email')(e.target.value)}
                                placeholder="you@example.com"
                                className={FIELD}
                            />
                        </label>
                        <label className="block sm:col-span-2">
                            <span className="text-[13px] font-medium text-ink">
                                Full address <span className="text-blood">*</span>
                            </span>
                            <textarea
                                required
                                rows={2}
                                autoComplete="street-address"
                                value={details.address}
                                onChange={(e) => set('address')(e.target.value)}
                                placeholder="Flat, building, street, landmark"
                                className={FIELD}
                            />
                        </label>
                        <label className="block">
                            <span className="text-[13px] font-medium text-ink">
                                Pincode <span className="text-blood">*</span>
                            </span>
                            <input
                                required
                                inputMode="numeric"
                                maxLength={6}
                                autoComplete="postal-code"
                                value={details.pincode}
                                onChange={(e) => set('pincode')(e.target.value.replace(/\D/g, '').slice(0, 6))}
                                className={FIELD}
                            />
                        </label>
                        <label className="block">
                            <span className="text-[13px] font-medium text-ink">
                                City <span className="text-blood">*</span>
                            </span>
                            <input
                                required
                                autoComplete="address-level2"
                                value={details.city}
                                onChange={(e) => set('city')(e.target.value)}
                                className={FIELD}
                            />
                        </label>
                        <label className="block sm:col-span-2">
                            <span className="text-[13px] font-medium text-ink">
                                State <span className="text-blood">*</span>
                            </span>
                            <input
                                required
                                autoComplete="address-level1"
                                value={details.state}
                                onChange={(e) => set('state')(e.target.value)}
                                className={FIELD}
                            />
                        </label>
                    </div>
                )}

                </div>

                {/* Outside the scroller on purpose: on a phone in the Instagram browser the keyboard
                    covers half the screen, and a button that scrolls with the fields is one the
                    buyer never reaches. This one is always on screen. */}
                <div className="shrink-0 border-t border-hairline bg-paper px-6 pb-6 pt-4 sm:px-7 sm:pb-7">
                    {error && <p className="mb-3 text-[13px] text-blood">{error}</p>}
                    <button
                        type="submit"
                        disabled={saving || !loaded}
                        className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-primary px-6 py-4 text-[16px] font-medium text-primary-foreground disabled:opacity-50"
                    >
                        {saving ? 'Saving…' : confirmLabel}
                        {!saving && <ArrowRight className="size-4" />}
                    </button>
                </div>
            </form>
        </div>,
        document.body,
    );
}
