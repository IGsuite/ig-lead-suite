# Abstract direct TikTok reporting

The native service owns this connection. The company is fixed to `abstract`, the expected TikTok profile to `abstractcapitalgroup`, and the production app to Abstract's registered client key. An owner must save the app's client key/secret in the native reporting setup and separately authorize only `user.info.basic`, `user.info.profile`, `user.info.stats`, and `video.list`. No publishing, editing, deletion, messaging or advertising API is called.

Callback: `https://www.igleadsuite.com/api/integrations/tiktok-direct/callback`

The existing account vault encrypts app credentials, user access tokens and rotating refresh tokens with company/item context. The authorization state cookie is encrypted, short-lived, HttpOnly, SameSite=Lax, and bound to the owner and connection revision. Callback processing checks the exact company username and application-scoped user ID before accepting authorization. A changed connection invalidates in-flight callbacks.

The existing 15-minute connection monitor invokes the direct read behind a bounded database lease. Tokens refresh before expiry; a returned refresh token replaces its predecessor. Compare-and-swap checks prevent concurrent configuration changes from being overwritten. A direct failure does not stop monitoring unrelated connections.

`TiktokOrganicSnapshot` contains an explicit secret-free report projection. Company-scoped staff and the embedded Command Center can read this projection through the existing TikTok reporting endpoint with `source=direct`. Configuration and authorization writes reject workspace sessions and require native company-owner access. No vault key is added to the embedded deployment.

Recent public videos plus up to 100 tracked IDs are queried with bounded responses. Counters absent from TikTok stay unavailable. Additional history is labeled bounded. An exact tracked video ID in the verified public-video list can update its saved observation to published. Query-only, missing, private, pending, cancelled and test-mode records cannot create publication confirmations or invented failure states. TikTok's Display API does not inspect Studio's pending native queue; retain the original manual schedule evidence until public publication is confirmed.

Sandbox reports are labeled test data and never reconcile production schedules. Production app approval and owner OAuth are required before claiming automatic production reporting works. The app review requires a real sandbox end-to-end demonstration; do not upload a simulated successful integration. Existing Windsor account totals remain separate and can be inspected under the legacy section.

Migration: `20261223042000_tiktok_organic_snapshot`. This adds one empty table and does not modify leads, campaigns, email data, existing social observations or provider posts.

References: [Login Kit web](https://developers.tiktok.com/docs/en/login-kit-web), [user access tokens](https://developers.tiktok.com/docs/en/oauth-user-access-token-management), [list videos](https://developers.tiktok.com/docs/en/tiktok-api-v2-video-list), [query videos](https://developers.tiktok.com/docs/en/tiktok-api-v2-video-query).
