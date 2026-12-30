import {CONTEXT_HEADER,verifyWorkspaceGrant} from './command-center-contract';
import {parseAgentWakePath,type FastAgentTarget} from './agent-fast-target';

/** This acknowledgement starts only an existing, owner-authorized chat step. */
export function handleFastAgentWake(request:Request,deps:{secret:string|undefined;production:boolean;ready:()=>void;enqueue:(target:FastAgentTarget)=>void}){
 const path=new URL(request.url).pathname,target=parseAgentWakePath(path);
 if(!target||request.method!=='POST')return Response.json({error:'Not found.'},{status:404});
 const grant=verifyWorkspaceGrant(request.headers.get(CONTEXT_HEADER),deps.secret,{method:'POST',path});
 if(!grant?.owner||!grant.canWrite||grant.entityId!==target.companyId)return Response.json({error:'Owner-authorized company request required.'},{status:403});
 if(!deps.production)return Response.json({error:'Production worker unavailable.'},{status:503});
 try{deps.ready();deps.enqueue(target);}catch{return Response.json({error:'Worker could not be notified. Scheduled recovery remains enabled.'},{status:503});}
 return Response.json({accepted:true,rootId:target.rootId},{status:202,headers:{'Cache-Control':'private, no-store'}});
}
