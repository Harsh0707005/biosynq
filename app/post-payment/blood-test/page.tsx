'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import Header from '@/components/Header';
import { ArrowRight, Upload, TestTube, CheckCircle, Info } from 'lucide-react';

export default function BloodTestPage() {
    const router = useRouter();
    const { user } = useAuth();
    const [selectedOption, setSelectedOption] = useState<'upload' | 'schedule' | null>(null);
    const [file, setFile] = useState<File | null>(null);
    const [uploading, setUploading] = useState(false);

    const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const selectedFile = e.target.files?.[0];
        if (selectedFile) {
            setFile(selectedFile);
            setSelectedOption('upload');
            setUploading(true);

            // Upload file
            const formData = new FormData();
            formData.append('file', selectedFile);

            try {
                const response = await fetch('/api/blood-test/upload', {
                    method: 'POST',
                    body: formData,
                });

                if (response.ok) {
                    // File uploaded successfully - refresh to show updated status
                    window.location.href = '/post-payment/questionnaire';
                } else {
                    const errorData = await response.json().catch(() => ({}));
                    alert(errorData.error || 'Failed to upload report. Please try again.');
                    setUploading(false);
                }
            } catch (error) {
                console.error('Upload error:', error);
                alert('Error uploading file. Please try again.');
                setUploading(false);
            }
        }
    };

    const handleScheduleTest = async () => {
        setSelectedOption('schedule');
        try {
            // Create a blood test request - date/time will be scheduled later
            const response = await fetch('/api/blood-test/schedule', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
            });

            if (response.ok) {
                const data = await response.json();
                // Redirect to questionnaire
                window.location.href = '/post-payment/questionnaire';
            } else {
                const errorData = await response.json().catch(() => ({}));
                console.error('Booking error:', errorData);
                alert(errorData.error || 'Failed to schedule blood test. Please try again.');
            }
        } catch (error) {
            console.error('Schedule error:', error);
            alert('Failed to schedule blood test. Please try again.');
        }
    };

    return (
        <div className="min-h-screen bg-gradient-to-br from-teal-50 via-white to-cyan-50">
            <Header currentPage="dashboard" showLogin={false} />
            <div className="container mx-auto px-4 sm:px-6 py-6 md:py-8 max-w-4xl pt-20 md:pt-24 pb-12 md:pb-20">
                {/* Screen 24: Refine Your Plan With a Blood Test (Recommended) */}
                <div className="text-center mb-6 md:mb-8">
                    <h1 className="text-2xl sm:text-3xl md:text-4xl font-bold text-slate-900 mb-3 md:mb-4">
                        Refine Your Plan With a Blood Test (Recommended)
                    </h1>
                    <p className="text-base md:text-lg text-slate-600 px-2">
                        A recent blood report helps us finalize your exact nutrient dosing with clinical accuracy.
                    </p>
                </div>

                <div className="bg-white rounded-2xl md:rounded-3xl shadow-xl p-5 md:p-8 mb-6 md:mb-8 space-y-4 md:space-y-6">
                    {/* Option A: Upload Report */}
                    <div
                        onClick={() => document.getElementById('file-upload')?.click()}
                        className={`p-4 md:p-6 rounded-xl border-2 cursor-pointer transition-all ${
                            selectedOption === 'upload'
                                ? 'border-teal-500 bg-teal-50'
                                : 'border-slate-200 hover:border-teal-300 hover:bg-slate-50'
                        }`}
                    >
                        <div className="flex items-start gap-3 md:gap-4">
                            <div className="p-2 md:p-3 bg-blue-100 rounded-lg shrink-0">
                                <Upload className="w-5 h-5 md:w-6 md:h-6 text-blue-600" />
                            </div>
                            <div className="flex-1 min-w-0">
                                <h3 className="font-bold text-base md:text-lg text-slate-900 mb-1 md:mb-2">
                                    📄 Upload your recent blood report
                                </h3>
                                <p className="text-slate-600 text-xs md:text-sm mb-2">
                                    If it's less than 2 months old & has following tests
                                </p>
                                {file && (
                                    <p className="text-green-600 text-xs md:text-sm font-medium flex items-center gap-2 break-words">
                                        <CheckCircle size={14} /> <span className="truncate">{file.name}</span>
                                    </p>
                                )}
                            </div>
                        </div>
                        <input
                            id="file-upload"
                            type="file"
                            accept=".pdf,.jpg,.jpeg,.png"
                            onChange={handleFileUpload}
                            className="hidden"
                            disabled={uploading}
                        />
                    </div>

                    {/* Option B: Schedule Home Test (Highlighted) */}
                    <div
                        onClick={handleScheduleTest}
                        className={`p-4 md:p-6 rounded-xl border-2 cursor-pointer transition-all bg-gradient-to-r from-teal-50 to-cyan-50 ${
                            selectedOption === 'schedule'
                                ? 'border-teal-500 bg-teal-100'
                                : 'border-teal-300 hover:border-teal-400'
                        }`}
                    >
                        <div className="flex items-start gap-3 md:gap-4">
                            <div className="p-2 md:p-3 bg-teal-100 rounded-lg shrink-0">
                                <TestTube className="w-5 h-5 md:w-6 md:h-6 text-teal-600" />
                            </div>
                            <div className="flex-1 min-w-0">
                                <div className="flex flex-col sm:flex-row items-start sm:items-center gap-2 mb-2">
                                    <h3 className="font-bold text-base md:text-lg text-slate-900">
                                        🧪 Schedule a Free Home Blood Test by Thyrocare
                                    </h3>
                                    <span className="bg-green-100 text-green-700 px-2 py-1 rounded-full text-[10px] md:text-xs font-bold whitespace-nowrap">
                                        Recommended
                                    </span>
                                </div>
                                <p className="text-slate-700 font-medium mb-2 md:mb-3 text-sm md:text-base">
                                    (We highly recommend the free home test for the most accurate plan)
                                </p>
                                <ul className="space-y-1.5 md:space-y-2 text-xs md:text-sm text-slate-600 mb-3 md:mb-4">
                                    <li className="flex items-center gap-2">
                                        <CheckCircle size={14} className="text-green-500 shrink-0" />
                                        <span>Convenient</span>
                                    </li>
                                    <li className="flex items-center gap-2">
                                        <CheckCircle size={14} className="text-green-500 shrink-0" />
                                        <span>Full essential markers</span>
                                    </li>
                                    <li className="flex items-center gap-2">
                                        <CheckCircle size={14} className="text-green-500 shrink-0" />
                                        <span>Accurate & personalized</span>
                                    </li>
                                    <li className="flex items-center gap-2">
                                        <CheckCircle size={14} className="text-green-500 shrink-0" />
                                        <span>Done at your doorstep</span>
                                    </li>
                                    <li className="flex items-center gap-2">
                                        <CheckCircle size={14} className="text-green-500 shrink-0" />
                                        <span>No extra charges</span>
                                    </li>
                                </ul>
                                <button
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        // Show tests included modal
                                        alert('Tests included: Complete Blood Count (CBC), Vitamin D, B12, Iron/Ferritin, Thyroid (TSH/T3/T4), Glucose, Lipid Profile, Liver Function, Kidney Function');
                                    }}
                                    className="text-xs md:text-sm text-teal-600 font-semibold hover:underline flex items-center gap-1"
                                >
                                    <Info size={12} /> Tests included
                                </button>
                            </div>
                        </div>
                    </div>
                </div>

                <button
                    onClick={() => router.push('/post-payment/questionnaire')}
                    disabled={!selectedOption && !uploading}
                    className="w-full py-3 md:py-4 bg-gradient-to-r from-teal-500 to-cyan-500 text-white rounded-full font-bold text-base md:text-lg shadow-lg hover:shadow-xl transition-all transform hover:-translate-y-1 flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                    {uploading ? 'Uploading...' : 'Proceed'} <ArrowRight size={18} />
                </button>
            </div>
        </div>
    );
}

