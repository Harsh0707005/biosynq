'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowRight, Check, ChevronLeft } from 'lucide-react';
import QuestionCard, { OptionCard, fieldClass, fieldStyle } from '@/components/quiz/QuestionCard';
import QuizTopBar from '@/components/quiz/v2/QuizTopBar';
import CalculatingScreen from '@/components/quiz/v2/CalculatingScreen';
import { QUIZ_FONTS_HREF, QUIZ_THEME_VARS } from '@/components/quiz/v2/theme';
import { GOAL_SELECTION_OPTIONS } from '@/lib/data/goalSelectionOptions';
import {
    RECAL_GROUP_LABELS,
    buildRecalibrationSteps,
    detailVisible,
    firstIncompleteStep,
    isRecalStepComplete,
    visibleFields,
    type RecalAnswers,
    type RecalContext,
    type RecalDetail,
    type RecalField,
    type RecalStep,
} from '@/lib/recalibration/questions';

type ServerState = {
    cycleNumber: number | null;
    phase: 'locked' | 'open' | 'in_progress' | 'submitted' | 'released';
    daysUntilOpen: number | null;
};

const SAVE_DEBOUNCE_MS = 700;
/** Long enough for the checklist to read, never used to pad a request that already finished. */
const CALCULATING_MIN_MS = 2600;

const asStrings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);

export default function RecalibrationFlow() {
    const router = useRouter();
    const [loading, setLoading] = useState(true);
    const [serverState, setServerState] = useState<ServerState | null>(null);
    const [context, setContext] = useState<RecalContext | null>(null);
    const [answers, setAnswers] = useState<RecalAnswers>({});
    /** -1 is the landing screen; steps.length is the completion screen. */
    const [index, setIndex] = useState(-1);
    const [invalid, setInvalid] = useState(false);
    const [calculating, setCalculating] = useState(false);
    const [submitError, setSubmitError] = useState<string | null>(null);
    const answersRef = useRef<RecalAnswers>({});
    answersRef.current = answers;
    const saveTimer = useRef<number | null>(null);

    useEffect(() => {
        let cancelled = false;
        (async () => {
            try {
                const res = await fetch('/api/recalibration');
                if (res.status === 401) {
                    router.replace('/start');
                    return;
                }
                const data = await res.json();
                if (cancelled) return;
                setServerState(data.state);
                setContext(data.context ?? null);
                setAnswers(data.answers ?? {});
            } catch {
                /* shown as the unavailable state below */
            } finally {
                if (!cancelled) setLoading(false);
            }
        })();
        return () => {
            cancelled = true;
        };
    }, [router]);

    const steps = useMemo<RecalStep[]>(() => (context ? buildRecalibrationSteps(context) : []), [context]);

    // Someone who left part-way lands on the first question they have not answered, not the start.
    const resumed = useRef(false);
    useEffect(() => {
        if (resumed.current || steps.length === 0) return;
        resumed.current = true;
        if (Object.keys(answers).length > 0) {
            setIndex(Math.min(firstIncompleteStep(steps, answers), steps.length - 1));
        }
    }, [steps, answers]);

    const persist = useCallback((next: RecalAnswers) => {
        if (saveTimer.current) window.clearTimeout(saveTimer.current);
        saveTimer.current = window.setTimeout(() => {
            fetch('/api/recalibration', {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ answers: next }),
            }).catch(() => {
                /* the submit carries every answer, so a missed autosave costs nothing */
            });
        }, SAVE_DEBOUNCE_MS);
    }, []);

    const setAnswer = useCallback(
        (id: string, value: unknown) => {
            setInvalid(false);
            setAnswers((prev) => {
                const next = { ...prev, [id]: value };
                persist(next);
                return next;
            });
        },
        [persist],
    );

    const step = index >= 0 && index < steps.length ? steps[index]! : null;
    const isLast = index === steps.length - 1;
    const answeredCount = steps.filter((s) => isRecalStepComplete(s, answers)).length;
    const percent = steps.length ? Math.round((Math.max(index, 0) / steps.length) * 100) : 0;

    const go = (to: number) => {
        setInvalid(false);
        setSubmitError(null);
        setIndex(to);
        if (typeof window !== 'undefined') window.scrollTo({ top: 0 });
    };

    const submit = async () => {
        setSubmitError(null);
        setCalculating(true);
        const started = Date.now();
        try {
            const res = await fetch('/api/recalibration/submit', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ answers: answersRef.current }),
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) throw new Error(data?.error || 'We could not save that. Please try again.');
            const wait = CALCULATING_MIN_MS - (Date.now() - started);
            if (wait > 0) await new Promise((r) => setTimeout(r, wait));
            setCalculating(false);
            go(steps.length);
        } catch (e) {
            setCalculating(false);
            setSubmitError(e instanceof Error ? e.message : 'We could not save that. Please try again.');
        }
    };

    const onNext = () => {
        if (!step) return;
        if (!isRecalStepComplete(step, answers)) {
            setInvalid(true);
            return;
        }
        if (isLast) {
            void submit();
            return;
        }
        go(index + 1);
    };

    const month = context ? `Month ${context.cycleNumber}` : 'next month';
    const firstName = context?.firstName ?? 'there';

    return (
        <div className="min-h-[100dvh]" style={{ ...QUIZ_THEME_VARS, background: 'var(--q-cream)' }}>
            <link rel="stylesheet" href={QUIZ_FONTS_HREF} />
            <style>{`
                @keyframes quizStepEnter { from { opacity: 0; transform: translateY(10px); } to { opacity: 1; transform: none; } }
                .quiz-step-enter { animation: quizStepEnter 320ms cubic-bezier(.2,.7,.2,1) both; }
                .quiz-field::placeholder { color: oklch(72% .018 75); opacity: 1; }
                @media (prefers-reduced-motion: reduce) { .quiz-step-enter { animation: none; } }
            `}</style>

            {loading ? (
                <Centered>
                    <p className="text-[14px]" style={{ color: 'var(--q-muted)', fontFamily: 'var(--q-sans)' }}>
                        Loading…
                    </p>
                </Centered>
            ) : calculating ? (
                <main className="mx-auto max-w-[560px] px-6">
                    <CalculatingScreen
                        eyebrow="All done"
                        title={`Building your ${month} plan`}
                        lines={['Saving your answers', 'Checking them against your first month', 'Sending it to our clinical team']}
                    />
                </main>
            ) : !context || !serverState || (serverState.phase !== 'open' && serverState.phase !== 'in_progress') ? (
                <Unavailable state={serverState} onBack={() => router.push('/dashboard')} />
            ) : index === -1 ? (
                <Landing name={firstName} month={month} onStart={() => go(0)} onBack={() => router.push('/dashboard')} />
            ) : index >= steps.length ? (
                <Complete name={firstName} month={month} retest={String(answers.retestCompleted ?? '')} />
            ) : (
                step && (
                    <>
                        <QuizTopBar
                            canGoBack={index > 0}
                            onBack={() => go(index - 1)}
                            percent={percent}
                            groupCount={RECAL_GROUP_LABELS.length}
                            activeGroup={step.group}
                            answered={answeredCount}
                            total={steps.length}
                        />
                        <main
                            className="mx-auto max-w-[560px] px-6 pt-6"
                            style={{ paddingBottom: 'calc(8rem + env(safe-area-inset-bottom, 0px))' }}
                        >
                            <StepView step={step} answers={answers} invalid={invalid} onChange={setAnswer} onEnter={onNext} />
                        </main>
                        <div
                            className="fixed inset-x-0 bottom-0 z-30"
                            style={{
                                background: 'linear-gradient(to top, var(--q-cream) 70%, transparent)',
                                paddingBottom: 'max(16px, env(safe-area-inset-bottom, 0px))',
                            }}
                        >
                            <div className="mx-auto flex max-w-[560px] items-center gap-2.5 px-6 pt-6">
                                {index > 0 && (
                                    <button
                                        type="button"
                                        onClick={() => go(index - 1)}
                                        className="flex h-14 shrink-0 items-center justify-center gap-1 rounded-full px-4 text-[14.5px] font-medium transition active:scale-[0.99] sm:px-5 sm:text-[15px]"
                                        style={{ border: '1px solid var(--q-hairline)', color: 'var(--q-ink)', fontFamily: 'var(--q-sans)' }}
                                    >
                                        <ChevronLeft size={18} />
                                        Previous
                                    </button>
                                )}
                                <button
                                    type="button"
                                    onClick={onNext}
                                    className="group flex h-14 min-w-0 flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-full px-6 text-[16px] font-medium text-white transition active:scale-[0.99]"
                                    style={{ background: isLast ? 'var(--q-primary)' : 'var(--q-ink)', fontFamily: 'var(--q-sans)' }}
                                >
                                    {isLast ? 'Finish my recalibration' : 'Next'}
                                    <ArrowRight size={17} className="shrink-0 transition group-hover:translate-x-0.5" />
                                </button>
                            </div>
                            {submitError && (
                                <p className="mx-auto mt-3 max-w-[560px] px-6 text-center text-[13px]" style={{ color: 'var(--q-danger)' }} role="alert">
                                    {submitError}
                                </p>
                            )}
                            <p className="mt-2.5 text-center text-[12px]" style={{ color: 'var(--q-muted)', fontFamily: 'var(--q-sans)' }}>
                                Saved as you go. Come back any time.
                            </p>
                        </div>
                    </>
                )
            )}
        </div>
    );
}

function Centered({ children }: { children: React.ReactNode }) {
    return <main className="flex min-h-[100dvh] items-center justify-center px-6">{children}</main>;
}

const eyebrowStyle = { color: 'var(--q-muted)', fontFamily: 'var(--q-mono)' } as const;
const serif = { color: 'var(--q-ink)', fontFamily: 'var(--q-serif)', fontWeight: 500 } as const;
const body = { color: 'var(--q-ink-2)', fontFamily: 'var(--q-sans)' } as const;

function PrimaryButton({ children, onClick }: { children: React.ReactNode; onClick: () => void }) {
    return (
        <button
            type="button"
            onClick={onClick}
            className="group mt-10 flex h-14 w-full items-center justify-center gap-2 rounded-full text-[16px] font-medium text-white transition active:scale-[0.99]"
            style={{ background: 'var(--q-primary)', fontFamily: 'var(--q-sans)' }}
        >
            {children}
            <ArrowRight size={17} className="transition group-hover:translate-x-0.5" />
        </button>
    );
}

function Landing({ name, month, onStart, onBack }: { name: string; month: string; onStart: () => void; onBack: () => void }) {
    return (
        <main className="mx-auto flex min-h-[100dvh] max-w-[560px] flex-col justify-center px-6 py-10">
            <div className="quiz-step-enter">
                <button type="button" onClick={onBack} className="mb-8 flex items-center gap-1 text-[13px]" style={body}>
                    <ChevronLeft size={16} /> Dashboard
                </button>
                <p className="text-[11px] uppercase tracking-[0.16em]" style={{ color: 'var(--q-primary)', fontFamily: 'var(--q-mono)' }}>
                    {month} check-in
                </p>
                <h1 className="mt-4 text-[34px] leading-[1.08] tracking-[-0.02em] sm:text-[42px]" style={serif}>
                    It&apos;s been almost a month, {name}. Let&apos;s recalibrate your plan.
                </h1>
                <p className="mt-5 text-[16px] leading-relaxed" style={body}>
                    A few minutes of questions about how this month went. Our doctors use your answers to rebuild your {month}{' '}
                    kit around where you are now.
                </p>
                <PrimaryButton onClick={onStart}>Start my recalibration</PrimaryButton>
            </div>
        </main>
    );
}

function Unavailable({ state, onBack }: { state: ServerState | null; onBack: () => void }) {
    let title = 'This check-in is not available right now';
    let text = 'We could not load your questionnaire. Please try again from your dashboard.';
    if (state?.phase === 'locked' && state.daysUntilOpen != null) {
        title = 'Your check-in opens soon';
        text = `It opens on day 21 of your kit, in about ${state.daysUntilOpen} day${state.daysUntilOpen === 1 ? '' : 's'}. We will message you on WhatsApp when it is ready.`;
    } else if (state?.phase === 'submitted') {
        title = 'You have already sent this one';
        text = 'Our clinical team is preparing your next plan. You will see it on your dashboard as soon as it is ready.';
    } else if (state?.phase === 'released') {
        title = 'Your next plan is ready';
        text = 'Open your dashboard to review it.';
    }
    return (
        <Centered>
            <div className="quiz-step-enter max-w-[420px] text-center">
                <h1 className="text-[28px] leading-[1.15] tracking-[-0.02em]" style={serif}>
                    {title}
                </h1>
                <p className="mt-4 text-[15px] leading-relaxed" style={body}>
                    {text}
                </p>
                <PrimaryButton onClick={onBack}>Go to my dashboard</PrimaryButton>
            </div>
        </Centered>
    );
}

function Complete({ name, month, retest }: { name: string; month: string; retest: string }) {
    const router = useRouter();
    const bloodLine =
        retest === 'Upload Blood Report'
            ? 'Blood retest: upload your report from the dashboard'
            : retest === 'Schedule Blood Test'
              ? 'Blood retest: book it from the dashboard'
              : 'Blood retest: skipped for now';
    const rows: Array<{ label: string; done: boolean }> = [
        { label: `${month} lifestyle recheck`, done: true },
        { label: bloodLine, done: true },
        { label: 'Clinical re-review', done: false },
        { label: `${month} kit dispatch`, done: false },
    ];
    return (
        <main className="mx-auto flex min-h-[100dvh] max-w-[560px] flex-col justify-center px-6 py-10">
            <div className="quiz-step-enter">
                <p className="text-[11px] uppercase tracking-[0.16em]" style={{ color: 'var(--q-primary)', fontFamily: 'var(--q-mono)' }}>
                    All done
                </p>
                <h1 className="mt-4 text-[34px] leading-[1.08] tracking-[-0.02em] sm:text-[42px]" style={serif}>
                    Recalibration complete, {name}.
                </h1>
                <ul className="mt-8 space-y-3.5">
                    {rows.map((r) => (
                        <li key={r.label} className="flex items-center gap-3">
                            <span
                                className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full"
                                style={{
                                    background: r.done ? 'var(--q-primary)' : 'transparent',
                                    border: r.done ? 'none' : '1.5px solid var(--q-hairline)',
                                }}
                            >
                                {r.done && <Check size={14} color="white" strokeWidth={3} />}
                            </span>
                            <span className="text-[15px]" style={{ ...body, color: r.done ? 'var(--q-ink)' : 'var(--q-muted)' }}>
                                {r.label}
                                {!r.done && ' · in progress'}
                            </span>
                        </li>
                    ))}
                </ul>
                <p className="mt-7 text-[15px] leading-relaxed" style={body}>
                    Our doctors will review your answers and rebuild your plan. When it is ready it appears on your dashboard
                    for you to review and confirm.
                </p>
                <PrimaryButton onClick={() => router.push(retest && retest !== 'No' ? '/dashboard#health' : '/dashboard')}>
                    Back to my dashboard
                </PrimaryButton>
            </div>
        </main>
    );
}

// ─── One screen ───────────────────────────────────────────────────────────────────────────

function StepView({
    step,
    answers,
    invalid,
    onChange,
    onEnter,
}: {
    step: RecalStep;
    answers: RecalAnswers;
    invalid: boolean;
    onChange: (id: string, value: unknown) => void;
    onEnter: () => void;
}) {
    const fields = visibleFields(step, answers);
    // Several short questions on one screen read as a list of rows; a lone question as big option cards.
    const rows = fields.length > 1 && fields.every((f) => f.kind === 'single' && f.label);

    return (
        <div key={step.id} className="quiz-step-enter">
            <p className="mb-5 text-[11px] uppercase tracking-[0.16em]" style={eyebrowStyle}>
                {step.eyebrow}
            </p>
            <h1 className="text-[28px] leading-[1.15] tracking-[-0.02em] sm:text-[34px]" style={serif}>
                {step.title}
            </h1>
            {step.subtitle && (
                <p className="mt-3 text-[15px] leading-relaxed" style={body}>
                    {step.subtitle}
                </p>
            )}
            {step.summary && step.summary.length > 0 && (
                <div
                    className="mt-5 space-y-1.5 rounded-2xl px-5 py-4 text-[15px] leading-relaxed"
                    style={{ background: 'var(--q-paper)', border: '1px solid var(--q-hairline)', ...body }}
                >
                    {step.summary.map((line) => (
                        <p key={line}>{line}</p>
                    ))}
                </div>
            )}
            {step.notice && (
                <p
                    className="mt-5 rounded-2xl px-5 py-4 text-[14px] leading-relaxed"
                    style={{ background: 'var(--q-primary-soft)', border: '1px solid var(--q-primary)', ...body }}
                >
                    {step.notice}
                </p>
            )}
            {invalid && (
                <p className="mt-4 text-[14px] font-medium" role="alert" style={{ color: 'var(--q-danger)', fontFamily: 'var(--q-sans)' }}>
                    Please answer to continue
                </p>
            )}

            <div className={`mt-7 ${rows ? 'space-y-6' : 'space-y-6'}`}>
                {fields.map((field) => (
                    <FieldView
                        key={field.id}
                        field={field}
                        answers={answers}
                        invalid={invalid}
                        compact={rows}
                        onChange={onChange}
                        onEnter={onEnter}
                    />
                ))}
            </div>
        </div>
    );
}

function DetailInput({
    detail,
    value,
    invalid,
    onChange,
}: {
    detail: RecalDetail;
    value: unknown;
    invalid: boolean;
    onChange: (v: string) => void;
}) {
    const text = typeof value === 'string' ? value : '';
    return (
        <div className="mt-3">
            <label className="mb-2 block text-[14px]" style={body} htmlFor={`detail-${detail.id}`}>
                {detail.label}
            </label>
            <input
                id={`detail-${detail.id}`}
                type="text"
                value={text}
                onChange={(e) => onChange(e.target.value)}
                placeholder={detail.placeholder}
                className={fieldClass}
                style={fieldStyle(invalid && detail.required && !text.trim())}
            />
        </div>
    );
}

function FieldView({
    field,
    answers,
    invalid,
    compact,
    onChange,
    onEnter,
}: {
    field: RecalField;
    answers: RecalAnswers;
    invalid: boolean;
    compact: boolean;
    onChange: (id: string, value: unknown) => void;
    onEnter: () => void;
}) {
    const value = answers[field.id];

    if (field.kind === 'single') {
        const chosen = typeof value === 'string' ? value : '';
        const missing = invalid && !field.options.includes(chosen);
        return (
            <div>
                {field.label && (
                    <p className="mb-2.5 text-[15px] font-medium" style={{ color: 'var(--q-ink)', fontFamily: 'var(--q-sans)' }}>
                        {field.label}
                    </p>
                )}
                {compact ? (
                    <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={field.label}>
                        {field.options.map((o) => {
                            const on = chosen === o;
                            return (
                                <button
                                    key={o}
                                    type="button"
                                    role="radio"
                                    aria-checked={on}
                                    onClick={() => onChange(field.id, o)}
                                    className="rounded-full px-4 py-2.5 text-[14.5px] transition active:scale-[0.98]"
                                    style={{
                                        background: on ? 'var(--q-primary-soft)' : 'var(--q-paper)',
                                        border: `1.5px solid ${on ? 'var(--q-primary)' : missing ? 'var(--q-danger)' : 'var(--q-hairline)'}`,
                                        color: 'var(--q-ink)',
                                        fontFamily: 'var(--q-sans)',
                                        fontWeight: on ? 500 : 400,
                                    }}
                                >
                                    {o}
                                </button>
                            );
                        })}
                    </div>
                ) : (
                    <div className="flex flex-col gap-2.5" role="radiogroup">
                        {field.options.map((o) => (
                            <OptionCard
                                key={o}
                                label={o}
                                selected={chosen === o}
                                shape="radio"
                                hasError={missing}
                                onClick={() => onChange(field.id, o)}
                            />
                        ))}
                    </div>
                )}
                {field.detail && detailVisible(field.detail, chosen) && (
                    <DetailInput
                        detail={field.detail}
                        value={answers[field.detail.id]}
                        invalid={invalid}
                        onChange={(v) => onChange(field.detail!.id, v)}
                    />
                )}
            </div>
        );
    }

    if (field.kind === 'multi') {
        const picked = asStrings(value);
        const toggle = (o: string) => {
            if (o === field.noneOption) {
                onChange(field.id, picked.includes(o) ? [] : [o]);
                return;
            }
            const rest = picked.filter((p) => p !== field.noneOption);
            onChange(field.id, rest.includes(o) ? rest.filter((p) => p !== o) : [...rest, o]);
        };
        return (
            <div>
                <p className="mb-3 text-[12px] uppercase tracking-[0.12em]" style={eyebrowStyle}>
                    Select all that apply
                </p>
                <div className="flex flex-col gap-2.5" role="group">
                    {field.options.map((o) => (
                        <OptionCard
                            key={o}
                            label={o}
                            selected={picked.includes(o)}
                            shape="check"
                            hasError={invalid && picked.length === 0}
                            onClick={() => toggle(o)}
                        />
                    ))}
                </div>
                {(field.details ?? []).map(
                    (d) =>
                        detailVisible(d, picked) && (
                            <DetailInput
                                key={d.id}
                                detail={d}
                                value={answers[d.id]}
                                invalid={invalid}
                                onChange={(v) => onChange(d.id, v)}
                            />
                        ),
                )}
            </div>
        );
    }

    if (field.kind === 'text') {
        const text = typeof value === 'string' ? value : '';
        return (
            <div>
                {field.label && (
                    <label className="mb-2.5 block text-[15px] font-medium" htmlFor={`field-${field.id}`} style={{ color: 'var(--q-ink)', fontFamily: 'var(--q-sans)' }}>
                        {field.label}
                        {field.optional && (
                            <span className="ml-2 text-[11px] font-normal uppercase tracking-[0.12em]" style={eyebrowStyle}>
                                Optional
                            </span>
                        )}
                    </label>
                )}
                <textarea
                    id={`field-${field.id}`}
                    value={text}
                    rows={3}
                    onChange={(e) => onChange(field.id, e.target.value)}
                    onKeyDown={(e) => {
                        if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) onEnter();
                    }}
                    placeholder={field.placeholder}
                    className="quiz-field w-full min-w-0 resize-y rounded-[14px] px-5 py-4 text-[17px] outline-none transition focus:ring-2 focus:ring-[var(--q-primary)]"
                    style={{
                        background: 'var(--q-paper)',
                        border: `1.5px solid ${invalid && !field.optional && !text.trim() ? 'var(--q-danger)' : 'var(--q-hairline)'}`,
                        color: 'var(--q-ink)',
                        fontFamily: 'var(--q-sans)',
                    }}
                />
            </div>
        );
    }

    // goals: the same picker the questionnaire uses, shown inline under "No — let me update".
    return (
        <div className="rounded-3xl p-5" style={{ background: 'var(--q-paper)', border: '1px solid var(--q-hairline)' }}>
            <QuestionCard
                question={{
                    id: field.id,
                    question: 'Pick your updated goals',
                    type: 'goals',
                    options: [...GOAL_SELECTION_OPTIONS],
                }}
                value={value}
                onChange={(v) => onChange(field.id, v)}
                error={invalid && !(Array.isArray((value as { primary_goals?: unknown })?.primary_goals) && (value as { primary_goals: unknown[] }).primary_goals.length > 0)}
            />
        </div>
    );
}
