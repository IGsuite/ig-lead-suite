import {readFile} from 'node:fs/promises';
import path from 'node:path';
import {getSession} from '@/lib/auth';
import {requireApiSession} from '@/lib/api-auth';
import {studioActor,studioContentSchema} from '@/lib/marketing-studio';
import {getPrisma} from '@/lib/db';
const esc=(s:string)=>s.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]!));
export async function GET(request:Request){
 const denied=await requireApiSession();if(denied)return denied;
 if(!studioActor(await getSession()))return Response.json({error:'Abstract Marketing access is required.'},{status:403});
 const id=new URL(request.url).searchParams.get('id');if(!id||!/^\x5b0-9a-f\x5d{8}-(?:\x5b0-9a-f\x5d{4}-){3}\x5b0-9a-f\x5d{12}$/i.test(id))return Response.json({error:'Choose a draft.'},{status:400});
 const row=await getPrisma().marketingStudioDraft.findFirst({where:{id,entityId:'abstract'}});if(!row)return Response.json({error:'Draft not found.'},{status:404});
 const content=studioContentSchema.parse(row.content),lines:string[]=[];
 for(const word of (content.headline||content.title).split(/\s+/)){if(!lines.length||lines.at(-1)!.length+word.length>27)lines.push(word);else lines[lines.length-1]+=' '+word;}
 const logo=(await readFile(path.join(process.cwd(),'public/email-assets/company-logos/abstract-wordmark.png'))).toString('base64');
 const svg=`<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="1080" height="1350" viewBox="0 0 1080 1350"><defs><linearGradient id="blue" x1="0" y1="1" x2="1" y2="0"><stop stop-color="#06172e"/><stop offset=".6" stop-color="#073c6c"/><stop offset="1" stop-color="#007fb5"/></linearGradient></defs><rect width="1080" height="1350" fill="url(#blue)"/><path d="M500 0 L1080 0 L1080 660 Z" fill="#11b4ff" opacity=".12"/><rect x="70" y="70" width="480" height="170" rx="20" fill="white"/><image x="95" y="95" width="430" height="120" xlink:href="data:image/png;base64,${logo}"/><text x="70" y="400" font-family="Arial" font-size="24" fill="#78d8ff" letter-spacing="3">${esc(content.intent.toUpperCase())}</text><g font-family="Arial" font-size="64" font-weight="bold" fill="white">${lines.slice(0,6).map((line,i)=>`<text x="70" y="${520+i*88}">${esc(line)}</text>`).join('')}</g><rect x="70" y="1110" width="84" height="6" rx="3" fill="#38c7ff"/><text x="70" y="1195" font-family="Arial" font-size="34" fill="#86dfff">abstractcapitalgroup.com</text></svg>`;
 return new Response(svg,{headers:{'Content-Type':'image/svg+xml; charset=utf-8','Content-Disposition':`attachment; filename="abstract-${row.id}.svg"`,'Cache-Control':'private, no-store','Content-Security-Policy':"default-src 'none'; img-src data:; style-src 'unsafe-inline'; sandbox"}});
}
