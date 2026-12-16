# Business consolidation

Completed bulk imports use the existing signed `lead-imports` queue to consolidate clear pending matches in transactions of 50. The owner can use **Combine clear matches** to process earlier uploads or resume an interrupted queue. A persisted per-job cursor and the shared import advisory lock make retries idempotent. A completed scan can be explicitly restarted; unresolved rows are retained.

One unique existing target is required. A matching valid EIN, normalized exact business name (at least four characters), or shared contact with compatible business details can establish a match. Conflicting EINs, conflicting addresses without an EIN match, different known business names without an EIN match, multiple existing candidates, and merely similar names/addresses remain pending. If an existing record lacks an EIN and pending uploads propose different EINs, all such proposals stay pending.

No existing Lead is deleted. Populated primary contact details, campaign history, original source, existing verification and SMS consent remain unchanged. Blank contact and business fields can be filled; newly filled contact fields receive local format checks. Distinct additional contacts with acceptable local format are saved in `Lead.additionalContacts`, displayed on the lead profile, searchable, and considered by later imports. Additional contacts are not automatically used for sending. Suppression can be added, never removed. Incoming rows, before/after changes, target ID, actor and resolution time remain in the private duplicate review audit; source-file membership is retained.

Schema migration: `20261216140000_business_consolidation`. Apply before deploying the new Prisma client. Native lead pool only: existing owner-only review access and company boundaries are unchanged. Do not deploy native scheduler/queue configuration to the protected Marketing workspace project.

Validation: PGlite executes the complete migration history and exercises primary/history preservation, multiple supplemental contacts, opt-outs, conflicting and missing EINs, future uploads, alternate-contact search, environment isolation, batches over 50 and redelivery.
