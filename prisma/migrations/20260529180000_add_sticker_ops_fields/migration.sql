-- AlterTable: sequential patient ID for sachet labels (UV-2026-####)
ALTER TABLE "User"
  ADD COLUMN IF NOT EXISTS "uvPatientId" TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS "User_uvPatientId_key" ON "User"("uvPatientId");

CREATE INDEX IF NOT EXISTS "User_uvPatientId_idx" ON "User"("uvPatientId");

-- AlterTable: paid stack at checkout + generated sticker PDF metadata
ALTER TABLE "Order"
  ADD COLUMN IF NOT EXISTS "paidStackSnapshot" JSONB,
  ADD COLUMN IF NOT EXISTS "stickerAssets" JSONB;
