import type {ImagePart} from 'ai';
import {pilotReport,type PilotAssignment} from './agent-pilot-runtime';
import {cloudAgent} from './company-cloud-team';
const origins={
 'igf-ventures':{url:'https://agents.igfventures.com/igf/v1/jobs',key:'OPENCLAW_IGF_BRIDGE_TOKEN'},
 'abstract-capital-group':{url:'https://agents.igfventures.com/abstract/v1/jobs',key:'OPENCLAW_ABSTRACT_BRIDGE_TOKEN'},
} as const;
export function validateOpenClawSelection(env:Record<string,string|undefined>=process.env){
 if(!env.COMPANY_AGENT_ENGINE||env.COMPANY_AGENT_ENGINE==='direct')return;
 if(env.COMPANY_AGENT_ENGINE!=='openclaw')throw Error('Unknown selected agent runtime.');
 const keys=[env.OPENCLAW_IGF_BRIDGE_TOKEN,env.OPENCLAW_ABSTRACT_BRIDGE_TOKEN];if(keys.some(k=>!k||k.length<48)||keys[0]===keys[1])throw Error('Distinct company bridge credentials required before claiming any task.');
}
export async function openClawModel(prompt:string,job:PilotAssignment,images:ImagePart[],env:Record<string,string|undefined>=process.env,request:typeof fetch=fetch){
 if(env.COMPANY_AGENT_ENGINE!=='openclaw')throw Error('OpenClaw runtime is not selected.');
 const agentId=job.stage==='ava'?'abstract-marketing':job.stage==='emma'?'igf-chief-of-staff':job.stage;
 if(cloudAgent(agentId).companyId!==job.companyId||Buffer.byteLength(prompt)>16000||images.length>3)throw Error('Invalid company assignment.');
 const target=origins[job.companyId],token=env[target.key];if(!token||token.length<48||env.OPENCLAW_IGF_BRIDGE_TOKEN===env.OPENCLAW_ABSTRACT_BRIDGE_TOKEN)throw Error('Distinct company bridge credentials required.');
 const p=JSON.parse(prompt);if(p.companyId!==job.companyId||p.stage!==job.stage)throw Error('Prompt scope mismatch.');
 const encoded=images.map(image=>{if(image.mediaType!=='image/png'||!(image.image instanceof Uint8Array)||image.image.length>4*1024*1024||![137,80,78,71,13,10,26,10].every((n,i)=>image.image instanceof Uint8Array&&image.image[i]===n))throw Error('Private PNG required.');return Buffer.from(image.image).toString('base64');});
 const response=await request(target.url,{method:'POST',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(100000),headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({companyId:job.companyId,agentId,id:job.id,claimId:job.claimId,prompt,images:encoded})});
 if(!response.ok){await response.body?.cancel();throw Error('OpenClaw run not confirmed; no fallback or retry.');}
 const reader=response.body?.getReader();if(!reader)throw Error('Empty OpenClaw response.');let size=0;const parts:Uint8Array[]=[];for(;;){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>100000){await reader.cancel();throw Error('Oversized OpenClaw response.');}parts.push(value);}const result=JSON.parse(Buffer.concat(parts).toString('utf8')),report=pilotReport.parse(result.report),u=result.usage;
 if(u!==null&&(!u||!Number.isSafeInteger(u.inputTokens)||u.inputTokens<0||u.inputTokens>400000||!Number.isSafeInteger(u.outputTokens)||u.outputTokens<0||u.outputTokens>2000))throw Error('Unexpected model usage.');
 return {report,usage:u as {inputTokens:number;outputTokens:number}|null};
}
