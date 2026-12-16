CREATE TABLE "SystemHeartbeat" (
    "id" TEXT NOT NULL,
    "beatAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "beats" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "SystemHeartbeat_pkey" PRIMARY KEY ("id")
);
