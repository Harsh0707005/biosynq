import React from 'react';
import { Document } from '@react-pdf/renderer';
import type { SachetFrontData } from '@/lib/ops/stickerData';
import { SachetFrontPage } from '@/lib/pdf/SachetFrontPage';

/** Front-only sticker PDF (legacy). Prefer SachetStickerDocument for paired sheets. */
export function SachetFrontDocument({ data }: { data: SachetFrontData }) {
    return (
        <Document>
            {data.days.map((day) => (
                <SachetFrontPage key={day.dayNumber} data={data} day={day} />
            ))}
        </Document>
    );
}
