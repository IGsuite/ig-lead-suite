type PublicationEvidence = {
  platform: string; evidence: string; providerPostId?: string | null; permalink?: string | null;
};

/** A native owner review can establish publication without inventing its exact time.
 * This does not establish API access, automated refresh, or performance metrics. */
export function reviewedLinkedInPublication(post: PublicationEvidence): boolean {
  if (post.platform !== 'linkedin' || post.evidence !== 'manual_provider_review' ||
      !post.providerPostId || !/^(?:urn:li:(?:share|ugcPost|activity):)?\d{9,22}$/.test(post.providerPostId) || !post.permalink) return false;
  try {
    const url = new URL(post.permalink);
    return url.protocol === 'https:' && ['linkedin.com', 'www.linkedin.com'].includes(url.hostname) &&
      !url.username && !url.password && !url.port &&
      /^\/feed\/update\/urn:li:(?:activity|share|ugcPost):\d{9,22}\/?$/.test(url.pathname);
  } catch { return false; }
}
