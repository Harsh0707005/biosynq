import React from 'react';
import { Document } from '@react-pdf/renderer';
import type { SachetBackData } from '@/lib/ops/stickerData';
import { SachetBackPage } from '@/lib/pdf/SachetBackPage';

/** Back-only sticker PDF (legacy). Prefer SachetStickerDocument for paired sheets. */
export function SachetBackDocument({ data }: { data: SachetBackData }) {
    return (
        <Document>
            {data.days.map((day) => (
                <SachetBackPage key={day.dayNumber} data={data} day={day} />
            ))}
        </Document>
    );
}
