'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import { CheckCircle, ArrowRight } from 'lucide-react';
import Link from 'next/link';

export default function PaymentSuccessPage() {
    const router = useRouter();
    const { user } = useAuth();
    const [countdown, setCountdown] = useState(5);

    useEffect(() => {
        if (!user) {
            // fallback if auth lost, but usually session cookie persists
        }

        // Auto-redirect to dashboard placeholder or next step
        // For now, let's just stay here or have a button
    }, [user]);

    return (
        <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
            <div className="bg-white rounded-3xl shadow-xl p-8 max-w-lg w-full text-center">
                <div className="mx-auto w-20 h-20 bg-green-100 rounded-full flex items-center justify-center mb-6">
                    <CheckCircle size={40} className="text-green-600" />
                </div>

                {/* Screen 23: Congrats, (Name)! Your Personalized Journey Begins Now 🎉 */}
                <h1 className="text-3xl font-bold text-slate-800 mb-2">
                    Congrats, {user?.name || 'there'}! Your Personalized Journey Begins Now 🎉
                </h1>
                <p className="text-slate-500 mb-4">
                    Your payment is successful. We've started preparing your personalized nutrient plan.
                </p>
                <p className="text-slate-600 mb-8">
                    Next, let's complete a few steps to finalize your exact dosing and dispatch your kit.
                </p>

                {/* Visual: Success badge and kit image */}
                <div className="bg-gradient-to-br from-teal-100 to-cyan-100 rounded-2xl p-8 mb-8 text-center">
                    <div className="w-24 h-24 bg-white rounded-full mx-auto mb-4 flex items-center justify-center shadow-lg">
                        <CheckCircle size={48} className="text-green-600" />
                    </div>
                    <p className="text-slate-700 font-medium">Your 30-day nutrient kit is being prepared</p>
                </div>

                <button
                    onClick={() => router.push('/post-payment/blood-test')}
                    className="w-full py-4 bg-teal-600 text-white rounded-full font-bold shadow-lg hover:bg-teal-700 transition-all flex items-center justify-center gap-2"
                >
                    Continue → <ArrowRight size={20} />
                </button>
            </div>
        </div>
    );
}
