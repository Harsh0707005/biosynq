export interface DeliveryStickerData {
    customerName: string;
    phoneNumber: string;
    /** Full street address line — from a Thyrocare home-collection booking, when available. */
    addressLine: string | null;
    city: string | null;
    state: string | null;
    pincode: string | null;
    uvOrderId: string;
    planMonthLabel: string;
    orderDateLabel: string;
    paymentLabel: string;
}

function formatOrderDateLabel(d: Date): string {
    return d.toLocaleDateString('en-GB', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
    });
}

export function buildDeliveryStickerData(input: {
    customerName: string;
    phoneNumber: string;
    addressLine: string | null;
    city: string | null;
    state: string | null;
    pincode: string | null;
    uvOrderId: string;
    planMonth: string;
    orderDate: Date;
}): DeliveryStickerData {
    return {
        customerName: input.customerName,
        phoneNumber: input.phoneNumber,
        addressLine: input.addressLine,
        city: input.city,
        state: input.state,
        pincode: input.pincode,
        uvOrderId: input.uvOrderId,
        planMonthLabel: input.planMonth,
        orderDateLabel: formatOrderDateLabel(input.orderDate),
        paymentLabel: 'PREPAID',
    };
}
