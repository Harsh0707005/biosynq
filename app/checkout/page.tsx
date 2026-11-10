'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import Script from 'next/script';
import { loadRazorpayCheckout } from '@/lib/payment/loadRazorpayCheckout';
import { readFbCookies } from '@/lib/analytics/fbCookies';
import { useAuth } from '@/contexts/AuthContext';
import { Check, ShieldCheck, Star } from 'lucide-react';
import Image from 'next/image';
import { RAZORPAY_METHOD_DISPLAY } from '@/lib/payment/checkoutDisplay';

declare global {
    interface Window {
        Razorpay?: new (options: Record<string, unknown>) => { open: () => void };
    }
}

export default function CheckoutPage() {
    const router = useRouter();
    const { user, loading: authLoading } = useAuth();
    const [loading, setLoading] = useState(false);
    const [price, setPrice] = useState<number | null>(null);
    const [tier, setTier] = useState<string | null>(null);
    const [savingsPercent, setSavingsPercent] = useState<number | null>(null);

    useEffect(() => {
        if (authLoading) return;
        if (!user) {
            router.push('/');
        }
    }, [user, router, authLoading]);

    useEffect(() => {
        const fetchPricing = async () => {
            try {
                const res = await fetch('/api/pricing/current');
                if (!res.ok) return;
                const data = await res.json();
                setPrice(data.price);
                setTier(data.tier);
                if (typeof data.savingsPercent === 'number') {
                    setSavingsPercent(data.savingsPercent);
                }
            } catch (e) {
                console.error('Error fetching pricing:', e);
            }
        };
        if (authLoading || !user) return;
        fetchPricing();
    }, [user, authLoading]);

    const handlePayment = async () => {
        if (!price) return;
        setLoading(true);
        try {
            // 1. Create Order
            const response = await fetch('/api/payment/create-order', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                // The Meta click id has to travel with the order: it is stored on the row and
                // is what decides, later, whether the sale is reported as ad-driven. This route
                // was not sending it, so every order placed here looked like direct traffic.
                body: JSON.stringify({ amount: price, currency: 'INR', ...readFbCookies() }),
            });

            const orderData = await response.json();

            if (!response.ok) throw new Error('Order creation failed');

            // 2. Handle Mock Mode
            if (orderData.isMock) {
                verifyPayment(orderData.orderId, 'mock_payment_id', true);
                return;
            }

            // 3. Initialize Razorpay
            const options = {
                key: orderData.key,
                amount: orderData.amount * 100, // paise
                currency: orderData.currency,
                name: 'Uveraa',
                description: 'Complete 30-Day Nutrient Pack + Health Plan',
                order_id: orderData.orderId,
                handler: function (response: any) {
                    verifyPayment(orderData.orderId, response.razorpay_payment_id, false, response.razorpay_signature);
                },
                prefill: {
                    name: user?.name || '',
                    contact: user?.phoneNumber || '',
                },
                theme: {
                    color: '#0d9488',
                },
                config: RAZORPAY_METHOD_DISPLAY,
            };

            // Waits for the SDK rather than giving up on it: on mobile data people reach this
            // button before the script has finished arriving.
            const Razorpay = await loadRazorpayCheckout();
            const rzp1 = new Razorpay(options);
            rzp1.open();

        } catch (error) {
            console.error('Payment Error:', error);
            // The loader explains itself (offline, too slow); anything else is a generic failure.
            alert(error instanceof Error && error.message
                ? error.message
                : 'Something went wrong. Please try again.');
            setLoading(false);
        }
    };

    const verifyPayment = async (orderId: string, paymentId: string, isMock: boolean, signature?: string) => {
        try {
            const response = await fetch('/api/payment/verify', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ orderId, paymentId, signature, isMock }),
            });

            if (response.ok) {
                router.push('/plan/thank-you-spb'); // the one-time payment-success page
            } else {
                alert('Payment verification failed');
                setLoading(false);
            }
        } catch (error) {
            console.error('Verification Error:', error);
            setLoading(false);
        }
    };

    if (authLoading || !user) {
        return (
            <div className="min-h-screen bg-slate-50 flex items-center justify-center">
                <div className="animate-spin rounded-full h-12 w-12 border-2 border-teal-500 border-t-transparent" />
            </div>
        );
    }

    return (
        <div className="min-h-screen bg-slate-50 py-8 md:py-12">
            <Script src="https://checkout.razorpay.com/v1/checkout.js" strategy="afterInteractive" />

            <div className="container mx-auto px-4 sm:px-6 max-w-5xl">
                {/* Screen 22: Start Your Personalized Health Journey Today */}
                <h1 className="text-2xl sm:text-3xl md:text-4xl font-bold text-center text-slate-900 mb-3 md:mb-4">
                    Start Your Personalized Health Journey Today
                </h1>
                <p className="text-center text-base md:text-lg text-slate-600 mb-6 md:mb-8">
                    30-day supplement kit + expert support
                </p>

                <div className="flex flex-col lg:flex-row gap-6 md:gap-8">

                    {/* Left Column: Product Details */}
                    <div className="lg:w-2/3 space-y-4 md:space-y-6">

                        {/* Value Props Card */}
                        <div className="bg-white rounded-2xl md:rounded-3xl shadow-lg p-5 md:p-8">
                            <h2 className="text-lg md:text-xl font-bold text-slate-800 mb-4 md:mb-6 flex items-center gap-2">
                                <Star className="text-yellow-500 fill-yellow-500" size={20} />
                                What You Get inside the Kit
                            </h2>

                            <ul className="space-y-3 md:space-y-4">
                                {[
                                    '30 Days of Personalized Nutrient Sachets (AM/PM packs)',
                                    'Comprehensive 20+ Page Biology Report',
                                    'Doctor Consultation (15 mins)',
                                    'Thyrocare Blood Test (Home Collection Included)',
                                    'Daily Whatsapp Tracker & Compliance Support'
                                ].map((item, i) => (
                                    <li key={i} className="flex items-start gap-2 md:gap-3">
                                        <div className="bg-teal-100 p-1 rounded-full mt-0.5 shrink-0">
                                            <Check size={14} className="text-teal-600" />
                                        </div>
                                        <span className="text-sm md:text-base text-slate-700 font-medium">{item}</span>
                                    </li>
                                ))}
                            </ul>
                        </div>

                        {/* Testimonials (Static for now) */}
                        <div className="bg-blue-50 rounded-2xl md:rounded-3xl p-5 md:p-8 border border-blue-100">
                            <p className="text-blue-900 italic text-base md:text-lg mb-3 md:mb-4">
                                "I never realized my fatigue was due to low Magnesium until I took this quiz. The daily sachets are so convenient!"
                            </p>
                            <div className="flex items-center gap-2 md:gap-3">
                                <div className="w-8 h-8 md:w-10 md:h-10 bg-blue-200 rounded-full flex items-center justify-center font-bold text-blue-700 text-sm md:text-base">JS</div>
                                <div>
                                    <p className="font-bold text-slate-900 text-sm md:text-base">Jessica S.</p>
                                    <p className="text-xs text-slate-500">Verified User</p>
                                </div>
                            </div>
                        </div>

                    </div>

                    {/* Right Column: Pricing & Action */}
                    <div className="lg:w-1/3">
                        <div className="bg-white rounded-2xl md:rounded-3xl shadow-xl p-5 md:p-8 sticky top-8 border-2 border-teal-500">
                            <div className="text-center mb-4 md:mb-6">
                                <p className="text-slate-500 text-xs md:text-sm uppercase font-bold tracking-wider">Monthly Subscription</p>
                                <div className="flex justify-center items-baseline gap-2">
                                    <span className="text-3xl md:text-4xl font-extrabold text-slate-900">
                                        {price ? `₹${price}` : '—'}
                                    </span>
                                    <span className="text-base md:text-lg text-slate-500">/month</span>
                                </div>
                                {savingsPercent != null && savingsPercent > 0 && (
                                    <div className="mt-2 inline-block bg-green-100 text-green-700 px-2 md:px-3 py-1 rounded-full text-xs font-bold">
                                        You save {savingsPercent}%
                                    </div>
                                )}
                                <p className="text-xs text-slate-500 mt-2 md:mt-3">
                                    Cancel anytime before next renewal
                                </p>
                            </div>

                            <button
                                onClick={handlePayment}
                                disabled={loading}
                                className="w-full py-3 md:py-4 bg-gradient-to-r from-teal-500 to-cyan-500 text-white rounded-full font-bold text-base md:text-lg shadow-lg hover:shadow-xl transition-all mb-3 relative overflow-hidden group"
                            >
                                {loading ? 'Processing...' : 'Pay Now →'}
                            </button>

                            <button
                                onClick={() => {
                                    alert(`Our health expert will be calling you on ${user?.phoneNumber || 'your number'} shortly`);
                                }}
                                className="w-full py-2.5 md:py-3 bg-white border-2 border-teal-500 text-teal-600 rounded-full font-semibold text-sm md:text-base hover:bg-teal-50 transition-all mb-3 md:mb-4 break-words"
                            >
                                Still not confident: Talk to an expert →
                            </button>

                            {/* Dev Bypass Button — hidden in live mode */}
                            {process.env.NEXT_PUBLIC_RAZORPAY_MODE !== 'live' && (
                                <button
                                    onClick={() => verifyPayment('bypass_order_' + Date.now(), 'bypass_pay_id', true)}
                                    className="w-full py-2 bg-slate-100 text-slate-500 rounded-full font-medium text-xs md:text-sm hover:bg-slate-200 transition-all mb-3 md:mb-4"
                                >
                                    [Dev] Simulate Successful Payment
                                </button>
                            )}

                            <div className="flex items-center justify-center gap-2 text-xs text-slate-500 mb-4 md:mb-6">
                                <ShieldCheck size={12} />
                                Secure 256-bit SSL Encrypted Payment
                            </div>
                            
                            {/* Trusted Payment Badges */}
                            <div className="flex justify-center gap-3 md:gap-4 mb-4 md:mb-6">
                                <div className="text-xs text-slate-500">🔒 Secure</div>
                                <div className="text-xs text-slate-500">💳 Cards Accepted</div>
                            </div>

                            <div className="border-t border-slate-100 pt-4 md:pt-6">
                                <h3 className="font-bold text-slate-800 mb-2 text-xs md:text-sm">Money-Back Guarantee</h3>
                                <p className="text-xs text-slate-500">
                                    If you're not satisfied with your report, we'll refund you within 7 days. No questions asked.
                                </p>
                            </div>
                        </div>
                    </div>

                </div>
            </div>
        </div>
    );
}
