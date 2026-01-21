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
        return <div className="min-h-screen flex items-center justify-center bg-slate-50">
            <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-teal-500"></div>
        </div>;
    }

    return (
        <div className="min-h-screen bg-slate-50 py-8 md:py-12 px-4 sm:px-6">
            <div className="max-w-2xl mx-auto">
                {/* Screen 25: We're Preparing Your Final Personalized Plan */}
                {currentStep === 0 && (
                    <div className="mb-6 md:mb-8">
                        <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 mb-3 md:mb-4 text-center">
                            We're Preparing Your Final Personalized Plan
                        </h1>
                        
                        {/* Blood Test Status Indicator */}
                        <div className="bg-white rounded-xl p-3 md:p-4 mb-4 md:mb-6 shadow-md border-2 border-slate-200">
                            {bloodTestStatus.status === 'uploaded' && (
                                <div className="flex items-start gap-2 md:gap-3">
                                    <div className="w-2.5 h-2.5 md:w-3 md:h-3 bg-green-500 rounded-full shrink-0 mt-1"></div>
                                    <span className="font-semibold text-green-700 text-xs md:text-sm">Blood Report Uploaded — Analysis in Progress</span>
                                </div>
                            )}
                            {bloodTestStatus.status === 'scheduled' && (
                                <div className="flex items-start gap-2 md:gap-3">
                                    <div className="w-2.5 h-2.5 md:w-3 md:h-3 bg-yellow-500 rounded-full shrink-0 mt-1"></div>
                                    <span className="font-semibold text-yellow-700 text-xs md:text-sm">
                                        🟡 Blood Sample Collection Scheduled
                                        {bloodTestStatus.date && (
                                            <span className="text-slate-600 ml-1 md:ml-2 block sm:inline">
                                                Scheduled for: {new Date(bloodTestStatus.date).toLocaleDateString()}
                                            </span>
                                        )}
                                    </span>
                                </div>
                            )}
                            {bloodTestStatus.status === 'pending' && (
                                <div className="flex items-start gap-2 md:gap-3">
                                    <div className="w-2.5 h-2.5 md:w-3 md:h-3 bg-red-500 rounded-full shrink-0 mt-1"></div>
                                    <span className="font-semibold text-red-700 text-xs md:text-sm">
                                        🔴 Blood Test Pending — Upload your report or schedule a free home sample anytime.
                                    </span>
                                </div>
                            )}
                        </div>

                        <div className="bg-blue-50 border border-blue-200 rounded-xl p-4 md:p-6 mb-4 md:mb-6">
                            <p className="text-blue-900 font-medium mb-2 text-sm md:text-base">
                                {bloodTestStatus.status === 'uploaded' 
                                    ? 'Our Senior Nutritionist is currently reviewing your blood report.'
                                    : bloodTestStatus.status === 'scheduled'
                                    ? 'We are waiting for your home sample collection.'
                                    : 'Meanwhile, answering a few quick questions will help us fine-tune your plan with even greater accuracy.'}
                            </p>
                            {bloodTestStatus.status === 'uploaded' && (
                                <p className="text-blue-800 text-xs md:text-sm">
                                    Meanwhile, answering a few quick questions will help us fine-tune your plan with even greater accuracy.
                                </p>
                            )}
                        </div>

                        <div className="bg-slate-100 rounded-xl p-3 md:p-4 mb-4 md:mb-6">
                            <p className="text-slate-700 font-semibold mb-2 text-sm md:text-base">📅 Expected Timeline</p>
                            <p className="text-slate-600 text-xs md:text-sm">
                                Estimated time to finalize your plan: 6–12 hours after receiving your blood report & final set of questions
                            </p>
                            <p className="text-slate-500 text-[10px] md:text-xs mt-2">
                                We'll notify you on WhatsApp as soon as your results are integrated.
                            </p>
                        </div>

                        <div className="bg-white rounded-xl p-4 md:p-6 mb-4 md:mb-6 border-2 border-teal-200">
                            <h3 className="text-base md:text-lg font-bold text-slate-900 mb-3 md:mb-4">Final set of questions for hyper personalization (Takes 2–3 Minutes):</h3>
                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 md:gap-3 mb-4 md:mb-6">
                                <div className="text-center p-2 md:p-3 bg-teal-50 rounded-lg">
                                    <span className="text-xl md:text-2xl">1️⃣</span>
                                    <p className="text-[10px] md:text-sm font-medium text-slate-700 mt-1">Diet & Nutrition Patterns</p>
                                </div>
                                <div className="text-center p-2 md:p-3 bg-teal-50 rounded-lg">
                                    <span className="text-xl md:text-2xl">2️⃣</span>
                                    <p className="text-[10px] md:text-sm font-medium text-slate-700 mt-1">Activity & Exercise Routine</p>
                                </div>
                                <div className="text-center p-2 md:p-3 bg-teal-50 rounded-lg">
                                    <span className="text-xl md:text-2xl">3️⃣</span>
                                    <p className="text-[10px] md:text-sm font-medium text-slate-700 mt-1">Medical History & Safety Information</p>
                                </div>
                                <div className="text-center p-2 md:p-3 bg-teal-50 rounded-lg">
                                    <span className="text-xl md:text-2xl">4️⃣</span>
                                    <p className="text-[10px] md:text-sm font-medium text-slate-700 mt-1">Daily Lifestyle Habits</p>
                                </div>
                            </div>
                            <button
                                onClick={() => setCurrentStep(1)}
                                className="w-full py-3 md:py-4 bg-gradient-to-r from-teal-500 to-cyan-500 text-white rounded-full font-bold text-base md:text-lg shadow-lg hover:shadow-xl transition-all transform hover:-translate-y-1 flex items-center justify-center gap-2"
                            >
                                Start my final assessment
                                <ArrowRight size={18} />
                            </button>
                        </div>
                    </div>
                )}

                {/* Progress Header - Only show when started */}
                {currentStep > 0 && (
                    <div className="mb-6 md:mb-8">
                        <div className="flex flex-col md:flex-row justify-between items-center mb-4 md:mb-6">
                            <h2 className="text-lg sm:text-xl md:text-2xl font-bold text-slate-800 text-center md:text-left">
                                Final set of questions for hyper personalization (Takes 2–3 Minutes):
                            </h2>
                            <span className="text-base md:text-lg font-bold text-teal-600 bg-teal-50 px-3 md:px-4 py-1 rounded-full border border-teal-100 mt-2 md:mt-0">
                                {Math.round((currentStep / totalSteps) * 100)}% Completed
                            </span>
                        </div>
                    <div className="flex items-center justify-between relative mt-4 md:mt-6 overflow-x-auto pb-2">
                        {[1, 2, 3, 4, 5].map((step) => (
                            <div key={step} className="flex flex-col items-center z-10 w-1/5 min-w-[60px]">
                                <div className={`w-7 h-7 md:w-8 md:h-8 rounded-full flex items-center justify-center font-bold text-xs md:text-sm transition-colors ${step === currentStep ? 'bg-teal-600 text-white' :
                                    step < currentStep ? 'bg-green-500 text-white' : 'bg-slate-200 text-slate-500'
                                    }`}>
                                    {step < currentStep ? <Check size={14} /> : step}
                                </div>
                                <span className="text-[10px] md:text-xs mt-1 md:mt-2 font-bold text-slate-700 block text-center leading-tight">
                                    {step === 1 && 'Nutrition'}
                                    {step === 2 && 'Activity'}
                                    {step === 3 && 'Medical'}
                                    {step === 4 && 'Lifestyle'}
                                    {step === 5 && 'Expert'}
                                </span>
                            </div>
                        ))}
                        {/* Progress Line */}
                        <div className="absolute top-3.5 md:top-4 left-0 w-full h-0.5 bg-slate-200 -z-0">
                            <div
                                className="h-full bg-teal-500 transition-all duration-300"
                                style={{ width: `${((currentStep - 1) / (totalSteps - 1)) * 100}%` }}
                            />
                        </div>
                    </div>
                    </div>
                )}

                {/* Dynamic Content */}
                {currentStep > 0 && (
                    <div className="bg-white rounded-2xl shadow-xl p-4 sm:p-6 md:p-8 animate-fade-in">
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
