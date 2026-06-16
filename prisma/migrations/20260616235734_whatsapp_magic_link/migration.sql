-- CreateTable
CREATE TABLE "WhatsAppMagicLink" (
    "id" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "phoneNumber" TEXT NOT NULL,
    "conversationId" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "usedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WhatsAppMagicLink_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "WhatsAppMagicLink_token_key" ON "WhatsAppMagicLink"("token");

-- CreateIndex
CREATE INDEX "WhatsAppMagicLink_token_idx" ON "WhatsAppMagicLink"("token");

-- CreateIndex
CREATE INDEX "WhatsAppMagicLink_phoneNumber_idx" ON "WhatsAppMagicLink"("phoneNumber");
