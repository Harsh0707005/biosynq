-- CreateTable
CREATE TABLE "AuthOtp" (
    "id" TEXT NOT NULL,
    "phoneNumber" TEXT NOT NULL,
    "codeHash" TEXT NOT NULL,
    "purpose" TEXT NOT NULL,
    "conversationId" TEXT,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "verifiedAt" TIMESTAMP(3),
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuthOtp_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WhatsAppConversation" (
    "id" TEXT NOT NULL,
    "waPhoneNumber" TEXT NOT NULL,
    "state" TEXT NOT NULL DEFAULT 'awaiting_auth_intent',
    "authIntent" TEXT,
    "authPhoneChoice" TEXT,
    "draftPhoneNumber" TEXT,
    "draftName" TEXT,
    "onboardingCursor" INTEGER NOT NULL DEFAULT 0,
    "onboardingResponses" JSONB,
    "context" JSONB,
    "userId" TEXT,
    "lastInboundAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WhatsAppConversation_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AuthOtp_phoneNumber_expiresAt_idx" ON "AuthOtp"("phoneNumber", "expiresAt");

-- CreateIndex
CREATE INDEX "AuthOtp_conversationId_idx" ON "AuthOtp"("conversationId");

-- CreateIndex
CREATE UNIQUE INDEX "WhatsAppConversation_waPhoneNumber_key" ON "WhatsAppConversation"("waPhoneNumber");

-- CreateIndex
CREATE INDEX "WhatsAppConversation_state_idx" ON "WhatsAppConversation"("state");

-- CreateIndex
CREATE INDEX "WhatsAppConversation_userId_idx" ON "WhatsAppConversation"("userId");

-- AddForeignKey
ALTER TABLE "WhatsAppConversation" ADD CONSTRAINT "WhatsAppConversation_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
