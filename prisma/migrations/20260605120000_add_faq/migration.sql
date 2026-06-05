-- CreateTable: home page FAQ entries managed from admin panel
CREATE TABLE IF NOT EXISTS "Faq" (
  "id"        TEXT        NOT NULL,
  "question"  TEXT        NOT NULL,
  "answer"    TEXT        NOT NULL,
  "order"     INTEGER     NOT NULL DEFAULT 0,
  "isActive"  BOOLEAN     NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "Faq_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "Faq_order_idx" ON "Faq"("order");
