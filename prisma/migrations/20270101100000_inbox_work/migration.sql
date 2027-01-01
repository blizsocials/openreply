-- Inbox: mark a chat done, bring it back later, and link it to the contact saved from it. Additive only.
ALTER TABLE "InboxThreadState" ADD COLUMN IF NOT EXISTS "doneAt" TIMESTAMP(3);
ALTER TABLE "InboxThreadState" ADD COLUMN IF NOT EXISTS "remindAt" TIMESTAMP(3);
ALTER TABLE "InboxThreadState" ADD COLUMN IF NOT EXISTS "leadId" TEXT;
