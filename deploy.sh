#!/bin/bash
set -euo pipefail
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR"

send_deploy_complete_email() {
  # Call internal email API to send deploy completion notification
  local deploy_ts
  deploy_ts="$(date -u +"%Y-%m-%dT%H:%M:%SZ")"

  local email_payload
  email_payload=$(cat <<EOF
{
  "to": "harshmaster07705@gmail.com",
  "subject": "Uveraa deployment completed",
  "text": "Production deployment finished successfully at $deploy_ts."
}
EOF
)

  # Retry logic with up to 3 attempts, 2 second delay between retries
  local attempt=1
  local max_attempts=3
  while [ $attempt -le $max_attempts ]; do
    if curl -s -X POST http://localhost:3000/api/internal/email \
      -H "Content-Type: application/json" \
      -d "$email_payload" \
      -w "\n%{http_code}" \
      -o /tmp/deploy_email_response.txt 2>/dev/null; then

      local http_code
      http_code=$(tail -1 /tmp/deploy_email_response.txt)
      local response
      response=$(head -n -1 /tmp/deploy_email_response.txt)

      if [ "$http_code" = "200" ]; then
        echo "deploy.sh: completion email sent successfully"
        rm -f /tmp/deploy_email_response.txt
        return 0
      else
        echo "deploy.sh: email API returned HTTP $http_code: $response" >&2
      fi
    fi

    if [ $attempt -lt $max_attempts ]; then
      echo "deploy.sh: email send attempt $attempt failed, retrying in 2 seconds..." >&2
      sleep 2
    fi
    attempt=$((attempt + 1))
  done

  echo "deploy.sh: failed to send completion email after $max_attempts attempts (deploy still succeeded)" >&2
  rm -f /tmp/deploy_email_response.txt
  return 0
}

# When this script is spawned from Next (e.g. GitHub webhook), NODE_ENV=production is inherited and
# `npm i` skips devDependencies — but the build needs @tailwindcss/postcss, tailwindcss, typescript, etc.
PRE_PULL_SHA="$(git rev-parse HEAD)"

git pull origin main
npm i --include=dev
npx prisma migrate deploy

if ! NODE_ENV=production npm run build; then
  echo "deploy.sh: build failed — resetting to pre-pull commit ${PRE_PULL_SHA}" >&2
  git reset --hard "${PRE_PULL_SHA}"
  exit 1
fi

pm2 reload ecosystem.config.js

send_deploy_complete_email
