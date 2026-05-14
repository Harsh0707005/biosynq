import { NextResponse } from 'next/server';
import ExcelJS from 'exceljs';

/**
 * Public sample for bulk waitlist import (no secrets). Headers must match
 * lib/waitlist/parseWaitlistImportUpload.ts exactly.
 */
export async function GET() {
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('Waitlist');
    sheet.columns = [
        { header: 'Name', key: 'name', width: 22 },
        { header: 'Gender', key: 'gender', width: 10 },
        { header: 'Age', key: 'age', width: 6 },
        { header: 'Phone', key: 'phone', width: 14 },
        { header: 'Email', key: 'email', width: 28 },
        { header: 'Resonance', key: 'resonance', width: 36 },
    ];
    sheet.addRow({
        name: 'Example User',
        gender: 'female',
        age: 32,
        phone: '9876543210',
        email: 'example@yourdomain.com',
        resonance: '6',
    });
    sheet.addRow({
        name: 'Second User',
        gender: 'male',
        age: 41,
        phone: '9123456789',
        email: '',
        resonance: '2;5',
    });

    const buffer = await workbook.xlsx.writeBuffer();

    return new NextResponse(Buffer.from(buffer), {
        status: 200,
        headers: {
            'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            'Content-Disposition': 'attachment; filename="waitlist-import-sample.xlsx"',
        },
    });
}
