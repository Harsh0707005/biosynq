'use client';

import { useEffect, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';

/**
 * True only once a plan has been released to the signed-in person.
 *
 * Every link to the dashboard sits behind this, so nobody is offered a page that would only send
 * them back to wherever they were. Starts false: a link that appears a moment late is better than
 * one that appears and is taken away.
 */
export function useDashboardAccess(): boolean {
    const { user } = useAuth();
    const userId = user?.id;
    const [allowed, setAllowed] = useState(false);

    useEffect(() => {
        if (!userId) {
            setAllowed(false);
            return;
        }
        let cancelled = false;
        fetch('/api/me/dashboard-access')
            .then((res) => (res.ok ? res.json() : { allowed: false }))
            .then((data) => {
                if (!cancelled) setAllowed(Boolean(data?.allowed));
            })
            .catch(() => {
                if (!cancelled) setAllowed(false);
            });
        return () => {
            cancelled = true;
        };
    }, [userId]);

    return allowed;
}
