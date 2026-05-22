import { getPresignedDownloadUrl, isStoredS3Key } from '@/lib/storage/s3';

function isLegacyPlaceholderUrl(fileUrl: string): boolean {
    return fileUrl.includes('mock-storage.com');
}

export async function resolveStoredFileUrl(
    fileUrl: string | null | undefined,
): Promise<string | null> {
    if (!fileUrl) return null;
    if (isLegacyPlaceholderUrl(fileUrl)) return null;
    if (!isStoredS3Key(fileUrl)) return fileUrl;
    try {
        return await getPresignedDownloadUrl(fileUrl);
    } catch (err) {
        console.error('[resolveStoredFileUrl] presign failed:', err);
        return null;
    }
}

export async function resolveStoredFileUrls<T extends { fileUrl: string | null }>(
    rows: T[],
): Promise<Array<T & { fileUrl: string | null }>> {
    return Promise.all(
        rows.map(async (row) => ({
            ...row,
            fileUrl: await resolveStoredFileUrl(row.fileUrl),
        })),
    );
}
