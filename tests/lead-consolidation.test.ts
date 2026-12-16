import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {PGLiteSocketServer} from '@electric-sql/pglite-socket';
import {Pool} from 'pg';
import {getPrisma} from '../src/lib/db';
import {consolidationTarget,readAdditionalContacts} from '../src/lib/lead-duplicates';
import {processConsolidationBatch,queueConsolidationJobs} from '../src/lib/lead-consolidation';
import {listLeads} from '../src/lib/lead-list';
import {commitImportChunk,wakePendingImports} from '../src/lib/bulk-import';

test('consolidation accepts a unique EIN/name/contact and rejects conflicts, fuzzy names and multiple targets',()=>{
 const old={id:'a',email:'a@example.com',businessName:'Acme LLC',ein:'123456789'};
 assert.equal(consolidationTarget({businessName:'Acme Inc',email:'new@example.com'},[old])?.id,'a');
 assert.equal(consolidationTarget({email:'a@example.com',ein:'987654321'},[old]),null);
 assert.equal(consolidationTarget({businessName:'Acme Shop'},[old]),null);
 assert.equal(consolidationTarget({ein:'123456789'},[old,{...old,id:'b'}]),null);
 assert.equal(consolidationTarget({email:'a@example.com',businessName:'Different business'},[old]),null);
 assert.equal(consolidationTarget({businessName:'GE'},[{id:'a',businessName:'GE'}]),null);
 assert.equal(consolidationTarget({email:'extra@example.com'},[{id:'a',additionalContacts:{emails:['extra@example.com']}}])?.id,'a');
 assert.equal(consolidationTarget({businessName:'Acme',businessAddress:'9 Main St'},[{id:'a',businessName:'Acme',businessAddress:'10 Main St'}]),null);
});

test('background consolidation preserves history, extra contacts and suppression; retries and future imports keep one business',{timeout:120000},async()=>{
 process.env.DATABASE_URL='postgresql://postgres@127.0.0.1:55444/postgres';delete process.env.VERCEL;delete process.env.VERCEL_ENV;
 const pg=await PGlite.create();for(const m of (await readdir('prisma/migrations')).filter(n=>/^\d/.test(n)).sort())await pg.exec(await readFile(`prisma/migrations/${m}/migration.sql`,'utf8'));
 const server=new PGLiteSocketServer({db:pg,host:'127.0.0.1',port:55444});await server.start();const pool=new Pool({connectionString:process.env.DATABASE_URL,ssl:false,max:1});(globalThis as unknown as {pgPool:Pool}).pgPool=pool;const db=getPrisma();
 try{
  const original=await db.lead.create({data:{id:'canonical',email:'original@example.com',phone:'+12125550111',businessName:'Acme LLC',ein:'123456789',source:'original',groupName:'original',purchaseDate:new Date(),costCents:19,status:'converted',offeredEntityIds:['abstract'],optedOut:false,verifyNotes:'keep',smsConsents:[{fixture:true}]}});
  const job=await db.leadImportJob.create({data:{id:'merge-job',requestId:'merge-request',ownerId:'owner',environment:'local',filename:'new.csv',blobPath:'unused',csvPath:'unused',sizeBytes:1,csvBytes:1,source:'new',groupName:'Enablement',purchaseDate:new Date(),costCents:0}});
  await commitImportChunk(job,[{email:'second@example.com',phone:'+12125550222',businessName:'Acme Inc',ein:'123456789'},{email:'third@example.com',businessName:'Acme LLC',ein:'123456789'},{email:'conflict@example.com',businessName:'Acme LLC',ein:'987654321'}],['email'],1);
  await db.optOut.create({data:{id:'opt-out-extra',contact:'second@example.com',channel:'email',reason:'fixture'}});
  assert.equal(await processConsolidationBatch(job.id,'preview'),false);
  assert.equal(await db.leadDuplicateReview.count({where:{status:'pending'}}),3);
  assert.equal(await processConsolidationBatch(job.id,'local'),false);
  assert.equal(await processConsolidationBatch(job.id,'local'),false);
  const merged=await db.lead.findUniqueOrThrow({where:{id:original.id}});
  assert.equal(await db.lead.count(),1);assert.equal(merged.email,original.email);assert.equal(merged.phone,original.phone);assert.equal(merged.status,'converted');assert.equal(merged.optedOut,true);assert.equal(merged.source,'original');assert.equal(merged.costCents,19);assert.equal(merged.verifyNotes,'keep');assert.deepEqual(merged.smsConsents,original.smsConsents);assert.deepEqual(merged.offeredEntityIds,['abstract']);
  // Conflicting incoming EINs cannot be silently resolved based on row ordering.
  const done=await db.leadDuplicateReview.findMany({where:{status:'merged'}});
  assert.equal(done.length,2);assert.ok(done.every(r=>r.mergeAudit));assert.equal(await db.leadImportMembership.count({where:{jobId:job.id,leadId:original.id}}),1);
  const extra=readAdditionalContacts(merged.additionalContacts);assert.ok(extra.emails.length>=1);assert.equal(new Set(extra.emails).size,extra.emails.length);assert.equal((await listLeads({query:extra.emails[0]})).filteredCount,1);
  const savedJob=await db.leadImportJob.findUniqueOrThrow({where:{id:job.id}});assert.equal(savedJob.reviewCount,3-done.length);assert.equal(savedJob.duplicateCount,done.length);
  const next=await db.leadImportJob.create({data:{id:'next-job',requestId:'next-request',ownerId:'owner',environment:'local',filename:'repeat.csv',blobPath:'unused',csvPath:'unused',sizeBytes:1,csvBytes:1,source:'repeat',groupName:'repeat',purchaseDate:new Date(),costCents:0}});
  await commitImportChunk(next,[{email:extra.emails[0],businessName:'Acme LLC'}],['email'],1);
  await processConsolidationBatch(next.id,'local');assert.equal(await db.lead.count(),1);
  const phoneOnly=await db.lead.create({data:{id:'phone-only',phone:'+12125550444',businessName:'Phone Only Inc',ein:'333333333',source:'fixture',groupName:'fixture',purchaseDate:new Date(),costCents:0,status:'available',offeredEntityIds:[]}});
  const fill=await db.leadImportJob.create({data:{id:'fill-job',requestId:'fill-request',ownerId:'owner',environment:'local',filename:'fill.csv',blobPath:'unused',sizeBytes:1,csvBytes:1,source:'fixture',groupName:'fixture',purchaseDate:new Date(),costCents:0}});
  await commitImportChunk(fill,[{email:'filled@example.com',businessName:'Phone Only Inc',ein:'333333333'}],['email'],1);await processConsolidationBatch(fill.id,'local');const filled=await db.lead.findUniqueOrThrow({where:{id:phoneOnly.id}});assert.equal(filled.email,'filled@example.com');assert.equal(filled.phone,phoneOnly.phone);assert.equal(filled.emailStatus,'risky');assert.deepEqual(readAdditionalContacts(filled.additionalContacts).emails,[]);
  const blank=await db.lead.create({data:{id:'blank-ein',email:'blank@example.com',businessName:'Blank Identity',source:'fixture',groupName:'fixture',purchaseDate:new Date(),costCents:0,status:'available',offeredEntityIds:[]}});
  const race=await db.leadImportJob.create({data:{id:'race-job',requestId:'race-request',ownerId:'owner',environment:'local',filename:'ambiguous.csv',blobPath:'unused',sizeBytes:1,csvBytes:1,source:'fixture',groupName:'fixture',purchaseDate:new Date(),costCents:0,status:'completed',reviewCount:2}});
  await db.uploadBatch.create({data:{id:race.id,filename:race.filename,source:race.source,groupName:race.groupName,purchaseDate:race.purchaseDate,costCents:0,rowCount:2,importedCount:0,duplicateCount:0,reviewCount:2}});
  await db.leadDuplicateReview.createMany({data:['111111111','222222222'].map((ein,i)=>({id:'race-'+i,fingerprint:'race-'+i,jobId:race.id,incoming:{email:'blank@example.com',businessName:'Blank Identity',ein},candidateIds:[blank.id],reasons:['Matching business name']}))});
  await processConsolidationBatch(race.id,'local');assert.equal((await db.lead.findUniqueOrThrow({where:{id:blank.id}})).ein,null);assert.equal(await db.leadDuplicateReview.count({where:{jobId:race.id,status:'pending'}}),2);
  const many=await db.leadImportJob.create({data:{id:'many-job',requestId:'many-request',ownerId:'owner',environment:'local',filename:'many.csv',blobPath:'unused',sizeBytes:1,csvBytes:1,source:'fixture',groupName:'fixture',purchaseDate:new Date(),costCents:0,status:'failed',reviewCount:51}});
  await db.uploadBatch.create({data:{id:many.id,filename:many.filename,source:many.source,groupName:many.groupName,purchaseDate:many.purchaseDate,costCents:0,rowCount:51,importedCount:0,duplicateCount:0,reviewCount:51}});
  await db.leadDuplicateReview.createMany({data:Array.from({length:51},(_,i)=>({id:'many-'+String(i).padStart(3,'0'),fingerprint:'many-'+i,jobId:many.id,incoming:{email:`extra${i}@example.com`,businessName:'Acme LLC',ein:'123456789'},candidateIds:[original.id],reasons:['Same EIN']}))});
  assert.equal(await processConsolidationBatch(many.id,'local'),true);assert.equal(await processConsolidationBatch(many.id,'local'),false);assert.equal(await processConsolidationBatch(many.id,'local'),false);assert.equal(await db.leadDuplicateReview.count({where:{jobId:many.id,status:'merged'}}),51);assert.equal((await db.leadImportJob.findUniqueOrThrow({where:{id:many.id}})).reviewCount,0);
  const completedProgress=(await db.leadImportJob.findUniqueOrThrow({where:{id:many.id}})).consolidation as {merged:number};
  await queueConsolidationJobs([many.id]);const resumed=(await db.leadImportJob.findUniqueOrThrow({where:{id:many.id}})).consolidation as {status:string;merged:number};assert.equal(resumed.status,'queued');assert.equal(resumed.merged,completedProgress.merged);
  await db.leadImportJob.update({where:{id:many.id},data:{consolidation:{status:'processing',cursor:'keep-cursor',merged:51,scanned:51}}});await queueConsolidationJobs([many.id,job.id]);const running=(await db.leadImportJob.findUniqueOrThrow({where:{id:many.id}})).consolidation as {cursor:string};assert.equal(running.cursor,'keep-cursor');
  const eligible=await db.leadImportJob.create({data:{id:'workspace-queued-job',requestId:'workspace-queued-request',ownerId:'owner',environment:'local',filename:'queued.csv',blobPath:'unused',sizeBytes:1,source:'fixture',groupName:'fixture',purchaseDate:new Date(),costCents:0}});
  await db.leadImportJob.create({data:{id:'preview-only-job',requestId:'preview-request',ownerId:'owner',environment:'preview',filename:'queued.csv',blobPath:'unused',sizeBytes:1,source:'fixture',groupName:'fixture',purchaseDate:new Date(),costCents:0}});
  const woken:string[]=[];process.env.COMMAND_CENTER_ONLY='true';assert.equal((await wakePendingImports(new Date(),async id=>{woken.push(id)})).scheduled,0);delete process.env.COMMAND_CENTER_ONLY;
  await wakePendingImports(new Date(),async id=>{woken.push(id)});assert.ok(woken.includes(eligible.id));assert.ok(!woken.includes('preview-only-job'));assert.ok(!woken.includes(many.id),'fresh processing work is not woken again');
 }finally{delete process.env.COMMAND_CENTER_ONLY;await db.$disconnect();await pool.end();await server.stop();await pg.close();}
});
