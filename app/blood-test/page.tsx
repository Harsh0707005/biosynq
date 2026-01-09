'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';

export default function BloodTestPage() {
    const router = useRouter();
    const { user } = useAuth();

    useEffect(() => {
        // Redirect to the post-payment blood test page
        if (user) {
            router.replace('/post-payment/blood-test');
        } else {
            router.replace('/');
        }
    }, [user, router]);

    return (
        <div className="min-h-screen flex items-center justify-center bg-slate-50">
            <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-teal-500"></div>
        </div>
    );
}

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Upload, Calendar, Check, FileText } from 'lucide-react';

export default function BloodTestPage() {
    const router = useRouter();
    const [activeTab, setActiveTab] = useState<'upload' | 'schedule'>('schedule');
    const [loading, setLoading] = useState(false);
    const [step, setStep] = useState(1); // 1 = Selection, 2 = Action, 3 = Success

    // Schedule State
    const [date, setDate] = useState('');
    const [time, setTime] = useState('');
    const [address, setAddress] = useState('');

    const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
        if (!e.target.files || !e.target.files[0]) return;

        setLoading(true);
        const formData = new FormData();
        formData.append('file', e.target.files[0]);

        try {
            const res = await fetch('/api/blood-test/upload', {
                method: 'POST',
                body: formData,
            });

            if (res.ok) {
                setStep(3);
            } else {
                alert('Upload failed');
            }
        } catch (err) {
            console.error(err);
            alert('Error uploading file');
        } finally {
            setLoading(false);
        }
    };

    const handleSchedule = async () => {
        if (!date || !time || !address) {
            alert('Please fill all fields');
            return;
        }

        setLoading(true);
        try {
            const res = await fetch('/api/booking/create', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ date, time, address }),
            });

            if (res.ok) {
                setStep(3);
            } else {
                alert('Scheduling failed');
            }
        } catch (err) {
            console.error(err);
            alert('Error scheduling');
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="min-h-screen bg-slate-50 py-12 px-4">
            <div className="max-w-2xl mx-auto">
                <h1 className="text-3xl font-bold text-slate-800 mb-2 text-center">Blood Test Management</h1>
                <p className="text-slate-500 text-center mb-8">
                    Complete your profile by providing your recent blood work or scheduling a new test.
                </p>

                {step === 1 && (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                        <button
                            onClick={() => { setActiveTab('schedule'); setStep(2); }}
                            className="bg-white p-8 rounded-2xl shadow-md hover:shadow-xl transition-all border-2 border-transparent hover:border-teal-500 text-left group"
                        >
                            <div className="bg-teal-100 w-12 h-12 rounded-full flex items-center justify-center mb-4 group-hover:scale-110 transition-transform">
                                <Calendar className="text-teal-600" />
                            </div>
                            <h3 className="font-bold text-xl text-slate-800 mb-2">Schedule Home Pickup</h3>
                            <p className="text-slate-500 text-sm">
                                Book a Thyrocare technician to visit your home. Included in your plan.
                            </p>
                        </button>

                        <button
                            onClick={() => { setActiveTab('upload'); setStep(2); }}
                            className="bg-white p-8 rounded-2xl shadow-md hover:shadow-xl transition-all border-2 border-transparent hover:border-blue-500 text-left group"
                        >
                            <div className="bg-blue-100 w-12 h-12 rounded-full flex items-center justify-center mb-4 group-hover:scale-110 transition-transform">
                                <Upload className="text-blue-600" />
                            </div>
                            <h3 className="font-bold text-xl text-slate-800 mb-2">Upload Existing Report</h3>
                            <p className="text-slate-500 text-sm">
                                Have a recent report (last 3 months)? Upload it for instant analysis.
                            </p>
                        </button>
                    </div>
                )}

                {step === 2 && activeTab === 'schedule' && (
                    <div className="bg-white rounded-2xl shadow-xl p-8 animate-fade-in">
                        <div className="flex items-center gap-2 mb-6">
                            <button onClick={() => setStep(1)} className="text-sm text-slate-400 hover:text-slate-600">← Back</button>
                            <h2 className="text-xl font-bold text-slate-800">Schedule Pickup</h2>
                        </div>

                        <div className="space-y-4">
                            <div>
                                <label className="block text-sm font-medium text-slate-700 mb-1">Pickup Date</label>
                                <input
                                    type="date"
                                    className="w-full p-3 border border-slate-200 rounded-lg focus:ring-2 focus:ring-teal-500 outline-none"
                                    onChange={(e) => setDate(e.target.value)}
                                />
                            </div>
                            <div>
                                <label className="block text-sm font-medium text-slate-700 mb-1">Preferred Time</label>
                                <select
                                    className="w-full p-3 border border-slate-200 rounded-lg focus:ring-2 focus:ring-teal-500 outline-none"
                                    onChange={(e) => setTime(e.target.value)}
                                >
                                    <option value="">Select Time Slot</option>
                                    <option value="07:00 AM - 08:00 AM">07:00 AM - 08:00 AM</option>
                                    <option value="08:00 AM - 09:00 AM">08:00 AM - 09:00 AM</option>
                                    <option value="09:00 AM - 10:00 AM">09:00 AM - 10:00 AM</option>
                                </select>
                            </div>
                            <div>
                                <label className="block text-sm font-medium text-slate-700 mb-1">Home Address</label>
                                <textarea
                                    rows={3}
                                    placeholder="Full address with pincode"
                                    className="w-full p-3 border border-slate-200 rounded-lg focus:ring-2 focus:ring-teal-500 outline-none"
                                    onChange={(e) => setAddress(e.target.value)}
                                />
                            </div>

                            <button
                                onClick={handleSchedule}
                                disabled={loading}
                                className="w-full bg-teal-600 text-white py-4 rounded-xl font-bold hover:bg-teal-700 transition-all flex justify-center"
                            >
                                {loading ? 'Scheduling...' : 'Confirm Appointment'}
                            </button>
                        </div>
                    </div>
                )}

                {step === 2 && activeTab === 'upload' && (
                    <div className="bg-white rounded-2xl shadow-xl p-8 animate-fade-in">
                        <div className="flex items-center gap-2 mb-6">
                            <button onClick={() => setStep(1)} className="text-sm text-slate-400 hover:text-slate-600">← Back</button>
                            <h2 className="text-xl font-bold text-slate-800">Upload Report</h2>
                        </div>

                        <div className="border-2 border-dashed border-slate-300 rounded-xl p-12 text-center hover:bg-slate-50 transition-colors relative">
                            <Upload className="mx-auto text-slate-400 mb-4" size={48} />
                            <p className="text-slate-600 font-medium mb-2">Click to select PDF file</p>
                            <p className="text-xs text-slate-400">Max size 5MB. PDF only.</p>
                            <input
                                type="file"
                                accept="application/pdf"
                                className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                                onChange={handleUpload}
                            />
                        </div>
                        {loading && <p className="text-center mt-4 text-teal-600 animate-pulse">Uploading...</p>}
                    </div>
                )}

                {step === 3 && (
                    <div className="bg-white rounded-2xl shadow-xl p-8 text-center animate-fade-in">
                        <div className="w-16 h-16 bg-green-100 rounded-full flex items-center justify-center mx-auto mb-6">
                            <Check className="text-green-600" size={32} />
                        </div>
                        <h2 className="text-2xl font-bold text-slate-800 mb-2">
                            {activeTab === 'schedule' ? 'Appointment Confirmed!' : 'Report Uploaded!'}
                        </h2>
                        <p className="text-slate-500 mb-8">
                            {activeTab === 'schedule'
                                ? `Your technician will arrive on ${date} between ${time}.`
                                : 'Our AI is analyzing your report. We will notify you once the insights are ready.'
                            }
                        </p>
                        <button
                            onClick={() => router.push('/dashboard')}
                            className="bg-slate-900 text-white px-8 py-3 rounded-full font-bold hover:bg-slate-800"
                        >
                            Go to Dashboard
                        </button>
                    </div>
                )}

            </div>
        </div>
    );
}
