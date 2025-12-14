'use client';

import { useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import Header from '@/components/Header';

export default function DashboardPage() {
    const [scanPreview, setScanPreview] = useState<string | null>(null);

    const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (file) {
            const url = URL.createObjectURL(file);
            setScanPreview(url);
        }
    };

    return (
        <div className="bg-gradient-to-br from-teal-50 via-white to-cyan-50 text-slate-800 min-h-screen">
            <Header currentPage="dashboard" showLogin={false} />

            <main className="pt-32 pb-20 container mx-auto px-6">
                <div className="text-center mb-12">
                    <h1 className="text-4xl font-extrabold text-slate-900 mb-3">Your Health Dashboard</h1>
                    <p className="text-slate-600 max-w-xl mx-auto">
                        A powerful overview of your health, activity and smart AI scan summaries — designed for clarity.
                    </p>
                </div>

                {/* Health Summary Cards */}
                <section className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-10">
                    <div className="summary-card bg-white/45 backdrop-blur-md p-6 rounded-2xl shadow-lg text-center border border-slate-100">
                        <span className="text-4xl mb-2 block">❤️</span>
                        <p className="text-slate-600 text-sm">Heart Rate</p>
                        <h3 className="text-2xl font-bold">78 bpm</h3>
                    </div>

                    <div className="summary-card bg-white/45 backdrop-blur-md p-6 rounded-2xl shadow-lg text-center border border-slate-100">
                        <span className="text-4xl mb-2 block">🩸</span>
                        <p className="text-slate-600 text-sm">Blood Pressure</p>
                        <h3 className="text-2xl font-bold">118 / 76</h3>
                    </div>

                    <div className="summary-card bg-white/45 backdrop-blur-md p-6 rounded-2xl shadow-lg text-center border border-slate-100">
                        <span className="text-4xl mb-2 block">🌡️</span>
                        <p className="text-slate-600 text-sm">Body Temperature</p>
                        <h3 className="text-2xl font-bold">98.2°F</h3>
                    </div>

                    <div className="summary-card bg-white/45 backdrop-blur-md p-6 rounded-2xl shadow-lg text-center border border-slate-100">
                        <span className="text-4xl mb-2 block">🚶</span>
                        <p className="text-slate-600 text-sm">Steps</p>
                        <h3 className="text-2xl font-bold">6,240</h3>
                    </div>

                    <div className="summary-card bg-white/45 backdrop-blur-md p-6 rounded-2xl shadow-lg text-center border border-slate-100">
                        <span className="text-4xl mb-2 block">🔥</span>
                        <p className="text-slate-600 text-sm">Calories</p>
                        <h3 className="text-2xl font-bold">452 kcal</h3>
                    </div>

                    <div className="summary-card bg-white/45 backdrop-blur-md p-6 rounded-2xl shadow-lg text-center border border-slate-100">
                        <span className="text-4xl mb-2 block">💤</span>
                        <p className="text-slate-600 text-sm">Sleep Duration</p>
                        <h3 className="text-2xl font-bold">6.8 hrs</h3>
                    </div>
                </section>

                {/* Activity Progress */}
                <section className="bg-white/45 backdrop-blur-md p-8 rounded-2xl shadow-lg border border-slate-100 mb-8">
                    <h3 className="text-2xl font-bold mb-6">Daily Activity Progress</h3>

                    <div className="space-y-6">
                        <div>
                            <p className="mb-2 text-slate-700">Steps (6,240 / 8,000)</p>
                            <div className="w-full bg-slate-200 rounded-full h-3">
                                <div className="bg-gradient-to-r from-cyan-500 to-blue-500 h-3 rounded-full" style={{ width: '78%' }}></div>
                            </div>
                        </div>

                        <div>
                            <p className="mb-2 text-slate-700">Calories Burned (452 / 600)</p>
                            <div className="w-full bg-slate-200 rounded-full h-3">
                                <div className="bg-gradient-to-r from-cyan-500 to-blue-500 h-3 rounded-full" style={{ width: '65%' }}></div>
                            </div>
                        </div>

                        <div>
                            <p className="mb-2 text-slate-700">Sleep Duration (6.8 / 8 hrs)</p>
                            <div className="w-full bg-slate-200 rounded-full h-3">
                                <div className="bg-gradient-to-r from-cyan-500 to-blue-500 h-3 rounded-full" style={{ width: '85%' }}></div>
                            </div>
                        </div>
                    </div>
                </section>

                {/* AI Health Summary */}
                <section className="bg-white/45 backdrop-blur-md p-8 rounded-2xl shadow-lg border border-slate-100 mb-8">
                    <h3 className="text-2xl font-bold mb-4">AI Health Summary</h3>
                    <p className="text-slate-700 leading-relaxed">
                        ✔ Your vitals look stable today.<br />
                        ✔ Activity is slightly lower than recommended.<br />
                        ✔ Suggestion: Drink 2–3 glasses of water and take a 10 min walk.
                    </p>
                </section>

                {/* Report Upload */}
                <div className="bg-white/45 backdrop-blur-md p-8 rounded-2xl shadow-lg border border-slate-100 mb-10">
                    <h3 className="text-2xl font-bold mb-4">Medical Report Upload</h3>
                    <p className="text-slate-600 text-sm mb-4">
                        Upload any blood report / scan to generate an AI-powered summary.
                    </p>

                    <input
                        type="file"
                        onChange={handleFileUpload}
                        className="block w-full text-sm text-slate-500 file:mr-4 file:py-2 file:px-4 file:rounded-full file:border-0 file:text-sm file:font-semibold file:bg-cyan-50 file:text-cyan-700 hover:file:bg-cyan-100"
                    />

                    {scanPreview && (
                        <div className="mt-6 flex justify-center">
                            <Image
                                src={scanPreview}
                                alt="Scan Preview"
                                width={400}
                                height={400}
                                className="rounded-2xl shadow-lg border-2 border-cyan-200"
                            />
                        </div>
                    )}
                </div>

                {/* Action Buttons */}
                <div className="flex flex-wrap gap-4 justify-center">
                    <Link
                        href="/queries"
                        className="px-8 py-3 bg-gradient-to-r from-cyan-500 to-blue-500 text-white rounded-full font-semibold shadow-lg hover:shadow-xl transition"
                    >
                        Ask New Query
                    </Link>
                    <Link
                        href="/queries"
                        className="px-8 py-3 rounded-full border-2 border-blue-500 bg-white text-blue-500 font-semibold hover:bg-blue-50 transition"
                    >
                        View Queries
                    </Link>
                    <button className="px-8 py-3 rounded-full border-2 border-blue-500 bg-white text-blue-500 font-semibold hover:bg-blue-50 transition">
                        Run AI Scan
                    </button>
                </div>
            </main>
        </div>
    );
}
