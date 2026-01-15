'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import Header from '@/components/Header';
import { AlertCircle, Clock, CheckCircle, FileText, Activity, Phone, Calendar, ArrowRight } from 'lucide-react';
import TrackerCard from '@/components/dashboard/TrackerCard';
import { useAuth } from '@/contexts/AuthContext';

import DashboardSections from '@/components/dashboard/DashboardSections';
import ActionItems from '@/components/dashboard/ActionItems';

interface DashboardData {
    userName: string;
    bloodTest: {
        status: string; // 'pending', 'scheduled', 'uploaded', 'analyzed'
        date: string | null;
        isCompleted: boolean;
    };
    secondaryQuiz: {
        progress: number;
        isCompleted: boolean;
    };
    consultation: {
        status: string; // 'none', 'booked'
        date: string | null;
        isBooked: boolean;
    };
    report: any;
    quizResponses: Record<string, any>;
    secondaryResponses: Record<string, any>;
    orders: any[];
    enrolledFrom: string;
}

export default function DashboardPage() {
    const { user, logout } = useAuth();
    const router = useRouter();
    const [data, setData] = useState<DashboardData | null>(null);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        if (!user) {
            router.push('/');
            return;
        }

        const fetchDashboardData = async () => {
            try {
                const res = await fetch('/api/dashboard');
                if (res.ok) {
                    const json = await res.json();
                    setData(json);
                }
            } catch (error) {
                console.error('Failed to fetch dashboard data:', error);
            } finally {
                setLoading(false);
            }
        };

        fetchDashboardData();
    }, [user, router]);

    if (loading) {
        return (
            <div className="min-h-screen flex items-center justify-center bg-slate-50">
                <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-teal-500"></div>
            </div>
        );
    }

    if (!data) return null;

    return (
        <div className="min-h-screen bg-slate-50">
            <Header currentPage="dashboard" />

            <main className="pt-28 pb-20 container mx-auto px-4 md:px-6 max-w-6xl">
                {/* Welcome Section */}
                <div className="mb-10">
                    <h1 className="text-3xl md:text-4xl font-extrabold text-slate-900 mb-2">
                        Welcome back, {data.userName} 👋
                    </h1>
                    <p className="text-slate-600 text-lg">
                        Here is the status of your personalized health plan.
                    </p>
                </div>

                {/* Dynamic Action Items */}
                <ActionItems
                    bloodTestStatus={data.bloodTest?.status}
                    secondaryQuizCompleted={data.secondaryQuiz.isCompleted}
                    hasReport={!!data.report}
                    hasOrder={data.orders.length > 0}
                    orderStatus={data.orders[0]?.status}
                    consultationBooked={data.consultation.isBooked}
                />

                {/* Action Cards Grid */}
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">

                    {/* 1. Tracker Card (NEW) */}
                    <div className="animate-fade-in h-full" style={{ animationDelay: '0.1s' }}>
                        <TrackerCard />
                    </div>

                    {/* 2. Blood Test Status */}
                    <div className="bg-white rounded-3xl p-6 shadow-lg border border-slate-100 hover:shadow-xl transition-all animate-fade-in h-full flex flex-col" style={{ animationDelay: '0.2s' }}>
                        <div className="flex justify-between items-start mb-4">
                            <div className="p-3 bg-red-50 rounded-2xl">
                                <Activity className="text-red-500" size={24} />
                            </div>
                            <span className={`px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider ${data.bloodTest.status === 'analyzed' ? 'bg-green-100 text-green-700' :
                                data.bloodTest.status === 'scheduled' ? 'bg-blue-100 text-blue-700' :
                                    'bg-orange-100 text-orange-700'
                                }`}>
                                {data.bloodTest.status}
                            </span>
                        </div>

                        <div className="flex-grow">
                            {data.bloodTest.status === 'pending' && (
                                <p className="text-slate-600 text-sm">
                                    Your kit is ready. Schedule a home pickup or upload an existing report to proceed.
                                </p>
                            )}
                            {data.bloodTest.status === 'scheduled' && (
                                <div>
                                    <p className="text-slate-900 font-medium mb-1">Pickup Scheduled</p>
                                    <p className="text-slate-500 text-sm flex items-center gap-1">
                                        <Calendar size={14} />
                                        {new Date(data.bloodTest.date!).toLocaleDateString()}
                                    </p>
                                </div>
                            )}
                            {data.bloodTest.status === 'uploaded' && (
                                <p className="text-green-600 font-medium flex items-center gap-2">
                                    <CheckCircle size={16} /> Report Uploaded
                                </p>
                            )}
                        </div>

                        <div className="mt-6 pt-4 border-t border-slate-50">
                            {data.bloodTest.status === 'pending' ? (
                                <Link href="/post-payment/blood-test" className="w-full flex items-center justify-center gap-2 py-2.5 bg-slate-900 text-white rounded-lg font-semibold text-sm hover:bg-slate-800 transition-colors">
                                    Action Required <ArrowRight size={16} />
                                </Link>
                            ) : (
                                <Link href="/post-payment/blood-test" className="text-sm font-medium text-slate-500 hover:text-slate-800 flex items-center gap-1">
                                    View Details <ArrowRight size={14} />
                                </Link>
                            )}
                        </div>
                    </div>

                    {/* Card 2: Secondary Profile */}
                    <div className="bg-white rounded-3xl shadow-lg border border-slate-100 p-6 flex flex-col relative overflow-hidden group hover:shadow-xl transition-all h-full">
                        <div className="absolute top-0 right-0 w-24 h-24 bg-blue-50 rounded-bl-full -mr-4 -mt-4 opacity-50 group-hover:scale-110 transition-transform"></div>

                        <div className="flex items-center gap-3 mb-4 relative z-10">
                            <div className={`p-3 rounded-xl ${data.secondaryQuiz.isCompleted ? 'bg-green-100 text-green-600' : 'bg-blue-100 text-blue-600'}`}>
                                <FileText size={24} />
                            </div>
                            <h3 className="font-bold text-lg text-slate-800">Health Profile</h3>
                        </div>

                        <div className="flex-grow">
                            <div className="flex justify-between items-end mb-2">
                                <span className="text-3xl font-bold text-slate-900">{data.secondaryQuiz.progress}%</span>
                                <span className="text-xs text-slate-500 uppercase font-semibold mb-1">Completed</span>
                            </div>
                            <div className="w-full bg-slate-100 rounded-full h-2">
                                <div
                                    className="bg-blue-500 h-2 rounded-full transition-all duration-1000"
                                    style={{ width: `${data.secondaryQuiz.progress}%` }}
                                ></div>
                            </div>
                            <p className="text-slate-500 text-sm mt-3">
                                {data.secondaryQuiz.isCompleted
                                    ? "All set! Your profile involves Diet, Activity, & Medical history."
                                    : "Complete all sections to get the most accurate AI analysis."}
                            </p>
                        </div>

                        <div className="mt-6 pt-4 border-t border-slate-50">
                            {!data.secondaryQuiz.isCompleted ? (
                                <Link href="/post-payment/questionnaire" className="w-full flex items-center justify-center gap-2 py-2.5 bg-blue-600 text-white rounded-lg font-semibold text-sm hover:bg-blue-700 transition-colors">
                                    Continue Profile <ArrowRight size={16} />
                                </Link>
                            ) : (
                                <Link href="/post-payment/questionnaire" className="text-sm font-medium text-slate-500 hover:text-slate-800 flex items-center gap-1">
                                    Review Answers <ArrowRight size={14} />
                                </Link>
                            )}
                        </div>
                    </div>

                    {/* Card 3: Consultation */}
                    <div className="bg-white rounded-3xl shadow-lg border border-slate-100 p-6 flex flex-col relative overflow-hidden group hover:shadow-xl transition-all h-full">
                        <div className="absolute top-0 right-0 w-24 h-24 bg-teal-50 rounded-bl-full -mr-4 -mt-4 opacity-50 group-hover:scale-110 transition-transform"></div>

                        <div className="flex items-center gap-3 mb-4 relative z-10">
                            <div className={`p-3 rounded-xl ${data.consultation.isBooked ? 'bg-green-100 text-green-600' : 'bg-teal-100 text-teal-600'}`}>
                                <Calendar size={24} />
                            </div>
                            <h3 className="font-bold text-lg text-slate-800">Expert Call</h3>
                        </div>

                        <div className="flex-grow">
                            {data.consultation.isBooked ? (
                                <div>
                                    <p className="text-slate-900 font-medium mb-1">Appointment Confirmed</p>
                                    <p className="text-teal-600 text-lg font-bold flex items-center gap-2">
                                        <Clock size={18} />
                                        {new Date(data.consultation.date!).toLocaleString(undefined, {
                                            month: 'short', day: 'numeric', hour: 'numeric', minute: 'numeric'
                                        })}
                                    </p>
                                </div>
                            ) : (
                                <p className="text-slate-600 text-sm">
                                    Book your 15-min consultation with a certified nutritionist to review your plan.
                                </p>
                            )}
                        </div>

                        <div className="mt-6 pt-4 border-t border-slate-50">
                            {!data.consultation.isBooked ? (
                                <Link href="/post-payment/questionnaire" className="w-full flex items-center justify-center gap-2 py-2.5 bg-teal-600 text-white rounded-lg font-semibold text-sm hover:bg-teal-700 transition-colors">
                                    Book Now <ArrowRight size={16} />
                                </Link>
                            ) : (
                                <div className="text-sm font-medium text-green-600 flex items-center gap-1">
                                    <CheckCircle size={14} /> Confirmed
                                </div>
                            )}
                        </div>
                    </div>
                </div>

                {/* Expanded Dashboard Sections */}
                <DashboardSections
                    report={data.report}
                    quizResponses={data.quizResponses || {}}
                    secondaryResponses={data.secondaryResponses || {}}
                    orders={data.orders || []}
                    enrolledFrom={data.enrolledFrom}
                    bloodTestStatus={data.bloodTest?.status}
                />

            </main>
        </div>
    );
}
