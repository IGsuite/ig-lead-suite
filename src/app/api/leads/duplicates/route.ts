import { wakeImport, importEnvironment } from "@/lib/bulk-import";
import { consolidationProgress } from "@/lib/lead-consolidation";
import { NextResponse } from "next/server";
import { requireApiSession } from "@/lib/api-auth";
import { getSession } from "@/lib/auth";
import { canReviewLeadDuplicates, publicDuplicateIdentity } from "@/lib/lead-duplicate-access";
import { getPrisma, isNeonConfigured } from "@/lib/db";
import { resolveDuplicate } from "@/lib/lead-duplicate-store";
import { type BusinessIdentity } from "@/lib/lead-duplicates";
export const runtime='nodejs';
async function allowed() {const session=await getSession();return canReviewLeadDuplicates(session)?session:null;}
export async function GET() {
 const denied=await requireApiSession();if(denied)return denied;
 if(!await allowed())return NextResponse.json({error:'Owner access required'},{status:403});
 if(!isNeonConfigured())return NextResponse.json({reviews:[],total:0});
 const db=getPrisma();const [rows,total]=await Promise.all([db.leadDuplicateReview.findMany({where:{status:'pending'},orderBy:{createdAt:'asc'},take:20}),db.leadDuplicateReview.count({where:{status:'pending'}})]);
 const progressJobs=await db.leadImportJob.findMany({where:{environment:importEnvironment(),status:{in:['completed','failed']}},select:{id:true,consolidation:true}});
 const progress=progressJobs.map(j=>consolidationProgress(j.consolidation));
 const ids=[...new Set(rows.flatMap(r=>r.candidateIds))];const leads=await db.lead.findMany({where:{id:{in:ids}}});
 const jobs=await db.leadImportJob.findMany({where:{id:{in:rows.map(r=>r.jobId)}},select:{id:true,filename:true}});
 return NextResponse.json({total,merged:progress.reduce((n,p)=>n+(p.merged||0),0),processing:progress.some(p=>["queued","processing"].includes(p.status||"")),reviews:rows.map(r=>({id:r.id,reasons:r.reasons,filename:jobs.find(j=>j.id===r.jobId)?.filename||'Imported file',incoming:publicDuplicateIdentity(r.incoming as BusinessIdentity),candidates:leads.filter(l=>r.candidateIds.includes(l.id)).slice(0,10).map(publicDuplicateIdentity),candidateCount:r.candidateIds.length}))},{headers:{'Cache-Control':'no-store'}});
}
export async function POST(request:Request) {
 const denied=await requireApiSession();if(denied)return denied;
 const session=await allowed();if(!session)return NextResponse.json({error:'Owner access required'},{status:403});
 if(request.headers.get('origin')!==new URL(request.url).origin)return NextResponse.json({error:'Invalid origin'},{status:403});
 const b=await request.json().catch(()=>null);
 if(b?.action==='consolidate'){
  const db=getPrisma();
  const groups=await db.leadDuplicateReview.groupBy({by:['jobId'],where:{status:'pending'}});
  const jobs=await db.leadImportJob.findMany({where:{id:{in:groups.map(g=>g.jobId)},environment:importEnvironment(),status:{in:['completed','failed']}}});
  for(const job of jobs){
   // Do not reset an in-flight cursor; queue delivery is idempotent under the import lock.
   await db.$transaction(async tx=>{await tx.$queryRaw`SELECT pg_advisory_xact_lock(720261021::bigint)::text`;const current=await tx.leadImportJob.findUniqueOrThrow({where:{id:job.id}});const progress=consolidationProgress(current.consolidation);if(!['queued','processing'].includes(progress.status||''))await tx.leadImportJob.update({where:{id:job.id},data:{consolidation:{...progress,status:'queued',cursor:''}}});});
   await wakeImport(job.id,job.offset,true);
  }
  return NextResponse.json({queued:jobs.length});
 }
 if(typeof b?.id!=='string'||b.id.length>100||!['duplicate','keep_both'].includes(b?.action))return NextResponse.json({error:'Choose a review decision'},{status:400});
 try{return NextResponse.json(await resolveDuplicate(b.id,b.action,session.userId));}
 catch(error){return NextResponse.json({error:error instanceof Error&&error.message.startsWith('This contact already exists')?error.message:'Review could not be saved. Refresh and try again.'},{status:409});}
}
