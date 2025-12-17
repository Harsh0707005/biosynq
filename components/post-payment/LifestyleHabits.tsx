'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';

export default function LifestyleHabits({ onNext, initialData }: { onNext: () => void, initialData?: any }) {
    const router = useRouter(); // To redirect if needed, though parent handles orchestration
    const [loading, setLoading] = useState(false);
    const [formData, setFormData] = useState({
        sleepDuration: initialData?.sleepDuration || '',
        sleepQuality: initialData?.sleepQuality || '',
        smoking: initialData?.smoking || 'Never',
        alcohol: initialData?.alcohol || 'Never',
        stressLevel: initialData?.stressLevel || 5
    });

    const handleSelect = (field: string, value: any) => {
        setFormData(prev => ({ ...prev, [field]: value }));
    };

    const handleSave = async () => {
        if (!formData.sleepDuration) {
            alert('Please select sleep duration');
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

            // This is the last step
            onNext(); // Parent will redirect to completion page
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
                <h2 className="text-xl font-bold text-slate-800 mb-2">Lifestyle & Habits</h2>
                <p className="text-slate-500">Final step! How do you manage your daily life?</p>
            </div>

            {/* Sleep */}
            <div>
                <label className="block text-sm font-medium text-slate-700 mb-3">Average Sleep (Hours/Night)</label>
                <div className="flex gap-2">
                    {['< 5 hrs', '5 - 7 hrs', '7 - 9 hrs', '9+ hrs'].map(opt => (
                        <div
                            key={opt}
                            onClick={() => handleSelect('sleepDuration', opt)}
                            className={`flex-1 p-3 border rounded-xl text-center cursor-pointer transition-all ${formData.sleepDuration === opt
                                ? 'border-indigo-500 bg-indigo-50 text-indigo-700 font-bold'
                                : 'border-slate-200 hover:border-indigo-200 text-slate-600'
                                }`}
                        >
                            {opt}
                        </div>
                    ))}
                </div>
            </div>

            {/* Smoking & Alcohol */}
            <div className="grid grid-cols-2 gap-4">
                <div>
                    <label className="block text-sm font-medium text-slate-700 mb-2">Smoking</label>
                    <select
                        className="w-full p-3 border border-slate-200 rounded-xl outline-none focus:border-indigo-500 bg-white"
                        onChange={(e) => handleSelect('smoking', e.target.value)}
                        value={formData.smoking}
                    >
                        <option value="Never">Never</option>
                        <option value="Occasional">Occasional</option>
                        <option value="Regular">Regular</option>
                        <option value="Heavy">Heavy</option>
                    </select>
                </div>
                <div>
                    <label className="block text-sm font-medium text-slate-700 mb-2">Alcohol</label>
                    <select
                        className="w-full p-3 border border-slate-200 rounded-xl outline-none focus:border-indigo-500 bg-white"
                        onChange={(e) => handleSelect('alcohol', e.target.value)}
                        value={formData.alcohol}
                    >
                        <option value="Never">Never</option>
                        <option value="Socially">Socially</option>
                        <option value="Weekly">Weekly</option>
                        <option value="Daily">Daily</option>
                    </select>
                </div>
            </div>

            {/* Stress Level */}
            <div>
                <label className="block text-sm font-medium text-slate-700 mb-2">
                    Stress Level (1 = Zen, 10 = Burnout)
                </label>
                <div className="flex items-center gap-4">
                    <span className="text-slate-400 text-sm">1</span>
                    <input
                        type="range"
                        min="1"
                        max="10"
                        value={formData.stressLevel}
                        onChange={(e) => handleSelect('stressLevel', parseInt(e.target.value))}
                        className="w-full accent-indigo-600 h-2 bg-slate-200 rounded-lg appearance-none cursor-pointer"
                    />
                    <span className="text-slate-400 text-sm">10</span>
                </div>
                <div className="text-center font-bold text-indigo-600 mt-2">{formData.stressLevel} / 10</div>
            </div>

            <button
                onClick={handleSave}
                disabled={loading}
                className="w-full bg-slate-900 text-white py-4 rounded-xl font-bold hover:bg-slate-800 disabled:opacity-50 transition-colors mt-4"
            >
                {loading ? 'Completing Profile...' : 'Complete Profile'}
            </button>
        </div>
    );
}
