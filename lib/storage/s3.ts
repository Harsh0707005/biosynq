import { randomUUID } from 'crypto';
import {
    DeleteObjectCommand,
    GetObjectCommand,
    HeadObjectCommand,
    ListObjectsV2Command,
    PutObjectCommand,
    S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { isDevSafeMode, logDevSafeModeBlock } from '@/lib/env/devSafeMode';

const DEFAULT_PRESIGN_TTL_SECONDS = 3600;

let s3Client: S3Client | null = null;

function requireEnv(name: string): string {
    const value = process.env[name]?.trim();
    if (!value) {
        throw new Error(`${name} is not configured`);
    }
    return value;
}

export function isS3Configured(): boolean {
    return Boolean(
        process.env.AWS_S3_BUCKET?.trim()
        && process.env.AWS_REGION?.trim()
        && process.env.AWS_ACCESS_KEY_ID?.trim()
        && process.env.AWS_SECRET_ACCESS_KEY?.trim(),
    );
}

export function getS3Bucket(): string {
    return requireEnv('AWS_S3_BUCKET');
}

export function getS3Client(): S3Client {
    if (!s3Client) {
        const region = requireEnv('AWS_REGION');
        const endpoint = process.env.AWS_S3_ENDPOINT?.trim();
        s3Client = new S3Client({
            region,
            ...(endpoint ? { endpoint, forcePathStyle: true } : {}),
            credentials: {
                accessKeyId: requireEnv('AWS_ACCESS_KEY_ID'),
                secretAccessKey: requireEnv('AWS_SECRET_ACCESS_KEY'),
            },
        });
    }
    return s3Client;
}

export function sanitizeFilename(filename: string): string {
    const base = filename.split(/[/\\]/).pop() || 'upload';
    const cleaned = base.replace(/[^\w.\-()+ ]/g, '_').replace(/\s+/g, '_');
    return cleaned.slice(0, 180) || 'upload';
}

export function buildBloodReportKey(userId: string, reportId: string, filename: string): string {
    return `blood-reports/${userId}/${reportId}/${sanitizeFilename(filename)}`;
}

/** One UUID per admin upload — OpenAI + Anthropic rows from that upload share this key. */
export function newRulebookVersionId(): string {
    return randomUUID();
}

export function buildRulebookKey(fileType: string, versionId: string, filename: string): string {
    return `rulebooks/${fileType}/versions/${versionId}/${sanitizeFilename(filename)}`;
}

export function buildReferenceFileKey(fileType: string, versionId: string, filename: string): string {
    return `reference-files/${fileType}/versions/${versionId}/${sanitizeFilename(filename)}`;
}

export function isStoredS3Key(fileUrl: string | null | undefined): boolean {
    if (!fileUrl) return false;
    if (fileUrl.startsWith('http://') || fileUrl.startsWith('https://')) return false;
    return fileUrl.startsWith('blood-reports/') || fileUrl.startsWith('rulebooks/') || fileUrl.startsWith('reference-files/');
}

export async function uploadToS3(params: {
    key: string;
    body: Buffer | Uint8Array;
    contentType: string;
}): Promise<{ key: string; bucket: string }> {
    const bucket = getS3Bucket();
    await getS3Client().send(
        new PutObjectCommand({
            Bucket: bucket,
            Key: params.key,
            Body: params.body,
            ContentType: params.contentType,
        }),
    );
    return { key: params.key, bucket };
}

export async function getPresignedDownloadUrl(key: string, expiresInSeconds?: number): Promise<string> {
    const ttl = expiresInSeconds
        ?? parseInt(process.env.AWS_S3_PRESIGN_TTL_SECONDS || String(DEFAULT_PRESIGN_TTL_SECONDS), 10);
    return getSignedUrl(
        getS3Client(),
        new GetObjectCommand({
            Bucket: getS3Bucket(),
            Key: key,
        }),
        { expiresIn: Number.isFinite(ttl) && ttl > 0 ? ttl : DEFAULT_PRESIGN_TTL_SECONDS },
    );
}

export async function deleteFromS3(key: string): Promise<void> {
    // Dev shares the production bucket, and its rows point at production's objects.
    if (isDevSafeMode()) {
        logDevSafeModeBlock('s3_delete', { key });
        return;
    }
    await getS3Client().send(
        new DeleteObjectCommand({
            Bucket: getS3Bucket(),
            Key: key,
        }),
    );
}

export async function downloadFromS3(key: string): Promise<Buffer> {
    const response = await getS3Client().send(
        new GetObjectCommand({
            Bucket: getS3Bucket(),
            Key: key,
        }),
    );
    const body = await response.Body?.transformToByteArray();
    if (!body?.length) {
        throw new Error(`Empty S3 object: ${key}`);
    }
    return Buffer.from(body);
}

export const MEDIA_PREFIX = 'media/';

export function buildMediaKey(filename: string): string {
    return `${MEDIA_PREFIX}${randomUUID()}-${sanitizeFilename(filename)}`;
}

export interface MediaObject {
    key: string;
    size: number;
    lastModified: string;
}

export async function listMediaObjects(): Promise<MediaObject[]> {
    const bucket = getS3Bucket();
    const results: MediaObject[] = [];
    let continuationToken: string | undefined;

    do {
        const res = await getS3Client().send(
            new ListObjectsV2Command({
                Bucket: bucket,
                Prefix: MEDIA_PREFIX,
                ContinuationToken: continuationToken,
            }),
        );
        for (const obj of res.Contents ?? []) {
            if (!obj.Key || obj.Key === MEDIA_PREFIX) continue;
            results.push({
                key: obj.Key,
                size: obj.Size ?? 0,
                lastModified: obj.LastModified?.toISOString() ?? '',
            });
        }
        continuationToken = res.IsTruncated ? (res.NextContinuationToken ?? undefined) : undefined;
    } while (continuationToken);

    return results.sort((a, b) => b.lastModified.localeCompare(a.lastModified));
}

/**
 * Returns the permanent public URL for an S3 object.
 * Works for buckets/prefixes with public access enabled.
 * Uses custom endpoint if AWS_S3_ENDPOINT is set, otherwise standard AWS virtual-hosted URL.
 */
export function getMediaPublicUrl(key: string): string {
    const bucket = getS3Bucket();
    const endpoint = process.env.AWS_S3_ENDPOINT?.trim();
    const region = process.env.AWS_REGION?.trim() || 'us-east-1';
    if (endpoint) {
        const base = endpoint.replace(/\/$/, '');
        return `${base}/${bucket}/${key}`;
    }
    return `https://${bucket}.s3.${region}.amazonaws.com/${key}`;
}

export async function getPresignedViewUrl(key: string, expiresInSeconds = 3600): Promise<string> {
    return getSignedUrl(
        getS3Client(),
        new GetObjectCommand({ Bucket: getS3Bucket(), Key: key }),
        { expiresIn: expiresInSeconds },
    );
}

export async function s3ObjectExists(key: string): Promise<boolean> {
    try {
        await getS3Client().send(
            new HeadObjectCommand({
                Bucket: getS3Bucket(),
                Key: key,
            }),
        );
        return true;
    } catch (err: unknown) {
        const status = (err as { $metadata?: { httpStatusCode?: number }; name?: string })?.$metadata?.httpStatusCode;
        const name = (err as { name?: string })?.name;
        if (status === 404 || name === 'NotFound' || name === 'NoSuchKey') {
            return false;
        }
        throw err;
    }
}
