# Admin unread sidebar badges

Sidebar bubble badges for **Users**, **Consultations**, **IPDs**, **Blood Tests**, and **Waitlist** now show **unopened** counts (`isOpened === false`) instead of totals / workflow queues.

## Semantics

| Entity | Unread means | Marked opened when |
|--------|--------------|--------------------|
| IPD | `IPD.isOpened === false` | Admin opens IPD detail (`GET /api/admin/ipd/:id`) |
| Waitlist | `WaitlistUser.isOpened === false` | Admin clicks the waitlist row |
| Users | `User.isOpened === false` | Admin clicks the user row |
| Consultations | `Consultation.isOpened === false` | Admin clicks the row or updates status |
| Blood tests | `BloodReport.isOpened === false` | Admin clicks the row or PATCH-updates the report |

Opened state is **global** (any admin viewing marks it for everyone). Marking is idempotent (`updateMany` where `isOpened: false`).

Existing rows are backfilled to `isOpened = true` in the migration so historical data does not inflate badges. New records default to `false`.

## Migration & verification

Do **not** run these in CI blindly if your environment lacks DB access. Locally:

```bash
# Apply migration (creates isOpened columns + backfill)
npx prisma migrate deploy
# or during development:
npx prisma migrate dev

# Regenerate client if needed
npx prisma generate
```

Smoke-check unread counts (admin session cookie required):

```bash
# After logging into /admin/login in the browser, copy the admin_session cookie,
# then:
curl -s -b 'admin_session=YOUR_COOKIE' http://localhost:3000/api/admin/badges/count | jq .

# Mark one waitlist item opened (idempotent):
curl -s -X POST -b 'admin_session=YOUR_COOKIE' \
  -H 'Content-Type: application/json' \
  -d '{"entity":"waitlist","id":"WAITLIST_ID"}' \
  http://localhost:3000/api/admin/badges/mark-opened | jq .
```

Or run the repo smoke script (reads `ADMIN_SESSION` from env):

```bash
ADMIN_SESSION='…' npx tsx scripts/smoke-admin-unread-badges.ts
```

## Manual UI check

1. Apply migration and start `npm run dev`.
2. Log into `/admin`.
3. Confirm sidebar badges for Users / Consultations / IPDs / Blood Tests / Waitlist reflect unread counts from `/api/admin/badges/count`.
4. Open an IPD via **View Report** → badge should drop after returning / within a few seconds (`admin-badges-refresh` + 30s poll).
5. Click an unread Waitlist / Users / Consultations / Blood Tests row → unread dot clears and badge decrements.

## API surface

- `GET /api/admin/badges/count` → `{ consultations, ipds, bloodTests, waitlist, users }` (unread counts; keys unchanged + `users` added)
- `POST /api/admin/badges/mark-opened` → `{ entity, id }` → `{ ok, updated }`
