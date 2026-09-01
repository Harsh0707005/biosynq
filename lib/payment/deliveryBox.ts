/** Fixed discount when the user opts out of a new delivery box (already has one). */
export const DELIVERY_BOX_PRICE_INR = 200;

/** Default checkout state — user wants a box unless they explicitly uncheck. */
export function parseIncludeDeliveryBox(value: unknown): boolean {
    return value !== false;
}

export function getDeliveryBoxDiscountAmount(includeDeliveryBox: boolean): number {
    return includeDeliveryBox ? 0 : DELIVERY_BOX_PRICE_INR;
}

export function applyDeliveryBoxDiscount(amount: number, includeDeliveryBox: boolean): number {
    const discount = getDeliveryBoxDiscountAmount(includeDeliveryBox);
    return Math.max(0, Math.round(amount - discount));
}
