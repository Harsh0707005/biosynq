'use client';

import { Suspense, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Upload, Calendar, Check } from 'lucide-react';

const DASHBOARD_PAPER = '#f7f4ee';
const DASHBOARD_CARD = '#fcfbf8';
const DASHBOARD_RULE = '#e4e0d8';
const FOREST = '#1e4a30';

function BloodTestPageContent() {
    const router = useRouter();
    const searchParams = useSearchParams();
    // WhatsApp CTA buttons (schedule_bloodwork) deep-link straight into step 2 with the
    // tab the recipient tapped already picked, skipping the selection screen.
    const requestedTab = searchParams.get('tab');
    const preselectedTab: 'upload' | 'schedule' | null =
        requestedTab === 'upload' || requestedTab === 'schedule' ? requestedTab : null;

    const [activeTab, setActiveTab] = useState<'upload' | 'schedule'>(preselectedTab ?? 'schedule');
    const [loading, setLoading] = useState(false);
    const [step, setStep] = useState(preselectedTab ? 2 : 1); // 1 = Selection, 2 = Action, 3 = Success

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
        <div className="min-h-screen py-12 px-4" style={{ background: DASHBOARD_PAPER }}>
            <div className="max-w-2xl mx-auto">
                <h1 className="text-3xl font-bold text-slate-800 mb-2 text-center">Blood Test Management</h1>
                <p className="text-slate-500 text-center mb-8">
                    Complete your profile by providing your recent blood work or scheduling a new test.
                </p>

                {step === 1 && (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                        <button
                            onClick={() => { setActiveTab('schedule'); setStep(2); }}
                            className="p-8 rounded-2xl shadow-md hover:shadow-xl transition-all border-2 text-left group"
                            style={{ background: DASHBOARD_CARD, borderColor: DASHBOARD_RULE }}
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
                            className="relative p-8 rounded-2xl shadow-md hover:shadow-xl transition-all border-2 text-left group"
                            style={{ background: DASHBOARD_CARD, borderColor: DASHBOARD_RULE }}
                        >
                            <p className="absolute top-3 right-3 text-[11px] font-semibold text-red-600">
                                Mandatory blood work required
                            </p>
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
                    <div className="rounded-2xl shadow-xl p-8 animate-fade-in" style={{ background: DASHBOARD_CARD, border: `1px solid ${DASHBOARD_RULE}` }}>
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
                                className="w-full text-white py-4 rounded-xl font-bold transition-all flex justify-center"
                                style={{ background: FOREST }}
                            >
                                {loading ? 'Scheduling...' : 'Confirm Appointment'}
                            </button>
                        </div>
                    </div>
                )}

                {step === 2 && activeTab === 'upload' && (
                    <div className="rounded-2xl shadow-xl p-8 animate-fade-in" style={{ background: DASHBOARD_CARD, border: `1px solid ${DASHBOARD_RULE}` }}>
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
                    <div className="rounded-2xl shadow-xl p-8 text-center animate-fade-in" style={{ background: DASHBOARD_CARD, border: `1px solid ${DASHBOARD_RULE}` }}>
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
                            className="text-white px-8 py-3 rounded-full font-bold"
                            style={{ background: FOREST }}
                        >
                            Go to Dashboard
                        </button>
                    </div>
                )}

            </div>
        </div>
    );
}

export default function BloodTestPage() {
    return (
        <Suspense fallback={<div className="min-h-screen" style={{ background: DASHBOARD_PAPER }} />}>
            <BloodTestPageContent />
        </Suspense>
    );
}
