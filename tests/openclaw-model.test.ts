import test from 'node:test';
import assert from 'node:assert/strict';
import {openClawModel,validateOpenClawSelection} from '../src/lib/openclaw-model';
import type {PilotAssignment} from '../src/lib/agent-pilot-runtime';
const env={COMPANY_AGENT_ENGINE:'openclaw',OPENCLAW_IGF_BRIDGE_TOKEN:'i'.repeat(48),OPENCLAW_ABSTRACT_BRIDGE_TOKEN:'a'.repeat(48)};
const job={id:'11111111-1111-4111-8111-111111111111',claimId:'22222222-2222-4222-8222-222222222222',companyId:'abstract-capital-group',stage:'abstract-marketing',version:2,mode:'assignment',chain:['abstract-marketing','igf-cmo','igf-chief-of-staff'],step:0,title:'Draft only',brief:'Preserve current assets.'} as PilotAssignment;
const prompt=JSON.stringify({companyId:job.companyId,stage:job.stage});
const report={summary:'Synthetic draft only',findings:[],nextSteps:[],blocked:false};
test('activation configuration is checked before a job can be claimed',()=>{
 validateOpenClawSelection({});validateOpenClawSelection({COMPANY_AGENT_ENGINE:'direct'});validateOpenClawSelection(env);
 for(const bad of [{COMPANY_AGENT_ENGINE:'typo'},{COMPANY_AGENT_ENGINE:'openclaw'},{...env,OPENCLAW_IGF_BRIDGE_TOKEN:env.OPENCLAW_ABSTRACT_BRIDGE_TOKEN}])assert.throws(()=>validateOpenClawSelection(bad));
});
test('company transport uses only its fixed HTTPS bridge and preserves exact claim',async()=>{
 let calls=0;const request=(async(url,init)=>{calls++;assert.equal(url,'https://agents.igfventures.com/abstract/v1/jobs');assert.equal(init?.redirect,'error');assert.equal((init?.headers as Record<string,string>).Authorization,'Bearer '+env.OPENCLAW_ABSTRACT_BRIDGE_TOKEN);const body=JSON.parse(String(init?.body));assert.equal(body.agentId,job.stage);assert.equal(body.claimId,job.claimId);assert.deepEqual(body.images,[]);return Response.json({report,usage:{inputTokens:300,outputTokens:100}});}) as typeof fetch;
 assert.deepEqual((await openClawModel(prompt,job,[],env,request)).report,report);assert.equal(calls,1);
 await assert.rejects(openClawModel(prompt,{...job,companyId:'igf-ventures'},[],env,request));assert.equal(calls,1);
 await assert.rejects(openClawModel(JSON.stringify({companyId:'igf-ventures',stage:job.stage}),job,[],env,request));assert.equal(calls,1);
});
test('an uncertain OpenClaw response never falls back or retries',async()=>{
 let calls=0;await assert.rejects(openClawModel(prompt,job,[],env,async()=>{calls++;return new Response('unavailable',{status:503});}));assert.equal(calls,1);
 await assert.rejects(openClawModel(prompt,job,[],env,async()=>Response.json({report,usage:{inputTokens:100,outputTokens:2001}})));
 await assert.rejects(openClawModel(prompt,job,[],env,async()=>Response.json({report:{...report,publish:true},usage:null})));
});
