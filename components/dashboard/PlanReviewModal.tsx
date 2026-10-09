'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import Script from 'next/script';
import { ChevronDown, PackagePlus, X } from 'lucide-react';
import { formatStackDuration } from '@/lib/stack-generation/stackDuration';
import { RAZORPAY_METHOD_DISPLAY } from '@/lib/payment/checkoutDisplay';

interface StackItem {
    skuCode: string;
    name: string;
    category?: string;
    dosagePerDay?: string;
    durationWeeks?: number;
    reason?: string;
    subText?: string | null;
    competitionMRP30d?: number | null;
}

interface PriceData {
    basePrice: number;
    totalPrice: number;
    payablePrice: number;
    discountAmount: number;
    appliedPromoCode: string | null;
    totalSeparatePrice: number;
    savingsPercent: number;
    foundersDiscountAmount: number;
    deliveryBoxDiscountAmount: number;
    includeDeliveryBox: boolean;
}

interface AddressPrefill {
    mainAddress: string | null;
    city: string | null;
    state: string | null;
    pincode: string | null;
}

interface Props {
    ipdStack: {
        mandatory: StackItem[];
        optional: StackItem[];
    };
    userName: string;
    phoneNumber: string;
    email?: string | null;
    addressPrefill?: AddressPrefill | null;
    foundersDiscount?: boolean;
    /** 1 = first kit checkout, 2 = Month 2 renewal (same stack/pricing). */
    cycleMonth?: 1 | 2;
    /**
     * 'pay' is a checkout. 'confirm' is the first kit, already covered by the ₹2,000 package:
     * same review and the same address form, with nothing to pay at the end of it.
     */
    mode?: 'pay' | 'confirm';
    onClose: () => void;
    onPaymentSuccess: () => void;
}

const BLACK = '#111111';
const ORANGE = '#FF4800';
const ORANGE_LIGHT = '#FFF5F0';
const GREY = '#F4F4F4';
const RULE = '#EEE';

function fmt(n: number) {
    return new Intl.NumberFormat('en-IN', {
        style: 'currency',
        currency: 'INR',
        maximumFractionDigits: 0,
    }).format(n);
}

/** Mirror of the server-side tolerance — a price within this of the displayed amount counts as unchanged. */
const AMOUNT_CHANGE_TOLERANCE_INR = 5;

export default function PlanReviewModal({
    ipdStack,
    userName,
    phoneNumber,
    email,
    addressPrefill,
    foundersDiscount,
    cycleMonth = 1,
    mode = 'pay',
    onClose,
    onPaymentSuccess,
}: Props) {
    const confirmOnly = mode === 'confirm';
    const [selected, setSelected] = useState<Set<string>>(
        () => new Set(ipdStack.optional.map((item) => item.skuCode))
    );
    const [priceData, setPriceData] = useState<PriceData | null>(null);
    const [loadingPrice, setLoadingPrice] = useState(true);
    const [paying, setPaying] = useState(false);
    const [payError, setPayError] = useState('');
    const [promoCode, setPromoCode] = useState('');
    const [availablePromos, setAvailablePromos] = useState<{ code: string; type: 'PERCENT' | 'FIXED'; value: number }[]>([]);
    const [priceBreakdownOpen, setPriceBreakdownOpen] = useState(false);
    const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    const [step, setStep] = useState<'review' | 'checkout-details'>('review');
    const [formEmail, setFormEmail] = useState(email ?? '');
    const [formName, setFormName] = useState(userName ?? '');
    const [formPhone, setFormPhone] = useState(phoneNumber ?? '');
    const [formAddress, setFormAddress] = useState(addressPrefill?.mainAddress ?? '');
    const [formPincode, setFormPincode] = useState(addressPrefill?.pincode ?? '');
    const [formCity, setFormCity] = useState(addressPrefill?.city ?? '');
    const [formState, setFormState] = useState(addressPrefill?.state ?? '');
    const [pincodeLookupStatus, setPincodeLookupStatus] = useState<'idle' | 'loading' | 'error'>('idle');
    const [includeDeliveryBox, setIncludeDeliveryBox] = useState(true);
    const [agreedToTerms, setAgreedToTerms] = useState(false);
    const checkoutDetailsComplete = Boolean(
        formEmail.trim() &&
        formName.trim() &&
        formPhone.trim() &&
        formAddress.trim() &&
        /^\d{6}$/.test(formPincode.trim()) &&
        formCity.trim() &&
        formState.trim() &&
        agreedToTerms,
    );

    // Auto-fill city/state from pincode — plain postal lookup, no maps integration.
    useEffect(() => {
        if (!/^\d{6}$/.test(formPincode)) {
            setPincodeLookupStatus('idle');
            return;
        }
        let cancelled = false;
        setPincodeLookupStatus('loading');
        const timer = setTimeout(async () => {
            try {
                const res = await fetch(`/api/pincode/${formPincode}`);
                const data = await res.json().catch(() => ({}));
                if (cancelled) return;
                if (res.ok) {
                    setFormCity(data.city ?? '');
                    setFormState(data.state ?? '');
                    setPincodeLookupStatus('idle');
                } else {
                    setPincodeLookupStatus('error');
                }
            } catch {
                if (!cancelled) setPincodeLookupStatus('error');
            }
        }, 400);
        return () => {
            cancelled = true;
            clearTimeout(timer);
        };
    }, [formPincode]);

    const fetchPriceData = useCallback(async (
        codes: string[],
        promoCodeArg: string,
        includeBox: boolean,
    ): Promise<PriceData> => {
        const res = await fetch('/api/payment/preview-price', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                selectedOptionalSkuCodes: codes,
                promoCode: promoCodeArg,
                includeDeliveryBox: includeBox,
            }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error((data as { error?: string })?.error || 'Could not refresh price.');
        return data as PriceData;
    }, []);

    const fetchPrice = useCallback(async (codes: string[], promoCodeArg: string, includeBox: boolean) => {
        setLoadingPrice(true);
        setPayError('');
        try {
            setPriceData(await fetchPriceData(codes, promoCodeArg, includeBox));
        } catch (e) {
            setPayError(e instanceof Error ? e.message : 'Could not apply promo code.');
        } finally {
            setLoadingPrice(false);
        }
    }, [fetchPriceData]);

    useEffect(() => {
        fetchPrice([...selected], '', includeDeliveryBox);
        fetch('/api/promo-codes')
            .then((r) => r.json())
            .then((d) => setAvailablePromos(d.promoCodes || []))
            .catch(() => {});
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // Re-sync `selected` only when the plan's optional-item list itself changes (e.g. admin
    // edits the stack) — must NOT depend on promoCode, or every keystroke/promo-chip click
    // would silently re-select every optional item and undo the user's deselections.
    useEffect(() => {
        const next = new Set(ipdStack.optional.map((item) => item.skuCode));
        setSelected((prev) => {
            if (prev.size === next.size && [...prev].every((code) => next.has(code))) return prev;
            fetchPrice([...next], promoCode, includeDeliveryBox);
            return next;
        });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [ipdStack.optional, fetchPrice, promoCode, includeDeliveryBox]);

    const toggleOptional = (skuCode: string) => {
        setSelected((prev) => {
            const next = new Set(prev);
            if (next.has(skuCode)) next.delete(skuCode);
            else next.add(skuCode);
            if (debounceRef.current) clearTimeout(debounceRef.current);
            debounceRef.current = setTimeout(
                () => fetchPrice([...next], promoCode, includeDeliveryBox),
                320,
            );
            return next;
        });
    };

    const handleDeliveryBoxToggle = (checked: boolean) => {
        setIncludeDeliveryBox(checked);
        fetchPrice([...selected], promoCode, checked);
    };

    const handleConfirm = async () => {
        setPaying(true);
        setPayError('');
        try {
            const res = await fetch('/api/kit/confirm', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    name: formName.trim(),
                    phone: formPhone.trim(),
                    address: formAddress.trim(),
                    city: formCity.trim(),
                    state: formState.trim(),
                    pincode: formPincode.trim(),
                    includeDeliveryBox,
                    // Nothing optional is offered in this mode, so nothing optional is sent.
                    selectedOptionalSkuCodes: [],
                }),
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) throw new Error(data?.error || 'Could not confirm your kit');
            onPaymentSuccess();
        } catch (err) {
            setPayError(err instanceof Error ? err.message : 'Could not confirm your kit');
        } finally {
            setPaying(false);
        }
    };

    const handlePay = async () => {
        if (!priceData || paying || loadingPrice || !checkoutDetailsComplete) return;
        setPayError('');
        setPaying(true);

        try {
            const codes = [...selected];
            const promo = promoCode.trim().toUpperCase();
            const displayedPayable = priceData.payablePrice;

            // Always price from the CURRENT selection + typed promo right before paying, so the
            // submitted amount can never be stale (an add-on toggled within the debounce window,
            // or the SKU master/IPD changing between opening the sheet and paying).
            const fresh = await fetchPriceData(codes, promo, includeDeliveryBox);
            setPriceData(fresh);

            // Never silently charge a different amount than what the user saw: if the fresh
            // authoritative price moved, update the display and ask them to confirm once more.
            if (Math.abs(fresh.payablePrice - displayedPayable) > AMOUNT_CHANGE_TOLERANCE_INR) {
                setPayError(
                    `Your kit price was updated to ${fmt(fresh.payablePrice)}. Please tap Continue to payment again.`,
                );
                setPaying(false);
                return;
            }

            const makeBody = (amount: number) =>
                JSON.stringify({
                    amount,
                    currency: 'INR',
                    selectedOptionalSkuCodes: codes,
                    promoCode: promo,
                    email: formEmail.trim(),
                    shippingName: formName.trim(),
                    shippingPhone: formPhone.trim(),
                    shippingAddress: formAddress.trim(),
                    shippingCity: formCity.trim(),
                    shippingState: formState.trim(),
                    shippingPincode: formPincode.trim(),
                    includeDeliveryBox,
                });

            let res = await fetch('/api/payment/create-order', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: makeBody(fresh.totalPrice),
            });
            let orderData = await res.json().catch(() => ({}));

            // Transient mismatch: re-fetch preview and retry once only when preview agrees
            // with the server's pre-discount total — never charge a higher server-only price.
            if (
                !res.ok &&
                orderData &&
                (orderData.code === 'AMOUNT_MISMATCH' || String(orderData.error ?? '').includes('Amount does not match'))
            ) {
                const refreshed = await fetchPriceData(codes, promo, includeDeliveryBox);
                setPriceData(refreshed);
                if (
                    Math.abs(refreshed.totalPrice - Number(orderData.expectedAmount)) <=
                    AMOUNT_CHANGE_TOLERANCE_INR
                ) {
                    res = await fetch('/api/payment/create-order', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: makeBody(refreshed.totalPrice),
                    });
                    orderData = await res.json().catch(() => ({}));
                } else {
                    setPayError(
                        'Your kit price changed while starting payment. Please review the updated amount and try again.',
                    );
                    setPaying(false);
                    return;
                }
            }

            if (!res.ok) throw new Error(orderData.error || 'Could not start payment');

            if (orderData.isMock) {
                const vRes = await fetch('/api/payment/verify', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ orderId: orderData.orderId, paymentId: 'mock_payment_id', isMock: true }),
                });
                if (vRes.ok) { onPaymentSuccess(); onClose(); }
                else throw new Error('Mock verification failed');
                return;
            }

            const Rzp = (window as unknown as { Razorpay: new (o: Record<string, unknown>) => { open: () => void } }).Razorpay;
            const rzp = new Rzp({
                key: orderData.key,
                amount: Math.round(orderData.amount * 100),
                currency: orderData.currency,
                name: 'Uveraa',
                description: 'Personalized 30-day supplement kit',
                order_id: orderData.orderId,
                handler: async (response: { razorpay_payment_id: string; razorpay_signature: string }) => {
                    try {
                        const vRes = await fetch('/api/payment/verify', {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ orderId: orderData.orderId, paymentId: response.razorpay_payment_id, signature: response.razorpay_signature, isMock: false }),
                        });
                        if (vRes.ok) { onPaymentSuccess(); onClose(); }
                        else setPayError('Payment verification failed. Contact support.');
                    } finally {
                        setPaying(false);
                    }
                },
                modal: { ondismiss: () => setPaying(false) },
                prefill: { name: formName.trim() || '', contact: formPhone.trim() || '', email: formEmail.trim() || '' },
                theme: { color: BLACK },
                config: RAZORPAY_METHOD_DISPLAY,
            });
            rzp.open();
        } catch (e) {
            setPayError(e instanceof Error ? e.message : 'Something went wrong. Please try again.');
            setPaying(false);
        }
    };

    const optionalCount = confirmOnly ? 0 : ipdStack.optional.length;
    const selectedCount = selected.size;
    const displayPrice = priceData?.payablePrice ?? null;
    const promoDiscount = priceData?.discountAmount ?? 0;
    const foundersAmount = priceData?.foundersDiscountAmount ?? 0;
    const deliveryBoxAmount = priceData?.deliveryBoxDiscountAmount ?? 0;

    return (
        <>
            <Script src="https://checkout.razorpay.com/v1/checkout.js" strategy="lazyOnload" />

            <div
                className="fixed inset-0 z-[120] flex items-end sm:items-center justify-center bg-[rgba(0,0,0,0.6)] backdrop-blur-[2px] p-0 sm:p-4"
                role="dialog"
                aria-modal="true"
                aria-label={cycleMonth === 2 ? 'Review your Month 2 supplement kit' : 'Review your supplement kit'}
                onClick={onClose}
            >
                <div
                    className="w-full sm:max-w-lg flex flex-col bg-white rounded-t-3xl sm:rounded-2xl shadow-2xl overflow-hidden"
                    style={{ maxHeight: '92dvh' }}
                    onClick={(e) => e.stopPropagation()}
                >
                    {/* ── Header ── */}
                    <div
                        className="flex items-start justify-between gap-3 px-5 pt-5 pb-4 border-b shrink-0"
                        style={{ borderColor: RULE }}
                    >
                        <div>
                            <div className="flex items-center gap-2 mb-0.5">
                                <div
                                    className="w-5 h-5 rounded-full flex items-center justify-center text-white text-[9px] font-bold shrink-0"
                                    style={{ background: BLACK }}
                                >
                                    ✓
                                </div>
                                <span className="text-[10px] font-semibold uppercase tracking-wider text-[#8a8a84]">
                                    {cycleMonth === 2 ? 'Month 2 renewal' : 'Doctor Approved'}
                                </span>
                            </div>
                            <h2 className="font-dash-serif text-xl text-[#111111] leading-tight">
                                {step === 'review'
                                    ? cycleMonth === 2
                                        ? 'Your Month 2 Kit'
                                        : 'Your 30-Day Kit'
                                    : 'Checkout details'}
                            </h2>
                            <p className="text-xs text-[#8a8a84] mt-0.5 leading-snug">
                                {step === 'review'
                                    ? confirmOnly
                                        ? 'Personalized supplement plan · review and confirm'
                                        : cycleMonth === 2
                                          ? 'Same personalized plan · pay to dispatch Month 2'
                                          : 'Personalized supplement plan · review before paying'
                                    : confirmOnly
                                      ? 'Confirm where we should deliver your kit'
                                      : 'Confirm where and how we should reach you'}
                            </p>
                        </div>
                        <button
                            type="button"
                            onClick={onClose}
                            className="shrink-0 w-8 h-8 rounded-full flex items-center justify-center text-[#8a8a84] hover:bg-[#F4F4F4] transition-colors text-sm"
                            aria-label="Close"
                        >
                            ✕
                        </button>
                    </div>

                    {/* ── Scrollable body ── */}
                    <div className="overflow-y-auto flex-1 px-5 py-4 space-y-5">
                      {step === 'review' && (
                        <>
                        {/* Core supplements */}
                        <div>
                            <p className="text-[9px] font-semibold uppercase tracking-[0.12em] text-[#8a8a84] mb-2.5">
                                Core supplements · always included
                            </p>
                            <div className="space-y-2">
                                {ipdStack.mandatory.map((item, idx) => (
                                    <div
                                        key={idx}
                                        className="flex gap-3 items-start rounded-xl p-3.5"
                                        style={{ background: GREY, border: `1px solid ${RULE}` }}
                                    >
                                        <div
                                            className="w-5 h-5 rounded flex items-center justify-center shrink-0 mt-0.5"
                                            style={{ background: BLACK }}
                                        >
                                            <span className="text-white text-[9px] font-bold leading-none">✓</span>
                                        </div>
                                        <div className="flex-1 min-w-0">
                                            <div className="flex items-center gap-2 flex-wrap">
                                                <span className="text-sm font-semibold text-[#111111]">{item.name}</span>
                                                {item.category && (
                                                    <span className="text-[9px] text-[#8a8a84] font-medium uppercase tracking-wide">{item.category}</span>
                                                )}
                                            </div>
                                            {item.subText && (
                                                <div className="text-[10px] text-[#8a8a84] mt-0.5">{item.subText}</div>
                                            )}
                                            <div className="flex flex-wrap gap-3 mt-1.5">
                                                {item.dosagePerDay && (
                                                    <span className="text-[11px] font-semibold text-[#111111]">
                                                        {item.dosagePerDay}
                                                    </span>
                                                )}
                                                {item.durationWeeks != null && item.durationWeeks > 0 && (
                                                    <span className="text-[11px] text-[#8a8a84]">
                                                        {formatStackDuration(item)}
                                                    </span>
                                                )}
                                            </div>
                                            {item.reason && (
                                                <p className="text-[11px] text-[#666] mt-1.5 leading-relaxed">
                                                    {item.reason}
                                                </p>
                                            )}
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </div>

                        {/* Optional add-ons — only ever offered as a paid extra. */}
                        {optionalCount > 0 && !confirmOnly && (
                            <div
                                className="rounded-2xl p-4 border-2"
                                style={{ background: ORANGE_LIGHT, borderColor: ORANGE }}
                            >
                                <div className="flex gap-2.5 items-start mb-1">
                                    <div
                                        className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
                                        style={{ background: `${ORANGE}20` }}
                                    >
                                        <PackagePlus className="w-4 h-4" style={{ color: ORANGE }} strokeWidth={2.25} />
                                    </div>
                                    <div className="min-w-0 flex-1">
                                        <div className="flex items-start justify-between gap-2 flex-wrap">
                                            <div>
                                                <p className="text-sm font-bold text-[#111111] leading-tight">
                                                    Optional add-ons
                                                </p>
                                                <p className="text-[9px] font-semibold uppercase tracking-[0.1em] mt-0.5" style={{ color: ORANGE }}>
                                                    Doctor-recommended · not required
                                                </p>
                                            </div>
                                            {selectedCount > 0 && (
                                                <span
                                                    className="shrink-0 text-[11px] font-bold px-2.5 py-1 rounded-full text-white"
                                                    style={{ background: ORANGE }}
                                                >
                                                    {selectedCount} in order
                                                </span>
                                            )}
                                        </div>
                                        <p className="text-xs text-[#555] mt-2 leading-snug pr-0.5">
                                            <span className="font-semibold text-[#111111]">Your choice: </span>
                                            tap to add or remove. Unselected items are not charged.
                                        </p>
                                    </div>
                                </div>

                                <div className="space-y-2 mt-3">
                                    {ipdStack.optional.map((item, idx) => {
                                        const isOn = selected.has(item.skuCode);
                                        return (
                                            <button
                                                key={idx}
                                                type="button"
                                                onClick={() => toggleOptional(item.skuCode)}
                                                className="w-full text-left flex gap-3 items-start rounded-xl p-3.5 transition-all"
                                                style={{
                                                    background: isOn ? '#FFFFFF' : 'rgba(255,255,255,0.55)',
                                                    border: isOn
                                                        ? `2px solid ${ORANGE}`
                                                        : `2px dashed #DDD`,
                                                }}
                                            >
                                                {/* Checkbox */}
                                                <div
                                                    className="w-5 h-5 rounded border-2 flex items-center justify-center shrink-0 mt-0.5 transition-all"
                                                    style={{
                                                        borderColor: isOn ? ORANGE : '#CCC',
                                                        background: isOn ? ORANGE : 'white',
                                                    }}
                                                >
                                                    {isOn && (
                                                        <span className="text-white text-[9px] font-bold leading-none">✓</span>
                                                    )}
                                                </div>
                                                <div className="flex-1 min-w-0">
                                                    <div className="flex items-center gap-2 flex-wrap min-w-0">
                                                        <span className="text-sm font-semibold text-[#111111]">{item.name}</span>
                                                        {item.category && (
                                                            <span className="text-[9px] text-[#8a8a84] font-medium uppercase tracking-wide">
                                                                {item.category}
                                                            </span>
                                                        )}
                                                    </div>
                                                    {item.subText && (
                                                        <div className="text-[10px] text-[#8a8a84] mt-0.5">{item.subText}</div>
                                                    )}
                                                    <div className="flex flex-wrap gap-3 mt-1.5">
                                                        {item.dosagePerDay && (
                                                            <span className="text-[11px] font-semibold" style={{ color: isOn ? ORANGE : '#8a8a84' }}>
                                                                {item.dosagePerDay}
                                                            </span>
                                                        )}
                                                        {item.durationWeeks != null && item.durationWeeks > 0 && (
                                                            <span className="text-[11px] text-[#8a8a84]">
                                                                {formatStackDuration(item)}
                                                            </span>
                                                        )}
                                                    </div>
                                                    {item.reason && (
                                                        <p className="text-[11px] text-[#666] mt-1.5 leading-relaxed">
                                                            {item.reason}
                                                        </p>
                                                    )}
                                                </div>
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>
                        )}

                        {/* Promo code — not offered when confirming: nothing is being charged */}
                        {!confirmOnly && (
                        <div className="rounded-xl border p-3.5" style={{ borderColor: RULE }}>
                            <p className="text-[10px] font-semibold uppercase tracking-wider text-[#8a8a84] mb-2">
                                Promo code
                            </p>
                            <div className="flex gap-2">
                                <div className="relative flex-1">
                                    <input
                                        value={promoCode}
                                        onChange={(e) => setPromoCode(e.target.value.toUpperCase())}
                                        placeholder="Enter promo code"
                                        className="w-full rounded-lg border px-3 py-2 text-sm outline-none transition-colors pr-8"
                                        style={{ borderColor: RULE }}
                                        onFocus={(e) => { e.target.style.borderColor = BLACK; }}
                                        onBlur={(e) => { e.target.style.borderColor = RULE; }}
                                    />
                                    {priceData?.appliedPromoCode ? (
                                        <button
                                            type="button"
                                            aria-label="Remove promo code"
                                            onClick={() => {
                                                setPromoCode('');
                                                fetchPrice([...selected], '', includeDeliveryBox);
                                            }}
                                            className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-[#8a8a84] hover:text-[#1a1a1a] hover:bg-[#f0f0ec] transition-colors"
                                        >
                                            <X size={14} />
                                        </button>
                                    ) : null}
                                </div>
                                <button
                                    type="button"
                                    onClick={() => fetchPrice([...selected], promoCode, includeDeliveryBox)}
                                    disabled={loadingPrice}
                                    className="rounded-lg px-3 py-2 text-xs font-semibold text-white disabled:opacity-50 hover:opacity-90 transition"
                                    style={{ background: BLACK }}
                                >
                                    Apply
                                </button>
                            </div>
                            {priceData?.discountAmount ? (
                                <div className="flex items-center justify-between gap-2 mt-2">
                                    <p className="text-xs font-medium" style={{ color: '#1B5E3F' }}>
                                        ✓ {priceData.appliedPromoCode}: saved {fmt(priceData.discountAmount)}
                                    </p>
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setPromoCode('');
                                            fetchPrice([...selected], '', includeDeliveryBox);
                                        }}
                                        className="text-[11px] font-semibold text-[#8a8a84] hover:text-[#1a1a1a] underline underline-offset-2"
                                    >
                                        Remove
                                    </button>
                                </div>
                            ) : null}
                            {(priceData?.foundersDiscountAmount ?? 0) > 0 && (
                                <p className="text-xs mt-1.5 font-medium" style={{ color: ORANGE }}>
                                    ★ Founders Benefit applied: −{fmt(priceData!.foundersDiscountAmount)}
                                </p>
                            )}
                            {availablePromos.length > 0 && (
                                <div className="mt-3">
                                    <p className="text-[10px] font-semibold uppercase tracking-wider text-[#8a8a84] mb-1.5">
                                        Available codes
                                    </p>
                                    <div className="flex flex-wrap gap-1.5">
                                        {availablePromos.map((p) => {
                                            const isApplied = priceData?.appliedPromoCode === p.code;
                                            const label = p.type === 'PERCENT' ? `${p.value}% off` : `${fmt(p.value)} off`;
                                            return (
                                                <button
                                                    key={p.code}
                                                    type="button"
                                                    onClick={() => {
                                                        setPromoCode(p.code);
                                                        fetchPrice([...selected], p.code, includeDeliveryBox);
                                                    }}
                                                    className="flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-all"
                                                    style={{
                                                        borderColor: isApplied ? '#1B5E3F' : RULE,
                                                        background: isApplied ? '#F0FAF5' : '#FAFAFA',
                                                        color: isApplied ? '#1B5E3F' : BLACK,
                                                    }}
                                                >
                                                    {isApplied && <span className="text-[9px]">✓</span>}
                                                    <span>{p.code}</span>
                                                    <span className="text-[#8a8a84] font-normal">· {label}</span>
                                                </button>
                                            );
                                        })}
                                    </div>
                                </div>
                            )}
                        </div>
                        )}

                        <div className="h-2" />
                        </>
                      )}

                      {step === 'checkout-details' && (
                        <div className="space-y-4">
                            <p className="text-xs text-[#8a8a84] leading-relaxed">
                                We need these to process your payment and ship your kit. All fields are editable.
                            </p>

                            <div>
                                <label className="block text-xs font-semibold text-[#111111] mb-1.5">Email ID</label>
                                <input
                                    type="email"
                                    value={formEmail}
                                    onChange={(e) => setFormEmail(e.target.value)}
                                    placeholder="you@example.com"
                                    className="w-full rounded-lg border px-3 py-2.5 text-sm outline-none transition-colors"
                                    style={{ borderColor: RULE }}
                                    onFocus={(e) => { e.target.style.borderColor = BLACK; }}
                                    onBlur={(e) => { e.target.style.borderColor = RULE; }}
                                />
                            </div>

                            <div>
                                <label className="block text-xs font-semibold text-[#111111] mb-1.5">Phone number</label>
                                <input
                                    value={formPhone}
                                    onChange={(e) => setFormPhone(e.target.value)}
                                    placeholder="10-digit mobile number"
                                    className="w-full rounded-lg border px-3 py-2.5 text-sm outline-none transition-colors"
                                    style={{ borderColor: RULE }}
                                    onFocus={(e) => { e.target.style.borderColor = BLACK; }}
                                    onBlur={(e) => { e.target.style.borderColor = RULE; }}
                                />
                            </div>

                            <div>
                                <label className="block text-xs font-semibold text-[#111111] mb-1.5">Name</label>
                                <input
                                    value={formName}
                                    onChange={(e) => setFormName(e.target.value)}
                                    placeholder="Full name"
                                    className="w-full rounded-lg border px-3 py-2.5 text-sm outline-none transition-colors"
                                    style={{ borderColor: RULE }}
                                    onFocus={(e) => { e.target.style.borderColor = BLACK; }}
                                    onBlur={(e) => { e.target.style.borderColor = RULE; }}
                                />
                            </div>

                            <div>
                                <label className="block text-xs font-semibold text-[#111111] mb-1.5">Delivery address</label>
                                <textarea
                                    value={formAddress}
                                    onChange={(e) => setFormAddress(e.target.value)}
                                    placeholder="Flat/house no., street, area, landmark"
                                    rows={2}
                                    className="w-full rounded-lg border px-3 py-2.5 text-sm outline-none transition-colors resize-none"
                                    style={{ borderColor: RULE }}
                                    onFocus={(e) => { e.target.style.borderColor = BLACK; }}
                                    onBlur={(e) => { e.target.style.borderColor = RULE; }}
                                />
                                {addressPrefill?.mainAddress && (
                                    <p className="text-[10px] text-[#8a8a84] mt-1">
                                        Auto-filled from your blood test booking — edit if this isn&apos;t where the kit should go.
                                    </p>
                                )}
                            </div>

                            <div className="grid grid-cols-2 gap-3">
                                <div>
                                    <label className="block text-xs font-semibold text-[#111111] mb-1.5">Pincode</label>
                                    <input
                                        value={formPincode}
                                        onChange={(e) => setFormPincode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                                        inputMode="numeric"
                                        placeholder="e.g. 400001"
                                        className="w-full rounded-lg border px-3 py-2.5 text-sm outline-none transition-colors"
                                        style={{ borderColor: RULE }}
                                        onFocus={(e) => { e.target.style.borderColor = BLACK; }}
                                        onBlur={(e) => { e.target.style.borderColor = RULE; }}
                                    />
                                    {pincodeLookupStatus === 'loading' && (
                                        <p className="text-[10px] text-[#8a8a84] mt-1">Looking up city/state…</p>
                                    )}
                                    {pincodeLookupStatus === 'error' && (
                                        <p className="text-[10px] text-amber-600 mt-1">Not found — enter city/state manually.</p>
                                    )}
                                </div>
                                <div>
                                    <label className="block text-xs font-semibold text-[#111111] mb-1.5">City</label>
                                    <input
                                        value={formCity}
                                        onChange={(e) => setFormCity(e.target.value)}
                                        placeholder="City"
                                        className="w-full rounded-lg border px-3 py-2.5 text-sm outline-none transition-colors"
                                        style={{ borderColor: RULE }}
                                        onFocus={(e) => { e.target.style.borderColor = BLACK; }}
                                        onBlur={(e) => { e.target.style.borderColor = RULE; }}
                                    />
                                </div>
                                <div className="col-span-2">
                                    <label className="block text-xs font-semibold text-[#111111] mb-1.5">State</label>
                                    <input
                                        value={formState}
                                        onChange={(e) => setFormState(e.target.value)}
                                        placeholder="State"
                                        className="w-full rounded-lg border px-3 py-2.5 text-sm outline-none transition-colors"
                                        style={{ borderColor: RULE }}
                                        onFocus={(e) => { e.target.style.borderColor = BLACK; }}
                                        onBlur={(e) => { e.target.style.borderColor = RULE; }}
                                    />
                                </div>
                            </div>

                            {/* A Month 2 renewal is never offered the box choice: they already have one, and the
                                price is the renewal price. includeDeliveryBox stays true there. */}
                            {cycleMonth !== 2 && (
                            <label className="flex items-start gap-2.5 cursor-pointer select-none">
                                <input
                                    type="checkbox"
                                    checked={includeDeliveryBox}
                                    onChange={(e) => handleDeliveryBoxToggle(e.target.checked)}
                                    className="mt-0.5 w-4 h-4 shrink-0 accent-black cursor-pointer"
                                />
                                <span className="text-xs text-[#555] leading-snug">
                                    Include a delivery box with my kit
                                    <span className="block text-[10px] text-[#8a8a84] mt-0.5">
                                        Uncheck if you already have a Uveraa box — saves ₹200.
                                    </span>
                                </span>
                            </label>
                            )}

                            <label className="flex items-start gap-2.5 cursor-pointer select-none">
                                <input
                                    type="checkbox"
                                    checked={agreedToTerms}
                                    onChange={(e) => setAgreedToTerms(e.target.checked)}
                                    className="mt-0.5 w-4 h-4 shrink-0 accent-black cursor-pointer"
                                />
                                <span className="text-xs text-[#555] leading-snug">
                                    {confirmOnly
                                        ? 'I confirm these are the supplements I want, sent to this address.'
                                        : 'I agree to the payment terms and conditions.'}
                                </span>
                            </label>
                        </div>
                      )}
                    </div>

                    {/* ── Sticky footer ── */}
                    <div className="border-t px-5 py-4 bg-white shrink-0" style={{ borderColor: RULE }}>
                        {payError && (
                            <p className="text-xs text-red-600 mb-2 text-center">{payError}</p>
                        )}
                        {step === 'review' ? (
                        <div className="space-y-3">
                            {/* Expandable price breakdown — collapsed by default */}
                            {priceBreakdownOpen && priceData && !confirmOnly && (
                                <div
                                    className="rounded-xl border px-3.5 py-3 space-y-2"
                                    style={{ borderColor: RULE, background: GREY }}
                                    id="price-breakdown"
                                >
                                    <div className="flex items-center justify-between gap-3 text-xs">
                                        <span className="text-[#555]">Total MRP</span>
                                        <span className="font-semibold text-[#111111] tabular-nums">
                                            {fmt(priceData.totalPrice)}
                                        </span>
                                    </div>
                                    {promoDiscount > 0 && (
                                        <div className="flex items-center justify-between gap-3 text-xs">
                                            <span className="text-[#555]">
                                                Promo
                                                {priceData.appliedPromoCode
                                                    ? ` · ${priceData.appliedPromoCode}`
                                                    : ''}
                                            </span>
                                            <span
                                                className="font-semibold tabular-nums"
                                                style={{ color: '#1B5E3F' }}
                                            >
                                                −{fmt(promoDiscount)}
                                            </span>
                                        </div>
                                    )}
                                    {foundersAmount > 0 && (
                                        <div className="flex items-center justify-between gap-3 text-xs">
                                            <span className="text-[#555]">Founders Benefit</span>
                                            <span
                                                className="font-semibold tabular-nums"
                                                style={{ color: ORANGE }}
                                            >
                                                −{fmt(foundersAmount)}
                                            </span>
                                        </div>
                                    )}
                                    {deliveryBoxAmount > 0 && (
                                        <div className="flex items-center justify-between gap-3 text-xs">
                                            <span className="text-[#555]">No delivery box</span>
                                            <span
                                                className="font-semibold tabular-nums"
                                                style={{ color: '#1B5E3F' }}
                                            >
                                                −{fmt(deliveryBoxAmount)}
                                            </span>
                                        </div>
                                    )}
                                    <div
                                        className="flex items-center justify-between gap-3 text-xs pt-2 border-t"
                                        style={{ borderColor: RULE }}
                                    >
                                        <span className="font-semibold text-[#111111]">Payable</span>
                                        <span className="font-bold text-[#111111] tabular-nums">
                                            {fmt(priceData.payablePrice)}
                                        </span>
                                    </div>
                                </div>
                            )}

                            <div className="flex items-center gap-4">
                                {confirmOnly ? (
                                    <p className="flex-1 min-w-0 text-[11px] leading-snug text-[#555]">
                                        Covered by your ₹2,000 package. Nothing more to pay for this kit.
                                    </p>
                                ) : (
                                /* Price display — tap to expand breakdown */
                                <button
                                    type="button"
                                    className="flex-1 min-w-0 text-left rounded-lg -mx-1 px-1 py-0.5 transition-colors hover:bg-[#FAFAFA] disabled:hover:bg-transparent"
                                    onClick={() => setPriceBreakdownOpen((open) => !open)}
                                    disabled={!priceData || loadingPrice}
                                    aria-expanded={priceBreakdownOpen}
                                    aria-controls="price-breakdown"
                                >
                                    <div className="flex items-center gap-1 text-[10px] text-[#8a8a84] leading-tight mb-0.5">
                                        <span>
                                            {selectedCount > 0
                                                ? `Core + ${selectedCount} add-on${selectedCount > 1 ? 's' : ''}`
                                                : 'Core kit only'}
                                        </span>
                                        <ChevronDown
                                            className="w-3 h-3 shrink-0 transition-transform duration-200"
                                            style={{
                                                transform: priceBreakdownOpen ? 'rotate(180deg)' : undefined,
                                                opacity: priceData && !loadingPrice ? 1 : 0.35,
                                            }}
                                            aria-hidden
                                        />
                                    </div>
                                    <div
                                        className="font-dash-serif text-2xl leading-none transition-opacity"
                                        style={{ color: BLACK, opacity: loadingPrice ? 0.35 : 1 }}
                                    >
                                        {displayPrice != null ? fmt(displayPrice) : '—'}
                                    </div>
                                    {!priceBreakdownOpen &&
                                        priceData &&
                                        priceData.totalSeparatePrice > (priceData.totalPrice ?? 0) && (
                                            <div className="text-[10px] text-[#8a8a84] mt-0.5">
                                                vs {fmt(priceData.totalSeparatePrice)} retail ·{' '}
                                                {priceData.savingsPercent}% off
                                            </div>
                                        )}
                                </button>
                                )}

                                {/* Continue to checkout details */}
                                <button
                                    type="button"
                                    disabled={!confirmOnly && (loadingPrice || displayPrice == null)}
                                    onClick={() => setStep('checkout-details')}
                                    className="shrink-0 rounded-xl py-3.5 px-6 text-sm font-semibold text-white transition hover:opacity-90 disabled:opacity-40 disabled:cursor-not-allowed"
                                    style={{ background: BLACK }}
                                >
                                    {confirmOnly
                                        ? 'Confirm my supplements'
                                        : loadingPrice
                                          ? 'Loading…'
                                          : displayPrice != null
                                            ? `Pay ${fmt(displayPrice)}`
                                            : 'Pay'}
                                </button>
                            </div>
                        </div>
                        ) : (
                        <div className="flex items-center gap-3">
                            <button
                                type="button"
                                disabled={paying}
                                onClick={() => setStep('review')}
                                className="shrink-0 rounded-xl py-3.5 px-4 text-sm font-semibold text-[#111111] border transition hover:bg-[#F4F4F4] disabled:opacity-40 disabled:cursor-not-allowed"
                                style={{ borderColor: RULE }}
                            >
                                Back
                            </button>
                            <button
                                type="button"
                                disabled={paying || !checkoutDetailsComplete}
                                onClick={confirmOnly ? handleConfirm : handlePay}
                                className="flex-1 rounded-xl py-3.5 px-6 text-sm font-semibold text-white transition hover:opacity-90 disabled:opacity-40 disabled:cursor-not-allowed"
                                style={{ background: BLACK }}
                            >
                                {paying
                                    ? confirmOnly
                                        ? 'Confirming…'
                                        : 'Processing…'
                                    : confirmOnly
                                      ? 'Confirm and send my kit'
                                      : displayPrice != null
                                        ? `Continue to payment · ${fmt(displayPrice)}`
                                        : 'Continue to payment'}
                            </button>
                        </div>
                        )}
                    </div>
                </div>
            </div>
        </>
    );
}
