-- Convert WaitlistUser.resonance from TEXT to JSONB (string[] of selected options).
-- Legacy rows: non-empty text becomes a one-element JSON array.

ALTER TABLE "WaitlistUser" ADD COLUMN "resonance_new" JSONB NOT NULL DEFAULT '[]'::jsonb;

UPDATE "WaitlistUser" SET "resonance_new" = CASE
  WHEN "resonance" IS NULL OR BTRIM("resonance"::text) = '' THEN '[]'::jsonb
  ELSE json_build_array("resonance")::jsonb
END;

ALTER TABLE "WaitlistUser" DROP COLUMN "resonance";
ALTER TABLE "WaitlistUser" RENAME COLUMN "resonance_new" TO "resonance";

ALTER TABLE "WaitlistUser" ALTER COLUMN "resonance" SET DEFAULT '[]'::jsonb;
