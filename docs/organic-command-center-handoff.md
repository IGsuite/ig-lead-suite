# Organic marketing handoff — prepared, not activated

## Existing connection

Use the existing authenticated `/marketing/workspace` proxy described in `command-center-workspace.md`. Both deployments must use the same reviewed release and production database. Confirm `/api/release` on the native service and authenticated `/api/providers/status` on the workspace, including `databaseScopeId`. No new shared passwords, public tokens, second database or publishing worker are required.

## Prepared interface

- `GET /api/organic-posts?entityId=abstract` (through the existing signed workspace proxy) returns schema version 1, stable creative/account/platform identities, captions, asset IDs, observed schedule/status, revision, evidence, timestamps and attention-item references. Private/no-store. Poll at most once per minute. Replace records by their stable ID; do not append a second post on refresh. If `truncated=true`, the first 500 posts are not a complete export. A refresh failure must show the last successful refresh time and an error, not a healthy badge.
- `/social?entity=abstract&platform=organic` adds the read-only Organic Calendar view. Inside Command Center it uses the existing `/marketing/workspace` base path. UI refreshes every 60 seconds and clears data on company switching.
- Native owner-only `POST /api/organic-posts` records one already-observed schedule. It does not publish or change a provider schedule. It requires same-origin authentication, a company-owned artwork ID, exact field validation and optimistic revision. Start at revision 0; a matching creative upsert updates the existing row. Stale observations, cross-company assets and duplicate provider IDs are rejected. Workspace POST is denied even for writable grants.
- `/api/alerts` includes failed, unknown and overdue organic observations alongside existing SEO/connection alerts. Reading either feed never acknowledges or closes alerts. Organic warnings clear when the underlying observation is corrected; do not treat acknowledgment as successful publishing.
- Existing `/reports?brandId=abstract`, company-scoped Meta/TikTok/Google reporting APIs and SEO workspace remain the sources for metrics. Follow `links` in the feed, honor provider freshness and permissions, and label missing metrics as unavailable. This change does not copy report totals into the organic register or invent per-post performance attribution.

All datetime values are ISO UTC. Render publication dates in `America/New_York` (including daylight-saving changes). `scheduled` is not `published`. Preserve the program/campaign/creative identifiers when matching report results; provider post IDs and verified links are needed for exact post attribution.

## Deployment / backfill gates

1. Review the migration `20261222194000_organic_post_register`; apply it to an isolated copy first. No schema push/reset/seed on production.
2. Deploy the same reviewed code to native and workspace profiles. Keep all existing automation settings and paid ads unchanged.
3. Import the prepared Abstract observation manifest using native owner authentication after resolving each asset filename to an existing company asset ID. Retain `manual_provider_review` evidence; do not relabel it as an API sync. Existing Christmas/New Year schedules are observations of the same provider posts, never new publishing requests.
4. Verify a real command-center user can see the same record IDs and edits; test company switching and denied cross-company/view-only writes. Confirm errors/stale warnings reach the command-center marketing view.

## Still required for actual provider automation

The register and UI do not yet poll Meta, LinkedIn or TikTok. Each provider needs supported, approved read access, verified account/page binding, provider IDs for the existing schedules, and a reconciliation adapter. Some native scheduled posts may not be discoverable with the current API permissions. Report that limitation instead of recreating them. Adapters must run only in the native worker, never in both deployments. Do not add cron jobs until provider access, idempotency and failure handling are verified. A future internal adapter may record `provider_api` evidence; the browser import API explicitly rejects that claim.

TikTok is logged out at the last live check; its three reels and two greetings remain unscheduled. Do not create them under Bankable. IGF Ventures must provide its live URL, current proxy mapping and release identifiers. Exchange any existing server-only connection settings through deployment secret storage, not chat or public source control.

## Acceptance

Read-only test: existing post appears once in both systems, caption and program match, UTC schedule displays correctly in New York, provider status/source and last-check time are visible, disconnected/stale state produces an alert, and paid-ad/publishing settings do not change. Until these checks and the provider adapters pass, describe this as a prepared integration rather than automatic end-to-end syncing.
