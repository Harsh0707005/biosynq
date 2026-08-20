import { NextRequest, NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { createHash } from 'crypto';
import { prisma } from '@/lib/prisma/db';
import { enrichRowsWithS3Availability } from '@/lib/storage/enrichS3Availability';
import { getIngredientMasterSourcePath } from '@/lib/ops/ingredientMasterLoader';
import fs from 'fs';

const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'uveraa-admin-2024';
const COOKIE_NAME = 'admin_session';

function isAdminAuthed(token: string | undefined): boolean {
    if (!token) return false;
    const expected = createHash('sha256')
        .update(ADMIN_PASSWORD + (process.env.NEXTAUTH_SECRET || 'uveraa-secret'))
        .digest('hex');
    return token === expected;
}

export async function GET(_req: NextRequest) {
    const cookieStore = await cookies();
    const token = cookieStore.get(COOKIE_NAME)?.value;
    if (!isAdminAuthed(token)) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const dbFiles = await prisma.referenceFile.findMany({
        select: {
            id: true,
            name: true,
            fileType: true,
            bytes: true,
            s3Key: true,
            createdAt: true,
        },
        orderBy: [{ createdAt: 'desc' }],
    });

    const files = await enrichRowsWithS3Availability(dbFiles);

    const localPaths: Record<string, string | null> = {
        INGREDIENT_MASTER_LIST: (() => {
            const p = getIngredientMasterSourcePath();
            return fs.existsSync(p) ? p : null;
        })(),
    };

    return NextResponse.json({
        files,
        total: files.length,
        localPaths,
    });
}
