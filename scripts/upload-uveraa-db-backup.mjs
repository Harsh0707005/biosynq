#!/usr/bin/env node
/**
 * Upload a local pg_dump backup to S3 and retain only the newest N copies.
 * Env: AWS_S3_BUCKET, AWS_REGION, AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY
 * Optional: BACKUP_S3_PREFIX (default db-backups/), BACKUP_S3_KEEP_COUNT (default 20)
 */
import { createReadStream } from 'fs';
import { basename } from 'path';
import {
    DeleteObjectCommand,
    ListObjectsV2Command,
    PutObjectCommand,
    S3Client,
} from '@aws-sdk/client-s3';

const PREFIX = (process.env.BACKUP_S3_PREFIX || 'db-backups/').replace(/\/?$/, '/');
const KEEP_COUNT = Math.max(
    1,
    parseInt(process.env.BACKUP_S3_KEEP_COUNT || '20', 10) || 20,
);

function requireEnv(name) {
    const value = process.env[name]?.trim();
    if (!value) throw new Error(`${name} is not configured`);
    return value;
}

function s3Client() {
    const region = requireEnv('AWS_REGION');
    const endpoint = process.env.AWS_S3_ENDPOINT?.trim();
    return new S3Client({
        region,
        ...(endpoint ? { endpoint, forcePathStyle: true } : {}),
        credentials: {
            accessKeyId: requireEnv('AWS_ACCESS_KEY_ID'),
            secretAccessKey: requireEnv('AWS_SECRET_ACCESS_KEY'),
        },
    });
}

async function listBackupObjects(client, bucket) {
    const objects = [];
    let token;
    do {
        const res = await client.send(
            new ListObjectsV2Command({
                Bucket: bucket,
                Prefix: PREFIX,
                ContinuationToken: token,
            }),
        );
        for (const item of res.Contents || []) {
            if (item.Key && item.Key.endsWith('.sql.gz')) {
                objects.push({
                    key: item.Key,
                    lastModified: item.LastModified ?? new Date(0),
                });
            }
        }
        token = res.IsTruncated ? res.NextContinuationToken : undefined;
    } while (token);
    return objects;
}

async function pruneOldBackups(client, bucket) {
    const objects = await listBackupObjects(client, bucket);
    objects.sort((a, b) => b.lastModified.getTime() - a.lastModified.getTime());
    const toDelete = objects.slice(KEEP_COUNT);
    for (const obj of toDelete) {
        await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: obj.key }));
        console.log(`[${new Date().toISOString()}] Deleted old S3 backup → s3://${bucket}/${obj.key}`);
    }
    return { total: objects.length, deleted: toDelete.length, kept: Math.min(objects.length, KEEP_COUNT) };
}

async function main() {
    const filePath = process.argv[2];
    if (!filePath) {
        console.error('Usage: node scripts/upload-uveraa-db-backup.mjs <path-to-backup.sql.gz>');
        process.exit(1);
    }

    const bucket = requireEnv('AWS_S3_BUCKET');
    const client = s3Client();
    const key = `${PREFIX}${basename(filePath)}`;

    console.log(`[${new Date().toISOString()}] Uploading → s3://${bucket}/${key}`);
    await client.send(
        new PutObjectCommand({
            Bucket: bucket,
            Key: key,
            Body: createReadStream(filePath),
            ContentType: 'application/gzip',
        }),
    );

    const stats = await pruneOldBackups(client, bucket);
    console.log(
        `[${new Date().toISOString()}] S3 retention: kept ${stats.kept}, deleted ${stats.deleted}, total before prune ${stats.total}`,
    );
}

main().catch((err) => {
    console.error(`[${new Date().toISOString()}] ERROR: ${err instanceof Error ? err.message : err}`);
    process.exit(1);
});
