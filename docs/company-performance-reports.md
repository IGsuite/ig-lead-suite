# Company performance reports

The `/reports` entry now opens a light dashboard inspired by the owner's reference. It uses every accessible company's existing program/service catalog, not a finance-only taxonomy. Company, program, message campaign, channel and New York date filters apply to email/SMS activity. The existing detailed reporting and cost-entry tools remain under Detailed reports & costs, with their original independent filters.

The read-only dashboard includes activity cards, an accessible SVG trend with a tabular alternative, campaign/company/program comparisons, filtered CSV export, responding-contact drill-down and saved provider connection/report links. Each lead detail page includes campaign outcomes and a dated send/reply timeline. Reply-only campaigns are included on that page, even where a send event is absent. No send, schedule, budget, campaign-state, provider-credential, publication or integration-write endpoint is called by the new components.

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

Six new tests cover entity/campaign/channel/program isolation, exact New York date boundaries, invalid dates, event deduplication, contact counts, grouped programs, costs, reply-only lead timelines and the history limit. The full 131-test suite passes. Type checking and targeted ESLint pass. The production compilation succeeded but the CLI also flagged the installed Next.js version with a security advisory; address that separately before production promotion.

No ads or campaigns were activated during implementation. Production deployment remains separate from the code/preview review.
