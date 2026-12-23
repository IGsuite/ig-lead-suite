import {z} from 'zod';
import type {SessionPayload} from './auth';

export const studioContentSchema=z.object({
 platform:z.enum(['instagram','facebook','tiktok']),
 format:z.enum(['image','carousel','reel']),
 intent:z.enum(['educational','motivational','product','humor']),
 title:z.string().trim().min(1).max(120),
 brief:z.string().trim().max(2000),
 headline:z.string().trim().max(160),
 caption:z.string().trim().max(5000),
 script:z.string().trim().max(8000),
 visualBrief:z.string().trim().max(3000),
 assetId:z.string().max(150).nullable(),
 proposedAt:z.string().datetime({offset:true}).nullable(),
}).strict();
export type StudioContent=z.infer<typeof studioContentSchema>;
export type StudioStatus='draft'|'in_review'|'changes_requested'|'approved'|'planned';
export type StudioState={status:StudioStatus;revision:number;contentVersion:number;approvedContentVersion:number|null;approvedBy:string|null;approvedAt:Date|null;plannedAt:Date|null;reviewNote:string;content:StudioContent};
export type StudioActor={id:string;owner:boolean;canWrite:boolean};
export const studioCommandSchema=z.discriminatedUnion('action',[
 z.object({action:z.literal('create'),entityId:z.literal('abstract'),content:studioContentSchema}).strict(),
 z.object({action:z.literal('edit'),entityId:z.literal('abstract'),id:z.string().uuid(),revision:z.number().int().positive(),content:studioContentSchema}).strict(),
 z.object({action:z.enum(['submit','approve','request_changes','plan']),entityId:z.literal('abstract'),id:z.string().uuid(),revision:z.number().int().positive(),note:z.string().trim().max(2000).default('')}).strict(),
]);
export type StudioCommand=z.infer<typeof studioCommandSchema>;
/** Existing signed company sessions remain the only source of authority. */
export function studioActor(session:SessionPayload|null):StudioActor|null{
 if(!session||session.role==='setup')return null;
 if(session.workspace){
  if(session.workspace.entityId!=='abstract'&&!(session.workspace.owner&&session.workspace.entityId===null))return null;
  return {id:session.email,owner:session.workspace.owner,canWrite:session.workspace.canWrite};
 }
 if(session.role!=='admin'&&!session.allowedEntityIds.includes('abstract'))return null;
 return {id:session.email,owner:session.role==='admin',canWrite:true};
}
export function validateStudioSubmission(c:StudioContent){
 if(!c.headline||!c.caption||!c.visualBrief)throw Error('Add a headline, caption and visual direction before submitting.');
 if(c.format==='reel'&&!c.script)throw Error('Add the reel script before submitting.');
 if(c.platform==='tiktok'&&c.format!=='reel')throw Error('TikTok content must be a reel.');
}
/** Approval binds the exact content version. Editing always removes approval and planned dates. */
export function studioTransition(row:StudioState,action:Exclude<StudioCommand['action'],'create'>,actor:StudioActor,input:{revision:number;content?:StudioContent;note?:string},now=new Date()):StudioState{
 if(!actor.canWrite)throw Error('Content editing access is required.');
 if(row.revision!==input.revision)throw Error('This draft changed. Reload it before continuing.');
 const next={...row,revision:row.revision+1};
 if(action==='edit'){
  if(!input.content)throw Error('Content is required.');
  return {...next,content:studioContentSchema.parse(input.content),contentVersion:row.contentVersion+1,status:'draft',approvedContentVersion:null,approvedBy:null,approvedAt:null,plannedAt:null,reviewNote:''};
 }
 if(action==='submit'){
  if(!['draft','changes_requested'].includes(row.status))throw Error('Only editable drafts can be submitted.');
  validateStudioSubmission(row.content);return {...next,status:'in_review',reviewNote:''};
 }
 if(!actor.owner)throw Error('Only the owner can review or plan content.');
 if(action==='plan'){
  if(row.status!=='approved'||row.approvedContentVersion!==row.contentVersion||!row.approvedBy||!row.approvedAt)throw Error('The current content must be approved first.');
  const date=row.content.proposedAt?new Date(row.content.proposedAt):null;
  if(!date||date.getTime()<=now.getTime())throw Error('Choose a future proposed date before approval.');
  return {...next,status:'planned',plannedAt:date};
 }
 if(row.status!=='in_review')throw Error('This draft is not awaiting review.');
 if(action==='request_changes'){
  if(!input.note?.trim())throw Error('Tell the writer what to change.');
  return {...next,status:'changes_requested',reviewNote:input.note.trim()};
 }
 validateStudioSubmission(row.content);
 return {...next,status:'approved',approvedContentVersion:row.contentVersion,approvedBy:actor.id,approvedAt:now,reviewNote:input.note?.trim()||''};
}
