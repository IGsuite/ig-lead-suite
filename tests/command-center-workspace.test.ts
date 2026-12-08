import test from "node:test";
import assert from "node:assert/strict";
import { createSeedData } from "../src/lib/seed";
import { scopeWorkspaceData, workspaceLead } from "../src/lib/workspace-data";
import { workspaceSession, signWorkspaceGrant, verifyWorkspaceGrant } from "../src/lib/command-center-contract";
const grant = {v:1 as const,aud:"ig-lead-suite" as const,actorId:"staff",email:"staff@example.invalid",owner:false,canWrite:true,entityId:"abstract",method:"GET",path:"/api/platform",exp:Date.now()+15000};

test("company payloads exclude other-company and shared records, including pool totals and spend", () => {
  const data = createSeedData();
  const original = structuredClone(data);
  const scoped = scopeWorkspaceData(data,workspaceSession(grant));
  assert.deepEqual(scoped.brands.map(row=>row.id),["abstract"]);
  assert.ok(scoped.campaigns.every(row=>row.brandId === "abstract"));
  assert.ok(scoped.replies.every(row=>row.brandId === "abstract"));
  assert.equal(scoped.uploads.length,0);assert.equal(scoped.providerSpend.length,0);assert.equal(scoped.leadSummary,undefined);
  assert.ok(scoped.messageTemplates.every(row=>row.brandId === "abstract"));
  assert.ok(scoped.adAssets.every(row=>row.brandId === "abstract"));
  const expected = data.leads.filter(lead=>lead.offeredEntityIds.includes("abstract")||lead.convertedEntityId === "abstract"||scoped.replies.some(reply=>reply.leadId===lead.id)||scoped.sendEvents?.some(event=>event.leadId===lead.id));
  assert.equal(scoped.leads.length,expected.length);
  assert.ok(scoped.leads.length<data.leads.length);
  assert.ok(scoped.leads.every(lead=>lead.costCents===0&&lead.source==="Company contacts"&&lead.offeredEntityIds.every(id=>id==="abstract")));
  assert.equal(scopeWorkspaceData(data,workspaceSession({...grant,owner:true,entityId:null})),data);
  assert.deepEqual(data,original,"scoping does not mutate the original records");
});

test("shared-contact details retain only the selected company's touches and consent",()=>{
 const lead={...createSeedData().leads[0],offeredEntityIds:["abstract","ahava"],lastEntityId:"ahava",convertedEntityId:"ahava",manualPackages:[{id:"private",name:"Private owner package"}],smsConsents:[{id:"consent",brandId:"ahava",phone:"+15555550100",status:"granted" as const,recordedAt:new Date().toISOString(),sourceUrl:"https://example.invalid",disclosure:"Other company",disclosureVersion:"v1",method:"operator" as const}]};
 const result=workspaceLead(lead,"abstract");
 assert.deepEqual(result.offeredEntityIds,["abstract"]);assert.equal(result.convertedEntityId,null);assert.equal(result.lastEntityId,null);assert.deepEqual(result.smsConsents,[]);assert.deepEqual(result.manualPackages,[]);
});

test("the receiver rejects missing keys and grants with invalid role/scope combinations",()=>{
 const secret="isolated-test-key-".repeat(4);
 const token=signWorkspaceGrant(grant,secret);
 assert.equal(verifyWorkspaceGrant(token,undefined),null);
 assert.equal(verifyWorkspaceGrant(signWorkspaceGrant({...grant,owner:false,entityId:null},secret),secret),null);
 assert.equal(verifyWorkspaceGrant(token,secret)?.actorId,"staff");
});
