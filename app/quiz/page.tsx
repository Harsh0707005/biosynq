'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import { QUIZ_SCREENS } from '@/lib/data/quizQuestions';
import QuizProgress from '@/components/quiz/QuizProgress';
import QuestionCard from '@/components/quiz/QuestionCard';
import MicroPrompt from '@/components/quiz/MicroPrompt';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import Header from '@/components/Header';

export default function QuizPage() {
    const router = useRouter();
    const { user } = useAuth();
    const [currentScreenIndex, setCurrentScreenIndex] = useState(0);
    const [responses, setResponses] = useState<Record<string, any>>({});
    const [loading, setLoading] = useState(false);

    // Redirect if not logged in or if quiz already completed
    useEffect(() => {
        if (!user) {
            router.push('/');
            return;
        }
        // If quiz already completed, redirect to report (not complete page)
        if (user.hasCompletedQuiz) {
            router.push('/report');
        }
    }, [user, router]);

    const currentScreen = QUIZ_SCREENS[currentScreenIndex];
    const progress = ((currentScreenIndex + 1) / QUIZ_SCREENS.length) * 100;
    const isLastScreen = currentScreenIndex === QUIZ_SCREENS.length - 1;

    // Filter questions based on conditional logic
    const visibleQuestions = currentScreen.questions.filter(question => {
        if (!question.conditional) return true;

        const { dependsOn, value } = question.conditional;
        const dependentValue = responses[dependsOn];

        if (Array.isArray(value)) {
            return value.includes(dependentValue);
        }
        return dependentValue === value;
    });

    // Check if all visible questions are answered
    const allAnswered = visibleQuestions.every(q => {
        const answer = responses[q.id];
        if (q.type === 'multi') {
            return Array.isArray(answer) && answer.length > 0;
        }
        return answer !== undefined && answer !== '';
    });

    const handleAnswer = (questionId: string, answer: any) => {
        setResponses(prev => ({
            ...prev,
            [questionId]: answer,
        }));

        // Auto-save to backend
        saveResponse(questionId, answer);
    };

    const saveResponse = async (questionId: string, answer: any) => {
        try {
            await fetch('/api/quiz/save', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    section: 'lifestyle',
                    questionId,
                    answer,
                }),
            });
        } catch (error) {
            console.error('Error saving response:', error);
        }
    };

    const handleNext = () => {
        if (currentScreenIndex < QUIZ_SCREENS.length - 1) {
            setCurrentScreenIndex(prev => prev + 1);
            window.scrollTo(0, 0);
        }
    };

    const handlePrevious = () => {
        if (currentScreenIndex > 0) {
            setCurrentScreenIndex(prev => prev - 1);
            window.scrollTo(0, 0);
        }
    };

    const handleSubmit = async () => {
        setLoading(true);
        try {
            const response = await fetch('/api/quiz/submit', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
            });

            if (response.ok) {
                // Redirect to completion page (Screen 12) which handles login if needed
                router.push('/quiz/complete');
            } else {
                console.error('Failed to submit quiz');
            }
        } catch (error) {
            console.error('Error submitting quiz:', error);
        } finally {
            setLoading(false);
        }
    };

    if (!user) return null;

    return (
        <div className="min-h-screen bg-gradient-to-br from-teal-50 via-white to-cyan-50 pt-20">
            <Header currentPage="home" />
            <div className="container mx-auto px-4 py-8 max-w-3xl">
                {/* Progress Bar */}
                <QuizProgress
                    currentStep={currentScreenIndex + 1}
                    totalSteps={QUIZ_SCREENS.length}
                    progress={progress}
                    labels={QUIZ_SCREENS.map(s => {
                        // Map internal IDs to short display titles
                        switch (s.id) {
                            case 'profile': return 'Profile';
                            case 'goal': return 'Goal';
                            case 'energy': return 'Energy';
                            case 'sleep': return 'Sleep';
                            case 'stress': return 'Stress';
                            case 'gut': return 'Gut';
                            case 'skin_hair': return 'Skin';
                            case 'immunity': return 'Immunity';
                            case 'hormonal': return 'Hormone';
                            default: return s.title.split(' ')[0];
                        }
                    })}
                />

                {/* Screen Content */}
                <div className="bg-white rounded-3xl shadow-xl p-8 mt-8">
                    {/* Title */}
                    <div className="mb-8">
                        <h1 className="text-3xl font-bold text-slate-900 mb-2">
                            {currentScreen.title}
                        </h1>
                        {currentScreen.subtitle && (
                            <p className="text-slate-600">
                                {currentScreen.subtitle}
                            </p>
                        )}
                    </div>

                    {/* Questions */}
                    <div className="space-y-8">
                        {visibleQuestions.map(question => (
                            <QuestionCard
                                key={question.id}
                                question={question}
                                value={responses[question.id]}
                                onChange={(value) => handleAnswer(question.id, value)}
                            />
                        ))}
                    </div>

                    {/* Micro Prompt */}
                    {currentScreen.microPrompt && (
                        <MicroPrompt text={currentScreen.microPrompt} />
                    )}

                    {/* Navigation */}
                    <div className="flex justify-between items-center mt-10 pt-6 border-t border-slate-200">
                        <button
                            onClick={handlePrevious}
                            disabled={currentScreenIndex === 0}
                            className="flex items-center gap-2 px-4 py-2 text-slate-600 hover:text-slate-900 disabled:opacity-50 disabled:cursor-not-allowed transition"
                        >
                            <ChevronLeft size={20} />
                            Previous
                        </button>

                        {!isLastScreen ? (
                            <button
                                onClick={handleNext}
                                disabled={!allAnswered}
                                className="flex items-center gap-2 px-8 py-3 bg-gradient-to-r from-teal-500 to-cyan-500 text-white rounded-full font-semibold shadow-lg hover:shadow-xl disabled:opacity-50 disabled:cursor-not-allowed transition"
                            >
                                Next
                                <ChevronRight size={20} />
                            </button>
                        ) : (
                            <button
                                onClick={handleSubmit}
                                disabled={!allAnswered || loading}
                                className="px-8 py-3 bg-gradient-to-r from-teal-500 to-cyan-500 text-white rounded-full font-semibold shadow-lg hover:shadow-xl disabled:opacity-50 disabled:cursor-not-allowed transition"
                            >
                                {loading ? 'Generating Report...' : 'Complete Quiz'}
                            </button>
                        )}
                    </div>
                </div>

                {/* Help Text */}
                <p className="text-center text-sm text-slate-500 mt-6">
                    Your responses are automatically saved. You can come back anytime.
                </p>
            </div>
        </div>
    );
}
