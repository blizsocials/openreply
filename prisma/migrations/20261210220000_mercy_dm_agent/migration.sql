CREATE TABLE "DmAgent" (
  "id" TEXT NOT NULL,
  "workspaceId" TEXT NOT NULL,
  "instagramAccountId" TEXT NOT NULL,
  "enabled" BOOLEAN NOT NULL DEFAULT false,
  "mode" TEXT NOT NULL DEFAULT 'draft',
  "name" TEXT NOT NULL DEFAULT 'Mercy',
  "handoffName" TEXT NOT NULL DEFAULT 'Loveth',
  "handoffEmails" TEXT NOT NULL DEFAULT '',
  "bookingUrl" TEXT NOT NULL DEFAULT 'https://calendly.com/blizsocials/30min',
  "extraKnowledge" TEXT NOT NULL DEFAULT '',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "DmAgent_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "DmAgent_instagramAccountId_key" ON "DmAgent"("instagramAccountId");
CREATE INDEX "DmAgent_workspaceId_idx" ON "DmAgent"("workspaceId");

CREATE TABLE "DmAgentThread" (
  "id" TEXT NOT NULL,
  "workspaceId" TEXT NOT NULL,
  "instagramAccountId" TEXT NOT NULL,
  "conversationId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "username" TEXT,
  "personName" TEXT,
  "stage" TEXT NOT NULL DEFAULT 'new',
  "summary" TEXT NOT NULL DEFAULT '',
  "pausedUntil" TIMESTAMP(3),
  "followUps" INTEGER NOT NULL DEFAULT 0,
  "lastInboundAt" TIMESTAMP(3),
  "lastReplyAt" TIMESTAMP(3),
  "aiMessageIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "DmAgentThread_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "DmAgentThread_conversationId_key" ON "DmAgentThread"("conversationId");
CREATE INDEX "DmAgentThread_workspaceId_updatedAt_idx" ON "DmAgentThread"("workspaceId", "updatedAt");

CREATE TABLE "DmAgentTurn" (
  "id" TEXT NOT NULL,
  "workspaceId" TEXT NOT NULL,
  "instagramAccountId" TEXT NOT NULL,
  "conversationId" TEXT NOT NULL,
  "inboundMessageId" TEXT NOT NULL,
  "inbound" TEXT NOT NULL DEFAULT '',
  "reply" TEXT NOT NULL DEFAULT '',
  "status" TEXT NOT NULL,
  "kind" TEXT NOT NULL DEFAULT 'reply',
  "stage" TEXT NOT NULL DEFAULT 'new',
  "error" TEXT,
  "latencyMs" INTEGER,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "sentAt" TIMESTAMP(3),
  CONSTRAINT "DmAgentTurn_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "DmAgentTurn_inboundMessageId_key" ON "DmAgentTurn"("inboundMessageId");
CREATE INDEX "DmAgentTurn_workspaceId_createdAt_idx" ON "DmAgentTurn"("workspaceId", "createdAt");
CREATE INDEX "DmAgentTurn_conversationId_idx" ON "DmAgentTurn"("conversationId");
