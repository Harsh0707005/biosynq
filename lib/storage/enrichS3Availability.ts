import { isS3Configured, isStoredS3Key, s3ObjectExists } from '@/lib/storage/s3';

export async function resolveS3DownloadAvailable(
    s3Key: string | null | undefined,
): Promise<boolean> {
    if (!isS3Configured() || !s3Key || !isStoredS3Key(s3Key)) {
        return false;
    }
    try {
        return await s3ObjectExists(s3Key);
    } catch (err) {
        console.error('[resolveS3DownloadAvailable]', s3Key, err);
        return false;
    }
}

export async function enrichRowsWithS3Availability<T extends { s3Key: string | null }>(
    rows: T[],
): Promise<Array<T & { s3DownloadAvailable: boolean }>> {
    return Promise.all(
        rows.map(async (row) => ({
            ...row,
            s3DownloadAvailable: await resolveS3DownloadAvailable(row.s3Key),
        })),
    );
}
