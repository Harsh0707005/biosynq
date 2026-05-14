#!/bin/bash
set -euo pipefail
cd /home/ubuntu/uveraa

send_deploy_complete_email() {
  if [ ! -f .env ]; then
    echo "deploy.sh: .env missing; skipping completion email" >&2
    return 0
  fi
  set -a
  # shellcheck disable=SC1091
  . ./.env
  set +a
  if [ -z "${RESEND_API_KEY:-}" ]; then
    echo "deploy.sh: RESEND_API_KEY not set; skipping completion email" >&2
    return 0
  fi
  export DEPLOY_NOTIFY_TS
  DEPLOY_NOTIFY_TS="$(date -u +"%Y-%m-%dT%H:%M:%SZ")"
  if ! python3 scripts/deploy-resend-notify.py; then
    echo "deploy.sh: completion email step reported an error (deploy still succeeded)" >&2
  fi
  return 0
}

# When this script is spawned from Next (e.g. GitHub webhook), NODE_ENV=production is inherited and
# `npm i` skips devDependencies — but the build needs @tailwindcss/postcss, tailwindcss, typescript, etc.
git pull origin main && \
npm i --include=dev && \
npx prisma migrate deploy && \
NODE_ENV=production npm run build && \
pm2 reload 0

send_deploy_complete_email
