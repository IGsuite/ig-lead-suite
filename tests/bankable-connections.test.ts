import test from "node:test";
import assert from "node:assert/strict";
import type { SessionPayload } from "../src/lib/auth";
import { integrationCompany, integrationCompanyNames, canManageIntegration } from "../src/lib/integration-companies";
import { tiktokBindingFor, fetchTiktokReport, publicTiktokState, TIKTOK_ACCOUNT } from "../src/lib/tiktok-reporting";
import { BANKABLE_META_BINDING, verifyMetaReporting, publicMetaState } from "../src/lib/meta-reporting";

const now = new Date("2026-12-22T12:00:00Z");
test("Bankable is selectable, and company owners cannot configure another company's connection", () => {
  assert.equal(integrationCompany.parse("bankable-credit"), "bankable-credit");
  assert.equal(integrationCompanyNames["bankable-credit"], "Bankable Credit");
  const session = {role:"member",email:"owner@example.test",allowedEntityIds:["bankable-credit"],workspace:{owner:true,canWrite:true,entityId:"bankable-credit"}} as SessionPayload;
  assert.equal(canManageIntegration(session,"bankable-credit",true),true);
  assert.equal(canManageIntegration(session,"abstract",true),false);
  assert.equal(canManageIntegration({...session,workspace:{...session.workspace!,canWrite:false}},"bankable-credit",true),false);
});
test("Bankable TikTok requires its branded username and a separate provider account", async () => {
  const binding = {accountId:"bankable-fixture-account",username:"bankablecredit"};
  assert.deepEqual(tiktokBindingFor({entityId:"bankable-credit",binding}),binding);
  assert.throws(()=>tiktokBindingFor({entityId:"bankable-credit"}));
  assert.throws(()=>tiktokBindingFor({entityId:"bankable-credit",binding:{...binding,username:"othercompany"}}));
  assert.throws(()=>tiktokBindingFor({entityId:"bankable-credit",binding:{...binding,accountId:TIKTOK_ACCOUNT}}));
  const row={account_id:binding.accountId,username:binding.username,is_business_account:false,total_followers_count:0,following_count:0,total_likes:0,videos_count:0,data_fetched_at:now.toISOString()};
  const fetcher:typeof fetch=async(url,init)=>{
    assert.equal(new URL(String(url)).searchParams.get("select_accounts"),binding.accountId);
    assert.equal(init?.method,"GET");
    return Response.json({data:[row]});
  };
  const snapshot=await fetchTiktokReport("fixture-key",fetcher,now,binding);
  assert.equal(snapshot.username,"bankablecredit");
  assert.equal(publicTiktokState({entityId:"bankable-credit",binding,apiKey:"fixture-key",revoked:false,snapshot},1,now).adsEnabled,false);
  await assert.rejects(fetchTiktokReport("fixture-key",async()=>Response.json({data:[{...row,username:"abstractcapitalgroup"}]}),now,binding));
});
test("Bankable Meta validates the expected assets and portfolio without any advertising writes",async()=>{
  const binding=BANKABLE_META_BINDING;
  const input={entityId:"bankable-credit" as const,binding,accessToken:"fixture-bankable-token".repeat(3),appSecret:"a".repeat(32)};
  let ownedPage=binding.pageId as string;
  const fetcher:typeof fetch=async(url,init)=>{
    const u=new URL(String(url));assert.equal(init?.method,"GET");
    if(u.pathname.endsWith("/debug_token"))return Response.json({data:{is_valid:true,app_id:binding.appId,expires_at:now.getTime()/1000+86400,scopes:["pages_read_engagement","business_management","instagram_basic"]}});
    if(u.pathname.endsWith("/owned_pages"))return Response.json({data:[{id:ownedPage}]});
    if(u.searchParams.get("fields")?.includes("instagram_business_account"))return Response.json({instagram_business_account:{id:binding.instagramId,username:"getbankablecredit"}});
    return Response.json({id:binding.pageId,name:"Bankable Credit"});
  };
  const snapshot=await verifyMetaReporting(input,fetcher,now);
  assert.equal(snapshot.instagram?.username,"getbankablecredit");assert.equal(snapshot.adAccount,null);
  assert.equal(publicMetaState({...input,snapshot,revoked:false},1,now).publishingEnabled,false);
  ownedPage="999999999999";
  await assert.rejects(verifyMetaReporting(input,fetcher,now),/Page was not confirmed/);
  await assert.rejects(verifyMetaReporting({...input,binding:{...binding,pageId:"999999999999"}},fetcher,now),/Bankable Credit/);
});
