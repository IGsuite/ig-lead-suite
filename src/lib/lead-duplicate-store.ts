import { randomUUID } from "node:crypto";
import { Prisma } from "@/generated/prisma/client";
import { getPrisma } from "@/lib/db";
import { addressBlock, addressKey, businessKey, contactConflicts, duplicateReasons, einKey, identityFingerprint, type BusinessIdentity } from "@/lib/lead-duplicates";
import { emailKey, phoneKey } from "@/lib/bulk-csv";
import { verifyContact } from "@/lib/verify";
type Tx=Prisma.TransactionClient;
export async function businessCandidates(tx:Tx, rows:BusinessIdentity[]) {
 const names=[...new Set(rows.map(r=>businessKey(r.businessName)).filter(n=>n.length>=2&&!['unknown','no name','none','test'].includes(n)))];
 const eins=[...new Set(rows.map(r=>einKey(r.ein)).filter(Boolean))];const blocks=[...new Set(rows.map(r=>addressBlock(r.businessAddress,r.postalCode)).filter(Boolean))];
 const addresses=[...new Set(rows.map(r=>addressKey(r.businessAddress)).filter(a=>a.length>=6))];
 if(!names.length&&!eins.length&&!blocks.length&&!addresses.length)return [];
 return tx.$queryRaw<BusinessIdentity[]>(Prisma.sql`SELECT id,email,phone,"firstName","lastName","businessName",ein,"businessAddress","postalCode" FROM "Lead" WHERE lead_business_key("businessName") IN (${Prisma.join(names.length?names:[''])}) AND lead_business_key("businessName")<>'' OR lead_ein_key(ein) IN (${Prisma.join(eins.length?eins:[''])}) AND lead_ein_key(ein)<>'' OR lead_address_block("businessAddress","postalCode") IN (${Prisma.join(blocks.length?blocks:[''])}) AND lead_address_block("businessAddress","postalCode")<>'' OR lead_address_key("businessAddress") IN (${Prisma.join(addresses.length?addresses:[''])}) AND lead_address_key("businessAddress")<>''`);
}
export function candidateIndex(candidates:BusinessIdentity[]) {
 const index=new Map<string,BusinessIdentity[]>();
 const keys=(r:BusinessIdentity)=>[einKey(r.ein)&&'e:'+einKey(r.ein),businessKey(r.businessName)&&'n:'+businessKey(r.businessName),addressBlock(r.businessAddress,r.postalCode)&&'a:'+addressBlock(r.businessAddress,r.postalCode),addressKey(r.businessAddress)&&'s:'+addressKey(r.businessAddress)].filter(Boolean) as string[];
 const add=(row:BusinessIdentity)=>{for(const k of keys(row)){const list=index.get(k)||[];list.push(row);index.set(k,list);}};candidates.forEach(add);
 return {add,find:(row:BusinessIdentity)=>[...new Map(keys(row).flatMap(k=>index.get(k)||[]).map(r=>[r.id,r])).values()].map(old=>({old,reasons:duplicateReasons(row,old)})).filter(x=>x.reasons.length)};
}
export async function holdDuplicate(tx:Tx, jobId:string, incoming:Record<string,unknown>, matches:ReturnType<ReturnType<typeof candidateIndex>['find']>) {
 const fingerprint=identityFingerprint(incoming as BusinessIdentity);
 const result = await tx.leadDuplicateReview.createMany({data:[ {id:randomUUID(),fingerprint,jobId,incoming:JSON.parse(JSON.stringify(incoming)),candidateIds:[...new Set(matches.map(m=>m.old.id!).filter(Boolean))],reasons:[...new Set(matches.flatMap(m=>m.reasons))]}],skipDuplicates:true});
 return result.count===1;
}
/** Serialized with import commits; resolving twice never inserts another lead. */
export async function resolveDuplicate(id:string, action:'duplicate'|'keep_both', actor:string) {
 return getPrisma().$transaction(async tx=>{
  await tx.$queryRaw`SELECT pg_advisory_xact_lock(720261021::bigint)::text`;
  const review=await tx.leadDuplicateReview.findUniqueOrThrow({where:{id}});
  if(review.status!=='pending')return {status:review.status};
  if(action==='keep_both'){
   const row=review.incoming as Record<string,unknown>;const email=typeof row.email==='string'?row.email:null,phone=typeof row.phone==='string'?row.phone:null;
   const found=await tx.$queryRaw<BusinessIdentity[]>(Prisma.sql`SELECT id,email,phone,"firstName","lastName","businessName",ein,"businessAddress","postalCode" FROM "Lead" WHERE (lead_email_key(email)=${emailKey(email)} AND lead_email_key(email)<>'') OR (lead_phone_key(phone)=${phoneKey(phone)} AND lead_phone_key(phone)<>'')`);
   if(found.some(old=>!review.candidateIds.includes(old.id!)||!contactConflicts(row as BusinessIdentity,old).length))throw new Error('This contact already exists. Refresh the review and keep the existing lead.');
   const suppressions=await tx.$queryRaw<{contact:string}[]>(Prisma.sql`SELECT contact FROM "OptOut" WHERE (lead_email_key(contact)=${emailKey(email)} AND lead_email_key(contact)<>'') OR (lead_phone_key(contact)=${phoneKey(phone)} AND lead_phone_key(contact)<>'')`);const optedOut=Boolean(row.optedOut)||suppressions.some(o=>(email&&emailKey(o.contact)===emailKey(email))||(phone&&phoneKey(o.contact)===phoneKey(phone)));
   const job=await tx.leadImportJob.findUniqueOrThrow({where:{id:review.jobId}});
   const text=(k:string)=>typeof row[k]==='string'?String(row[k]):null;
   await tx.lead.create({data:{id:'review-'+id,email,phone,firstName:text('firstName'),lastName:text('lastName'),businessName:text('businessName'),ein:text('ein'),businessAddress:text('businessAddress'),postalCode:text('postalCode'),source:job.source,groupName:job.groupName,purchaseDate:job.purchaseDate,costCents:Math.round(job.costCents/Math.max(1,job.rowCount)),offeredEntityIds:[],status:'available',optedOut,uploadBatchId:job.id,...verifyContact({email:email||undefined,phone:phone||undefined}),verifiedAt:new Date()}});
   await tx.leadImportMembership.create({data:{jobId:job.id,leadId:'review-'+id}});
   if(job.status==='completed')await tx.providerSpend.updateMany({where:{source:job.source},data:{leadsPurchased:{increment:1}}});
   await tx.uploadBatch.update({where:{id:job.id},data:{importedCount:{increment:1},reviewCount:{decrement:1}}});
   await tx.leadImportJob.update({where:{id:job.id},data:{importedCount:{increment:1},reviewCount:{decrement:1}}});
  } else {
   // The owner confirmed these are the same record. Fill only absent business
   // details on an unambiguous existing record; never overwrite established data.
   if(review.candidateIds.length===1){
    const row=review.incoming as BusinessIdentity;
    const additions={ein:einKey(row.ein),businessAddress:row.businessAddress?.trim().slice(0,500),postalCode:row.postalCode?.trim().slice(0,20)};
    for(const [field,value] of Object.entries(additions))if(value)await tx.lead.updateMany({where:{id:review.candidateIds[0],OR:[{[field]:null},{[field]:''}]},data:{[field]:value}});
   }
   await tx.uploadBatch.update({where:{id:review.jobId},data:{duplicateCount:{increment:1},reviewCount:{decrement:1}}});
   await tx.leadImportJob.update({where:{id:review.jobId},data:{duplicateCount:{increment:1},reviewCount:{decrement:1}}});
  }
  await tx.leadDuplicateReview.update({where:{id},data:{status:action,resolvedBy:actor,resolvedAt:new Date()}});
  return {status:action};
 });
}
