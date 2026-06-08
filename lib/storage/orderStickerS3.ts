import { formatUvPatientIdForFilename } from '@/lib/patient/allocateUvPatientId';
import type { StickerSide } from '@/lib/ops/stickerAssets';

export function buildOrderStickerS3Key(
    orderId: string,
    uvPatientId: string,
    side: StickerSide = 'combined',
): string {
    const safePatient = formatUvPatientIdForFilename(uvPatientId);
    if (side === 'front') return `order-stickers/${orderId}/SACHET_FRONTS_${safePatient}.pdf`;
    if (side === 'back') return `order-stickers/${orderId}/SACHET_BACKS_${safePatient}.pdf`;
    return `order-stickers/${orderId}/SACHET_SHEETS_${safePatient}.pdf`;
}

export function stickerDownloadFilename(uvPatientId: string, side: StickerSide = 'combined'): string {
    const safePatient = formatUvPatientIdForFilename(uvPatientId);
    if (side === 'front') return `SACHET_FRONTS_${safePatient}.pdf`;
    if (side === 'back') return `SACHET_BACKS_${safePatient}.pdf`;
    return `SACHET_SHEETS_${safePatient}.pdf`;
}
