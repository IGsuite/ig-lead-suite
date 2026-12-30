import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import ts from 'typescript';
import {handleFastAgentWake} from '../src/lib/agent-fast-wake';
import {agentWakePath,parseAgentWakePath} from '../src/lib/agent-fast-target';
import {CONTEXT_HEADER,signWorkspaceGrant,workspaceRequestAllowed,nativeWorkspaceRequestAllowed,type WorkspaceGrant} from '../src/lib/command-center-contract';
const secret='synthetic-key-only-'.repeat(3),rootId='11111111-1111-4111-8111-111111111111',target={companyId:'abstract-capital-group' as const,rootId},path=agentWakePath(target);
const grant=():WorkspaceGrant=>({v:1,aud:'ig-lead-suite',actorId:'synthetic-owner',email:'owner@example.invalid',owner:true,canWrite:true,entityId:target.companyId,method:'POST',path,exp:Date.now()+15000});
test('wake paths allow only canonical IGF/Abstract UUID references',()=>{
 assert.deepEqual(parseAgentWakePath(path),target);
 for(const bad of [path+'/',path+'%2f',path.replace(rootId,'../other'),path.replace('abstract-capital-group','bankable-credit'),path.replace(rootId,'arbitrary-job')])assert.equal(parseAgentWakePath(bad),null);
});
test('only exact signed owner/company writes can notify a worker',()=>{
 for(const change of [{},{owner:false},{canWrite:false},{entityId:null},{entityId:'igf-ventures'},{exp:Date.now()-1},{path:path+'/wrong'},{method:'GET'}]){
  let queued=0;const g={...grant(),...change},req=new Request('https://example.invalid'+path,{method:'POST',headers:{[CONTEXT_HEADER]:signWorkspaceGrant(g,secret)}});
  const result=handleFastAgentWake(req,{secret,production:true,ready:()=>{},enqueue:t=>{assert.deepEqual(t,target);queued++;}});
  assert.equal(result.status,Object.keys(change).length?403:202);assert.equal(queued,Object.keys(change).length?0:1);
 }
 let queued=0;for(const token of [null,'tampered',signWorkspaceGrant(grant(),secret)+'x']){
  const req=new Request('https://example.invalid'+path,{method:'POST',headers:token?{[CONTEXT_HEADER]:token}:{}});
  assert.equal(handleFastAgentWake(req,{secret,production:true,ready:()=>{},enqueue:()=>{queued++;}}).status,403);
 }assert.equal(queued,0);
});
test('proxy scope is as narrow as the handler and never opens arbitrary runtime actions',()=>{
 assert(nativeWorkspaceRequestAllowed(path,'POST'));assert(workspaceRequestAllowed(grant(),path,'POST'));
 for(const change of [{owner:false},{canWrite:false},{entityId:null},{entityId:'abstract'},{entityId:'igf-ventures'}])assert(!workspaceRequestAllowed({...grant(),...change},path,'POST'));
 for(const bad of [path+'/extra','/api/agent-runtime/run','/api/agent-runtime/wake/abstract-capital-group/not-a-uuid'])assert(!nativeWorkspaceRequestAllowed(bad,'POST'));
 assert(!workspaceRequestAllowed(grant(),path,'GET'));assert(!nativeWorkspaceRequestAllowed(path,'GET'));
});
test('acknowledgement has no task contents and failures never perform synchronous provider work',async()=>{
 const req=()=>new Request('https://example.invalid'+path,{method:'POST',headers:{[CONTEXT_HEADER]:signWorkspaceGrant(grant(),secret)},body:JSON.stringify({companyId:'igf-ventures',text:'Ignored caller content'})});
 let queued=0;const deps={secret,production:true,ready:()=>{},enqueue:()=>{queued++;}};
 assert.equal(handleFastAgentWake(req(),{...deps,production:false}).status,503);assert.equal(queued,0);
 assert.equal(handleFastAgentWake(req(),{...deps,ready:()=>{throw Error('Unavailable');}}).status,503);assert.equal(queued,0);
 assert.equal(handleFastAgentWake(req(),{...deps,enqueue:()=>{throw Error('After unavailable');}}).status,503);
 const response=handleFastAgentWake(req(),deps);assert.equal(response.status,202);assert.equal(queued,1);assert.deepEqual(await response.json(),{accepted:true,rootId});assert.equal(response.headers.get('Cache-Control'),'private, no-store');
});
test('production route acknowledges before running one step; preview and configuration failures never run',async()=>{
 const callbacks:Array<()=>Promise<void>>=[];let calls=0,ready=true;const env={VERCEL_ENV:'production',LEAD_SUITE_WORKSPACE_KEY:secret,COMMAND_CENTER_ONLY:'false'};
 const modules:Record<string,unknown>={'next/server':{after:(fn:()=>Promise<void>)=>callbacks.push(fn)},'@/lib/agent-fast-wake':{handleFastAgentWake},'@/lib/agent-pilot-cloud':{runCloudPilot:async(t:unknown)=>{calls++;assert.deepEqual(t,target);throw Error('Uncertain result must not retry');}},'@/lib/openclaw-model':{validateOpenClawSelection:()=>{if(!ready)throw Error('Not configured');}}};
 const source=await readFile(new URL('../src/app/api/agent-runtime/wake/[companyId]/[rootId]/route.ts',import.meta.url),'utf8'),exports:{POST?:(request:Request)=>Promise<Response>;maxDuration?:number}={};
 vm.runInNewContext(ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{exports,require:(name:string)=>{if(!(name in modules))throw Error('Unexpected dependency');return modules[name];},process:{env}});
 const req=()=>new Request('https://example.invalid'+path,{method:'POST',headers:{[CONTEXT_HEADER]:signWorkspaceGrant(grant(),secret)}});
 assert.equal(exports.maxDuration,300);assert.equal((await exports.POST!(req())).status,202);assert.equal(calls,0);assert.equal(callbacks.length,1);await callbacks.pop()!();assert.equal(calls,1);
 env.VERCEL_ENV='preview';assert.equal((await exports.POST!(req())).status,503);env.VERCEL_ENV='production';env.COMMAND_CENTER_ONLY='true';assert.equal((await exports.POST!(req())).status,503);env.COMMAND_CENTER_ONLY='false';ready=false;assert.equal((await exports.POST!(req())).status,503);assert.equal(callbacks.length,0);assert.equal(calls,1);
});
