import { requireApiSession } from '@/lib/api-auth';
import { getSession } from '@/lib/auth';
import { canAccessEntity } from '@/lib/acl';
import { readWebsiteApplications } from '@/lib/wordpress-applications';
export const dynamic = 'force-dynamic';
const json=(data:unknown,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'private, no-store'}});
export async function GET(request:Request) {
  const denied=await requireApiSession(); if(denied)return denied;
  const session=await getSession();
  const url=new URL(request.url),entityId=url.searchParams.get('entityId') || session?.workspace?.entityId || 'abstract';
  if(entityId!=='abstract' || !canAccessEntity(session,'abstract'))return json({error:'Abstract Marketing access required.'},403);
  const page=Number(url.searchParams.get('page') || '1');
  if(!Number.isSafeInteger(page)||page<1||page>10000)return json({error:'Invalid page.'},400);
  try{return json(await readWebsiteApplications(page));}
  catch{return json({error:'The website application connection is not available. No applications are confirmed by this view.'},503);}
}
