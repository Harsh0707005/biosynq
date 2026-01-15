'use client';

import { useState, useEffect } from 'react';
import { ArrowRight } from 'lucide-react';

export default function ActivityExercise({ onNext, initialData }: { onNext: () => void, initialData?: any }) {
    const [loading, setLoading] = useState(false);
    const [quizResponses, setQuizResponses] = useState<any>({});
    const [formData, setFormData] = useState({
        activityLevel: initialData?.activityLevel || '',
        exerciseRegular: initialData?.exerciseRegular || '',
        exerciseDaysPerWeek: initialData?.exerciseDaysPerWeek || '',
        // Stress follow-up
        stressContributors: initialData?.stressContributors || [] as string[],
        mentalExhaustion: initialData?.mentalExhaustion || '',
    });

    // Fetch initial quiz responses to check for stress symptoms
    useEffect(() => {
        const fetchQuizResponses = async () => {
            try {
                const response = await fetch('/api/dashboard');
                if (response.ok) {
                    const data = await response.json();
                    if (data.quizResponses) {
                        setQuizResponses(data.quizResponses);
                    }
                }
            } catch (error) {
                console.error('Error fetching quiz responses:', error);
            }
        };
        fetchQuizResponses();
    }, []);

    const hasStressSymptoms = quizResponses.stress_levels && 
        (quizResponses.stress_levels === 'High' || 
         quizResponses.stress_levels === 'Very High' ||
         (Array.isArray(quizResponses.stress_symptoms) && quizResponses.stress_symptoms.length > 0));

    const handleSelect = (field: string, value: string) => {
        setFormData(prev => ({ ...prev, [field]: value }));
    };

    const toggleMultiSelect = (field: 'stressContributors', value: string) => {
        setFormData(prev => {
            const list = prev[field];
            const exists = list.includes(value);
            return {
                ...prev,
                [field]: exists ? list.filter((v: string) => v !== value) : [...list, value]
            };
        });
    };

    const handleSave = async () => {
        if (!formData.activityLevel || !formData.exerciseRegular || !formData.exerciseDaysPerWeek) {
            alert('Please answer all required questions.');
            return;
        }

        setLoading(true);
        try {
            await fetch('/api/secondary-quiz/save', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    category: 'activity',
                    questionId: 'activity_comprehensive',
                    answer: formData
                })
            });
            onNext();
        } catch (e) {
            console.error(e);
            alert('Failed to save');
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="space-y-6">
            <div>
                <h2 className="text-2xl font-bold text-slate-800 mb-2">Your Daily Activity & Exercise</h2>
                <p className="text-slate-500">Helps us customize your energy, metabolism & recovery support.</p>
            </div>

            {/* Question 1: Activity Level */}
            <div>
                <label className="block text-sm font-medium text-slate-700 mb-3">
                    <span className="text-red-500 mr-1">*</span>
                    1️⃣ How active are you during the day?
                </label>
                <div className="space-y-2">
                    {['Sedentary', 'Lightly active', 'Moderately active', 'Very active'].map(opt => (
                        <div
                            key={opt}
                            onClick={() => handleSelect('activityLevel', opt)}
                            className={`p-4 border-2 rounded-xl cursor-pointer transition-all ${formData.activityLevel === opt
                                ? 'border-teal-500 bg-teal-50 text-teal-700 font-bold'
                                : 'border-slate-200 hover:border-teal-200 text-slate-600'
                                }`}
                        >
                            {opt}
                        </div>
                    ))}
                </div>
            </div>

            {/* Question 2: Exercise Regular */}
            <div>
                <label className="block text-sm font-medium text-slate-700 mb-3">
                    <span className="text-red-500 mr-1">*</span>
                    2️⃣ Do you exercise regularly?
                </label>
                <div className="space-y-2">
                    {['Yes, strength training', 'Yes, cardio', 'Yes, both', 'No'].map(opt => (
                        <div
                            key={opt}
                            onClick={() => handleSelect('exerciseRegular', opt)}
                            className={`p-4 border-2 rounded-xl cursor-pointer transition-all ${formData.exerciseRegular === opt
                                ? 'border-teal-500 bg-teal-50 text-teal-700 font-bold'
                                : 'border-slate-200 hover:border-teal-200 text-slate-600'
                                }`}
                        >
                            {opt}
                        </div>
                    ))}
                </div>
            </div>

            {/* Question 3: Exercise Days Per Week */}
            <div>
                <label className="block text-sm font-medium text-slate-700 mb-3">
                    <span className="text-red-500 mr-1">*</span>
                    3️⃣ How many days per week do you exercise?
                </label>
                <div className="grid grid-cols-4 gap-2">
                    {['0', '1–2', '3–4', '5+'].map(opt => (
                        <div
                            key={opt}
                            onClick={() => handleSelect('exerciseDaysPerWeek', opt)}
                            className={`p-3 border-2 rounded-xl text-center cursor-pointer transition-all ${formData.exerciseDaysPerWeek === opt
                                ? 'border-teal-500 bg-teal-50 text-teal-700 font-bold'
                                : 'border-slate-200 hover:border-teal-200 text-slate-600'
                                }`}
                        >
                            {opt}
                        </div>
                    ))}
                </div>
            </div>

            {/* Dynamic Follow-up: Stress Symptoms */}
            {hasStressSymptoms && (
                <div className="bg-indigo-50 border-2 border-indigo-200 rounded-xl p-6 space-y-4">
                    <p className="font-semibold text-indigo-900 mb-4">
                        You mentioned stress-related symptoms earlier. These quick questions help us fine-tune your stress & recovery support.
                    </p>
                    
                    <div>
                        <label className="block text-sm font-medium text-slate-700 mb-3">
                            (a) What contributes most to your stress? (Select all that apply)
                        </label>
                        <div className="space-y-2">
                            {['Work pressure', 'Sleep issues', 'Personal life', 'Continuous worry', 'Physical fatigue'].map(opt => (
                                <div
                                    key={opt}
                                    onClick={() => toggleMultiSelect('stressContributors', opt)}
                                    className={`p-3 border-2 rounded-xl cursor-pointer transition-all ${formData.stressContributors.includes(opt)
                                        ? 'border-indigo-500 bg-indigo-100 text-indigo-700 font-bold'
                                        : 'border-slate-200 hover:border-indigo-200 text-slate-600'
                                        }`}
                                >
                                    {opt}
                                </div>
                            ))}
                        </div>
                    </div>

                    <div>
                        <label className="block text-sm font-medium text-slate-700 mb-3">
                            (b) How often do you feel mentally exhausted?
                        </label>
                        <div className="space-y-2">
                            {['Rarely', 'Sometimes', 'Often'].map(opt => (
                                <div
                                    key={opt}
                                    onClick={() => handleSelect('mentalExhaustion', opt)}
                                    className={`p-3 border-2 rounded-xl cursor-pointer transition-all ${formData.mentalExhaustion === opt
                                        ? 'border-indigo-500 bg-indigo-100 text-indigo-700 font-bold'
                                        : 'border-slate-200 hover:border-indigo-200 text-slate-600'
                                        }`}
                                >
                                    {opt}
                                </div>
                            ))}
                        </div>
                    </div>
                </div>
            )}

            {/* Micro-Prompt */}
            <div className="bg-teal-50 border border-teal-200 rounded-xl p-4">
                <p className="text-teal-800 text-sm">
                    Movement levels influence energy, recovery & nutrient depletion.
                </p>
            </div>

            <button
                onClick={handleSave}
                disabled={loading}
                className="w-full bg-gradient-to-r from-teal-500 to-cyan-500 text-white py-4 rounded-full font-bold text-lg shadow-lg hover:shadow-xl transition-all transform hover:-translate-y-1 flex items-center justify-center gap-2 disabled:opacity-50"
            >
                {loading ? 'Saving...' : 'Next'}
                <ArrowRight size={20} />
            </button>
        </div>
    );
}
