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
  if ! python3 - <<'PY'; then
import json, os, sys, urllib.error, urllib.request

key = os.environ.get("RESEND_API_KEY", "")
ts = os.environ.get("DEPLOY_NOTIFY_TS", "")
if not key:
    sys.exit(0)

payload = {
    "from": "info@uveraa.com",
    "to": ["harshmaster07705@gmail.com"],
    "subject": "Uveraa deployment completed",
    "text": f"Production deployment finished successfully at {ts}.",
}
req = urllib.request.Request(
    "https://api.resend.com/emails",
    data=json.dumps(payload).encode(),
    headers={
        "Authorization": f"Bearer {key}",
        "Content-Type": "application/json",
    },
    method="POST",
)
try:
    with urllib.request.urlopen(req, timeout=30) as r:
        body = r.read().decode()
        if r.status not in (200, 201):
            print(f"deploy.sh: Resend HTTP {r.status}: {body}", file=sys.stderr)
            sys.exit(1)
except urllib.error.HTTPError as e:
    print(f"deploy.sh: Resend HTTP {e.code}: {e.read().decode()}", file=sys.stderr)
    sys.exit(1)
except Exception as e:
    print(f"deploy.sh: Resend request failed: {e}", file=sys.stderr)
    sys.exit(1)
PY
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
