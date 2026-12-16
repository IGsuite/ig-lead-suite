import {mailboxMatchesBrand} from '@/lib/reply-routing';
import {resolveCompanyCampaign} from '@/lib/providers/email';
import type {Brand} from '@/lib/types';
type Row=Record<string,unknown>;
const object=(v:unknown):Row=>v&&typeof v==='object'?v as Row:{};
const rows=(v:unknown):Row[]=>Array.isArray(v)?v.map(object):Array.isArray(object(v).data)?(object(v).data as unknown[]).map(object):[];
const ready=(v:unknown)=>v===true||v===1;
async function request(path:string,method='GET',body?:unknown,fetcher:typeof fetch=fetch){
 const key=process.env.SMARTLEAD_API_KEY?.trim();if(!key)throw Error('Smartlead is not configured.');
 const url=new URL('https://server.smartlead.ai/api/v1'+path);if(url.origin!=='https://server.smartlead.ai')throw Error('Invalid email service.');url.searchParams.set('api_key',key);
 let response:Response;try{response=await fetcher(url,{method,cache:'no-store',redirect:'error',headers:{'Content-Type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)}),signal:AbortSignal.timeout(20000)});}catch{throw Error('Smartlead did not confirm the connection. Refresh its account status before trying again.');}
 if(!response.ok)throw Error('Smartlead could not confirm the selected company connection.');const text=await response.text();if(text.length>1000000)throw Error('Email service response too large.');if(!text.trim())return {};
 let value;try{value=JSON.parse(text);}catch{throw Error('Email service confirmation could not be read.');}if(object(value).error||object(value).success===false)throw Error('Email service rejected the connection.');return value;
}
export function publicCompanyMailbox(row:Row,brand:Pick<Brand,'id'|'domain'>){
 const address=String(row.from_email||row.email||'').trim(),replyTo=String(row.different_reply_to_address||'').trim();
 if(!Number.isSafeInteger(Number(row.id))||!mailboxMatchesBrand(address,brand)||replyTo&&!mailboxMatchesBrand(replyTo,brand))return null;
 return {id:Number(row.id),address,replyTo:replyTo||address,smtpConnected:ready(row.is_smtp_success),inboxConnected:ready(row.is_imap_success)};
}
export async function companyEmailConnection(brand:Pick<Brand,'id'|'domain'>,manage=false,fetcher:typeof fetch=fetch){
 const campaignId=resolveCompanyCampaign('SMARTLEAD',brand.id);if(!campaignId)return {configured:false,assigned:[],available:[],state:'needs_setup',error:'The existing Smartlead company campaign needs to be mapped.'};
 const [assignedRaw,inventory]=await Promise.all([request(`/campaigns/${encodeURIComponent(campaignId)}/email-accounts`,'GET',undefined,fetcher),manage?request('/email-accounts','GET',undefined,fetcher):Promise.resolve([])]);
 const assigned=rows(assignedRaw).map(a=>publicCompanyMailbox(a,brand)).filter(a=>a!==null),available=rows(inventory).map(a=>publicCompanyMailbox(a,brand)).filter(a=>a!==null);
 return {configured:true,campaignId,assigned,available,state:assigned.some(a=>a.smtpConnected&&a.inboxConnected)?'verified':'not_connected'};
}
/** Assigns only this company's connected mailboxes to its inactive source. No leads or sends. */
export async function attachCompanyMailboxes(brand:Pick<Brand,'id'|'domain'>,ids:number[],fetcher:typeof fetch=fetch){
 const campaignId=resolveCompanyCampaign('SMARTLEAD',brand.id);if(!campaignId)throw Error('This company campaign is not configured.');
 const [campaignRaw,inventoryRaw,assignedRaw]=await Promise.all([request(`/campaigns/${encodeURIComponent(campaignId)}`,'GET',undefined,fetcher),request('/email-accounts','GET',undefined,fetcher),request(`/campaigns/${encodeURIComponent(campaignId)}/email-accounts`,'GET',undefined,fetcher)]);
 const campaign=object(campaignRaw),status=String(campaign.status||'').toUpperCase();if(!['DRAFT','DRAFTED','COMPLETED','PAUSED','STOPPED'].includes(status))throw Error('Pause the company source campaign in Smartlead before changing its mailbox assignment.');
 const inventory=rows(inventoryRaw);if(!ids.length||ids.length>50||new Set(ids).size!==ids.length)throw Error('Choose this company’s connected mailboxes.');
 for(const id of ids){const mailbox=publicCompanyMailbox(inventory.find(a=>Number(a.id)===id)||{},brand);if(!mailbox||!mailbox.smtpConnected||!mailbox.inboxConnected)throw Error('Each selected mailbox must belong to this company, use its own reply address and have sending and inbox access connected.');}
 const previous=rows(assignedRaw);if(previous.some(a=>!publicCompanyMailbox(a,brand)))throw Error('The source campaign has a mailbox from a different company. Review its assignments in Smartlead first.');
 const selected=[...new Set([...previous.map(a=>Number(a.id)),...ids])];
 await request(`/campaigns/${encodeURIComponent(campaignId)}/email-accounts`,'POST',{email_account_ids:selected},fetcher);
 const after=await companyEmailConnection(brand,true,fetcher);if(selected.some(id=>!after.assigned.some(a=>a.id===id)))throw Error('Mailbox assignment was not confirmed. Check Smartlead before retrying.');
 return after;
}
