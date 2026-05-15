#!/usr/bin/env bash
# Quick Anthropic API checks for IPD / file setup.
# Usage: source .env && ./scripts/test-anthropic.sh
# Or:    export ANTHROPIC_API_KEY=sk-ant-... && ./scripts/test-anthropic.sh

set -euo pipefail

: "${ANTHROPIC_API_KEY:?Set ANTHROPIC_API_KEY (e.g. source .env)}"

API="https://api.anthropic.com"
VER="2023-06-01"
BETA="files-api-2025-04-14"
MODEL="claude-haiku-4-5-20251001"

hdr=(-H "x-api-key: $ANTHROPIC_API_KEY" -H "anthropic-version: $VER")

echo "=== 1. Messages API (no files) ==="
curl -sS "$API/v1/messages" \
  "${hdr[@]}" \
  -H "content-type: application/json" \
  -d "{\"model\":\"$MODEL\",\"max_tokens\":32,\"messages\":[{\"role\":\"user\",\"content\":\"Reply with json: {\\\"ok\\\":true}\"}]}" \
  | head -c 400
echo -e "\n"

echo "=== 2. List files (Files API beta) ==="
curl -sS "$API/v1/files?limit=20" \
  "${hdr[@]}" \
  -H "anthropic-beta: $BETA" \
  | python3 -m json.tool 2>/dev/null || cat
echo

echo "=== 3. Verify a file ID (set FILE_ID or uses first from list) ==="
if [[ -z "${FILE_ID:-}" ]]; then
  FILE_ID=$(curl -sS "$API/v1/files?limit=1" "${hdr[@]}" -H "anthropic-beta: $BETA" \
    | python3 -c "import sys,json; d=json.load(sys.stdin); print(d['data'][0]['id'] if d.get('data') else '')" 2>/dev/null || true)
fi
if [[ -z "$FILE_ID" ]]; then
  echo "No files on account — upload rulebooks in Admin first."
  exit 1
fi
echo "FILE_ID=$FILE_ID"
curl -sS "$API/v1/files/$FILE_ID" \
  "${hdr[@]}" \
  -H "anthropic-beta: $BETA" \
  | python3 -m json.tool 2>/dev/null || cat
echo

echo "=== 4. Messages with one document file ==="
curl -sS "$API/v1/messages" \
  "${hdr[@]}" \
  -H "anthropic-beta: $BETA" \
  -H "content-type: application/json" \
  -d "{
    \"model\": \"$MODEL\",
    \"max_tokens\": 256,
    \"messages\": [{
      \"role\": \"user\",
      \"content\": [
        {\"type\": \"document\", \"source\": {\"type\": \"file\", \"file_id\": \"$FILE_ID\"}},
        {\"type\": \"text\", \"text\": \"Summarize this document in one sentence. Reply as json: {\\\"summary\\\":\\\"...\\\"}\"}
      ]
    }]
  }" | head -c 800
echo -e "\n"

echo "Done."
