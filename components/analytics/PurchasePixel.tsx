'use client';

import { useEffect, useRef } from 'react';
import { shouldReportBrowserEvent } from '@/lib/analytics/adAttribution';

/**
 * The browser's copy of a Purchase, rendered only on the one-time payment-success page. Its eventID is
 * the order id, the same value the server sends as event_id, so Meta counts the pair as one sale.
 */
export default function PurchasePixel({ orderId, value, currency }: { orderId: string; value: number; currency: string }) {
    const fired = useRef(false);

    useEffect(() => {
        if (fired.current) return;
        // Must match the server's decision for this order, or the pair stops deduplicating.
        if (!shouldReportBrowserEvent()) return;
        let tries = 0;
        // The pixel script loads after hydration, so wait for it rather than missing the event.
        const timer = window.setInterval(() => {
            tries += 1;
            if (typeof window.fbq === 'function') {
                window.clearInterval(timer);
                if (fired.current) return;
                fired.current = true;
                window.fbq(
                    'track',
                    'Purchase',
                    {
                        value,
                        currency,
                        // Same value as the server's custom_data.order_id and as the eventID below.
                        order_id: orderId,
                        content_type: 'product',
                        contents: [{ id: 'uveraa-kit', quantity: 1, item_price: value }],
                    },
                    { eventID: orderId },
                );
            } else if (tries > 100) {
                window.clearInterval(timer);
            }
        }, 100);
        return () => window.clearInterval(timer);
    }, [orderId, value, currency]);

    return null;
}
