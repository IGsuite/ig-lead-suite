CREATE TABLE "OrganicPost" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "entityId" TEXT NOT NULL REFERENCES "Entity"("id") ON DELETE NO ACTION ON UPDATE NO ACTION,
  "creativeId" TEXT NOT NULL, "platform" TEXT NOT NULL, "accountId" TEXT NOT NULL,
  "program" TEXT NOT NULL, "campaign" TEXT NOT NULL, "caption" TEXT NOT NULL,
  "assetIds" TEXT[] NOT NULL, "status" TEXT NOT NULL,
  "scheduledAt" TIMESTAMP(3), "publishedAt" TIMESTAMP(3),
  "providerPostId" TEXT, "permalink" TEXT,
  "observedAt" TIMESTAMP(3) NOT NULL, "evidence" TEXT NOT NULL,
  "revision" INTEGER NOT NULL DEFAULT 1,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL
);
CREATE UNIQUE INDEX "OrganicPost_entityId_platform_accountId_creativeId_key" ON "OrganicPost"("entityId","platform","accountId","creativeId");
CREATE UNIQUE INDEX "OrganicPost_entityId_platform_accountId_providerPostId_key" ON "OrganicPost"("entityId","platform","accountId","providerPostId");
CREATE INDEX "OrganicPost_entityId_scheduledAt_idx" ON "OrganicPost"("entityId","scheduledAt");
