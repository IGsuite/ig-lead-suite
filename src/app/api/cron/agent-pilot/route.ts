import {timingSafeEqual} from 'node:crypto';
import {runCloudPilot} from '@/lib/agent-pilot-cloud';
export const runtime='nodejs';
export const maxDuration=300;
export async function GET(req:Request){
 const secret=process.env.CRON_SECRET?.trim();if(!secret||secret.length<32)return Response.json({error:'Scheduler not configured'},{status:503});
 const a=Buffer.from(req.headers.get('authorization')||''),b=Buffer.from('Bearer '+secret);
 if(a.length!==b.length||!timingSafeEqual(a,b))return Response.json({error:'Unauthorized'},{status:401});
 try{return Response.json(await runCloudPilot(),{headers:{'Cache-Control':'no-store'}});}catch{return Response.json({error:'Pilot connection unavailable; no automatic retry of claimed tasks.'},{status:503});}
}
