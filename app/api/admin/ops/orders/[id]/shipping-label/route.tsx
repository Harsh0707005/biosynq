import { NextRequest, NextResponse } from 'next/server';
import { renderToStream } from '@react-pdf/renderer';
import { getAdminSession } from '@/lib/auth/adminSession';
import { buildShippingLabelData } from '@/lib/ops/shippingLabelData';
import { ShippingLabelDocument } from '@/lib/pdf/ShippingLabelDocument';
import { code128DataUrl } from '@/lib/pdf/barcode';

/**
 * The shipping label for an order NimbusPost booked but gave us no label for.
 *
 * Built from the booking request we stored at the time, so it describes the parcel the courier
 * was actually told about rather than the order as it stands now.
 */
export async function GET(
    _req: NextRequest,
    { params }: { params: Promise<{ id: string }> },
) {
    const admin = await getAdminSession();
    if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const { id } = await params;
    const result = await buildShippingLabelData(id);
    if (!result.ok) {
        return NextResponse.json({ error: result.error }, { status: result.status });
    }
    const data = result.data;

    // A label without a scannable barcode is worse than no label — it looks usable and fails
    // at the sort centre — so a barcode failure fails the whole request.
    const [orderBarcode, awbBarcode] = await Promise.all([
        code128DataUrl(data.orderRef, { height: 9, scale: 4 }),
        code128DataUrl(data.awb, { height: 14, scale: 4 }),
    ]);

    const stream = await renderToStream(
        <ShippingLabelDocument data={data} orderBarcode={orderBarcode} awbBarcode={awbBarcode} />,
    );
    const safe = data.awb.replace(/[^A-Za-z0-9_-]/g, '_');

    return new NextResponse(stream as unknown as ReadableStream, {
        headers: {
            'Content-Type': 'application/pdf',
            'Content-Disposition': `attachment; filename="Shipping_Label_${safe}.pdf"`,
        },
    });
}
