import test from "node:test";
import assert from "node:assert/strict";
import {metaOrganicView,sharedMetaConnectionView} from "../src/lib/meta-organic-view";
import {META_BINDINGS,metaRenewInput} from "../src/lib/meta-reporting";
const now=new Date("2026-12-22T21:00:00Z");
test("token-only renewal rejects app-secret, mapping and permission-policy replacements",()=>{
 const input={entityId:"abstract",action:"renew",revision:7,accessToken:"synthetic-renewal-token-".repeat(3),approvedScope:"meta_reporting_only"};
 assert.equal(metaRenewInput.safeParse(input).success,true);
 for(const extra of [{appSecret:"a".repeat(32)},{binding:META_BINDINGS.abstract},{adAccountId:"1111545258258675"},{approvedScope:"publish"},{revision:-1},{accessToken:"short"}])assert.equal(metaRenewInput.safeParse({...input,...extra}).success,false);
});
function snapshot(){
 const section={state:"verified",checkedAt:now.toISOString(),lastSuccessfulAt:now.toISOString(),truncated:false,detail:"Fixture",posts:[]};
 return {sourceRevision:7,expiresAt:new Date("2026-12-26T00:00:00Z"),report:{entityId:"abstract",checkedAt:now.toISOString(),source:"meta_direct",pageId:"123",instagramId:"456",instagramInsightsAccess:false,facebook:{...section},facebookScheduled:{...section},instagram:{...section},accessToken:"must-not-escape",appSecret:"must-not-escape"}};
}
test("embedded reads use metadata and a secret-free schema projection with no vault configuration",()=>{
 const result=metaOrganicView("abstract",{revision:7},snapshot(),now);
 assert.equal(result.automaticRefreshEnabled,true);assert.equal(result.report?.instagram.state,"verified");
 assert.equal(JSON.stringify(result).includes("must-not-escape"),false);
 assert.equal(metaOrganicView("abstract",null,snapshot(),now).report,null);
 assert.throws(()=>metaOrganicView("bankable-credit",{revision:7},snapshot(),now),/Company report mismatch/);
});
test("shared Meta account reports preserve company binding, deny management and strip credential fields",()=>{
 const row=snapshot(),b=META_BINDINGS.abstract;
 const report={...row.report,pageId:b.pageId,instagramId:b.instagramId,connection:{binding:b,revoked:false,accessToken:"nested-secret",appSecret:"nested-secret",snapshot:{checkedAt:now.toISOString(),expiresAt:row.expiresAt.toISOString(),page:{id:b.pageId,name:"Fixture"},instagram:{id:b.instagramId,username:"fixture"},adAccount:null,report:null,permissions:["ads_read"]}}};
 const input={...row,report};
 const result=sharedMetaConnectionView("abstract",{revision:7},input,now);
 assert.equal(result.state,"verified");assert.equal(result.isAdmin,false);assert.equal(result.vaultConfigured,false);
 assert.equal(JSON.stringify(result).includes("nested-secret"),false);assert.equal(JSON.stringify(result).includes("must-not-escape"),false);
 assert.equal(result.binding?.pageId,b.pageId);
 assert.equal(sharedMetaConnectionView("abstract",{revision:8},input,now).state,"needs_attention");
 assert.equal(sharedMetaConnectionView("abstract",{revision:7},input,new Date("2026-12-27T00:00:00Z")).state,"expired");
 assert.equal(sharedMetaConnectionView("abstract",{revision:7},input,new Date(now.getTime()+46*60_000)).state,"stale");
 assert.throws(()=>sharedMetaConnectionView("abstract",{revision:7},{...input,report:{...report,pageId:"999999999"}},now),/binding mismatch/);
 assert.equal(sharedMetaConnectionView("abstract",null,input,now).snapshot,null);
});
test("expired or replaced provider access never presents a current shared report",()=>{
 for(const [revision,date] of [[8,now],[7,new Date("2026-12-27T00:00:00Z")]] as const){
  const result=metaOrganicView("abstract",{revision},snapshot(),date);
  assert.equal(result.automaticRefreshEnabled,false);assert.equal(result.report?.facebook.state,"needs_access");
  assert.equal(result.report?.facebook.lastSuccessfulAt,now.toISOString());
 }
 const stale=metaOrganicView("abstract",{revision:7},snapshot(),new Date(now.getTime()+46*60_000));
 assert.equal(stale.report?.instagram.state,"stale");assert.equal(stale.report?.instagram.lastSuccessfulAt,now.toISOString());
});
