import { z } from "zod";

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
  if (v.status === "published" && (!v.publishedAt || !v.providerPostId)) ctx.addIssue({code:"custom",message:"Published requires provider identity and publication time"});
});

export type OrganicObservation = z.infer<typeof organicPostInput>;
export const organicIdentity = (p: Pick<OrganicObservation, "entityId"|"platform"|"accountId"|"creativeId">) =>
  JSON.stringify([p.entityId, p.platform, p.accountId, p.creativeId]);

/** A manual calendar check never establishes automatic provider syncing. */
export function organicFreshness(p: { observedAt: Date|string; evidence: string; status: string }, now = Date.now()) {
  const age = now - new Date(p.observedAt).getTime();
  const tracked = !["draft", "cancelled"].includes(p.status);
  const stale = tracked && (age > 48*3600_000 || age < -300_000 || !Number.isFinite(age));
  return {automaticSync: false, verification: p.evidence, stale,
    needsAttention: p.status === "failed" || p.status === "unknown" || stale,
    detail: "Observation only; a provider refresh adapter is required for automatic reconciliation."};
}
