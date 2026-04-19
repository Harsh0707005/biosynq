-- AlterTable: add ops fields to Order
ALTER TABLE "Order"
  ADD COLUMN IF NOT EXISTS "uvOrderId"       TEXT,
  ADD COLUMN IF NOT EXISTS "opsNotes"        TEXT,
  ADD COLUMN IF NOT EXISTS "qcChecks"        JSONB,
  ADD COLUMN IF NOT EXISTS "day1ConfirmedAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "day1ConfirmedBy" TEXT;

-- CreateIndex: unique index on uvOrderId (nullable — only enforced when non-null)
CREATE UNIQUE INDEX IF NOT EXISTS "Order_uvOrderId_key" ON "Order"("uvOrderId");

-- CreateIndex: fast lookup by status (used by ops dashboard filters)
CREATE INDEX IF NOT EXISTS "Order_status_idx" ON "Order"("status");

-- CreateIndex: fast lookup by uvOrderId
CREATE INDEX IF NOT EXISTS "Order_uvOrderId_idx" ON "Order"("uvOrderId");
