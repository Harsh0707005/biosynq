import { NextRequest, NextResponse } from 'next/server';
import { getAdminSession } from '@/lib/auth/adminSession';
import { parsePhoneColumnFromUpload } from '@/lib/whatsapp/parsePhoneColumnFromUpload';

export async function POST(req: NextRequest) {
    const isAuthed = await getAdminSession();
    if (!isAuthed) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const form = await req.formData();
    const file = form.get('file');
    if (!file || !(file instanceof Blob)) {
        return NextResponse.json({ error: 'Missing file' }, { status: 400 });
    }

    const buf = Buffer.from(await file.arrayBuffer());
    if (buf.length > 5 * 1024 * 1024) {
        return NextResponse.json({ error: 'File too large (max 5MB)' }, { status: 400 });
    }

    const name = 'name' in file && typeof (file as File).name === 'string' ? (file as File).name : 'upload';
    const mimeType = typeof (file as File).type === 'string' ? (file as File).type : undefined;
    const result = await parsePhoneColumnFromUpload(buf, name, { mimeType });

    if (result.error) {
        return NextResponse.json({ error: result.error }, { status: 400 });
    }

    return NextResponse.json({
        phones: result.phones,
        rows: result.rows,
        extraColumns: result.extraColumns,
        count: result.phones.length,
        invalidRows: result.invalidRows,
    });
}
