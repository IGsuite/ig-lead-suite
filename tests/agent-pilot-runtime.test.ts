import test from 'node:test';
import assert from 'node:assert/strict';
import {runPilot} from '../src/lib/agent-pilot-runtime';
import roster from '../src/lib/company-cloud-roster.json';
import {teamRoute} from '../src/lib/company-cloud-team';
const fastRoot='11111111-1111-4111-8111-111111111111',fastTarget={companyId:'abstract-capital-group' as const,rootId:fastRoot};
const report={summary:'Synthetic summary',findings:[],nextSteps:['Owner approval'],blocked:false};
const job=(stage='ava')=>({id:stage,version:2,claimId:'7541fcb6-56bf-4188-a492-2e131e480c17',stage,companyId:stage==='ava'?'abstract-capital-group':'igf-ventures',mode:'reporting',title:'Test',brief:'Bounded task'});
test('Ava and Emma return reports without exposing Abstract raw source to Emma',async()=>{let n=0,calls=0,reads=0;const sent:unknown[]=[];const result=await runPilot({transport:async body=>{const b=body as {action:string};sent.push(body);return b.action==='claim'?{assignment:job(n++?'emma':'ava')}:{saved:true};},source:async()=>{reads++;return {privateMarker:'Ava-only'};},model:async prompt=>{calls++;assert.equal(prompt.includes('Ava-only'),calls===1);return {report,usage:{inputTokens:100,outputTokens:100}};}});assert.equal(result.results.length,2);assert.equal(reads,1);assert.equal(calls,2);assert.equal(sent.length,4);});
test('pause and limits cause no source/model calls',async()=>{for(const key of ['paused','budgetBlocked','dailyLimit']){let calls=0;const r=await runPilot({transport:async()=>({[key]:true,assignment:null}),source:async()=>{calls++;},model:async()=>{calls++;return {report,usage:null};}});assert.equal(calls,0);assert.equal(r.results.length,0);}});
test('uncertain report save stops without another claim or paid retry',async()=>{let paid=0,claims=0;const r=await runPilot({transport:async b=>{if((b as {action:string}).action==='claim'){claims++;return {assignment:job()};}throw Error('Lost response');},source:async()=>null,model:async()=>{paid++;return {report,usage:null};}});assert.equal(r.state,'result_unconfirmed');assert.equal(paid,1);assert.equal(claims,1);});
test('failed model settles uncertainty and oversized input never reaches model',async()=>{let calls=0;const sent:unknown[]=[];await runPilot({transport:async b=>{sent.push(b);return (b as {action:string}).action==='claim'?{assignment:sent.length===1?job():null}:{saved:true};},source:async()=>({large:'x'.repeat(17000)}),model:async()=>{calls++;throw Error('Should not call');}});assert.equal(calls,0);assert.equal((sent[1] as {report:unknown}).report,null);});
test('invalid company assignment is rejected before any source or model access',async()=>{let called=false;await assert.rejects(runPilot({transport:async()=>({assignment:{...job(),companyId:'igf-ventures'}}),source:async()=>{called=true;},model:async()=>{called=true;return {report,usage:null};}}));assert.equal(called,false);});
test('only Abstract marketing lead gets read-only reporting; all other named agents remain summary-only',async()=>{
 for(const agent of roster){let n=0,reads=0,calls=0;const result=await runPilot({transport:async body=>(body as {action:string}).action==='claim'?{assignment:n++?null:{...job(),id:agent.id,stage:agent.id,companyId:agent.companyId,mode:'assignment',chain:teamRoute(agent.id),step:0}}:{saved:true},source:async()=>{reads++;return {company:'Abstract Capital Group',marker:'scoped-report'};},model:async prompt=>{calls++;assert(prompt.includes(agent.id));assert.equal(prompt.includes('scoped-report'),agent.id==='abstract-marketing');return {report,usage:{inputTokens:300,outputTokens:100}};}});assert.equal(result.results[0].status,'owner_review');assert.equal(calls,1);assert.equal(reads,agent.id==='abstract-marketing'?1:0);}
});
test('named worker rejects forged scope and arbitrary or cyclic manager routes before model calls',async()=>{
 const valid={...job(),stage:'abstract-it',companyId:'abstract-capital-group',mode:'assignment',chain:teamRoute('abstract-it'),step:0};
 for(const delta of [{companyId:'igf-ventures'},{chain:['abstract-it','igf-cfo','igf-chief-of-staff']},{chain:['abstract-it','abstract-it']},{step:1},{stage:'unknown-agent'},{stage:'ava'}]){let calls=0;await assert.rejects(runPilot({transport:async()=>({assignment:{...valid,...delta}}),source:async()=>{calls++;},model:async()=>{calls++;return {report,usage:null};}}));assert.equal(calls,0);}
});
test('immediate work claims one exact saved request, including its IGF manager review',async()=>{
 for(const step of [0,1,2]){let claims=0,calls=0;const chain=teamRoute('abstract-marketing');
  const result=await runPilot({transport:async body=>{const b=body as {action:string;target:unknown};if(b.action==='claim'){claims++;assert.deepEqual(b.target,fastTarget);return {assignment:{...job(),id:fastRoot+'-team-'+step,rootId:fastRoot,stage:chain[step],companyId:cloudCompany(chain[step]),mode:'assignment',chain,step}};}return {saved:true};},source:async()=>{throw Error('No raw data');},model:async()=>{calls++;return {report,usage:null};}},fastTarget);
  assert.equal(claims,1);assert.equal(calls,1);assert.equal(result.results.length,1);
 }
});
function cloudCompany(id:string){return id.startsWith('igf-')?'igf-ventures':'abstract-capital-group';}
test('duplicate/limited immediate starts do not fall through to unrelated queued work',async()=>{
 for(const state of [{assignment:null},{assignment:null,paused:true},{assignment:null,budgetBlocked:true},{assignment:null,dailyLimit:true}]){let claims=0,calls=0;await runPilot({transport:async()=>{claims++;return state;},source:async()=>{calls++;},model:async()=>{calls++;return {report,usage:null};}},fastTarget);assert.equal(claims,1);assert.equal(calls,0);}
});
test('mismatched root or source company never reaches a provider; invalid targets never claim',async()=>{
 for(const target of [fastTarget,{...fastTarget,companyId:'igf-ventures' as const}]){let models=0;const sent:unknown[]=[];await runPilot({transport:async body=>{sent.push(body);return (body as {action:string}).action==='claim'?{assignment:{...job(),rootId:target.companyId==='igf-ventures'?fastRoot:'different',stage:'abstract-marketing',mode:'assignment',chain:teamRoute('abstract-marketing'),step:0}}:{saved:true};},source:async()=>null,model:async()=>{models++;return {report,usage:null};}},target);assert.equal(models,0);assert.equal((sent[1] as {report:unknown}).report,null);assert.equal(sent.length,2);}
 let calls=0;await assert.rejects(runPilot({transport:async()=>{calls++;},source:async()=>null,model:async()=>({report,usage:null})},{...fastTarget,rootId:'arbitrary'}));assert.equal(calls,0);
});

test('named Ava reporting source failure is explicit and never leaks errors or retries',async()=>{
 let reads=0,models=0,claims=0;const sent:unknown[]=[];
 await runPilot({transport:async body=>{sent.push(body);return (body as {action:string}).action==='claim'?{assignment:claims++?null:{...job(),stage:'abstract-marketing',mode:'assignment',chain:teamRoute('abstract-marketing'),step:0}}:{saved:true};},source:async()=>{reads++;throw Error('private-credential-marker');},model:async prompt=>{models++;const p=JSON.parse(prompt);assert.equal(p.source.state,'unavailable');assert.equal(prompt.includes('private-credential-marker'),false);return {report:{...report,summary:'Reporting unavailable',blocked:true},usage:null};}});
 assert.equal(reads,1);assert.equal(models,1);assert.equal((sent[1] as {report:{blocked:boolean}}).report.blocked,true);
});
test('fast Ava handoff reads evidence once; Sophia and Emma cannot receive the raw projection',async()=>{
 const chain=teamRoute('abstract-marketing');let reads=0;
 for(const step of [0,1,2]){
  await runPilot({transport:async body=>(body as {action:string}).action==='claim'?{assignment:{...job(),id:fastRoot+'-team-'+step,rootId:fastRoot,stage:chain[step],companyId:cloudCompany(chain[step]),mode:'assignment',chain,step}}:{saved:true},source:async()=>{reads++;return {marker:'Ava-only-read-only-evidence'};},model:async prompt=>{assert.equal(prompt.includes('Ava-only-read-only-evidence'),step===0);return {report,usage:null};}},fastTarget);
 }
 assert.equal(reads,1);
});
