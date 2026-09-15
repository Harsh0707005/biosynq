'use client';

import { useState, useEffect, useCallback, useRef, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import {
    QUIZ_MASTER_GROUP_LABELS,
    getQuizMasterGroupIndex,
} from '@/lib/data/quizQuestions';
import type { QuizScreen } from '@/lib/types/quiz';
import QuizProgress from '@/components/quiz/QuizProgress';
import QuestionCard from '@/components/quiz/QuestionCard';
import MicroPrompt from '@/components/quiz/MicroPrompt';
import QuizMilestoneNudge from '@/components/quiz/QuizMilestoneNudge';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import Header from '@/components/Header';
import {
    getQuizProgressMilestone,
    MILESTONE_NUDGE_PERCENT,
} from '@/lib/quiz/progressMilestones';
import {
    markMilestoneNudgeShown,
    shouldShowMilestoneNudge,
    syncQuizMilestoneTracking,
} from '@/lib/analytics/trackQuizMilestone';
import {
    getQuizScreensForPart,
    PART1_COMPLETE_PATH,
} from '@/lib/quiz/quizParts';

// "None" sentinel values used in multi-select questions
const NONE_VALUES = ['None of the above', 'None of these'];
const QUIZ_PROGRESS_QUESTION_ID = '__lifestyle_progress__';
const QUIZ_PROGRESS_PART2_QUESTION_ID = '__lifestyle_progress_part2__';

/**
 * Returns true when a conditional with a magic sentinel value is satisfied.
 *   __any_stress__   → any stress symptom selected (not "None of the above")
 *   __any_concern__  → any concern selected in a multi-select (not "None of these")
 *   __any_condition__ → any medical condition selected (not "None of the above" / "Other")
 *   __includes_other__ → multi-select includes "Other" (free-text follow-up)
 */
function evaluateSpecialConditional(sentinel: string, dependentValue: any): boolean {
    if (!Array.isArray(dependentValue) || dependentValue.length === 0) return false;

    if (sentinel === '__any_stress__') {
        return dependentValue.some((v: string) => !NONE_VALUES.includes(v));
    }
    if (sentinel === '__any_concern__') {
        return dependentValue.some((v: string) => !NONE_VALUES.includes(v));
    }
    if (sentinel === '__includes_other__') {
        return dependentValue.includes('Other');
    }
    if (sentinel === '__any_condition__') {
        return dependentValue.some(
            (v: string) => !NONE_VALUES.includes(v) && v !== 'Other'
        );
    }
    return false;
}

export function QuizPageClient() {
    const router = useRouter();
    const searchParams = useSearchParams();
    const { user, login } = useAuth();
    const quizPart: 1 | 2 = searchParams.get('part') === '2' ? 2 : 1;
    const progressQuestionId =
        quizPart === 2 ? QUIZ_PROGRESS_PART2_QUESTION_ID : QUIZ_PROGRESS_QUESTION_ID;

    const [currentScreenIndex, setCurrentScreenIndex] = useState(0);
    const [responses, setResponses] = useState<Record<string, any>>({});
    const [loading, setLoading] = useState(false);
    const [restoringFromServer, setRestoringFromServer] = useState(false);
    const [part2AccessChecked, setPart2AccessChecked] = useState(quizPart !== 2);
    const [quizScreens, setQuizScreens] = useState<QuizScreen[]>(() =>
        getQuizScreensForPart(quizPart),
    );
    const [nudgePercent, setNudgePercent] = useState<number | null>(null);
    const [invalidQuestionIds, setInvalidQuestionIds] = useState<Set<string>>(new Set());
    const prevMilestoneRef = useRef<number | null>(null);
    const dismissNudge = useCallback(() => setNudgePercent(null), []);

    const shouldSkipQuestion = (questionId: string): boolean => {
        if (!user) return false;

        if (questionId === 'name') return !!user.name;
        if (questionId === 'age') return user.age !== undefined && user.age !== null;
        if (questionId === 'gender') return !!user.gender;

        // V2 funnel: OTP login already captures mobile, and the UI should not ask WhatsApp.
        if (questionId === 'whatsapp') return true;

        // V2 funnel: primary goal is captured before the quiz starts.
        if (questionId === 'goals') return true;

        return false;
    };

    // Load Part screens (config overlay) + localStorage answers
    useEffect(() => {
        setQuizScreens(getQuizScreensForPart(quizPart));
        setCurrentScreenIndex(0);

        fetch('/api/questionnaire/config')
            .then((r) => (r.ok ? r.json() : null))
            .then((data) => {
                if (Array.isArray(data?.screens) && data.screens.length > 0) {
                    setQuizScreens(getQuizScreensForPart(quizPart, data.screens as QuizScreen[]));
                }
            })
            .catch(() => {});

        const savedResponses = localStorage.getItem('quiz_responses');
        if (savedResponses) {
            try {
                const parsed = JSON.parse(savedResponses);
                setResponses(parsed);
            } catch (error) {
                console.error('Error loading saved responses:', error);
            }
        }
    }, [quizPart]);

    // Prefill known values for logged-in users (supports conditional questions)
    useEffect(() => {
        if (!user) return;

        setResponses((prev) => ({
            ...prev,
            ...(user.name ? { name: user.name } : {}),
            ...(user.age !== undefined && user.age !== null ? { age: user.age } : {}),
            ...(user.gender ? { gender: user.gender } : {}),
        }));
    }, [user]);

    // Restore saved questionnaire answers + step from DB for logged-in users.
    useEffect(() => {
        if (!user || user.hasCompletedQuiz) return;
        if (quizPart === 1 && user.hasCompletedQuizPart1) return;
        if (quizPart === 2 && user.hasCompletedQuizPart2) return;

        let cancelled = false;
        const restoreFromServer = async () => {
            setRestoringFromServer(true);
            try {
                const res = await fetch('/api/dashboard');
                if (!res.ok || cancelled) return;

                const dash = await res.json();
                const saved = (dash?.quizResponses ?? {}) as Record<string, any>;
                if (!saved || typeof saved !== 'object') return;

                setResponses((prev) => ({ ...saved, ...prev }));

                const progress = saved[progressQuestionId];
                const rawIndex =
                    typeof progress === 'number'
                        ? progress
                        : typeof progress?.screenIndex === 'number'
                            ? progress.screenIndex
                            : null;

                if (rawIndex !== null) {
                    const nextIndex = Math.max(0, Math.floor(rawIndex));
                    setCurrentScreenIndex(nextIndex);
                }
            } catch (error) {
                console.error('Error restoring quiz progress:', error);
            } finally {
                if (!cancelled) {
                    setRestoringFromServer(false);
                }
            }
        };

        restoreFromServer();
        return () => {
            cancelled = true;
        };
    }, [user, quizPart, progressQuestionId]);

    // Part 2 requires a paid (non-pending/failed) order
    useEffect(() => {
        if (quizPart !== 2) {
            setPart2AccessChecked(true);
            return;
        }
        if (!user) {
            setPart2AccessChecked(false);
            router.push('/quiz');
            return;
        }

        let cancelled = false;
        const checkPayment = async () => {
            try {
                const res = await fetch('/api/dashboard');
                if (!res.ok) {
                    if (!cancelled) router.push(PART1_COMPLETE_PATH);
                    return;
                }
                const dash = await res.json();
                const orders = Array.isArray(dash?.orders) ? dash.orders : [];
                const hasPaid = orders.some(
                    (o: { status?: string }) =>
                        o?.status && !['pending', 'failed'].includes(o.status),
                );
                if (!hasPaid) {
                    if (!cancelled) router.push(PART1_COMPLETE_PATH);
                    return;
                }
                if (!cancelled) setPart2AccessChecked(true);
            } catch {
                if (!cancelled) router.push(PART1_COMPLETE_PATH);
            }
        };
        checkPayment();
        return () => {
            cancelled = true;
        };
    }, [quizPart, user, router]);

    // Redirect when the relevant quiz part (or full quiz) is already done
    useEffect(() => {
        if (!user) return;

        if (user.hasCompletedQuiz) {
            fetch('/api/report/latest')
                .then((res) => {
                    if (res.ok) router.push('/report');
                    else router.push('/dashboard');
                })
                .catch(() => router.push('/dashboard'));
            return;
        }

        if (quizPart === 1 && user.hasCompletedQuizPart1) {
            router.push(PART1_COMPLETE_PATH);
            return;
        }

        if (quizPart === 2 && user.hasCompletedQuizPart2) {
            router.push('/dashboard');
        }
    }, [user, quizPart, router]);

    const effectiveScreens = quizScreens.map((screen) => ({
        ...screen,
        questions: screen.questions.filter((q) => !shouldSkipQuestion(q.id)),
    })).filter((screen) => screen.questions.length > 0);

    const safeScreenIndex =
        currentScreenIndex >= effectiveScreens.length
            ? Math.max(0, effectiveScreens.length - 1)
            : currentScreenIndex;

    const currentScreen = effectiveScreens[safeScreenIndex];
    const progress = effectiveScreens.length
        ? ((safeScreenIndex + 1) / effectiveScreens.length) * 100
        : 100;
    const isLastScreen = safeScreenIndex === effectiveScreens.length - 1;
    const progressMilestone = getQuizProgressMilestone(progress);

    // URL slug + Meta Pixel at each 10% milestone; 50% encouragement nudge.
    useEffect(() => {
        if (effectiveScreens.length === 0 || restoringFromServer) return;

        syncQuizMilestoneTracking(progressMilestone);

        const prev = prevMilestoneRef.current;
        if (
            progressMilestone === MILESTONE_NUDGE_PERCENT &&
            prev != null &&
            prev < MILESTONE_NUDGE_PERCENT &&
            shouldShowMilestoneNudge(progressMilestone)
        ) {
            markMilestoneNudgeShown(progressMilestone);
            setNudgePercent(progressMilestone);
        }
        prevMilestoneRef.current = progressMilestone;
    }, [progressMilestone, effectiveScreens.length, restoringFromServer]);

    // Filter questions based on conditional logic (supports special sentinels)
    const visibleQuestions = (currentScreen?.questions ?? []).filter(question => {
        if (!question.conditional) return true;

        const { dependsOn, value } = question.conditional;
        const dependentValue = responses[dependsOn];

        // Handle special sentinel values for dynamic follow-ups
        if (typeof value === 'string' && value.startsWith('__')) {
            return evaluateSpecialConditional(value, dependentValue);
        }

        if (Array.isArray(value)) {
            if (Array.isArray(dependentValue)) {
                // multi-select dependent: show if any dependent value matches
                return dependentValue.some((v: string) => value.includes(v));
            }
            return value.includes(dependentValue);
        }
        if (Array.isArray(dependentValue)) {
            return dependentValue.includes(value);
        }
        if (question.id === 'medicationDetails') {
            // Do not ask medication details when no diagnosed condition is selected.
            const hasAnyCondition = evaluateSpecialConditional(
                '__any_condition__',
                responses.diagnosedConditions
            );
            return hasAnyCondition && dependentValue === value;
        }
        return dependentValue === value;
    }).map(question => {
        if (question.id === 'breakoutTiming' && responses.gender !== 'Female' && question.options) {
            return {
                ...question,
                options: question.options.filter(option => option !== 'Around menstrual cycle'),
            };
        }
        return question;
    });

    // Per-question validity check (also used to highlight & scroll to unanswered questions)
    const isQuestionAnswered = (q: QuizScreen['questions'][number]): boolean => {
        if (q.optional) {
            return true;
        }
        const answer = responses[q.id];

        if (q.type === 'multi') {
            if (Array.isArray(answer)) return answer.length > 0;
            return typeof answer === 'string' && answer.trim().length > 0;
        }

        if (q.type === 'height' || q.type === 'waist') {
            return answer &&
                   typeof answer === 'object' &&
                   answer.value !== undefined &&
                   answer.value !== null &&
                   answer.value !== '' &&
                   !isNaN(Number(answer.value)) &&
                   answer.unit !== undefined &&
                   answer.unit !== null &&
                   answer.unit !== '';
        }

        if (q.type === 'number') {
            return answer !== undefined &&
                   answer !== null &&
                   answer !== '' &&
                   !isNaN(Number(answer));
        }

        if (q.type === 'text') {
            if (Array.isArray(answer)) {
                return answer.length > 0 && answer.some((entry) => String(entry).trim().length > 0);
            }
            return answer !== undefined &&
                   answer !== null &&
                   answer !== '' &&
                   String(answer).trim().length > 0;
        }

        if (q.type === 'single') {
            return answer !== undefined && answer !== null && answer !== '';
        }

        if (q.type === 'goals') {
            return answer &&
                   typeof answer === 'object' &&
                   Array.isArray(answer.primary_goals) &&
                   answer.primary_goals.length > 0;
        }

        return answer !== undefined && answer !== null && answer !== '';
    };

    // Validates the current screen; if anything is unanswered, marks it invalid
    // and scrolls to the first offending question instead of blocking silently.
    const validateCurrentScreen = (): boolean => {
        const unanswered = visibleQuestions.filter(q => !isQuestionAnswered(q));

        if (unanswered.length === 0) {
            setInvalidQuestionIds(new Set());
            return true;
        }

        setInvalidQuestionIds(new Set(unanswered.map(q => q.id)));
        document
            .getElementById(`question-${unanswered[0].id}`)
            ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        return false;
    };

    const handleAnswer = (questionId: string, answer: any) => {
        const updatedResponses: Record<string, any> = {
            ...responses,
            [questionId]: answer,
        };

        // Keep "Other details" in sync with the multi-select state.
        if (questionId === 'currentSupplements') {
            const selectedSupplements = Array.isArray(answer) ? answer : [];
            if (!selectedSupplements.includes('Other')) {
                delete updatedResponses.currentSupplementsOtherDetails;
            }
        }
        setResponses(updatedResponses);

        localStorage.setItem('quiz_responses', JSON.stringify(updatedResponses));

        if (invalidQuestionIds.has(questionId)) {
            setInvalidQuestionIds(prev => {
                const next = new Set(prev);
                next.delete(questionId);
                return next;
            });
        }

        if (user) {
        saveResponse(questionId, answer);
        }
    };

    const saveResponse = async (questionId: string, answer: any) => {
        if (!user) return;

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

    const persistCurrentScreenCheckpoint = async (nextScreenIndex: number) => {
        if (!user) return;
        if (!currentScreen) return;

        // Persist only visible questions from this screen as a page-level checkpoint.
        const saveTasks: Promise<void>[] = [];
        for (const q of visibleQuestions) {
            const answer = responses[q.id];
            if (
                answer === undefined ||
                answer === null ||
                answer === '' ||
                (Array.isArray(answer) && answer.length === 0)
            ) continue;
            saveTasks.push(saveResponse(q.id, answer));
        }
        await Promise.all(saveTasks);

        await saveResponse(progressQuestionId, { screenIndex: nextScreenIndex });
    };

    const handleNext = () => {
        if (!validateCurrentScreen()) return;

        if (safeScreenIndex < effectiveScreens.length - 1) {
            const nextIndex = safeScreenIndex + 1;
            // Move immediately for snappy UX; persist checkpoint in background.
            setCurrentScreenIndex(nextIndex);
            window.scrollTo(0, 0);
            persistCurrentScreenCheckpoint(nextIndex).catch((error) => {
                console.error('Error saving page checkpoint:', error);
            });
        }
    };

    const handlePrevious = () => {
        if (safeScreenIndex > 0) {
            setInvalidQuestionIds(new Set());
            setCurrentScreenIndex(prev => prev - 1);
            window.scrollTo(0, 0);
        }
    };

    const handleSubmit = async () => {
        if (!validateCurrentScreen()) return;

        setLoading(true);
        try {
            localStorage.setItem('quiz_responses', JSON.stringify(responses));

            // Persist visible answers before completing
            await persistCurrentScreenCheckpoint(safeScreenIndex);

            if (quizPart === 1) {
                localStorage.setItem('quiz_part1_completed', 'true');

                if (user) {
                    await saveResponse(progressQuestionId, {
                        screenIndex: safeScreenIndex,
                        completed: true,
                        part: 1,
                    });
                    const completeResp = await fetch('/api/quiz/complete-part', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ part: 1 }),
                    });
                    if (!completeResp.ok) {
                        throw new Error('Failed to save Part 1 completion.');
                    }
                    login({ ...user, hasCompletedQuizPart1: true });
                }

                router.push(PART1_COMPLETE_PATH);
                return;
            }

            // Part 2 — full assessment attach (requires login + payment gate already passed)
            localStorage.setItem('quiz_completed', 'true');

            if (user) {
                const savedResponses = localStorage.getItem('quiz_responses');
                const parsedResponses = savedResponses ? JSON.parse(savedResponses) : responses;

                const scoreResp = await fetch('/api/assessment/score', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ responses: parsedResponses }),
                });
                if (!scoreResp.ok) {
                    throw new Error('Failed to generate preliminary report. Please try again.');
                }
                const scoreData = await scoreResp.json();
                const assessmentId = scoreData?.assessmentId;
                if (!assessmentId) {
                    throw new Error('Failed to generate preliminary report. Please try again.');
                }

                const attachResp = await fetch('/api/assessment/attach', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ assessmentId }),
                });
                if (!attachResp.ok) {
                    throw new Error('Failed to save preliminary report. Please try again.');
                }

                await fetch('/api/quiz/complete-part', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ part: 2 }),
                });

                login({
                    ...user,
                    hasCompletedQuizPart2: true,
                    hasCompletedQuiz: true,
                });
                localStorage.removeItem('quiz_responses');
                localStorage.removeItem('quiz_completed');
                await saveResponse(progressQuestionId, {
                    screenIndex: safeScreenIndex,
                    completed: true,
                    part: 2,
                });

                router.push('/quiz/complete/funnel-analysis-report-generated');
                return;
            }

            router.push('/quiz/complete');
        } catch (error) {
            console.error('Error submitting quiz:', error);
            if (quizPart === 1) {
                router.push(PART1_COMPLETE_PATH);
            } else {
                router.push('/quiz/complete');
            }
        } finally {
            setLoading(false);
        }
    };

    const activeMasterGroupIndex = currentScreen
        ? getQuizMasterGroupIndex(currentScreen.id)
        : 0;

    const jumpToMasterGroup = (groupIndex: number) => {
        const idx = effectiveScreens.findIndex((s) => getQuizMasterGroupIndex(s.id) === groupIndex);
        if (idx < 0) return;
        setInvalidQuestionIds(new Set());
        setCurrentScreenIndex(idx);
        window.scrollTo(0, 0);
        persistCurrentScreenCheckpoint(idx).catch((error) => {
            console.error('Error saving page checkpoint:', error);
        });
    };

    return (
        <div className="min-h-screen pt-20" style={{ background: '#FFFFFF' }}>
            <Header currentPage="home" />
            {(!currentScreen || (quizPart === 2 && !part2AccessChecked)) ? (
                <div className="mx-auto px-4 sm:px-6 py-16 text-center" style={{ maxWidth: '780px' }}>
                    <p style={{ fontFamily: 'DM Sans, sans-serif', color: '#666' }}>
                        {quizPart === 2 ? 'Checking access…' : 'Loading…'}
                    </p>
                </div>
            ) : (
            <>
            {nudgePercent != null && (
                <QuizMilestoneNudge
                    percent={nudgePercent}
                    message="Great Work! You're 50% Done"
                    onDismiss={dismissNudge}
                />
            )}
            <div
                className="mx-auto px-4 sm:px-6 py-8"
                style={{
                    maxWidth: '780px',
                    paddingBottom: 'calc(9rem + env(safe-area-inset-bottom, 0px))',
                }}
            >
                {/* Progress */}
                <QuizProgress
                    currentStep={safeScreenIndex + 1}
                    totalSteps={effectiveScreens.length || 1}
                    progress={progress}
                    masterGroupLabels={[...QUIZ_MASTER_GROUP_LABELS]}
                    activeMasterGroupIndex={activeMasterGroupIndex}
                    onMasterGroupClick={jumpToMasterGroup}
                />

                {/* Screen Content */}
                <div className="bg-white mt-8 p-6 md:p-10" style={{ border: '1px solid #EEE', borderRadius: '8px' }}>
                    {/* Title */}
                    <div className="mb-7">
                        <h1 className="mb-2" style={{ fontFamily: 'DM Serif Display, Georgia, serif', fontSize: '28px', color: '#111111', lineHeight: 1.2 }}>
                            {currentScreen.title}
                        </h1>
                        {currentScreen.subtitle && (
                            <p className="text-sm" style={{ fontFamily: 'DM Sans, sans-serif', color: '#666' }}>
                                {currentScreen.subtitle}
                            </p>
                        )}
                    </div>

                    {/* Questions */}
                    <div className="space-y-7">
                        {visibleQuestions.map(question => (
                            <QuestionCard
                                key={question.id}
                                question={question}
                                value={responses[question.id]}
                                onChange={(value) => handleAnswer(question.id, value)}
                                error={invalidQuestionIds.has(question.id)}
                            />
                        ))}
                    </div>

                    {/* Micro Prompt */}
                    {currentScreen.microPrompt && (
                        <MicroPrompt text={currentScreen.microPrompt} />
                    )}
                </div>

                {/* Help Text */}
                <p className="text-center text-xs mt-4 px-2" style={{ fontFamily: 'DM Sans, sans-serif', color: '#999' }}>
                    {user
                        ? 'Your responses are automatically saved. You can come back anytime.'
                        : 'Your responses are saved locally. Login after completing to save permanently.'
                    }
                </p>
            </div>

            {/* Sticky bottom navigation */}
            <div
                className="fixed bottom-0 left-0 right-0 z-40 border-t"
                style={{
                    background: 'rgba(255,255,255,0.95)',
                    borderColor: '#EEE',
                    backdropFilter: 'blur(8px)',
                    paddingBottom: 'max(12px, env(safe-area-inset-bottom, 0px))',
                }}
            >
                <div className="mx-auto px-4 sm:px-6 pt-3" style={{ maxWidth: '780px' }}>
                    <div className="flex flex-row items-center justify-between gap-3">
                        <button
                            type="button"
                            onClick={handlePrevious}
                            disabled={safeScreenIndex === 0}
                            className="flex shrink-0 items-center gap-1.5 px-3 py-2.5 text-sm font-medium disabled:opacity-40 disabled:cursor-not-allowed transition"
                            style={{ fontFamily: 'DM Sans, sans-serif', color: '#666' }}
                        >
                            <ChevronLeft size={16} />
                            Previous
                        </button>

                        {!isLastScreen ? (
                            <div className="flex flex-col items-end gap-1.5">
                                {invalidQuestionIds.size > 0 && (
                                    <p className="text-[11px] font-medium text-right" style={{ color: '#DC2626', fontFamily: 'DM Sans, sans-serif' }}>
                                        Please answer the highlighted question{invalidQuestionIds.size > 1 ? 's' : ''}
                                    </p>
                                )}
                                <button
                                    type="button"
                                    onClick={handleNext}
                                    disabled={restoringFromServer}
                                    className="flex items-center gap-1.5 px-6 py-2.5 text-white text-sm font-semibold disabled:opacity-40 disabled:cursor-not-allowed transition"
                                    style={{ background: '#111111', borderRadius: '6px', fontFamily: 'DM Sans, sans-serif' }}
                                >
                                    Next
                                    <ChevronRight size={16} />
                                </button>
                            </div>
                        ) : (
                            <div className="flex flex-col items-end gap-1.5">
                                {invalidQuestionIds.size > 0 && (
                                    <p className="text-[11px] font-medium text-right" style={{ color: '#DC2626', fontFamily: 'DM Sans, sans-serif' }}>
                                        Please answer the highlighted question{invalidQuestionIds.size > 1 ? 's' : ''}
                                    </p>
                                )}
                                <button
                                    type="button"
                                    onClick={handleSubmit}
                                    disabled={loading}
                                    className="px-6 py-2.5 text-white text-sm font-semibold disabled:opacity-40 disabled:cursor-not-allowed transition"
                                    style={{ background: '#111111', borderRadius: '6px', fontFamily: 'DM Sans, sans-serif' }}
                                >
                                    {loading
                                        ? quizPart === 1
                                            ? 'Saving...'
                                            : 'Generating Report...'
                                        : quizPart === 1
                                            ? 'Continue to Plan'
                                            : 'Complete Quiz'}
                                </button>
                            </div>
                        )}
                    </div>
                </div>
            </div>
            </>
            )}
        </div>
    );
}

export default function QuizPage() {
    return (
        <Suspense fallback={<div className="min-h-screen pt-20" style={{ background: '#FFFFFF' }} />}>
            <QuizPageClient />
        </Suspense>
    );
}
