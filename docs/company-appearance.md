# Shared company appearance

Lead Suite's owner, member and setup users share one company appearance provider. It uses the website-reviewed Command Center palettes copied from `igfventures/igf-command-center` release c0a9b4b (December 22, 2026). Palette values and logos are presentation data; server authorization and all provider/send behavior are unchanged.

Company color is the default for a browser without a saved choice. White, Charcoal, Dark and Follow device remain personal choices. The embedded build uses the Command Center's existing `igf-display-theme` storage key on its origin; standalone Lead Suite keeps `ig-lead-suite-theme`. Cross-origin preferences are independent. Charcoal is neutral gray, while TYH and Take More use their brand's dark canvas in Company color. Bankable uses white space with navy accents.

The existing public session limits which company identity can be shown. An embedded workspace always uses its assigned company, and a shared workspace remains neutral. Native company filters register their actual selection for Inbox, campaigns and campaign creation/calendar, marketing calendar, social/ads, channel reporting/connections, results, company setup and entity details. The sidebar preserves entity and brandId parameters on company-aware routes. Aggregate dashboard, shared leads and global administration stay neutral unless the server session is already fixed to one company.

Brand tokens are placed on the document root so dialog and select portals inherit them too. Local logos live under `/email-assets/company-logos/`, an existing permitted asset route in the embedded workspace. Existing loading panels use the selected company's mark and respect reduced motion.

Validation must check owner and assigned member behavior, aggregate neutral views, company filter changes, light/charcoal/company options, logos, sidebar continuity and loading states. No access grant, invitation, provider activation, message, campaign launch or public booking is part of this UI release.
