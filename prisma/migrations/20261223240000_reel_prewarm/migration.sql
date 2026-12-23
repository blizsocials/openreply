-- Reels are sent to Instagram for processing about 10 minutes early, so they
-- go live on the minute. The prepared container is remembered here, with a
-- key of the caption, video and cover it was made from.
ALTER TABLE "ScheduledPost" ADD COLUMN IF NOT EXISTS "igContainerId" TEXT;
ALTER TABLE "ScheduledPost" ADD COLUMN IF NOT EXISTS "igContainerKey" TEXT;
ALTER TABLE "ScheduledPost" ADD COLUMN IF NOT EXISTS "igContainerAt" TIMESTAMP(3);
