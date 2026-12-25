import {getSession} from '@/lib/auth';
import {runCloudPilot} from '@/lib/agent-pilot-cloud';
export const runtime='nodejs';
export const maxDuration=300;
export async function POST(req:Request){
 const s=await getSession();if(!s||s.role!=='admin'||s.workspace)return Response.json({error:'Native owner access required'},{status:403});
 if(req.headers.get('origin')!==new URL(req.url).origin)return Response.json({error:'Origin not allowed'},{status:403});
 try{return Response.json(await runCloudPilot(),{headers:{'Cache-Control':'private, no-store'}});}catch{return Response.json({error:'Worker connection unavailable. Check HQ before retrying.'},{status:503});}
}
