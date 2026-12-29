import {z} from 'zod';
import {getSession} from '@/lib/auth';
import {requireApiSession} from '@/lib/api-auth';
import {studioActor} from '@/lib/marketing-studio';
import {promotionContent} from '@/lib/approved-promotion-contract';
import {promotionOptions,preparePromotion,executePromotion,promotionResult,promotionImagePreview} from '@/lib/approved-promotion-service';
export const maxDuration=120;
const headers={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'};
const input=z.discriminatedUnion('action',[
 z.object({action:z.literal('prepare'),id:z.string().uuid(),content:promotionContent}).strict(),
 z.object({action:z.literal('release'),id:z.string().uuid(),attemptId:z.string().uuid(),digest:z.string().regex(/^[a-f0-9]{64}$/),seal:z.string().max(50000),consent:z.literal('approve_exact_content_and_send_once')}).strict(),
]);
export async function GET(request:Request){
 const denied=await requireApiSession();if(denied)return denied;
 if(!studioActor(await getSession()))return Response.json({error:'Abstract Marketing access required.'},{status:403,headers});
 try{const url=new URL(request.url),id=url.searchParams.get('id'),assetId=url.searchParams.get('assetId');if(assetId){if(!assetId.length||assetId.length>150)return Response.json({error:'Choose an Abstract image.'},{status:400,headers});return new Response(new Uint8Array(await promotionImagePreview(assetId)),{headers:{...headers,'Content-Type':'image/jpeg'}});}if(id&&!z.string().uuid().safeParse(id).success)return Response.json({error:'Choose a promotion.'},{status:400,headers});return Response.json(id?{result:await promotionResult(id)}:await promotionOptions(),{headers});}
 catch{return Response.json({error:'Promotion readiness is unavailable. No delivery was attempted.'},{status:503,headers});}
}
export async function POST(request:Request){
 const denied=await requireApiSession();if(denied)return denied;
 const actor=studioActor(await getSession());
 if(!actor?.canWrite||request.headers.get('origin')!==new URL(request.url).origin)return Response.json({error:'Verified Abstract work access and trusted origin required.'},{status:403,headers});
 const raw=await request.text();if(Buffer.byteLength(raw)>75000)return Response.json({error:'Promotion is too large.'},{status:413,headers});
 const parsed=input.safeParse((()=>{try{return JSON.parse(raw)}catch{return null}})());if(!parsed.success)return Response.json({error:'Check the exact promotion fields.'},{status:400,headers});
 if(parsed.data.action==='release'&&!actor.owner)return Response.json({error:'Only Issac can approve and send.'},{status:403,headers});
 try{return Response.json(parsed.data.action==='prepare'?await preparePromotion(parsed.data.id,parsed.data.content):await executePromotion(actor,parsed.data),{headers});}
 catch(error){const message=error instanceof Error?error.message:'';const safe=/^(Save Abstract|Abstract’s saved|Choose |Use an untouched|This audience|A live company|Sending is|Campaign sending|The approved|The audience template|The posting connection|Review the current|Promotion preview expired|This promotion already|The recorded attempt|Only Issac)/.test(message);return Response.json({error:safe?message:'Promotion could not be confirmed. Review its status before any new attempt.'},{status:409,headers});}
}
