'use client';

import { useState } from 'react';
import Script from 'next/script';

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

    const handlePay = async () => {
        if (!amountInr || amountInr <= 0) return;
        setLoading(true);
        try {
            const response = await fetch('/api/payment/create-order', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ amount: amountInr, currency: 'INR' }),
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
                onClick={handlePay}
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
        </>
    );
}
