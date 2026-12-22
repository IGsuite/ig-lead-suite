import {NextResponse} from "next/server";
import {z} from "zod";
import {requireApiSession} from "@/lib/api-auth";
import {getSession} from "@/lib/auth";
import {canAccessEntity,isAdminSession} from "@/lib/acl";
import {syncMetaOrganic,readMetaOrganicReport} from "@/lib/meta-organic-store";
export const runtime="nodejs";
export const maxDuration=300;
export async function POST(request:Request){
 const denied=await requireApiSession();if(denied)return denied;
 const session=await getSession();
 const json=(body:unknown,status=200)=>NextResponse.json(body,{status,headers:{"Cache-Control":"no-store, private"}});
 if(session?.workspace||!isAdminSession(session)||request.headers.get("origin")!==new URL(request.url).origin)return json({error:"Native owner access required"},403);
 const raw=await request.text();if(Buffer.byteLength(raw)>500)return json({error:"Request too large"},413);
 let entityId:string;try{entityId=z.object({entityId:z.string().regex(/^[a-z0-9_-]{1,100}$/)}).strict().parse(JSON.parse(raw)).entityId;}catch{return json({error:"Choose a company"},400);}
 if(!canAccessEntity(session,entityId))return json({error:"Company access required"},403);
 try{const result=await syncMetaOrganic(entityId,session?.email||"owner");return json({...result,...await readMetaOrganicReport(entityId)});}catch{return json({error:"Direct provider refresh could not complete. Check the company connection and background status."},503);}
}
