'use client';

import { useRouter } from 'next/navigation';
import { Check, Clock, Loader2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';

export default function SetupCompletePage() {
    const router = useRouter();
    const { user } = useAuth();
    const [analyzing, setAnalyzing] = useState(true);

    useEffect(() => {
        // Simulate AI analysis of the new data
        const timer = setTimeout(() => {
            setAnalyzing(false);
        }, 2000);
        return () => clearTimeout(timer);
    }, []);

    return (
        <div className="min-h-screen bg-gradient-to-br from-teal-50 via-white to-cyan-50 flex items-center justify-center p-4">
            <div className="bg-white rounded-3xl shadow-xl p-8 max-w-2xl w-full animate-fade-in relative overflow-hidden">
                {/* Screen 27: We're Setting Everything Up */}
                {analyzing ? (
                    <div className="py-12 text-center">
                        <Loader2 size={48} className="text-teal-600 animate-spin mx-auto mb-6" />
                        <h2 className="text-2xl font-bold text-slate-800 mb-2">Analyzing Your Profile...</h2>
                        <p className="text-slate-500">Updating your health insights with new data.</p>
                    </div>
                ) : (
                    <div className="py-8 animate-fade-in">
                        <h1 className="text-3xl font-bold text-slate-900 mb-2 text-center">
                            We're All Set, {user?.name || 'there'}!
                        </h1>
                        <p className="text-slate-600 mb-8 text-center">
                            Sit tight, we've saved all your details. Your plan is under review, we will get back to you within 24 hours of blood report with your 30 day nutrient plan.
                        </p>

                        {/* Progress Tracker */}
                        <div className="bg-slate-50 rounded-xl p-6 mb-8 border border-slate-200">
                            <h3 className="font-bold text-slate-900 mb-4 text-center">Your Journey Progress</h3>
                            <div className="space-y-3">
                                {[
                                    { label: 'Lifestyle Assessment', status: 'done' },
                                    { label: 'Payment', status: 'done' },
                                    { label: 'Secondary Questions', status: 'done' },
                                    { label: 'Blood Test', status: 'pending' },
                                    { label: 'Nutritionist & health coach analysis', status: 'pending' },
                                    { label: 'Final Plan & Kit Dispatch', status: 'waiting' },
                                ].map((step, idx) => (
                                    <div key={idx} className="flex items-center gap-3">
                                        {step.status === 'done' && (
                                            <Check className="w-5 h-5 text-green-500" />
                                        )}
                                        {step.status === 'pending' && (
                                            <Loader2 className="w-5 h-5 text-blue-500 animate-spin" />
                                        )}
                                        {step.status === 'waiting' && (
                                            <Clock className="w-5 h-5 text-slate-400" />
                                        )}
                                        <span className={`flex-1 ${step.status === 'done' ? 'text-green-700 font-semibold' : 
                                            step.status === 'pending' ? 'text-blue-700' : 'text-slate-500'}`}>
                                            {step.label}
                                        </span>
                                        {step.status === 'done' && <span className="text-green-600 text-sm">✔ Done</span>}
                                        {step.status === 'pending' && <span className="text-blue-600 text-sm">🔄 Pending</span>}
                                        {step.status === 'waiting' && <span className="text-slate-500 text-sm">⏳ Waiting</span>}
                                    </div>
                                ))}
                            </div>
                        </div>

                        <div className="bg-blue-50 border border-blue-200 rounded-xl p-4 mb-6">
                            <p className="text-blue-900 text-sm text-center">
                                <strong>Disclaimers:</strong> Blood test does NOT diagnose disease. Supplements are not medical treatment.
                            </p>
                        </div>

                        <button
                            onClick={() => router.push('/dashboard')}
                            className="w-full py-4 bg-gradient-to-r from-teal-500 to-cyan-500 text-white rounded-full font-bold shadow-lg hover:shadow-xl transition-all"
                        >
                            Go to Dashboard
                        </button>
                    </div>
                )}
            </div>
        </div>
    );
}
