import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile,readdir } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';
import { Pool } from 'pg';
import { getPrisma } from '../src/lib/db';
import { commitImportChunk } from '../src/lib/bulk-import';
import { resolveDuplicate } from '../src/lib/lead-duplicate-store';
import { businessKey,addressKey,duplicateReasons,einKey,contactConflicts } from '../src/lib/lead-duplicates';
import { mapCsvRow } from '../src/lib/lead-csv';

test('import maps EIN and address; ambiguous businesses are flagged, never fuzzy-merged',()=>{
 const row=mapCsvRow({'EIN':'12-3456789','Business Address':'123 Main Street','Zip Code':'10001','Company':'Acme LLC'});
 assert.equal(row.ein,'12-3456789');assert.equal(row.businessAddress,'123 Main Street');assert.equal(row.postalCode,'10001');
 assert.ok(duplicateReasons({businessName:'GE'},{businessName:'GE Inc'}).includes('Matching business name'));
 assert.equal(einKey('000000000'),'');assert.equal(einKey('1234'),'');
 assert.equal(businessKey('ACME, Inc.'),businessKey('Acme LLC'));
 assert.equal(addressKey('123 Main Street, Suite 4'),addressKey('123 main st unit 4'));
 assert.ok(duplicateReasons(row,{ein:'123456789'}).includes('Same EIN'));
 assert.ok(duplicateReasons(row,{businessAddress:'123 Main St unit 2',postalCode:'10001'}).some(r=>r.includes('Similar address')));
 assert.deepEqual(duplicateReasons({businessName:'Unknown'},{businessName:'Unknown'}),[]);
 assert.ok(contactConflicts({email:'shared@example.com',ein:'123456789'},{email:'shared@example.com',ein:'987654321'}).length);
 assert.deepEqual(contactConflicts({businessName:'Acme LLC'},{businessName:'ACME INC.'}),[]);
});

test('possible duplicates stay out of pool, retries are safe, and only confirmed different contacts enter it',{timeout:120000},async()=>{
 process.env.DATABASE_URL='postgresql://postgres@127.0.0.1:55443/postgres';delete process.env.VERCEL;delete process.env.VERCEL_ENV;
 const pg=await PGlite.create();for(const m of (await readdir('prisma/migrations')).filter(n=>/^\d/.test(n)).sort())await pg.exec(await readFile(`prisma/migrations/${m}/migration.sql`,'utf8'));
 const server=new PGLiteSocketServer({db:pg,host:'127.0.0.1',port:55443});await server.start();const pool=new Pool({connectionString:process.env.DATABASE_URL,ssl:false,max:1});(globalThis as unknown as {pgPool:Pool}).pgPool=pool;const db=getPrisma();
 try{
  const sql=await pg.query<{name:string;address:string}>(`SELECT lead_business_key('ACME, Inc.') AS name,lead_address_key('123 Main Street Suite 4') AS address`);assert.equal(sql.rows[0].name,businessKey('ACME, Inc.'));assert.equal(sql.rows[0].address,addressKey('123 Main Street Suite 4'));
  const job=await db.leadImportJob.create({data:{id:'review-job',requestId:'review-request',ownerId:'owner',environment:'local',filename:'businesses.csv',blobPath:'unused',csvPath:'unused',sizeBytes:6,csvBytes:6,source:'fixture',groupName:'fixture',purchaseDate:new Date('2026-12-16'),costCents:0}});
  const rows=[
   {email:'original@example.com',businessName:'Acme LLC',ein:'12-3456789',businessAddress:'123 Main Street',postalCode:'10001'},
   {email:'ORIGINAL@example.com',businessName:'Acme LLC'},
   {email:'name-match@example.com',businessName:'Acme Inc',ein:'98-7654321'},
   {email:'ein-match@example.com',businessName:'Other name',ein:'123456789'},
   {email:'address-match@example.com',businessName:'Another',businessAddress:'123 main st unit 2',postalCode:'10001'},
   {email:'unrelated@example.com',businessName:'Separate shop',ein:'11-1111111'},
  ];
  await commitImportChunk(job,rows,['email'],6);assert.equal(await commitImportChunk(job,rows,['email'],6),false);
  assert.equal(await db.lead.count(),2);assert.equal(await db.leadDuplicateReview.count({where:{status:'pending'}}),3);
  const saved=await db.leadImportJob.findUniqueOrThrow({where:{id:job.id}});assert.equal(saved.importedCount,2);assert.equal(saved.duplicateCount,1);assert.equal(saved.reviewCount,3);
  const reviews=await db.leadDuplicateReview.findMany();const name=reviews.find(r=>r.reasons.includes('Matching business name'))!;
  await resolveDuplicate(name.id,'duplicate','owner');await resolveDuplicate(name.id,'keep_both','owner');assert.equal(await db.lead.count(),2);
  const ein=reviews.find(r=>r.reasons.includes('Same EIN'))!;await db.optOut.create({data:{id:'new-optout',contact:'ein-match@example.com',channel:'email',reason:'fixture'}});
  await resolveDuplicate(ein.id,'keep_both','owner');await resolveDuplicate(ein.id,'keep_both','owner');assert.equal(await db.lead.count(),3);assert.equal((await db.lead.findUniqueOrThrow({where:{id:'review-'+ein.id}})).optedOut,true);
  assert.equal((await db.lead.findUniqueOrThrow({where:{id:'review-job-0'}})).ein,'123456789');
  assert.equal((await db.leadImportJob.findUniqueOrThrow({where:{id:job.id}})).reviewCount,1);
  const enrich=await db.leadImportJob.create({data:{id:'enrich-job',requestId:'enrich-request',ownerId:'owner',environment:'local',filename:'enrich.csv',blobPath:'unused',csvPath:'unused',sizeBytes:1,csvBytes:1,source:'fixture',groupName:'fixture',purchaseDate:new Date('2026-12-16'),costCents:0}});
  await commitImportChunk(enrich,[{email:'unrelated@example.com',businessName:'Separate shop',ein:'111111111',businessAddress:'7 New Road',postalCode:'10002'}],['email'],1);
  const held=await db.leadDuplicateReview.findFirstOrThrow({where:{jobId:enrich.id}});assert.equal((await db.lead.findUniqueOrThrow({where:{id:'review-job-5'}})).businessAddress,null);
  await resolveDuplicate(held.id,'duplicate','owner');const existing=await db.lead.findUniqueOrThrow({where:{id:'review-job-5'}});assert.equal(existing.businessAddress,'7 New Road');assert.equal(existing.ein,'111111111');assert.equal(await db.lead.count(),3);
 }finally{await db.$disconnect();await pool.end();await server.stop();await pg.close();}
});

test('review permissions allow only native or shared-pool owners and exclude company workspaces; full EIN is never returned',async()=>{
 const {canReviewLeadDuplicates,publicDuplicateIdentity}=await import('../src/lib/lead-duplicate-access');
 const owner={userId:'owner',email:'owner@example.com',role:'admin' as const,allowedEntityIds:[],exp:Date.now()+10000};
 assert.equal(canReviewLeadDuplicates(owner),true);assert.equal(canReviewLeadDuplicates({...owner,role:'member'}),false);assert.equal(canReviewLeadDuplicates({...owner,workspace:{owner:true,canWrite:true,entityId:'abstract'}}),false);assert.equal(canReviewLeadDuplicates(null),false);
 const shared={...owner,workspace:{owner:true,canWrite:true,entityId:null}};
 assert.equal(canReviewLeadDuplicates(shared),true);assert.equal(canReviewLeadDuplicates(shared,true),true);
 assert.equal(canReviewLeadDuplicates({...shared,workspace:{...shared.workspace,canWrite:false}}),true);assert.equal(canReviewLeadDuplicates({...shared,workspace:{...shared.workspace,canWrite:false}},true),false);
 assert.equal(canReviewLeadDuplicates({...shared,workspace:{...shared.workspace,owner:false}}),false);
 const result=publicDuplicateIdentity({ein:'12-3456789'});assert.equal(result.einLast4,'6789');assert.equal('ein' in result,false);assert.ok(!JSON.stringify(result).includes('123456789'));
});
