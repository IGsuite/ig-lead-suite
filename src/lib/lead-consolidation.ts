import { Prisma, type Lead as DbLead } from '@/generated/prisma/client';
import { getPrisma } from '@/lib/db';
import { businessCandidates, candidateIndex } from '@/lib/lead-duplicate-store';
import { consolidationTarget, einKey, readAdditionalContacts, type BusinessIdentity } from '@/lib/lead-duplicates';
import { emailKey, phoneKey } from '@/lib/bulk-csv';
import { verifyContact } from '@/lib/verify';

export type ConsolidationProgress={status?:string;cursor?:string;merged?:number;scanned?:number};
export function consolidationProgress(value:unknown):ConsolidationProgress {
 const v=value && typeof value==='object'?value as Record<string,unknown>:{};
 return {status:typeof v.status==='string'?v.status:undefined,cursor:typeof v.cursor==='string'?v.cursor:undefined,merged:typeof v.merged==='number'?v.merged:0,scanned:typeof v.scanned==='number'?v.scanned:0};
}
/** Queue in one statement before waking workers; preserve every in-flight cursor. */
export async function queueConsolidationJobs(ids:string[]) {
 if(ids.length)await getPrisma().$executeRaw(Prisma.sql`UPDATE "LeadImportJob" SET consolidation=consolidation || '{"status":"queued","cursor":""}'::jsonb WHERE id IN (${Prisma.join(ids)}) AND COALESCE(consolidation->>'status','') NOT IN ('queued','processing')`);
}
/** Small, restartable transactions share the import lock. No established Lead is deleted. */
export async function processConsolidationBatch(jobId:string,environment:string) {
 return getPrisma().$transaction(async tx=>{
  await tx.$queryRaw`SELECT pg_advisory_xact_lock(720261021::bigint)::text`;
  const job=await tx.leadImportJob.findUniqueOrThrow({where:{id:jobId}});
  if(job.environment!==environment||!['completed','failed'].includes(job.status))return false;
  const progress=consolidationProgress(job.consolidation);
  if(progress.status==='completed')return false;
  const reviews=await tx.leadDuplicateReview.findMany({where:{jobId,status:'pending',...(progress.cursor?{id:{gt:progress.cursor}}:{})},orderBy:{id:'asc'},take:50});
  const ids=[...new Set(reviews.flatMap(r=>r.candidateIds))];
  const candidates=ids.length?await tx.$queryRaw<DbLead[]>(Prisma.sql`SELECT * FROM "Lead" WHERE id IN (${Prisma.join(ids)}) ORDER BY id FOR UPDATE`):[];
  const competing=ids.length?await tx.$queryRaw<{leadId:string;eins:string[]}[]>(Prisma.sql`SELECT candidate AS "leadId",array_agg(DISTINCT lead_ein_key(incoming->>'ein')) AS eins FROM "LeadDuplicateReview",unnest("candidateIds") AS candidate WHERE status='pending' AND candidate IN (${Prisma.join(ids)}) AND lead_ein_key(incoming->>'ein')<>'' GROUP BY candidate`):[];
  const ambiguousEins=new Set(competing.filter(c=>c.eins.length>1).map(c=>c.leadId));
  const changed=new Map(candidates.map(c=>[c.id,c]));
  const businessIndex=candidateIndex(await businessCandidates(tx,reviews.map(r=>r.incoming as BusinessIdentity)));
  const incomingEmails=[...new Set(reviews.map(r=>emailKey((r.incoming as BusinessIdentity).email)).filter(Boolean))];
  const incomingPhones=[...new Set(reviews.map(r=>phoneKey((r.incoming as BusinessIdentity).phone)).filter(Boolean))];
  const optOuts=await tx.$queryRaw<{contact:string}[]>(Prisma.sql`SELECT contact FROM "OptOut" WHERE lead_email_key(contact) IN (${Prisma.join(incomingEmails.length?incomingEmails:[''])}) AND lead_email_key(contact)<>'' OR lead_phone_key(contact) IN (${Prisma.join(incomingPhones.length?incomingPhones:[''])}) AND lead_phone_key(contact)<>''`);
  const optedEmails=new Set(optOuts.map(o=>emailKey(o.contact))),optedPhones=new Set(optOuts.map(o=>phoneKey(o.contact)));
  const counts={merged:0};const memberships:string[]=[];
  const writes=new Map<string,Record<string,unknown>>();const audits:{id:string;audit:unknown}[]=[];
  for(const review of reviews){
   const row=review.incoming as BusinessIdentity;
   // Include current business matches as well as historical candidates. Another upload
   // may have introduced a second identity since this review was created.
   const matches=businessIndex.find(row).map(m=>changed.get(m.old.id!)||m.old);
   const all=[...review.candidateIds.map(id=>changed.get(id)).filter(Boolean),...matches].filter((c):c is BusinessIdentity=>!!c);
   const target=consolidationTarget(row,all);if(!target?.id)continue;
   const old=changed.get(target.id);if(!old)continue;
   if(!einKey(old.ein)&&ambiguousEins.has(old.id))continue;
   // Recheck suppression at consolidation time; imports never restore consent.
   const e=emailKey(row.email),p=phoneKey(row.phone);

   const extra=readAdditionalContacts(old.additionalContacts),checks=verifyContact({email:row.email||undefined,phone:row.phone||undefined});
   const primaryEmail=old.email?.trim()?old.email:(e&&checks.emailStatus!=='invalid'?e:null);
   const primaryPhone=old.phone?.trim()?old.phone:(p&&checks.phoneStatus!=='invalid'?p:null);
   const emails=[...new Set([...extra.emails,...(e&&checks.emailStatus!=='invalid'&&e!==emailKey(primaryEmail)?[e]:[])])];
   const phones=[...new Set([...extra.phones,...(p&&checks.phoneStatus!=='invalid'&&p!==phoneKey(primaryPhone)?[p]:[])])];
   const data={email:primaryEmail,phone:primaryPhone,emailStatus:old.email?.trim()?old.emailStatus:primaryEmail?checks.emailStatus:old.emailStatus,phoneStatus:old.phone?.trim()?old.phoneStatus:primaryPhone?checks.phoneStatus:old.phoneStatus,additionalContacts:{emails,phones},ein:old.ein||einKey(row.ein)||null,businessAddress:old.businessAddress||row.businessAddress?.slice(0,500)||null,postalCode:old.postalCode||row.postalCode?.slice(0,20)||null,businessName:old.businessName||row.businessName?.slice(0,200)||null,optedOut:old.optedOut||Boolean((review.incoming as Record<string,unknown>).optedOut)||Boolean((e&&optedEmails.has(e))||(p&&optedPhones.has(p)))};
   const updated={...old,...data};changed.set(old.id,updated);businessIndex.add(updated);
   writes.set(old.id,{id:old.id,...data});
   audits.push({id:review.id,audit:{targetId:old.id,before:{email:old.email,phone:old.phone,emailStatus:old.emailStatus,phoneStatus:old.phoneStatus,additionalContacts:old.additionalContacts,ein:old.ein,businessAddress:old.businessAddress,postalCode:old.postalCode,businessName:old.businessName,optedOut:old.optedOut},after:data}});
   counts.merged++;memberships.push(old.id);
  }
  if(writes.size)await tx.$executeRaw(Prisma.sql`UPDATE "Lead" AS l SET email=u.email,phone=u.phone,"emailStatus"=u."emailStatus","phoneStatus"=u."phoneStatus","additionalContacts"=u."additionalContacts",ein=u.ein,"businessAddress"=u."businessAddress","postalCode"=u."postalCode","businessName"=u."businessName","optedOut"=u."optedOut" FROM jsonb_to_recordset(${JSON.stringify([...writes.values()])}::jsonb) AS u(id text,email text,phone text,"emailStatus" text,"phoneStatus" text,"additionalContacts" jsonb,ein text,"businessAddress" text,"postalCode" text,"businessName" text,"optedOut" boolean) WHERE l.id=u.id`);
  if(audits.length)await tx.$executeRaw(Prisma.sql`UPDATE "LeadDuplicateReview" AS r SET status='merged',"resolvedBy"=${job.ownerId},"resolvedAt"=CURRENT_TIMESTAMP,"mergeAudit"=u.audit FROM jsonb_to_recordset(${JSON.stringify(audits)}::jsonb) AS u(id text,audit jsonb) WHERE r.id=u.id AND r.status='pending'`);
  if(memberships.length)await tx.leadImportMembership.createMany({data:[...new Set(memberships)].map(leadId=>({jobId,leadId})),skipDuplicates:true});
  if(counts.merged)await tx.uploadBatch.update({where:{id:jobId},data:{duplicateCount:{increment:counts.merged},reviewCount:{decrement:counts.merged}}});
  const more=reviews.length===50;
  await tx.leadImportJob.update({where:{id:jobId},data:{duplicateCount:{increment:counts.merged},reviewCount:{decrement:counts.merged},consolidation:{status:more?'processing':'completed',cursor:reviews.at(-1)?.id||progress.cursor||'',merged:(progress.merged||0)+counts.merged,scanned:(progress.scanned||0)+reviews.length}}});
  return more;
 },{timeout:60000});
}
