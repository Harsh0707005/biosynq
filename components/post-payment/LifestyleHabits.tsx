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
                <h2 className="mb-2" style={{ fontFamily: 'DM Serif Display, Georgia, serif', fontSize: '24px', color: '#111111' }}>Your Daily Lifestyle Habits</h2>
                <p className="text-sm" style={{ fontFamily: 'DM Sans, sans-serif', color: '#666' }}>Small patterns strongly influence metabolism, sleep, stress & nutrient needs.</p>
            </div>

            {/* Question 1: Sitting Hours */}
            <div>
                <label className="block text-sm font-semibold mb-2">
                    <span className="text-red-500 mr-1">*</span>
                    1️⃣ How many hours do you sit daily?
                </label>
                <div className="grid grid-cols-4 gap-2">
                    {['<4 hours', '4–6 hours', '6–8 hours', '>8 hours'].map(opt => (
                        <div
                            key={opt}
                            onClick={() => handleSelect('sittingHours', opt)}
                            className={`p-3 border-2 rounded-[6px] text-center cursor-pointer transition-all text-sm ${formData.sittingHours === opt
                                ? 'border-orange-500 bg-orange-50 text-gray-900 font-semibold'
                                : 'border-gray-300 text-gray-900'
                                }`}
                        >
                            {opt}
                        </div>
                    ))}
                </div>
            </div>

            {/* Question 2: Dehydration */}
            <div>
                <label className="block text-sm font-semibold mb-2">
                    <span className="text-red-500 mr-1">*</span>
                    2️⃣ How often do you feel dehydrated?
                </label>
                <div className="space-y-2">
                    {['Rarely', 'Sometimes', 'Often'].map(opt => (
                        <div
                            key={opt}
                            onClick={() => handleSelect('dehydrationFrequency', opt)}
                            className={`p-3 border-2 rounded-[6px] cursor-pointer transition-all text-sm ${formData.dehydrationFrequency === opt
                                ? 'border-orange-500 bg-orange-50 text-gray-900 font-semibold'
                                : 'border-gray-300 text-gray-900'
                                }`}
                        >
                            {opt}
                        </div>
                    ))}
                </div>
            </div>

            {/* Question 3: Smoking */}
            <div>
                <label className="block text-sm font-semibold mb-2">
                    <span className="text-red-500 mr-1">*</span>
                    3️⃣ Do you smoke?
                </label>
                <div className="space-y-2">
                    {['No', 'Occasionally', 'Frequently'].map(opt => (
                        <div
                            key={opt}
                            onClick={() => handleSelect('smoking', opt)}
                            className={`p-3 border-2 rounded-[6px] cursor-pointer transition-all text-sm ${formData.smoking === opt
                                ? 'border-orange-500 bg-orange-50 text-gray-900 font-semibold'
                                : 'border-gray-300 text-gray-900'
                                }`}
                        >
                            {opt}
                        </div>
                    ))}
                </div>
            </div>

            {/* Question 4: Appetite */}
            <div>
                <label className="block text-sm font-semibold mb-2">
                    <span className="text-red-500 mr-1">*</span>
                    4️⃣ How is your appetite usually?
                </label>
                <div className="space-y-2">
                    {['Low', 'Normal', 'High'].map(opt => (
                        <div
                            key={opt}
                            onClick={() => handleSelect('appetite', opt)}
                            className={`p-3 border-2 rounded-[6px] cursor-pointer transition-all text-sm ${formData.appetite === opt
                                ? 'border-orange-500 bg-orange-50 text-gray-900 font-semibold'
                                : 'border-gray-300 text-gray-900'
                                }`}
                        >
                            {opt}
                        </div>
                    ))}
                </div>
            </div>

            {/* Dynamic Follow-up: Gut Symptoms */}
            {hasGutSymptoms && (
                <div className="p-5 space-y-4">
                    <p className="font-semibold text-green-900 mb-4">
                        Since you reported some digestion or gut-related symptoms, we'd like to understand your pattern a little more
                    </p>
                    
                    <div>
                        <label className="block text-sm font-semibold mb-2">
                            (a) When do you experience bloating the most?
                        </label>
                        <div className="space-y-2">
                            {['After heavy meals', 'After most meals', 'Random', 'Rarely'].map(opt => (
                                <div
                                    key={opt}
                                    onClick={() => handleSelect('bloatingWhen', opt)}
                                    className={`p-3 border-2 rounded-[6px] cursor-pointer transition-all text-sm ${formData.bloatingWhen === opt
                                        ? 'border-orange-500 bg-orange-50 text-gray-900 font-semibold'
                                        : 'border-gray-300 text-gray-900'
                                        }`}
                                >
                                    {opt}
                                </div>
                            ))}
                        </div>
                    </div>

                    <div>
                        <label className="block text-sm font-semibold mb-2">
                            (b) How would you describe your bowel patterns (motions)?
                        </label>
                        <div className="space-y-2">
                            {['Mostly constipated', 'Mostly loose', 'Alternating', 'Regular'].map(opt => (
                                <div
                                    key={opt}
                                    onClick={() => handleSelect('bowelPatterns', opt)}
                                    className={`p-3 border-2 rounded-[6px] cursor-pointer transition-all text-sm ${formData.bowelPatterns === opt
                                        ? 'border-orange-500 bg-orange-50 text-gray-900 font-semibold'
                                        : 'border-gray-300 text-gray-900'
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
                <div className="p-5 space-y-4">
                    <p className="font-semibold text-indigo-900 mb-4">
                        You selected a sleep-related concern earlier. These details help us optimise your sleep & recovery nutrients.
                    </p>
                    
                    <div>
                        <label className="block text-sm font-semibold mb-2">
                            What affects your sleep the most?
                        </label>
                        <div className="space-y-2">
                            {['Overthinking', 'Irregular routine', 'Screen time', 'Late meals', 'Not sure'].map(opt => (
                                <div
                                    key={opt}
                                    onClick={() => handleSelect('sleepAffectedBy', opt)}
                                    className={`p-3 border-2 rounded-[6px] cursor-pointer transition-all text-sm ${formData.sleepAffectedBy === opt
                                        ? 'border-orange-500 bg-orange-50 text-gray-900 font-semibold'
                                        : 'border-gray-300 text-gray-900'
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
            <div className="p-4" style={{ background: '#FFF5F0', border: '1px solid #FF4800', borderRadius: '6px' }}>
                <p className="text-sm" style={{ fontFamily: 'DM Sans, sans-serif', color: '#666' }}>
                    These insights help us customise your metabolism, sleep & gut optimisation.
                </p>
            </div>

            <button
                onClick={handleSave}
                disabled={loading}
                className="w-full text-white py-3 font-semibold text-sm flex items-center justify-center gap-2 disabled:opacity-50 transition"
                style={{ background: '#111111', borderRadius: '6px', fontFamily: 'DM Sans, sans-serif' }}
            >
                {loading ? 'Saving...' : 'Continue'}
                <ArrowRight size={20} />
            </button>
        </div>
    );
}
