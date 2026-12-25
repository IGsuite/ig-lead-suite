import type {ConnectionFinding} from './connection-health';
import type {MetaOrganicReport} from './meta-organic';

export const PUBLICATION_GRACE_MS=30*60_000;
type TrackedPost={status:string;scheduledAt:Date|string|null};
export function publicationAttention(post:TrackedPost,now=Date.now()){
 if(post.status==='failed')return 'failed';
 if(post.status==='unknown')return 'unknown';
 const due=post.scheduledAt?new Date(post.scheduledAt).getTime():NaN;
 return post.status==='scheduled'&&Number.isFinite(due)&&now>=due+PUBLICATION_GRACE_MS?'unconfirmed':null;
}

/** One durable warning per company/platform, never an invented provider failure. */
export function organicDeliveryFindings(entityId:string,posts:(TrackedPost&{platform:string})[],now=new Date()):ConnectionFinding[]{
 return ['instagram','facebook','linkedin'].flatMap(platform=>{
  const tracked=posts.filter(p=>p.platform===platform&&!['draft','cancelled'].includes(p.status));
  if(!tracked.length)return [];
  const failures=tracked.filter(p=>publicationAttention(p,now.getTime())==='failed').length;
  const unconfirmed=tracked.filter(p=>['unconfirmed','unknown'].includes(publicationAttention(p,now.getTime())||'')).length;
  return [{entityId,key:`organic_delivery_${platform}`,itemKey:platform==='instagram'?'facebook':platform,title:`${platform[0].toUpperCase()+platform.slice(1)} post checks`,state:failures?'action_needed' as const:unconfirmed?'warning' as const:'healthy' as const,detail:failures||unconfirmed?`${failures} recorded failures; ${unconfirmed} posts need publication confirmation. Scheduled posts are flagged after 30 minutes. Missing provider evidence is not proof of failure. Open Marketing calendar and the native platform before retrying.`:'No recorded failures or overdue publication confirmations. This check does not guarantee future publication.'}];
 });
}

export type OrganicResults={metrics:{likes:number|null;comments:number|null;shares:number|null;views:number|null;reach:number|null;uniqueViewers?:number|null};checkedAt:string;dated:boolean};
/** Attach results only by exact scoped provider identity, never by similar text. */
export function organicResults(post:{platform:string;accountId:string;providerPostId:string|null},provider:{automaticRefreshEnabled:boolean;report:MetaOrganicReport|null}):OrganicResults|null{
 if(!post.providerPostId||!provider.report)return null;
 const sections=post.platform==='facebook'?[provider.report.facebook]:post.platform==='instagram'?[provider.report.instagram]:[];
 const matches=sections.flatMap(section=>section.posts.filter(p=>p.id===post.providerPostId&&p.accountId===post.accountId&&p.platform===post.platform&&p.status==='published').map(p=>({p,section})));
 if(matches.length!==1||!matches[0].p.metricsCheckedAt)return null;
 const {p,section}=matches[0];return {metrics:p.metrics,checkedAt:p.metricsCheckedAt!,dated:!provider.automaticRefreshEnabled||section.state!=='verified'};
}
