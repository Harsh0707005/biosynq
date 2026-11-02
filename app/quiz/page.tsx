'use client';

import { useState, useEffect, useCallback, useRef, useMemo, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { ArrowRight, ChevronLeft } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { QUIZ_MASTER_GROUP_LABELS } from '@/lib/data/quizQuestions';
import { useKeyboard } from '@/lib/hooks/useKeyboard';
import type { QuizQuestion, QuizScreen } from '@/lib/types/quiz';
import QuestionCard from '@/components/quiz/QuestionCard';
import HalfwayReviews from '@/components/quiz/v2/HalfwayReviews';
import QuizTopBar from '@/components/quiz/v2/QuizTopBar';
import SectionIntro from '@/components/quiz/v2/SectionIntro';
import CalculatingScreen from '@/components/quiz/v2/CalculatingScreen';
import { QUIZ_FONTS_HREF, QUIZ_THEME_VARS } from '@/components/quiz/v2/theme';
import {
    getQuizProgressMilestone,
} from '@/lib/quiz/progressMilestones';
import {
    markMilestoneNudgeShown,
    shouldShowMilestoneNudge,
    syncQuizMilestoneTracking,
} from '@/lib/analytics/trackQuizMilestone';
import {
    getQuizScreensForPart,
    PART1_COMPLETE_PATH,
    PLAN_THANK_YOU_PATH,
} from '@/lib/quiz/quizParts';
import { fetchJourneyTarget } from '@/lib/journey/fetchJourneyTarget';
import {
    buildQuizSteps,
    isQuestionAnswered,
    questionProgress,
    resolveResumeIndex,
    resolveStepIndex,
    type QuizStep,
} from '@/lib/quiz/questionSteps';

const QUIZ_PROGRESS_QUESTION_ID = '__lifestyle_progress__';
const QUIZ_PROGRESS_PART2_QUESTION_ID = '__lifestyle_progress_part2__';

/** Typed answers save once the person stops typing rather than on every keystroke. */
const TYPED_SAVE_DEBOUNCE_MS = 600;
/** Long enough for the checklist to read, never used to pad a request that already finished. */
const CALCULATING_MIN_MS = 2600;

/**
 * Full-page headings for questions authored as short labels. The underlying question text
 * is left alone because reports and the admin panel display it.
 */
const DISPLAY_QUESTION: Record<string, string> = {
    height: 'How tall are you?',
    weight: 'What do you weigh?',
    waist_cm: "What's your waist size? (your denims size, e.g. 32\")",
};

type Position = { key: string | null; screenIndex: number | null };

/** Answers are heterogeneous JSON: strings, string arrays, and height, waist and goal objects. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Answers = Record<string, any>;

const isEmptyAnswer = (answer: unknown) =>
    answer === undefined ||
    answer === null ||
    answer === '' ||
    (Array.isArray(answer) && answer.length === 0);

const TYPED_TYPES = new Set<QuizQuestion['type']>(['text', 'number', 'height', 'waist']);

/**
 * How long a single-choice answer stays on screen before the quiz moves on.
 *
 * Tapping an option and then tapping Next is two taps and two page loads for one answer, which on
 * 4G in an in-app browser is most of the quiz's cost. Advancing on the tap removes that, but
 * jumping instantly feels like a misfire and hides what was picked — so the choice is left filled
 * in long enough to read before the next question arrives. Typed and multi-select answers keep
 * their Next button: nothing can know when someone has finished typing or picking.
 */
const AUTO_ADVANCE_MS = 450;

type QuizFlowProps = {
    part: 1 | 2;
    /**
     * Rendered inside another page (the thank-you page) instead of as a page of its own: no full-height
     * shell, no sticky or fixed chrome, no redirects, and the address bar is left alone.
     */
    embedded?: boolean;
    /** Called once the last question is saved, in place of navigating away. */
    onCompleted?: () => void;
};

/** The questionnaire itself, usable as a page or inside one. */
export function QuizFlow({ part, embedded = false, onCompleted }: QuizFlowProps) {
    const router = useRouter();
    const { user, login, loading: authLoading } = useAuth();
    const quizPart: 1 | 2 = part;
    const rootRef = useRef<HTMLDivElement | null>(null);
    const [submitError, setSubmitError] = useState<string | null>(null);
    const progressQuestionId =
        quizPart === 2 ? QUIZ_PROGRESS_PART2_QUESTION_ID : QUIZ_PROGRESS_QUESTION_ID;

    const [position, setPosition] = useState<Position>({ key: null, screenIndex: null });
    const [responses, setResponses] = useState<Answers>({});
    /** The latest answers, readable from effects and callbacks that must not depend on `responses`. */
    const responsesRef = useRef<Answers>({});
    responsesRef.current = responses;
    const [restoringFromServer, setRestoringFromServer] = useState(false);
    const [part2AccessChecked, setPart2AccessChecked] = useState(quizPart !== 2);
    const [quizScreens, setQuizScreens] = useState<QuizScreen[]>(() =>
        getQuizScreensForPart(quizPart),
    );
    const [nudgePercent, setNudgePercent] = useState<number | null>(null);
    const [invalid, setInvalid] = useState(false);
    const [calculating, setCalculating] = useState(false);
    const typedSaveTimers = useRef<Map<string, number>>(new Map());
    /**
     * The restore runs once per part. The screens it needs are loaded by another effect, so it
     * reads them through a ref: re-running it whenever they change would throw away the position
     * of someone who had already moved on.
     */
    const quizScreensRef = useRef(quizScreens);
    quizScreensRef.current = quizScreens;
    const restoredPartRef = useRef<1 | 2 | null>(null);
    const dismissNudge = useCallback(() => setNudgePercent(null), []);

    const shouldSkipQuestion = useCallback(
        (questionId: string): boolean => {
            if (!user) return false;
            if (questionId === 'name') return !!user.name;
            if (questionId === 'age') return user.age !== undefined && user.age !== null;
            if (questionId === 'gender') return !!user.gender;
            // V2 funnel: OTP login already captures mobile, and the UI should not ask WhatsApp.
            if (questionId === 'whatsapp') return true;
            // V2 funnel: primary goal is captured before the quiz starts.
            if (questionId === 'goals') return true;
            return false;
        },
        [user],
    );

    // Load Part screens (config overlay) + localStorage answers
    useEffect(() => {
        setQuizScreens(getQuizScreensForPart(quizPart));
        setPosition({ key: null, screenIndex: null });
        restoredPartRef.current = null;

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
                setResponses(JSON.parse(savedResponses));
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

    // Restore saved answers and position from the server for logged-in users.
    useEffect(() => {
        if (!user || user.hasCompletedQuiz) return;
        if (quizPart === 1 && user.hasCompletedQuizPart1) return;
        if (quizPart === 2 && user.hasCompletedQuizPart2) return;
        // Once restored, the position belongs to whoever is clicking.
        if (restoredPartRef.current === quizPart) return;
        restoredPartRef.current = quizPart;

        let cancelled = false;
        const restoreFromServer = async () => {
            setRestoringFromServer(true);
            try {
                const res = await fetch('/api/dashboard');
                if (!res.ok || cancelled) return;

                const dash = await res.json();
                const saved = (dash?.quizResponses ?? {}) as Answers;
                if (!saved || typeof saved !== 'object') return;

                // Worked out here, not inside a state updater: React runs an updater later, at render, so
                // a value captured from it is still empty when the resume position is computed below.
                // That left every returning visitor with no answers to look at and sent them to
                // question one.
                const merged: Answers = { ...saved, ...responsesRef.current };
                setResponses(merged);

                const progress = saved[progressQuestionId];
                // New saves carry the step key. Older ones only have a screen index from the
                // screen-based quiz, which may sit a screen early here; early is the safe way to
                // be wrong, since it re-shows answered questions rather than skipping any.
                const key = typeof progress?.stepKey === 'string' ? progress.stepKey : null;
                const screenIndex =
                    typeof progress === 'number'
                        ? progress
                        : typeof progress?.screenIndex === 'number'
                            ? progress.screenIndex
                            : null;

                // Land on the first question still unanswered. The marker alone was not enough:
                // it can be stale or name a question that no longer exists, and then a returning
                // visitor started at question one and had to walk forward through every answer
                // they had already given.
                const resumeSteps = buildQuizSteps(quizScreensRef.current, merged, shouldSkipQuestion);
                const resumeIndex = resolveResumeIndex(
                    resumeSteps,
                    merged,
                    key,
                    screenIndex === null ? null : Math.max(0, Math.floor(screenIndex)),
                );
                const resumeStep = resumeSteps[resumeIndex];
                if (resumeStep) {
                    setPosition({ key: resumeStep.key, screenIndex: resumeStep.screenIndex });
                } else if (key || screenIndex !== null) {
                    setPosition({ key, screenIndex: screenIndex === null ? null : Math.max(0, Math.floor(screenIndex)) });
                }
            } catch (error) {
                console.error('Error restoring quiz progress:', error);
            } finally {
                if (!cancelled) setRestoringFromServer(false);
            }
        };

        restoreFromServer();
        return () => {
            cancelled = true;
        };
    }, [user, quizPart, progressQuestionId, shouldSkipQuestion]);

    // Part 2 waits for the blood-work step: paid, and markers either booked or uploaded and
    // accepted. Anyone earlier than that belongs on the thank-you page, which is where the
    // upload and booking live.
    useEffect(() => {
        if (quizPart !== 2 || embedded) {
            // Embedded on the thank-you page: the page has already decided this person is here.
            setPart2AccessChecked(true);
            return;
        }
        // On a fresh load the session is still being read, so `user` is null for a moment. Treating
        // that as "logged out" sent people to /quiz, which saw their finished first half and sent
        // them on to /plan, which sent them to the thank-you page: Continue appeared to do nothing.
        if (authLoading) return;
        if (!user) {
            setPart2AccessChecked(false);
            router.replace('/quiz');
            return;
        }

        let cancelled = false;
        const checkBloodStep = async () => {
            try {
                const res = await fetch('/api/plan/blood-step');
                if (!res.ok) {
                    if (!cancelled) router.replace(PART1_COMPLETE_PATH);
                    return;
                }
                const step = await res.json();
                if (!step?.paid) {
                    if (!cancelled) router.replace(PART1_COMPLETE_PATH);
                    return;
                }
                if (!step?.ready) {
                    if (!cancelled) router.replace(PLAN_THANK_YOU_PATH);
                    return;
                }
                if (!cancelled) setPart2AccessChecked(true);
            } catch {
                if (!cancelled) router.replace(PART1_COMPLETE_PATH);
            }
        };
        checkBloodStep();
        return () => {
            cancelled = true;
        };
    }, [quizPart, user, authLoading, router, embedded]);

    // Redirect when the relevant quiz part (or full quiz) is already done
    useEffect(() => {
        // Held off while finishing: completion flips these flags mid-submit, and redirecting
        // here would cut the preliminary report handoff short.
        if (!user || calculating || embedded) return;

        // Anyone who has already got past the part they opened belongs wherever they have got to,
        // not on a page from a different stage (this used to send them to the old /report page).
        const alreadyPast =
            user.hasCompletedQuiz ||
            (quizPart === 1 && user.hasCompletedQuizPart1) ||
            (quizPart === 2 && user.hasCompletedQuizPart2);
        if (alreadyPast) {
            let cancelled = false;
            void fetchJourneyTarget().then(({ path }) => {
                if (cancelled) return;
                // Nothing recognisable to send them to: the dashboard rule will sort it out.
                router.replace(path === '/start' || path === '/quiz' ? '/dashboard' : path);
            });
            return () => {
                cancelled = true;
            };
        }
    }, [user, quizPart, router, calculating, embedded]);

    const steps = useMemo(
        () => buildQuizSteps(quizScreens, responses, shouldSkipQuestion),
        [quizScreens, responses, shouldSkipQuestion],
    );

    const index = resolveStepIndex(steps, position.key, position.screenIndex);
    const step: QuizStep | undefined = steps[index];

    /**
     * Inside another page, moving to the next question must not move the page.
     *
     * It used to scroll the card's top to the top of the screen with a smooth animation, which from
     * the bottom of a tall question meant the whole page slid up a few hundred pixels on every Next.
     * Now nothing moves unless the top of the card has been scrolled out of sight, and then only by
     * the amount needed to bring it back, smoothly and after the new question has laid out.
     */
    const lastEmbeddedStepRef = useRef<string | null>(null);
    useEffect(() => {
        if (!embedded || !step) return;
        const previous = lastEmbeddedStepRef.current;
        lastEmbeddedStepRef.current = step.key;
        if (previous === null || previous === step.key) return; // first render, or nothing changed
        const frame = window.requestAnimationFrame(() =>
            window.requestAnimationFrame(() => {
                const el = rootRef.current;
                if (!el) return;
                const top = el.getBoundingClientRect().top;
                if (top < 0) window.scrollTo({ top: window.scrollY + top - 80, behavior: 'smooth' });
            }),
        );
        return () => window.cancelAnimationFrame(frame);
    }, [embedded, step]);

    /**
     * Questions differ in height. If the card shrinks, the page gets shorter, and a reader at the
     * bottom of it is pulled upward by the browser. Embedded, the card never shrinks below the
     * tallest question it has shown, so the page keeps its length until the questionnaire is done.
     */
    const [embeddedMinHeight, setEmbeddedMinHeight] = useState(0);
    useEffect(() => {
        if (!embedded || !rootRef.current) return;
        const height = Math.ceil(rootRef.current.getBoundingClientRect().height);
        if (height > embeddedMinHeight) setEmbeddedMinHeight(height);
    });
    const isLastStep = index === steps.length - 1;
    const { inset: keyboardInset, open: keyboardOpen } = useKeyboard();
    const compactChrome = keyboardOpen && !embedded;
    const { answered, total, percent } = questionProgress(steps, index);

    /**
     * Tapping a field opens the keyboard, which takes a moment to finish resizing the screen. Once it
     * has, bring the field to the middle of what is left rather than leaving it wherever the browser
     * happened to put it, which was behind the buttons.
     */
    useEffect(() => {
        const onFocus = (event: FocusEvent) => {
            const target = event.target;
            if (!(target instanceof HTMLElement) || !/^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return;
            if (!rootRef.current?.contains(target)) return;
            window.setTimeout(() => target.scrollIntoView({ block: 'center', behavior: 'smooth' }), 300);
        };
        window.addEventListener('focusin', onFocus);
        return () => window.removeEventListener('focusin', onFocus);
    }, []);
    const progressMilestone = getQuizProgressMilestone(percent);

    // Arriving on a question (a resume, a reload, a restored scroll) can leave the page a few
    // pixels down, which slides the section label under the sticky top bar and cuts it in half.
    // Start every step at the top; the keyboard-open case is left to the focus handler above.
    const stepKey = step?.key;
    useEffect(() => {
        if (embedded || !stepKey || keyboardOpen) return;
        const frame = window.requestAnimationFrame(() => window.scrollTo({ top: 0 }));
        return () => window.cancelAnimationFrame(frame);
    }, [embedded, stepKey]); // eslint-disable-line react-hooks/exhaustive-deps

    // URL slug + Meta Pixel at each 10% milestone; 50% encouragement nudge.
    useEffect(() => {
        if (steps.length === 0 || restoringFromServer) return;

        syncQuizMilestoneTracking(progressMilestone, { updateUrl: !embedded });

        if (shouldShowMilestoneNudge(progressMilestone)) {
            markMilestoneNudgeShown(progressMilestone);
            setNudgePercent(progressMilestone);
        }
    }, [progressMilestone, steps.length, restoringFromServer, embedded]);

    useEffect(() => {
        const timers = typedSaveTimers.current;
        return () => {
            timers.forEach((id) => window.clearTimeout(id));
        };
    }, []);

    const saveResponse = useCallback(
        async (questionId: string, answer: unknown) => {
            if (!user) return;
            try {
                await fetch('/api/quiz/save', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ section: 'lifestyle', questionId, answer }),
                });
            } catch (error) {
                console.error('Error saving response:', error);
            }
        },
        [user],
    );

    /** Position marker, so a returning visitor resumes on the question they left. */
    const saveProgressMarker = useCallback(
        (target: QuizStep | undefined, extra?: Record<string, unknown>) => {
            if (!user || !target) return;
            // Before the restore lands, the page is standing on step one because it does not yet
            // know any better. Writing that down would overwrite real progress with the start.
            if (restoringFromServer || restoredPartRef.current !== quizPart) return;
            saveResponse(progressQuestionId, {
                stepKey: target.key,
                screenIndex: target.screenIndex,
                ...extra,
            }).catch(() => {});
        },
        [user, saveResponse, progressQuestionId, restoringFromServer, quizPart],
    );

    const goTo = useCallback(
        (targetIndex: number, stepList: QuizStep[] = steps) => {
            const target = stepList[targetIndex];
            if (!target) return;
            setInvalid(false);
            setPosition({ key: target.key, screenIndex: null });
            // Embedded, the page keeps still: see the effect on step changes below.
            if (!embedded) window.scrollTo({ top: 0 });
            saveProgressMarker(target);
        },
        [steps, saveProgressMarker, embedded],
    );

    /**
     * Move on from a given step using a specific set of answers. Auto-advance runs from a
     * timer, so it must rebuild the steps from the answers it was scheduled with: answering
     * can reveal a follow-up, and a step list captured before the answer would skip it.
     */
    const autoAdvanceTimer = useRef<number | null>(null);
    const continueRef = useRef<() => void>(() => {});

    const cancelAutoAdvance = useCallback(() => {
        if (autoAdvanceTimer.current != null) {
            window.clearTimeout(autoAdvanceTimer.current);
            autoAdvanceTimer.current = null;
        }
    }, []);

    // Nothing should still be queued once this screen is gone.
    useEffect(() => cancelAutoAdvance, [cancelAutoAdvance]);

    const scheduleAutoAdvance = () => {
        cancelAutoAdvance();
        autoAdvanceTimer.current = window.setTimeout(() => {
            autoAdvanceTimer.current = null;
            continueRef.current();
        }, AUTO_ADVANCE_MS);
    };

    const handleAnswer = (question: QuizQuestion, answer: unknown) => {
        const updated: Answers = { ...responses, [question.id]: answer };

        // Keep "Other details" in sync with the multi-select state.
        if (question.id === 'currentSupplements') {
            const selected = Array.isArray(answer) ? answer : [];
            if (!selected.includes('Other')) delete updated.currentSupplementsOtherDetails;
        }

        setResponses(updated);
        localStorage.setItem('quiz_responses', JSON.stringify(updated));
        if (invalid) setInvalid(false);

        if (user) {
            if (TYPED_TYPES.has(question.type)) {
                const timers = typedSaveTimers.current;
                const existing = timers.get(question.id);
                if (existing) window.clearTimeout(existing);
                timers.set(
                    question.id,
                    window.setTimeout(() => {
                        timers.delete(question.id);
                        saveResponse(question.id, answer);
                    }, TYPED_SAVE_DEBOUNCE_MS),
                );
            } else {
                saveResponse(question.id, answer);
            }
        }
    };

    const handleBack = () => {
        cancelAutoAdvance();
        if (index > 0) goTo(index - 1);
    };

    /**
     * Flush every answer in this part to the server. /plan builds the preliminary report from
     * saved answers only, so anything still sitting in a debounce timer or lost to a dropped
     * request would otherwise be missing from the person's score.
     */
    const flushAllAnswers = async (answers: Answers) => {
        if (!user) return;
        typedSaveTimers.current.forEach((id) => window.clearTimeout(id));
        typedSaveTimers.current.clear();

        const questionSteps = buildQuizSteps(quizScreens, answers, shouldSkipQuestion).filter(
            (s): s is Extract<QuizStep, { kind: 'question' }> => s.kind === 'question',
        );
        await Promise.all(
            questionSteps
                .filter((s) => !isEmptyAnswer(answers[s.question.id]))
                .map((s) => saveResponse(s.question.id, answers[s.question.id])),
        );
    };

    const handleSubmit = async () => {
        setCalculating(true);
        const startedAt = Date.now();
        const waitForScreen = () =>
            new Promise((r) => setTimeout(r, Math.max(0, CALCULATING_MIN_MS - (Date.now() - startedAt))));

        try {
            localStorage.setItem('quiz_responses', JSON.stringify(responses));
            await flushAllAnswers(responses);

            if (quizPart === 1) {
                localStorage.setItem('quiz_part1_completed', 'true');
                if (user) {
                    await saveResponse(progressQuestionId, {
                        stepKey: step?.key,
                        screenIndex: step?.screenIndex,
                        completed: true,
                        part: 1,
                    });
                    const completeResp = await fetch('/api/quiz/complete-part', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ part: 1 }),
                    });
                    if (!completeResp.ok) throw new Error('Failed to save Part 1 completion.');
                }
                await waitForScreen();
                if (user) login({ ...user, hasCompletedQuizPart1: true });
                router.replace(PART1_COMPLETE_PATH);
                return;
            }

            // Part 2 — both halves are now in, which is what a plan is built from.
            localStorage.setItem('quiz_completed', 'true');

            if (user) {
                // Scoring, the preliminary report and the plan job all happen behind this one
                // call, so closing the tab after it cannot leave the plan unqueued.
                const completeResp = await fetch('/api/quiz/complete-part', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ part: 2 }),
                });
                if (!completeResp.ok) throw new Error('Failed to save your questionnaire. Please try again.');
                await saveResponse(progressQuestionId, {
                    stepKey: step?.key,
                    screenIndex: step?.screenIndex,
                    completed: true,
                    part: 2,
                });

                await waitForScreen();
                login({ ...user, hasCompletedQuizPart2: true, hasCompletedQuiz: true });
                localStorage.removeItem('quiz_responses');
                localStorage.removeItem('quiz_completed');
                if (embedded) {
                    setCalculating(false);
                    onCompleted?.();
                } else {
                    router.replace(PLAN_THANK_YOU_PATH);
                }
                return;
            }

            await waitForScreen();
            router.replace('/quiz/complete');
        } catch (error) {
            console.error('Error submitting quiz:', error);
            if (embedded) {
                // Stay put with the answers intact, and say so, rather than leaving the page.
                setCalculating(false);
                setSubmitError(
                    error instanceof Error ? error.message : 'We could not save that. Please try again.',
                );
                return;
            }
            router.replace(quizPart === 1 ? PART1_COMPLETE_PATH : '/quiz/complete');
        }
    };

    const handleContinue = () => {
        if (!step) return;
        setSubmitError(null);

        if (step.kind === 'question' && !isQuestionAnswered(step.question, responses)) {
            setInvalid(true);
            return;
        }
        if (isLastStep) {
            handleSubmit();
            return;
        }
        goTo(index + 1);
    };

    // The pending advance runs after this render, so it has to call the current handleContinue:
    // the one captured when the option was tapped would still be validating the previous answer.
    continueRef.current = handleContinue;

    const loading = !step || (quizPart === 2 && !part2AccessChecked);

    return (
        <div
            ref={rootRef}
            className={embedded ? 'scroll-mt-24 overflow-hidden rounded-3xl border' : 'min-h-[100dvh]'}
            style={{
                ...QUIZ_THEME_VARS,
                background: 'var(--q-cream)',
                ...(embedded ? { borderColor: 'var(--q-hairline)', minHeight: embeddedMinHeight || undefined } : {}),
            }}
        >
            <link rel="stylesheet" href={QUIZ_FONTS_HREF} />
            <style>{`
                @keyframes quizStepEnter { from { opacity: 0; transform: translateY(10px); } to { opacity: 1; transform: none; } }
                .quiz-step-enter { animation: quizStepEnter 320ms cubic-bezier(.2,.7,.2,1) both; }
                .quiz-field::placeholder { color: oklch(72% .018 75); opacity: 1; }
                @media (prefers-reduced-motion: reduce) { .quiz-step-enter { animation: none; } }
            `}</style>

            {calculating ? (
                <main className="mx-auto max-w-[560px] px-6">
                    {quizPart === 1 ? (
                        <CalculatingScreen
                            eyebrow="Almost there"
                            title="Building your preliminary report"
                            lines={[
                                'Saving your answers',
                                'Scoring your six health areas',
                                'Flagging what your blood work should check',
                            ]}
                        />
                    ) : (
                        <CalculatingScreen
                            eyebrow="All done"
                            title="Finishing your full assessment"
                            lines={[
                                'Saving your answers',
                                'Updating your health scores',
                                'Sending it to our clinical team',
                            ]}
                        />
                    )}
                </main>
            ) : loading ? (
                <main className={`flex items-center justify-center ${embedded ? 'min-h-[240px]' : 'min-h-[100dvh]'}`}>
                    <p className="text-[14px]" style={{ color: 'var(--q-muted)', fontFamily: 'var(--q-sans)' }}>
                        {quizPart === 2 ? 'Checking access…' : 'Loading…'}
                    </p>
                </main>
            ) : (
                <>
                    <QuizTopBar
                        embedded={embedded}
                        compact={compactChrome}
                        canGoBack={index > 0}
                        onBack={handleBack}
                        percent={percent}
                        groupCount={QUIZ_MASTER_GROUP_LABELS.length}
                        activeGroup={step.groupIndex}
                        answered={answered}
                        total={total}
                    />

                    <main
                        className="mx-auto max-w-[560px] px-6 pt-6"
                        style={{
                            paddingBottom: embedded
                                ? '1.5rem'
                                : compactChrome
                                  ? '5.5rem'
                                  : 'calc(8rem + env(safe-area-inset-bottom, 0px))',
                        }}
                    >
                        {nudgePercent != null ? (
                            <HalfwayReviews percent={nudgePercent} onContinue={dismissNudge} />
                        ) : step.kind === 'intro' ? (
                            <SectionIntro
                                key={step.key}
                                groupIndex={step.groupIndex}
                                groupCount={QUIZ_MASTER_GROUP_LABELS.length}
                                groupLabel={step.groupLabel}
                                questionCount={
                                    steps.filter((s) => s.kind === 'question' && s.groupIndex === step.groupIndex).length
                                }
                                isFirst={index === 0}
                                onContinue={handleContinue}
                            />
                        ) : (
                            <>
                                <p
                                    className="mb-5 text-[11px] uppercase tracking-[0.16em]"
                                    style={{ color: 'var(--q-muted)', fontFamily: 'var(--q-mono)' }}
                                >
                                    {/* The profile screen title is a sentence, so it keeps the short group label. */}
                                    {step.groupIndex === 0 ? step.groupLabel : step.screen.title}
                                </p>
                                <FollowUpContext question={step.question} responses={responses} />
                                <QuestionCard
                                    key={step.key}
                                    question={step.question}
                                    value={responses[step.question.id]}
                                    onChange={(value) => {
                                        handleAnswer(step.question, value);
                                        // Only single-choice, and never off the last question:
                                        // a tap must not silently submit the questionnaire.
                                        if (step.question.type === 'single' && !isLastStep) {
                                            scheduleAutoAdvance();
                                        }
                                    }}
                                    error={invalid}
                                    displayQuestion={DISPLAY_QUESTION[step.question.id]}
                                    note={step.screenNote}
                                    onSubmitEnter={handleContinue}
                                />
                            </>
                        )}
                    </main>

                    {step.kind === 'question' && nudgePercent == null && (
                        <div
                            className={embedded ? 'pb-6' : 'fixed inset-x-0 z-30'}
                            style={
                                embedded
                                    ? undefined
                                    : {
                                          bottom: keyboardInset,
                                          background: 'linear-gradient(to top, var(--q-cream) 70%, transparent)',
                                          paddingBottom: keyboardInset
                                              ? '12px'
                                              : 'max(16px, env(safe-area-inset-bottom, 0px))',
                                      }
                            }
                        >
                            <div className={`mx-auto flex max-w-[560px] items-center gap-2.5 px-6 ${compactChrome ? 'pt-3' : 'pt-6'}`}>
                                {index > 0 && (
                                    <button
                                        type="button"
                                        onClick={handleBack}
                                        className={`flex ${compactChrome ? 'h-11' : 'h-14'} shrink-0 items-center justify-center gap-1 rounded-full px-4 text-[14.5px] font-medium transition active:scale-[0.99] sm:gap-1.5 sm:px-5 sm:text-[15px]`}
                                        style={{
                                            border: '1px solid var(--q-hairline)',
                                            color: 'var(--q-ink)',
                                            fontFamily: 'var(--q-sans)',
                                        }}
                                    >
                                        <ChevronLeft size={18} />
                                        Previous
                                    </button>
                                )}
                                <button
                                    type="button"
                                    onClick={handleContinue}
                                    disabled={restoringFromServer}
                                    className={`group flex ${compactChrome ? 'h-11' : 'h-14'} min-w-0 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-full px-4 text-[14.5px] font-medium text-white transition active:scale-[0.99] disabled:opacity-40 sm:gap-2 sm:px-6 sm:text-[16px]`}
                                    style={{
                                        background: isLastStep ? 'var(--q-primary)' : 'var(--q-ink)',
                                        fontFamily: 'var(--q-sans)',
                                    }}
                                >
                                    {isLastStep
                                        ? quizPart === 1
                                            ? 'See my preliminary report'
                                            : 'Finish my assessment'
                                        : 'Next'}
                                    <ArrowRight size={17} className="shrink-0 transition group-hover:translate-x-0.5" />
                                </button>
                            </div>
                            {submitError && (
                                <p className="mx-auto mt-3 max-w-[560px] px-6 text-center text-[13px]" style={{ color: 'var(--q-danger)' }} role="alert">
                                    {submitError}
                                </p>
                            )}
                            {!compactChrome && (
                                <div className="mx-auto max-w-[560px] px-6">
                                    <p
                                        className="mt-2.5 text-center text-[12px]"
                                        style={{ color: 'var(--q-muted)', fontFamily: 'var(--q-sans)' }}
                                    >
                                        {user ? 'Saved as you go. Come back any time.' : 'Saved on this device.'}
                                    </p>
                                </div>
                            )}
                        </div>
                    )}
                </>
            )}
        </div>
    );
}

/**
 * Follow-ups to a multi-select are worded against "this" ("How severe is this for you?").
 * When several questions shared a screen the answer above gave that its meaning; one per page,
 * the person needs reminding which answers the question is about.
 */
function FollowUpContext({ question, responses }: { question: QuizQuestion; responses: Answers }) {
    const parentId = question.conditional?.dependsOn;
    if (!parentId) return null;
    const answer = responses[parentId];
    if (!Array.isArray(answer)) return null;
    const picked = answer.filter((v) => typeof v === 'string' && !/^none of/i.test(v) && v !== 'Other');
    if (picked.length === 0) return null;

    const shown = picked.slice(0, 2).join(', ');
    const more = picked.length > 2 ? ` +${picked.length - 2} more` : '';
    return (
        <p
            className="-mt-2 mb-4 inline-block rounded-full px-3 py-1 text-[13px]"
            style={{ background: 'var(--q-cream-2)', color: 'var(--q-ink-2)', fontFamily: 'var(--q-sans)' }}
        >
            About: {shown}
            {more}
        </p>
    );
}

/**
 * Shared by /quiz and the Meta tracking routes (/quiz/profile, /quiz/sympt-50, …), which render
 * it directly. It reads `?part=` through useSearchParams, which Next requires inside a Suspense
 * boundary to prerender, so the boundary lives here rather than in each route.
 */
function QuizPageInner() {
    const searchParams = useSearchParams();
    return <QuizFlow part={searchParams.get('part') === '2' ? 2 : 1} />;
}

export function QuizPageClient() {
    return (
        <Suspense fallback={<div className="min-h-[100dvh]" style={{ background: '#f8f2ea' }} />}>
            <QuizPageInner />
        </Suspense>
    );
}

export default function QuizPage() {
    return <QuizPageClient />;
}
