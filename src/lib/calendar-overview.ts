import {leadSourceLabel} from "@/lib/manual-packages";
import type {OrganicResults} from './organic-delivery';
import {reviewedLinkedInPublication} from './linkedin-publication';
import type {Lead} from "@/lib/types";
import type { CalendarEntry } from "@/lib/marketing-calendar";
import type { Brand, MessageTemplate, SocialCampaign } from "@/lib/types";

export type MarketingKind = "email" | "sms" | "meta" | "instagram" | "facebook" | "linkedin" | "tiktok" | "google_ads" | "seo";
export type MarketingPlanItem = {
  id:string; brandId:string; company:string; title:string; programs:string[];
  kind:MarketingKind; startDate:string; endDate:string; time:string;
  status:string; href:string; detail:string; planningOnly:boolean; dateRange?:boolean;
};
export const marketingKindLabel:Record<MarketingKind,string> = {email:"Email",sms:"Text",meta:"Meta · platform unspecified",instagram:"Instagram",facebook:"Facebook",linkedin:"LinkedIn",tiktok:"TikTok",google_ads:"Google Ads",seo:"SEO"};
export const socialMarketingKinds = ["instagram","facebook","linkedin","tiktok","meta"] as const;

export type CalendarOrganicPost = {id:string;platform:string;program:string;campaign:string;caption:string;status:string;scheduledAt:string|null;publishedAt:string|null;providerPostId?:string|null;permalink?:string|null;observedAt:string;evidence:string;freshness:{stale:boolean;verification:string;publicationAttention?:string|null};results?:OrganicResults|null};
/** Read-only projection of recorded observations, never a provider scheduling action. */
export function organicMarketingPlanItems(brand:{id:string;shortName:string},posts:CalendarOrganicPost[]):MarketingPlanItem[]{
 return posts.flatMap(post=>{
  if(!["instagram","facebook","linkedin","tiktok"].includes(post.platform))return [];
  const reviewedWithoutTime=post.status==='published'&&!post.publishedAt&&reviewedLinkedInPublication(post);
  const instant=post.status==='published'?(post.publishedAt||(reviewedWithoutTime?post.scheduledAt:null)):post.scheduledAt;
  if(!instant||!Number.isFinite(new Date(instant).getTime()))return [];
  const date=new Date(instant),day=date.toLocaleDateString('en-CA',{timeZone:'America/New_York'});
  const attention=post.status==='scheduled'&&post.freshness.publicationAttention==='unconfirmed'?' · awaiting publication confirmation':'';
  const publicationNote=reviewedWithoutTime?'\nPublication verified in LinkedIn. Exact publication time was not supplied; the calendar retains the original scheduled slot. This is manual evidence, not automatic reporting.':'';
  const results=post.results?`\n${post.results.dated?'Dated saved results':'Provider results'}: ${Object.entries(post.results.metrics).map(([key,value])=>`${key==='uniqueViewers'?'unique viewers':key}: ${value===null?'unavailable':value}`).join(' · ')}\nResults checked: ${new Date(post.results.checkedAt).toLocaleString('en-US',{timeZone:'America/New_York'})} New York.`:'\nResults: not yet available for this recorded post.';
  return [{id:`organic:${brand.id}:${post.id}`,brandId:brand.id,company:brand.shortName,title:post.campaign||post.program||'Social post',programs:post.program?[post.program]:[],kind:post.platform as MarketingKind,startDate:day,endDate:day,time:date.toLocaleTimeString('en-US',{timeZone:'America/New_York',hour:'2-digit',minute:'2-digit'})+' New York'+(reviewedWithoutTime?' · original scheduled slot':''),status:post.status+(reviewedWithoutTime?' · manually verified':'')+attention+(post.freshness.stale?' · recheck due':''),href:`/social?entity=${encodeURIComponent(brand.id)}&platform=organic#post-${encodeURIComponent(post.id)}`,detail:`${post.caption || 'No caption saved.'}\nEvidence: ${post.evidence==='provider_api'?'Provider API':'Manual provider review'} · Last observed: ${new Date(post.observedAt).toLocaleString('en-US',{timeZone:'America/New_York'})} New York.${publicationNote}${attention?'\nPublication is more than 30 minutes overdue for confirmation. Check the native platform; this is not a confirmed failure.':''}${results}`,planningOnly:post.status==='draft',dateRange:false}];
 });
}

/** Dates in the social store are calendar dates, not local instants. */
function dateOnly(value:string|null|undefined):string|null {
  const raw=value?.slice(0,10);
  if(!raw || !/^\d{4}-\d{2}-\d{2}$/.test(raw)) return null;
  const parsed=new Date(raw+"T12:00:00Z");
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0,10)===raw ? raw:null;
}

export function marketingPlanItems(brands:Pick<Brand,"id"|"shortName">[],entries:CalendarEntry[],socials:SocialCampaign[],templates:Pick<MessageTemplate,"id"|"programs">[],leads:Lead[]=[]):MarketingPlanItem[] {
  const companies=new Map(brands.map(b=>[b.id,b.shortName]));
  const templatePrograms=new Map(templates.map(t=>[t.id,t.programs || []]));
  const campaignItems=entries.filter(e=>companies.has(e.brandId) && (e.channel==="email"||e.channel==="sms")).map(e=>({
    id:e.id,brandId:e.brandId,company:companies.get(e.brandId)!,title:e.snapshot.name,
    programs:e.snapshot.programs?.length?e.snapshot.programs:[e.product],kind:e.channel as "email"|"sms",
    startDate:e.date,endDate:e.date,time:`${e.startTime}–${e.endTime} ${e.timezone}`,
    status:e.status,href:`/campaigns/calendar?brandId=${encodeURIComponent(e.brandId)}&month=${e.date.slice(0,7)}`,
    detail:`${e.snapshot.volume} contacts · Sources: ${e.snapshot.sourceFilter === "__audience_not_selected__" ? "not selected" : leadSourceLabel(e.snapshot.sourceFilter,leads)} · ${e.snapshot.subject || e.product}`,
    planningOnly:false,
  }));
  const socialItems:MarketingPlanItem[]=socials.flatMap(s=>{
    if(!companies.has(s.entityId))return [];
    const start=dateOnly(s.scheduleStart),end=dateOnly(s.scheduleEnd)||start;
    if(!start||!end||end<start)return [];
    return [{id:`social-${s.id}`,brandId:s.entityId,company:companies.get(s.entityId)!,title:s.name,
      programs:s.creativeTemplateId?templatePrograms.get(s.creativeTemplateId)||[]:[],kind:s.platform,
      startDate:start,endDate:end,time:"Date range plan",status:s.status,
      href:`/social?entity=${encodeURIComponent(s.entityId)}&platform=${s.platform}`,
      detail:s.objective || "Social campaign plan",planningOnly:true,dateRange:true}];
  });
  return [...campaignItems,...socialItems].sort((a,b)=>a.startDate.localeCompare(b.startDate)||a.time.localeCompare(b.time)||a.company.localeCompare(b.company)||a.title.localeCompare(b.title));
}

export function filterMarketingPlan(items:MarketingPlanItem[],filters:{month:string;brandId:string;kind:string;program:string}) {
  const monthEnd=filters.month+"-31";
  return items.filter(i=>i.startDate<=monthEnd && i.endDate>=filters.month+"-01" &&
    (filters.brandId==="all"||i.brandId===filters.brandId) &&
    (filters.kind==="all"||(filters.kind==="social"?(socialMarketingKinds as readonly string[]).includes(i.kind):i.kind===filters.kind)) &&
    (filters.program==="all"||i.programs.includes(filters.program)));
}
