'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import { ArrowRight, Check, Phone, MessageCircle, Calendar, Users } from 'lucide-react';

export default function SupportPage() {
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
                {/* Screen 21: We Stay With You Through Your Entire Journey */}
                <div className="text-center mb-8">
                    <h1 className="text-4xl font-bold text-slate-900 mb-4">
                        We Stay With You Through Your Entire Journey
                    </h1>
                    <p className="text-lg text-slate-600">
                        You're never doing this alone. Uveraa walks the journey with you.
                    </p>
                </div>

                <div className="bg-white rounded-3xl shadow-xl p-8 mb-8">
                    <h2 className="text-2xl font-bold text-slate-900 mb-6">What you get</h2>
                    <div className="space-y-4">
                        {[
                            { icon: Phone, text: '1 free consultation call (optional) to finalize your plan' },
                            { icon: MessageCircle, text: 'Whatsapp updates & reminders' },
                            { icon: Users, text: 'Expert guidance whenever you need it' },
                            { icon: Calendar, text: 'Monthly review to improve your next kit' },
                        ].map((item, idx) => (
                            <div key={idx} className="flex items-start gap-4">
                                <div className="bg-teal-100 p-2 rounded-lg">
                                    <item.icon className="w-6 h-6 text-teal-600" />
                                </div>
                                <p className="text-slate-700 font-medium flex-1 pt-1">{item.text}</p>
                            </div>
                        ))}
                    </div>
                </div>

                <button
                    onClick={() => router.push('/checkout')}
                    className="w-full py-4 bg-gradient-to-r from-teal-500 to-cyan-500 text-white rounded-full font-bold text-lg shadow-lg hover:shadow-xl transition-all transform hover:-translate-y-1 flex items-center justify-center gap-2"
                >
                    Proceed to Checkout <ArrowRight size={20} />
                </button>
            </div>
        </div>
    );
}

