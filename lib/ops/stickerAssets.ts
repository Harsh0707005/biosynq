export type StickerSide = 'front' | 'back' | 'combined';

export type StickerAssetStatus = 'idle' | 'pending' | 'processing' | 'ready' | 'failed';

export interface StickerAssetState {
    status: StickerAssetStatus;
    s3Key?: string | null;
    error?: string | null;
    generatedAt?: string | null;
    kitDays?: number | null;
}

export type OrderStickerAssets = Partial<Record<StickerSide, StickerAssetState>>;

export function parseOrderStickerAssets(raw: unknown): OrderStickerAssets {
    if (!raw || typeof raw !== 'object') return {};
    return raw as OrderStickerAssets;
}

export function getStickerAsset(
    assets: OrderStickerAssets,
    side: StickerSide,
): StickerAssetState {
    return assets[side] ?? { status: 'idle' };
}

export function setStickerAsset(
    assets: OrderStickerAssets,
    side: StickerSide,
    patch: Partial<StickerAssetState>,
): OrderStickerAssets {
    const prev = getStickerAsset(assets, side);
    return {
        ...assets,
        [side]: { ...prev, ...patch },
    };
}
