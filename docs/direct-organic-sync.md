# Direct company social reads

The native service's existing 15-minute connection monitor also reads supported Meta organic sources for companies that already have a verified Meta credential. No second cron, publishing worker or external reporting subscription is required. The dedicated Command Center deployment remains free of schedulers and queue consumers.

The adapter verifies the issuing app, expiry and existing Page/Instagram binding before reading fixed Graph v26 resources. It obtains the same company's Page token on the server when permitted, reads Facebook published/scheduled posts and Instagram published media, and fetches bounded per-post engagement. All provider requests are GETs, with a shared 50-second budget, bounded bodies, no redirects and no raw provider errors. Facebook scheduled-post reads require a Page token. Instagram's published-media feed does not establish the status of native future schedules. Metrics that are unavailable remain null; unique reach is never added across posts.

Encrypted snapshots reuse protected company storage under an internal report key. The additive OrganicProviderSnapshot migration also stores an explicit secret-free schema projection, source revision and expiry in the shared database. Command Center reads only this projection and credential revision metadata; it needs no vault key and makes no provider calls. Both copies are saved in the same transaction. They carry per-feed latest-attempt and last-success times. Failed checks retain dated evidence and an error state; a missed 45-minute refresh is stale. A source revision/binding change prevents an old in-flight result from overwriting a newer connection; changed or expired access marks shared records as dated. Reads use the existing company ACL and signed Command Center grant.

Saved schedule observations are reconciled only against the same company/platform/account and exact provider ID, or a unique exact caption and UTC publication time. Ambiguous candidates, missing posts and similar wording do not establish publication, failure or cancellation. Updates use optimistic revisions. Independent provider snapshots show what the platform actually returned without creating duplicate manual observations.

The Organic calendar has Saved schedules and Provider posts & results views. Its browser refreshes saved data every minute. Only a native owner can request a provider refresh; embedded requests to the refresh endpoint are denied. Connection warnings are deduplicated under the existing company alert lifecycle. No post is published, edited, cancelled or rescheduled by this feature.

The same secret-free snapshot includes the schema-projected Meta account/ad report and pinned binding, so the embedded Meta reporting page also needs no vault key. Changed source revisions are shown as needing attention; overdue account reports are stale. Embedded reports never expose credential-management controls. Native owners can renew only the reporting token while preserving the existing encrypted app secret and company binding; this uses the same owner, company, same-origin and revision checks as connection replacement.

Sources reviewed:
- https://developers.facebook.com/docs/graph-api/reference/page/scheduled_posts/
- https://developers.facebook.com/docs/graph-api/reference/page/published_posts/
- https://developers.facebook.com/documentation/instagram-platform/insights
- https://developers.facebook.com/documentation/instagram-platform/reference/instagram-media/insights

Other companies need their own approved asset bindings and read credentials. TikTok/LinkedIn direct access requires the appropriate approved application and OAuth scopes; a social website login is not an API authorization. Existing Windsor-backed TikTok reads remain separate and may be blocked by that account's plan. Do not silently reuse another company's credentials or turn on publishing to satisfy a reporting check.

Meta connection reports expose the token expiry and Meta's separate data-access expiry as distinct non-secret metadata. Effective access still ends at the earlier deadline. Old snapshots lacking these optional fields remain readable; a live native connection check populates them, and the next organic sync carries them into the shared company report. A short effective deadline alone does not establish that a replacement token failed to save.
