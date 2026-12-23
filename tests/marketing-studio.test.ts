import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {studioActor,studioTransition,studioCommandSchema,type StudioContent,type StudioState} from '../src/lib/marketing-studio';
import {workspaceRequestAllowed,type WorkspaceGrant} from '../src/lib/command-center-contract';
import {resolveCreativeAiMode} from '../src/lib/creative-ai';

test('deployed AI uses the SDK request identity without requiring a copied API key',()=>{
 const keys=['AI_GATEWAY_API_KEY','VERCEL_OIDC_TOKEN','GOOGLE_GENERATIVE_AI_API_KEY','GEMINI_API_KEY','VERCEL'] as const;
 const previous=keys.map(key=>process.env[key]);
 try{
  for(const key of keys)delete process.env[key];
  assert.equal(resolveCreativeAiMode().mode,'demo');
  process.env.VERCEL='1';
  assert.deepEqual(resolveCreativeAiMode(),{mode:'live',provider:'gateway',modelId:'google/gemini-3.5-flash'});
 }finally{keys.forEach((key,i)=>{if(previous[i]===undefined)delete process.env[key];else process.env[key]=previous[i]});}
});
const content:StudioContent={platform:'tiktok',format:'reel',intent:'humor',title:'One quick thing',brief:'A relatable office joke',headline:'One quick thing',caption:'The task brought its whole family.',script:'0–5s: carry files. 5–12s: reveal stack.',visualBrief:'One person holding an enormous pile of folders. Unique source clip.',assetId:null,proposedAt:'2027-01-01T18:00:00.000Z'};
const owner={id:'owner@example.com',owner:true,canWrite:true},staff={id:'alina@example.com',owner:false,canWrite:true};
const draft=():StudioState=>({status:'draft',revision:1,contentVersion:1,approvedContentVersion:null,approvedBy:null,approvedAt:null,plannedAt:null,reviewNote:'',content});
const now=new Date('2026-12-23T18:00:00Z');
test('Alina can submit while only the owner can approve, request changes or plan',()=>{
 const submitted=studioTransition(draft(),'submit',staff,{revision:1},now);
 assert.equal(submitted.status,'in_review');
 for(const action of ['approve','request_changes','plan'] as const)assert.throws(()=>studioTransition(submitted,action,staff,{revision:2,note:'Revise'},now),/Only the owner/);
 assert.throws(()=>studioTransition(draft(),'plan',owner,{revision:1},now),/approved first/);
 const approved=studioTransition(submitted,'approve',owner,{revision:2},now);
 const planned=studioTransition(approved,'plan',owner,{revision:3},now);
 assert.equal(planned.status,'planned');assert.equal(planned.plannedAt?.toISOString(),content.proposedAt);
 assert.equal(approved.approvedBy,owner.id);assert.equal(approved.approvedContentVersion,1);
});
test('editing an approved plan removes approval and date; stale revisions never win',()=>{
 const submitted=studioTransition(draft(),'submit',staff,{revision:1},now),approved=studioTransition(submitted,'approve',owner,{revision:2},now),planned=studioTransition(approved,'plan',owner,{revision:3},now);
 const edited=studioTransition(planned,'edit',staff,{revision:4,content:{...content,caption:'Different copy'}},now);
 assert.equal(edited.status,'draft');assert.equal(edited.contentVersion,2);assert.equal(edited.approvedAt,null);assert.equal(edited.approvedBy,null);assert.equal(edited.approvedContentVersion,null);assert.equal(edited.plannedAt,null);
 assert.throws(()=>studioTransition(edited,'approve',owner,{revision:4},now),/changed/);
 assert.throws(()=>studioTransition(edited,'plan',owner,{revision:5},now),/approved first/);
});
test('feedback and complete production directions are required; past dates cannot be planned',()=>{
 const submitted=studioTransition(draft(),'submit',staff,{revision:1},now);
 assert.throws(()=>studioTransition(submitted,'request_changes',owner,{revision:2,note:''},now),/what to change/);
 const changes=studioTransition(submitted,'request_changes',owner,{revision:2,note:'Use a different clip'},now);
 assert.equal(changes.reviewNote,'Use a different clip');assert.equal(changes.status,'changes_requested');
 assert.throws(()=>studioTransition({...draft(),content:{...content,script:''}},'submit',staff,{revision:1},now),/reel script/);
 const approved=studioTransition(submitted,'approve',owner,{revision:2},now);
 assert.throws(()=>studioTransition(approved,'plan',owner,{revision:3},new Date('2027-02-01')),/future/);
 assert.throws(()=>studioTransition(draft(),'submit',{...staff,canWrite:false},{revision:1},now),/editing access/);
});
test('company scope and approval authority come only from the signed login',()=>{
 const base={userId:'u',email:'alina@example.com',role:'member' as const,allowedEntityIds:['abstract'],exp:Date.now()+1000};
 assert.equal(studioActor(base)?.owner,false);
 assert.equal(studioActor({...base,allowedEntityIds:['ahava']}),null);
 assert.equal(studioActor({...base,role:'setup'}),null);assert.equal(studioActor(null),null);
 assert.equal(studioActor({...base,workspace:{owner:true,canWrite:true,entityId:'abstract'}})?.owner,true);
 assert.equal(studioActor({...base,workspace:{owner:false,canWrite:true,entityId:'ahava'}}),null);
 assert.equal(studioCommandSchema.safeParse({action:'create',entityId:'abstract',content,owner:true}).success,false);
 assert.equal(studioCommandSchema.safeParse({action:'create',entityId:'ahava',content}).success,false);
 assert.equal(studioCommandSchema.safeParse({action:'create',entityId:'abstract',content:{...content,status:'approved'}}).success,false);
 const grant={owner:false,canWrite:true,entityId:'abstract'} as WorkspaceGrant;
 assert.equal(workspaceRequestAllowed(grant,'/social/studio','GET'),true);assert.equal(workspaceRequestAllowed(grant,'/api/creatives/studio','POST'),true);
 assert.equal(workspaceRequestAllowed({...grant,canWrite:false},'/api/creatives/studio','POST'),false);
});
test('additive migration preserves existing records and enforces approval binding in the database',async()=>{
 const db=new PGlite();try{
  await db.exec(`CREATE TABLE "Entity"(id TEXT PRIMARY KEY);INSERT INTO "Entity" VALUES ('abstract');CREATE TABLE "OrganicPost"(id TEXT PRIMARY KEY,status TEXT);INSERT INTO "OrganicPost" VALUES ('existing','scheduled');`);
  await db.exec(await readFile(new URL('../prisma/migrations/20261223170000_marketing_studio/migration.sql',import.meta.url),'utf8'));
  const insert=`INSERT INTO "MarketingStudioDraft"(id,"entityId",content,"createdBy","updatedBy") VALUES ($1,'abstract',$2,'writer','writer')`;
  await db.query(insert,['draft',JSON.stringify(content)]);
  await assert.rejects(db.query(`UPDATE "MarketingStudioDraft" SET status='planned',"plannedAt"=NOW() WHERE id='draft'`));
  await assert.rejects(db.query(`UPDATE "MarketingStudioDraft" SET status='approved',"approvedBy"='owner',"approvedAt"=NOW() WHERE id='draft'`));
  await db.query(`UPDATE "MarketingStudioDraft" SET status='approved',"approvedBy"='owner',"approvedAt"=NOW(),"approvedContentVersion"=1 WHERE id='draft'`);
  await assert.rejects(db.query(`UPDATE "MarketingStudioDraft" SET "contentVersion"=2 WHERE id='draft'`));
  const first=await db.query(`UPDATE "MarketingStudioDraft" SET revision=2 WHERE id='draft' AND revision=1 RETURNING id`),second=await db.query(`UPDATE "MarketingStudioDraft" SET revision=3 WHERE id='draft' AND revision=1 RETURNING id`);
  assert.equal(first.rows.length,1);assert.equal(second.rows.length,0);
  assert.equal((await db.query<{status:string}>(`SELECT status FROM "OrganicPost" WHERE id='existing'`)).rows[0].status,'scheduled');
 }finally{await db.close();}
});
