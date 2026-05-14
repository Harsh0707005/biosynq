import { NextResponse } from 'next/server';
import ExcelJS from 'exceljs';
import { getAdminSession } from '@/lib/auth/adminSession';

/** Sample workbook for bulk send: column header must be exactly `Phone` (see parsePhoneColumnFromUpload). */
export async function GET() {
    const isAuthed = await getAdminSession();
    if (!isAuthed) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('Recipients');
    sheet.columns = [{ header: 'Phone', key: 'phone', width: 20 }];
    sheet.addRow({ phone: '9876543210' });

    const buffer = await workbook.xlsx.writeBuffer();

    return new NextResponse(Buffer.from(buffer), {
        status: 200,
        headers: {
            'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            'Content-Disposition': 'attachment; filename="whatsapp-send-recipients-sample.xlsx"',
        },
    });
}
