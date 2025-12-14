'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Header from '@/components/Header';

export default function QueriesPage() {
    const router = useRouter();
    const [queries, setQueries] = useState<any[]>([]);
    const [formData, setFormData] = useState({
        title: '',
        category: 'General',
        details: ''
    });

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        if (!formData.title || !formData.details) {
            alert('Please enter title and details.');
            return;
        }
        router.push('/dashboard');
    };

    const handleQuickSuggestion = (text: string) => {
        setFormData({ ...formData, details: text });
    };

    return (
        <div className="bg-gradient-to-br from-teal-50 via-white to-cyan-50 text-slate-800 min-h-screen">
            <Header currentPage="queries" showLogin={false} />

            <main className="pt-28 pb-20 container mx-auto px-6">
                <div className="max-w-4xl mx-auto text-center mb-8">
                    <h1 className="text-4xl font-extrabold text-slate-900 mb-2">Health Query Center</h1>
                    <p className="text-slate-600">Ask health questions, browse previous queries, and get quick AI suggestions.</p>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
                    {/* Sidebar */}
                    <aside className="lg:col-span-1 space-y-6">
                        {/* Submit Form */}
                        <div className="p-6 bg-white rounded-2xl shadow-lg border border-slate-100">
                            <h3 className="font-semibold text-lg mb-3 text-cyan-700">Submit a Question</h3>
                            <form onSubmit={handleSubmit} className="space-y-3">
                                <input
                                    value={formData.title}
                                    onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                                    className="w-full p-3 border rounded-lg focus:outline-none focus:ring-2 focus:ring-cyan-500"
                                    placeholder="Short title"
                                    required
                                />
                                <select
                                    value={formData.category}
                                    onChange={(e) => setFormData({ ...formData, category: e.target.value })}
                                    className="w-full p-3 border rounded-lg focus:outline-none focus:ring-2 focus:ring-cyan-500"
                                >
                                    <option value="General">General</option>
                                    <option value="Cardiology">Cardiology</option>
                                    <option value="Diabetes">Diabetes</option>
                                    <option value="Medication">Medication</option>
                                    <option value="Nutrition">Nutrition</option>
                                    <option value="Other">Other</option>
                                </select>
                                <textarea
                                    value={formData.details}
                                    onChange={(e) => setFormData({ ...formData, details: e.target.value })}
                                    rows={4}
                                    className="w-full p-3 border rounded-lg focus:outline-none focus:ring-2 focus:ring-cyan-500"
                                    placeholder="Describe symptoms or ask a question..."
                                    required
                                />
                                <button
                                    type="submit"
                                    className="w-full py-3 bg-gradient-to-r from-cyan-500 to-blue-500 text-white rounded-xl font-semibold shadow-lg hover:shadow-xl transition"
                                >
                                    Submit Query
                                </button>
                            </form>
                        </div>

                        {/* Quick Suggestions */}
                        <div className="p-6 bg-white rounded-2xl shadow-lg border border-slate-100">
                            <h4 className="font-semibold mb-3 text-cyan-700">Quick Suggestions</h4>
                            <div className="flex flex-wrap gap-2">
                                <button
                                    onClick={() => handleQuickSuggestion('High BP reading')}
                                    className="px-3 py-1.5 bg-cyan-100 text-cyan-700 rounded-full text-sm hover:bg-cyan-200 transition"
                                >
                                    High BP reading
                                </button>
                                <button
                                    onClick={() => handleQuickSuggestion('Chest pain')}
                                    className="px-3 py-1.5 bg-cyan-100 text-cyan-700 rounded-full text-sm hover:bg-cyan-200 transition"
                                >
                                    Chest pain
                                </button>
                                <button
                                    onClick={() => handleQuickSuggestion('High sugar levels')}
                                    className="px-3 py-1.5 bg-cyan-100 text-cyan-700 rounded-full text-sm hover:bg-cyan-200 transition"
                                >
                                    High sugar levels
                                </button>
                                <button
                                    onClick={() => handleQuickSuggestion('Cold & Fever')}
                                    className="px-3 py-1.5 bg-cyan-100 text-cyan-700 rounded-full text-sm hover:bg-cyan-200 transition"
                                >
                                    Cold & Fever
                                </button>
                                <button
                                    onClick={() => handleQuickSuggestion('Medication side effect')}
                                    className="px-3 py-1.5 bg-cyan-100 text-cyan-700 rounded-full text-sm hover:bg-cyan-200 transition"
                                >
                                    Medication side effect
                                </button>
                            </div>
                        </div>
                    </aside>

                    {/* Main Content */}
                    <section className="lg:col-span-2 space-y-6">
                        {/* Stats */}
                        <div className="flex gap-6 items-center">
                            <div className="p-4 bg-white rounded-2xl shadow flex-1 border border-slate-100">
                                <div className="text-sm text-slate-500">Total Queries</div>
                                <div className="text-2xl font-bold text-cyan-700">{queries.length}</div>
                            </div>
                            <div className="p-4 bg-white rounded-2xl shadow flex-1 border border-slate-100">
                                <div className="text-sm text-slate-500">AI Suggestions</div>
                                <div className="text-2xl font-bold text-cyan-700">0</div>
                            </div>
                        </div>

                        {/* Query List */}
                        <div className="space-y-4">
                            {queries.length === 0 ? (
                                <div className="p-12 bg-white rounded-2xl border border-dashed border-slate-200 text-center text-slate-500">
                                    No queries yet — submit one or pick a quick suggestion.
                                </div>
                            ) : (
                                queries.map((query, idx) => (
                                    <div key={idx} className="p-6 bg-white rounded-2xl shadow border border-slate-100">
                                        <h3 className="font-bold text-lg mb-2">{query.title}</h3>
                                        <p className="text-slate-600">{query.details}</p>
                                    </div>
                                ))
                            )}
                        </div>

                        {/* Footer */}
                        <div className="flex items-center justify-between py-3 px-4 bg-white rounded-2xl border border-slate-100 shadow">
                            <div className="text-sm text-slate-500">Showing all (client-side)</div>
                            <a href="/dashboard" className="text-cyan-600 font-semibold hover:underline">
                                Go to Report & Health Center →
                            </a>
                        </div>
                    </section>
                </div>
            </main>
        </div>
    );
}
