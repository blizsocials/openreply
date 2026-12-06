CREATE TABLE "AccountDailyReach" (
    "id" TEXT NOT NULL,
    "instagramAccountId" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "reach" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AccountDailyReach_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "AccountDailyReach_instagramAccountId_date_key" ON "AccountDailyReach"("instagramAccountId", "date");
CREATE INDEX "AccountDailyReach_instagramAccountId_date_idx" ON "AccountDailyReach"("instagramAccountId", "date");
ALTER TABLE "AccountDailyReach" ADD CONSTRAINT "AccountDailyReach_instagramAccountId_fkey" FOREIGN KEY ("instagramAccountId") REFERENCES "InstagramAccount"("id") ON DELETE CASCADE ON UPDATE CASCADE;
