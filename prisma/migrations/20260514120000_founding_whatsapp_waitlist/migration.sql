-- Founding cohort WhatsApp flow: conversation funnel fields only.
-- Waitlist rows use existing "WaitlistUser" (phoneNumber = WA E.164).

ALTER TABLE "WhatsAppConversation" ADD COLUMN "foundingWelcomeSentAt" TIMESTAMP(3);
ALTER TABLE "WhatsAppConversation" ADD COLUMN "foundingFlowStep" TEXT;
ALTER TABLE "WhatsAppConversation" ADD COLUMN "foundingDraftName" TEXT;
ALTER TABLE "WhatsAppConversation" ADD COLUMN "foundingDraftGender" TEXT;
ALTER TABLE "WhatsAppConversation" ADD COLUMN "foundingDraftAge" INTEGER;

ALTER TABLE "WaitlistUser" ADD COLUMN "foundingCohortReservedAt" TIMESTAMP(3);
