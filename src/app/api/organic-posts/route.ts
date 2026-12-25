import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { requireApiSession } from "@/lib/api-auth";
import { canAccessEntity, isAdminSession } from "@/lib/acl";
import { getPrisma } from "@/lib/db";
import { organicPostInput, organicFreshness } from "@/lib/organic-posts";
import { MARKETING_RELEASE } from "@/lib/marketing-release";
import {readMetaOrganicReport} from "@/lib/meta-organic-store";
import {organicResults} from '@/lib/organic-delivery';

export const runtime = "nodejs";
const headers = {"Cache-Control":"no-store, private"};
const json = (body:unknown,status=200) => NextResponse.json(body,{status,headers});

export async function GET(request:Request) {
  const denied=await requireApiSession(); if(denied)return denied;
  const entityId=new URL(request.url).searchParams.get("entityId");
  const session=await getSession();
  if(!entityId||!canAccessEntity(session,entityId))return json({error:"Company access required"},403);
  try {
    const db=getPrisma();
    const company=await db.entity.findUnique({where:{id:entityId},select:{id:true,name:true}});
    if(!company)return json({error:"Company not found"},404);
    const [posts,seoAlerts,connectionAlerts,provider]=await Promise.all([
      db.organicPost.findMany({where:{entityId},orderBy:[{scheduledAt:"asc"},{id:"asc"}],take:501}),
      db.seoAlert.findMany({where:{entityId,acknowledgedAt:null},select:{id:true,createdAt:true},orderBy:{createdAt:"desc"},take:100}),
      db.companySetupEvent.findMany({where:{entityId,acknowledgedAt:null,OR:[{id:{startsWith:"connection:"}},{id:{startsWith:"delivery:"}}]},select:{id:true,createdAt:true},orderBy:{createdAt:"desc"},take:100}),
      readMetaOrganicReport(entityId),
    ]);
    const rows=posts.slice(0,500).map(p=>({...p,freshness:organicFreshness(p),results:organicResults(p,provider)}));
    const q=encodeURIComponent(entityId);
    return json({schemaVersion:1,release:MARKETING_RELEASE,company,generatedAt:new Date().toISOString(),refreshAfterSeconds:60,
      posts:rows,truncated:posts.length>500,
      alerts:[...rows.filter(p=>p.freshness.needsAttention).map(p=>({id:`organic:${p.id}`,kind:"organic",postId:p.id,observedAt:p.observedAt})),...seoAlerts.map(p=>({...p,kind:"seo"})),...connectionAlerts.map(p=>({...p,kind:"connection"}))],
      links:{posts:`/social?entity=${q}&platform=organic`,reports:`/reports?brandId=${q}`,alerts:"/alerts",metaReport:`/api/integrations/meta?entityId=${q}`,tiktokReport:`/api/integrations/tiktok-report?entityId=${q}`,googleReport:`/api/integrations/google-ads-report?entityId=${q}`,seo:`/social?entity=${q}&platform=seo`},
      provider,canRefresh:!session?.workspace&&isAdminSession(session),
      platformReporting:{linkedin:{automaticRefreshEnabled:false,detail:"LinkedIn automatic reporting is not connected. Published posts can be manually verified; performance results remain unavailable until approved LinkedIn reporting access and a company-scoped read connection are in place. Meta refresh does not refresh LinkedIn."}},
      publishingEnabled:false,paidAdsEnabled:false,providerReconciliationEnabled:provider.automaticRefreshEnabled&&!!provider.report,
      notice:"Direct provider reads update supported posts and results. Unmatched observations remain manual. No publishing or paid-ad actions run here."});
  } catch {return json({error:"Organic register unavailable. Check the reviewed database migration and matching application releases."},503);}
}

/** Record already-observed facts, never submit a post to a social provider. */
export async function POST(request:Request) {
  const denied=await requireApiSession(); if(denied)return denied;
  const session=await getSession();
  if(session?.workspace||!isAdminSession(session)||request.headers.get("origin")!==new URL(request.url).origin)return json({error:"Native owner access required"},403);
  const raw=await request.text();if(Buffer.byteLength(raw)>24000)return json({error:"Observation too large"},413);
  let body;try{body=organicPostInput.parse(JSON.parse(raw));}catch{return json({error:"Check the organic observation fields"},400);}
  if(!canAccessEntity(session,body.entityId))return json({error:"Company access required"},403);
  // Browser operators can record manual evidence only. API evidence awaits an internal provider adapter.
  if(body.evidence!=="manual_provider_review")return json({error:"Provider API evidence must come from the reconciliation adapter"},400);
  if(new Date(body.observedAt).getTime()>Date.now()+300_000)return json({error:"Observation cannot be in the future"},400);
  try {
    const db=getPrisma();
    if(!await db.entity.findUnique({where:{id:body.entityId},select:{id:true}}))return json({error:"Company not found"},404);
    if(await db.adAsset.count({where:{id:{in:[...new Set(body.assetIds)]},brandId:body.entityId}})!==new Set(body.assetIds).size)return json({error:"Artwork belongs to another company or is missing"},400);
    const {revision,...values}=body;
    const data={...values,scheduledAt:values.scheduledAt?new Date(values.scheduledAt):null,publishedAt:values.publishedAt?new Date(values.publishedAt):null,observedAt:new Date(values.observedAt)};
    const result=await db.$transaction(async tx=>{
      const identity={entityId:body.entityId,platform:body.platform,accountId:body.accountId,creativeId:body.creativeId};
      const old=await tx.organicPost.findUnique({where:{entityId_platform_accountId_creativeId:identity}});
      if((old?.revision??0)!==revision || (old&&old.observedAt>data.observedAt))throw Error("CONFLICT");
      if(old){const changed=await tx.organicPost.updateMany({where:{id:old.id,revision},data:{...data,revision:{increment:1}}});if(changed.count!==1)throw Error("CONFLICT");return {id:old.id,revision:revision+1};}
      const created=await tx.organicPost.create({data:{id:randomUUID(),...data}});return {id:created.id,revision:created.revision};
    });return json(result);
  }catch{return json({error:"Observation was not saved. Refresh before retrying; it may conflict with a newer record or provider identity."},409);}
}
