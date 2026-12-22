import type { Campaign, LeadSendEvent, PlatformData, Reply } from '@/lib/types';

export type ReportFilter = { entity: string; program: string; campaign: string; channel: string; start: string; end: string };
export const UNASSIGNED_PROGRAM = '__unassigned__';
const dayFormat = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' });
export function reportDay(value: string) { const date = new Date(value); return Number.isFinite(date.getTime()) ? dayFormat.format(date) : ''; }
export function validReportRange(start: string, end: string) {
  const valid = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0,10) === value;
  return valid(start) && valid(end) && start <= end && (Date.parse(end)-Date.parse(start))/86400000 <= 365;
}
export function campaignMatches(c: Campaign, f: Omit<ReportFilter,'start'|'end'>) {
  return (f.entity === 'all' || c.brandId === f.entity) && (f.campaign === 'all' || c.id === f.campaign) &&
    (f.channel === 'all' || c.channel === f.channel) && (f.program === 'all' || (f.program === UNASSIGNED_PROGRAM ? !c.programs?.length : c.programs?.includes(f.program)));
}
function unique<T extends {id:string}>(rows:T[]) { return [...new Map(rows.map(row=>[row.id,row])).values()]; }
export function campaignActivity(campaigns: Campaign[], sends: LeadSendEvent[], replies: Reply[]) {
  return campaigns.map(c => {
    const s=unique(sends.filter(e=>e.campaignId===c.id && e.entityId===c.brandId && e.channel===c.channel));
    const r=unique(replies.filter(e=>e.campaignId===c.id && e.brandId===c.brandId && e.channel===c.channel));
    return { id:c.id, brandId:c.brandId, name:c.name, programs:c.programs||[], channel:c.channel, status:c.status,
      sends:s.length, replies:r.length, respondingContacts:new Set(r.map(e=>e.leadId)).size,
      interested:new Set(r.filter(e=>e.sentiment==='interested').map(e=>e.leadId)).size,
      optOuts:new Set(r.filter(e=>e.sentiment==='opt_out').map(e=>e.leadId)).size };
  });
}
export function performanceReport(data: Pick<PlatformData,'brands'|'campaigns'|'sendEvents'|'replies'|'costEntries'|'reportCoverage'>, f:ReportFilter) {
  if (!validReportRange(f.start,f.end)) throw Error('Choose a valid date range of up to 366 days.');
  const allowed = new Set(data.brands.map(b=>b.id));
  const campaigns=data.campaigns.filter(c=>allowed.has(c.brandId)&&campaignMatches(c,f));
  const byId=new Map(campaigns.map(c=>[c.id,c]));
  const inRange=(value:string)=>{const day=reportDay(value);return day!==''&&day>=f.start&&day<=f.end;};
  const sends=unique((data.sendEvents||[]).filter(e=>{const c=byId.get(e.campaignId);return c&&e.entityId===c.brandId&&e.channel===c.channel&&inRange(e.sentAt);}));
  const replies=unique(data.replies.filter(e=>{const c=byId.get(e.campaignId);return c&&e.brandId===c.brandId&&e.channel===c.channel&&inRange(e.createdAt);}));
  const rows=campaignActivity(campaigns,sends,replies).sort((a,b)=>b.interested-a.interested||b.respondingContacts-a.respondingContacts);
  const trend: Array<{day:string;sends:number;replies:number}>=[];
  for(let t=Date.parse(f.start); t<=Date.parse(f.end); t+=86400000) trend.push({day:new Date(t).toISOString().slice(0,10),sends:0,replies:0});
  const days=new Map(trend.map(d=>[d.day,d]));
  for(const e of sends) days.get(reportDay(e.sentAt))!.sends++;
  for(const e of replies) days.get(reportDay(e.createdAt))!.replies++;
  const groups=new Map<string,{program:string;sends:number;replies:number;interested:number}>();
  for(const r of rows){const program=r.programs.length?r.programs.join(' + '):'General / unassigned'; const g=groups.get(program)||{program,sends:0,replies:0,interested:0};g.sends+=r.sends;g.replies+=r.replies;g.interested+=r.interested;groups.set(program,g);}
  // A spend entry is never guessed to belong to a program/campaign.
  const spend=f.program!=='all'||f.campaign!=='all'?null:(data.costEntries||[]).filter(e=>e.brandId&&allowed.has(e.brandId)&&(f.entity==='all'||e.brandId===f.entity)&&e.incurredAt>=f.start&&e.incurredAt<=f.end&&(f.channel==='all'||e.category===f.channel)).reduce((sum,e)=>sum+e.amountCents,0);
  return {rows,sends,replies,trend,programs:[...groups.values()],spend,
    interested:new Set(replies.filter(e=>e.sentiment==='interested').map(e=>`${e.brandId}:${e.leadId}`)).size,
    respondingContacts:new Set(replies.map(e=>`${e.brandId}:${e.leadId}`)).size,
    historyMayBeLimited:data.reportCoverage?.sendHistoryLimited || (data.sendEvents||[]).length>=20000};
}
export function leadResults(campaigns:Campaign[],sends:LeadSendEvent[],replies:Reply[],leadId:string){
  const s=sends.filter(e=>e.leadId===leadId),r=replies.filter(e=>e.leadId===leadId);
  const rows=campaignActivity(campaigns,s,r).filter(row=>row.sends||row.replies);
  const byId=new Map(campaigns.map(c=>[c.id,c]));
  const events=[...unique(s).flatMap(e=>{const c=byId.get(e.campaignId);return c&&c.brandId===e.entityId&&c.channel===e.channel?[{id:`send:${e.id}`,at:e.sentAt,campaignId:c.id,brandId:c.brandId,channel:c.channel,label:'Send recorded'}]:[];}),
    ...unique(r).flatMap(e=>{const c=byId.get(e.campaignId);return c&&c.brandId===e.brandId&&c.channel===e.channel?[{id:`reply:${e.id}`,at:e.createdAt,campaignId:c.id,brandId:c.brandId,channel:c.channel,label:e.sentiment==='interested'?'Interested reply':e.sentiment==='opt_out'?'Opt-out reply':'Reply received'}]:[];})].sort((a,b)=>Date.parse(b.at)-Date.parse(a.at));
  return {rows,events};
}
