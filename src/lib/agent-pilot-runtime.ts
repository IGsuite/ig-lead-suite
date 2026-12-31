import {agentWakePath,type FastAgentTarget} from './agent-fast-target';
import {z} from 'zod';
import {teamAgentId,cloudAgent,teamRoute} from './company-cloud-team';
export const reviewImage=z.object({postId:z.string().regex(/^P(?:0[1-9]|1[0-9]|2[01])$/),assetId:z.string().uuid(),caption:z.string().trim().min(1).max(1500)}).strict();
export const reviewBundle=z.object({batchId:z.string().uuid(),items:z.array(reviewImage).min(1).max(3)}).strict().refine(v=>new Set(v.items.map(i=>i.postId)).size===v.items.length&&new Set(v.items.map(i=>i.assetId)).size===v.items.length);
export const pilotReport=z.object({summary:z.string().trim().min(1).max(3000),findings:z.array(z.string().trim().min(1).max(600)).max(8),nextSteps:z.array(z.string().trim().min(1).max(600)).max(8),blocked:z.boolean()}).strict();
const assignment=z.object({rootId:z.string().min(1).max(100).optional(),creativeReview:reviewBundle.optional(),id:z.string().min(1).max(100),version:z.number().int().positive(),claimId:z.string().uuid(),stage:z.union([z.enum(['ava','emma']),teamAgentId]),companyId:z.enum(['abstract-capital-group','igf-ventures']),mode:z.enum(['reporting','copy','assignment']),chain:z.array(teamAgentId).max(4).default([]),step:z.number().int().min(0).max(3).default(0),title:z.string().max(160),brief:z.string().max(4000)}).passthrough().refine(v=>{if(v.creativeReview&&(v.mode!=='assignment'||v.chain[0]!=='abstract-marketing'||!['abstract-marketing','igf-cmo'].includes(v.stage)))return false;if(v.mode==='assignment'){if(v.stage==='ava'||v.stage==='emma')return false;return cloudAgent(v.stage).companyId===v.companyId&&JSON.stringify(v.chain)===JSON.stringify(v.chain.length?teamRoute(v.chain[0]):[])&&v.chain[v.step]===v.stage;}return (v.stage==='ava'||v.stage==='emma')&&!v.chain.length&&v.step===0&&(v.stage==='ava'?v.companyId==='abstract-capital-group':v.companyId==='igf-ventures');});
export type PilotAssignment=z.infer<typeof assignment>;
export type PilotUsage={inputTokens:number;outputTokens:number}|null;
type Dependencies={transport:(body:unknown)=>Promise<unknown>;source:()=>Promise<unknown>;model:(prompt:string,job?:PilotAssignment)=>Promise<{report:unknown;usage:PilotUsage}>};
export async function runPilot(deps:Dependencies,target?:FastAgentTarget){
 if(target)agentWakePath(target);
 const results:{id:string;stage:string;status:string}[]=[];
 for(let i=0;i<(target?1:2);i++){
  const raw=await deps.transport({action:'claim',protocol:2,imageReview:1,marketingTeam:1,...(target?{target}:{})}) as {assignment?:unknown;paused?:boolean;budgetBlocked?:boolean;dailyLimit?:boolean};
  if(!raw.assignment)return {state:raw.paused?'paused':raw.budgetBlocked?'budget_limit':raw.dailyLimit?'daily_limit':'idle',results};
  const job=assignment.parse(raw.assignment);let report:z.infer<typeof pilotReport>|null=null,usage:PilotUsage=null;
  try{
   if(target&&(job.rootId!==target.rootId||cloudAgent(job.chain[0]||job.stage).companyId!==target.companyId))throw Error('Claim does not match the authorized chat request.');
   // Only Abstract's marketing lead receives the existing secret-free reporting
   // projection. Fixed IGF review steps receive the saved summary, never raw data.
   const canReadMarketing=job.companyId==='abstract-capital-group'&&(
    job.stage==='ava'&&job.mode==='reporting'||
    job.stage==='abstract-marketing'&&job.mode==='assignment'&&job.step===0&&!job.creativeReview
   );
   const source=canReadMarketing?await deps.source().catch(()=>({company:'Abstract Capital Group',state:'unavailable',detail:'Read-only reporting evidence could not be loaded. Do not infer healthy status, failures or zero metrics. Report this access gap for Issac.'})):null;
   const prompt=JSON.stringify({companyId:job.companyId,stage:job.stage,title:job.title,brief:job.brief,...(job.creativeReview?{creativeReview:job.creativeReview}:{}),source});
   if(Buffer.byteLength(prompt,'utf8')>16000)throw Error('Input limit');
   const out=await deps.model(prompt,job);
   if(out.usage&&Number.isSafeInteger(out.usage.inputTokens)&&out.usage.inputTokens>=0&&out.usage.inputTokens<=400000&&Number.isSafeInteger(out.usage.outputTokens)&&out.usage.outputTokens>=0&&out.usage.outputTokens<=2000)usage=out.usage;
   report=pilotReport.parse(out.report);
   if(job.creativeReview&&job.creativeReview.items.some(i=>!report!.findings.some(f=>f.startsWith(i.postId+':'))))throw Error('Per-post image review coverage incomplete.');
  }catch{report=null;/* No retry: a provider response may be billable even when uncertain. */}
  try{const saved=await deps.transport({action:'finish',id:job.id,version:job.version,claimId:job.claimId,report,usage}) as {saved?:boolean};if(!saved.saved)throw Error('Unconfirmed');}
  catch{return {state:'result_unconfirmed',results:[...results,{id:job.id,stage:job.stage,status:'unconfirmed'}]};}
  results.push({id:job.id,stage:job.stage,status:report?'owner_review':'needs_review'});
 }
 return {state:'processed',results};
}
