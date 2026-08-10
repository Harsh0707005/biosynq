-- Admin ops unread: track whether an admin has expanded/viewed each order.
-- Existing rows are marked opened so historical inventory does not inflate badges.

-- AlterTable
ALTER TABLE "Order" ADD COLUMN "isOpened" BOOLEAN NOT NULL DEFAULT false;

-- Backfill: treat pre-existing orders as already reviewed
UPDATE "Order" SET "isOpened" = true;

-- CreateIndex
CREATE INDEX "Order_isOpened_idx" ON "Order"("isOpened");
