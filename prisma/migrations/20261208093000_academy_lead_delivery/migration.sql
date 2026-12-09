CREATE TABLE "AcademyLeadDelivery" (
  "workspaceId" TEXT NOT NULL,
  "leadId" TEXT NOT NULL,
  "pageId" TEXT NOT NULL,
  "payload" JSONB,
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "dueAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "deliveredAt" TIMESTAMP(3),
  "academyReference" TEXT,
  CONSTRAINT "AcademyLeadDelivery_pkey" PRIMARY KEY ("workspaceId", "leadId")
);

CREATE INDEX "AcademyLeadDelivery_workspaceId_deliveredAt_dueAt_idx"
  ON "AcademyLeadDelivery"("workspaceId", "deliveredAt", "dueAt");
