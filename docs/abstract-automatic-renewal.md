# Abstract reporting access renewal

The existing 15-minute connection monitor renews Abstract's authorized Meta system-user token. The first monitor run checks provider renewal support; subsequent renewals start seven days before expiry. Failed renewals keep the working access and dated reports, retry after one day and create one durable owner warning. Expired or revoked access requires reconnection. No scopes or company bindings may change during renewal. Only Abstract is enabled; other companies retain their existing behavior.

Meta's documented 60-day system-user refresh endpoint is used, with encrypted credential storage and revision checks protecting concurrent disconnects and manual rotations. Provider URLs and raw errors must never be logged. No posting or messaging permission is requested. No database migration is required.

TikTok's existing refresh-token flow now renews within 45 minutes of access expiry, ahead of the 15-minute check interval. Tokens remain encrypted; the stored refresh token is replaced with the provider's returned token. A revoked or expired refresh grant still needs owner authorization. Sandbox data remains labeled and cannot reconcile production schedules.

Reference: https://developers.facebook.com/docs/business-management-apis/system-users/install-apps-and-generate-tokens

Validation: provider fixtures cover unchanged permissions, exact assets, backoff, secret-bearing failures, malformed responses and revoked access. The live monitor must be checked after deployment. No posts, schedules, ads or messaging campaigns are launched by this job.
