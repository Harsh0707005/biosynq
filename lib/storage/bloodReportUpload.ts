import { randomUUID } from 'crypto';
import {
    buildBloodReportKey,
    isS3Configured,
    sanitizeFilename,
    uploadToS3,
} from '@/lib/storage/s3';

const MAX_BYTES = 20 * 1024 * 1024;

const ALLOWED_CONTENT_TYPES = new Set([
    'application/pdf',
    'image/jpeg',
    'image/jpg',
    'image/png',
    'image/webp',
]);

const EXTENSION_BY_TYPE: Record<string, string> = {
    'application/pdf': '.pdf',
    'image/jpeg': '.jpg',
    'image/jpg': '.jpg',
    'image/png': '.png',
    'image/webp': '.webp',
};

export type BloodReportUploadInput = {
    userId: string;
    reportId?: string;
    filename: string;
    contentType: string;
    bytes: Buffer;
};

export function validateBloodReportFile(params: {
    contentType: string;
    size: number;
}): string | null {
    if (!ALLOWED_CONTENT_TYPES.has(params.contentType)) {
        return 'Only PDF and image files (JPEG, PNG, WebP) are allowed.';
    }
    if (params.size <= 0) {
        return 'Uploaded file is empty.';
    }
    if (params.size > MAX_BYTES) {
        return 'File is too large. Maximum size is 20 MB.';
    }
    return null;
}

function ensureExtension(filename: string, contentType: string): string {
    const sanitized = sanitizeFilename(filename);
    if (/\.[a-z0-9]+$/i.test(sanitized)) return sanitized;
    const ext = EXTENSION_BY_TYPE[contentType] || '';
    return `${sanitized}${ext}`;
}

export async function uploadBloodReportToS3(input: BloodReportUploadInput): Promise<string> {
    if (!isS3Configured()) {
        throw new Error('S3 is not configured');
    }

    const reportId = input.reportId || randomUUID();
    const filename = ensureExtension(input.filename, input.contentType);
    const key = buildBloodReportKey(input.userId, reportId, filename);

    await uploadToS3({
        key,
        body: input.bytes,
        contentType: input.contentType,
    });

    return key;
}
