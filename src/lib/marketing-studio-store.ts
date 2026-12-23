import {randomUUID} from 'node:crypto';
import {getPrisma} from './db';
import {studioContentSchema,studioTransition,type StudioActor,type StudioCommand,type StudioState} from './marketing-studio';

export async function listStudioDrafts(){
 const db=getPrisma();
 const [drafts,assets]=await Promise.all([
  db.marketingStudioDraft.findMany({where:{entityId:'abstract'},orderBy:{updatedAt:'desc'},take:200,include:{events:{orderBy:{createdAt:'desc'},take:20,select:{id:true,action:true,actor:true,revision:true,note:true,createdAt:true}}}}),
  db.adAsset.findMany({where:{brandId:'abstract'},select:{id:true,name:true,mimeType:true},orderBy:{updatedAt:'desc'},take:500}),
 ]);
 return {drafts:drafts.map(d=>({...d,content:studioContentSchema.parse(d.content)})),assets};
}
export async function mutateStudioDraft(command:StudioCommand,actor:StudioActor){
 if(!actor.canWrite)throw Error('Content editing access is required.');
 const db=getPrisma();
 return db.$transaction(async tx=>{
  if('content'in command&&command.content.assetId){
   const asset=await tx.adAsset.findFirst({where:{id:command.content.assetId,brandId:'abstract'},select:{id:true,mimeType:true}});
   if(!asset||!/^image\/(?:png|jpeg|webp)$|^video\/(?:mp4|webm|quicktime)$/.test(asset.mimeType))throw Error('Choose an image or video from Abstract’s own library.');
  }
  if(command.action==='create'){
   const draft=await tx.marketingStudioDraft.create({data:{id:randomUUID(),entityId:'abstract',content:command.content,createdBy:actor.id,updatedBy:actor.id}});
   await tx.marketingStudioEvent.create({data:{id:randomUUID(),entityId:'abstract',draftId:draft.id,action:'create',actor:actor.id,revision:1,snapshot:command.content}});
   return draft;
  }
  const old=await tx.marketingStudioDraft.findFirst({where:{id:command.id,entityId:'abstract'}});
  if(!old)throw Error('Draft not found.');
  const next=studioTransition({...old,content:studioContentSchema.parse(old.content)} as StudioState,command.action,actor,command);
  const changed=await tx.marketingStudioDraft.updateMany({where:{id:old.id,entityId:'abstract',revision:command.revision},data:{status:next.status,revision:next.revision,content:next.content,contentVersion:next.contentVersion,approvedContentVersion:next.approvedContentVersion,approvedBy:next.approvedBy,approvedAt:next.approvedAt,plannedAt:next.plannedAt,reviewNote:next.reviewNote,updatedBy:actor.id}});
  if(changed.count!==1)throw Error('This draft changed. Reload it before continuing.');
  await tx.marketingStudioEvent.create({data:{id:randomUUID(),entityId:'abstract',draftId:old.id,action:command.action,actor:actor.id,revision:next.revision,snapshot:next.content,note:next.reviewNote}});
  return tx.marketingStudioDraft.findUniqueOrThrow({where:{id:old.id}});
 });
}
/** Reserve usage before calling the model; never send customer or mailbox data. */
export async function reserveStudioGeneration(actor:StudioActor){
 return getPrisma().$transaction(async tx=>{
  await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${`studio-ai:${actor.id}`}))::text`;
  const recent=await tx.marketingStudioEvent.count({where:{actor:actor.id,action:'ai_requested',createdAt:{gt:new Date(Date.now()-3600_000)}}});
  if(recent>=20)throw Error('The hourly drafting limit has been reached. You can still edit and save content.');
  await tx.marketingStudioEvent.create({data:{id:randomUUID(),entityId:'abstract',action:'ai_requested',actor:actor.id,revision:0}});
 });
}
