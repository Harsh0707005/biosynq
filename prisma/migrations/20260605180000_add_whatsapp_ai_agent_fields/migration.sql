-- Add AI sales agent fields to WhatsAppConversation
-- These support the new Anthropic Claude-powered WhatsApp agent:
--   aiUserSegment      : detected user segment (A–L)
--   aiJourneyPhase     : onboarding | questionnaire | blood_work | payment | kit | active
--   aiEscalationReason : why this conversation was escalated to the human team
--   aiQuestSection     : questionnaire section currently in focus

ALTER TABLE "WhatsAppConversation"
  ADD COLUMN IF NOT EXISTS "aiUserSegment"      TEXT,
  ADD COLUMN IF NOT EXISTS "aiJourneyPhase"     TEXT,
  ADD COLUMN IF NOT EXISTS "aiEscalationReason" TEXT,
  ADD COLUMN IF NOT EXISTS "aiQuestSection"     TEXT;

-- Update default state value comment (no data change, schema doc only)
COMMENT ON COLUMN "WhatsAppConversation"."state" IS
  'sales_chat | questionnaire_in_progress | awaiting_blood_report | escalated | completed';
