# Abstract Marketing AI Studio

Open Marketing AI Studio at `/social/studio` in Lead Suite or the existing Command Center Marketing workspace. This first release supports Abstract only and uses the existing company login and appearance settings.

## Workflow

1. A company writer creates a draft, optionally asks AI for three concepts, edits the caption/script/visual direction, selects existing Abstract media, and proposes a time.
2. Save, then submit to the owner. The owner sees a pending item in the Studio and the existing notification bell.
3. The owner approves the exact content version or requests changes with feedback.
4. Only the owner can add that approved version to the planning calendar. Editing any content, media selection or date removes approval and the planned date and requires submission again.

Staff cannot approve or plan, even by sending those actions directly to the API. Company and owner authority come from the signed session, never request fields. Embedded staff retain their existing read/write permission. No shared owner credentials or new staff password is required.

## Scope and limitations

The AI uses the existing server-side creative AI configuration. It receives the brief and recent draft titles, not leads, email messages or customer records. Requests reserve a usage slot transactionally and are limited to 20 per actor per hour. Missing AI configuration or provider failure leaves manual drafting available and does not generate pretend results.

The Studio produces captions, reel scripts, shot directions and a downloadable branded SVG headline card. Existing Abstract image/video assets can be previewed and selected. It does not render finished videos, upload new footage, or automatically post. The current social provider connections are reporting connections; a planned Studio entry is explicitly not provider-scheduled or confirmed published. Existing provider schedules and the OrganicPost observation register remain separate.

## Persistence and deployment

Migration `20261223170000_marketing_studio` adds `MarketingStudioDraft` and `MarketingStudioEvent` with company indexes, versioned approvals and an audit trail. It does not alter campaigns, contacts, provider tokens or existing post records. Test the checked-in migration on a branch of production, then deploy it with Prisma migration history before enabling the UI in production. The native and embedded deployment branches must both receive the same source files while preserving their own Vercel configuration.

All Studio APIs require a valid Abstract company session, including in local configurations where other APIs allow open development access. Writes check same-origin/authorized embedded-origin requests and strictly parse commands. Mutations use a database transaction and revision compare-and-set; stale reviews and edits cannot overwrite each other. The database additionally rejects approval/version mismatches and planned rows without approval. Asset selection is checked against Abstract's own media library.

Routes nest under existing permitted workspace surfaces: `/social/studio` and `/api/creatives/studio/*`. The narrow native readiness bridge is unchanged. Drafts and audit records remain in the private database; no user content or credentials belong in public source control.

## Validation

`tests/marketing-studio.test.ts` covers staff/owner authority, company isolation, strict command input, read-only grants, stale revisions, approval invalidation, submission completeness, future dates and the additive SQL constraints. Run `npm test`, `npm run typecheck` and `npm run build`. Verify save/submit/review/calendar through both native and embedded production routes after deployment. Alina's actual personal login should be verified by Alina when available; owner-side profile inspection is not an impersonated login test.
