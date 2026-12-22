import {randomUUID} from "node:crypto";
import {getPrisma} from "./db";
import {decryptAccountPassword,encryptAccountPassword} from "./account-vault";
import {META_BINDINGS,META_CREDENTIAL_KEY,metaStoredSchema,type MetaStored} from "./meta-reporting";
import {fetchMetaOrganic,matchOrganicObservations,META_ORGANIC_KEY,metaOrganicSchema,retainOrganicEvidence,type MetaOrganicReport} from "./meta-organic";
import {connectionEventChange} from "./connection-health";

function binding(stored:MetaStored){return stored.entityId==="abstract"?META_BINDINGS.abstract:stored.binding;}
function openSource(row:{encryptedValue:string},entityId:string){
 const stored=metaStoredSchema.parse(JSON.parse(decryptAccountPassword(row.encryptedValue,entityId,META_CREDENTIAL_KEY)));
 if(stored.entityId!==entityId||!binding(stored))throw Error("Company connection mismatch");return stored;
}
function openReport(row:{encryptedValue:string}|null,entityId:string){
 if(!row)return null;const report=metaOrganicSchema.parse(JSON.parse(decryptAccountPassword(row.encryptedValue,entityId,META_ORGANIC_KEY)));
 if(report.entityId!==entityId)throw Error("Company report mismatch");return report;
}
export async function readMetaOrganicReport(entityId:string,now=new Date()){
 const db=getPrisma();const [source,row]=await Promise.all([
  db.companyAccountCredential.findUnique({where:{entityId_key:{entityId,key:META_CREDENTIAL_KEY}}}),
  db.companyAccountCredential.findUnique({where:{entityId_key:{entityId,key:META_ORGANIC_KEY}}}),
 ]);
 if(!source)return {automaticRefreshEnabled:false,report:null,detail:"This company needs its own verified Meta read connection."};
 const stored=openSource(source,entityId),scope=binding(stored)!;let report=openReport(row,entityId);
 if(report&&(report.pageId!==scope.pageId||report.instagramId!==(stored.snapshot.instagram?.id??null)))report=null;
 const enabled=!stored.revoked&&Date.parse(stored.snapshot.expiresAt)>now.getTime();
 if(report)for(const section of [report.facebook,report.facebookScheduled,report.instagram]){
  if(!enabled){section.state="needs_access";section.detail="Meta access is disconnected or expired. These are dated saved records.";}
  else if(section.state==="verified"&&(!section.lastSuccessfulAt||now.getTime()-Date.parse(section.lastSuccessfulAt)>45*60_000)){section.state="stale";section.detail="The provider check is overdue. Last successful records are retained; check background monitoring.";}
 }
 return {automaticRefreshEnabled:enabled,report,detail:enabled?"Direct Meta reads run in the existing 15-minute native connection check. The embedded service runs no background worker.":"Renew this company's existing Meta read access to resume automatic checks."};
}

/** Provider network reads finish before the short database transaction; source rotation is checked again under lock. */
export async function syncMetaOrganic(entityId:string,actor="connection-monitor",now=new Date()){
 const db=getPrisma();const source=await db.companyAccountCredential.findUnique({where:{entityId_key:{entityId,key:META_CREDENTIAL_KEY}}});
 if(!source)throw Error("Connect company Meta reporting first");
 const stored=openSource(source,entityId),scope=binding(stored)!;let next:MetaOrganicReport;
 try{next=await fetchMetaOrganic(stored,fetch,now);}catch{
  const section={state:"error" as const,checkedAt:now.toISOString(),lastSuccessfulAt:null,truncated:false,detail:"Direct Meta reads could not verify this company. Check expiry and permissions; saved evidence is retained.",posts:[]};
  next=metaOrganicSchema.parse({entityId,checkedAt:now.toISOString(),source:"meta_direct",pageId:scope.pageId,instagramId:stored.snapshot.instagram?.id??null,instagramInsightsAccess:stored.snapshot.permissions.includes("instagram_manage_insights"),facebook:section,facebookScheduled:{...section},instagram:{...section}});
 }
 return db.$transaction(async tx=>{
  await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${"meta-organic:"+entityId}))::text`;
  const current=await tx.$queryRaw<Array<{revision:number}>>`SELECT revision FROM "CompanyAccountCredential" WHERE id=${source.id} FOR UPDATE`;
  if(current[0]?.revision!==source.revision)return {skipped:true,matched:0,needsAttention:true};
  const where={entityId_key:{entityId,key:META_ORGANIC_KEY}};
  const old=await tx.companyAccountCredential.findUnique({where});const previous=openReport(old,entityId);
  if(previous&&Date.parse(previous.checkedAt)>Date.parse(next.checkedAt))return {skipped:true,matched:0,needsAttention:false};
  const report=retainOrganicEvidence(next,previous);
  const encryptedValue=encryptAccountPassword(JSON.stringify(report),entityId,META_ORGANIC_KEY);
  await tx.companyAccountCredential.upsert({where,create:{id:randomUUID(),entityId,key:META_ORGANIC_KEY,encryptedValue,updatedBy:actor},update:{encryptedValue,updatedBy:actor,revision:{increment:1}}});
  const freshPosts=[next.facebook,next.facebookScheduled,next.instagram].filter(s=>s.state==="verified").flatMap(s=>s.posts);
  const observations=await tx.organicPost.findMany({where:{entityId,platform:{in:["facebook","instagram"]}}});
  let matched=0;
  for(const {observationId,post} of matchOrganicObservations(observations,freshPosts)){
   const oldPost=observations.find(p=>p.id===observationId)!;
   const update=await tx.organicPost.updateMany({where:{id:oldPost.id,entityId,revision:oldPost.revision,accountId:post.accountId,platform:post.platform},data:{providerPostId:post.id,status:post.status,scheduledAt:post.scheduledAt?new Date(post.scheduledAt):oldPost.scheduledAt,publishedAt:post.publishedAt?new Date(post.publishedAt):null,permalink:post.permalink??oldPost.permalink,observedAt:now,evidence:"provider_api",revision:{increment:1}}});
   matched+=update.count;
  }
  const needsAttention=[next.facebook,next.facebookScheduled,next.instagram].some(s=>s.state!=="verified")||!next.instagramInsightsAccess;
  const finding={entityId,key:"organic",itemKey:"facebook",title:"Direct organic posts and results",state:needsAttention?"action_needed" as const:"healthy" as const,detail:needsAttention?"A direct Meta post feed or insights permission needs attention. Open Organic calendar for per-platform access and dated evidence.":"Direct Meta post and schedule reads completed. Results are saved; no publishing actions were performed."};
  const eventId=`connection:${entityId}:organic`,event=await tx.companySetupEvent.findUnique({where:{id:eventId},select:{message:true,acknowledgedAt:true}}),change=connectionEventChange(finding,event,now);
  if(change)await tx.companySetupEvent.upsert({where:{id:eventId},create:{id:eventId,entityId,itemKey:"facebook",...change},update:change});
  return {skipped:false,matched,needsAttention};
 },{timeout:20_000,maxWait:5_000});
}
