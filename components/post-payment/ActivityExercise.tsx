'use client';

import { useState } from 'react';

export default function ActivityExercise({ onNext, initialData }: { onNext: () => void, initialData?: any }) {
    const [loading, setLoading] = useState(false);
    const [formData, setFormData] = useState({
        activityLevel: initialData?.activityLevel || '',
        exerciseFrequency: initialData?.exerciseFrequency || '',
        exerciseType: initialData?.exerciseType || [] as string[],
        jobNature: initialData?.jobNature || ''
    });

    const handleSelect = (field: string, value: string) => {
        setFormData(prev => ({ ...prev, [field]: value }));
    };

    const toggleExercise = (type: string) => {
        setFormData(prev => {
            const exists = prev.exerciseType.includes(type);
            return {
                ...prev,
                exerciseType: exists
                    ? prev.exerciseType.filter((t: string) => t !== type)
                    : [...prev.exerciseType, type]
            };
        });
    };

    const handleSave = async () => {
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
                <h2 className="text-xl font-bold text-slate-800 mb-2">Activity & Exercise</h2>
                <p className="text-slate-500">How active are you in your daily life?</p>
            </div>

            {/* Activity Level */}
            <div>
                <label className="block text-sm font-medium text-slate-700 mb-3">Daily Activity Level</label>
                <div className="space-y-3">
                    {[
                        { val: 'sedentary', label: 'Sedentary (Desk job, limited movement)' },
                        { val: 'light', label: 'Lightly Active (1-3 days/week)' },
                        { val: 'moderate', label: 'Moderately Active (3-5 days/week)' },
                        { val: 'active', label: 'Very Active (Daily exercise / Physical job)' }
                    ].map(opt => (
                        <div
                            key={opt.val}
                            onClick={() => handleSelect('activityLevel', opt.val)}
                            className={`p-4 border rounded-xl cursor-pointer transition-all flex items-center justify-between ${formData.activityLevel === opt.val
                                ? 'border-blue-500 bg-blue-50 text-blue-700 font-bold'
                                : 'border-slate-200 hover:border-blue-200 text-slate-600'
                                }`}
                        >
                            {opt.label}
                            {formData.activityLevel === opt.val && <span className="text-blue-500">✓</span>}
                        </div>
                    ))}
                </div>
            </div>

            {/* Exercise Types */}
            <div>
                <label className="block text-sm font-medium text-slate-700 mb-3">Types of Exercise</label>
                <div className="flex flex-wrap gap-2">
                    {['Cardio/Running', 'Weightlifting', 'Yoga/Pilates', 'Sports', 'Walking', 'None'].map(type => (
                        <div
                            key={type}
                            onClick={() => toggleExercise(type)}
                            className={`px-4 py-2 border rounded-full text-sm cursor-pointer transition-all ${formData.exerciseType.includes(type)
                                ? 'border-blue-500 bg-blue-50 text-blue-700 font-bold'
                                : 'border-slate-200 hover:border-blue-200 text-slate-600'
                                }`}
                        >
                            {type}
                        </div>
                    ))}
                </div>
            </div>

            {/* Job Nature */}
            <div>
                <label className="block text-sm font-medium text-slate-700 mb-3">Nature of Job</label>
                <select
                    className="w-full p-3 border border-slate-200 rounded-xl outline-none focus:border-blue-500 bg-white"
                    onChange={(e) => handleSelect('jobNature', e.target.value)}
                    value={formData.jobNature}
                >
                    <option value="">Select</option>
                    <option value="desk">Desk Bound / Sitting</option>
                    <option value="standing">Standing / Walking</option>
                    <option value="labor">Physical Labor</option>
                    <option value="travel">Frequent Travel</option>
                </select>
            </div>

            <button
                onClick={handleSave}
                disabled={loading}
                className="w-full bg-blue-600 text-white py-4 rounded-xl font-bold hover:bg-blue-700 disabled:opacity-50 transition-colors mt-4"
            >
                {loading ? 'Saving...' : 'Next Step'}
            </button>
        </div>
    );
}
