#!/bin/bash
cd /home/ubuntu/uveraa
git pull origin main && \
npm i && \
npx prisma migrate deploy && \
npm run build && \
pm2 reload 0

