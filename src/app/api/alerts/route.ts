import { NextResponse } from "next/server";
import { requireApiSession } from "@/lib/api-auth";
import { getSession } from "@/lib/auth";
import { canAccessEntity } from "@/lib/acl";
import { getPrisma } from "@/lib/db";
import { activeSetupKeys } from "@/lib/company-setup";
import {studioActor} from '@/lib/marketing-studio';
const headers={"Cache-Control":"no-store"};
export async function GET(){
  const denied=await requireApiSession({allowSetup:true});if(denied)return denied;
  const session=await getSession(),db=getPrisma();
  const companies=(await db.entity.findMany({select:{id:true,name:true}})).filter(c=>canAccessEntity(session,c.id));
  const where={entityId:{in:companies.map(c=>c.id)}};
  const [seo,setup,needsOwner,monitorRuns,organic,studio]=await Promise.all([
    db.seoAlert.findMany({where:{...where,acknowledgedAt:null},orderBy:{createdAt:"desc"},take:100}),
    db.companySetupEvent.findMany({where:{...where,itemKey:{in:activeSetupKeys},acknowledgedAt:null,...(session?.role==="setup"?{NOT:{id:{startsWith:"delivery:"}}}:{})},orderBy:{createdAt:"desc"},take:100}),
    db.companySetupItem.count({where:{...where,key:{in:activeSetupKeys},status:"needs_owner"}}),
    db.companySetupEvent.findMany({where:{...where,id:{startsWith:"connection-monitor:"}},select:{entityId:true,createdAt:true}}),
    session?.role==="setup"?Promise.resolve([]):db.organicPost.findMany({where:{...where,OR:[{status:{in:["failed","unknown"]}},{status:{in:["scheduled","published"]},observedAt:{lt:new Date(Date.now()-48*3600_000)}}]},select:{id:true,entityId:true,status:true,observedAt:true},orderBy:{observedAt:"asc"},take:100}),
    studioActor(session)?.owner?db.marketingStudioDraft.findMany({where:{entityId:'abstract',status:'in_review'},select:{id:true,entityId:true,updatedAt:true},take:100}).catch(()=>[]):Promise.resolve([]),
  ]);
  const items=[...seo.map(a=>({...a,kind:"seo",href:session?.role==="setup"?`/company-setup?entity=${encodeURIComponent(a.entityId)}`:`/social?entity=${encodeURIComponent(a.entityId)}&platform=seo`})),
    ...setup.map(a=>({...a,kind:a.id.startsWith("connection:")?"connection":a.id.startsWith("delivery:")?"delivery":"setup",href:a.id===`connection:${a.entityId}:organic`?`/social?entity=${encodeURIComponent(a.entityId)}&platform=organic`:a.id.startsWith("delivery:")?`/campaigns?brandId=${encodeURIComponent(a.entityId)}&channel=${a.itemKey}&inspect=${encodeURIComponent(a.id.slice(9))}`:`/company-setup?entity=${encodeURIComponent(a.entityId)}#${a.itemKey}`})),
    ...monitorRuns.filter(r=>Date.now()-r.createdAt.getTime()>48*3600_000).map(r=>({id:`monitor-stale:${r.entityId}`,entityId:r.entityId,kind:"connection",message:"Connection monitoring has not completed for over 48 hours. Ask the owner to check the scheduler; current connection health is unknown.",href:`/company-setup?entity=${encodeURIComponent(r.entityId)}`,createdAt:r.createdAt,canAcknowledge:false})),
    ...organic.map(r=>({id:`organic:${r.id}`,entityId:r.entityId,kind:"organic",message:r.status==="failed"?"An organic post was recorded as failed. Review its provider status.":"An organic post needs a provider status recheck; its current publication state is not confirmed.",href:`/social?entity=${encodeURIComponent(r.entityId)}&platform=organic`,createdAt:r.observedAt,canAcknowledge:false})),
    ...studio.map(r=>({id:`studio:${r.id}`,entityId:r.entityId,kind:'studio',message:'Abstract content is awaiting your approval.',href:'/social/studio?entity=abstract',createdAt:r.updatedAt,canAcknowledge:false})),
  ].sort((a,b)=>b.createdAt.getTime()-a.createdAt.getTime());
  const monitoring=companies.map(c=>({entityId:c.id,lastCheckedAt:monitorRuns.find(r=>r.entityId===c.id)?.createdAt??null}));
  return NextResponse.json({companies,items,needsOwner,monitoring},{headers});
}
export async function POST(request:Request){
  const denied=await requireApiSession({allowSetup:true});if(denied)return denied;
  if(request.headers.get("origin")!==new URL(request.url).origin)return NextResponse.json({error:"Origin not allowed"},{status:403});
  const body=await request.json().catch(()=>null);
  if(!body||typeof body.id!=="string"||!["seo","setup","delivery","connection"].includes(body.kind))return NextResponse.json({error:"Choose an alert"},{status:400});
  const db=getPrisma(),session=await getSession();
  const row=body.kind==="seo"?await db.seoAlert.findUnique({where:{id:body.id}}):await db.companySetupEvent.findUnique({where:{id:body.id}});
  if(row?.id.startsWith("delivery:")&&session?.role==="setup")return NextResponse.json({error:"Alert not accessible"},{status:403});
  if(!row||!canAccessEntity(session,row.entityId))return NextResponse.json({error:"Alert not accessible"},{status:403});
  if(body.kind==="seo")await db.seoAlert.update({where:{id:row.id},data:{acknowledgedAt:new Date()}});
  else await db.companySetupEvent.update({where:{id:row.id},data:{acknowledgedAt:new Date()}});
  return NextResponse.json({ok:true},{headers});
}
