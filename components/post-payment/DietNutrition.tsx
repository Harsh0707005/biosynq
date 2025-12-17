'use client';

import { useState } from 'react';

export default function DietNutrition({ onNext, initialData }: { onNext: () => void, initialData?: any }) {
    const [loading, setLoading] = useState(false);
    const [formData, setFormData] = useState({
        dietType: initialData?.dietType || '',
        mealsPerDay: initialData?.mealsPerDay || '',
        allergies: initialData?.allergies || [] as string[],
        waterIntake: initialData?.waterIntake || '',
        caffeine: initialData?.caffeine || ''
    });

    const handleSelect = (field: string, value: string) => {
        setFormData(prev => ({ ...prev, [field]: value }));
    };

    const toggleAllergy = (allergy: string) => {
        setFormData(prev => {
            const exists = prev.allergies.includes(allergy);
            return {
                ...prev,
                allergies: exists
                    ? prev.allergies.filter((a: string) => a !== allergy)
                    : [...prev.allergies, allergy]
            };
        });
    };

    const handleSave = async () => {
        if (!formData.dietType || !formData.mealsPerDay) {
            alert('Please answer the required fields.');
            return;
        }

        setLoading(true);
        try {
            await fetch('/api/secondary-quiz/save', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    category: 'diet',
                    questionId: 'diet_comprehensive',
                    answer: formData
                })
            });
            onNext();
        } catch (e) {
            console.error(e);
            alert('Failed to save. Please try again.');
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="space-y-6">
            <div>
                <h2 className="text-xl font-bold text-slate-800 mb-2">Diet & Nutrition</h2>
                <p className="text-slate-500">Tell us about your eating habits.</p>
            </div>

            {/* Diet Type */}
            <div>
                <label className="block text-sm font-medium text-slate-700 mb-3">Dietary Preference</label>
                <div className="grid grid-cols-2 gap-3">
                    {['Omnivore', 'Vegetarian', 'Vegan', 'Paleo', 'Keto', 'Other'].map(type => (
                        <div
                            key={type}
                            onClick={() => handleSelect('dietType', type)}
                            className={`p-3 border rounded-xl text-center cursor-pointer transition-all ${formData.dietType === type
                                ? 'border-teal-500 bg-teal-50 text-teal-700 font-bold shadow-sm'
                                : 'border-slate-200 hover:border-teal-200 text-slate-600'
                                }`}
                        >
                            {type}
                        </div>
                    ))}
                </div>
            </div>

            {/* Meals Per Day */}
            <div>
                <label className="block text-sm font-medium text-slate-700 mb-3">Meals per day</label>
                <div className="flex gap-2">
                    {['1-2', '3', '4-5', 'Snacker'].map(opt => (
                        <div
                            key={opt}
                            onClick={() => handleSelect('mealsPerDay', opt)}
                            className={`flex-1 p-3 border rounded-xl text-center cursor-pointer transition-all ${formData.mealsPerDay === opt
                                ? 'border-teal-500 bg-teal-50 text-teal-700 font-bold'
                                : 'border-slate-200 hover:border-teal-200 text-slate-600'
                                }`}
                        >
                            {opt}
                        </div>
                    ))}
                </div>
            </div>

            {/* Allergies */}
            <div>
                <label className="block text-sm font-medium text-slate-700 mb-3">Allergies / Intolerances</label>
                <div className="flex flex-wrap gap-2">
                    {['Gluten', 'Dairy', 'Nuts', 'Soy', 'Shellfish', 'None'].map(item => (
                        <div
                            key={item}
                            onClick={() => toggleAllergy(item)}
                            className={`px-4 py-2 border rounded-full text-sm cursor-pointer transition-all ${formData.allergies.includes(item)
                                ? 'border-teal-500 bg-teal-50 text-teal-700 font-bold'
                                : 'border-slate-200 hover:border-teal-200 text-slate-600'
                                }`}
                        >
                            {item}
                        </div>
                    ))}
                </div>
            </div>

            {/* Water & Caffeine */}
            <div className="grid grid-cols-2 gap-4">
                <div>
                    <label className="block text-sm font-medium text-slate-700 mb-2">Water Intake</label>
                    <select
                        className="w-full p-3 border border-slate-200 rounded-xl outline-none focus:border-teal-500 bg-white"
                        onChange={(e) => handleSelect('waterIntake', e.target.value)}
                        value={formData.waterIntake}
                    >
                        <option value="">Select</option>
                        <option value="<1L">Less than 1L</option>
                        <option value="1-2L">1-2 Liters</option>
                        <option value="2-3L">2-3 Liters</option>
                        <option value=">3L">More than 3L</option>
                    </select>
                </div>
                <div>
                    <label className="block text-sm font-medium text-slate-700 mb-2">Caffeine</label>
                    <select
                        className="w-full p-3 border border-slate-200 rounded-xl outline-none focus:border-teal-500 bg-white"
                        onChange={(e) => handleSelect('caffeine', e.target.value)}
                        value={formData.caffeine}
                    >
                        <option value="">Select</option>
                        <option value="none">None</option>
                        <option value="1-2">1-2 cups</option>
                        <option value="3+">3+ cups</option>
                    </select>
                </div>
            </div>

            <button
                onClick={handleSave}
                disabled={loading}
                className="w-full bg-teal-600 text-white py-4 rounded-xl font-bold hover:bg-teal-700 disabled:opacity-50 transition-colors mt-4"
            >
                {loading ? 'Saving...' : 'Next Step'}
            </button>
        </div>
    );
}
