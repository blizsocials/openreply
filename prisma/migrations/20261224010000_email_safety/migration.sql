-- Email safety: warm-up start per sender and the reason a campaign was paused
-- by the automatic brakes.
ALTER TABLE "EmailSender" ADD COLUMN IF NOT EXISTS "warmupStartedAt" TIMESTAMP(3);
ALTER TABLE "EmailCampaign" ADD COLUMN IF NOT EXISTS "pausedReason" TEXT;
