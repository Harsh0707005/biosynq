'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import Script from 'next/script';
import { PackagePlus } from 'lucide-react';
import { formatStackDuration } from '@/lib/stack-generation/stackDuration';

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
}

interface Props {
    ipdStack: {
        mandatory: StackItem[];
        optional: StackItem[];
    };
    userName: string;
    phoneNumber: string;
    foundersDiscount?: boolean;
    onClose: () => void;
    onPaymentSuccess: () => void;
}

const FOREST = '#1e4a30';
const RULE = '#e4e0d8';
const PAPER = '#faf8f4';
const GREEN_LIGHT = '#edf7f2';
const GREEN_BORDER = '#c5e0d4';
const OPTIONAL_CALLOUT_BG = 'rgba(30, 74, 48, 0.07)';
const OPTIONAL_DASH = '#7a9d8a';

function fmt(n: number) {
    return new Intl.NumberFormat('en-IN', {
        style: 'currency',
        currency: 'INR',
        maximumFractionDigits: 0,
    }).format(n);
}

export default function PlanReviewModal({
    ipdStack,
    userName,
    phoneNumber,
    foundersDiscount,
    onClose,
    onPaymentSuccess,
}: Props) {
    const [selected, setSelected] = useState<Set<string>>(
        () => new Set(ipdStack.optional.map((item) => item.skuCode))
    );
    const [priceData, setPriceData] = useState<PriceData | null>(null);
    const [loadingPrice, setLoadingPrice] = useState(true);
    const [paying, setPaying] = useState(false);
    const [payError, setPayError] = useState('');
    const [promoCode, setPromoCode] = useState('');
    const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    const fetchPrice = useCallback(async (codes: string[], promoCodeArg: string) => {
        setLoadingPrice(true);
        setPayError('');
        try {
            const res = await fetch('/api/payment/preview-price', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ selectedOptionalSkuCodes: codes, promoCode: promoCodeArg }),
            });
            if (res.ok) {
                const data = await res.json();
                setPriceData(data);
            } else {
                const data = await res.json().catch(() => ({}));
                setPayError(data?.error || 'Could not apply promo code.');
            }
        } catch {
            /* ignore — show stale price */
        } finally {
            setLoadingPrice(false);
        }
    }, []);

    // Load initial price on mount (all optional add-ons selected by default)
    useEffect(() => {
        fetchPrice([...selected], '');
    }, [fetchPrice]);

    // Keep selection in sync if optional add-ons list changes
    useEffect(() => {
        const next = new Set(ipdStack.optional.map((item) => item.skuCode));
        setSelected((prev) => {
            if (prev.size === next.size && [...prev].every((code) => next.has(code))) {
                return prev;
            }
            fetchPrice([...next], promoCode);
            return next;
        });
    }, [ipdStack.optional, fetchPrice, promoCode]);

    const toggleOptional = (skuCode: string) => {
        setSelected((prev) => {
            const next = new Set(prev);
            if (next.has(skuCode)) next.delete(skuCode);
            else next.add(skuCode);
            // Debounce price refresh
            if (debounceRef.current) clearTimeout(debounceRef.current);
            debounceRef.current = setTimeout(() => fetchPrice([...next], promoCode), 320);
            return next;
        });
    };

    const handlePay = async () => {
        if (!priceData || paying || loadingPrice) return;
        setPayError('');
        setPaying(true);

        try {
            const res = await fetch('/api/payment/create-order', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    amount: priceData.totalPrice,
                    currency: 'INR',
                    selectedOptionalSkuCodes: [...selected],
                    promoCode,
                }),
            });
            const orderData = await res.json();
            if (!res.ok) throw new Error(orderData.error || 'Could not start payment');

            if (orderData.isMock) {
                const vRes = await fetch('/api/payment/verify', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        orderId: orderData.orderId,
                        paymentId: 'mock_payment_id',
                        isMock: true,
                    }),
                });
                if (vRes.ok) {
                    onPaymentSuccess();
                    onClose();
                } else {
                    throw new Error('Mock verification failed');
                }
                return;
            }

            const Rzp = (
                window as unknown as {
                    Razorpay: new (o: Record<string, unknown>) => { open: () => void };
                }
            ).Razorpay;

            const rzp = new Rzp({
                key: orderData.key,
                amount: Math.round(orderData.amount * 100),
                currency: orderData.currency,
                name: 'Uveraa',
                description: 'Personalized 30-day supplement kit',
                order_id: orderData.orderId,
                handler: async (response: {
                    razorpay_payment_id: string;
                    razorpay_signature: string;
                }) => {
                    try {
                        const vRes = await fetch('/api/payment/verify', {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({
                                orderId: orderData.orderId,
                                paymentId: response.razorpay_payment_id,
                                signature: response.razorpay_signature,
                                isMock: false,
                            }),
                        });
                        if (vRes.ok) {
                            onPaymentSuccess();
                            onClose();
                        } else {
                            setPayError('Payment verification failed. Contact support.');
                        }
                    } finally {
                        setPaying(false);
                    }
                },
                modal: { ondismiss: () => setPaying(false) },
                prefill: { name: userName || '', contact: phoneNumber || '' },
                theme: { color: FOREST },
            });
            rzp.open();
        } catch (e) {
            setPayError(e instanceof Error ? e.message : 'Something went wrong. Please try again.');
            setPaying(false);
        }
    };

    const optionalCount = ipdStack.optional.length;
    const selectedCount = selected.size;
    const displayPrice = priceData?.payablePrice ?? null;

    return (
        <>
            <Script src="https://checkout.razorpay.com/v1/checkout.js" strategy="lazyOnload" />

            {/* Backdrop */}
            <div
                className="fixed inset-0 z-[120] flex items-end sm:items-center justify-center bg-[rgba(26,26,24,0.55)] backdrop-blur-[3px] p-0 sm:p-4"
                role="dialog"
                aria-modal="true"
                aria-label="Review your supplement kit"
                onClick={onClose}
            >
                {/* Sheet / Card */}
                <div
                    className="w-full sm:max-w-lg flex flex-col bg-white rounded-t-2xl sm:rounded-2xl shadow-2xl overflow-hidden"
                    style={{ maxHeight: '92dvh' }}
                    onClick={(e) => e.stopPropagation()}
                >
                    {/* ── Header ── */}
                    <div
                        className="flex items-start justify-between gap-3 px-5 pt-5 pb-4 border-b shrink-0"
                        style={{ borderColor: RULE }}
                    >
                        <div>
                            <h2 className="font-dash-serif text-xl text-forest leading-tight">
                                Your 30-Day Kit
                            </h2>
                            <p className="text-xs text-[#8a8a84] mt-0.5 leading-snug">
                                Personalized supplement plan approved by your doctor
                            </p>
                        </div>
                        <button
                            type="button"
                            onClick={onClose}
                            className="shrink-0 w-8 h-8 rounded-full flex items-center justify-center text-[#8a8a84] hover:bg-slate-100 transition-colors text-sm"
                            aria-label="Close"
                        >
                            ✕
                        </button>
                    </div>

                    {/* ── Scrollable body ── */}
                    <div className="overflow-y-auto flex-1 px-5 py-4 space-y-5">

                        {/* Mandatory section */}
                        <div>
                            <p className="font-dash-mono text-[9px] uppercase tracking-[0.12em] text-[#8a8a84] mb-2.5">
                                Core supplements · always included
                            </p>
                            <div className="space-y-2">
                                {ipdStack.mandatory.map((item, idx) => (
                                    <div
                                        key={idx}
                                        className="flex gap-3 items-start rounded-xl p-3.5"
                                        style={{ background: GREEN_LIGHT, border: `1px solid ${GREEN_BORDER}` }}
                                    >
                                        {/* Locked checkmark */}
                                        <div
                                            className="w-5 h-5 rounded flex items-center justify-center shrink-0 mt-0.5"
                                            style={{ background: FOREST }}
                                        >
                                            <span className="text-white text-[9px] font-bold leading-none">✓</span>
                                        </div>
                                        <div className="flex-1 min-w-0">
                                            <div className="flex items-center gap-2 flex-wrap">
                                                <span className="text-sm font-semibold text-ink">{item.name}</span>
                                                {item.category && (
                                                    <span className="text-[9px] text-[#8a8a84]">{item.category}</span>
                                                )}
                                            </div>
                                            {item.subText && (
                                                <div className="text-[10px] text-[#8a8a84] mt-0.5">{item.subText}</div>
                                            )}
                                            <div className="flex flex-wrap gap-3 mt-1.5">
                                                {item.dosagePerDay && (
                                                    <span className="text-[11px] font-semibold" style={{ color: FOREST }}>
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
                                                <p className="text-[11px] text-ink-mid mt-1.5 leading-relaxed">
                                                    {item.reason}
                                                </p>
                                            )}
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </div>

                        {/* Optional section — high-visibility: users must see these are optional, tap to add */}
                        {optionalCount > 0 && (
                            <div
                                className="rounded-2xl p-4 sm:p-4 border-2"
                                style={{
                                    background: OPTIONAL_CALLOUT_BG,
                                    borderColor: FOREST,
                                }}
                            >
                                <div className="flex gap-2.5 items-start mb-1">
                                    <div
                                        className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
                                        style={{ background: 'rgba(30, 74, 48, 0.18)' }}
                                    >
                                        <PackagePlus className="w-4 h-4" style={{ color: FOREST }} strokeWidth={2.25} />
                                    </div>
                                    <div className="min-w-0 flex-1">
                                        <div className="flex items-start justify-between gap-2 flex-wrap">
                                            <div>
                                                <p className="text-sm sm:text-base font-bold text-forest leading-tight">
                                                    Optional add-ons
                                                </p>
                                                <p className="text-[9px] font-dash-mono uppercase tracking-[0.1em] text-forest/70 mt-0.5">
                                                    Doctor-recommended · not required
                                                </p>
                                            </div>
                                            {selectedCount > 0 && (
                                                <span
                                                    className="shrink-0 text-[11px] font-bold px-2.5 py-1 rounded-full"
                                                    style={{
                                                        background: FOREST,
                                                        color: 'white',
                                                    }}
                                                >
                                                    {selectedCount} in order
                                                </span>
                                            )}
                                        </div>
                                        <p className="text-xs text-ink/90 mt-2.5 leading-snug pr-0.5">
                                            <span className="font-semibold text-forest">Your choice: </span>
                                            tap any row below to add it to this kit. Uncheck to remove. You can pay
                                            for the core kit only — unselected add-ons are not charged.
                                        </p>
                                    </div>
                                </div>

                                <div className="space-y-2.5 mt-4">
                                    {ipdStack.optional.map((item, idx) => {
                                        const isOn = selected.has(item.skuCode);
                                        return (
                                            <button
                                                key={idx}
                                                type="button"
                                                onClick={() => toggleOptional(item.skuCode)}
                                                className="w-full text-left flex gap-3 items-start rounded-xl p-3.5 transition-colors"
                                                style={{
                                                    background: isOn ? GREEN_LIGHT : PAPER,
                                                    border: isOn
                                                        ? `2px solid ${GREEN_BORDER}`
                                                        : `2px dashed ${OPTIONAL_DASH}`,
                                                    boxShadow: isOn
                                                        ? '0 1px 0 rgba(30, 74, 48, 0.12)'
                                                        : 'inset 0 1px 0 rgba(255,255,255,0.65)',
                                                }}
                                            >
                                                {/* Interactive checkbox */}
                                                <div
                                                    className="w-5 h-5 rounded border-2 flex items-center justify-center shrink-0 mt-0.5 transition-colors"
                                                    style={{
                                                        borderColor: isOn ? FOREST : '#6b7f72',
                                                        background: isOn ? FOREST : 'white',
                                                    }}
                                                >
                                                    {isOn && (
                                                        <span className="text-white text-[9px] font-bold leading-none">
                                                            ✓
                                                        </span>
                                                    )}
                                                </div>
                                                <div className="flex-1 min-w-0">
                                                    <div className="flex items-start justify-between gap-2">
                                                        <div className="flex items-center gap-2 flex-wrap min-w-0">
                                                            <span className="text-sm font-semibold text-ink">{item.name}</span>
                                                            {item.category && (
                                                                <span className="text-[9px] text-[#8a8a84]">
                                                                    {item.category}
                                                                </span>
                                                            )}
                                                        </div>
                                                        {item.competitionMRP30d != null && (
                                                            <span className="text-[10px] text-[#8a8a84] shrink-0 mt-0.5 whitespace-nowrap">
                                                                retail ₹{item.competitionMRP30d.toLocaleString('en-IN')}/mo
                                                            </span>
                                                        )}
                                                    </div>
                                                    {item.subText && (
                                                        <div className="text-[10px] text-[#8a8a84] mt-0.5">{item.subText}</div>
                                                    )}
                                                    <div className="flex flex-wrap gap-3 mt-1.5">
                                                        {item.dosagePerDay && (
                                                            <span
                                                                className="text-[11px] font-semibold"
                                                                style={{ color: FOREST }}
                                                            >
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
                                                        <p className="text-[11px] text-ink-mid mt-1.5 leading-relaxed">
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

                        {/* Bottom spacer so footer doesn't cover last item */}
                        <div className="rounded-xl border border-slate-200 bg-white p-3.5">
                            <p className="text-xs font-medium text-slate-700 mb-2">Promo code</p>
                            <div className="flex gap-2">
                                <input
                                    value={promoCode}
                                    onChange={(e) => setPromoCode(e.target.value.toUpperCase())}
                                    placeholder="Enter promo code"
                                    className="flex-1 rounded-lg border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-300"
                                />
                                <button
                                    type="button"
                                    onClick={() => fetchPrice([...selected], promoCode)}
                                    disabled={loadingPrice}
                                    className="rounded-lg bg-slate-800 px-3 py-2 text-xs font-semibold text-white disabled:opacity-50"
                                >
                                    Apply
                                </button>
                            </div>
                            {priceData?.discountAmount ? (
                                <p className="text-xs text-emerald-700 mt-2">
                                    Applied {priceData.appliedPromoCode}: saved {fmt(priceData.discountAmount)}
                                </p>
                            ) : null}
                            {(priceData?.foundersDiscountAmount ?? 0) > 0 && (
                                <p className="text-xs text-amber-700 mt-1.5 font-medium">
                                    Founders Benefit applied: −{fmt(priceData!.foundersDiscountAmount)}
                                </p>
                            )}
                        </div>

                        <div className="h-2" />
                    </div>

                    {/* ── Sticky footer ── */}
                    <div
                        className="border-t px-5 py-4 bg-white shrink-0"
                        style={{ borderColor: RULE }}
                    >
                        {payError && (
                            <p className="text-xs text-red-600 mb-2 text-center">{payError}</p>
                        )}
                        <div className="flex items-center gap-3">
                            {/* Price display */}
                            <div className="flex-1 min-w-0">
                                <div className="text-[10px] text-[#8a8a84] leading-tight">
                                    {selectedCount > 0
                                        ? `Core + ${selectedCount} add-on${selectedCount > 1 ? 's' : ''}`
                                        : 'Core kit only'}
                                </div>
                                <div
                                    className="font-dash-serif text-2xl leading-none transition-opacity"
                                    style={{ color: FOREST, opacity: loadingPrice ? 0.4 : 1 }}
                                >
                                    {displayPrice != null ? fmt(displayPrice) : '—'}
                                </div>
                                {priceData && priceData.totalSeparatePrice > (priceData.totalPrice ?? 0) && (
                                    <div className="text-[10px] text-[#8a8a84] mt-0.5">
                                        vs{' '}
                                        {new Intl.NumberFormat('en-IN', {
                                            style: 'currency',
                                            currency: 'INR',
                                            maximumFractionDigits: 0,
                                        }).format(priceData.totalSeparatePrice)}{' '}
                                        retail
                                    </div>
                                )}
                                {priceData?.discountAmount ? (
                                    <div className="text-[10px] text-emerald-700 mt-0.5">
                                        Promo saved {fmt(priceData.discountAmount)}
                                    </div>
                                ) : null}
                                {(priceData?.foundersDiscountAmount ?? 0) > 0 && (
                                    <div className="text-[10px] text-amber-700 mt-0.5 font-medium">
                                        Founders Benefit −{fmt(priceData!.foundersDiscountAmount)}
                                    </div>
                                )}
                            </div>

                            {/* Pay button */}
                            <button
                                type="button"
                                disabled={paying || loadingPrice || displayPrice == null}
                                onClick={handlePay}
                                className="shrink-0 rounded-xl py-3 px-5 text-sm font-semibold text-white transition disabled:opacity-50 disabled:cursor-not-allowed"
                                style={{ background: FOREST }}
                            >
                                {paying
                                    ? 'Processing…'
                                    : loadingPrice
                                      ? 'Loading…'
                                      : displayPrice != null
                                        ? `Pay ${fmt(displayPrice)}`
                                        : 'Pay'}
                            </button>
                        </div>
                    </div>
                </div>
            </div>
        </>
    );
}
