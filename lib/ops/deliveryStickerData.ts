export interface DeliveryStickerData {
    customerName: string;
    phoneNumber: string;
    city: string | null;
    kitId: string;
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
    city: string | null;
    kitId: string;
    uvOrderId: string;
    planMonth: string;
    orderDate: Date;
}): DeliveryStickerData {
    return {
        customerName: input.customerName,
        phoneNumber: input.phoneNumber,
        city: input.city,
        kitId: input.kitId,
        uvOrderId: input.uvOrderId,
        planMonthLabel: input.planMonth,
        orderDateLabel: formatOrderDateLabel(input.orderDate),
        paymentLabel: 'PREPAID',
    };
}
