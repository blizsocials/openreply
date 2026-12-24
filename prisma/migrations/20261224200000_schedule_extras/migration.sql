-- Schedule: per-platform extras, tags, team note and evergreen repeats. Additive only.
ALTER TABLE "ScheduledPost" ADD COLUMN "platformSettings" JSONB;
ALTER TABLE "ScheduledPost" ADD COLUMN "tags" TEXT[] DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "ScheduledPost" ADD COLUMN "teamNote" TEXT;
ALTER TABLE "ScheduledPost" ADD COLUMN "repeatEveryDays" INTEGER;
ALTER TABLE "ScheduledPost" ADD COLUMN "repeatUntil" TIMESTAMP(3);
ALTER TABLE "ScheduledPost" ADD COLUMN "repeatOfId" TEXT;

-- Per-client settings such as time zone.
CREATE TABLE "ClientSetting" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "clientKey" TEXT NOT NULL,
    "timeZone" TEXT,
    "settings" JSONB,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ClientSetting_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "ClientSetting_workspaceId_clientKey_key" ON "ClientSetting"("workspaceId", "clientKey");
