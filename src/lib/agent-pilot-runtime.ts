import {z} from 'zod';
import {teamAgentId,cloudAgent,teamRoute} from './company-cloud-team';
export const pilotReport=z.object({summary:z.string().trim().min(1).max(3000),findings:z.array(z.string().trim().min(1).max(600)).max(8),nextSteps:z.array(z.string().trim().min(1).max(600)).max(8),blocked:z.boolean()}).strict();
const assignment=z.object({id:z.string().min(1).max(100),version:z.number().int().positive(),claimId:z.string().uuid(),stage:z.union([z.enum(['ava','emma']),teamAgentId]),companyId:z.enum(['abstract-capital-group','igf-ventures']),mode:z.enum(['reporting','copy','assignment']),chain:z.array(teamAgentId).max(4).default([]),step:z.number().int().min(0).max(3).default(0),title:z.string().max(160),brief:z.string().max(4000)}).passthrough().refine(v=>{if(v.mode==='assignment'){if(v.stage==='ava'||v.stage==='emma')return false;return cloudAgent(v.stage).companyId===v.companyId&&JSON.stringify(v.chain)===JSON.stringify(v.chain.length?teamRoute(v.chain[0]):[])&&v.chain[v.step]===v.stage;}return (v.stage==='ava'||v.stage==='emma')&&!v.chain.length&&v.step===0&&(v.stage==='ava'?v.companyId==='abstract-capital-group':v.companyId==='igf-ventures');});
export type PilotAssignment=z.infer<typeof assignment>;
export type PilotUsage={inputTokens:number;outputTokens:number}|null;
type Dependencies={transport:(body:unknown)=>Promise<unknown>;source:()=>Promise<unknown>;model:(prompt:string)=>Promise<{report:unknown;usage:PilotUsage}>};
export async function runPilot(deps:Dependencies){
 const results:{id:string;stage:string;status:string}[]=[];
 for(let i=0;i<2;i++){
  const raw=await deps.transport({action:'claim',protocol:2}) as {assignment?:unknown;paused?:boolean;budgetBlocked?:boolean;dailyLimit?:boolean};
  if(!raw.assignment)return {state:raw.paused?'paused':raw.budgetBlocked?'budget_limit':raw.dailyLimit?'daily_limit':'idle',results};
  const job=assignment.parse(raw.assignment);let report:z.infer<typeof pilotReport>|null=null,usage:PilotUsage=null;
  try{
   const source=job.stage==='ava'&&job.mode==='reporting'?await deps.source():null;
   const prompt=JSON.stringify({companyId:job.companyId,stage:job.stage,title:job.title,brief:job.brief,source});
   if(Buffer.byteLength(prompt,'utf8')>16000)throw Error('Input limit');
   const out=await deps.model(prompt);
   if(out.usage&&Number.isSafeInteger(out.usage.inputTokens)&&out.usage.inputTokens>=0&&out.usage.inputTokens<=400000&&Number.isSafeInteger(out.usage.outputTokens)&&out.usage.outputTokens>=0&&out.usage.outputTokens<=2000)usage=out.usage;
   report=pilotReport.parse(out.report);
  }catch{/* No retry: a provider response may be billable even when uncertain. */}
  try{const saved=await deps.transport({action:'finish',id:job.id,version:job.version,claimId:job.claimId,report,usage}) as {saved?:boolean};if(!saved.saved)throw Error('Unconfirmed');}
  catch{return {state:'result_unconfirmed',results:[...results,{id:job.id,stage:job.stage,status:'unconfirmed'}]};}
  results.push({id:job.id,stage:job.stage,status:report?'owner_review':'needs_review'});
 }
 return {state:'processed',results};
}
