-- Private drafts and approval history only. No publishing worker consumes these tables.
CREATE TABLE "MarketingStudioDraft" (
 "id" TEXT NOT NULL PRIMARY KEY,
 "entityId" TEXT NOT NULL REFERENCES "Entity"("id") ON DELETE NO ACTION ON UPDATE NO ACTION,
 "content" JSONB NOT NULL,
 "status" TEXT NOT NULL DEFAULT 'draft' CHECK ("status" IN ('draft','in_review','changes_requested','approved','planned')),
 "revision" INTEGER NOT NULL DEFAULT 1 CHECK ("revision">0),
 "contentVersion" INTEGER NOT NULL DEFAULT 1 CHECK ("contentVersion">0),
 "approvedContentVersion" INTEGER,
 "approvedBy" TEXT,
 "approvedAt" TIMESTAMP(3),
 "plannedAt" TIMESTAMP(3),
 "reviewNote" TEXT NOT NULL DEFAULT '',
 "createdBy" TEXT NOT NULL,
 "updatedBy" TEXT NOT NULL,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CONSTRAINT "studio_approval_binding" CHECK (
  "status" NOT IN ('approved','planned') OR
  ("approvedContentVersion" IS NOT NULL AND "approvedContentVersion"="contentVersion" AND "approvedBy" IS NOT NULL AND "approvedAt" IS NOT NULL)
 ),
 CONSTRAINT "studio_plan_requires_approval" CHECK (("plannedAt" IS NULL AND "status"<>'planned') OR ("plannedAt" IS NOT NULL AND "status"='planned'))
);
CREATE INDEX "MarketingStudioDraft_entityId_status_updatedAt_idx" ON "MarketingStudioDraft"("entityId","status","updatedAt");
CREATE TABLE "MarketingStudioEvent" (
 "id" TEXT NOT NULL PRIMARY KEY,
 "entityId" TEXT NOT NULL,
 "draftId" TEXT REFERENCES "MarketingStudioDraft"("id") ON DELETE NO ACTION ON UPDATE NO ACTION,
 "action" TEXT NOT NULL,
 "actor" TEXT NOT NULL,
 "revision" INTEGER NOT NULL,
 "snapshot" JSONB,
 "note" TEXT NOT NULL DEFAULT '',
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "MarketingStudioEvent_entityId_createdAt_idx" ON "MarketingStudioEvent"("entityId","createdAt");
CREATE INDEX "MarketingStudioEvent_draftId_createdAt_idx" ON "MarketingStudioEvent"("draftId","createdAt");
CREATE INDEX "MarketingStudioEvent_actor_action_createdAt_idx" ON "MarketingStudioEvent"("actor","action","createdAt");
