import { NextResponse } from 'next/server';
import ExcelJS from 'exceljs';
import { getAdminSession } from '@/lib/auth/adminSession';

export async function GET() {
    const isAuthed = await getAdminSession();
    if (!isAuthed) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('Users');
    sheet.columns = [
        { header: 'Name', key: 'name', width: 28 },
        { header: 'Phone', key: 'phone', width: 16 },
    ];
    sheet.addRow({ name: 'Example User', phone: '9876543210' });

    const buffer = await workbook.xlsx.writeBuffer();

    return new NextResponse(Buffer.from(buffer), {
        status: 200,
        headers: {
            'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            'Content-Disposition': 'attachment; filename="whatsapp-users-import-template.xlsx"',
        },
    });
}
