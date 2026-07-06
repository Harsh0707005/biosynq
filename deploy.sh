#!/bin/bash
set -euo pipefail
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR"

# Safe for arbitrary error text (quotes, backslashes, newlines) since node handles it, unlike hand-rolled JSON.
json_escape() {
  node -e 'process.stdout.write(JSON.stringify(process.argv[1] ?? ""))' "$1"
}

# Last part of this deploy's own log, used as the error body when a step fails.
recent_log_tail() {
  if [ -n "${DEPLOY_LOG_PATH:-}" ] && [ -f "${DEPLOY_LOG_PATH:-}" ]; then
    tail -n 40 "$DEPLOY_LOG_PATH"
  else
    echo "(no deploy log available)"
  fi
}

send_deploy_email() {
  local status="$1" # "Success" or "Failed"
  local error_detail="${2:-}"
  local deploy_ts
  deploy_ts="$(date -u +"%Y-%m-%dT%H:%M:%SZ")"

  local subject text
  if [ "$status" = "Success" ]; then
    subject="Deploy Success"
    text="Production deployment finished successfully at $deploy_ts."
  else
    subject="Deploy Failed"
    text="Production deployment failed at $deploy_ts.

Error:
$error_detail"
  fi

  local email_payload
  email_payload="{\"to\":\"harshmaster07705@gmail.com\",\"subject\":$(json_escape "$subject"),\"text\":$(json_escape "$text")}"

  # Retry logic with up to 3 attempts, 2 second delay between retries
  local attempt=1
  local max_attempts=3
  while [ $attempt -le $max_attempts ]; do
    local curl_output
    if curl_output=$(curl -s -X POST http://localhost:3000/api/internal/email \
      -H "Content-Type: application/json" \
      -d "$email_payload" \
      -w "\n%{http_code}" 2>/dev/null); then

      local http_code
      http_code=$(echo "$curl_output" | tail -1)
      local response
      response=$(echo "$curl_output" | sed '$d')

      if [ "$http_code" = "200" ]; then
        echo "deploy.sh: ${status} email sent successfully"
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

  echo "deploy.sh: failed to send ${status} email after $max_attempts attempts" >&2
  return 0
}

fail_and_notify() {
  local error_detail="$1"
  send_deploy_email "Failed" "$error_detail"
  exit 1
}

# When this script is spawned from Next (e.g. GitHub webhook), NODE_ENV=production is inherited and
# `npm i` skips devDependencies — but the build needs @tailwindcss/postcss, tailwindcss, typescript, etc.
PRE_PULL_SHA="$(git rev-parse HEAD)"

if ! git pull origin main; then
  fail_and_notify "git pull origin main failed.

$(recent_log_tail)"
fi

if ! npm i --include=dev; then
  fail_and_notify "npm install failed.

$(recent_log_tail)"
fi

if ! npx prisma migrate deploy; then
  fail_and_notify "prisma migrate deploy failed.

$(recent_log_tail)"
fi

if ! NODE_ENV=production npm run build; then
  echo "deploy.sh: build failed — resetting to pre-pull commit ${PRE_PULL_SHA}" >&2
  git reset --hard "${PRE_PULL_SHA}"
  fail_and_notify "npm run build failed (reset to pre-pull commit ${PRE_PULL_SHA}).

$(recent_log_tail)"
fi

if ! pm2 reload ecosystem.config.js; then
  fail_and_notify "pm2 reload ecosystem.config.js failed.

$(recent_log_tail)"
fi

send_deploy_email "Success"
