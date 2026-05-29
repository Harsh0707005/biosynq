import { formatUvPatientIdForFilename } from '@/lib/patient/allocateUvPatientId';
import type { StickerSide } from '@/lib/ops/stickerAssets';

export function buildOrderStickerS3Key(
    orderId: string,
    uvPatientId: string,
    side: StickerSide,
): string {
    const safePatient = formatUvPatientIdForFilename(uvPatientId);
    const suffix = side === 'front' ? 'FRONTS' : 'BACKS';
    return `order-stickers/${orderId}/SACHET_${suffix}_${safePatient}.pdf`;
}

export function stickerDownloadFilename(uvPatientId: string, side: StickerSide): string {
    const safePatient = formatUvPatientIdForFilename(uvPatientId);
    const suffix = side === 'front' ? 'FRONTS' : 'BACKS';
    return `SACHET_${suffix}_${safePatient}.pdf`;
}
