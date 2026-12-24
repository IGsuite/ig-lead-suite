import test from 'node:test';
import assert from 'node:assert/strict';
import {META_BINDINGS,type MetaStored} from '../src/lib/meta-reporting';
import {renewAbstractMeta} from '../src/lib/meta-token-renewal';

const now=new Date('2026-12-23T20:00:00Z'),DAY=86400_000,b=META_BINDINGS.abstract;
const scopes=['ads_read','pages_read_engagement','instagram_basic','instagram_manage_insights'];
const oldToken='old-test-only-'.repeat(5),newToken='new-test-only-'.repeat(5);
const config:MetaStored={entityId:'abstract',accessToken:oldToken,appSecret:'a'.repeat(32),revoked:false,snapshot:{checkedAt:now.toISOString(),expiresAt:new Date(+now+20*DAY).toISOString(),page:{id:b.pageId,name:'Abstract'},instagram:{id:b.instagramId,username:'abstractcapitalgroup'},adAccount:null,report:null,permissions:scopes}};
function provider(options:{scopes?:string[];app?:string;page?:string;failure?:boolean}={}){
 const calls:URL[]=[];
 const fetcher=(async(url:URL|string|Request,init?:RequestInit)=>{const u=new URL(String(url));calls.push(u);assert.equal(u.origin,'https://graph.facebook.com');assert.equal(init?.redirect,'error');assert.equal(init?.method,'GET');
  if(options.failure)throw Error('Private provider message: '+oldToken+config.appSecret);
  if(u.pathname.endsWith('/oauth/access_token')){assert.equal(u.searchParams.get('fb_exchange_token'),oldToken);assert.equal(u.searchParams.get('client_id'),b.appId);assert.equal(u.searchParams.get('set_token_expires_in_60_days'),'true');assert.equal(u.searchParams.has('scope'),false);return Response.json({access_token:newToken,expires_in:60*86400});}
  if(u.pathname.endsWith('/debug_token')){assert.equal(u.searchParams.get('input_token'),newToken);return Response.json({data:{is_valid:true,app_id:options.app??b.appId,expires_at:(+now+60*DAY)/1000,scopes:options.scopes??scopes}});}
  if(u.searchParams.get('fields')?.includes('instagram_business_account'))return Response.json({instagram_business_account:{id:b.instagramId,username:'abstractcapitalgroup'}});
  assert.equal(u.pathname,'/v26.0/'+b.pageId);return Response.json({id:options.page??b.pageId,name:'Abstract'});
 }) as typeof fetch;
 return {calls,fetcher};
}
test('initial automatic renewal verifies exact company/scopes and schedules next renewal in final week',async()=>{
 const f=provider(),result=await renewAbstractMeta(config,f.fetcher,now);assert.equal(result.failed,false);assert.equal(result.attempted,true);assert.equal(result.config.accessToken,newToken);assert.equal(result.config.renewal?.nextAttemptAt,new Date(+now+53*DAY).toISOString());assert.equal(config.accessToken,oldToken);
 const noCalls=provider();assert.equal((await renewAbstractMeta(result.config,noCalls.fetcher,new Date(+now+DAY))).attempted,false);assert.equal(noCalls.calls.length,0);
});
test('revoked, expired and other-company access never attempts renewal',async()=>{
 for(const item of [{...config,revoked:true},{...config,entityId:'takemore' as const},{...config,snapshot:{...config.snapshot,expiresAt:new Date(+now-1).toISOString()}}]){const f=provider();await renewAbstractMeta(item,f.fetcher,now);assert.equal(f.calls.length,0);}
});
test('wrong company, lost scopes or expanded scopes retain original access and delay retries',async()=>{
 for(const options of [{app:'999999999999'},{page:'999999999999'},{scopes:scopes.slice(0,3)},{scopes:[...scopes,'instagram_content_publish']},{failure:true}]){
  const f=provider(options),result=await renewAbstractMeta(config,f.fetcher,now);assert.equal(result.failed,true);assert.equal(result.config.accessToken,oldToken);assert.deepEqual(result.config.snapshot,config.snapshot);assert.equal(result.config.renewal?.nextAttemptAt,new Date(+now+DAY).toISOString());
  const next=provider();await renewAbstractMeta(result.config,next.fetcher,new Date(+now+60000));assert.equal(next.calls.length,0);
 }
});
test('redirects, malformed responses and oversized refresh replies cannot replace stored access',async()=>{
 for(const response of [new Response('{}',{status:302}),new Response('not json'),new Response('x'.repeat(16001)),Response.json({access_token:'short',expires_in:60*86400})]){
  const r=await renewAbstractMeta(config,(async()=>response) as typeof fetch,now);assert.equal(r.failed,true);assert.equal(r.config.accessToken,oldToken);
 }
});
