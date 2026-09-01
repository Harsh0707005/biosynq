#!/usr/bin/env bash
#
# Full PostgreSQL logical backup of the uveraa database (all schemas, tables, data).
# Requires: postgresql-client (pg_dump), gzip, node + @aws-sdk/client-s3 (for S3 upload)
#
# Usage:
#   export DATABASE_URL="postgresql://user:pass@host:5432/uveraa"
#   ./scripts/backup-uveraa-db.sh
#
# Optional env:
#   BACKUP_ROOT          — default /home/ubuntu/data_backups
#   ENV_FILE             — path to .env to source (default: repo root .env next to this script)
#   BACKUP_S3_PREFIX     — S3 key prefix (default db-backups/)
#   BACKUP_S3_KEEP_COUNT — number of backups to retain on S3 (default 20)
#
# S3 upload runs when AWS_S3_BUCKET, AWS_REGION, AWS_ACCESS_KEY_ID, and
# AWS_SECRET_ACCESS_KEY are set (typically via .env on the server).
#
# Cron (daily midnight server local time):
#   0 0 * * * cd /path/to/uveraa && /usr/bin/env bash -lc 'set -a; source .env; set +a; ./scripts/backup-uveraa-db.sh' >> /home/ubuntu/data_backups/backup-cron.log 2>&1
#
# Or set DATABASE_URL directly in the crontab line if you prefer not to source .env.

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
BACKUP_ROOT="${BACKUP_ROOT:-/home/ubuntu/data_backups}"
ENV_FILE="${ENV_FILE:-$REPO_ROOT/.env}"

if [[ -f "$ENV_FILE" ]]; then
    set -a
    # shellcheck disable=SC1090
    source "$ENV_FILE"
    set +a
fi

if [[ -z "${DATABASE_URL:-}" ]]; then
    echo "ERROR: DATABASE_URL is not set. Export it or ensure $ENV_FILE exists and defines DATABASE_URL." >&2
    exit 1
fi

mkdir -p "$BACKUP_ROOT"

# Readable timestamp: 2026-05-15_00-00-00 (respects TZ if set in cron, e.g. TZ=Asia/Kolkata)
TS="$(date +"%Y-%m-%d_%H-%M-%S")"
OUT_FILE="$BACKUP_ROOT/uveraa_full_backup_${TS}.sql.gz"
OUT_TMP="${OUT_FILE}.tmp"

echo "[$(date -Iseconds)] Starting backup → $OUT_FILE"

rm -f "$OUT_TMP"
if ! pg_dump "$DATABASE_URL" \
    --format=plain \
    --no-owner \
    --no-acl \
    | gzip -9 >"$OUT_TMP"; then
    rm -f "$OUT_TMP"
    echo "[$(date -Iseconds)] ERROR: pg_dump failed" >&2
    exit 1
fi

mv "$OUT_TMP" "$OUT_FILE"

SIZE="$(du -h "$OUT_FILE" | cut -f1)"
echo "[$(date -Iseconds)] OK backup complete ($SIZE) → $OUT_FILE"

if [[ -n "${AWS_S3_BUCKET:-}" && -n "${AWS_REGION:-}" && -n "${AWS_ACCESS_KEY_ID:-}" && -n "${AWS_SECRET_ACCESS_KEY:-}" ]]; then
    echo "[$(date -Iseconds)] Uploading backup to S3…"
    if ! node "$SCRIPT_DIR/upload-uveraa-db-backup.mjs" "$OUT_FILE"; then
        echo "[$(date -Iseconds)] ERROR: S3 upload or retention failed" >&2
        exit 1
    fi
    echo "[$(date -Iseconds)] OK S3 backup sync complete"
else
    echo "[$(date -Iseconds)] SKIP S3 upload (AWS credentials or bucket not configured)"
fi
