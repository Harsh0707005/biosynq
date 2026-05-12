#!/bin/bash
set -euo pipefail
cd /home/ubuntu/uveraa
# When this script is spawned from Next (e.g. GitHub webhook), NODE_ENV=production is inherited and
# `npm i` skips devDependencies — but the build needs @tailwindcss/postcss, tailwindcss, typescript, etc.
git pull origin main && \
npm i --include=dev && \
npx prisma migrate deploy && \
NODE_ENV=production npm run build && \
pm2 reload 0

