'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { Check, Clock, ArrowRight } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';

interface Stage {
    id: number;
    name: string;
    status: 'done' | 'pending' | 'waiting';
}

export default function PostPaymentCompletePage() {
    const router = useRouter();
    const { user } = useAuth();
    const [userName, setUserName] = useState('');

    useEffect(() => {
        if (user?.name) {
            setUserName(user.name);
        }
    }, [user]);

    const [stages, setStages] = useState<Stage[]>([
        { id: 1, name: 'Lifestyle Assessment', status: 'done' },
        { id: 2, name: 'Payment', status: 'done' },
        { id: 3, name: 'Secondary Questions', status: 'done' },
        { id: 4, name: 'Blood Test', status: 'pending' },
        { id: 5, name: 'Nutritionist & health coach analysis', status: 'pending' },
        { id: 6, name: 'Final Plan & Kit Dispatch', status: 'waiting' },
    ]);

    useEffect(() => {
        // Fetch current status from dashboard API
        const fetchStatus = async () => {
            try {
                const res = await fetch('/api/dashboard');
                if (res.ok) {
                    const data = await res.json();
                    const updatedStages = [...stages];
                    
                    // Update blood test status
                    if (data.bloodTest?.status === 'completed' || data.bloodTest?.status === 'analyzed') {
                        updatedStages[3].status = 'done';
                    } else if (data.bloodTest?.status === 'scheduled' || data.bloodTest?.status === 'sample_collected' || data.bloodTest?.status === 'processing') {
                        updatedStages[3].status = 'pending';
                    }
                    
                    // Update secondary questions
                    if (data.secondaryQuiz?.isCompleted) {
                        updatedStages[2].status = 'done';
                    }
                    
                    setStages(updatedStages);
                }
            } catch (error) {
                console.error('Failed to fetch status:', error);
            }
        };
        fetchStatus();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    return (
        <div className="min-h-screen bg-gradient-to-br from-teal-50 via-white to-cyan-50 pt-20 pb-20">
            <div className="container mx-auto px-4 py-8 max-w-3xl">
                {/* Screen 27: We're Setting Everything Up */}
                <div className="text-center mb-8">
                    <h1 className="text-4xl font-bold text-slate-900 mb-4">
                        We're All Set, {userName || 'there'}!
                    </h1>
                    <p className="text-lg text-slate-600">
                        Sit tight, we've saved all your details. Your plan is under review, we will get back to you within 24 hours of blood report with your 30 day nutrient plan.
                    </p>
                </div>

                {/* Progress Tracker */}
                <div className="bg-white rounded-3xl shadow-xl p-8 mb-8">
                    <h2 className="text-2xl font-bold text-slate-900 mb-6 text-center">Your Plan Progress</h2>
                    
                    <div className="space-y-4">
                        {stages.map((stage, index) => (
                            <div key={stage.id} className="flex items-center gap-4">
                                <div className={`w-12 h-12 rounded-full flex items-center justify-center font-bold text-lg transition-all ${
                                    stage.status === 'done' 
                                        ? 'bg-green-500 text-white' 
                                        : stage.status === 'pending'
                                        ? 'bg-yellow-500 text-white animate-pulse'
                                        : 'bg-slate-200 text-slate-500'
                                }`}>
                                    {stage.status === 'done' ? (
                                        <Check size={24} />
                                    ) : stage.status === 'pending' ? (
                                        <Clock size={24} />
                                    ) : (
                                        <span>⏳</span>
                                    )}
                                </div>
                                <div className="flex-1">
                                    <p className={`font-semibold ${
                                        stage.status === 'done' 
                                            ? 'text-green-700' 
                                            : stage.status === 'pending'
                                            ? 'text-yellow-700'
                                            : 'text-slate-500'
                                    }`}>
                                        {stage.status === 'done' && '✔ '}
                                        {stage.status === 'pending' && '🔄 '}
                                        {stage.status === 'waiting' && '⏳ '}
                                        {stage.name}
                                    </p>
                                </div>
                            </div>
                        ))}
                    </div>
                </div>

                {/* Disclaimers */}
                <div className="bg-slate-100 rounded-xl p-6 mb-8 space-y-3">
                    <p className="text-sm text-slate-600 font-medium">
                        <strong>Important Disclaimers:</strong>
                    </p>
                    <ul className="text-sm text-slate-600 space-y-2 list-disc list-inside">
                        <li>Blood test does NOT diagnose disease.</li>
                        <li>Supplements are not medical treatment.</li>
                    </ul>
                </div>

                {/* Final Plan PDF Info */}
                <div className="bg-teal-50 border-2 border-teal-200 rounded-xl p-6 mb-8">
                    <h3 className="text-lg font-bold text-slate-900 mb-4">Your Final Plan PDF Will Include:</h3>
                    <ul className="text-sm text-slate-700 space-y-2 list-disc list-inside">
                        <li>Cover page</li>
                        <li>Body score</li>
                        <li>Deficiencies</li>
                        <li>Supplement list</li>
                        <li>Dosages</li>
                        <li>Daily plan</li>
                        <li>Improvement timeline</li>
                        <li>Precautions / contraindications</li>
                        <li>Nutritionist signature</li>
                        <li>Renewal date</li>
                        <li>WhatsApp support link</li>
                    </ul>
                </div>

                <button
                    onClick={() => router.push('/dashboard')}
                    className="w-full py-4 bg-gradient-to-r from-teal-500 to-cyan-500 text-white rounded-full font-bold text-lg shadow-lg hover:shadow-xl transition-all transform hover:-translate-y-1 flex items-center justify-center gap-2"
                >
                    Go to Dashboard
                    <ArrowRight size={20} />
                </button>
            </div>
        </div>
    );
}
