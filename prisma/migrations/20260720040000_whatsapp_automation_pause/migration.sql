-- Pause programmed WhatsApp automation while an admin has the chat open.
ALTER TABLE "WhatsAppConversation" ADD COLUMN IF NOT EXISTS "automationPausedUntil" TIMESTAMP(3);

CREATE INDEX IF NOT EXISTS "WhatsAppConversation_automationPausedUntil_idx"
  ON "WhatsAppConversation"("automationPausedUntil");
