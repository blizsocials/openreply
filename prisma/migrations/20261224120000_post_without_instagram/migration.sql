-- A client can have no Instagram account: its posts go only to its other channels.
ALTER TABLE "ScheduledPost" ALTER COLUMN "instagramAccountId" DROP NOT NULL;
