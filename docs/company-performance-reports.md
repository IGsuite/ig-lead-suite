# Company performance reports

The `/reports` entry now opens a light dashboard inspired by the owner's reference. It uses every accessible company's existing program/service catalog, not a finance-only taxonomy. Company, program, message campaign, channel and New York date filters apply to email/SMS activity. The existing detailed reporting and cost-entry tools remain under Detailed reports & costs, with their original independent filters.

The read-only dashboard includes colored activity cards, daily/weekly/monthly SVG trends with line and bar options and a tabular alternative, circle/bar channel and reply breakdowns, campaign/company/program comparisons, filtered CSV export, responding-contact drill-down and saved provider connection/report links. Each lead detail page includes campaign outcomes and a dated send/reply timeline. Reply-only campaigns are included on that page, even where a send event is absent. No send, schedule, budget, campaign-state, provider-credential, publication or integration-write endpoint is called by the new components.

## Metric definitions

- Sends are distinct recorded `LeadSendEvent` identities, not proven provider deliveries. Replies are distinct reply identities; interested/responding contacts are deduplicated by company + lead. Campaign comparison totals are per campaign, so a person in multiple campaigns can appear more than once when those rows are summed.
- Replies are counted by their own creation time, not as a send-cohort conversion rate. No reply rate is manufactured from mismatched date cohorts.
- Program tags are the saved canonical campaign tags. Missing tags show General / unassigned. Multi-program campaign rows remain combined; their sends are not multiplied across separate programs. Names and copy are not parsed to guess tags.
- Company-assigned ledger spend is date-filtered and excludes shared overhead. Program/campaign cost is unavailable until explicit cost attribution exists. Empty ledger totals are recorded ledger totals, not proof of zero provider charges.
- New York dates are inclusive. Impossible/reversed dates and ranges over 366 days are rejected.
- The Neon platform payload currently caps send history at 20,000 records. An API coverage marker is set before company scoping so smaller company payloads still show the incomplete-history notice. This is an explicit limitation, not an exact all-history analytics service.

## Remaining data connections

Website application/creative/lead attribution has not been implemented by this change. The existing private WordPress metadata feed does not expose a CRM lead/campaign correlation; do not guess links from matching totals or mark a reply as an application. Applications, qualified outcomes and funded outcomes are shown as unavailable here.

Meta, TikTok and Google retain their existing dated reporting surfaces and access checks. Their account-level numbers are not combined with email/SMS sends or assigned to a creative/program. Organic post-level reports, LinkedIn analytics, creative variant IDs and end-to-end application conversion links remain future integration work. A saved social plan/profile URL does not certify a working reporting connection.

## Validation

Nine reporting tests cover calendar week/month grouping (including partial periods, year boundaries and daylight-saving dates), entity/campaign/channel/program isolation, exact New York date boundaries, invalid dates, event deduplication, contact counts, grouped programs, costs, reply-only lead timelines and the history limit. The full 134-test suite passes. Type checking and targeted ESLint pass. Next.js and its ESLint configuration are patched from 16.4.0 to 16.4.6 to address the existing Next.js advisories before release. Other pre-existing dependency advisories are outside this reporting change.

No ads or campaigns are activated by this change. Production release is authorized by the owner after preview review. The calendar and autopilot switches were confirmed off and no active message campaigns or social plans were present before release.

## Hosted preview validation

An expired preview database connection prevented sign-in before password validation. The owner approved a separate Neon data branch and its branch-scoped Vercel connection. Production data was not modified by the repair. The reporting preview explicitly disables message sending and inbox replies. Its database is a point-in-time test copy, not a live reporting feed.

Authenticated browser checks covered company-specific program catalogs (including orthodontic services), company/program/channel/campaign filtering, invalid date ranges, campaign CSV download/readback, grouped comparisons, campaign-to-contact drill-down, individual lead outcomes and activity timeline, social connection/error states, and existing detailed reports/cost tools. Dashboard totals were independently matched to the isolated database for the same New York date range. Application attribution remains unavailable and no account-level social totals are guessed into program results.

The hosted visual check exposed the project's Tailwind Turbopack loader not exporting CSS-module class mappings. Dashboard styling now uses explicitly prefixed global classes. Local color variables keep the inherited detailed-report tools readable even when the surrounding application uses dark mode.

## Time views

Date shortcuts select 30 days, 90 days or the last 12 calendar months through today. Weekly buckets start Monday. All chart views preserve the selected inclusive New York date range and disclose partial first/last periods. Sends and replies are separate selectable measures, with zero-activity periods retained. Circle charts sum recorded events; empty charts use a neutral ring and never imply activity.
