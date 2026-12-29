import {createHash} from 'node:crypto';
import sharp from 'sharp';
import {getPrisma} from './db';
import {promotionContent,type PromotionContent} from './approved-promotion-contract';
import {sealPromotion,openPromotion,promotionDigest,requirePromotionOwner} from './approved-promotion-proof';
import {META_BINDINGS,META_CREDENTIAL_KEY,metaStoredSchema} from './meta-reporting';
import {decryptAccountPassword} from './account-vault';
import {readAdAssetFile} from './ad-assets-fs';
import {mapCampaign,mapLead,mapLeadSendEvent} from './mappers';
import {selectLeadsForSend,messageFingerprint} from './rotation-select';
import {draftFingerprint} from './campaign-draft';
import {assertCampaignSendingReady,wakeDispatcher} from './dispatch-scheduler';
import {emailProviderName} from './providers/email';
import {enqueueCampaign} from './send-queue';
import {isWithinSendWindow,sendWindowLabel} from './send-window';
import {publishApprovedPhoto} from './approved-promotion-provider';
import type {Campaign} from './types';
import type {StudioActor} from './marketing-studio';
const ENTITY='abstract',scope=META_BINDINGS.abstract;
const key=()=>{const k=process.env.AUTH_SECRET||'';if(k.length<32)throw Error('Promotion signing is unavailable.');return k;};
const sha=(b:Buffer)=>createHash('sha256').update(b).digest('hex');
type Plan={purpose:'delivery_preview';promotionId:string;content:PromotionContent;expiresAt:number;digest:string;assetHash?:string;sourceRevision?:number;campaign?:Campaign;leadIds?:string[];leadEmails?:Record<string,string>;templateFingerprint?:string;summary:{channel:PromotionContent['channel'];destination:string;text:string;subject:string;assetName:string|null;audienceCount:number;audienceDescription:string|null}};
const eventJson=(v:unknown)=>JSON.parse(JSON.stringify(v));
async function metaPosting(channel:'instagram'|'facebook'){
 const row=await getPrisma().companyAccountCredential.findUnique({where:{entityId_key:{entityId:ENTITY,key:META_CREDENTIAL_KEY}}});
 if(!row)throw Error('Save Abstract’s renewed Meta posting token in the existing connection first.');
 const stored=metaStoredSchema.parse(JSON.parse(decryptAccountPassword(row.encryptedValue,ENTITY,META_CREDENTIAL_KEY)));
 const permission=channel==='instagram'?'instagram_content_publish':'pages_manage_posts';
 if(stored.entityId!==ENTITY||stored.revoked||stored.snapshot.page.id!==scope.pageId||stored.snapshot.instagram?.id!==scope.instagramId||Date.parse(stored.snapshot.expiresAt)<=Date.now()||!stored.snapshot.permissions.includes(permission))throw Error('Abstract’s saved Meta connection does not yet verify the required posting permission.');
 return {stored,revision:row.revision};
}
async function image(assetId:string|null){
 if(!assetId)throw Error('Choose an approved Abstract image.');
 const asset=await getPrisma().adAsset.findFirst({where:{id:assetId,brandId:ENTITY}});
 if(!asset||!/^image\/(png|jpeg|webp)$/.test(asset.mimeType)||asset.sizeBytes>8_000_000)throw Error('Choose an Abstract PNG, JPEG or WebP image smaller than 8 MB.');
 const original=await readAdAssetFile(asset.storagePath);if(original.length>8_000_000)throw Error('Image exceeds the promotion limit.');
 const photo=await sharp(original,{limitInputPixels:24_000_000}).rotate().resize({width:1080,height:1350,fit:'inside',withoutEnlargement:true}).jpeg({quality:90}).toBuffer();
 const metadata=await sharp(photo).metadata(),ratio=(metadata.width||0)/(metadata.height||1);
 if(ratio<.8||ratio>1.91)throw Error('Choose an image between 4:5 and 1.91:1. No automatic crop is applied.');
 return {asset,photo,hash:sha(photo)};
}
export async function promotionImagePreview(assetId:string){return (await image(assetId)).photo;}
async function emailPlan(id:string,content:PromotionContent){
 if(!content.subject||!content.audienceTemplateId)throw Error('Choose an untouched Abstract email draft as the audience template and add a subject.');
 assertCampaignSendingReady(ENTITY,'email');if(emailProviderName()==='mock')throw Error('A live company email provider is required.');
 const db=getPrisma(),template=await db.campaign.findFirst({where:{id:content.audienceTemplateId,brandId:ENTITY,channel:'email',status:'draft',sentCount:0}});
 if(!template||await db.sendJob.count({where:{campaignId:template.id}}))throw Error('Use an untouched Abstract email draft; existing campaigns will not be resumed.');
 const campaign:Campaign={...mapCampaign(template),id:'camp-promotion-'+id,name:content.title,subject:content.subject,message:content.text,htmlMessage:null,imageUrl:null,imageAlt:null,volume:content.volume,mode:'own',preferVerified:true,status:'draft',sentCount:0,startedAt:undefined};
 if(!isWithinSendWindow(campaign))throw Error('The approved email sending window is not open. Prepare the approval during '+sendWindowLabel(campaign)+' ('+campaign.timezone+'). No campaign was created.');
 const [leads,events,reservations]=await Promise.all([db.lead.findMany(),db.leadSendEvent.findMany({where:{sentAt:{gte:new Date(Date.now()-7*86400000)}}}),db.sendJob.findMany({where:{channel:'email',status:{in:['queued','processing','uncertain']}},select:{leadId:true}})]);
 const reservedIds=new Set(reservations.map(r=>r.leadId));
 const reservedContacts=new Set(leads.filter(l=>reservedIds.has(l.id)).map(l=>l.email?.trim().toLowerCase()).filter(Boolean));
 const pick=selectLeadsForSend({leads:leads.filter(l=>!reservedIds.has(l.id)&&!reservedContacts.has(l.email?.trim().toLowerCase())).map(mapLead),sendEvents:events.map(mapLeadSendEvent),entityId:ENTITY,channel:'email',volume:content.volume,mode:'own',messageFingerprint:messageFingerprint('email',content.text,content.subject),sourceFilter:campaign.sourceFilter,groupFilter:campaign.groupFilter,preferVerified:true,preferUnoffered:campaign.preferUnoffered,poolCursor:0});
 if(!pick.selected.length)throw Error('This audience has no eligible contacts. No campaign was created.');
 return {campaign,leadIds:pick.selected.map(l=>l.id),leadEmails:Object.fromEntries(pick.selected.map(l=>[l.id,l.email!.trim().toLowerCase()])),templateFingerprint:await draftFingerprint(mapCampaign(template))};
}
export async function promotionOptions(){
 const db=getPrisma();const [assets,campaigns]=await Promise.all([db.adAsset.findMany({where:{brandId:ENTITY,mimeType:{in:['image/png','image/jpeg','image/webp']}},select:{id:true,name:true,mimeType:true},take:500,orderBy:{updatedAt:'desc'}}),db.campaign.findMany({where:{brandId:ENTITY,channel:'email',status:'draft',sentCount:0},select:{id:true,name:true,sourceFilter:true,groupFilter:true},take:100})]);
 const readiness:Record<string,string>={};for(const c of ['instagram','facebook'] as const){try{await metaPosting(c);readiness[c]='Posting permission verified in the saved Abstract connection.';}catch{readiness[c]='Posting token needs to be saved and verified.';}}
 readiness.email=emailProviderName()==='mock'?'Live email provider missing.':'Existing provider configured; each proposed audience is checked before approval.';
 return {assets,campaigns,readiness,maxEmailRecipients:100};
}
export async function preparePromotion(promotionId:string,raw:unknown){
 const content=promotionContent.parse(raw),expiresAt=Date.now()+15*60_000;
 let plan:Omit<Plan,'digest'>;
 if(content.channel==='email'){
  const email=await emailPlan(promotionId,content);
  plan={purpose:'delivery_preview',promotionId,content,expiresAt,...email,summary:{channel:'email',destination:'Abstract’s company email sender · isolated new campaign',text:content.text,subject:content.subject,assetName:null,audienceCount:email.leadIds.length,audienceDescription:`Source: ${email.campaign.sourceFilter}; group: ${email.campaign.groupFilter}. Verified contacts only; cap ${content.volume}. Existing send window and throttling apply. The template campaign is unchanged.`}};
 }else{
  const source=await metaPosting(content.channel),asset=await image(content.assetId);
  plan={purpose:'delivery_preview',promotionId,content,expiresAt,assetHash:asset.hash,sourceRevision:source.revision,summary:{channel:content.channel,destination:content.channel==='instagram'?'Instagram @abstractcapitalgroup':'Facebook · Abstract Capital Group',text:content.text,subject:'',assetName:asset.asset.name,audienceCount:0,audienceDescription:null}};
 }
 const {expiresAt:_,...bound}=plan;void _;const digest=promotionDigest(bound),value:Plan={...plan,digest};
 return {digest,seal:sealPromotion(value,key()),expiresAt:new Date(expiresAt).toISOString(),summary:plan.summary};
}
export async function promotionResult(promotionId:string){
 const row=await getPrisma().marketingStudioEvent.findUnique({where:{id:'promotion-result:'+promotionId}});
 if(!row)return null;
 const result=row.snapshot as Record<string,unknown>;
 if(result.entityId!==ENTITY)return null;
 if(typeof result.campaignId==='string'){
  const jobs=await getPrisma().sendJob.groupBy({by:['status'],where:{campaignId:result.campaignId,entityId:ENTITY},_count:{_all:true}});
  return {...result,counts:Object.fromEntries(jobs.map(j=>[j.status,j._count._all])),detail:'Queued and provider-accepted counts are not proof of inbox delivery.'};
 }
 return result;
}
/** Owner-only one-shot delivery, after HQ claims its exact saved approval. */
export async function executePromotion(actor:StudioActor,request:{id:string;attemptId:string;digest:string;seal:string}){
 requirePromotionOwner(actor);
 const plan=openPromotion<Plan>(request.seal,key());
 if(plan.purpose!=='delivery_preview'||plan.promotionId!==request.id||plan.digest!==request.digest)throw Error('Review the current promotion preview.');
 const content=promotionContent.parse(plan.content),db=getPrisma();
 const source=content.channel==='email'?null:await metaPosting(content.channel),asset=content.channel==='email'?null:await image(content.assetId);
 if(source&&(source.revision!==plan.sourceRevision||asset?.hash!==plan.assetHash))throw Error('The posting connection or image changed. Submit for review again.');
 if(content.channel==='email'){
  const template=await db.campaign.findFirst({where:{id:content.audienceTemplateId!,brandId:ENTITY,channel:'email',status:'draft',sentCount:0}});
  if(!template||await draftFingerprint(mapCampaign(template))!==plan.templateFingerprint||!plan.campaign||!plan.leadIds?.length)throw Error('The audience template changed. Submit for review again.');
 }
 const claim=await db.$transaction(async tx=>{
  await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${'promotion:'+request.id}))::text`;
  const old=await tx.marketingStudioEvent.findUnique({where:{id:'promotion-attempt:'+request.id}});
  if(old){const p=old.snapshot as Record<string,unknown>;if(p.attemptId!==request.attemptId||p.digest!==request.digest)throw Error('This promotion already has a delivery attempt.');return false;}
  await tx.marketingStudioEvent.create({data:{id:'promotion-attempt:'+request.id,entityId:ENTITY,action:'promotion_attempt',actor:actor.id,revision:1,snapshot:eventJson({entityId:ENTITY,promotionId:request.id,attemptId:request.attemptId,digest:request.digest,channel:content.channel,assetId:content.assetId,assetHash:plan.assetHash,expiresAt:plan.expiresAt})}});return true;
 });
 if(!claim){const result=await promotionResult(request.id);if(result)return result;throw Error('The recorded attempt is still uncertain. No automatic resend is allowed.');}
 let result:Record<string,unknown>;
 try{
  if(content.channel==='email'){
   const c=plan.campaign!;
   await db.campaign.create({data:{id:c.id,brandId:ENTITY,name:c.name,programs:c.programs||[],channel:'email',subject:c.subject,message:c.message,htmlMessage:null,imageUrl:null,imageAlt:null,sourceFilter:c.sourceFilter,groupFilter:c.groupFilter,preferUnoffered:c.preferUnoffered,preferVerified:true,mode:'own',volume:c.volume,throttlePerHour:c.throttlePerHour,sendWindowPreset:c.sendWindowPreset,sendWindowStart:c.sendWindowStart,sendWindowEnd:c.sendWindowEnd,timezone:c.timezone,status:'draft'}});
   const fingerprint=await draftFingerprint(c);
   const queued=await enqueueCampaign(c.id,{expectedFingerprint:fingerprint,leadIds:plan.leadIds!,leadEmails:plan.leadEmails!});
   if(queued?.deferred||queued?.emptyAudience||!queued?.eligibleCount)throw Error('Email was not confirmed queued. Review the isolated campaign; no existing campaign changed.');
   result={entityId:ENTITY,state:'queued',campaignId:c.id,recipientCount:queued.eligibleCount,detail:'Queued for the existing email dispatcher. This is not proof of inbox delivery.'};
   // A failed wake is uncertain: preserve the durable queue; never enqueue again.
   await wakeDispatcher().catch(()=>undefined);
  }else{
   const stored=source!.stored;
   const page=await import('./approved-promotion-provider').then(m=>m.promotionGraph(scope.pageId,stored.accessToken,stored.appSecret,'GET',{fields:'access_token'}));
   if(typeof page.access_token!=='string')throw Error('The selected Page access token could not be verified.');
   const mediaSeal=sealPromotion({purpose:'promotion_media',promotionId:request.id,attemptId:request.attemptId,assetId:content.assetId,assetHash:plan.assetHash,expiresAt:plan.expiresAt},key());
   const mediaUrl='https://www.igleadsuite.com/api/creatives/promotions/media?proof='+encodeURIComponent(mediaSeal);
   const receipt=await publishApprovedPhoto({channel:content.channel,pageId:scope.pageId,instagramId:scope.instagramId,token:page.access_token,secret:stored.appSecret,text:content.text,photo:asset!.photo,mediaUrl},async containerId=>{await db.marketingStudioEvent.create({data:{id:'promotion-container:'+request.id,entityId:ENTITY,action:'promotion_container',actor:actor.id,revision:1,snapshot:{containerId}}});});
   result={entityId:ENTITY,state:'published',...receipt,channel:content.channel,publishedAt:new Date().toISOString()};
  }
 }catch{result={entityId:ENTITY,state:'uncertain',detail:'The attempt did not return a confirmed delivery. Review the recorded attempt and provider before creating any new promotion. No automatic retry.'};}
 if(result.state==='published'){
  try{await db.organicPost.create({data:{id:'promotion-'+request.id,entityId:ENTITY,creativeId:request.id,platform:content.channel,accountId:content.channel==='instagram'?scope.instagramId:scope.pageId,program:'Owner-approved promotion',campaign:content.title,caption:content.text,assetIds:[content.assetId!],status:'published',scheduledAt:null,publishedAt:new Date(String(result.publishedAt)),providerPostId:String(result.providerPostId),observedAt:new Date(),evidence:'owner_approved_provider_response'}});}
  catch{result={...result,observationPending:true,detail:'Meta confirmed publication, but the calendar observation could not be saved. Reconcile this provider reference in HQ; do not resend.'};}
 }
 await db.marketingStudioEvent.create({data:{id:'promotion-result:'+request.id,entityId:ENTITY,action:'promotion_result',actor:actor.id,revision:1,snapshot:eventJson(result)}});
 return result;
}
/** Only the exact approved image is temporarily fetchable by Meta. The library remains private. */
export async function promotionMedia(proof:string){
 const p=openPromotion<{purpose:string;promotionId:string;attemptId:string;assetId:string;assetHash:string;expiresAt:number}>(proof,key());
 if(p.purpose!=='promotion_media')throw Error('Media unavailable.');
 const attempt=await getPrisma().marketingStudioEvent.findUnique({where:{id:'promotion-attempt:'+p.promotionId}}),saved=attempt?.snapshot as Record<string,unknown>|null;
 if(!saved||saved.entityId!==ENTITY||saved.attemptId!==p.attemptId||saved.assetId!==p.assetId||saved.assetHash!==p.assetHash)throw Error('Media unavailable.');
 const file=await image(p.assetId);if(file.hash!==p.assetHash)throw Error('Approved image changed.');return file.photo;
}
