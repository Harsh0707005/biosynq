'use client';

import { useRouter } from 'next/navigation';
import { Check, Loader2 } from 'lucide-react';
import { useEffect, useState } from 'react';

export default function SetupCompletePage() {
    const router = useRouter();
    const [analyzing, setAnalyzing] = useState(true);

    useEffect(() => {
        // Simulate AI analysis of the new data
        const timer = setTimeout(() => {
            setAnalyzing(false);
        }, 2000);
        return () => clearTimeout(timer);
    }, []);

    return (
        <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
            <div className="bg-white rounded-3xl shadow-xl p-8 max-w-lg w-full text-center animate-fade-in relative overflow-hidden">

                {/* Background blobs */}
                <div className="absolute top-0 left-0 w-32 h-32 bg-teal-100 rounded-full blur-3xl opacity-50 -translate-x-1/2 -translate-y-1/2" />
                <div className="absolute bottom-0 right-0 w-32 h-32 bg-blue-100 rounded-full blur-3xl opacity-50 translate-x-1/2 translate-y-1/2" />

                {analyzing ? (
                    <div className="py-12">
                        <Loader2 size={48} className="text-teal-600 animate-spin mx-auto mb-6" />
                        <h2 className="text-2xl font-bold text-slate-800 mb-2">Analyzing Your Profile...</h2>
                        <p className="text-slate-500">Updating your health insights with new data.</p>
                    </div>
                ) : (
                    <div className="py-8 animate-fade-in">
                        <div className="w-20 h-20 bg-gradient-to-tr from-teal-400 to-green-400 rounded-full flex items-center justify-center mx-auto mb-6 shadow-lg shadow-teal-200">
                            <Check className="text-white" size={40} strokeWidth={3} />
                        </div>

                        <h1 className="text-3xl font-bold text-slate-800 mb-4">You're All Set!</h1>
                        <p className="text-slate-500 mb-8">
                            Your comprehensive health profile is complete. Your personalized dashboard is ready with your custom plan.
                        </p>

                        <div className="bg-slate-50 rounded-xl p-6 mb-8 text-left border border-slate-100">
                            <h3 className="font-bold text-slate-800 mb-3 text-sm">WHAT HAPPENS NEXT?</h3>
                            <ul className="space-y-3 text-sm text-slate-600">
                                <li className="flex items-center gap-2">• Your supplement kit will be dispatched tomorrow.</li>
                                <li className="flex items-center gap-2">• Dr. Emily has been assigned to your case.</li>
                                <li className="flex items-center gap-2">• Receive daily whatsapp reminders for your sachets.</li>
                            </ul>
                        </div>

                        <button
                            onClick={() => router.push('/dashboard')}
                            className="w-full py-4 bg-slate-900 text-white rounded-full font-bold shadow-lg hover:bg-slate-800 transition-all"
                        >
                            Enter Dashboard
                        </button>
                    </div>
                )}

            </div>
        </div>
    );
}
