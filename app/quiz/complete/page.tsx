'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import LoginModal from '@/components/LoginModal';

interface PreviewData {
    deficiencies: Array<{ name: string; status: string }>;
    scores: {
        energy: { value: number; label: string };
        sleep: { value: number; label: string };
        gut: { value: number; label: string };
    };
    plan: string;
}

export default function QuizCompletePage() {
    const router = useRouter();
    const { user, loading: authLoading } = useAuth();
    const [isLoginOpen, setIsLoginOpen] = useState(false);
    const [loading, setLoading] = useState(true);
    const [syncing, setSyncing] = useState(false);
    const [whatsappNumber, setWhatsappNumber] = useState<string>('');
    const [previewData, setPreviewData] = useState<PreviewData | null>(null);

    useEffect(() => {
        if (authLoading) return;

        // Check if there's quiz data in localStorage
        const hasQuizData =
            localStorage.getItem('quiz_responses') &&
            localStorage.getItem('quiz_completed') === 'true';

        if (!hasQuizData && !user) {
            // No quiz data and not logged in - redirect to quiz
            router.replace('/quiz');
            return;
        }

        const loadPreviewData = async () => {
            try {
                const savedPreview = localStorage.getItem('assessment_preview');
                if (savedPreview) {
                    setPreviewData(JSON.parse(savedPreview));
                }

                if (!hasQuizData) {
                    setLoading(false);
                    return;
                }

                const responses = JSON.parse(
                    localStorage.getItem('quiz_responses') || '{}',
                );

                if (responses.whatsapp) {
                    // Extract just the number part (remove country code if present)
                    let phone = String(responses.whatsapp).replace(/\D/g, '');
                    // If it starts with country code (91 for India), remove it
                    if (phone.startsWith('91') && phone.length > 10) {
                        phone = phone.substring(2);
                    }
                    setWhatsappNumber(phone);
                }

                // If we already have an assessment id, don't re-run
                const existingAssessmentId =
                    localStorage.getItem('assessment_id');
                if (!existingAssessmentId) {
                    // Call preliminary assessment API (LLM + fallback)
                    const resp = await fetch('/api/assessment/score', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ responses }),
                    });

                    if (resp.ok) {
                        const data = await resp.json();
                        if (data.assessmentId) {
                            localStorage.setItem(
                                'assessment_id',
                                data.assessmentId,
                            );
                        }
                        if (data.preview) {
                            setPreviewData(data.preview);
                            localStorage.setItem(
                                'assessment_preview',
                                JSON.stringify(data.preview),
                            );
                        }
                    }
                }
            } catch (error) {
                console.error(
                    'Error parsing quiz responses or fetching preliminary assessment:',
                    error,
                );
            } finally {
                setLoading(false);
            }
        };

        loadPreviewData();
    }, [user, authLoading, router]); // router is stable in Next.js App Router, doesn't need to be in deps

    // Sync localStorage responses to backend when user logs in
    useEffect(() => {
        if (authLoading) return;

        const syncQuizData = async () => {
            if (!user) return;

            const savedResponses = localStorage.getItem('quiz_responses');
            const quizCompleted = localStorage.getItem('quiz_completed');

            if (savedResponses && quizCompleted === 'true') {
                setSyncing(true);
                try {
                    const responses = JSON.parse(savedResponses);

                    // Attach existing preliminary assessment to this user
                    const assessmentId =
                        localStorage.getItem('assessment_id');

                    if (assessmentId) {
                        const attachResp = await fetch(
                            '/api/assessment/attach',
                            {
                                method: 'POST',
                                headers: { 'Content-Type': 'application/json' },
                                body: JSON.stringify({ assessmentId }),
                            },
                        );

                        if (attachResp.ok) {
                            // Clear localStorage after successful sync
                            localStorage.removeItem('quiz_responses');
                            localStorage.removeItem('quiz_completed');
                            localStorage.removeItem('assessment_id');
                            localStorage.removeItem('assessment_preview');
                            // Redirect to report
                            router.push('/report');
                            return;
                        }
                    }

                    // Fallback: if we have no assessment id, just redirect to report
                    router.push('/report');
                    setSyncing(false);
                } catch (error) {
                    console.error('Error syncing quiz data:', error);
                    setSyncing(false);
                }
            } else if (user) {
                // If no localStorage data but user is logged in, check if they have a report
                router.push('/report');
            }
        };

        syncQuizData();
    }, [user, authLoading, router]); // router is stable in Next.js App Router, doesn't need to be in deps

    if (authLoading) {
        return (
            <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-teal-50 via-white to-cyan-50">
                <div className="text-center">
                    <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-teal-500 mx-auto mb-4"></div>
                    <p className="text-slate-600">Loading...</p>
                </div>
            </div>
        );
    }

    if (loading || syncing) {
        return (
            <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-teal-50 via-white to-cyan-50">
                <div className="text-center">
                    <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-teal-500 mx-auto mb-4"></div>
                    <p className="text-slate-600">
                        {syncing ? 'Saving your responses...' : 'Loading...'}
                    </p>
                </div>
            </div>
        );
    }

    return (
        <div className="min-h-screen bg-gradient-to-br from-teal-50 via-white to-cyan-50 pt-20 pb-20">
            <div className="container mx-auto px-4 py-8 max-w-4xl">
                {/* Header */}
                <div className="text-center mb-8">
                    <h1 className="text-4xl font-bold text-slate-900 mb-4">
                        Your Personalized Health Insights Are Ready
                    </h1>
                    <p className="text-lg text-slate-600">
                        Login to get your personalized report — instant, private, and free.
                    </p>
                </div>

                {/* Blurred Preview Card */}
                <div className="bg-white rounded-3xl shadow-xl p-8 mb-8">
                    {/* Preview Content - Titles clear, values blurred */}
                    <div className="space-y-4 select-none pointer-events-none">
                        {previewData ? (
                            <>
                                {previewData.deficiencies.map((def, idx) => (
                                    <div key={idx} className="flex justify-between items-center py-2 border-b border-slate-200">
                                        <span className="font-semibold text-slate-700">{def.name}:</span>
                                        <span className="text-slate-500 blur-[4px] opacity-30">{def.status} →</span>
                                    </div>
                                ))}
                                <div className="flex justify-between items-center py-2 border-b border-slate-200">
                                    <span className="font-semibold text-slate-700">Energy Score:</span>
                                    <span className="text-slate-500 blur-[4px] opacity-30">{previewData.scores.energy.value}/100 →</span>
                                </div>
                                <div className="flex justify-between items-center py-2 border-b border-slate-200">
                                    <span className="font-semibold text-slate-700">Sleep Score:</span>
                                    <span className="text-slate-500 blur-[4px] opacity-30">{previewData.scores.sleep.label} →</span>
                                </div>
                                <div className="flex justify-between items-center py-2 border-b border-slate-200">
                                    <span className="font-semibold text-slate-700">Gut Score:</span>
                                    <span className="text-slate-500 blur-[4px] opacity-30">{previewData.scores.gut.label} →</span>
                                </div>
                                <div className="flex justify-between items-center py-2">
                                    <span className="font-semibold text-slate-700">Your Day-wise Plan:</span>
                                    <span className="text-slate-500 blur-[4px] opacity-30">{previewData.plan} →</span>
                                </div>
                            </>
                        ) : (
                            <>
                                <div className="flex justify-between items-center py-2 border-b border-slate-200">
                                    <span className="font-semibold text-slate-700">Vitamin D:</span>
                                    <span className="text-slate-500 blur-[4px] opacity-30">Possible deficiency →</span>
                                </div>
                                <div className="flex justify-between items-center py-2 border-b border-slate-200">
                                    <span className="font-semibold text-slate-700">Magnesium:</span>
                                    <span className="text-slate-500 blur-[4px] opacity-30">Moderate signs →</span>
                                </div>
                                <div className="flex justify-between items-center py-2 border-b border-slate-200">
                                    <span className="font-semibold text-slate-700">Energy Score:</span>
                                    <span className="text-slate-500 blur-[4px] opacity-30">62/100 →</span>
                                </div>
                                <div className="flex justify-between items-center py-2 border-b border-slate-200">
                                    <span className="font-semibold text-slate-700">Sleep Score:</span>
                                    <span className="text-slate-500 blur-[4px] opacity-30">Needs improvement →</span>
                                </div>
                                <div className="flex justify-between items-center py-2 border-b border-slate-200">
                                    <span className="font-semibold text-slate-700">Gut Score:</span>
                                    <span className="text-slate-500 blur-[4px] opacity-30">Moderate →</span>
                                </div>
                                <div className="flex justify-between items-center py-2">
                                    <span className="font-semibold text-slate-700">Your Day-wise Plan:</span>
                                    <span className="text-slate-500 blur-[4px] opacity-30">30-day pack preview →</span>
                                </div>
                            </>
                        )}
                    </div>
                </div>

                {/* CTA Button */}
                <div className="text-center">
                    <button
                        onClick={() => setIsLoginOpen(true)}
                        className="px-12 py-4 bg-gradient-to-r from-teal-500 to-cyan-500 text-white rounded-full font-bold text-lg shadow-lg hover:shadow-xl transition-all transform hover:-translate-y-1"
                    >
                        Enter Login OTP to continue
                    </button>
                    <p className="text-sm text-slate-500 mt-4">
                        This OTP login will create your account & save all your lifestyle info
                    </p>
                </div>

                {/* Login Modal */}
                <LoginModal
                    isOpen={isLoginOpen}
                    onClose={() => setIsLoginOpen(false)}
                    redirectPath="/report/welcome"
                    initialPhoneNumber={whatsappNumber}
                />
            </div>
        </div>
    );
}

