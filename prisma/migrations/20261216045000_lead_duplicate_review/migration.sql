ALTER TABLE "Lead" ADD COLUMN "ein" TEXT, ADD COLUMN "businessAddress" TEXT, ADD COLUMN "postalCode" TEXT;
CREATE TABLE "LeadDuplicateReview" (
 "id" TEXT PRIMARY KEY, "fingerprint" TEXT NOT NULL UNIQUE, "jobId" TEXT NOT NULL,
 "incoming" JSONB NOT NULL, "candidateIds" TEXT[] NOT NULL, "reasons" TEXT[] NOT NULL,
 "status" TEXT NOT NULL DEFAULT 'pending', "resolvedBy" TEXT, "resolvedAt" TIMESTAMP(3), "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "LeadDuplicateReview_status_createdAt_idx" ON "LeadDuplicateReview" ("status", "createdAt");
CREATE INDEX "LeadDuplicateReview_jobId_idx" ON "LeadDuplicateReview" ("jobId");
CREATE FUNCTION lead_business_key(v TEXT) RETURNS TEXT LANGUAGE SQL IMMUTABLE PARALLEL SAFE AS $$
 SELECT trim(regexp_replace(regexp_replace(regexp_replace(lower(coalesce(v,'')), '[^a-z0-9 ]', ' ', 'g'), '\m(llc|inc|incorporated|corp|corporation|ltd|limited)\M', ' ', 'g'), ' +',' ','g'))
$$;
CREATE FUNCTION lead_ein_key(v TEXT) RETURNS TEXT LANGUAGE SQL IMMUTABLE PARALLEL SAFE AS $$
 SELECT CASE WHEN length(regexp_replace(coalesce(v,''),'[^0-9]','','g'))=9 AND regexp_replace(coalesce(v,''),'[^0-9]','','g')<>'000000000' THEN regexp_replace(v,'[^0-9]','','g') ELSE '' END
$$;
CREATE FUNCTION lead_address_block(a TEXT,z TEXT) RETURNS TEXT LANGUAGE SQL IMMUTABLE PARALLEL SAFE AS $$
 SELECT CASE WHEN coalesce(a,'') ~ '^\s*[0-9]+' AND coalesce(z,'') ~ '^[0-9]{5}' THEN substring(trim(a) from '^[0-9]+')||':'||left(z,5) ELSE '' END
$$;
CREATE INDEX "Lead_ein_key_idx" ON "Lead" (lead_ein_key("ein"));
CREATE INDEX "Lead_business_key_idx" ON "Lead" (lead_business_key("businessName"));
CREATE INDEX "Lead_address_block_idx" ON "Lead" (lead_address_block("businessAddress","postalCode"));

ALTER TABLE "UploadBatch" ADD COLUMN "reviewCount" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "LeadImportJob" ADD COLUMN "reviewCount" INTEGER NOT NULL DEFAULT 0;

CREATE FUNCTION lead_address_key(v TEXT) RETURNS TEXT LANGUAGE plpgsql IMMUTABLE PARALLEL SAFE AS $$
DECLARE result TEXT; pair TEXT;
BEGIN
 result := regexp_replace(lower(coalesce(v,'')), '[^a-z0-9 ]',' ','g');
 FOREACH pair IN ARRAY ARRAY['street:st','road:rd','avenue:ave','boulevard:blvd','drive:dr','lane:ln','court:ct','suite:unit','apartment:unit','apt:unit'] LOOP
 result := regexp_replace(result, '\m'||split_part(pair,':',1)||'\M',split_part(pair,':',2),'g');
 END LOOP;
 RETURN trim(regexp_replace(result,' +',' ','g'));
END $$;
CREATE INDEX "Lead_address_key_idx" ON "Lead" (lead_address_key("businessAddress"));
