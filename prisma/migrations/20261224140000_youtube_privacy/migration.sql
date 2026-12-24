-- YouTube visibility chosen per post (public, unlisted or private). Empty means public.
ALTER TABLE "ScheduledPost" ADD COLUMN "youtubePrivacy" TEXT;
