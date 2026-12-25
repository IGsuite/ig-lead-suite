import { z } from "zod";
import {publicationAttention} from './organic-delivery';
import {reviewedLinkedInPublication} from './linkedin-publication';

export const organicPostInput = z.object({
  entityId: z.string().regex(/^[a-z0-9_-]{1,100}$/),
  creativeId: z.string().min(1).max(160),
  platform: z.enum(["facebook", "instagram", "linkedin", "tiktok"]),
  accountId: z.string().min(1).max(160),
  program: z.string().max(200),
  campaign: z.string().max(200),
  caption: z.string().max(10000),
  assetIds: z.array(z.string().min(1).max(160)).max(10),
  status: z.enum(["draft", "scheduled", "published", "failed", "cancelled", "unknown"]),
  scheduledAt: z.iso.datetime().nullable(),
  publishedAt: z.iso.datetime().nullable(),
  providerPostId: z.string().min(1).max(200).nullable(),
  permalink: z.url().max(2000).nullable().refine(v => !v || v.startsWith("https://"), "Use HTTPS"),
  observedAt: z.iso.datetime(),
  evidence: z.enum(["manual_provider_review", "provider_api"]),
  revision: z.number().int().min(0),
}).strict().superRefine((v, ctx) => {
  if (v.status === "scheduled" && !v.scheduledAt) ctx.addIssue({code:"custom",message:"A scheduled observation needs a publication time"});
  if (v.status === "published" && (!v.providerPostId || (!v.publishedAt && !reviewedLinkedInPublication(v)))) ctx.addIssue({code:"custom",message:"Published requires provider identity and publication time, or a manually reviewed LinkedIn post permalink"});
});

export type OrganicObservation = z.infer<typeof organicPostInput>;
export const organicIdentity = (p: Pick<OrganicObservation, "entityId"|"platform"|"accountId"|"creativeId">) =>
  JSON.stringify([p.entityId, p.platform, p.accountId, p.creativeId]);

/** Only server-verified provider evidence establishes an automatically reconciled record. */
export function organicFreshness(p: { observedAt: Date|string; evidence: string; status: string;scheduledAt?:Date|string|null }, now = Date.now()) {
  const age = now - new Date(p.observedAt).getTime();
  const tracked = !["draft", "cancelled"].includes(p.status);
  const automaticSync=p.evidence==="provider_api";
  const stale = tracked && (age > (automaticSync?45*60_000:48*3600_000) || age < -300_000 || !Number.isFinite(age));
  const publication=publicationAttention({status:p.status,scheduledAt:p.scheduledAt??null},now);
  return {automaticSync, verification: p.evidence, stale,publicationAttention:publication,
    needsAttention: !!publication || stale,
    detail: automaticSync?"Exact provider identity verified; inspect the direct provider feed for its latest successful check.":"Manual observation. Linking requires an exact provider ID or a unique exact caption and publication time."};
}
