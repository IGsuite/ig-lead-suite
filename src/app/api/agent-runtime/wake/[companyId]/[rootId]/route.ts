import {after} from 'next/server';
import {handleFastAgentWake} from '@/lib/agent-fast-wake';
import {runCloudPilot} from '@/lib/agent-pilot-cloud';
import {validateOpenClawSelection} from '@/lib/openclaw-model';
export const runtime='nodejs';
export const maxDuration=300;
export async function POST(request:Request){
 return handleFastAgentWake(request,{secret:process.env.LEAD_SUITE_WORKSPACE_KEY,production:process.env.VERCEL_ENV==='production'&&process.env.COMMAND_CENTER_ONLY!=='true',ready:()=>validateOpenClawSelection(),enqueue:target=>after(async()=>{try{await runCloudPilot(target);}catch{/* Never retry an uncertain or claimed model call. The saved HQ task is authoritative. */}})});
}
