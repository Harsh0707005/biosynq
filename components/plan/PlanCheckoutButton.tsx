'use client';

import { useState } from 'react';
import Script from 'next/script';
import { loadRazorpayCheckout } from '@/lib/payment/loadRazorpayCheckout';
import { useRouter } from 'next/navigation';
import type { PlanBloodOption } from '@/lib/plan/pricing';
import { resolvePlanCheckoutAmount } from '@/lib/plan/pricing';
import { PLAN_PAYMENT_SUCCESS_PATH } from '@/lib/quiz/quizParts';
import { RAZORPAY_METHOD_DISPLAY } from '@/lib/payment/checkoutDisplay';
import { readFbCookies } from '@/lib/analytics/fbCookies';
import { trackMetaEvent } from '@/lib/analytics/metaBrowserEvent';
import PlanDetailsModal from '@/components/plan/PlanDetailsModal';

type Props = {
    bloodOption: PlanBloodOption;
    collectionWindow?: string | null;
    /** Applied on the server against the same total, so the code decides the charge. */
    promoCode?: string | null;
    userName: string;
    phoneNumber: string;
    isLoggedIn: boolean;
    onNeedLogin: () => void;
    className?: string;
    children?: React.ReactNode;
};

declare global {
    interface Window {
        Razorpay?: new (options: Record<string, unknown>) => { open: () => void };
    }
}

export function PlanCheckoutButton({
    bloodOption,
    collectionWindow,
    promoCode,
    userName,
    phoneNumber,
    isLoggedIn,
    onNeedLogin,
    className,
    children,
}: Props) {
    const router = useRouter();
    const [loading, setLoading] = useState(false);
    const [detailsOpen, setDetailsOpen] = useState(false);
    const { totalAmount } = resolvePlanCheckoutAmount(bloodOption);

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
                // The blood-work step comes next, then the rest of the questionnaire.
                router.push(PLAN_PAYMENT_SUCCESS_PATH);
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

    /** The button asks for email and address first; payment starts once they are saved. */
    const handleClick = () => {
        if (!isLoggedIn) {
            onNeedLogin();
            return;
        }
        setDetailsOpen(true);
    };

    const startPayment = async () => {
        if (!isLoggedIn) {
            onNeedLogin();
            return;
        }
        setLoading(true);
        // Carries the amount, which the automatic event it replaces never did, and an event id so the
        // browser and server copies merge into one. `num_items` is left out: Protected Data Mode drops it.
        trackMetaEvent('InitiateCheckout', { value: totalAmount, currency: 'INR' });
        try {
            const response = await fetch('/api/plan/checkout/create-order', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    amount: totalAmount,
                    currency: 'INR',
                    bloodOption,
                    promoCode: promoCode || undefined,
                    collectionWindow:
                        bloodOption === 'thyrocare' ? collectionWindow : undefined,
                    ...readFbCookies(),
                }),
            });
            const orderData = await response.json();
            if (!response.ok) {
                throw new Error(orderData.error || 'Could not start payment');
            }

            // A promo covering the whole price leaves nothing to charge: the order is already
            // created and paid, so go straight on.
            if (orderData.free) {
                router.push(PLAN_PAYMENT_SUCCESS_PATH);
                return;
            }

            if (orderData.isMock) {
                void verifyPayment(orderData.orderId, 'mock_payment_id', true);
                return;
            }

            // Waits for the SDK rather than giving up on it: on mobile data people reach this
            // button before a lazily-loaded script has finished arriving.
            const Razorpay = await loadRazorpayCheckout();

            const options = {
                key: orderData.key,
                amount: Math.round(orderData.amount * 100),
                currency: orderData.currency,
                name: 'Uveraa',
                description: 'Introductory supplement package + kit',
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

            const rzp = new Razorpay(options);
            rzp.open();
        } catch (e) {
            console.error(e);
            alert(e instanceof Error ? e.message : 'Something went wrong. Please try again.');
            setLoading(false);
        }
    };

    return (
        <>
            {/*
              * afterInteractive, not lazyOnload: lazyOnload waits for the browser to go idle,
              * which on a phone on mobile data can land after the person has already tapped pay.
              * startPayment can load it on demand either way, so this is just the fast path.
              */}
            <Script src="https://checkout.razorpay.com/v1/checkout.js" strategy="afterInteractive" />
            <button
                type="button"
                data-cta="get-package"
                disabled={loading}
                onClick={handleClick}
                className={className}
            >
                {loading ? 'Processing…' : children}
            </button>
            <PlanDetailsModal
                open={detailsOpen}
                onClose={() => setDetailsOpen(false)}
                onSaved={() => {
                    setDetailsOpen(false);
                    // Contact and delivery details are in; the payment sheet opens next.
                    trackMetaEvent('AddPaymentInfo', { value: totalAmount, currency: 'INR' });
                    void startPayment();
                }}
            />
        </>
    );
}
