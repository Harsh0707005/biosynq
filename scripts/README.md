# Scripts

This folder contains developer scripts used for local testing.

## seed-test-report.ts

- Purpose: create/find a seed user and insert a `HealthReport` for quick local testing.
- Safety: the script refuses to run when `NODE_ENV=production`.
- Usage:

```bash
npx tsx scripts/seed-test-report.ts
```

Optional environment variables:
- `SEED_PHONE` — phone number to find/create user (default `+919999999999`)
- `SEED_NAME` — name for created user (default `Seed User`)

Add the npm convenience script:

```bash
npm run seed:report
```

Only run these scripts in local/dev environments.
