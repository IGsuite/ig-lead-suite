import {getSession} from '@/lib/auth';
import {requireApiSession} from '@/lib/api-auth';
import {studioActor,studioCommandSchema} from '@/lib/marketing-studio';
import {listStudioDrafts,mutateStudioDraft} from '@/lib/marketing-studio-store';
import {resolveCreativeAiMode} from '@/lib/creative-ai';
import {getPrisma} from '@/lib/db';
const headers={'Cache-Control':'private, no-store'};
export async function GET(request:Request){
 const denied=await requireApiSession();if(denied)return denied;
 const actor=studioActor(await getSession());if(!actor)return Response.json({error:'Abstract Marketing access is required.'},{status:403,headers});
 try{
  if(new URL(request.url).searchParams.get('view')==='calendar')return Response.json({drafts:await getPrisma().marketingStudioDraft.findMany({where:{entityId:'abstract',status:'planned'},select:{id:true,content:true,plannedAt:true},orderBy:{plannedAt:'asc'},take:200})},{headers});
  return Response.json({...await listStudioDrafts(),owner:actor.owner,canWrite:actor.canWrite,ai:resolveCreativeAiMode().mode},{headers});}
 catch{return Response.json({error:'The Studio is not available yet. Ask the owner to finish setup.'},{status:503,headers});}
}
export async function POST(request:Request){
 const denied=await requireApiSession();if(denied)return denied;
 const session=await getSession(),actor=studioActor(session);
 if(!actor?.canWrite)return Response.json({error:'Abstract content editing access is required.'},{status:403,headers});
 const origin=request.headers.get('origin');
 if(origin!==new URL(request.url).origin&&!(session?.workspace&&origin==='https://command.igfventures.com'))return Response.json({error:'Origin not allowed.'},{status:403,headers});
 const raw=await request.text();if(Buffer.byteLength(raw)>48000)return Response.json({error:'Draft is too large.'},{status:413,headers});
 const parsed=studioCommandSchema.safeParse((()=>{try{return JSON.parse(raw)}catch{return null}})());
 if(!parsed.success)return Response.json({error:'Check the draft fields and try again.'},{status:400,headers});
 if(['approve','request_changes','plan'].includes(parsed.data.action)&&!actor.owner)return Response.json({error:'Only the owner can approve, request changes or plan content.'},{status:403,headers});
 try{return Response.json(await mutateStudioDraft(parsed.data,actor),{headers});}
 catch(error){const message=error instanceof Error?error.message:'';const safe=/^(This draft|Draft not found|Only |Add |Choose |Tell |Content editing|The current|TikTok content)/.test(message);return Response.json({error:safe?message:'The draft could not be saved. Reload and try again.'},{status:message.startsWith('This draft')?409:400,headers});}
}
