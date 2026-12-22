-- Report data only. Provider credentials remain in the native account vault.
CREATE TABLE "OrganicProviderSnapshot" (
    "entityId" TEXT NOT NULL,
    "sourceRevision" INTEGER NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "report" JSONB NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "OrganicProviderSnapshot_pkey" PRIMARY KEY ("entityId"),
    CONSTRAINT "OrganicProviderSnapshot_entityId_fkey" FOREIGN KEY ("entityId") REFERENCES "Entity"("id") ON DELETE NO ACTION ON UPDATE NO ACTION
);
