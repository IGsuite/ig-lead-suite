CREATE TABLE "TiktokOrganicSnapshot" (
 "entityId" TEXT NOT NULL,
 "sourceRevision" INTEGER NOT NULL,
 "state" TEXT NOT NULL,
 "report" JSONB,
 "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CONSTRAINT "TiktokOrganicSnapshot_pkey" PRIMARY KEY ("entityId")
);
