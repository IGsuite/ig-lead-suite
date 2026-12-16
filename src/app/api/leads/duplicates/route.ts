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
 const ids=[...new Set(rows.flatMap(r=>r.candidateIds))];const leads=await db.lead.findMany({where:{id:{in:ids}}});
 const jobs=await db.leadImportJob.findMany({where:{id:{in:rows.map(r=>r.jobId)}},select:{id:true,filename:true}});
 return NextResponse.json({total,reviews:rows.map(r=>({id:r.id,reasons:r.reasons,filename:jobs.find(j=>j.id===r.jobId)?.filename||'Imported file',incoming:publicDuplicateIdentity(r.incoming as BusinessIdentity),candidates:leads.filter(l=>r.candidateIds.includes(l.id)).slice(0,10).map(publicDuplicateIdentity),candidateCount:r.candidateIds.length}))},{headers:{'Cache-Control':'no-store'}});
}
export async function POST(request:Request) {
 const denied=await requireApiSession();if(denied)return denied;
 const session=await allowed();if(!session)return NextResponse.json({error:'Owner access required'},{status:403});
 if(request.headers.get('origin')!==new URL(request.url).origin)return NextResponse.json({error:'Invalid origin'},{status:403});
 const b=await request.json().catch(()=>null);
 if(typeof b?.id!=='string'||b.id.length>100||!['duplicate','keep_both'].includes(b?.action))return NextResponse.json({error:'Choose a review decision'},{status:400});
 try{return NextResponse.json(await resolveDuplicate(b.id,b.action,session.userId));}
 catch(error){return NextResponse.json({error:error instanceof Error&&error.message.startsWith('This contact already exists')?error.message:'Review could not be saved. Refresh and try again.'},{status:409});}
}
