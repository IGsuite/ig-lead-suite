import {createHmac} from 'node:crypto';
import {z} from 'zod';
const graph='https://graph.facebook.com/v26.0/';
const providerId=z.string().regex(/^\d+(?:_\d+)?$/).max(100);
/** Fixed origins/resources; never return provider error bodies, tokens or URLs. No automatic write retries. */
export async function promotionGraph(path:string,token:string,secret:string,method:'GET'|'POST',values:Record<string,string>,fetcher:typeof fetch=fetch,photo?:Uint8Array){
 if(!/^\d+(?:_\d+)?(?:\/(?:photos|media|media_publish))?$/.test(path))throw Error('Invalid posting resource.');
 const url=new URL(path,graph),proof=createHmac('sha256',secret).update(token).digest('hex');
 let body:URLSearchParams|FormData|undefined;
 if(method==='GET'){for(const [k,v]of Object.entries({...values,appsecret_proof:proof}))url.searchParams.set(k,v);}
 else if(photo){const form=new FormData();for(const [k,v]of Object.entries({...values,appsecret_proof:proof}))form.set(k,v);form.set('source',new Blob([new Uint8Array(photo)],{type:'image/jpeg'}),'approved-promotion.jpg');body=form;}
 else body=new URLSearchParams({...values,appsecret_proof:proof});
 const response=await fetcher(url,{method,headers:{Authorization:'Bearer '+token,Accept:'application/json'},body,redirect:'error',cache:'no-store',signal:AbortSignal.timeout(20000)});
 const text=await response.text();if(!response.ok||text.length>100000)throw Error('Meta did not confirm this operation. Review before any new attempt.');
 const result=JSON.parse(text);if(result.error)throw Error('Meta did not confirm this operation. Review before any new attempt.');return result as Record<string,unknown>;
}
export async function publishApprovedPhoto(input:{channel:'instagram'|'facebook';pageId:string;instagramId:string;token:string;secret:string;text:string;photo:Uint8Array;mediaUrl:string},phase:(id:string)=>Promise<void>,fetcher:typeof fetch=fetch,wait:(ms:number)=>Promise<void>=ms=>new Promise(r=>setTimeout(r,ms))){
 if(input.channel==='facebook'){
  const result=await promotionGraph(input.pageId+'/photos',input.token,input.secret,'POST',{message:input.text,published:'true'},fetcher,input.photo);
  // A photo ID alone is not evidence that a Page feed post was published.
  return {providerPostId:providerId.parse(result.post_id),photoId:providerId.parse(result.id)};
 }
 const created=await promotionGraph(input.instagramId+'/media',input.token,input.secret,'POST',{image_url:input.mediaUrl,caption:input.text},fetcher),container=providerId.parse(created.id);
 await phase(container);
 let ready=false;
 for(let i=0;i<6;i++){
  const status=await promotionGraph(container,input.token,input.secret,'GET',{fields:'status_code'},fetcher);
  if(status.status_code==='FINISHED'){ready=true;break;}
  if(status.status_code==='ERROR'||status.status_code==='EXPIRED')throw Error('Instagram did not prepare the approved image. Review the recorded container.');
  if(i<5)await wait(2000);
 }
 if(!ready)throw Error('Instagram image processing is unconfirmed. No publish retry was made.');
 const published=await promotionGraph(input.instagramId+'/media_publish',input.token,input.secret,'POST',{creation_id:container},fetcher);
 return {providerPostId:providerId.parse(published.id),containerId:container};
}
