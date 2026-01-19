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
            <div className="container mx-auto px-4 py-8 max-w-4xl pt-20 pb-20">
                {/* Screen 24: Refine Your Plan With a Blood Test (Recommended) */}
                <div className="text-center mb-8">
                    <h1 className="text-4xl font-bold text-slate-900 mb-4">
                        Refine Your Plan With a Blood Test (Recommended)
                    </h1>
                    <p className="text-lg text-slate-600">
                        A recent blood report helps us finalize your exact nutrient dosing with clinical accuracy.
                    </p>
                </div>

                <div className="bg-white rounded-3xl shadow-xl p-8 mb-8 space-y-6">
                    {/* Option A: Upload Report */}
                    <div
                        onClick={() => document.getElementById('file-upload')?.click()}
                        className={`p-6 rounded-xl border-2 cursor-pointer transition-all ${
                            selectedOption === 'upload'
                                ? 'border-teal-500 bg-teal-50'
                                : 'border-slate-200 hover:border-teal-300 hover:bg-slate-50'
                        }`}
                    >
                        <div className="flex items-start gap-4">
                            <div className="p-3 bg-blue-100 rounded-lg">
                                <Upload className="w-6 h-6 text-blue-600" />
                            </div>
                            <div className="flex-1">
                                <h3 className="font-bold text-lg text-slate-900 mb-2">
                                    📄 Upload your recent blood report
                                </h3>
                                <p className="text-slate-600 text-sm mb-2">
                                    If it's less than 2 months old & has following tests
                                </p>
                                {file && (
                                    <p className="text-green-600 text-sm font-medium flex items-center gap-2">
                                        <CheckCircle size={16} /> {file.name}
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
                        className={`p-6 rounded-xl border-2 cursor-pointer transition-all bg-gradient-to-r from-teal-50 to-cyan-50 ${
                            selectedOption === 'schedule'
                                ? 'border-teal-500 bg-teal-100'
                                : 'border-teal-300 hover:border-teal-400'
                        }`}
                    >
                        <div className="flex items-start gap-4">
                            <div className="p-3 bg-teal-100 rounded-lg">
                                <TestTube className="w-6 h-6 text-teal-600" />
                            </div>
                            <div className="flex-1">
                                <div className="flex items-center gap-2 mb-2">
                                    <h3 className="font-bold text-lg text-slate-900">
                                        🧪 Schedule a Free Home Blood Test by Thyrocare
                                    </h3>
                                    <span className="bg-green-100 text-green-700 px-2 py-1 rounded-full text-xs font-bold">
                                        Recommended
                                    </span>
                                </div>
                                <p className="text-slate-700 font-medium mb-3">
                                    (We highly recommend the free home test for the most accurate plan)
                                </p>
                                <ul className="space-y-2 text-sm text-slate-600 mb-4">
                                    <li className="flex items-center gap-2">
                                        <CheckCircle size={16} className="text-green-500" />
                                        Convenient
                                    </li>
                                    <li className="flex items-center gap-2">
                                        <CheckCircle size={16} className="text-green-500" />
                                        Full essential markers
                                    </li>
                                    <li className="flex items-center gap-2">
                                        <CheckCircle size={16} className="text-green-500" />
                                        Accurate & personalized
                                    </li>
                                    <li className="flex items-center gap-2">
                                        <CheckCircle size={16} className="text-green-500" />
                                        Done at your doorstep
                                    </li>
                                    <li className="flex items-center gap-2">
                                        <CheckCircle size={16} className="text-green-500" />
                                        No extra charges
                                    </li>
                                </ul>
                                <button
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        // Show tests included modal
                                        alert('Tests included: Complete Blood Count (CBC), Vitamin D, B12, Iron/Ferritin, Thyroid (TSH/T3/T4), Glucose, Lipid Profile, Liver Function, Kidney Function');
                                    }}
                                    className="text-sm text-teal-600 font-semibold hover:underline flex items-center gap-1"
                                >
                                    <Info size={14} /> Tests included
                                </button>
                            </div>
                        </div>
                    </div>
                </div>

                <button
                    onClick={() => router.push('/post-payment/questionnaire')}
                    disabled={!selectedOption && !uploading}
                    className="w-full py-4 bg-gradient-to-r from-teal-500 to-cyan-500 text-white rounded-full font-bold text-lg shadow-lg hover:shadow-xl transition-all transform hover:-translate-y-1 flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                    {uploading ? 'Uploading...' : 'Proceed'} <ArrowRight size={20} />
                </button>
            </div>
        </div>
    );
}

