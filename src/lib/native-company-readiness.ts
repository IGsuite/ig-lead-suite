import {CONTEXT_HEADER} from './command-center-contract';

/** Reuse the existing short-lived company grant; provider credentials stay native. */
export async function nativeCompanyReadiness(request:Request,fetcher:typeof fetch=fetch):Promise<Response>{
 const headers={'Cache-Control':'private, no-store'};
 const unavailable=()=>Response.json({error:'Live company checks are temporarily unavailable. Open native Lead Suite or retry.'},{status:503,headers});
 const context=request.headers.get(CONTEXT_HEADER);
 if(!context)return unavailable();
 const url=new URL('https://www.igleadsuite.com/api/providers/company-readiness');
 const entityId=new URL(request.url).searchParams.get('entityId');
 if(entityId)url.searchParams.set('entityId',entityId);
 try{
  const response=await fetcher(url,{method:'GET',headers:{[CONTEXT_HEADER]:context},cache:'no-store',redirect:'error',signal:AbortSignal.timeout(25000)});
  if(!response.ok)return unavailable();
  const text=await response.text();
  if(Buffer.byteLength(text)>131072)return unavailable();
  return Response.json(JSON.parse(text),{headers});
 }catch{return unavailable();}
}
