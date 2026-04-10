'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { Loader2, AlertTriangle } from 'lucide-react';
import IPDDocumentView from '@/components/admin/IPDDocumentView';

export default function IPDPreviewPage() {
    const params = useParams();
    const id = params.id as string;

    const [ipd, setIpd] = useState<Record<string, unknown> | null>(null);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        fetch(`/api/admin/ipd/${id}`)
            .then(res => {
                if (!res.ok) throw new Error('Failed to load IPD');
                return res.json();
            })
            .then(data => setIpd(data))
            .catch(err => setError(err.message));
    }, [id]);

    if (error) {
        return (
            <div className="min-h-screen bg-slate-50 flex items-center justify-center">
                <div className="flex items-center gap-2 text-red-600">
                    <AlertTriangle size={16} />
                    <span className="text-sm">{error}</span>
                </div>
            </div>
        );
    }

    if (!ipd) {
        return (
            <div className="min-h-screen bg-slate-50 flex items-center justify-center">
                <Loader2 size={22} className="animate-spin text-teal-400" />
            </div>
        );
    }

    return (
        <div className="min-h-screen bg-[#F4F3F0] py-6">
            <div className="max-w-[980px] mx-auto px-2 sm:px-4">
                <IPDDocumentView ipd={ipd as any} />
            </div>
        </div>
    );
}
