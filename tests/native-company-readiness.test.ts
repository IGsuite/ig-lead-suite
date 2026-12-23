import {test} from 'node:test';
import assert from 'node:assert/strict';
import {nativeCompanyReadiness} from '../src/lib/native-company-readiness';

test('workspace readiness reads the native company with only its existing grant',async()=>{
 let called=false;
 const fetcher=(async(url:unknown,init?:RequestInit)=>{
  called=true;assert.equal(String(url),'https://www.igleadsuite.com/api/providers/company-readiness?entityId=abstract');
  assert.deepEqual(init?.headers,{'x-igf-workspace-context':'test-grant'});
  assert.equal(init?.method,'GET');assert.equal(init?.redirect,'error');assert.equal(init?.cache,'no-store');
  return Response.json({company:{id:'abstract'},messaging:[{id:'sms-sender',state:'active'}]});
 }) as typeof fetch;
 const result=await nativeCompanyReadiness(new Request('https://workspace.example/api/providers/company-readiness?entityId=abstract&other=ignored',{headers:{'x-igf-workspace-context':'test-grant',Cookie:'private-session',Authorization:'private-auth'}}),fetcher);
 assert.ok(called);assert.equal(result.status,200);assert.match(result.headers.get('cache-control')! ,/private, no-store/);assert.equal((await result.json()).messaging[0].state,'active');
});
test('missing grant, provider failures and oversized replies do not invent disconnected status',async()=>{
 let called=false;
 const request=new Request('https://workspace.example/api/providers/company-readiness?entityId=abstract',{headers:{'x-igf-workspace-context':'test-grant'}});
 const unused=(async()=>{called=true;return Response.json({});}) as typeof fetch;
 assert.equal((await nativeCompanyReadiness(new Request(request.url),unused)).status,503);assert.equal(called,false);
 for(const fetcher of [(async()=>new Response('',{status:403})),(async()=>new Response('x'.repeat(131073))),(async()=>{throw Error('provider unavailable');})]){
  const result=await nativeCompanyReadiness(request,fetcher as typeof fetch);assert.equal(result.status,503);assert.match((await result.json()).error,/temporarily unavailable/);
 }
});
