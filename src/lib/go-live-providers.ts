import { mailboxBelongsToCompany, smsRegistrationState, uniqueCompanyNumber, type ReadinessCheck, type NumberAssignment } from "@/lib/go-live";
import { emailProviderName, resolveCompanyCampaign } from "@/lib/providers/email";
import { sendingEnabled, sendingEntityEnabled, sendingChannelEnabled } from "@/lib/dispatch-scheduler";
import { inboxSendingDisabledReason } from "@/lib/inbox-service";
import type { Brand, Reply } from "@/lib/types";

type JsonRow = Record<string, unknown>;
type SenderCompany = Pick<Brand, "id" | "domain" | "phoneNumbers">;
class ProviderReadError extends Error {
  constructor(readonly status: number) {
    super(status === 404 ? "not_found" : "provider_unavailable");
  }
}
// Never surface fetch URLs, credentials or provider response bodies in readiness.
function emailReadFailure(error: unknown): string {
  if (error instanceof ProviderReadError) {
    const action = error.status === 401 || error.status === 403
      ? "Smartlead rejected API access. Review the active API key and its permissions."
      : error.status === 404 ? "Smartlead could not find this company's mapped campaign or reporting endpoint. Review the campaign mapping."
      : error.status === 429 ? "Smartlead is rate limiting requests. Try the check again later."
      : "Smartlead did not complete the request. Try the check again later.";
    return `${action} (HTTP ${error.status})`;
  }
  return "The provider could not be reached or returned an unreadable response. Try the check again later.";
}
async function read(url: string, key?: string): Promise<JsonRow> {
  const response = await fetch(url, { headers: key ? { Authorization: `Bearer ${key}` } : undefined, cache: "no-store", signal: AbortSignal.timeout(10000) });
  if (!response.ok) throw new ProviderReadError(response.status);
  return response.json();
}
function gate(brand: SenderCompany, channel: "email" | "sms"): ReadinessCheck {
  const enabled = sendingEnabled() && sendingEntityEnabled(brand.id) && sendingChannelEnabled(channel);
  return { id: `${channel}-switch`, title: `${channel === "sms" ? "Text" : "Email"} campaign sending`, state: enabled ? "active" : "inactive", detail: enabled ? "Enabled for this company. Campaigns still require your Launch or an approved calendar date." : "Sending is switched off for this company or channel. Saved campaigns do not activate this switch." };
}
function replyGate(brand: SenderCompany, channel: "email" | "sms"): ReadinessCheck {
  const disabled = inboxSendingDisabledReason({ brandId: brand.id, channel, from: "" } as Reply);
  return { id: `${channel}-replies`, title: `${channel === "sms" ? "Text" : "Email"} inbox replies`, state: disabled ? "inactive" : "active", detail: disabled || "Reply controls are enabled. Each conversation still requires a valid receiving identity and no opt-out.", href: `/inbox?entity=${encodeURIComponent(brand.id)}&channel=${channel}`, linkLabel: "Open inbox" };
}

export async function companySmsReadiness(brand: SenderCompany, allBrands: SenderCompany[]): Promise<ReadinessCheck[]> {
  const number = brand.phoneNumbers[0];
  const checks: ReadinessCheck[] = [gate(brand, "sms"), replyGate(brand, "sms")];
  const key = process.env.TELNYX_API_KEY?.trim();
  const sender: ReadinessCheck = { id: "sms-sender", title: "Texting number & carrier registration", state: "not_connected", detail: "Add this company's own texting number, then assign it to its approved registration.", href: `/company-setup?entity=${encodeURIComponent(brand.id)}#sms`, linkLabel: "Review text setup" };
  if (!number) return [sender, ...checks];
  sender.detail = `${number} — carrier registration has not been checked.`;
  if (!uniqueCompanyNumber(number, allBrands.filter(b => b.id !== brand.id).map(b => b.phoneNumbers))) return [{ ...sender, state: "needs_attention", detail: "This number is also assigned to another company in Lead Suite. Configure a separate sender before sending." }, ...checks];
  if (!key) return [{ ...sender, detail: `${number} is saved, but the messaging provider connection is missing.` }, ...checks];
  try {
    const raw = await read(`https://api.telnyx.com/v2/10dlc/phoneNumberCampaign/${encodeURIComponent(number.startsWith("+") ? number : `+1${number.replace(/\D/g, "").replace(/^1(?=\d{10}$)/, "")}`)}`, key);
    const assignment = (raw.data || raw) as JsonRow & NumberAssignment;
    const id = assignment.telnyxCampaignId || assignment.campaignId;
    if (typeof id !== "string" || !id) throw new Error("not_found");
    const result = await read(`https://api.telnyx.com/v2/10dlc/campaign/${encodeURIComponent(id)}`, key);
    const campaign = (result.data || result) as { status?: string; campaignStatus?: string; tcrCampaignId?: string };
    sender.state = smsRegistrationState(campaign, assignment);
    const mappingLabel = (value: string) => /FAIL|REJECT/i.test(value) ? "needs attention" : /PENDING/i.test(value) ? "pending" : value === "ADDED" || value === "ASSIGNED" ? "ready" : "not confirmed";
    const mappings = [assignment.attNumberMappingStatus && `AT&T: ${mappingLabel(assignment.attNumberMappingStatus)}`, assignment.tmobileNumberMappingStatus && `T-Mobile: ${mappingLabel(assignment.tmobileNumberMappingStatus)}`, assignment.nonTmobileNumberMappingStatus && `Other carriers: ${mappingLabel(assignment.nonTmobileNumberMappingStatus)}`].filter(Boolean).join(" · ");
    sender.detail = `${number} · Registration ${campaign.tcrCampaignId || ""}: ${campaign.campaignStatus === "MNO_PROVISIONED" ? "carrier approved" : "approval not confirmed"} · Number assignment: ${assignment.assignmentStatus === "ASSIGNED" ? "complete" : "not complete"}${mappings ? ` · ${mappings}` : ""}.`;
  } catch (error) {
    sender.state = error instanceof Error && error.message === "not_found" ? "not_connected" : "needs_attention";
    sender.detail = sender.state === "not_connected" ? `${number} has no confirmed assignment to an approved registration. A shared messaging profile alone is insufficient.` : `${number}: the live carrier check could not be completed. Refresh or review the provider account.`;
  }
  return [sender, ...checks];
}

export async function companyEmailReadiness(brand: SenderCompany): Promise<ReadinessCheck[]> {
  // Always emit a tracking result: omitting it on a failed check leaves an old
  // healthy monitor event in place even though access can no longer be verified.
  const tracking: ReadinessCheck = { id: "email-tracking", title: "Email reply tracking", state: "not_connected", detail: "No company email provider is connected; reply tracking has not been verified." };
  const checks = [gate(brand, "email"), replyGate(brand, "email"), tracking];
  const sender: ReadinessCheck = { id: "email-sender", title: "Company email sender", state: "not_connected", detail: "No separate provider campaign is mapped for this company. Another company's connected mailbox does not activate this one.", href: `/company-setup?entity=${encodeURIComponent(brand.id)}#email`, linkLabel: "Review email setup" };
  const provider = emailProviderName();
  if (provider === "mock") return [sender, ...checks];
  let id: string | undefined;
  try { id = resolveCompanyCampaign(provider === "smartlead" ? "SMARTLEAD" : "INSTANTLY", brand.id); }
  catch { return [{ ...sender, state: "needs_attention", detail: "The provider campaign mapping is duplicated across companies. Give this company its own mapping." }, ...checks]; }
  if (!id) return [sender, ...checks];
  tracking.state = "pending";
  tracking.detail = "A provider campaign is mapped. Mailbox reply access and the CRM webhook still need confirmation.";
  if (provider !== "smartlead") return [{ ...sender, state: "pending", detail: "A separate provider campaign is mapped. Mailbox and reply verification still need review." }, ...checks];
  const key = process.env.SMARTLEAD_API_KEY?.trim();
  if (!key) return [sender, ...checks];
  try {
    const root = `https://server.smartlead.ai/api/v1/campaigns/${encodeURIComponent(id)}`;
    const [accountCheck, hookCheck] = await Promise.allSettled([read(`${root}/email-accounts?api_key=${encodeURIComponent(key)}`), read(`${root}/webhooks?api_key=${encodeURIComponent(key)}`)]);
    const accounts = accountCheck.status === "fulfilled" ? accountCheck.value : {};
    const hooks = hookCheck.status === "fulfilled" ? hookCheck.value : {};
    const rows: JsonRow[] = Array.isArray(accounts) ? accounts : Array.isArray(accounts.data) ? accounts.data : [];
    const own = rows.filter(a => mailboxBelongsToCompany(a.from_email, brand.domain));
    const connected = own.some(a => a.is_smtp_success === true || a.is_smtp_success === 1);
    sender.state = connected ? "active" : "needs_attention";
    sender.detail = accountCheck.status === "rejected" ? emailReadFailure(accountCheck.reason) : own.length ? `${own.map(a => String(a.from_email)).join(", ")} · ${connected ? "Sending mailbox connection verified by Smartlead." : "Smartlead has not confirmed the sending mailbox connection."}` : "The mapped provider campaign has no confirmed sender matching this company's domain. Review the mailbox assignment.";
    const hookRows: JsonRow[] = Array.isArray(hooks) ? hooks : Array.isArray(hooks.data) ? hooks.data : [];
    const endpointOk = hookRows.some(h => { try { const url = new URL(String(h.webhook_url)); return Boolean(process.env.EMAIL_WEBHOOK_SECRET?.trim()) && url.origin === process.env.PUBLIC_APP_URL?.replace(/\/$/, "") && url.pathname === "/api/webhooks/email" && url.searchParams.get("token") === process.env.EMAIL_WEBHOOK_SECRET?.trim(); } catch { return false; } });
    const imapOk = own.some(a => a.is_imap_success === true || a.is_imap_success === 1);
    tracking.state = imapOk && endpointOk ? "active" : "pending";
    tracking.detail = imapOk && endpointOk ? "Smartlead confirms mailbox access and a matching CRM reply webhook. A live reply test confirms end-to-end delivery." : accountCheck.status === "rejected" ? `Mailbox reply access is not confirmed. ${emailReadFailure(accountCheck.reason)}` : hookCheck.status === "rejected" ? `The CRM reply webhook is not confirmed. ${emailReadFailure(hookCheck.reason)}` : "Mailbox reply access or the CRM reply webhook still needs confirmation.";
  } catch { sender.state = "needs_attention"; sender.detail = "This company's live mailbox check could not be completed. Refresh or review its provider account."; }
  return [sender, ...checks];
}
