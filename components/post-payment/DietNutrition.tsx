'use client';

import { useState, useEffect } from 'react';
import { ArrowRight } from 'lucide-react';

export default function DietNutrition({ onNext, initialData }: { onNext: () => void, initialData?: any }) {
    const [loading, setLoading] = useState(false);
    const [quizResponses, setQuizResponses] = useState<any>({});
    const [formData, setFormData] = useState({
        dietType: initialData?.dietType || '',
        fruitsVegetables: initialData?.fruitsVegetables || '',
        waterIntake: initialData?.waterIntake || '',
        alcohol: initialData?.alcohol || '',
        teaCoffee: initialData?.teaCoffee || '',
        // Hair follow-up
        hairChangesDuration: initialData?.hairChangesDuration || '',
        hairFallStress: initialData?.hairFallStress || '',
        // Skin follow-up - normalize old format
        breakoutsWhen: initialData?.breakoutsWhen === 'Around menstrual cycle (female only)' 
            ? 'Around Menstrual Cycle' 
            : (initialData?.breakoutsWhen || ''),
        skinOiliness: initialData?.skinOiliness || '',
    });

    // Fetch initial quiz responses to check for hair/skin concerns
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

    const hasHairConcerns = quizResponses.hair_concerns && 
        Array.isArray(quizResponses.hair_concerns) && 
        quizResponses.hair_concerns.length > 0 &&
        !quizResponses.hair_concerns.includes('None of these');

    const hasSkinConcerns = quizResponses.skin_concerns && 
        Array.isArray(quizResponses.skin_concerns) && 
        quizResponses.skin_concerns.length > 0 &&
        !quizResponses.skin_concerns.includes('None of these');

    const userGender = quizResponses.gender || '';
    const isFemale = userGender === 'Female';

    const handleSelect = (field: string, value: string) => {
        setFormData(prev => ({ ...prev, [field]: value }));
    };

    const handleSave = async () => {
        if (!formData.dietType || !formData.fruitsVegetables || !formData.waterIntake || !formData.alcohol || !formData.teaCoffee) {
            alert('Please answer all required questions.');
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
                <h2 className="text-2xl font-bold text-slate-800 mb-2">Your Diet & Nutrition Pattern</h2>
                <p className="text-slate-500">Helps us personalize absorption, metabolism & food-based recommendations.</p>
            </div>

            {/* Question 1: Diet Type */}
            <div>
                <label className="block text-sm font-medium text-slate-700 mb-3">
                    <span className="text-red-500 mr-1">*</span>
                    1️⃣ What best describes your daily diet?
                </label>
                <div className="grid grid-cols-2 gap-3">
                    {['Vegetarian', 'Non-vegetarian', 'Eggetarian', 'Vegan'].map(type => (
                        <div
                            key={type}
                            onClick={() => handleSelect('dietType', type)}
                            className={`p-4 border-2 rounded-xl text-center cursor-pointer transition-all ${formData.dietType === type
                                ? 'border-teal-500 bg-teal-50 text-teal-700 font-bold shadow-sm'
                                : 'border-slate-200 hover:border-teal-200 text-slate-600'
                                }`}
                        >
                            {type}
                        </div>
                    ))}
                </div>
            </div>

            {/* Question 2: Fruits & Vegetables */}
            <div>
                <label className="block text-sm font-medium text-slate-700 mb-3">
                    <span className="text-red-500 mr-1">*</span>
                    2️⃣ How often do you eat fruits & vegetables?
                </label>
                <div className="space-y-2">
                    {['Rarely', '1–2 servings/day', '3–4 servings/day', 'More than 4 servings/day'].map(opt => (
                        <div
                            key={opt}
                            onClick={() => handleSelect('fruitsVegetables', opt)}
                            className={`p-3 border-2 rounded-xl cursor-pointer transition-all ${formData.fruitsVegetables === opt
                                ? 'border-teal-500 bg-teal-50 text-teal-700 font-bold'
                                : 'border-slate-200 hover:border-teal-200 text-slate-600'
                                }`}
                        >
                            {opt}
                        </div>
                    ))}
                </div>
            </div>

            {/* Question 3: Water Intake */}
            <div>
                <label className="block text-sm font-medium text-slate-700 mb-3">
                    <span className="text-red-500 mr-1">*</span>
                    3️⃣ How much water do you drink daily?
                </label>
                <div className="space-y-2">
                    {['Less than 1 litre', '1–2 litres', 'More than 2 litres'].map(opt => (
                        <div
                            key={opt}
                            onClick={() => handleSelect('waterIntake', opt)}
                            className={`p-3 border-2 rounded-xl cursor-pointer transition-all ${formData.waterIntake === opt
                                ? 'border-teal-500 bg-teal-50 text-teal-700 font-bold'
                                : 'border-slate-200 hover:border-teal-200 text-slate-600'
                                }`}
                        >
                            {opt}
                        </div>
                    ))}
                </div>
            </div>

            {/* Question 4: Alcohol */}
            <div>
                <label className="block text-sm font-medium text-slate-700 mb-3">
                    <span className="text-red-500 mr-1">*</span>
                    4️⃣ Do you consume alcohol?
                </label>
                <div className="space-y-2">
                    {['Never', 'Occasionally', '1–2 times/week', 'Frequently'].map(opt => (
                        <div
                            key={opt}
                            onClick={() => handleSelect('alcohol', opt)}
                            className={`p-3 border-2 rounded-xl cursor-pointer transition-all ${formData.alcohol === opt
                                ? 'border-teal-500 bg-teal-50 text-teal-700 font-bold'
                                : 'border-slate-200 hover:border-teal-200 text-slate-600'
                                }`}
                        >
                            {opt}
                        </div>
                    ))}
                </div>
            </div>

            {/* Question 5: Tea/Coffee */}
            <div>
                <label className="block text-sm font-medium text-slate-700 mb-3">
                    <span className="text-red-500 mr-1">*</span>
                    5️⃣ How often do you drink tea or coffee?
                </label>
                <div className="space-y-2">
                    {['More than 3 cups a day', '1 to 2 cups daily', 'Rarely', 'Never'].map(opt => (
                        <div
                            key={opt}
                            onClick={() => handleSelect('teaCoffee', opt)}
                            className={`p-3 border-2 rounded-xl cursor-pointer transition-all ${formData.teaCoffee === opt
                                ? 'border-teal-500 bg-teal-50 text-teal-700 font-bold'
                                : 'border-slate-200 hover:border-teal-200 text-slate-600'
                                }`}
                        >
                            {opt}
                        </div>
                    ))}
                </div>
            </div>

            {/* Dynamic Follow-up: Hair Concerns */}
            {hasHairConcerns && (
                <div className="bg-blue-50 border-2 border-blue-200 rounded-xl p-6 space-y-4">
                    <p className="font-semibold text-blue-900 mb-4">
                        Since you mentioned hair concerns earlier, we'd like to understand this a bit better.
                    </p>
                    
                    <div>
                        <label className="block text-sm font-medium text-slate-700 mb-3">
                            (a) How long have you been noticing these hair changes?
                        </label>
                        <div className="space-y-2">
                            {['Less than 3 months', '3–6 months', 'More than 6 months'].map(opt => (
                                <div
                                    key={opt}
                                    onClick={() => handleSelect('hairChangesDuration', opt)}
                                    className={`p-3 border-2 rounded-xl cursor-pointer transition-all ${formData.hairChangesDuration === opt
                                        ? 'border-blue-500 bg-blue-100 text-blue-700 font-bold'
                                        : 'border-slate-200 hover:border-blue-200 text-slate-600'
                                        }`}
                                >
                                    {opt}
                                </div>
                            ))}
                        </div>
                    </div>

                    <div>
                        <label className="block text-sm font-medium text-slate-700 mb-3">
                            (b) Does hair fall increase during stress or lack of sleep?
                        </label>
                        <div className="space-y-2">
                            {['Yes', 'Sometimes', 'No', 'Not sure'].map(opt => (
                                <div
                                    key={opt}
                                    onClick={() => handleSelect('hairFallStress', opt)}
                                    className={`p-3 border-2 rounded-xl cursor-pointer transition-all ${formData.hairFallStress === opt
                                        ? 'border-blue-500 bg-blue-100 text-blue-700 font-bold'
                                        : 'border-slate-200 hover:border-blue-200 text-slate-600'
                                        }`}
                                >
                                    {opt}
                                </div>
                            ))}
                        </div>
                    </div>
                </div>
            )}

            {/* Dynamic Follow-up: Skin Concerns */}
            {hasSkinConcerns && (
                <div className="bg-pink-50 border-2 border-pink-200 rounded-xl p-6 space-y-4">
                    <p className="font-semibold text-pink-900 mb-4">
                        Based on the skin concerns you selected earlier, a few more details will help us personalise your plan better.
                    </p>
                    
                    <div>
                        <label className="block text-sm font-medium text-slate-700 mb-3">
                            (a) When do breakouts usually happen?
                        </label>
                        <div className="space-y-2">
                            {[
                                'During stress',
                                ...(isFemale ? ['Around Menstrual Cycle'] : []),
                                'After oily/junk food',
                                'Randomly',
                                'Rarely'
                            ].map(opt => (
                                <div
                                    key={opt}
                                    onClick={() => handleSelect('breakoutsWhen', opt)}
                                    className={`p-3 border-2 rounded-xl cursor-pointer transition-all ${formData.breakoutsWhen === opt
                                        ? 'border-pink-500 bg-pink-100 text-pink-700 font-bold'
                                        : 'border-slate-200 hover:border-pink-200 text-slate-600'
                                        }`}
                                >
                                    {opt}
                                </div>
                            ))}
                        </div>
                    </div>

                    <div>
                        <label className="block text-sm font-medium text-slate-700 mb-3">
                            (b) How would you describe your skin's oiliness?
                        </label>
                        <div className="space-y-2">
                            {['Very oily', 'Moderately oily', 'Combination', 'Mostly dry'].map(opt => (
                                <div
                                    key={opt}
                                    onClick={() => handleSelect('skinOiliness', opt)}
                                    className={`p-3 border-2 rounded-xl cursor-pointer transition-all ${formData.skinOiliness === opt
                                        ? 'border-pink-500 bg-pink-100 text-pink-700 font-bold'
                                        : 'border-slate-200 hover:border-pink-200 text-slate-600'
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
                    Your diet directly impacts how well your body absorbs nutrients.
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
