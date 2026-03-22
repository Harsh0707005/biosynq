'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { CheckCircle, Calendar, FileText, Star, Package, Phone, MessageCircle, ArrowRight, Download, Edit, Clock, Check, X, AlertCircle, HelpCircle } from 'lucide-react';
import BodyScoreOverview from '@/components/report/BodyScoreOverview';
import DeficiencyPatterns from '@/components/report/DeficiencyPatterns';
import NutrientPlanCards from '@/components/report/NutrientPlanCards';

interface DashboardSectionsProps {
    report: any;
    quizResponses: Record<string, any>;
    secondaryResponses: Record<string, any>;
    orders: any[];
    enrolledFrom: string;
    bloodTestStatus?: string;
}

export default function DashboardSections({ report, quizResponses, secondaryResponses, orders, enrolledFrom, bloodTestStatus }: DashboardSectionsProps) {
    const [activeTab, setActiveTab] = useState<'lifestyle' | 'blood'>('lifestyle');
    const [calendarDays, setCalendarDays] = useState<Array<{ day: number; taken: boolean; missed: boolean }>>([]);
    const [currentDay, setCurrentDay] = useState(1);
    const [loadingCalendar, setLoadingCalendar] = useState(true);

    // Calculate current day of 30-day cycle
    useEffect(() => {
        const startDate = new Date(enrolledFrom);
        const today = new Date();
        const diffTime = today.getTime() - startDate.getTime();
        const diffDays = Math.floor(diffTime / (1000 * 60 * 60 * 24));
        const dayInCycle = (diffDays % 30) + 1;
        setCurrentDay(dayInCycle > 0 ? dayInCycle : 1);
    }, [enrolledFrom]);

    // Fetch calendar data
    useEffect(() => {
        const fetchCalendar = async () => {
            try {
                const res = await fetch('/api/tracker/calendar');
                if (res.ok) {
                    const data = await res.json();
                    setCalendarDays(data.days || []);
                } else {
                    // Initialize empty calendar
                    setCalendarDays(Array.from({ length: 30 }, (_, i) => ({
                        day: i + 1,
                        taken: false,
                        missed: false,
                    })));
                }
            } catch (error) {
                console.error('Error fetching calendar:', error);
                setCalendarDays(Array.from({ length: 30 }, (_, i) => ({
                    day: i + 1,
                    taken: false,
                    missed: false,
                })));
            } finally {
                setLoadingCalendar(false);
            }
        };
        fetchCalendar();
    }, []);

    const toggleDay = async (day: number) => {
        const updated = calendarDays.map(d => 
            d.day === day ? { ...d, taken: !d.taken } : d
        );
        setCalendarDays(updated);
        
        try {
            await fetch('/api/tracker/calendar', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ day, taken: !calendarDays.find(d => d.day === day)?.taken }),
            });
        } catch (error) {
            console.error('Error updating calendar:', error);
        }
    };

    // Journey Progress Tracker
    const journeySteps = [
        { label: 'Assessment Completed', completed: true, icon: CheckCircle },
        { label: 'Secondary Questions', completed: Object.keys(secondaryResponses).length >= 4, icon: FileText },
        { label: 'Blood Test', completed: bloodTestStatus === 'analyzed' || bloodTestStatus === 'uploaded', icon: Calendar },
        { label: 'Final Plan Ready', completed: !!report, icon: Star },
        { label: 'Kit Delivery', completed: orders.some((o: any) => o.status === 'delivered'), icon: Package },
        { label: 'Daily Tracking', completed: true, icon: CheckCircle },
        { label: 'Month Review', completed: false, icon: Clock },
    ];

    // Plan Status
    const getPlanStatus = () => {
        if (!report) return { status: 'Pending Blood Report', color: 'yellow' };
        if (orders.some((o: any) => o.status === 'delivered')) return { status: 'In Progress (Month 1)', color: 'green' };
        if (orders.some((o: any) => o.status === 'shipped')) return { status: 'Ready to Dispatch', color: 'blue' };
        if (bloodTestStatus === 'analyzed') return { status: 'Under Review', color: 'orange' };
        return { status: 'Active', color: 'green' };
    };

    const planStatus = getPlanStatus();

    return (
        <div className="space-y-6 mt-8">
            {/* 2. Journey Progress Tracker */}
            <div className="bg-white rounded-2xl md:rounded-3xl shadow-lg p-4 md:p-6 border border-slate-100">
                <h2 className="text-lg md:text-xl font-bold text-slate-900 mb-4 md:mb-6">Journey Progress Tracker</h2>
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-7 gap-3 md:gap-4 mb-4 overflow-x-auto">
                    {journeySteps.map((step, idx) => {
                        const Icon = step.icon;
                        return (
                            <div key={idx} className="flex flex-col items-center gap-1 md:gap-2 min-w-[80px]">
                                <div className={`w-10 h-10 md:w-12 md:h-12 rounded-full flex items-center justify-center transition-all ${
                                    step.completed 
                                        ? 'bg-green-500 text-white shadow-lg' 
                                        : 'bg-slate-200 text-slate-500'
                                }`}>
                                    <Icon size={20} />
                                </div>
                                <span className={`text-[10px] md:text-xs font-medium text-center leading-tight ${step.completed ? 'text-green-700' : 'text-slate-500'}`}>
                                    {step.label}
                                </span>
                            </div>
                        );
                    })}
                </div>
                {/* Progress tracker is already on dashboard, no need for link */}
            </div>

            {/* 3. Your Answers & Health Profile */}
            <div className="bg-white rounded-2xl md:rounded-3xl shadow-lg p-4 md:p-6 border border-slate-100">
                <h2 className="text-lg md:text-xl font-bold text-slate-900 mb-3 md:mb-4">Your Answers & Health Profile</h2>
                <p className="text-xs md:text-sm text-slate-600 mb-3 md:mb-4">Everything You Shared With Us</p>
                <div className="flex gap-2 mb-4 border-b border-slate-200 overflow-x-auto">
                    <button
                        onClick={() => setActiveTab('lifestyle')}
                        className={`px-3 md:px-4 py-2 font-semibold text-xs md:text-sm rounded-t-lg transition-colors whitespace-nowrap ${
                            activeTab === 'lifestyle' 
                                ? 'bg-teal-50 text-teal-700 border-b-2 border-teal-500' 
                                : 'text-slate-500 hover:text-slate-700'
                        }`}
                    >
                        A. Lifestyle Information
                    </button>
                    <button
                        onClick={() => setActiveTab('blood')}
                        className={`px-3 md:px-4 py-2 font-semibold text-xs md:text-sm rounded-t-lg transition-colors whitespace-nowrap ${
                            activeTab === 'blood' 
                                ? 'bg-teal-50 text-teal-700 border-b-2 border-teal-500' 
                                : 'text-slate-500 hover:text-slate-700'
                        }`}
                    >
                        B. Blood Report Insights
                    </button>
                </div>

                {activeTab === 'lifestyle' && (
                    <div className="space-y-3 md:space-y-4">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 md:gap-4 text-xs md:text-sm">
                            {/* Energy */}
                            <div className="p-2 md:p-3 bg-slate-50 rounded-lg break-words">
                                <span className="text-slate-500 font-medium">Energy:</span>
                                <span className="ml-2 font-semibold text-slate-900">
                                    {quizResponses.energyLevel || quizResponses.energy_levels || secondaryResponses.activity?.activityLevel || 'N/A'}
                                </span>
                            </div>
                            
                            {/* Sleep */}
                            <div className="p-3 bg-slate-50 rounded-lg">
                                <span className="text-slate-500 font-medium">Sleep:</span>
                                <span className="ml-2 font-semibold text-slate-900">
                                    {quizResponses.sleepHours || quizResponses.sleep_hours || secondaryResponses.lifestyle?.sleepDuration || 'N/A'}
                                </span>
                            </div>
                            
                            {/* Stress */}
                            <div className="p-3 bg-slate-50 rounded-lg">
                                <span className="text-slate-500 font-medium">Stress:</span>
                                <span className="ml-2 font-semibold text-slate-900">
                                    {Array.isArray(quizResponses.stressSymptoms || quizResponses.stress_symptoms)
                                        ? (quizResponses.stressSymptoms || quizResponses.stress_symptoms).join(', ')
                                        : quizResponses.stress_levels || 'N/A'}
                                </span>
                            </div>
                            
                            {/* Gut */}
                            <div className="p-3 bg-slate-50 rounded-lg">
                                <span className="text-slate-500 font-medium">Gut Health:</span>
                                <span className="ml-2 font-semibold text-slate-900">
                                    {Array.isArray(quizResponses.gut_issues) 
                                        ? quizResponses.gut_issues.join(', ') 
                                        : quizResponses.bloating || 'N/A'}
                                </span>
                            </div>
                            
                            {/* Skin & Hair */}
                            <div className="p-2 md:p-3 bg-slate-50 rounded-lg break-words">
                                <span className="text-slate-500 font-medium">Skin & Hair:</span>
                                <span className="ml-2 font-semibold text-slate-900">
                                    {Array.isArray(quizResponses.skinConcerns || quizResponses.skin_concerns)
                                        ? `Skin: ${(quizResponses.skinConcerns || quizResponses.skin_concerns).join(', ')}`
                                        : ''}
                                    {Array.isArray(quizResponses.hairConcerns || quizResponses.hair_concerns)
                                        ? ` Hair: ${(quizResponses.hairConcerns || quizResponses.hair_concerns).join(', ')}`
                                        : ''}
                                    {!quizResponses.skinConcerns && !quizResponses.skin_concerns && !quizResponses.hairConcerns && !quizResponses.hair_concerns && 'N/A'}
                                </span>
                            </div>
                            
                            {/* Hormones */}
                            <div className="p-3 bg-slate-50 rounded-lg">
                                <span className="text-slate-500 font-medium">Hormones:</span>
                                <span className="ml-2 font-semibold text-slate-900">
                                    {quizResponses.periodsRegular || quizResponses.periods_regular || quizResponses.maleHormonalSymptoms || quizResponses.male_hormonal_symptoms || 'N/A'}
                                </span>
                            </div>
                            
                            {/* Activity */}
                            <div className="p-3 bg-slate-50 rounded-lg">
                                <span className="text-slate-500 font-medium">Activity:</span>
                                <span className="ml-2 font-semibold text-slate-900">
                                    {secondaryResponses.activity?.activityLevel || secondaryResponses.activity?.exerciseRegular || 'N/A'}
                                </span>
                            </div>
                            
                            {/* Diet */}
                            <div className="p-3 bg-slate-50 rounded-lg">
                                <span className="text-slate-500 font-medium">Diet:</span>
                                <span className="ml-2 font-semibold text-slate-900">
                                    {secondaryResponses.diet?.dietType || 'N/A'}
                                </span>
                            </div>
                            
                            {/* Medical Conditions */}
                            <div className="p-3 bg-slate-50 rounded-lg">
                                <span className="text-slate-500 font-medium">Medical Conditions:</span>
                                <span className="ml-2 font-semibold text-slate-900">
                                    {Array.isArray(secondaryResponses.medical?.conditions) 
                                        ? secondaryResponses.medical.conditions.join(', ') 
                                        : 'None'}
                                </span>
                            </div>
                            
                            {/* Supplements */}
                            <div className="p-3 bg-slate-50 rounded-lg">
                                <span className="text-slate-500 font-medium">Current Supplements:</span>
                                <span className="ml-2 font-semibold text-slate-900">
                                    {Array.isArray(secondaryResponses.medical?.supplementsList) 
                                        ? secondaryResponses.medical.supplementsList.join(', ') 
                                        : secondaryResponses.medical?.currentSupplements || 'None'}
                                </span>
                            </div>
                            
                            {/* Lifestyle Habits */}
                            <div className="p-2 md:p-3 bg-slate-50 rounded-lg break-words">
                                <span className="text-slate-500 font-medium">Lifestyle:</span>
                                <span className="ml-2 font-semibold text-slate-900">
                                    Sitting: {secondaryResponses.lifestyle?.sittingHours || 'N/A'}, 
                                    Smoking: {secondaryResponses.lifestyle?.smoking || 'N/A'}
                                </span>
                            </div>
                        </div>
                        <Link href="/api/report/download" target="_blank" className="inline-flex items-center gap-2 text-teal-600 font-semibold hover:text-teal-700 text-xs md:text-sm">
                            <Download size={14} /> PDF download – assessment + blood report
                        </Link>
                    </div>
                )}

                {activeTab === 'blood' && (
                    <div className="space-y-3 md:space-y-4">
                        {report?.bloodReport ? (
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 md:gap-4 text-xs md:text-sm">
                                <div className="p-2 md:p-3 bg-slate-50 rounded-lg break-words">
                                    <span className="text-slate-500 font-medium">Vitamin D:</span>
                                    <span className="ml-2 font-semibold text-slate-900">{report.bloodReport.vitaminD || 'N/A'}</span>
                                </div>
                                <div className="p-3 bg-slate-50 rounded-lg">
                                    <span className="text-slate-500 font-medium">B12:</span>
                                    <span className="ml-2 font-semibold text-slate-900">{report.bloodReport.b12 || 'N/A'}</span>
                                </div>
                                <div className="p-3 bg-slate-50 rounded-lg">
                                    <span className="text-slate-500 font-medium">Iron / Ferritin:</span>
                                    <span className="ml-2 font-semibold text-slate-900">{report.bloodReport.iron || 'N/A'}</span>
                                </div>
                                <div className="p-3 bg-slate-50 rounded-lg">
                                    <span className="text-slate-500 font-medium">Thyroid (TSH/T3/T4):</span>
                                    <span className="ml-2 font-semibold text-slate-900">{report.bloodReport.thyroid || 'N/A'}</span>
                                </div>
                                <div className="p-3 bg-slate-50 rounded-lg">
                                    <span className="text-slate-500 font-medium">Glucose:</span>
                                    <span className="ml-2 font-semibold text-slate-900">{report.bloodReport.glucose || 'N/A'}</span>
                                </div>
                                <div className="p-3 bg-slate-50 rounded-lg">
                                    <span className="text-slate-500 font-medium">Lipids:</span>
                                    <span className="ml-2 font-semibold text-slate-900">{report.bloodReport.lipids || 'N/A'}</span>
                                </div>
                            </div>
                        ) : (
                            <p className="text-xs md:text-sm text-slate-600">
                                Blood report insights will be displayed here once your blood test is analyzed.
                            </p>
                        )}
                        <Link href="/api/report/download" target="_blank" className="inline-flex items-center gap-2 text-teal-600 font-semibold hover:text-teal-700 text-xs md:text-sm">
                            <Download size={14} /> PDF download – assessment + blood report
                        </Link>
                    </div>
                )}
            </div>

            {/* 4. Current Body Score & Deficiencies */}
            {report && (
                <>
                    <div className="bg-white rounded-2xl md:rounded-3xl shadow-lg p-4 md:p-6 border border-slate-100">
                        <h2 className="text-lg md:text-xl font-bold text-slate-900 mb-3 md:mb-4">Current Body Score & Deficiencies</h2>
                        <div className="mb-4 md:mb-6">
                            <div className="flex items-center gap-2 md:gap-3 mb-2">
                                <Star className="w-6 h-6 md:w-8 md:h-8 text-yellow-500 fill-yellow-500" />
                                <span className="text-3xl md:text-4xl font-bold text-slate-900">
                                    {report.scores?.overallScore || 84} / 100
                                </span>
                            </div>
                            <p className="text-xs md:text-sm text-slate-600">Your Current Body Score</p>
                        </div>
                        <div className="mb-4">
                            <h3 className="font-semibold text-slate-900 mb-3">Deficiencies Detected:</h3>
                            <DeficiencyPatterns deficiencies={report.deficiencies} compact />
                        </div>
                        {report.deficiencies && Array.isArray(report.deficiencies) && report.deficiencies.length > 0 && (
                            <Link href="/report/deficiencies" className="inline-flex items-center gap-2 text-teal-600 font-semibold hover:text-teal-700">
                                View Detailed Deficiency Report <ArrowRight size={16} />
                            </Link>
                        )}
                    </div>

                    {/* 5. Monthly Calendar */}
                    <div className="bg-white rounded-2xl md:rounded-3xl shadow-lg p-4 md:p-6 border border-slate-100">
                        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2 mb-3 md:mb-4">
                            <h2 className="text-lg md:text-xl font-bold text-slate-900">Your 30-Day Calendar</h2>
                            <button className="text-xs md:text-sm text-teal-600 font-semibold hover:text-teal-700 flex items-center gap-1">
                                <Edit size={12} /> Edit Calendar
                            </button>
                        </div>
                        {loadingCalendar ? (
                            <div className="grid grid-cols-7 gap-1.5 md:gap-2">
                                {Array.from({ length: 30 }).map((_, idx) => (
                                    <div key={idx} className="aspect-square bg-slate-100 rounded-lg animate-pulse"></div>
                                ))}
                            </div>
                        ) : (
                            <>
                                <div className="grid grid-cols-7 gap-1.5 md:gap-2 mb-3 md:mb-4 overflow-x-auto">
                                    {calendarDays.map((day) => {
                                        // Calculate the actual date for this day in the current cycle
                                        const enrollmentDate = new Date(enrolledFrom);
                                        enrollmentDate.setHours(0, 0, 0, 0);
                                        const today = new Date();
                                        today.setHours(0, 0, 0, 0);
                                        const diffTime = today.getTime() - enrollmentDate.getTime();
                                        const diffDays = Math.floor(diffTime / (1000 * 60 * 60 * 24));
                                        const currentCycle = Math.floor(diffDays / 30);
                                        const targetDate = new Date(enrollmentDate);
                                        targetDate.setDate(targetDate.getDate() + (currentCycle * 30) + (day.day - 1));
                                        
                                        return (
                                            <button
                                                key={day.day}
                                                onClick={() => toggleDay(day.day)}
                                                className={`aspect-square flex flex-col items-center justify-center border-2 rounded-lg text-[10px] md:text-xs font-semibold transition-all p-0.5 md:p-1 ${
                                                    day.taken
                                                        ? 'bg-green-500 text-white border-green-600'
                                                        : day.missed
                                                        ? 'bg-red-100 text-red-700 border-red-300'
                                                        : day.day === currentDay
                                                        ? 'bg-teal-50 text-teal-700 border-teal-500'
                                                        : 'bg-white text-slate-600 border-slate-200 hover:border-teal-300'
                                                }`}
                                                title={`${targetDate.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}`}
                                            >
                                                <span className="font-bold text-[10px] md:text-xs">Day {day.day}</span>
                                                <span className="text-[8px] md:text-[10px] opacity-75 mt-0.5 leading-tight">
                                                    {targetDate.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
                                                </span>
                                                {day.taken && <Check size={8} className="mt-0.5" />}
                                                {day.missed && <X size={8} className="mt-0.5" />}
                                            </button>
                                        );
                                    })}
                                </div>
                                <div className="flex flex-wrap items-center gap-3 md:gap-4 text-[10px] md:text-xs text-slate-600 mb-2">
                                    <div className="flex items-center gap-1">
                                        <div className="w-2.5 h-2.5 md:w-3 md:h-3 bg-green-500 rounded"></div>
                                        <span>✔ Taken</span>
                                    </div>
                                    <div className="flex items-center gap-1">
                                        <div className="w-2.5 h-2.5 md:w-3 md:h-3 bg-white border-2 border-slate-300 rounded"></div>
                                        <span>◻ Pending</span>
                                    </div>
                                    <div className="flex items-center gap-1">
                                        <div className="w-2.5 h-2.5 md:w-3 md:h-3 bg-red-100 rounded"></div>
                                        <span>! Missed</span>
                                    </div>
                                </div>
                                <p className="text-[10px] md:text-xs text-slate-500 mb-3 md:mb-4">
                                    Tap on a day to mark as taken. Auto-updates from WhatsApp reminders.
                                </p>
                                {/* Calendar is already on dashboard, no need for link */}
                            </>
                        )}
                    </div>

                    {/* 6. Engagement & Guidance Section */}
                    <div className="bg-white rounded-2xl md:rounded-3xl shadow-lg p-4 md:p-6 border border-slate-100">
                        <h2 className="text-lg md:text-xl font-bold text-slate-900 mb-3 md:mb-4">Engagement & Guidance Section</h2>
                        <p className="text-xs md:text-sm text-slate-600 mb-3 md:mb-4">Your Health Journey Updates</p>
                        
                        <div className="space-y-3 md:space-y-4 mb-4 md:mb-6">
                            <div className="bg-slate-50 rounded-lg p-3 md:p-4">
                                <p className="text-xs md:text-sm font-semibold text-slate-900 mb-2">A. Your Inputs</p>
                                <p className="text-[10px] md:text-xs text-slate-600 mb-2 md:mb-3">
                                    You can add updates on: Energy, Sleep, Digestion, Stress, Skin/hair changes, Side effects
                                </p>
                                <button className="text-[10px] md:text-xs text-teal-600 font-semibold hover:text-teal-700 break-words">
                                    + Add Update (Dashboard / WhatsApp / Call)
                                </button>
                            </div>
                            
                            <div className="bg-teal-50 rounded-lg p-3 md:p-4">
                                <p className="text-xs md:text-sm font-semibold text-teal-900 mb-2">B. Our Responses / Guidance</p>
                                <p className="text-[10px] md:text-xs text-teal-800 mb-2">Recent suggestions from your Uveraa expert:</p>
                                <ul className="space-y-1.5 md:space-y-2 text-[10px] md:text-xs text-teal-700">
                                    <li>• "Increase hydration in morning."</li>
                                    <li>• "Take magnesium earlier on high-stress days."</li>
                                    <li>• "Reduce caffeine after 2 PM."</li>
                                    <li>• "Shift probiotic to evening if bloating increases."</li>
                                </ul>
                            </div>
                        </div>
                        
                        {/* Guidance section is already on dashboard, no need for link */}
                    </div>

                    {/* 7. Your Personalized Plan */}
                    <div className="bg-white rounded-2xl md:rounded-3xl shadow-lg p-4 md:p-6 border border-slate-100">
                        <h2 className="text-lg md:text-xl font-bold text-slate-900 mb-3 md:mb-4">Your Personalized Plan (Full Details)</h2>
                        <p className="text-xs md:text-sm text-slate-600 mb-4 md:mb-6">This section is the heart of personalization.</p>
                        
                        <div className="space-y-4 md:space-y-6">
                            <div>
                                <h3 className="font-semibold text-slate-900 mb-2 md:mb-3 text-sm md:text-base">A. Supplements & Dosage</h3>
                                {report.nutrientPlan && Array.isArray(report.nutrientPlan) ? (
                                    <div className="space-y-2 md:space-y-3">
                                        {report.nutrientPlan.map((nutrient: any, idx: number) => (
                                            <div key={idx} className="p-3 md:p-4 bg-slate-50 rounded-lg break-words">
                                                <p className="font-semibold text-slate-900 mb-1 text-xs md:text-sm">
                                                    {nutrient.category} — {nutrient.supplements?.join(', ') || 'See details'}
                                                </p>
                                                <p className="text-xs md:text-sm text-slate-600">
                                                    <strong>Helps:</strong> {nutrient.why || 'Personalized support'}
                                                </p>
                                            </div>
                                        ))}
                                    </div>
                                ) : (
                                    <NutrientPlanCards plan={report.nutrientPlan} />
                                )}
                            </div>
                            
                            <div>
                                <h3 className="font-semibold text-slate-900 mb-2 md:mb-3 text-sm md:text-base">B. Why You Need Each Nutrient</h3>
                                <p className="text-xs md:text-sm text-slate-600">
                                    Short paragraphs explaining benefits connected to your specific health data and goals.
                                </p>
                            </div>
                            
                            <div>
                                <h3 className="font-semibold text-slate-900 mb-2 md:mb-3 text-sm md:text-base">C. Expected Improvements Timeline</h3>
                                <div className="flex items-center gap-2 md:gap-4 text-xs md:text-sm">
                                    <div className="flex-1 p-2 md:p-3 bg-teal-50 rounded-lg text-center">
                                        <p className="font-semibold text-teal-900 text-xs md:text-sm">Week 1</p>
                                        <p className="text-[10px] md:text-xs text-teal-700">Initial adaptation</p>
                                    </div>
                                    <ArrowRight className="text-slate-400 shrink-0" size={16} />
                                    <div className="flex-1 p-2 md:p-3 bg-teal-50 rounded-lg text-center">
                                        <p className="font-semibold text-teal-900 text-xs md:text-sm">Week 2</p>
                                        <p className="text-[10px] md:text-xs text-teal-700">Early improvements</p>
                                    </div>
                                    <ArrowRight className="text-slate-400 shrink-0" size={16} />
                                    <div className="flex-1 p-2 md:p-3 bg-teal-50 rounded-lg text-center">
                                        <p className="font-semibold text-teal-900 text-xs md:text-sm">Week 4</p>
                                        <p className="text-[10px] md:text-xs text-teal-700">Noticeable changes</p>
                                    </div>
                                </div>
                            </div>
                        </div>
                        
                        <Link href="/api/report/download" target="_blank" className="mt-4 md:mt-6 inline-flex items-center gap-2 text-teal-600 font-semibold hover:text-teal-700 text-xs md:text-sm break-words">
                            <Download size={14} /> See Full Plan Explanation (download pdf with detailed analysis)
                        </Link>
                    </div>
                </>
            )}

            {/* 8. Plan Status */}
            <div className="bg-white rounded-2xl md:rounded-3xl shadow-lg p-4 md:p-6 border border-slate-100">
                <h2 className="text-lg md:text-xl font-bold text-slate-900 mb-3 md:mb-4">Plan Status</h2>
                <div className="space-y-3 md:space-y-4">
                    <div className="flex flex-col sm:flex-row items-start sm:items-center gap-2">
                        <span className="text-slate-500 text-xs md:text-sm">Your Current Plan Status:</span>
                        <span className={`font-semibold px-2 md:px-3 py-1 rounded-full text-xs md:text-sm ${
                            planStatus.color === 'green' ? 'bg-green-100 text-green-700' :
                            planStatus.color === 'yellow' ? 'bg-yellow-100 text-yellow-700' :
                            planStatus.color === 'blue' ? 'bg-blue-100 text-blue-700' :
                            'bg-orange-100 text-orange-700'
                        }`}>
                            {planStatus.status}
                        </span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 md:gap-4 pt-3 md:pt-4 border-t border-slate-100">
                        <div>
                            <span className="text-slate-500 text-xs md:text-sm">Enrolled From:</span>
                            <p className="font-medium text-slate-900 text-xs md:text-sm">{new Date(enrolledFrom).toLocaleDateString()}</p>
                        </div>
                        <div>
                            <span className="text-slate-500 text-xs md:text-sm">Current Month:</span>
                            <p className="font-medium text-slate-900 text-xs md:text-sm">Cycle {Math.floor((new Date().getTime() - new Date(enrolledFrom).getTime()) / (1000 * 60 * 60 * 24 * 30)) + 1}</p>
                        </div>
                        <div>
                            <span className="text-slate-500 text-xs md:text-sm">Next Renewal:</span>
                            <p className="font-medium text-slate-900 text-xs md:text-sm">
                                {new Date(new Date(enrolledFrom).getTime() + 30 * 24 * 60 * 60 * 1000).toLocaleDateString()}
                            </p>
                        </div>
                    </div>
                    {/* Plan modification not yet implemented, hide link */}
                </div>
            </div>

            {/* 9. Kit & Orders */}
            <div className="bg-white rounded-2xl md:rounded-3xl shadow-lg p-4 md:p-6 border border-slate-100">
                <h2 className="text-lg md:text-xl font-bold text-slate-900 mb-3 md:mb-4">Kit & Orders</h2>
                
                <div className="mb-4 md:mb-6">
                    <h3 className="font-semibold text-slate-900 mb-2 md:mb-3 text-sm md:text-base">Your Current Kit:</h3>
                    {orders.length > 0 ? (
                        <div className="p-3 md:p-4 bg-slate-50 rounded-lg">
                            {(() => {
                                const currentOrder = orders[0];
                                return (
                                    <>
                                        <div className="flex justify-between items-center mb-2">
                                            <span className="text-slate-500 text-xs md:text-sm">Status:</span>
                                            <span className={`px-2 md:px-3 py-1 rounded-full text-[10px] md:text-xs font-bold ${
                                                currentOrder.status === 'delivered' ? 'bg-green-100 text-green-700' :
                                                currentOrder.status === 'shipped' ? 'bg-blue-100 text-blue-700' :
                                                'bg-orange-100 text-orange-700'
                                            }`}>
                                                {currentOrder.status}
                                            </span>
                                        </div>
                                        {currentOrder.deliveryDate && (
                                            <div className="flex justify-between items-center mb-2 md:mb-3">
                                                <span className="text-slate-500 text-xs md:text-sm">Delivery Date:</span>
                                                <span className="font-medium text-slate-900 text-xs md:text-sm">
                                                    {new Date(currentOrder.deliveryDate).toLocaleDateString()}
                                                </span>
                                            </div>
                                        )}
                                        {/* Order tracking not yet implemented, hide link */}
                                    </>
                                );
                            })()}
                        </div>
                    ) : (
                        <p className="text-slate-500 text-xs md:text-sm">No active kit</p>
                    )}
                </div>
                
                <div>
                    <h3 className="font-semibold text-slate-900 mb-2 md:mb-3 text-sm md:text-base">Previous Kits</h3>
                    {orders.length > 1 ? (
                        <div className="space-y-2">
                            {orders.slice(1, 4).map((order: any, idx: number) => (
                                <div key={order.id} className="flex items-center justify-between p-2 md:p-3 bg-slate-50 rounded-lg">
                                    <div className="flex-1 min-w-0">
                                        <p className="font-medium text-slate-900 text-xs md:text-sm truncate">Month {orders.length - idx} — {order.status}</p>
                                        <p className="text-[10px] md:text-xs text-slate-500">
                                            {new Date(order.createdAt).toLocaleDateString()}
                                        </p>
                                    </div>
                                    <span className={`px-2 md:px-3 py-1 rounded-full text-[10px] md:text-xs font-bold shrink-0 ml-2 ${
                                        order.status === 'delivered' ? 'bg-green-100 text-green-700' :
                                        order.status === 'shipped' ? 'bg-blue-100 text-blue-700' :
                                        'bg-orange-100 text-orange-700'
                                    }`}>
                                        {order.status}
                                    </span>
                                </div>
                            ))}
                        </div>
                    ) : (
                        <p className="text-slate-500 text-xs md:text-sm">No previous kits</p>
                    )}
                    {/* Past orders already shown above, no need for link */}
                </div>
            </div>

            {/* 11. Consultation & Support */}
            <div className="bg-white rounded-2xl md:rounded-3xl shadow-lg p-4 md:p-6 border border-slate-100">
                <h2 className="text-lg md:text-xl font-bold text-slate-900 mb-3 md:mb-4">Consultation & Support</h2>
                <div className="space-y-3 md:space-y-4">
                    <Link href="/post-payment/questionnaire" className="flex items-center gap-2 md:gap-3 p-3 md:p-4 bg-teal-50 rounded-lg hover:bg-teal-100 transition">
                        <Phone className="w-4 h-4 md:w-5 md:h-5 text-teal-600 shrink-0" />
                        <div className="flex-1 min-w-0">
                            <p className="font-semibold text-slate-900 text-sm md:text-base">A. Book a Call</p>
                            <p className="text-xs md:text-sm text-slate-600">Speak to your nutrition expert for deeper guidance.</p>
                        </div>
                        <ArrowRight className="text-teal-600 shrink-0" size={18} />
                    </Link>
                    <div className="flex items-center gap-2 md:gap-3 p-3 md:p-4 bg-blue-50 rounded-lg">
                        <MessageCircle className="w-4 h-4 md:w-5 md:h-5 text-blue-600 shrink-0" />
                        <div className="flex-1 min-w-0">
                            <p className="font-semibold text-slate-900 text-sm md:text-base">B. Chat with Us</p>
                            <p className="text-xs md:text-sm text-slate-600">WhatsApp or in-app messaging.</p>
                        </div>
                    </div>
                    <div className="flex items-center gap-2 md:gap-3 p-3 md:p-4 bg-slate-50 rounded-lg">
                        <HelpCircle className="w-4 h-4 md:w-5 md:h-5 text-slate-600 shrink-0" />
                        <div className="flex-1 min-w-0">
                            <p className="font-semibold text-slate-900 text-sm md:text-base">C. Help Center</p>
                            <p className="text-xs md:text-sm text-slate-600">FAQs, supplement instructions, troubleshooting.</p>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
}
