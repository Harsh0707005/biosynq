'use client';

import { useState } from 'react';
import { ChevronLeft, ChevronRight, Check } from 'lucide-react';
import { ONBOARDING_QUESTIONS } from '@/lib/data/onboardingQuestions';

interface OnboardingModalProps {
    isOpen: boolean;
    onComplete: (responses: Record<string, string>) => void;
}

export default function OnboardingModal({ isOpen, onComplete }: OnboardingModalProps) {
    const [currentStep, setCurrentStep] = useState(0);
    const [responses, setResponses] = useState<Record<string, string>>({});
    const [loading, setLoading] = useState(false);

    if (!isOpen) return null;

    const currentQuestion = ONBOARDING_QUESTIONS[currentStep];
    const progress = ((currentStep + 1) / ONBOARDING_QUESTIONS.length) * 100;
    const isLastQuestion = currentStep === ONBOARDING_QUESTIONS.length - 1;
    const hasAnswer = !!responses[currentQuestion.id];

    const handleSelectOption = (option: string) => {
        setResponses((prev) => ({ ...prev, [currentQuestion.id]: option }));
    };

    const handleNext = () => {
        if (currentStep < ONBOARDING_QUESTIONS.length - 1) {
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
        <div className="fixed inset-0 flex justify-center items-center z-[3000]" style={{ background: 'rgba(0,0,0,0.5)' }}>
            <div className="w-full max-w-lg bg-white p-8 relative mx-4" style={{ borderRadius: '8px', border: '1px solid #EEE' }}>
                {/* Header */}
                <div className="mb-5">
                    <h2 className="text-2xl mb-1" style={{ fontFamily: 'DM Serif Display, Georgia, serif', color: '#111111' }}>
                        Complete Your Health Profile
                    </h2>
                    <p className="text-sm" style={{ fontFamily: 'DM Sans, sans-serif', color: '#666' }}>
                        Help us personalise your Uveraa experience
                    </p>
                </div>

                {/* Progress */}
                <div className="mb-7">
                    <div className="flex justify-between items-center mb-2">
                        <span className="text-xs" style={{ fontFamily: 'DM Sans, sans-serif', color: '#999' }}>
                            Question {currentStep + 1} of {ONBOARDING_QUESTIONS.length}
                        </span>
                        <span className="text-xs font-semibold" style={{ fontFamily: 'DM Sans, sans-serif', color: '#FF4800' }}>
                            {Math.round(progress)}%
                        </span>
                    </div>
                    <div className="w-full rounded-full overflow-hidden" style={{ background: '#DDD', height: '4px' }}>
                        <div
                            className="h-full transition-all duration-300"
                            style={{ width: `${progress}%`, background: '#FF4800', borderRadius: '2px' }}
                        />
                    </div>
                </div>

                {/* Question */}
                <div className="mb-7">
                    <h3 className="text-base font-semibold mb-5" style={{ fontFamily: 'DM Sans, sans-serif', color: '#111111' }}>
                        {currentQuestion.question}
                    </h3>

                    <div className="flex flex-col gap-2">
                        {currentQuestion.options.map((option) => (
                            <button
                                key={option}
                                onClick={() => handleSelectOption(option)}
                                className="px-4 py-3 text-left transition-all bg-white"
                                style={responses[currentQuestion.id] === option
                                    ? { border: '2px solid #FF4800', borderRadius: '6px', background: '#FFF5F0' }
                                    : { border: '2px solid #CCC', borderRadius: '6px' }}
                            >
                                <div className="flex items-center justify-between">
                                    <span className="text-sm font-medium" style={{ fontFamily: 'DM Sans, sans-serif', color: '#111111' }}>{option}</span>
                                    {responses[currentQuestion.id] === option && (
                                        <div className="w-5 h-5 rounded-full flex items-center justify-center flex-shrink-0" style={{ background: '#FF4800' }}>
                                            <Check className="w-3 h-3 text-white" />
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
                        className="flex items-center gap-1.5 px-3 py-2 text-sm font-medium transition disabled:opacity-40 disabled:cursor-not-allowed"
                        style={{ fontFamily: 'DM Sans, sans-serif', color: '#666' }}
                    >
                        <ChevronLeft size={16} />
                        Previous
                    </button>

                    {!isLastQuestion ? (
                        <button
                            onClick={handleNext}
                            disabled={!hasAnswer}
                            className="flex items-center gap-1.5 px-6 py-2.5 text-sm font-semibold text-white transition disabled:opacity-40 disabled:cursor-not-allowed"
                            style={{ background: '#111111', borderRadius: '6px', fontFamily: 'DM Sans, sans-serif' }}
                        >
                            Next
                            <ChevronRight size={16} />
                        </button>
                    ) : (
                        <button
                            onClick={handleSubmit}
                            disabled={!hasAnswer || loading}
                            className="px-6 py-2.5 text-sm font-semibold text-white transition disabled:opacity-40 disabled:cursor-not-allowed"
                            style={{ background: '#111111', borderRadius: '6px', fontFamily: 'DM Sans, sans-serif' }}
                        >
                            {loading ? 'Submitting...' : 'Complete Profile'}
                        </button>
                    )}
                </div>

                <p className="text-xs text-center mt-5" style={{ fontFamily: 'DM Sans, sans-serif', color: '#999' }}>
                    Your responses help us provide personalised health insights
                </p>
            </div>
        </div>
    );
}
