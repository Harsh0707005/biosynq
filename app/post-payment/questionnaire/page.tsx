'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowRight, Check } from 'lucide-react';

// Sub-components (inlined for now for simplicity, can be extracted)
import DietNutrition from '@/components/post-payment/DietNutrition';
import ActivityExercise from '@/components/post-payment/ActivityExercise';
import MedicalHistory from '@/components/post-payment/MedicalHistory';
import LifestyleHabits from '@/components/post-payment/LifestyleHabits';
import ConsultationBooking from '@/components/post-payment/ConsultationBooking';

export default function SecondaryQuestionnairePage() {
    const [savedData, setSavedData] = useState<Record<string, any>>({});
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        const fetchData = async () => {
            try {
                const res = await fetch('/api/secondary-quiz/get');
                const data = await res.json();
                if (data.data) {
                    setSavedData(data.data);
                }
            } catch (error) {
                console.error('Failed to load saved data', error);
            } finally {
                setLoading(false);
            }
        };
        fetchData();
    }, []);

    const router = useRouter();
    const [currentStep, setCurrentStep] = useState(1);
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
        <div className="min-h-screen bg-slate-50 py-12 px-4">
            <div className="max-w-2xl mx-auto">

                {/* Progress Header */}
                <div className="mb-8">
                    <div className="flex flex-col md:flex-row justify-between items-center mb-6">
                        <h1 className="text-2xl font-bold text-slate-800 text-center md:text-left">Detailed Health Profile</h1>
                        <span className="text-lg font-bold text-teal-600 bg-teal-50 px-4 py-1 rounded-full border border-teal-100 mt-2 md:mt-0">
                            {Math.round((currentStep / totalSteps) * 100)}% Completed
                        </span>
                    </div>
                    <div className="flex items-center justify-between relative mt-6">
                        {[1, 2, 3, 4, 5].map((step) => (
                            <div key={step} className="flex flex-col items-center z-10 w-1/5">
                                <div className={`w-8 h-8 rounded-full flex items-center justify-center font-bold text-sm transition-colors ${step === currentStep ? 'bg-teal-600 text-white' :
                                    step < currentStep ? 'bg-green-500 text-white' : 'bg-slate-200 text-slate-500'
                                    }`}>
                                    {step < currentStep ? <Check size={16} /> : step}
                                </div>
                                <span className="text-xs mt-2 font-bold text-slate-700 block text-center leading-tight">
                                    {step === 1 && 'Nutrition'}
                                    {step === 2 && 'Activity'}
                                    {step === 3 && 'Medical'}
                                    {step === 4 && 'Lifestyle'}
                                    {step === 5 && 'Expert'}
                                </span>
                            </div>
                        ))}
                        {/* Progress Line */}
                        <div className="absolute top-4 left-0 w-full h-0.5 bg-slate-200 -z-0">
                            <div
                                className="h-full bg-teal-500 transition-all duration-300"
                                style={{ width: `${((currentStep - 1) / (totalSteps - 1)) * 100}%` }}
                            />
                        </div>
                    </div>
                </div>

                {/* Dynamic Content */}
                <div className="bg-white rounded-2xl shadow-xl p-8 animate-fade-in">
                    {currentStep === 1 && <DietNutrition onNext={handleNext} initialData={savedData.diet} />}
                    {currentStep === 2 && <ActivityExercise onNext={handleNext} initialData={savedData.activity} />}
                    {currentStep === 3 && <MedicalHistory onNext={handleNext} initialData={savedData.medical} />}
                    {currentStep === 4 && <LifestyleHabits onNext={handleNext} initialData={savedData.lifestyle} />}
                    {currentStep === 5 && <ConsultationBooking onNext={handleNext} initialData={savedData.consultation} />}
                </div>

            </div>
        </div>
    );
}
