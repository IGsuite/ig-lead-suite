ALTER TABLE "Lead" ADD COLUMN "additionalContacts" JSONB NOT NULL DEFAULT '{"emails":[],"phones":[]}';
ALTER TABLE "LeadDuplicateReview" ADD COLUMN "mergeAudit" JSONB;
ALTER TABLE "LeadImportJob" ADD COLUMN "consolidation" JSONB NOT NULL DEFAULT '{}';
CREATE INDEX "Lead_additional_emails_idx" ON "Lead" USING GIN (("additionalContacts"->'emails'));
CREATE INDEX "Lead_additional_phones_idx" ON "Lead" USING GIN (("additionalContacts"->'phones'));
