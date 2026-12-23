import {getSession} from '@/lib/auth';
import {requireApiSession} from '@/lib/api-auth';
import {studioActor} from '@/lib/marketing-studio';
import {studioAiInput,generateStudioContent} from '@/lib/marketing-studio-ai';
import {reserveStudioGeneration} from '@/lib/marketing-studio-store';
import {getPrisma} from '@/lib/db';
export const maxDuration=60;
const headers={'Cache-Control':'private, no-store'};
export async function POST(request:Request){
 const denied=await requireApiSession();if(denied)return denied;
 const session=await getSession(),actor=studioActor(session);
 if(!actor?.canWrite)return Response.json({error:'Abstract content editing access is required.'},{status:403,headers});
 const origin=request.headers.get('origin');if(origin!==new URL(request.url).origin&&!(session?.workspace&&origin==='https://command.igfventures.com'))return Response.json({error:'Origin not allowed.'},{status:403,headers});
 const raw=await request.text();if(Buffer.byteLength(raw)>12000)return Response.json({error:'Brief is too long.'},{status:413,headers});
 const parsed=studioAiInput.safeParse((()=>{try{return JSON.parse(raw)}catch{return null}})());if(!parsed.success)return Response.json({error:'Enter a brief of at least 10 characters and choose the content type.'},{status:400,headers});
 try{
  await reserveStudioGeneration(actor);
  const recent=await getPrisma().marketingStudioDraft.findMany({where:{entityId:'abstract'},select:{content:true},orderBy:{updatedAt:'desc'},take:30});
  const titles=recent.map(d=>String((d.content as {title?:string}).title||''));
  return Response.json({drafts:await generateStudioContent(parsed.data,titles),mode:'live'},{headers});
 }catch(error){const limited=error instanceof Error&&error.message.startsWith('The hourly');return Response.json({error:limited?error.message:'AI drafting is unavailable right now. Your saved drafts are safe, and you can still write and edit manually.'},{status:limited?429:503,headers});}
}
