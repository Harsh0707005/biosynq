'use client';

import { useState, useEffect } from 'react';
import { ArrowRight, X } from 'lucide-react';

interface ConditionDetails {
    condition: string;
    duration: string;
    medication: string;
    medicationDetails?: string;
}

export default function MedicalHistory({ onNext, initialData }: { onNext: () => void, initialData?: any }) {
    const [loading, setLoading] = useState(false);
    const [quizResponses, setQuizResponses] = useState<any>({});
    const [userGender, setUserGender] = useState<string>('');
    const [showConditionPopup, setShowConditionPopup] = useState(false);
    const [selectedCondition, setSelectedCondition] = useState<string>('');
    const [conditionDetails, setConditionDetails] = useState<ConditionDetails[]>(initialData?.conditionDetails || []);
    const [formData, setFormData] = useState({
        conditions: initialData?.conditions || [] as string[],
        currentSupplements: initialData?.currentSupplements || '',
        supplementsList: initialData?.supplementsList || [] as string[],
        otherSupplement: initialData?.otherSupplement || '',
        allergies: initialData?.allergies || '',
        allergiesDetails: initialData?.allergiesDetails || '',
        // Male hormonal follow-up
        sexualChangesDuration: initialData?.sexualChangesDuration || '',
        morningErections: initialData?.morningErections || '',
        sexualDrive: initialData?.sexualDrive || '',
        // Female hormonal follow-up
        cycleLength: initialData?.cycleLength || '',
        periodsHeavyPainful: initialData?.periodsHeavyPainful || '',
        pmsSymptoms: initialData?.pmsSymptoms || [] as string[],
    });

    // Fetch initial quiz responses and user gender
    useEffect(() => {
        const fetchData = async () => {
            try {
                const response = await fetch('/api/dashboard');
                if (response.ok) {
                    const data = await response.json();
                    if (data.quizResponses) {
                        setQuizResponses(data.quizResponses);
                        setUserGender(data.quizResponses.gender || '');
                    }
                }
            } catch (error) {
                console.error('Error fetching data:', error);
            }
        };
        fetchData();
    }, []);

    // Prevent background scrolling when popup is open
    useEffect(() => {
        if (showConditionPopup) {
            document.body.style.overflow = 'hidden';
        } else {
            document.body.style.overflow = '';
        }
        return () => {
            document.body.style.overflow = '';
        };
    }, [showConditionPopup]);

    const maleHormonalSymptoms = Array.isArray(quizResponses.maleHormonalSymptoms)
        ? quizResponses.maleHormonalSymptoms
        : Array.isArray(quizResponses.male_hormonal_symptoms)
            ? quizResponses.male_hormonal_symptoms
            : [];

    const hasMaleHormonalSymptoms = userGender === 'Male' &&
        maleHormonalSymptoms.length > 0 &&
        !maleHormonalSymptoms.includes('None of these');

    const hasSexualPerformanceConcern = hasMaleHormonalSymptoms &&
        maleHormonalSymptoms.includes('Decreased confidence in sexual performance');

    const hasFemaleHormonalSymptoms = userGender === 'Female' && (
        quizResponses.periods_regular === 'No' ||
        quizResponses.pms_symptoms ||
        quizResponses.pcos_diagnosed === 'Yes'
    );

    const handleConditionSelect = (condition: string) => {
        if (condition === 'None of the above') {
            setFormData(prev => ({
                ...prev,
                conditions: ['None of the above']
            }));
            setConditionDetails([]);
            return;
        }

        // Remove "None of the above" if selecting a specific condition
        setFormData(prev => {
            const newConditions = prev.conditions.filter((c: string) => c !== 'None of the above');
            if (newConditions.includes(condition)) {
                // Remove condition
                setConditionDetails(prev => prev.filter(d => d.condition !== condition));
                return { ...prev, conditions: newConditions.filter((c: string) => c !== condition) };
            } else {
                // Add condition and show popup
                setSelectedCondition(condition);
                setShowConditionPopup(true);
                return { ...prev, conditions: [...newConditions, condition] };
            }
        });
    };

    const handleConditionPopupSave = (duration: string, medication: string, medicationDetails?: string) => {
        setConditionDetails(prev => {
            const existing = prev.findIndex(d => d.condition === selectedCondition);
            const newDetail = {
                condition: selectedCondition,
                duration,
                medication,
                medicationDetails: medication === 'Yes' ? medicationDetails : undefined,
            };
            
            if (existing >= 0) {
                const updated = [...prev];
                updated[existing] = newDetail;
                return updated;
            } else {
                return [...prev, newDetail];
            }
        });
        setShowConditionPopup(false);
        setSelectedCondition('');
    };

    const toggleMultiSelect = (field: 'supplementsList' | 'pmsSymptoms', value: string) => {
        setFormData(prev => {
            const list = prev[field];
            const exists = list.includes(value);
            return {
                ...prev,
                [field]: exists ? list.filter((v: string) => v !== value) : [...list, value]
            };
        });
    };

    const handleSelect = (field: string, value: string) => {
        setFormData(prev => ({ ...prev, [field]: value }));
    };

    const handleSave = async () => {
        if (!formData.conditions.length) {
            alert('Please answer all required questions.');
            return;
        }

        setLoading(true);
        try {
            await fetch('/api/secondary-quiz/save', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    category: 'medical',
                    questionId: 'medical_comprehensive',
                    answer: {
                        ...formData,
                        conditionDetails,
                    }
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

    const medicalConditions = [
        'Thyroid (Hypo / Hyper)',
        'Diabetes / Prediabetes',
        ...(userGender === 'Female' ? ['PCOS'] : []),
        ...(userGender === 'Male' ? ['Sexual performance concerns'] : []),
        'Hypertension (High BP)',
        'High Cholesterol',
        'Vitamin D Deficiency (diagnosed)',
        'Iron Deficiency / Anemia',
        'Anxiety Disorder / Panic Episodes',
        'None of the above',
    ];

    return (
        <div className="space-y-6">
            <div>
                <h2 className="mb-2" style={{ fontFamily: 'DM Serif Display, Georgia, serif', fontSize: '24px', color: '#111111' }}>Your Health Background</h2>
                <p className="text-sm" style={{ fontFamily: 'DM Sans, sans-serif', color: '#666' }}>We ask this to personalise safely and avoid interactions with medications.</p>
            </div>

            {/* Question 1: Medical Conditions */}
            <div>
                <label className="block text-sm font-semibold mb-2">
                    <span className="text-red-500 mr-1">*</span>
                    1️⃣ Have you been diagnosed with any medical conditions?
                </label>
                <div className="space-y-2">
                    {medicalConditions.map(condition => (
                        <div
                            key={condition}
                            onClick={() => handleConditionSelect(condition)}
                            className={`p-3 border-2 rounded-[6px] cursor-pointer transition-all text-sm ${formData.conditions.includes(condition)
                                ? 'border-red-500 bg-red-50 text-red-700 font-bold'
                                : 'border-slate-200 hover:border-red-200 text-slate-600'
                                }`}
                        >
                            {condition}
                        </div>
                    ))}
                </div>
            </div>

            {/* Question 3: Current Supplements */}
            <div>
                <label className="block text-sm font-semibold mb-2">
                    <span className="text-red-500 mr-1">*</span>
                    3️⃣ Are you currently taking any supplements?
                </label>
                <div className="space-y-2">
                    {['Yes, regularly', 'Yes, occasionally', 'No'].map(opt => (
                        <div
                            key={opt}
                            onClick={() => handleSelect('currentSupplements', opt)}
                            className={`p-3 border-2 rounded-[6px] cursor-pointer transition-all text-sm ${formData.currentSupplements === opt
                                ? 'border-orange-500 bg-orange-50 text-gray-900 font-semibold'
                                : 'border-gray-300 text-gray-900'
                                }`}
                        >
                            {opt}
                        </div>
                    ))}
                </div>
            </div>

            {/* Dynamic Follow-up: Supplements List */}
            {formData.currentSupplements !== 'No' && formData.currentSupplements && (
                <div className="bg-blue-50 border-2 border-blue-200 rounded-xl p-6 space-y-4">
                    <p className="font-semibold text-blue-900 mb-4">
                        Knowing what you currently take helps us in understanding your adaptability, avoid overlaps and create a cleaner, more effective plan.
                    </p>
                    
                    <div>
                        <label className="block text-sm font-semibold mb-2">
                            Which supplements do you currently take? (Select all that apply)
                        </label>
                        <div className="grid grid-cols-2 gap-2">
                            {['Multivitamin', 'Omega-3 / Fish Oil', 'Vitamin D', 'Magnesium', 'B-Complex', 'Biotin / Hair supplements', 'Probiotics', 'Protein Powder', 'Collagen', 'Creatine', 'Ashwagandha or other herbal supplements', 'Iron', 'Calcium', 'Other'].map(opt => (
                                <div
                                    key={opt}
                                    onClick={() => {
                                        if (opt === 'Other') {
                                            handleSelect('supplementsList', 'Other');
                                        } else {
                                            toggleMultiSelect('supplementsList', opt);
                                        }
                                    }}
                                    className={`p-3 border-2 rounded-[6px] cursor-pointer transition-all text-sm text-sm ${formData.supplementsList.includes(opt)
                                        ? 'border-blue-500 bg-blue-100 text-blue-700 font-bold'
                                        : 'border-slate-200 hover:border-blue-200 text-slate-600'
                                        }`}
                                >
                                    {opt}
                                </div>
                            ))}
                        </div>
                        {formData.supplementsList.includes('Other') && (
                            <input
                                type="text"
                                placeholder="Please specify..."
                                value={formData.otherSupplement}
                                onChange={(e) => handleSelect('otherSupplement', e.target.value)}
                                className="w-full mt-3 p-3 focus:outline-none"
                                style={{ border: '2px solid #CCC', borderRadius: '6px', fontFamily: 'DM Sans, sans-serif' }}
                                onFocus={(e) => (e.currentTarget.style.borderColor = '#FF4800')}
                                onBlur={(e) => (e.currentTarget.style.borderColor = '#CCC')}
                            />
                        )}
                    </div>
                </div>
            )}

            {/* Question 4: Allergies */}
            <div>
                <label className="block text-sm font-semibold mb-2">
                    <span className="text-red-500 mr-1">*</span>
                    4️⃣ Any known allergies?
                </label>
                <div className="space-y-2 mb-3">
                    {['Yes', 'No'].map(opt => (
                        <div
                            key={opt}
                            onClick={() => handleSelect('allergies', opt)}
                            className={`p-3 border-2 rounded-[6px] cursor-pointer transition-all text-sm ${formData.allergies === opt
                                ? 'border-orange-500 bg-orange-50 text-gray-900 font-semibold'
                                : 'border-gray-300 text-gray-900'
                                }`}
                        >
                            {opt}
                        </div>
                    ))}
                </div>
                {formData.allergies === 'Yes' && (
                    <input
                        type="text"
                        placeholder="Please specify your allergies..."
                        value={formData.allergiesDetails}
                        onChange={(e) => handleSelect('allergiesDetails', e.target.value)}
                        className="w-full p-3 focus:outline-none"
                        style={{ border: '2px solid #CCC', borderRadius: '6px', fontFamily: 'DM Sans, sans-serif' }}
                        onFocus={(e) => (e.currentTarget.style.borderColor = '#FF4800')}
                        onBlur={(e) => (e.currentTarget.style.borderColor = '#CCC')}
                    />
                )}
            </div>

            {/* Dynamic Follow-up: Male Hormonal */}
            {hasMaleHormonalSymptoms && (
                <div className="bg-purple-50 border-2 border-purple-200 rounded-xl p-6 space-y-4">
                    <p className="font-semibold text-purple-900 mb-4">
                        A few details about the changes you mentioned will help us personalize your support.
                    </p>
                    
                    <div>
                        <label className="block text-sm font-semibold mb-2">
                            (a) How long have you been noticing this change?
                        </label>
                        <div className="space-y-2">
                            {['Less than 3 months', '3–6 months', 'More than 6 months', 'Not sure'].map(opt => (
                                <div
                                    key={opt}
                                    onClick={() => handleSelect('sexualChangesDuration', opt)}
                                    className={`p-3 border-2 rounded-[6px] cursor-pointer transition-all text-sm ${formData.sexualChangesDuration === opt
                                        ? 'border-purple-500 bg-purple-100 text-purple-700 font-bold'
                                        : 'border-slate-200 hover:border-purple-200 text-slate-600'
                                        }`}
                                >
                                    {opt}
                                </div>
                            ))}
                        </div>
                    </div>

                    {hasSexualPerformanceConcern && (
                    <>
                    <p className="font-semibold text-purple-900">
                        Since you mentioned sexual performance changes, these details help us tailor your plan.
                    </p>

                    <div>
                        <label className="block text-sm font-semibold mb-2">
                            (b) Do you experience morning erections regularly?
                        </label>
                        <div className="space-y-2">
                            {['Yes', 'Sometimes', 'Rarely'].map(opt => (
                                <div
                                    key={opt}
                                    onClick={() => handleSelect('morningErections', opt)}
                                    className={`p-3 border-2 rounded-[6px] cursor-pointer transition-all text-sm ${formData.morningErections === opt
                                        ? 'border-purple-500 bg-purple-100 text-purple-700 font-bold'
                                        : 'border-slate-200 hover:border-purple-200 text-slate-600'
                                        }`}
                                >
                                    {opt}
                                </div>
                            ))}
                        </div>
                    </div>

                    <div>
                        <label className="block text-sm font-semibold mb-2">
                            (c) How would you describe your sexual drive?
                        </label>
                        <div className="space-y-2">
                            {['Low', 'Moderate', 'Normal'].map(opt => (
                                <div
                                    key={opt}
                                    onClick={() => handleSelect('sexualDrive', opt)}
                                    className={`p-3 border-2 rounded-[6px] cursor-pointer transition-all text-sm ${formData.sexualDrive === opt
                                        ? 'border-purple-500 bg-purple-100 text-purple-700 font-bold'
                                        : 'border-slate-200 hover:border-purple-200 text-slate-600'
                                        }`}
                                >
                                    {opt}
                                </div>
                            ))}
                        </div>
                    </div>
                    </>
                    )}
                </div>
            )}

            {/* Dynamic Follow-up: Female Hormonal */}
            {hasFemaleHormonalSymptoms && (
                <div className="bg-pink-50 border-2 border-pink-200 rounded-xl p-6 space-y-4">
                    <p className="font-semibold text-pink-900 mb-4">
                        Since you selected hormonal or cycle-related concerns, these details help tailor your plan to your biology.
                    </p>
                    
                    <div>
                        <label className="block text-sm font-semibold mb-2">
                            (a) How long is your typical cycle?
                        </label>
                        <div className="space-y-2">
                            {['<24 days', '25–32 days', '>32 days', 'Not sure'].map(opt => (
                                <div
                                    key={opt}
                                    onClick={() => handleSelect('cycleLength', opt)}
                                    className={`p-3 border-2 rounded-[6px] cursor-pointer transition-all text-sm ${formData.cycleLength === opt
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
                        <label className="block text-sm font-semibold mb-2">
                            (b) Are your periods usually heavy or painful?
                        </label>
                        <div className="space-y-2">
                            {['Yes', 'No'].map(opt => (
                                <div
                                    key={opt}
                                    onClick={() => handleSelect('periodsHeavyPainful', opt)}
                                    className={`p-3 border-2 rounded-[6px] cursor-pointer transition-all text-sm ${formData.periodsHeavyPainful === opt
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
                        <label className="block text-sm font-semibold mb-2">
                            (c) Which PMS symptoms affect you most? (Select all that apply)
                        </label>
                        <div className="grid grid-cols-2 gap-2">
                            {['Mood swings', 'Cramps', 'Acne around cycle', 'Bloating', 'Low energy'].map(opt => (
                                <div
                                    key={opt}
                                    onClick={() => toggleMultiSelect('pmsSymptoms', opt)}
                                    className={`p-3 border-2 rounded-[6px] cursor-pointer transition-all text-sm text-sm ${formData.pmsSymptoms.includes(opt)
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
            <div className="p-4" style={{ background: '#FFF5F0', border: '1px solid #FF4800', borderRadius: '6px' }}>
                <p className="text-sm" style={{ fontFamily: 'DM Sans, sans-serif', color: '#666' }}>
                    This ensures your plan is accurate, safe & aligned with your biology.
                </p>
            </div>

            <button
                onClick={handleSave}
                disabled={loading}
                className="w-full text-white py-3 font-semibold text-sm flex items-center justify-center gap-2 disabled:opacity-50 transition"
                style={{ background: '#111111', borderRadius: '6px', fontFamily: 'DM Sans, sans-serif' }}
            >
                {loading ? 'Saving...' : 'Next'}
                <ArrowRight size={20} />
            </button>

            {/* Condition Details Popup */}
            {showConditionPopup && (
                <div 
                    className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4 overflow-y-auto"
                    onClick={(e) => {
                        if (e.target === e.currentTarget) {
                            setShowConditionPopup(false);
                            setSelectedCondition('');
                        }
                    }}
                >
                    <div className="bg-white rounded-2xl p-4 sm:p-6 max-w-md w-full shadow-2xl my-auto max-h-[90vh] overflow-y-auto">
                        <div className="flex justify-between items-center mb-4 sticky top-0 bg-white pb-2 border-b border-slate-200 -mx-4 sm:-mx-6 px-4 sm:px-6">
                            <h3 className="text-lg sm:text-xl font-bold text-slate-900 pr-2">Tell us more about {selectedCondition}</h3>
                            <button
                                onClick={() => {
                                    setShowConditionPopup(false);
                                    setSelectedCondition('');
                                }}
                                className="text-slate-400 hover:text-slate-600 shrink-0"
                            >
                                <X size={24} />
                            </button>
                        </div>

                        <div className="pt-2">
                            <ConditionPopupForm
                                condition={selectedCondition}
                                existingDetail={conditionDetails.find(d => d.condition === selectedCondition)}
                                onSave={handleConditionPopupSave}
                                onCancel={() => {
                                    setShowConditionPopup(false);
                                    setSelectedCondition('');
                                }}
                            />
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}

// Condition Popup Form Component
function ConditionPopupForm({ 
    condition, 
    existingDetail, 
    onSave, 
    onCancel 
}: { 
    condition: string; 
    existingDetail?: ConditionDetails; 
    onSave: (duration: string, medication: string, medicationDetails?: string) => void;
    onCancel: () => void;
}) {
    const [duration, setDuration] = useState(existingDetail?.duration || '');
    const [medication, setMedication] = useState(existingDetail?.medication || '');
    const [medicationDetails, setMedicationDetails] = useState(existingDetail?.medicationDetails || '');

    const handleSave = () => {
        if (!duration || !medication) {
            alert('Please answer all questions.');
            return;
        }
        onSave(duration, medication, medication === 'Yes' ? medicationDetails : undefined);
    };

    return (
        <div className="space-y-4">
            <div>
                <label className="block text-sm font-semibold mb-2">
                    <span className="text-red-500 mr-1">*</span>
                    a. How long have you had this condition?
                </label>
                <div className="space-y-2">
                    {['Less than 6 months', '6–12 months', '1–3 years', 'More than 3 years', 'Not sure'].map(opt => (
                        <div
                            key={opt}
                            onClick={() => setDuration(opt)}
                            className={`p-3 border-2 rounded-[6px] cursor-pointer transition-all text-sm ${duration === opt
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
                    <span className="text-red-500 mr-1">*</span>
                    b. Are you taking any medication for this condition?
                </label>
                <div className="space-y-2 mb-3">
                    {['Yes', 'No'].map(opt => (
                        <div
                            key={opt}
                            onClick={() => setMedication(opt)}
                            className={`p-3 border-2 rounded-[6px] cursor-pointer transition-all text-sm ${medication === opt
                                ? 'border-orange-500 bg-orange-50 text-gray-900 font-semibold'
                                : 'border-gray-300 text-gray-900'
                                }`}
                        >
                            {opt}
                        </div>
                    ))}
                </div>
                {medication === 'Yes' && (
                    <input
                        type="text"
                        placeholder="Please enter medicine name and dosage"
                        value={medicationDetails}
                        onChange={(e) => setMedicationDetails(e.target.value)}
                        className="w-full p-3 focus:outline-none"
                        style={{ border: '2px solid #CCC', borderRadius: '6px', fontFamily: 'DM Sans, sans-serif' }}
                        onFocus={(e) => (e.currentTarget.style.borderColor = '#FF4800')}
                        onBlur={(e) => (e.currentTarget.style.borderColor = '#CCC')}
                    />
                )}
            </div>

            <div className="flex gap-3 mt-6">
                <button
                    onClick={onCancel}
                    className="flex-1 py-3 font-semibold text-sm transition"
                    style={{ background: '#F4F4F4', borderRadius: '6px', color: '#111111', fontFamily: 'DM Sans, sans-serif' }}
                >
                    Cancel
                </button>
                <button
                    onClick={handleSave}
                    className="flex-1 py-3 text-white font-semibold text-sm transition"
                    style={{ background: '#111111', borderRadius: '6px', fontFamily: 'DM Sans, sans-serif' }}
                >
                    Save
                </button>
            </div>
        </div>
    );
}
