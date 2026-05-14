import { NextRequest, NextResponse } from 'next/server';
import { Prisma } from '@prisma/client';
import { getAdminSession } from '@/lib/auth/adminSession';
import { prisma } from '@/lib/prisma/db';
import { parseWaitlistImportFromUpload } from '@/lib/waitlist/parseWaitlistImportUpload';

const WAITLIST_LIMIT = 200;

type RowResult = {
    sheetRow: number;
    name: string;
    phoneNumber: string;
    status: 'created' | 'skipped_duplicate_file' | 'skipped_duplicate_db' | 'skipped_waitlist_full' | 'error';
    error?: string;
};

export async function POST(req: NextRequest) {
    if (!(await getAdminSession())) {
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

    const parsed = await parseWaitlistImportFromUpload(buf, name, { mimeType });
    if (parsed.error) {
        return NextResponse.json({ error: parsed.error }, { status: 400 });
    }

    const okParsed = parsed.rows.flatMap((r) => (r.kind === 'ok' ? [r.data] : []));
    const seenPhone = new Set<string>();
    const seenEmail = new Set<string>();
    const queue: typeof okParsed = [];

    for (const row of okParsed) {
        if (seenPhone.has(row.phoneNumber)) {
            continue;
        }
        seenPhone.add(row.phoneNumber);
        if (row.email) {
            if (seenEmail.has(row.email)) {
                continue;
            }
            seenEmail.add(row.email);
        }
        queue.push(row);
    }

    let currentCount = await prisma.waitlistUser.count();
    const results: RowResult[] = [];
    let created = 0;

    for (const row of queue) {
        if (currentCount >= WAITLIST_LIMIT) {
            results.push({
                sheetRow: row.sheetRow,
                name: row.name,
                phoneNumber: row.phoneNumber,
                status: 'skipped_waitlist_full',
            });
            continue;
        }

        const existingPhone = await prisma.waitlistUser.findUnique({
            where: { phoneNumber: row.phoneNumber },
            select: { id: true },
        });
        if (existingPhone) {
            results.push({
                sheetRow: row.sheetRow,
                name: row.name,
                phoneNumber: row.phoneNumber,
                status: 'skipped_duplicate_db',
            });
            continue;
        }

        if (row.email) {
            const existingEmail = await prisma.waitlistUser.findUnique({
                where: { email: row.email },
                select: { id: true },
            });
            if (existingEmail) {
                results.push({
                    sheetRow: row.sheetRow,
                    name: row.name,
                    phoneNumber: row.phoneNumber,
                    status: 'skipped_duplicate_db',
                });
                continue;
            }
        }

        try {
            await prisma.waitlistUser.create({
                data: {
                    name: row.name,
                    gender: row.gender,
                    age: row.age,
                    phoneNumber: row.phoneNumber,
                    email: row.email,
                    resonance: row.resonance as unknown as Prisma.InputJsonValue,
                },
            });
            currentCount += 1;
            created += 1;
            results.push({
                sheetRow: row.sheetRow,
                name: row.name,
                phoneNumber: row.phoneNumber,
                status: 'created',
            });
        } catch (e: unknown) {
            if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
                results.push({
                    sheetRow: row.sheetRow,
                    name: row.name,
                    phoneNumber: row.phoneNumber,
                    status: 'skipped_duplicate_db',
                });
                continue;
            }
            const msg = e instanceof Error ? e.message : 'Unknown error';
            results.push({
                sheetRow: row.sheetRow,
                name: row.name,
                phoneNumber: row.phoneNumber,
                status: 'error',
                error: msg,
            });
        }
    }

    const parseSkipped = parsed.rows.filter((r) => r.kind === 'skip').length;
    const parseErrors = parsed.rows.filter((r) => r.kind === 'error').length;
    const dupInFile = okParsed.length - queue.length;

    return NextResponse.json({
        results,
        summary: {
            created,
            skippedWaitlistFull: results.filter((r) => r.status === 'skipped_waitlist_full').length,
            skippedDuplicateDb: results.filter((r) => r.status === 'skipped_duplicate_db').length,
            skippedDuplicateFile: dupInFile,
            parseSkipped,
            parseErrors,
            importErrors: results.filter((r) => r.status === 'error').length,
            waitlistTotalAfter: currentCount,
        },
    });
}
