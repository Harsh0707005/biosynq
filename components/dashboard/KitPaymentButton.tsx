'use client';

import { useState } from 'react';
import Script from 'next/script';
import { RAZORPAY_METHOD_DISPLAY } from '@/lib/payment/checkoutDisplay';
import { readFbCookies } from '@/lib/analytics/fbCookies';

type Props = {
    amountInr: number;
    userName: string;
    phoneNumber: string;
    tierLabel?: string | null;
    onSuccess: () => void;
    className?: string;
};

export default function KitPaymentButton({
    amountInr,
    userName,
    phoneNumber,
    tierLabel,
    onSuccess,
    className = '',
}: Props) {
    const [loading, setLoading] = useState(false);
    const [showPromoStep, setShowPromoStep] = useState(false);
    const [promoCode, setPromoCode] = useState('');

    const verifyPayment = async (
        orderId: string,
        paymentId: string,
        isMock: boolean,
        signature?: string,
    ) => {
        try {
            const response = await fetch('/api/payment/verify', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ orderId, paymentId, signature, isMock }),
            });
            if (response.ok) {
                onSuccess();
            } else {
                const err = await response.json().catch(() => ({}));
                alert(err.error || 'Payment verification failed');
            }
        } catch {
            alert('Payment verification failed');
        } finally {
            setLoading(false);
        }
    };

    const startPayment = async () => {
        if (!amountInr || amountInr <= 0) return;
        setLoading(true);
        try {
            const response = await fetch('/api/payment/create-order', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                // The Meta click id has to travel with the order: it is stored on the row and
                // is what decides, later, whether the sale is reported as ad-driven. This route
                // was not sending it, so every order placed here looked like direct traffic.
                body: JSON.stringify({ amount: amountInr, currency: 'INR', promoCode, ...readFbCookies() }),
            });
            const orderData = await response.json();
            if (!response.ok) {
                throw new Error(orderData.error || 'Could not start payment');
            }

            if (orderData.isMock) {
                void verifyPayment(orderData.orderId, 'mock_payment_id', true);
                return;
            }

            const options = {
                key: orderData.key,
                amount: Math.round(orderData.amount * 100),
                currency: orderData.currency,
                name: 'Uveraa',
                description: 'Personalized 30-day nutrient kit (from your IPD plan)',
                order_id: orderData.orderId,
                handler: function (response: {
                    razorpay_payment_id: string;
                    razorpay_signature: string;
                }) {
                    void verifyPayment(
                        orderData.orderId,
                        response.razorpay_payment_id,
                        false,
                        response.razorpay_signature,
                    );
                },
                modal: {
                    ondismiss: () => setLoading(false),
                },
                prefill: {
                    name: userName || '',
                    contact: phoneNumber || '',
                },
                theme: { color: '#1e4a30' },
                config: RAZORPAY_METHOD_DISPLAY,
            };

            const Rzp = (window as unknown as { Razorpay: new (o: Record<string, unknown>) => { open: () => void } })
                .Razorpay;
            const rzp = new Rzp(options);
            rzp.open();
        } catch (e) {
            console.error(e);
            alert(e instanceof Error ? e.message : 'Something went wrong. Please try again.');
            setLoading(false);
        }
    };

    const formatted = new Intl.NumberFormat('en-IN', {
        style: 'currency',
        currency: 'INR',
        maximumFractionDigits: 0,
    }).format(amountInr);

    return (
        <>
            <Script src="https://checkout.razorpay.com/v1/checkout.js" strategy="lazyOnload" />
            <button
                type="button"
                onClick={() => setShowPromoStep(true)}
                disabled={loading}
                className={
                    className ||
                    'w-full rounded-xl py-3 px-4 text-sm font-semibold text-white bg-forest hover:opacity-95 disabled:opacity-50 disabled:cursor-not-allowed transition'
                }
            >
                {loading ? 'Processing…' : `Pay ${formatted}`}
                {tierLabel ? (
                    <span className="block text-[10px] font-normal text-white/80 mt-0.5">{tierLabel} tier</span>
                ) : null}
            </button>
            {showPromoStep ? (
                <div className="fixed inset-0 z-[130] flex items-center justify-center bg-black/40 p-4">
                    <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl">
                        <h3 className="text-base font-semibold text-slate-900">Apply promo code</h3>
                        <p className="text-xs text-slate-500 mt-1">Optional. You can continue without one.</p>
                        <input
                            value={promoCode}
                            onChange={(e) => setPromoCode(e.target.value.toUpperCase())}
                            placeholder="Enter promo code"
                            className="w-full mt-3 rounded-xl border border-slate-200 px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-300"
                        />
                        <div className="mt-4 flex items-center gap-2">
                            <button
                                type="button"
                                onClick={() => setShowPromoStep(false)}
                                className="flex-1 rounded-xl border border-slate-200 px-3 py-2.5 text-sm font-semibold text-slate-700"
                            >
                                Cancel
                            </button>
                            <button
                                type="button"
                                onClick={() => {
                                    setShowPromoStep(false);
                                    void startPayment();
                                }}
                                className="flex-1 rounded-xl bg-emerald-700 px-3 py-2.5 text-sm font-semibold text-white"
                            >
                                Continue to pay
                            </button>
                        </div>
                    </div>
                </div>
            ) : null}
        </>
    );
}
