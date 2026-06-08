import React from 'react';
import { Document } from '@react-pdf/renderer';
import type { SachetBackData, SachetFrontData } from '@/lib/ops/stickerData';
import { SachetFrontPage } from '@/lib/pdf/SachetFrontPage';
import { SachetBackPage } from '@/lib/pdf/SachetBackPage';

/**
 * Combined sachet sticker PDF: front, back, front, back … per kit day.
 */
export function SachetStickerDocument({
    frontData,
    backData,
}: {
    frontData: SachetFrontData;
    backData: SachetBackData;
}) {
    const dayCount = Math.min(frontData.days.length, backData.days.length);
    const pages: React.ReactNode[] = [];

    for (let i = 0; i < dayCount; i++) {
        const frontDay = frontData.days[i];
        const backDay = backData.days[i];
        pages.push(
            <SachetFrontPage key={`front-${frontDay.dayNumber}`} data={frontData} day={frontDay} />,
        );
        pages.push(
            <SachetBackPage key={`back-${backDay.dayNumber}`} data={backData} day={backDay} />,
        );
    }

    return <Document>{pages}</Document>;
}
