/*
  Warnings:

  - You are about to drop the column `aiEscalationReason` on the `WhatsAppConversation` table. All the data in the column will be lost.
  - You are about to drop the column `aiJourneyPhase` on the `WhatsAppConversation` table. All the data in the column will be lost.
  - You are about to drop the column `aiQuestSection` on the `WhatsAppConversation` table. All the data in the column will be lost.
  - You are about to drop the column `aiUserSegment` on the `WhatsAppConversation` table. All the data in the column will be lost.
  - You are about to drop the column `authIntent` on the `WhatsAppConversation` table. All the data in the column will be lost.
  - You are about to drop the column `authPhoneChoice` on the `WhatsAppConversation` table. All the data in the column will be lost.
  - You are about to drop the column `draftName` on the `WhatsAppConversation` table. All the data in the column will be lost.
  - You are about to drop the column `draftPhoneNumber` on the `WhatsAppConversation` table. All the data in the column will be lost.
  - You are about to drop the `app_settings` table. If the table is not empty, all the data it contains will be lost.

*/
-- AlterTable
ALTER TABLE "WhatsAppConversation" DROP COLUMN "aiEscalationReason",
DROP COLUMN "aiJourneyPhase",
DROP COLUMN "aiQuestSection",
DROP COLUMN "aiUserSegment",
DROP COLUMN "authIntent",
DROP COLUMN "authPhoneChoice",
DROP COLUMN "draftName",
DROP COLUMN "draftPhoneNumber",
ADD COLUMN     "phase" INTEGER NOT NULL DEFAULT 1,
ADD COLUMN     "phaseEnteredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ALTER COLUMN "state" SET DEFAULT 'sales_chat';

-- DropTable
DROP TABLE "app_settings";

-- CreateTable
CREATE TABLE "WhatsAppFaqRule" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "order" INTEGER NOT NULL DEFAULT 0,
    "keywords" JSONB NOT NULL,
    "excludeKeywords" JSONB,
    "replyText" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "escalationPriority" TEXT,
    "escalationSlaMinutes" INTEGER,
    "noHumanFlag" BOOLEAN NOT NULL DEFAULT false,
    "phaseMin" INTEGER,
    "phaseMax" INTEGER,
    "minOccurrenceInWindow" INTEGER,
    "occurrenceWindowDays" INTEGER,
    "groupKey" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WhatsAppFaqRule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WhatsAppAutomationEvent" (
    "id" TEXT NOT NULL,
    "conversationId" TEXT NOT NULL,
    "eventKey" TEXT NOT NULL,
    "firedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "meta" JSONB,

    CONSTRAINT "WhatsAppAutomationEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WhatsAppInboxItem" (
    "id" TEXT NOT NULL,
    "conversationId" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "priority" TEXT NOT NULL DEFAULT 'NORMAL',
    "slaDeadline" TIMESTAMP(3),
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolvedAt" TIMESTAMP(3),

    CONSTRAINT "WhatsAppInboxItem_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "WhatsAppFaqRule_key_key" ON "WhatsAppFaqRule"("key");

-- CreateIndex
CREATE INDEX "WhatsAppFaqRule_category_order_idx" ON "WhatsAppFaqRule"("category", "order");

-- CreateIndex
CREATE INDEX "WhatsAppAutomationEvent_conversationId_eventKey_firedAt_idx" ON "WhatsAppAutomationEvent"("conversationId", "eventKey", "firedAt");

-- CreateIndex
CREATE INDEX "WhatsAppInboxItem_status_priority_slaDeadline_idx" ON "WhatsAppInboxItem"("status", "priority", "slaDeadline");

-- CreateIndex
CREATE INDEX "WhatsAppConversation_phase_idx" ON "WhatsAppConversation"("phase");

-- AddForeignKey
ALTER TABLE "WhatsAppAutomationEvent" ADD CONSTRAINT "WhatsAppAutomationEvent_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "WhatsAppConversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WhatsAppInboxItem" ADD CONSTRAINT "WhatsAppInboxItem_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "WhatsAppConversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;
