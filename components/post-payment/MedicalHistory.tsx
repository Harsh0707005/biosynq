'use client';

import { useState } from 'react';

export default function MedicalHistory({ onNext, initialData }: { onNext: () => void, initialData?: any }) {
    const [loading, setLoading] = useState(false);
    const [formData, setFormData] = useState({
        conditions: initialData?.conditions || [] as string[],
        medications: initialData?.medications || '',
        familyHistory: initialData?.familyHistory || [] as string[],
        surgeries: initialData?.surgeries || ''
    });

    const toggleList = (field: 'conditions' | 'familyHistory', item: string) => {
        setFormData(prev => {
            const list = prev[field];
            const exists = list.includes(item);
            return {
                ...prev,
                [field]: exists ? list.filter((i: string) => i !== item) : [...list, item]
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
                    category: 'medical',
                    questionId: 'medical_comprehensive',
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
                <h2 className="text-xl font-bold text-slate-800 mb-2">Medical History</h2>
                <p className="text-slate-500">Helping us understand your clinical background.</p>
            </div>

            {/* Existing Conditions */}
            <div>
                <label className="block text-sm font-medium text-slate-700 mb-3">Diagnosed Conditions</label>
                <div className="flex flex-wrap gap-2">
                    {['Diabetes (Type 1/2)', 'Hypertension', 'Thyroid (Hypo/Hyper)', 'PCOD/PCOS', 'Cholesterol', 'Gut Issues', 'None'].map(item => (
                        <div
                            key={item}
                            onClick={() => toggleList('conditions', item)}
                            className={`px-4 py-2 border rounded-full text-sm cursor-pointer transition-all ${formData.conditions.includes(item)
                                ? 'border-red-500 bg-red-50 text-red-700 font-bold'
                                : 'border-slate-200 hover:border-red-200 text-slate-600'
                                }`}
                        >
                            {item}
                        </div>
                    ))}
                </div>
            </div>

            {/* Medications */}
            <div>
                <label className="block text-sm font-medium text-slate-700 mb-2">Current Medications / Supplements</label>
                <textarea
                    className="w-full p-4 border border-slate-200 rounded-xl focus:ring-2 focus:ring-teal-500 outline-none"
                    rows={3}
                    placeholder="List any medicines you take regularly..."
                    value={formData.medications}
                    onChange={(e) => setFormData(p => ({ ...p, medications: e.target.value }))}
                />
            </div>

            {/* Family History */}
            <div>
                <label className="block text-sm font-medium text-slate-700 mb-3">Family History (Parents/Siblings)</label>
                <div className="flex flex-wrap gap-2">
                    {['Diabetes', 'Heart Disease', 'Cancer', 'Thyroid', 'Autoimmune', 'None'].map(item => (
                        <div
                            key={item}
                            onClick={() => toggleList('familyHistory', item)}
                            className={`px-4 py-2 border rounded-full text-sm cursor-pointer transition-all ${formData.familyHistory.includes(item)
                                ? 'border-blue-500 bg-blue-50 text-blue-700 font-bold'
                                : 'border-slate-200 hover:border-blue-200 text-slate-600'
                                }`}
                        >
                            {item}
                        </div>
                    ))}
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
