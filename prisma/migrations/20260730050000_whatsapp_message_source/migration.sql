-- Tag outbound WhatsApp messages by origin (admin chat vs automation).
ALTER TABLE "WhatsAppMessage" ADD COLUMN IF NOT EXISTS "source" TEXT;
