# Command Center Marketing integration

The integration serves this existing UI beneath `/marketing/workspace` through Command Center's authenticated proxy. Use a separate build, leaving the standalone deployment and provider callbacks unchanged.

The workspace opens as a full page on Command Center's own origin instead of an iframe, so hosted Preview frame restrictions cannot block the nested application. In integration builds the header includes a link to `/#marketing` to return to Command Center Marketing and choose another company. Native standalone builds do not show this link. Existing security headers and authentication remain unchanged.

Integration build settings:

```dotenv
NEXT_PUBLIC_WORKSPACE_BASE=/marketing/workspace
COMMAND_CENTER_ONLY=true
LEAD_SUITE_WORKSPACE_KEY=<dedicated random key, at least 32 characters>
DATABASE_URL=<the intended Lead Suite database>
```

Command Center needs the same dedicated key and `LEAD_SUITE_WORKSPACE_ORIGIN` pointing at this integration build's HTTPS origin. These settings are opt-in. Never put the key in a public environment variable or reuse an authentication secret.

Deploy this dedicated service using `vercel.workspace.json` as its Vercel configuration (for example, CLI `--local-config vercel.workspace.json`). Do not use the standalone `vercel.json`: its cron and queue triggers would duplicate existing automation. The dedicated configuration has no cron jobs or queue triggers. Preserve the standalone deployment and its existing automation.

Integration startup requires an existing database at the supported store version. It fails closed if settings are missing or outdated, rejects demo replacement, and never bootstraps or synchronizes standalone user accounts. Do not run database seed, push, or reset commands against production for this integration.

Read-only production inspection on December 8, 2026 found Neon project `wild-darkness-90866657` (`signaldesk`), primary branch `br-wild-snow-b4sje3ry`, database `neondb`: seven companies, 68,825 leads, 38 campaigns, 26 replies, and store version 14. All 21 expected application tables exist. This verifies database availability; deployment environment access must still confirm the service uses this exact target. No production records were changed.

Release checks: verify the intended Vercel project/team and GoDaddy application, configure server-only bridge settings, deploy the dedicated service without background automation, then publish the Command Center integration. Verify real Command Center login and MFA, Abstract-to-Ahava switching, assigned-company access, direct-access rejection and view-only write rejection. Do not send campaigns as a deployment test. Roll back by removing the Command Center workspace origin/key and restoring its prior release; production records need no rollback because installation does not migrate or seed them. Never connect the synthetic preview identity selector to production data.

The proxy provides a short-lived, signed, method/path-bound grant after rechecking the Command Center account, department, company and work/view permissions. Integration mode rejects direct access without a valid grant, even if a native Lead Suite cookie exists. Company workspaces use member ACLs, including for the owner. Shared leads and pool changes require the owner's separate shared view. Company contacts must have recorded offers, conversions, replies or sends for that company. Shared purchase information, other-company touches and consent, pool totals, uploads and provider spend are excluded. Company totals are queried independently of the contact context used by the browser.

The existing global opt-out and dispatch eligibility rules remain in the store. Company staff may plan and approve their company calendar entries; enabling/disabling global calendar sending remains an owner control. Sign-in, user administration, account vaults, provider callbacks and schedulers are outside the proxy surface.

`suiteFetch` adds the build's base path only for browser API requests; Next Link handles its own base path. Native downloads and the Blob upload handler use `suiteUrl`. Existing public campaign artwork continues to use the standalone public asset origin so recipients do not need a Command Center session.

For a local private preview, `scripts/preview-workspace-database.ts` starts a disposable, seeded PGlite database on loopback port 55432. The companion Command Center checkout contains the preview shell and repeatable HTTP verification script. Set `DATABASE_POOL_MAX=1` for this single-connection database and `SENDING_ENABLED=false`; configure no external database or provider credentials. Build with `npm run build`, then run `npm run start -- --hostname 127.0.0.1` on 43123. The proxy supports production HTTP traffic, not Next development hot-reload WebSockets.

Tests: `npm test`, `npm run typecheck`, and `npm run build`. The workspace tests check grant validation, company data isolation, shared-contact redaction and preservation of the source records. Real sign-in and real provider delivery need a configured staging environment before production deployment.

### One application release, two deployment profiles

The standalone and embedded services must be built from the same reviewed application release. `/api/release` identifies the standalone release; authenticated `/api/providers/status` identifies the embedded release. Both must use the same production `DATABASE_URL`. The embedded service retains its signed grants, company ACLs, base path and no automation profile (`vercel.workspace.json`). The standalone profile (`vercel.standalone.json`, also used by the default `vercel.json`) runs connection-health checks every 15 minutes and a campaign-dispatch wake every minute, with the `campaign-dispatch` queue consumer registered only on this native service. The cron is a recovery heartbeat; the queue handler uses the existing database lease, approved calendar windows and recipient outbox to prevent overlapping sends. The embedded profile has no automation. Provider callbacks retain the standalone origin.

The root `vercel.json` defaults to the standalone scheduler profile. A dedicated workspace deployment uses the same release with only that file replaced by `vercel.workspace.json`. Record the shared release and both commit/deployment IDs. Do not move the vault key or native login secrets into the embedded service. Owner setup links in Go live deliberately open the existing standalone company setup in a new tab; staff see an owner-review prompt instead of a broken or unauthorized vault page. Native and Command Center logins remain separate.

Acceptance covers matching release, shared database configuration, the same campaign/creative/calendar IDs, Abstract/Ahava isolation, rejected view-only writes and unsigned workspace access, callback authentication, no campaign launches, and a bounded health-only scheduler. WordPress application handoff, live provider authorization, import storage/queue readiness and notification delivery remain separate tests; matching releases cannot establish those connections.
