'use client';

import { useState } from 'react';
import { X, ChevronLeft, ChevronRight } from 'lucide-react';

interface Question {
    id: string;
    question: string;
    options: string[];
}

interface OnboardingModalProps {
    isOpen: boolean;
    onComplete: (responses: Record<string, string>) => void;
}

const QUESTIONS: Question[] = [
    {
        id: 'gender',
        question: 'What is your gender?',
        options: ['Male', 'Female', 'Other', 'Prefer not to say'],
    },
    {
        id: 'age',
        question: 'What is your age group?',
        options: ['18-25', '26-35', '36-45', '46-55', '56+'],
    },
    {
        id: 'healthConcern',
        question: 'What is your primary health concern?',
        options: ['General Wellness', 'Weight Management', 'Chronic Condition', 'Mental Health', 'Other'],
    },
    {
        id: 'medicalConditions',
        question: 'Do you have any existing medical conditions?',
        options: ['Diabetes', 'Hypertension', 'Heart Disease', 'Thyroid', 'None', 'Other'],
    },
    {
        id: 'medications',
        question: 'Are you currently taking any medications?',
        options: ['Yes', 'No'],
    },
    {
        id: 'healthRating',
        question: 'How would you rate your current health?',
        options: ['Excellent', 'Good', 'Fair', 'Poor'],
    },
    {
        id: 'exercise',
        question: 'How often do you exercise?',
        options: ['Daily', '3-4 times/week', '1-2 times/week', 'Rarely', 'Never'],
    },
    {
        id: 'diet',
        question: 'How would you describe your diet?',
        options: ['Very Healthy', 'Moderately Healthy', 'Average', 'Unhealthy'],
    },
    {
        id: 'lifestyle',
        question: 'Do you smoke or consume alcohol?',
        options: ['Neither', 'Smoke Only', 'Alcohol Only', 'Both'],
    },
    {
        id: 'goal',
        question: 'What is your primary goal with MediPortal?',
        options: ['Track Health', 'Get AI Insights', 'Upload Reports', 'Consult Doctors', 'All of the above'],
    },
];

export default function OnboardingModal({ isOpen, onComplete }: OnboardingModalProps) {
    const [currentStep, setCurrentStep] = useState(0);
    const [responses, setResponses] = useState<Record<string, string>>({});
    const [loading, setLoading] = useState(false);

    if (!isOpen) return null;

    const currentQuestion = QUESTIONS[currentStep];
    const progress = ((currentStep + 1) / QUESTIONS.length) * 100;
    const isLastQuestion = currentStep === QUESTIONS.length - 1;
    const hasAnswer = !!responses[currentQuestion.id];

    const handleSelectOption = (option: string) => {
        setResponses((prev) => ({
            ...prev,
            [currentQuestion.id]: option,
        }));
    };

    const handleNext = () => {
        if (currentStep < QUESTIONS.length - 1) {
            setCurrentStep(currentStep + 1);
        }
    };

    const handlePrevious = () => {
        if (currentStep > 0) {
            setCurrentStep(currentStep - 1);
        }
    };

    const handleSubmit = async () => {
        setLoading(true);
        try {
            await onComplete(responses);
        } catch (error) {
            console.error('Error submitting questionnaire:', error);
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="fixed inset-0 bg-slate-900/70 backdrop-blur-sm flex justify-center items-center z-[3000]">
            <div className="w-full max-w-2xl bg-white rounded-3xl p-8 shadow-2xl relative mx-4">
                {/* Header */}
                <div className="mb-6">
                    <h2 className="text-2xl font-bold text-slate-900 mb-2">
                        Complete Your Health Profile
                    </h2>
                    <p className="text-sm text-slate-600">
                        Help us personalize your MediPortal experience
                    </p>
                </div>

                {/* Progress Bar */}
                <div className="mb-8">
                    <div className="flex justify-between items-center mb-2">
                        <span className="text-sm font-medium text-slate-600">
                            Question {currentStep + 1} of {QUESTIONS.length}
                        </span>
                        <span className="text-sm font-medium text-teal-600">
                            {Math.round(progress)}%
                        </span>
                    </div>
                    <div className="w-full h-2 bg-slate-200 rounded-full overflow-hidden">
                        <div
                            className="h-full bg-gradient-to-r from-teal-500 to-cyan-500 transition-all duration-300"
                            style={{ width: `${progress}%` }}
                        />
                    </div>
                </div>

                {/* Question */}
                <div className="mb-8">
                    <h3 className="text-xl font-semibold text-slate-900 mb-6">
                        {currentQuestion.question}
                    </h3>

                    {/* Options */}
                    <div className="grid grid-cols-1 gap-3">
                        {currentQuestion.options.map((option) => (
                            <button
                                key={option}
                                onClick={() => handleSelectOption(option)}
                                className={`p-4 rounded-xl border-2 text-left transition-all ${responses[currentQuestion.id] === option
                                        ? 'border-teal-500 bg-teal-50 text-teal-900'
                                        : 'border-slate-200 hover:border-teal-300 hover:bg-slate-50'
                                    }`}
                            >
                                <div className="flex items-center justify-between">
                                    <span className="font-medium">{option}</span>
                                    {responses[currentQuestion.id] === option && (
                                        <div className="w-6 h-6 bg-teal-500 rounded-full flex items-center justify-center">
                                            <svg className="w-4 h-4 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                                            </svg>
                                        </div>
                                    )}
                                </div>
                            </button>
                        ))}
                    </div>
                </div>

                {/* Navigation */}
                <div className="flex justify-between items-center">
                    <button
                        onClick={handlePrevious}
                        disabled={currentStep === 0}
                        className="flex items-center gap-2 px-4 py-2 text-slate-600 hover:text-slate-900 disabled:opacity-50 disabled:cursor-not-allowed transition"
                    >
                        <ChevronLeft size={20} />
                        Previous
                    </button>

                    {!isLastQuestion ? (
                        <button
                            onClick={handleNext}
                            disabled={!hasAnswer}
                            className="flex items-center gap-2 px-6 py-3 bg-gradient-to-r from-teal-500 to-cyan-500 text-white rounded-full font-semibold shadow-lg hover:shadow-xl disabled:opacity-50 disabled:cursor-not-allowed transition"
                        >
                            Next
                            <ChevronRight size={20} />
                        </button>
                    ) : (
                        <button
                            onClick={handleSubmit}
                            disabled={!hasAnswer || loading}
                            className="px-8 py-3 bg-gradient-to-r from-teal-500 to-cyan-500 text-white rounded-full font-semibold shadow-lg hover:shadow-xl disabled:opacity-50 disabled:cursor-not-allowed transition"
                        >
                            {loading ? 'Submitting...' : 'Complete Profile'}
                        </button>
                    )}
                </div>

                {/* Note */}
                <p className="text-xs text-center text-slate-500 mt-6">
                    Your responses help us provide personalized health insights
                </p>
            </div>
        </div>
    );
}
