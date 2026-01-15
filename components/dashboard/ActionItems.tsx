'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ArrowRight, Upload, Calendar, FileText, Package, Phone, CheckCircle } from 'lucide-react';

interface ActionItem {
    id: string;
    title: string;
    description: string;
    icon: React.ReactNode;
    href: string;
    priority: 'high' | 'medium' | 'low';
    completed: boolean;
}

interface ActionItemsProps {
    bloodTestStatus?: string;
    secondaryQuizCompleted: boolean;
    hasReport: boolean;
    hasOrder: boolean;
    orderStatus?: string;
    consultationBooked: boolean;
}

export default function ActionItems({
    bloodTestStatus,
    secondaryQuizCompleted,
    hasReport,
    hasOrder,
    orderStatus,
    consultationBooked,
}: ActionItemsProps) {
    // Generate dynamic action items based on user state
    const [items] = useState<ActionItem[]>(() => {
        const actionItems: ActionItem[] = [];

        // Blood test actions
        if (!bloodTestStatus || bloodTestStatus === 'pending') {
            actionItems.push({
                id: 'blood-test',
                title: 'Upload Blood Report or Schedule Test',
                description: 'Complete your blood test to finalize your plan',
                icon: <Upload size={20} />,
                href: '/post-payment/blood-test',
                priority: 'high',
                completed: false,
            });
        }

        // Secondary questionnaire
        if (!secondaryQuizCompleted) {
            actionItems.push({
                id: 'secondary-questions',
                title: 'Complete Secondary Questions',
                description: 'Answer a few more questions for hyper-personalization',
                icon: <FileText size={20} />,
                href: '/post-payment/questionnaire',
                priority: 'high',
                completed: false,
            });
        }

        // Consultation
        if (!consultationBooked) {
            actionItems.push({
                id: 'consultation',
                title: 'Book Free Consultation Call',
                description: 'Speak with our nutritionist to review your plan',
                icon: <Phone size={20} />,
                href: '/post-payment/questionnaire',
                priority: 'medium',
                completed: false,
            });
        }

        // Order tracking
        if (hasOrder && orderStatus && ['processing', 'dispatched'].includes(orderStatus)) {
            actionItems.push({
                id: 'track-order',
                title: 'Track Your Kit Delivery',
                description: `Your kit is ${orderStatus === 'dispatched' ? 'on the way' : 'being prepared'}`,
                icon: <Package size={20} />,
                href: '/dashboard',
                priority: 'medium',
                completed: false,
            });
        }

        return actionItems;
    });

    if (items.length === 0) {
        return null;
    }

    // Sort by priority
    const sortedItems = items.sort((a, b) => {
        const priorityOrder = { high: 0, medium: 1, low: 2 };
        return priorityOrder[a.priority] - priorityOrder[b.priority];
    });

    return (
        <div className="bg-white rounded-3xl shadow-lg p-6 border border-slate-100 mb-6">
            <h2 className="text-xl font-bold text-slate-900 mb-4">Action Items</h2>
            <p className="text-sm text-slate-600 mb-4">Complete these steps to finalize your personalized plan</p>
            
            <div className="space-y-3">
                {sortedItems.map((item) => (
                    <Link
                        key={item.id}
                        href={item.href}
                        className="flex items-center gap-4 p-4 bg-slate-50 rounded-xl hover:bg-slate-100 transition-all border-2 border-transparent hover:border-teal-200"
                    >
                        <div className={`p-3 rounded-xl ${
                            item.priority === 'high' ? 'bg-red-100 text-red-600' :
                            item.priority === 'medium' ? 'bg-yellow-100 text-yellow-600' :
                            'bg-blue-100 text-blue-600'
                        }`}>
                            {item.icon}
                        </div>
                        <div className="flex-1">
                            <h3 className="font-semibold text-slate-900">{item.title}</h3>
                            <p className="text-sm text-slate-600">{item.description}</p>
                        </div>
                        <ArrowRight className="text-teal-600" size={20} />
                    </Link>
                ))}
            </div>
        </div>
    );
}

