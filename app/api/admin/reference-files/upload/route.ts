import { NextRequest, NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { createHash } from 'crypto';
import fs from 'fs';
import path from 'path';
import { prisma } from '@/lib/prisma/db';
import {
    invalidateIngredientMasterCache,
    resolveIngredientMasterXlsxPath,
} from '@/lib/ops/ingredientMasterLoader';
import { parseIngredientMasterWorkbook } from '@/lib/ops/parseIngredientMasterExcel';
import {
    buildReferenceFileKey,
    isS3Configured,
    newRulebookVersionId,
    uploadToS3,
} from '@/lib/storage/s3';
import type { ReferenceFileType } from '@prisma/client';

const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'uveraa-admin-2024';
const COOKIE_NAME = 'admin_session';

const REFERENCE_FILE_TYPE_VALUES = ['INGREDIENT_MASTER_LIST'] as const;
type ReferenceFileTypeValue = (typeof REFERENCE_FILE_TYPE_VALUES)[number];

function isAdminAuthed(token: string | undefined): boolean {
    if (!token) return false;
    const expected = createHash('sha256')
        .update(ADMIN_PASSWORD + (process.env.NEXTAUTH_SECRET || 'uveraa-secret'))
        .digest('hex');
    return token === expected;
}

function localPathForType(fileType: ReferenceFileTypeValue): string {
    if (fileType === 'INGREDIENT_MASTER_LIST') {
        return resolveIngredientMasterXlsxPath();
    }
    throw new Error(`Unsupported reference file type: ${fileType}`);
}

export async function POST(req: NextRequest) {
    const cookieStore = await cookies();
    const token = cookieStore.get(COOKIE_NAME)?.value;
    if (!isAdminAuthed(token)) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const form = await req.formData();
    const fileType = form.get('fileType');
    const fileEntry = form.get('file');

    if (!fileType || typeof fileType !== 'string') {
        return NextResponse.json({ error: 'Missing fileType' }, { status: 400 });
    }

    if (!REFERENCE_FILE_TYPE_VALUES.includes(fileType as ReferenceFileTypeValue)) {
        return NextResponse.json({ error: 'Invalid fileType' }, { status: 400 });
    }

    if (!fileEntry || typeof fileEntry === 'string') {
        return NextResponse.json({ error: 'Missing file upload' }, { status: 400 });
    }

    const file = fileEntry as unknown as Blob & { name?: string };
    const filename = (file && 'name' in file ? file.name : undefined) || 'upload';

    if (!filename.toLowerCase().endsWith('.xlsx')) {
        return NextResponse.json({ error: 'Ingredient master list must be an .xlsx workbook' }, { status: 400 });
    }

    const fileBytes = Buffer.from(await file.arrayBuffer());
    const contentType =
        file.type || 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

    let parsedCount = 0;
    try {
        const parsed = await parseIngredientMasterWorkbook(fileBytes);
        parsedCount = Object.keys(parsed).length;
        if (parsedCount === 0) {
            return NextResponse.json(
                { error: 'No ingredient rows parsed. Check worksheet headers (Internal SKU Code, etc.).' },
                { status: 400 },
            );
        }
    } catch (err) {
        const message = err instanceof Error ? err.message : 'Failed to parse workbook';
        return NextResponse.json({ error: message }, { status: 400 });
    }

    const localPath = localPathForType(fileType as ReferenceFileTypeValue);
    fs.mkdirSync(path.dirname(localPath), { recursive: true });
    fs.writeFileSync(localPath, fileBytes);

    const versionId = newRulebookVersionId();
    const s3Key = buildReferenceFileKey(fileType, versionId, filename);

    let persistedS3Key: string | null = null;
    if (isS3Configured()) {
        try {
            const s3Result = await uploadToS3({
                key: s3Key,
                body: fileBytes,
                contentType,
            });
            persistedS3Key = s3Result.key;
        } catch (err) {
            console.error('[reference-files/upload] S3 backup failed:', err);
        }
    }

    await prisma.referenceFile.create({
        data: {
            fileType: fileType as ReferenceFileType,
            name: filename,
            bytes: fileBytes.length,
            s3Key: persistedS3Key,
        },
    });

    invalidateIngredientMasterCache();

    return NextResponse.json({
        success: true,
        fileType,
        localPath,
        rowCount: parsedCount,
        s3Key: persistedS3Key,
        s3Skipped: !isS3Configured(),
    });
}
