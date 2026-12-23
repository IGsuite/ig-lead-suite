import {z} from 'zod';
export const TIKTOK_DIRECT_KEY='internal_abstract_tiktok_direct_v1';
export const TIKTOK_DIRECT_ENTITY='abstract';
export const TIKTOK_DIRECT_USERNAME='abstractcapitalgroup';
export const TIKTOK_PRODUCTION_CLIENT_KEY='awosynqzvio05oml';
export const TIKTOK_REDIRECT='https://www.igleadsuite.com/api/integrations/tiktok-direct/callback';
export const TIKTOK_SCOPES=['user.info.basic','user.info.profile','user.info.stats','video.list'] as const;
const text=z.string().min(1).max(2048), count=z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
export const directTokenSchema=z.object({accessToken:text,refreshToken:text,openId:text,expiresAt:z.iso.datetime(),refreshExpiresAt:z.iso.datetime(),scope:z.array(z.string()).max(20)}).strict();
export const directClientKeySchema=z.string().trim().regex(/^[A-Za-z0-9_-]{5,100}$/);
export const directConfigSchema=z.object({entityId:z.literal('abstract'),username:z.literal('abstractcapitalgroup'),clientKey:directClientKeySchema,clientSecret:text,mode:z.enum(['sandbox','production']),token:directTokenSchema.nullable(),revoked:z.boolean()}).strict().superRefine((v,ctx)=>{if(v.mode==='production'&&v.clientKey!==TIKTOK_PRODUCTION_CLIENT_KEY)ctx.addIssue({code:'custom',message:'Use Abstract’s registered production app.'});});
export const directPendingSchema=z.object({state:z.string().min(40).max(100),userId:z.string(),revision:z.number().int(),exp:z.number()}).strict();
export function validateDirectPending(value:unknown,expected:{state:string|null;userId:string;revision:number},now=Date.now()){const pending=directPendingSchema.parse(value);if(pending.exp<now||pending.exp>now+600000||pending.userId!==expected.userId||pending.revision!==expected.revision||pending.state!==expected.state)throw new DirectTiktokError();return pending;}
export type DirectConfig=z.infer<typeof directConfigSchema>;
const metrics=z.object({views:count.nullable(),likes:count.nullable(),comments:count.nullable(),shares:count.nullable()}).strict();
const post=z.object({id:z.string().regex(/^\d{5,30}$/),caption:z.string().max(10000),publishedAt:z.iso.datetime(),permalink:z.string().url().nullable(),metrics}).strict();
export const directReportSchema=z.object({entityId:z.literal('abstract'),username:z.literal('abstractcapitalgroup'),openId:text,mode:z.enum(['sandbox','production']),checkedAt:z.iso.datetime(),lastSuccessfulAt:z.iso.datetime(),truncated:z.boolean(),publicVideoIds:z.array(z.string().regex(/^\d{5,30}$/)).max(20),profile:z.object({followers:count,following:count,likes:count,videos:count}).strict(),posts:z.array(post).max(120)}).strict();
export type DirectReport=z.infer<typeof directReportSchema>;
export class DirectTiktokError extends Error {constructor(){super('TikTok could not verify Abstract’s reporting access. Check app approval, the selected TikTok profile, permissions and connection expiry.');}}
async function payload(response:Response){if(!response.ok)throw new DirectTiktokError();const raw=await response.text();if(Buffer.byteLength(raw)>1_000_000)throw new DirectTiktokError();return JSON.parse(raw);}
export async function exchangeDirectToken(config:DirectConfig,grant:{code:string}|{refreshToken:string},fetcher:typeof fetch=fetch,now=new Date()){
 const form=new URLSearchParams({client_key:config.clientKey,client_secret:config.clientSecret,...('code'in grant?{grant_type:'authorization_code',code:grant.code,redirect_uri:TIKTOK_REDIRECT}:{grant_type:'refresh_token',refresh_token:grant.refreshToken})});
 try{const r=await payload(await fetcher('https://open.tiktokapis.com/v2/oauth/token/',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:form,cache:'no-store',redirect:'error',signal:AbortSignal.timeout(20000)}));
 const t=z.object({access_token:text,refresh_token:text,open_id:text,expires_in:count.positive(),refresh_expires_in:count.positive(),scope:z.string().max(2000),token_type:z.literal('Bearer')}).parse(r);
 const scope=t.scope.split(',').map(s=>s.trim());if(TIKTOK_SCOPES.some(s=>!scope.includes(s))||scope.some(s=>!TIKTOK_SCOPES.includes(s as typeof TIKTOK_SCOPES[number])))throw new DirectTiktokError();
 if('refreshToken'in grant&&config.token?.openId!==t.open_id)throw new DirectTiktokError();
 return directTokenSchema.parse({accessToken:t.access_token,refreshToken:t.refresh_token,openId:t.open_id,scope,expiresAt:new Date(now.getTime()+t.expires_in*1000).toISOString(),refreshExpiresAt:new Date(now.getTime()+t.refresh_expires_in*1000).toISOString()});
 }catch{throw new DirectTiktokError();}
}
export function directPost(value:unknown){
 const v=z.object({id:z.string().regex(/^\d{5,30}$/),create_time:count,video_description:z.string().max(10000).optional(),share_url:z.string().url().optional(),view_count:count.optional(),like_count:count.optional(),comment_count:count.optional(),share_count:count.optional()}).parse(value);
 let permalink:string|null=null;if(v.share_url){const u=new URL(v.share_url);if(u.protocol==='https:'&&['www.tiktok.com','tiktok.com'].includes(u.hostname))permalink=u.href;}
 return post.parse({id:v.id,caption:v.video_description??'',publishedAt:new Date(v.create_time*1000).toISOString(),permalink,metrics:{views:v.view_count??null,likes:v.like_count??null,comments:v.comment_count??null,shares:v.share_count??null}});
}
/** Read methods only: POST is the provider's documented video query, never a publishing endpoint. */
export async function fetchDirectReport(config:DirectConfig,ids:string[],fetcher:typeof fetch=fetch,now=new Date()):Promise<DirectReport>{
 try{if(config.revoked||!config.token||Date.parse(config.token.expiresAt)<=now.getTime())throw new DirectTiktokError();
 const request=async(path:string,body?:unknown)=>{const r=await payload(await fetcher('https://open.tiktokapis.com'+path,{method:body?'POST':'GET',headers:{Authorization:'Bearer '+config.token!.accessToken,...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{}),cache:'no-store',redirect:'error',signal:AbortSignal.timeout(20000)}));if(r.error?.code!=='ok')throw new DirectTiktokError();return r.data;};
 const raw=await request('/v2/user/info/?fields=open_id,username,follower_count,following_count,likes_count,video_count');
 const u=z.object({open_id:text,username:z.literal('abstractcapitalgroup'),follower_count:count,following_count:count,likes_count:count,video_count:count}).parse(raw.user);
 if(u.open_id!==config.token.openId)throw new DirectTiktokError();
 const fields='id,create_time,video_description,share_url,view_count,like_count,comment_count,share_count';
 const recent=await request('/v2/video/list/?fields='+fields,{max_count:20});const listed=z.object({videos:z.array(z.unknown()).max(20),has_more:z.boolean()}).parse(recent);
 const posts=new Map(listed.videos.map(v=>{const p=directPost(v);return [p.id,p];}));const publicVideoIds=[...posts.keys()];
 const selected=[...new Set(ids)].filter(id=>/^\d{5,30}$/.test(id)).slice(0,100);
 for(let i=0;i<selected.length;i+=20){const batch=selected.slice(i,i+20);const result=await request('/v2/video/query/?fields='+fields,{filters:{video_ids:batch}});const videos=z.array(z.unknown()).max(20).parse(result.videos);for(const v of videos){const p=directPost(v);if(!batch.includes(p.id))throw new DirectTiktokError();posts.set(p.id,p);}}
 return directReportSchema.parse({entityId:'abstract',username:'abstractcapitalgroup',openId:u.open_id,mode:config.mode,checkedAt:now.toISOString(),lastSuccessfulAt:now.toISOString(),truncated:listed.has_more||ids.length>100,publicVideoIds,profile:{followers:u.follower_count,following:u.following_count,likes:u.likes_count,videos:u.video_count},posts:[...posts.values()]});
 }catch{throw new DirectTiktokError();}
}
export function directPublishedMatches(observations:Array<{id:string;providerPostId:string|null;accountId:string;platform:string;status:string}>,report:DirectReport){
 if(report.mode!=='production')return [];const byId=new Map(report.posts.map(p=>[p.id,p]));return observations.flatMap(o=>{const p=o.providerPostId?byId.get(o.providerPostId):null;return p&&report.publicVideoIds.includes(p.id)&&o.platform==='tiktok'&&o.accountId==='abstractcapitalgroup'&&!['cancelled','draft'].includes(o.status)?[{observationId:o.id,post:p}]:[];});
}
