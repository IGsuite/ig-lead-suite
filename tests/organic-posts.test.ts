import test from "node:test";
import assert from "node:assert/strict";
import {organicPostInput,organicIdentity,organicFreshness} from "../src/lib/organic-posts";
import {workspaceRequestAllowed, type WorkspaceGrant} from "../src/lib/command-center-contract";

const row={entityId:"abstract",creativeId:"day-1-heloc",platform:"instagram" as const,accountId:"abstractcapitalgroup",program:"HELOC",campaign:"Holiday organic",caption:"Review wording",assetIds:[],status:"scheduled" as const,scheduledAt:"2026-12-23T14:30:00.000Z",publishedAt:null,providerPostId:null,permalink:null,observedAt:"2026-12-22T19:00:00.000Z",evidence:"manual_provider_review" as const,revision:0};
test("scheduled is not delivered and requires an actual time",()=>{
  assert.equal(organicPostInput.safeParse(row).success,true);
  assert.equal(organicPostInput.safeParse({...row,scheduledAt:null}).success,false);
  assert.equal(organicPostInput.safeParse({...row,status:"published"}).success,false);
  assert.equal(organicPostInput.safeParse({...row,status:"published",providerPostId:"provider-1",publishedAt:"2026-12-23T14:30:05.000Z"}).success,true);
  assert.equal(organicPostInput.safeParse({...row,paidAdsEnabled:true}).success,false);
});
test("identities separate companies, accounts and platforms without duplicating a creative",()=>{
  assert.equal(organicIdentity(row),organicIdentity({...row}));
  for(const changed of [{entityId:"ahava"},{accountId:"other"},{platform:"facebook" as const}])assert.notEqual(organicIdentity(row),organicIdentity({...row,...changed}));
});

test('native LinkedIn publication can be recorded without a guessed timestamp, while API evidence remains strict',()=>{
 const reviewed={...row,platform:'linkedin',status:'published',providerPostId:'7541972451875028995',permalink:'https://www.linkedin.com/feed/update/urn:li:activity:7542008721330196480/'};
 assert.equal(organicPostInput.safeParse(reviewed).success,true);
 for(const change of [{permalink:null},{providerPostId:null},{permalink:'https://linkedin.com.attacker.invalid/feed/update/urn:li:activity:7542008721330196480/'},{permalink:'https://www.linkedin.com/company/abstract/'},{evidence:'provider_api'},{platform:'facebook'}]){
  assert.equal(organicPostInput.safeParse({...reviewed,...change}).success,false);
 }
});
test("manual observations never imply automatic sync; stale and failed observations need attention",()=>{
  const now=Date.parse("2026-12-22T20:00:00Z");
  assert.equal(organicFreshness(row,now).automaticSync,false);
  assert.equal(organicFreshness(row,now).stale,false);
  assert.equal(organicFreshness(row,now+49*3600_000).needsAttention,true);
  assert.equal(organicFreshness({...row,status:"failed"},now).needsAttention,true);
  assert.equal(organicFreshness({...row,status:"draft"},now+72*3600_000).needsAttention,false);
  assert.equal(organicFreshness({...row,status:"cancelled"},now+72*3600_000).needsAttention,false);
});
test("the command center can read the register but cannot use it as a write or publishing interface",()=>{
  const grant={owner:true,canWrite:true,entityId:"abstract"} as WorkspaceGrant;
  assert.equal(workspaceRequestAllowed(grant,"/api/organic-posts","GET"),true);
  for(const method of ["POST","PUT","PATCH","DELETE"])assert.equal(workspaceRequestAllowed(grant,"/api/organic-posts",method),false);
  assert.equal(workspaceRequestAllowed(grant,"/api/organic-posts/publish","POST"),false);
  assert.equal(workspaceRequestAllowed(grant,"/api/organic-posts/sync","POST"),false);
});

test("provider-linked records become stale after a missed refresh and manual records keep their own evidence",()=>{
 const now=Date.parse("2026-12-22T20:00:00Z");
 const current={...row,observedAt:new Date(now-15*60_000).toISOString(),evidence:"provider_api"};
 assert.equal(organicFreshness(current,now).automaticSync,true);
 assert.equal(organicFreshness(current,now).stale,false);
 assert.equal(organicFreshness(current,now+31*60_000).stale,true);
 assert.equal(organicFreshness({...current,evidence:"manual_provider_review"},now).automaticSync,false);
});
