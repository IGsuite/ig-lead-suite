# Abstract application progress connection

The WordPress plugin exposes only application references, financing program, stage,
submission/update timestamps, test marker and notification receipt state. It never
exports contacts, addresses, amounts, credit information, documents, account or
invitation tokens. WordPress remains the authoritative application store. Marketing
reads it on opening Applications or pressing Refresh; it does not copy applications
to the shared marketing lead pool or enroll them in campaigns.

## Activation

1. The server-only `ABSTRACT_APPLICATIONS_SIGNING_KEY` is a dedicated RSA private
   key on native Lead Suite and the protected Command Center workspace deployment.
   Its matching public verification key is packaged in the WordPress plugin. The
   key grants only this feed, not WordPress login, database or document access.
2. Install and activate the reviewed plugin ZIP in Abstract WordPress after the
   owner's action-time approval for the new integration access.
3. Open Client Suite > Marketing connection. Send the one-time ACG-10211 test
   notification to info@abstractcapitalgroup.com.
4. Verify ACG-10211 through Command Center > Marketing > Abstract > Applications.
   Check the destination inbox independently; `queued` is mail-service acceptance,
   not proof of delivery. Check Ahava/cross-company and unsigned requests are denied.
5. Public portal/account invitations and campaign sending remain unchanged.

## Request security

GET `/wp-json/igf-marketing/v1/applications?page=1` uses RSA-SHA256 signature headers
`x-igf-time` and `x-igf-signature`. Signing text is exactly:

```
GET
/igf-marketing/v1/applications
abstract
UNIX_TIMESTAMP_SECONDS
PAGE
```

WordPress accepts timestamps within 60 seconds, pages 1–10000, at most 50 records
per page. No cache or redirects. Lead Suite validates and projects the response;
its operational session and Abstract company ACL are checked before requesting it.
Both Command Center bridge allowlists already permit `/alerts/applications` and
`/api/alerts/applications`; no broader proxy or public endpoint access is added.

## Notifications

New non-test `_suite_application_submitted` metadata queues one WordPress cron
notification. The email includes only the reference and the Command Center URL.
It uses the existing configured WordPress mail transport. Existing submissions
are visible but are not retroactively emailed. Test ACG-10211 has an explicit
admin-only, nonce-protected one-time test action.

An atomic per-application option lock prevents duplicate emails from repeated hooks.
State is marked `uncertain` before mail submission, `queued` on transport acceptance,
and `failed` on rejection. There are no blind retries after an uncertain send;
review the inbox/transport log before any administrator recovery. WP cron delivery
requires site traffic or the host scheduler; this integration does not provision
an external scheduler. Requests to the feed perform no writes or sends.

## Rollback

Deactivate IGF Abstract Marketing Applications to immediately revoke the feed and
future notification hook. Existing private applications and documents are unaffected.
Remove the dedicated signing environment variable and redeploy the two suite builds
if retiring the integration. Outstanding WP cron events do nothing while the plugin
is inactive; review/remove those events if permanently retiring it.
