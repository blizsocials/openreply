CREATE TABLE "Contact" (
  "id" TEXT NOT NULL, "workspaceId" TEXT NOT NULL, "instagramAccountId" TEXT, "name" TEXT NOT NULL DEFAULT '', "email" TEXT, "phone" TEXT,
  "instagramId" TEXT, "instagramUsername" TEXT, "facebookId" TEXT, "tags" TEXT[] DEFAULT ARRAY[]::TEXT[], "source" TEXT NOT NULL DEFAULT 'manual',
  "emailStatus" TEXT NOT NULL DEFAULT 'none', "emailConsentAt" TIMESTAMP(3), "whatsappOptIn" BOOLEAN NOT NULL DEFAULT false, "notes" TEXT NOT NULL DEFAULT '',
  "lastActivityAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "Contact_pkey" PRIMARY KEY ("id"));
CREATE INDEX "Contact_workspaceId_instagramAccountId_idx" ON "Contact"("workspaceId", "instagramAccountId");
CREATE INDEX "Contact_workspaceId_email_idx" ON "Contact"("workspaceId", "email");
CREATE INDEX "Contact_workspaceId_phone_idx" ON "Contact"("workspaceId", "phone");
CREATE INDEX "Contact_workspaceId_instagramId_idx" ON "Contact"("workspaceId", "instagramId");

CREATE TABLE "ContactActivity" (
  "id" TEXT NOT NULL, "workspaceId" TEXT NOT NULL, "contactId" TEXT NOT NULL, "kind" TEXT NOT NULL, "summary" TEXT NOT NULL, "meta" JSONB,
  "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, CONSTRAINT "ContactActivity_pkey" PRIMARY KEY ("id"));
CREATE INDEX "ContactActivity_contactId_at_idx" ON "ContactActivity"("contactId", "at");
CREATE INDEX "ContactActivity_workspaceId_at_idx" ON "ContactActivity"("workspaceId", "at");

CREATE TABLE "EmailSender" (
  "id" TEXT NOT NULL, "workspaceId" TEXT NOT NULL, "instagramAccountId" TEXT, "label" TEXT NOT NULL, "fromName" TEXT NOT NULL, "fromEmail" TEXT NOT NULL,
  "replyTo" TEXT, "provider" TEXT NOT NULL DEFAULT 'smtp', "secret" TEXT NOT NULL, "dailyLimit" INTEGER NOT NULL DEFAULT 300, "sentToday" INTEGER NOT NULL DEFAULT 0,
  "sentDay" TEXT NOT NULL DEFAULT '', "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "EmailSender_pkey" PRIMARY KEY ("id"));
CREATE INDEX "EmailSender_workspaceId_idx" ON "EmailSender"("workspaceId");

CREATE TABLE "EmailCampaign" (
  "id" TEXT NOT NULL, "workspaceId" TEXT NOT NULL, "instagramAccountId" TEXT, "senderId" TEXT, "name" TEXT NOT NULL, "subject" TEXT NOT NULL DEFAULT '',
  "preheader" TEXT NOT NULL DEFAULT '', "blocks" JSONB, "audienceTags" TEXT[] DEFAULT ARRAY[]::TEXT[], "status" TEXT NOT NULL DEFAULT 'DRAFT',
  "scheduledAt" TIMESTAMP(3), "sentAt" TIMESTAMP(3), "total" INTEGER NOT NULL DEFAULT 0, "sent" INTEGER NOT NULL DEFAULT 0, "failed" INTEGER NOT NULL DEFAULT 0,
  "opens" INTEGER NOT NULL DEFAULT 0, "clicks" INTEGER NOT NULL DEFAULT 0, "unsubscribes" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL, CONSTRAINT "EmailCampaign_pkey" PRIMARY KEY ("id"));
CREATE INDEX "EmailCampaign_workspaceId_status_idx" ON "EmailCampaign"("workspaceId", "status");
CREATE INDEX "EmailCampaign_status_scheduledAt_idx" ON "EmailCampaign"("status", "scheduledAt");

CREATE TABLE "EmailSend" (
  "id" TEXT NOT NULL, "campaignId" TEXT NOT NULL, "contactId" TEXT NOT NULL, "email" TEXT NOT NULL, "token" TEXT NOT NULL, "status" TEXT NOT NULL DEFAULT 'QUEUED',
  "error" TEXT, "sentAt" TIMESTAMP(3), "openedAt" TIMESTAMP(3), "clickedAt" TIMESTAMP(3), CONSTRAINT "EmailSend_pkey" PRIMARY KEY ("id"));
CREATE UNIQUE INDEX "EmailSend_token_key" ON "EmailSend"("token");
CREATE UNIQUE INDEX "EmailSend_campaignId_contactId_key" ON "EmailSend"("campaignId", "contactId");
CREATE INDEX "EmailSend_campaignId_status_idx" ON "EmailSend"("campaignId", "status");

CREATE TABLE "PortalLink" (
  "id" TEXT NOT NULL, "workspaceId" TEXT NOT NULL, "instagramAccountId" TEXT NOT NULL, "clientName" TEXT NOT NULL, "token" TEXT NOT NULL,
  "enabled" BOOLEAN NOT NULL DEFAULT true, "weeklyEmailTo" TEXT, "lastWeeklyAt" TIMESTAMP(3), "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "PortalLink_pkey" PRIMARY KEY ("id"));
CREATE UNIQUE INDEX "PortalLink_token_key" ON "PortalLink"("token");
CREATE INDEX "PortalLink_workspaceId_idx" ON "PortalLink"("workspaceId");

CREATE TABLE "PostApproval" (
  "id" TEXT NOT NULL, "workspaceId" TEXT NOT NULL, "scheduledPostId" TEXT NOT NULL, "status" TEXT NOT NULL DEFAULT 'PENDING', "note" TEXT NOT NULL DEFAULT '',
  "decidedAt" TIMESTAMP(3), "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, CONSTRAINT "PostApproval_pkey" PRIMARY KEY ("id"));
CREATE UNIQUE INDEX "PostApproval_scheduledPostId_key" ON "PostApproval"("scheduledPostId");
CREATE INDEX "PostApproval_workspaceId_idx" ON "PostApproval"("workspaceId");

CREATE TABLE "Competitor" (
  "id" TEXT NOT NULL, "workspaceId" TEXT NOT NULL, "instagramAccountId" TEXT, "username" TEXT NOT NULL, "name" TEXT NOT NULL DEFAULT '', "avatarUrl" TEXT,
  "followers" INTEGER, "mediaCount" INTEGER, "lastPostAt" TIMESTAMP(3), "lastCheckedAt" TIMESTAMP(3), "error" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, CONSTRAINT "Competitor_pkey" PRIMARY KEY ("id"));
CREATE UNIQUE INDEX "Competitor_workspaceId_instagramAccountId_username_key" ON "Competitor"("workspaceId", "instagramAccountId", "username");
CREATE INDEX "Competitor_workspaceId_idx" ON "Competitor"("workspaceId");

CREATE TABLE "CompetitorSnapshot" (
  "id" TEXT NOT NULL, "competitorId" TEXT NOT NULL, "date" TEXT NOT NULL, "followers" INTEGER NOT NULL, "mediaCount" INTEGER NOT NULL,
  "postsLast7" INTEGER NOT NULL DEFAULT 0, "avgLikes" DOUBLE PRECISION NOT NULL DEFAULT 0, "avgComments" DOUBLE PRECISION NOT NULL DEFAULT 0, "topPosts" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, CONSTRAINT "CompetitorSnapshot_pkey" PRIMARY KEY ("id"));
CREATE UNIQUE INDEX "CompetitorSnapshot_competitorId_date_key" ON "CompetitorSnapshot"("competitorId", "date");

CREATE TABLE "WhatsAppMessage" (
  "id" TEXT NOT NULL, "workspaceId" TEXT NOT NULL, "connectionId" TEXT NOT NULL, "waId" TEXT NOT NULL, "contactName" TEXT NOT NULL DEFAULT '',
  "direction" TEXT NOT NULL, "type" TEXT NOT NULL DEFAULT 'text', "text" TEXT NOT NULL DEFAULT '', "waMessageId" TEXT, "status" TEXT NOT NULL DEFAULT 'received',
  "error" TEXT, "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, CONSTRAINT "WhatsAppMessage_pkey" PRIMARY KEY ("id"));
CREATE UNIQUE INDEX "WhatsAppMessage_waMessageId_key" ON "WhatsAppMessage"("waMessageId");
CREATE INDEX "WhatsAppMessage_workspaceId_connectionId_waId_at_idx" ON "WhatsAppMessage"("workspaceId", "connectionId", "waId", "at");

CREATE TABLE "WhatsAppBroadcast" (
  "id" TEXT NOT NULL, "workspaceId" TEXT NOT NULL, "connectionId" TEXT NOT NULL, "name" TEXT NOT NULL, "templateName" TEXT NOT NULL, "language" TEXT NOT NULL DEFAULT 'en',
  "variables" TEXT[] DEFAULT ARRAY[]::TEXT[], "audienceTags" TEXT[] DEFAULT ARRAY[]::TEXT[], "status" TEXT NOT NULL DEFAULT 'DRAFT', "total" INTEGER NOT NULL DEFAULT 0,
  "sent" INTEGER NOT NULL DEFAULT 0, "failed" INTEGER NOT NULL DEFAULT 0, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "sentAt" TIMESTAMP(3),
  CONSTRAINT "WhatsAppBroadcast_pkey" PRIMARY KEY ("id"));
CREATE INDEX "WhatsAppBroadcast_workspaceId_idx" ON "WhatsAppBroadcast"("workspaceId");
