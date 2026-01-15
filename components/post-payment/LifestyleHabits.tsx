'use client';

import { useState, useEffect } from 'react';
import { ArrowRight } from 'lucide-react';

export default function LifestyleHabits({ onNext, initialData }: { onNext: () => void, initialData?: any }) {
    const [loading, setLoading] = useState(false);
    const [quizResponses, setQuizResponses] = useState<any>({});
    const [formData, setFormData] = useState({
        sittingHours: initialData?.sittingHours || '',
        dehydrationFrequency: initialData?.dehydrationFrequency || '',
        smoking: initialData?.smoking || '',
        appetite: initialData?.appetite || '',
        // Gut follow-up
        bloatingWhen: initialData?.bloatingWhen || '',
        bowelPatterns: initialData?.bowelPatterns || '',
        // Sleep follow-up
        sleepAffectedBy: initialData?.sleepAffectedBy || '',
    });

    // Fetch initial quiz responses to check for gut/sleep issues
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

    const hasGutSymptoms = quizResponses.gut_issues && 
        Array.isArray(quizResponses.gut_issues) && 
        quizResponses.gut_issues.length > 0 &&
        !quizResponses.gut_issues.includes('None of these');

    const hasSleepIssues = quizResponses.sleep_quality === 'Poor' ||
        quizResponses.sleep_hours && Number(quizResponses.sleep_hours) < 6 ||
        quizResponses.wake_refreshed === 'Never' ||
        quizResponses.wake_refreshed === 'Sometimes';

    const handleSelect = (field: string, value: string) => {
        setFormData(prev => ({ ...prev, [field]: value }));
    };

    const handleSave = async () => {
        if (!formData.sittingHours || !formData.dehydrationFrequency || !formData.smoking || !formData.appetite) {
            alert('Please answer all required questions.');
            return;
        }

        setLoading(true);
        try {
            await fetch('/api/secondary-quiz/save', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    category: 'lifestyle',
                    questionId: 'lifestyle_comprehensive',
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
                <h2 className="text-2xl font-bold text-slate-800 mb-2">Your Daily Lifestyle Habits</h2>
                <p className="text-slate-500">Small patterns strongly influence metabolism, sleep, stress & nutrient needs.</p>
            </div>

            {/* Question 1: Sitting Hours */}
            <div>
                <label className="block text-sm font-medium text-slate-700 mb-3">
                    <span className="text-red-500 mr-1">*</span>
                    1️⃣ How many hours do you sit daily?
                </label>
                <div className="grid grid-cols-4 gap-2">
                    {['<4 hours', '4–6 hours', '6–8 hours', '>8 hours'].map(opt => (
                        <div
                            key={opt}
                            onClick={() => handleSelect('sittingHours', opt)}
                            className={`p-3 border-2 rounded-xl text-center cursor-pointer transition-all ${formData.sittingHours === opt
                                ? 'border-teal-500 bg-teal-50 text-teal-700 font-bold'
                                : 'border-slate-200 hover:border-teal-200 text-slate-600'
                                }`}
                        >
                            {opt}
                        </div>
                    ))}
                </div>
            </div>

            {/* Question 2: Dehydration */}
            <div>
                <label className="block text-sm font-medium text-slate-700 mb-3">
                    <span className="text-red-500 mr-1">*</span>
                    2️⃣ How often do you feel dehydrated?
                </label>
                <div className="space-y-2">
                    {['Rarely', 'Sometimes', 'Often'].map(opt => (
                        <div
                            key={opt}
                            onClick={() => handleSelect('dehydrationFrequency', opt)}
                            className={`p-3 border-2 rounded-xl cursor-pointer transition-all ${formData.dehydrationFrequency === opt
                                ? 'border-teal-500 bg-teal-50 text-teal-700 font-bold'
                                : 'border-slate-200 hover:border-teal-200 text-slate-600'
                                }`}
                        >
                            {opt}
                        </div>
                    ))}
                </div>
            </div>

            {/* Question 3: Smoking */}
            <div>
                <label className="block text-sm font-medium text-slate-700 mb-3">
                    <span className="text-red-500 mr-1">*</span>
                    3️⃣ Do you smoke?
                </label>
                <div className="space-y-2">
                    {['No', 'Occasionally', 'Frequently'].map(opt => (
                        <div
                            key={opt}
                            onClick={() => handleSelect('smoking', opt)}
                            className={`p-3 border-2 rounded-xl cursor-pointer transition-all ${formData.smoking === opt
                                ? 'border-teal-500 bg-teal-50 text-teal-700 font-bold'
                                : 'border-slate-200 hover:border-teal-200 text-slate-600'
                                }`}
                        >
                            {opt}
                        </div>
                    ))}
                </div>
            </div>

            {/* Question 4: Appetite */}
            <div>
                <label className="block text-sm font-medium text-slate-700 mb-3">
                    <span className="text-red-500 mr-1">*</span>
                    4️⃣ How is your appetite usually?
                </label>
                <div className="space-y-2">
                    {['Low', 'Normal', 'High'].map(opt => (
                        <div
                            key={opt}
                            onClick={() => handleSelect('appetite', opt)}
                            className={`p-3 border-2 rounded-xl cursor-pointer transition-all ${formData.appetite === opt
                                ? 'border-teal-500 bg-teal-50 text-teal-700 font-bold'
                                : 'border-slate-200 hover:border-teal-200 text-slate-600'
                                }`}
                        >
                            {opt}
                        </div>
                    ))}
                </div>
            </div>

            {/* Dynamic Follow-up: Gut Symptoms */}
            {hasGutSymptoms && (
                <div className="bg-green-50 border-2 border-green-200 rounded-xl p-6 space-y-4">
                    <p className="font-semibold text-green-900 mb-4">
                        Since you reported some digestion or gut-related symptoms, we'd like to understand your pattern a little more
                    </p>
                    
                    <div>
                        <label className="block text-sm font-medium text-slate-700 mb-3">
                            (a) When do you experience bloating the most?
                        </label>
                        <div className="space-y-2">
                            {['After heavy meals', 'After most meals', 'Random', 'Rarely'].map(opt => (
                                <div
                                    key={opt}
                                    onClick={() => handleSelect('bloatingWhen', opt)}
                                    className={`p-3 border-2 rounded-xl cursor-pointer transition-all ${formData.bloatingWhen === opt
                                        ? 'border-green-500 bg-green-100 text-green-700 font-bold'
                                        : 'border-slate-200 hover:border-green-200 text-slate-600'
                                        }`}
                                >
                                    {opt}
                                </div>
                            ))}
                        </div>
                    </div>

                    <div>
                        <label className="block text-sm font-medium text-slate-700 mb-3">
                            (b) How would you describe your bowel patterns (motions)?
                        </label>
                        <div className="space-y-2">
                            {['Mostly constipated', 'Mostly loose', 'Alternating', 'Regular'].map(opt => (
                                <div
                                    key={opt}
                                    onClick={() => handleSelect('bowelPatterns', opt)}
                                    className={`p-3 border-2 rounded-xl cursor-pointer transition-all ${formData.bowelPatterns === opt
                                        ? 'border-green-500 bg-green-100 text-green-700 font-bold'
                                        : 'border-slate-200 hover:border-green-200 text-slate-600'
                                        }`}
                                >
                                    {opt}
                                </div>
                            ))}
                        </div>
                    </div>
                </div>
            )}

            {/* Dynamic Follow-up: Sleep Issues */}
            {hasSleepIssues && (
                <div className="bg-indigo-50 border-2 border-indigo-200 rounded-xl p-6 space-y-4">
                    <p className="font-semibold text-indigo-900 mb-4">
                        You selected a sleep-related concern earlier. These details help us optimise your sleep & recovery nutrients.
                    </p>
                    
                    <div>
                        <label className="block text-sm font-medium text-slate-700 mb-3">
                            What affects your sleep the most?
                        </label>
                        <div className="space-y-2">
                            {['Overthinking', 'Irregular routine', 'Screen time', 'Late meals', 'Not sure'].map(opt => (
                                <div
                                    key={opt}
                                    onClick={() => handleSelect('sleepAffectedBy', opt)}
                                    className={`p-3 border-2 rounded-xl cursor-pointer transition-all ${formData.sleepAffectedBy === opt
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
                    These insights help us customize your metabolism, sleep & gut optimization.
                </p>
            </div>

            <button
                onClick={handleSave}
                disabled={loading}
                className="w-full bg-gradient-to-r from-teal-500 to-cyan-500 text-white py-4 rounded-full font-bold text-lg shadow-lg hover:shadow-xl transition-all transform hover:-translate-y-1 flex items-center justify-center gap-2 disabled:opacity-50"
            >
                {loading ? 'Saving...' : 'Continue'}
                <ArrowRight size={20} />
            </button>
        </div>
    );
}
