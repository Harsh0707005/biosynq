'use client';

import { Suspense } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import AdminIPDViewer from '@/components/admin/AdminIPDViewer';

function AdminIPDDetailInner() {
    const params = useParams();
    const router = useRouter();
    const id = params.id as string;

    return (
        <AdminIPDViewer
            ipdId={id}
            onBack={() => router.push('/admin/ipds')}
            onNavigateToIpd={(newId) => router.push(`/admin/ipds/${newId}`)}
        />
    );
}

export default function AdminIPDDetailPage() {
    return (
        <Suspense fallback={<div className="flex items-center justify-center py-24"><Loader2 size={22} className="animate-spin text-teal-400" /></div>}>
            <AdminIPDDetailInner />
        </Suspense>
    );
}
