import { emailAddress, mailboxMatchesBrand, phoneIdentity } from "@/lib/reply-routing";
import type { Brand, Reply } from "@/lib/types";
import addressparser from 'nodemailer/lib/addressparser';

type Fields = Record<string, unknown>;
const obj = (value: unknown): Fields => value && typeof value === "object" ? value as Fields : {};
const text = (value: unknown): string => typeof value === "string" || typeof value === "number" ? String(value) : "";

/** Parse provider display-name/quoted headers without dropping additional recipients. */
function headerAddresses(value:unknown):string[]|null{
  if(Array.isArray(value)){
    if(!value.length||value.length>50)return null;
    const parts=value.map(headerAddresses);return parts.some(p=>!p)?null:parts.flatMap(p=>p!);
  }
  if(typeof value!=='string'||!value.trim()||value.length>4096)return null;
  const parsed=addressparser(value,{flatten:true});
  if(!parsed.length||parsed.length>50||parsed.some(p=>!p.address))return null;
  return parsed.map(p=>emailAddress(p.address));
}
const singleHeader=(value:unknown)=>{const addresses=headerAddresses(value);return addresses?.length===1?addresses[0]:'';};

export class InboxProviderError extends Error {
  constructor(message: string, public uncertain = false) { super(message); }
}

/** Only our controlled provider errors may be shown; raw fetch/parser errors can contain private URLs. */
export function emailHistoryFailureMessage(error:unknown){
  const reason=error instanceof InboxProviderError?` ${error.message}`:'';
  return `Original formatted history could not be verified.${reason} Saved conversation text is shown below; images and attachments may be missing.`;
}

async function smartlead(path: string): Promise<Fields> {
  const key = process.env.SMARTLEAD_API_KEY?.trim();
  if (!key) throw new InboxProviderError("Email replies are not configured on this server");
  let response: Response;
  try { response = await fetch(`https://server.smartlead.ai/api/v1${path}${path.includes("?") ? "&" : "?"}api_key=${encodeURIComponent(key)}`,
    { cache: "no-store", redirect:'error', signal: AbortSignal.timeout(15_000) }); }
  catch { throw new InboxProviderError("Could not load the email conversation. Please try again."); }
  if (!response.ok) throw new InboxProviderError(`Email conversation lookup failed (${response.status})`);
  if(Number(response.headers.get('content-length')||0)>6*1024*1024)throw new InboxProviderError('Email history exceeds the supported display size.');
  const reader=response.body?.getReader();if(!reader)throw new InboxProviderError('Email history unavailable.');
  const chunks:Uint8Array[]=[];let size=0;
  for(;;){const part=await reader.read();if(part.done)break;size+=part.value.length;if(size>6*1024*1024){await reader.cancel();throw new InboxProviderError('Email history exceeds the supported display size.');}chunks.push(part.value);}
  return obj(JSON.parse(Buffer.concat(chunks).toString('utf8')));
}

/** Resolve a real thread; never substitute a new campaign send or another brand's mailbox. */
async function verifiedEmailHistory(reply: Reply, brand: Brand, markup=false) {
  const context = reply.providerContext;
  const campaignId = context?.campaignId || process.env[`SMARTLEAD_CAMPAIGN_${brand.id.toUpperCase()}`]?.trim();
  if (!campaignId || !/^\d+$/.test(campaignId)) throw new InboxProviderError("This reply has no email campaign reference. Reconnect or import its original conversation.");
  const lead = await smartlead(`/leads/?email=${encodeURIComponent(reply.from)}`);
  if (emailAddress(text(lead.email)) !== emailAddress(reply.from)) throw new InboxProviderError("The email provider could not verify this recipient");
  const membership = Array.isArray(lead.lead_campaign_data) ? lead.lead_campaign_data.map(obj) : [];
  if (!membership.some((c) => text(c.campaign_id) === campaignId)) throw new InboxProviderError("Recipient is not in the original email campaign");
  const leadId = text(lead.id);
  if (!/^\d+$/.test(leadId)) throw new InboxProviderError("Email provider lead reference is missing");
  const history = await smartlead(`/campaigns/${campaignId}/leads/${leadId}/message-history?show_plain_text_response=${markup?'false':'true'}`);
  const messages: Fields[] = (Array.isArray(history.history) ? history.history : Array.isArray(history.messages) ? history.messages : []).map(obj);
  const inbound = messages.filter((m) => ["reply", "inbound"].includes(text(m.type || m.direction).toLowerCase()));
  const latest = inbound.sort((a, b) => Date.parse(text(b.time || b.received_at || b.sent_at)) - Date.parse(text(a.time || a.received_at || a.sent_at)))[0];
  // email_stats_id is explicit; legacy Smartlead history uses numeric `id` for the stats row.
  const statsId = text(latest?.stats_id || latest?.email_stats_id || (latest && /^\d+$/.test(text(latest.id)) ? latest.id : undefined));
  if (!latest || !statsId) throw new InboxProviderError("The provider has not supplied a reply thread yet. Check that its mailbox has received the client's reply.");
  const campaignAccounts = await smartlead(`/campaigns/${campaignId}/email-accounts`);
  const accounts = (Array.isArray(campaignAccounts) ? campaignAccounts : Array.isArray(campaignAccounts.data) ? campaignAccounts.data : [] as unknown[]).map(obj);
  const recordedMailbox = singleHeader(history.from || history.from_email || history.email_account || latest.to || latest.to_email);
  if (context?.mailbox && emailAddress(context.mailbox) !== recordedMailbox) throw new InboxProviderError("The recorded mailbox does not match the provider's original sender");
  if (history.to && singleHeader(history.to) !== emailAddress(reply.from)) throw new InboxProviderError("Email conversation recipient does not match this lead");
  if (!recordedMailbox || !mailboxMatchesBrand(recordedMailbox, brand)) throw new InboxProviderError("The original sender mailbox is not assigned to this brand");
  // A campaign using multiple brands cannot safely select a sender implicitly.
  if (!accounts.length || accounts.some((a) => !mailboxMatchesBrand(text(a.from_email || a.email || a.username), brand)))
    throw new InboxProviderError("This email campaign must use mailboxes belonging to this brand only");
  if (!accounts.some((a) => emailAddress(text(a.from_email || a.email || a.username)) === recordedMailbox))
    throw new InboxProviderError("The original sender mailbox is no longer connected to the campaign");
  // Every visible message must belong to the verified mailbox/lead pair.
  const pair=new Set([recordedMailbox,emailAddress(reply.from)]);
  if(messages.some(m=>{const sender=m.from||m.from_email;if(sender&&headerAddresses(sender)?.length!==1)return true;return [sender,m.to||m.to_email].some(v=>{if(!v)return false;const addresses=headerAddresses(v);return !addresses||addresses.some(address=>!pair.has(address));});}))throw new InboxProviderError('Email history contains a different conversation identity.');
  return { campaignId, statsId, mailbox: recordedMailbox, messages };
}

export async function resolveEmailThread(reply:Reply,brand:Brand){const {campaignId,statsId,mailbox}=await verifiedEmailHistory(reply,brand);return {campaignId,statsId,mailbox};}

export type ProviderEmailMessage={id:string;from:string;to:string;subject:string;time:string;html:string;text:string;truncated:boolean;attachments:{index:number;filename:string;size:number|null;contentId?:string}[]};
export async function readEmailConversation(reply:Reply,brand:Brand):Promise<{mailbox:string;messages:ProviderEmailMessage[]}>{
 const thread=await verifiedEmailHistory(reply,brand,true);
 if(thread.messages.length>200)throw new InboxProviderError('This conversation exceeds the 200-message display limit.');
 return {mailbox:thread.mailbox,messages:thread.messages.map((m,index)=>{
  const body=text(m.email_body||m.html||m.body),plain=text(m.plain_text||m.text);
  const html=/<[a-z][^>]*>/i.test(body)?body:'';
  const attachments=Array.isArray(m.attachments)?m.attachments.slice(0,100).map((value,index)=>{const a=obj(value),contentId=text(a.content_id||a.contentId||a.cid).replace(/^<|>$/g,'').slice(0,500);return {index,filename:text(a.filename||a.file_name||a.name).slice(0,250)||'Attachment '+(index+1),size:typeof a.size==='number'?a.size:null,...(contentId?{contentId}:{})};}):[];
  return {id:text(m.message_id||m.stats_id||m.id)||String(index),from:singleHeader(m.from||m.from_email)||(['reply','inbound'].includes(text(m.type||m.direction).toLowerCase())?reply.from:thread.mailbox),to:(headerAddresses(m.to||m.to_email)||[]).join(', '),subject:text(m.subject).slice(0,998),time:text(m.time||m.received_at||m.sent_at),html:html.slice(0,512000),text:(plain||(!html?body:'')).slice(0,512000),truncated:body.length>512000||plain.length>512000,attachments};
 })};
}

export function allowedEmailAttachmentUrl(value:string){
 try{const url=new URL(value);return url.protocol==='https:'&&!url.username&&!url.password&&(!url.port||url.port==='443')&&['smartlead.ai','amazonaws.com','cloudfront.net','googleusercontent.com'].some(host=>url.hostname===host||url.hostname.endsWith('.'+host))?url:null;}catch{return null;}
}
export async function readEmailAttachment(reply:Reply,brand:Brand,messageId:string,index:number){
 const history=await verifiedEmailHistory(reply,brand,true);
 const message=history.messages.find((m,i)=>(text(m.message_id||m.stats_id||m.id)||String(i))===messageId);
 const attachment=message&&Array.isArray(message.attachments)?obj(message.attachments[index]):null;
 if(!attachment)throw new InboxProviderError('Attachment is not part of this conversation.');
 const url=allowedEmailAttachmentUrl(text(attachment.url||attachment.file_url||attachment.download_url||attachment.attachment_url));
 if(!url)throw new InboxProviderError('The provider has not supplied a supported attachment download. Open the original mailbox for this file.');
 const response=await fetch(url,{redirect:'error',cache:'no-store',signal:AbortSignal.timeout(20000)});
 if(!response.ok||Number(response.headers.get('content-length')||0)>15*1024*1024)throw new InboxProviderError('Attachment unavailable or exceeds 15 MB.');
 const reader=response.body?.getReader();if(!reader)throw new InboxProviderError('Attachment unavailable.');
 const chunks:Uint8Array[]=[];let size=0;for(;;){const next=await reader.read();if(next.done)break;size+=next.value.length;if(size>15*1024*1024){await reader.cancel();throw new InboxProviderError('Attachment exceeds 15 MB.');}chunks.push(next.value);}
 return {bytes:Buffer.concat(chunks),filename:(text(attachment.filename||attachment.file_name||attachment.name)||'attachment').replace(/[\r\n\x00-\x1f\x7f/\\]/g,'_').slice(0,250)};
}

function escapeHtml(value: string) {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/\n/g, "<br>");
}

export async function submitInboxReply(reply: Reply, brand: Brand, body: string, emailThread?: Awaited<ReturnType<typeof resolveEmailThread>>): Promise<string | undefined> {
  let url: string, headers: Record<string, string>, payload: object;
  if (reply.channel === "email") {
    const key = process.env.SMARTLEAD_API_KEY?.trim();
    if (!key || !emailThread) throw new InboxProviderError("Email replies are not configured");
    url = `https://server.smartlead.ai/api/v1/campaigns/${emailThread.campaignId}/reply-email-thread?api_key=${encodeURIComponent(key)}`;
    headers = { "Content-Type": "application/json" };
    payload = { email_stats_id: emailThread.statsId, email_body: escapeHtml(body), to_email: reply.from, add_signature: true };
  } else {
    const key = process.env.TELNYX_API_KEY?.trim(), mailbox = reply.providerContext?.mailbox;
    if (!key) throw new InboxProviderError("Text replies are not configured on this server");
    if (!mailbox || !brand.phoneNumbers.some((p) => phoneIdentity(p) === phoneIdentity(mailbox)))
      throw new InboxProviderError("The original receiving phone number is not assigned to this brand");
    url = "https://api.telnyx.com/v2/messages";
    headers = { Authorization: `Bearer ${key}`, "Content-Type": "application/json" };
    payload = { from: `+${phoneIdentity(mailbox)}`, to: `+${phoneIdentity(reply.from)}`, text: body };
  }
  let response: Response;
  try { response = await fetch(url, { method: "POST", headers, body: JSON.stringify(payload), signal: AbortSignal.timeout(20_000) }); }
  catch { throw new InboxProviderError("Delivery status is unknown. Check the conversation before sending again.", true); }
  if (!response.ok) throw new InboxProviderError(`The message provider rejected this reply (${response.status}). Check the mailbox or number connection.`, response.status >= 500);
  let result: Fields;
  try {
    const raw = await response.text();
    // Smartlead can acknowledge a successful reply with an empty 2xx body.
    // This means accepted for sending, never proof of recipient delivery.
    if (reply.channel === "email" && !raw.trim()) return undefined;
    result = obj(JSON.parse(raw));
  }
  catch { throw new InboxProviderError("The provider accepted the request but returned no confirmation. Check before resending.", true); }
  if (result.ok === false || result.success === false || result.error || result.errors)
    throw new InboxProviderError("The message provider could not accept this reply");
  return text(result.id || result.job_id || obj(result.data).id) || undefined;
}
