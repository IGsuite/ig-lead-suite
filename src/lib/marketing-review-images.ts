import type {ImagePart} from 'ai';
import type {PilotAssignment} from './agent-pilot-runtime';
const endpoint='https://command.igfventures.com/api/agent-pilot/creative-image';
const limit=4*1024*1024;
/** No user URLs, public object URLs, credentials or arbitrary URL fetches. */
export async function privateReviewImages(job:PilotAssignment,token:()=>Promise<string>,request:typeof fetch=fetch):Promise<ImagePart[]>{
 if(!job.creativeReview)return [];
 if(job.mode!=='assignment'||job.chain[0]!=='abstract-marketing'||!['abstract-marketing','igf-cmo'].includes(job.stage))throw Error('Image review outside company route.');
 const images:ImagePart[]=[];
 for(const item of job.creativeReview.items){
  const r=await request(endpoint,{method:'POST',redirect:'error',headers:{Authorization:'Bearer '+await token(),'Content-Type':'application/json'},body:JSON.stringify({jobId:job.id,version:job.version,claimId:job.claimId,assetId:item.assetId}),signal:AbortSignal.timeout(20000),cache:'no-store'});
  if(!r.ok||r.headers.get('content-type')?.split(';')[0]!=='image/png')throw Error('Private review image unavailable.');
  const reader=r.body?.getReader();if(!reader)throw Error('Review image missing.');let size=0;const parts:Uint8Array[]=[];
  for(;;){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>limit){await reader.cancel();throw Error('Image exceeds review limit.');}parts.push(value);}
  const b=new Uint8Array(size);let offset=0;for(const part of parts){b.set(part,offset);offset+=part.length;}
  if(b.length<8||![137,80,78,71,13,10,26,10].every((v,i)=>b[i]===v))throw Error('Invalid PNG.');
  images.push({type:'image',image:b,mediaType:'image/png'});
 }
 return images;
}
