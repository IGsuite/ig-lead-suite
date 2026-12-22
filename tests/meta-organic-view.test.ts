import test from "node:test";
import assert from "node:assert/strict";
import {metaOrganicView} from "../src/lib/meta-organic-view";
const now=new Date("2026-12-22T21:00:00Z");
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
test("expired or replaced provider access never presents a current shared report",()=>{
 for(const [revision,date] of [[8,now],[7,new Date("2026-12-27T00:00:00Z")]] as const){
  const result=metaOrganicView("abstract",{revision},snapshot(),date);
  assert.equal(result.automaticRefreshEnabled,false);assert.equal(result.report?.facebook.state,"needs_access");
  assert.equal(result.report?.facebook.lastSuccessfulAt,now.toISOString());
 }
 const stale=metaOrganicView("abstract",{revision:7},snapshot(),new Date(now.getTime()+46*60_000));
 assert.equal(stale.report?.instagram.state,"stale");assert.equal(stale.report?.instagram.lastSuccessfulAt,now.toISOString());
});
