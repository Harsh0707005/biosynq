'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowRight, Check, AlertCircle, Clock, CheckCircle } from 'lucide-react';

// Sub-components (inlined for now for simplicity, can be extracted)
import DietNutrition from '@/components/post-payment/DietNutrition';
import ActivityExercise from '@/components/post-payment/ActivityExercise';
import MedicalHistory from '@/components/post-payment/MedicalHistory';
import LifestyleHabits from '@/components/post-payment/LifestyleHabits';
import ConsultationBooking from '@/components/post-payment/ConsultationBooking';

interface BloodTestStatus {
    status: 'uploaded' | 'scheduled' | 'pending';
    date: string | null;
}

export default function SecondaryQuestionnairePage() {
    const router = useRouter();
    const [savedData, setSavedData] = useState<Record<string, any>>({});
    const [loading, setLoading] = useState(true);
    const [bloodTestStatus, setBloodTestStatus] = useState<BloodTestStatus>({ status: 'pending', date: null });
    const [currentStep, setCurrentStep] = useState(0); // 0 = intro, 1-5 = questionnaire steps

    useEffect(() => {
        const fetchData = async () => {
            try {
                const [quizRes, dashboardRes] = await Promise.all([
                    fetch('/api/secondary-quiz/get'),
                    fetch('/api/dashboard'),
                ]);
                
                const quizData = await quizRes.json();
                if (quizData.data) {
                    setSavedData(quizData.data);
                    
                    // Check if all required categories are completed
                    const requiredCategories = ['diet', 'activity', 'medical', 'lifestyle'];
                    const completedCategories = Object.keys(quizData.data);
                    const isCompleted = requiredCategories.every(cat => completedCategories.includes(cat));
                    
                    if (isCompleted) {
                        // All questions completed, redirect to completion page or dashboard
                        router.push('/post-payment/complete');
                        return;
                    }
                }

                const dashboardData = await dashboardRes.json();
                if (dashboardData.bloodTest) {
                    setBloodTestStatus({
                        status: dashboardData.bloodTest.status === 'uploaded' ? 'uploaded' :
                                dashboardData.bloodTest.status === 'scheduled' ? 'scheduled' : 'pending',
                        date: dashboardData.bloodTest.date,
                    });
                }
            } catch (error) {
                console.error('Failed to load saved data', error);
            } finally {
                setLoading(false);
            }
        };
        fetchData();
    }, [router]);
    const totalSteps = 5; // Added Consultation step

    const handleNext = () => {
        if (currentStep < totalSteps) {
            setCurrentStep(prev => prev + 1);
            window.scrollTo(0, 0);
        } else {
            // Final step completed
            router.push('/post-payment/complete');
        }
    };

    if (loading) {
        return (
            <div className="min-h-screen flex items-center justify-center" style={{ background: '#FFFFFF' }}>
                <div className="animate-spin rounded-full h-10 w-10 border-b-2" style={{ borderColor: '#FF4800' }}></div>
            </div>
        );
    }

    return (
        <div className="min-h-screen px-4 sm:px-6 py-10" style={{ background: '#FFFFFF' }}>
            <div style={{ maxWidth: '780px', margin: '0 auto' }}>

                {/* Intro step */}
                {currentStep === 0 && (
                    <div>
                        <h1 className="mb-2" style={{ fontFamily: 'DM Serif Display, Georgia, serif', fontSize: '32px', color: '#111111' }}>
                            We're Preparing Your Final Personalised Plan
                        </h1>
                        <p className="mb-8 text-sm" style={{ fontFamily: 'DM Sans, sans-serif', color: '#666' }}>
                            A few more questions will fine-tune your plan with greater accuracy.
                        </p>

                        {/* Blood test status */}
                        <div className="p-4 mb-6" style={{ border: '1px solid #DDD', borderRadius: '6px' }}>
                            {bloodTestStatus.status === 'uploaded' && (
                                <div className="flex items-center gap-2">
                                    <div className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: '#22c55e' }}></div>
                                    <span className="text-sm font-semibold" style={{ fontFamily: 'DM Sans, sans-serif', color: '#111111' }}>Blood Report Uploaded — Analysis in Progress</span>
                                </div>
                            )}
                            {bloodTestStatus.status === 'scheduled' && (
                                <div className="flex items-center gap-2">
                                    <div className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: '#eab308' }}></div>
                                    <span className="text-sm font-semibold" style={{ fontFamily: 'DM Sans, sans-serif', color: '#111111' }}>
                                        Blood Sample Collection Scheduled
                                        {bloodTestStatus.date && (
                                            <span className="ml-2 font-normal" style={{ color: '#666' }}>
                                                — {new Date(bloodTestStatus.date).toLocaleDateString()}
                                            </span>
                                        )}
                                    </span>
                                </div>
                            )}
                            {bloodTestStatus.status === 'pending' && (
                                <div className="flex items-center gap-2">
                                    <div className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: '#ef4444' }}></div>
                                    <span className="text-sm font-semibold" style={{ fontFamily: 'DM Sans, sans-serif', color: '#111111' }}>
                                        Blood Test Pending — Upload your report or schedule a free home sample anytime.
                                    </span>
                                </div>
                            )}
                        </div>

                        {/* Timeline */}
                        <div className="p-4 mb-6" style={{ background: '#F4F4F4', borderRadius: '6px' }}>
                            <p className="text-sm font-semibold mb-1" style={{ fontFamily: 'DM Sans, sans-serif', color: '#111111' }}>Expected Timeline</p>
                            <p className="text-sm" style={{ fontFamily: 'DM Sans, sans-serif', color: '#666' }}>
                                6–12 hours after receiving your blood report & final set of questions.
                            </p>
                            <p className="text-xs mt-2" style={{ fontFamily: 'DM Sans, sans-serif', color: '#999' }}>
                                We'll notify you on WhatsApp when your results are ready.
                            </p>
                        </div>

                        {/* What's covered */}
                        <div className="p-6 mb-6" style={{ border: '1px solid #DDD', borderRadius: '6px' }}>
                            <h3 className="mb-5 font-semibold" style={{ fontFamily: 'DM Sans, sans-serif', fontSize: '15px', color: '#111111' }}>
                                Final questions for personalisation (2–3 minutes)
                            </h3>
                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-6">
                                {[
                                    { num: '1', label: 'Diet & Nutrition' },
                                    { num: '2', label: 'Activity & Exercise' },
                                    { num: '3', label: 'Medical History' },
                                    { num: '4', label: 'Lifestyle Habits' },
                                ].map(({ num, label }) => (
                                    <div key={num} className="text-center p-3" style={{ background: '#F4F4F4', borderRadius: '6px' }}>
                                        <div className="w-8 h-8 rounded-full flex items-center justify-center text-sm font-semibold mx-auto mb-2"
                                            style={{ background: '#111111', color: '#FFFFFF', fontFamily: 'DM Sans, sans-serif' }}>
                                            {num}
                                        </div>
                                        <p className="text-xs font-medium" style={{ fontFamily: 'DM Sans, sans-serif', color: '#111111' }}>{label}</p>
                                    </div>
                                ))}
                            </div>
                            <button
                                onClick={() => setCurrentStep(1)}
                                className="w-full py-3 text-white text-sm font-semibold flex items-center justify-center gap-2 transition"
                                style={{ background: '#111111', borderRadius: '6px', fontFamily: 'DM Sans, sans-serif' }}
                            >
                                Start my final assessment
                                <ArrowRight size={16} />
                            </button>
                        </div>
                    </div>
                )}

                {/* Progress header — shown during questionnaire */}
                {currentStep > 0 && (
                    <div className="mb-8">
                        <div className="flex justify-between items-center mb-3">
                            <span className="text-xs font-medium" style={{ fontFamily: 'DM Sans, sans-serif', color: '#999' }}>
                                Step {currentStep} of {totalSteps}
                            </span>
                            <span className="text-xs font-semibold" style={{ fontFamily: 'DM Sans, sans-serif', color: '#FF4800' }}>
                                {Math.round((currentStep / totalSteps) * 100)}%
                            </span>
                        </div>
                        <div className="w-full rounded-full overflow-hidden" style={{ background: '#DDD', height: '4px' }}>
                            <div
                                className="h-full transition-all duration-300"
                                style={{ width: `${(currentStep / totalSteps) * 100}%`, background: '#FF4800', borderRadius: '2px' }}
                            />
                        </div>
                        <div className="flex gap-1.5 mt-3">
                            {[1, 2, 3, 4, 5].map((step) => (
                                <div key={step} className="flex-1 text-center">
                                    <div
                                        className="h-1 rounded-full mb-1 transition-all"
                                        style={{ background: step <= currentStep ? '#FF4800' : '#DDD' }}
                                    />
                                    <span className="text-[10px] font-medium" style={{ fontFamily: 'DM Sans, sans-serif', color: step === currentStep ? '#111111' : '#BABABA' }}>
                                        {step === 1 && 'Nutrition'}
                                        {step === 2 && 'Activity'}
                                        {step === 3 && 'Medical'}
                                        {step === 4 && 'Lifestyle'}
                                        {step === 5 && 'Expert'}
                                    </span>
                                </div>
                            ))}
                        </div>
                    </div>
                )}

                {/* Dynamic content */}
                {currentStep > 0 && (
                    <div className="p-6 md:p-8" style={{ background: '#FFFFFF', border: '1px solid #EEE', borderRadius: '8px' }}>
                        {currentStep === 1 && <DietNutrition onNext={handleNext} initialData={savedData.diet} />}
                        {currentStep === 2 && <ActivityExercise onNext={handleNext} initialData={savedData.activity} />}
                        {currentStep === 3 && <MedicalHistory onNext={handleNext} initialData={savedData.medical} />}
                        {currentStep === 4 && <LifestyleHabits onNext={handleNext} initialData={savedData.lifestyle} />}
                        {currentStep === 5 && <ConsultationBooking onNext={handleNext} initialData={savedData.consultation} />}
                    </div>
                )}

            </div>
        </div>
    );
}
