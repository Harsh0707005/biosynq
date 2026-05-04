'use client';

import { useEffect, useMemo, useState } from 'react';
import type { QuizScreen } from '@/lib/types/quiz';

type SaveState = 'idle' | 'saving' | 'saved' | 'error';

function parseCsv(input: string): string[] {
  return input
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

export default function AdminQuestionnairePage() {
  const [screens, setScreens] = useState<QuizScreen[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string>('');
  const [saveState, setSaveState] = useState<SaveState>('idle');

  useEffect(() => {
    fetch('/api/admin/settings/questionnaire')
      .then(async (res) => {
        if (!res.ok) throw new Error('Failed to load questionnaire config');
        return res.json();
      })
      .then((data) => {
        setScreens(Array.isArray(data?.screens) ? data.screens : []);
      })
      .catch((e: Error) => setError(e.message))
      .finally(() => setLoading(false));
  }, []);

  const questionCount = useMemo(
    () => screens.reduce((acc, screen) => acc + screen.questions.length, 0),
    [screens],
  );

  const updateScreen = (screenIndex: number, updates: Partial<QuizScreen>) => {
    setScreens((prev) =>
      prev.map((s, i) => (i === screenIndex ? { ...s, ...updates } : s)),
    );
    setSaveState('idle');
  };

  const updateQuestion = (
    screenIndex: number,
    questionIndex: number,
    updates: Partial<QuizScreen['questions'][number]>,
  ) => {
    setScreens((prev) =>
      prev.map((screen, i) =>
        i !== screenIndex
          ? screen
          : {
              ...screen,
              questions: screen.questions.map((q, j) =>
                j === questionIndex ? { ...q, ...updates } : q,
              ),
            },
      ),
    );
    setSaveState('idle');
  };

  const updateOption = (
    screenIndex: number,
    questionIndex: number,
    optionIndex: number,
    value: string,
  ) => {
    const currentOptions = screens[screenIndex]?.questions[questionIndex]?.options ?? [];
    const nextOptions = currentOptions.map((opt, i) => (i === optionIndex ? value : opt));
    updateQuestion(screenIndex, questionIndex, { options: nextOptions });
  };

  const handleSave = async () => {
    setSaveState('saving');
    setError('');
    try {
      const res = await fetch('/api/admin/settings/questionnaire', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ screens }),
      });
      if (!res.ok) throw new Error('Failed to save questionnaire');
      setSaveState('saved');
    } catch (e: unknown) {
      setSaveState('error');
      setError(e instanceof Error ? e.message : 'Failed to save questionnaire');
    }
  };

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="h-8 w-64 rounded bg-slate-200 animate-pulse" />
        <div className="h-28 rounded-2xl bg-slate-200 animate-pulse" />
        <div className="h-28 rounded-2xl bg-slate-200 animate-pulse" />
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-6xl">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Questionnaire</h1>
          <p className="text-slate-500 text-sm mt-1">
            Edit quiz content and publish to the live questionnaire.
          </p>
          <p className="text-xs text-slate-400 mt-2">
            {screens.length} screens · {questionCount} questions
          </p>
        </div>
        <button
          type="button"
          onClick={handleSave}
          disabled={saveState === 'saving'}
          className="rounded-lg bg-teal-600 text-white px-4 py-2 text-sm font-medium hover:bg-teal-700 disabled:opacity-60"
        >
          {saveState === 'saving' ? 'Saving...' : 'Save & Publish'}
        </button>
      </div>

      {saveState === 'saved' ? (
        <div className="rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-700">
          Questionnaire updated and published.
        </div>
      ) : null}
      {error ? (
        <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          {error}
        </div>
      ) : null}

      <div className="space-y-4">
        {screens.map((screen, screenIndex) => (
          <details
            key={screen.id}
            className="rounded-xl border border-slate-200 bg-white shadow-sm"
            open={screenIndex === 0}
          >
            <summary className="cursor-pointer list-none px-4 py-3 border-b border-slate-100">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold text-slate-900">{screen.title}</p>
                  <p className="text-xs text-slate-500">
                    id: {screen.id} · {screen.questions.length} questions
                  </p>
                </div>
              </div>
            </summary>

            <div className="p-4 space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-500 mb-1">Screen title</label>
                  <input
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    value={screen.title}
                    onChange={(e) => updateScreen(screenIndex, { title: e.target.value })}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-500 mb-1">Screen subtitle</label>
                  <input
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    value={screen.subtitle ?? ''}
                    onChange={(e) => updateScreen(screenIndex, { subtitle: e.target.value || undefined })}
                  />
                </div>
              </div>

              <div className="space-y-3">
                {screen.questions.map((q, questionIndex) => (
                  <div key={q.id} className="rounded-lg border border-slate-200 p-3">
                    <div className="flex items-center justify-between mb-2">
                      <p className="text-sm font-semibold text-slate-800">{q.id}</p>
                      <span className="text-xs text-slate-500">{q.type}</span>
                    </div>

                    <div className="space-y-2">
                      <div>
                        <label className="block text-xs font-semibold text-slate-500 mb-1">Question text</label>
                        <input
                          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                          value={q.question}
                          onChange={(e) =>
                            updateQuestion(screenIndex, questionIndex, { question: e.target.value })
                          }
                        />
                      </div>

                      {q.placeholder !== undefined ? (
                        <div>
                          <label className="block text-xs font-semibold text-slate-500 mb-1">Placeholder</label>
                          <input
                            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                            value={q.placeholder ?? ''}
                            onChange={(e) =>
                              updateQuestion(screenIndex, questionIndex, {
                                placeholder: e.target.value || undefined,
                              })
                            }
                          />
                        </div>
                      ) : null}

                      {Array.isArray(q.options) ? (
                        <div>
                          <label className="block text-xs font-semibold text-slate-500 mb-2">
                            Options
                          </label>
                          <div className="space-y-2">
                            {q.options.map((option, optionIndex) => (
                              <div key={`${q.id}-opt-${optionIndex}`} className="flex items-center gap-2">
                                <span className="w-6 text-xs text-slate-400 font-semibold">
                                  {String.fromCharCode(65 + optionIndex)}.
                                </span>
                                <input
                                  className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm"
                                  value={option}
                                  onChange={(e) =>
                                    updateOption(screenIndex, questionIndex, optionIndex, e.target.value)
                                  }
                                />
                              </div>
                            ))}
                          </div>
                        </div>
                      ) : null}

                      {q.conditional ? (
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                          <div>
                            <label className="block text-xs font-semibold text-slate-500 mb-1">Conditional: dependsOn</label>
                            <input
                              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                              value={q.conditional.dependsOn}
                              onChange={(e) =>
                                updateQuestion(screenIndex, questionIndex, {
                                  conditional: {
                                    ...q.conditional!,
                                    dependsOn: e.target.value,
                                  },
                                })
                              }
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-semibold text-slate-500 mb-1">
                              Conditional value (single, comma list, or magic: __any_stress__, __any_concern__, __any_condition__, __includes_other__)
                            </label>
                            <input
                              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                              value={Array.isArray(q.conditional.value) ? q.conditional.value.join(', ') : q.conditional.value}
                              onChange={(e) => {
                                const raw = e.target.value;
                                const nextValue = raw.includes(',') ? parseCsv(raw) : raw;
                                updateQuestion(screenIndex, questionIndex, {
                                  conditional: {
                                    ...q.conditional!,
                                    value: nextValue,
                                  },
                                });
                              }}
                            />
                          </div>
                        </div>
                      ) : null}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </details>
        ))}
      </div>
    </div>
  );
}

