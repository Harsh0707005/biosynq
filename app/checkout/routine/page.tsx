'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import { ArrowRight, Check } from 'lucide-react';

export default function RoutinePage() {
    const router = useRouter();
    const { user, loading: authLoading } = useAuth();

    useEffect(() => {
        if (authLoading) return;
        if (!user) {
            router.push('/');
        }
    }, [user, router, authLoading]);

    if (authLoading || !user) {
        return (
            <div className="min-h-screen bg-gradient-to-br from-teal-50 via-white to-cyan-50 pt-20 pb-20 flex items-center justify-center">
                <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-teal-500" />
            </div>
        );
    }

    return (
        <div className="min-h-screen bg-gradient-to-br from-teal-50 via-white to-cyan-50 pt-20 pb-20">
            <div className="container mx-auto px-4 py-8 max-w-4xl">
                {/* Screen 18: A Simple Routine You'll Actually Stick To */}
                <div className="text-center mb-8">
                    <h1 className="text-4xl font-bold text-slate-900 mb-4">
                        A Simple Routine You'll Actually Stick To
                    </h1>
                </div>

                {/* Video/GIF Placeholder */}
                <div className="bg-white rounded-3xl shadow-xl p-8 mb-8 text-center">
                    <div className="relative mx-auto w-full max-w-md h-64 bg-gradient-to-br from-teal-100 to-cyan-100 rounded-2xl flex items-center justify-center mb-6">
                        <div className="text-center">
                            <div className="w-24 h-24 bg-white rounded-full mx-auto mb-4 flex items-center justify-center shadow-lg">
                                <span className="text-4xl">📹</span>
                            </div>
                            <p className="text-slate-600 font-medium">Video: Taking a sachet in the morning</p>
                        </div>
                    </div>

                    {/* Benefits */}
                    <div className="space-y-4">
                        {[
                            'One daily packet, no confusion',
                            'Travel-friendly',
                            'No multiple bottles',
                            'Measured & pre-dosed',
                            'Personalized for YOUR body',
                        ].map((benefit, idx) => (
                            <div key={idx} className="flex items-center gap-3 text-left">
                                <div className="bg-teal-100 p-1 rounded-full">
                                    <Check size={20} className="text-teal-600" />
                                </div>
                                <span className="text-slate-700 font-medium">{benefit}</span>
                            </div>
                        ))}
                    </div>
                </div>

                <button
                    onClick={() => router.push('/checkout/compare')}
                    className="w-full py-4 bg-gradient-to-r from-teal-500 to-cyan-500 text-white rounded-full font-bold text-lg shadow-lg hover:shadow-xl transition-all transform hover:-translate-y-1 flex items-center justify-center gap-2"
                >
                    Compare Costs <ArrowRight size={20} />
                </button>
            </div>
        </div>
    );
}

