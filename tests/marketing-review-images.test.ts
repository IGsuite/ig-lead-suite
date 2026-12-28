import test from 'node:test';
import assert from 'node:assert/strict';
import {privateReviewImages} from '../src/lib/marketing-review-images';
import {runPilot,type PilotAssignment} from '../src/lib/agent-pilot-runtime';
const uuid='11111111-1111-4111-8111-111111111111',asset='22222222-2222-4222-8222-222222222222';
const job:PilotAssignment={id:uuid,version:2,claimId:uuid,companyId:'abstract-capital-group',stage:'abstract-marketing',mode:'assignment',chain:['abstract-marketing','igf-cmo','igf-chief-of-staff'],step:0,title:'Review',brief:'Review each image.',creativeReview:{batchId:uuid,items:[{postId:'P01',assetId:asset,caption:'HELOC draft'}]}};
const png=new Uint8Array([137,80,78,71,13,10,26,10]);
test('images use the fixed private HQ endpoint and exact claim, never a model-supplied URL',async()=>{
 let calls=0;
 const request=(async(url,init)=>{calls++;assert.equal(url,'https://command.igfventures.com/api/agent-pilot/creative-image');assert.equal(init?.redirect,'error');assert.deepEqual(JSON.parse(String(init?.body)),{jobId:uuid,version:2,claimId:uuid,assetId:asset});return new Response(png,{headers:{'Content-Type':'image/png'}});}) as typeof fetch;
 const images=await privateReviewImages(job,async()=>'synthetic-token',request);assert.equal(calls,1);assert.equal(images.length,1);assert.equal(images[0].mediaType,'image/png');
 await assert.rejects(privateReviewImages({...job,stage:'igf-cfo'},async()=>'synthetic',request));assert.equal(calls,1);
});
test('unavailable, wrong-format or oversized images fail closed',async()=>{
 for(const response of [new Response('missing',{status:403}),new Response('<svg/>',{headers:{'Content-Type':'image/svg+xml'}}),new Response(new Uint8Array(4*1024*1024+1),{headers:{'Content-Type':'image/png'}})])await assert.rejects(privateReviewImages(job,async()=>'synthetic',async()=>response));
});
test('worker passes the complete image/caption assignment and rejects incomplete per-post coverage without retry',async()=>{
 for(const complete of [true,false]){
  let claims=0,models=0;const finishes:unknown[]=[];
  await runPilot({transport:async(raw)=>{const p=raw as {action:string};if(p.action==='claim')return claims++===0?{assignment:job}:{assignment:null};finishes.push(raw);return {saved:true};},source:async()=>{throw Error('No broad source reads for creative review.');},model:async(prompt,supplied)=>{models++;assert.equal(supplied?.creativeReview?.items[0].assetId,asset);assert(prompt.includes('HELOC draft'));return {report:{summary:'Draft review',findings:[complete?'P01: Add foreclosure disclosure.':'Looks fine.'],nextSteps:[],blocked:false},usage:{inputTokens:500,outputTokens:100}};}});
  assert.equal(models,1);assert.equal(finishes.length,1);assert.equal((finishes[0] as {report:unknown}).report===null,!complete);
 }
});
