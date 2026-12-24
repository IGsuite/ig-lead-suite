import {randomUUID} from 'node:crypto';
import {getPrisma} from './db';
import {decryptAccountPassword,encryptAccountPassword} from './account-vault';
import {TIKTOK_DIRECT_KEY,directConfigSchema,directReportSchema,directPublishedMatches,exchangeDirectToken,fetchDirectReport,type DirectConfig} from './tiktok-direct';
export async function readDirectConfig(){const row=await getPrisma().companyAccountCredential.findUnique({where:{entityId_key:{entityId:'abstract',key:TIKTOK_DIRECT_KEY}}});return {row,config:row?directConfigSchema.parse(JSON.parse(decryptAccountPassword(row.encryptedValue,'abstract',TIKTOK_DIRECT_KEY))):null};}
export async function saveDirectConfig(config:DirectConfig,revision:number,actor:string){
 const next=directConfigSchema.parse(config),db=getPrisma();return db.$transaction(async tx=>{await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext('tiktok-direct:abstract'))::text`;const old=await tx.companyAccountCredential.findUnique({where:{entityId_key:{entityId:'abstract',key:TIKTOK_DIRECT_KEY}},select:{revision:true}});if((old?.revision??0)!==revision)throw Error('Connection changed; reload first');const encryptedValue=encryptAccountPassword(JSON.stringify(next),'abstract',TIKTOK_DIRECT_KEY);return tx.companyAccountCredential.upsert({where:{entityId_key:{entityId:'abstract',key:TIKTOK_DIRECT_KEY}},create:{id:randomUUID(),entityId:'abstract',key:TIKTOK_DIRECT_KEY,encryptedValue,updatedBy:actor},update:{encryptedValue,revision:{increment:1},updatedBy:actor}});});
}
export async function readDirectPublic(){
 const db=getPrisma();const [source,row]=await Promise.all([db.companyAccountCredential.findUnique({where:{entityId_key:{entityId:'abstract',key:TIKTOK_DIRECT_KEY}},select:{revision:true}}),db.tiktokOrganicSnapshot.findUnique({where:{entityId:'abstract'}})]);
 if(!row)return {state:source?'awaiting_authorization':'not_connected',report:null};
 const report=row.report?directReportSchema.parse(row.report):null;
 const state=row.sourceRevision!==source?.revision?'changed':row.state==='disconnected'?'disconnected':row.state!=='verified'?'needs_attention':!report||Date.now()-Date.parse(report.lastSuccessfulAt)>45*60000?'stale':report.mode==='sandbox'?'sandbox':'verified';
 return {state,report,lastAttemptAt:row.updatedAt.toISOString()};
}
export async function syncDirectTiktok(actor='connection-monitor'){
 const db=getPrisma(),owner=randomUUID();
 const acquired=await db.$queryRaw<Array<{owner:string}>>`INSERT INTO "WorkerLease" (id,owner,"expiresAt") VALUES ('tiktok-direct:abstract',${owner},NOW()+interval '4 minutes') ON CONFLICT(id) DO UPDATE SET owner=EXCLUDED.owner,"expiresAt"=EXCLUDED."expiresAt" WHERE "WorkerLease"."expiresAt"<NOW() RETURNING owner`;
 if(!acquired.length)return;
 let revision=0;
 try{let {row,config}=await readDirectConfig();if(!row||!config||config.revoked||!config.token)return;revision=row.revision;
 // Renew ahead of the 15-minute monitor interval, allowing a missed run without an expiry gap.
 if(Date.parse(config.token.expiresAt)<Date.now()+45*60000){if(Date.parse(config.token.refreshExpiresAt)<=Date.now())throw Error('Renew reporting authorization');config={...config,token:await exchangeDirectToken(config,{refreshToken:config.token.refreshToken})};row=await saveDirectConfig(config,revision,actor);revision=row.revision;}
 const observations=await db.organicPost.findMany({where:{entityId:'abstract',platform:'tiktok',accountId:'abstractcapitalgroup'},orderBy:{updatedAt:'desc'},take:101});
 const report=await fetchDirectReport(config,observations.flatMap(o=>o.providerPostId?[o.providerPostId]:[]));
 await db.$transaction(async tx=>{await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext('tiktok-direct:abstract'))::text`;const current=await tx.companyAccountCredential.findUnique({where:{entityId_key:{entityId:'abstract',key:TIKTOK_DIRECT_KEY}},select:{revision:true}});if(current?.revision!==revision)return;
 await tx.tiktokOrganicSnapshot.upsert({where:{entityId:'abstract'},create:{entityId:'abstract',sourceRevision:revision,state:'verified',report},update:{sourceRevision:revision,state:'verified',report}});
 for(const {observationId,post} of directPublishedMatches(observations,report)){const old=observations.find(o=>o.id===observationId)!;await tx.organicPost.updateMany({where:{id:old.id,entityId:'abstract',revision:old.revision},data:{status:'published',publishedAt:new Date(post.publishedAt),permalink:post.permalink??old.permalink,observedAt:new Date(),evidence:'provider_api',revision:{increment:1}}});}
 // A video missing from the public API is never declared failed or deleted.
 });
 }catch{if(revision){const current=await db.companyAccountCredential.findUnique({where:{entityId_key:{entityId:'abstract',key:TIKTOK_DIRECT_KEY}},select:{revision:true}});if(current?.revision===revision)await db.tiktokOrganicSnapshot.upsert({where:{entityId:'abstract'},create:{entityId:'abstract',sourceRevision:revision,state:'needs_attention'},update:{sourceRevision:revision,state:'needs_attention'}});}}
 finally{await db.workerLease.deleteMany({where:{id:'tiktok-direct:abstract',owner}});}
}
